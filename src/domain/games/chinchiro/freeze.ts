import {
  type CutinObservation,
  enumeratePossibleRolls,
  pickBayesianCompatibleRoll,
  type StoppedReels,
  satisfiesAllCutinPromises,
} from "@/domain/games/chinchiro/cutin";
import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import {
  FREEZE_AUTO_STOP_INTERVAL_MS,
  FREEZE_AUTO_STOP_INTERVAL_REDUCED_MS,
  FREEZE_AUTO_STOP_LEAD_MS,
  FREEZE_AUTO_STOP_LEAD_REDUCED_MS,
  FREEZE_COMPLETION_HOLD_MS,
  FREEZE_COMPLETION_HOLD_REDUCED_MS,
  FREEZE_PATTERN_TIMELINES,
  FREEZE_PATTERNS,
  FREEZE_RESPIN_MS_PER_FACE,
  FREEZE_SILENT_DELAY_MAX_MS,
  FREEZE_SILENT_DELAY_MIN_MS,
  FREEZE_SILENT_DELAY_RATE,
  FREEZE_SILENT_DELAY_REDUCED_MS,
  FREEZE_TIMING_WEIGHTS,
  FREEZE_TOTAL_PROBABILITY_BY_DIE,
  type FreezePattern,
  type FreezeTargetDieValue,
  type FreezeTiming,
} from "@/domain/games/chinchiro/freeze.data";
import type {
  PresentationCue,
  ReelIndex,
  ReelRespinReason,
} from "@/domain/games/chinchiro/presentation";
import { detectReach, type ReachType, type Rng } from "@/domain/games/chinchiro/probability";
import { type DiceRoll, type DieValue, evaluateHand } from "@/domain/games/chinchiro/rules";

export interface FreezeTrigger {
  readonly pattern: FreezePattern;
  readonly timing: FreezeTiming;
  readonly targetDice: DiceRoll;
  readonly targetDieValue: FreezeTargetDieValue;
  readonly silentDelayMs: number;
  readonly respinMsPerFace: number;
}

export interface FreezeAutoStopSchedule {
  readonly respinStartDelayMs: number;
  readonly overlayDurationMs: number;
  readonly stopDelaysMs: readonly [number, number, number];
  readonly completionHoldMs: number;
}

export interface RespinPlanInput {
  readonly observations?: readonly CutinObservation[];
  readonly plannedSequence: DiceRoll;
  readonly stoppedReels: StoppedReels;
  readonly stopOrder: readonly ReelIndex[];
  readonly activeCutins: readonly CutinKind[];
  readonly reelIndices: readonly ReelIndex[];
  readonly reason: ReelRespinReason;
  readonly mode: "preserve_stopped" | "override_stopped";
  readonly targetDice?: DiceRoll;
  readonly rng: Rng;
}

export interface RespinPlanResult {
  readonly nextPlanned: DiceRoll;
  readonly nextStoppedReels: StoppedReels;
  readonly nextStopOrder: readonly ReelIndex[];
  readonly reach: ReachType;
  readonly cue: PresentationCue;
  readonly isFreezeOverride: boolean;
}

const SHATTER_PRE_FINISH_STOP_OFFSET_MS = 180;
const ALL_REEL_INDICES: readonly ReelIndex[] = [0, 1, 2];

export function resolveFreezeTargetDieValue(dice: DiceRoll): FreezeTargetDieValue | null {
  if (dice[0] !== dice[1] || dice[1] !== dice[2]) return null;
  const value = dice[0];
  if (value === 1 || value === 4 || value === 5 || value === 6) return value;
  return null;
}

export function isFreezeTargetRoll(dice: DiceRoll): boolean {
  return resolveFreezeTargetDieValue(dice) !== null;
}

export function getFreezeTotalRate(dice: DiceRoll): number {
  const dieValue = resolveFreezeTargetDieValue(dice);
  return dieValue === null ? 0 : FREEZE_TOTAL_PROBABILITY_BY_DIE[dieValue];
}

export function getFreezeConditionalRate(dice: DiceRoll, timing: FreezeTiming): number {
  const total = getFreezeTotalRate(dice);
  if (total <= 0) return 0;
  const w0 = FREEZE_TIMING_WEIGHTS.spin_start;
  const w1 = FREEZE_TIMING_WEIGHTS.first_stop;
  const w2 = FREEZE_TIMING_WEIGHTS.second_stop;
  if (timing === "spin_start") return total * w0;
  if (timing === "first_stop") return (total * w1) / (1 - total * w0);
  return (total * w2) / (1 - total * (w0 + w1));
}

export function rollFreezePattern(rng: Rng = Math.random): FreezePattern {
  const rawIdx = Math.floor(rng() * FREEZE_PATTERNS.length);
  const clampedIdx = Math.min(FREEZE_PATTERNS.length - 1, Math.max(0, rawIdx));
  return FREEZE_PATTERNS[clampedIdx] ?? "signature_kiss";
}

export function rollFreezeSilentDelayMs(rng: Rng = Math.random): number {
  if (rng() >= FREEZE_SILENT_DELAY_RATE) return 0;
  const span = FREEZE_SILENT_DELAY_MAX_MS - FREEZE_SILENT_DELAY_MIN_MS + 1;
  const offset = Math.min(span - 1, Math.max(0, Math.floor(rng() * span)));
  return FREEZE_SILENT_DELAY_MIN_MS + offset;
}

export function rollFreezeForTiming(
  timing: FreezeTiming,
  plannedDice: DiceRoll,
  alreadyTriggered: boolean,
  rng: Rng = Math.random,
): FreezeTrigger | null {
  if (alreadyTriggered) return null;
  const targetDieValue = resolveFreezeTargetDieValue(plannedDice);
  if (targetDieValue === null) return null;
  if (rng() >= getFreezeConditionalRate(plannedDice, timing)) return null;
  return {
    pattern: rollFreezePattern(rng),
    timing,
    targetDice: [targetDieValue, targetDieValue, targetDieValue],
    targetDieValue,
    silentDelayMs: rollFreezeSilentDelayMs(rng),
    respinMsPerFace: FREEZE_RESPIN_MS_PER_FACE,
  };
}

export function resolveEffectiveSilentDelayMs(
  silentDelayMs: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion || silentDelayMs <= 0) return FREEZE_SILENT_DELAY_REDUCED_MS;
  return silentDelayMs;
}

export function resolveFreezeDurationMs(pattern: FreezePattern, reducedMotion: boolean): number {
  const timeline = FREEZE_PATTERN_TIMELINES[pattern];
  return reducedMotion ? timeline.reducedDurationMs : timeline.durationMs;
}

export function resolveFreezeRespinStartDelayMs(
  pattern: FreezePattern,
  reducedMotion: boolean,
): number {
  const timeline = FREEZE_PATTERN_TIMELINES[pattern];
  return reducedMotion ? timeline.reducedRespinStartOffsetMs : timeline.respinStartOffsetMs;
}

export function resolveFreezeAutoStopSchedule(
  pattern: FreezePattern,
  reducedMotion: boolean,
): FreezeAutoStopSchedule {
  const overlayDurationMs = resolveFreezeDurationMs(pattern, reducedMotion);
  const respinStartDelayMs = resolveFreezeRespinStartDelayMs(pattern, reducedMotion);
  const lead = reducedMotion ? FREEZE_AUTO_STOP_LEAD_REDUCED_MS : FREEZE_AUTO_STOP_LEAD_MS;
  const interval = reducedMotion
    ? FREEZE_AUTO_STOP_INTERVAL_REDUCED_MS
    : FREEZE_AUTO_STOP_INTERVAL_MS;
  const completionHoldMs = reducedMotion
    ? FREEZE_COMPLETION_HOLD_REDUCED_MS
    : FREEZE_COMPLETION_HOLD_MS;
  const firstStopDelayMs =
    pattern === "shatter"
      ? Math.max(respinStartDelayMs + lead, overlayDurationMs - SHATTER_PRE_FINISH_STOP_OFFSET_MS)
      : overlayDurationMs + lead;

  return {
    respinStartDelayMs,
    overlayDurationMs,
    stopDelaysMs: [firstStopDelayMs, firstStopDelayMs + interval, firstStopDelayMs + interval * 2],
    completionHoldMs,
  };
}

export function createFreezeTriggerCues(
  trigger: FreezeTrigger,
  reelIndices: readonly ReelIndex[],
): readonly PresentationCue[] {
  return [
    {
      type: "FREEZE",
      pattern: trigger.pattern,
      timing: trigger.timing,
      targetDice: trigger.targetDice,
      silentDelayMs: trigger.silentDelayMs,
      respinMsPerFace: trigger.respinMsPerFace,
    },
    {
      type: "REEL_RESPIN",
      reelIndices,
      reason: "freeze_override",
      nextPlannedDice: trigger.targetDice,
      msPerFace: trigger.respinMsPerFace,
    },
  ];
}

function alignRollToStopOrder(roll: DiceRoll, stopOrder: readonly ReelIndex[]): DiceRoll {
  const ordered: DieValue[] = [
    ...stopOrder.map((idx) => roll[idx]),
    ...ALL_REEL_INDICES.filter((idx) => !stopOrder.includes(idx)).map((idx) => roll[idx]),
  ];
  return [ordered[0] ?? roll[0], ordered[1] ?? roll[1], ordered[2] ?? roll[2]];
}

export function rollFreezeSafeRerollDice(
  stoppedReels: StoppedReels,
  stopOrder: readonly ReelIndex[],
  activeCutins: readonly CutinKind[],
  excludeFreezeTargets: boolean,
  rng: Rng = Math.random,
  observations?: readonly CutinObservation[],
): DiceRoll | null {
  const rolls = enumeratePossibleRolls(stoppedReels);
  const compatible = observations?.length
    ? rolls
    : rolls.filter((roll) => satisfiesAllCutinPromises(evaluateHand(roll), activeCutins));
  if (compatible.length === 0) return null;
  const nonFreeze = excludeFreezeTargets
    ? compatible.filter((roll) => !isFreezeTargetRoll(roll))
    : compatible;
  const pool = nonFreeze.length > 0 ? nonFreeze : compatible;
  const picked = pickBayesianCompatibleRoll(pool, rng, observations);
  return picked ? alignRollToStopOrder(picked, stopOrder) : null;
}

function resolveFreezeOverrideDice(
  plannedSequence: DiceRoll,
  nextStoppedReels: StoppedReels,
  activeCutins: readonly CutinKind[],
  targetDice: DiceRoll | undefined,
): DiceRoll | null {
  const candidate = targetDice ?? (isFreezeTargetRoll(plannedSequence) ? plannedSequence : null);
  if (candidate === null || !isFreezeTargetRoll(candidate)) return null;
  if (!nextStoppedReels.every((val, idx) => val === null || val === candidate[idx])) return null;
  return satisfiesAllCutinPromises(evaluateHand(candidate), activeCutins) ? candidate : null;
}

function unlockReelsForRespin(
  stoppedReels: StoppedReels,
  stopOrder: readonly ReelIndex[],
  effectiveIndices: readonly ReelIndex[],
  mode: "preserve_stopped" | "override_stopped",
): { readonly nextStoppedReels: StoppedReels; readonly nextStopOrder: readonly ReelIndex[] } {
  if (mode !== "override_stopped") {
    return { nextStoppedReels: stoppedReels, nextStopOrder: stopOrder };
  }
  const unlockSet = new Set<ReelIndex>(effectiveIndices);
  return {
    nextStoppedReels: [
      unlockSet.has(0) ? null : stoppedReels[0],
      unlockSet.has(1) ? null : stoppedReels[1],
      unlockSet.has(2) ? null : stoppedReels[2],
    ],
    nextStopOrder: stopOrder.filter((idx) => !unlockSet.has(idx)),
  };
}

export function resolveRespinPlan(input: RespinPlanInput): RespinPlanResult | null {
  const { plannedSequence, stoppedReels, stopOrder, activeCutins, reelIndices, reason, mode } =
    input;
  if (reelIndices.length === 0) return null;
  const uniqueIndices = Array.from(new Set(reelIndices));
  const effectiveIndices =
    mode === "override_stopped"
      ? uniqueIndices
      : uniqueIndices.filter((idx) => stoppedReels[idx] === null);
  if (effectiveIndices.length === 0) return null;

  const { nextStoppedReels, nextStopOrder } = unlockReelsForRespin(
    stoppedReels,
    stopOrder,
    effectiveIndices,
    mode,
  );
  const isFreezeOverride = reason === "freeze_override" && mode === "override_stopped";
  const nextPlanned = isFreezeOverride
    ? resolveFreezeOverrideDice(plannedSequence, nextStoppedReels, activeCutins, input.targetDice)
    : rollFreezeSafeRerollDice(
        nextStoppedReels,
        nextStopOrder,
        activeCutins,
        false,
        input.rng,
        input.observations,
      );
  if (nextPlanned === null) return null;

  const fixed = nextStopOrder
    .map((idx) => nextStoppedReels[idx])
    .filter((val): val is DieValue => val !== null);
  const reach: ReachType =
    fixed[0] !== undefined && fixed[1] !== undefined ? detectReach(fixed[0], fixed[1]) : "NONE";
  const cue: PresentationCue = isFreezeOverride
    ? {
        type: "REEL_RESPIN",
        reelIndices: effectiveIndices,
        reason,
        nextPlannedDice: nextPlanned,
        msPerFace: FREEZE_RESPIN_MS_PER_FACE,
      }
    : {
        type: "REEL_RESPIN",
        reelIndices: effectiveIndices,
        reason,
        nextPlannedDice: nextPlanned,
      };
  return { nextPlanned, nextStoppedReels, nextStopOrder, reach, cue, isFreezeOverride };
}
