import { type SkCanvas, Skia, TileMode } from "@shopify/react-native-skia";
import {
  createLinearShader,
  createRadialShader,
  makeFillPaint,
} from "@/components/casino/skiaPrimitives";
import {
  DANGER_BLACK_NOISE_BARS,
  DANGER_FOG_CLOUD_SEEDS,
  DANGER_GRAY_NOISE_BARS,
  type DangerBannerCutinKind,
  type DangerNoiseBarSeed,
} from "@/domain/games/chinchiro/cutinMotion.data";
import { evaluateDangerNoiseFrame } from "@/domain/games/chinchiro/dangerCutinMotion";
import {
  DANGER_NOISE_PALETTES,
  type DangerNoisePalette,
} from "@/features/games/chinchiro/renderers/slot/cutinBannerVisuals.data";

function deterministicHash(step: number, index: number): number {
  "worklet";
  const raw = Math.sin(step * 12.9898 + index * 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

function drawScanlines(
  canvas: SkCanvas,
  width: number,
  height: number,
  pitchPx: number,
  color: string,
  alpha: number,
): void {
  "worklet";
  if (alpha <= 0.002 || pitchPx <= 0) return;
  const darkColor = Skia.Color("rgba(0, 0, 0, 0.72)");
  const lightColor = Skia.Color(`${color}3D`);
  const clearColor = Skia.Color("rgba(0, 0, 0, 0)");
  const shader = Skia.Shader.MakeLinearGradient(
    Skia.Point(0, 0),
    Skia.Point(0, pitchPx),
    [darkColor, darkColor, lightColor, lightColor, clearColor, clearColor],
    [0, 0.3, 0.32, 0.5, 0.52, 1],
    TileMode.Repeat,
  );
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), makeFillPaint(shader, alpha));
}

function resolveNoiseBarActivation(
  bar: DangerNoiseBarSeed,
  index: number,
  glitchStep: number,
  reducedMotion: boolean,
): number {
  "worklet";
  if (reducedMotion) {
    return index % 2 === 0 ? 0.9 : 0;
  }
  return deterministicHash(glitchStep + bar.phaseStep, index + 1);
}

function drawSingleNoiseBar(
  canvas: SkCanvas,
  width: number,
  height: number,
  bar: DangerNoiseBarSeed,
  index: number,
  glitchStep: number,
  intensity: number,
  palette: DangerNoisePalette,
  reducedMotion: boolean,
): void {
  "worklet";
  const activation = resolveNoiseBarActivation(bar, index, glitchStep, reducedMotion);
  if (activation < bar.threshold) return;
  const jitterY = reducedMotion
    ? 0
    : (deterministicHash(glitchStep * 3, index + 11) - 0.5) * height * 0.06;
  const jitterX = reducedMotion
    ? 0
    : (deterministicHash(glitchStep * 5, index + 23) - 0.5) * width * 0.18;
  const y = Math.max(0, Math.min(height - bar.heightPx, bar.yNorm * height + jitterY));
  const x = bar.xStartNorm * width + jitterX;
  const barW = bar.widthNorm * width;
  const barColor = bar.isCrimson ? palette.noiseBarCrimsonColor : palette.noiseBarLightColor;
  canvas.drawRect(
    Skia.XYWHRect(x, y, barW, bar.heightPx),
    makeFillPaint(barColor, bar.alpha * intensity),
  );
}

function drawNoiseBars(
  canvas: SkCanvas,
  width: number,
  height: number,
  bars: readonly DangerNoiseBarSeed[],
  glitchStep: number,
  intensity: number,
  palette: DangerNoisePalette,
  reducedMotion: boolean,
): void {
  "worklet";
  if (intensity <= 0.002) return;
  for (let i = 0; i < bars.length; i += 1) {
    const bar = bars[i];
    if (!bar) continue;
    drawSingleNoiseBar(
      canvas,
      width,
      height,
      bar,
      i,
      glitchStep,
      intensity,
      palette,
      reducedMotion,
    );
  }
}

function drawFogClouds(
  canvas: SkCanvas,
  width: number,
  bandCenterY: number,
  bandH: number,
  progress: number,
  alpha: number,
  palette: DangerNoisePalette,
  reducedMotion: boolean,
): void {
  "worklet";
  if (alpha <= 0.002) return;
  for (let i = 0; i < DANGER_FOG_CLOUD_SEEDS.length; i += 1) {
    const cloud = DANGER_FOG_CLOUD_SEEDS[i];
    if (!cloud) continue;
    const shiftX = reducedMotion ? 0 : (progress - 0.5) * cloud.driftX * width;
    const cx = cloud.xNorm * width + shiftX;
    const cy = bandCenterY + cloud.yNorm * bandH;
    const rx = cloud.rxNorm * width;
    const ry = cloud.ryNorm * bandH;
    canvas.save();
    canvas.translate(cx, cy);
    canvas.scale(rx, ry);
    const shader = createRadialShader(0, 0, 1, [
      palette.fogCloudHex,
      `${palette.fogCloudHex}44`,
      `${palette.fogCloudHex}00`,
    ]);
    canvas.drawCircle(0, 0, 1, makeFillPaint(shader, alpha * cloud.alpha));
    canvas.restore();
  }
}

function drawDangerGrayScene(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  palette: DangerNoisePalette,
): void {
  "worklet";
  const frame = evaluateDangerNoiseFrame("gray", elapsedMs, durationMs, reducedMotion);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const progress = Math.min(1, Math.max(0, elapsedMs / Math.max(1, durationMs)));

  if (frame.vignetteAlpha > 0.002) {
    const vignetteShader = createRadialShader(
      cx,
      cy,
      Math.max(width, height) * 0.72,
      palette.vignetteStops,
    );
    canvas.drawRect(
      Skia.XYWHRect(0, 0, width, height),
      makeFillPaint(vignetteShader, frame.vignetteAlpha),
    );
  }

  const bandH = Math.min(296, Math.max(210, height * 0.31));
  const bandCenterY = cy + frame.bandOffsetYNorm * height;
  const bandY = bandCenterY - bandH * 0.5;

  if (frame.bandAlpha > 0.002) {
    const fogBandShader = createLinearShader(0, bandY, 0, bandY + bandH, palette.bandStops);
    canvas.drawRect(
      Skia.XYWHRect(0, bandY, width, bandH),
      makeFillPaint(fogBandShader, frame.bandAlpha),
    );
    drawFogClouds(
      canvas,
      width,
      bandCenterY,
      bandH,
      progress,
      frame.bandAlpha,
      palette,
      reducedMotion,
    );
  }

  drawScanlines(canvas, width, height, 4.5, palette.scanlineColor, frame.scanlineAlpha);
  drawNoiseBars(
    canvas,
    width,
    height,
    DANGER_GRAY_NOISE_BARS,
    frame.glitchStep,
    frame.noiseIntensity,
    palette,
    reducedMotion,
  );
}

function drawDangerBlackScene(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  palette: DangerNoisePalette,
): void {
  "worklet";
  const frame = evaluateDangerNoiseFrame("black", elapsedMs, durationMs, reducedMotion);
  const cx = width * 0.5;
  const cy = height * 0.5;

  if (frame.blackoutAlpha > 0.002) {
    canvas.drawRect(
      Skia.XYWHRect(0, 0, width, height),
      makeFillPaint("#020103", frame.blackoutAlpha),
    );
    if (frame.blackoutScanFlashAlpha > 0.002) {
      canvas.drawRect(
        Skia.XYWHRect(0, cy - 1.5, width, 3),
        makeFillPaint(palette.noiseBarLightColor, frame.blackoutScanFlashAlpha * 0.65),
      );
      canvas.drawRect(
        Skia.XYWHRect(width * 0.12, cy - 0.5, width * 0.76, 1),
        makeFillPaint(palette.noiseBarCrimsonColor, frame.blackoutScanFlashAlpha),
      );
    }
    drawScanlines(canvas, width, height, 4, palette.scanlineColor, frame.scanlineAlpha);
    return;
  }

  if (frame.vignetteAlpha > 0.002) {
    const vignetteShader = createRadialShader(
      cx,
      cy,
      Math.max(width, height) * 0.68,
      palette.vignetteStops,
    );
    canvas.drawRect(
      Skia.XYWHRect(0, 0, width, height),
      makeFillPaint(vignetteShader, frame.vignetteAlpha),
    );
  }

  const bandH = Math.min(232, Math.max(174, height * 0.255));
  const bandCenterY = cy + frame.bandOffsetYNorm * height;
  const bandY = bandCenterY - bandH * 0.5;

  canvas.save();
  canvas.translate(frame.stutterOffsetX, frame.stutterOffsetY);

  if (frame.bandAlpha > 0.002) {
    const shutterOverdrawX = 24;
    const shutterShader = createLinearShader(0, bandY, 0, bandY + bandH, palette.bandStops);
    canvas.drawRect(
      Skia.XYWHRect(-shutterOverdrawX, bandY, width + shutterOverdrawX * 2, bandH),
      makeFillPaint(shutterShader, frame.bandAlpha),
    );

    if (frame.crimsonPulseAlpha > 0.002) {
      const crimsonShader = createRadialShader(cx, bandCenterY, width * 0.52, [
        `${palette.deepCrimsonGlowHex}CC`,
        `${palette.deepCrimsonGlowHex}52`,
        `${palette.deepCrimsonGlowHex}00`,
      ]);
      canvas.drawRect(
        Skia.XYWHRect(-shutterOverdrawX, bandY, width + shutterOverdrawX * 2, bandH),
        makeFillPaint(crimsonShader, frame.crimsonPulseAlpha * 0.55),
      );
    }

    const edgePaint = makeFillPaint(palette.edgeAccentColor, frame.bandAlpha * 0.88);
    canvas.drawRect(
      Skia.XYWHRect(-shutterOverdrawX, bandY, width + shutterOverdrawX * 2, 1.35),
      edgePaint,
    );
    canvas.drawRect(
      Skia.XYWHRect(-shutterOverdrawX, bandY + bandH - 1.35, width + shutterOverdrawX * 2, 1.35),
      edgePaint,
    );
  }

  canvas.restore();

  drawScanlines(canvas, width, height, 3.5, palette.scanlineColor, frame.scanlineAlpha);
  drawNoiseBars(
    canvas,
    width,
    height,
    DANGER_BLACK_NOISE_BARS,
    frame.glitchStep,
    frame.noiseIntensity,
    palette,
    reducedMotion,
  );
}

export function drawDangerNoiseCutinFrame(
  canvas: SkCanvas,
  width: number,
  height: number,
  kind: DangerBannerCutinKind,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const palette = DANGER_NOISE_PALETTES[kind];
  if (kind === "gray") {
    drawDangerGrayScene(canvas, width, height, elapsedMs, durationMs, reducedMotion, palette);
    return;
  }
  drawDangerBlackScene(canvas, width, height, elapsedMs, durationMs, reducedMotion, palette);
}
