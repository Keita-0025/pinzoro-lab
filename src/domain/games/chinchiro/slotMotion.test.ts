import { describe, expect, it } from "vitest";
import { createReelMotion, sampleReelFaceAt } from "@/domain/games/chinchiro/reelClock";
import {
  createIdlePinzoroFreezeClock,
  detectTenpaiPair,
  evaluateLeverPullProgress,
  evaluateStopBounceOffset,
  projectDrumSlot,
  resolveDrumVisibleSlots,
  resolveRemainingReelIndex,
  startPinzoroFreezeClock,
  stepPinzoroFreezeClock,
} from "@/domain/games/chinchiro/slotMotion";
import {
  LEVER_PULL_DURATION_MS,
  PINZORO_FREEZE_DURATION_MS,
  STOP_BOUNCE_DURATION_MS,
} from "@/domain/games/chinchiro/slotMotion.data";

describe("slotMotion tenpai and remaining reel detection", () => {
  it("任意の2リール一致からテンパイペア・残りリール・リーチ種別・期待倍率を判定する", () => {
    expect(detectTenpaiPair([1, 1, null])).toEqual({
      pairIndices: [0, 1],
      remainingIndex: 2,
      matchedFace: 1,
      reach: "PINZORO",
      expectedMultiplier: 5,
    });
    expect(detectTenpaiPair([1, null, 1])).toEqual({
      pairIndices: [0, 2],
      remainingIndex: 1,
      matchedFace: 1,
      reach: "PINZORO",
      expectedMultiplier: 5,
    });
    expect(detectTenpaiPair([null, 6, 6])).toEqual({
      pairIndices: [1, 2],
      remainingIndex: 0,
      matchedFace: 6,
      reach: "ARASHI",
      expectedMultiplier: 3,
    });

    expect(detectTenpaiPair([1, 2, null])).toBeNull();
    expect(detectTenpaiPair([null, null, null])).toBeNull();
    expect(detectTenpaiPair([3, null, null])).toBeNull();
    expect(detectTenpaiPair([1, 1, 1])).toBeNull();
  });

  it("resolveRemainingReelIndex は未停止が1本だけのときそのインデックスを返す", () => {
    expect(resolveRemainingReelIndex([1, 2, null])).toBe(2);
    expect(resolveRemainingReelIndex([1, null, 3])).toBe(1);
    expect(resolveRemainingReelIndex([null, 5, 6])).toBe(0);
    expect(resolveRemainingReelIndex([null, null, null])).toBeNull();
    expect(resolveRemainingReelIndex([1, null, null])).toBeNull();
    expect(resolveRemainingReelIndex([1, 2, 3])).toBeNull();
  });
});

describe("slotMotion stop bounce, lever pull, and cylindrical drum projection", () => {
  it("停止バウンドは下向き(+Y)初動から減衰し、durationMs以降は0に収束する", () => {
    expect(evaluateStopBounceOffset(0)).toBe(0);
    expect(evaluateStopBounceOffset(-10)).toBe(0);
    expect(evaluateStopBounceOffset(35)).toBeGreaterThan(0);
    expect(evaluateStopBounceOffset(STOP_BOUNCE_DURATION_MS)).toBe(0);
    expect(evaluateStopBounceOffset(STOP_BOUNCE_DURATION_MS + 100)).toBe(0);
  });

  it("レバー引き倒し進捗は0から上昇して0へ戻る", () => {
    expect(evaluateLeverPullProgress(0)).toBe(0);
    expect(evaluateLeverPullProgress(LEVER_PULL_DURATION_MS * 0.34)).toBeCloseTo(1, 5);
    expect(evaluateLeverPullProgress(LEVER_PULL_DURATION_MS)).toBe(0);
  });

  it("円筒ドラム投影は上から下への正回転のみを行い、ビタ押し時の中央面がsampleReelFaceAtと100%一致する", () => {
    const motion = createReelMotion(2, 0, 143);
    const radiusPx = 110;
    let prevCenterFace = sampleReelFaceAt(motion, 0).face;
    let prevCenterY = 0;

    for (let nowMs = 0; nowMs <= 900; nowMs += 11) {
      const sample = sampleReelFaceAt(motion, nowMs);
      const slots = resolveDrumVisibleSlots(sample.face, sample.centeredOffset, radiusPx);
      expect(slots.length).toBeGreaterThanOrEqual(3);

      const closest = slots.reduce((best, slot) =>
        Math.abs(slot.yOffset) < Math.abs(best.yOffset) ? slot : best,
      );
      expect(closest.face).toBe(sample.face);
      expect(closest.scaleY).toBeGreaterThan(0);
      expect(closest.alpha).toBeGreaterThan(0);

      if (sample.face === prevCenterFace && nowMs > 0) {
        expect(closest.yOffset).toBeGreaterThanOrEqual(prevCenterY);
      }
      prevCenterFace = sample.face;
      prevCenterY = closest.yOffset;
    }
  });

  it("ステップ境界(+0.49→+0.50)で次面が上側から連続移動し、可視外スロットはnullになる", () => {
    const motion = createReelMotion(2, 0, 143);
    const radiusPx = 110;
    const beforeCross = sampleReelFaceAt(motion, 71);
    const afterCross = sampleReelFaceAt(motion, 72);
    expect(beforeCross.face).toBe(2);
    expect(afterCross.face).toBe(3);

    const nextBefore = resolveDrumVisibleSlots(
      beforeCross.face,
      beforeCross.centeredOffset,
      radiusPx,
    ).find((s) => s.face === 3);
    const currAfter = resolveDrumVisibleSlots(
      afterCross.face,
      afterCross.centeredOffset,
      radiusPx,
    ).find((s) => s.face === 3);
    expect(nextBefore).toBeDefined();
    expect(currAfter).toBeDefined();
    if (nextBefore && currAfter) {
      expect(currAfter.yOffset).toBeGreaterThan(nextBefore.yOffset);
      expect(Math.abs(currAfter.yOffset - nextBefore.yOffset)).toBeLessThan(2);
    }

    expect(projectDrumSlot(3, 1, radiusPx)).toBeNull();
  });
});

describe("slotMotion pinzoro freeze clock synchronization", () => {
  it("10fpsの低フレームレート(50msクランプ)でも演出時計が1400ms完了し最終1フレーム描画後に停止を確定する", () => {
    let freeze = startPinzoroFreezeClock(7, PINZORO_FREEZE_DURATION_MS);
    let animationElapsedMs = 0;
    let wallElapsedMs = 0;
    let clearedAtFrame = -1;
    let completedGeneration: number | null = null;
    let completedAtFrame = -1;

    for (let frame = 1; frame <= 40; frame += 1) {
      wallElapsedMs += 100;
      const clampedDelta = 50;
      animationElapsedMs += clampedDelta;
      const stepped = stepPinzoroFreezeClock(freeze, clampedDelta);
      freeze = stepped.state;

      if (wallElapsedMs === 1500) {
        expect(animationElapsedMs).toBe(750);
        expect(freeze.phase).toBe("running");
        expect(freeze.remainingMs).toBe(PINZORO_FREEZE_DURATION_MS - 750);
        expect(stepped.completedGeneration).toBeNull();
      }
      if (stepped.shouldClearFreezeStart) {
        clearedAtFrame = frame;
        expect(animationElapsedMs).toBe(PINZORO_FREEZE_DURATION_MS);
        expect(freeze.phase).toBe("finalizing");
        expect(stepped.completedGeneration).toBeNull();
      }
      if (stepped.completedGeneration !== null) {
        completedGeneration = stepped.completedGeneration;
        completedAtFrame = frame;
        break;
      }
    }

    expect(clearedAtFrame).toBe(28);
    expect(completedAtFrame).toBe(29);
    expect(completedGeneration).toBe(7);
    expect(freeze.phase).toBe("idle");
  });

  it("60fpsでも残り時間0到達で開始時刻をクリアし、次フレームで完了通知する", () => {
    let freeze = startPinzoroFreezeClock(2, PINZORO_FREEZE_DURATION_MS);
    let cleared = false;
    let completedGeneration: number | null = null;

    for (let frame = 1; frame <= 100; frame += 1) {
      const stepped = stepPinzoroFreezeClock(freeze, 16.67);
      freeze = stepped.state;
      if (stepped.shouldClearFreezeStart) {
        expect(cleared).toBe(false);
        cleared = true;
        expect(freeze.phase).toBe("finalizing");
        expect(stepped.completedGeneration).toBeNull();
      }
      if (stepped.completedGeneration !== null) {
        expect(cleared).toBe(true);
        completedGeneration = stepped.completedGeneration;
        break;
      }
    }

    expect(cleared).toBe(true);
    expect(completedGeneration).toBe(2);
    expect(freeze.phase).toBe("idle");
  });

  it("idle状態・0以下の期間・非有限deltaを安全に扱う", () => {
    const idle = createIdlePinzoroFreezeClock();
    expect(stepPinzoroFreezeClock(idle, 16.67)).toEqual({
      state: idle,
      shouldClearFreezeStart: false,
      completedGeneration: null,
    });
    expect(startPinzoroFreezeClock(3, 0).phase).toBe("idle");
    expect(startPinzoroFreezeClock(3, Number.NaN).phase).toBe("idle");

    const running = startPinzoroFreezeClock(4, 100);
    const afterNaN = stepPinzoroFreezeClock(running, Number.NaN);
    expect(afterNaN.state.phase).toBe("running");
    expect(afterNaN.state.remainingMs).toBe(100);
    const afterNegative = stepPinzoroFreezeClock(running, -20);
    expect(afterNegative.state.remainingMs).toBe(100);
  });
});
