import type { ScriptTask } from "@/types/script-tasks"

export type ScriptTaskState = "paused" | "manual" | "oneShot" | "stalled" | "normal"

export function scriptTaskState(task: ScriptTask, nowSeconds: number): ScriptTaskState {
  if (!task.enabled) {
    return "paused"
  }
  if (task.interval_seconds === 0 && task.run_at === 0) {
    return "manual"
  }
  if (task.run_at > 0 && task.next_run === 0) {
    return "oneShot"
  }
  if (task.next_run <= 0) {
    return "stalled"
  }
  const grace = Math.max(30, task.interval_seconds * 2)
  if (task.next_run < nowSeconds - grace) {
    return "stalled"
  }
  return "normal"
}

export function scriptRunTrigger(trigger: string | undefined, dryRun: boolean): "scheduled" | "manual" | "dryRun" | "unknown" {
  if (trigger === "scheduled" || trigger === "manual") {
    return trigger
  }
  if (trigger === "dry-run" || dryRun) {
    return "dryRun"
  }
  return "unknown"
}
