// Copyright (c) 2025-2026, s0up and the autobrr contributors.
// SPDX-License-Identifier: GPL-2.0-or-later

package automations

import (
	"testing"

	qbt "github.com/autobrr/go-qbittorrent"
)

func TestEvaluateCondition_FreeSpacePercent(t *testing.T) {
	torrent := qbt.Torrent{Name: "Synthetic.Release.2024", Category: "movies"}

	tests := []struct {
		name     string
		cond     *RuleCondition
		ctx      *EvalContext
		expected bool
	}{
		{
			name:     "compares the free share against the threshold",
			cond:     &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorLessThan, Value: "0.6"},
			ctx:      &EvalContext{FreeSpace: 50, TotalSpace: 100},
			expected: true,
		},
		{
			name:     "does not match when the share is above the threshold",
			cond:     &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorLessThan, Value: "0.4"},
			ctx:      &EvalContext{FreeSpace: 50, TotalSpace: 100},
			expected: false,
		},
		{
			name:     "counts the projected space to clear",
			cond:     &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorGreaterThanOrEqual, Value: "0.5"},
			ctx:      &EvalContext{FreeSpace: 10, SpaceToClear: 40, TotalSpace: 100},
			expected: true,
		},
		{
			name:     "accepts the legacy 0-100 scale",
			cond:     &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorLessThanOrEqual, Value: "50"},
			ctx:      &EvalContext{FreeSpace: 50, TotalSpace: 100},
			expected: true,
		},
		{
			name:     "clamps a free space larger than the configured total",
			cond:     &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorEqual, Value: "1"},
			ctx:      &EvalContext{FreeSpace: 200, TotalSpace: 100},
			expected: true,
		},
		{
			name: "supports between",
			cond: &RuleCondition{
				Field:    FieldFreeSpacePercent,
				Operator: OperatorBetween,
				MinValue: ptrFloat(0.2),
				MaxValue: ptrFloat(0.6),
			},
			ctx:      &EvalContext{FreeSpace: 50, TotalSpace: 100},
			expected: true,
		},
		{
			name:     "never matches without a configured total",
			cond:     &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorLessThan, Value: "0.9"},
			ctx:      &EvalContext{FreeSpace: 50},
			expected: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := EvaluateConditionWithContext(tc.cond, torrent, tc.ctx, 0); got != tc.expected {
				t.Fatalf("expected %v, got %v", tc.expected, got)
			}
		})
	}
}

func TestEvaluateCondition_FreeSpacePercentSkippedWithoutTotal(t *testing.T) {
	torrent := qbt.Torrent{Name: "Synthetic.Release.2024", Category: "movies"}

	percent := func() *RuleCondition {
		return &RuleCondition{Field: FieldFreeSpacePercent, Operator: OperatorLessThan, Value: "0.5"}
	}

	t.Run("AND group keeps its other conditions", func(t *testing.T) {
		cond := &RuleCondition{
			Operator: OperatorAnd,
			Conditions: []*RuleCondition{
				{Field: FieldCategory, Operator: OperatorEqual, Value: "movies"},
				percent(),
			},
		}
		if !EvaluateConditionWithContext(cond, torrent, &EvalContext{}, 0) {
			t.Fatal("expected the remaining AND conditions to decide the rule")
		}
	})

	t.Run("AND group still fails on a real mismatch", func(t *testing.T) {
		cond := &RuleCondition{
			Operator: OperatorAnd,
			Conditions: []*RuleCondition{
				{Field: FieldCategory, Operator: OperatorEqual, Value: "tv"},
				percent(),
			},
		}
		if EvaluateConditionWithContext(cond, torrent, &EvalContext{}, 0) {
			t.Fatal("expected the category mismatch to fail the group")
		}
	})

	t.Run("OR group keeps its other branches", func(t *testing.T) {
		cond := &RuleCondition{
			Operator: OperatorOr,
			Conditions: []*RuleCondition{
				percent(),
				{Field: FieldCategory, Operator: OperatorEqual, Value: "movies"},
			},
		}
		if !EvaluateConditionWithContext(cond, torrent, &EvalContext{}, 0) {
			t.Fatal("expected the remaining OR branch to match")
		}
	})

	t.Run("negation does not turn a skipped condition into a match", func(t *testing.T) {
		cond := percent()
		cond.Negate = true
		if EvaluateConditionWithContext(cond, torrent, &EvalContext{}, 0) {
			t.Fatal("expected a skipped condition to stay false under negation")
		}
	})

	t.Run("a configured total evaluates normally", func(t *testing.T) {
		if !EvaluateConditionWithContext(percent(), torrent, &EvalContext{FreeSpace: 10, TotalSpace: 100}, 0) {
			t.Fatal("expected the condition to evaluate once a total is configured")
		}
	})
}

func ptrFloat(v float64) *float64 {
	return &v
}
