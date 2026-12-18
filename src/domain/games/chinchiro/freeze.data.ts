export type FreezePattern = "signature_kiss" | "shatter" | "hip_signature";

export const FREEZE_PATTERNS: readonly FreezePattern[] = [
  "signature_kiss",
  "shatter",
  "hip_signature",
];

export type FreezeTiming = "spin_start" | "first_stop" | "second_stop";

export const FREEZE_TIMINGS: readonly FreezeTiming[] = ["spin_start", "first_stop", "second_stop"];

export type FreezeTargetDieValue = 1 | 2 | 3 | 4 | 5 | 6;

export const FREEZE_TARGET_DIE_VALUES: readonly FreezeTargetDieValue[] = [1, 2, 3, 4, 5, 6];

export const FREEZE_TOTAL_PROBABILITY_BY_DIE: Readonly<Record<FreezeTargetDieValue, number>> = {
  1: 0.18,
  2: 0.04,
  3: 0.06,
  4: 0.08,
  5: 0.1,
  6: 0.12,
};

export const FREEZE_TIMING_WEIGHTS: Readonly<Record<FreezeTiming, number>> = {
  spin_start: 0.44,
  first_stop: 0.3,
  second_stop: 0.26,
};

export const FREEZE_SILENT_DELAY_RATE = 0.24;
export const FREEZE_SILENT_DELAY_MIN_MS = 1320;
export const FREEZE_SILENT_DELAY_MAX_MS = 1480;
export const FREEZE_SILENT_DELAY_REDUCED_MS = 0;

export const FREEZE_RESPIN_MS_PER_FACE = 190;

export interface FreezePatternTimeline {
  readonly blackoutMs: number;
  readonly durationMs: number;
  readonly reducedDurationMs: number;
  readonly respinStartOffsetMs: number;
  readonly reducedRespinStartOffsetMs: number;
}

export const FREEZE_PATTERN_TIMELINES: Readonly<Record<FreezePattern, FreezePatternTimeline>> = {
  signature_kiss: {
    blackoutMs: 550,
    durationMs: 2650,
    reducedDurationMs: 1200,
    respinStartOffsetMs: 2650,
    reducedRespinStartOffsetMs: 1200,
  },
  shatter: {
    blackoutMs: 0,
    durationMs: 1950,
    reducedDurationMs: 1050,
    respinStartOffsetMs: 620,
    reducedRespinStartOffsetMs: 220,
  },
  hip_signature: {
    blackoutMs: 650,
    durationMs: 2950,
    reducedDurationMs: 1350,
    respinStartOffsetMs: 2950,
    reducedRespinStartOffsetMs: 1350,
  },
};

export const FREEZE_AUTO_STOP_LEAD_MS = 1100;
export const FREEZE_AUTO_STOP_LEAD_REDUCED_MS = 380;
export const FREEZE_AUTO_STOP_INTERVAL_MS = 780;
export const FREEZE_AUTO_STOP_INTERVAL_REDUCED_MS = 280;
export const FREEZE_COMPLETION_HOLD_MS = 650;
export const FREEZE_COMPLETION_HOLD_REDUCED_MS = 250;
