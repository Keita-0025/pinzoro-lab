export const START_SCREEN_BG_HEX = "#070305";

export const START_SCREEN_TIMINGS_MS = {
  teaseDuration: 680,
  jiggleDuration: 540,
  zoomOutDuration: 520,
  reducedMotionExit: 280,
  homeRevealLeadRatio: 0.22,
} as const;

export const HIP_HITBOX_NORMALIZED = {
  centerX: 0.52,
  centerY: 0.56,
  radiusX: 0.42,
  radiusY: 0.36,
} as const;

export const HIP_SHADER_TUNING = {
  idleAmbientBase: 0.14,
  idleBreathAmplitude: 0.085,
  idleBreathSpeedRadPerSec: 1.7,
  idleSpotRadiusNorm: 0.31,
  idleSpotDriftX: 0.048,
  idleSpotDriftY: 0.026,
  teaseLightBoost: 0.28,
  jiggleWaveDamping: 3.1,
  jiggleMaxAmplitude: 0.068,
  jiggleScaleKick: 0.072,
  zoomTargetScale: 1.56,
  homeInitialScale: 0.94,
} as const;

export interface StartDustParticleSpec {
  readonly xNorm: number;
  readonly yOffsetNorm: number;
  readonly radiusPx: number;
  readonly speedPerSec: number;
  readonly phaseRad: number;
  readonly driftX: number;
}

export const START_DUST_PARTICLES: readonly StartDustParticleSpec[] = [
  { xNorm: 0.14, yOffsetNorm: 0.08, radiusPx: 1.4, speedPerSec: 0.024, phaseRad: 0.4, driftX: 6 },
  { xNorm: 0.86, yOffsetNorm: 0.14, radiusPx: 1.8, speedPerSec: 0.019, phaseRad: 1.3, driftX: 8 },
  { xNorm: 0.26, yOffsetNorm: 0.27, radiusPx: 1.1, speedPerSec: 0.028, phaseRad: 2.1, driftX: 5 },
  { xNorm: 0.74, yOffsetNorm: 0.31, radiusPx: 1.6, speedPerSec: 0.022, phaseRad: 3.0, driftX: 7 },
  { xNorm: 0.18, yOffsetNorm: 0.44, radiusPx: 2.0, speedPerSec: 0.017, phaseRad: 3.9, driftX: 9 },
  { xNorm: 0.82, yOffsetNorm: 0.49, radiusPx: 1.2, speedPerSec: 0.031, phaseRad: 4.7, driftX: 6 },
  { xNorm: 0.35, yOffsetNorm: 0.56, radiusPx: 1.5, speedPerSec: 0.021, phaseRad: 5.4, driftX: 5 },
  { xNorm: 0.67, yOffsetNorm: 0.62, radiusPx: 1.9, speedPerSec: 0.018, phaseRad: 0.9, driftX: 8 },
  { xNorm: 0.11, yOffsetNorm: 0.71, radiusPx: 1.3, speedPerSec: 0.026, phaseRad: 1.8, driftX: 7 },
  { xNorm: 0.89, yOffsetNorm: 0.76, radiusPx: 1.7, speedPerSec: 0.02, phaseRad: 2.6, driftX: 6 },
  { xNorm: 0.43, yOffsetNorm: 0.83, radiusPx: 1.2, speedPerSec: 0.029, phaseRad: 3.5, driftX: 5 },
  { xNorm: 0.59, yOffsetNorm: 0.89, radiusPx: 2.1, speedPerSec: 0.016, phaseRad: 4.3, driftX: 9 },
  { xNorm: 0.23, yOffsetNorm: 0.94, radiusPx: 1.4, speedPerSec: 0.025, phaseRad: 5.1, driftX: 7 },
  { xNorm: 0.77, yOffsetNorm: 0.21, radiusPx: 1.1, speedPerSec: 0.032, phaseRad: 0.2, driftX: 6 },
  { xNorm: 0.48, yOffsetNorm: 0.37, radiusPx: 1.5, speedPerSec: 0.023, phaseRad: 1.6, driftX: 5 },
  { xNorm: 0.31, yOffsetNorm: 0.68, radiusPx: 1.8, speedPerSec: 0.019, phaseRad: 2.9, driftX: 8 },
] as const;
