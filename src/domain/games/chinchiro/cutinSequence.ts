import {
  CUTIN_DEFINITIONS,
  type CutinHandBucket,
  type CutinKind,
  type CutinProgressionMode,
} from "@/domain/games/chinchiro/cutin.data";
import {
  CHANCE_CUTIN_KINDS,
  type ChanceCutinKind,
  isChanceCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinRuleSet, CutinStackLength } from "@/domain/games/chinchiro/cutinRules.data";
import type { Rng } from "@/domain/games/chinchiro/probability";

interface StackContext {
  readonly bucket: CutinHandBucket;
  readonly reachable: readonly CutinKind[];
  readonly rules: CutinRuleSet;
  readonly remaining: (kind: CutinKind) => number;
}
export function remainingMessages(
  kind: CutinKind,
  history: readonly CutinKind[],
  used?: ReadonlySet<string>,
) {
  const pool = CUTIN_DEFINITIONS[kind].repertoire;
  const byHistory = pool.length - history.filter((k) => k === kind).length;
  return used?.size
    ? Math.min(byHistory, pool.filter((message) => !used.has(message)).length)
    : byHistory;
}

function lengths(first: ChanceCutinKind, { bucket, remaining, rules }: StackContext) {
  const w = rules.stackCountWeights[bucket];
  const available = remaining(first);
  const total = w[1] + w[2] + w[3];
  if (available <= 1 || total <= 0) return { 1: 1, 2: 0, 3: 0 };
  const divisor = Math.abs(total - 1) <= Number.EPSILON ? 1 : total;
  return {
    1: w[1] / divisor,
    2: (available === 2 ? w[2] + w[3] : w[2]) / divisor,
    3: available >= 3 ? w[3] / divisor : 0,
  };
}

function modeWeights({ rules, bucket }: StackContext) {
  const w = rules.progressionModeWeights[bucket];
  const total = w.tap_step + w.auto_burst;
  if (total === 1) return w;
  if (total <= 0) return { tap_step: 0, auto_burst: 1 };
  return { tap_step: w.tap_step / total, auto_burst: w.auto_burst / total };
}

function continuations(
  prev: ChanceCutinKind,
  final: boolean,
  { bucket, reachable, rules, remaining }: StackContext,
) {
  const danger = rules.dangerInterruptRates[bucket];
  const allowDanger = final && prev !== "rainbow" && reachable.includes("black");
  const gray =
    allowDanger && remaining("gray") > 0 && (prev === "blue" || prev === "green")
      ? Math.min(1, danger.gray)
      : 0;
  const black = allowDanger && remaining("black") > 0 ? Math.min(1 - gray, danger.black) : 0;
  const weights = rules.chanceContinuationWeights[bucket];
  const eligible = CHANCE_CUTIN_KINDS.filter(
    (k) =>
      CUTIN_DEFINITIONS[k].trackRank >= CUTIN_DEFINITIONS[prev].trackRank &&
      reachable.includes(k) &&
      weights[k] > 0 &&
      remaining(k) >= (final ? 1 : 2),
  );
  const total = eligible.reduce((sum, k) => sum + weights[k], 0);
  const chance = (kind: ChanceCutinKind) => {
    if (!total) return Number(prev === kind);
    return eligible.includes(kind) ? weights[kind] / total : 0;
  };
  return { gray, black, chance };
}
function pickChance(fallback: ChanceCutinKind, chance: (k: ChanceCutinKind) => number, rng: Rng) {
  let prev = fallback;
  let target = rng();
  for (const k of CHANCE_CUTIN_KINDS) {
    const p = chance(k);
    if (p <= 0) continue;
    prev = k;
    target -= p;
    if (target < 0) break;
  }
  return prev;
}
function pickLength(first: ChanceCutinKind, context: StackContext, rng: Rng) {
  const w = lengths(first, context);
  const roll = rng();
  if (roll < w[1] || w[1] === 1) return 1;
  return w[3] > 0 && roll >= w[1] + w[2] ? 3 : 2;
}
export function rollStack(first: ChanceCutinKind, context: StackContext, rng: Rng) {
  const count = pickLength(first, context, rng);
  let progressionMode: CutinProgressionMode = "single";
  if (count > 1)
    progressionMode = rng() < modeWeights(context).tap_step ? "tap_step" : "auto_burst";
  const steps: CutinKind[] = [first];
  let prev = first;
  for (let i = 1; i < count; i++) {
    const { gray, black, chance } = continuations(prev, i === count - 1, context);
    if (gray + black > 0) {
      const interrupt = rng();
      if (interrupt < gray + black) {
        steps.push(interrupt < gray ? "gray" : "black");
        break;
      }
    }
    prev = pickChance(prev, chance, rng);
    steps.push(prev);
  }
  return { steps, progressionMode };
}

export function stackProbability(
  first: ChanceCutinKind,
  steps: readonly CutinKind[],
  mode: CutinProgressionMode,
  context: StackContext,
) {
  if (steps.length > 3) return 0;
  let p = lengths(first, context)[steps.length as CutinStackLength];
  if (steps.length === 1) return mode === "single" ? p : 0;
  if (mode === "single") return 0;
  p *= modeWeights(context)[mode];
  let prev = first;
  for (let i = 1; i < steps.length; i++) {
    const next = steps[i];
    if (!next) return 0;
    const { gray, black, chance } = continuations(prev, i === steps.length - 1, context);
    if (next === "gray") return p * gray;
    if (next === "black") return p * black;
    if (!isChanceCutinKind(next)) return 0;
    p *= (1 - gray - black) * chance(next);
    prev = next;
  }
  return p;
}
