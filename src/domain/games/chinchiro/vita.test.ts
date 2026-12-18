import { describe, expect, it } from "vitest";
import { enumeratePossibleRolls } from "@/domain/games/chinchiro/cutin";
import { NORMAL_REEL_MS_PER_FACE } from "@/domain/games/chinchiro/cutin.data";
import { FREEZE_RESPIN_MS_PER_FACE } from "@/domain/games/chinchiro/freeze.data";
import { type DiceRoll, type DieValue, evaluateHand } from "@/domain/games/chinchiro/rules";
import {
  buildVitaTargetForInternalRoll,
  evaluateVitaMissed,
  getVitaTriggerRate,
  nextDieFace,
  oppositeDieFace,
  prevDieFace,
  resolveVitaMsPerFace,
  resolveVitaOutcome,
  rollPlannedVita,
} from "@/domain/games/chinchiro/vita";

const ALL_FACES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];
const ALL_216_ROLLS = enumeratePossibleRolls([null, null, null]);

const SHIGORO_PERMUTATIONS: readonly DiceRoll[] = [
  [4, 5, 6],
  [4, 6, 5],
  [5, 4, 6],
  [5, 6, 4],
  [6, 4, 5],
  [6, 5, 4],
];

const HIFUMI_PERMUTATIONS: readonly DiceRoll[] = [
  [1, 2, 3],
  [1, 3, 2],
  [2, 1, 3],
  [2, 3, 1],
  [3, 1, 2],
  [3, 2, 1],
];

describe("vita circular faces, trigger rates, and speeds", () => {
  it("1〜6の循環関数が境界1・6を含めて正しく循環する", () => {
    expect(ALL_FACES.map(prevDieFace)).toEqual([6, 1, 2, 3, 4, 5]);
    expect(ALL_FACES.map(nextDieFace)).toEqual([2, 3, 4, 5, 6, 1]);
    expect(ALL_FACES.map(oppositeDieFace)).toEqual([4, 5, 6, 1, 2, 3]);
  });

  it("全216通りでビタ押し発動率が111=50%・他ゾロ=40%・456全順列=30%・123全順列=50%・他0%に一致する", () => {
    let eligibleCount = 0;
    for (const roll of ALL_216_ROLLS) {
      const hand = evaluateHand(roll);
      const rate = getVitaTriggerRate(hand);
      if (hand.kind === "PINZORO") {
        expect(rate).toBe(0.5);
        eligibleCount += 1;
      } else if (hand.kind === "ARASHI") {
        expect(rate).toBe(0.4);
        eligibleCount += 1;
      } else if (hand.kind === "SHIGORO") {
        expect(rate).toBe(0.3);
        eligibleCount += 1;
      } else if (hand.kind === "HIFUMI") {
        expect(rate).toBe(0.5);
        eligibleCount += 1;
      } else {
        expect(rate).toBe(0);
      }
    }
    expect(eligibleCount).toBe(1 + 5 + 6 + 6);
  });

  it("確率境界と無効・フリーズ予定・対象外役での非消費を保証する", () => {
    const cases: readonly { readonly roll: DiceRoll; readonly rate: number }[] = [
      { roll: [1, 1, 1], rate: 0.5 },
      { roll: [4, 4, 4], rate: 0.4 },
      { roll: [4, 5, 6], rate: 0.3 },
      { roll: [1, 2, 3], rate: 0.5 },
    ];

    for (const { roll, rate } of cases) {
      const hand = evaluateHand(roll);
      expect(rollPlannedVita(hand, true, false, () => rate - 1e-9)).toBe(true);
      expect(rollPlannedVita(hand, true, false, () => rate)).toBe(false);

      let calls = 0;
      const countingRng = () => {
        calls += 1;
        return 0;
      };
      expect(rollPlannedVita(hand, false, false, countingRng)).toBe(false);
      expect(rollPlannedVita(hand, true, true, countingRng)).toBe(false);
      expect(calls).toBe(0);
    }

    let nonEligibleCalls = 0;
    const nonEligibleRng = () => {
      nonEligibleCalls += 1;
      return 0;
    };
    expect(rollPlannedVita(evaluateHand([2, 2, 5]), true, false, nonEligibleRng)).toBe(false);
    expect(rollPlannedVita(evaluateHand([1, 3, 5]), true, false, nonEligibleRng)).toBe(false);
    expect(nonEligibleCalls).toBe(0);
  });

  it("高役ほどリールが遅く、通常回転より遅くフリーズ再回転より速い", () => {
    const pinzoro = resolveVitaMsPerFace(evaluateHand([1, 1, 1]));
    const arashi = resolveVitaMsPerFace(evaluateHand([6, 6, 6]));
    const shigoro = resolveVitaMsPerFace(evaluateHand([4, 5, 6]));
    const hifumi = resolveVitaMsPerFace(evaluateHand([1, 2, 3]));

    expect(NORMAL_REEL_MS_PER_FACE).toBeLessThan(hifumi);
    expect(hifumi).toBeLessThan(shigoro);
    expect(shigoro).toBeLessThan(arashi);
    expect(arashi).toBeLessThan(pinzoro);
    expect(pinzoro).toBeLessThan(FREEZE_RESPIN_MS_PER_FACE);
  });
});

function assertTripleVitaForDie(die: DieValue): void {
  const roll: DiceRoll = [die, die, die];
  const hand = evaluateHand(roll);
  const target = buildVitaTargetForInternalRoll(hand, die);
  expect(target).toEqual({
    mode: "hit",
    faces: [die],
    reach: die === 1 ? "PINZORO" : "ARASHI",
  });

  const expectedMissFace = prevDieFace(die);
  for (const pressed of ALL_FACES) {
    const outcome = resolveVitaOutcome(hand, die, pressed);
    const finalHand = evaluateHand([die, die, outcome.finalFace]);
    const isHit = pressed === die;
    expect(outcome).toEqual({
      finalFace: isHit ? die : expectedMissFace,
      missed: !isHit,
    });
    expect(finalHand).toEqual(
      isHit
        ? hand
        : { kind: "POINT", value: expectedMissFace, rank: 10 + expectedMissFace, multiplier: 1 },
    );
    if (target !== null) expect(evaluateVitaMissed(target, pressed)).toBe(!isHit);
  }
}

function assertShigoroLastReel(perm: DiceRoll, lastIndex: 0 | 1 | 2): void {
  const hand = evaluateHand(perm);
  const targetFace = perm[lastIndex];
  const expectedHits = [prevDieFace(targetFace), targetFace, nextDieFace(targetFace)];
  expect(buildVitaTargetForInternalRoll(hand, targetFace)).toEqual({
    mode: "hit",
    faces: expectedHits,
    reach: "SHIGORO",
  });

  let hitCount = 0;
  for (const pressed of ALL_FACES) {
    const outcome = resolveVitaOutcome(hand, targetFace, pressed);
    const finalDice: DiceRoll = [
      lastIndex === 0 ? outcome.finalFace : perm[0],
      lastIndex === 1 ? outcome.finalFace : perm[1],
      lastIndex === 2 ? outcome.finalFace : perm[2],
    ];
    const isHit = expectedHits.includes(pressed);
    if (isHit) hitCount += 1;
    expect(outcome).toEqual({
      finalFace: isHit ? targetFace : oppositeDieFace(targetFace),
      missed: !isHit,
    });
    expect(evaluateHand(finalDice).kind).toBe(isHit ? "SHIGORO" : "MENASHI");
  }
  expect(hitCount).toBe(3);
}

function assertHifumiLastReel(perm: DiceRoll, lastIndex: 0 | 1 | 2): void {
  const hand = evaluateHand(perm);
  const dangerFace = perm[lastIndex];
  const dangerZone = [prevDieFace(dangerFace), dangerFace, nextDieFace(dangerFace)];
  expect(buildVitaTargetForInternalRoll(hand, dangerFace)).toEqual({
    mode: "avoid",
    faces: dangerZone,
    reach: "HIFUMI",
  });

  let slipCount = 0;
  for (const pressed of ALL_FACES) {
    const outcome = resolveVitaOutcome(hand, dangerFace, pressed);
    const finalDice: DiceRoll = [
      lastIndex === 0 ? outcome.finalFace : perm[0],
      lastIndex === 1 ? outcome.finalFace : perm[1],
      lastIndex === 2 ? outcome.finalFace : perm[2],
    ];
    const isDanger = dangerZone.includes(pressed);
    if (isDanger) slipCount += 1;
    expect(outcome).toEqual({
      finalFace: isDanger ? dangerFace : pressed,
      missed: isDanger,
    });
    if (isDanger) expect(evaluateHand(finalDice).kind).toBe("HIFUMI");
    else expect(evaluateHand(finalDice).kind).not.toBe("HIFUMI");
  }
  expect(slipCount).toBe(3);
}

describe("vita outcome resolution across all permutations and pressed faces", () => {
  it("111と他ゾロは目標1面のみ成功、失敗時は最後の面を1戻す(111→116, 222→221〜666→665)", () => {
    for (const die of ALL_FACES) {
      assertTripleVitaForDie(die);
    }
  });

  it("456全6順列×全3最終リール位置×全6押し面で、前後1面含む3面成功(役維持)・残り3面失敗(必ず目なし)となる", () => {
    for (const perm of SHIGORO_PERMUTATIONS) {
      for (const lastIndex of [0, 1, 2] as const) {
        assertShigoroLastReel(perm, lastIndex);
      }
    }
  });

  it("123全6順列×全3最終リール位置×全6押し面で、危険面±1は滑って123・その他3面は押した面を採用して回避する", () => {
    for (const perm of HIFUMI_PERMUTATIONS) {
      for (const lastIndex of [0, 1, 2] as const) {
        assertHifumiLastReel(perm, lastIndex);
      }
    }

    const hifumi12 = evaluateHand([1, 2, 3]);
    expect(resolveVitaOutcome(hifumi12, 3, 5)).toEqual({ finalFace: 5, missed: false });
    expect(resolveVitaOutcome(hifumi12, 3, 6)).toEqual({ finalFace: 6, missed: false });
    expect(resolveVitaOutcome(hifumi12, 3, 1)).toEqual({ finalFace: 1, missed: false });
    expect(evaluateHand([1, 2, 1])).toEqual({ kind: "POINT", value: 2, rank: 12, multiplier: 1 });
    expect(resolveVitaOutcome(hifumi12, 3, 2)).toEqual({ finalFace: 3, missed: true });
    expect(resolveVitaOutcome(hifumi12, 3, 3)).toEqual({ finalFace: 3, missed: true });
    expect(resolveVitaOutcome(hifumi12, 3, 4)).toEqual({ finalFace: 3, missed: true });
  });
});
