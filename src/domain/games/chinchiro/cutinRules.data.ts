import { CUTIN_KINDS, type CutinKind, type CutinTiming } from "@/domain/games/chinchiro/cutin.data";
import type { CutinCandidate } from "@/domain/games/chinchiro/cutinBalanceLikelihood";
import { CHANCE_CUTIN_KINDS } from "@/domain/games/chinchiro/cutinMotion.data";

const provisionalSingleRates: Readonly<Record<CutinKind, number>> = {
  blue: 0.065,
  green: 0.045,
  yellow: 0.035,
  red: 0.025,
  rainbow: 0.012,
  vip_hip: 0.009,
  vip_cleavage: 0.007,
  vip_mpose: 0.006,
  gray: 0.028,
  black: 0.018,
  blood: 0.006,
};

function sequence(
  frequency: number,
  kinds: readonly CutinKind[],
  autoFrom = Infinity,
): CutinCandidate {
  return {
    frequency,
    cards: kinds.map((kind, i) => ({ kind, mode: i >= autoFrom ? "auto" : "tap" })),
  };
}

export const provisionalSequences: readonly CutinCandidate[] = [
  ...CUTIN_KINDS.map((kind) => sequence(provisionalSingleRates[kind], [kind])),
  ...CHANCE_CUTIN_KINDS.flatMap((kind) => [
    sequence(0.003, [kind, kind]),
    sequence(0.003, [kind, kind], 0),
    sequence(0.001, [kind, kind, kind], 0),
    sequence(0.0005, [kind, kind, kind, kind], 2),
  ]),
  sequence(0.004, ["blue", "green"]),
  sequence(0.003, ["green", "yellow", "red"], 0),
  sequence(0.002, ["yellow", "red", "rainbow"], 2),
  sequence(0.001, ["blue", "green", "yellow", "red"]),
  sequence(0.001, ["blue", "green", "yellow", "red"], 0),
  sequence(0.001, ["blue", "green", "yellow", "red", "black"], 2),
  sequence(0.002, ["blue", "gray"]),
  sequence(0.002, ["green", "green", "gray"], 0),
  sequence(0.002, ["red", "red", "black"]),
  sequence(0.002, ["red", "red", "black"], 0),
  sequence(0.001, ["red", "black", "red"], 0),
  sequence(0.001, ["black", "red", "red"], 0),
];

export const singleTimingScale: Readonly<Record<CutinTiming, number>> = {
  spin_start: 0.55,
  after_first_stop: 0.18,
  after_second_stop: 0.08,
};
export type SingleWeights = readonly [point: number, high: number, hifumi: number, menashi: number];
export const singleWeights: Readonly<Record<CutinKind, SingleWeights>> = {
  blue: [0.9717608, 1.3921518, 1.0949517, 0.9473873],
  green: [0.9581318, 1.3152834, 1.1404714, 0.9411703],
  yellow: [0.9456896, 1.2508871, 1.170803, 0.948209],
  red: [0.9418375, 1.1142623, 1.19005, 0.9409042],
  rainbow: [0.9316273, 1.1062746, 1.2260606, 0.8658742],
  vip_hip: [0.9275602, 1.0771152, 1.2404917, 0.8101019],
  vip_cleavage: [0.8844156, 1.074018, 1.2242795, 0.7327133],
  vip_mpose: [0.7464079, 1.0667569, 1.1863409, 0.5194784],
  gray: [0.9393607, 1.0322955, 1.2598127, 0.9099463],
  black: [0.8984278, 1.0036159, 1.2651513, 0.8749864],
  blood: [1, 0.4584456, 1.1511982, 0.3881809],
};
