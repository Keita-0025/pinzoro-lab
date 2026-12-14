export type CutinKind =
  | "blue"
  | "green"
  | "yellow"
  | "red"
  | "rainbow"
  | "vip_hip"
  | "vip_cleavage"
  | "vip_mpose"
  | "gray"
  | "black"
  | "blood";

type CutinCategory = "gase" | "positive_fixed" | "vip" | "forbidden_vip" | "danger";

export type CutinStageMode = "banner" | "blood_drip" | "fullscreen_vip";

export type CutinTiming = "spin_start" | "after_first_stop" | "after_second_stop";

type CutinTrack = "positive" | "danger";

type CutinSpeedSpec =
  | { readonly kind: "fixed"; readonly msPerFace: number }
  | { readonly kind: "range"; readonly minMsPerFace: number; readonly maxMsPerFace: number };

export type CutinHandBucket =
  | "PINZORO"
  | "ARASHI"
  | "SHIGORO"
  | "POINT_6"
  | "POINT_5"
  | "POINT_4"
  | "POINT_3"
  | "POINT_2"
  | "POINT_1"
  | "MENASHI"
  | "HIFUMI";

export interface CutinDefinition {
  readonly kind: CutinKind;
  readonly category: CutinCategory;
  readonly stageMode: CutinStageMode;
  readonly track: CutinTrack;
  readonly trackRank: number;
  readonly speed: CutinSpeedSpec;
  readonly durationMs: number;
  readonly repertoire: readonly [string, string, string, string];
}

export const CUTIN_INPUT_GUARD_MS = 350;
export const NORMAL_REEL_MS_PER_FACE = 75;
export const VITA_SYMBOLS_PER_SEC = 7.0;
export const DEFAULT_VITA_MS_PER_FACE = Math.round(1000 / VITA_SYMBOLS_PER_SEC);

export const CUTIN_TIMING_SCALE: Readonly<Record<CutinTiming, number>> = {
  spin_start: 0.45,
  after_first_stop: 0.4,
  after_second_stop: 0.6,
};

export const CUTIN_KINDS: readonly CutinKind[] = [
  "blue",
  "green",
  "yellow",
  "red",
  "rainbow",
  "vip_hip",
  "vip_cleavage",
  "vip_mpose",
  "gray",
  "black",
  "blood",
];

export const CUTIN_DEFINITIONS: Readonly<Record<CutinKind, CutinDefinition>> = {
  blue: {
    kind: "blue",
    category: "gase",
    stageMode: "banner",
    track: "positive",
    trackRank: 1,
    speed: { kind: "fixed", msPerFace: 105 },
    durationMs: 1120,
    repertoire: ["チャンス？", "もしや、、、", "気配アリ", "悪くない流れ"],
  },
  green: {
    kind: "green",
    category: "gase",
    stageMode: "banner",
    track: "positive",
    trackRank: 2,
    speed: { kind: "fixed", msPerFace: 112 },
    durationMs: 1120,
    repertoire: ["チャンス！", "もしや、、、来る？", "流れが変わった", "期待大"],
  },
  yellow: {
    kind: "yellow",
    category: "gase",
    stageMode: "banner",
    track: "positive",
    trackRank: 3,
    speed: { kind: "fixed", msPerFace: 120 },
    durationMs: 1120,
    repertoire: ["大チャンス！！", "かなり熱い…！", "逃すな！！", "勝負の時"],
  },
  red: {
    kind: "red",
    category: "positive_fixed",
    stageMode: "banner",
    track: "positive",
    trackRank: 4,
    speed: { kind: "fixed", msPerFace: 130 },
    durationMs: 1220,
    repertoire: ["激アツ！！", "燃え上がれ！！", "これは外せない", "勝負アリ！！"],
  },
  rainbow: {
    kind: "rainbow",
    category: "positive_fixed",
    stageMode: "banner",
    track: "positive",
    trackRank: 5,
    speed: { kind: "fixed", msPerFace: 142 },
    durationMs: 1220,
    repertoire: ["超激アツ！！！", "天命の時", "神引きの予感", "極上の瞬間"],
  },
  vip_hip: {
    kind: "vip_hip",
    category: "vip",
    stageMode: "fullscreen_vip",
    track: "positive",
    trackRank: 6,
    speed: { kind: "fixed", msPerFace: 150 },
    durationMs: 1280,
    repertoire: ["ご褒美か、罠か…", "目が離せない", "極上…あるいは地獄", "撃ち抜ける？"],
  },
  vip_cleavage: {
    kind: "vip_cleavage",
    category: "vip",
    stageMode: "fullscreen_vip",
    track: "positive",
    trackRank: 6,
    speed: { kind: "fixed", msPerFace: 150 },
    durationMs: 1280,
    repertoire: ["見惚れてる場合じゃない", "甘い罠かもよ？", "ドキドキしてる？", "天国か、奈落か"],
  },
  vip_mpose: {
    kind: "vip_mpose",
    category: "forbidden_vip",
    stageMode: "fullscreen_vip",
    track: "positive",
    trackRank: 7,
    speed: { kind: "fixed", msPerFace: 158 },
    durationMs: 1280,
    repertoire: ["禁断の領域", "すべてを賭けろ", "天国か地獄か、己の腕次第", "震えて押せ"],
  },
  gray: {
    kind: "gray",
    category: "danger",
    stageMode: "banner",
    track: "danger",
    trackRank: 1,
    speed: { kind: "range", minMsPerFace: 92, maxMsPerFace: 106 },
    durationMs: 1180,
    repertoire: ["怪しい…", "嫌な予感", "何かがおかしい", "今、じゃーない"],
  },
  black: {
    kind: "black",
    category: "danger",
    stageMode: "banner",
    track: "danger",
    trackRank: 2,
    speed: { kind: "range", minMsPerFace: 84, maxMsPerFace: 98 },
    durationMs: 1180,
    repertoire: ["ヤバい…", "今、じゃーない！！", "やめとけ…", "背筋が凍る"],
  },
  blood: {
    kind: "blood",
    category: "danger",
    stageMode: "blood_drip",
    track: "danger",
    trackRank: 3,
    speed: { kind: "range", minMsPerFace: 76, maxMsPerFace: 90 },
    durationMs: 1280,
    repertoire: ["ヤバい！！逃げろ！！", "今、じゃーない…！！", "終わりの気配", "最悪が来る…"],
  },
};

export const CUTIN_BASE_PROBABILITIES: Readonly<
  Record<CutinHandBucket, Readonly<Record<CutinKind, number>>>
> = {
  PINZORO: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.14,
    rainbow: 0.2,
    vip_hip: 0.1,
    vip_cleavage: 0.1,
    vip_mpose: 0.16,
    gray: 0,
    black: 0,
    blood: 0,
  },
  ARASHI: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.16,
    rainbow: 0.16,
    vip_hip: 0.09,
    vip_cleavage: 0.09,
    vip_mpose: 0.12,
    gray: 0,
    black: 0,
    blood: 0,
  },
  SHIGORO: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.16,
    rainbow: 0.14,
    vip_hip: 0.08,
    vip_cleavage: 0.08,
    vip_mpose: 0.1,
    gray: 0,
    black: 0,
    blood: 0,
  },
  POINT_6: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.14,
    rainbow: 0.12,
    vip_hip: 0.06,
    vip_cleavage: 0.06,
    vip_mpose: 0.06,
    gray: 0,
    black: 0,
    blood: 0,
  },
  POINT_5: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.14,
    rainbow: 0.1,
    vip_hip: 0.05,
    vip_cleavage: 0.05,
    vip_mpose: 0.04,
    gray: 0,
    black: 0,
    blood: 0,
  },
  POINT_4: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.14,
    rainbow: 0.08,
    vip_hip: 0.04,
    vip_cleavage: 0.04,
    vip_mpose: 0,
    gray: 0,
    black: 0,
    blood: 0,
  },
  POINT_3: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.14,
    rainbow: 0.06,
    vip_hip: 0,
    vip_cleavage: 0,
    vip_mpose: 0,
    gray: 0,
    black: 0,
    blood: 0,
  },
  POINT_2: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.15,
    rainbow: 0,
    vip_hip: 0,
    vip_cleavage: 0,
    vip_mpose: 0,
    gray: 0,
    black: 0,
    blood: 0,
  },
  POINT_1: {
    blue: 0.12,
    green: 0.09,
    yellow: 0.07,
    red: 0.14,
    rainbow: 0,
    vip_hip: 0,
    vip_cleavage: 0,
    vip_mpose: 0,
    gray: 0,
    black: 0,
    blood: 0,
  },
  MENASHI: {
    blue: 0.11,
    green: 0.055,
    yellow: 0.0275,
    red: 0,
    rainbow: 0,
    vip_hip: 0,
    vip_cleavage: 0,
    vip_mpose: 0,
    gray: 0.012,
    black: 0.0072,
    blood: 0.002,
  },
  HIFUMI: {
    blue: 0.06,
    green: 0.03,
    yellow: 0.015,
    red: 0,
    rainbow: 0,
    vip_hip: 0.07,
    vip_cleavage: 0.07,
    vip_mpose: 0.08,
    gray: 0.145,
    black: 0.135,
    blood: 0.24,
  },
};
