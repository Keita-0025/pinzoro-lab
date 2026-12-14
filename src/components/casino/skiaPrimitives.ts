import {
  type BlendMode,
  matchFont,
  PaintStyle,
  type SkCanvas,
  type SkColor,
  type SkFont,
  Skia,
  type SkPaint,
  type SkPath,
  type SkShader,
  TileMode,
} from "@shopify/react-native-skia";
import { Platform } from "react-native";
import { type ChipPalette, SILVER_PALETTE } from "./palette.data";
import { CHIP_SPADE_SVG_PATH } from "./pinzoroSignature.data";

export const RAD_TO_DEG = 180 / Math.PI;

export interface CasinoSkiaFonts {
  readonly chipValueFull: SkFont;
  readonly chipValueCompact: SkFont;
  readonly chipArcLabel: SkFont;
  readonly betEyebrowWide: SkFont;
  readonly betEyebrowTall: SkFont;
  readonly betAmountWide: SkFont;
  readonly betAmountTall: SkFont;
  readonly breakdownWide: SkFont;
  readonly breakdownTall: SkFont;
}

let cachedFonts: CasinoSkiaFonts | null = null;
let cachedSpadePath: SkPath | null | undefined;

export function getSharedCasinoSkiaFonts(): CasinoSkiaFonts {
  if (cachedFonts) return cachedFonts;
  const serifFamily = Platform.select({ ios: "Times New Roman", default: "serif" });
  const displaySerifFamily = Platform.select({ ios: "Baskerville", default: "serif" });
  const sansFamily = Platform.select({ ios: "Helvetica Neue", default: "sans-serif" });

  cachedFonts = {
    chipValueFull: matchFont({ fontFamily: serifFamily, fontSize: 69, fontWeight: "bold" }),
    chipValueCompact: matchFont({ fontFamily: serifFamily, fontSize: 86, fontWeight: "bold" }),
    chipArcLabel: matchFont({ fontFamily: sansFamily, fontSize: 8, fontWeight: "800" }),
    betEyebrowWide: matchFont({ fontFamily: sansFamily, fontSize: 15, fontWeight: "500" }),
    betEyebrowTall: matchFont({ fontFamily: sansFamily, fontSize: 20, fontWeight: "500" }),
    betAmountWide: matchFont({ fontFamily: displaySerifFamily, fontSize: 74, fontWeight: "400" }),
    betAmountTall: matchFont({ fontFamily: displaySerifFamily, fontSize: 89, fontWeight: "400" }),
    breakdownWide: matchFont({ fontFamily: sansFamily, fontSize: 17, fontWeight: "500" }),
    breakdownTall: matchFont({ fontFamily: sansFamily, fontSize: 25, fontWeight: "500" }),
  };
  return cachedFonts;
}

export function getSharedChipSpadePath(): SkPath | null {
  if (cachedSpadePath !== undefined) return cachedSpadePath;
  cachedSpadePath = Skia.Path.MakeFromSVGString(CHIP_SPADE_SVG_PATH);
  return cachedSpadePath;
}

// Skia's CSS color parser rejects 4-digit #RGBA strings and falls back to black, so expand them.
function toSkiaColor(hex: string): SkColor {
  "worklet";
  if (hex.startsWith("#") && hex.length === 5) {
    const red = hex[1] ?? "0";
    const green = hex[2] ?? "0";
    const blue = hex[3] ?? "0";
    const alpha = hex[4] ?? "f";
    return Skia.Color(`#${red}${red}${green}${green}${blue}${blue}${alpha}${alpha}`);
  }
  return Skia.Color(hex);
}

export function createLinearShader(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: readonly string[],
): SkShader {
  "worklet";
  const colors = stops.map((stop) => toSkiaColor(stop));
  return Skia.Shader.MakeLinearGradient(
    Skia.Point(x0, y0),
    Skia.Point(x1, y1),
    colors,
    null,
    TileMode.Clamp,
  );
}

export function createRadialShader(
  centerX: number,
  centerY: number,
  radius: number,
  stops: readonly string[],
): SkShader {
  "worklet";
  const colors = stops.map((stop) => toSkiaColor(stop));
  return Skia.Shader.MakeRadialGradient(
    Skia.Point(centerX, centerY),
    Math.max(0.001, radius),
    colors,
    null,
    TileMode.Clamp,
  );
}

export function createConicShader(angleRad: number, stops: readonly string[]): SkShader {
  "worklet";
  const colors = stops.map((stop) => toSkiaColor(stop));
  const localMatrix = Skia.Matrix().rotate(angleRad);
  return Skia.Shader.MakeSweepGradient(0, 0, colors, null, TileMode.Clamp, localMatrix);
}

export function createMetalShader(
  angleRad: number,
  palette: ChipPalette = SILVER_PALETTE,
): SkShader {
  "worklet";
  const [base, dark, mid, core, highlight, lightest] = palette;
  return createConicShader(angleRad, [
    mid,
    core,
    lightest,
    highlight,
    mid,
    base,
    dark,
    lightest,
    core,
    dark,
    base,
    mid,
    core,
    lightest,
    lightest,
    dark,
    mid,
    highlight,
    base,
    dark,
    mid,
    core,
    highlight,
    lightest,
    core,
    dark,
    base,
    mid,
  ]);
}

export function makeFillPaint(
  colorOrShader: string | SkShader,
  alpha = 1,
  blendMode?: BlendMode,
): SkPaint {
  "worklet";
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(PaintStyle.Fill);
  if (typeof colorOrShader === "string") {
    paint.setColor(toSkiaColor(colorOrShader));
  } else {
    paint.setShader(colorOrShader);
  }
  if (alpha < 1) {
    paint.setAlphaf(Math.max(0, paint.getAlphaf() * alpha));
  }
  if (blendMode !== undefined) {
    paint.setBlendMode(blendMode);
  }
  return paint;
}

export function makeStrokePaint(
  colorOrShader: string | SkShader,
  strokeWidth: number,
  alpha = 1,
  blendMode?: BlendMode,
): SkPaint {
  "worklet";
  const paint = makeFillPaint(colorOrShader, alpha, blendMode);
  paint.setStyle(PaintStyle.Stroke);
  paint.setStrokeWidth(strokeWidth);
  return paint;
}

export function fillRectSkia(
  canvas: SkCanvas,
  x: number,
  y: number,
  width: number,
  height: number,
  colorOrShader: string | SkShader,
  alpha = 1,
): void {
  canvas.drawRect(Skia.XYWHRect(x, y, width, height), makeFillPaint(colorOrShader, alpha));
}

export function strokeLineSkia(
  canvas: SkCanvas,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  colorOrShader: string | SkShader,
  width = 1,
  alpha = 1,
): void {
  canvas.drawLine(x0, y0, x1, y1, makeStrokePaint(colorOrShader, width, alpha));
}

export function fillPolygonSkia(
  canvas: SkCanvas,
  points: readonly (readonly [number, number])[],
  colorOrShader: string | SkShader,
  alpha = 1,
): void {
  const skPoints = points.map(([px, py]) => Skia.Point(px, py));
  const path = Skia.Path.Polygon(skPoints, true);
  canvas.drawPath(path, makeFillPaint(colorOrShader, alpha));
}

export function drawGlowSkia(
  canvas: SkCanvas,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  baseHex: string,
  alpha = 1,
  angleRad = 0,
  blendMode?: BlendMode,
): void {
  "worklet";
  if (alpha <= 0.001 || radiusX <= 0 || radiusY <= 0) return;
  canvas.save();
  canvas.translate(centerX, centerY);
  if (angleRad !== 0) {
    canvas.rotate(angleRad * RAD_TO_DEG, 0, 0);
  }
  canvas.scale(radiusX, radiusY);
  const shader = createRadialShader(0, 0, 1, [
    baseHex,
    `${baseHex}55`,
    `${baseHex}14`,
    `${baseHex}00`,
  ]);
  const paint = makeFillPaint(shader, alpha, blendMode);
  canvas.drawCircle(0, 0, 1, paint);
  canvas.restore();
}

export function drawTwinkleSkia(
  canvas: SkCanvas,
  x: number,
  y: number,
  radius: number,
  colorHex: string,
  alpha: number,
): void {
  "worklet";
  if (alpha <= 0.001) return;
  drawGlowSkia(canvas, x, y, radius * 1.22, radius * 1.22, colorHex, 0.51 * alpha);
  drawGlowSkia(canvas, x, y, radius * 0.21, radius, colorHex, alpha);
  drawGlowSkia(canvas, x, y, radius * 0.99, radius * 0.13, colorHex, alpha);
  canvas.drawCircle(x, y, radius * 0.06, makeFillPaint("#fffde1", alpha));
}

export function drawCenteredTextSkia(
  canvas: SkCanvas,
  text: string,
  centerX: number,
  centerY: number,
  font: SkFont,
  paint: SkPaint,
  maxWidth?: number,
): void {
  "worklet";
  const glyphIds = font.getGlyphIDs(text);
  const glyphWidths = font.getGlyphWidths(glyphIds);
  let advanceWidth = 0;
  for (let index = 0; index < glyphWidths.length; index += 1) {
    advanceWidth += glyphWidths[index] ?? 0;
  }
  const metrics = font.getMetrics();
  const baselineY = centerY - (metrics.ascent + metrics.descent) * 0.5;

  if (maxWidth !== undefined && advanceWidth > maxWidth && advanceWidth > 0) {
    const scaleX = maxWidth / advanceWidth;
    canvas.save();
    canvas.translate(centerX, baselineY);
    canvas.scale(scaleX, 1);
    canvas.drawText(text, -advanceWidth * 0.5, 0, paint, font);
    canvas.restore();
    return;
  }

  canvas.drawText(text, centerX - advanceWidth * 0.5, baselineY, paint, font);
}
