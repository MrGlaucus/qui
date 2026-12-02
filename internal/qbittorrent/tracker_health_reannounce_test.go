// Copyright (c) 2025-2026, s0up and the autobrr contributors.
// SPDX-License-Identifier: GPL-2.0-or-later

package qbittorrent

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func pendingTrackerHealthRefreshes(sm *SyncManager) int {
	sm.trackerHealthMu.RLock()
	defer sm.trackerHealthMu.RUnlock()

	return len(sm.trackerHealthDebounce)
}

func TestScheduleTrackerHealthRefreshCollapsesABurst(t *testing.T) {
	sm := NewSyncManager(nil, nil)
	sm.trackerHealthReannounce = time.Hour // keep the timer pending for the assertion

	for range 5 {
		sm.scheduleTrackerHealthRefresh(7)
	}

	require.Equal(t, 1, pendingTrackerHealthRefreshes(sm), "a burst of reannounces must schedule one refresh per instance")
}

func TestScheduleTrackerHealthRefreshClearsItsEntryAfterFiring(t *testing.T) {
	sm := NewSyncManager(nil, nil)
	sm.trackerHealthReannounce = 20 * time.Millisecond

	sm.scheduleTrackerHealthRefresh(7)
	require.Equal(t, 1, pendingTrackerHealthRefreshes(sm))

	require.Eventually(t, func() bool {
		return pendingTrackerHealthRefreshes(sm) == 0
	}, time.Second, 10*time.Millisecond, "the pending refresh must be dropped once it runs")

	// The instance was never started, so the refresh must skip rather than touch
	// a cache that belongs to no running loop.
	require.Nil(t, sm.GetTrackerHealthCounts(7))
}

func TestStopTrackerHealthRefreshDropsAPendingRefresh(t *testing.T) {
	sm := NewSyncManager(nil, nil)
	sm.trackerHealthReannounce = time.Hour

	sm.scheduleTrackerHealthRefresh(7)
	require.Equal(t, 1, pendingTrackerHealthRefreshes(sm))

	sm.StopTrackerHealthRefresh(7)
	require.Zero(t, pendingTrackerHealthRefreshes(sm), "a stopped instance must not keep a pending refresh")
}
