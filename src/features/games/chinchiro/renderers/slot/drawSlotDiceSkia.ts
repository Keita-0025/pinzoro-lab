import {
  BlendMode,
  ClipOp,
  type SkCanvas,
  Skia,
  type SkPaint,
  StrokeCap,
} from "@shopify/react-native-skia";
import {
  createLinearShader,
  createRadialShader,
  drawGlowSkia,
  makeFillPaint,
  makeStrokePaint,
} from "@/components/casino/skiaPrimitives";
import type { ReelIndex } from "@/domain/games/chinchiro/presentation";
import { type ReelMotionState, sampleReelFaceAt } from "@/domain/games/chinchiro/reelClock";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import {
  evaluateStopBounceOffset,
  resolveDrumReelGeometry,
  resolveDrumVisibleSlots,
} from "@/domain/games/chinchiro/slotMotion";
import {
  DRUM_DIE_DROP_SHADOW_OFFSET_X_PX,
  DRUM_DIE_DROP_SHADOW_OFFSET_Y_PX,
  SLOT_LAYOUT,
  type SlotRect,
  VITA_SHOCKWAVE_DURATION_MS,
} from "@/domain/games/chinchiro/slotMotion.data";
import {
  DIE_PIP_COORDS,
  GOLD_LEAF_SHOWER_SEEDS,
  IVORY_DRUM_STOPS,
  type SlotPalette,
} from "@/features/games/chinchiro/renderers/slot/slotVisuals.data";

interface ReelRenderInput {
  readonly motion: ReelMotionState;
  readonly lockedFace: number;
  readonly stopBounceStartMs: number;
}

export interface ReelStageDrawState {
  readonly reels: readonly [ReelRenderInput, ReelRenderInput, ReelRenderInput];
  readonly clockMs: number;
  readonly ambientSec: number;
  readonly isVitaActive: boolean;
  readonly vitaTargetIndex: number;
  readonly vitaTriggeredAtMs: number;
  readonly tenpaiPairA: number;
  readonly tenpaiPairB: number;
  readonly reducedMotion: boolean;
}

function drawRubyAcePip(canvas: SkCanvas, size: number, alpha: number): void {
  "worklet";
  const outerR = size * 0.195;
  const innerR = size * 0.16;

  const goldRing = createLinearShader(-outerR, -outerR, outerR, outerR, [
    "#fff4c8",
    "#e6b65c",
    "#8f5e16",
    "#f7d78e",
  ]);
  canvas.drawCircle(0, 0, outerR, makeFillPaint(goldRing, alpha));

  const rubyGrad = createRadialShader(-innerR * 0.28, -innerR * 0.32, innerR * 1.15, [
    "#ff7a98",
    "#d40f36",
    "#7a041a",
    "#47010d",
  ]);
  canvas.drawCircle(0, 0, innerR, makeFillPaint(rubyGrad, alpha));

  canvas.drawCircle(
    -innerR * 0.28,
    -innerR * 0.3,
    innerR * 0.32,
    makeFillPaint("#ffd8e2", alpha * 0.78),
  );
  canvas.drawCircle(
    innerR * 0.26,
    innerR * 0.3,
    innerR * 0.14,
    makeFillPaint("#ff6e92", alpha * 0.45),
  );
}

function drawCustomDieFace(
  canvas: SkCanvas,
  face: DieValue,
  size: number,
  alpha: number,
  shade: number,
): void {
  "worklet";
  const half = size * 0.5;
  const radius = size * 0.19;
  const rect = Skia.XYWHRect(-half, -half, size, size);
  const rrect = Skia.RRectXY(rect, radius, radius);

  const dropRect = Skia.XYWHRect(
    -half + DRUM_DIE_DROP_SHADOW_OFFSET_X_PX,
    -half + DRUM_DIE_DROP_SHADOW_OFFSET_Y_PX,
    size,
    size,
  );
  canvas.drawRRect(Skia.RRectXY(dropRect, radius, radius), makeFillPaint("#1e120d", alpha * 0.28));

  const bodyShader = createLinearShader(-half, -half, half, half, [
    "#fffefb",
    "#f8efe0",
    "#e8dac2",
    "#d6c4a6",
  ]);
  canvas.drawRRect(rrect, makeFillPaint(bodyShader, alpha));

  const bevelPaint = makeStrokePaint("#ffffff", 1.8, alpha * 0.78);
  canvas.drawRRect(rrect, bevelPaint);

  const innerRect = Skia.XYWHRect(-half + 3, -half + 3, size - 6, size - 6);
  canvas.drawRRect(
    Skia.RRectXY(innerRect, radius * 0.85, radius * 0.85),
    makeStrokePaint("#b39b76", 1.1, alpha * 0.36),
  );

  if (face === 1) {
    drawRubyAcePip(canvas, size, alpha);
  } else {
    const pipRadius = size * 0.092;
    const pipColor = face === 4 ? "#9e1233" : "#140d11";
    const highlightColor = face === 4 ? "#ff7a98" : "#5e4e57";
    const coords = DIE_PIP_COORDS[face];
    const fillPaint = makeFillPaint(pipColor, alpha);
    const sheenPaint = makeFillPaint(highlightColor, alpha * 0.45);
    for (let idx = 0; idx < coords.length; idx += 1) {
      const point = coords[idx];
      if (!point) continue;
      const px = point[0] * size;
      const py = point[1] * size;
      canvas.drawCircle(px, py, pipRadius, fillPaint);
      canvas.drawCircle(px - pipRadius * 0.25, py - pipRadius * 0.25, pipRadius * 0.28, sheenPaint);
    }
  }

  if (shade > 0.02) {
    canvas.drawRRect(rrect, makeFillPaint("#180c12", alpha * shade * 0.56));
  }
}

function drawTenpaiReelOverlay(
  canvas: SkCanvas,
  rect: SlotRect,
  ambientSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const sweepCycle = reducedMotion ? 0.5 : (ambientSec * 0.65) % 1;
  const sweepX = rect.x - rect.w * 0.9 + sweepCycle * (rect.w * 2.8);

  canvas.save();
  canvas.clipRRect(
    Skia.RRectXY(Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h), 14, 14),
    ClipOp.Intersect,
    true,
  );
  canvas.save();
  canvas.translate(sweepX, rect.y + rect.h * 0.5);
  canvas.rotate(24, 0, 0);
  const sweepShader = createLinearShader(-34, 0, 34, 0, [
    "#ffecad00",
    "#ffd97848",
    "#fff9de92",
    "#ffd97848",
    "#ffecad00",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(-34, -rect.h, 68, rect.h * 2),
    makeFillPaint(sweepShader, 1, BlendMode.Plus),
  );
  canvas.restore();
  canvas.restore();

  const pulse = reducedMotion ? 0.85 : 0.72 + 0.28 * Math.sin(ambientSec * 6.2);
  const outerRect = Skia.RRectXY(
    Skia.XYWHRect(rect.x - 1, rect.y - 1, rect.w + 2, rect.h + 2),
    15,
    15,
  );
  canvas.drawRRect(outerRect, makeStrokePaint("#ffd67a", 5.5, 0.34 * pulse));
  canvas.drawRRect(outerRect, makeStrokePaint("#fff1be", 2.4, 0.92 * pulse));
}

function drawVitaTargetBrackets(
  canvas: SkCanvas,
  rect: SlotRect,
  dieSizePx: number,
  ambientSec: number,
  vitaElapsedMs: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const pulse = reducedMotion ? 0.88 : 0.72 + 0.28 * Math.sin(ambientSec * 8.5);
  const frameRRect = Skia.RRectXY(
    Skia.XYWHRect(rect.x - 1.5, rect.y - 1.5, rect.w + 3, rect.h + 3),
    15,
    15,
  );
  canvas.drawRRect(frameRRect, makeStrokePaint("#ff4eb8", 7.5, 0.36 * pulse));
  canvas.drawRRect(frameRRect, makeStrokePaint("#ff7ad0", 2.6, 0.96 * pulse));

  const cx = rect.x + rect.w * 0.5;
  const cy = rect.y + rect.h * 0.5;
  const boxHalfW = Math.min(rect.w * 0.42, dieSizePx * 0.5 + 12);
  const boxHalfH = dieSizePx * 0.5 + 6;
  const arm = 18;
  const bracketPaint = makeStrokePaint("#ffc4e1", 3, 0.94 * pulse);
  bracketPaint.setStrokeCap(StrokeCap.Round);

  const corners: readonly (readonly [number, number, number, number])[] = [
    [cx - boxHalfW, cy - boxHalfH, 1, 1],
    [cx + boxHalfW, cy - boxHalfH, -1, 1],
    [cx - boxHalfW, cy + boxHalfH, 1, -1],
    [cx + boxHalfW, cy + boxHalfH, -1, -1],
  ];
  for (let i = 0; i < corners.length; i += 1) {
    const c = corners[i];
    if (!c) continue;
    canvas.drawLine(c[0], c[1], c[0] + arm * c[2], c[1], bracketPaint);
    canvas.drawLine(c[0], c[1], c[0], c[1] + arm * c[3], bracketPaint);
  }

  if (!reducedMotion && vitaElapsedMs >= 0 && vitaElapsedMs < VITA_SHOCKWAVE_DURATION_MS) {
    const progress = vitaElapsedMs / VITA_SHOCKWAVE_DURATION_MS;
    const ease = 1 - (1 - progress) * (1 - progress);
    const waveR = 26 + ease * 108;
    const waveAlpha = (1 - progress) * 0.78;
    canvas.drawCircle(
      cx,
      cy,
      waveR,
      makeStrokePaint("#ff4eb8", 5.5 * (1 - progress) + 1.5, waveAlpha),
    );
    canvas.drawCircle(cx, cy, waveR * 0.78, makeStrokePaint("#ffd6ec", 2.2, waveAlpha * 0.85));
  }
}

function drawGoldLeafShower(
  canvas: SkCanvas,
  windowRect: SlotRect,
  ambientSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  canvas.save();
  canvas.clipRRect(
    Skia.RRectXY(Skia.XYWHRect(windowRect.x, windowRect.y, windowRect.w, windowRect.h), 18, 18),
    ClipOp.Intersect,
    true,
  );

  for (let i = 0; i < GOLD_LEAF_SHOWER_SEEDS.length; i += 1) {
    const seed = GOLD_LEAF_SHOWER_SEEDS[i];
    if (!seed) continue;
    const progress = reducedMotion ? seed.phase : (seed.phase + ambientSec * seed.speed) % 1;
    const px =
      windowRect.x +
      seed.xRatio * windowRect.w +
      Math.sin(progress * Math.PI * 4 + seed.phase * 10) * seed.drift;
    const py = windowRect.y - 12 + progress * (windowRect.h + 24);
    const alpha = Math.sin(progress * Math.PI) * 0.86;
    if (alpha <= 0.02) continue;

    canvas.save();
    canvas.translate(px, py);
    canvas.rotate((progress * 280 + i * 35) % 360, 0, 0);
    const w = seed.radius * 2.1;
    const h = seed.radius * 1.15;
    canvas.drawRect(
      Skia.XYWHRect(-w * 0.5, -h * 0.5, w, h),
      makeFillPaint(seed.goldTone ? "#ffe596" : "#d99e3c", alpha),
    );
    canvas.restore();
  }
  canvas.restore();
}

function resolveReelDrumSample(
  input: ReelRenderInput,
  clockMs: number,
  reducedMotion: boolean,
): {
  readonly centerFace: DieValue;
  readonly centeredOffset: number;
  readonly bounceOffset: number;
} {
  "worklet";
  if (input.lockedFace >= 1 && input.lockedFace <= 6) {
    const bounceOffset =
      !reducedMotion && input.stopBounceStartMs > 0
        ? evaluateStopBounceOffset(clockMs - input.stopBounceStartMs)
        : 0;
    return { centerFace: input.lockedFace as DieValue, centeredOffset: 0, bounceOffset };
  }
  const sample = sampleReelFaceAt(input.motion, clockMs);
  return {
    centerFace: sample.face,
    centeredOffset: reducedMotion ? 0 : sample.centeredOffset,
    bounceOffset: 0,
  };
}

function drawReelGlassAndHoods(canvas: SkCanvas, rect: SlotRect): void {
  "worklet";
  const topHood = createLinearShader(rect.x, rect.y, rect.x, rect.y + 62, [
    "#060205e6",
    "#0a03088c",
    "#0a030800",
  ]);
  const bottomHood = createLinearShader(rect.x, rect.y + rect.h - 62, rect.x, rect.y + rect.h, [
    "#0a030800",
    "#0a03088c",
    "#060205e6",
  ]);
  const glassBand = createLinearShader(rect.x, rect.y + 12, rect.x, rect.y + 72, [
    "#ffffff2e",
    "#ffffff0a",
    "#ffffff00",
  ]);
  canvas.drawRect(Skia.XYWHRect(rect.x, rect.y, rect.w, 62), makeFillPaint(topHood));
  canvas.drawRect(
    Skia.XYWHRect(rect.x, rect.y + rect.h - 62, rect.w, 62),
    makeFillPaint(bottomHood),
  );
  canvas.drawRect(Skia.XYWHRect(rect.x, rect.y + 12, rect.w, 60), makeFillPaint(glassBand));
}

function drawSingleDrumReel(
  canvas: SkCanvas,
  rect: SlotRect,
  reelIndex: ReelIndex,
  input: ReelRenderInput,
  state: ReelStageDrawState,
): void {
  "worklet";
  const rrect = Skia.RRectXY(Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h), 14, 14);
  canvas.save();
  canvas.clipRRect(rrect, ClipOp.Intersect, true);

  const drumShader = createLinearShader(rect.x, rect.y, rect.x, rect.y + rect.h, IVORY_DRUM_STOPS);
  const sideShade = createLinearShader(rect.x, rect.y, rect.x + rect.w, rect.y, [
    "#26160e62",
    "#26160e12",
    "#ffffff1a",
    "#26160e12",
    "#26160e62",
  ]);
  canvas.drawRect(Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h), makeFillPaint(drumShader));
  canvas.drawRect(Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h), makeFillPaint(sideShade));

  const cx = rect.x + rect.w * 0.5;
  const cy = rect.y + rect.h * 0.5;
  const drum = resolveDrumReelGeometry(rect);
  const { centerFace, centeredOffset, bounceOffset } = resolveReelDrumSample(
    input,
    state.clockMs,
    state.reducedMotion,
  );
  const visibleSlots = resolveDrumVisibleSlots(
    centerFace,
    centeredOffset,
    drum.radiusPx,
    drum.faceStepRad,
  );
  for (let i = 0; i < visibleSlots.length; i += 1) {
    const slot = visibleSlots[i];
    if (!slot) continue;
    canvas.save();
    canvas.translate(cx, cy + slot.yOffset + bounceOffset);
    canvas.scale(slot.scaleX, slot.scaleY);
    drawCustomDieFace(canvas, slot.face, drum.dieSizePx, slot.alpha, slot.shade);
    canvas.restore();
  }

  drawReelGlassAndHoods(canvas, rect);
  if (state.isVitaActive && state.vitaTargetIndex >= 0 && state.vitaTargetIndex !== reelIndex) {
    canvas.drawRect(Skia.XYWHRect(rect.x, rect.y, rect.w, rect.h), makeFillPaint("#120216", 0.66));
  }
  canvas.restore();
  canvas.drawRRect(rrect, makeStrokePaint("#3b281c", 1.8, 0.85));

  const isTenpaiMember = state.tenpaiPairA === reelIndex || state.tenpaiPairB === reelIndex;
  if (isTenpaiMember && !state.isVitaActive) {
    drawTenpaiReelOverlay(canvas, rect, state.ambientSec, state.reducedMotion);
  }
  if (state.isVitaActive && state.vitaTargetIndex === reelIndex) {
    const vitaElapsed = state.vitaTriggeredAtMs > 0 ? state.clockMs - state.vitaTriggeredAtMs : -1;
    drawVitaTargetBrackets(
      canvas,
      rect,
      drum.dieSizePx,
      state.ambientSec,
      vitaElapsed,
      state.reducedMotion,
    );
  }
}

function drawPaylineAndPointers(
  canvas: SkCanvas,
  windowRect: SlotRect,
  palette: SlotPalette,
  isVitaActive: boolean,
): void {
  "worklet";
  const midY = windowRect.y + windowRect.h * 0.5;
  const lineShader = createLinearShader(windowRect.x, midY, windowRect.x + windowRect.w, midY, [
    `${palette.paylineColor}cc`,
    `${palette.paylineColor}33`,
    `${palette.paylineColor}66`,
    `${palette.paylineColor}33`,
    `${palette.paylineColor}cc`,
  ]);
  canvas.drawLine(
    windowRect.x + 8,
    midY,
    windowRect.x + windowRect.w - 8,
    midY,
    makeStrokePaint(lineShader, isVitaActive ? 2.6 : 1.8, 0.9),
  );

  const triPaint: SkPaint = makeFillPaint(palette.accentMain, 0.96);
  const leftTri = Skia.PathBuilder.Make();
  leftTri.moveTo(windowRect.x + 2, midY - 10);
  leftTri.lineTo(windowRect.x + 16, midY);
  leftTri.lineTo(windowRect.x + 2, midY + 10);
  leftTri.close();
  canvas.drawPath(leftTri.detach(), triPaint);

  const rightTri = Skia.PathBuilder.Make();
  rightTri.moveTo(windowRect.x + windowRect.w - 2, midY - 10);
  rightTri.lineTo(windowRect.x + windowRect.w - 16, midY);
  rightTri.lineTo(windowRect.x + windowRect.w - 2, midY + 10);
  rightTri.close();
  canvas.drawPath(rightTri.detach(), triPaint);
}

export function drawReelStageSkia(
  canvas: SkCanvas,
  state: ReelStageDrawState,
  palette: SlotPalette,
): void {
  "worklet";
  const win = SLOT_LAYOUT.reelWindow;
  const winRRect = Skia.RRectXY(Skia.XYWHRect(win.x, win.y, win.w, win.h), 18, 18);

  canvas.drawRRect(winRRect, makeFillPaint("#070306"));
  const innerRimShader = createLinearShader(win.x, win.y, win.x, win.y + win.h, palette.frameStops);
  canvas.drawRRect(winRRect, makeStrokePaint(innerRimShader, 3, 0.88));

  const reelIndices: readonly ReelIndex[] = [0, 1, 2];
  for (let i = 0; i < reelIndices.length; i += 1) {
    const idx = reelIndices[i];
    if (idx === undefined) continue;
    const rect = SLOT_LAYOUT.reels[idx];
    const input = state.reels[idx];
    drawSingleDrumReel(canvas, rect, idx, input, state);
  }

  if (state.tenpaiPairA >= 0 && state.tenpaiPairB >= 0 && !state.isVitaActive) {
    drawGoldLeafShower(canvas, win, state.ambientSec, state.reducedMotion);
  }

  if (state.isVitaActive && state.vitaTargetIndex >= 0 && state.vitaTargetIndex <= 2) {
    const targetRect = SLOT_LAYOUT.reels[state.vitaTargetIndex as ReelIndex];
    drawGlowSkia(
      canvas,
      targetRect.x + targetRect.w * 0.5,
      targetRect.y + targetRect.h * 0.5,
      targetRect.w * 0.85,
      targetRect.h * 0.6,
      "#ff4eb8",
      0.16,
      0,
      BlendMode.Plus,
    );
  }

  drawPaylineAndPointers(canvas, win, palette, state.isVitaActive);
}
