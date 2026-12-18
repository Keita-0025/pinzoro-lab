import { describe, expect, it } from "vitest";
import type { CutinTiming } from "@/domain/games/chinchiro/cutin.data";
import {
  buildCutinPlanForSpin,
  classifyCutinInternalCategory,
  EMPTY_CUTIN_PLAN,
  getCutinRouteProbabilities,
  rollCutinRoute,
} from "@/domain/games/chinchiro/cutinRoute";
import {
  CUTIN_EARLY_ROUTE_IDS,
  CUTIN_RED_ONWARD_ROUTE_IDS,
  CUTIN_ROUTE_BASE_PERCENT,
  CUTIN_ROUTE_IDS,
  type CutinInternalCategory,
  FREEZE_EXPECTED_ROLL_COUNT,
  HIGH_HAND_ROLL_COUNT,
  NON_FREEZE_HIGH_EARLY_WEIGHTS,
  NON_FREEZE_HIGH_RED_ONWARD_SCALE,
  NON_FREEZE_HIGH_ROLL_COUNT,
} from "@/domain/games/chinchiro/cutinRoute.data";
import { evaluateHand } from "@/domain/games/chinchiro/rules";

const CATEGORIES: readonly CutinInternalCategory[] = ["high", "point", "menashi", "hifumi"];

describe("cutinRoute probability table and theoretical posteriors", () => {
  it("全4区分の経路確率の和が1で、非フリーズ高役列のみ赤以降を12/11.42倍・残りを10:8:7:9で配分する", () => {
    expect(FREEZE_EXPECTED_ROLL_COUNT).toBeCloseTo(0.58, 12);
    expect(NON_FREEZE_HIGH_ROLL_COUNT).toBeCloseTo(11.42, 12);
    expect(NON_FREEZE_HIGH_RED_ONWARD_SCALE).toBeCloseTo(12 / 11.42, 12);

    for (const category of CATEGORIES) {
      const probs = getCutinRouteProbabilities(category);
      const total = CUTIN_ROUTE_IDS.reduce((sum, route) => sum + probs[route], 0);
      expect(total).toBeCloseTo(1, 12);
      for (const route of CUTIN_ROUTE_IDS) {
        expect(probs[route]).toBeGreaterThanOrEqual(0);
        expect(probs[route]).toBeLessThanOrEqual(1);
      }
    }

    const highProbs = getCutinRouteProbabilities("high");
    for (const route of CUTIN_RED_ONWARD_ROUTE_IDS) {
      expect(highProbs[route]).toBeCloseTo(
        (CUTIN_ROUTE_BASE_PERCENT[route][0] / 100) * (12 / 11.42),
        12,
      );
    }

    const earlySum = CUTIN_EARLY_ROUTE_IDS.reduce((sum, route) => sum + highProbs[route], 0);
    const weightSum = 10 + 8 + 7 + 9;
    for (const route of CUTIN_EARLY_ROUTE_IDS) {
      expect(highProbs[route] / earlySum).toBeCloseTo(
        NON_FREEZE_HIGH_EARLY_WEIGHTS[route] / weightSum,
        12,
      );
    }

    const directCols: readonly (readonly [CutinInternalCategory, 1 | 2 | 3])[] = [
      ["point", 1],
      ["menashi", 2],
      ["hifumi", 3],
    ];
    for (const [category, col] of directCols) {
      const probs = getCutinRouteProbabilities(category);
      for (const route of CUTIN_ROUTE_IDS) {
        expect(probs[route]).toBeCloseTo(CUTIN_ROUTE_BASE_PERCENT[route][col] / 100, 12);
      }
    }
  });

  it("フリーズ込み216通り全体で、赤/虹/VIP/Mポーズ到達時の内部高役率が理論値22.90/45.88/65.32/86.96%と一致する", () => {
    const highMass = (route: (typeof CUTIN_ROUTE_IDS)[number]) =>
      (NON_FREEZE_HIGH_ROLL_COUNT / 216) * getCutinRouteProbabilities("high")[route];
    const totalMass = (route: (typeof CUTIN_ROUTE_IDS)[number]) =>
      highMass(route) +
      (90 / 216) * getCutinRouteProbabilities("point")[route] +
      (108 / 216) * getCutinRouteProbabilities("menashi")[route] +
      (6 / 216) * getCutinRouteProbabilities("hifumi")[route];

    const reachRedHigh =
      highMass("red_stop") + highMass("red_rainbow_stop") + highMass("red_rainbow_vip");
    const reachRedTotal =
      totalMass("red_stop") + totalMass("red_rainbow_stop") + totalMass("red_rainbow_vip");
    expect(reachRedHigh / reachRedTotal).toBeCloseTo(708 / 3091.8, 10);
    expect(Math.round((reachRedHigh / reachRedTotal) * 100)).toBe(23);

    const reachRainbowHigh = highMass("red_rainbow_stop") + highMass("red_rainbow_vip");
    const reachRainbowTotal = totalMass("red_rainbow_stop") + totalMass("red_rainbow_vip");
    expect(reachRainbowHigh / reachRainbowTotal).toBeCloseTo(444 / 967.8, 10);
    expect(Math.round((reachRainbowHigh / reachRainbowTotal) * 100)).toBe(46);

    const reachVipHigh = highMass("red_rainbow_vip");
    const reachVipTotal = totalMass("red_rainbow_vip");
    expect(reachVipHigh / reachVipTotal).toBeCloseTo(252 / 385.8, 10);
    expect(Math.round((reachVipHigh / reachVipTotal) * 100)).toBe(65);

    const reachMposeHigh = highMass("vip_mpose");
    const reachMposeTotal = totalMass("vip_mpose");
    expect(reachMposeHigh / reachMposeTotal).toBeCloseTo(60 / 69, 10);
    expect(Math.round((reachMposeHigh / reachMposeTotal) * 100)).toBe(87);

    expect(HIGH_HAND_ROLL_COUNT).toBe(12);
    expect(highMass("none")).toBeGreaterThan(0);
    expect(highMass("black")).toBeGreaterThan(0);
  });

  it("rollCutinRouteが各区分の累積確率境界で正確に経路を切り替える", () => {
    const sampleHands = {
      high: evaluateHand([1, 1, 1]),
      point: evaluateHand([2, 2, 5]),
      menashi: evaluateHand([1, 3, 5]),
      hifumi: evaluateHand([1, 2, 3]),
    } as const;

    for (const category of CATEGORIES) {
      const hand = sampleHands[category];
      expect(classifyCutinInternalCategory(hand)).toBe(category);
      const probs = getCutinRouteProbabilities(category);
      let cursor = 0;
      for (const route of CUTIN_ROUTE_IDS) {
        const p = probs[route];
        if (p <= 0) continue;
        expect(rollCutinRoute(hand, () => cursor + 1e-12)).toBe(route);
        expect(rollCutinRoute(hand, () => cursor + p - 1e-12)).toBe(route);
        cursor += p;
      }
    }
  });
});

describe("cutinRoute timing, continuous playback, and deduplication", () => {
  function drawRouteIndex(
    category: CutinInternalCategory,
    targetRoute: (typeof CUTIN_ROUTE_IDS)[number],
  ) {
    const probs = getCutinRouteProbabilities(category);
    let cursor = 0;
    for (const route of CUTIN_ROUTE_IDS) {
      const p = probs[route];
      if (route === targetRoute) return cursor + p * 0.5;
      cursor += p;
    }
    throw new Error(`Route not found: ${targetRoute}`);
  }

  it("フリーズ予定投は乱数を消費せず無予告計画を返す", () => {
    let calls = 0;
    const plan = buildCutinPlanForSpin(evaluateHand([1, 1, 1]), true, () => {
      calls += 1;
      return 0.5;
    });
    expect(plan).toEqual(EMPTY_CUTIN_PLAN);
    expect(calls).toBe(0);
  });

  it("赤系開始タイミングの境界(30/30/40%)と遅い場合の既存連続再生(auto_burst・キュー連続)を満たす", () => {
    const highHand = evaluateHand([1, 1, 1]);
    const rainbowRouteDraw = drawRouteIndex("high", "red_rainbow_stop");
    const vipRouteDraw = drawRouteIndex("high", "red_rainbow_vip");

    const timingCases: readonly { readonly u: number; readonly expected: CutinTiming }[] = [
      { u: 0, expected: "spin_start" },
      { u: 0.299999, expected: "spin_start" },
      { u: 0.3, expected: "after_first_stop" },
      { u: 0.599999, expected: "after_first_stop" },
      { u: 0.6, expected: "after_second_stop" },
      { u: 0.999999, expected: "after_second_stop" },
    ];

    for (const { u, expected } of timingCases) {
      const seq = [rainbowRouteDraw, u, 0.5, 0.5, 0.5, 0.5, 0.5];
      let idx = 0;
      const plan = buildCutinPlanForSpin(highHand, false, () => seq[idx++] ?? 0.5);
      expect(plan.route).toBe("red_rainbow_stop");
      expect(plan.startTiming).toBe(expected);
      if (expected === "after_second_stop") {
        expect(plan.cuesByTiming.spin_start).toHaveLength(0);
        expect(plan.cuesByTiming.after_first_stop).toHaveLength(0);
        expect(plan.cuesByTiming.after_second_stop).toHaveLength(1);
        const burst = plan.cuesByTiming.after_second_stop[0];
        expect(burst?.progressionMode).toBe("auto_burst");
        expect(burst?.steps.map((s) => s.kind)).toEqual(["red", "rainbow"]);
      }
    }

    const vipStartAtLever = [vipRouteDraw, 0.1, 0.25];
    let i0 = 0;
    const plan0 = buildCutinPlanForSpin(highHand, false, () => vipStartAtLever[i0++] ?? 0.5);
    expect(plan0.cuesByTiming.spin_start.map((c) => c.kind)).toEqual(["red"]);
    expect(plan0.cuesByTiming.after_first_stop.map((c) => c.kind)).toEqual(["rainbow"]);
    expect(plan0.cuesByTiming.after_second_stop.map((c) => c.kind)).toEqual(["vip_hip"]);

    const vipStartAtFirst = [vipRouteDraw, 0.45, 0.75];
    let i1 = 0;
    const plan1 = buildCutinPlanForSpin(highHand, false, () => vipStartAtFirst[i1++] ?? 0.5);
    expect(plan1.cuesByTiming.spin_start).toHaveLength(0);
    expect(plan1.cuesByTiming.after_first_stop.map((c) => c.kind)).toEqual(["red"]);
    expect(plan1.cuesByTiming.after_second_stop.map((c) => c.kind)).toEqual([
      "rainbow",
      "vip_cleavage",
    ]);

    const vipStartAtSecond = [vipRouteDraw, 0.85, 0.2];
    let i2 = 0;
    const plan2 = buildCutinPlanForSpin(highHand, false, () => vipStartAtSecond[i2++] ?? 0.5);
    expect(plan2.cuesByTiming.spin_start).toHaveLength(0);
    expect(plan2.cuesByTiming.after_first_stop).toHaveLength(0);
    expect(plan2.cuesByTiming.after_second_stop).toHaveLength(2);
    expect(plan2.cuesByTiming.after_second_stop[0]?.progressionMode).toBe("auto_burst");
    expect(plan2.cuesByTiming.after_second_stop[0]?.steps.map((s) => s.kind)).toEqual([
      "red",
      "rainbow",
    ]);
    expect(plan2.cuesByTiming.after_second_stop[1]?.kind).toBe("vip_hip");
  });

  it("同色重ね演出で文言が重複せず配置が生成される", () => {
    const highHand = evaluateHand([4, 5, 6]);
    const redDraw = drawRouteIndex("high", "red_stop");
    const seq = [redDraw, 0.1, 0.1, 0.1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
    let idx = 0;
    const plan = buildCutinPlanForSpin(highHand, false, () => seq[idx++] ?? 0.5);
    const trigger = plan.cuesByTiming.spin_start[0];
    expect(trigger?.steps.map((s) => s.kind)).toEqual(["red", "red"]);
    expect(new Set(trigger?.steps.map((s) => s.message)).size).toBe(2);
    expect(trigger?.steps.every((s) => s.placement !== null)).toBe(true);
  });
});
