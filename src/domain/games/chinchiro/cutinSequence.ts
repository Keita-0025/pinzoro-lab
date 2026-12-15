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
  readonly remaining: number;
}
export function remainingMessages(kind: CutinKind, history: readonly CutinKind[]) {
  return CUTIN_DEFINITIONS[kind].repertoire.length - history.filter((k) => k === kind).length;
}

function lengths({ bucket, remaining, rules }: StackContext) {
  const w = rules.stackCountWeights[bucket];
  if (remaining === 1) return { 1: 1, 2: 0, 3: 0 };
  return { 1: w[1], 2: remaining === 2 ? w[2] + w[3] : w[2], 3: remaining >= 3 ? w[3] : 0 };
}

function continuations(
  prev: ChanceCutinKind,
  final: boolean,
  { bucket, reachable, rules }: StackContext,
) {
  const danger = rules.dangerInterruptRates[bucket];
  const allowDanger = final && prev !== "rainbow" && reachable.includes("black");
  const gray = allowDanger && (prev === "blue" || prev === "green") ? danger.gray : 0;
  const black = allowDanger ? danger.black : 0;
  const weights = rules.chanceContinuationWeights[bucket];
  const eligible = CHANCE_CUTIN_KINDS.filter(
    (k) =>
      CUTIN_DEFINITIONS[k].trackRank >= CUTIN_DEFINITIONS[prev].trackRank &&
      reachable.includes(k) &&
      weights[k] > 0,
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
export function rollStack(first: ChanceCutinKind, context: StackContext, rng: Rng) {
  const w = lengths(context);
  const roll = rng();
  const count = 1 + Number(roll >= w[1]) + Number(roll >= w[1] + w[2]);
  let progressionMode: CutinProgressionMode = "single";
  if (count > 1)
    progressionMode =
      rng() < context.rules.progressionModeWeights[context.bucket].tap_step
        ? "tap_step"
        : "auto_burst";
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
  let p = lengths(context)[steps.length as CutinStackLength];
  if (steps.length === 1) return mode === "single" ? p : 0;
  if (mode === "single") return 0;
  p *= context.rules.progressionModeWeights[context.bucket][mode];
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
