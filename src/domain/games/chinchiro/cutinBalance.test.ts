import { describe, expect, it } from "vitest";
import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import {
  createCutinBalance,
  cutinTarget,
  distributionAtScore,
  type HandDistribution,
  scoreCutins,
} from "@/domain/games/chinchiro/cutinBalance";
import {
  type BalanceCard,
  defaultDistributionPolicy,
  defaultScorePolicy,
} from "@/domain/games/chinchiro/cutinBalance.data";

const auto = (...kinds: CutinKind[]): BalanceCard[] =>
  kinds.map((kind) => ({ kind, mode: "auto" }));
const high = (d: HandDistribution) => d.SHIGORO + d.ARASHI + d.PINZORO;
const positive = (d: HandDistribution) => 1 - d.HIFUMI - d.MENASHI;
describe("カットイン配点", () => {
  it("同色・減点の位置と黒の閾値を途中で丸めない", () => {
    expect(scoreCutins(auto("red", "red", "black"))).toBeCloseTo(6.375, 12);
    expect(scoreCutins(auto("red", "black", "red"))).toBeCloseTo(12.5, 12);
    expect(scoreCutins(auto("black", "red", "red"))).toBeCloseTo(18.25, 12);
    expect(scoreCutins(auto("red", "rainbow", "vip_hip", "vip_cleavage", "black"))).toBeCloseTo(
      20.95,
      12,
    );
    expect(scoreCutins(auto("vip_mpose", "black"))).toBe(11);
    expect(scoreCutins(auto("red", "gray", "blue"))).toBeCloseTo(7.8, 12);
    expect(scoreCutins(auto("gray", "black", "gray"))).toBe(-8);
    expect(() => scoreCutins(auto("blood"))).toThrow(RangeError);
  });
  it("途中昇格は当該カード以降のみに適用する", () => {
    const cards = auto("blue", "green", "yellow", "red");
    const taps = cards.map(({ kind }) => ({ kind, mode: "tap" as const }));
    expect(scoreCutins(cards)).toBeCloseTo(25.45, 12);
    expect(scoreCutins(taps)).toBeCloseTo(24.3, 12);
    expect(scoreCutins([...taps.slice(0, 2), ...cards.slice(2)])).toBeCloseTo(25.35, 12);
  });
  it("配点と目標を個別に交換できる", () => {
    const scoring = { ...defaultScorePolicy, base: { ...defaultScorePolicy.base, red: 15 } };
    expect(createCutinBalance(defaultDistributionPolicy, scoring).cutinTarget(auto("red"))).toEqual(
      cutinTarget(auto("rainbow")),
    );
    expect(
      high(
        createCutinBalance({
          ...defaultDistributionPolicy,
          anchors: [[10, 50, 40, 5, 0]],
        }).cutinTarget(auto("red")),
      ),
    ).toBeCloseTo(0.4);
    expect(high(cutinTarget(auto("red")))).toBeCloseTo(0.18);
  });
});
describe("演出後の役分布", () => {
  it.each([
    [10, 70, 18, 11, 19],
    [15, 75, 30, 9, 16],
    [20, 80, 44, 7, 13],
    [25, 85, 60, 5, 10],
    [30, 90, 80, 3, 7],
    [12.5, 72.5, 24, 10, 17.5],
  ] as const)("%d点の正役は高役を含む", (score, p, h, f, m) => {
    const d = distributionAtScore(score);
    expect(positive(d)).toBeCloseTo(p / 100, 12);
    expect(high(d)).toBeCloseTo(h / 100, 12);
    expect(d.HIFUMI).toBeCloseTo(f / 100, 12);
    expect(d.MENASHI).toBeCloseTo(m / 100, 12);
  });
  it("端点外でも確定せず、正役・高役・通常目の平均が単調", () => {
    let prev = distributionAtScore(-100);
    const mean = (d: HandDistribution) =>
      [d.POINT_1, d.POINT_2, d.POINT_3, d.POINT_4, d.POINT_5, d.POINT_6].reduce(
        (s, p, i) => s + p * (i + 1),
        0,
      ) /
      (positive(d) - high(d));
    for (let score = -12; score <= 55; score += 0.25) {
      const d = distributionAtScore(score);
      expect(Object.values(d).every((v) => v > 0 && v < 1)).toBe(true);
      expect(Object.values(d).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      expect(positive(d)).toBeGreaterThanOrEqual(positive(prev) - 1e-12);
      expect(high(d)).toBeGreaterThanOrEqual(high(prev) - 1e-12);
      expect(mean(d)).toBeGreaterThanOrEqual(mean(prev) - 1e-12);
      prev = d;
    }
  });
  it.each([
    [auto("blood"), 80, 18, 2],
    [auto("red", "blood"), 70, 20, 10],
    [auto("rainbow", "blood"), 65, 15, 20],
    [auto("vip_hip", "blood"), 60, 0, 40],
    [auto("blood", "vip_mpose"), 40, 0, 60],
  ] as const)("血の順序 %j", (cards, f, m, t) => {
    const d = cutinTarget(cards);
    expect(d.HIFUMI).toBe(f / 100);
    expect(d.MENASHI).toBe(m / 100);
    expect(d.ARASHI + d.PINZORO).toBeCloseTo(t / 100, 12);
    expect(d.PINZORO).toBeGreaterThan(0);
    expect(d.SHIGORO).toBe(0);
    expect(Object.values(d).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
});

it("空列や非有限点を演出目標に変換しない", () => {
  expect(() => cutinTarget([])).toThrow(RangeError);
  expect(() => distributionAtScore(Number.NaN)).toThrow(RangeError);
});
it("差替時に不正な配点・確率・順序を拒否する", () => {
  const p = defaultDistributionPolicy;
  const s = defaultScorePolicy;
  expect(() => createCutinBalance(p, { ...s, base: { ...s.base, blue: Number.NaN } })).toThrow(
    RangeError,
  );
  expect(() => createCutinBalance({ ...p, anchors: [[10, 70, 80, 11, 0.2]] })).toThrow(RangeError);
  expect(() => createCutinBalance({ ...p, anchors: [[10, 70, 18, -1, 0.2]] })).toThrow(RangeError);
  expect(() =>
    createCutinBalance({
      ...p,
      anchors: [
        [10, 70, 18, 11, 0.2],
        [10, 75, 30, 9, 0.3],
      ],
    }),
  ).toThrow(RangeError);
  expect(() => createCutinBalance({ ...p, shigoroShare: Number.NaN })).toThrow(RangeError);
  expect(() => createCutinBalance({ ...p, blood: { ...p.blood, afterVip: [50, 40] } })).toThrow(
    RangeError,
  );
});
it("隣接するアンカーの点差がオーバーフローする設定を拒否する", () => {
  expect(() =>
    createCutinBalance({
      ...defaultDistributionPolicy,
      anchors: [
        [-Number.MAX_VALUE, 70, 18, 11, 0.2],
        [Number.MAX_VALUE, 75, 30, 9, 0.3],
      ],
    }),
  ).toThrow(RangeError);
});
