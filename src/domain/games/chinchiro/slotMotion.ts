import type { StoppedReels } from "@/domain/games/chinchiro/cutin";
import type { ReelIndex } from "@/domain/games/chinchiro/presentation";
import { detectReach, type ReachType } from "@/domain/games/chinchiro/probability";
import { normalizeDieFace } from "@/domain/games/chinchiro/reelClock";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import {
  DRUM_FACE_STEP_RAD,
  DRUM_SLOT_OFFSETS,
  DRUM_VISIBLE_MAX_THETA,
  LEVER_PULL_DURATION_MS,
  PINZORO_FREEZE_DURATION_MS,
  STOP_BOUNCE_AMPLITUDE_PX,
  STOP_BOUNCE_DURATION_MS,
} from "@/domain/games/chinchiro/slotMotion.data";

export interface TenpaiPairInfo {
  readonly pairIndices: readonly [ReelIndex, ReelIndex];
  readonly remainingIndex: ReelIndex;
  readonly matchedFace: DieValue;
  readonly reach: Extract<ReachType, "PINZORO" | "ARASHI">;
  readonly expectedMultiplier: 5 | 3;
}

export interface DrumSlotProjection {
  readonly face: DieValue;
  readonly theta: number;
  readonly yOffset: number;
  readonly scaleY: number;
  readonly scaleX: number;
  readonly alpha: number;
  readonly shade: number;
}

const ALL_REEL_INDICES: readonly ReelIndex[] = [0, 1, 2];

export function resolveRemainingReelIndex(stoppedReels: StoppedReels): ReelIndex | null {
  let remaining: ReelIndex | null = null;
  let openCount = 0;
  for (const idx of ALL_REEL_INDICES) {
    if (stoppedReels[idx] === null) {
      remaining = idx;
      openCount += 1;
    }
  }
  return openCount === 1 ? remaining : null;
}

export function detectTenpaiPair(stoppedReels: StoppedReels): TenpaiPairInfo | null {
  const stoppedIndices: ReelIndex[] = [];
  for (const idx of ALL_REEL_INDICES) {
    if (stoppedReels[idx] !== null) {
      stoppedIndices.push(idx);
    }
  }
  if (stoppedIndices.length !== 2) return null;

  const idxA = stoppedIndices[0];
  const idxB = stoppedIndices[1];
  if (idxA === undefined || idxB === undefined) return null;

  const dieA = stoppedReels[idxA];
  const dieB = stoppedReels[idxB];
  if (dieA === null || dieB === null || dieA !== dieB) return null;

  const remainingIndex = resolveRemainingReelIndex(stoppedReels);
  if (remainingIndex === null) return null;

  const reach = detectReach(dieA, dieB);
  if (reach !== "PINZORO" && reach !== "ARASHI") return null;

  return {
    pairIndices: [idxA, idxB],
    remainingIndex,
    matchedFace: dieA,
    reach,
    expectedMultiplier: dieA === 1 ? 5 : 3,
  };
}

export function evaluateStopBounceOffset(
  elapsedMs: number,
  durationMs?: number,
  amplitudePx?: number,
): number {
  "worklet";
  const resolvedDurationMs = durationMs ?? STOP_BOUNCE_DURATION_MS;
  const resolvedAmplitudePx = amplitudePx ?? STOP_BOUNCE_AMPLITUDE_PX;
  if (elapsedMs <= 0 || elapsedMs >= resolvedDurationMs || resolvedDurationMs <= 0) return 0;
  const t = elapsedMs / resolvedDurationMs;
  const decay = Math.exp(-4.4 * t);
  const wave = Math.sin(t * Math.PI * 2.25);
  return wave * decay * resolvedAmplitudePx;
}

export function evaluateLeverPullProgress(elapsedMs: number, durationMs?: number): number {
  "worklet";
  const resolvedDurationMs = durationMs ?? LEVER_PULL_DURATION_MS;
  if (elapsedMs <= 0 || elapsedMs >= resolvedDurationMs || resolvedDurationMs <= 0) return 0;
  const t = elapsedMs / resolvedDurationMs;
  if (t < 0.34) {
    const down = t / 0.34;
    return 1 - (1 - down) * (1 - down);
  }
  const back = (t - 0.34) / 0.66;
  const easeOut = 1 - (1 - back) * (1 - back) * (1 - back);
  return Math.max(0, 1 - easeOut);
}

export function projectDrumSlot(
  slotDelta: number,
  face: DieValue,
  radiusPx: number,
  faceStepRad?: number,
): DrumSlotProjection | null {
  "worklet";
  const resolvedFaceStepRad = faceStepRad ?? DRUM_FACE_STEP_RAD;
  const theta = slotDelta * resolvedFaceStepRad;
  if (Math.abs(theta) >= DRUM_VISIBLE_MAX_THETA) return null;
  const scaleY = Math.cos(theta);
  const yOffset = Math.sin(theta) * radiusPx;
  const scaleX = 0.88 + 0.12 * scaleY;
  const alpha = scaleY ** 0.72;
  const shade = 1 - scaleY;
  return { face, theta, yOffset, scaleY, scaleX, alpha, shade };
}

export function resolveDrumVisibleSlots(
  centerFace: DieValue,
  centeredOffset: number,
  radiusPx: number,
  faceStepRad?: number,
): DrumSlotProjection[] {
  "worklet";
  const resolvedFaceStepRad = faceStepRad ?? DRUM_FACE_STEP_RAD;
  const slots: DrumSlotProjection[] = [];
  const centerZeroBased = centerFace - 1;
  for (let i = 0; i < DRUM_SLOT_OFFSETS.length; i += 1) {
    const k = DRUM_SLOT_OFFSETS[i];
    if (k === undefined) continue;
    const face = normalizeDieFace(centerZeroBased - k);
    const projected = projectDrumSlot(k + centeredOffset, face, radiusPx, resolvedFaceStepRad);
    if (projected !== null) {
      slots.push(projected);
    }
  }
  return slots;
}

type FreezeClockPhase = "idle" | "running" | "finalizing";

export interface PinzoroFreezeClockState {
  readonly phase: FreezeClockPhase;
  readonly remainingMs: number;
  readonly generation: number;
}

export interface PinzoroFreezeClockStepResult {
  readonly state: PinzoroFreezeClockState;
  readonly shouldClearFreezeStart: boolean;
  readonly completedGeneration: number | null;
}

export function createIdlePinzoroFreezeClock(): PinzoroFreezeClockState {
  "worklet";
  return { phase: "idle", remainingMs: 0, generation: 0 };
}

export function startPinzoroFreezeClock(
  generation: number,
  durationMs?: number,
): PinzoroFreezeClockState {
  "worklet";
  const resolvedDurationMs = durationMs ?? PINZORO_FREEZE_DURATION_MS;
  if (!Number.isFinite(resolvedDurationMs) || resolvedDurationMs <= 0) {
    return { phase: "idle", remainingMs: 0, generation };
  }
  return { phase: "running", remainingMs: resolvedDurationMs, generation };
}

export function stepPinzoroFreezeClock(
  current: PinzoroFreezeClockState,
  deltaMs: number,
): PinzoroFreezeClockStepResult {
  "worklet";
  if (current.phase === "idle") {
    return { state: current, shouldClearFreezeStart: false, completedGeneration: null };
  }
  if (current.phase === "finalizing") {
    return {
      state: { phase: "idle", remainingMs: 0, generation: current.generation },
      shouldClearFreezeStart: false,
      completedGeneration: current.generation,
    };
  }
  const safeDelta = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
  const nextRemaining = current.remainingMs - safeDelta;
  if (nextRemaining <= 0) {
    return {
      state: { phase: "finalizing", remainingMs: 0, generation: current.generation },
      shouldClearFreezeStart: true,
      completedGeneration: null,
    };
  }
  return {
    state: { phase: "running", remainingMs: nextRemaining, generation: current.generation },
    shouldClearFreezeStart: false,
    completedGeneration: null,
  };
}
