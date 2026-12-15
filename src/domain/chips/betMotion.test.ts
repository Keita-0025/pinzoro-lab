import { describe, expect, it } from "vitest";
import {
  createBetShow,
  evaluateChipBodyPose,
  evaluateShowPlaybackTime,
  formatBetAmountBreakdown,
  formatBetChipBreakdown,
  getChipIdsForBetAmount,
  isThrowStyleAvailable,
  pickNextThrowStyle,
  projectChipOrientation,
  resolveBetTier,
} from "@/domain/chips/betMotion";
import {
  ALL_THROW_STYLES,
  BET_AMOUNTS,
  STAGE_TILT_RATIO,
  type ThrowStyleId,
} from "@/domain/chips/betMotion.data";

function createDeterministicRng(seed = 1234567): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function sumBreakdownLabel(label: string): number {
  return label.split("   +   ").reduce((total, segment) => {
    const [unitRaw, countRaw] = segment.split(" × ");
    const unit = Number((unitRaw ?? "0").replace(/,/g, ""));
    const count = Number((countRaw ?? "0").replace(/,/g, ""));
    return total + unit * count;
  }, 0);
}

describe("betMotion pure domain logic", () => {
  it("BET金額ごとのティア判定が境界値を含めて仕様通りである", () => {
    expect(resolveBetTier(50)).toBe(0);
    expect(resolveBetTier(51)).toBe(1);
    expect(resolveBetTier(100)).toBe(1);
    expect(resolveBetTier(200)).toBe(1);
    expect(resolveBetTier(499)).toBe(1);
    expect(resolveBetTier(500)).toBe(2);
    expect(resolveBetTier(1000)).toBe(3);
    expect(resolveBetTier(3000)).toBe(4);
    expect(resolveBetTier(5000)).toBe(5);
    expect(resolveBetTier(10000)).toBe(5);
  });

  it("プリセット7金額のチップ構成合計が元の金額と一致し、drop系の選択可否が正しい", () => {
    const unitValues = [1, 5, 25, 100, 500, 1000] as const;
    for (const amount of BET_AMOUNTS) {
      const ids = getChipIdsForBetAmount(amount);
      const total = ids.reduce<number>((sum, id) => sum + unitValues[id], 0);
      expect(total).toBe(amount);
    }

    expect(isThrowStyleAvailable(50, "drop2")).toBe(false);
    expect(isThrowStyleAvailable(100, "drop2")).toBe(true);
    expect(isThrowStyleAvailable(100, "drop3")).toBe(true);
    expect(isThrowStyleAvailable(100, "drop4")).toBe(false);
    expect(isThrowStyleAvailable(200, "drop4")).toBe(true);
    expect(isThrowStyleAvailable(50, "stack")).toBe(true);
    expect(isThrowStyleAvailable(50, "roll")).toBe(true);
  });

  it("バッグ抽選は連続で同じ投げ方を出さず利用可能なスタイルのみ返す", () => {
    const rng = createDeterministicRng(42);
    const bags = new Map<number, ThrowStyleId[]>();
    let current: ThrowStyleId = "stack";

    for (let step = 0; step < 30; step += 1) {
      const next = pickNextThrowStyle(50, current, bags, rng);
      expect(isThrowStyleAvailable(50, next)).toBe(true);
      expect(next).not.toBe(current);
      current = next;
    }
  });

  it("バッグの残り1件が現在モードと同じ時は消費済みとして再充填し、別モードならそのまま返す", () => {
    const rng = createDeterministicRng(101);
    const sameBags = new Map<number, ThrowStyleId[]>([[50, ["stack"]]]);
    const refilledNext = pickNextThrowStyle(50, "stack", sameBags, rng);
    expect(refilledNext).not.toBe("stack");
    expect(isThrowStyleAvailable(50, refilledNext)).toBe(true);
    expect((sameBags.get(50) ?? []).length).toBeGreaterThan(0);

    const diffBags = new Map<number, ThrowStyleId[]>([[50, ["roll"]]]);
    const lastNext = pickNextThrowStyle(50, "stack", diffBags, rng);
    expect(lastNext).toBe("roll");
    expect(diffBags.get(50)).toEqual([]);
  });

  it("オープニングと全投げ方スタイルで全チップが生成され終了時刻が整合する", () => {
    const rng = createDeterministicRng(99);
    const opening = createBetShow(5000, "opening", rng);
    expect(opening.bodies).toHaveLength(3);
    expect(opening.bodies.flatMap((body) => body.ids)).toEqual([5, 5, 5, 4, 4, 5]);
    expect(opening.particles).toHaveLength(126);
    expect(opening.lengthSec).toBeCloseTo(opening.endSec + 1.81, 6);

    const nonDefaultOpening = createBetShow(500, "opening", rng);
    expect(nonDefaultOpening.bodies.flatMap((body) => body.ids)).toEqual([3, 3, 3, 3, 3]);

    for (const style of ALL_THROW_STYLES) {
      const show = createBetShow(5000, style, rng);
      const totalChips = show.bodies.reduce((sum, body) => sum + body.ids.length, 0);
      expect(totalChips).toBe(6);
      expect(show.pulses.length).toBe(show.bodies.length);
      expect(show.endSec).toBeGreaterThan(0);
      expect(show.lengthSec).toBeGreaterThan(show.endSec);
    }
  });

  it("プリセット外の自由入力BET額でも全利用可能スタイルで破綻なく演出が生成される", () => {
    const rng = createDeterministicRng(2026);
    const customAmounts = [1, 75, 250, 777, 1500, 10000, 1_000_000] as const;

    for (const amount of customAmounts) {
      const chipIds = getChipIdsForBetAmount(amount);
      expect(chipIds.length).toBeGreaterThanOrEqual(1);
      expect(chipIds.length).toBeLessThanOrEqual(6);
      for (const chipId of chipIds) {
        expect(chipId).toBeGreaterThanOrEqual(0);
        expect(chipId).toBeLessThanOrEqual(5);
      }

      const availableStyles = ALL_THROW_STYLES.filter((style) =>
        isThrowStyleAvailable(amount, style),
      );
      expect(availableStyles.length).toBeGreaterThan(0);

      for (const style of availableStyles) {
        const show = createBetShow(amount, style, rng);
        expect(show.bodies.length).toBeGreaterThan(0);
        expect(show.pulses.length).toBe(show.bodies.length);
        expect(show.endSec).toBeGreaterThan(0);
        expect(show.lengthSec).toBeGreaterThan(show.endSec);

        for (const body of show.bodies) {
          expect(Number.isFinite(body.x)).toBe(true);
          expect(Number.isFinite(body.y)).toBe(true);
          expect(Number.isFinite(body.startX)).toBe(true);
          expect(Number.isFinite(body.startY)).toBe(true);
          expect(Number.isFinite(body.hitSec)).toBe(true);

          const midPose = evaluateChipBodyPose(
            body,
            body.startSec + body.durationSec * 0.5,
            680,
            436,
          );
          expect(Number.isFinite(midPose.x)).toBe(true);
          expect(Number.isFinite(midPose.y)).toBe(true);
          expect(Number.isFinite(midPose.pitch)).toBe(true);
        }
      }
    }
  });

  it("3D投影とチップ姿勢が静止状態・飛行中・縁転がり・スピンで破綻しない", () => {
    const flat = projectChipOrientation(0, 0, STAGE_TILT_RATIO);
    expect(flat.pitch).toBeCloseTo(STAGE_TILT_RATIO, 6);
    expect(flat.roll).toBeCloseTo(0, 6);

    const rng = createDeterministicRng(777);
    const rollShow = createBetShow(1000, "roll", rng);
    const rollingBody = rollShow.bodies.find((body) => body.special === "roll");
    expect(rollingBody).toBeDefined();
    expect(rollingBody?.rim).not.toBeNull();
    if (!rollingBody?.rim) {
      throw new Error("roll body with rim must be created");
    }

    const midRoll = evaluateChipBodyPose(
      rollingBody,
      rollingBody.startSec + rollingBody.durationSec + 0.1,
      680,
      680 * 0.641,
    );
    expect(Number.isFinite(midRoll.x)).toBe(true);
    expect(Number.isFinite(midRoll.pitch)).toBe(true);
    expect(midRoll.edge).toBeGreaterThan(0.5);

    const settled = evaluateChipBodyPose(rollingBody, rollingBody.hitSec + 1.0, 680, 680 * 0.641);
    expect(settled.x).toBeCloseTo(rollingBody.x, 5);
    expect(settled.y).toBeCloseTo(rollingBody.y, 5);
    expect(settled.air).toBeCloseTo(0, 5);

    const spinShow = createBetShow(1000, "spin", rng);
    const spinningBody = spinShow.bodies.find((body) => body.special === "spin");
    expect(spinningBody).toBeDefined();
    expect(spinningBody?.spinSpanSec).toBeGreaterThan(0);
    if (!spinningBody) {
      throw new Error("spin body must be created");
    }
    const midSpin = evaluateChipBodyPose(
      spinningBody,
      spinningBody.startSec + spinningBody.durationSec + 0.1,
      680,
      680 * 0.641,
    );
    expect(midSpin.edge).toBeGreaterThan(0.1);
  });

  it("スロー再生の時間変換が着地余韻までは低速、その後の演出は等速で進む", () => {
    const showEnd = 0.5;
    expect(evaluateShowPlaybackTime(0.4, showEnd, 0.35)).toBeCloseTo(0.14, 6);
    const boundary = (showEnd + 0.3) / 0.35;
    expect(evaluateShowPlaybackTime(boundary, showEnd, 0.35)).toBeCloseTo(0.8, 6);
    expect(evaluateShowPlaybackTime(boundary + 0.5, showEnd, 0.35)).toBeCloseTo(1.3, 6);
  });

  it("チップ内訳ラベルが高額チップ順にフォーマットされ、自由入力額も正確な合計内訳を返す", () => {
    expect(formatBetChipBreakdown([4, 5, 5, 5, 4, 5])).toBe("1,000 × 4   +   500 × 2");
    expect(formatBetChipBreakdown([2, 2])).toBe("25 × 2");
    expect(formatBetChipBreakdown([3, 3, 3, 3, 3])).toBe("100 × 5");

    expect(formatBetAmountBreakdown(5000, getChipIdsForBetAmount(5000))).toBe(
      "1,000 × 4   +   500 × 2",
    );
    expect(formatBetAmountBreakdown(1000, getChipIdsForBetAmount(1000))).toBe(
      "500 × 1   +   100 × 5",
    );

    const customAmounts = [1, 75, 250, 777, 1500, 10000, 1_000_000] as const;
    for (const amount of customAmounts) {
      const label = formatBetAmountBreakdown(amount, getChipIdsForBetAmount(amount));
      expect(sumBreakdownLabel(label)).toBe(amount);
    }
    expect(formatBetAmountBreakdown(777, getChipIdsForBetAmount(777))).toBe(
      "500 × 1   +   100 × 2   +   25 × 3   +   1 × 2",
    );
    expect(formatBetAmountBreakdown(1_000_000, getChipIdsForBetAmount(1_000_000))).toBe(
      "1,000 × 1,000",
    );
  });
});
