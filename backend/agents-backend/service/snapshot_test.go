package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/view"
)

func TestServiceWithChangesErrorFlagsFromVersionContent(t *testing.T) {
	tests := []struct {
		name                       string
		payload                    string
		expectedHasErrors          bool
		expectedChangelogHasErrors *bool // nil means the key must be absent from the response
	}{
		{"both true", `{"hasErrors":true,"changelogHasErrors":true}`, true, boolPtr(true)},
		{"build error only", `{"hasErrors":true,"changelogHasErrors":false}`, true, boolPtr(false)},
		{"changelog error only", `{"hasErrors":false,"changelogHasErrors":true}`, false, boolPtr(true)},
		{"changelog flag omitted", `{"hasErrors":true}`, true, nil},
		{"changelog flag null", `{"hasErrors":false,"changelogHasErrors":null}`, false, nil},
		{"older apihub payload", `{"packageId":"pkg","version":"v1"}`, false, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var v view.VersionContent
			if err := json.Unmarshal([]byte(tt.payload), &v); err != nil {
				t.Fatalf("unmarshal failed: %v", err)
			}
			data, err := json.Marshal(view.ServiceWithChanges{
				HasErrors:          v.HasErrors,
				ChangelogHasErrors: v.ChangelogHasErrors,
			})
			if err != nil {
				t.Fatalf("marshal failed: %v", err)
			}
			var m map[string]interface{}
			if err := json.Unmarshal(data, &m); err != nil {
				t.Fatalf("unmarshal response failed: %v", err)
			}
			if got, ok := m["hasErrors"]; !ok || got != tt.expectedHasErrors {
				t.Errorf("hasErrors = %v (present=%v), want %v", got, ok, tt.expectedHasErrors)
			}
			got, ok := m["changelogHasErrors"]
			if tt.expectedChangelogHasErrors == nil {
				if ok {
					t.Errorf("changelogHasErrors = %v, want key absent: %s", got, data)
				}
				return
			}
			if !ok || got != *tt.expectedChangelogHasErrors {
				t.Errorf("changelogHasErrors = %v (present=%v), want %v", got, ok, *tt.expectedChangelogHasErrors)
			}
		})
	}
}

func boolPtr(b bool) *bool { return &b }

type systemInfoApihubClient struct {
	client.ApihubClient
	info  *view.ApihubSystemInfo
	err   error
	calls int
}

func (c *systemInfoApihubClient) GetSystemInfo(ctx context.Context) (*view.ApihubSystemInfo, error) {
	c.calls++
	return c.info, c.err
}

func TestGetValidationRulesSeverity(t *testing.T) {
	t.Run("server build does not call system info", func(t *testing.T) {
		apihubClient := &systemInfoApihubClient{err: errors.New("must not be called")}
		s := &snapshotServiceImpl{apihubClient: apihubClient}
		severity, err := s.getValidationRulesSeverity(context.Background(), false)
		if err != nil || severity != nil {
			t.Errorf("got (%+v, %v), want (nil, nil)", severity, err)
		}
		if apihubClient.calls != 0 {
			t.Errorf("GetSystemInfo calls = %d, want 0", apihubClient.calls)
		}
	})
	t.Run("client build fails when system info fails", func(t *testing.T) {
		apihubClient := &systemInfoApihubClient{err: errors.New("connection refused")}
		s := &snapshotServiceImpl{apihubClient: apihubClient}
		severity, err := s.getValidationRulesSeverity(context.Background(), true)
		customErr := assertCustomError(t, err, exception.ApihubSystemInfoUnavailable)
		if customErr.Debug != "connection refused" {
			t.Errorf("debug = %q, want the cause", customErr.Debug)
		}
		if severity != nil {
			t.Errorf("severity = %+v, want nil", severity)
		}
	})

	tests := []struct {
		name               string
		info               *view.ApihubSystemInfo
		expectedBrokenRefs string // empty means an InvalidValidationRulesSeverity error is expected
	}{
		{"error", &view.ApihubSystemInfo{ValidationRulesSeverity: &view.ValidationRulesSeverity{BrokenRefs: view.BrokenRefsSeverityError}}, view.BrokenRefsSeverityError},
		{"warning", &view.ApihubSystemInfo{ValidationRulesSeverity: &view.ValidationRulesSeverity{BrokenRefs: view.BrokenRefsSeverityWarning}}, view.BrokenRefsSeverityWarning},
		{"nil system info", nil, ""},
		{"older apihub without severity", &view.ApihubSystemInfo{}, ""},
		{"empty value", &view.ApihubSystemInfo{ValidationRulesSeverity: &view.ValidationRulesSeverity{}}, ""},
		{"unsupported value", &view.ApihubSystemInfo{ValidationRulesSeverity: &view.ValidationRulesSeverity{BrokenRefs: "info"}}, ""},
	}
	for _, tt := range tests {
		t.Run("client build, "+tt.name, func(t *testing.T) {
			apihubClient := &systemInfoApihubClient{info: tt.info}
			s := &snapshotServiceImpl{apihubClient: apihubClient}
			severity, err := s.getValidationRulesSeverity(context.Background(), true)
			if apihubClient.calls != 1 {
				t.Errorf("GetSystemInfo calls = %d, want 1", apihubClient.calls)
			}
			if tt.expectedBrokenRefs == "" {
				assertCustomError(t, err, exception.InvalidValidationRulesSeverity)
				if severity != nil {
					t.Errorf("severity = %+v, want nil", severity)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if severity == nil || severity.BrokenRefs != tt.expectedBrokenRefs {
				t.Errorf("severity = %+v, want brokenRefs %q", severity, tt.expectedBrokenRefs)
			}
		})
	}
}

// snapshotApihubClient finds every package startSnapshot looks up, so no package is created.
type snapshotApihubClient struct {
	systemInfoApihubClient
	kinds map[string]view.PackageKind // packages that are not groups, by id
}

func (c *snapshotApihubClient) GetPackageById(ctx context.Context, id string) (*view.SimplePackage, error) {
	kind, ok := c.kinds[id]
	if !ok {
		kind = view.KindGroup
	}
	return &view.SimplePackage{Id: id, Kind: string(kind)}, nil
}

func (c *snapshotApihubClient) Publish(ctx context.Context, config view.BuildConfig, src []byte, clientBuild bool, builderId string, saveSources bool, dependencies []string) (string, error) {
	return config.PublishId, nil
}

// failingAgentClient ends each service publishing worker of startSnapshot at its first call. The dashboard
// publish that follows goes through the no-op Publish of snapshotApihubClient.
type failingAgentClient struct {
	client.AgentClient
}

func (c failingAgentClient) GetServiceSpecification(ctx context.Context, namespace string, workspaceId string, serviceId string, fileId string, agentUrl string, discoveryServices string, discoveryLabels string) ([]byte, error) {
	return nil, errors.New("agent is not available in tests")
}

type fixedUrlSystemInfoService struct {
	SystemInfoService
}

func (s fixedUrlSystemInfoService) GetApihubUrl() string {
	return "https://apihub.example.com"
}

func TestStartSnapshotPropagatesValidationRulesSeverity(t *testing.T) {
	const (
		namespace   = "ns"
		workspaceId = "ws"
		cloudName   = "cloud"
	)
	services := []view.Service{
		{Id: "svc-a", Documents: []view.Document{{FileId: "a.json"}}, Baseline: &view.Baseline{PackageId: "ws.svc-a"}},
		{Id: "svc-b", Documents: []view.Document{{FileId: "b.json"}}, Baseline: &view.Baseline{PackageId: "ws.svc-b"}},
		{Id: "svc-c", Documents: []view.Document{{FileId: "c.json"}}, Baseline: &view.Baseline{PackageId: "ws.svc-c"}},
	}
	groupId := fmt.Sprintf("%s.%s.%s.%s", workspaceId, view.DefaultSnapshotsGroupAlias, utils.ToId(cloudName), utils.ToId(namespace))
	kinds := map[string]view.PackageKind{view.MakeSnapshotDashboardIdByGroupId(groupId): view.KindDashbord}
	for _, svc := range services {
		kinds[groupId+"."+utils.ToId(svc.Id)] = view.KindPackage
	}

	tests := []struct {
		name               string
		promote            bool
		clientBuild        bool
		expectedBrokenRefs string // empty means the configs must not carry a severity
	}{
		{"promote, client build", true, true, view.BrokenRefsSeverityError},
		{"snapshot, client build", false, true, view.BrokenRefsSeverityError},
		{"snapshot, server build", false, false, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			apihubClient := &snapshotApihubClient{
				systemInfoApihubClient: systemInfoApihubClient{info: &view.ApihubSystemInfo{
					ValidationRulesSeverity: &view.ValidationRulesSeverity{BrokenRefs: view.BrokenRefsSeverityError},
				}},
				kinds: kinds,
			}
			s := &snapshotServiceImpl{
				systemInfoService: fixedUrlSystemInfoService{},
				apihubClient:      apihubClient,
				agentClient:       failingAgentClient{},
			}
			snapshotDTO := view.CreateSnapshotDTO{
				CloudName:     cloudName,
				Promote:       tt.promote,
				ClientBuild:   tt.clientBuild,
				VersionStatus: string(view.DraftStatus),
			}
			resp, err := s.startSnapshot(context.Background(), namespace, workspaceId, "v1", services, snapshotDTO)
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(resp.Services) != len(services) {
				t.Fatalf("services = %d, want %d", len(resp.Services), len(services))
			}
			for _, config := range resp.Services {
				if tt.expectedBrokenRefs == "" {
					if config.ValidationRulesSeverity != nil {
						t.Errorf("%s: validationRulesSeverity = %+v, want nil", config.ServiceId, config.ValidationRulesSeverity)
					}
					continue
				}
				if config.ValidationRulesSeverity == nil || config.ValidationRulesSeverity.BrokenRefs != tt.expectedBrokenRefs {
					t.Errorf("%s: validationRulesSeverity = %+v, want brokenRefs %q", config.ServiceId, config.ValidationRulesSeverity, tt.expectedBrokenRefs)
				}
			}
			expectedCalls := 0
			if tt.clientBuild {
				expectedCalls = 1
			}
			if apihubClient.calls != expectedCalls {
				t.Errorf("GetSystemInfo calls = %d, want %d", apihubClient.calls, expectedCalls)
			}
		})
	}
}

func TestBuildConfigValidationRulesSeverityJSON(t *testing.T) {
	tests := []struct {
		name     string
		severity *view.ValidationRulesSeverity
	}{
		{"server build omits the key", nil},
		{"client build carries brokenRefs", &view.ValidationRulesSeverity{BrokenRefs: view.BrokenRefsSeverityError}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			data, err := json.Marshal(view.BuildConfig{ValidationRulesSeverity: tt.severity})
			if err != nil {
				t.Fatalf("marshal failed: %v", err)
			}
			var m map[string]interface{}
			if err := json.Unmarshal(data, &m); err != nil {
				t.Fatalf("unmarshal failed: %v", err)
			}
			got, ok := m["validationRulesSeverity"]
			if tt.severity == nil {
				if ok {
					t.Errorf("validationRulesSeverity = %v, want key absent: %s", got, data)
				}
				return
			}
			gotMap, isMap := got.(map[string]interface{})
			if !isMap || gotMap["brokenRefs"] != tt.severity.BrokenRefs {
				t.Errorf("validationRulesSeverity = %v, want brokenRefs %q", got, tt.severity.BrokenRefs)
			}
		})
	}
}

func assertCustomError(t *testing.T, err error, expectedCode string) *exception.CustomError {
	t.Helper()
	var customErr *exception.CustomError
	if !errors.As(err, &customErr) {
		t.Fatalf("error = %v, want *exception.CustomError", err)
	}
	if customErr.Code != expectedCode {
		t.Errorf("code = %q, want %q", customErr.Code, expectedCode)
	}
	if customErr.Status != http.StatusFailedDependency {
		t.Errorf("status = %d, want %d", customErr.Status, http.StatusFailedDependency)
	}
	return customErr
}

type listServicesAgentClient struct {
	client.AgentClient
	resp              *view.ServiceListResponse
	gotServices       string
	gotLabels         string
	listServicesCalls int
}

func (c *listServicesAgentClient) ListServices(_ context.Context, _, _, _, discoveryServices, discoveryLabels string) (*view.ServiceListResponse, error) {
	c.listServicesCalls++
	c.gotServices = discoveryServices
	c.gotLabels = discoveryLabels
	return c.resp, nil
}

func TestCreateSnapshotNilListServicesResponse(t *testing.T) {
	apihubClient := &snapshotApihubClient{
		kinds: map[string]view.PackageKind{"ws": view.KindWorkspace},
	}
	agentClient := &listServicesAgentClient{resp: nil}
	s := NewSnapshotService(fixedUrlSystemInfoService{}, apihubClient, agentClient)
	dto := view.CreateSnapshotDTO{DiscoveryServices: "svc-a", DiscoveryLabels: "tier=api"}

	_, err := s.CreateSnapshot(context.Background(), "ns", "ws", "v1", dto)
	if err == nil {
		t.Fatal("expected error for nil discovery response, got nil")
	}
	if !strings.Contains(err.Error(), "discovery result not found") {
		t.Errorf("error = %q, want substring %q", err.Error(), "discovery result not found")
	}
	if agentClient.listServicesCalls != 1 {
		t.Errorf("ListServices calls = %d, want 1", agentClient.listServicesCalls)
	}
	if agentClient.gotServices != dto.DiscoveryServices || agentClient.gotLabels != dto.DiscoveryLabels {
		t.Errorf("agentClient received (%q, %q), want (%q, %q)", agentClient.gotServices, agentClient.gotLabels, dto.DiscoveryServices, dto.DiscoveryLabels)
	}
}

type getSnapshotApihubClient struct {
	client.ApihubClient
	versionContent      *view.VersionContent
	versionsByPackageId map[string]*view.VersionContent
	versionErr          error
	references          *view.VersionReferences
	referencesErr       error
	packagesById        map[string]*view.SimplePackage

	mu                 sync.Mutex
	requestedVersionOf []string
}

func (c *getSnapshotApihubClient) GetVersion(_ context.Context, id string, _ string) (*view.VersionContent, error) {
	c.mu.Lock()
	c.requestedVersionOf = append(c.requestedVersionOf, id)
	c.mu.Unlock()
	if v, ok := c.versionsByPackageId[id]; ok {
		return v, c.versionErr
	}
	return c.versionContent, c.versionErr
}

func (c *getSnapshotApihubClient) GetVersionReferences(context.Context, string, string) (*view.VersionReferences, error) {
	return c.references, c.referencesErr
}

func (c *getSnapshotApihubClient) GetPackageById(_ context.Context, id string) (*view.SimplePackage, error) {
	if pkg, ok := c.packagesById[id]; ok {
		return pkg, nil
	}
	return nil, nil // 404 from APIHUB: the package does not exist
}

// Regression for issue #1027: GetVersionReferences returns (nil, nil) on 404,
// and GetSnapshot used to read len(references.References) without a nil check,
// which ended the request in a recovered panic (500). Because GetVersion
// already returned the version, missing references are an unexpected Portal BE
// state, so GetSnapshot returns an error instead of (nil, nil).
func TestGetSnapshotFailsWhenReferencesAreNil(t *testing.T) {
	s := &snapshotServiceImpl{
		systemInfoService: fixedUrlSystemInfoService{},
		apihubClient: &getSnapshotApihubClient{
			versionContent: &view.VersionContent{Version: "1.0.0"},
			references:     nil,
		},
	}

	snapshot, err := s.GetSnapshot(context.Background(), "ns", "ws", "1.0.0", "cloud")
	if err == nil {
		t.Fatal("err = nil, want an error when version references are missing")
	}
	if !strings.Contains(err.Error(), "version references not found") {
		t.Fatalf("err = %v, want it to report missing version references", err)
	}
	if snapshot != nil {
		t.Fatalf("snapshot = %+v, want nil", snapshot)
	}
}

// Regression for issue #1027: when GetPackageById returns (nil, nil) for a
// package referenced by the snapshot, GetSnapshot used to continue to
// GetVersion and dereference pkg.Name. Broken references are not allowed in
// Portal BE, so GetSnapshot now reports an error instead of skipping the entry.
func TestGetSnapshotFailsWhenReferencedPackageNotFound(t *testing.T) {
	references := &view.VersionReferences{
		References: []view.VersionReference{{PackageRef: "ref-1"}},
		Packages: map[string]view.PackageVersionRef{
			"ref-1": {RefPackageId: "deleted-package", RefPackageVersion: "1.0.0"},
		},
	}
	apihubClient := &getSnapshotApihubClient{
		versionContent: &view.VersionContent{Version: "1.0.0"},
		references:     references,
	}
	s := &snapshotServiceImpl{
		systemInfoService: fixedUrlSystemInfoService{},
		apihubClient:      apihubClient,
	}

	snapshot, err := s.GetSnapshot(context.Background(), "ns", "ws", "1.0.0", "cloud")
	if err == nil {
		t.Fatal("err = nil, want an error when a referenced package is missing")
	}
	if !strings.Contains(err.Error(), "package 'deleted-package' referenced by snapshot not found") {
		t.Fatalf("err = %v, want it to report missing referenced package", err)
	}
	if snapshot != nil {
		t.Fatalf("snapshot = %+v, want nil", snapshot)
	}
	for _, id := range apihubClient.requestedVersionOf {
		if id == "deleted-package" {
			t.Fatal("GetVersion was called for 'deleted-package', want it not called when package is missing")
		}
	}
}

// Broken references are not allowed in Portal BE, so GetSnapshot reports an
// error when GetVersion returns (nil, nil) for a referenced package version.
func TestGetSnapshotFailsWhenReferencedVersionNotFound(t *testing.T) {
	references := &view.VersionReferences{
		References: []view.VersionReference{{PackageRef: "ref-1"}},
		Packages: map[string]view.PackageVersionRef{
			"ref-1": {RefPackageId: "ref-package", RefPackageVersion: "2.0.0"},
		},
	}
	apihubClient := &getSnapshotApihubClient{
		versionContent: &view.VersionContent{Version: "1.0.0"},
		versionsByPackageId: map[string]*view.VersionContent{
			"ref-package": nil,
		},
		packagesById: map[string]*view.SimplePackage{
			"ref-package": {Id: "ref-package", Name: "svc", Alias: "svc"},
		},
		references: references,
	}
	s := &snapshotServiceImpl{
		systemInfoService: fixedUrlSystemInfoService{},
		apihubClient:      apihubClient,
	}

	snapshot, err := s.GetSnapshot(context.Background(), "ns", "ws", "1.0.0", "cloud")
	if err == nil {
		t.Fatal("err = nil, want an error when a referenced package version is missing")
	}
	if !strings.Contains(err.Error(), "version '2.0.0' for package 'ref-package' referenced by snapshot not found") {
		t.Fatalf("err = %v, want it to report missing referenced package version", err)
	}
	if snapshot != nil {
		t.Fatalf("snapshot = %+v, want nil", snapshot)
	}
}

func TestValidatePreviousVersionReportsAllInvalidPackages(t *testing.T) {
	s := &snapshotServiceImpl{apihubClient: &getSnapshotApihubClient{
		versionsByPackageId: map[string]*view.VersionContent{
			"pkg.release": {Status: string(view.ReleaseStatus)},
			"pkg.draft":   {Status: string(view.DraftStatus)},
		},
	}}
	services := []view.Service{
		{Id: "missing", Baseline: &view.Baseline{PackageId: "pkg.missing"}},
		{Id: "release", Baseline: &view.Baseline{PackageId: "pkg.release"}},
		{Id: "no-baseline"},
		{Id: "draft", Baseline: &view.Baseline{PackageId: "pkg.draft"}},
	}

	err := s.validatePreviousVersion(context.Background(), services, "2024.3")

	var customErr *exception.CustomError
	if !errors.As(err, &customErr) {
		t.Fatalf("error = %v, want *exception.CustomError", err)
	}
	if customErr.Status != http.StatusBadRequest || customErr.Code != exception.InvalidPreviousVersion {
		t.Errorf("status = %d, code = %q", customErr.Status, customErr.Code)
	}
	want := "Previous version '2024.3' not found in package 'pkg.missing'\n" +
		"Previous version '2024.3' in package 'pkg.draft' is not a release version"
	if customErr.Message != want {
		t.Errorf("message = %q, want %q", customErr.Message, want)
	}
}

func TestValidatePreviousVersionReportsLookupErrorOnlyInDebug(t *testing.T) {
	const internalErr = "dial tcp 10.0.0.1:8080: connection refused"
	s := &snapshotServiceImpl{apihubClient: &getSnapshotApihubClient{versionErr: errors.New(internalErr)}}
	services := []view.Service{
		{Id: "no-baseline"},
		{Id: "svc-1", Baseline: &view.Baseline{PackageId: "pkg.one"}},
		{Id: "svc-2", Baseline: &view.Baseline{PackageId: "pkg.two"}},
	}

	err := s.validatePreviousVersion(context.Background(), services, "2024.3")

	customErr, ok := err.(*exception.CustomError)
	if !ok {
		t.Fatalf("error = %v, want *exception.CustomError", err)
	}
	if customErr.Status != http.StatusFailedDependency || customErr.Code != exception.PreviousVersionLookupFailed {
		t.Errorf("status = %d, code = %q", customErr.Status, customErr.Code)
	}
	// Error() substitutes Params into Message, so it covers both client-visible fields.
	want := "Failed to get previous version '2024.3' of packages: pkg.one, pkg.two"
	if customErr.Error() != want {
		t.Errorf("message = %q, want %q", customErr.Error(), want)
	}
	if !strings.Contains(customErr.Debug, internalErr) {
		t.Errorf("debug = %q, want it to contain %q", customErr.Debug, internalErr)
	}
}

func TestValidatePreviousVersionKeepsCustomLookupError(t *testing.T) {
	authErr := &exception.CustomError{Status: http.StatusFailedDependency, Code: exception.NoApihubAccess}
	s := &snapshotServiceImpl{apihubClient: &getSnapshotApihubClient{versionErr: authErr}}
	services := []view.Service{{Id: "svc", Baseline: &view.Baseline{PackageId: "pkg"}}}

	// The responder uses a type assertion, so the error must be returned unwrapped.
	if err := s.validatePreviousVersion(context.Background(), services, "2024.3"); err != authErr {
		t.Fatalf("error = %v, want the original custom error", err)
	}
}

func TestFilterServicePromoteFailsForSelectedServiceWithoutBaseline(t *testing.T) {
	services := []view.Service{{Id: "svc", Documents: []view.Document{{}}}}

	_, err := filterService(services, []string{"svc"}, true)

	var customErr *exception.CustomError
	if !errors.As(err, &customErr) || customErr.Code != exception.BaselineNotFound {
		t.Fatalf("error = %v, want code %q", err, exception.BaselineNotFound)
	}
}
