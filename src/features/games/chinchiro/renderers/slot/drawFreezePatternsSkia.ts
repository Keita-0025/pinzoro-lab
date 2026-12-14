import {
  BlendMode,
  ClipOp,
  FilterMode,
  MipmapMode,
  type SkCanvas,
  type SkImage,
  Skia,
  type SkRect,
  type SkRuntimeEffect,
  TileMode,
} from "@shopify/react-native-skia";
import {
  createLinearShader,
  drawGlowSkia,
  makeFillPaint,
  makeStrokePaint,
} from "@/components/casino/skiaPrimitives";
import {
  clamp01,
  drawAnimatedGoldSignature,
  easeOutCubic,
  type FreezeDrawRect,
  type FreezeSkiaResources,
} from "@/features/games/chinchiro/renderers/slot/drawFreezeSignatureSkia";
import {
  SIGNATURE_VIEWBOX,
  SMOKY_WINE_KISS_ALPHA,
} from "@/features/games/chinchiro/renderers/slot/freezeVisuals.data";
import {
  KISS_CENTER_X,
  KISS_CENTER_Y,
  KISS_VIEWBOX_HEIGHT,
  KISS_VIEWBOX_WIDTH,
} from "@/features/games/chinchiro/renderers/slot/slotKissMark.data";

const PITCH_BLACK = "#020103";

interface HipMotionParams {
  readonly revealT: number;
  readonly bounceSec: number;
  readonly decay: number;
  readonly jiggleAmp: number;
  readonly hipScale: number;
  readonly hipTiltRad: number;
  readonly endFade: number;
  readonly reducedMotion: boolean;
}

function resolveEndFade(elapsedMs: number, durationMs: number): number {
  "worklet";
  const fadeWindowMs = Math.min(240, durationMs * 0.25);
  const remaining = durationMs - elapsedMs;
  if (remaining >= fadeWindowMs) return 1;
  return clamp01(remaining / Math.max(1, fadeWindowMs));
}

function drawHeartbeatRing(
  canvas: SkCanvas,
  cx: number,
  cy: number,
  minDim: number,
  elapsedMs: number,
  blackoutEndMs: number,
  reducedMotion: boolean,
  endFade: number,
): void {
  "worklet";
  if (reducedMotion) {
    const quietAlpha = 0.14 * endFade * clamp01(elapsedMs / 180);
    canvas.drawCircle(cx, cy, minDim * 0.16, makeStrokePaint("#d8b062", 1.2, quietAlpha));
    return;
  }
  const beat1 = Math.exp(-(((elapsedMs - 180) / 82) ** 2));
  const beat2 = Math.exp(-(((elapsedMs - 390) / 96) ** 2)) * 0.85;
  const linger = elapsedMs > blackoutEndMs ? Math.max(0, 1 - (elapsedMs - blackoutEndMs) / 480) : 1;
  const pulse = Math.max(beat1, beat2) * linger;
  const radius =
    minDim * (0.11 + 0.09 * clamp01(elapsedMs / Math.max(1, blackoutEndMs)) + pulse * 0.035);
  const ringAlpha = Math.min(0.24, (0.04 + pulse * 0.2) * endFade);
  if (ringAlpha <= 0.002) return;

  drawGlowSkia(
    canvas,
    cx,
    cy,
    radius * 1.45,
    radius * 1.45,
    "#c99b49",
    ringAlpha * 0.65,
    0,
    BlendMode.Plus,
  );
  canvas.drawCircle(cx, cy, radius, makeStrokePaint("#f3d28c", 1.35, ringAlpha, BlendMode.Plus));
}

function drawKissStampOnSignature(
  canvas: SkCanvas,
  sigRect: FreezeDrawRect,
  elapsedMs: number,
  kissStartMs: number,
  reducedMotion: boolean,
  endFade: number,
  resources: FreezeSkiaResources,
): void {
  "worklet";
  if (elapsedMs < kissStartMs) return;
  const kissT = easeOutCubic((elapsedMs - kissStartMs) / (reducedMotion ? 260 : 480));
  const kissAlpha = (reducedMotion ? 0.3 : SMOKY_WINE_KISS_ALPHA) * kissT * endFade;
  if (kissAlpha <= 0.002) return;

  const kissPaint = Skia.Paint();
  kissPaint.setAlphaf(kissAlpha);
  const kissScale = (sigRect.width * 0.25) / KISS_VIEWBOX_WIDTH;
  canvas.save();
  canvas.translate(sigRect.x + sigRect.width * 0.91, sigRect.y + sigRect.height * 0.14);
  canvas.rotate(-17, 0, 0);
  canvas.scale(kissScale, kissScale);
  canvas.translate(-KISS_CENTER_X, -KISS_CENTER_Y);
  canvas.saveLayer(kissPaint, Skia.XYWHRect(0, 0, KISS_VIEWBOX_WIDTH, KISS_VIEWBOX_HEIGHT));
  canvas.drawPicture(resources.smokyWineKissPicture);
  canvas.restore();
  canvas.restore();
}

export function drawSignatureKissFrame(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  resources: FreezeSkiaResources,
): void {
  "worklet";
  const endFade = resolveEndFade(elapsedMs, durationMs);
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), makeFillPaint(PITCH_BLACK, endFade));

  const cx = width * 0.5;
  const cy = height * 0.49;
  const blackoutEndMs = reducedMotion ? 160 : 550;
  const sigEndMs = reducedMotion ? 560 : 1850;
  const kissStartMs = reducedMotion ? 360 : 1550;

  drawHeartbeatRing(
    canvas,
    cx,
    cy,
    Math.min(width, height),
    elapsedMs,
    blackoutEndMs,
    reducedMotion,
    endFade,
  );

  const sigW = Math.min(width * 0.82, 340);
  const sigH = sigW * (SIGNATURE_VIEWBOX.height / SIGNATURE_VIEWBOX.width);
  const sigRect: FreezeDrawRect = {
    x: cx - sigW * 0.5,
    y: cy - sigH * 0.5,
    width: sigW,
    height: sigH,
  };

  if (elapsedMs >= blackoutEndMs) {
    const rawSigT = clamp01((elapsedMs - blackoutEndMs) / Math.max(1, sigEndMs - blackoutEndMs));
    const sigProgress = reducedMotion ? 1 : easeOutCubic(rawSigT);
    const sigAlpha = (reducedMotion ? easeOutCubic(rawSigT) : 1) * endFade;
    const shimmerT = reducedMotion
      ? 0
      : clamp01((elapsedMs - kissStartMs) / Math.max(1, durationMs - kissStartMs - 140));
    drawGlowSkia(
      canvas,
      cx,
      cy,
      sigW * 0.56,
      sigH * 0.95,
      "#c5903c",
      0.18 * sigAlpha,
      0,
      BlendMode.Plus,
    );
    drawAnimatedGoldSignature(
      canvas,
      resources,
      sigRect,
      sigProgress,
      shimmerT,
      sigAlpha,
      reducedMotion,
    );
  }

  drawKissStampOnSignature(
    canvas,
    sigRect,
    elapsedMs,
    kissStartMs,
    reducedMotion,
    endFade,
    resources,
  );
}

function tryDrawHipRuntimeShader(
  canvas: SkCanvas,
  width: number,
  height: number,
  hipRect: FreezeDrawRect,
  hipImage: SkImage,
  hipRuntimeEffect: SkRuntimeEffect,
  motion: HipMotionParams,
): boolean {
  "worklet";
  try {
    const localMatrix = Skia.Matrix()
      .translate(hipRect.x, hipRect.y)
      .scale(
        hipRect.width / Math.max(1, hipImage.width()),
        hipRect.height / Math.max(1, hipImage.height()),
      );
    const imageShader = hipImage.makeShaderOptions(
      TileMode.Decal,
      TileMode.Decal,
      FilterMode.Linear,
      MipmapMode.None,
      localMatrix,
    );
    const uniforms: number[] = [
      width,
      height,
      hipRect.x,
      hipRect.y,
      hipRect.width,
      hipRect.height,
      0.48,
      0.36,
      0.48,
      0.36,
      0.54,
      motion.reducedMotion ? 0 : motion.bounceSec,
      0.16 + motion.revealT * 0.84,
      motion.bounceSec > 0 ? Math.exp(-motion.bounceSec * 3.2) * 0.32 : 0,
      motion.revealT * 0.45,
      motion.jiggleAmp,
      motion.bounceSec,
      motion.hipScale,
      motion.hipTiltRad,
      0,
      0,
      motion.revealT * motion.endFade,
    ];
    const runtimeShader = hipRuntimeEffect.makeShaderWithChildren(uniforms, [imageShader]);
    canvas.drawRect(
      Skia.XYWHRect(0, 0, width, height),
      makeFillPaint(runtimeShader, motion.endFade),
    );
    return true;
  } catch {
    return false;
  }
}

function drawHipFallbackImage(
  canvas: SkCanvas,
  width: number,
  height: number,
  hipRect: FreezeDrawRect,
  hipImage: SkImage,
  motion: HipMotionParams,
): void {
  "worklet";
  drawGlowSkia(
    canvas,
    width * 0.5,
    hipRect.y + hipRect.height * 0.36,
    width * 0.62,
    height * 0.38,
    "#8f1434",
    0.58 * motion.revealT * motion.endFade,
    0,
    BlendMode.Plus,
  );
  const cx = hipRect.x + hipRect.width * 0.5;
  const cy = hipRect.y + hipRect.height * 0.5;
  const wave = Math.sin(motion.bounceSec * 24) * motion.jiggleAmp;
  const squashX = motion.reducedMotion ? 1 : motion.hipScale * (1 + wave * 1.4);
  const squashY = motion.reducedMotion ? 1 : motion.hipScale * (1 - wave * 1.1);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setAlphaf(clamp01(motion.revealT * motion.endFade));

  canvas.save();
  canvas.translate(cx, cy);
  canvas.rotate((motion.hipTiltRad * 180) / Math.PI, 0, 0);
  canvas.scale(squashX, squashY);
  canvas.translate(-cx, -cy);
  const src: SkRect = Skia.XYWHRect(0, 0, hipImage.width(), hipImage.height());
  const dst: SkRect = Skia.XYWHRect(hipRect.x, hipRect.y, hipRect.width, hipRect.height);
  canvas.drawImageRect(hipImage, src, dst, paint);
  canvas.restore();
}

function resolveHipCloseupRect(width: number, height: number): FreezeDrawRect {
  "worklet";
  const side = Math.max(width * 1.38, Math.min(width * 1.62, height * 0.88));
  return {
    x: (width - side) * 0.5,
    y: height * 0.5 - side * 0.31,
    width: side,
    height: side,
  };
}

function drawHipBackdrop(
  canvas: SkCanvas,
  width: number,
  height: number,
  hipRect: FreezeDrawRect,
  hipImage: SkImage | null,
  hipRuntimeEffect: SkRuntimeEffect | null,
  motion: HipMotionParams,
): void {
  "worklet";
  const topFadeEnd = Math.max(height * 0.24, hipRect.y + hipRect.height * 0.2);
  const botStart = Math.max(0, hipRect.y + hipRect.height * 0.38);
  const botOpaque = Math.min(height, Math.max(botStart + 24, hipRect.y + hipRect.height * 0.475));

  if (hipImage) {
    canvas.save();
    canvas.clipRect(Skia.XYWHRect(0, 0, width, botOpaque), ClipOp.Intersect, false);
    const rendered =
      hipRuntimeEffect !== null &&
      tryDrawHipRuntimeShader(canvas, width, height, hipRect, hipImage, hipRuntimeEffect, motion);
    if (!rendered) {
      drawHipFallbackImage(canvas, width, height, hipRect, hipImage, motion);
    }
    canvas.restore();
  } else {
    drawGlowSkia(
      canvas,
      width * 0.5,
      height * 0.46,
      width * 0.62,
      height * 0.42,
      "#8f1434",
      0.58 * motion.revealT,
      0,
      BlendMode.Plus,
    );
  }

  const topVig = createLinearShader(0, 0, 0, topFadeEnd, ["#020103ff", "#020103cc", "#02010300"]);
  canvas.drawRect(Skia.XYWHRect(0, 0, width, topFadeEnd), makeFillPaint(topVig, 1));

  const botVig = createLinearShader(0, botStart, 0, botOpaque, [
    "#02010300",
    "#020103d8",
    "#020103ff",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(0, botStart, width, botOpaque - botStart),
    makeFillPaint(botVig, 1),
  );
  if (botOpaque < height) {
    canvas.drawRect(
      Skia.XYWHRect(0, botOpaque, width, height - botOpaque),
      makeFillPaint(PITCH_BLACK, 1),
    );
  }
}

function buildHipMotionParams(
  elapsedMs: number,
  blackoutMs: number,
  revealEndMs: number,
  sigEndMs: number,
  reducedMotion: boolean,
): HipMotionParams {
  "worklet";
  const revealT = easeOutCubic((elapsedMs - blackoutMs) / Math.max(1, revealEndMs - blackoutMs));
  const bounceSec = elapsedMs >= sigEndMs ? (elapsedMs - sigEndMs) * 0.001 : 0;
  const decay = bounceSec > 0 ? Math.exp(-bounceSec * 4.4) : 0;
  return {
    revealT,
    bounceSec,
    decay,
    jiggleAmp: reducedMotion || bounceSec <= 0 ? 0 : 0.036 * decay,
    hipScale: reducedMotion ? 1 : 1 + 0.025 * Math.sin(bounceSec * 22) * decay,
    hipTiltRad: reducedMotion ? 0 : Math.sin(bounceSec * 19) * 0.018 * decay,
    endFade: 1,
    reducedMotion,
  };
}

export function drawHipSignatureFrame(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  hipImage: SkImage | null,
  hipRuntimeEffect: SkRuntimeEffect | null,
  resources: FreezeSkiaResources,
): void {
  "worklet";
  const blackoutMs = reducedMotion ? 220 : 650;
  if (elapsedMs < blackoutMs) {
    canvas.drawRect(Skia.XYWHRect(0, 0, width, height), makeFillPaint(PITCH_BLACK, 1));
    return;
  }

  const endFade = resolveEndFade(elapsedMs, durationMs);
  if (endFade <= 0.002) return;

  const layerPaint = Skia.Paint();
  layerPaint.setAlphaf(endFade);
  canvas.saveLayer(layerPaint, Skia.XYWHRect(0, 0, width, height));
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), makeFillPaint(PITCH_BLACK, 1));

  const revealEndMs = reducedMotion ? 520 : 1150;
  const sigEndMs = reducedMotion ? 950 : 2250;
  const hipRect = resolveHipCloseupRect(width, height);
  const motion = buildHipMotionParams(elapsedMs, blackoutMs, revealEndMs, sigEndMs, reducedMotion);
  drawHipBackdrop(canvas, width, height, hipRect, hipImage, hipRuntimeEffect, motion);
  if (elapsedMs >= revealEndMs) {
    const rawSigT = clamp01((elapsedMs - revealEndMs) / Math.max(1, sigEndMs - revealEndMs));
    const sigProgress = reducedMotion ? 1 : easeOutCubic(rawSigT);
    const sigAlpha = reducedMotion ? easeOutCubic(rawSigT) : 1;
    const shimmerT =
      reducedMotion || elapsedMs < sigEndMs
        ? 0
        : clamp01((elapsedMs - sigEndMs) / Math.max(1, durationMs - sigEndMs - 140));
    const sigW = Math.min(width * 0.74, 304);
    const sigH = sigW * (SIGNATURE_VIEWBOX.height / SIGNATURE_VIEWBOX.width);
    const bounceOffsetY = reducedMotion ? 0 : Math.sin(motion.bounceSec * 22) * 3.5 * motion.decay;
    const sigCenterY = hipRect.y + hipRect.height * 0.355;
    const sigRect: FreezeDrawRect = {
      x: width * 0.5 - sigW * 0.5,
      y: sigCenterY - sigH * 0.5 + bounceOffsetY,
      width: sigW,
      height: sigH,
    };
    drawAnimatedGoldSignature(
      canvas,
      resources,
      sigRect,
      sigProgress,
      shimmerT,
      sigAlpha,
      reducedMotion,
    );
  }
  canvas.restore();
}
