import type { CutinTiming } from "@/domain/games/chinchiro/cutin.data";
import { FREEZE_TOTAL_PROBABILITY_BY_DIE } from "@/domain/games/chinchiro/freeze.data";

export type CutinInternalCategory = "high" | "point" | "menashi" | "hifumi";

export type CutinRouteId =
  | "none"
  | "blue"
  | "green"
  | "yellow"
  | "red_stop"
  | "red_rainbow_stop"
  | "red_rainbow_vip"
  | "vip_mpose"
  | "gray"
  | "black"
  | "blood";

export const CUTIN_ROUTE_IDS: readonly CutinRouteId[] = [
  "none",
  "blue",
  "green",
  "yellow",
  "red_stop",
  "red_rainbow_stop",
  "red_rainbow_vip",
  "vip_mpose",
  "gray",
  "black",
  "blood",
];

export const CUTIN_EARLY_ROUTE_IDS: readonly ("none" | "blue" | "green" | "yellow")[] = [
  "none",
  "blue",
  "green",
  "yellow",
];

export const CUTIN_RED_ONWARD_ROUTE_IDS: readonly Exclude<
  CutinRouteId,
  "none" | "blue" | "green" | "yellow"
>[] = ["red_stop", "red_rainbow_stop", "red_rainbow_vip", "vip_mpose", "gray", "black", "blood"];

export const CUTIN_ROUTE_BASE_PERCENT: Readonly<
  Record<CutinRouteId, readonly [high: number, point: number, menashi: number, hifumi: number]>
> = {
  none: [10, 32, 38, 18],
  blue: [8, 20, 22, 12],
  green: [7, 14, 12, 6],
  yellow: [9, 8, 6, 2],
  red_stop: [22, 12, 7, 4],
  red_rainbow_stop: [16, 3, 1, 2],
  red_rainbow_vip: [21, 1, 0.35, 1],
  vip_mpose: [5, 0.1, 0, 0],
  gray: [1, 6, 8, 8],
  black: [0.8, 3.5, 5, 17],
  blood: [0.2, 0.4, 0.65, 30],
};

export const HIGH_HAND_ROLL_COUNT = 12;

export const FREEZE_EXPECTED_ROLL_COUNT = Object.values(FREEZE_TOTAL_PROBABILITY_BY_DIE).reduce(
  (sum, rate) => sum + rate,
  0,
);

export const NON_FREEZE_HIGH_ROLL_COUNT = HIGH_HAND_ROLL_COUNT - FREEZE_EXPECTED_ROLL_COUNT;

export const NON_FREEZE_HIGH_RED_ONWARD_SCALE = HIGH_HAND_ROLL_COUNT / NON_FREEZE_HIGH_ROLL_COUNT;

export const NON_FREEZE_HIGH_EARLY_WEIGHTS: Readonly<
  Record<"none" | "blue" | "green" | "yellow", number>
> = {
  none: 10,
  blue: 8,
  green: 7,
  yellow: 9,
};

export const RED_CHAIN_START_TIMING_WEIGHTS: Readonly<Record<CutinTiming, number>> = {
  spin_start: 0.3,
  after_first_stop: 0.3,
  after_second_stop: 0.4,
};

export const SINGLE_ROUTE_TIMING_WEIGHTS: Readonly<Record<CutinTiming, number>> = {
  spin_start: 0.35,
  after_first_stop: 0.3,
  after_second_stop: 0.35,
};

export const BANNER_STACK_DOUBLE_RATE = 0.25;
