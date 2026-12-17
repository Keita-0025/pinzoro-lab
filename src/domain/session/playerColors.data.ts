export type ParticipantRole = "parent" | "child";

type PlayerColorId = "red" | "blue" | "green" | "yellow" | "cyan" | "purple" | "orange" | "pink";

export interface PlayerColorToken {
  readonly id: PlayerColorId;
  readonly solid: string;
  readonly surface: string;
  readonly border: string;
  readonly onSolid: string;
}

export const PLAYER_COLOR_PALETTE: readonly [PlayerColorToken, ...PlayerColorToken[]] = [
  {
    id: "red",
    solid: "#DC2626",
    surface: "rgba(220, 38, 38, 0.22)",
    border: "rgba(239, 68, 68, 0.82)",
    onSolid: "#FFFFFF",
  },
  {
    id: "blue",
    solid: "#2563EB",
    surface: "rgba(37, 99, 235, 0.22)",
    border: "rgba(59, 130, 246, 0.82)",
    onSolid: "#FFFFFF",
  },
  {
    id: "green",
    solid: "#22C55E",
    surface: "rgba(34, 197, 94, 0.22)",
    border: "rgba(34, 197, 94, 0.8)",
    onSolid: "#071A0E",
  },
  {
    id: "yellow",
    solid: "#EAB308",
    surface: "rgba(234, 179, 8, 0.22)",
    border: "rgba(234, 179, 8, 0.82)",
    onSolid: "#1C1204",
  },
  {
    id: "cyan",
    solid: "#06B6D4",
    surface: "rgba(6, 182, 212, 0.22)",
    border: "rgba(6, 182, 212, 0.8)",
    onSolid: "#041A20",
  },
  {
    id: "purple",
    solid: "#9333EA",
    surface: "rgba(147, 51, 234, 0.22)",
    border: "rgba(168, 85, 247, 0.82)",
    onSolid: "#FFFFFF",
  },
  {
    id: "orange",
    solid: "#F97316",
    surface: "rgba(249, 115, 22, 0.22)",
    border: "rgba(249, 115, 22, 0.8)",
    onSolid: "#1C0D04",
  },
  {
    id: "pink",
    solid: "#DB2777",
    surface: "rgba(219, 39, 119, 0.22)",
    border: "rgba(236, 72, 153, 0.82)",
    onSolid: "#FFFFFF",
  },
];

export const PARENT_GOLD_DECORATION = {
  roleLabel: "♛ 親",
  outerBorder: "#F6D395",
  innerBorder: "rgba(255, 230, 174, 0.65)",
  badgeBg: "#E6BC6F",
  badgeText: "#1D1206",
  badgeBorder: "#FFF1C9",
  surfaceTint: "rgba(246, 211, 149, 0.14)",
} as const;
