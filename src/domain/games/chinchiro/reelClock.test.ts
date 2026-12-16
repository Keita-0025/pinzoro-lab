import { describe, expect, it } from "vitest";
import {
  advanceSlotFrameClock,
  createReelMotion,
  DEFAULT_SLOT_FRAME_DELTA_MS,
  MAX_SLOT_FRAME_DELTA_MS,
  normalizeDieFace,
  rebaseReelMotion,
  resolveSafeFrameDeltaMs,
  SLOT_AMBIENT_WRAP_SEC,
  sampleReelFaceAt,
} from "@/domain/games/chinchiro/reelClock";

describe("reelClock", () => {
  it("normalizeDieFace が正負のゼロ基準インデックスを1〜6へ安全に折り返す", () => {
    expect(normalizeDieFace(0)).toBe(1);
    expect(normalizeDieFace(5)).toBe(6);
    expect(normalizeDieFace(6)).toBe(1);
    expect(normalizeDieFace(-1)).toBe(6);
    expect(normalizeDieFace(-6)).toBe(1);
    expect(normalizeDieFace(-7)).toBe(6);
    expect(normalizeDieFace(14)).toBe(3);
    expect(normalizeDieFace(Number.NaN)).toBe(1);
    expect(normalizeDieFace(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("中央・+0.49コマ・+0.50コマ境界・6→1ラップ・負の経過時間クランプを正確に算出する", () => {
    const motion = createReelMotion(6, 1000, 100);

    const beforeStart = sampleReelFaceAt(motion, 850);
    expect(beforeStart.face).toBe(6);
    expect(beforeStart.prevFace).toBe(5);
    expect(beforeStart.nextFace).toBe(1);
    expect(beforeStart.centeredOffset).toBe(0);
    expect(beforeStart.stepIndex).toBe(0);

    const atCenter = sampleReelFaceAt(motion, 1000);
    expect(atCenter.face).toBe(6);
    expect(atCenter.centeredOffset).toBe(0);

    const at49 = sampleReelFaceAt(motion, 1049);
    expect(at49.face).toBe(6);
    expect(at49.centeredOffset).toBeCloseTo(0.49, 10);
    expect(at49.stepIndex).toBe(0);

    const at50 = sampleReelFaceAt(motion, 1050);
    expect(at50.face).toBe(1);
    expect(at50.prevFace).toBe(6);
    expect(at50.nextFace).toBe(2);
    expect(at50.centeredOffset).toBeCloseTo(-0.5, 10);
    expect(at50.stepIndex).toBe(1);
  });

  it("高速レンジ（76ms/face・90ms/face）で1000ms超の長時間回転でもズレが発生しない", () => {
    const fast76 = createReelMotion(2, 500, 76);
    const after18Steps = sampleReelFaceAt(fast76, 500 + 76 * 18);
    expect(after18Steps.stepIndex).toBe(18);
    expect(after18Steps.face).toBe(2);
    expect(after18Steps.centeredOffset).toBeCloseTo(0, 10);

    const after19StepsAlmost = sampleReelFaceAt(fast76, 500 + 76 * 18 + 37);
    expect(after19StepsAlmost.stepIndex).toBe(18);
    expect(after19StepsAlmost.face).toBe(2);

    const after19StepsCrossed = sampleReelFaceAt(fast76, 500 + 76 * 18 + 38);
    expect(after19StepsCrossed.stepIndex).toBe(19);
    expect(after19StepsCrossed.face).toBe(3);

    const fast90 = createReelMotion(4, 0, 90);
    const sample1260 = sampleReelFaceAt(fast90, 1260);
    expect(sample1260.stepIndex).toBe(14);
    expect(sample1260.face).toBe(6);
    expect(sample1260.centeredOffset).toBeCloseTo(0, 10);
  });

  it("rebaseReelMotion で速度切替（75ms→150ms / 75ms→76ms）しても位相と出目が連続する", () => {
    const initial = createReelMotion(1, 1000, 75);
    const transitions = [
      { nowMs: 1210, nextMs: 150 },
      { nowMs: 1262.5, nextMs: 76 },
      { nowMs: 1537.5, nextMs: 158 },
      { nowMs: 1999, nextMs: 76 },
    ] as const;

    for (const { nowMs, nextMs } of transitions) {
      const before = sampleReelFaceAt(initial, nowMs);
      const rebased = rebaseReelMotion(initial, nowMs, nextMs);
      const after = sampleReelFaceAt(rebased, nowMs);

      expect(after.face).toBe(before.face);
      expect(after.prevFace).toBe(before.prevFace);
      expect(after.nextFace).toBe(before.nextFace);
      expect(after.centeredOffset).toBeCloseTo(before.centeredOffset, 10);
      expect(rebased.msPerFace).toBe(nextMs);

      const oneStepLater = sampleReelFaceAt(rebased, nowMs + nextMs);
      expect(oneStepLater.face).toBe(before.nextFace);
      expect(oneStepLater.centeredOffset).toBeCloseTo(before.centeredOffset, 10);
    }
  });

  it("advanceSlotFrameClock は非有限delta・NaN汚染から復旧しambientSecを長時間ラップする", () => {
    expect(resolveSafeFrameDeltaMs(null, MAX_SLOT_FRAME_DELTA_MS)).toBe(
      DEFAULT_SLOT_FRAME_DELTA_MS,
    );
    expect(resolveSafeFrameDeltaMs(undefined, MAX_SLOT_FRAME_DELTA_MS)).toBe(
      DEFAULT_SLOT_FRAME_DELTA_MS,
    );
    expect(resolveSafeFrameDeltaMs(Number.NaN, MAX_SLOT_FRAME_DELTA_MS)).toBe(
      DEFAULT_SLOT_FRAME_DELTA_MS,
    );
    expect(resolveSafeFrameDeltaMs(Number.POSITIVE_INFINITY, MAX_SLOT_FRAME_DELTA_MS)).toBe(
      DEFAULT_SLOT_FRAME_DELTA_MS,
    );
    expect(resolveSafeFrameDeltaMs(-20, MAX_SLOT_FRAME_DELTA_MS)).toBe(0);
    expect(resolveSafeFrameDeltaMs(250, MAX_SLOT_FRAME_DELTA_MS)).toBe(MAX_SLOT_FRAME_DELTA_MS);

    const recovered = advanceSlotFrameClock(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      false,
    );
    expect(Number.isFinite(recovered.clockMs)).toBe(true);
    expect(Number.isFinite(recovered.ambientSec)).toBe(true);
    expect(recovered.clockMs).toBeCloseTo(DEFAULT_SLOT_FRAME_DELTA_MS, 5);

    const wrapped = advanceSlotFrameClock(1000, SLOT_AMBIENT_WRAP_SEC - 0.01, 50, false);
    expect(wrapped.ambientSec).toBeGreaterThanOrEqual(0);
    expect(wrapped.ambientSec).toBeLessThan(SLOT_AMBIENT_WRAP_SEC);
    expect(wrapped.ambientSec).toBeCloseTo(0.04, 5);

    const reduced = advanceSlotFrameClock(1000, 12.5, 50, true);
    expect(reduced.clockMs).toBe(1050);
    expect(reduced.ambientSec).toBe(12.5);
  });
});
