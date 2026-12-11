import { describe, expect, it } from "vitest";
import { buildPresentationPlan } from "@/domain/games/chinchiro/presentation";
import {
  detectReach,
  rollDie,
  rollThreeDice,
  shouldTriggerVitaChance,
} from "@/domain/games/chinchiro/probability";
import { evaluateHand } from "@/domain/games/chinchiro/rules";

describe("probability", () => {
  it("乱数 [0, 1) を1〜6の一様分布へマッピングする", () => {
    expect(rollDie(() => 0)).toBe(1);
    expect(rollDie(() => 0.166)).toBe(1);
    expect(rollDie(() => 0.167)).toBe(2);
    expect(rollDie(() => 0.5)).toBe(4);
    expect(rollDie(() => 0.999999)).toBe(6);
  });

  it("3つの出目を独立に抽選する", () => {
    const values = [0.01, 0.51, 0.99];
    let index = 0;
    expect(rollThreeDice(() => values[index++] ?? 0)).toEqual([1, 4, 6]);
  });

  it("1・2リールからリーチ種別を判定する", () => {
    expect(detectReach(1, 1)).toBe("PINZORO");
    expect(detectReach(4, 4)).toBe("ARASHI");
    expect(detectReach(6, 4)).toBe("SHIGORO");
    expect(detectReach(3, 1)).toBe("HIFUMI");
    expect(detectReach(1, 5)).toBe("NONE");
  });

  it("オンライン設定（allowVita=false）や非リーチではビタ押しを発動しない", () => {
    expect(
      shouldTriggerVitaChance("PINZORO", { allowVita: false, vitaTriggerRate: 1 }, () => 0),
    ).toBe(false);
    expect(shouldTriggerVitaChance("NONE", { allowVita: true, vitaTriggerRate: 1 }, () => 0)).toBe(
      false,
    );
    expect(
      shouldTriggerVitaChance("PINZORO", { allowVita: true, vitaTriggerRate: 0.2 }, () => 0.1),
    ).toBe(true);
    expect(
      shouldTriggerVitaChance("PINZORO", { allowVita: true, vitaTriggerRate: 0.2 }, () => 0.5),
    ).toBe(false);
  });
});

describe("buildPresentationPlan", () => {
  it("ピンゾロ＋フリーズ＋ビタ押しの演出タイムラインを生成する", () => {
    const dice = [1, 1, 1] as const;
    const hand = evaluateHand(dice);
    const cues = buildPresentationPlan(dice, hand, { triggerVita: true, triggerFreeze: true });

    expect(cues.map((c) => c.type)).toEqual([
      "FREEZE",
      "REEL_STOP",
      "REEL_STOP",
      "REACH_ALERT",
      "VITA_CHANCE",
      "REEL_STOP",
      "HAND_BANNER",
    ]);
  });
});
