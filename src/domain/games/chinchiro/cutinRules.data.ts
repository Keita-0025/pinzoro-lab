import {
  CUTIN_BASE_PROBABILITIES,
  CUTIN_TIMING_SCALE,
  type CutinHandBucket,
  type CutinProgressionMode,
  type VipCutinKind,
} from "@/domain/games/chinchiro/cutin.data";
import type {
  ChanceCutinKind,
  DangerBannerCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
export type CutinStackLength = 1 | 2 | 3;
type StackProgressionMode = Exclude<CutinProgressionMode, "single">;
type ByHand<T> = Readonly<Record<CutinHandBucket, T>>;
type Weights<K extends string | number> = Readonly<Record<K, number>>;
export interface CutinRuleSet {
  readonly id: string;
  readonly timingScale: typeof CUTIN_TIMING_SCALE;
  readonly baseProbabilities: typeof CUTIN_BASE_PROBABILITIES;
  readonly stackCountWeights: ByHand<Weights<CutinStackLength>>;
  readonly progressionModeWeights: ByHand<Weights<StackProgressionMode>>;
  readonly chanceContinuationWeights: ByHand<Weights<ChanceCutinKind>>;
  readonly dangerInterruptRates: ByHand<Weights<DangerBannerCutinKind>>;
  readonly vipToBloodProbabilities: ByHand<number>;
  readonly bloodToVipProbabilities: ByHand<Weights<VipCutinKind>>;
}
export const DEFAULT_CUTIN_RULE_SET: CutinRuleSet = {
  id: "provisional-v2",
  timingScale: CUTIN_TIMING_SCALE,
  baseProbabilities: CUTIN_BASE_PROBABILITIES,
  stackCountWeights: {
    PINZORO: { 1: 0.16, 2: 0.34, 3: 0.5 },
    ARASHI: { 1: 0.18, 2: 0.36, 3: 0.46 },
    SHIGORO: { 1: 0.22, 2: 0.38, 3: 0.4 },
    POINT_6: { 1: 0.28, 2: 0.42, 3: 0.3 },
    POINT_5: { 1: 0.32, 2: 0.42, 3: 0.26 },
    POINT_4: { 1: 0.36, 2: 0.4, 3: 0.24 },
    POINT_3: { 1: 0.42, 2: 0.38, 3: 0.2 },
    POINT_2: { 1: 0.46, 2: 0.36, 3: 0.18 },
    POINT_1: { 1: 0.5, 2: 0.34, 3: 0.16 },
    MENASHI: { 1: 0.74, 2: 0.19, 3: 0.07 },
    HIFUMI: { 1: 0.7, 2: 0.2, 3: 0.1 },
  },
  progressionModeWeights: {
    PINZORO: { tap_step: 0.22, auto_burst: 0.78 },
    ARASHI: { tap_step: 0.26, auto_burst: 0.74 },
    SHIGORO: { tap_step: 0.3, auto_burst: 0.7 },
    POINT_6: { tap_step: 0.36, auto_burst: 0.64 },
    POINT_5: { tap_step: 0.4, auto_burst: 0.6 },
    POINT_4: { tap_step: 0.44, auto_burst: 0.56 },
    POINT_3: { tap_step: 0.5, auto_burst: 0.5 },
    POINT_2: { tap_step: 0.54, auto_burst: 0.46 },
    POINT_1: { tap_step: 0.58, auto_burst: 0.42 },
    MENASHI: { tap_step: 0.76, auto_burst: 0.24 },
    HIFUMI: { tap_step: 0.74, auto_burst: 0.26 },
  },
  chanceContinuationWeights: {
    PINZORO: { blue: 0.05, green: 0.08, yellow: 0.14, red: 0.33, rainbow: 0.4 },
    ARASHI: { blue: 0.06, green: 0.1, yellow: 0.16, red: 0.34, rainbow: 0.34 },
    SHIGORO: { blue: 0.08, green: 0.12, yellow: 0.18, red: 0.34, rainbow: 0.28 },
    POINT_6: { blue: 0.1, green: 0.15, yellow: 0.22, red: 0.33, rainbow: 0.2 },
    POINT_5: { blue: 0.12, green: 0.17, yellow: 0.24, red: 0.31, rainbow: 0.16 },
    POINT_4: { blue: 0.14, green: 0.19, yellow: 0.26, red: 0.29, rainbow: 0.12 },
    POINT_3: { blue: 0.16, green: 0.22, yellow: 0.27, red: 0.27, rainbow: 0.08 },
    POINT_2: { blue: 0.18, green: 0.25, yellow: 0.3, red: 0.27, rainbow: 0 },
    POINT_1: { blue: 0.2, green: 0.27, yellow: 0.29, red: 0.24, rainbow: 0 },
    MENASHI: { blue: 0.46, green: 0.28, yellow: 0.16, red: 0.1, rainbow: 0 },
    HIFUMI: { blue: 0.4, green: 0.28, yellow: 0.18, red: 0.14, rainbow: 0 },
  },
  dangerInterruptRates: {
    PINZORO: { gray: 0.005, black: 0.012 },
    ARASHI: { gray: 0.005, black: 0.011 },
    SHIGORO: { gray: 0.005, black: 0.01 },
    POINT_6: { gray: 0.006, black: 0.01 },
    POINT_5: { gray: 0.006, black: 0.01 },
    POINT_4: { gray: 0.006, black: 0.01 },
    POINT_3: { gray: 0.007, black: 0.011 },
    POINT_2: { gray: 0.008, black: 0.012 },
    POINT_1: { gray: 0.008, black: 0.012 },
    MENASHI: { gray: 0.16, black: 0.4 },
    HIFUMI: { gray: 0.22, black: 0.52 },
  },
  vipToBloodProbabilities: {
    PINZORO: 0.14,
    ARASHI: 0.12,
    SHIGORO: 0,
    POINT_6: 0,
    POINT_5: 0,
    POINT_4: 0,
    POINT_3: 0,
    POINT_2: 0,
    POINT_1: 0,
    MENASHI: 0,
    HIFUMI: 0.34,
  },
  bloodToVipProbabilities: {
    PINZORO: { vip_hip: 0.24, vip_cleavage: 0.24, vip_mpose: 0.34 },
    ARASHI: { vip_hip: 0.22, vip_cleavage: 0.22, vip_mpose: 0.3 },
    SHIGORO: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    POINT_6: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    POINT_5: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    POINT_4: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    POINT_3: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    POINT_2: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    POINT_1: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    MENASHI: { vip_hip: 0, vip_cleavage: 0, vip_mpose: 0 },
    HIFUMI: { vip_hip: 0.004, vip_cleavage: 0.004, vip_mpose: 0.005 },
  },
};
