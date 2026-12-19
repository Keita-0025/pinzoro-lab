import { describe, expect, it } from "vitest";
import type { CutinTiming } from "@/domain/games/chinchiro/cutin.data";
import {
  classifyCutinInternalCategory,
  getCutinRouteProbabilities,
} from "@/domain/games/chinchiro/cutinRoute";
import {
  CUTIN_ROUTE_IDS,
  type CutinInternalCategory,
  type CutinRouteId,
  RED_CHAIN_START_TIMING_WEIGHTS,
} from "@/domain/games/chinchiro/cutinRoute.data";
import type { Rng } from "@/domain/games/chinchiro/probability";
import type { ChinchiroHand } from "@/domain/games/chinchiro/rules";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";

interface ExpectationStats {
  readonly categoryTotals: Record<CutinInternalCategory, number>;
  readonly routeByCategory: Record<CutinInternalCategory, Record<CutinRouteId, number>>;
  readonly redChainTimings: Record<CutinTiming, number>;
  readonly reached: Record<"red" | "rainbow" | "vip" | "mpose", { high: number; total: number }>;
  readonly vita: Record<
    "PINZORO" | "ARASHI" | "SHIGORO" | "HIFUMI" | "OTHER" | "FREEZE",
    { eligible: number; active: number }
  >;
  vipHipCount: number;
  vipCleavageCount: number;
  blackReversalHigh: number;
  noCutinPinzoro: number;
}

function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createEmptyRouteCounts(): Record<CutinRouteId, number> {
  return Object.fromEntries(CUTIN_ROUTE_IDS.map((r) => [r, 0])) as Record<CutinRouteId, number>;
}

function createExpectationStats(): ExpectationStats {
  return {
    categoryTotals: { high: 0, point: 0, menashi: 0, hifumi: 0 },
    routeByCategory: {
      high: createEmptyRouteCounts(),
      point: createEmptyRouteCounts(),
      menashi: createEmptyRouteCounts(),
      hifumi: createEmptyRouteCounts(),
    },
    redChainTimings: { spin_start: 0, after_first_stop: 0, after_second_stop: 0 },
    reached: {
      red: { high: 0, total: 0 },
      rainbow: { high: 0, total: 0 },
      vip: { high: 0, total: 0 },
      mpose: { high: 0, total: 0 },
    },
    vita: {
      PINZORO: { eligible: 0, active: 0 },
      ARASHI: { eligible: 0, active: 0 },
      SHIGORO: { eligible: 0, active: 0 },
      HIFUMI: { eligible: 0, active: 0 },
      OTHER: { eligible: 0, active: 0 },
      FREEZE: { eligible: 0, active: 0 },
    },
    vipHipCount: 0,
    vipCleavageCount: 0,
    blackReversalHigh: 0,
    noCutinPinzoro: 0,
  };
}

function runSpinToCompletion(config: SlotSpinConfig, rng: Rng): SlotSpinState {
  let { state } = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    rng,
  );
  if (state.freeze.triggered) {
    for (const reelIndex of [0, 1, 2] as const) {
      ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config, rng));
    }
    return state;
  }
  for (const reelIndex of [0, 1, 2] as const) {
    ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config, rng));
    if (state.freeze.triggered && state.stopOrder.length === 0) {
      for (const autoIdx of [0, 1, 2] as const) {
        ({ state } = transitionSlotSpin(
          state,
          { type: "REEL_STOP", reelIndex: autoIdx },
          config,
          rng,
        ));
      }
      break;
    }
  }
  return state;
}

function recordVitaStat(
  stats: ExpectationStats,
  internalHand: ChinchiroHand,
  active: boolean,
): void {
  const bucket =
    internalHand.kind === "PINZORO" ||
    internalHand.kind === "ARASHI" ||
    internalHand.kind === "SHIGORO" ||
    internalHand.kind === "HIFUMI"
      ? internalHand.kind
      : "OTHER";
  stats.vita[bucket].eligible += 1;
  if (active) stats.vita[bucket].active += 1;
}

function bumpReached(entry: { high: number; total: number }, isHigh: boolean): void {
  entry.total += 1;
  if (isHigh) entry.high += 1;
}

function recordReachedStage(
  stats: ExpectationStats,
  route: CutinRouteId,
  startTiming: CutinTiming | null,
  isHigh: boolean,
  activeCutins: readonly string[],
): void {
  const isRedChain =
    route === "red_stop" || route === "red_rainbow_stop" || route === "red_rainbow_vip";
  if (isRedChain) {
    if (startTiming) stats.redChainTimings[startTiming] += 1;
    bumpReached(stats.reached.red, isHigh);
  }
  if (route === "red_rainbow_stop" || route === "red_rainbow_vip") {
    bumpReached(stats.reached.rainbow, isHigh);
  }
  if (route === "red_rainbow_vip") {
    bumpReached(stats.reached.vip, isHigh);
    if (activeCutins.includes("vip_hip")) stats.vipHipCount += 1;
    if (activeCutins.includes("vip_cleavage")) stats.vipCleavageCount += 1;
  }
  if (route === "vip_mpose") {
    bumpReached(stats.reached.mpose, isHigh);
  }
}

function recordSpinExpectation(stats: ExpectationStats, state: SlotSpinState): void {
  const internalHand = state.internalHand;
  const plan = state.presentationPlan;
  if (!internalHand || !plan) throw new Error("Missing internal state");

  if (state.freeze.triggered) {
    stats.vita.FREEZE.eligible += 1;
    if (state.vita.active) stats.vita.FREEZE.active += 1;
    expect(state.activeCutins).toEqual([]);
    return;
  }

  recordVitaStat(stats, internalHand, state.vita.active);

  const category = classifyCutinInternalCategory(internalHand);
  const route = plan.cutin.route;
  stats.categoryTotals[category] += 1;
  stats.routeByCategory[category][route] += 1;

  const isHigh = category === "high";
  if (route === "black" && isHigh) stats.blackReversalHigh += 1;
  if (route === "none" && internalHand.kind === "PINZORO") stats.noCutinPinzoro += 1;
  recordReachedStage(stats, route, plan.cutin.startTiming, isHigh, state.activeCutins);
}

function expectWithinSigma(observed: number, n: number, p: number, sigma = 5): void {
  expect(n).toBeGreaterThan(0);
  const expected = n * p;
  const sd = Math.sqrt(n * p * (1 - p));
  expect(Math.abs(observed - expected)).toBeLessThan(sigma * sd + 1);
}

function assertRouteTableMatches(stats: ExpectationStats): void {
  for (const category of ["high", "point", "menashi", "hifumi"] as const) {
    const probs = getCutinRouteProbabilities(category);
    const n = stats.categoryTotals[category];
    for (const route of CUTIN_ROUTE_IDS) {
      if (probs[route] === 0) {
        expect(stats.routeByCategory[category][route]).toBe(0);
      } else {
        expectWithinSigma(stats.routeByCategory[category][route], n, probs[route]);
      }
    }
  }
}

function assertPosteriorsAndVitaMatch(stats: ExpectationStats): void {
  expectWithinSigma(stats.reached.red.high, stats.reached.red.total, 708 / 3091.8);
  expectWithinSigma(stats.reached.rainbow.high, stats.reached.rainbow.total, 444 / 967.8);
  expectWithinSigma(stats.reached.vip.high, stats.reached.vip.total, 252 / 385.8);
  expectWithinSigma(stats.reached.mpose.high, stats.reached.mpose.total, 60 / 69);

  expect(stats.vipHipCount + stats.vipCleavageCount).toBe(stats.reached.vip.total);
  expectWithinSigma(stats.vipHipCount, stats.reached.vip.total, 0.5);

  const totalRedChain =
    stats.redChainTimings.spin_start +
    stats.redChainTimings.after_first_stop +
    stats.redChainTimings.after_second_stop;
  expectWithinSigma(
    stats.redChainTimings.spin_start,
    totalRedChain,
    RED_CHAIN_START_TIMING_WEIGHTS.spin_start,
  );
  expectWithinSigma(
    stats.redChainTimings.after_first_stop,
    totalRedChain,
    RED_CHAIN_START_TIMING_WEIGHTS.after_first_stop,
  );
  expectWithinSigma(
    stats.redChainTimings.after_second_stop,
    totalRedChain,
    RED_CHAIN_START_TIMING_WEIGHTS.after_second_stop,
  );

  expect(stats.blackReversalHigh).toBeGreaterThan(20);
  expect(stats.noCutinPinzoro).toBeGreaterThan(20);

  expectWithinSigma(stats.vita.PINZORO.active, stats.vita.PINZORO.eligible, 0.5);
  expectWithinSigma(stats.vita.ARASHI.active, stats.vita.ARASHI.eligible, 0.4);
  expectWithinSigma(stats.vita.SHIGORO.active, stats.vita.SHIGORO.eligible, 0.3);
  expectWithinSigma(stats.vita.HIFUMI.active, stats.vita.HIFUMI.eligible, 0.5);
  expect(stats.vita.OTHER.active).toBe(0);
  expect(stats.vita.FREEZE.active).toBe(0);
}

describe("slotSession seeded Monte Carlo verification against theoretical probabilities", () => {
  it("150,000スピン固定seed試算で経路分布・到達時高役率(23/46/65/87%)・VIP等分・赤開始30/30/40%・ビタ発動率を照合する", () => {
    const spins = 150_000;
    const rng = createSeededRng(20261219);
    const config: SlotSpinConfig = { allowVita: true };
    const stats = createExpectationStats();

    for (let i = 0; i < spins; i += 1) {
      recordSpinExpectation(stats, runSpinToCompletion(config, rng));
    }

    assertRouteTableMatches(stats);
    assertPosteriorsAndVitaMatch(stats);
  }, 25000);
});
