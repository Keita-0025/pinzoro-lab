import { expect, it } from "vitest";
import { enumeratePossibleRolls, type StoppedReels } from "@/domain/games/chinchiro/cutin";
import type { CutinHandBucket, CutinKind } from "@/domain/games/chinchiro/cutin.data";
import {
  createCutinBalance,
  cutinTarget,
  type HandDistribution,
} from "@/domain/games/chinchiro/cutinBalance";
import { defaultDistributionPolicy } from "@/domain/games/chinchiro/cutinBalance.data";
import { balanceBucket, cutinLikelihoods } from "@/domain/games/chinchiro/cutinBalanceLikelihood";
import { evaluateHand, resolveMatchup } from "@/domain/games/chinchiro/rules";

const all = [null, null, null] as const;
const rolls = enumeratePossibleRolls(all);
const buckets = rolls.map((roll) => balanceBucket(evaluateHand(roll)));
const kinds = [...new Set(buckets)];
function prior(stops: StoppedReels): HandDistribution {
  const possible = enumeratePossibleRolls(stops).map((roll) => balanceBucket(evaluateHand(roll)));
  return Object.fromEntries(
    kinds.map((b) => [b, possible.filter((x) => x === b).length / possible.length]),
  ) as HandDistribution;
}
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const auto = (...kinds: CutinKind[]) => kinds.map((kind) => ({ kind, mode: "auto" as const }));
const blood = auto("blood");
const red = auto("red");
const uniform = prior(all);

it("216通りを等確率に保ち、競合する演出の事後分布を復元する", () => {
  expect(rolls).toHaveLength(216);
  expect(new Set(rolls.map((roll) => roll.join(""))).size).toBe(216);
  expect(uniform).toMatchObject({
    PINZORO: 1 / 216,
    ARASHI: 5 / 216,
    SHIGORO: 6 / 216,
    POINT_6: 15 / 216,
    HIFUMI: 6 / 216,
    MENASHI: 108 / 216,
  });
  const candidates = [
    { cards: red, frequency: 0.5 },
    { cards: blood, frequency: 0.25 },
  ];
  const table = cutinLikelihoods(uniform, candidates);
  for (const b of buckets) {
    const row = table[b];
    expect(row.none).toBeGreaterThanOrEqual(0.05 - 1e-12);
    expect(row.probabilities.every((v) => v >= 0)).toBe(true);
    expect((row.none + sum(row.probabilities)) / 216).toBeCloseTo(1 / 216, 14);
  }
  const rates = candidates.map(({ cards }, i) => {
    const target = cutinTarget(cards);
    const likelihood = (b: CutinHandBucket) => table[b].probabilities[i] ?? 0;
    const frequency = sum(buckets.map(likelihood)) / 216;
    for (const b of kinds)
      expect((uniform[b] * likelihood(b)) / frequency).toBeCloseTo(target[b], 12);
    return frequency;
  });
  expect(rates[0]).toBeLessThan(0.5);
  expect(rates[0]).toBeCloseTo(2 * (rates[1] ?? 0), 12);
  expect(sum(rates) + sum(buckets.map((b) => table[b].none)) / 216).toBeCloseTo(1, 12);
});

it("22の血単独がゾロ目確定、45で目なし確定になる演出を抑止する", () => {
  for (const known of [prior([2, 2, null]), prior([4, 5, null]), prior([1, null, 2])]) {
    const table = cutinLikelihoods(known, [{ cards: blood, frequency: 0.01 }]);
    for (const b of kinds) expect(table[b]).toEqual({ probabilities: [0], none: 1 });
  }
});
it("観測で片側を失ったVIPと血の二択をどちらの順序でも出さない", () => {
  for (const cards of [auto("blood", "vip_hip"), auto("vip_mpose", "blood")]) {
    const candidate = { cards, frequency: 0.1 };
    for (const known of [prior([1, null, 2]), prior([5, null, null])]) {
      for (const row of Object.values(cutinLikelihoods(known, [candidate])))
        expect(row.none).toBe(1);
    }
    const both = cutinLikelihoods(prior([1, null, null]), [candidate]);
    expect(both.HIFUMI.none).toBeLessThan(1);
    expect(both.PINZORO.none).toBeLessThan(1);
    expect(both.MENASHI.none).toBe(1);
  }
});

it("既に正役確定の22では赤を許可し、血だけを無演出に戻す", () => {
  const single = { cards: red, frequency: 0.01 };
  const known = prior([2, 2, null]);
  const mixed = cutinLikelihoods(known, [single, { cards: blood, frequency: 0.1 }]);
  expect(mixed.ARASHI.probabilities[0]).toBeGreaterThan(0);
  expect(mixed.ARASHI.probabilities[1]).toBe(0);
  expect(mixed.ARASHI.none).toBe(cutinLikelihoods(known, [single]).ARASHI.none);
  const negative = { ...prior([1, 2, 4]), MENASHI: 0.5, HIFUMI: 0.5 };
  expect(cutinLikelihoods(negative, [single]).MENASHI.none).toBeLessThan(1);
  expect(cutinLikelihoods(uniform, []).PINZORO.none).toBe(1);
  expect(() => cutinLikelihoods(uniform, [{ cards: [], frequency: 0.1 }])).toThrow(RangeError);
});
it("無演出の観測も次の事前分布に反映できる", () => {
  const first = cutinLikelihoods(uniform, [{ cards: red, frequency: 0.01 }]);
  const afterNone = { ...uniform };
  for (const b of kinds) afterNone[b] = (uniform[b] * first[b].none) / 0.99;
  const next = cutinLikelihoods(afterNone, [{ cards: blood, frequency: 0.002 }]);
  for (const b of kinds) {
    expect(afterNone[b] * (next[b].probabilities[0] ?? 0)).toBeCloseTo(
      cutinTarget(blood)[b] * 0.002,
      12,
    );
  }
});
it("不正な確率は抽選に渡さない", () => {
  const candidate = { cards: red, frequency: 0.01 };
  expect(() => cutinLikelihoods(uniform, [{ ...candidate, frequency: -1 }])).toThrow(RangeError);
  expect(() => cutinLikelihoods({ ...uniform, ARASHI: 0 }, [])).toThrow(RangeError);
  expect(() => cutinLikelihoods(uniform, [candidate], 1)).toThrow(RangeError);
  expect(() => cutinLikelihoods(uniform, [], Number.NaN)).toThrow(RangeError);
});

it("親5・子22の確定後に赤赤黒を順に観測すると勝率は20〜30%に収まる", () => {
  const cards = [
    { kind: "red", mode: "auto" },
    { kind: "red", mode: "auto" },
    { kind: "black", mode: "auto" },
  ] as const;
  const stops = [2, 2, null] as const;
  const parent = evaluateHand([1, 1, 5]);
  const hands = enumeratePossibleRolls(stops).map(evaluateHand);
  function winRate(before: HandDistribution) {
    const posterior = { ...before };
    const weights = hands.map(() => 1);
    for (let count = 1; count <= cards.length; count++) {
      const table = cutinLikelihoods(posterior, [
        { cards: cards.slice(0, count), frequency: 0.01 },
      ]);
      const likelihood = (b: CutinHandBucket) => table[b].probabilities[0] ?? 0;
      for (const b of kinds) posterior[b] *= likelihood(b);
      const frequency = sum(Object.values(posterior));
      for (const b of kinds) posterior[b] /= frequency;
      hands.forEach((hand, i) => {
        weights[i] = (weights[i] ?? 0) * likelihood(balanceBucket(hand));
      });
    }
    const winning = hands.map((hand, i) =>
      resolveMatchup(parent, hand, 1).winner === "child" ? (weights[i] ?? 0) : 0,
    );
    return sum(winning) / sum(weights);
  }
  const afterStops = winRate(prior(stops));
  expect(afterStops).toBeGreaterThanOrEqual(0.2);
  expect(afterStops).toBeLessThanOrEqual(0.3);
  expect(afterStops).toBeCloseTo(0.28638341, 7);
  expect(winRate(uniform)).toBeCloseTo(0.37979739, 7);
});

it("VIP血の小数配分でも目なしの確率は厳密に0になる", () => {
  const p = defaultDistributionPolicy;
  const balance = createCutinBalance({
    ...p,
    blood: { ...p.blood, afterVip: [0.1, 99.9], beforeVip: [30.2, 69.8] },
  });
  const cards = auto("vip_hip", "blood");
  const reverse = auto("blood", "vip_hip");
  expect(
    cutinLikelihoods(
      prior([5, null, null]),
      [{ cards: reverse, frequency: 0.01 }],
      0.95,
      balance.cutinTarget,
    ).ARASHI.none,
  ).toBe(1);
  expect(balance.cutinTarget(cards).MENASHI).toBe(0);
  const table = cutinLikelihoods(uniform, [{ cards, frequency: 0.01 }], 0.95, balance.cutinTarget);
  expect(table.MENASHI.none).toBe(1);
  expect(table.HIFUMI.none).toBeLessThan(1);
});
it("上限が1に近くても無演出ピンゾロが残る", () => {
  const table = cutinLikelihoods(
    uniform,
    [{ cards: auto("rainbow"), frequency: 0.32 }],
    0.9999999999999999,
  );
  expect(table.PINZORO.none).toBeGreaterThan(0);
});
