package service

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/go-pg/pg/v10"
)

type pgErrorStub struct {
	code string
}

func (e pgErrorStub) Error() string { return "ERROR #" + e.code }
func (e pgErrorStub) Field(field byte) string {
	if field == 'C' {
		return e.code
	}
	return ""
}
func (e pgErrorStub) IntegrityViolation() bool { return false }

func TestClassifyError(t *testing.T) {
	customErr := func(retriable bool) error {
		return &exception.CustomError{Status: http.StatusInternalServerError, Code: exception.ValidationInternalError, Message: "msg", Retriable: retriable}
	}

	tests := []struct {
		name string
		err  error
		want view.ErrorKind
	}{
		{name: "nil error", err: nil, want: ""},

		{name: "retriable CustomError", err: customErr(true), want: view.ErrorKindRetriable},
		{name: "not retriable CustomError", err: customErr(false), want: view.ErrorKindNotRetriable},
		{name: "wrapped retriable CustomError", err: fmt.Errorf("outer: %w", customErr(true)), want: view.ErrorKindRetriable},
		{name: "retriable CustomError without code", err: &exception.CustomError{Retriable: true}, want: view.ErrorKindRetriable},

		// Joined errors (including wrapped errors.Join)
		{
			name: "joined retriable and retriable",
			err:  errors.Join(customErr(true), customErr(true)),
			want: view.ErrorKindRetriable,
		},
		{
			name: "joined retriable and not_retriable blocks retry",
			err:  errors.Join(customErr(true), customErr(false)),
			want: view.ErrorKindNotRetriable,
		},
		{
			name: "wrapped joined retriable and not_retriable blocks retry",
			err:  fmt.Errorf("attempt failed: %w", errors.Join(customErr(true), customErr(false))),
			want: view.ErrorKindNotRetriable,
		},

		// Leaf fallbacks without CustomError
		{name: "context deadline exceeded", err: context.DeadlineExceeded, want: view.ErrorKindRetriable},
		{name: "context canceled", err: context.Canceled, want: view.ErrorKindNotRetriable},
		{name: "EOF", err: io.EOF, want: view.ErrorKindNotRetriable},
		{name: "unknown plain error", err: errors.New("unexpected failure"), want: view.ErrorKindNotRetriable},

		{name: "wrapDBError pg transient sqlstate 40001", err: wrapDBError(pgErrorStub{code: "40001"}), want: view.ErrorKindRetriable},
		{name: "wrapDBError pg transient sqlstate 08006", err: wrapDBError(pgErrorStub{code: "08006"}), want: view.ErrorKindRetriable},
		{name: "wrapDBError pg protocol violation 08P01", err: wrapDBError(pgErrorStub{code: "08P01"}), want: view.ErrorKindNotRetriable},
		{name: "wrapDBError pg permanent sqlstate 23505", err: wrapDBError(pgErrorStub{code: "23505"}), want: view.ErrorKindNotRetriable},
		{name: "wrapDBError pg permanent sqlstate 53400", err: wrapDBError(pgErrorStub{code: "53400"}), want: view.ErrorKindNotRetriable},
		{name: "wrapDBError pg ErrNoRows", err: wrapDBError(pg.ErrNoRows), want: view.ErrorKindNotRetriable},
		{name: "wrapDBError EOF", err: wrapDBError(io.EOF), want: view.ErrorKindRetriable},
		{name: "wrapDBError net OpError", err: wrapDBError(&net.OpError{Op: "dial", Err: syscall.ECONNREFUSED}), want: view.ErrorKindRetriable},
		{name: "wrapDBError TLS unknown authority in net OpError", err: wrapDBError(&net.OpError{Op: "read", Err: x509.UnknownAuthorityError{}}), want: view.ErrorKindNotRetriable},
		{name: "wrapDBError TLS record header error", err: wrapDBError(tls.RecordHeaderError{}), want: view.ErrorKindNotRetriable},
		{name: "wrapDBError deadline", err: wrapDBError(context.DeadlineExceeded), want: view.ErrorKindRetriable},
		{name: "wrapDBError canceled", err: wrapDBError(context.Canceled), want: view.ErrorKindNotRetriable},
		{name: "wrapLocalFSError ENOSPC", err: wrapLocalFSError(syscall.ENOSPC, exception.ValidationInternalError, exception.ValidationInternalErrorMsg), want: view.ErrorKindRetriable},
		{name: "wrapLocalFSError EACCES", err: wrapLocalFSError(syscall.EACCES, exception.ValidationInternalError, exception.ValidationInternalErrorMsg), want: view.ErrorKindNotRetriable},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ClassifyError(tt.err); got != tt.want {
				t.Fatalf("ClassifyError(%v) = %q, want %q", tt.err, got, tt.want)
			}
		})
	}
}

func TestWrappedErrorsKeepInternalDetailsInDebug(t *testing.T) {
	t.Run("wrapDBError hides postgres code from user-facing Error", func(t *testing.T) {
		err := wrapDBError(pgErrorStub{code: "23505"})
		if err.Error() != exception.DatabaseErrorMsg {
			t.Fatalf("Error() = %q, want %q", err.Error(), exception.DatabaseErrorMsg)
		}
		var ce *exception.CustomError
		if !errors.As(err, &ce) || ce.Debug != "ERROR #23505" {
			t.Fatalf("CustomError.Debug = %q, want %q", ce.Debug, "ERROR #23505")
		}
		if got := exception.FormatErrorWithDebug(err); got != "Database error: ERROR #23505" {
			t.Fatalf("FormatErrorWithDebug() = %q", got)
		}
	})

	t.Run("wrapDBError transient hides postgres code from user-facing Error", func(t *testing.T) {
		err := wrapDBError(pgErrorStub{code: "40001"})
		if err.Error() != exception.DatabaseErrorMsg {
			t.Fatalf("Error() = %q, want %q", err.Error(), exception.DatabaseErrorMsg)
		}
		var ce *exception.CustomError
		if !errors.As(err, &ce) || ce.Debug != "ERROR #40001" {
			t.Fatalf("CustomError.Debug = %q, want %q", ce.Debug, "ERROR #40001")
		}
	})

	t.Run("wrapLocalFSError hides OS errno from user-facing Error", func(t *testing.T) {
		err := wrapLocalFSError(syscall.ENOSPC, exception.ValidationInternalError, exception.ValidationInternalErrorMsg)
		if err.Error() != exception.ValidationInternalErrorMsg {
			t.Fatalf("Error() = %q, want %q", err.Error(), exception.ValidationInternalErrorMsg)
		}
		var ce *exception.CustomError
		if !errors.As(err, &ce) || ce.Debug != syscall.ENOSPC.Error() {
			t.Fatalf("CustomError.Debug = %q, want %q", ce.Debug, syscall.ENOSPC.Error())
		}
	})
}

func TestTransientPostgresPoolErrors(t *testing.T) {
	var dialed atomic.Bool
	dialing := make(chan struct{})
	releaseDial := make(chan struct{})
	db := pg.Connect(&pg.Options{
		PoolSize:    1,
		PoolTimeout: 50 * time.Millisecond,
		Dialer: func(context.Context, string, string) (net.Conn, error) {
			if dialed.Swap(true) {
				return nil, errors.New("unexpected second dial")
			}
			close(dialing)
			<-releaseDial
			return nil, errors.New("dial released")
		},
	})
	firstQueryDone := make(chan struct{})
	go func() {
		defer close(firstQueryDone)
		_, _ = db.Exec("SELECT 1")
	}()
	t.Cleanup(func() {
		// Close the pool before the dial fails: with PoolSize 1, a failed dial on an open pool starts a background
		// redial loop.
		_ = db.Close()
		close(releaseDial)
		<-firstQueryDone
	})
	select {
	case <-dialing:
	case <-firstQueryDone:
		t.Fatal("first query finished without dialing")
	}

	_, err := db.Exec("SELECT 1")
	if err == nil || err.Error() != "pg: connection pool timeout" {
		t.Fatalf("Exec() error = %v, want pg: connection pool timeout", err)
	}
	if got := ClassifyError(wrapDBError(err)); got != view.ErrorKindRetriable {
		t.Fatalf("ClassifyError(wrapDBError(%v)) = %q, want %q", err, got, view.ErrorKindRetriable)
	}

	if err := db.Close(); err != nil {
		t.Fatalf("Close() error = %v", err)
	}
	_, err = db.Exec("SELECT 1")
	if err == nil || err.Error() != "pg: database is closed" {
		t.Fatalf("Exec() error = %v, want pg: database is closed", err)
	}
	if got := ClassifyError(wrapDBError(err)); got != view.ErrorKindRetriable {
		t.Fatalf("ClassifyError(wrapDBError(%v)) = %q, want %q", err, got, view.ErrorKindRetriable)
	}
}
