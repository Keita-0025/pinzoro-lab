import {
  BlendMode,
  ClipOp,
  type SkCanvas,
  type SkFont,
  Skia,
  StrokeCap,
} from "@shopify/react-native-skia";
import {
  createLinearShader,
  createRadialShader,
  drawCenteredTextSkia,
  drawGlowSkia,
  makeFillPaint,
  makeStrokePaint,
} from "@/components/casino/skiaPrimitives";
import type { ReelIndex } from "@/domain/games/chinchiro/presentation";
import { evaluateLeverPullProgress } from "@/domain/games/chinchiro/slotMotion";
import { SLOT_LAYOUT, type SlotCircle } from "@/domain/games/chinchiro/slotMotion.data";
import { drawKissMarkPlacement } from "@/features/games/chinchiro/renderers/slot/drawKissMarkSkia";
import { DECK_KISS_PLACEMENT } from "@/features/games/chinchiro/renderers/slot/slotKissMark.data";
import type { SlotPalette } from "@/features/games/chinchiro/renderers/slot/slotVisuals.data";

export interface SlotControlsDrawState {
  readonly isSpinning: boolean;
  readonly canStopReels: boolean;
  readonly isLeverReady: boolean;
  readonly leverPulledAtMs: number;
  readonly clockMs: number;
  readonly ambientSec: number;
  readonly isVitaActive: boolean;
  readonly vitaTargetIndex: number;
  readonly tenpaiPairA: number;
  readonly tenpaiPairB: number;
  readonly lockedStates: readonly [boolean, boolean, boolean];
  readonly microLabel: string;
  readonly reducedMotion: boolean;
}

function drawStartLever(
  canvas: SkCanvas,
  state: SlotControlsDrawState,
  palette: SlotPalette,
): void {
  "worklet";
  const well = SLOT_LAYOUT.leverWell;
  const pullProgress = state.reducedMotion
    ? 0
    : evaluateLeverPullProgress(
        state.leverPulledAtMs > 0 ? state.clockMs - state.leverPulledAtMs : 0,
      );
  const breathe =
    state.isLeverReady && !state.reducedMotion ? 0.5 + 0.5 * Math.sin(state.ambientSec * 3.8) : 0;

  if (state.isLeverReady) {
    drawGlowSkia(
      canvas,
      well.cx,
      well.cy,
      well.r * 1.9,
      well.r * 1.9,
      palette.accentGlow,
      0.22 + breathe * 0.2,
      0,
      BlendMode.Plus,
    );
  }

  const bezelShader = createLinearShader(
    well.cx - well.r,
    well.cy - well.r,
    well.cx + well.r,
    well.cy + well.r,
    palette.frameStops,
  );
  canvas.drawCircle(well.cx, well.cy, well.r, makeFillPaint(bezelShader));

  const recessShader = createRadialShader(well.cx, well.cy - 4, well.r * 0.85, [
    "#191015",
    "#0a0508",
    "#030103",
  ]);
  canvas.drawCircle(well.cx, well.cy, well.r - 5, makeFillPaint(recessShader));

  const knobY = well.cy - 6 + pullProgress * 22 + (state.isLeverReady ? -breathe * 1.8 : 0);
  const shaftPaint = makeStrokePaint("#d4c0a0", 8.5, 0.94);
  shaftPaint.setStrokeCap(StrokeCap.Round);
  canvas.drawLine(well.cx, well.cy + 4, well.cx, knobY, shaftPaint);
  canvas.drawLine(
    well.cx - 2,
    well.cy + 3,
    well.cx - 2,
    knobY,
    makeStrokePaint("#fff7dc", 2.2, 0.7),
  );

  const knobRadius = 21 + pullProgress * 2;
  const knobStops = state.isVitaActive
    ? ["#ffe3f2", "#ff6ac3", "#c91473", "#5e0533"]
    : ["#fffbe6", "#f8d47c", "#c68928", "#57360a"];
  const knobShader = createRadialShader(
    well.cx - knobRadius * 0.3,
    knobY - knobRadius * 0.34,
    knobRadius * 1.25,
    knobStops,
  );
  canvas.drawCircle(well.cx, knobY + 5, knobRadius * 0.94, makeFillPaint("#050104", 0.55));
  canvas.drawCircle(well.cx, knobY, knobRadius, makeFillPaint(knobShader));
  canvas.drawCircle(
    well.cx - knobRadius * 0.28,
    knobY - knobRadius * 0.32,
    knobRadius * 0.28,
    makeFillPaint("#ffffff", 0.78),
  );
}

function resolveFilamentColor(
  isVitaTarget: boolean,
  isTenpaiMember: boolean,
  paletteAccent: string,
): string {
  "worklet";
  if (isVitaTarget) return "#ff4eb8";
  if (isTenpaiMember) return "#ffd875";
  return paletteAccent;
}

function resolveLensStops(isVitaTarget: boolean, isSmoked: boolean): readonly string[] {
  "worklet";
  if (isVitaTarget) return ["#ffd4ee", "#ff4eb8", "#b30b6a", "#4a032b"];
  if (isSmoked) return ["#8f223d", "#590b20", "#300511"];
  return ["#ff6b8d", "#d1113d", "#7a0522", "#3b0210"];
}

function resolveCausticColor(isVitaTarget: boolean, isSmoked: boolean): string {
  "worklet";
  if (isVitaTarget) return "#ff9cd9";
  if (isSmoked) return "#b53656";
  return "#ff7296";
}

function drawFilamentBars(
  canvas: SkCanvas,
  state: SlotControlsDrawState,
  palette: SlotPalette,
): void {
  "worklet";
  const area = SLOT_LAYOUT.ledBarArea;
  const barGap = 14;
  const barW = (area.w - barGap * 2) / 3;
  const barH = 10;
  const barY = area.y + 44;

  for (let i = 0; i < 3; i += 1) {
    const idx = i as ReelIndex;
    const x = area.x + i * (barW + barGap);
    const housingRRect = Skia.RRectXY(Skia.XYWHRect(x, barY, barW, barH), 5, 5);
    canvas.drawRRect(housingRRect, makeFillPaint("#0d050a"));
    canvas.drawRRect(housingRRect, makeStrokePaint("#5a3b2c", 1.1, 0.7));

    const isLocked = state.lockedStates[idx];
    const isVitaTarget = state.isVitaActive && state.vitaTargetIndex === idx;
    const isTenpaiMember = state.tenpaiPairA === idx || state.tenpaiPairB === idx;
    const isActiveSpin = state.isSpinning && !isLocked;

    if (!isActiveSpin && !isTenpaiMember && !isVitaTarget) {
      const dimColor = isLocked ? "#57162a" : "#2e1720";
      canvas.drawRRect(
        Skia.RRectXY(Skia.XYWHRect(x + 2, barY + 2, barW - 4, barH - 4), 3, 3),
        makeFillPaint(dimColor, 0.8),
      );
      continue;
    }

    const pulse = state.reducedMotion ? 0.9 : 0.75 + 0.25 * Math.sin(state.ambientSec * 7 + i);
    const barColor = resolveFilamentColor(isVitaTarget, isTenpaiMember, palette.accentMain);
    drawGlowSkia(
      canvas,
      x + barW * 0.5,
      barY + barH * 0.5,
      barW * 0.62,
      14,
      barColor,
      0.42 * pulse,
      0,
      BlendMode.Plus,
    );
    canvas.drawRRect(
      Skia.RRectXY(Skia.XYWHRect(x + 2, barY + 2, barW - 4, barH - 4), 3, 3),
      makeFillPaint(barColor, 0.95),
    );
    canvas.drawRect(
      Skia.XYWHRect(x + 6, barY + 3, barW - 12, 2),
      makeFillPaint("#ffffff", 0.78 * pulse),
    );
  }
}

export function drawMidStripStaticBase(canvas: SkCanvas, palette: SlotPalette): void {
  const strip = SLOT_LAYOUT.midStrip;
  const stripRRect = Skia.RRectXY(Skia.XYWHRect(strip.x, strip.y, strip.w, strip.h), 16, 16);
  const stripShader = createLinearShader(strip.x, strip.y, strip.x, strip.y + strip.h, [
    "#180d14",
    "#0d060b",
    "#150a11",
  ]);
  canvas.drawRRect(stripRRect, makeFillPaint(stripShader));
  canvas.drawRRect(stripRRect, makeStrokePaint(palette.accentMain, 1.4, 0.34));
}

export function drawMidStripDynamicSkia(
  canvas: SkCanvas,
  state: SlotControlsDrawState,
  palette: SlotPalette,
  microFont: SkFont,
): void {
  "worklet";
  drawStartLever(canvas, state, palette);

  const area = SLOT_LAYOUT.ledBarArea;
  drawCenteredTextSkia(
    canvas,
    state.microLabel,
    area.x + area.w * 0.5,
    area.y + 18,
    microFont,
    makeFillPaint(state.isVitaActive ? "#ffbde4" : "#f6d89e", 0.92),
    area.w - 8,
  );

  drawFilamentBars(canvas, state, palette);
}

function drawButtonHalo(
  canvas: SkCanvas,
  r: number,
  isVitaTarget: boolean,
  isTenpaiHalo: boolean,
  isActive: boolean,
  ambientSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  if (isVitaTarget) {
    const pulse = reducedMotion ? 0.85 : 0.72 + 0.28 * Math.sin(ambientSec * 8.4);
    drawGlowSkia(canvas, 0, 0, r * 1.48, r * 1.48, "#ff4eb8", 0.48 * pulse, 0, BlendMode.Plus);
    return;
  }
  if (isTenpaiHalo) {
    const pulse = reducedMotion ? 0.85 : 0.74 + 0.26 * Math.sin(ambientSec * 6.4);
    drawGlowSkia(canvas, 0, 0, r * 1.42, r * 1.42, "#ffd97d", 0.42 * pulse, 0, BlendMode.Plus);
    return;
  }
  if (isActive) {
    drawGlowSkia(canvas, 0, 0, r * 1.24, r * 1.24, "#ff2a5f", 0.22, 0, BlendMode.Plus);
  }
}

function drawOpticalGlassButton(
  canvas: SkCanvas,
  circle: SlotCircle,
  reelIndex: ReelIndex,
  state: SlotControlsDrawState,
  palette: SlotPalette,
): void {
  "worklet";
  const isActive = state.canStopReels && !state.lockedStates[reelIndex];
  const isVitaTarget = isActive && state.isVitaActive && state.vitaTargetIndex === reelIndex;
  const hasTenpai = state.tenpaiPairA >= 0 && state.tenpaiPairB >= 0;
  const isTenpaiHalo =
    isActive &&
    !state.isVitaActive &&
    hasTenpai &&
    state.tenpaiPairA !== reelIndex &&
    state.tenpaiPairB !== reelIndex;
  const isSmoked = !isActive;

  const { cx, cy, r } = circle;
  const buttonScale = isSmoked ? 0.96 : 1;

  canvas.save();
  canvas.translate(cx, cy);
  canvas.scale(buttonScale, buttonScale);

  drawButtonHalo(
    canvas,
    r,
    isVitaTarget,
    isTenpaiHalo,
    isActive,
    state.ambientSec,
    state.reducedMotion,
  );

  canvas.drawCircle(0, 7, r * 1.03, makeFillPaint("#040103", 0.72));

  const outerBezel = createLinearShader(-r, -r, r, r, palette.frameStops);
  canvas.drawCircle(0, 0, r, makeFillPaint(outerBezel));

  const innerCollar = createLinearShader(r * 0.86, r * 0.86, -r * 0.86, -r * 0.86, [
    "#3a2410",
    "#a87a30",
    "#f5d899",
    "#472c14",
  ]);
  canvas.drawCircle(0, 0, r * 0.88, makeFillPaint(innerCollar));

  canvas.drawCircle(0, 0, r * 0.81, makeFillPaint("#140308"));

  const lensR = r * 0.77;
  const lensStops = resolveLensStops(isVitaTarget, isSmoked);
  const lensShader = createRadialShader(0, -lensR * 0.12, lensR * 1.12, lensStops);
  canvas.drawCircle(0, 0, lensR, makeFillPaint(lensShader));

  const causticY = lensR * 0.42;
  const causticColor = resolveCausticColor(isVitaTarget, isSmoked);
  drawGlowSkia(
    canvas,
    0,
    causticY,
    lensR * 0.62,
    lensR * 0.28,
    causticColor,
    isSmoked ? 0.28 : 0.68,
    0,
    BlendMode.Plus,
  );

  canvas.save();
  canvas.translate(0, -lensR * 0.44);
  canvas.scale(1.22, 0.56);
  const softboxShader = createLinearShader(0, -lensR * 0.48, 0, lensR * 0.42, [
    isSmoked ? "#ffffff66" : "#ffffffc4",
    isSmoked ? "#ffffff1a" : "#ffffff48",
    "#ffffff00",
  ]);
  canvas.drawCircle(0, 0, lensR * 0.48, makeFillPaint(softboxShader));
  canvas.restore();

  canvas.drawCircle(
    0,
    0,
    lensR,
    makeStrokePaint(isVitaTarget ? "#ffc4e6" : "#ff94b0", 1.4, isSmoked ? 0.24 : 0.58),
  );

  if (isSmoked) {
    canvas.drawCircle(0, 0, lensR, makeFillPaint("#080205", 0.28));
  }

  canvas.restore();
}

export function drawButtonDeckStaticBase(
  canvas: SkCanvas,
  palette: SlotPalette,
  isVitaActive: boolean,
): void {
  const deck = SLOT_LAYOUT.buttonDeck;
  const deckRRect = Skia.RRectXY(Skia.XYWHRect(deck.x, deck.y, deck.w, deck.h), 20, 20);
  const deckShader = createLinearShader(deck.x, deck.y, deck.x, deck.y + deck.h, [
    "#1a0f16",
    "#0d060b",
    "#070306",
  ]);
  canvas.drawRRect(deckRRect, makeFillPaint(deckShader));

  canvas.save();
  canvas.clipRRect(deckRRect, ClipOp.Intersect, true);
  drawKissMarkPlacement(canvas, DECK_KISS_PLACEMENT, isVitaActive);
  canvas.restore();

  const rimShader = createLinearShader(deck.x, deck.y, deck.x + deck.w, deck.y, palette.frameStops);
  canvas.drawRRect(deckRRect, makeStrokePaint(rimShader, 2, 0.52));
}

export function drawButtonDeckDynamicSkia(
  canvas: SkCanvas,
  state: SlotControlsDrawState,
  palette: SlotPalette,
): void {
  "worklet";
  const indices: readonly ReelIndex[] = [0, 1, 2];
  for (let i = 0; i < indices.length; i += 1) {
    const idx = indices[i];
    if (idx === undefined) continue;
    drawOpticalGlassButton(canvas, SLOT_LAYOUT.stopButtons[idx], idx, state, palette);
  }
}
