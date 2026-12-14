import {
  HIP_HITBOX_NORMALIZED,
  HIP_SHADER_TUNING,
  START_SCREEN_TIMINGS_MS,
} from "./startScreenMotion.data";

type StartScreenPhase = "idle" | "tease" | "jiggle" | "zoom_out" | "completed";

interface NormalizedPoint {
  readonly x: number;
  readonly y: number;
}

interface HipImageRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface StartScreenState {
  readonly phase: StartScreenPhase;
  readonly phaseStartedAtMs: number;
  readonly tapPoint: NormalizedPoint;
}

type StartScreenTapAction = "none" | "tease" | "trigger_hip";

interface StartScreenTapResult {
  readonly state: StartScreenState;
  readonly action: StartScreenTapAction;
}

interface StartScreenVisualFrame {
  readonly ambientLight: number;
  readonly crimsonFlash: number;
  readonly teaseBoost: number;
  readonly spotCenterX: number;
  readonly spotCenterY: number;
  readonly spotRadiusNorm: number;
  readonly jiggleAmp: number;
  readonly jiggleElapsedSec: number;
  readonly hipScale: number;
  readonly hipTiltRad: number;
  readonly zoomScale: number;
  readonly overlayOpacity: number;
  readonly homeRevealProgress: number;
  readonly homeScale: number;
  readonly rippleProgress: number;
  readonly rippleOpacity: number;
  readonly promptOpacity: number;
}

interface PhaseMotionValues {
  readonly teaseBoost: number;
  readonly crimsonFlash: number;
  readonly jiggleAmp: number;
  readonly jiggleElapsedSec: number;
  readonly hipScale: number;
  readonly hipTiltRad: number;
  readonly zoomScale: number;
  readonly overlayOpacity: number;
  readonly homeRevealProgress: number;
  readonly rippleProgress: number;
  readonly rippleOpacity: number;
  readonly promptOpacity: number;
}

const DEFAULT_TAP_POINT: NormalizedPoint = {
  x: HIP_HITBOX_NORMALIZED.centerX,
  y: HIP_HITBOX_NORMALIZED.centerY,
};

const JIGGLE_TO_ZOOM_FLASH_HANDOFF = 0.36;

function clamp01(value: number): number {
  "worklet";
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function easeOutCubic(progress: number): number {
  "worklet";
  const clamped = clamp01(progress);
  return 1 - (1 - clamped) ** 3;
}

function easeInCubic(progress: number): number {
  "worklet";
  const clamped = clamp01(progress);
  return clamped ** 3;
}

export function computeHipImageRect(viewportWidth: number, viewportHeight: number): HipImageRect {
  "worklet";
  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const squareSize = Math.min(safeW * 1.06, safeH * 0.68);
  const x = (safeW - squareSize) * 0.5;
  const y = (safeH - squareSize) * 0.48;
  return { x, y, width: squareSize, height: squareSize };
}

export function evaluateHipHit(
  tapX: number,
  tapY: number,
  imageRect: HipImageRect,
): { readonly hit: boolean; readonly normalized: NormalizedPoint } {
  "worklet";
  const rawX = (tapX - imageRect.x) / Math.max(1, imageRect.width);
  const rawY = (tapY - imageRect.y) / Math.max(1, imageRect.height);
  const dx = (rawX - HIP_HITBOX_NORMALIZED.centerX) / HIP_HITBOX_NORMALIZED.radiusX;
  const dy = (rawY - HIP_HITBOX_NORMALIZED.centerY) / HIP_HITBOX_NORMALIZED.radiusY;
  const hit = dx * dx + dy * dy <= 1;
  return { hit, normalized: { x: clamp01(rawX), y: clamp01(rawY) } };
}

export function createInitialStartScreenState(nowMs: number): StartScreenState {
  "worklet";
  return {
    phase: "idle",
    phaseStartedAtMs: nowMs,
    tapPoint: DEFAULT_TAP_POINT,
  };
}

export function triggerHipEntry(
  state: StartScreenState,
  nowMs: number,
  reducedMotion: boolean,
  tapPoint?: NormalizedPoint,
): StartScreenTapResult {
  "worklet";
  if (state.phase === "jiggle" || state.phase === "zoom_out" || state.phase === "completed") {
    return { state, action: "none" };
  }
  return {
    state: {
      phase: reducedMotion ? "zoom_out" : "jiggle",
      phaseStartedAtMs: nowMs,
      tapPoint: tapPoint ?? DEFAULT_TAP_POINT,
    },
    action: "trigger_hip",
  };
}

export function handleStartScreenTap(
  state: StartScreenState,
  tapX: number,
  tapY: number,
  imageRect: HipImageRect,
  nowMs: number,
  reducedMotion = false,
): StartScreenTapResult {
  "worklet";
  if (state.phase === "jiggle" || state.phase === "zoom_out" || state.phase === "completed") {
    return { state, action: "none" };
  }

  const { hit, normalized } = evaluateHipHit(tapX, tapY, imageRect);
  if (hit) {
    return triggerHipEntry(state, nowMs, reducedMotion, normalized);
  }

  return {
    state: {
      phase: "tease",
      phaseStartedAtMs: nowMs,
      tapPoint: state.tapPoint,
    },
    action: "tease",
  };
}

export function advanceStartScreenState(
  state: StartScreenState,
  nowMs: number,
  reducedMotion: boolean,
): StartScreenState {
  "worklet";
  const elapsedMs = Math.max(0, nowMs - state.phaseStartedAtMs);

  if (state.phase === "tease" && elapsedMs >= START_SCREEN_TIMINGS_MS.teaseDuration) {
    return {
      phase: "idle",
      phaseStartedAtMs: nowMs,
      tapPoint: state.tapPoint,
    };
  }

  if (state.phase === "jiggle") {
    if (reducedMotion) {
      return {
        phase: "zoom_out",
        phaseStartedAtMs: state.phaseStartedAtMs,
        tapPoint: state.tapPoint,
      };
    }
    if (elapsedMs >= START_SCREEN_TIMINGS_MS.jiggleDuration) {
      return {
        phase: "zoom_out",
        phaseStartedAtMs: state.phaseStartedAtMs + START_SCREEN_TIMINGS_MS.jiggleDuration,
        tapPoint: state.tapPoint,
      };
    }
  }

  if (state.phase === "zoom_out") {
    const exitDuration = reducedMotion
      ? START_SCREEN_TIMINGS_MS.reducedMotionExit
      : START_SCREEN_TIMINGS_MS.zoomOutDuration;
    if (elapsedMs >= exitDuration) {
      return {
        phase: "completed",
        phaseStartedAtMs: nowMs,
        tapPoint: state.tapPoint,
      };
    }
  }

  return state;
}

function computeIdleSpotlight(nowSec: number, reducedMotion: boolean) {
  "worklet";
  if (reducedMotion) {
    return {
      breath: 0.45,
      spotCenterX: HIP_HITBOX_NORMALIZED.centerX,
      spotCenterY: HIP_HITBOX_NORMALIZED.centerY - 0.03,
    };
  }
  const breath = 0.5 + 0.5 * Math.sin(nowSec * HIP_SHADER_TUNING.idleBreathSpeedRadPerSec);
  const spotCenterX =
    HIP_HITBOX_NORMALIZED.centerX + Math.sin(nowSec * 0.68) * HIP_SHADER_TUNING.idleSpotDriftX;
  const spotCenterY =
    HIP_HITBOX_NORMALIZED.centerY -
    0.03 +
    Math.cos(nowSec * 0.82) * HIP_SHADER_TUNING.idleSpotDriftY;
  return { breath, spotCenterX, spotCenterY };
}

function computeTeaseMotion(elapsedMs: number): PhaseMotionValues {
  "worklet";
  const teaseRatio = clamp01(elapsedMs / START_SCREEN_TIMINGS_MS.teaseDuration);
  const teaseBoost = Math.sin(Math.PI * teaseRatio) * HIP_SHADER_TUNING.teaseLightBoost;
  return {
    teaseBoost,
    crimsonFlash: teaseBoost * 0.45,
    jiggleAmp: 0,
    jiggleElapsedSec: 0,
    hipScale: 1 + teaseBoost * 0.03,
    hipTiltRad: 0,
    zoomScale: 1,
    overlayOpacity: 1,
    homeRevealProgress: 0,
    rippleProgress: 0,
    rippleOpacity: 0,
    promptOpacity: 0.85,
  };
}

function computeJiggleMotion(elapsedMs: number, reducedMotion: boolean): PhaseMotionValues {
  "worklet";
  const elapsedSec = elapsedMs * 0.001;
  const progress = clamp01(elapsedMs / START_SCREEN_TIMINGS_MS.jiggleDuration);
  const damp = Math.exp(-elapsedSec * HIP_SHADER_TUNING.jiggleWaveDamping);
  const jiggleAmp = reducedMotion ? 0 : HIP_SHADER_TUNING.jiggleMaxAmplitude * damp;
  const kickWave = Math.sin(elapsedSec * 22) * damp;
  const hipScale = reducedMotion ? 1 : 1 + kickWave * HIP_SHADER_TUNING.jiggleScaleKick;
  const hipTiltRad = reducedMotion ? 0 : Math.sin(elapsedSec * 19) * 0.035 * damp;
  const rise = easeOutCubic(clamp01(progress * 4.5));
  const crimsonFlash = reducedMotion
    ? 0
    : rise * (JIGGLE_TO_ZOOM_FLASH_HANDOFF + 0.24 * Math.sin(Math.PI * progress));
  const rippleProgress = easeOutCubic(progress);
  return {
    teaseBoost: 0,
    crimsonFlash,
    jiggleAmp,
    jiggleElapsedSec: elapsedSec,
    hipScale,
    hipTiltRad,
    zoomScale: 1,
    overlayOpacity: 1,
    homeRevealProgress: 0,
    rippleProgress,
    rippleOpacity: reducedMotion ? 0 : (1 - rippleProgress) * 0.8,
    promptOpacity: Math.max(0, 1 - progress * 5),
  };
}

function computeZoomOutMotion(elapsedMs: number, reducedMotion: boolean): PhaseMotionValues {
  "worklet";
  const exitMs = reducedMotion
    ? START_SCREEN_TIMINGS_MS.reducedMotionExit
    : START_SCREEN_TIMINGS_MS.zoomOutDuration;
  const progress = clamp01(elapsedMs / exitMs);
  const zoomEase = easeInCubic(progress);
  const revealSpan = 1 - START_SCREEN_TIMINGS_MS.homeRevealLeadRatio;
  const rawReveal = (progress - START_SCREEN_TIMINGS_MS.homeRevealLeadRatio) / revealSpan;
  const homeRevealProgress = easeOutCubic(rawReveal);
  const totalJiggleSec = (START_SCREEN_TIMINGS_MS.jiggleDuration + elapsedMs) * 0.001;
  const residualDamp = Math.exp(-totalJiggleSec * HIP_SHADER_TUNING.jiggleWaveDamping);
  return {
    teaseBoost: 0,
    crimsonFlash: reducedMotion ? 0 : (1 - progress) * JIGGLE_TO_ZOOM_FLASH_HANDOFF,
    jiggleAmp: reducedMotion ? 0 : HIP_SHADER_TUNING.jiggleMaxAmplitude * residualDamp,
    jiggleElapsedSec: totalJiggleSec,
    hipScale: 1,
    hipTiltRad: 0,
    zoomScale: reducedMotion ? 1 : 1 + (HIP_SHADER_TUNING.zoomTargetScale - 1) * zoomEase,
    overlayOpacity: 1 - easeOutCubic(progress),
    homeRevealProgress,
    rippleProgress: 1,
    rippleOpacity: 0,
    promptOpacity: 0,
  };
}

function computePhaseMotion(
  state: StartScreenState,
  elapsedMs: number,
  reducedMotion: boolean,
): PhaseMotionValues {
  "worklet";
  if (state.phase === "tease") {
    return computeTeaseMotion(elapsedMs);
  }
  if (state.phase === "jiggle") {
    return computeJiggleMotion(elapsedMs, reducedMotion);
  }
  if (state.phase === "zoom_out") {
    return computeZoomOutMotion(elapsedMs, reducedMotion);
  }
  const isCompleted = state.phase === "completed";
  return {
    teaseBoost: 0,
    crimsonFlash: 0,
    jiggleAmp: 0,
    jiggleElapsedSec: 0,
    hipScale: 1,
    hipTiltRad: 0,
    zoomScale: isCompleted ? HIP_SHADER_TUNING.zoomTargetScale : 1,
    overlayOpacity: isCompleted ? 0 : 1,
    homeRevealProgress: isCompleted ? 1 : 0,
    rippleProgress: 0,
    rippleOpacity: 0,
    promptOpacity: isCompleted ? 0 : 1,
  };
}

export function computeStartScreenVisualFrame(
  state: StartScreenState,
  nowMs: number,
  reducedMotion: boolean,
): StartScreenVisualFrame {
  "worklet";
  const elapsedMs = Math.max(0, nowMs - state.phaseStartedAtMs);
  const nowSec = nowMs * 0.001;
  const spot = computeIdleSpotlight(nowSec, reducedMotion);
  const motion = computePhaseMotion(state, elapsedMs, reducedMotion);

  const ambientLight = clamp01(
    HIP_SHADER_TUNING.idleAmbientBase +
      spot.breath * HIP_SHADER_TUNING.idleBreathAmplitude +
      motion.teaseBoost +
      motion.crimsonFlash * 0.62,
  );
  const spotRadiusNorm =
    HIP_SHADER_TUNING.idleSpotRadiusNorm +
    spot.breath * 0.045 +
    motion.teaseBoost * 0.24 +
    motion.crimsonFlash * 0.42;
  const homeScale = reducedMotion
    ? 1
    : HIP_SHADER_TUNING.homeInitialScale +
      (1 - HIP_SHADER_TUNING.homeInitialScale) * motion.homeRevealProgress;
  const promptPulse = reducedMotion ? 0.8 : 0.52 + 0.48 * spot.breath;

  return {
    ambientLight,
    crimsonFlash: motion.crimsonFlash,
    teaseBoost: motion.teaseBoost,
    spotCenterX: spot.spotCenterX,
    spotCenterY: spot.spotCenterY,
    spotRadiusNorm,
    jiggleAmp: motion.jiggleAmp,
    jiggleElapsedSec: motion.jiggleElapsedSec,
    hipScale: motion.hipScale,
    hipTiltRad: motion.hipTiltRad,
    zoomScale: motion.zoomScale,
    overlayOpacity: motion.overlayOpacity,
    homeRevealProgress: motion.homeRevealProgress,
    homeScale,
    rippleProgress: motion.rippleProgress,
    rippleOpacity: motion.rippleOpacity,
    promptOpacity: motion.promptOpacity * promptPulse,
  };
}
