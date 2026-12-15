import { expect, it } from "vitest";
import {
  type CutinSequenceSignature,
  enumeratePossibleRolls,
  computeSequenceOutcomeProbability as probability,
  rollCutinForTiming,
  type StoppedReels,
} from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  CUTIN_KINDS,
  type CutinKind,
} from "@/domain/games/chinchiro/cutin.data";
import { CHANCE_CUTIN_KINDS } from "@/domain/games/chinchiro/cutinMotion.data";
import { DEFAULT_CUTIN_RULE_SET as defaults } from "@/domain/games/chinchiro/cutinRules.data";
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

const menashi = evaluateHand([1, 2, 4]);
function draws(...values: number[]) {
  return () => values.shift() ?? 0.5;
}

it("通常抽選で青から緑に昇格しタップ進行になる", () => {
  const result = rollCutinForTiming(
    "spin_start",
    empty,
    menashi,
    [],
    draws(0, 0.8, 0.6, 0.99, 0.6),
  );
  expect(result?.steps.map((s) => s.kind)).toEqual(["blue", "green"]);
  expect(result?.progressionMode).toBe("tap_step");
});

it("履歴にない使用済み文言も先頭候補と不発判定に反映する", () => {
  const hand = evaluateHand([1, 1, 5]);
  const used = new Set<string>(CUTIN_DEFINITIONS.blue.repertoire);
  const result = rollCutinForTiming("spin_start", empty, hand, [], () => 0, used);
  expect(result?.kind).toBe("green");
  expect(probability("spin_start", empty, hand, [], single("blue"), defaults, used)).toBe(0);
  for (const kind of CUTIN_KINDS)
    for (const message of CUTIN_DEFINITIONS[kind].repertoire) used.add(message);
  expect(rollCutinForTiming("spin_start", empty, hand, [], () => 0, used)).toBeNull();
  expect(probability("spin_start", empty, hand, [], null, defaults, used)).toBe(1);
});

it("昇格色と割り込みの文言が枯渇しても未使用の帯を重ねる", () => {
  const used = new Set<string>(
    CUTIN_KINDS.filter((k) => k !== "blue").flatMap((k) => [...CUTIN_DEFINITIONS[k].repertoire]),
  );
  const result = rollCutinForTiming(
    "spin_start",
    empty,
    menashi,
    [],
    draws(0, 0.99, 0, 0.6, 0),
    used,
  );
  expect(result?.steps.map((s) => s.kind)).toEqual(["blue", "blue", "blue"]);
  expect(new Set(result?.steps.map((s) => s.message)).size).toBe(3);
  const triple: CutinSequenceSignature = {
    steps: ["blue", "blue", "blue"],
    progressionMode: "tap_step",
  };
  expect(probability("spin_start", empty, menashi, [], triple, defaults, used)).toBeCloseTo(
    0.082 * 0.45 * 0.07 * 0.76,
    12,
  );
});

it("先頭確率の総和が1を超えるときは残った乱数区間だけを尤度に使う", () => {
  const hand = evaluateHand([2, 2, 1]);
  const weights = { ...defaults.baseProbabilities.POINT_1 };
  for (const k of CUTIN_KINDS) weights[k] = k === "blue" || k === "green" ? 0.8 : 0;
  const rules = {
    ...defaults,
    timingScale: { ...defaults.timingScale, spin_start: 1 },
    baseProbabilities: { ...defaults.baseProbabilities, POINT_1: weights },
  };
  expect(
    rollCutinForTiming("spin_start", empty, hand, [], draws(0.8, 0), undefined, rules)?.kind,
  ).toBe("green");
  const p = (s: CutinSequenceSignature | null) =>
    probability("spin_start", empty, hand, [], s, rules);
  const outcomes = signatures();
  expect(
    outcomes.filter((s) => s.steps[0] === "green").reduce((sum, s) => sum + p(s), 0),
  ).toBeCloseTo(0.2, 12);
  expect(outcomes.reduce((sum, s) => sum + p(s), p(null))).toBeCloseTo(1, 12);
});

it("不発率ゼロなら減算の丸めで乱数区間の末尾を取りこぼさない", () => {
  const hand = evaluateHand([2, 2, 1]);
  const rules = {
    ...defaults,
    timingScale: { ...defaults.timingScale, spin_start: 1 },
    baseProbabilities: {
      ...defaults.baseProbabilities,
      POINT_1: { ...defaults.baseProbabilities.POINT_1, blue: 0.01, green: 0.29, yellow: 1 },
    },
  };
  expect(probability("spin_start", empty, hand, [], null, rules)).toBe(0);
  expect(
    rollCutinForTiming(
      "spin_start",
      empty,
      hand,
      [],
      draws(0.9999999999999999, 0),
      undefined,
      rules,
    )?.kind,
  ).toBe("yellow");
});

it("未正規化の枚数重みでも残り2件の赤は最大2段で尤度が一致する", () => {
  const history: CutinKind[] = ["red", "red"];
  const used = new Set(CUTIN_DEFINITIONS.red.repertoire.slice(0, 2));
  const rules = {
    ...defaults,
    stackCountWeights: { ...defaults.stackCountWeights, MENASHI: { 1: 0.25, 2: 0.25, 3: 0.25 } },
  };
  const draw = (x: number) =>
    rollCutinForTiming(
      "spin_start",
      empty,
      menashi,
      history,
      draws(0, x, 0, 0.99, 0.99),
      used,
      rules,
    );
  expect(draw(0.875)?.steps.map((s) => s.kind)).toEqual(["red", "red"]);
  expect(draw(0.333)?.steps).toHaveLength(1);
  expect(draw(0.334)?.steps).toHaveLength(2);
  const p = (s: CutinSequenceSignature) =>
    probability("spin_start", empty, menashi, history, s, rules);
  const first = defaults.baseProbabilities.MENASHI.red * defaults.timingScale.spin_start;
  expect(p(single("red"))).toBeCloseTo(first / 3, 12);
  expect(p({ steps: ["red", "red", "red"], progressionMode: "tap_step" })).toBe(0);
});

it("タップと自動の重みが各0.25なら実抽選も尤度も等分する", () => {
  const rules = {
    ...defaults,
    progressionModeWeights: {
      ...defaults.progressionModeWeights,
      MENASHI: { tap_step: 0.25, auto_burst: 0.25 },
    },
  };
  const draw = (x: number) =>
    rollCutinForTiming(
      "spin_start",
      empty,
      menashi,
      [],
      draws(0, 0.8, x, 0.99, 0.6),
      undefined,
      rules,
    );
  expect(draw(0.499)?.progressionMode).toBe("tap_step");
  expect(draw(0.5)?.progressionMode).toBe("auto_burst");
  const p = modes.map((progressionMode) =>
    probability(
      "spin_start",
      empty,
      menashi,
      [],
      { steps: ["blue", "green"], progressionMode },
      rules,
    ),
  );
  expect(p[0]).toBeGreaterThan(0);
  expect(p[0]).toBe(p[1]);
  expect(
    signatures().reduce(
      (sum, s) => sum + probability("spin_start", empty, menashi, [], s, rules),
      probability("spin_start", empty, menashi, [], null, rules),
    ),
  ).toBeCloseTo(1, 12);
});
