import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";

export type ChanceCutinKind = "blue" | "green" | "yellow" | "red" | "rainbow";
export type DangerBannerCutinKind = "gray" | "black";
export type BannerCutinKind = ChanceCutinKind | DangerBannerCutinKind;
export type BannerCutinFamily = "chance_slash" | "danger_gray" | "danger_black" | "none";

export interface ChanceSlashTierSpec {
  readonly kind: ChanceCutinKind;
  readonly rank: 1 | 2 | 3 | 4 | 5;
  readonly bandHeightRatio: number;
  readonly minBandHeightPx: number;
  readonly maxBandHeightPx: number;
  readonly secondaryBandCount: 1 | 2 | 3;
  readonly speedLineCount: number;
  readonly sparkCount: number;
  readonly shakeAmplitudePx: number;
  readonly hasShockwaveRing: boolean;
  readonly hasFlashBurst: boolean;
  readonly bladeThicknessPx: number;
  readonly bladeGlowWidthPx: number;
  readonly isRainbow: boolean;
}

export interface ChanceSpeedLineSeed {
  readonly yNorm: number;
  readonly xOffset: number;
  readonly lengthNorm: number;
  readonly thicknessPx: number;
  readonly speedCycles: number;
  readonly alpha: number;
  readonly isBright: boolean;
}

export interface ChanceSparkSeed {
  readonly yNorm: number;
  readonly xOffset: number;
  readonly lengthPx: number;
  readonly thicknessPx: number;
  readonly speedCycles: number;
  readonly phaseRad: number;
  readonly useAltColor: boolean;
}

export interface ChanceSecondaryBandSeed {
  readonly side: -1 | 1;
  readonly gapRatio: number;
  readonly thicknessPx: number;
  readonly speedScale: number;
  readonly alpha: number;
}

export interface DangerFogCloudSeed {
  readonly xNorm: number;
  readonly yNorm: number;
  readonly rxNorm: number;
  readonly ryNorm: number;
  readonly driftX: number;
  readonly alpha: number;
}

export interface DangerNoiseBarSeed {
  readonly yNorm: number;
  readonly heightPx: number;
  readonly xStartNorm: number;
  readonly widthNorm: number;
  readonly threshold: number;
  readonly phaseStep: number;
  readonly isCrimson: boolean;
  readonly alpha: number;
}

export const CHANCE_CUTIN_KINDS: readonly ChanceCutinKind[] = [
  "blue",
  "green",
  "yellow",
  "red",
  "rainbow",
];

export const DANGER_BANNER_CUTIN_KINDS: readonly DangerBannerCutinKind[] = ["gray", "black"];

export const CHANCE_SLASH_TIMING = {
  angleDeg: -10,
  textAngleDeg: -2.8,
  entryDurationMs: 145,
  exitDurationMs: 155,
  bladeFlashPeakMs: 52,
  bladeFlashEndMs: 145,
  bandSlideStartMs: 28,
  impactAtMs: 118,
  shakeDurationMs: 230,
  shockwaveDurationMs: 270,
  flashBurstDurationMs: 140,
  textGhostDurationMs: 185,
} as const;

export const DANGER_NOISE_TIMING = {
  grayEntryMs: 240,
  grayExitMs: 180,
  blackoutEndMs: 75,
  blackShutterEndMs: 215,
  blackExitMs: 165,
  glitchStepMs: 42,
} as const;

export const CHANCE_SLASH_TIER_SPECS: Readonly<Record<ChanceCutinKind, ChanceSlashTierSpec>> = {
  blue: {
    kind: "blue",
    rank: 1,
    bandHeightRatio: 0.155,
    minBandHeightPx: 108,
    maxBandHeightPx: 138,
    secondaryBandCount: 1,
    speedLineCount: 10,
    sparkCount: 8,
    shakeAmplitudePx: 1.6,
    hasShockwaveRing: false,
    hasFlashBurst: false,
    bladeThicknessPx: 2.3,
    bladeGlowWidthPx: 15,
    isRainbow: false,
  },
  green: {
    kind: "green",
    rank: 2,
    bandHeightRatio: 0.165,
    minBandHeightPx: 116,
    maxBandHeightPx: 146,
    secondaryBandCount: 1,
    speedLineCount: 14,
    sparkCount: 12,
    shakeAmplitudePx: 2.8,
    hasShockwaveRing: false,
    hasFlashBurst: false,
    bladeThicknessPx: 2.7,
    bladeGlowWidthPx: 18,
    isRainbow: false,
  },
  yellow: {
    kind: "yellow",
    rank: 3,
    bandHeightRatio: 0.175,
    minBandHeightPx: 124,
    maxBandHeightPx: 155,
    secondaryBandCount: 2,
    speedLineCount: 18,
    sparkCount: 16,
    shakeAmplitudePx: 4.4,
    hasShockwaveRing: true,
    hasFlashBurst: false,
    bladeThicknessPx: 3.1,
    bladeGlowWidthPx: 22,
    isRainbow: false,
  },
  red: {
    kind: "red",
    rank: 4,
    bandHeightRatio: 0.185,
    minBandHeightPx: 132,
    maxBandHeightPx: 164,
    secondaryBandCount: 2,
    speedLineCount: 22,
    sparkCount: 20,
    shakeAmplitudePx: 6.4,
    hasShockwaveRing: true,
    hasFlashBurst: true,
    bladeThicknessPx: 3.6,
    bladeGlowWidthPx: 26,
    isRainbow: false,
  },
  rainbow: {
    kind: "rainbow",
    rank: 5,
    bandHeightRatio: 0.195,
    minBandHeightPx: 140,
    maxBandHeightPx: 172,
    secondaryBandCount: 3,
    speedLineCount: 26,
    sparkCount: 24,
    shakeAmplitudePx: 7.8,
    hasShockwaveRing: true,
    hasFlashBurst: true,
    bladeThicknessPx: 4.1,
    bladeGlowWidthPx: 30,
    isRainbow: true,
  },
};

export const CHANCE_SECONDARY_BAND_SEEDS: readonly ChanceSecondaryBandSeed[] = [
  { side: -1, gapRatio: 0.64, thicknessPx: 5.5, speedScale: 1.0, alpha: 0.78 },
  { side: 1, gapRatio: 0.68, thicknessPx: 4.5, speedScale: 1.24, alpha: 0.72 },
  { side: -1, gapRatio: 0.84, thicknessPx: 3.2, speedScale: 1.48, alpha: 0.66 },
];

export const CHANCE_SPEED_LINE_SEEDS: readonly ChanceSpeedLineSeed[] = [
  {
    yNorm: -0.42,
    xOffset: 0.05,
    lengthNorm: 0.34,
    thicknessPx: 1.5,
    speedCycles: 2.8,
    alpha: 0.65,
    isBright: true,
  },
  {
    yNorm: -0.35,
    xOffset: 0.48,
    lengthNorm: 0.26,
    thicknessPx: 1.1,
    speedCycles: 3.4,
    alpha: 0.45,
    isBright: false,
  },
  {
    yNorm: -0.28,
    xOffset: 0.22,
    lengthNorm: 0.42,
    thicknessPx: 2.1,
    speedCycles: 2.5,
    alpha: 0.74,
    isBright: true,
  },
  {
    yNorm: -0.19,
    xOffset: 0.74,
    lengthNorm: 0.3,
    thicknessPx: 1.3,
    speedCycles: 3.8,
    alpha: 0.52,
    isBright: false,
  },
  {
    yNorm: -0.11,
    xOffset: 0.14,
    lengthNorm: 0.24,
    thicknessPx: 1.0,
    speedCycles: 4.1,
    alpha: 0.4,
    isBright: false,
  },
  {
    yNorm: -0.04,
    xOffset: 0.59,
    lengthNorm: 0.46,
    thicknessPx: 1.8,
    speedCycles: 3.0,
    alpha: 0.58,
    isBright: true,
  },
  {
    yNorm: 0.06,
    xOffset: 0.31,
    lengthNorm: 0.28,
    thicknessPx: 1.2,
    speedCycles: 3.6,
    alpha: 0.46,
    isBright: false,
  },
  {
    yNorm: 0.14,
    xOffset: 0.82,
    lengthNorm: 0.38,
    thicknessPx: 1.9,
    speedCycles: 2.7,
    alpha: 0.68,
    isBright: true,
  },
  {
    yNorm: 0.24,
    xOffset: 0.09,
    lengthNorm: 0.32,
    thicknessPx: 1.4,
    speedCycles: 3.2,
    alpha: 0.54,
    isBright: false,
  },
  {
    yNorm: 0.33,
    xOffset: 0.64,
    lengthNorm: 0.4,
    thicknessPx: 2.0,
    speedCycles: 2.9,
    alpha: 0.72,
    isBright: true,
  },
  {
    yNorm: 0.41,
    xOffset: 0.38,
    lengthNorm: 0.25,
    thicknessPx: 1.2,
    speedCycles: 3.9,
    alpha: 0.5,
    isBright: false,
  },
  {
    yNorm: -0.39,
    xOffset: 0.87,
    lengthNorm: 0.35,
    thicknessPx: 1.6,
    speedCycles: 3.5,
    alpha: 0.62,
    isBright: true,
  },
  {
    yNorm: -0.23,
    xOffset: 0.52,
    lengthNorm: 0.22,
    thicknessPx: 1.1,
    speedCycles: 4.3,
    alpha: 0.44,
    isBright: false,
  },
  {
    yNorm: -0.07,
    xOffset: 0.91,
    lengthNorm: 0.36,
    thicknessPx: 1.7,
    speedCycles: 3.1,
    alpha: 0.56,
    isBright: true,
  },
  {
    yNorm: 0.09,
    xOffset: 0.45,
    lengthNorm: 0.44,
    thicknessPx: 2.2,
    speedCycles: 2.6,
    alpha: 0.76,
    isBright: true,
  },
  {
    yNorm: 0.19,
    xOffset: 0.17,
    lengthNorm: 0.27,
    thicknessPx: 1.2,
    speedCycles: 3.7,
    alpha: 0.48,
    isBright: false,
  },
  {
    yNorm: 0.29,
    xOffset: 0.73,
    lengthNorm: 0.31,
    thicknessPx: 1.5,
    speedCycles: 3.3,
    alpha: 0.6,
    isBright: true,
  },
  {
    yNorm: 0.38,
    xOffset: 0.03,
    lengthNorm: 0.45,
    thicknessPx: 2.0,
    speedCycles: 2.8,
    alpha: 0.7,
    isBright: true,
  },
  {
    yNorm: -0.45,
    xOffset: 0.34,
    lengthNorm: 0.38,
    thicknessPx: 1.8,
    speedCycles: 3.2,
    alpha: 0.66,
    isBright: true,
  },
  {
    yNorm: -0.31,
    xOffset: 0.68,
    lengthNorm: 0.29,
    thicknessPx: 1.3,
    speedCycles: 4.0,
    alpha: 0.5,
    isBright: false,
  },
  {
    yNorm: -0.15,
    xOffset: 0.26,
    lengthNorm: 0.41,
    thicknessPx: 1.9,
    speedCycles: 2.9,
    alpha: 0.64,
    isBright: true,
  },
  {
    yNorm: 0.01,
    xOffset: 0.79,
    lengthNorm: 0.23,
    thicknessPx: 1.1,
    speedCycles: 4.4,
    alpha: 0.42,
    isBright: false,
  },
  {
    yNorm: 0.11,
    xOffset: 0.61,
    lengthNorm: 0.37,
    thicknessPx: 1.7,
    speedCycles: 3.4,
    alpha: 0.62,
    isBright: true,
  },
  {
    yNorm: 0.22,
    xOffset: 0.42,
    lengthNorm: 0.33,
    thicknessPx: 1.4,
    speedCycles: 3.8,
    alpha: 0.52,
    isBright: false,
  },
  {
    yNorm: 0.35,
    xOffset: 0.89,
    lengthNorm: 0.43,
    thicknessPx: 2.1,
    speedCycles: 2.7,
    alpha: 0.74,
    isBright: true,
  },
  {
    yNorm: 0.44,
    xOffset: 0.21,
    lengthNorm: 0.3,
    thicknessPx: 1.5,
    speedCycles: 3.5,
    alpha: 0.6,
    isBright: true,
  },
];

export const CHANCE_SPARK_SEEDS: readonly ChanceSparkSeed[] = [
  {
    yNorm: -0.46,
    xOffset: 0.08,
    lengthPx: 18,
    thicknessPx: 2.0,
    speedCycles: 2.2,
    phaseRad: 0.3,
    useAltColor: false,
  },
  {
    yNorm: -0.34,
    xOffset: 0.37,
    lengthPx: 13,
    thicknessPx: 1.6,
    speedCycles: 2.9,
    phaseRad: 1.2,
    useAltColor: true,
  },
  {
    yNorm: -0.22,
    xOffset: 0.69,
    lengthPx: 22,
    thicknessPx: 2.2,
    speedCycles: 1.9,
    phaseRad: 2.1,
    useAltColor: false,
  },
  {
    yNorm: -0.1,
    xOffset: 0.19,
    lengthPx: 11,
    thicknessPx: 1.4,
    speedCycles: 3.2,
    phaseRad: 3.0,
    useAltColor: true,
  },
  {
    yNorm: 0.04,
    xOffset: 0.54,
    lengthPx: 16,
    thicknessPx: 1.8,
    speedCycles: 2.5,
    phaseRad: 3.8,
    useAltColor: false,
  },
  {
    yNorm: 0.18,
    xOffset: 0.86,
    lengthPx: 20,
    thicknessPx: 2.1,
    speedCycles: 2.1,
    phaseRad: 4.6,
    useAltColor: true,
  },
  {
    yNorm: 0.31,
    xOffset: 0.29,
    lengthPx: 14,
    thicknessPx: 1.7,
    speedCycles: 2.8,
    phaseRad: 5.4,
    useAltColor: false,
  },
  {
    yNorm: 0.43,
    xOffset: 0.63,
    lengthPx: 19,
    thicknessPx: 2.0,
    speedCycles: 2.4,
    phaseRad: 0.8,
    useAltColor: true,
  },
  {
    yNorm: -0.4,
    xOffset: 0.78,
    lengthPx: 15,
    thicknessPx: 1.8,
    speedCycles: 3.1,
    phaseRad: 1.6,
    useAltColor: false,
  },
  {
    yNorm: -0.26,
    xOffset: 0.12,
    lengthPx: 24,
    thicknessPx: 2.4,
    speedCycles: 2.0,
    phaseRad: 2.5,
    useAltColor: true,
  },
  {
    yNorm: -0.14,
    xOffset: 0.46,
    lengthPx: 12,
    thicknessPx: 1.5,
    speedCycles: 3.4,
    phaseRad: 3.3,
    useAltColor: false,
  },
  {
    yNorm: 0.08,
    xOffset: 0.92,
    lengthPx: 17,
    thicknessPx: 1.9,
    speedCycles: 2.6,
    phaseRad: 4.2,
    useAltColor: true,
  },
  {
    yNorm: 0.23,
    xOffset: 0.04,
    lengthPx: 21,
    thicknessPx: 2.2,
    speedCycles: 2.3,
    phaseRad: 5.0,
    useAltColor: false,
  },
  {
    yNorm: 0.37,
    xOffset: 0.41,
    lengthPx: 14,
    thicknessPx: 1.6,
    speedCycles: 3.0,
    phaseRad: 5.8,
    useAltColor: true,
  },
  {
    yNorm: -0.48,
    xOffset: 0.58,
    lengthPx: 23,
    thicknessPx: 2.3,
    speedCycles: 2.2,
    phaseRad: 0.5,
    useAltColor: false,
  },
  {
    yNorm: -0.18,
    xOffset: 0.81,
    lengthPx: 16,
    thicknessPx: 1.8,
    speedCycles: 2.7,
    phaseRad: 1.9,
    useAltColor: true,
  },
  {
    yNorm: 0.0,
    xOffset: 0.24,
    lengthPx: 13,
    thicknessPx: 1.5,
    speedCycles: 3.3,
    phaseRad: 2.8,
    useAltColor: false,
  },
  {
    yNorm: 0.14,
    xOffset: 0.66,
    lengthPx: 20,
    thicknessPx: 2.0,
    speedCycles: 2.1,
    phaseRad: 3.6,
    useAltColor: true,
  },
  {
    yNorm: 0.28,
    xOffset: 0.89,
    lengthPx: 18,
    thicknessPx: 1.9,
    speedCycles: 2.5,
    phaseRad: 4.4,
    useAltColor: false,
  },
  {
    yNorm: 0.46,
    xOffset: 0.15,
    lengthPx: 25,
    thicknessPx: 2.5,
    speedCycles: 1.8,
    phaseRad: 5.2,
    useAltColor: true,
  },
  {
    yNorm: -0.32,
    xOffset: 0.51,
    lengthPx: 15,
    thicknessPx: 1.7,
    speedCycles: 3.0,
    phaseRad: 0.9,
    useAltColor: false,
  },
  {
    yNorm: -0.05,
    xOffset: 0.72,
    lengthPx: 19,
    thicknessPx: 2.1,
    speedCycles: 2.4,
    phaseRad: 2.2,
    useAltColor: true,
  },
  {
    yNorm: 0.19,
    xOffset: 0.34,
    lengthPx: 14,
    thicknessPx: 1.6,
    speedCycles: 2.9,
    phaseRad: 3.9,
    useAltColor: false,
  },
  {
    yNorm: 0.39,
    xOffset: 0.76,
    lengthPx: 22,
    thicknessPx: 2.2,
    speedCycles: 2.0,
    phaseRad: 4.9,
    useAltColor: true,
  },
];

export const DANGER_FOG_CLOUD_SEEDS: readonly DangerFogCloudSeed[] = [
  { xNorm: 0.16, yNorm: -0.18, rxNorm: 0.38, ryNorm: 0.48, driftX: 0.045, alpha: 0.24 },
  { xNorm: 0.48, yNorm: 0.08, rxNorm: 0.46, ryNorm: 0.56, driftX: -0.035, alpha: 0.28 },
  { xNorm: 0.82, yNorm: -0.08, rxNorm: 0.42, ryNorm: 0.52, driftX: 0.03, alpha: 0.22 },
  { xNorm: 0.32, yNorm: 0.26, rxNorm: 0.36, ryNorm: 0.42, driftX: -0.04, alpha: 0.18 },
  { xNorm: 0.68, yNorm: 0.22, rxNorm: 0.4, ryNorm: 0.44, driftX: 0.038, alpha: 0.2 },
];

export const DANGER_GRAY_NOISE_BARS: readonly DangerNoiseBarSeed[] = [
  {
    yNorm: 0.29,
    heightPx: 1.5,
    xStartNorm: 0.06,
    widthNorm: 0.44,
    threshold: 0.22,
    phaseStep: 1,
    isCrimson: false,
    alpha: 0.18,
  },
  {
    yNorm: 0.41,
    heightPx: 2.0,
    xStartNorm: 0.52,
    widthNorm: 0.38,
    threshold: 0.36,
    phaseStep: 3,
    isCrimson: false,
    alpha: 0.16,
  },
  {
    yNorm: 0.52,
    heightPx: 1.4,
    xStartNorm: 0.14,
    widthNorm: 0.62,
    threshold: 0.18,
    phaseStep: 5,
    isCrimson: false,
    alpha: 0.15,
  },
  {
    yNorm: 0.59,
    heightPx: 2.2,
    xStartNorm: 0.3,
    widthNorm: 0.5,
    threshold: 0.42,
    phaseStep: 2,
    isCrimson: false,
    alpha: 0.2,
  },
  {
    yNorm: 0.68,
    heightPx: 1.5,
    xStartNorm: 0.08,
    widthNorm: 0.36,
    threshold: 0.28,
    phaseStep: 4,
    isCrimson: false,
    alpha: 0.14,
  },
];

export const DANGER_BLACK_NOISE_BARS: readonly DangerNoiseBarSeed[] = [
  {
    yNorm: 0.14,
    heightPx: 2.5,
    xStartNorm: 0.0,
    widthNorm: 0.58,
    threshold: 0.26,
    phaseStep: 1,
    isCrimson: false,
    alpha: 0.42,
  },
  {
    yNorm: 0.23,
    heightPx: 4.0,
    xStartNorm: 0.32,
    widthNorm: 0.68,
    threshold: 0.34,
    phaseStep: 2,
    isCrimson: true,
    alpha: 0.56,
  },
  {
    yNorm: 0.34,
    heightPx: 2.0,
    xStartNorm: 0.08,
    widthNorm: 0.84,
    threshold: 0.18,
    phaseStep: 3,
    isCrimson: false,
    alpha: 0.38,
  },
  {
    yNorm: 0.42,
    heightPx: 5.5,
    xStartNorm: 0.0,
    widthNorm: 0.72,
    threshold: 0.38,
    phaseStep: 4,
    isCrimson: true,
    alpha: 0.62,
  },
  {
    yNorm: 0.47,
    heightPx: 3.0,
    xStartNorm: 0.24,
    widthNorm: 0.76,
    threshold: 0.22,
    phaseStep: 5,
    isCrimson: false,
    alpha: 0.5,
  },
  {
    yNorm: 0.51,
    heightPx: 6.0,
    xStartNorm: 0.1,
    widthNorm: 0.88,
    threshold: 0.44,
    phaseStep: 6,
    isCrimson: true,
    alpha: 0.58,
  },
  {
    yNorm: 0.56,
    heightPx: 2.5,
    xStartNorm: 0.0,
    widthNorm: 0.64,
    threshold: 0.2,
    phaseStep: 7,
    isCrimson: false,
    alpha: 0.46,
  },
  {
    yNorm: 0.62,
    heightPx: 4.5,
    xStartNorm: 0.28,
    widthNorm: 0.72,
    threshold: 0.36,
    phaseStep: 8,
    isCrimson: true,
    alpha: 0.54,
  },
  {
    yNorm: 0.73,
    heightPx: 3.0,
    xStartNorm: 0.12,
    widthNorm: 0.56,
    threshold: 0.3,
    phaseStep: 9,
    isCrimson: false,
    alpha: 0.36,
  },
  {
    yNorm: 0.84,
    heightPx: 4.0,
    xStartNorm: 0.36,
    widthNorm: 0.64,
    threshold: 0.4,
    phaseStep: 10,
    isCrimson: true,
    alpha: 0.48,
  },
];

export const BLACK_STUTTER_PATTERN: readonly (readonly [number, number])[] = [
  [0, 0],
  [0, 0],
  [-8, 1.5],
  [0, 0],
  [10, -2],
  [-4, 1],
  [0, 0],
  [0, 0],
  [7, 2],
  [-11, -1.5],
  [0, 0],
  [5, 0],
  [0, 0],
  [-6, 2.5],
  [0, 0],
  [9, -1],
];

export const BLACK_EXIT_FLICKER_STEPS: readonly number[] = [
  1, 0.18, 0.92, 0.08, 0.78, 0.22, 0.62, 0.0, 0.42, 0.0,
];

export function isChanceCutinKind(kind: CutinKind): kind is ChanceCutinKind {
  "worklet";
  return (
    kind === "blue" || kind === "green" || kind === "yellow" || kind === "red" || kind === "rainbow"
  );
}

export function isDangerBannerCutinKind(kind: CutinKind): kind is DangerBannerCutinKind {
  "worklet";
  return kind === "gray" || kind === "black";
}
