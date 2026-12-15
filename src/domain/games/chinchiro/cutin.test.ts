import { describe, expect, it } from "vitest";
import {
  canEscalateCutin,
  enumeratePossibleRolls,
  getCutinBaseProbabilityForHand,
  getEligibleCutinsForRoll,
  isCutinReachable,
  pickCutinMessage,
  resolveVitaSpinMsPerFace,
  rollCutinForTiming,
  satisfiesAllCutinPromises,
  satisfiesCutinPromise,
} from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  CUTIN_INPUT_GUARD_MS,
  CUTIN_KINDS,
  type CutinKind,
  DEFAULT_VITA_MS_PER_FACE,
  NORMAL_REEL_MS_PER_FACE,
  VITA_SYMBOLS_PER_SEC,
} from "@/domain/games/chinchiro/cutin.data";
import { type DiceRoll, type DieValue, evaluateHand } from "@/domain/games/chinchiro/rules";

const ALL_216_ROLLS: readonly DiceRoll[] = enumeratePossibleRolls([null, null, null]);

const FORBIDDEN_HAND_TERMS = ["ピンゾロ", "ヒフミ", "シゴロ", "アラシ", "出目"] as const;
const REQUIRED_KEYWORDS = [
  "激アツ",
  "チャンス",
  "もしや、、、",
  "怪しい",
  "ヤバい",
  "今、じゃーない",
] as const;

describe("cutin.data definitions and repertoires", () => {
  it("11種すべてのカットイン定義と基本定数が仕様どおりに揃っている", () => {
    expect(CUTIN_KINDS).toHaveLength(11);
    expect(CUTIN_INPUT_GUARD_MS).toBe(350);
    expect(NORMAL_REEL_MS_PER_FACE).toBe(75);
    expect(VITA_SYMBOLS_PER_SEC).toBe(7.0);
    expect(DEFAULT_VITA_MS_PER_FACE).toBe(143);

    for (const kind of CUTIN_KINDS) {
      const def = CUTIN_DEFINITIONS[kind];
      expect(def.kind).toBe(kind);
      expect(def.durationMs).toBeGreaterThanOrEqual(1100);
      expect(def.durationMs).toBeLessThanOrEqual(1300);
      expect(def.repertoire).toHaveLength(4);
    }
  });

  it("全11種のビタ押し速度仕様（固定値および負の系ランダムレンジ）が正確である", () => {
    const expectedFixed: Readonly<Record<string, number>> = {
      blue: 105,
      green: 112,
      yellow: 120,
      red: 130,
      rainbow: 142,
      vip_hip: 150,
      vip_cleavage: 150,
      vip_mpose: 158,
    };

    for (const [kind, ms] of Object.entries(expectedFixed)) {
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0)).toBe(ms);
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0.999)).toBe(ms);
    }

    const expectedRanges: Readonly<Record<string, readonly [number, number]>> = {
      gray: [92, 106],
      black: [84, 98],
      blood: [76, 90],
    };

    for (const [kind, [min, max]] of Object.entries(expectedRanges)) {
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0)).toBe(min);
      expect(resolveVitaSpinMsPerFace(kind as CutinKind, () => 0.999999)).toBe(max);
      for (let step = 0; step <= 20; step++) {
        const speed = resolveVitaSpinMsPerFace(kind as CutinKind, () => step / 21);
        expect(Number.isInteger(speed)).toBe(true);
        expect(speed).toBeGreaterThanOrEqual(min);
        expect(speed).toBeLessThanOrEqual(max);
      }
    }

    expect(resolveVitaSpinMsPerFace(null)).toBe(DEFAULT_VITA_MS_PER_FACE);
  });

  it("全レパートリーに役名や英語が含まれず、必須6キーワードをすべて網羅する", () => {
    const allTexts = CUTIN_KINDS.flatMap((kind) => [...CUTIN_DEFINITIONS[kind].repertoire]);

    for (const text of allTexts) {
      for (const forbidden of FORBIDDEN_HAND_TERMS) {
        expect(text).not.toContain(forbidden);
      }
      expect(text).not.toMatch(/[A-Za-z]/);
    }

    for (const keyword of REQUIRED_KEYWORDS) {
      expect(allTexts.some((text) => text.includes(keyword))).toBe(true);
    }

    expect(CUTIN_DEFINITIONS.blue.repertoire).toEqual([
      "チャンス？",
      "もしや、、、",
      "気配アリ",
      "悪くない流れ",
    ]);
    expect(CUTIN_DEFINITIONS.vip_mpose.repertoire).toEqual([
      "禁断の領域",
      "すべてを賭けろ",
      "天国か地獄か、己の腕次第",
      "震えて押せ",
    ]);
    expect(CUTIN_DEFINITIONS.blood.repertoire).toEqual([
      "ヤバい！！逃げろ！！",
      "今、じゃーない…！！",
      "終わりの気配",
      "最悪が来る…",
    ]);
  });
});

function sumCutinMass(
  kind: CutinKind,
  predicate: (hand: ReturnType<typeof evaluateHand>) => boolean,
): number {
  let mass = 0;
  for (const roll of ALL_216_ROLLS) {
    const hand = evaluateHand(roll);
    if (predicate(hand)) {
      mass += getCutinBaseProbabilityForHand(hand, kind);
    }
  }
  return mass;
}

function conditionalRate(
  kind: CutinKind,
  predicate: (hand: ReturnType<typeof evaluateHand>) => boolean,
): number {
  const total = sumCutinMass(kind, () => true);
  return sumCutinMass(kind, predicate) / total;
}

describe("Bayesian expectations over all 216 uniform 3D6 rolls", () => {
  it("全216通りで各出目の確率合計が1.0以下であり、全11種の条件付き期待値が仕様を満たす", () => {
    expect(ALL_216_ROLLS).toHaveLength(216);

    for (const roll of ALL_216_ROLLS) {
      const hand = evaluateHand(roll);
      const sum = CUTIN_KINDS.reduce(
        (acc, kind) => acc + getCutinBaseProbabilityForHand(hand, kind),
        0,
      );
      expect(sum).toBeGreaterThanOrEqual(0);
      expect(sum).toBeLessThanOrEqual(1.0000001);
    }

    const isPositive = (hand: ReturnType<typeof evaluateHand>) => hand.rank >= 11;
    const isRank13Plus = (hand: ReturnType<typeof evaluateHand>) => hand.rank >= 13;
    const isRank14Plus = (hand: ReturnType<typeof evaluateHand>) => hand.rank >= 14;
    const isRank15Plus = (hand: ReturnType<typeof evaluateHand>) => hand.rank >= 15;
    const isHifumi = (hand: ReturnType<typeof evaluateHand>) => hand.kind === "HIFUMI";

    expect(conditionalRate("blue", isPositive)).toBeCloseTo(0.52252816, 6);
    expect(conditionalRate("green", isPositive)).toBeCloseTo(0.6271777, 6);
    expect(conditionalRate("yellow", isPositive)).toBeCloseTo(0.72557877, 6);
    expect(conditionalRate("red", isPositive)).toBeCloseTo(0.84083045, 6);
    expect(conditionalRate("gray", isPositive)).toBeCloseTo(0.18550228, 6);
    expect(conditionalRate("black", isPositive)).toBeCloseTo(0.16193573, 6);
    expect(conditionalRate("blood", isPositive)).toBeCloseTo(0.03727715, 6);
    expect(conditionalRate("rainbow", isRank13Plus)).toBe(1);

    expect(conditionalRate("vip_hip", (hand) => isRank14Plus(hand) || isHifumi(hand))).toBe(1);
    expect(sumCutinMass("vip_hip", isRank14Plus)).toBeGreaterThan(0);
    expect(sumCutinMass("vip_hip", isHifumi)).toBeGreaterThan(0);

    expect(conditionalRate("vip_cleavage", (hand) => isRank14Plus(hand) || isHifumi(hand))).toBe(1);
    expect(sumCutinMass("vip_cleavage", isRank14Plus)).toBeGreaterThan(0);
    expect(sumCutinMass("vip_cleavage", isHifumi)).toBeGreaterThan(0);

    expect(conditionalRate("vip_mpose", (hand) => isRank15Plus(hand) || isHifumi(hand))).toBe(1);
    expect(sumCutinMass("vip_mpose", isRank15Plus)).toBeGreaterThan(0);
    expect(sumCutinMass("vip_mpose", isHifumi)).toBeGreaterThan(0);

    expect(conditionalRate("gray", isHifumi)).toBeGreaterThanOrEqual(0.4);
    expect(conditionalRate("gray", isHifumi)).toBeLessThanOrEqual(0.5);

    expect(conditionalRate("black", isHifumi)).toBeGreaterThanOrEqual(0.5);
    expect(conditionalRate("black", isHifumi)).toBeLessThanOrEqual(0.7);

    expect(conditionalRate("blood", isHifumi)).toBeGreaterThanOrEqual(0.8);
  });
});

describe("cutin reachability, promise, and escalation rules", () => {
  it("残りリールからの到達可能性を正確に判定する", () => {
    expect(isCutinReachable([1, 2, null], "vip_hip")).toBe(false);
    expect(isCutinReachable([1, 2, null], "vip_cleavage")).toBe(false);
    expect(isCutinReachable([1, 2, null], "vip_mpose")).toBe(false);
    expect(isCutinReachable([1, 2, null], "rainbow")).toBe(false);
    expect(isCutinReachable([1, 2, null], "red")).toBe(true);
    expect(isCutinReachable([1, 2, null], "gray")).toBe(true);
    expect(isCutinReachable([1, 2, null], "blood")).toBe(true);

    expect(isCutinReachable([4, 5, null], "gray")).toBe(false);
    expect(isCutinReachable([4, 5, null], "black")).toBe(false);
    expect(isCutinReachable([4, 5, null], "blood")).toBe(false);
    expect(isCutinReachable([4, 5, null], "vip_mpose")).toBe(true);

    expect(isCutinReachable([4, 4, null], "red")).toBe(true);
    expect(isCutinReachable([4, 4, null], "rainbow")).toBe(true);
    expect(isCutinReachable([4, 4, null], "vip_hip")).toBe(true);
    expect(isCutinReachable([4, 4, null], "vip_cleavage")).toBe(true);
    expect(isCutinReachable([4, 4, null], "vip_mpose")).toBe(true);
    expect(isCutinReachable([4, 4, null], "blood")).toBe(false);
  });

  it("同色継続・VIPと血の相互遷移を許し虹から危険系への転落を防ぐ", () => {
    const hifumi = evaluateHand([1, 2, 3]);
    const point5 = evaluateHand([2, 2, 5]);
    const pinzoro = evaluateHand([1, 1, 1]);

    for (const kind of CUTIN_KINDS) {
      expect(canEscalateCutin(null, kind, pinzoro)).toBe(true);
      expect(canEscalateCutin(kind, kind, pinzoro)).toBe(
        ["blue", "green", "yellow", "red", "rainbow"].includes(kind),
      );
    }

    expect(canEscalateCutin("blue", "green", point5)).toBe(true);
    expect(canEscalateCutin("green", "blue", point5)).toBe(false);
    expect(canEscalateCutin("yellow", "red", point5)).toBe(true);
    expect(canEscalateCutin("red", "rainbow", point5)).toBe(true);
    expect(canEscalateCutin("rainbow", "vip_hip", point5)).toBe(true);
    expect(canEscalateCutin("vip_hip", "vip_cleavage", point5)).toBe(false);
    expect(canEscalateCutin("vip_hip", "vip_mpose", point5)).toBe(true);
    expect(canEscalateCutin("vip_mpose", "rainbow", point5)).toBe(false);

    expect(canEscalateCutin("blue", "gray", hifumi)).toBe(true);
    expect(canEscalateCutin("yellow", "blood", hifumi)).toBe(true);
    expect(canEscalateCutin("blue", "gray", point5)).toBe(true);

    const guaranteedKinds: readonly CutinKind[] = [
      "rainbow",
      "vip_hip",
      "vip_cleavage",
      "vip_mpose",
    ];
    const dangerKinds: readonly CutinKind[] = ["gray", "black", "blood"];

    for (const guaranteed of guaranteedKinds) {
      for (const danger of dangerKinds) {
        const allowed = guaranteed !== "rainbow" && danger === "blood";
        expect(canEscalateCutin(guaranteed, danger, hifumi)).toBe(allowed);
        expect(canEscalateCutin(guaranteed, danger, pinzoro)).toBe(allowed);
      }
    }

    expect(canEscalateCutin("gray", "black", hifumi)).toBe(true);
    expect(canEscalateCutin("black", "blood", hifumi)).toBe(true);
    expect(canEscalateCutin("blood", "gray", hifumi)).toBe(false);
    expect(canEscalateCutin("gray", "red", pinzoro)).toBe(false);
    expect(canEscalateCutin("blood", "vip_mpose", hifumi)).toBe(true);
  });

  it("複合約束とメッセージ抽選・タイミング抽選が期待どおりに動く", () => {
    const point2 = evaluateHand([1, 1, 2]);
    const point5 = evaluateHand([1, 1, 5]);
    const hifumi = evaluateHand([1, 2, 3]);

    expect(satisfiesCutinPromise(point2, "red")).toBe(true);
    expect(satisfiesCutinPromise(point2, "rainbow")).toBe(false);
    expect(satisfiesAllCutinPromises(point5, ["red", "vip_mpose"])).toBe(true);
    expect(satisfiesAllCutinPromises(hifumi, ["red", "vip_mpose"])).toBe(true);
    expect(satisfiesAllCutinPromises(hifumi, ["blue", "vip_mpose"])).toBe(true);

    const eligibleHifumiOn12 = getEligibleCutinsForRoll([1, 2, null], hifumi, ["blue"]);
    expect(eligibleHifumiOn12).not.toContain("vip_hip");
    expect(eligibleHifumiOn12).not.toContain("vip_mpose");
    expect(eligibleHifumiOn12).toContain("blood");

    const trigger = rollCutinForTiming("spin_start", [null, null, null], point5, [], () => 0);
    expect(trigger).not.toBeNull();
    expect(trigger?.timing).toBe("spin_start");
    if (trigger !== null) {
      expect(CUTIN_DEFINITIONS[trigger.kind].repertoire).toContain(trigger.message);
    }

    const firstMsg = pickCutinMessage("rainbow", () => 0);
    const lastMsg = pickCutinMessage("rainbow", () => 0.99);
    expect(firstMsg).toBe(CUTIN_DEFINITIONS.rainbow.repertoire[0]);
    expect(lastMsg).toBe(CUTIN_DEFINITIONS.rainbow.repertoire[3]);

    const allFaces: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
    expect(enumeratePossibleRolls([3, null, null])).toHaveLength(allFaces.length * allFaces.length);
  });
});
