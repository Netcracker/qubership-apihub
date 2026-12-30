package cache

import (
	"context"
	"encoding/gob"
	"fmt"
	"net"
	"strconv"
	"sync"
	"time"

	sysconfig "github.com/Netcracker/qubership-apihub/backend/portal-backend/config"
	"github.com/buraksezer/olric"
	discovery "github.com/buraksezer/olric-cloud-plugin/lib"
	"github.com/buraksezer/olric/config"
	log "github.com/sirupsen/logrus"
)

type OlricProvider interface {
	Get() *olric.Olric
	GetBindAddr() string
	// Shutdown makes the node leave the Olric cluster and stops its background servers.
	Shutdown(ctx context.Context) error
}

type olricProviderImpl struct {
	wg     sync.WaitGroup
	cfg    *config.Config
	olricC *olric.Olric
}

func NewOlricProvider(olricConfig sysconfig.OlricConfig) (OlricProvider, error) {
	prov := &olricProviderImpl{wg: sync.WaitGroup{}}

	var err error
	gob.Register(map[string]interface{}{})
	prov.cfg, err = getConfig(olricConfig)
	if err != nil {
		return nil, err
	}

	prov.wg.Add(1)

	prov.cfg.Started = prov.startCallback

	prov.olricC, err = olric.New(prov.cfg)
	if err != nil {
		return nil, err
	}

	go func() {
		err = prov.olricC.Start()
		if err != nil {
			log.Panicf("Olric cache node cannot be started. Error: %s", err.Error())
		}
	}()

	return prov, nil
}

func (op *olricProviderImpl) startCallback() {
	op.wg.Done()
}

func (op *olricProviderImpl) Get() *olric.Olric {
	op.wg.Wait()
	return op.olricC
}

func (op *olricProviderImpl) GetBindAddr() string {
	op.wg.Wait()
	return op.cfg.BindAddr
}

func (op *olricProviderImpl) Shutdown(ctx context.Context) error {
	return op.olricC.Shutdown(ctx)
}

func getConfig(olricConfig sysconfig.OlricConfig) (*config.Config, error) {
	mode := olricConfig.DiscoveryMode
	switch mode {
	case "lan":
		log.Info("Olric run in cloud mode")
		cfg := config.New(mode)

		cfg.LogLevel = "WARN"
		cfg.LogVerbosity = 2

		namespace := olricConfig.Namespace
		if namespace == "" {
			return nil, fmt.Errorf("namespace is not set")
		}

		cloudDiscovery := &discovery.CloudDiscovery{}
		cfg.ServiceDiscovery = map[string]interface{}{
			"plugin":   cloudDiscovery,
			"provider": "k8s",
			"args":     fmt.Sprintf("namespace=%s label_selector=\"%s\"", namespace, "olric-cluster=apihub"), // select pods with label "olric-cluster=apihub"
		}

		// TODO: try to get from replica set via kube client
		replicaCount := olricConfig.ReplicaCount
		log.Infof("replicaCount is set to %d", replicaCount)

		cfg.PartitionCount = uint64(replicaCount * 4)
		cfg.ReplicaCount = replicaCount

		cfg.MemberCountQuorum = int32(replicaCount)
		cfg.BootstrapTimeout = 60 * time.Second
		cfg.MaxJoinAttempts = 60

		return cfg, nil
	case "local":
		log.Info("Olric run in local mode")
		cfg := config.New(mode)

		cfg.LogLevel = "WARN"
		cfg.LogVerbosity = 2

		bindAddr := olricConfig.BindAddr
		bindPort, err := getLocalPort(bindAddr, olricConfig.BindPort)
		if err != nil {
			return nil, fmt.Errorf("select local Olric port: %w", err)
		}
		memberlistPort, err := getLocalPort(bindAddr, olricConfig.MemberlistPort)
		if err != nil {
			return nil, fmt.Errorf("select local Memberlist port: %w", err)
		}
		cfg.BindAddr = bindAddr
		cfg.BindPort = bindPort
		cfg.MemberlistConfig.BindAddr = bindAddr
		cfg.MemberlistConfig.BindPort = memberlistPort
		cfg.PartitionCount = 5

		return cfg, nil
	default:
		log.Warnf("Unknown olric discovery mode %s. Will use default \"local\" mode", mode)
		return config.New("local"), nil
	}
}

func getLocalPort(bindAddr string, configuredPort int) (int, error) {
	ln, err := net.Listen("tcp", net.JoinHostPort(bindAddr, strconv.Itoa(configuredPort)))
	if err != nil {
		// Port 0 lets the OS select a free port or report that the address cannot be bound.
		ln, err = net.Listen("tcp", net.JoinHostPort(bindAddr, "0"))
		if err != nil {
			return 0, err
		}
	}
	port := ln.Addr().(*net.TCPAddr).Port
	return port, ln.Close()
}
