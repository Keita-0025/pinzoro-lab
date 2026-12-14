import type { DieValue } from "@/domain/games/chinchiro/rules";

export const DIE_PIP_COORDS: Readonly<Record<DieValue, readonly (readonly [number, number])[]>> = {
  1: [[0, 0]],
  2: [
    [-0.28, -0.28],
    [0.28, 0.28],
  ],
  3: [
    [-0.28, -0.28],
    [0, 0],
    [0.28, 0.28],
  ],
  4: [
    [-0.27, -0.27],
    [0.27, -0.27],
    [-0.27, 0.27],
    [0.27, 0.27],
  ],
  5: [
    [-0.28, -0.28],
    [0.28, -0.28],
    [0, 0],
    [-0.28, 0.28],
    [0.28, 0.28],
  ],
  6: [
    [-0.27, -0.3],
    [0.27, -0.3],
    [-0.27, 0],
    [0.27, 0],
    [-0.27, 0.3],
    [0.27, 0.3],
  ],
};

export interface SlotParticleSeed {
  readonly xRatio: number;
  readonly phase: number;
  readonly speed: number;
  readonly radius: number;
  readonly drift: number;
  readonly goldTone: boolean;
}

export interface SlotPalette {
  readonly curtainStops: readonly [string, string, string];
  readonly frameStops: readonly [string, string, string, string, string];
  readonly accentMain: string;
  readonly accentBright: string;
  readonly accentGlow: string;
  readonly paylineColor: string;
  readonly rayColor: string;
  readonly marqueeBgStops: readonly [string, string, string];
}

export const LUXURY_NORMAL_PALETTE: SlotPalette = {
  curtainStops: ["#420919", "#21050f", "#0a0205"],
  frameStops: ["#8c6222", "#f6d395", "#fff3cc", "#d19b42", "#6e4a14"],
  accentMain: "#f6d395",
  accentBright: "#fff5d6",
  accentGlow: "#f5c26b",
  paylineColor: "#f6d395",
  rayColor: "#ffd88a",
  marqueeBgStops: ["#280711", "#14040a", "#080205"],
};

export const LUXURY_VITA_PALETTE: SlotPalette = {
  curtainStops: ["#38053b", "#1c031f", "#08010a"],
  frameStops: ["#8a3d5a", "#f2a4be", "#ffe0eb", "#d96a95", "#5c1f3a"],
  accentMain: "#ff4eb8",
  accentBright: "#ffd1ec",
  accentGlow: "#ff4eb8",
  paylineColor: "#ff5ec0",
  rayColor: "#ff52b8",
  marqueeBgStops: ["#38053a", "#1e0322", "#0b010d"],
};

export const PIANO_BLACK_SHELL_STOPS: readonly [string, string, string, string] = [
  "#1c1519",
  "#090608",
  "#171115",
  "#050406",
];

export const IVORY_DRUM_STOPS: readonly [string, string, string, string, string] = [
  "#c6b8a2",
  "#f4ebd9",
  "#fffdf7",
  "#efe3cd",
  "#b8a890",
];

export const GOLD_LEAF_SHOWER_SEEDS: readonly SlotParticleSeed[] = Array.from(
  { length: 28 },
  (_, index) => ({
    xRatio: ((index * 37 + 13) % 100) / 100,
    phase: ((index * 53 + 7) % 100) / 100,
    speed: 0.34 + ((index * 19) % 10) * 0.04,
    radius: 2.2 + ((index * 11) % 4) * 0.9,
    drift: (index % 2 === 0 ? 1 : -1) * (5 + (index % 5) * 2.4),
    goldTone: index % 3 !== 0,
  }),
);

export const CHAMPAGNE_BUBBLE_SEEDS: readonly SlotParticleSeed[] = Array.from(
  { length: 22 },
  (_, index) => ({
    xRatio: ((index * 43 + 9) % 100) / 100,
    phase: ((index * 61 + 17) % 100) / 100,
    speed: 0.08 + ((index * 13) % 7) * 0.018,
    radius: 1.6 + ((index * 7) % 4) * 1.1,
    drift: (index % 2 === 0 ? 1 : -1) * (3 + (index % 4) * 1.8),
    goldTone: index % 2 === 0,
  }),
);

export const FIREWORK_BURST_SEEDS: readonly {
  readonly angleRad: number;
  readonly speed: number;
  readonly size: number;
  readonly bright: boolean;
}[] = Array.from({ length: 32 }, (_, index) => ({
  angleRad: (index / 32) * Math.PI * 2 + (index % 3) * 0.08,
  speed: 130 + ((index * 29) % 150),
  size: 2.5 + (index % 4) * 1.3,
  bright: index % 2 === 0,
}));
