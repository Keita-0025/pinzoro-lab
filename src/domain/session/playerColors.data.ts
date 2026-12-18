export type ParticipantRole = "parent" | "child";

type PlayerColorId = "red" | "blue" | "green" | "yellow" | "cyan" | "purple" | "orange" | "pink";

export interface PlayerColorToken {
  readonly id: PlayerColorId;
  readonly solid: string;
  readonly border: string;
  readonly innerBorder: string;
  readonly onSolid: string;
  readonly onSolidMuted: string;
  readonly onSolidDim: string;
  readonly badgeBg: string;
  readonly badgeBorder: string;
}

export const PLAYER_COLOR_PALETTE: readonly [PlayerColorToken, ...PlayerColorToken[]] = [
  {
    id: "red",
    solid: "#C81E2B",
    border: "rgba(255, 214, 218, 0.72)",
    innerBorder: "rgba(255, 255, 255, 0.28)",
    onSolid: "#FFFFFF",
    onSolidMuted: "rgba(255, 255, 255, 0.88)",
    onSolidDim: "rgba(255, 255, 255, 0.45)",
    badgeBg: "rgba(18, 4, 8, 0.28)",
    badgeBorder: "rgba(255, 255, 255, 0.52)",
  },
  {
    id: "blue",
    solid: "#1D4ED8",
    border: "rgba(210, 228, 255, 0.72)",
    innerBorder: "rgba(255, 255, 255, 0.28)",
    onSolid: "#FFFFFF",
    onSolidMuted: "rgba(255, 255, 255, 0.88)",
    onSolidDim: "rgba(255, 255, 255, 0.45)",
    badgeBg: "rgba(6, 12, 36, 0.3)",
    badgeBorder: "rgba(255, 255, 255, 0.52)",
  },
  {
    id: "green",
    solid: "#22C55E",
    border: "rgba(5, 32, 16, 0.42)",
    innerBorder: "rgba(255, 255, 255, 0.34)",
    onSolid: "#052010",
    onSolidMuted: "rgba(5, 32, 16, 0.82)",
    onSolidDim: "rgba(5, 32, 16, 0.4)",
    badgeBg: "rgba(255, 255, 255, 0.34)",
    badgeBorder: "rgba(5, 32, 16, 0.38)",
  },
  {
    id: "yellow",
    solid: "#FACC15",
    border: "rgba(28, 18, 4, 0.42)",
    innerBorder: "rgba(255, 255, 255, 0.42)",
    onSolid: "#1C1204",
    onSolidMuted: "rgba(28, 18, 4, 0.82)",
    onSolidDim: "rgba(28, 18, 4, 0.4)",
    badgeBg: "rgba(255, 255, 255, 0.38)",
    badgeBorder: "rgba(28, 18, 4, 0.38)",
  },
  {
    id: "cyan",
    solid: "#22D3EE",
    border: "rgba(4, 28, 36, 0.42)",
    innerBorder: "rgba(255, 255, 255, 0.38)",
    onSolid: "#041C24",
    onSolidMuted: "rgba(4, 28, 36, 0.82)",
    onSolidDim: "rgba(4, 28, 36, 0.4)",
    badgeBg: "rgba(255, 255, 255, 0.34)",
    badgeBorder: "rgba(4, 28, 36, 0.38)",
  },
  {
    id: "purple",
    solid: "#7E22CE",
    border: "rgba(235, 214, 255, 0.72)",
    innerBorder: "rgba(255, 255, 255, 0.28)",
    onSolid: "#FFFFFF",
    onSolidMuted: "rgba(255, 255, 255, 0.88)",
    onSolidDim: "rgba(255, 255, 255, 0.45)",
    badgeBg: "rgba(18, 4, 34, 0.3)",
    badgeBorder: "rgba(255, 255, 255, 0.52)",
  },
  {
    id: "orange",
    solid: "#FB923C",
    border: "rgba(31, 14, 3, 0.42)",
    innerBorder: "rgba(255, 255, 255, 0.38)",
    onSolid: "#1F0E03",
    onSolidMuted: "rgba(31, 14, 3, 0.82)",
    onSolidDim: "rgba(31, 14, 3, 0.4)",
    badgeBg: "rgba(255, 255, 255, 0.34)",
    badgeBorder: "rgba(31, 14, 3, 0.38)",
  },
  {
    id: "pink",
    solid: "#BE185D",
    border: "rgba(255, 212, 232, 0.72)",
    innerBorder: "rgba(255, 255, 255, 0.28)",
    onSolid: "#FFFFFF",
    onSolidMuted: "rgba(255, 255, 255, 0.88)",
    onSolidDim: "rgba(255, 255, 255, 0.45)",
    badgeBg: "rgba(26, 4, 14, 0.3)",
    badgeBorder: "rgba(255, 255, 255, 0.52)",
  },
];

export const PARENT_GOLD_DECORATION = {
  roleLabel: "親",
  outerBorder: "#F6D395",
  outerHighlight: "#FFF5CE",
  innerBorder: "rgba(255, 240, 194, 0.88)",
  grooveBg: "#261405",
  cornerAccent: "#FFF2C2",
  glowColor: "#F6D395",
  frameGradientStops: ["#FFF4C6", "#F3C865", "#B87E1E", "#FFE79B", "#C88E28", "#FFF3BE"],
  badgeBg: "#F3C865",
  badgeText: "#1D1206",
  badgeBorder: "#FFF5D6",
} as const;
