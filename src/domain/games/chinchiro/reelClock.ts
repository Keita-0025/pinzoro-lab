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

export function normalizeDieFace(rawZeroBased: number): DieValue {
  "worklet";
  const mod = ((Math.trunc(rawZeroBased) % 6) + 6) % 6;
  return (mod + 1) as DieValue;
}

export function createReelMotion(
  startFace: DieValue,
  startedAtMs: number,
  msPerFace: number,
): ReelMotionState {
  "worklet";
  return {
    startFace,
    phaseOffset: 0,
    startedAtMs,
    msPerFace: Math.max(1, msPerFace),
  };
}

export function sampleReelFaceAt(motion: ReelMotionState, nowMs: number): ReelFaceSample {
  "worklet";
  const elapsedMs = Math.max(0, nowMs - motion.startedAtMs);
  const safeMs = Math.max(1, motion.msPerFace);
  const continuous = motion.phaseOffset + elapsedMs / safeMs;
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
  const current = sampleReelFaceAt(motion, nowMs);
  return {
    startFace: current.face,
    phaseOffset: current.centeredOffset,
    startedAtMs: nowMs,
    msPerFace: Math.max(1, nextMsPerFace),
  };
}
