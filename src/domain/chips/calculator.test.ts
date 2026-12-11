import { describe, expect, it } from "vitest";
import { breakdownChips, calculateNetProfit } from "@/domain/chips/calculator";

describe("breakdownChips", () => {
  it("合計チップ数を高額面から色別チップへ両替する", () => {
    const stacks = breakdownChips(1731);
    expect(stacks.map((s) => [s.denomination.id, s.count])).toEqual([
      ["gold", 1],
      ["purple", 1],
      ["black", 2],
      ["green", 1],
      ["red", 1],
      ["white", 1],
    ]);
  });

  it("0以下や非整数の場合は空配列を返す", () => {
    expect(breakdownChips(0)).toEqual([]);
    expect(breakdownChips(-100)).toEqual([]);
    expect(breakdownChips(12.5)).toEqual([]);
  });
});

describe("calculateNetProfit", () => {
  it("初期チップと途中追加チップを合算した投入額から純収支を算出する", () => {
    expect(calculateNetProfit(1000, 500, 1800)).toBe(300);
    expect(calculateNetProfit(1000, 500, 900)).toBe(-600);
    expect(calculateNetProfit(1000, 0, 1000)).toBe(0);
  });
});
