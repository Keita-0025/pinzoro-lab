import type {
  ChanceCutinKind,
  DangerBannerCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";

export interface ChanceSlashPalette {
  readonly vignetteStops: readonly [string, string, string];
  readonly bandBaseStops: readonly [string, string, string, string];
  readonly innerGlowHex: string;
  readonly bladeCoreColor: string;
  readonly bladeGlowColor: string;
  readonly secondaryBandColor: string;
  readonly secondaryEdgeColor: string;
  readonly speedLinePrimaryColor: string;
  readonly speedLineBrightColor: string;
  readonly sparkPrimaryColor: string;
  readonly sparkAltColor: string;
  readonly shimmerStops: readonly [string, string, string, string];
  readonly shockwaveColor: string;
  readonly flashBurstColor: string;
  readonly textOutlineColor: string;
  readonly textGhostColor: string;
}

export interface DangerNoisePalette {
  readonly vignetteStops: readonly [string, string, string];
  readonly bandStops: readonly [string, string, string, string, string];
  readonly fogCloudHex: string;
  readonly edgeAccentColor: string;
  readonly deepCrimsonGlowHex: string;
  readonly scanlineColor: string;
  readonly noiseBarLightColor: string;
  readonly noiseBarCrimsonColor: string;
  readonly textOutlineColor: string;
  readonly textGhostColor: string;
  readonly chromaticRedColor: string;
  readonly chromaticCyanColor: string;
}

export const RAINBOW_SLASH_PRISM_STOPS: readonly string[] = [
  "rgba(56, 189, 248, 0.54)",
  "rgba(52, 211, 153, 0.54)",
  "rgba(253, 224, 71, 0.6)",
  "rgba(251, 113, 133, 0.58)",
  "rgba(192, 132, 252, 0.56)",
  "rgba(56, 189, 248, 0.54)",
];

export const CHANCE_SLASH_PALETTES: Readonly<Record<ChanceCutinKind, ChanceSlashPalette>> = {
  blue: {
    vignetteStops: ["rgba(2, 10, 24, 0.24)", "rgba(3, 12, 28, 0.66)", "rgba(2, 6, 15, 0.88)"],
    bandBaseStops: ["#03132B", "#0B3570", "#0C4085", "#041630"],
    innerGlowHex: "#38BDF8",
    bladeCoreColor: "#F0FAFF",
    bladeGlowColor: "#38BDF8",
    secondaryBandColor: "#38BDF8",
    secondaryEdgeColor: "#E0F7FF",
    speedLinePrimaryColor: "#38BDF8",
    speedLineBrightColor: "#E0F7FF",
    sparkPrimaryColor: "#E0F7FF",
    sparkAltColor: "#38BDF8",
    shimmerStops: [
      "rgba(224, 247, 255, 0)",
      "rgba(186, 230, 253, 0.42)",
      "rgba(255, 255, 255, 0.62)",
      "rgba(224, 247, 255, 0)",
    ],
    shockwaveColor: "#7DD3FC",
    flashBurstColor: "#E0F7FF",
    textOutlineColor: "#021024",
    textGhostColor: "#7DD3FC",
  },
  green: {
    vignetteStops: ["rgba(2, 16, 12, 0.24)", "rgba(3, 18, 14, 0.66)", "rgba(2, 10, 8, 0.88)"],
    bandBaseStops: ["#021F17", "#074F3B", "#0A644B", "#032219"],
    innerGlowHex: "#10B981",
    bladeCoreColor: "#ECFFF7",
    bladeGlowColor: "#34D399",
    secondaryBandColor: "#10B981",
    secondaryEdgeColor: "#D1FAE5",
    speedLinePrimaryColor: "#34D399",
    speedLineBrightColor: "#ECFDF5",
    sparkPrimaryColor: "#D1FAE5",
    sparkAltColor: "#10B981",
    shimmerStops: [
      "rgba(209, 250, 229, 0)",
      "rgba(167, 243, 208, 0.44)",
      "rgba(255, 255, 255, 0.66)",
      "rgba(209, 250, 229, 0)",
    ],
    shockwaveColor: "#6EE7B7",
    flashBurstColor: "#ECFDF5",
    textOutlineColor: "#021811",
    textGhostColor: "#6EE7B7",
  },
  yellow: {
    vignetteStops: ["rgba(22, 13, 2, 0.24)", "rgba(20, 12, 3, 0.68)", "rgba(10, 6, 2, 0.9)"],
    bandBaseStops: ["#261603", "#643F0A", "#7C4F0E", "#281704"],
    innerGlowHex: "#FBBF24",
    bladeCoreColor: "#FFFDF0",
    bladeGlowColor: "#FBBF24",
    secondaryBandColor: "#F59E0B",
    secondaryEdgeColor: "#FEF3C7",
    speedLinePrimaryColor: "#FBBF24",
    speedLineBrightColor: "#FFFBEB",
    sparkPrimaryColor: "#FFF7D6",
    sparkAltColor: "#F59E0B",
    shimmerStops: [
      "rgba(254, 243, 199, 0)",
      "rgba(253, 230, 138, 0.52)",
      "rgba(255, 255, 255, 0.74)",
      "rgba(254, 243, 199, 0)",
    ],
    shockwaveColor: "#FDE68A",
    flashBurstColor: "#FFFBEB",
    textOutlineColor: "#1F1102",
    textGhostColor: "#FDE047",
  },
  red: {
    vignetteStops: ["rgba(26, 3, 9, 0.26)", "rgba(24, 3, 9, 0.7)", "rgba(12, 1, 4, 0.92)"],
    bandBaseStops: ["#28030B", "#730922", "#8E0D2B", "#2B040D"],
    innerGlowHex: "#FF2A4B",
    bladeCoreColor: "#FFF2F4",
    bladeGlowColor: "#FF3B5C",
    secondaryBandColor: "#FF2A4B",
    secondaryEdgeColor: "#FFE4EA",
    speedLinePrimaryColor: "#FF4D6D",
    speedLineBrightColor: "#FFF0F3",
    sparkPrimaryColor: "#FFE4EA",
    sparkAltColor: "#FF3B5C",
    shimmerStops: [
      "rgba(255, 224, 214, 0)",
      "rgba(255, 196, 178, 0.54)",
      "rgba(255, 255, 255, 0.78)",
      "rgba(255, 224, 214, 0)",
    ],
    shockwaveColor: "#FF758F",
    flashBurstColor: "#FFF1F2",
    textOutlineColor: "#220208",
    textGhostColor: "#FF5C77",
  },
  rainbow: {
    vignetteStops: ["rgba(14, 8, 28, 0.22)", "rgba(12, 8, 24, 0.68)", "rgba(6, 4, 14, 0.9)"],
    bandBaseStops: ["#150B2E", "#2F195E", "#3B1E75", "#170C31"],
    innerGlowHex: "#FDE68A",
    bladeCoreColor: "#FFFFFF",
    bladeGlowColor: "#FDE68A",
    secondaryBandColor: "#C084FC",
    secondaryEdgeColor: "#FFFFFF",
    speedLinePrimaryColor: "#7DD3FC",
    speedLineBrightColor: "#FFFFFF",
    sparkPrimaryColor: "#FFFBEB",
    sparkAltColor: "#F472B6",
    shimmerStops: [
      "rgba(255, 255, 255, 0)",
      "rgba(254, 243, 199, 0.62)",
      "rgba(255, 255, 255, 0.88)",
      "rgba(255, 255, 255, 0)",
    ],
    shockwaveColor: "#FEF08A",
    flashBurstColor: "#FFFFFF",
    textOutlineColor: "#140826",
    textGhostColor: "#FEF08A",
  },
};

export const DANGER_NOISE_PALETTES: Readonly<Record<DangerBannerCutinKind, DangerNoisePalette>> = {
  gray: {
    vignetteStops: ["rgba(14, 18, 24, 0.34)", "rgba(9, 12, 17, 0.72)", "rgba(4, 6, 10, 0.92)"],
    bandStops: [
      "rgba(16, 20, 28, 0)",
      "rgba(28, 34, 44, 0.54)",
      "rgba(34, 41, 52, 0.88)",
      "rgba(28, 34, 44, 0.54)",
      "rgba(16, 20, 28, 0)",
    ],
    fogCloudHex: "#94A3B8",
    edgeAccentColor: "rgba(148, 163, 184, 0.16)",
    deepCrimsonGlowHex: "#334155",
    scanlineColor: "#CBD5E1",
    noiseBarLightColor: "#CBD5E1",
    noiseBarCrimsonColor: "#64748B",
    textOutlineColor: "#06090E",
    textGhostColor: "#94A3B8",
    chromaticRedColor: "#94A3B8",
    chromaticCyanColor: "#94A3B8",
  },
  black: {
    vignetteStops: ["rgba(3, 3, 5, 0.58)", "rgba(2, 2, 4, 0.84)", "rgba(0, 0, 0, 0.97)"],
    bandStops: [
      "rgba(4, 3, 6, 0.96)",
      "rgba(7, 6, 10, 0.99)",
      "rgba(11, 8, 14, 0.99)",
      "rgba(7, 6, 10, 0.99)",
      "rgba(4, 3, 6, 0.96)",
    ],
    fogCloudHex: "#1E1B24",
    edgeAccentColor: "#7F1024",
    deepCrimsonGlowHex: "#7A0A1E",
    scanlineColor: "#E2E8F0",
    noiseBarLightColor: "#CBD5E1",
    noiseBarCrimsonColor: "#9F1239",
    textOutlineColor: "#020203",
    textGhostColor: "#9F1239",
    chromaticRedColor: "#E11D48",
    chromaticCyanColor: "#22D3EE",
  },
};
