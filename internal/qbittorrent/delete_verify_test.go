// Copyright (c) 2025-2026, s0up and the autobrr contributors.
// SPDX-License-Identifier: GPL-2.0-or-later

package qbittorrent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	qbt "github.com/autobrr/go-qbittorrent"
	"github.com/stretchr/testify/require"
)

// newDeleteVerifyClient serves torrents/info from a handler that reports the
// hashes still present, so the delete poll can run without a real qBittorrent.
func newDeleteVerifyClient(t *testing.T, present func(call int) []string) (*qbt.Client, *atomic.Int32) {
	t.Helper()

	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v2/torrents/info" {
			http.NotFound(w, r)
			return
		}

		type torrent struct {
			Hash string `json:"hash"`
			Name string `json:"name"`
		}

		hashes := present(int(calls.Add(1)))
		torrents := make([]torrent, 0, len(hashes))
		for _, hash := range hashes {
			torrents = append(torrents, torrent{Hash: hash, Name: "torrent-" + hash})
		}

		payload, err := json.Marshal(torrents)
		require.NoError(t, err)

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(payload)
	}))
	t.Cleanup(srv.Close)

	return qbt.NewClient(qbt.Config{Host: srv.URL, Timeout: 5}), &calls
}

func TestWaitForTorrentsRemovedReturnsOnFirstLookup(t *testing.T) {
	client, calls := newDeleteVerifyClient(t, func(int) []string { return nil })

	require.Empty(t, waitForTorrentsRemoved(context.Background(), client, []string{"aaa"}), "a removed torrent must not be reported back")
	require.EqualValues(t, 1, calls.Load(), "a delete that already landed must not poll again")
}

func TestWaitForTorrentsRemovedPollsUntilEveryHashIsGone(t *testing.T) {
	client, calls := newDeleteVerifyClient(t, func(call int) []string {
		if call < 3 {
			return []string{"aaa", "bbb"}
		}
		return nil
	})

	require.Empty(t, waitForTorrentsRemoved(context.Background(), client, []string{"aaa", "bbb"}), "torrents that disappear while polling are deleted")
	require.EqualValues(t, 3, calls.Load(), "the poll must stop as soon as the instance reports the hashes gone")
}

func TestWaitForTorrentsRemovedReportsSurvivors(t *testing.T) {
	client, _ := newDeleteVerifyClient(t, func(int) []string { return []string{"bbb"} })

	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()

	require.Equal(t, []string{"bbb"}, waitForTorrentsRemoved(ctx, client, []string{"aaa", "bbb"}), "a torrent the instance still reports must be surfaced to the caller")
}

func TestWaitForTorrentsRemovedWithoutHashesSkipsLookup(t *testing.T) {
	client, calls := newDeleteVerifyClient(t, func(int) []string { return []string{"aaa"} })

	require.Empty(t, waitForTorrentsRemoved(context.Background(), client, nil))
	require.Zero(t, calls.Load(), "an empty delete must not hit the instance")
}
