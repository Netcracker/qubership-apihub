package service

import (
	"fmt"
	"time"

	"github.com/buraksezer/olric"
	olricclient "github.com/buraksezer/olric/client"
	"github.com/buraksezer/olric/config"
	"github.com/buraksezer/olric/stats"
	log "github.com/sirupsen/logrus"
)

const (
	membershipTickInterval  = time.Second
	membershipPauseLimit    = 3 * time.Second
	membershipCheckEvery    = 5
	membershipClientTimeout = 3 * time.Second

	reasonProcessPause      = "process pause detected"
	reasonMemberDisappeared = "cluster member disappeared from the local member list without confirmation from remaining members"
)

type olricClusterStats interface {
	OwnStats() (stats.Stats, error)
	MemberStats(addr string) (stats.Stats, error)
}

type olricClusterStatsImpl struct {
	olricC *olric.Olric
	client *olricclient.Client
}

func newOlricClusterStats(olricC *olric.Olric) (*olricClusterStatsImpl, error) {
	cc := config.NewClient()
	cc.DialTimeout = membershipClientTimeout
	cc.ReadTimeout = membershipClientTimeout
	cc.WriteTimeout = membershipClientTimeout
	cc.PoolTimeout = membershipClientTimeout

	// client.New rejects an empty Servers slice even though Stats targets an explicit member address.
	c, err := olricclient.New(&olricclient.Config{
		Servers: []string{"127.0.0.1:0"},
		Client:  cc,
	})
	if err != nil {
		return nil, err
	}
	return &olricClusterStatsImpl{
		olricC: olricC,
		client: c,
	}, nil
}

func (o *olricClusterStatsImpl) OwnStats() (stats.Stats, error) {
	return o.olricC.Stats()
}

func (o *olricClusterStatsImpl) MemberStats(addr string) (stats.Stats, error) {
	return o.client.Stats(addr)
}

type olricMembershipMonitor struct {
	cluster      olricClusterStats
	markReady    func()
	markNotReady func(reason string)
	knownMembers map[stats.MemberID]stats.Member
}

func (m *olricMembershipMonitor) run() {
	m.checkMembership()
	lastTick := time.Now()

	ticker := time.NewTicker(membershipTickInterval)
	defer ticker.Stop()

	ticks := 0
	for range ticker.C {
		if time.Since(lastTick) > membershipPauseLimit {
			m.markNotReady(reasonProcessPause)
		}
		ticks++
		if ticks >= membershipCheckEvery {
			ticks = 0
			m.checkMembership()
		}
		lastTick = time.Now()
	}
}

func (m *olricMembershipMonitor) checkMembership() {
	own, err := m.cluster.OwnStats()
	if err != nil {
		m.markNotReady(fmt.Sprintf("failed to read local Olric stats: %v", err))
		return
	}

	var disappeared []stats.MemberID
	for id := range m.knownMembers {
		if _, ok := own.ClusterMembers[id]; !ok {
			disappeared = append(disappeared, id)
		}
	}
	m.knownMembers = own.ClusterMembers

	selfID := stats.MemberID(own.Member.ID)
	var otherMembers, missingSelf int
	var anyAnswered, disappearedStillListed bool
	for id, member := range own.ClusterMembers {
		if id == selfID {
			continue
		}
		otherMembers++
		memberStats, err := m.cluster.MemberStats(member.Name)
		if err != nil {
			log.Warnf("Version events readiness check: failed to read stats from cluster member %s: %v", member.Name, err)
			continue
		}
		anyAnswered = true
		if _, ok := memberStats.ClusterMembers[selfID]; !ok {
			missingSelf++
		}
		for _, goneID := range disappeared {
			if _, ok := memberStats.ClusterMembers[goneID]; ok {
				disappearedStillListed = true
				break
			}
		}
	}

	if missingSelf > 0 {
		m.markNotReady(fmt.Sprintf("%d of %d cluster members do not list this instance as a member", missingSelf, otherMembers))
		return
	}
	if len(disappeared) > 0 && (!anyAnswered || disappearedStillListed) {
		m.markNotReady(reasonMemberDisappeared)
	}
	m.markReady()
}
