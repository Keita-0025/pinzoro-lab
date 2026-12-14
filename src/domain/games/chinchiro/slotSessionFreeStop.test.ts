import { describe, expect, it } from "vitest";
import { satisfiesAllCutinPromises } from "@/domain/games/chinchiro/cutin";
import { DEFAULT_VITA_MS_PER_FACE } from "@/domain/games/chinchiro/cutin.data";
import type { ReelIndex } from "@/domain/games/chinchiro/presentation";
import type { Rng } from "@/domain/games/chinchiro/probability";
import { evaluateHand } from "@/domain/games/chinchiro/rules";
import {
  clampVitaTriggerRate,
  createInitialSlotSpinState,
  MAX_VITA_TRIGGER_RATE,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";

const ALL_STOP_ORDERS: readonly (readonly [ReelIndex, ReelIndex, ReelIndex])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function completeFrozenAutoStop(
  state: SlotSpinState,
  config: SlotSpinConfig,
  rng: Rng,
): SlotSpinState {
  let current = state;
  for (const reelIndex of [0, 1, 2] as const) {
    ({ state: current } = transitionSlotSpin(
      current,
      { type: "REEL_STOP", reelIndex },
      config,
      rng,
    ));
  }
  return current;
}

function runOrder(
  order: readonly [ReelIndex, ReelIndex, ReelIndex],
  config: SlotSpinConfig,
  seed: number,
): SlotSpinState {
  const rng = createSeededRng(seed);
  let { state } = transitionSlotSpin(
    createInitialSlotSpinState(),
    { type: "SPIN_START" },
    config,
    rng,
  );
  if (state.freeze.triggered) return completeFrozenAutoStop(state, config, rng);
  for (const reelIndex of order) {
    ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex }, config, rng));
    if (state.freeze.triggered && state.stopOrder.length === 0) {
      return completeFrozenAutoStop(state, config, rng);
    }
  }
  return state;
}

describe("slotSession free stop order and 40% vita cap", () => {
  it("全6通りの自由停止順で同一乱数列から同じ停止順出目・カットイン・リーチ・ビタ押し・最終役になる", () => {
    const config: SlotSpinConfig = {
      allowVita: true,
      vitaTriggerRate: 0.4,
      firstStopRerollRate: 0.5,
      secondStopRerollRate: 0.5,
    };

    for (let seed = 1; seed <= 80; seed += 1) {
      const baseline = runOrder([0, 1, 2], config, seed);
      expect(baseline.phase).toBe("completed");
      expect(baseline.finalHand).not.toBeNull();
      if (baseline.finalHand !== null) {
        expect(satisfiesAllCutinPromises(baseline.finalHand, baseline.activeCutins)).toBe(true);
      }

      for (const order of ALL_STOP_ORDERS) {
        const result = runOrder(order, config, seed);
        expect(result.phase).toBe("completed");
        expect(result.freeze).toEqual(baseline.freeze);
        if (result.freeze.triggered) {
          expect(result.stopOrder).toEqual([0, 1, 2]);
          expect(result.finalDice).toEqual(baseline.finalDice);
        } else {
          expect(result.stopOrder).toEqual(order);
          expect(result.stoppedReels[order[0]]).toBe(baseline.stoppedReels[0]);
          expect(result.stoppedReels[order[1]]).toBe(baseline.stoppedReels[1]);
          expect(result.stoppedReels[order[2]]).toBe(baseline.stoppedReels[2]);
        }
        expect(result.plannedSequence).toEqual(baseline.plannedSequence);
        expect(result.activeCutins).toEqual(baseline.activeCutins);
        expect(result.latestCutin).toEqual(baseline.latestCutin);
        expect(result.reach).toBe(baseline.reach);
        expect(result.vita).toEqual(baseline.vita);
        expect(result.finalHand).toEqual(baseline.finalHand);
      }
    }
  });

  it("clampVitaTriggerRate は負数・NaNを0に、0.40超を0.40へハードクランプする", () => {
    expect(MAX_VITA_TRIGGER_RATE).toBe(0.4);
    expect(clampVitaTriggerRate(-0.5)).toBe(0);
    expect(clampVitaTriggerRate(0)).toBe(0);
    expect(clampVitaTriggerRate(Number.NaN)).toBe(0);
    expect(clampVitaTriggerRate(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampVitaTriggerRate(0.2)).toBe(0.2);
    expect(clampVitaTriggerRate(0.4)).toBe(0.4);
    expect(clampVitaTriggerRate(0.5)).toBe(0.4);
    expect(clampVitaTriggerRate(1)).toBe(0.4);
    expect(clampVitaTriggerRate(Number.POSITIVE_INFINITY)).toBe(0.4);
  });

  it("vitaTriggerRate=1.0を渡しても40%上限を超えた乱数ではビタ押しが発動しない", () => {
    const preSecond: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [1, 1, 2],
      stoppedReels: [null, null, 1],
      stopOrder: [2],
    };
    const config: SlotSpinConfig = {
      allowVita: true,
      vitaTriggerRate: 1,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };

    const blockedSeq = [0.99, 0.4];
    let blockedIdx = 0;
    const blocked = transitionSlotSpin(
      preSecond,
      { type: "REEL_STOP", reelIndex: 0 },
      config,
      () => blockedSeq[blockedIdx++] ?? 0.99,
    );
    expect(blocked.state.vita.active).toBe(false);

    const triggeredSeq = [0.99, 0.399];
    let triggeredIdx = 0;
    const triggered = transitionSlotSpin(
      preSecond,
      { type: "REEL_STOP", reelIndex: 0 },
      config,
      () => triggeredSeq[triggeredIdx++] ?? 0.99,
    );
    expect(triggered.state.vita.active).toBe(true);
    expect(triggered.state.vita.msPerFace).toBe(DEFAULT_VITA_MS_PER_FACE);
    expect(triggered.state.vita.target).toEqual({ mode: "hit", faces: [1], reach: "PINZORO" });
  });

  it("非リーチ・カットインなしの通常第3ストップでもビタ押しが自由目押しとして発動しobservedFaceを採用する", () => {
    const preSecond: SlotSpinState = {
      ...createInitialSlotSpinState(),
      phase: "spinning",
      plannedSequence: [2, 5, 4],
      stoppedReels: [null, null, 2],
      stopOrder: [2],
    };
    const config: SlotSpinConfig = {
      allowVita: true,
      vitaTriggerRate: 0.4,
      firstStopRerollRate: 0,
      secondStopRerollRate: 0,
    };

    const seq = [0.99, 0.1];
    let idx = 0;
    const afterSecond = transitionSlotSpin(
      preSecond,
      { type: "REEL_STOP", reelIndex: 1 },
      config,
      () => seq[idx++] ?? 0.99,
    );

    expect(afterSecond.state.reach).toBe("NONE");
    expect(afterSecond.state.activeCutins).toEqual([]);
    expect(afterSecond.state.vita).toEqual({
      active: true,
      msPerFace: DEFAULT_VITA_MS_PER_FACE,
      target: null,
      missed: false,
    });
    expect(afterSecond.emittedCues.some((cue) => cue.type === "VITA_CHANCE")).toBe(true);

    const afterThird = transitionSlotSpin(
      afterSecond.state,
      { type: "REEL_STOP", reelIndex: 0, observedFace: 5 },
      config,
    );
    expect(afterThird.state.phase).toBe("completed");
    expect(afterThird.state.finalDice).toEqual([5, 5, 2]);
    expect(afterThird.state.finalHand).toEqual(evaluateHand([5, 5, 2]));
    expect(afterThird.state.vita.missed).toBe(false);
    expect(afterThird.emittedCues.some((cue) => cue.type === "VITA_MISS")).toBe(false);
  });
});
