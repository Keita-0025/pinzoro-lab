import type { DieValue } from "@/domain/games/chinchiro/rules";

export interface ReelMotionState {
  readonly startFace: DieValue;
  readonly phaseOffset: number;
  readonly startedAtMs: number;
  readonly msPerFace: number;
}

export interface ReelFaceSample {
  readonly face: DieValue;
  readonly prevFace: DieValue;
  readonly nextFace: DieValue;
  readonly centeredOffset: number;
  readonly stepIndex: number;
}

export const DEFAULT_SLOT_FRAME_DELTA_MS = 16.67;
export const MAX_SLOT_FRAME_DELTA_MS = 50;
export const SLOT_AMBIENT_WRAP_SEC = 86_400;

export interface SlotFrameClockState {
  readonly clockMs: number;
  readonly ambientSec: number;
}

export function resolveSafeFrameDeltaMs(
  rawDeltaMs: number | null | undefined,
  maxDeltaMs: number,
): number {
  "worklet";
  if (rawDeltaMs === null || rawDeltaMs === undefined || !Number.isFinite(rawDeltaMs)) {
    return DEFAULT_SLOT_FRAME_DELTA_MS;
  }
  const safeMax =
    Number.isFinite(maxDeltaMs) && maxDeltaMs > 0 ? maxDeltaMs : MAX_SLOT_FRAME_DELTA_MS;
  return Math.min(safeMax, Math.max(0, rawDeltaMs));
}

export function advanceSlotFrameClock(
  clockMs: number,
  ambientSec: number,
  rawDeltaMs: number | null | undefined,
  reducedMotion: boolean,
): SlotFrameClockState {
  "worklet";
  const safeDeltaMs = resolveSafeFrameDeltaMs(rawDeltaMs, MAX_SLOT_FRAME_DELTA_MS);
  const safeClockMs = Number.isFinite(clockMs) && clockMs >= 0 ? clockMs : 0;
  const safeAmbientSec = Number.isFinite(ambientSec) && ambientSec >= 0 ? ambientSec : 0;
  const nextClockMs = safeClockMs + safeDeltaMs;
  if (reducedMotion) {
    return {
      clockMs: nextClockMs,
      ambientSec:
        safeAmbientSec >= SLOT_AMBIENT_WRAP_SEC
          ? safeAmbientSec % SLOT_AMBIENT_WRAP_SEC
          : safeAmbientSec,
    };
  }
  const rawAmbient = safeAmbientSec + safeDeltaMs * 0.001;
  const nextAmbientSec =
    rawAmbient >= SLOT_AMBIENT_WRAP_SEC ? rawAmbient % SLOT_AMBIENT_WRAP_SEC : rawAmbient;
  return {
    clockMs: nextClockMs,
    ambientSec: nextAmbientSec,
  };
}

export function normalizeDieFace(rawZeroBased: number): DieValue {
  "worklet";
  const safe = Number.isFinite(rawZeroBased) ? rawZeroBased : 0;
  const mod = ((Math.trunc(safe) % 6) + 6) % 6;
  return (mod + 1) as DieValue;
}

export function createReelMotion(
  startFace: DieValue,
  startedAtMs: number,
  msPerFace: number,
): ReelMotionState {
  "worklet";
  const safeStart = Number.isFinite(startedAtMs) ? startedAtMs : 0;
  const safeMsPerFace = Number.isFinite(msPerFace) ? Math.max(1, msPerFace) : 1;
  return {
    startFace,
    phaseOffset: 0,
    startedAtMs: safeStart,
    msPerFace: safeMsPerFace,
  };
}

export function sampleReelFaceAt(motion: ReelMotionState, nowMs: number): ReelFaceSample {
  "worklet";
  const safeNow = Number.isFinite(nowMs) ? nowMs : motion.startedAtMs;
  const elapsedMs = Math.max(0, safeNow - motion.startedAtMs);
  const safeMs = Number.isFinite(motion.msPerFace) ? Math.max(1, motion.msPerFace) : 1;
  const safePhase = Number.isFinite(motion.phaseOffset) ? motion.phaseOffset : 0;
  const continuous = safePhase + elapsedMs / safeMs;
  const stepIndex = Math.floor(continuous + 0.5);
  const rawOffset = continuous - stepIndex;
  const centeredOffset = Math.max(rawOffset, -0.5);
  const baseIndex = motion.startFace - 1 + stepIndex;

  return {
    face: normalizeDieFace(baseIndex),
    prevFace: normalizeDieFace(baseIndex - 1),
    nextFace: normalizeDieFace(baseIndex + 1),
    centeredOffset,
    stepIndex,
  };
}

export function rebaseReelMotion(
  motion: ReelMotionState,
  nowMs: number,
  nextMsPerFace: number,
): ReelMotionState {
  "worklet";
  const safeNow = Number.isFinite(nowMs) ? nowMs : motion.startedAtMs;
  const safeNextMs = Number.isFinite(nextMsPerFace) ? Math.max(1, nextMsPerFace) : 1;
  const current = sampleReelFaceAt(motion, safeNow);
  return {
    startFace: current.face,
    phaseOffset: current.centeredOffset,
    startedAtMs: safeNow,
    msPerFace: safeNextMs,
  };
}
