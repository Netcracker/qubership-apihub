package service

import (
	"errors"
	"strings"
	"testing"

	"github.com/buraksezer/olric/stats"
)

type fakeOlricClusterStats struct {
	ownStats    stats.Stats
	ownErr      error
	memberStats map[string]stats.Stats
	memberErrs  map[string]error
}

func (f *fakeOlricClusterStats) OwnStats() (stats.Stats, error) {
	return f.ownStats, f.ownErr
}

func (f *fakeOlricClusterStats) MemberStats(addr string) (stats.Stats, error) {
	if err, ok := f.memberErrs[addr]; ok {
		return stats.Stats{}, err
	}
	return f.memberStats[addr], nil
}

func memberMap(members ...stats.Member) map[stats.MemberID]stats.Member {
	m := make(map[stats.MemberID]stats.Member, len(members))
	for _, member := range members {
		m[stats.MemberID(member.ID)] = member
	}
	return m
}

func TestOlricMembershipMonitor_MemberMissingSelfReportsNotReady(t *testing.T) {
	self := stats.Member{ID: 1, Name: "10.0.0.1:3320"}
	peerA := stats.Member{ID: 2, Name: "10.0.0.2:3320"}
	peerB := stats.Member{ID: 3, Name: "10.0.0.3:3320"}

	cluster := &fakeOlricClusterStats{
		ownStats: stats.Stats{
			Member:         self,
			ClusterMembers: memberMap(self, peerA, peerB),
		},
		memberStats: map[string]stats.Stats{
			peerA.Name: {Member: peerA, ClusterMembers: memberMap(self, peerA, peerB)},
			peerB.Name: {Member: peerB, ClusterMembers: memberMap(peerA, peerB)},
		},
	}

	var notReadyReason string
	var readyCalls int
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { readyCalls++ },
		markNotReady: func(reason string) { notReadyReason = reason },
	}

	monitor.checkMembership()

	if readyCalls != 0 {
		t.Fatalf("expected no ready transition, got %d", readyCalls)
	}
	const want = "1 of 2 cluster members do not list this instance as a member"
	if notReadyReason != want {
		t.Fatalf("expected reason %q, got %q", want, notReadyReason)
	}
}

func TestOlricMembershipMonitor_UnreachableMemberIsSkipped(t *testing.T) {
	self := stats.Member{ID: 1, Name: "10.0.0.1:3320"}
	peerA := stats.Member{ID: 2, Name: "10.0.0.2:3320"}
	peerB := stats.Member{ID: 3, Name: "10.0.0.3:3320"}

	cluster := &fakeOlricClusterStats{
		ownStats: stats.Stats{
			Member:         self,
			ClusterMembers: memberMap(self, peerA, peerB),
		},
		memberStats: map[string]stats.Stats{
			peerA.Name: {Member: peerA, ClusterMembers: memberMap(self, peerA)},
		},
		memberErrs: map[string]error{
			peerB.Name: errors.New("dial tcp 10.0.0.3:3320: i/o timeout"),
		},
	}

	var readyCalls, notReadyCalls int
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { readyCalls++ },
		markNotReady: func(string) { notReadyCalls++ },
	}

	monitor.checkMembership()

	if notReadyCalls != 0 {
		t.Fatalf("expected no not-ready transition, got %d", notReadyCalls)
	}
	if readyCalls != 1 {
		t.Fatalf("expected 1 ready transition, got %d", readyCalls)
	}
}

func TestOlricMembershipMonitor_DisappearedMemberConfirmedByRemainingMemberKeepsStreamsOpen(t *testing.T) {
	self := stats.Member{ID: 1, Name: "10.0.0.1:3320"}
	peerA := stats.Member{ID: 2, Name: "10.0.0.2:3320"}
	peerB := stats.Member{ID: 3, Name: "10.0.0.3:3320"}
	peerC := stats.Member{ID: 4, Name: "10.0.0.4:3320"}

	cluster := &fakeOlricClusterStats{
		ownStats: stats.Stats{
			Member:         self,
			ClusterMembers: memberMap(self, peerA, peerB, peerC),
		},
		memberStats: map[string]stats.Stats{
			peerA.Name: {Member: peerA, ClusterMembers: memberMap(self, peerA, peerB, peerC)},
			peerB.Name: {Member: peerB, ClusterMembers: memberMap(self, peerA, peerB, peerC)},
			peerC.Name: {Member: peerC, ClusterMembers: memberMap(self, peerA, peerB, peerC)},
		},
	}

	var readyCalls, notReadyCalls int
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { readyCalls++ },
		markNotReady: func(string) { notReadyCalls++ },
	}

	monitor.checkMembership()

	cluster.ownStats.ClusterMembers = memberMap(self, peerA, peerB)
	cluster.memberStats[peerA.Name] = stats.Stats{Member: peerA, ClusterMembers: memberMap(self, peerA, peerB)}
	cluster.memberErrs = map[string]error{
		peerB.Name: errors.New("dial tcp 10.0.0.3:3320: i/o timeout"),
	}
	monitor.checkMembership()

	if notReadyCalls != 0 {
		t.Fatalf("expected no not-ready transition when remaining member confirms leave, got %d", notReadyCalls)
	}
	if readyCalls != 2 {
		t.Fatalf("expected 2 ready transitions, got %d", readyCalls)
	}
}

func TestOlricMembershipMonitor_DisappearedMemberStillListedByRemainingMemberClosesStreams(t *testing.T) {
	self := stats.Member{ID: 1, Name: "10.0.0.1:3320"}
	peerA := stats.Member{ID: 2, Name: "10.0.0.2:3320"}
	peerB := stats.Member{ID: 3, Name: "10.0.0.3:3320"}
	peerC := stats.Member{ID: 4, Name: "10.0.0.4:3320"}

	cluster := &fakeOlricClusterStats{
		ownStats: stats.Stats{
			Member:         self,
			ClusterMembers: memberMap(self, peerA, peerB, peerC),
		},
		memberStats: map[string]stats.Stats{
			peerA.Name: {Member: peerA, ClusterMembers: memberMap(self, peerA, peerB, peerC)},
			peerB.Name: {Member: peerB, ClusterMembers: memberMap(self, peerA, peerB, peerC)},
			peerC.Name: {Member: peerC, ClusterMembers: memberMap(self, peerA, peerB, peerC)},
		},
	}

	var events []string
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { events = append(events, "ready") },
		markNotReady: func(reason string) { events = append(events, "notReady:"+reason) },
	}

	monitor.checkMembership()
	events = nil

	cluster.ownStats.ClusterMembers = memberMap(self, peerA, peerB)
	cluster.memberStats[peerA.Name] = stats.Stats{Member: peerA, ClusterMembers: memberMap(self, peerA, peerB)}
	monitor.checkMembership()

	want := []string{"notReady:" + reasonMemberDisappeared, "ready"}
	if len(events) != len(want) || events[0] != want[0] || events[1] != want[1] {
		t.Fatalf("expected callbacks %v, got %v", want, events)
	}
}

func TestOlricMembershipMonitor_DisappearedMemberWithNoRemainingMembersClosesStreams(t *testing.T) {
	self := stats.Member{ID: 1, Name: "10.0.0.1:3320"}
	peerA := stats.Member{ID: 2, Name: "10.0.0.2:3320"}

	cluster := &fakeOlricClusterStats{
		ownStats: stats.Stats{
			Member:         self,
			ClusterMembers: memberMap(self, peerA),
		},
		memberStats: map[string]stats.Stats{
			peerA.Name: {Member: peerA, ClusterMembers: memberMap(self, peerA)},
		},
	}

	var notReadyReason string
	var readyCalls int
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { readyCalls++ },
		markNotReady: func(reason string) { notReadyReason = reason },
	}

	monitor.checkMembership()

	cluster.ownStats.ClusterMembers = memberMap(self)
	monitor.checkMembership()

	if notReadyReason != reasonMemberDisappeared {
		t.Fatalf("expected reason %q, got %q", reasonMemberDisappeared, notReadyReason)
	}
	if readyCalls != 2 {
		t.Fatalf("expected 2 ready transitions, got %d", readyCalls)
	}
}

func TestOlricMembershipMonitor_DisappearedMemberWithUnreachableRemainingMemberClosesStreams(t *testing.T) {
	self := stats.Member{ID: 1, Name: "10.0.0.1:3320"}
	peerA := stats.Member{ID: 2, Name: "10.0.0.2:3320"}
	peerB := stats.Member{ID: 3, Name: "10.0.0.3:3320"}

	cluster := &fakeOlricClusterStats{
		ownStats: stats.Stats{
			Member:         self,
			ClusterMembers: memberMap(self, peerA, peerB),
		},
		memberStats: map[string]stats.Stats{
			peerA.Name: {Member: peerA, ClusterMembers: memberMap(self, peerA, peerB)},
			peerB.Name: {Member: peerB, ClusterMembers: memberMap(self, peerA, peerB)},
		},
	}

	var notReadyReason string
	var readyCalls int
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { readyCalls++ },
		markNotReady: func(reason string) { notReadyReason = reason },
	}

	monitor.checkMembership()

	cluster.ownStats.ClusterMembers = memberMap(self, peerA)
	cluster.memberErrs = map[string]error{
		peerA.Name: errors.New("dial tcp 10.0.0.2:3320: i/o timeout"),
	}
	monitor.checkMembership()

	if notReadyReason != reasonMemberDisappeared {
		t.Fatalf("expected reason %q, got %q", reasonMemberDisappeared, notReadyReason)
	}
	if readyCalls != 2 {
		t.Fatalf("expected 2 ready transitions, got %d", readyCalls)
	}
}

func TestOlricMembershipMonitor_OwnStatsErrorReportsNotReady(t *testing.T) {
	cluster := &fakeOlricClusterStats{
		ownErr: errors.New("cluster is not operable"),
	}

	var notReadyReason string
	var readyCalls int
	monitor := &olricMembershipMonitor{
		cluster:      cluster,
		markReady:    func() { readyCalls++ },
		markNotReady: func(reason string) { notReadyReason = reason },
	}

	monitor.checkMembership()

	if readyCalls != 0 {
		t.Fatalf("expected no ready transition, got %d", readyCalls)
	}
	if !strings.Contains(notReadyReason, "cluster is not operable") {
		t.Fatalf("expected error in reason, got %q", notReadyReason)
	}
}
