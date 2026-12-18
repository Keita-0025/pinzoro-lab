import { describe, expect, it } from "vitest";
import type { ReelIndex } from "@/domain/games/chinchiro/presentation";
import type { Rng } from "@/domain/games/chinchiro/probability";
import { type DiceRoll, type DieValue, evaluateHand } from "@/domain/games/chinchiro/rules";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";
import { nextDieFace, prevDieFace } from "@/domain/games/chinchiro/vita";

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
  observedFaceFor?: (state: SlotSpinState, lastReel: ReelIndex) => DieValue | undefined,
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
    const observedFace =
      state.stopOrder.length === 2 && observedFaceFor
        ? observedFaceFor(state, reelIndex)
        : undefined;
    ({ state } = transitionSlotSpin(
      state,
      { type: "REEL_STOP", reelIndex, observedFace },
      config,
      rng,
    ));
    if (state.freeze.triggered && state.stopOrder.length === 0) {
      return completeFrozenAutoStop(state, config, rng);
    }
  }
  return state;
}

describe("slotSession stop-order invariance across all 6 orders", () => {
  it("全6通りの停止順で同一乱数列から同じ内部出目・演出計画・フリーズ・カットイン・最終出目を得る", () => {
    const config: SlotSpinConfig = { allowVita: false };

    for (let seed = 1; seed <= 120; seed += 1) {
      const baseline = runOrder([0, 1, 2], config, seed);
      expect(baseline.phase).toBe("completed");
      expect(baseline.internalDice).not.toBeNull();
      expect(baseline.finalDice).toEqual(baseline.internalDice);

      for (const order of ALL_STOP_ORDERS) {
        const result = runOrder(order, config, seed);
        expect(result.phase).toBe("completed");
        expect(result.internalDice).toEqual(baseline.internalDice);
        expect(result.internalHand).toEqual(baseline.internalHand);
        expect(result.presentationPlan).toEqual(baseline.presentationPlan);
        expect(result.freeze).toEqual(baseline.freeze);
        expect(result.activeCutins).toEqual(baseline.activeCutins);
        expect(result.finalDice).toEqual(baseline.finalDice);
        expect(result.finalHand).toEqual(baseline.finalHand);
        if (!result.freeze.triggered) {
          expect(result.stopOrder).toEqual(order);
        }
      }
    }
  });

  it("456と123の全6順列×全6停止順で残り1本の内部面に対するビタ成否が正しく機能する", () => {
    const config: SlotSpinConfig = { allowVita: true };
    const perms456: readonly DiceRoll[] = [
      [4, 5, 6],
      [4, 6, 5],
      [5, 4, 6],
      [5, 6, 4],
      [6, 4, 5],
      [6, 5, 4],
    ];
    const perms123: readonly DiceRoll[] = [
      [1, 2, 3],
      [1, 3, 2],
      [2, 1, 3],
      [2, 3, 1],
      [3, 1, 2],
      [3, 2, 1],
    ];

    const runForcedVita = (
      dice: DiceRoll,
      order: readonly [ReelIndex, ReelIndex, ReelIndex],
      pickFace: (targetFace: DieValue) => DieValue,
    ) => {
      const seq = [(dice[0] - 0.5) / 6, (dice[1] - 0.5) / 6, (dice[2] - 0.5) / 6, 0.01, 0.01];
      let idx = 0;
      const rng: Rng = () => seq[idx++] ?? 0.01;
      let { state } = transitionSlotSpin(
        createInitialSlotSpinState(),
        { type: "SPIN_START" },
        config,
        rng,
      );
      ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: order[0] }, config));
      ({ state } = transitionSlotSpin(state, { type: "REEL_STOP", reelIndex: order[1] }, config));
      expect(state.vita.active).toBe(true);
      const lastReel = order[2];
      const targetFace = dice[lastReel];
      ({ state } = transitionSlotSpin(
        state,
        { type: "REEL_STOP", reelIndex: lastReel, observedFace: pickFace(targetFace) },
        config,
      ));
      return state;
    };

    for (const perm of perms456) {
      for (const order of ALL_STOP_ORDERS) {
        const hit = runForcedVita(perm, order, (t) => prevDieFace(t));
        expect(hit.finalDice).toEqual(perm);
        expect(hit.finalHand).toEqual(evaluateHand(perm));
        expect(hit.vita.missed).toBe(false);

        const miss = runForcedVita(perm, order, (t) => nextDieFace(nextDieFace(t)));
        expect(miss.finalHand?.kind).toBe("MENASHI");
        expect(miss.vita.missed).toBe(true);
      }
    }

    for (const perm of perms123) {
      for (const order of ALL_STOP_ORDERS) {
        const slip = runForcedVita(perm, order, (d) => nextDieFace(d));
        expect(slip.finalDice).toEqual(perm);
        expect(slip.finalHand?.kind).toBe("HIFUMI");
        expect(slip.vita.missed).toBe(true);

        const avoid = runForcedVita(perm, order, (d) => nextDieFace(nextDieFace(d)));
        expect(avoid.finalHand?.kind).not.toBe("HIFUMI");
        expect(avoid.vita.missed).toBe(false);
        expect(avoid.finalDice?.[order[2]]).toBe(nextDieFace(nextDieFace(perm[order[2]])));
      }
    }
  });
});
