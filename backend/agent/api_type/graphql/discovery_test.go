package graphql

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/agent/view"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDiscoverDocumentsGraphqlConfigXApiKind(t *testing.T) {
	const (
		configPath = "/schema/domains"
		schemaPath = "/schema"
		xApiKind   = "no-BWC"
	)

	cases := []struct {
		name   string
		config string
	}{
		{
			name:   "single url",
			config: fmt.Sprintf(`{"name":"core-service","url":%q,"x-api-kind":%q}`, schemaPath, xApiKind),
		},
		{
			name:   "multiple urls",
			config: fmt.Sprintf(`{"urls":[{"name":"core-service","url":%q,"x-api-kind":%q}]}`, schemaPath, xApiKind),
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case configPath:
					fmt.Fprint(w, tc.config)
				case schemaPath:
					fmt.Fprint(w, "type Query { version: String }")
				default:
					http.NotFound(w, r)
				}
			}))
			defer srv.Close()

			docs, _, err := NewGraphqlDiscoveryRunner().DiscoverDocuments(
				srv.URL,
				view.DocumentDiscoveryUrls{GraphqlConfig: []string{configPath}},
				time.Second,
			)
			require.NoError(t, err)
			require.Len(t, docs, 1)
			assert.Equal(t, xApiKind, docs[0].XApiKind)
		})
	}
}
