package exception

import (
	"errors"
	"fmt"
	"strings"
)

type CustomError struct {
	Status  int                    `json:"status"`
	Code    string                 `json:"code,omitempty"`
	Message string                 `json:"message,omitempty"`
	Params  map[string]interface{} `json:"params,omitempty"`
	Debug   string                 `json:"debug,omitempty"`
}

func (c CustomError) Error() string {
	msg := c.Message
	for k, v := range c.Params {
		//todo make smart replace (e.g. now it replaces $projectId if we have $project in params)
		msg = strings.ReplaceAll(msg, "$"+k, fmt.Sprintf("%v", v))
	}
	return msg
}

// Is matches wrapped errors by code, so errors.Is(err, &CustomError{Code: code}) works for AI request errors.
func (c CustomError) Is(target error) bool {
	switch t := target.(type) {
	case CustomError:
		return t.Code == c.Code
	case *CustomError:
		return t.Code == c.Code
	}
	return false
}

// FormatErrorWithDebug appends any CustomError.Debug values found in err or its wrapped causes.
// Use it for server logs and debug fields; use err.Error() for user-facing messages.
func FormatErrorWithDebug(err error) string {
	if err == nil {
		return ""
	}
	var debugs []string
	collectDebugDetails(err, &debugs)
	if len(debugs) == 0 {
		return err.Error()
	}
	return err.Error() + ": " + strings.Join(debugs, "; ")
}

func collectDebugDetails(err error, out *[]string) {
	if err == nil {
		return
	}
	if joined, ok := err.(interface{ Unwrap() []error }); ok {
		for _, sub := range joined.Unwrap() {
			collectDebugDetails(sub, out)
		}
		return
	}
	if ce, ok := err.(*CustomError); ok && ce != nil && ce.Debug != "" {
		appendUnique(out, ce.Debug)
	} else if ce, ok := err.(CustomError); ok && ce.Debug != "" {
		appendUnique(out, ce.Debug)
	}
	if inner := errors.Unwrap(err); inner != nil {
		collectDebugDetails(inner, out)
	}
}

func appendUnique(out *[]string, value string) {
	for _, existing := range *out {
		if existing == value {
			return
		}
	}
	*out = append(*out, value)
}

const IncorrectParamType = "5"
const IncorrectParamTypeMsg = "$param parameter should be $type"

const NoApihubAccess = "200"
const NoApihubAccessMsg = "No access to Apihub with code: $code. Probably incorrect configuration: api key."

const DuplicateEvent = "10000"
const DuplicateEventMsg = "Unable to create version lint task: event id $event_id already exists"

const InvalidRevisionFormat = "2500"
const InvalidRevisionFormatMsg = "Version '$version' has invalid revision format"

const InvalidURLEscape = "6"
const InvalidURLEscapeMsg = "Failed to unescape parameter $param"

const InvalidParameterValue = "9"
const InvalidParameterValueMsg = "Value '$value' is not allowed for parameter $param"
const InvalidLimitMsg = "Value '$value' is not allowed for parameter limit. Allowed values are in range 1:$maxLimit"

const BadRequestBody = "10"
const BadRequestBodyMsg = "Failed to decode body"

const RequiredParamsMissing = "15"
const RequiredParamsMissingMsg = "Required parameters are missing: $params"

const IncorrectMultipartFile = "1000"
const IncorrectMultipartFileMsg = "Unable to read Multipart file"

const InsufficientPrivileges = "1900"
const InsufficientPrivilegesMsg = "You don't have enough privileges to perform this operation"

const EntityNotFound = "100"
const EntityNotFoundMsg = "$entity with id $id is not found"

const RulesetCanNotBeDeleted = "2000"
const RulesetCanNotBeDeletedMsg = "Ruleset with $id can not be deleted because it's active or has been activated"

const RulesetNameDuplicated = "2001"
const RulesetNameDuplicatedMsg = "Ruleset name $name is not unique for API type $type"

const LintResultNotFound = "2100"
const LintResultNotFoundMsg = "Validation result not found for packageId $packageId and version $version"

const LintNotSupported = "2200"
const LintNotSupportedMsg = "Validation is not supported for kind=$kind (id=%id), only for kind='package'"

const AiContextLengthExceeded = "2300"
const AiContextLengthExceededMsg = "Request exceeds the model context length"

const AiOutputLengthExceeded = "2301"
const AiOutputLengthExceededMsg = "Model output reached the completion token limit"

const AiRequestRefused = "2302"
const AiRequestRefusedMsg = "Model refused the request: $reason"

const AiRateLimitExceeded = "2303"
const AiRateLimitExceededMsg = "Provider rate limit exceeded"

const AiMalformedOutput = "2304"
const AiMalformedOutputMsg = "Model output does not match the response schema"

const AiInvalidDeduplicationResponse = "2305"
const AiInvalidDeduplicationResponseMsg = "Deduplication response is invalid: $reason"

const VersionScoreNotFound = "2400"
const VersionScoreNotFoundMsg = "Score not found for packageId $packageId and version $version: the version has never been validated"

// Codes 2600-2614 classify validation failures for automatic retries in service.ClassifyError.
// Retriable and non-retriable pairs keep distinct codes for classification, while messages stay
// user-facing and technical details live in CustomError.Debug.

// ApihubTransientError reports retriable APIHUB failures: network or timeout errors and HTTP 408, 425, 429, or 5xx (except 501 and 505).
const ApihubTransientError = "2600"
const ApihubTransientErrorMsg = "Temporary APIHUB error"

const ApihubResourceNotFound = "2601"
const ApihubResourceNotFoundMsg = "Resource not found in APIHUB"

const ApihubCompareTimeout = "2602"
const ApihubCompareTimeoutMsg = "Timed out waiting for version changes comparison in APIHUB"

// ApihubClientError reports non-retriable APIHUB failures: other HTTP 4xx, 501, or 505 responses, TLS or URL errors, and invalid responses.
const ApihubClientError = "2603"
const ApihubClientErrorMsg = "APIHUB request failed"

const ApihubCompareFailed = "2604"
const ApihubCompareFailedMsg = "Version changes comparison failed in APIHUB"

// AiProviderTransientError reports retriable AI provider failures: network or timeout errors and HTTP 408, 409, or 5xx (except 501 and 505).
const AiProviderTransientError = "2605"
const AiProviderTransientErrorMsg = "Temporary AI provider error"

const AiQuotaExceeded = "2606"
const AiQuotaExceededMsg = "AI provider quota or budget exceeded"

// AiProviderClientError reports non-retriable AI provider failures: other HTTP 4xx, 501, or 505 responses, TLS or URL errors, and invalid configuration.
const AiProviderClientError = "2607"
const AiProviderClientErrorMsg = "AI provider request failed"

const SpectralLintTimeout = "2608"
const SpectralLintTimeoutMsg = "Spectral lint timed out"

const SpectralExecutionError = "2609"
const SpectralExecutionErrorMsg = "Spectral execution failed"

const LocalResourceTransientError = "2610"
const LocalResourceTransientErrorMsg = "System resource error"

const ScoringAttemptTimeout = "2611"
const ScoringAttemptTimeoutMsg = "Scoring timed out"

// DatabaseTransientError reports retriable database failures: timeouts, connection drops, deadlocks, and lock or resource contention.
const DatabaseTransientError = "2612"
const DatabaseTransientErrorMsg = "Temporary database error"

// DatabaseError reports non-retriable database failures: constraint violations, schema errors, and other permanent database errors.
const DatabaseError = "2613"
const DatabaseErrorMsg = "Database error"

const ValidationInternalError = "2614"
const ValidationInternalErrorMsg = "Internal validation error"
