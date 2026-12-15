import { describe, expect, it } from "vitest";
import { createReelMotion, sampleReelFaceAt } from "@/domain/games/chinchiro/reelClock";
import {
  detectTenpaiPair,
  evaluateLeverPullProgress,
  evaluateStopBounceOffset,
  projectDrumSlot,
  resolveDrumReelGeometry,
  resolveDrumVisibleSlots,
  resolveRemainingReelIndex,
} from "@/domain/games/chinchiro/slotMotion";
import {
  LEVER_PULL_DURATION_MS,
  SLOT_LAYOUT,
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

  const measureSlotGaps = (
    upper: { readonly yOffset: number; readonly scaleY: number },
    lower: { readonly yOffset: number; readonly scaleY: number },
    dieSizePx: number,
    dropShadowOffsetY: number,
  ) => {
    const halfDie = dieSizePx * 0.5;
    const lowerTop = lower.yOffset - halfDie * lower.scaleY;
    return {
      bodyGap: lowerTop - (upper.yOffset + halfDie * upper.scaleY),
      shadowGap: lowerTop - (upper.yOffset + (halfDie + dropShadowOffsetY) * upper.scaleY),
    };
  };

  const scanReelPhaseGaps = (reel: (typeof SLOT_LAYOUT.reels)[number]) => {
    const geometry = resolveDrumReelGeometry(reel);
    let minBodyGap = Number.POSITIVE_INFINITY;
    let minShadowGap = Number.POSITIVE_INFINITY;
    let maxBodyGap = Number.NEGATIVE_INFINITY;

    for (let step = -500; step <= 500; step += 1) {
      const slots = resolveDrumVisibleSlots(
        1,
        step / 1000,
        geometry.radiusPx,
        geometry.faceStepRad,
      );
      expect(slots.length).toBeGreaterThanOrEqual(3);

      for (let i = 0; i < slots.length - 1; i += 1) {
        const upper = slots[i];
        const lower = slots[i + 1];
        if (!upper || !lower) continue;
        const { bodyGap, shadowGap } = measureSlotGaps(
          upper,
          lower,
          geometry.dieSizePx,
          geometry.dropShadowOffsetY,
        );
        minBodyGap = Math.min(minBodyGap, bodyGap);
        minShadowGap = Math.min(minShadowGap, shadowGap);
        maxBodyGap = Math.max(maxBodyGap, bodyGap);
      }
    }

    return { geometry, minBodyGap, minShadowGap, maxBodyGap };
  };

  it("実レイアウト全リールの全位相で隣接サイコロがドロップシャドウ込みでも重ならず、過大な隙間にもならない", () => {
    for (const reel of SLOT_LAYOUT.reels) {
      const { geometry, minBodyGap, minShadowGap, maxBodyGap } = scanReelPhaseGaps(reel);
      expect(minBodyGap).toBeGreaterThan(0);
      expect(minShadowGap).toBeGreaterThan(0);
      expect(maxBodyGap).toBeLessThan(geometry.dieSizePx * 0.25);
    }
  });

  it("静止時と回転中間の中央付近でサイコロサイズの10〜18%の適度な隙間と3面収容を保つ", () => {
    const reel = SLOT_LAYOUT.reels[0];
    const geometry = resolveDrumReelGeometry(reel);
    const halfDie = geometry.dieSizePx * 0.5;

    const restSlots = resolveDrumVisibleSlots(1, 0, geometry.radiusPx, geometry.faceStepRad);
    expect(restSlots).toHaveLength(3);
    const [topSlot, centerSlot, bottomSlot] = restSlots;
    expect(topSlot).toBeDefined();
    expect(centerSlot).toBeDefined();
    expect(bottomSlot).toBeDefined();
    if (!topSlot || !centerSlot || !bottomSlot) return;

    for (const [upper, lower] of [
      [topSlot, centerSlot],
      [centerSlot, bottomSlot],
    ] as const) {
      const gaps = measureSlotGaps(upper, lower, geometry.dieSizePx, geometry.dropShadowOffsetY);
      expect(gaps.bodyGap).toBeGreaterThanOrEqual(geometry.dieSizePx * 0.1);
      expect(gaps.bodyGap).toBeLessThanOrEqual(geometry.dieSizePx * 0.18);
      expect(gaps.shadowGap).toBeGreaterThan(5);
    }

    const topOuterEdge = topSlot.yOffset - halfDie * topSlot.scaleY;
    const bottomOuterEdge = bottomSlot.yOffset + halfDie * bottomSlot.scaleY;
    expect(Math.abs(topOuterEdge)).toBeLessThanOrEqual(reel.h * 0.5);
    expect(Math.abs(bottomOuterEdge)).toBeLessThanOrEqual(reel.h * 0.5);

    const midSlots = resolveDrumVisibleSlots(1, 0.5, geometry.radiusPx, geometry.faceStepRad);
    const midCenterPair = midSlots.filter((slot) => Math.abs(slot.theta) < geometry.faceStepRad);
    expect(midCenterPair).toHaveLength(2);
    const [midUpper, midLower] = midCenterPair;
    if (!midUpper || !midLower) return;

    const midGaps = measureSlotGaps(
      midUpper,
      midLower,
      geometry.dieSizePx,
      geometry.dropShadowOffsetY,
    );
    expect(midGaps.bodyGap).toBeGreaterThanOrEqual(geometry.dieSizePx * 0.1);
    expect(midGaps.bodyGap).toBeLessThanOrEqual(geometry.dieSizePx * 0.18);
    expect(midGaps.shadowGap).toBeGreaterThan(5);
  });

  it("停止バウンド中も中央サイコロはリール枠内に収まり隣接間隔は変化しない", () => {
    const reel = SLOT_LAYOUT.reels[0];
    const geometry = resolveDrumReelGeometry(reel);
    const halfDie = geometry.dieSizePx * 0.5;
    const restSlots = resolveDrumVisibleSlots(1, 0, geometry.radiusPx, geometry.faceStepRad);
    const [topSlot, centerSlot, bottomSlot] = restSlots;
    expect(topSlot).toBeDefined();
    expect(centerSlot).toBeDefined();
    expect(bottomSlot).toBeDefined();
    if (!topSlot || !centerSlot || !bottomSlot) return;

    const baseUpperGap = measureSlotGaps(
      topSlot,
      centerSlot,
      geometry.dieSizePx,
      geometry.dropShadowOffsetY,
    );
    const baseLowerGap = measureSlotGaps(
      centerSlot,
      bottomSlot,
      geometry.dieSizePx,
      geometry.dropShadowOffsetY,
    );

    for (let elapsedMs = 0; elapsedMs <= STOP_BOUNCE_DURATION_MS; elapsedMs += 5) {
      const bounce = evaluateStopBounceOffset(elapsedMs);
      const shiftedTop = { ...topSlot, yOffset: topSlot.yOffset + bounce };
      const shiftedCenter = { ...centerSlot, yOffset: centerSlot.yOffset + bounce };
      const shiftedBottom = { ...bottomSlot, yOffset: bottomSlot.yOffset + bounce };

      const centerTop = shiftedCenter.yOffset - halfDie * shiftedCenter.scaleY;
      const centerBottom =
        shiftedCenter.yOffset + (halfDie + geometry.dropShadowOffsetY) * shiftedCenter.scaleY;
      expect(centerTop).toBeGreaterThan(-reel.h * 0.5);
      expect(centerBottom).toBeLessThan(reel.h * 0.5);

      const upperGap = measureSlotGaps(
        shiftedTop,
        shiftedCenter,
        geometry.dieSizePx,
        geometry.dropShadowOffsetY,
      );
      const lowerGap = measureSlotGaps(
        shiftedCenter,
        shiftedBottom,
        geometry.dieSizePx,
        geometry.dropShadowOffsetY,
      );
      expect(upperGap.bodyGap).toBeCloseTo(baseUpperGap.bodyGap, 10);
      expect(upperGap.shadowGap).toBeCloseTo(baseUpperGap.shadowGap, 10);
      expect(lowerGap.bodyGap).toBeCloseTo(baseLowerGap.bodyGap, 10);
      expect(lowerGap.shadowGap).toBeCloseTo(baseLowerGap.shadowGap, 10);
    }
  });
});
