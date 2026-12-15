export const SLOT_CANVAS_WIDTH = 688;
export const SLOT_CANVAS_HEIGHT = 900;

export const DRUM_FACE_STEP_RAD = 0.78;
export const DRUM_VISIBLE_MAX_THETA = Math.PI * 0.485;
export const DRUM_SLOT_OFFSETS = [-2, -1, 0, 1, 2] as const;
export const DRUM_RADIUS_HEIGHT_RATIO = 0.52;
export const DRUM_DIE_SIZE_WIDTH_RATIO = 0.56;
export const DRUM_DIE_DROP_SHADOW_OFFSET_X_PX = 2;
export const DRUM_DIE_DROP_SHADOW_OFFSET_Y_PX = 5;

export const STOP_BOUNCE_DURATION_MS = 270;
export const STOP_BOUNCE_AMPLITUDE_PX = 16;

export const LEVER_PULL_DURATION_MS = 320;
export const VITA_SHOCKWAVE_DURATION_MS = 640;

export interface SlotRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface SlotCircle {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface SlotLayoutMetrics {
  readonly width: number;
  readonly height: number;
  readonly topPill: SlotRect;
  readonly cabinet: SlotRect;
  readonly marquee: SlotRect;
  readonly reelWindow: SlotRect;
  readonly reels: readonly [SlotRect, SlotRect, SlotRect];
  readonly midStrip: SlotRect;
  readonly leverWell: SlotCircle;
  readonly leverHitBox: SlotRect;
  readonly ledBarArea: SlotRect;
  readonly buttonDeck: SlotRect;
  readonly stopButtons: readonly [SlotCircle, SlotCircle, SlotCircle];
  readonly stopButtonHitBoxes: readonly [SlotRect, SlotRect, SlotRect];
}

export const SLOT_LAYOUT: SlotLayoutMetrics = {
  width: SLOT_CANVAS_WIDTH,
  height: SLOT_CANVAS_HEIGHT,
  topPill: { x: 114, y: 18, w: 460, h: 42 },
  cabinet: { x: 42, y: 76, w: 604, h: 794 },
  marquee: { x: 76, y: 108, w: 536, h: 164 },
  reelWindow: { x: 76, y: 294, w: 536, h: 274 },
  reels: [
    { x: 92, y: 310, w: 158, h: 242 },
    { x: 265, y: 310, w: 158, h: 242 },
    { x: 438, y: 310, w: 158, h: 242 },
  ],
  midStrip: { x: 76, y: 584, w: 536, h: 98 },
  leverWell: { cx: 136, cy: 633, r: 36 },
  leverHitBox: { x: 74, y: 576, w: 136, h: 116 },
  ledBarArea: { x: 204, y: 598, w: 392, h: 70 },
  buttonDeck: { x: 76, y: 696, w: 536, h: 146 },
  stopButtons: [
    { cx: 171, cy: 769, r: 54 },
    { cx: 344, cy: 769, r: 54 },
    { cx: 517, cy: 769, r: 54 },
  ],
  stopButtonHitBoxes: [
    { x: 99, y: 701, w: 144, h: 136 },
    { x: 272, y: 701, w: 144, h: 136 },
    { x: 445, y: 701, w: 144, h: 136 },
  ],
};
