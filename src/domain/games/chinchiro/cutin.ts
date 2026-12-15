import {
  CUTIN_DEFINITIONS,
  type CutinKind,
  type CutinProgressionMode,
  type CutinTiming,
  DEFAULT_VITA_MS_PER_FACE,
} from "@/domain/games/chinchiro/cutin.data";
import { cutinTarget, type HandDistribution } from "@/domain/games/chinchiro/cutinBalance";
import type { BalanceCard } from "@/domain/games/chinchiro/cutinBalance.data";
import { balanceBucket } from "@/domain/games/chinchiro/cutinBalanceLikelihood";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import type { Rng } from "@/domain/games/chinchiro/probability";
import {
  type ChinchiroHand,
  type DiceRoll,
  type DieValue,
  evaluateHand,
} from "@/domain/games/chinchiro/rules";

export type StoppedReels = readonly [DieValue | null, DieValue | null, DieValue | null];

interface CutinStep {
  readonly mode?: BalanceCard["mode"];
  readonly kind: CutinKind;
  readonly message: string;
  readonly placement: CutinBandPlacement | null;
}
export interface CutinTrigger {
  readonly progressionMode: CutinProgressionMode;
  readonly steps: readonly CutinStep[];
  readonly kind: CutinKind;
  readonly timing: CutinTiming;
  readonly message: string;
}

const ALL_DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];

export interface CutinObservation {
  readonly timing: CutinTiming;
  readonly cards: readonly BalanceCard[];
  readonly likelihood: HandDistribution;
  readonly survival: readonly number[];
}

export function satisfiesAllCutinPromises(hand: ChinchiroHand, kinds: readonly CutinKind[]) {
  if (!kinds.includes("blood")) return true;
  return cutinTarget(kinds.map((kind) => ({ kind, mode: "tap" })))[balanceBucket(hand)] > 0;
}

export function enumeratePossibleRolls(stoppedReels: StoppedReels): readonly DiceRoll[] {
  const slot0 = stoppedReels[0] === null ? ALL_DIE_VALUES : [stoppedReels[0]];
  const slot1 = stoppedReels[1] === null ? ALL_DIE_VALUES : [stoppedReels[1]];
  const slot2 = stoppedReels[2] === null ? ALL_DIE_VALUES : [stoppedReels[2]];

  const rolls: DiceRoll[] = [];
  for (const d0 of slot0) {
    for (const d1 of slot1) {
      for (const d2 of slot2) {
        rolls.push([d0, d1, d2]);
      }
    }
  }
  return rolls;
}

export function pickCutinMessage(
  kind: CutinKind,
  rng: Rng = Math.random,
  used?: ReadonlySet<string>,
) {
  const pool = CUTIN_DEFINITIONS[kind].repertoire.filter((msg) => !used?.has(msg));
  const message = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))];
  return message ?? null;
}
export function resolveVitaSpinMsPerFace(kind: CutinKind | null, rng: Rng = Math.random): number {
  if (kind === null) {
    return DEFAULT_VITA_MS_PER_FACE;
  }

  const speed = CUTIN_DEFINITIONS[kind].speed;
  if (speed.kind === "fixed") {
    return speed.msPerFace;
  }

  const span = speed.maxMsPerFace - speed.minMsPerFace + 1;
  const offset = Math.min(span - 1, Math.max(0, Math.floor(rng() * span)));
  return speed.minMsPerFace + offset;
}

export function observationWeight(
  roll: DiceRoll,
  observations: readonly CutinObservation[],
  hand = evaluateHand(roll),
) {
  const bucket = balanceBucket(hand);
  const triple = roll[0] === roll[1] && roll[1] === roll[2];
  let weight = 1;
  for (const obs of observations) {
    weight *= obs.likelihood[bucket];
    if (triple) weight *= obs.survival[roll[0]] ?? 1;
  }
  return weight;
}

export function pickBayesianCompatibleRoll(
  pool: readonly DiceRoll[],
  rng: Rng,
  observations: readonly CutinObservation[] = [],
): DiceRoll | null {
  const weights = pool.map((roll) => observationWeight(roll, observations));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let draw = rng() * total;
  let fallback: DiceRoll | null = null;
  for (const [i, roll] of pool.entries()) {
    const weight = weights[i] ?? 0;
    if (weight <= 0) continue;
    fallback = roll;
    draw -= weight;
    if (draw < 0) return roll;
  }
  return fallback;
}
