import type { BetTierIndex, ChipColorIndex } from "@/domain/chips/betMotion.data";
import type { ChipDenomination } from "@/domain/chips/denominations.data";

export type ChipPalette = readonly [string, string, string, string, string, string];

export const CHIP_PALETTES: Readonly<Record<ChipColorIndex, ChipPalette>> = {
  0: ["#242e41", "#64748a", "#a3b4cb", "#eff8ff", "#ffffff", "#faffff"],
  1: ["#20010c", "#570017", "#b4002c", "#ff123e", "#ff6275", "#ffd2cc"],
  2: ["#001b19", "#003a31", "#007a57", "#00db91", "#4bffca", "#d3fff0"],
  3: ["#03040a", "#080c15", "#161e2d", "#364154", "#8eabcf", "#effaff"],
  4: ["#160e32", "#332164", "#6244a9", "#a07cdd", "#ddc3ff", "#f0e7ff"],
  5: ["#3c210e", "#82501d", "#bf8333", "#eeba65", "#ffe29f", "#fff3cd"],
};

export const SILVER_PALETTE: ChipPalette = [
  "#152133",
  "#44566a",
  "#8999a9",
  "#b4ccde",
  "#f4fdff",
  "#ffffff",
];

export const DENOMINATION_TO_CHIP_INDEX: Readonly<Record<ChipDenomination["id"], ChipColorIndex>> =
  {
    white: 0,
    red: 1,
    green: 2,
    black: 3,
    purple: 4,
    gold: 5,
  };

export interface BetTierLook {
  readonly tint: string;
  readonly accent: string;
  readonly velvet: string;
  readonly shade: string;
  readonly rangeLabel: string;
  readonly moodLabel: string;
  readonly skyAlpha: number;
  readonly railAlpha: number;
}

export const TIER_LOOKS: Readonly<Record<BetTierIndex, BetTierLook>> = {
  0: {
    tint: "#c0afb0",
    accent: "#9e8488",
    velvet: "#551d2a",
    shade: "#1c080f",
    rangeLabel: "50以下",
    moodLabel: "静かな夜の卓",
    skyAlpha: 0.25,
    railAlpha: 0.23,
  },
  1: {
    tint: "#f2d7b7",
    accent: "#df9a68",
    velvet: "#75132f",
    shade: "#290813",
    rangeLabel: "100・200",
    moodLabel: "ワインレッドのフェルト",
    skyAlpha: 0.55,
    railAlpha: 0.45,
  },
  2: {
    tint: "#ffebca",
    accent: "#ffe8af",
    velvet: "#841634",
    shade: "#300714",
    rangeLabel: "500以上",
    moodLabel: "銀のきらめき",
    skyAlpha: 0.72,
    railAlpha: 0.62,
  },
  3: {
    tint: "#ffe7b1",
    accent: "#ffc56a",
    velvet: "#941534",
    shade: "#340615",
    rangeLabel: "1,000以上",
    moodLabel: "琥珀色の灯り",
    skyAlpha: 0.84,
    railAlpha: 0.77,
  },
  4: {
    tint: "#ffdd97",
    accent: "#ffbc4f",
    velvet: "#9a1737",
    shade: "#390817",
    rangeLabel: "3,000以上",
    moodLabel: "黄金の噴水",
    skyAlpha: 0.96,
    railAlpha: 0.91,
  },
  5: {
    tint: "#ffe6a4",
    accent: "#ffc14c",
    velvet: "#a6173c",
    shade: "#3d0616",
    rangeLabel: "5,000以上",
    moodLabel: "金の花火と光の雨",
    skyAlpha: 1,
    railAlpha: 1,
  },
};

export const RAIL_METAL_STOPS: readonly string[] = [
  "#9c6932",
  "#fcdf9c",
  "#fff0c6",
  "#83582b",
  "#eed3a1",
  "#805424",
  "#fff3cd",
  "#c69351",
  "#654325",
];

export const GILDING_STOPS: readonly string[] = [
  "#7f3905",
  "#ffc644",
  "#ffefad",
  "#ffe06c",
  "#a45104",
  "#ffcb35",
  "#fff8b7",
  "#af5509",
];

export const SIGNATURE_GOLD_STOPS: readonly string[] = [
  "#ad6a23",
  "#ffd98c",
  "#f8c663",
  "#fff0bd",
  "#d99b45",
  "#ffdf8f",
  "#d68a32",
];

export const SIDE_STRIPE_METALLIC_STOPS: readonly string[] = [
  "#555666",
  "#d7e1ed",
  "#9ca3b1",
  "#4e5060",
  "#b4c1d1",
  "#525566",
];
