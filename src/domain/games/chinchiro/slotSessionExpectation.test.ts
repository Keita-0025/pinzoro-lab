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

const vitaConfig: SlotSpinConfig = { allowVita: true, vitaTriggerRate: 0.2 };

function stopTwice(seed: number) {
  const rng = createSeededRng(seed);
  const start = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    vitaConfig,
    rng,
  );
  const first = transitionSlotSpin(
    start.state,
    { type: "REEL_STOP", reelIndex: 2 },
    vitaConfig,
    rng,
  );
  return transitionSlotSpin(first.state, { type: "REEL_STOP", reelIndex: 0 }, vitaConfig, rng);
}

describe("カットインの保証とビタ押しの発動", () => {
  it.each([
    { seed: 285, kinds: ["rainbow", "rainbow", "rainbow"], dice: [3, 5, 3] },
    { seed: 605, kinds: ["green", "rainbow"], dice: [3, 1, 1] },
    { seed: 209, kinds: ["yellow", "red", "rainbow"], dice: [2, 2, 6] },
    { seed: 1122, kinds: ["rainbow", "vip_mpose"], dice: [5, 6, 5] },
    { seed: 25, kinds: ["vip_mpose", "blood"], dice: [2, 3, 1] },
    { seed: 887903, kinds: ["blood", "vip_cleavage"], dice: [3, 3, 3] },
  ])(
    "保証を破る面がある場合は発動せず停止済みの出目と予定役を保つ（$seed）",
    ({ seed, kinds, dice }) => {
      const { state, emittedCues } = stopTwice(seed);
      expect(state.activeCutins).toEqual(kinds);
      expect(state.plannedSequence).toEqual(dice);
      expect(state.stoppedReels).toEqual([dice[1], null, dice[0]]);
      expect(state.vita.active).toBe(false);
      expect(emittedCues.some((cue) => cue.type === "VITA_CHANCE")).toBe(false);
      for (const observedFace of [1, 2, 3, 4, 5, 6] as const) {
        const result = transitionSlotSpin(
          state,
          { type: "REEL_STOP", reelIndex: 1, observedFace },
          vitaConfig,
        );
        expect(result.state.finalDice).toEqual([dice[1], dice[2], dice[0]]);
        expect(result.emittedCues.some((cue) => cue.type === "VITA_MISS")).toBe(false);
      }
    },
  );

  it.each([
    { seed: 3, kinds: [] },
    { seed: 38, kinds: ["red"] },
    { seed: 530, kinds: ["gray"] },
    { seed: 133, kinds: ["black"] },
    { seed: 8120, kinds: ["blood"] },
    { seed: 43, kinds: ["vip_hip"] },
    { seed: 232, kinds: ["vip_cleavage"] },
    { seed: 21, kinds: ["vip_mpose"] },
  ])("通常のビタ押しでは発動して観測面を採用する（$seed）", ({ seed, kinds }) => {
    const { state, emittedCues } = stopTwice(seed);
    expect(state.activeCutins).toEqual(kinds);
    expect(state.vita.active).toBe(true);
    expect(emittedCues.some((cue) => cue.type === "VITA_CHANCE")).toBe(true);
    const [first, second] = state.plannedSequence;
    for (const observedFace of [1, 2, 3, 4, 5, 6] as const) {
      const result = transitionSlotSpin(
        state,
        { type: "REEL_STOP", reelIndex: 1, observedFace },
        vitaConfig,
      );
      expect(result.state.finalDice).toEqual([second, observedFace, first]);
    }
  });
});
