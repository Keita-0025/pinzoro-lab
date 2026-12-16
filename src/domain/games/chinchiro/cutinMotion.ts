import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import {
  type BannerCutinFamily,
  CHANCE_SLASH_TIER_SPECS,
  CHANCE_SLASH_TIMING,
  type ChanceCutinKind,
  type ChanceSlashTierSpec,
  isChanceCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";

type ChanceSlashPhase = "entry" | "sustain" | "exit";

export interface ChanceSlashFrameState {
  readonly phase: ChanceSlashPhase;
  readonly angleDeg: number;
  readonly textAngleDeg: number;
  readonly vignetteAlpha: number;
  readonly bandSlideNorm: number;
  readonly bandScaleY: number;
  readonly bandAlpha: number;
  readonly bladeFlashProgress: number;
  readonly bladeFlashAlpha: number;
  readonly edgeBladeAlpha: number;
  readonly exitConvergenceAlpha: number;
  readonly secondarySlideNorm: number;
  readonly shakeX: number;
  readonly shakeY: number;
  readonly shockwaveProgress: number;
  readonly shockwaveAlpha: number;
  readonly flashBurstAlpha: number;
  readonly shimmerProgress: number;
  readonly streamPhase: number;
  readonly textTranslateXNorm: number;
  readonly textTranslateYNorm: number;
  readonly textScale: number;
  readonly textAlpha: number;
  readonly textGhostAlpha: number;
  readonly textGhostOffsetX: number;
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

function easeOutExpo(t: number): number {
  "worklet";
  const c = clamp01(t);
  if (c >= 1) return 1;
  return 1 - 2 ** (-10 * c);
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

function resolveChancePhase(tMs: number, exitStartMs: number): ChanceSlashPhase {
  "worklet";
  if (tMs < CHANCE_SLASH_TIMING.entryDurationMs) return "entry";
  if (tMs >= exitStartMs) return "exit";
  return "sustain";
}

function createReducedChanceFrame(
  phase: ChanceSlashPhase,
  endFade: number,
  angleDeg: number,
  textAngleDeg: number,
): ChanceSlashFrameState {
  "worklet";

  return {
    phase,
    angleDeg,
    textAngleDeg,
    vignetteAlpha: endFade,
    bandSlideNorm: 0,
    bandScaleY: 1,
    bandAlpha: endFade,
    bladeFlashProgress: 1,
    bladeFlashAlpha: 0,
    edgeBladeAlpha: 0.88 * endFade,
    exitConvergenceAlpha: 0,
    secondarySlideNorm: 0.5,
    shakeX: 0,
    shakeY: 0,
    shockwaveProgress: 0,
    shockwaveAlpha: 0,
    flashBurstAlpha: 0,
    shimmerProgress: 0.46,
    streamPhase: 0.35,
    textTranslateXNorm: 0,
    textTranslateYNorm: 0,
    textScale: 1,
    textAlpha: endFade,
    textGhostAlpha: 0,
    textGhostOffsetX: 0,
  };
}

function evaluateChanceBandEnvelope(tMs: number, exitT: number, directionSign: number) {
  "worklet";
  const entrySpan = Math.max(
    1,
    CHANCE_SLASH_TIMING.entryDurationMs - CHANCE_SLASH_TIMING.bandSlideStartMs,
  );
  const slideT = clamp01((tMs - CHANCE_SLASH_TIMING.bandSlideStartMs) / entrySpan);

  if (tMs < CHANCE_SLASH_TIMING.entryDurationMs) {
    const slideEase = easeOutExpo(slideT);
    return {
      bandSlideNorm: -1.12 * (1 - slideEase) * directionSign,
      bandScaleY: 0.06 + 0.94 * easeOutCubic(slideT) + Math.sin(slideT * Math.PI) * 0.08,
      bandAlpha: clamp01(slideT * 2.4),
      exitConvergenceAlpha: 0,
    };
  }
  if (exitT > 0) {
    const exitEase = easeInCubic(exitT);
    return {
      bandSlideNorm: 1.18 * exitEase * directionSign,
      bandScaleY: Math.max(0.03, 1 - 0.96 * easeOutCubic(Math.min(1, exitT * 1.12))),
      bandAlpha: clamp01(1 - easeInCubic(Math.max(0, (exitT - 0.52) / 0.48))),
      exitConvergenceAlpha: Math.sin(clamp01((exitT - 0.12) / 0.88) * Math.PI) * 0.96,
    };
  }
  return {
    bandSlideNorm: 0,
    bandScaleY: 1,
    bandAlpha: 1,
    exitConvergenceAlpha: 0,
  };
}

function evaluateBladeFlashAlpha(tMs: number): number {
  "worklet";
  if (tMs > CHANCE_SLASH_TIMING.bladeFlashEndMs) return 0;
  if (tMs <= CHANCE_SLASH_TIMING.bladeFlashPeakMs) {
    return easeOutCubic(tMs / CHANCE_SLASH_TIMING.bladeFlashPeakMs);
  }
  const decaySpan = Math.max(
    1,
    CHANCE_SLASH_TIMING.bladeFlashEndMs - CHANCE_SLASH_TIMING.bladeFlashPeakMs,
  );
  return 1 - easeOutCubic((tMs - CHANCE_SLASH_TIMING.bladeFlashPeakMs) / decaySpan);
}

function evaluateChanceImpactEffects(impactElapsed: number, tier: ChanceSlashTierSpec) {
  "worklet";
  let shakeX = 0;
  let shakeY = 0;
  if (impactElapsed >= 0 && impactElapsed <= CHANCE_SLASH_TIMING.shakeDurationMs) {
    const st = impactElapsed / CHANCE_SLASH_TIMING.shakeDurationMs;
    const decay = Math.exp(-5.4 * st);
    shakeX = Math.sin(st * Math.PI * 6.5) * decay * tier.shakeAmplitudePx;
    shakeY = Math.cos(st * Math.PI * 5.0) * decay * tier.shakeAmplitudePx * 0.62;
  }

  let shockwaveProgress = 0;
  let shockwaveAlpha = 0;
  if (
    tier.hasShockwaveRing &&
    impactElapsed >= 0 &&
    impactElapsed <= CHANCE_SLASH_TIMING.shockwaveDurationMs
  ) {
    const wt = impactElapsed / CHANCE_SLASH_TIMING.shockwaveDurationMs;
    shockwaveProgress = easeOutCubic(wt);
    shockwaveAlpha = (1 - wt) * (1 - wt) * (tier.rank >= 5 ? 0.92 : 0.78);
  }

  let flashBurstAlpha = 0;
  if (
    tier.hasFlashBurst &&
    impactElapsed >= 0 &&
    impactElapsed <= CHANCE_SLASH_TIMING.flashBurstDurationMs
  ) {
    const ft = impactElapsed / CHANCE_SLASH_TIMING.flashBurstDurationMs;
    flashBurstAlpha = (1 - easeOutCubic(ft)) * (tier.rank >= 5 ? 0.56 : 0.44);
  }

  return { shakeX, shakeY, shockwaveProgress, shockwaveAlpha, flashBurstAlpha };
}

function evaluateChanceTextMotion(
  tMs: number,
  exitT: number,
  impactElapsed: number,
  rank: number,
  directionSign: number,
  angleDeg: number,
) {
  "worklet";
  let textTranslateXNorm = 0;
  let textTranslateYNorm = 0;
  let textScale = 1;
  let textAlpha = 1;

  if (tMs < CHANCE_SLASH_TIMING.entryDurationMs) {
    const textT = clamp01((tMs - 24) / Math.max(1, CHANCE_SLASH_TIMING.entryDurationMs - 24));
    const overshoot = Math.sin(textT * Math.PI) * -0.042;
    textTranslateXNorm = (0.54 * (1 - easeOutExpo(textT)) + overshoot) * directionSign;
    textTranslateYNorm = textTranslateXNorm * Math.tan((angleDeg * Math.PI) / 180);
    textScale = 1.14 - 0.14 * easeOutCubic(textT) + Math.sin(textT * Math.PI) * 0.04;
    textAlpha = clamp01(textT * 2.6);
  } else if (exitT > 0) {
    const exitEase = easeInCubic(exitT);
    textTranslateXNorm = 0.62 * exitEase * directionSign;
    textTranslateYNorm = textTranslateXNorm * Math.tan((angleDeg * Math.PI) / 180);
    textScale = 1 - 0.1 * exitEase;
    textAlpha = clamp01(1 - exitT * 1.25);
  }

  let textGhostAlpha = 0;
  let textGhostOffsetX = 0;
  if (impactElapsed >= 0 && impactElapsed <= CHANCE_SLASH_TIMING.textGhostDurationMs) {
    const gt = impactElapsed / CHANCE_SLASH_TIMING.textGhostDurationMs;
    textGhostAlpha = (1 - easeOutCubic(gt)) * (0.42 + rank * 0.06);
    textGhostOffsetX = (-6 - easeOutCubic(gt) * (10 + rank * 2)) * directionSign;
  }

  return {
    textTranslateXNorm,
    textTranslateYNorm,
    textScale,
    textAlpha,
    textGhostAlpha,
    textGhostOffsetX,
  };
}

export function resolveBannerCutinFamily(kind: CutinKind): BannerCutinFamily {
  "worklet";
  if (isChanceCutinKind(kind)) return "chance_slash";
  if (kind === "gray") return "danger_gray";
  if (kind === "black") return "danger_black";
  return "none";
}

export function resolveChanceBandHeight(kind: ChanceCutinKind, stageHeight: number): number {
  "worklet";
  const tier = CHANCE_SLASH_TIER_SPECS[kind];
  const raw = stageHeight * tier.bandHeightRatio;
  return Math.min(tier.maxBandHeightPx, Math.max(tier.minBandHeightPx, raw));
}

export function resolveSecondaryBandStartX(
  diagW: number,
  segLen: number,
  slideNorm: number,
  speedScale: number,
  reducedMotion: boolean,
): number {
  "worklet";
  const rawTravel = reducedMotion ? 0.45 : (0.12 + slideNorm * speedScale * 1.35) % 1;
  const travel = rawTravel < 0 ? rawTravel + 1 : rawTravel;
  return diagW * 0.55 - travel * (diagW + segLen);
}

export function evaluateStackedChanceSlashFrame(
  kind: ChanceCutinKind,
  localElapsedMs: number,
  exitProgress: number,
  angleDeg: number,
  textAngleDeg: number,
  enterFromSign: 1 | -1,
  reducedMotion: boolean,
): ChanceSlashFrameState {
  "worklet";
  const tMs = Number.isFinite(localElapsedMs) ? Math.max(0, localElapsedMs) : 0;
  const exitT = Number.isFinite(exitProgress) ? clamp01(exitProgress) : 0;
  const tier = CHANCE_SLASH_TIER_SPECS[kind];
  const phase = exitT > 0 ? "exit" : resolveChancePhase(tMs, Number.POSITIVE_INFINITY);
  if (reducedMotion) return createReducedChanceFrame(phase, 1 - exitT, angleDeg, textAngleDeg);
  const band = evaluateChanceBandEnvelope(tMs, exitT, enterFromSign);
  const bladeFlashProgress = clamp01(tMs / CHANCE_SLASH_TIMING.bladeFlashEndMs);
  const bladeFlashAlpha = evaluateBladeFlashAlpha(tMs);
  const edgeBladeAlpha = clamp01(
    Math.max(bladeFlashAlpha * 0.95, band.bandAlpha * 0.92, band.exitConvergenceAlpha),
  );
  const vignetteIn = easeOutCubic(tMs / 95);
  const vignetteOut = exitT > 0 ? 1 - easeInCubic(exitT) : 1;
  const impactElapsed = tMs - CHANCE_SLASH_TIMING.impactAtMs;
  const impact = evaluateChanceImpactEffects(impactElapsed, tier);
  const text = evaluateChanceTextMotion(
    tMs,
    exitT,
    impactElapsed,
    tier.rank,
    enterFromSign,
    angleDeg,
  );
  const sustainSpan = 860;
  const shimmerProgress = clamp01((tMs - CHANCE_SLASH_TIMING.entryDurationMs * 0.6) / sustainSpan);
  const streamPhase = tMs / 1180;

  return {
    phase,
    angleDeg,
    textAngleDeg,
    vignetteAlpha: clamp01(vignetteIn * vignetteOut),
    bandSlideNorm: band.bandSlideNorm,
    bandScaleY: band.bandScaleY,
    bandAlpha: band.bandAlpha,
    bladeFlashProgress,
    bladeFlashAlpha,
    edgeBladeAlpha,
    exitConvergenceAlpha: band.exitConvergenceAlpha,
    secondarySlideNorm: streamPhase,
    shakeX: impact.shakeX,
    shakeY: impact.shakeY,
    shockwaveProgress: impact.shockwaveProgress,
    shockwaveAlpha: impact.shockwaveAlpha,
    flashBurstAlpha: impact.flashBurstAlpha,
    shimmerProgress,
    streamPhase,
    textTranslateXNorm: text.textTranslateXNorm,
    textTranslateYNorm: text.textTranslateYNorm,
    textScale: text.textScale,
    textAlpha: text.textAlpha,
    textGhostAlpha: text.textGhostAlpha,
    textGhostOffsetX: text.textGhostOffsetX,
  };
}

export function evaluateChanceSlashFrame(
  kind: ChanceCutinKind,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  placement?: CutinBandPlacement | null,
): ChanceSlashFrameState {
  "worklet";
  const safeDuration = resolveSafeDuration(durationMs);
  const tMs = resolveClampedElapsed(elapsedMs, safeDuration);
  const angleDeg = placement?.angleDeg ?? CHANCE_SLASH_TIMING.angleDeg;
  const textAngleDeg = placement?.angleDeg ?? CHANCE_SLASH_TIMING.textAngleDeg;
  const exitStartMs = Math.max(
    CHANCE_SLASH_TIMING.entryDurationMs,
    safeDuration - CHANCE_SLASH_TIMING.exitDurationMs,
  );
  const phase = resolveChancePhase(tMs, exitStartMs);

  if (reducedMotion) {
    return createReducedChanceFrame(
      phase,
      clamp01((safeDuration - tMs) / 120),
      angleDeg,
      textAngleDeg,
    );
  }

  const exitWindowMs = Math.max(1, safeDuration - exitStartMs);
  const exitT = tMs >= exitStartMs ? clamp01((tMs - exitStartMs) / exitWindowMs) : 0;
  return evaluateStackedChanceSlashFrame(
    kind,
    tMs,
    exitT,
    angleDeg,
    textAngleDeg,
    placement?.enterFrom === "right" ? -1 : 1,
    false,
  );
}

export function evaluateShutterOffset(elapsedMs: number, reducedMotion: boolean) {
  "worklet";
  if (reducedMotion) return 0;
  const t = clamp01(elapsedMs / 220);
  return -1 + easeInCubic(t);
}
