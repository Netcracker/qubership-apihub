package service

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"syscall"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/go-pg/pg/v10"
)

func ClassifyError(err error) view.ErrorKind {
	if err == nil {
		return ""
	}

	// Walk joined errors without global errors.As so any non-retriable branch blocks retry.
	if joined, ok := err.(interface{ Unwrap() []error }); ok {
		hasRetriable := false
		for _, sub := range joined.Unwrap() {
			if sub == nil {
				continue
			}
			switch ClassifyError(sub) {
			case view.ErrorKindNotRetriable:
				return view.ErrorKindNotRetriable
			case view.ErrorKindRetriable:
				hasRetriable = true
			}
		}
		if hasRetriable {
			return view.ErrorKindRetriable
		}
		return ""
	}

	if customErr, ok := err.(*exception.CustomError); ok && customErr != nil && customErr.Code != "" {
		// The listed codes mark failures with a temporary cause: an upstream, the database, or a local resource was
		// unavailable or not ready yet. A later attempt on the same revision and ruleset can succeed with no change
		// to the specification or to the service configuration. Every other code marks a failure that the next
		// attempt would repeat, such as an invalid document or ruleset, a rejected credential, or a broken invariant.
		switch customErr.Code {
		case exception.AiRateLimitExceeded,
			exception.ApihubTransientError,
			exception.ApihubResourceNotFound,
			exception.ApihubCompareTimeout,
			exception.AiProviderTransientError,
			exception.LocalResourceTransientError,
			exception.ScoringAttemptTimeout,
			exception.DatabaseTransientError:
			return view.ErrorKindRetriable
		default:
			return view.ErrorKindNotRetriable
		}
	}

	if inner := errors.Unwrap(err); inner != nil {
		return ClassifyError(inner)
	}

	if errors.Is(err, context.DeadlineExceeded) || isTransientPostgresError(err) {
		return view.ErrorKindRetriable
	}

	return view.ErrorKindNotRetriable
}

func wrapDBError(err error) error {
	if err == nil {
		return nil
	}
	var customErr *exception.CustomError
	if errors.As(err, &customErr) {
		return err
	}
	if !errors.Is(err, context.Canceled) && (errors.Is(err, context.DeadlineExceeded) || isTransientPostgresError(err)) {
		return &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.DatabaseTransientError,
			Message: exception.DatabaseTransientErrorMsg,
			Debug:   err.Error(),
		}
	}
	return &exception.CustomError{
		Status:  http.StatusInternalServerError,
		Code:    exception.DatabaseError,
		Message: exception.DatabaseErrorMsg,
		Debug:   err.Error(),
	}
}

func wrapLocalFSError(err error, fallbackCode string, fallbackMsg string) error {
	if err == nil {
		return nil
	}
	// These errno values report that the process or its host is out of a resource (disk space or quota, file
	// descriptors, processes, memory) or that the device failed an I/O operation. They do not depend on the document or
	// the ruleset, so a later attempt can succeed.
	if errors.Is(err, syscall.ENOSPC) ||
		errors.Is(err, syscall.EDQUOT) ||
		errors.Is(err, syscall.EMFILE) ||
		errors.Is(err, syscall.ENFILE) ||
		errors.Is(err, syscall.EAGAIN) ||
		errors.Is(err, syscall.ENOMEM) ||
		errors.Is(err, syscall.EIO) {
		return &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.LocalResourceTransientError,
			Message: exception.LocalResourceTransientErrorMsg,
			Debug:   err.Error(),
		}
	}
	return &exception.CustomError{
		Status:  http.StatusInternalServerError,
		Code:    fallbackCode,
		Message: fallbackMsg,
		Debug:   err.Error(),
	}
}

func isTransientPostgresError(err error) bool {
	if err == nil ||
		errors.Is(err, pg.ErrNoRows) ||
		errors.Is(err, pg.ErrMultiRows) ||
		errors.Is(err, pg.ErrTxDone) ||
		errors.Is(err, context.Canceled) {
		return false
	}

	var unknownAuth x509.UnknownAuthorityError
	var hostnameErr x509.HostnameError
	var certInvalid x509.CertificateInvalidError
	var sysRoots x509.SystemRootsError
	var certVerify *tls.CertificateVerificationError
	var recHeader tls.RecordHeaderError
	if errors.As(err, &unknownAuth) ||
		errors.As(err, &hostnameErr) ||
		errors.As(err, &certInvalid) ||
		errors.As(err, &sysRoots) ||
		errors.As(err, &certVerify) ||
		errors.As(err, &recHeader) {
		return false
	}

	var pgErr pg.Error
	if errors.As(err, &pgErr) {
		// The SQLSTATE codes are listed in https://www.postgresql.org/docs/current/errcodes-appendix.html.
		code := pgErr.Field('C')
		// Class 08 is a connection exception: the connection failed or could not be established. 08P01
		// (protocol_violation) reports a defect in the client or the server, so it is excluded.
		if strings.HasPrefix(code, "08") && code != "08P01" {
			return true
		}
		// Class 58 is a system error outside PostgreSQL, such as an I/O error on the database host.
		if strings.HasPrefix(code, "58") {
			return true
		}
		switch code {
		case "25006", // read_only_sql_transaction: a write ran on a read-only server, such as a standby after a failover
			"25P03", // idle_in_transaction_session_timeout: the server closed a session whose transaction stayed idle
			"40001", // serialization_failure: a concurrent transaction conflicted with this one
			"40003", // statement_completion_unknown: the server cannot tell whether the statement completed
			"40P01", // deadlock_detected: the server aborted this transaction to break a deadlock
			"53000", // insufficient_resources
			"53100", // disk_full
			"53200", // out_of_memory
			"53300", // too_many_connections
			"55P03", // lock_not_available: a lock was not granted within lock_timeout, or at once under NOWAIT
			"57P01", // admin_shutdown: an administrator command closed the connection, as in a server shutdown
			"57P02", // crash_shutdown: the server closed the connection because another server process crashed
			"57P03", // cannot_connect_now: the server is starting up, shutting down, or in recovery
			"57P05", // idle_session_timeout: the server closed a session that stayed idle
			"57014": // query_canceled: the statement was canceled, for example by statement_timeout
			return true
		default:
			return false
		}
	}

	msg := err.Error()
	if strings.Contains(msg, "pg: connection pool timeout") || strings.Contains(msg, "pg: database is closed") {
		return true
	}

	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return true
	}
	var opErr *net.OpError
	if errors.As(err, &opErr) {
		return true
	}
	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) {
		return true
	}
	return errors.Is(err, syscall.ECONNRESET) ||
		errors.Is(err, syscall.ECONNREFUSED) ||
		errors.Is(err, syscall.EPIPE) ||
		errors.Is(err, syscall.ETIMEDOUT)
}
