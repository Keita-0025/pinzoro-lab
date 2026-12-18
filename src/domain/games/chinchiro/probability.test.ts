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
  it("フリーズ時はビタ押しを免除し、非フリーズ時は役別ビタ押しタイムラインを生成する", () => {
    const pinzoro = [1, 1, 1] as const;
    const pinzoroHand = evaluateHand(pinzoro);
    const frozenCues = buildPresentationPlan(pinzoro, pinzoroHand, {
      triggerVita: true,
      triggerFreeze: true,
    });
    expect(frozenCues.some((c) => c.type === "FREEZE")).toBe(true);
    expect(frozenCues.some((c) => c.type === "VITA_CHANCE")).toBe(false);
    expect(frozenCues.some((c) => c.type === "CUT_IN")).toBe(false);

    const pointCues = buildPresentationPlan([1, 1, 5], evaluateHand([1, 1, 5]), {
      triggerVita: true,
      triggerFreeze: false,
    });
    expect(pointCues.some((c) => c.type === "VITA_CHANCE")).toBe(false);

    const vitaCues = buildPresentationPlan(pinzoro, pinzoroHand, {
      triggerVita: true,
      triggerFreeze: false,
    });
    expect(vitaCues.map((c) => c.type)).toEqual([
      "REEL_STOP",
      "REEL_STOP",
      "REACH_ALERT",
      "VITA_CHANCE",
      "REEL_STOP",
      "HAND_BANNER",
    ]);

    const shigoroCues = buildPresentationPlan([4, 5, 6], evaluateHand([4, 5, 6]), {
      triggerVita: true,
      triggerFreeze: false,
    });
    expect(shigoroCues.find((c) => c.type === "VITA_CHANCE")).toMatchObject({
      mode: "hit",
      targetFaces: [5, 6, 1],
    });

    const hifumiCues = buildPresentationPlan([1, 2, 3], evaluateHand([1, 2, 3]), {
      triggerVita: true,
      triggerFreeze: false,
    });
    expect(hifumiCues.find((c) => c.type === "VITA_CHANCE")).toMatchObject({
      mode: "avoid",
      targetFaces: [2, 3, 4],
    });
  });
});
