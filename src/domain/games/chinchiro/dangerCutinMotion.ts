import {
  BLACK_EXIT_FLICKER_STEPS,
  BLACK_STUTTER_PATTERN,
  DANGER_NOISE_TIMING,
  type DangerBannerCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";

type DangerNoisePhase = "blackout" | "entry" | "sustain" | "exit";

export interface DangerNoiseFrameState {
  readonly phase: DangerNoisePhase;
  readonly blackoutAlpha: number;
  readonly blackoutScanFlashAlpha: number;
  readonly vignetteAlpha: number;
  readonly bandAlpha: number;
  readonly bandOffsetYNorm: number;
  readonly crimsonPulseAlpha: number;
  readonly scanlineAlpha: number;
  readonly noiseIntensity: number;
  readonly glitchStep: number;
  readonly stutterOffsetX: number;
  readonly stutterOffsetY: number;
  readonly flickerAlpha: number;
  readonly textAlpha: number;
  readonly textScale: number;
  readonly textOffsetX: number;
  readonly textOffsetY: number;
  readonly chromaticOffsetPx: number;
  readonly ghostDriftX: number;
  readonly sliceGlitchActive: boolean;
}

function clamp01(value: number): number {
  "worklet";
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function easeOutCubic(t: number): number {
  "worklet";
  const c = clamp01(t);
  return 1 - (1 - c) ** 3;
}

function easeInCubic(t: number): number {
  "worklet";
  const c = clamp01(t);
  return c * c * c;
}

function resolveSafeDuration(durationMs: number): number {
  "worklet";
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 1;
  return durationMs;
}

function resolveClampedElapsed(elapsedMs: number, safeDuration: number): number {
  "worklet";
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  if (elapsedMs >= safeDuration) return safeDuration;
  return elapsedMs;
}

function resolveDangerGrayPhase(tMs: number, exitStartMs: number): DangerNoisePhase {
  "worklet";
  if (tMs < DANGER_NOISE_TIMING.grayEntryMs) return "entry";
  if (tMs >= exitStartMs) return "exit";
  return "sustain";
}

function resolveDangerBlackPhase(tMs: number, exitStartMs: number): DangerNoisePhase {
  "worklet";
  if (tMs < DANGER_NOISE_TIMING.blackoutEndMs) return "blackout";
  if (tMs < DANGER_NOISE_TIMING.blackShutterEndMs) return "entry";
  if (tMs >= exitStartMs) return "exit";
  return "sustain";
}

function evaluateDangerGrayFrame(
  tMs: number,
  safeDuration: number,
  reducedMotion: boolean,
): DangerNoiseFrameState {
  "worklet";
  const exitStartMs = Math.max(
    DANGER_NOISE_TIMING.grayEntryMs,
    safeDuration - DANGER_NOISE_TIMING.grayExitMs,
  );
  const exitWindowMs = Math.max(1, safeDuration - exitStartMs);
  const phase = resolveDangerGrayPhase(tMs, exitStartMs);

  if (reducedMotion) {
    const endFade = tMs >= safeDuration - 140 ? clamp01((safeDuration - tMs) / 140) : 1;
    return {
      phase,
      blackoutAlpha: 0,
      blackoutScanFlashAlpha: 0,
      vignetteAlpha: endFade,
      bandAlpha: 0.92 * endFade,
      bandOffsetYNorm: 0,
      crimsonPulseAlpha: 0,
      scanlineAlpha: 0.14 * endFade,
      noiseIntensity: 0.35 * endFade,
      glitchStep: 2,
      stutterOffsetX: 0,
      stutterOffsetY: 0,
      flickerAlpha: endFade,
      textAlpha: endFade,
      textScale: 1,
      textOffsetX: 0,
      textOffsetY: 0,
      chromaticOffsetPx: 0,
      ghostDriftX: 1.8,
      sliceGlitchActive: false,
    };
  }

  const progress = tMs / safeDuration;
  const entryT = clamp01(tMs / DANGER_NOISE_TIMING.grayEntryMs);
  const exitT = tMs >= exitStartMs ? clamp01((tMs - exitStartMs) / exitWindowMs) : 0;
  const fade = easeOutCubic(entryT) * (1 - easeInCubic(exitT));

  return {
    phase,
    blackoutAlpha: 0,
    blackoutScanFlashAlpha: 0,
    vignetteAlpha: clamp01(fade),
    bandAlpha: clamp01(fade * 0.94),
    bandOffsetYNorm: -0.055 * (1 - easeOutCubic(entryT)) + 0.048 * progress,
    crimsonPulseAlpha: 0,
    scanlineAlpha: clamp01(fade * 0.16),
    noiseIntensity: clamp01(fade * (0.28 + 0.16 * Math.sin(progress * Math.PI * 5))),
    glitchStep: Math.floor(tMs / 160),
    stutterOffsetX: 0,
    stutterOffsetY: 0,
    flickerAlpha: clamp01(fade),
    textAlpha: clamp01(easeOutCubic(clamp01((tMs - 30) / 220)) * (1 - easeInCubic(exitT))),
    textScale: 0.955 + 0.08 * progress,
    textOffsetX: Math.sin(progress * Math.PI * 1.8) * 1.6,
    textOffsetY: -4 * (1 - easeOutCubic(entryT)) + 5 * progress,
    chromaticOffsetPx: 0,
    ghostDriftX: Math.sin(progress * Math.PI * 2.4) * 2.6 + 1.4,
    sliceGlitchActive: false,
  };
}

function createBlackReducedFrame(
  phase: DangerNoisePhase,
  tMs: number,
  safeDuration: number,
): DangerNoiseFrameState {
  "worklet";
  const endFade = tMs >= safeDuration - 120 ? clamp01((safeDuration - tMs) / 120) : 1;
  return {
    phase: phase === "blackout" ? "entry" : phase,
    blackoutAlpha: 0,
    blackoutScanFlashAlpha: 0,
    vignetteAlpha: endFade,
    bandAlpha: endFade,
    bandOffsetYNorm: 0,
    crimsonPulseAlpha: 0.42 * endFade,
    scanlineAlpha: 0.28 * endFade,
    noiseIntensity: 0.45 * endFade,
    glitchStep: 3,
    stutterOffsetX: 0,
    stutterOffsetY: 0,
    flickerAlpha: endFade,
    textAlpha: endFade,
    textScale: 1,
    textOffsetX: 0,
    textOffsetY: 0,
    chromaticOffsetPx: 2.2,
    ghostDriftX: 0,
    sliceGlitchActive: false,
  };
}

function createBlackoutFrame(tMs: number): DangerNoiseFrameState {
  "worklet";
  const bt = tMs / DANGER_NOISE_TIMING.blackoutEndMs;
  const blackoutScanFlashAlpha = bt >= 0.62 && bt <= 0.92 ? 0.55 : 0;
  return {
    phase: "blackout",
    blackoutAlpha: 0.96,
    blackoutScanFlashAlpha,
    vignetteAlpha: 0.96,
    bandAlpha: 0,
    bandOffsetYNorm: -0.32,
    crimsonPulseAlpha: 0.08,
    scanlineAlpha: 0.24,
    noiseIntensity: 0.25,
    glitchStep: 0,
    stutterOffsetX: 0,
    stutterOffsetY: 0,
    flickerAlpha: 1,
    textAlpha: 0,
    textScale: 1.05,
    textOffsetX: 0,
    textOffsetY: -6,
    chromaticOffsetPx: 0,
    ghostDriftX: 0,
    sliceGlitchActive: false,
  };
}

function resolveBlackExitFlicker(exitT: number): number {
  "worklet";
  if (exitT <= 0) return 1;
  const stepIndex = Math.min(
    BLACK_EXIT_FLICKER_STEPS.length - 1,
    Math.floor(exitT * BLACK_EXIT_FLICKER_STEPS.length),
  );
  return BLACK_EXIT_FLICKER_STEPS[stepIndex] ?? 0;
}

function evaluateDangerBlackFrame(
  tMs: number,
  safeDuration: number,
  reducedMotion: boolean,
): DangerNoiseFrameState {
  "worklet";
  const exitStartMs = Math.max(
    DANGER_NOISE_TIMING.blackShutterEndMs,
    safeDuration - DANGER_NOISE_TIMING.blackExitMs,
  );
  const phase = resolveDangerBlackPhase(tMs, exitStartMs);

  if (reducedMotion) {
    return createBlackReducedFrame(phase, tMs, safeDuration);
  }
  if (tMs < DANGER_NOISE_TIMING.blackoutEndMs) {
    return createBlackoutFrame(tMs);
  }

  const exitWindowMs = Math.max(1, safeDuration - exitStartMs);
  const shutterSpan = Math.max(
    1,
    DANGER_NOISE_TIMING.blackShutterEndMs - DANGER_NOISE_TIMING.blackoutEndMs,
  );
  const shutterT = clamp01((tMs - DANGER_NOISE_TIMING.blackoutEndMs) / shutterSpan);
  const exitT = tMs >= exitStartMs ? clamp01((tMs - exitStartMs) / exitWindowMs) : 0;
  const flickerAlpha = resolveBlackExitFlicker(exitT);
  const glitchStep = Math.floor(
    (tMs - DANGER_NOISE_TIMING.blackoutEndMs) / DANGER_NOISE_TIMING.glitchStepMs,
  );
  const patternEntry = BLACK_STUTTER_PATTERN[glitchStep % BLACK_STUTTER_PATTERN.length] ?? [0, 0];
  const stutterOffsetX = flickerAlpha > 0 ? patternEntry[0] : 0;
  const stutterOffsetY = flickerAlpha > 0 ? patternEntry[1] : 0;
  const isGlitchBurst = Math.abs(stutterOffsetX) >= 6;
  const progress = tMs / safeDuration;
  const bandOffsetYNorm = -0.28 * (1 - easeOutCubic(shutterT)) + 0.015 * progress;
  const textEntryAlpha = easeOutCubic(clamp01((tMs - DANGER_NOISE_TIMING.blackoutEndMs - 48) / 70));

  return {
    phase,
    blackoutAlpha: 0,
    blackoutScanFlashAlpha: 0,
    vignetteAlpha: clamp01(0.95 * (exitT > 0 ? flickerAlpha : 1)),
    bandAlpha: clamp01(easeOutCubic(shutterT * 1.4) * flickerAlpha),
    bandOffsetYNorm,
    crimsonPulseAlpha:
      (0.32 + 0.36 * (0.5 + 0.5 * Math.sin(progress * Math.PI * 5.2))) * flickerAlpha,
    scanlineAlpha: clamp01(0.34 * flickerAlpha),
    noiseIntensity: clamp01((isGlitchBurst ? 0.92 : 0.46) * flickerAlpha),
    glitchStep,
    stutterOffsetX,
    stutterOffsetY,
    flickerAlpha,
    textAlpha: clamp01(textEntryAlpha * flickerAlpha),
    textScale: 1.045 - 0.045 * easeOutCubic(shutterT),
    textOffsetX: stutterOffsetX * 0.72,
    textOffsetY: bandOffsetYNorm * 28 + stutterOffsetY * 0.7,
    chromaticOffsetPx: isGlitchBurst ? 6.2 : 2.6,
    ghostDriftX: 0,
    sliceGlitchActive: isGlitchBurst && flickerAlpha > 0.1,
  };
}

export function evaluateDangerNoiseFrame(
  kind: DangerBannerCutinKind,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
): DangerNoiseFrameState {
  "worklet";
  const safeDuration = resolveSafeDuration(durationMs);
  const tMs = resolveClampedElapsed(elapsedMs, safeDuration);
  if (kind === "gray") {
    return evaluateDangerGrayFrame(tMs, safeDuration, reducedMotion);
  }
  return evaluateDangerBlackFrame(tMs, safeDuration, reducedMotion);
}
