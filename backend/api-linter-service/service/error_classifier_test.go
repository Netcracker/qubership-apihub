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
	"syscall"
	"testing"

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
	customErr := func(code string) error {
		return &exception.CustomError{Status: http.StatusInternalServerError, Code: code, Message: "msg"}
	}

	tests := []struct {
		name string
		err  error
		want view.ErrorKind
	}{
		{name: "nil error", err: nil, want: ""},

		// Retriable CustomError codes
		{name: "AiRateLimitExceeded", err: customErr(exception.AiRateLimitExceeded), want: view.ErrorKindRetriable},
		{name: "ApihubTransientError", err: customErr(exception.ApihubTransientError), want: view.ErrorKindRetriable},
		{name: "ApihubResourceNotFound", err: customErr(exception.ApihubResourceNotFound), want: view.ErrorKindRetriable},
		{name: "ApihubCompareTimeout", err: customErr(exception.ApihubCompareTimeout), want: view.ErrorKindRetriable},
		{name: "AiProviderTransientError", err: customErr(exception.AiProviderTransientError), want: view.ErrorKindRetriable},
		{name: "LocalResourceTransientError", err: customErr(exception.LocalResourceTransientError), want: view.ErrorKindRetriable},
		{name: "ScoringAttemptTimeout", err: customErr(exception.ScoringAttemptTimeout), want: view.ErrorKindRetriable},
		{name: "DatabaseTransientError", err: customErr(exception.DatabaseTransientError), want: view.ErrorKindRetriable},
		{name: "wrapped retriable CustomError", err: fmt.Errorf("outer: %w", customErr(exception.ApihubTransientError)), want: view.ErrorKindRetriable},

		// Non-retriable CustomError codes
		{name: "NoApihubAccess", err: customErr(exception.NoApihubAccess), want: view.ErrorKindNotRetriable},
		{name: "AiContextLengthExceeded", err: customErr(exception.AiContextLengthExceeded), want: view.ErrorKindNotRetriable},
		{name: "AiOutputLengthExceeded", err: customErr(exception.AiOutputLengthExceeded), want: view.ErrorKindNotRetriable},
		{name: "AiRequestRefused", err: customErr(exception.AiRequestRefused), want: view.ErrorKindNotRetriable},
		{name: "AiMalformedOutput", err: customErr(exception.AiMalformedOutput), want: view.ErrorKindNotRetriable},
		{name: "AiInvalidDeduplicationResponse", err: customErr(exception.AiInvalidDeduplicationResponse), want: view.ErrorKindNotRetriable},
		{name: "ApihubClientError", err: customErr(exception.ApihubClientError), want: view.ErrorKindNotRetriable},
		{name: "ApihubCompareFailed", err: customErr(exception.ApihubCompareFailed), want: view.ErrorKindNotRetriable},
		{name: "AiQuotaExceeded", err: customErr(exception.AiQuotaExceeded), want: view.ErrorKindNotRetriable},
		{name: "AiProviderClientError", err: customErr(exception.AiProviderClientError), want: view.ErrorKindNotRetriable},
		{name: "SpectralLintTimeout", err: customErr(exception.SpectralLintTimeout), want: view.ErrorKindNotRetriable},
		{name: "SpectralExecutionError", err: customErr(exception.SpectralExecutionError), want: view.ErrorKindNotRetriable},
		{name: "DatabaseError", err: customErr(exception.DatabaseError), want: view.ErrorKindNotRetriable},
		{name: "ValidationInternalError", err: customErr(exception.ValidationInternalError), want: view.ErrorKindNotRetriable},

		// Joined errors (including wrapped errors.Join)
		{
			name: "joined retriable and retriable",
			err:  errors.Join(customErr(exception.ScoringAttemptTimeout), customErr(exception.DatabaseTransientError)),
			want: view.ErrorKindRetriable,
		},
		{
			name: "joined retriable and not_retriable blocks retry",
			err:  errors.Join(customErr(exception.ScoringAttemptTimeout), customErr(exception.ApihubClientError)),
			want: view.ErrorKindNotRetriable,
		},
		{
			name: "wrapped joined retriable and not_retriable blocks retry",
			err:  fmt.Errorf("attempt failed: %w", errors.Join(customErr(exception.ApihubTransientError), customErr(exception.ValidationInternalError))),
			want: view.ErrorKindNotRetriable,
		},

		// Leaf fallbacks without CustomError
		{name: "context deadline exceeded", err: context.DeadlineExceeded, want: view.ErrorKindRetriable},
		{name: "context canceled", err: context.Canceled, want: view.ErrorKindNotRetriable},
		{name: "pg pool timeout", err: errors.New("pg: connection pool timeout"), want: view.ErrorKindRetriable},
		{name: "pg database closed", err: errors.New("pg: database is closed"), want: view.ErrorKindRetriable},
		{name: "pg transient sqlstate 40001", err: pgErrorStub{code: "40001"}, want: view.ErrorKindRetriable},
		{name: "pg transient sqlstate 08006", err: pgErrorStub{code: "08006"}, want: view.ErrorKindRetriable},
		{name: "pg protocol violation 08P01", err: pgErrorStub{code: "08P01"}, want: view.ErrorKindNotRetriable},
		{name: "pg permanent sqlstate 23505", err: pgErrorStub{code: "23505"}, want: view.ErrorKindNotRetriable},
		{name: "pg permanent sqlstate 53400", err: pgErrorStub{code: "53400"}, want: view.ErrorKindNotRetriable},
		{name: "pg ErrNoRows", err: pg.ErrNoRows, want: view.ErrorKindNotRetriable},
		{name: "EOF", err: io.EOF, want: view.ErrorKindRetriable},
		{name: "net OpError", err: &net.OpError{Op: "dial", Err: syscall.ECONNREFUSED}, want: view.ErrorKindRetriable},
		{name: "TLS unknown authority", err: x509.UnknownAuthorityError{}, want: view.ErrorKindNotRetriable},
		{name: "TLS record header error", err: tls.RecordHeaderError{}, want: view.ErrorKindNotRetriable},
		{name: "unknown plain error", err: errors.New("unexpected failure"), want: view.ErrorKindNotRetriable},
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
		if err.Error() != exception.DatabaseTransientErrorMsg {
			t.Fatalf("Error() = %q, want %q", err.Error(), exception.DatabaseTransientErrorMsg)
		}
		var ce *exception.CustomError
		if !errors.As(err, &ce) || ce.Debug != "ERROR #40001" {
			t.Fatalf("CustomError.Debug = %q, want %q", ce.Debug, "ERROR #40001")
		}
	})

	t.Run("wrapLocalFSError hides OS errno from user-facing Error", func(t *testing.T) {
		err := wrapLocalFSError(syscall.ENOSPC, exception.ValidationInternalError, exception.ValidationInternalErrorMsg)
		if err.Error() != exception.LocalResourceTransientErrorMsg {
			t.Fatalf("Error() = %q, want %q", err.Error(), exception.LocalResourceTransientErrorMsg)
		}
		var ce *exception.CustomError
		if !errors.As(err, &ce) || ce.Debug != syscall.ENOSPC.Error() {
			t.Fatalf("CustomError.Debug = %q, want %q", ce.Debug, syscall.ENOSPC.Error())
		}
	})
}
