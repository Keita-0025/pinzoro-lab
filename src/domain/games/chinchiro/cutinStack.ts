import {
  CUTIN_INPUT_GUARD_MS,
  type CutinKind,
  type CutinProgressionMode,
} from "@/domain/games/chinchiro/cutin.data";
import { isChanceCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import type { Rng } from "@/domain/games/chinchiro/probability";
export interface CutinBandPlacement {
  readonly angleDeg: number;
  readonly offsetYNorm: number;
  readonly enterFrom: "left" | "right";
}
export const CUTIN_STACK_LAYOUT_LIMITS = {
  minAngleDeg: -26,
  maxAngleDeg: 26,
  minAngleDiffDeg: 10,
  maxOffsetYNorm: 0.22,
  minOffsetYDiffNorm: 0.15,
} as const;
export const CUTIN_STACK_TIMING = {
  autoBurstIntervalMs: 270,
  tapStepGuardMs: 280,
  dismissGuardMs: CUTIN_INPUT_GUARD_MS,
} as const;
export const DEFAULT_SINGLE_BAND_PLACEMENT: CutinBandPlacement = {
  angleDeg: -10,
  offsetYNorm: 0,
  enterFrom: "left",
};
export function isPlacementSeparatedFrom(a: CutinBandPlacement, b: CutinBandPlacement) {
  return (
    Math.abs(a.angleDeg - b.angleDeg) >= CUTIN_STACK_LAYOUT_LIMITS.minAngleDiffDeg ||
    Math.abs(a.offsetYNorm - b.offsetYNorm) >= CUTIN_STACK_LAYOUT_LIMITS.minOffsetYDiffNorm
  );
}
export function pickNextBandPlacement(
  previous: readonly CutinBandPlacement[],
  rng: Rng = Math.random,
): CutinBandPlacement {
  const { minAngleDeg, maxAngleDeg, maxOffsetYNorm } = CUTIN_STACK_LAYOUT_LIMITS;
  const sample = () => Math.min(1, Math.max(0, rng()));
  const separated = (candidate: CutinBandPlacement) =>
    previous.every((other) => isPlacementSeparatedFrom(candidate, other));
  for (let i = 0; i < 24; i++) {
    const angleDeg = Math.round(2 * (minAngleDeg + sample() * (maxAngleDeg - minAngleDeg))) / 2;
    const offsetYNorm = Math.round((2 * sample() - 1) * maxOffsetYNorm * 1000) / 1000;
    const candidate: CutinBandPlacement = {
      angleDeg,
      offsetYNorm,
      enterFrom: rng() < 0.5 ? "left" : "right",
    };
    if (separated(candidate)) return candidate;
  }
  return fallback(previous, separated);
}
function fallback(
  previous: readonly CutinBandPlacement[],
  separated: (placement: CutinBandPlacement) => boolean,
): CutinBandPlacement {
  const { minAngleDeg, maxAngleDeg, maxOffsetYNorm } = CUTIN_STACK_LAYOUT_LIMITS;
  const last = previous[previous.length - 1];
  const enterFrom = last?.enterFrom === "left" ? "right" : "left";
  for (const angleDeg of [-22, 18, 0, -14, 24, 10, -26, 26]) {
    for (const offsetYNorm of [0, -0.18, 0.18, -0.12, 0.12, -0.22, 0.22]) {
      const candidate: CutinBandPlacement = { angleDeg, offsetYNorm, enterFrom };
      if (separated(candidate)) return candidate;
    }
  }
  return {
    angleDeg: (last?.angleDeg ?? 0) >= 0 ? minAngleDeg : maxAngleDeg,
    offsetYNorm: (last?.offsetYNorm ?? 0) >= 0 ? -maxOffsetYNorm : maxOffsetYNorm,
    enterFrom,
  };
}
export function generateCutinStackPlacements(kinds: readonly CutinKind[], rng: Rng = Math.random) {
  const previous: CutinBandPlacement[] = [];
  return kinds.map((kind) => {
    if (!isChanceCutinKind(kind)) return null;
    const next = pickNextBandPlacement(previous, rng);
    previous.push(next);
    return next;
  });
}
export interface CutinStackPlaybackState {
  readonly mode: CutinProgressionMode;
  readonly autoFrom: number;
  readonly reducedMotion: boolean;
  readonly stepCount: number;
  readonly revealedCount: number;
  readonly revealedAtMs: readonly number[];
  readonly lastRevealAtMs: number;
  readonly stepGuardMs: number;
  readonly dismissGuardMs: number;
  readonly autoBurstIntervalMs: number;
  readonly finalHoldMs: number;
  readonly completed: boolean;
}
type CutinStackAction =
  | { readonly kind: "none" }
  | { readonly kind: "reveal"; readonly stepIndices: readonly number[] }
  | { readonly kind: "dismiss" };
interface CutinStackTransitionResult {
  readonly state: CutinStackPlaybackState;
  readonly action: CutinStackAction;
}
export function createCutinStackPlaybackState(
  mode: CutinProgressionMode,
  stepCount: number,
  finalHoldMs: number,
  reducedMotion = false,
  autoFrom = Infinity,
): CutinStackPlaybackState {
  const count = Math.max(1, Math.floor(stepCount));
  const effective = count === 1 ? "single" : mode;
  const revealedCount = effective === "auto_burst" && reducedMotion ? count : 1;
  return {
    mode: effective,
    autoFrom,
    reducedMotion,
    stepCount: count,
    revealedCount,
    revealedAtMs: Array.from({ length: count }, (_, i) => (i < revealedCount ? 0 : -1)),
    lastRevealAtMs: 0,
    stepGuardMs: CUTIN_STACK_TIMING.tapStepGuardMs,
    dismissGuardMs: CUTIN_STACK_TIMING.dismissGuardMs,
    autoBurstIntervalMs: CUTIN_STACK_TIMING.autoBurstIntervalMs,
    finalHoldMs: Math.max(100, finalHoldMs),
    completed: false,
  };
}
export function canTapAdvanceCutinStack(state: CutinStackPlaybackState, nowMs: number) {
  return (
    !state.completed &&
    state.mode === "tap_step" &&
    state.revealedCount < state.stepCount &&
    nowMs - state.lastRevealAtMs >= state.stepGuardMs
  );
}
export function resolveCutinStackExitStartMs(
  state: CutinStackPlaybackState,
  exitDurationMs: number,
) {
  return state.revealedCount < state.stepCount
    ? -1
    : state.lastRevealAtMs + Math.max(0, state.finalHoldMs - exitDurationMs);
}
function transition(
  state: CutinStackPlaybackState,
  nowMs: number,
  tap: boolean,
): CutinStackTransitionResult {
  const idle = { state, action: { kind: "none" } } as const;
  if (state.completed) return idle;
  const now = Math.max(state.lastRevealAtMs, nowMs);
  if (state.revealedCount < state.stepCount) {
    const auto = state.mode === "auto_burst";
    if (tap ? !canTapAdvanceCutinStack(state, now) : !auto) return idle;
    const elapsedSteps = Math.floor((now - state.lastRevealAtMs) / state.autoBurstIntervalMs);
    const revealedCount = tap
      ? state.revealedCount + 1
      : Math.min(state.stepCount, state.revealedCount + elapsedSteps);
    if (revealedCount <= state.revealedCount) return idle;
    return reveal(state, now, revealedCount);
  }
  if (now - state.lastRevealAtMs < (tap ? state.dismissGuardMs : state.finalHoldMs)) return idle;
  return { state: { ...state, completed: true }, action: { kind: "dismiss" } };
}
export function handleCutinStackTap(state: CutinStackPlaybackState, nowMs: number) {
  return transition(state, nowMs, true);
}
export function handleCutinStackTick(state: CutinStackPlaybackState, nowMs: number) {
  return transition(state, nowMs, false);
}

function reveal(
  state: CutinStackPlaybackState,
  now: number,
  targetCount: number,
): CutinStackTransitionResult {
  const revealedAtMs = [...state.revealedAtMs];
  const stepIndices: number[] = [];
  let revealedCount = state.revealedCount;
  while (revealedCount < targetCount) {
    revealedAtMs[revealedCount] = now;
    stepIndices.push(revealedCount++);
  }
  const promote = state.mode === "tap_step" && revealedCount >= state.autoFrom;
  if (promote && state.reducedMotion) {
    while (revealedCount < state.stepCount) {
      revealedAtMs[revealedCount] = now;
      stepIndices.push(revealedCount++);
    }
  }
  return {
    state: {
      ...state,
      mode: promote ? ("auto_burst" as const) : state.mode,
      revealedAtMs,
      lastRevealAtMs: now,
      revealedCount,
    },
    action: { kind: "reveal", stepIndices },
  };
}
