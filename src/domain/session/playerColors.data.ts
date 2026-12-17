export type PlayerColorId =
  | "red"
  | "blue"
  | "green"
  | "yellow"
  | "cyan"
  | "purple"
  | "orange"
  | "pink";

export interface PlayerColorToken {
  readonly id: PlayerColorId;
  readonly solid: string;
  readonly light: string;
  readonly surface: string;
  readonly border: string;
  readonly glow: string;
  readonly onSolid: string;
}

export const PLAYER_COLOR_PALETTE: readonly [PlayerColorToken, ...PlayerColorToken[]] = [
  {
    id: "red",
    solid: "#EF4444",
    light: "#FCA5A5",
    surface: "rgba(239, 68, 68, 0.22)",
    border: "rgba(239, 68, 68, 0.8)",
    glow: "rgba(239, 68, 68, 0.45)",
    onSolid: "#FFFFFF",
  },
  {
    id: "blue",
    solid: "#3B82F6",
    light: "#93C5FD",
    surface: "rgba(59, 130, 246, 0.22)",
    border: "rgba(59, 130, 246, 0.8)",
    glow: "rgba(59, 130, 246, 0.45)",
    onSolid: "#FFFFFF",
  },
  {
    id: "green",
    solid: "#22C55E",
    light: "#86EFAC",
    surface: "rgba(34, 197, 94, 0.22)",
    border: "rgba(34, 197, 94, 0.8)",
    glow: "rgba(34, 197, 94, 0.42)",
    onSolid: "#071A0E",
  },
  {
    id: "yellow",
    solid: "#EAB308",
    light: "#FDE047",
    surface: "rgba(234, 179, 8, 0.22)",
    border: "rgba(234, 179, 8, 0.82)",
    glow: "rgba(234, 179, 8, 0.42)",
    onSolid: "#1C1204",
  },
  {
    id: "cyan",
    solid: "#06B6D4",
    light: "#67E8F9",
    surface: "rgba(6, 182, 212, 0.22)",
    border: "rgba(6, 182, 212, 0.8)",
    glow: "rgba(6, 182, 212, 0.42)",
    onSolid: "#041A20",
  },
  {
    id: "purple",
    solid: "#A855F7",
    light: "#D8B4FE",
    surface: "rgba(168, 85, 247, 0.22)",
    border: "rgba(168, 85, 247, 0.8)",
    glow: "rgba(168, 85, 247, 0.45)",
    onSolid: "#FFFFFF",
  },
  {
    id: "orange",
    solid: "#F97316",
    light: "#FDBA74",
    surface: "rgba(249, 115, 22, 0.22)",
    border: "rgba(249, 115, 22, 0.8)",
    glow: "rgba(249, 115, 22, 0.45)",
    onSolid: "#1C0D04",
  },
  {
    id: "pink",
    solid: "#EC4899",
    light: "#F9A8D4",
    surface: "rgba(236, 72, 153, 0.22)",
    border: "rgba(236, 72, 153, 0.8)",
    glow: "rgba(236, 72, 153, 0.45)",
    onSolid: "#FFFFFF",
  },
];

export const PARENT_GOLD_DECORATION = {
  crownSymbol: "♛",
  roleLabel: "♛ 親",
  outerBorder: "#F6D395",
  innerBorder: "rgba(255, 230, 174, 0.65)",
  badgeBg: "#E6BC6F",
  badgeText: "#1D1206",
  badgeBorder: "#FFF1C9",
  glow: "rgba(246, 211, 149, 0.58)",
  surfaceTint: "rgba(246, 211, 149, 0.14)",
} as const;
