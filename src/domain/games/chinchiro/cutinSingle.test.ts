import { expect, it } from "vitest";
import { type CutinObservation, enumeratePossibleRolls } from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_KINDS,
  type CutinHandBucket,
  type CutinKind,
} from "@/domain/games/chinchiro/cutin.data";
import { cutinTarget } from "@/domain/games/chinchiro/cutinBalance";
import { balanceBucket } from "@/domain/games/chinchiro/cutinBalanceLikelihood";
import { prepareCutinDraw } from "@/domain/games/chinchiro/cutinSequence";
import { type DiceRoll, evaluateHand } from "@/domain/games/chinchiro/rules";

const timings = ["spin_start", "after_first_stop", "after_second_stop"] as const;
function finalSingleMass(roll: DiceRoll) {
  const bucket = balanceBucket(evaluateHand(roll));
  const mass = new Map<CutinKind, number>();
  function add(k: CutinKind | undefined, p: number) {
    if (k) mass.set(k, (mass.get(k) ?? 0) + p);
  }
  function walk(history: CutinObservation[], kind: CutinKind | undefined, p: number) {
    const n = history.length;
    const timing = timings[n];
    if (!timing) {
      add(kind, p);
      return;
    }
    const { table, candidates, survival } = prepareCutinDraw(
      timing,
      [n > 0 ? roll[0] : null, n > 1 ? roll[1] : null, null],
      history,
    );
    const triple = roll[0] === roll[1] && roll[1] === roll[2];
    const live = triple ? p * (survival[roll[0]] ?? 1) : p;
    add(kind, p - live);
    function next(i: number) {
      const keys = Object.keys(table) as CutinHandBucket[];
      const likelihood = Object.fromEntries(
        keys.map((b) => [b, table[b].probabilities[i] ?? table[b].none]),
      ) as Record<CutinHandBucket, number>;
      const cards = candidates[i]?.steps ?? [];
      const weight = live * likelihood[bucket];
      if (weight && timing)
        walk([...history, { timing, cards, likelihood, survival }], kind ?? cards[0]?.kind, weight);
    }
    next(-1);
    if (!kind)
      candidates.forEach((c, i) => {
        if (c.steps.length === 1) next(i);
      });
  }
  walk([], undefined, 1 / 216);
  return mass;
}

it("全タイミングを通し最終的に1枚だけの全11種で目標率を復元する", () => {
  const rows = enumeratePossibleRolls([null, null, null]).map((roll) => ({
    hand: evaluateHand(roll),
    mass: finalSingleMass(roll),
  }));
  for (const k of CUTIN_KINDS) {
    const q = cutinTarget([{ kind: k, mode: "tap" }]);
    const rate = (predicate: (rank: number) => boolean) =>
      rows.reduce(
        (acc, { hand, mass }) => acc + (predicate(hand.rank) ? (mass.get(k) ?? 0) : 0),
        0,
      );
    const frequency = rate(() => true);
    expect(frequency).toBeGreaterThan(0);
    expect(rate((r) => r > 0) / frequency).toBeCloseTo(1 - q.MENASHI - q.HIFUMI, 5);
    expect(rate((r) => r >= 50) / frequency).toBeCloseTo(q.PINZORO + q.ARASHI + q.SHIGORO, 5);
    expect(rate((r) => r < 0) / frequency).toBeCloseTo(q.HIFUMI, 5);
    expect(rate((r) => r === 0) / frequency).toBeCloseTo(q.MENASHI, 5);
  }
});
