import {
  BlendMode,
  ClipOp,
  createPicture,
  type SkCanvas,
  Skia,
  type SkPath,
  type SkPicture,
  type SkShader,
} from "@shopify/react-native-skia";
import { getChipIdsForBetAmount } from "@/domain/chips/betMotion";
import { CHIP_VALUES, type ChipColorIndex } from "@/domain/chips/betMotion.data";
import {
  CHIP_PALETTES,
  type ChipPalette,
  SIDE_STRIPE_METALLIC_STOPS,
  SILVER_PALETTE,
} from "./palette.data";
import {
  type CasinoSkiaFonts,
  createConicShader,
  createLinearShader,
  createMetalShader,
  createRadialShader,
  drawCenteredTextSkia,
  drawGlowSkia,
  makeFillPaint,
  makeStrokePaint,
  RAD_TO_DEG,
} from "./skiaPrimitives";

const TAU = Math.PI * 2;

function drawDisk(
  canvas: SkCanvas,
  radius: number,
  colorOrShader: string | SkShader,
  alpha: number,
): void {
  "worklet";
  canvas.drawCircle(0, 0, radius, makeFillPaint(colorOrShader, alpha));
}

function drawRing(
  canvas: SkCanvas,
  radius: number,
  strokeWidth: number,
  colorOrShader: string | SkShader,
  alpha: number,
): void {
  "worklet";
  canvas.drawCircle(0, 0, radius, makeStrokePaint(colorOrShader, strokeWidth, alpha));
}

function drawWedge(
  canvas: SkCanvas,
  angleRad: number,
  halfWidthRad: number,
  innerRadius: number,
  outerRadius: number,
  colorOrShader: string | SkShader,
  alpha: number,
): void {
  "worklet";
  const startDeg = (angleRad - halfWidthRad) * RAD_TO_DEG;
  const sweepDeg = halfWidthRad * 2 * RAD_TO_DEG;
  const outerRect = Skia.XYWHRect(-outerRadius, -outerRadius, outerRadius * 2, outerRadius * 2);
  const innerRect = Skia.XYWHRect(-innerRadius, -innerRadius, innerRadius * 2, innerRadius * 2);

  const builder = Skia.PathBuilder.Make();
  builder.arcToOval(outerRect, startDeg, sweepDeg, true);
  builder.arcToOval(innerRect, startDeg + sweepDeg, -sweepDeg, false);
  builder.close();
  canvas.drawPath(builder.detach(), makeFillPaint(colorOrShader, alpha));
}

function drawSideBand(
  canvas: SkCanvas,
  topY: number,
  bottomY: number,
  tiltRatio: number,
  colorOrShader: string | SkShader,
  alpha: number,
  startRad = 0,
  endRad = Math.PI,
): void {
  "worklet";
  const safeTilt = Math.max(0.001, Math.abs(tiltRatio));
  const verticalRadius = 100 * safeTilt;
  const topRect = Skia.XYWHRect(-100, topY - verticalRadius, 200, verticalRadius * 2);
  const bottomRect = Skia.XYWHRect(-100, bottomY - verticalRadius, 200, verticalRadius * 2);
  const startDeg = startRad * RAD_TO_DEG;
  const sweepDeg = (endRad - startRad) * RAD_TO_DEG;

  const builder = Skia.PathBuilder.Make();
  builder.arcToOval(topRect, startDeg, sweepDeg, true);
  builder.arcToOval(bottomRect, startDeg + sweepDeg, -sweepDeg, false);
  builder.close();
  canvas.drawPath(builder.detach(), makeFillPaint(colorOrShader, alpha));
}

function drawChipSide(
  canvas: SkCanvas,
  chipIndex: ChipColorIndex,
  spinAngle: number,
  thickness: number,
  tiltRatio: number,
  lightAngle: number,
  alpha: number,
): void {
  "worklet";
  const [base, dark, mid, core, highlight, lightest] = CHIP_PALETTES[chipIndex];
  const shiftX = Math.sin(lightAngle) * 23;
  const bodyShader = createLinearShader(-107 + shiftX, 0, 108 + shiftX, 0, [
    dark,
    mid,
    core,
    highlight,
    mid,
    dark,
    base,
    dark,
    mid,
    core,
    dark,
    base,
    core,
    mid,
    dark,
  ]);
  drawSideBand(canvas, -1, thickness + 1, tiltRatio, bodyShader, alpha);

  const stripeShader =
    chipIndex === 0 ? base : createLinearShader(-100, 0, 100, 0, SIDE_STRIPE_METALLIC_STOPS);
  for (let slot = -3; slot < 12; slot += 1) {
    const angle = (slot * TAU) / 8 + spinAngle;
    if (angle < -0.3 || angle > Math.PI + 0.3) continue;
    const fromRad = Math.max(0, angle - 0.145);
    const toRad = Math.min(Math.PI, angle + 0.145);
    if (fromRad < toRad) {
      drawSideBand(canvas, -1, thickness, tiltRatio, stripeShader, alpha, fromRad, toRad);
    }
  }

  drawSideBand(canvas, thickness * 0.1, thickness * 0.29, tiltRatio, "#01051165", alpha);
  drawSideBand(canvas, thickness * 0.78, thickness, tiltRatio, "#05051493", alpha);
  drawSideBand(
    canvas,
    thickness * 0.73,
    thickness * 0.79,
    tiltRatio,
    createLinearShader(-100, 0, 100, 0, [dark, lightest, core, dark, mid, highlight, dark]),
    alpha,
  );
  drawSideBand(
    canvas,
    -0.5,
    thickness * 0.07,
    tiltRatio,
    createLinearShader(-100, 0, 100, 0, [dark, highlight, "#ffffff", mid, core, highlight, dark]),
    alpha,
  );
}

function drawChipLettering(
  canvas: SkCanvas,
  chipIndex: ChipColorIndex,
  palette: ChipPalette,
  compact: boolean,
  alpha: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): void {
  "worklet";
  const lightest = palette[5];
  const isWhiteChip = chipIndex === 0;
  const inkColor = isWhiteChip ? "#0a1524" : "#ffffff";
  const valueText = String(CHIP_VALUES[chipIndex]);
  const valueFont = compact ? fonts.chipValueCompact : fonts.chipValueFull;

  drawCenteredTextSkia(canvas, valueText, 0, 6, valueFont, makeFillPaint("#00000055", alpha), 112);
  const textPaint = isWhiteChip
    ? makeFillPaint("#08101b", alpha)
    : makeFillPaint(createLinearShader(-13, -20, 18, 32, ["#ffffff", lightest, "#ffffff"]), alpha);
  drawCenteredTextSkia(canvas, valueText, 0, 3, valueFont, textPaint, 112);

  if (compact) return;

  const ornamentAlpha = alpha * 0.9;
  if (spadePath) {
    canvas.save();
    canvas.translate(0, -41);
    canvas.scale(0.52, 0.52);
    canvas.drawPath(spadePath, makeFillPaint(inkColor, ornamentAlpha));
    canvas.restore();
  }

  const labelPaint = makeFillPaint(inkColor, ornamentAlpha);
  const brandLetters = "PINZORO";
  for (let index = 0; index < brandLetters.length; index += 1) {
    const letter = brandLetters[index];
    if (!letter) continue;
    canvas.save();
    canvas.rotate((3 - index) * 0.16 * RAD_TO_DEG, 0, 0);
    drawCenteredTextSkia(canvas, letter, 0, 44, fonts.chipArcLabel, labelPaint);
    canvas.restore();
  }
}

function drawChipFaceSpeculars(
  canvas: SkCanvas,
  reflectionAngle: number,
  lightestColor: string,
  compact: boolean,
  alpha: number,
): void {
  "worklet";
  if (!compact) {
    const causticAngle = reflectionAngle * 0.86 - 2.5;
    const clipCircle = Skia.Path.Circle(0, 0, 99);
    const causticPairs: readonly (readonly [number, number])[] = [
      [causticAngle, 0.26],
      [causticAngle + Math.PI, 0.12],
    ];
    for (const [angle, strength] of causticPairs) {
      canvas.save();
      canvas.rotate(angle * RAD_TO_DEG, 0, 0);
      canvas.clipPath(clipCircle, ClipOp.Intersect, true);
      drawGlowSkia(canvas, 94, 0, 32, 50, lightestColor, strength * alpha, 0, BlendMode.Screen);
      drawGlowSkia(canvas, 97, 0, 6, 30, "#ffffff", 0.45 * alpha, 0, BlendMode.Screen);
      canvas.restore();
    }
  }

  const highlightBase = reflectionAngle * 0.74 - 2.19;
  for (const angle of [highlightBase, highlightBase + Math.PI + 0.12]) {
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const tangent = angle + Math.PI * 0.5;
    drawGlowSkia(
      canvas,
      92 * cosA,
      92 * sinA,
      42,
      12,
      lightestColor,
      0.89 * alpha,
      tangent,
      BlendMode.Screen,
    );
    drawGlowSkia(
      canvas,
      94 * cosA,
      94 * sinA,
      26,
      9,
      "#ecfaff",
      0.62 * alpha,
      tangent,
      BlendMode.Screen,
    );
    drawGlowSkia(
      canvas,
      71 * Math.cos(angle + 0.3),
      71 * Math.sin(angle + 0.3),
      22,
      5,
      "#ecfaff",
      0.88 * alpha,
      tangent + 0.3,
      BlendMode.Screen,
    );
    drawGlowSkia(
      canvas,
      98 * cosA,
      98 * sinA,
      21,
      4.1,
      "#ffffff",
      0.95 * alpha,
      tangent,
      BlendMode.Screen,
    );
  }
}

function drawChipMedallion(
  canvas: SkCanvas,
  chipIndex: ChipColorIndex,
  palette: ChipPalette,
  innerRadius: number,
  lightAngle: number,
  reflectionAngle: number,
  compact: boolean,
  alpha: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): void {
  "worklet";
  const [base, dark, mid, core, highlight, lightest] = palette;
  let stop0 = core;
  let stop1 = mid;
  let stop2 = dark;
  if (chipIndex === 0) {
    stop0 = lightest;
    stop1 = highlight;
    stop2 = core;
  } else if (chipIndex === 5) {
    stop0 = mid;
    stop1 = dark;
    stop2 = base;
  }

  canvas.save();
  canvas.clipPath(Skia.Path.Circle(0, 0, innerRadius), ClipOp.Intersect, true);
  drawDisk(
    canvas,
    innerRadius,
    createRadialShader(17 * lightAngle, -33, 133, [stop0, stop1, stop2]),
    alpha,
  );

  if (!compact) {
    const guillochePaint = makeStrokePaint(highlight, 0.6, alpha * 0.31);
    const ovalRect = Skia.XYWHRect(2, -9, 64, 18);
    canvas.save();
    for (let index = 0; index < 72; index += 1) {
      canvas.rotate(5, 0, 0);
      canvas.drawOval(ovalRect, guillochePaint);
    }
    canvas.restore();
    drawRing(canvas, 58, 1, highlight, alpha);
  }

  canvas.save();
  canvas.rotate((-0.37 + reflectionAngle * 0.38) * RAD_TO_DEG, 0, 0);
  canvas.save();
  canvas.translate(0, -91);
  canvas.rotate(-0.1 * RAD_TO_DEG, 0, 0);
  canvas.drawOval(
    Skia.XYWHRect(-112, -66, 224, 132),
    makeFillPaint(createLinearShader(0, 21, 0, 69, ["#ffffff00", "#ffffff14", "#ffffff33"]), alpha),
  );
  canvas.restore();
  canvas.restore();

  drawChipLettering(canvas, chipIndex, palette, compact, alpha, fonts, spadePath);
  canvas.restore();
}

function drawChipFace(
  canvas: SkCanvas,
  chipIndex: ChipColorIndex,
  spinAngle: number,
  compact: boolean,
  lightAngle: number,
  alpha: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): void {
  "worklet";
  const palette = CHIP_PALETTES[chipIndex];
  const [base, dark, mid, core, highlight, lightest] = palette;
  const reflectionAngle = lightAngle * 0.72 - spinAngle;
  const metalPalette = chipIndex === 5 ? palette : SILVER_PALETTE;
  const primaryMetal = createMetalShader(reflectionAngle - 1.22, metalPalette);
  const bezelMetal = createMetalShader(reflectionAngle - 2, metalPalette);
  const dirX = Math.cos(reflectionAngle - 2.5);
  const dirY = Math.sin(reflectionAngle - 2.5);
  const directionalPaint = (colors: readonly string[]) =>
    createLinearShader(dirX * 98, dirY * 98, -dirX * 98, -dirY * 98, colors);

  const glossShader = createConicShader(reflectionAngle, [
    dark,
    mid,
    highlight,
    lightest,
    core,
    base,
    mid,
    highlight,
    core,
    mid,
    base,
    dark,
    highlight,
    lightest,
    core,
    dark,
    base,
    core,
    mid,
    dark,
  ]);

  drawDisk(canvas, 100, primaryMetal, alpha);
  drawDisk(canvas, 98, directionalPaint([lightest, core, mid, base, mid, core, highlight]), alpha);
  drawRing(canvas, 96, 1.2, glossShader, alpha);
  drawDisk(canvas, 94.5, directionalPaint([core, mid, dark, mid, core, dark]), alpha);
  drawDisk(canvas, 99, bezelMetal, alpha);
  drawDisk(canvas, 94, directionalPaint([highlight, core, mid, mid, dark, mid]), alpha);
  drawRing(canvas, 93, 1, base, alpha);

  const inlayColor = chipIndex === 0 ? base : "#f6f5f0";
  for (let slot = 0; slot < 8; slot += 1) {
    const angle = (slot * TAU) / 8;
    drawWedge(canvas, angle, 0.144, 69, 99, bezelMetal, alpha);
    drawWedge(canvas, angle, 0.093, 71, 98, inlayColor, alpha);
    if (!compact) {
      drawWedge(canvas, angle, 0.013, 70, 98, primaryMetal, alpha);
      drawWedge(canvas, angle + 0.395, 0.035, 78, 89, bezelMetal, alpha);
    }
  }
  drawRing(canvas, 75, 2, base, alpha);
  drawRing(canvas, 71, 7, bezelMetal, alpha);
  drawRing(canvas, 66, 3, base, alpha);

  const innerRadius = compact ? 70 : 64;
  drawDisk(canvas, innerRadius, directionalPaint([highlight, core, mid, dark, base]), alpha);
  drawChipMedallion(
    canvas,
    chipIndex,
    palette,
    innerRadius,
    lightAngle,
    reflectionAngle,
    compact,
    alpha,
    fonts,
    spadePath,
  );
  drawRing(canvas, innerRadius, 0.9, bezelMetal, alpha);
  drawChipFaceSpeculars(canvas, reflectionAngle, lightest, compact, alpha);
}

export interface DrawChipParams {
  readonly chipIndex: ChipColorIndex;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly pitch: number;
  readonly spin?: number;
  readonly roll?: number;
  readonly light?: number;
  readonly compact?: boolean;
  readonly covered?: boolean;
  readonly alpha?: number;
}

export function drawChipSkia(
  canvas: SkCanvas,
  params: DrawChipParams,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): void {
  "worklet";
  const {
    chipIndex,
    x,
    y,
    radius,
    pitch,
    spin = 0,
    roll = 0,
    light = 0,
    compact = false,
    covered = false,
    alpha = 1,
  } = params;
  if (alpha <= 0.001) return;

  const clampedPitch = Math.max(-0.999, Math.min(0.999, pitch));
  const thickness = 21 * Math.sqrt(Math.max(0, 1 - clampedPitch * clampedPitch));

  canvas.save();
  canvas.translate(x, y);
  if (roll !== 0) canvas.rotate(roll * RAD_TO_DEG, 0, 0);
  const scaleFactor = radius / 100;
  canvas.scale(scaleFactor, scaleFactor);
  drawChipSide(canvas, chipIndex, spin, thickness, clampedPitch, light, alpha);

  const safePitch = Math.abs(clampedPitch) < 0.001 ? 0.001 : clampedPitch;
  canvas.scale(1, safePitch);
  if (spin !== 0) canvas.rotate(spin * RAD_TO_DEG, 0, 0);

  if (covered) {
    const palette = CHIP_PALETTES[chipIndex];
    drawDisk(canvas, 100, palette[1], alpha);
    drawRing(canvas, 99, 2, createMetalShader(light - spin, palette), alpha);
  } else {
    drawChipFace(canvas, chipIndex, spin, compact, light, alpha, fonts, spadePath);
  }
  canvas.restore();
}

export function drawChipGleamSkia(
  canvas: SkCanvas,
  centerX: number,
  centerY: number,
  radius: number,
  pitch: number,
  angleRad: number,
  strength: number,
  colorHex: string,
): void {
  "worklet";
  if (strength <= 0.001) return;
  canvas.save();
  canvas.translate(centerX, centerY);
  canvas.scale(radius / 100, (radius / 100) * pitch);
  canvas.rotate(angleRad * RAD_TO_DEG, 0, 0);
  drawGlowSkia(canvas, 98, 0, 24, 44, colorHex, 0.86 * strength, 0, BlendMode.Screen);
  drawGlowSkia(canvas, 98, 0, 4, 29, "#ffffff", strength, 0, BlendMode.Screen);
  drawGlowSkia(canvas, 71, 0, 13, 32, colorHex, 0.84 * strength, 0, BlendMode.Screen);
  drawGlowSkia(canvas, 70, 0, 3, 24, "#ffffff", strength, 0, BlendMode.Screen);
  canvas.restore();
}

export function createRackChipPicture(
  amount: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): SkPicture {
  const sortedIds = [...getChipIdsForBetAmount(amount)].sort((left, right) => left - right);
  const chipCount = sortedIds.length;

  return createPicture(
    (canvas) => {
      for (let index = 0; index < chipCount; index += 1) {
        const chipIndex = sortedIds[index];
        if (chipIndex === undefined) continue;
        const offset = index - (chipCount - 1) / 2;
        drawChipSkia(
          canvas,
          {
            chipIndex,
            x: 82 + offset * (chipCount > 4 ? 12 : 17),
            y: 55 - offset * 6,
            radius: 42,
            pitch: 0.8,
            spin: offset * 0.15,
            roll: offset * 0.061,
            light: 0.22,
            compact: true,
          },
          fonts,
          spadePath,
        );
      }
    },
    { width: 164, height: 110 },
  );
}

export function createSingleChipPicture(
  chipIndex: ChipColorIndex,
  stackDepth: number,
  fonts: CasinoSkiaFonts,
  spadePath: SkPath | null,
): SkPicture {
  const clampedDepth = Math.max(1, Math.min(3, stackDepth));

  return createPicture(
    (canvas) => {
      canvas.save();
      canvas.translate(54, 62);
      canvas.scale(1, 0.78);
      canvas.drawCircle(
        0,
        6,
        46,
        makeFillPaint(
          createRadialShader(0, 6, 46, ["#000000cc", "#00000088", "#00000022", "#00000000"]),
        ),
      );
      canvas.restore();

      for (let layer = 0; layer < clampedDepth; layer += 1) {
        const isTop = layer === clampedDepth - 1;
        drawChipSkia(
          canvas,
          {
            chipIndex,
            x: 52,
            y: 56 - layer * 9,
            radius: 42,
            pitch: 0.78,
            spin: (layer - 1) * 0.12,
            roll: 0,
            light: 0.25,
            compact: true,
            covered: !isTop,
          },
          fonts,
          spadePath,
        );
      }
    },
    { width: 104, height: 104 },
  );
}
