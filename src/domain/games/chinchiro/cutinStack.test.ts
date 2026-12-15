import { expect, it } from "vitest";
import {
  evaluateShutterOffset,
  evaluateStackedChanceSlashFrame,
} from "@/domain/games/chinchiro/cutinMotion";
import {
  CUTIN_STACK_LAYOUT_LIMITS,
  CUTIN_STACK_TIMING,
  canTapAdvanceCutinStack,
  createCutinStackPlaybackState,
  generateCutinStackPlacements,
  isPlacementSeparatedFrom,
  pickNextBandPlacement,
  resolveCutinStackExitStartMs,
  handleCutinStackTap as tap,
  handleCutinStackTick as tick,
} from "@/domain/games/chinchiro/cutinStack";

it("左右端・水平を含み同じ乱数が続いても全組が離れる", () => {
  expect(pickNextBandPlacement([], () => 0)).toEqual({
    angleDeg: -26,
    offsetYNorm: -0.22,
    enterFrom: "left",
  });
  expect(pickNextBandPlacement([], () => 1)).toEqual({
    angleDeg: 26,
    offsetYNorm: 0.22,
    enterFrom: "right",
  });
  expect(pickNextBandPlacement([], () => 0.5).angleDeg).toBe(0);
  for (let i = 0; i <= 100; i++) {
    const placements = generateCutinStackPlacements(
      ["red", "red", "red", "black", "gray"],
      () => i / 100,
    );
    expect(placements.slice(3)).toEqual([null, null]);
    for (const [index, p] of placements.slice(0, 3).entries()) {
      if (!p) throw Error("Missing placement");
      expect(Math.abs(p.angleDeg)).toBeLessThanOrEqual(26);
      expect(Math.abs(p.offsetYNorm)).toBeLessThanOrEqual(CUTIN_STACK_LAYOUT_LIMITS.maxOffsetYNorm);
      for (const earlier of placements.slice(0, index)) {
        expect(earlier && isPlacementSeparatedFrom(p, earlier)).toBe(true);
      }
    }
  }
});
it("タップ待ち中は自動終了せず各段と最終解除を別々にガードする", () => {
  const first = createCutinStackPlaybackState("tap_step", 3, 1200);
  expect(tick(first, 9000).state).toBe(first);
  expect(resolveCutinStackExitStartMs(first, 200)).toBe(-1);
  expect(canTapAdvanceCutinStack(first, 279)).toBe(false);
  expect(tap(first, 279).state).toBe(first);
  const second = tap(first, 280).state;
  expect(tap(second, 559).state).toBe(second);
  const third = tap(second, 560).state;
  expect(third.revealedAtMs).toEqual([0, 280, 560]);
  expect(resolveCutinStackExitStartMs(third, 200)).toBe(1560);
  expect(tap(third, 909).state).toBe(third);
  expect(tap(third, 910).action.kind).toBe("dismiss");
  expect(tick(third, 1759).state).toBe(third);
  expect(tick(third, 1760).action.kind).toBe("dismiss");
});
it("自動連打は遅延分をまとめて反映し最後の段から終了までを測る", () => {
  const first = createCutinStackPlaybackState("auto_burst", 3, 1100);
  expect(tick(first, CUTIN_STACK_TIMING.autoBurstIntervalMs - 1).state).toBe(first);
  expect(tick(first, 270).action).toEqual({ kind: "reveal", stepIndices: [1] });
  expect(tap(first, 400).state).toBe(first);
  const second = tick(first, 270).state;
  expect(tick(second, 540).state.revealedAtMs).toEqual([0, 270, 540]);
  const all = tick(first, 600);
  expect(all.action).toEqual({ kind: "reveal", stepIndices: [1, 2] });
  expect(all.state.revealedAtMs).toEqual([0, 600, 600]);
  expect(tick(all.state, 1699).state.completed).toBe(false);
  const done = tick(all.state, 1700);
  expect(done.action.kind).toBe("dismiss");
  expect(tap(done.state, 1700).action.kind).toBe("none");
});
it("角度・進入方向・押し潰しを反映し動きの軽減時は静止する", () => {
  const frame = evaluateStackedChanceSlashFrame("blue", 40, 0, 23, 23, -1, false);
  expect(frame.angleDeg).toBe(frame.textAngleDeg);
  expect(frame.bandSlideNorm).toBeGreaterThan(0);
  expect(evaluateShutterOffset(0, false)).toBe(-1);
  expect(evaluateShutterOffset(110, false)).toBe(-0.875);
  expect(evaluateShutterOffset(220, false)).toBe(0);
  expect(evaluateShutterOffset(0, true)).toBe(0);
  expect(createCutinStackPlaybackState("auto_burst", 3, 1200, true).revealedAtMs).toEqual([
    0, 0, 0,
  ]);
  expect(createCutinStackPlaybackState("tap_step", 3, 1200, true).revealedCount).toBe(1);
  const reduced = evaluateStackedChanceSlashFrame("blue", 40, 0, 23, 23, -1, true);
  expect(reduced.bandSlideNorm).toBe(0);
  expect(reduced.textAngleDeg).toBe(23);
  expect(reduced.shakeX).toBe(0);
});
it.each([2, 3])("初回タイマーが2000msまで遅れても最終段を公開してから保持する（%i段）", (count) => {
  const initial = createCutinStackPlaybackState("auto_burst", count, 1100);
  const late = tick(initial, 2000);
  expect(late.action.kind).toBe("reveal");
  expect(late.state.revealedCount).toBe(count);
  expect(late.state.revealedAtMs[count - 1]).toBe(2000);
  expect(resolveCutinStackExitStartMs(late.state, 200)).toBe(2900);
  expect(tap(late.state, 2349).action.kind).toBe("none");
  expect(tick(late.state, 3099).action.kind).toBe("none");
  expect(tick(late.state, 3100).action.kind).toBe("dismiss");
});

it("タップ2枚後の昇格は最後のタップから計時し、4枚と危険割込を再生する", () => {
  const start = createCutinStackPlaybackState("tap_step", 5, 1100, false, 2);
  const second = tap(start, 3000).state;
  expect(second.mode).toBe("auto_burst");
  expect(tick(second, 3269).state.revealedCount).toBe(2);
  const third = tick(second, 3270).state;
  const fourth = tick(third, 3540).state;
  const fifth = tick(fourth, 3810).state;
  expect(fifth.revealedAtMs).toEqual([0, 3000, 3270, 3540, 3810]);
  const delayed = tick(second, 3810);
  expect(delayed.action).toEqual({ kind: "reveal", stepIndices: [2, 3, 4] });
  expect(delayed.state.revealedAtMs).toEqual([0, 3000, 3810, 3810, 3810]);
  const reduced = createCutinStackPlaybackState("tap_step", 5, 1100, true, 2);
  expect(tap(reduced, 3000).state.revealedAtMs).toEqual([0, 3000, 3000, 3000, 3000]);
});
