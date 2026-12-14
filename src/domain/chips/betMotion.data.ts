export const CHIP_VALUES = [1, 5, 25, 100, 500, 1000] as const;

export type ChipColorIndex = 0 | 1 | 2 | 3 | 4 | 5;

export type BetTierIndex = 0 | 1 | 2 | 3 | 4 | 5;

export const BET_AMOUNTS = [50, 100, 200, 500, 1000, 3000, 5000] as const;

export type BetAmountOption = (typeof BET_AMOUNTS)[number];

export const STAGE_LOGICAL_WIDTH = 800;
export const STAGE_CENTER_X = 400;
export const STAGE_TILT_RATIO = 0.745;

export type ThrowStyleId =
  | "stack"
  | "drop2"
  | "drop3"
  | "drop4"
  | "slam"
  | "roll"
  | "spin"
  | "pause"
  | "waves"
  | "cascade";

export type StageModeId = ThrowStyleId | "opening";

export const SELECTABLE_THROW_STYLES: readonly ThrowStyleId[] = [
  "stack",
  "drop2",
  "drop3",
  "drop4",
  "slam",
  "roll",
  "spin",
] as const;

export const ALL_THROW_STYLES: readonly ThrowStyleId[] = [
  "stack",
  "drop2",
  "drop3",
  "drop4",
  "slam",
  "roll",
  "spin",
  "pause",
  "waves",
  "cascade",
] as const;

export const THROW_STYLE_LABELS: Readonly<Record<ThrowStyleId, string>> = {
  stack: "束のまま",
  drop2: "2枚こぼす",
  drop3: "3枚こぼす",
  drop4: "4枚こぼす",
  slam: "ひとつかみ",
  roll: "縁で転がる",
  spin: "その場で回る",
  pause: "一枚ずつ",
  waves: "二度に分けて",
  cascade: "指先からこぼす",
};

export const TIER_CHIP_RADII: readonly number[] = [28, 44, 47, 50, 53, 54];
export const TIER_TAIL_DURATIONS: readonly number[] = [0.33, 0.41, 0.46, 0.63, 1.19, 1.81];
export const PARTICLE_TONES: readonly string[] = ["#ffb130", "#fff7ae", "#ffe085", "#fff9de"];

export const PRESET_CHIP_STACKS: Readonly<Record<number, readonly ChipColorIndex[]>> = {
  50: [2, 2],
  100: [2, 2, 2, 2],
  200: [2, 2, 2, 2, 3],
  500: [3, 3, 3, 3, 3],
  1000: [4, 3, 3, 3, 3, 3],
  3000: [5, 4, 4, 4, 4],
  5000: [5, 5, 5, 5, 4, 4],
};
