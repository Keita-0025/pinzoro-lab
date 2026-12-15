import type { CutinHandBucket, CutinKind } from "@/domain/games/chinchiro/cutin.data";
import {
  type BalanceCard,
  type DistributionPolicy,
  defaultDistributionPolicy,
  defaultScorePolicy,
  type ScorePolicy,
} from "@/domain/games/chinchiro/cutinBalance.data";

export type HandDistribution = Readonly<Record<CutinHandBucket, number>>;

function calculateScore(cards: readonly BalanceCard[], policy: ScorePolicy): number {
  if (!cards.length) throw new RangeError("Empty cutin sequence");
  return cards.reduce((score, { kind, mode }, index) => {
    const positive = Math.max(0, score);
    if (kind === "gray") return score - positive * policy.gray.loss - policy.gray.cost;
    if (kind === "black") {
      const { threshold, keep, excessKeep, cost } = policy.black;
      return (
        Math.min(0, score) +
        Math.min(positive, threshold) * keep +
        Math.max(0, positive - threshold) * excessKeep -
        cost
      );
    }
    if (kind === "blood") throw new RangeError("Blood has a separate distribution");
    return score + policy.base[kind] * (1 + index * policy.bonus[mode]);
  }, 0);
}

function interpolate(score: number, { anchors }: DistributionPolicy) {
  let lower = anchors[0];
  for (const upper of anchors) {
    if (score <= lower[0]) break;
    if (score <= upper[0]) {
      const fraction = (score - lower[0]) / (upper[0] - lower[0]);
      const mix = (i: 1 | 2 | 3 | 4) => lower[i] + fraction * (upper[i] - lower[i]);
      return [mix(1), mix(2), mix(3), mix(4)] as const;
    }
    lower = upper;
  }
  return [lower[1], lower[2], lower[3], lower[4]] as const;
}

function bloodPattern(
  cards: readonly BalanceCard[],
  index: number,
): keyof DistributionPolicy["blood"] {
  const vip = (kind?: CutinKind) => kind?.startsWith("vip_");
  if (vip(cards[index + 1]?.kind)) return "beforeVip";
  const previous = cards[index - 1]?.kind;
  if (vip(previous)) return "afterVip";
  if (previous === "rainbow") return "afterRainbow";
  if (previous === "red") return "afterRed";
  return "alone";
}

function distribute(
  positive: number,
  high: number,
  hifumi: number,
  bias: number,
  shigoroShare: number,
  pinShare: number,
): HandDistribution {
  const point = (value: number) => ((positive - high) / 600) * (1 + (bias * (value - 3.5)) / 2.5);
  const triples = (high * (1 - shigoroShare)) / 100;
  return {
    POINT_1: point(1),
    POINT_2: point(2),
    POINT_3: point(3),
    POINT_4: point(4),
    POINT_5: point(5),
    POINT_6: point(6),
    PINZORO: triples * pinShare,
    ARASHI: triples * (1 - pinShare),
    SHIGORO: (high * shigoroShare) / 100,
    HIFUMI: hifumi / 100,
    MENASHI: Math.max(0, 100 - (positive + hifumi)) / 100,
  };
}

function checkAnchor([score, positive, high, hifumi, bias]: DistributionPolicy["anchors"][number]) {
  if (
    !Number.isFinite(score) ||
    !(
      positive > 0 &&
      positive < 100 &&
      high >= 0 &&
      high <= positive &&
      hifumi >= 0 &&
      hifumi + positive <= 100 &&
      bias >= 0 &&
      bias <= 1
    )
  ) {
    throw new RangeError("Invalid cutin anchor");
  }
}

function validatePolicy(policy: DistributionPolicy, scoring: ScorePolicy) {
  const { base, bonus, gray, black } = scoring;
  const values = [
    ...Object.values(base),
    ...Object.values(bonus),
    gray.cost,
    black.cost,
    black.threshold,
  ];
  if (values.some((v) => !Number.isFinite(v) || v < 0))
    throw new RangeError("Invalid score policy");
  const shares = [
    gray.loss,
    black.keep,
    black.excessKeep,
    policy.shigoroShare,
    policy.pinzoroShareOfTriples,
  ];
  if (shares.some((v) => !(v >= 0 && v <= 1))) throw new RangeError("Invalid share");
  if (!policy.anchors.length) throw new RangeError("Missing cutin anchors");
  for (const [i, a] of policy.anchors.entries()) {
    checkAnchor(a);
    const prev = policy.anchors[i - 1];
    if (
      prev &&
      (!Number.isFinite(a[0] - prev[0]) ||
        a[0] <= prev[0] ||
        a[1] < prev[1] ||
        a[2] < prev[2] ||
        a[4] < prev[4])
    )
      throw new RangeError("Invalid cutin anchor sequence");
  }
  for (const [pattern, [h, t]] of Object.entries(policy.blood)) {
    if (
      !(h > 0 && t > 0 && h + t <= 100) ||
      ((pattern === "afterVip" || pattern === "beforeVip") && h + t !== 100)
    )
      throw new RangeError("Invalid blood rates");
  }
}

export function createCutinBalance(
  policy: DistributionPolicy = defaultDistributionPolicy,
  scoring: ScorePolicy = defaultScorePolicy,
) {
  validatePolicy(policy, scoring);
  policy = JSON.parse(JSON.stringify(policy));
  scoring = JSON.parse(JSON.stringify(scoring));
  function scoreCutins(cards: readonly BalanceCard[]) {
    const score = calculateScore(cards, scoring);
    if (!Number.isFinite(score)) throw new RangeError("Non-finite cutin score");
    return score;
  }
  function distributionAtScore(score: number): HandDistribution {
    if (!Number.isFinite(score)) throw new RangeError("Non-finite cutin score");
    return distribute(
      ...interpolate(score, policy),
      policy.shigoroShare,
      policy.pinzoroShareOfTriples,
    );
  }
  function cutinTarget(cards: readonly BalanceCard[]): HandDistribution {
    const index = cards.findIndex((card) => card.kind === "blood");
    if (index < 0) return distributionAtScore(scoreCutins(cards));
    const [hifumi, triples] = policy.blood[bloodPattern(cards, index)];
    return distribute(triples, triples, hifumi, 0, 0, policy.pinzoroShareOfTriples);
  }
  return { scoreCutins, distributionAtScore, cutinTarget };
}

export const { scoreCutins, distributionAtScore, cutinTarget } = createCutinBalance();
