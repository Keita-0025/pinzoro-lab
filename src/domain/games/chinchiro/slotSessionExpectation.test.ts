import { describe, expect, it } from "vitest";
import type { StoppedReels } from "@/domain/games/chinchiro/cutin";
import { CUTIN_KINDS, type CutinKind } from "@/domain/games/chinchiro/cutin.data";
import { balanceBucket } from "@/domain/games/chinchiro/cutinBalanceLikelihood";

import { prepareCutinDraw } from "@/domain/games/chinchiro/cutinSequence";
import type { Rng } from "@/domain/games/chinchiro/probability";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";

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

function counts() {
  return { observed: 0, expected: 0, variance: 0 };
}
function checkCount(count: ReturnType<typeof counts>) {
  expect(Math.abs(count.observed - count.expected)).toBeLessThan(5 * Math.sqrt(count.variance) + 1);
}

function record(
  stats: Map<CutinKind, ReturnType<typeof counts>[]>,
  state: SlotSpinState,
  first: number,
) {
  const hand = state.finalHand;
  if (!hand) throw Error("Missing hand");
  const obs = state.cutinObservations[first];
  const card = obs?.cards[0];
  if (!obs || !card || obs.cards.length !== 1) return;
  const stops: StoppedReels = [
    first > 0 ? state.stoppedReels[0] : null,
    first > 1 ? state.stoppedReels[1] : null,
    null,
  ];
  const { prior } = prepareCutinDraw(obs.timing, stops, state.cutinObservations.slice(0, first));
  const keys = Object.keys(prior) as (keyof typeof prior)[];
  const mass = (k: keyof typeof prior) => prior[k] * obs.likelihood[k];
  const total = keys.reduce((a, b) => a + mass(b), 0);
  const high = (mass("ARASHI") + mass("PINZORO") + mass("SHIGORO")) / total;
  const f = mass("HIFUMI") / total,
    m = mass("MENASHI") / total;
  const probabilities = [1 - f - m, high, f, m];
  const observed = [
    hand.rank > 0,
    hand.rank >= 50,
    hand.kind === "HIFUMI",
    hand.kind === "MENASHI",
  ];
  stats.get(card.kind)?.forEach((count, j) => {
    const p = probabilities[j] ?? 0;
    count.expected += p;
    count.variance += p * (1 - p);
    count.observed += Number(observed[j]);
  });
  if (obs.likelihood[balanceBucket(hand)] === 0) throw Error("Impossible observed hand");
}

describe("slotSession real-spin expectations", () => {
  it("再抽選後も初回の単独演出の正役・高役・ヒフミ・目なしが観測時の条件付き分布と一致する", () => {
    const stats = new Map(CUTIN_KINDS.map((k) => [k, [counts(), counts(), counts(), counts()]]));
    const rng = createSeededRng(7772026);
    let nonePin = 0;
    for (let i = 0; i < 20000; i++) {
      const state = runSpinToCompletion({ allowVita: false, vitaTriggerRate: 0 }, rng);
      const hand = state.finalHand;
      if (!hand) throw Error("Spin did not finish");
      const first = state.cutinObservations.findIndex((o) => o.cards.length > 0);
      if (first < 0 && !state.freeze.triggered && hand.kind === "PINZORO") nonePin++;
      record(stats, state, first);
    }
    expect(nonePin).toBeGreaterThan(0);
    for (const group of stats.values()) {
      expect(group.reduce((s, c) => s + c.observed, 0)).toBeGreaterThan(10);
      for (const c of group) checkCount(c);
    }
  }, 15000);
});
