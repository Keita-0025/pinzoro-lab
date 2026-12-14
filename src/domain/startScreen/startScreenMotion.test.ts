import { describe, expect, it } from "vitest";
import {
  advanceStartScreenState,
  computeHipImageRect,
  computeStartScreenVisualFrame,
  createInitialStartScreenState,
  evaluateHipHit,
  handleStartScreenTap,
  triggerHipEntry,
} from "./startScreenMotion";
import { START_SCREEN_TIMINGS_MS } from "./startScreenMotion.data";

describe("startScreenMotion", () => {
  const viewportRect = computeHipImageRect(390, 844);

  it("computes a safe centered square hip rect across extreme viewports", () => {
    expect(viewportRect.width).toBeCloseTo(viewportRect.height);
    expect(viewportRect.width).toBeGreaterThan(300);
    expect(viewportRect.y).toBeGreaterThan(100);

    const zeroRect = computeHipImageRect(0, 0);
    expect(zeroRect.width).toBeGreaterThan(0);
    expect(zeroRect.height).toBeCloseTo(zeroRect.width);

    const tabletRect = computeHipImageRect(1024, 768);
    expect(tabletRect.width).toBeCloseTo(768 * 0.68);

    const tallRect = computeHipImageRect(320, 960);
    expect(tallRect.width).toBeCloseTo(320 * 1.06);
  });

  it("evaluates elliptical hip hit boundaries without clamping false positives", () => {
    const centerX = viewportRect.x + viewportRect.width * 0.52;
    const centerY = viewportRect.y + viewportRect.height * 0.56;
    expect(evaluateHipHit(centerX, centerY, viewportRect).hit).toBe(true);

    const insideEdgeX = viewportRect.x + viewportRect.width * (0.52 + 0.41);
    expect(evaluateHipHit(insideEdgeX, centerY, viewportRect).hit).toBe(true);

    const outsideEdgeX = viewportRect.x + viewportRect.width * (0.52 + 0.43);
    expect(evaluateHipHit(outsideEdgeX, centerY, viewportRect).hit).toBe(false);

    expect(evaluateHipHit(-50, -50, viewportRect).hit).toBe(false);
    expect(evaluateHipHit(370, 820, viewportRect).hit).toBe(false);
  });

  it("enters tease on outside tap, supports repeat outside taps, and returns to idle", () => {
    const initial = createInitialStartScreenState(1000);
    const tapped = handleStartScreenTap(initial, 16, 40, viewportRect, 1200);
    expect(tapped.action).toBe("tease");
    expect(tapped.state.phase).toBe("tease");

    const reTapped = handleStartScreenTap(tapped.state, 20, 50, viewportRect, 1400);
    expect(reTapped.action).toBe("tease");
    expect(reTapped.state.phaseStartedAtMs).toBe(1400);

    const midTease = advanceStartScreenState(reTapped.state, 1700, false);
    expect(midTease.phase).toBe("tease");
    const midFrame = computeStartScreenVisualFrame(midTease, 1700, false);
    expect(midFrame.teaseBoost).toBeGreaterThan(0);

    const settled = advanceStartScreenState(
      reTapped.state,
      1400 + START_SCREEN_TIMINGS_MS.teaseDuration,
      false,
    );
    expect(settled.phase).toBe("idle");
  });

  it("transitions tease -> jiggle -> zoom_out -> completed continuously and ignores repeat taps", () => {
    const initial = createInitialStartScreenState(0);
    const teased = handleStartScreenTap(initial, 10, 10, viewportRect, 100).state;

    const hipX = viewportRect.x + viewportRect.width * 0.52;
    const hipY = viewportRect.y + viewportRect.height * 0.56;
    const triggered = handleStartScreenTap(teased, hipX, hipY, viewportRect, 200);
    expect(triggered.action).toBe("trigger_hip");
    expect(triggered.state.phase).toBe("jiggle");

    const duplicate = handleStartScreenTap(triggered.state, hipX, hipY, viewportRect, 260);
    expect(duplicate.action).toBe("none");
    expect(duplicate.state).toEqual(triggered.state);

    const jiggleFrame = computeStartScreenVisualFrame(triggered.state, 320, false);
    expect(jiggleFrame.jiggleAmp).toBeGreaterThan(0);
    expect(jiggleFrame.crimsonFlash).toBeGreaterThan(0);
    expect(jiggleFrame.overlayOpacity).toBe(1);

    const zoomStartMs = 200 + START_SCREEN_TIMINGS_MS.jiggleDuration;
    const endJiggleFrame = computeStartScreenVisualFrame(triggered.state, zoomStartMs, false);
    const zooming = advanceStartScreenState(triggered.state, zoomStartMs, false);
    expect(zooming.phase).toBe("zoom_out");
    const startZoomFrame = computeStartScreenVisualFrame(zooming, zoomStartMs, false);
    expect(Math.abs(endJiggleFrame.crimsonFlash - startZoomFrame.crimsonFlash)).toBeLessThan(0.01);

    expect(handleStartScreenTap(zooming, hipX, hipY, viewportRect, zoomStartMs + 50).action).toBe(
      "none",
    );

    const zoomMidMs = zoomStartMs + START_SCREEN_TIMINGS_MS.zoomOutDuration * 0.6;
    const zoomFrame = computeStartScreenVisualFrame(zooming, zoomMidMs, false);
    expect(zoomFrame.zoomScale).toBeGreaterThan(1);
    expect(zoomFrame.overlayOpacity).toBeLessThan(1);
    expect(zoomFrame.homeRevealProgress).toBeGreaterThan(0);
    expect(zoomFrame.homeRevealProgress).toBeLessThan(1);

    const completed = advanceStartScreenState(
      zooming,
      zoomStartMs + START_SCREEN_TIMINGS_MS.zoomOutDuration,
      false,
    );
    expect(completed.phase).toBe("completed");
    expect(triggerHipEntry(completed, zoomStartMs + 900, false).action).toBe("none");

    const doneFrame = computeStartScreenVisualFrame(completed, zoomStartMs + 900, false);
    expect(doneFrame.overlayOpacity).toBe(0);
    expect(doneFrame.homeRevealProgress).toBe(1);
    expect(doneFrame.homeScale).toBe(1);
  });

  it("handles negative or zero elapsed time safely without NaN or premature transition", () => {
    const initial = createInitialStartScreenState(500);
    const hipX = viewportRect.x + viewportRect.width * 0.52;
    const hipY = viewportRect.y + viewportRect.height * 0.56;
    const triggered = handleStartScreenTap(initial, hipX, hipY, viewportRect, 500).state;

    const stayed = advanceStartScreenState(triggered, 400, false);
    expect(stayed.phase).toBe("jiggle");

    const frame = computeStartScreenVisualFrame(triggered, 400, false);
    expect(Number.isFinite(frame.ambientLight)).toBe(true);
    expect(Number.isFinite(frame.jiggleAmp)).toBe(true);
    expect(frame.overlayOpacity).toBe(1);
  });

  it("jumps directly to zoom_out without elastic jiggle when reducedMotion is enabled", () => {
    const initial = createInitialStartScreenState(0);
    const idleFrame = computeStartScreenVisualFrame(initial, 100, true);
    expect(idleFrame.jiggleAmp).toBe(0);

    const activated = triggerHipEntry(initial, 500, true);
    expect(activated.action).toBe("trigger_hip");
    expect(activated.state.phase).toBe("zoom_out");

    const frame = computeStartScreenVisualFrame(activated.state, 600, true);
    expect(frame.jiggleAmp).toBe(0);
    expect(frame.crimsonFlash).toBe(0);
    expect(frame.zoomScale).toBe(1);
    expect(frame.homeScale).toBe(1);
    expect(frame.rippleOpacity).toBe(0);

    const completed = advanceStartScreenState(
      activated.state,
      500 + START_SCREEN_TIMINGS_MS.reducedMotionExit,
      true,
    );
    expect(completed.phase).toBe("completed");
  });
});
