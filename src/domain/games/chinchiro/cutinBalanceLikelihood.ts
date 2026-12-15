import type { CutinHandBucket } from "@/domain/games/chinchiro/cutin.data";
import { cutinTarget, type HandDistribution } from "@/domain/games/chinchiro/cutinBalance";
import type { BalanceCard } from "@/domain/games/chinchiro/cutinBalance.data";
import type { ChinchiroHand } from "@/domain/games/chinchiro/rules";

export function balanceBucket(hand: ChinchiroHand): CutinHandBucket {
  return hand.kind === "POINT" ? `POINT_${hand.value}` : hand.kind;
}

export interface CutinCandidate {
  readonly cards: readonly BalanceCard[];
  readonly frequency: number;
}

export interface CutinLikelihood {
  readonly probabilities: readonly number[];
  readonly none: number;
}

function assertDistribution(distribution: HandDistribution) {
  const values = Object.values(distribution);
  if (
    values.some((v) => !Number.isFinite(v) || v < 0) ||
    Math.abs(values.reduce((a, b) => a + b, 0) - 1) > 1e-10
  ) {
    throw new RangeError("Invalid hand distribution");
  }
}

function hasBothSides(reachable: readonly CutinHandBucket[]) {
  const negative = (b: CutinHandBucket) => b === "MENASHI" || b === "HIFUMI";
  return reachable.some(negative) && reachable.some((b) => !negative(b));
}

export function cutinLikelihoods(
  prior: HandDistribution,
  candidates: readonly CutinCandidate[],
  maxTotal = 0.95,
  targetFor = cutinTarget,
): Readonly<Record<CutinHandBucket, CutinLikelihood>> {
  assertDistribution(prior);
  if (!(maxTotal >= 0 && maxTotal < 1)) throw new RangeError("Invalid probability budget");
  const buckets = Object.keys(prior) as CutinHandBucket[];
  const support = buckets.filter((b) => prior[b] > 0);
  const both = hasBothSides(support);
  const ratios = candidates.map(({ cards, frequency }) => {
    if (!cards.length) throw new RangeError("Empty cutin sequence");
    const target = targetFor(cards);
    assertDistribution(target);
    if (!(frequency >= 0 && frequency <= 1)) throw new RangeError("Invalid cutin frequency");
    const reachable = support.filter((b) => target[b] > 0);
    const needsBoth = both || cards.some((card) => card.kind === "blood");
    if ((support.length > 1 && reachable.length < 2) || (needsBoth && !hasBothSides(reachable)))
      return () => 0;
    const possible = reachable.reduce((sum, b) => sum + target[b], 0);
    return (b: CutinHandBucket) =>
      possible > 0 && prior[b] > 0 ? (frequency * (target[b] / possible)) / prior[b] : 0;
  });
  const rows = buckets.map((b) => ({ bucket: b, weights: ratios.map((ratio) => ratio(b)) }));
  const sum = (row: number[]) => row.reduce((a, b) => a + b, 0);
  const peak = Math.max(...rows.map((row) => sum(row.weights)));
  if (!Number.isFinite(peak)) throw new RangeError("Likelihood overflow");
  const budget = Math.min(maxTotal, 1 - Number.EPSILON * (candidates.length + 1));
  const scale = peak > budget ? budget / peak : 1;
  const table = {} as Record<CutinHandBucket, CutinLikelihood>;
  for (const { bucket, weights } of rows) {
    const probabilities = weights.map((weight) => scale * weight);
    table[bucket] = { probabilities, none: Math.max(0, 1 - sum(probabilities)) };
  }
  return table;
}
