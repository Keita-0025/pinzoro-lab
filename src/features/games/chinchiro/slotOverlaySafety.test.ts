import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createCutinStackPlaybackState,
  handleCutinStackTap,
  handleCutinStackTick,
  resolveCutinStackExitStartMs,
} from "@/domain/games/chinchiro/cutinStack";
import {
  type BannerStackStepInput,
  buildBannerStackPlan,
  evaluateBannerTextOcclusionOpacity,
  MAX_BANNER_STACK_FAILSAFE_MS,
  MIN_BANNER_STACK_FAILSAFE_MS,
  resolveBannerStackFailsafeMs,
} from "@/features/games/chinchiro/renderers/slot/cutinBannerStackModel";
import { dismissCutinById } from "@/features/games/chinchiro/renderers/slot/slotPresentationQueue";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

interface CutinStackScenario {
  readonly mode: "single" | "tap_step" | "auto_burst";
  readonly steps: number;
  readonly autoFrom: number;
  readonly holdMs: number;
  readonly reducedMotion: boolean;
}

function runCutinStackScenario(scenario: CutinStackScenario) {
  let state = createCutinStackPlaybackState(
    scenario.mode,
    scenario.steps,
    scenario.holdMs,
    scenario.reducedMotion,
    scenario.autoFrom,
  );
  let nowMs = 0;

  for (let guard = 0; guard < 16 && !state.completed; guard += 1) {
    const exitStartMs = resolveCutinStackExitStartMs(state, 0);
    if (exitStartMs >= 0) {
      nowMs = Math.max(nowMs, exitStartMs);
      state = handleCutinStackTick(state, nowMs).state;
      continue;
    }
    if (state.mode === "tap_step") {
      nowMs = Math.max(nowMs, state.lastRevealAtMs + state.stepGuardMs);
      state = handleCutinStackTap(state, nowMs).state;
      continue;
    }
    nowMs = Math.max(nowMs, state.lastRevealAtMs + state.autoBurstIntervalMs);
    state = handleCutinStackTick(state, nowMs).state;
  }

  return state;
}

function makeStep(
  kind: BannerStackStepInput["kind"],
  message: string,
  offsetYNorm = 0,
): BannerStackStepInput {
  return {
    kind,
    message,
    placement:
      kind === "gray" || kind === "black"
        ? null
        : { angleDeg: -10, offsetYNorm, enterFrom: "left" },
  };
}

describe("slot fullscreen overlay blackout regression guard", () => {
  it("スロット全画面演出レイヤーでネイティブModalを使用せずルートオーバーレイホスト経由で描画する", () => {
    const targets = [
      "src/features/games/chinchiro/renderers/slot/FullscreenPresentationOverlay.tsx",
      "src/features/games/chinchiro/renderers/slot/CutinPresentationLayer.tsx",
      "src/features/games/chinchiro/renderers/slot/FreezePresentationLayer.tsx",
    ];

    for (const file of targets) {
      const source = readSource(file);
      expect(source).not.toMatch(/<Modal\b/);
      expect(source).not.toMatch(/import\s[^;]*\bModal\b[^;]*from\s+["']react-native["']/);
    }

    const layoutSource = readSource("src/app/_layout.tsx");
    expect(layoutSource).toMatch(/<FullscreenOverlayHost>/);

    const hostSource = readSource("src/components/FullscreenOverlayHost.tsx");
    expect(hostSource.match(/collapsable=\{false\}/g) ?? []).toHaveLength(3);
    expect(hostSource).toContain("accessibilityViewIsModal");
  });

  it("カットイン重ね演出は単一のStackedBannerCutinCanvasで描画しステップごとにCanvasを生成しない", () => {
    const cutinLayerSource = readSource(
      "src/features/games/chinchiro/renderers/slot/CutinPresentationLayer.tsx",
    );
    const stackedCanvasCalls = cutinLayerSource.match(/<StackedBannerCutinCanvas\b/g) ?? [];
    expect(stackedCanvasCalls).toHaveLength(1);
    expect(cutinLayerSource).not.toMatch(/<Canvas\b/);
    expect(cutinLayerSource).not.toMatch(/\{[^}]*\.map\([\s\S]*?<StackedBannerCutinCanvas\b/);

    const backdropSource = readSource(
      "src/features/games/chinchiro/renderers/slot/CutinSkiaBackdrop.tsx",
    );
    expect(backdropSource).toContain("export function StackedBannerCutinCanvas");
  });

  it("dismissCutinByIdは二重発火や旧ID遅延発火で次のカットインを誤消去しない", () => {
    const queue = [
      { id: 1, label: "first" },
      { id: 2, label: "second" },
      { id: 3, label: "third" },
    ];

    expect(dismissCutinById(queue, 999)).toBe(queue);

    const afterFirst = dismissCutinById(queue, 1);
    expect(afterFirst.map((item) => item.id)).toEqual([2, 3]);

    expect(dismissCutinById(afterFirst, 1)).toBe(afterFirst);

    const afterSecond = dismissCutinById(afterFirst, 2);
    expect(afterSecond.map((item) => item.id)).toEqual([3]);

    const afterThird = dismissCutinById(afterSecond, 3);
    expect(afterThird).toEqual([]);
    expect(dismissCutinById(afterThird, 3)).toBe(afterThird);
  });

  it("単発・重ねタップ・自動連打・途中昇格・reducedMotionを含む12回連続カットインがすべてdismissへ収束する", () => {
    const scenarios: readonly CutinStackScenario[] = [
      {
        mode: "single",
        steps: 1,
        autoFrom: Number.POSITIVE_INFINITY,
        holdMs: 1120,
        reducedMotion: false,
      },
      {
        mode: "tap_step",
        steps: 2,
        autoFrom: Number.POSITIVE_INFINITY,
        holdMs: 1120,
        reducedMotion: false,
      },
      { mode: "auto_burst", steps: 3, autoFrom: 0, holdMs: 1220, reducedMotion: false },
      { mode: "tap_step", steps: 5, autoFrom: 2, holdMs: 1220, reducedMotion: false },
      { mode: "auto_burst", steps: 3, autoFrom: 0, holdMs: 1220, reducedMotion: true },
      { mode: "tap_step", steps: 5, autoFrom: 2, holdMs: 1220, reducedMotion: true },
    ];

    for (let spin = 0; spin < 12; spin += 1) {
      const scenario = scenarios[spin % scenarios.length];
      if (!scenario) throw new Error("Missing scenario");
      const finalState = runCutinStackScenario(scenario);
      expect(finalState.completed).toBe(true);
      expect(resolveCutinStackExitStartMs(finalState, 0)).toBeGreaterThanOrEqual(0);
    }
  });

  it("黒シャッター割り込み・灰フォグ割り込み・危険後続重ねの遮蔽が破綻しない", () => {
    const blackPlan = buildBannerStackPlan(
      1,
      [makeStep("blue", "m1", -0.18), makeStep("red", "m2", 0.12), makeStep("black", "m3")],
      [0, 270, 540],
      3,
      1760,
    );
    expect(blackPlan[0]?.occlusion).toEqual({ startAtMs: 540, kind: "black", targetYNorm: 0.32 });
    expect(blackPlan[1]?.occlusion).toEqual({ startAtMs: 540, kind: "black", targetYNorm: 0.62 });
    expect(blackPlan[2]?.occlusion).toBeNull();
    expect(
      evaluateBannerTextOcclusionOpacity(540 + 200, blackPlan[0]?.occlusion ?? null, false),
    ).toBe(0);
    expect(evaluateBannerTextOcclusionOpacity(0, blackPlan[0]?.occlusion ?? null, true)).toBe(0);

    const grayPlan = buildBannerStackPlan(
      2,
      [makeStep("blue", "g1"), makeStep("gray", "g2")],
      [0, 280],
      2,
      1400,
    );
    expect(grayPlan[0]?.occlusion?.kind).toBe("gray");
    expect(
      evaluateBannerTextOcclusionOpacity(280 + 220, grayPlan[0]?.occlusion ?? null, false),
    ).toBeCloseTo(0.35);
    expect(evaluateBannerTextOcclusionOpacity(0, grayPlan[0]?.occlusion ?? null, true)).toBe(0.35);

    const redBlackRed = buildBannerStackPlan(
      3,
      [makeStep("red", "a"), makeStep("black", "b"), makeStep("red", "c")],
      [0, 270, 540],
      3,
      1760,
    );
    expect(redBlackRed[0]?.occlusion?.kind).toBe("black");
    expect(redBlackRed[1]?.occlusion).toEqual({
      startAtMs: 540,
      kind: "superseded",
      targetYNorm: 0.5,
    });
    expect(redBlackRed[2]?.occlusion).toBeNull();
    expect(
      evaluateBannerTextOcclusionOpacity(540 + 120, redBlackRed[1]?.occlusion ?? null, false),
    ).toBe(0);

    const doubleInterrupt = buildBannerStackPlan(
      4,
      [
        makeStep("blue", "d1"),
        makeStep("black", "d2"),
        makeStep("red", "d3"),
        makeStep("black", "d4"),
      ],
      [0, 270, 540, 810],
      4,
      2030,
    );
    expect(doubleInterrupt[0]?.occlusion?.startAtMs).toBe(270);
    expect(doubleInterrupt[2]?.occlusion?.startAtMs).toBe(810);
  });

  it("resolveBannerStackFailsafeMsは通常操作を妨げず永久待機を防ぐ安全な最大寿命を返す", () => {
    expect(resolveBannerStackFailsafeMs(1, 1120)).toBe(MIN_BANNER_STACK_FAILSAFE_MS);
    expect(resolveBannerStackFailsafeMs(2, 1120)).toBe(MIN_BANNER_STACK_FAILSAFE_MS);
    expect(resolveBannerStackFailsafeMs(3, 1220)).toBe(19_220);
    expect(resolveBannerStackFailsafeMs(5, 1220)).toBe(31_220);
    expect(resolveBannerStackFailsafeMs(20, 5000)).toBe(MAX_BANNER_STACK_FAILSAFE_MS);
    expect(resolveBannerStackFailsafeMs(Number.NaN, Number.NaN)).toBe(MIN_BANNER_STACK_FAILSAFE_MS);
    expect(resolveBannerStackFailsafeMs(-3, -100)).toBe(MIN_BANNER_STACK_FAILSAFE_MS);
  });

  it("ルート・オーバーレイ・演出レイヤーにErrorBoundaryとバナー最大寿命フェイルセーフが組み込まれている", () => {
    const layoutSource = readSource("src/app/_layout.tsx");
    expect(layoutSource).toContain("<RootErrorBoundary>");

    const hostSource = readSource("src/components/FullscreenOverlayHost.tsx");
    expect(hostSource).toContain("OverlayEntryErrorBoundary");
    expect(hostSource).toContain("appLogger.error");
    expect(hostSource).toContain("this.props.onUnmount(this.props.entryId)");

    const overlaySource = readSource(
      "src/features/games/chinchiro/renderers/slot/FullscreenPresentationOverlay.tsx",
    );
    expect(overlaySource).toContain("function OverlayAnimatedSurface");
    expect(overlaySource).toContain("onError: handlePortalError");

    const cutinSource = readSource(
      "src/features/games/chinchiro/renderers/slot/CutinPresentationLayer.tsx",
    );
    expect(cutinSource).toContain("<PresentationErrorBoundary");
    expect(cutinSource).toContain("durationMs={failsafeDurationMs}");
    expect(cutinSource).not.toContain("durationMs={null}");

    const freezeSource = readSource(
      "src/features/games/chinchiro/renderers/slot/FreezePresentationLayer.tsx",
    );
    expect(freezeSource).toContain("<PresentationErrorBoundary");
  });
});
