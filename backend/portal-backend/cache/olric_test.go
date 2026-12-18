package cache

import (
	"net"
	"strconv"
	"testing"

	sysconfig "github.com/Netcracker/qubership-apihub/backend/portal-backend/config"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetLocalOlricConfig(t *testing.T) {
	const loopbackAddr = "127.0.0.1"
	const otherLoopbackAddr = "127.0.0.2"
	bindPort := reserveTCPPort(t, loopbackAddr)
	memberlistPort := reserveTCPPort(t, loopbackAddr)

	tests := []struct {
		name      string
		bindAddr  string
		portsBusy bool
	}{
		{name: "wildcard bind", bindAddr: "0.0.0.0", portsBusy: true},
		{name: "loopback bind with conflicts", bindAddr: loopbackAddr, portsBusy: true},
		{name: "loopback bind without conflicts", bindAddr: otherLoopbackAddr},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if tt.bindAddr == otherLoopbackAddr {
				ln, err := net.Listen("tcp", net.JoinHostPort(otherLoopbackAddr, "0"))
				if err != nil {
					t.Skipf("Second loopback address is unavailable: %v", err)
				}
				require.NoError(t, ln.Close())
			}

			cfg, err := getConfig(sysconfig.OlricConfig{
				DiscoveryMode:  "local",
				BindAddr:       tt.bindAddr,
				BindPort:       bindPort,
				MemberlistPort: memberlistPort,
			})
			require.NoError(t, err)
			assert.Equal(t, tt.bindAddr, cfg.BindAddr)
			assert.Equal(t, tt.bindAddr, cfg.MemberlistConfig.BindAddr)
			if tt.portsBusy {
				assert.NotEqual(t, bindPort, cfg.BindPort)
				assert.NotEqual(t, memberlistPort, cfg.MemberlistConfig.BindPort)
				for _, port := range []int{cfg.BindPort, cfg.MemberlistConfig.BindPort} {
					require.Positive(t, port)
					ln, err := net.Listen("tcp", net.JoinHostPort(tt.bindAddr, strconv.Itoa(port)))
					require.NoError(t, err)
					require.NoError(t, ln.Close())
				}
			} else {
				assert.Equal(t, bindPort, cfg.BindPort)
				assert.Equal(t, memberlistPort, cfg.MemberlistConfig.BindPort)
			}
		})
	}
}

func reserveTCPPort(t *testing.T, bindAddr string) int {
	t.Helper()
	ln, err := net.Listen("tcp", net.JoinHostPort(bindAddr, "0"))
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, ln.Close()) })
	return ln.Addr().(*net.TCPAddr).Port
}
