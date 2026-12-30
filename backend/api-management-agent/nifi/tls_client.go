package nifi

import (
	"crypto/tls"
	"crypto/x509"
	"fmt"
	"net/http"
	"os"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
)

func newHTTPClient(settings Settings) (*http.Client, error) {
	if settings.HTTPClient != nil {
		return settings.HTTPClient, nil
	}
	tlsConfig, err := tlsConfigFor(settings)
	if err != nil {
		return nil, err
	}
	transport := utils.NewPooledTransport(tlsConfig)
	timeout := settings.RequestTimeout
	if timeout <= 0 {
		timeout = defaultRequestTimeout
	}
	return &http.Client{Transport: transport, Timeout: timeout}, nil
}

func tlsConfigFor(settings Settings) (*tls.Config, error) {
	caPEM, err := os.ReadFile(settings.CaCertFile)
	if err != nil {
		return nil, fmt.Errorf("read CA file: %w", err)
	}
	pool := x509.NewCertPool()
	if ok := pool.AppendCertsFromPEM(caPEM); !ok {
		return nil, fmt.Errorf("parse CA file")
	}
	clientCert, err := tls.LoadX509KeyPair(settings.TlsCertFile, settings.TlsKeyFile)
	if err != nil {
		return nil, fmt.Errorf("load client certificate: %w", err)
	}
	cfg := &tls.Config{
		RootCAs:      pool,
		Certificates: []tls.Certificate{clientCert},
		MinVersion:   tls.VersionTLS12,
	}
	if settings.Insecure {
		cfg.InsecureSkipVerify = true
	}
	return cfg, nil
}
