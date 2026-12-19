export const TURN_BANNER_GLOW_BLEED = 18;
export const TURN_BANNER_PARENT_BAR_HEIGHT = 6.5;
export const TURN_BANNER_PARENT_SPECULAR_HEIGHT = 1;
export const TURN_BANNER_PARENT_GROOVE_HEIGHT = 1.5;
export const TURN_BANNER_PARENT_HAIRLINE_INSET = 3;
export const TURN_BANNER_PARENT_HAIRLINE_HEIGHT = 1;
export const TURN_BANNER_CHILD_BAR_HEIGHT = 2.8;
export const TURN_BANNER_CHILD_HAIRLINE_INSET = 1.5;
export const TURN_BANNER_CHILD_HAIRLINE_HEIGHT = 0.9;

export const TURN_BANNER_SHIMMER_CYCLE_MS = 1500;
export const TURN_BANNER_SHIMMER_PAUSE_MS = 1100;
export const TURN_BANNER_SHIMMER_REDUCED_PROGRESS = 0.36;
export const TURN_BANNER_SHIMMER_SKEW_X = -0.404;

export const TURN_BANNER_PARENT_GLOW_RGBA = "rgba(246, 211, 149, 0.52)";
export const TURN_BANNER_PARENT_GLOW_ZERO_RGBA = "rgba(246, 211, 149, 0)";
export const TURN_BANNER_CHILD_GLOW_ALPHA = 0.38;
export const TURN_BANNER_PARENT_SPECULAR_COLOR = "#FFF9DE";

export interface TurnBannerSparkleSpec {
  readonly id: string;
  readonly xNorm: number;
  readonly yNorm: number;
  readonly radiusPx: number;
  readonly phaseRad: number;
  readonly baseOpacity: number;
}

export interface TurnBannerDustSpec {
  readonly id: string;
  readonly xNorm: number;
  readonly yNorm: number;
  readonly radiusPx: number;
  readonly opacity: number;
}

export const TURN_BANNER_SPARKLES: readonly TurnBannerSparkleSpec[] = [
  { id: "star-l1", xNorm: 0.08, yNorm: 0.28, radiusPx: 7.5, phaseRad: 0.2, baseOpacity: 0.88 },
  { id: "star-l2", xNorm: 0.16, yNorm: 0.72, radiusPx: 5.5, phaseRad: 1.5, baseOpacity: 0.72 },
  { id: "star-l3", xNorm: 0.22, yNorm: 0.24, radiusPx: 4.5, phaseRad: 2.8, baseOpacity: 0.64 },
  { id: "star-l4", xNorm: 0.11, yNorm: 0.56, radiusPx: 4.0, phaseRad: 4.1, baseOpacity: 0.58 },
  { id: "star-r1", xNorm: 0.92, yNorm: 0.32, radiusPx: 7.5, phaseRad: 0.9, baseOpacity: 0.88 },
  { id: "star-r2", xNorm: 0.84, yNorm: 0.74, radiusPx: 5.5, phaseRad: 2.2, baseOpacity: 0.72 },
  { id: "star-r3", xNorm: 0.78, yNorm: 0.22, radiusPx: 4.5, phaseRad: 3.5, baseOpacity: 0.64 },
  { id: "star-r4", xNorm: 0.88, yNorm: 0.58, radiusPx: 4.0, phaseRad: 4.9, baseOpacity: 0.58 },
];

export const TURN_BANNER_DUST_DOTS: readonly TurnBannerDustSpec[] = [
  { id: "dust-01", xNorm: 0.05, yNorm: 0.42, radiusPx: 1.4, opacity: 0.52 },
  { id: "dust-02", xNorm: 0.12, yNorm: 0.18, radiusPx: 1.1, opacity: 0.44 },
  { id: "dust-03", xNorm: 0.14, yNorm: 0.82, radiusPx: 1.6, opacity: 0.48 },
  { id: "dust-04", xNorm: 0.19, yNorm: 0.46, radiusPx: 1.0, opacity: 0.38 },
  { id: "dust-05", xNorm: 0.24, yNorm: 0.78, radiusPx: 1.5, opacity: 0.42 },
  { id: "dust-06", xNorm: 0.31, yNorm: 0.16, radiusPx: 1.1, opacity: 0.36 },
  { id: "dust-07", xNorm: 0.38, yNorm: 0.86, radiusPx: 1.2, opacity: 0.34 },
  { id: "dust-08", xNorm: 0.48, yNorm: 0.14, radiusPx: 0.9, opacity: 0.32 },
  { id: "dust-09", xNorm: 0.56, yNorm: 0.87, radiusPx: 1.0, opacity: 0.32 },
  { id: "dust-10", xNorm: 0.66, yNorm: 0.15, radiusPx: 1.2, opacity: 0.36 },
  { id: "dust-11", xNorm: 0.75, yNorm: 0.8, radiusPx: 1.5, opacity: 0.42 },
  { id: "dust-12", xNorm: 0.81, yNorm: 0.44, radiusPx: 1.1, opacity: 0.38 },
  { id: "dust-13", xNorm: 0.86, yNorm: 0.19, radiusPx: 1.7, opacity: 0.5 },
  { id: "dust-14", xNorm: 0.9, yNorm: 0.81, radiusPx: 1.3, opacity: 0.46 },
  { id: "dust-15", xNorm: 0.94, yNorm: 0.48, radiusPx: 1.9, opacity: 0.54 },
  { id: "dust-16", xNorm: 0.07, yNorm: 0.76, radiusPx: 1.8, opacity: 0.5 },
];
