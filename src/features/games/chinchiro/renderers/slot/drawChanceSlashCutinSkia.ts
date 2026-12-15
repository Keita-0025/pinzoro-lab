import { BlendMode, ClipOp, type SkCanvas, Skia, TileMode } from "@shopify/react-native-skia";
import {
  createLinearShader,
  createRadialShader,
  drawGlowSkia,
  makeFillPaint,
  makeStrokePaint,
} from "@/components/casino/skiaPrimitives";
import {
  evaluateChanceSlashFrame,
  resolveChanceBandHeight,
  resolveSecondaryBandStartX,
} from "@/domain/games/chinchiro/cutinMotion";
import {
  CHANCE_SECONDARY_BAND_SEEDS,
  CHANCE_SLASH_TIER_SPECS,
  CHANCE_SPARK_SEEDS,
  CHANCE_SPEED_LINE_SEEDS,
  type ChanceCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import {
  CHANCE_SLASH_PALETTES,
  type ChanceSlashPalette,
  RAINBOW_SLASH_PRISM_STOPS,
} from "@/features/games/chinchiro/renderers/slot/cutinBannerVisuals.data";

function wrapUnit(value: number): number {
  "worklet";
  const mod = value % 1;
  return mod < 0 ? mod + 1 : mod;
}

function drawVignette(
  canvas: SkCanvas,
  width: number,
  height: number,
  palette: ChanceSlashPalette,
  alpha: number,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const radius = Math.max(width, height) * 0.76;
  const shader = createRadialShader(cx, cy, radius, palette.vignetteStops);
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), makeFillPaint(shader, alpha));
}

function drawShockwaveRing(
  canvas: SkCanvas,
  cx: number,
  cy: number,
  maxRadius: number,
  progress: number,
  alpha: number,
  palette: ChanceSlashPalette,
): void {
  "worklet";
  if (alpha <= 0.002 || progress <= 0) return;
  const radius = Math.max(12, maxRadius * (0.12 + 0.88 * progress));
  const outerWidth = Math.max(2, (1 - progress) * 20);
  const coreWidth = Math.max(1.2, (1 - progress) * 4.5);

  canvas.drawCircle(
    cx,
    cy,
    radius,
    makeStrokePaint(palette.bladeGlowColor, outerWidth, alpha * 0.34, BlendMode.Plus),
  );
  canvas.drawCircle(
    cx,
    cy,
    radius,
    makeStrokePaint(palette.shockwaveColor, coreWidth, alpha * 0.92, BlendMode.Plus),
  );
}

function drawSecondaryBands(
  canvas: SkCanvas,
  diagW: number,
  bandH: number,
  count: number,
  slideNorm: number,
  alpha: number,
  palette: ChanceSlashPalette,
  reducedMotion: boolean,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  const limit = Math.min(count, CHANCE_SECONDARY_BAND_SEEDS.length);
  const segLen = diagW * 0.62;
  const unitShader = createLinearShader(0, 0, 1, 0, [
    "rgba(255,255,255,0)",
    palette.secondaryEdgeColor,
    palette.secondaryBandColor,
    "rgba(255,255,255,0)",
  ]);
  const paint = makeFillPaint(unitShader, alpha, BlendMode.Plus);
  const unitRect = Skia.XYWHRect(0, -0.5, 1, 1);

  for (let i = 0; i < limit; i += 1) {
    const seed = CHANCE_SECONDARY_BAND_SEEDS[i];
    if (!seed) continue;
    const y = seed.side * bandH * seed.gapRatio;
    const xStart = resolveSecondaryBandStartX(
      diagW,
      segLen,
      slideNorm,
      seed.speedScale,
      reducedMotion,
    );
    paint.setAlphaf(Math.max(0, Math.min(1, alpha * seed.alpha)));
    canvas.save();
    canvas.translate(xStart, y);
    canvas.scale(segLen, seed.thicknessPx);
    canvas.drawRect(unitRect, paint);
    canvas.restore();
  }
}

function drawEdgeBladeLine(
  canvas: SkCanvas,
  diagW: number,
  y: number,
  glowWidth: number,
  coreThickness: number,
  alpha: number,
  palette: ChanceSlashPalette,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  const halfW = diagW * 0.5;
  const glowShader = createLinearShader(0, y - glowWidth * 0.5, 0, y + glowWidth * 0.5, [
    "rgba(255,255,255,0)",
    palette.bladeGlowColor,
    "rgba(255,255,255,0)",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(-halfW, y - glowWidth * 0.5, diagW, glowWidth),
    makeFillPaint(glowShader, alpha * 0.56, BlendMode.Plus),
  );
  const coreShader = createLinearShader(-halfW, y, halfW, y, [
    "rgba(255,255,255,0)",
    palette.bladeGlowColor,
    palette.bladeCoreColor,
    palette.bladeCoreColor,
    palette.bladeGlowColor,
    "rgba(255,255,255,0)",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(-halfW, y - coreThickness * 0.5, diagW, coreThickness),
    makeFillPaint(coreShader, alpha, BlendMode.Plus),
  );
}

function drawSpeedLines(
  canvas: SkCanvas,
  diagW: number,
  bandH: number,
  count: number,
  streamPhase: number,
  alpha: number,
  palette: ChanceSlashPalette,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  const limit = Math.min(count, CHANCE_SPEED_LINE_SEEDS.length);
  const halfW = diagW * 0.5;
  const primaryPaint = makeFillPaint(
    createLinearShader(0, 0, 1, 0, [
      "rgba(255,255,255,0)",
      palette.speedLinePrimaryColor,
      "rgba(255,255,255,0)",
    ]),
    alpha,
    BlendMode.Plus,
  );
  const brightPaint = makeFillPaint(
    createLinearShader(0, 0, 1, 0, [
      "rgba(255,255,255,0)",
      palette.speedLineBrightColor,
      "rgba(255,255,255,0)",
    ]),
    alpha,
    BlendMode.Plus,
  );
  const unitRect = Skia.XYWHRect(0, -0.5, 1, 1);

  for (let i = 0; i < limit; i += 1) {
    const seed = CHANCE_SPEED_LINE_SEEDS[i];
    if (!seed) continue;
    const len = diagW * seed.lengthNorm;
    const travel = wrapUnit(seed.xOffset + streamPhase * seed.speedCycles);
    const xStart = -halfW - len + travel * (diagW + len);
    const y = seed.yNorm * bandH;
    const paint = seed.isBright ? brightPaint : primaryPaint;
    paint.setAlphaf(Math.max(0, Math.min(1, alpha * seed.alpha)));
    canvas.save();
    canvas.translate(xStart, y);
    canvas.scale(len, seed.thicknessPx);
    canvas.drawRect(unitRect, paint);
    canvas.restore();
  }
}

function drawSparks(
  canvas: SkCanvas,
  diagW: number,
  bandH: number,
  count: number,
  streamPhase: number,
  alpha: number,
  palette: ChanceSlashPalette,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  const limit = Math.min(count, CHANCE_SPARK_SEEDS.length);
  const halfW = diagW * 0.5;
  const primaryTailPaint = makeFillPaint(
    createLinearShader(-1, 0, 0, 0, ["rgba(255,255,255,0)", palette.sparkPrimaryColor]),
    alpha,
    BlendMode.Plus,
  );
  const altTailPaint = makeFillPaint(
    createLinearShader(-1, 0, 0, 0, ["rgba(255,255,255,0)", palette.sparkAltColor]),
    alpha,
    BlendMode.Plus,
  );
  const headPaint = makeFillPaint(palette.bladeCoreColor, alpha, BlendMode.Plus);
  const unitTailRect = Skia.XYWHRect(-1, -0.5, 1, 1);

  for (let i = 0; i < limit; i += 1) {
    const seed = CHANCE_SPARK_SEEDS[i];
    if (!seed) continue;
    const travel = wrapUnit(seed.xOffset + streamPhase * seed.speedCycles);
    const x = -halfW + travel * diagW;
    const y = seed.yNorm * bandH;
    const twinkle = 0.45 + 0.55 * Math.sin(streamPhase * Math.PI * 10 + seed.phaseRad);
    const sparkAlpha = Math.max(0, Math.min(1, alpha * twinkle * 0.9));
    if (sparkAlpha <= 0.02) continue;
    const tailPaint = seed.useAltColor ? altTailPaint : primaryTailPaint;
    tailPaint.setAlphaf(sparkAlpha);
    headPaint.setAlphaf(sparkAlpha);
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(seed.lengthPx, seed.thicknessPx);
    canvas.drawRect(unitTailRect, tailPaint);
    canvas.restore();
    canvas.drawCircle(x, y, seed.thicknessPx * 0.72, headPaint);
  }
}

function drawRainbowPrismFlow(
  canvas: SkCanvas,
  diagW: number,
  halfH: number,
  streamPhase: number,
  alpha: number,
): void {
  "worklet";
  const periodW = diagW * 0.75;
  const offset = wrapUnit(streamPhase * 2.2) * periodW;
  const colors = RAINBOW_SLASH_PRISM_STOPS.map((stop) => Skia.Color(stop));
  const prismShader = Skia.Shader.MakeLinearGradient(
    Skia.Point(offset - periodW, -halfH * 0.4),
    Skia.Point(offset, halfH * 0.4),
    colors,
    null,
    TileMode.Repeat,
  );
  canvas.drawRect(
    Skia.XYWHRect(-diagW * 0.5, -halfH, diagW, halfH * 2),
    makeFillPaint(prismShader, alpha * 0.78, BlendMode.Plus),
  );
}

function drawLeadingOrExitFlash(
  canvas: SkCanvas,
  diagW: number,
  progress: number,
  alpha: number,
  glowWidth: number,
  palette: ChanceSlashPalette,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  const halfW = diagW * 0.5;
  const sweepW = diagW * (0.45 + 0.55 * progress);
  const headX = -halfW + progress * (diagW + sweepW * 0.35);
  const tailX = headX - sweepW;
  const glowH = glowWidth * (1.2 + alpha * 0.9);
  const glowShader = createLinearShader(tailX, 0, headX, 0, [
    "rgba(255,255,255,0)",
    palette.bladeGlowColor,
    palette.bladeCoreColor,
    "rgba(255,255,255,0)",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(tailX, -glowH * 0.5, sweepW, glowH),
    makeFillPaint(glowShader, alpha * 0.7, BlendMode.Plus),
  );
  canvas.drawRect(
    Skia.XYWHRect(-halfW, -2.5, diagW, 5),
    makeFillPaint(palette.bladeCoreColor, alpha * 0.96, BlendMode.Plus),
  );
  drawGlowSkia(
    canvas,
    Math.min(halfW * 0.55, headX - sweepW * 0.2),
    0,
    glowH * 1.9,
    glowH * 0.55,
    palette.bladeGlowColor,
    alpha * 0.75,
    0,
    BlendMode.Plus,
  );
}

export function drawChanceSlashCutinFrame(
  canvas: SkCanvas,
  width: number,
  height: number,
  kind: ChanceCutinKind,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  placement?: CutinBandPlacement | null,
): void {
  "worklet";
  const frame = evaluateChanceSlashFrame(kind, elapsedMs, durationMs, reducedMotion, placement);
  const tier = CHANCE_SLASH_TIER_SPECS[kind];
  const palette = CHANCE_SLASH_PALETTES[kind];
  const cx = width * 0.5;
  const cy = height * (0.5 + (placement?.offsetYNorm ?? 0));
  const diagW = Math.hypot(width, height) * 1.24;
  const halfW = diagW * 0.5;
  const bandH = resolveChanceBandHeight(kind, height);
  const halfH = Math.max(1.5, bandH * 0.5 * frame.bandScaleY);

  drawVignette(canvas, width, height, palette, frame.vignetteAlpha);

  canvas.save();
  canvas.translate(frame.shakeX, frame.shakeY);

  if (frame.shockwaveAlpha > 0.002) {
    drawShockwaveRing(
      canvas,
      cx,
      cy,
      Math.max(width, height) * 0.58,
      frame.shockwaveProgress,
      frame.shockwaveAlpha,
      palette,
    );
  }

  canvas.save();
  canvas.translate(cx, cy);
  canvas.rotate(frame.angleDeg, 0, 0);

  drawSecondaryBands(
    canvas,
    diagW,
    bandH,
    tier.secondaryBandCount,
    frame.secondarySlideNorm,
    frame.bandAlpha,
    palette,
    reducedMotion,
  );

  if (frame.bandAlpha > 0.002) {
    canvas.save();
    canvas.translate(frame.bandSlideNorm * diagW * 0.65, 0);
    const bandRect = Skia.XYWHRect(-halfW, -halfH, diagW, halfH * 2);
    canvas.clipRect(bandRect, ClipOp.Intersect, true);

    const baseShader = createLinearShader(0, -halfH, 0, halfH, palette.bandBaseStops);
    canvas.drawRect(bandRect, makeFillPaint(baseShader, frame.bandAlpha * 0.96));

    if (tier.isRainbow) {
      drawRainbowPrismFlow(canvas, diagW, halfH, frame.streamPhase, frame.bandAlpha);
    }

    drawGlowSkia(
      canvas,
      0,
      0,
      diagW * 0.36,
      halfH * 1.05,
      palette.innerGlowHex,
      frame.bandAlpha * 0.48,
      0,
      BlendMode.Plus,
    );

    drawSpeedLines(
      canvas,
      diagW,
      bandH,
      tier.speedLineCount,
      frame.streamPhase,
      frame.bandAlpha,
      palette,
    );
    drawSparks(canvas, diagW, bandH, tier.sparkCount, frame.streamPhase, frame.bandAlpha, palette);

    const shimmerW = bandH * 1.15;
    const shimmerX = -halfW - shimmerW + frame.shimmerProgress * (diagW + shimmerW * 2);
    canvas.save();
    canvas.translate(shimmerX, 0);
    canvas.skew(-0.34, 0);
    const shimmerShader = createLinearShader(0, 0, shimmerW, 0, palette.shimmerStops);
    canvas.drawRect(
      Skia.XYWHRect(0, -halfH * 1.4, shimmerW, halfH * 2.8),
      makeFillPaint(shimmerShader, frame.bandAlpha * 0.72, BlendMode.Plus),
    );
    canvas.restore();

    canvas.restore();

    if (frame.edgeBladeAlpha > 0.002) {
      canvas.save();
      canvas.translate(frame.bandSlideNorm * diagW * 0.65, 0);
      drawEdgeBladeLine(
        canvas,
        diagW,
        -halfH,
        tier.bladeGlowWidthPx,
        tier.bladeThicknessPx,
        frame.edgeBladeAlpha,
        palette,
      );
      drawEdgeBladeLine(
        canvas,
        diagW,
        halfH,
        tier.bladeGlowWidthPx,
        tier.bladeThicknessPx,
        frame.edgeBladeAlpha,
        palette,
      );
      canvas.restore();
    }
  }

  if (frame.bladeFlashAlpha > 0.002) {
    drawLeadingOrExitFlash(
      canvas,
      diagW,
      frame.bladeFlashProgress,
      frame.bladeFlashAlpha,
      tier.bladeGlowWidthPx,
      palette,
    );
  }

  if (frame.exitConvergenceAlpha > 0.002) {
    drawLeadingOrExitFlash(
      canvas,
      diagW,
      0.55,
      frame.exitConvergenceAlpha,
      tier.bladeGlowWidthPx * 0.9,
      palette,
    );
  }

  canvas.restore();
  canvas.restore();

  if (frame.flashBurstAlpha > 0.002) {
    canvas.drawRect(
      Skia.XYWHRect(0, 0, width, height),
      makeFillPaint(palette.flashBurstColor, frame.flashBurstAlpha, BlendMode.Plus),
    );
  }
}
