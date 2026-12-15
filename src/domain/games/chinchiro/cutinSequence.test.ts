import { expect, it } from "vitest";
import {
  type CutinObservation,
  enumeratePossibleRolls,
  type StoppedReels,
} from "@/domain/games/chinchiro/cutin";
import {
  CUTIN_DEFINITIONS,
  CUTIN_KINDS,
  type CutinKind,
  type CutinTiming,
} from "@/domain/games/chinchiro/cutin.data";
import { createCutinBalance, cutinTarget } from "@/domain/games/chinchiro/cutinBalance";
import { defaultDistributionPolicy } from "@/domain/games/chinchiro/cutinBalance.data";
import { balanceBucket } from "@/domain/games/chinchiro/cutinBalanceLikelihood";
import { prepareCutinDraw, rollCutinForTiming } from "@/domain/games/chinchiro/cutinSequence";
import { isFreezeTargetRoll, rollFreezeSafeRerollDice } from "@/domain/games/chinchiro/freeze";
import { evaluateHand, resolveMatchup } from "@/domain/games/chinchiro/rules";

const empty: StoppedReels = [null, null, null];
const all = enumeratePossibleRolls(empty);
const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
function select(
  timing: CutinTiming,
  stopped: StoppedReels,
  history: readonly CutinObservation[],
  kinds: CutinKind[],
  roll = all[0],
  used: string[] = [],
) {
  if (!roll) throw Error("missing roll");
  const hand = evaluateHand(roll);
  const { table, candidates } = prepareCutinDraw(timing, stopped, history);
  const row = table[balanceBucket(hand)];
  const i = candidates.findIndex(
    (c) =>
      c.steps.map((s) => s.kind).join() === kinds.join() &&
      (kinds.length !== 3 || c.steps[1]?.mode === "auto"),
  );
  const p = i < 0 ? row.none : (row.probabilities[i] ?? 0);
  const draw = (i < 0 ? 1 - row.none : sum(row.probabilities.slice(0, i))) + p / 2;
  const result = rollCutinForTiming(timing, stopped, hand, history, () => draw, used);
  expect(result.trigger?.steps.map((s) => s.kind) ?? []).toEqual(kinds);
  expect(result.observation.likelihood[balanceBucket(hand)]).toBe(p);
  return result;
}

it("フリーズ不発後の216通りで全候補と無演出の和が1となり、複数枚の目標分布を復元する", () => {
  const { prior, table, candidates } = prepareCutinDraw("spin_start", empty, []);
  expect(candidates.filter((c) => c.steps.length === 1).map((c) => c.steps[0]?.kind)).toEqual(
    CUTIN_KINDS,
  );
  for (const roll of all) {
    const row = table[balanceBucket(evaluateHand(roll))];
    expect(sum(row.probabilities) + row.none).toBeCloseTo(1, 12);
    expect(row.none).toBeGreaterThan(0);
  }
  for (const [i, { cards }] of candidates.entries()) {
    const target = cutinTarget(cards);
    const keys = Object.keys(target) as (keyof typeof target)[];
    const joint = (k: keyof typeof target) => prior[k] * (table[k].probabilities[i] ?? 0);
    const frequency = sum(keys.map(joint));
    expect(frequency).toBeGreaterThan(0);
    if (cards.length === 1) continue;
    for (const k of keys) expect(joint(k) / frequency).toBeCloseTo(target[k], 12);
  }
});

it("タップから自動昇格後に危険割込と同色4枚を描画可能な手順で返す", () => {
  const result = select("spin_start", empty, [], ["blue", "green", "yellow", "red", "black"]);
  expect(result.trigger?.steps.map((s) => s.mode)).toEqual(["tap", "tap", "auto", "auto", "auto"]);
  expect(result.trigger?.steps.filter((s) => s.placement)).toHaveLength(4);
  const repeated = select("spin_start", empty, [], ["red", "red", "red", "red"]);
  expect(new Set(repeated.trigger?.steps.map((s) => s.message)).size).toBe(4);
  const next = prepareCutinDraw("after_first_stop", [1, null, null], [repeated.observation]);
  expect(next.candidates.some((c) => c.steps.some((s) => s.kind === "red"))).toBe(false);
});

it.each([false, true])(
  "無演出を含む実際の尤度で再抽選の区間両端が一致する 第2停止=%s",
  (second) => {
    const first: StoppedReels = [1, null, null];
    const stopped: StoppedReels = second ? [1, 2, null] : first;
    const history = [select("spin_start", empty, [], ["red", "red", "black"]).observation];
    if (second) history.push(select("after_first_stop", first, history, []).observation);
    const pool = enumeratePossibleRolls(stopped).filter((r) => !isFreezeTargetRoll(r));
    const weights = pool.map((r) =>
      history.reduce((p, o) => p * o.likelihood[balanceBucket(evaluateHand(r))], 1),
    );
    let start = 0;
    for (const [index, w] of weights.entries()) {
      for (const edge of [0.001, 0.999]) {
        const draw = () => (start + w * edge) / sum(weights);
        expect(
          rollFreezeSafeRerollDice(
            stopped,
            second ? [0, 1] : [0],
            ["red", "red", "black"],
            true,
            draw,
            history,
          ),
        ).toEqual(pool[index]);
      }
      start += w;
    }
  },
);

it("22確定後は血を抑止し赤を許可、無演出2回の後でも赤赤黒は親5に28.64%で勝つ", () => {
  const stops = [2, 2, null] as const;
  const pool = enumeratePossibleRolls(stops);
  const history = [select("spin_start", empty, [], [], pool[0]).observation];
  history.push(select("after_first_stop", [2, null, null], history, [], pool[0]).observation);
  const { candidates, table } = prepareCutinDraw("after_second_stop", stops, history);
  const index = (kind: CutinKind) =>
    candidates.findIndex((c) => c.steps.length === 1 && c.steps[0]?.kind === kind);
  expect(table.ARASHI.probabilities[index("blood")]).toBe(0);
  expect(table.ARASHI.probabilities[index("red")]).toBeGreaterThan(0);
  history.push(
    select("after_second_stop", stops, history, ["red", "red", "black"], pool[0]).observation,
  );
  const parent = evaluateHand([1, 1, 5]);
  const weights = pool.map((roll) =>
    history.reduce((p, o) => p * o.likelihood[balanceBucket(evaluateHand(roll))], 1),
  );
  const won = pool.map((roll, i) =>
    resolveMatchup(parent, evaluateHand(roll), 1).winner === "child" ? (weights[i] ?? 0) : 0,
  );
  expect(sum(won) / sum(weights)).toBeCloseTo(0.28638341, 7);
});

it.each([
  ["vip_hip", "blood", 0.4],
  ["blood", "vip_mpose", 0.6],
  ["red", "blood", 0.1],
  ["rainbow", "blood", 0.2],
] as const)("既知1から%s→%sのゾロ目率を復元する", (a, b, rate) => {
  const history = [select("spin_start", empty, [], [a]).observation];
  const stopped = [1, null, null] as const;
  const { prior } = prepareCutinDraw("after_first_stop", stopped, history);
  const { likelihood } = select("after_first_stop", stopped, history, [b]).observation;
  const pin = prior.PINZORO * likelihood.PINZORO;
  expect(
    pin / (pin + prior.HIFUMI * likelihood.HIFUMI + prior.MENASHI * likelihood.MENASHI),
  ).toBeCloseTo(rate, 12);
  expect(likelihood.SHIGORO).toBe(0);
});

it("使用済み文言でレパートリーが尽きた種類を候補から除外し、別配点ポリシーへ差し替えられる", () => {
  const exhaustedRed = [...CUTIN_DEFINITIONS.red.repertoire];
  const filtered = prepareCutinDraw("spin_start", empty, [], exhaustedRed);
  expect(filtered.candidates.some((c) => c.steps.some((s) => s.kind === "red"))).toBe(false);

  const custom = createCutinBalance({
    ...defaultDistributionPolicy,
    blood: { ...defaultDistributionPolicy.blood, alone: [50, 20] },
  });
  const baseDraw = prepareCutinDraw("spin_start", empty, []);
  const customDraw = prepareCutinDraw("spin_start", empty, [], undefined, custom.cutinTarget);
  const bloodIndex = customDraw.candidates.findIndex(
    (c) => c.steps.length === 1 && c.steps[0]?.kind === "blood",
  );
  expect(customDraw.table.PINZORO.probabilities[bloodIndex]).toBeGreaterThan(
    baseDraw.table.PINZORO.probabilities[bloodIndex] ?? 0,
  );

  const pinzoroOnlyBlood = createCutinBalance({
    ...defaultDistributionPolicy,
    blood: { ...defaultDistributionPolicy.blood, alone: [50, 50] },
    pinzoroShareOfTriples: 1,
  });
  const afterTwo = prepareCutinDraw(
    "after_first_stop",
    [2, null, null],
    [],
    undefined,
    pinzoroOnlyBlood.cutinTarget,
  );
  const bloodAfterTwoIndex = afterTwo.candidates.findIndex(
    (c) => c.steps.length === 1 && c.steps[0]?.kind === "blood",
  );
  expect(afterTwo.table.ARASHI.probabilities[bloodAfterTwoIndex]).toBe(0);
});
