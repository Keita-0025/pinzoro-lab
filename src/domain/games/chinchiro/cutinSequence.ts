import {
  type CutinObservation,
  type CutinTrigger,
  enumeratePossibleRolls,
  observationWeight,
  pickCutinMessage,
  type StoppedReels,
} from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  CUTIN_TIMING_SCALE,
  type CutinHandBucket,
  type CutinKind,
  type CutinTiming,
} from "@/domain/games/chinchiro/cutin.data";
import { cutinTarget, type HandDistribution } from "@/domain/games/chinchiro/cutinBalance";
import type { BalanceCard } from "@/domain/games/chinchiro/cutinBalance.data";
import { balanceBucket, cutinLikelihoods } from "@/domain/games/chinchiro/cutinBalanceLikelihood";
import { isChanceCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import {
  provisionalSequences,
  type SingleWeights,
  singleTimingScale,
  singleWeights,
} from "@/domain/games/chinchiro/cutinRules.data";
import { generateCutinStackPlacements } from "@/domain/games/chinchiro/cutinStack";
import { getFreezeConditionalRate } from "@/domain/games/chinchiro/freeze";
import type { FreezeTiming } from "@/domain/games/chinchiro/freeze.data";
import type { Rng } from "@/domain/games/chinchiro/probability";
import { type ChinchiroHand, type DieValue, evaluateHand } from "@/domain/games/chinchiro/rules";

const freezeTimings: Record<CutinTiming, FreezeTiming> = {
  spin_start: "spin_start",
  after_first_stop: "first_stop",
  after_second_stop: "second_stop",
};
const empty = {
  POINT_1: 0,
  POINT_2: 0,
  POINT_3: 0,
  POINT_4: 0,
  POINT_5: 0,
  POINT_6: 0,
  SHIGORO: 0,
  ARASHI: 0,
  PINZORO: 0,
  MENASHI: 0,
  HIFUMI: 0,
};
const buckets = Object.keys(empty) as CutinHandBucket[];

function canAppend(history: readonly BalanceCard[], steps: readonly BalanceCard[]) {
  const last = history.at(-1)?.kind;
  const first = steps[0]?.kind;
  if (!first || !last) return true;
  if (history.some((c) => c.kind === "blood"))
    return (
      last === "blood" &&
      !history.some((c) => c.kind.startsWith("vip_")) &&
      first.startsWith("vip_")
    );
  if (first === "blood") return true;
  const from = CUTIN_DEFINITIONS[last],
    to = CUTIN_DEFINITIONS[first];
  if (from.track === "danger") return to.track === "danger" && to.trackRank > from.trackRank;
  if (to.track === "danger") return isChanceCutinKind(last) && last !== "rainbow";
  return to.trackRank > from.trackRank || (first === last && isChanceCutinKind(last));
}

export type CutinTargetResolver = (cards: readonly BalanceCard[]) => HandDistribution;

function hasEnoughMessages(
  history: readonly BalanceCard[],
  steps: readonly BalanceCard[],
  usedMessages?: ReadonlySet<string>,
) {
  const needed = new Map<CutinKind, number>();
  for (const { kind } of steps) needed.set(kind, (needed.get(kind) ?? 0) + 1);
  for (const [kind, count] of needed) {
    const pool = CUTIN_DEFINITIONS[kind].repertoire;
    const byHistory = pool.length - history.filter((c) => c.kind === kind).length;
    const available = usedMessages?.size
      ? Math.min(byHistory, pool.filter((msg) => !usedMessages.has(msg)).length)
      : byHistory;
    if (count > available) return false;
  }
  return true;
}

function candidatesFor(
  timing: CutinTiming,
  history: readonly BalanceCard[],
  usedMessages?: ReadonlySet<string>,
) {
  const result = [];
  for (const { cards: steps, frequency } of provisionalSequences) {
    if (!canAppend(history, steps)) continue;
    if (!hasEnoughMessages(history, steps, usedMessages)) continue;
    const cards = [...history, ...steps];
    if (
      cards.length > 5 ||
      cards.filter((c) => CUTIN_DEFINITIONS[c.kind].track === "positive").length > 4
    )
      continue;

    const scale = cards.length === 1 ? singleTimingScale : CUTIN_TIMING_SCALE;
    result.push({ cards, steps, frequency: frequency * scale[timing] });
  }
  return result;
}

function adjustSingle(
  target: HandDistribution,
  [point, high, hifumi, menashi]: SingleWeights,
): HandDistribution {
  const adjusted = { ...target };
  let total = 0;
  for (const b of buckets) {
    let multiplier = high;
    if (b.startsWith("POINT_")) multiplier = point;
    else if (b === "HIFUMI") multiplier = hifumi;
    else if (b === "MENASHI") multiplier = menashi;
    adjusted[b] *= multiplier;
    total += adjusted[b];
  }
  for (const b of buckets) adjusted[b] /= total;
  return adjusted;
}
function reachableTarget(
  cards: readonly BalanceCard[],
  prior: HandDistribution,
  targetFor: CutinTargetResolver,
) {
  const goal = targetFor(cards);
  const single = cards.length === 1 ? cards[0] : undefined;
  const target =
    single && targetFor === cutinTarget ? adjustSingle(goal, singleWeights[single.kind]) : goal;
  if (!cards.some((c) => c.kind === "blood")) return target;
  const triples = target.PINZORO + target.ARASHI;
  if (!prior.PINZORO && target.ARASHI > 0) return { ...target, PINZORO: 0, ARASHI: triples };
  if (!prior.ARASHI && target.PINZORO > 0) return { ...target, PINZORO: triples, ARASHI: 0 };
  return target;
}

function buildDraw(
  timing: CutinTiming,
  stopped: StoppedReels,
  observations: readonly CutinObservation[],
  usedMessages?: ReadonlySet<string>,
  targetFor: CutinTargetResolver = cutinTarget,
) {
  const survival = [
    1,
    ...([1, 2, 3, 4, 5, 6] as DieValue[]).map(
      (v) => 1 - getFreezeConditionalRate([v, v, v], freezeTimings[timing]),
    ),
  ];
  const prior = { ...empty };
  let total = 0;
  for (const roll of enumeratePossibleRolls(stopped)) {
    const hand = evaluateHand(roll);
    const triple = hand.kind === "PINZORO" || hand.kind === "ARASHI";
    const weight =
      observationWeight(roll, observations, hand) * (triple ? (survival[roll[0]] ?? 1) : 1);
    prior[balanceBucket(hand)] += weight;
    total += weight;
  }
  if (!total) throw new RangeError("Impossible cutin history");
  for (const b of buckets) prior[b] /= total;
  const history = observations.flatMap((obs) => obs.cards);
  const candidates = candidatesFor(timing, history, usedMessages);
  const table = cutinLikelihoods(prior, candidates, undefined, (cards) =>
    reachableTarget(cards, prior, targetFor),
  );
  return { candidates, table, prior, survival };
}

type Draw = ReturnType<typeof buildDraw>;
const commonDraws = new Map<string, Draw>();
export function prepareCutinDraw(
  timing: CutinTiming,
  stopped: StoppedReels,
  observations: readonly CutinObservation[],
  usedMessages?: readonly string[],
  targetFor: CutinTargetResolver = cutinTarget,
) {
  const used = usedMessages?.length ? new Set(usedMessages) : undefined;
  if (
    observations.some((obs) => obs.cards.length) ||
    observations.length > 2 ||
    used !== undefined ||
    targetFor !== cutinTarget
  )
    return buildDraw(timing, stopped, observations, used, targetFor);
  const key = [
    timing,
    ...stopped.filter((v) => v !== null).sort(),
    ...observations.flatMap((obs) => [
      obs.timing,
      ...obs.survival,
      ...buckets.map((b) => obs.likelihood[b]),
    ]),
  ].join("/");
  const cached = commonDraws.get(key);
  if (cached) return cached;
  const draw = buildDraw(timing, stopped, observations, undefined, targetFor);
  if (commonDraws.size >= 128) commonDraws.clear();
  commonDraws.set(key, draw);
  return draw;
}

function present(
  timing: CutinTiming,
  cards: readonly BalanceCard[],
  usedMessages: readonly string[],
  rng: Rng,
): CutinTrigger | null {
  if (!cards.length) return null;
  const placements = generateCutinStackPlacements(
    cards.map((c) => c.kind),
    rng,
  );
  const used = new Set(usedMessages);
  const steps = [];
  for (const [index, { kind, mode }] of cards.entries()) {
    const message = pickCutinMessage(kind, rng, used);
    if (message === null) return null;
    used.add(message);
    steps.push({ kind, mode, message, placement: placements[index] ?? null });
  }
  const last = steps.at(-1);
  if (!last) return null;
  const progressionMode = cards[1]?.mode === "auto" ? "auto_burst" : "tap_step";
  return {
    kind: last.kind,
    timing,
    message: last.message,
    steps,
    progressionMode: cards.length === 1 ? "single" : progressionMode,
  };
}

export function rollCutinForTiming(
  timing: CutinTiming,
  stopped: StoppedReels,
  hand: ChinchiroHand,
  observations: readonly CutinObservation[],
  rng: Rng,
  usedMessages: readonly string[],
  targetFor: CutinTargetResolver = cutinTarget,
) {
  const { table, candidates, survival } = prepareCutinDraw(
    timing,
    stopped,
    observations,
    usedMessages,
    targetFor,
  );
  const row = table[balanceBucket(hand)];
  let draw = row.none === 1 ? 1 : rng();
  const index = row.probabilities.findIndex((p) => {
    draw -= p;
    return draw < 0;
  });
  const cards = candidates[index]?.steps ?? [];
  const likelihood = { ...empty };
  for (const b of buckets) likelihood[b] = table[b].probabilities[index] ?? table[b].none;
  const observation: CutinObservation = { timing, cards, likelihood, survival };
  return { trigger: present(timing, cards, usedMessages, rng), observation };
}
