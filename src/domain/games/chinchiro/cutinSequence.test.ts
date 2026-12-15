import { expect, it } from "vitest";
import {
  type CutinSequenceSignature,
  enumeratePossibleRolls,
  computeSequenceOutcomeProbability as probability,
  rollCutinForTiming,
  type StoppedReels,
} from "@/domain/games/chinchiro/cutin";
import { CUTIN_KINDS, type CutinKind } from "@/domain/games/chinchiro/cutin.data";
import { CHANCE_CUTIN_KINDS } from "@/domain/games/chinchiro/cutinMotion.data";
import { isFreezeTargetRoll, rollFreezeSafeRerollDice } from "@/domain/games/chinchiro/freeze";
import { evaluateHand } from "@/domain/games/chinchiro/rules";

const empty: StoppedReels = [null, null, null];
const all = enumeratePossibleRolls(empty);
const modes = ["tap_step", "auto_burst"] as const;
function single(kind: CutinKind): CutinSequenceSignature {
  return { steps: [kind], progressionMode: "single" };
}
function signatures() {
  const result = CUTIN_KINDS.map(single);
  for (const first of CHANCE_CUTIN_KINDS) {
    for (const last of [...CHANCE_CUTIN_KINDS, "gray", "black"] as const) {
      for (const progressionMode of modes) {
        result.push({ steps: [first, last], progressionMode });
        for (const mid of CHANCE_CUTIN_KINDS)
          result.push({ steps: [first, mid, last], progressionMode });
      }
    }
  }
  return result;
}
function mass() {
  return { total: 0, positive: 0, high: 0 };
}
function add(group: ReturnType<typeof mass>, rank: number, p: number) {
  group.total += p;
  if (rank > 0) group.positive += p;
  if (rank >= 50) group.high += p;
}

it("全216通りで不発を含む確率を保存し枚数・モードの正役率と高役率を順序づける", () => {
  const outcomes = signatures();
  const groups = {
    1: mass(),
    2: mass(),
    3: mass(),
    tap_step: mass(),
    auto_burst: mass(),
    single: mass(),
    redBlack: mass(),
  };
  expect(all).toHaveLength(216);
  for (const roll of all) {
    const hand = evaluateHand(roll);
    let sum = probability("spin_start", empty, hand, [], null);
    for (const sig of outcomes) {
      const p = probability("spin_start", empty, hand, [], sig);
      if (!p) continue;
      sum += p;
      add(groups[sig.steps.length as 1 | 2 | 3], hand.rank, p);
      add(groups[sig.progressionMode], hand.rank, p);
      if (sig.steps.join() === "red,red,black") add(groups.redBlack, hand.rank, p);
    }
    expect(sum).toBeCloseTo(1, 12);
  }
  for (const key of ["positive", "high"] as const) {
    const rate = (k: keyof typeof groups) => groups[k][key] / groups[k].total;
    expect(rate(1)).toBeLessThan(rate(2));
    expect(rate(2)).toBeLessThan(rate(3));
    expect(rate("tap_step")).toBeLessThan(rate("auto_burst"));
  }
  const reversal = groups.redBlack.positive / groups.redBlack.total;
  expect(reversal).toBeGreaterThanOrEqual(0.2);
  expect(reversal).toBeLessThanOrEqual(0.3);
});

it("血の単体頻度は旧版の半分未満、逆転はゾロ目のみでVIPとの複合は後出し優遇", () => {
  let blood = 0;
  let miracle = 0;
  const before = mass(),
    after = mass();
  for (const roll of all) {
    const hand = evaluateHand(roll);
    const p = probability("spin_start", empty, hand, [], single("blood"));
    blood += p;
    if (hand.rank > 0) {
      if (hand.rank < 70) expect(p).toBe(0);
      miracle += p;
    }
    for (const vip of ["vip_hip", "vip_cleavage", "vip_mpose"] as const) {
      const first = probability("spin_start", empty, hand, [], single(vip));
      const vb =
        first *
        probability("after_first_stop", [roll[0], null, null], hand, [vip], single("blood"));
      const bv =
        p * probability("after_first_stop", [roll[0], null, null], hand, ["blood"], single(vip));
      if (hand.kind !== "HIFUMI" && hand.rank < 70) expect(vb + bv).toBe(0);
      add(before, hand.rank, vb);
      add(after, hand.rank, bv);
    }
  }
  expect(blood).toBeLessThan(((108 * 0.002 + 6 * 0.24) * 0.45) / 2);
  expect(miracle / blood).toBeGreaterThan(0);
  expect(miracle / blood).toBeLessThan(0.05);
  expect(before.high / before.total).toBeCloseTo(
    (0.33 * 0.14 + 2 * 0.28 * 0.12) / (0.33 * 0.14 + 2 * 0.28 * 0.12 + 6 * 0.19 * 0.34),
    10,
  );
  expect(before.high / before.total).toBeLessThan(0.5);
  expect(after.high / after.total).toBeGreaterThan(0.5);
  expect(after.high / after.total).toBeCloseTo(0.01766 / (0.01766 + 0.00702), 10);
});

it.each([false, true])(
  "不発と連続演出を含む観測の事後分布から再抽選する (第2停止=%s)",
  (second) => {
    const stack: CutinSequenceSignature = {
      steps: ["red", "red", "black"],
      progressionMode: "tap_step",
    };
    const first: StoppedReels = [1, null, null];
    const stopped: StoppedReels = second ? [1, 2, null] : first;
    const observations = [{ timing: "spin_start", stoppedReels: empty, triggered: stack }] as const;
    const history = second
      ? [
          ...observations,
          { timing: "after_first_stop", stoppedReels: first, triggered: null } as const,
        ]
      : observations;
    const pool = enumeratePossibleRolls(stopped).filter((r) => !isFreezeTargetRoll(r));
    const weights = pool.map((r) => {
      const hand = evaluateHand(r);
      const p = probability("spin_start", empty, hand, [], stack);
      return second ? p * probability("after_first_stop", first, hand, stack.steps, null) : p;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
    let sum = 0;
    for (const [index, w] of weights.entries()) {
      if (!w) continue;
      for (const edge of [0.001, 0.999]) {
        const draw = () => (sum + w * edge) / total;
        expect(
          rollFreezeSafeRerollDice(
            stopped,
            second ? [0, 1] : [0],
            stack.steps,
            true,
            draw,
            history,
          ),
        ).toEqual(pool[index]);
      }
      sum += w;
    }
  },
);

it("同色3枚の後も未使用文言だけを使い枯渇後の同色は尤度もゼロ", () => {
  const hand = evaluateHand([1, 2, 4]);
  const values = [0.075, 0.99, 0.99, 0.1, 0.99, 0.1];
  const first = rollCutinForTiming("spin_start", empty, hand, [], () => values.shift() ?? 0.5);
  const kinds = first?.steps.map((s) => s.kind) ?? [];
  expect(kinds).toEqual(["red", "red", "red"]);
  const used = new Set(first?.steps.map((s) => s.message));
  expect(used.size).toBe(3);
  const second = rollCutinForTiming(
    "after_first_stop",
    [1, null, null],
    hand,
    kinds,
    () => 0,
    used,
  );
  expect(second?.steps).toHaveLength(1);
  expect(second?.kind).toBe("red");
  expect(used.has(second?.message ?? "")).toBe(false);
  expect(probability("after_first_stop", [1, null, null], hand, kinds, single("red"))).toBeCloseTo(
    0.024 * 0.4,
    12,
  );
  expect(
    probability("after_second_stop", [1, 2, null], hand, [...kinds, "red"], single("red")),
  ).toBe(0);
});
