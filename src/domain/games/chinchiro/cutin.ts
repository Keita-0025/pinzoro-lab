import {
  CUTIN_BASE_PROBABILITIES,
  CUTIN_DEFINITIONS,
  CUTIN_KINDS,
  CUTIN_TIMING_SCALE,
  type CutinHandBucket,
  type CutinKind,
  type CutinTiming,
  DEFAULT_VITA_MS_PER_FACE,
} from "@/domain/games/chinchiro/cutin.data";
import type { Rng } from "@/domain/games/chinchiro/probability";
import {
  type ChinchiroHand,
  type DiceRoll,
  type DieValue,
  evaluateHand,
} from "@/domain/games/chinchiro/rules";

export type StoppedReels = readonly [DieValue | null, DieValue | null, DieValue | null];

export interface CutinTrigger {
  readonly kind: CutinKind;
  readonly timing: CutinTiming;
  readonly message: string;
}

const ALL_DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];

function toHandBucket(hand: ChinchiroHand): CutinHandBucket {
  if (hand.kind === "POINT") {
    return `POINT_${hand.value}` as CutinHandBucket;
  }
  return hand.kind;
}

export function satisfiesCutinPromise(hand: ChinchiroHand, kind: CutinKind): boolean {
  switch (kind) {
    case "blue":
    case "green":
    case "yellow":
      return true;
    case "gray":
    case "black":
    case "blood":
      return hand.rank <= 0;
    case "red":
      return hand.rank >= 11;
    case "rainbow":
      return hand.rank >= 13;
    case "vip_hip":
    case "vip_cleavage":
      return hand.rank >= 14 || hand.kind === "HIFUMI";
    case "vip_mpose":
      return hand.rank >= 15 || hand.kind === "HIFUMI";
  }
}

export function satisfiesAllCutinPromises(
  hand: ChinchiroHand,
  kinds: readonly CutinKind[],
): boolean {
  return kinds.every((kind) => satisfiesCutinPromise(hand, kind));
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

function matchesReachabilityCondition(hand: ChinchiroHand, kind: CutinKind): boolean {
  switch (kind) {
    case "blue":
    case "green":
    case "yellow":
    case "red":
      return hand.rank >= 11;
    case "rainbow":
      return hand.rank >= 13;
    case "vip_hip":
    case "vip_cleavage":
      return hand.rank >= 14;
    case "vip_mpose":
      return hand.rank >= 15;
    case "gray":
    case "black":
    case "blood":
      return hand.kind === "HIFUMI";
  }
}

export function isCutinReachable(stoppedReels: StoppedReels, kind: CutinKind): boolean {
  const rolls = enumeratePossibleRolls(stoppedReels);
  return rolls.some((roll) => matchesReachabilityCondition(evaluateHand(roll), kind));
}

export function canEscalateCutin(
  current: CutinKind | null,
  next: CutinKind,
  plannedHand: ChinchiroHand,
): boolean {
  if (current === null) {
    return true;
  }
  if (current === next) {
    return false;
  }

  const currentDef = CUTIN_DEFINITIONS[current];
  const nextDef = CUTIN_DEFINITIONS[next];

  if (currentDef.track === nextDef.track) {
    return nextDef.trackRank > currentDef.trackRank;
  }

  if (currentDef.category === "gase" && nextDef.track === "danger") {
    return plannedHand.kind === "HIFUMI";
  }

  return false;
}

export function getCutinBaseProbabilityForHand(hand: ChinchiroHand, kind: CutinKind): number {
  const bucket = toHandBucket(hand);
  return CUTIN_BASE_PROBABILITIES[bucket][kind];
}

export function getEligibleCutinsForRoll(
  stoppedReels: StoppedReels,
  plannedHand: ChinchiroHand,
  activeCutins: readonly CutinKind[],
): readonly CutinKind[] {
  const latestActive = activeCutins[activeCutins.length - 1] ?? null;

  return CUTIN_KINDS.filter(
    (kind) =>
      satisfiesCutinPromise(plannedHand, kind) &&
      isCutinReachable(stoppedReels, kind) &&
      canEscalateCutin(latestActive, kind, plannedHand) &&
      getCutinBaseProbabilityForHand(plannedHand, kind) > 0,
  );
}

export function pickCutinMessage(kind: CutinKind, rng: Rng = Math.random): string {
  const repertoire = CUTIN_DEFINITIONS[kind].repertoire;
  const rawIndex = Math.floor(rng() * repertoire.length);
  const clampedIndex = Math.min(repertoire.length - 1, Math.max(0, rawIndex));
  return repertoire[clampedIndex] ?? repertoire[0];
}

export function rollCutinForTiming(
  timing: CutinTiming,
  stoppedReels: StoppedReels,
  plannedHand: ChinchiroHand,
  activeCutins: readonly CutinKind[],
  rng: Rng = Math.random,
): CutinTrigger | null {
  const eligible = getEligibleCutinsForRoll(stoppedReels, plannedHand, activeCutins);
  if (eligible.length === 0) {
    return null;
  }

  const scale = CUTIN_TIMING_SCALE[timing];
  const roll = rng();
  let cumulative = 0;

  for (const kind of eligible) {
    cumulative += getCutinBaseProbabilityForHand(plannedHand, kind) * scale;
    if (roll < cumulative) {
      return {
        kind,
        timing,
        message: pickCutinMessage(kind, rng),
      };
    }
  }

  return null;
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

export interface CutinObservation {
  readonly timing: CutinTiming;
  readonly stoppedReels: StoppedReels;
  readonly triggered: CutinKind | null;
}

interface PrecomputedCutinObservation {
  readonly scale: number;
  readonly reachableKinds: readonly CutinKind[];
  readonly triggered: CutinKind | null;
}

const reachableKindsCache = new Map<string, readonly CutinKind[]>();

function getReachableCutinKinds(stoppedReels: StoppedReels): readonly CutinKind[] {
  const key = `${stoppedReels[0] ?? 0},${stoppedReels[1] ?? 0},${stoppedReels[2] ?? 0}`;
  const cached = reachableKindsCache.get(key);
  if (cached !== undefined) return cached;
  const computed =
    stoppedReels[0] === null && stoppedReels[1] === null && stoppedReels[2] === null
      ? CUTIN_KINDS
      : CUTIN_KINDS.filter((kind) => isCutinReachable(stoppedReels, kind));
  reachableKindsCache.set(key, computed);
  return computed;
}

function precomputeCutinObservations(
  observations: readonly CutinObservation[],
): readonly PrecomputedCutinObservation[] {
  return observations.map((observation) => ({
    scale: CUTIN_TIMING_SCALE[observation.timing],
    reachableKinds: getReachableCutinKinds(observation.stoppedReels),
    triggered: observation.triggered,
  }));
}

function computeTimingObservationLikelihood(
  hand: ChinchiroHand,
  observation: PrecomputedCutinObservation,
  latestActive: CutinKind | null,
): number {
  if (observation.triggered !== null) {
    if (
      !observation.reachableKinds.includes(observation.triggered) ||
      !satisfiesCutinPromise(hand, observation.triggered) ||
      !canEscalateCutin(latestActive, observation.triggered, hand)
    ) {
      return 0;
    }
    return getCutinBaseProbabilityForHand(hand, observation.triggered) * observation.scale;
  }
  let triggeredTotal = 0;
  for (const kind of observation.reachableKinds) {
    if (!satisfiesCutinPromise(hand, kind) || !canEscalateCutin(latestActive, kind, hand)) {
      continue;
    }
    const baseProb = getCutinBaseProbabilityForHand(hand, kind);
    if (baseProb > 0) triggeredTotal += baseProb * observation.scale;
  }
  return Math.max(0, 1 - triggeredTotal);
}

function computeRollObservationLikelihood(
  roll: DiceRoll,
  observations: readonly PrecomputedCutinObservation[],
): number {
  const hand = evaluateHand(roll);
  let weight = 1;
  let latestActive: CutinKind | null = null;
  for (const observation of observations) {
    weight *= computeTimingObservationLikelihood(hand, observation, latestActive);
    if (weight <= 0) return 0;
    if (observation.triggered !== null) {
      latestActive = observation.triggered;
    }
  }
  return weight;
}

function computeRollCutinLikelihood(roll: DiceRoll, activeCutins: readonly CutinKind[]): number {
  const hand = evaluateHand(roll);
  let weight = 1;
  for (const kind of activeCutins) {
    weight *= getCutinBaseProbabilityForHand(hand, kind);
  }
  return weight;
}

function pickWeightedRoll(
  pool: readonly DiceRoll[],
  weights: readonly number[],
  rng: Rng,
): DiceRoll | null {
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalWeight <= 0) return null;
  const target = rng() * totalWeight;
  let cumulative = 0;
  for (let i = 0; i < pool.length; i += 1) {
    cumulative += weights[i] ?? 0;
    if (target < cumulative) {
      return pool[i] ?? [1, 1, 1];
    }
  }
  return pool[pool.length - 1] ?? [1, 1, 1];
}

export function pickBayesianCompatibleRoll(
  pool: readonly DiceRoll[],
  activeCutins: readonly CutinKind[],
  rng: Rng = Math.random,
  observations?: readonly CutinObservation[],
): DiceRoll {
  if (observations && observations.length > 0) {
    const precomputed = precomputeCutinObservations(observations);
    const weights = pool.map((roll) => computeRollObservationLikelihood(roll, precomputed));
    const picked = pickWeightedRoll(pool, weights, rng);
    if (picked !== null) return picked;
  } else if (activeCutins.length > 0) {
    const weights = pool.map((roll) => computeRollCutinLikelihood(roll, activeCutins));
    const picked = pickWeightedRoll(pool, weights, rng);
    if (picked !== null) return picked;
  }
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx] ?? [1, 1, 1];
}
