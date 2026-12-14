export interface KissWedgeSpec {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly w0: number;
  readonly wMid: number;
  readonly w1: number;
  readonly bend: number;
}

export interface KissPlacementSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly angleDeg: number;
  readonly alpha: number;
}

export const KISS_VIEWBOX_WIDTH = 320;
export const KISS_VIEWBOX_HEIGHT = 220;
export const KISS_CENTER_X = 160;
export const KISS_CENTER_Y = 110;

export const UPPER_LIP_SVG_PATH =
  "M 26 118 C 24 106, 46 76, 74 54 C 94 38, 114 30, 132 36 C 146 41, 154 50, 164 49 C 176 47, 190 30, 212 34 C 238 39, 266 64, 286 88 C 295 99, 298 107, 290 111 C 272 117, 246 108, 218 107 C 192 106, 174 102, 160 97 C 142 103, 118 112, 90 112 C 64 112, 34 126, 26 118 Z";

export const LOWER_LIP_SVG_PATH =
  "M 50 134 C 78 140, 112 138, 146 130 C 155 128, 163 130, 172 132 C 206 138, 242 134, 268 122 C 274 120, 276 126, 272 136 C 258 168, 224 195, 174 198 C 120 201, 70 180, 48 142 C 45 137, 46 133, 50 134 Z";

export const KISS_NORMAL_STOPS: readonly [string, string, string] = [
  "#ff2442",
  "#dd0824",
  "#9e0318",
];

export const KISS_VITA_STOPS: readonly [string, string, string] = ["#ff2a58", "#e60b3c", "#a30428"];

const UPPER_WEDGE_TUPLES: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
])[] = [
  [54, 98, 80, 74, 0.3, 1.5, 0.2, -2],
  [66, 102, 98, 66, 0.4, 2.2, 0.3, -3],
  [82, 104, 110, 62, 0.3, 1.4, 0.2, -2],
  [98, 102, 118, 70, 0.3, 1.8, 0.2, -1],
  [134, 94, 146, 52, 0.4, 2.5, 0.3, -2],
  [148, 92, 156, 58, 0.3, 1.6, 0.2, -1],
  [164, 90, 174, 48, 0.5, 3.0, 0.3, 1],
  [178, 94, 188, 58, 0.3, 1.5, 0.2, 1],
  [204, 98, 224, 62, 0.4, 2.2, 0.3, 2],
  [220, 100, 240, 70, 0.3, 1.5, 0.2, 2],
  [240, 102, 258, 82, 0.3, 1.3, 0.2, 1],
  [78, 50, 92, 66, 2.2, 1.4, 0.2, 1],
  [126, 34, 134, 52, 2.0, 1.3, 0.2, 0],
  [196, 32, 192, 52, 2.4, 1.5, 0.2, -1],
  [252, 56, 240, 72, 2.0, 1.2, 0.2, -1],
];

const LOWER_WEDGE_TUPLES: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
])[] = [
  [82, 138, 72, 162, 2.0, 1.4, 0.2, -2],
  [100, 136, 86, 176, 3.2, 2.2, 0.3, -3],
  [114, 136, 106, 164, 1.6, 1.1, 0.2, -1],
  [130, 133, 122, 182, 3.4, 2.3, 0.3, -2],
  [164, 128, 160, 192, 4.2, 2.8, 0.4, 1],
  [172, 132, 174, 170, 1.8, 1.2, 0.2, 1],
  [194, 134, 204, 180, 3.4, 2.2, 0.3, 2],
  [212, 134, 224, 170, 2.6, 1.8, 0.2, 2],
  [230, 132, 242, 158, 2.2, 1.5, 0.2, 2],
  [146, 150, 144, 176, 0.2, 1.3, 0.2, 0],
  [184, 148, 190, 174, 0.2, 1.4, 0.2, 1],
  [206, 152, 214, 172, 0.2, 1.2, 0.2, 1],
];

function toWedgeSpec(
  tuple: readonly [number, number, number, number, number, number, number, number],
): KissWedgeSpec {
  return {
    x0: tuple[0],
    y0: tuple[1],
    x1: tuple[2],
    y1: tuple[3],
    w0: tuple[4],
    wMid: tuple[5],
    w1: tuple[6],
    bend: tuple[7],
  };
}

export const KISS_ALL_WEDGES: readonly KissWedgeSpec[] = [
  ...UPPER_WEDGE_TUPLES.map(toWedgeSpec),
  ...LOWER_WEDGE_TUPLES.map(toWedgeSpec),
];

export const BACKGROUND_KISS_PLACEMENTS: readonly KissPlacementSpec[] = [
  { id: "bg-top-left", x: 278, y: 44, scale: 0.33, angleDeg: 18, alpha: 0.34 },
  { id: "bg-top-right", x: 466, y: 36, scale: 0.28, angleDeg: -26, alpha: 0.3 },
  { id: "bg-side-left", x: 22, y: 495, scale: 0.3, angleDeg: 29, alpha: 0.38 },
  { id: "bg-side-right", x: 666, y: 635, scale: 0.3, angleDeg: -31, alpha: 0.38 },
];

export const MARQUEE_KISS_PLACEMENT: KissPlacementSpec = {
  id: "cabinet-marquee",
  x: 556,
  y: 154,
  scale: 0.34,
  angleDeg: -25,
  alpha: 0.36,
};

export const DECK_KISS_PLACEMENT: KissPlacementSpec = {
  id: "cabinet-deck",
  x: 431.5,
  y: 730,
  scale: 0.26,
  angleDeg: 24,
  alpha: 0.42,
};
