import { describe, expect, it } from "vitest";
import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import type { Rng } from "@/domain/games/chinchiro/probability";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";

interface CutinOutcomeCounts {
  total: number;
  positive: number;
  hifumi: number;
}

function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function runSpinToCompletion(config: SlotSpinConfig, rng: Rng) {
  let { state } = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    rng,
  );
  for (const reelIndex of [0, 1, 2] as const) {
    if (state.freeze.triggered && state.stopOrder.length === 0) break;
    ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config, rng));
  }
  if (state.phase === "completed") return state;
  for (const reelIndex of [0, 1, 2] as const) {
    ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config, rng));
  }
  return state;
}

function collectCutinOutcomeStats(spinCount: number): Map<CutinKind, CutinOutcomeCounts> {
  const config: SlotSpinConfig = { allowVita: false, vitaTriggerRate: 0 };
  const stats = new Map<CutinKind, CutinOutcomeCounts>();

  for (let seed = 1; seed <= spinCount; seed += 1) {
    const state = runSpinToCompletion(config, createSeededRng(seed));
    const hand = state.finalHand;
    if (hand === null) continue;
    for (const kind of state.activeCutins) {
      const entry = stats.get(kind) ?? { total: 0, positive: 0, hifumi: 0 };
      entry.total += 1;
      if (hand.rank >= 11) entry.positive += 1;
      if (hand.kind === "HIFUMI") entry.hifumi += 1;
      stats.set(kind, entry);
    }
  }
  return stats;
}

function computeStatRate(
  stats: Map<CutinKind, CutinOutcomeCounts>,
  kind: CutinKind,
  key: "positive" | "hifumi",
): number {
  const entry = stats.get(kind);
  return entry && entry.total > 0 ? entry[key] / entry.total : 0;
}

describe("slotSession real-spin expectations", () => {
  it("既定の途中再抽選あり実スピンでも重ね掛けを含めて色別の強弱と危険系の逆転を保つ", () => {
    const stats = collectCutinOutcomeStats(20000);

    expect(computeStatRate(stats, "gray", "positive")).toBeCloseTo(0.14, 1);
    expect(computeStatRate(stats, "black", "positive")).toBeCloseTo(0.12, 1);
    expect(stats.get("blood")?.positive).toBeGreaterThan(0);
    expect(computeStatRate(stats, "blood", "positive")).toBeLessThan(0.05);
    expect(computeStatRate(stats, "red", "positive")).toBeCloseTo(0.86, 1);
    expect(computeStatRate(stats, "rainbow", "positive")).toBe(1);
    const bluePositive = computeStatRate(stats, "blue", "positive");
    const greenPositive = computeStatRate(stats, "green", "positive");
    const yellowPositive = computeStatRate(stats, "yellow", "positive");
    expect(bluePositive).toBeGreaterThanOrEqual(0.43);
    expect(bluePositive).toBeLessThanOrEqual(0.53);
    expect(greenPositive).toBeGreaterThanOrEqual(0.53);
    expect(greenPositive).toBeLessThanOrEqual(0.63);
    expect(yellowPositive).toBeGreaterThanOrEqual(0.64);
    expect(yellowPositive).toBeLessThanOrEqual(0.74);
    expect(bluePositive).toBeLessThan(greenPositive);
    expect(greenPositive).toBeLessThan(yellowPositive);
    expect(computeStatRate(stats, "gray", "hifumi")).toBeGreaterThanOrEqual(0.4);
    expect(computeStatRate(stats, "gray", "hifumi")).toBeLessThanOrEqual(0.51);
    expect(computeStatRate(stats, "black", "hifumi")).toBeGreaterThanOrEqual(0.3);
    expect(computeStatRate(stats, "black", "hifumi")).toBeLessThanOrEqual(0.39);
    expect(computeStatRate(stats, "blood", "hifumi")).toBeGreaterThanOrEqual(0.8);
  }, 15000);
});
