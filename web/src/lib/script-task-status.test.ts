import { describe, expect, it } from "vitest"

import { scriptRunTrigger, scriptTaskState, type ScriptTaskState } from "./script-task-status"
import type { ScriptTask } from "@/types/script-tasks"

const now = 1_795_790_000

function task(overrides: Partial<ScriptTask> = {}): ScriptTask {
  return {
    id: "task",
    name: "Task",
    script_id: "script",
    enabled: true,
    instance_ids: [1],
    all_instances: false,
    tracker_domains: [],
    parameters: {},
    interval_seconds: 10,
    timeout_seconds: 60,
    run_at: 0,
    permissions: [],
    next_run: now + 5,
    ...overrides,
  }
}

describe("scriptTaskState", () => {
  const cases: Array<{ name: string; task: ScriptTask; want: ScriptTaskState }> = [
    { name: "disabled", task: task({ enabled: false }), want: "paused" },
    { name: "manual", task: task({ interval_seconds: 0 }), want: "manual" },
    { name: "one-shot done", task: task({ interval_seconds: 0, run_at: now - 10, next_run: 0 }), want: "oneShot" },
    { name: "overdue next run", task: task({ next_run: now - 31 }), want: "stalled" },
    { name: "zero next run", task: task({ next_run: 0 }), want: "stalled" },
    { name: "small delay within grace", task: task({ next_run: now - 10 }), want: "normal" },
    { name: "on schedule", task: task(), want: "normal" },
  ]
  for (const testCase of cases) {
    it(testCase.name, () => {
      expect(scriptTaskState(testCase.task, now)).toBe(testCase.want)
    })
  }
})

describe("scriptRunTrigger", () => {
  it("maps backend values and legacy dry runs", () => {
    expect(scriptRunTrigger("scheduled", false)).toBe("scheduled")
    expect(scriptRunTrigger("manual", false)).toBe("manual")
    expect(scriptRunTrigger("dry-run", true)).toBe("dryRun")
    expect(scriptRunTrigger(undefined, true)).toBe("dryRun")
    expect(scriptRunTrigger(undefined, false)).toBe("unknown")
  })
})
