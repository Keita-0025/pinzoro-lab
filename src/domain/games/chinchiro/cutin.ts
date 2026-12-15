import {
  CUTIN_DEFINITIONS,
  CUTIN_KINDS,
  type CutinHandBucket,
  type CutinKind,
  type CutinProgressionMode,
  type CutinTiming,
  DEFAULT_VITA_MS_PER_FACE,
  type VipCutinKind,
} from "@/domain/games/chinchiro/cutin.data";
import { isChanceCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import {
  type CutinRuleSet,
  DEFAULT_CUTIN_RULE_SET,
} from "@/domain/games/chinchiro/cutinRules.data";
import {
  remainingMessages,
  rollStack,
  stackProbability,
} from "@/domain/games/chinchiro/cutinSequence";
import {
  type CutinBandPlacement,
  generateCutinStackPlacements,
} from "@/domain/games/chinchiro/cutinStack";
import type { Rng } from "@/domain/games/chinchiro/probability";
import {
  type ChinchiroHand,
  type DiceRoll,
  type DieValue,
  evaluateHand,
} from "@/domain/games/chinchiro/rules";

export type StoppedReels = readonly [DieValue | null, DieValue | null, DieValue | null];

interface CutinStep {
  readonly kind: CutinKind;
  readonly message: string;
  readonly placement: CutinBandPlacement | null;
}
export interface CutinSequenceSignature {
  readonly steps: readonly CutinKind[];
  readonly progressionMode: CutinProgressionMode;
}
export function isVipCutinKind(kind: CutinKind): kind is VipCutinKind {
  return kind === "vip_hip" || kind === "vip_cleavage" || kind === "vip_mpose";
}
export interface CutinTrigger {
  readonly progressionMode: CutinProgressionMode;
  readonly steps: readonly CutinStep[];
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
    case "red":
    case "gray":
    case "black":
      return true;
    case "blood":
      return hand.rank <= 0 || hand.rank >= 70;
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
  const from = CUTIN_DEFINITIONS[current];
  const to = CUTIN_DEFINITIONS[next];
  if (isChanceCutinKind(current) && isChanceCutinKind(next)) return to.trackRank >= from.trackRank;
  if (from.track === to.track) return to.trackRank > from.trackRank;
  if (
    (from.category === "gase" && to.track === "danger") ||
    (isVipCutinKind(current) && next === "blood") ||
    (current === "blood" && isVipCutinKind(next))
  )
    return satisfiesCutinPromise(plannedHand, next);
  return false;
}

export function getCutinBaseProbabilityForHand(
  hand: ChinchiroHand,
  kind: CutinKind,
  rules: CutinRuleSet = DEFAULT_CUTIN_RULE_SET,
) {
  return rules.baseProbabilities[toHandBucket(hand)][kind];
}

function transitionProbability(
  hand: ChinchiroHand,
  kind: CutinKind,
  history: readonly CutinKind[],
  rules: CutinRuleSet,
  used?: ReadonlySet<string>,
) {
  const last = history[history.length - 1] ?? null;
  if (
    !satisfiesCutinPromise(hand, kind) ||
    !canEscalateCutin(last, kind, hand) ||
    remainingMessages(kind, history, used) <= 0
  )
    return 0;
  const bucket = toHandBucket(hand);
  if (kind === "blood") {
    if (history.includes("blood")) return 0;
    if (last && isVipCutinKind(last)) return rules.vipToBloodProbabilities[bucket];
  }
  if (last === "blood" && isVipCutinKind(kind))
    return history.some(isVipCutinKind) ? 0 : rules.bloodToVipProbabilities[bucket][kind];
  return getCutinBaseProbabilityForHand(hand, kind, rules);
}
function initialDistribution(
  timing: CutinTiming,
  stopped: StoppedReels,
  hand: ChinchiroHand,
  history: readonly CutinKind[],
  rules: CutinRuleSet,
  used?: ReadonlySet<string>,
) {
  const candidates: { kind: CutinKind; probability: number }[] = [];
  let total = 0;
  for (const kind of getReachableCutinKinds(stopped)) {
    const weight =
      transitionProbability(hand, kind, history, rules, used) * rules.timingScale[timing];
    if (weight <= 0) continue;
    const probability = Math.min(1 - total, weight);
    candidates.push({ kind, probability });
    total += probability;
    if (total >= 1) break;
  }
  return { candidates, miss: 1 - total };
}
export function getEligibleCutinsForRoll(
  stoppedReels: StoppedReels,
  hand: ChinchiroHand,
  history: readonly CutinKind[],
  rules: CutinRuleSet = DEFAULT_CUTIN_RULE_SET,
) {
  return getReachableCutinKinds(stoppedReels).filter(
    (k) => transitionProbability(hand, k, history, rules) > 0,
  );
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
function stackContext(
  hand: ChinchiroHand,
  history: readonly CutinKind[],
  stopped: StoppedReels,
  rules: CutinRuleSet,
  used?: ReadonlySet<string>,
) {
  return {
    bucket: toHandBucket(hand),
    rules,
    remaining: (kind: CutinKind) => remainingMessages(kind, history, used),
    reachable: getReachableCutinKinds(stopped).filter((k) => satisfiesCutinPromise(hand, k)),
  };
}
function pickFirst({ candidates, miss }: ReturnType<typeof initialDistribution>, rng: Rng) {
  if (!candidates.length) return null;
  let target = rng();
  for (const { kind, probability } of candidates) {
    target -= probability;
    if (target < 0) return kind;
  }
  if (miss === 0) return candidates[candidates.length - 1]?.kind ?? null;
  return null;
}
export function rollCutinForTiming(
  timing: CutinTiming,
  stoppedReels: StoppedReels,
  hand: ChinchiroHand,
  history: readonly CutinKind[],
  rng: Rng = Math.random,
  usedMessages?: ReadonlySet<string>,
  rules: CutinRuleSet = DEFAULT_CUTIN_RULE_SET,
): CutinTrigger | null {
  const first = pickFirst(
    initialDistribution(timing, stoppedReels, hand, history, rules, usedMessages),
    rng,
  );
  if (!first) return null;
  const signature: CutinSequenceSignature = isChanceCutinKind(first)
    ? rollStack(first, stackContext(hand, history, stoppedReels, rules, usedMessages), rng)
    : { steps: [first], progressionMode: "single" };
  const placements = generateCutinStackPlacements(signature.steps, rng);
  const used = new Set(usedMessages);
  const steps: CutinStep[] = [];
  for (const [i, kind] of signature.steps.entries()) {
    const message = pickCutinMessage(kind, rng, used);
    if (message === null) return null;
    used.add(message);
    steps.push({ kind, message, placement: placements[i] ?? null });
  }
  const last = steps[steps.length - 1];
  return last
    ? {
        kind: last.kind,
        timing,
        message: last.message,
        steps,
        progressionMode: signature.progressionMode,
      }
    : null;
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
  readonly triggered: CutinSequenceSignature | null;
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

export function computeSequenceOutcomeProbability(
  timing: CutinTiming,
  stopped: StoppedReels,
  hand: ChinchiroHand,
  history: readonly CutinKind[],
  signature: CutinSequenceSignature | null,
  rules: CutinRuleSet = DEFAULT_CUTIN_RULE_SET,
  usedMessages?: ReadonlySet<string>,
) {
  const { candidates, miss } = initialDistribution(
    timing,
    stopped,
    hand,
    history,
    rules,
    usedMessages,
  );
  if (!signature) return miss;
  const { steps, progressionMode } = signature;
  const first = steps[0];
  if (!first) return 0;
  const p = candidates.find((candidate) => candidate.kind === first)?.probability;
  if (!p) return 0;
  if (!isChanceCutinKind(first)) return steps.length === 1 && progressionMode === "single" ? p : 0;
  return (
    p *
    stackProbability(
      first,
      steps,
      progressionMode,
      stackContext(hand, history, stopped, rules, usedMessages),
    )
  );
}

function computeHandObservationLikelihood(
  hand: ChinchiroHand,
  observations: readonly CutinObservation[],
  rules: CutinRuleSet,
) {
  const history: CutinKind[] = [];
  let weight = 1;
  for (const { timing, stoppedReels, triggered } of observations) {
    weight *= computeSequenceOutcomeProbability(
      timing,
      stoppedReels,
      hand,
      history,
      triggered,
      rules,
    );
    if (weight <= 0) return 0;
    if (triggered) history.push(...triggered.steps);
  }
  return weight;
}
function computeRollCutinLikelihood(
  roll: DiceRoll,
  activeCutins: readonly CutinKind[],
  rules: CutinRuleSet,
): number {
  const hand = evaluateHand(roll);
  let weight = 1;
  for (const kind of activeCutins) {
    weight *= getCutinBaseProbabilityForHand(hand, kind, rules);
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
  rules: CutinRuleSet = DEFAULT_CUTIN_RULE_SET,
): DiceRoll {
  if (observations && observations.length > 0) {
    const likelihoods = new Map<CutinHandBucket, number>();
    const weights = pool.map((roll) => {
      const hand = evaluateHand(roll);
      const bucket = toHandBucket(hand);
      const cached = likelihoods.get(bucket);
      if (cached !== undefined) return cached;
      const likelihood = computeHandObservationLikelihood(hand, observations, rules);
      likelihoods.set(bucket, likelihood);
      return likelihood;
    });
    const picked = pickWeightedRoll(pool, weights, rng);
    if (picked !== null) return picked;
  } else if (activeCutins.length > 0) {
    const weights = pool.map((roll) => computeRollCutinLikelihood(roll, activeCutins, rules));
    const picked = pickWeightedRoll(pool, weights, rng);
    if (picked !== null) return picked;
  }
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return pool[idx] ?? [1, 1, 1];
}
