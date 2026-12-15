import { describe, expect, it } from "vitest";
import {
  type CustomBetInputErrorCode,
  evaluateCustomBetControlState,
  getCustomBetInputErrorMessage,
  MAX_CUSTOM_BET_AMOUNT,
  MIN_CUSTOM_BET_AMOUNT,
  parseCustomBetInput,
} from "@/domain/chips/customBetInput";

describe("customBetInput", () => {
  it("有効な自由BET入力（境界値・カンマ区切り・全角数字・前後空白・先頭ゼロ）を正しくパースする", () => {
    const validCases: readonly (readonly [string, number])[] = [
      ["1", MIN_CUSTOM_BET_AMOUNT],
      ["75", 75],
      ["250", 250],
      ["777", 777],
      ["1500", 1500],
      ["10000", 10000],
      ["1000000", MAX_CUSTOM_BET_AMOUNT],
      ["1,000", 1000],
      ["1,000,000", 1_000_000],
      [" １,２５０ ", 1250],
      ["\u3000５００\u3000", 500],
      ["１，０００", 1000],
      ["0075", 75],
    ];

    for (const [raw, expected] of validCases) {
      expect(parseCustomBetInput(raw)).toEqual({ ok: true, amount: expected });
    }
  });

  it("空文字・下限未満・上限超過・不正書式をそれぞれ適切なエラーコードで弾く", () => {
    const invalidCases: readonly (readonly [string, CustomBetInputErrorCode])[] = [
      ["", "empty"],
      ["   ", "empty"],
      ["\u3000", "empty"],
      ["0", "out_of_min"],
      ["000", "out_of_min"],
      ["０", "out_of_min"],
      ["1000001", "out_of_max"],
      ["999999999999999999999", "out_of_max"],
      ["-100", "invalid_format"],
      ["+100", "invalid_format"],
      ["100.5", "invalid_format"],
      ["1e3", "invalid_format"],
      ["12abc", "invalid_format"],
      [",", "invalid_format"],
      [",100", "invalid_format"],
      ["100,", "invalid_format"],
      ["1,,000", "invalid_format"],
      ["1,5", "invalid_format"],
      ["1,2,3", "invalid_format"],
      ["10,00", "invalid_format"],
      ["10 0", "invalid_format"],
    ];

    for (const [raw, reason] of invalidCases) {
      expect(parseCustomBetInput(raw)).toEqual({ ok: false, reason });
    }
  });

  it("全てのエラーコードに対して空でない案内メッセージを返す", () => {
    const reasons: readonly CustomBetInputErrorCode[] = [
      "empty",
      "invalid_format",
      "out_of_min",
      "out_of_max",
      "exceeds_balance",
    ];
    for (const reason of reasons) {
      const message = getCustomBetInputErrorMessage(reason);
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });

  it("未反映の有効入力を即座に確定額・実効額へ反映し、プリセット一致とエラー状態を正しく判定する", () => {
    const unapplied = evaluateCustomBetControlState("777", 100);
    expect(unapplied).toEqual({
      parsed: { ok: true, amount: 777 },
      confirmAmount: 777,
      effectiveAmount: 777,
      selectedPresetAmount: null,
      canApplyToStage: true,
      errorMessage: null,
    });

    const synced = evaluateCustomBetControlState("777", 777);
    expect(synced.confirmAmount).toBe(777);
    expect(synced.effectiveAmount).toBe(777);
    expect(synced.selectedPresetAmount).toBeNull();
    expect(synced.canApplyToStage).toBe(false);
    expect(synced.errorMessage).toBeNull();

    const presetHalf = evaluateCustomBetControlState("500", 100);
    expect(presetHalf.selectedPresetAmount).toBe(500);
    expect(presetHalf.canApplyToStage).toBe(true);

    const presetFull = evaluateCustomBetControlState("５００", 500);
    expect(presetFull.selectedPresetAmount).toBe(500);
    expect(presetFull.canApplyToStage).toBe(false);

    for (const invalid of ["", "0", "1000001", "abc"]) {
      const invalidState = evaluateCustomBetControlState(invalid, 500);
      expect(invalidState.confirmAmount).toBeNull();
      expect(invalidState.canApplyToStage).toBe(false);
      expect(invalidState.selectedPresetAmount).toBeNull();
      expect(invalidState.effectiveAmount).toBe(500);
      expect(invalidState.errorMessage).not.toBeNull();
    }
  });

  it("maxBalance 指定時は所持チップ超過や残高0以下を exceeds_balance として拒否する", () => {
    const exact = evaluateCustomBetControlState("500", 100, 500);
    expect(exact).toEqual({
      parsed: { ok: true, amount: 500 },
      confirmAmount: 500,
      effectiveAmount: 500,
      selectedPresetAmount: 500,
      canApplyToStage: true,
      errorMessage: null,
    });

    const overBalance = evaluateCustomBetControlState("1000", 100, 500);
    expect(overBalance).toEqual({
      parsed: { ok: false, reason: "exceeds_balance" },
      confirmAmount: null,
      effectiveAmount: 1000,
      selectedPresetAmount: 1000,
      canApplyToStage: false,
      errorMessage: "所持チップ（500）以下で入力してください",
    });

    const overFormatted = evaluateCustomBetControlState("1500", 100, 1200);
    expect(overFormatted.parsed).toEqual({ ok: false, reason: "exceeds_balance" });
    expect(overFormatted.errorMessage).toBe("所持チップ（1,200）以下で入力してください");

    const zeroBalance = evaluateCustomBetControlState("100", 100, 0);
    expect(zeroBalance).toEqual({
      parsed: { ok: false, reason: "exceeds_balance" },
      confirmAmount: null,
      effectiveAmount: 100,
      selectedPresetAmount: 100,
      canApplyToStage: false,
      errorMessage: "所持チップがないためBETできません",
    });

    const negativeBalance = evaluateCustomBetControlState("50", 50, -200);
    expect(negativeBalance.parsed).toEqual({ ok: false, reason: "exceeds_balance" });
    expect(negativeBalance.confirmAmount).toBeNull();
    expect(negativeBalance.canApplyToStage).toBe(false);
    expect(negativeBalance.errorMessage).toBe("所持チップがないためBETできません");
  });
});
