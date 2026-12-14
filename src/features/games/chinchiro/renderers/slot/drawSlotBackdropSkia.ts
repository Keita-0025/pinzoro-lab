import { BlendMode, ClipOp, type SkCanvas, Skia } from "@shopify/react-native-skia";
import {
  createLinearShader,
  drawGlowSkia,
  drawTwinkleSkia,
  makeFillPaint,
} from "@/components/casino/skiaPrimitives";
import {
  SLOT_CANVAS_HEIGHT,
  SLOT_CANVAS_WIDTH,
  SLOT_LAYOUT,
} from "@/domain/games/chinchiro/slotMotion.data";
import { drawKissMarkPlacement } from "@/features/games/chinchiro/renderers/slot/drawKissMarkSkia";
import { BACKGROUND_KISS_PLACEMENTS } from "@/features/games/chinchiro/renderers/slot/slotKissMark.data";
import {
  CHAMPAGNE_BUBBLE_SEEDS,
  type SlotPalette,
} from "@/features/games/chinchiro/renderers/slot/slotVisuals.data";

function drawChandelierRays(
  canvas: SkCanvas,
  palette: SlotPalette,
  ambientSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const w = SLOT_CANVAS_WIDTH;
  const raySway = reducedMotion ? 0 : Math.sin(ambientSec * 0.85) * 4.5;
  const chandelierX: readonly [number, number] = [94, w - 94];

  for (let i = 0; i < chandelierX.length; i += 1) {
    const cx = chandelierX[i];
    if (cx === undefined) continue;
    const sign = i === 0 ? 1 : -1;
    drawGlowSkia(canvas, cx, 32, 175, 118, palette.rayColor, 0.32, 0, BlendMode.Plus);
    drawTwinkleSkia(canvas, cx, 28, 34, palette.accentBright, 0.72, BlendMode.Plus);

    canvas.save();
    canvas.translate(cx, 18);
    canvas.rotate(sign * (18 + raySway), 0, 0);
    const rayShader = createLinearShader(0, 0, 0, 420, [
      `${palette.rayColor}36`,
      `${palette.rayColor}10`,
      `${palette.rayColor}00`,
    ]);
    const beam = Skia.PathBuilder.Make();
    beam.moveTo(-26, 0);
    beam.lineTo(26, 0);
    beam.lineTo(108, 420);
    beam.lineTo(-108, 420);
    beam.close();
    canvas.drawPath(beam.detach(), makeFillPaint(rayShader, 1, BlendMode.Plus));
    canvas.restore();
  }
}

function drawChampagneBubbles(
  canvas: SkCanvas,
  palette: SlotPalette,
  ambientSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const w = SLOT_CANVAS_WIDTH;
  const h = SLOT_CANVAS_HEIGHT;
  for (let i = 0; i < CHAMPAGNE_BUBBLE_SEEDS.length; i += 1) {
    const seed = CHAMPAGNE_BUBBLE_SEEDS[i];
    if (!seed) continue;
    const t = reducedMotion ? seed.phase : (seed.phase + ambientSec * seed.speed) % 1;
    const bx = seed.xRatio * w + Math.sin(t * Math.PI * 3 + i) * seed.drift;
    const by = h - t * (h + 40);
    const alpha = Math.sin(t * Math.PI) * 0.42;
    if (alpha <= 0.02) continue;
    const color = seed.goldTone ? palette.accentBright : palette.rayColor;
    canvas.drawCircle(bx, by, seed.radius, makeFillPaint(color, alpha, BlendMode.Plus));
  }
}

export function drawVipLoungeStaticBackdrop(
  canvas: SkCanvas,
  palette: SlotPalette,
  isVitaActive: boolean,
): void {
  const w = SLOT_CANVAS_WIDTH;
  const h = SLOT_CANVAS_HEIGHT;

  const baseShader = createLinearShader(0, 0, 0, h, palette.curtainStops);
  canvas.drawRect(Skia.XYWHRect(0, 0, w, h), makeFillPaint(baseShader));

  const pleatCount = 12;
  const pleatW = w / pleatCount;
  for (let i = 0; i < pleatCount; i += 1) {
    const px = i * pleatW;
    const pleatShader = createLinearShader(px, 0, px + pleatW, 0, [
      "#0501046e",
      "#ffffff12",
      "#0501045c",
    ]);
    canvas.drawRect(Skia.XYWHRect(px, 0, pleatW, h), makeFillPaint(pleatShader));
  }

  for (let i = 0; i < BACKGROUND_KISS_PLACEMENTS.length; i += 1) {
    const placement = BACKGROUND_KISS_PLACEMENTS[i];
    if (!placement) continue;
    drawKissMarkPlacement(canvas, placement, isVitaActive);
  }
}

export function drawVipLoungeAmbientEffects(
  canvas: SkCanvas,
  palette: SlotPalette,
  ambientSec: number,
  reducedMotion: boolean,
  hasTopPill: boolean,
): void {
  "worklet";
  const cab = SLOT_LAYOUT.cabinet;
  const cabRRect = Skia.RRectXY(Skia.XYWHRect(cab.x, cab.y, cab.w, cab.h), 32, 32);

  canvas.save();
  canvas.clipRRect(cabRRect, ClipOp.Difference, true);
  if (hasTopPill) {
    const pill = SLOT_LAYOUT.topPill;
    const pillRRect = Skia.RRectXY(
      Skia.XYWHRect(pill.x, pill.y, pill.w, pill.h),
      pill.h * 0.5,
      pill.h * 0.5,
    );
    canvas.clipRRect(pillRRect, ClipOp.Difference, true);
  }
  drawChandelierRays(canvas, palette, ambientSec, reducedMotion);
  drawChampagneBubbles(canvas, palette, ambientSec, reducedMotion);
  canvas.restore();
}
