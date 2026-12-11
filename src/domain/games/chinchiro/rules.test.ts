import { describe, expect, it } from "vitest";
import { evaluateHand, resolveMatchup } from "@/domain/games/chinchiro/rules";

describe("evaluateHand", () => {
  it("ピンゾロ・アラシ・シゴロ・ヒフミを正しく判定する", () => {
    expect(evaluateHand([1, 1, 1])).toMatchObject({ kind: "PINZORO", multiplier: 5 });
    expect(evaluateHand([5, 5, 5])).toMatchObject({ kind: "ARASHI", value: 5, multiplier: 3 });
    expect(evaluateHand([6, 4, 5])).toMatchObject({ kind: "SHIGORO", multiplier: 2 });
    expect(evaluateHand([3, 1, 2])).toMatchObject({ kind: "HIFUMI", multiplier: 2 });
  });

  it("目ありと目なしを正しく判定する", () => {
    expect(evaluateHand([2, 6, 2])).toMatchObject({ kind: "POINT", value: 6, multiplier: 1 });
    expect(evaluateHand([4, 4, 1])).toMatchObject({ kind: "POINT", value: 1, multiplier: 1 });
    expect(evaluateHand([1, 4, 6])).toMatchObject({ kind: "MENASHI", multiplier: 1 });
  });
});

describe("resolveMatchup", () => {
  it("役の強弱と倍率に応じてチップ移動を算出する", () => {
    const pinzoro = evaluateHand([1, 1, 1]);
    const arashi6 = evaluateHand([6, 6, 6]);
    const point5 = evaluateHand([2, 2, 5]);
    const hifumi = evaluateHand([1, 2, 3]);

    expect(resolveMatchup(point5, pinzoro, 100)).toEqual({
      winner: "child",
      childChipDelta: 500,
      parentChipDelta: -500,
    });

    expect(resolveMatchup(arashi6, hifumi, 100)).toEqual({
      winner: "parent",
      childChipDelta: -300,
      parentChipDelta: 300,
    });

    expect(resolveMatchup(point5, hifumi, 100)).toEqual({
      winner: "parent",
      childChipDelta: -200,
      parentChipDelta: 200,
    });
  });

  it("同じ強さの役は引き分けになる", () => {
    const a = evaluateHand([2, 2, 4]);
    const b = evaluateHand([5, 5, 4]);
    expect(resolveMatchup(a, b, 100)).toEqual({
      winner: "draw",
      childChipDelta: 0,
      parentChipDelta: 0,
    });
  });
});
