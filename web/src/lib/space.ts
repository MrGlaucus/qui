/*
 * Copyright (c) 2025-2026, s0up and the autobrr contributors.
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

// Capacity is entered in decimal GB because that is what drive vendors print on
// the box. The stored value is bytes, which keeps the free-space ratio exact.
const BYTES_PER_GB = 1_000_000_000

/** Converts a GB input to bytes. Blank or invalid input yields undefined. */
export function gbToBytes(value: string | undefined): number | undefined {
  const trimmed = (value ?? "").trim()
  if (trimmed === "") return undefined
  const gb = Number(trimmed)
  if (!Number.isFinite(gb) || gb < 0) return undefined
  return Math.round(gb * BYTES_PER_GB)
}

/** Renders stored bytes as a GB input value, or "" when unconfigured. */
export function bytesToGbInput(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return ""
  const gb = bytes / BYTES_PER_GB
  return Number.isInteger(gb) ? String(gb) : String(Number(gb.toFixed(2)))
}
