import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";

export interface BalanceCard {
  readonly kind: CutinKind;
  readonly mode: "tap" | "auto";
}

export interface ScorePolicy {
  readonly base: Readonly<Record<Exclude<CutinKind, "blood" | "gray" | "black">, number>>;
  readonly bonus: Readonly<Record<BalanceCard["mode"], number>>;
  readonly gray: { readonly loss: number; readonly cost: number };
  readonly black: {
    readonly threshold: number;
    readonly keep: number;
    readonly excessKeep: number;
    readonly cost: number;
  };
}

export const defaultScorePolicy: ScorePolicy = {
  base: {
    blue: 2,
    green: 4,
    yellow: 6,
    red: 10,
    rainbow: 15,
    vip_hip: 20,
    vip_cleavage: 25,
    vip_mpose: 30,
  },
  bonus: { tap: 0.05, auto: 0.075 },
  gray: { loss: 0.25, cost: 2 },
  black: { threshold: 30, keep: 0.5, excessKeep: 0.2, cost: 4 },
};

type Anchor = readonly [
  score: number,
  positivePct: number,
  highPct: number,
  hifumiPct: number,
  pointBias: number,
];
type BloodRates = readonly [hifumiPct: number, triplesPct: number];
export interface DistributionPolicy {
  readonly anchors: readonly [Anchor, ...Anchor[]];
  readonly blood: Readonly<
    Record<"alone" | "afterRed" | "afterRainbow" | "afterVip" | "beforeVip", BloodRates>
  >;
  readonly shigoroShare: number;
  readonly pinzoroShareOfTriples: number;
}

const provisionalFloor: Anchor = [-10, 15, 1, 40, 0];
const provisionalCeiling: Anchor = [50, 95, 90, 1, 0.7];
const provisionalHighSplit = { shigoroShare: 0.5, pinzoroShareOfTriples: 1 / 6 };
const provisionalLow: readonly Anchor[] = [
  [-4, 25, 2, 30, 0],
  [-2, 35, 3, 22, 0.04],
  [2, 50, 4, 16, 0.08],
  [4, 56, 6, 14, 0.12],
  [6, 62, 8, 13, 0.16],
];

export const defaultDistributionPolicy: DistributionPolicy = {
  anchors: [
    provisionalFloor,
    ...provisionalLow,
    [10, 70, 18, 11, 0.2],
    [15, 75, 30, 9, 0.3],
    [20, 80, 44, 7, 0.4],
    [25, 85, 60, 5, 0.5],
    [30, 90, 80, 3, 0.6],
    provisionalCeiling,
  ],
  blood: {
    alone: [80, 2],
    afterRed: [70, 10],
    afterRainbow: [65, 20],
    afterVip: [60, 40],
    beforeVip: [40, 60],
  },
  ...provisionalHighSplit,
};
