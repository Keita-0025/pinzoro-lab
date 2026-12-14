import {
  BlendMode,
  ClipOp,
  type SkCanvas,
  type SkImage,
  Skia,
  type SkPath,
} from "@shopify/react-native-skia";
import {
  createLinearShader,
  makeFillPaint,
  makeStrokePaint,
} from "@/components/casino/skiaPrimitives";
import { clamp01 } from "@/features/games/chinchiro/renderers/slot/drawFreezeSignatureSkia";
import {
  SHATTER_CRACK_STAGE1_SEGMENTS,
  SHATTER_CRACK_STAGE2_SEGMENTS,
  SHATTER_SHARDS,
  type ShatterCrackSegment,
  type ShatterShardSpec,
} from "@/features/games/chinchiro/renderers/slot/freezeVisuals.data";

function drawSnapshotOrFallback(
  canvas: SkCanvas,
  width: number,
  height: number,
  snapshotImage: SkImage | null,
  alpha: number,
): void {
  "worklet";
  if (snapshotImage) {
    const imgW = Math.max(1, snapshotImage.width());
    const imgH = Math.max(1, snapshotImage.height());
    const imgAspect = imgW / imgH;
    const dstAspect = width / Math.max(1, height);
    let srcX = 0;
    let srcY = 0;
    let srcW = imgW;
    let srcH = imgH;
    if (imgAspect > dstAspect) {
      srcW = imgH * dstAspect;
      srcX = (imgW - srcW) * 0.5;
    } else {
      srcH = imgW / dstAspect;
      srcY = (imgH - srcH) * 0.5;
    }
    const src = Skia.XYWHRect(srcX, srcY, srcW, srcH);
    const dst = Skia.XYWHRect(0, 0, width, height);
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setAlphaf(clamp01(alpha));
    canvas.drawImageRect(snapshotImage, src, dst, paint);
    return;
  }

  const bgShader = createLinearShader(0, 0, width, height, ["#16040a", "#090104", "#21060f"]);
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), makeFillPaint(bgShader, alpha));
  const inset = Math.min(width, height) * 0.045;
  canvas.drawRect(
    Skia.XYWHRect(inset, inset, width - inset * 2, height - inset * 2),
    makeStrokePaint("#d4a456", 2.2, alpha * 0.72),
  );
}

function drawCrackSegments(
  canvas: SkCanvas,
  width: number,
  height: number,
  segments: readonly ShatterCrackSegment[],
  progress: number,
  alpha: number,
): void {
  "worklet";
  const clamped = clamp01(progress);
  if (clamped <= 0.001 || alpha <= 0.001) return;

  for (const seg of segments) {
    const x0 = seg[0] * width;
    const y0 = seg[1] * height;
    const x1 = x0 + (seg[2] * width - x0) * clamped;
    const y1 = y0 + (seg[3] * height - y0) * clamped;
    canvas.drawLine(
      x0,
      y0,
      x1,
      y1,
      makeStrokePaint("#f5d996", seg[4] * 2.4, alpha * 0.32, BlendMode.Plus),
    );
    canvas.drawLine(x0, y0, x1, y1, makeStrokePaint("#fffaf0", seg[4], alpha));
  }
}

function drawShatterPreBurst(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  stage2Ms: number,
  burstMs: number,
  reducedMotion: boolean,
  snapshotImage: SkImage | null,
): void {
  "worklet";
  const isStage2 = elapsedMs >= stage2Ms;
  let shakeAmp = 0;
  if (!reducedMotion) {
    shakeAmp = isStage2 ? 6.5 : 2.6;
  }
  const shakeX = shakeAmp > 0 ? Math.sin(elapsedMs * 0.24) * shakeAmp : 0;
  const shakeY = shakeAmp > 0 ? Math.cos(elapsedMs * 0.31) * shakeAmp * 0.7 : 0;

  canvas.save();
  canvas.translate(shakeX, shakeY);
  drawSnapshotOrFallback(canvas, width, height, snapshotImage, 1);

  const stage1T = clamp01(elapsedMs / Math.max(1, stage2Ms * 0.72));
  drawCrackSegments(canvas, width, height, SHATTER_CRACK_STAGE1_SEGMENTS, stage1T, 0.94);

  if (isStage2) {
    const stage2T = clamp01((elapsedMs - stage2Ms) / Math.max(1, (burstMs - stage2Ms) * 0.7));
    drawCrackSegments(canvas, width, height, SHATTER_CRACK_STAGE2_SEGMENTS, stage2T, 0.96);
    const flashT = 1 - clamp01((elapsedMs - stage2Ms) / 140);
    if (flashT > 0.01) {
      const flashAlpha = (reducedMotion ? 0.14 : 0.34) * flashT;
      canvas.drawRect(
        Skia.XYWHRect(0, 0, width, height),
        makeFillPaint("#fff4d8", flashAlpha, BlendMode.Plus),
      );
    }
  }
  canvas.restore();
}

function drawSingleShard(
  canvas: SkCanvas,
  shard: ShatterShardSpec,
  width: number,
  height: number,
  burstElapsedSec: number,
  shardAlpha: number,
  reducedMotion: boolean,
  snapshotImage: SkImage | null,
): void {
  "worklet";
  const motionScale = reducedMotion ? 0.26 : 1;
  const gravityNorm = reducedMotion ? 0.35 : 1.75;
  const tSec = Math.max(0, burstElapsedSec - shard.delaySec * motionScale);
  const dx = shard.vx * width * tSec * motionScale;
  const dy =
    (shard.vy * tSec + 0.5 * gravityNorm * shard.gravityScale * tSec * tSec) * height * motionScale;
  const rotDeg = shard.spinDegPerSec * tSec * (reducedMotion ? 0.14 : 1);
  const pivotX = shard.cx * width;
  const pivotY = shard.cy * height;
  const poly: SkPath = Skia.Path.Polygon(
    shard.points.map(([px, py]) => Skia.Point(px * width, py * height)),
    true,
  );

  canvas.save();
  canvas.translate(pivotX + dx, pivotY + dy);
  canvas.rotate(rotDeg, 0, 0);
  canvas.translate(-pivotX, -pivotY);
  canvas.save();
  canvas.clipPath(poly, ClipOp.Intersect, true);
  drawSnapshotOrFallback(canvas, width, height, snapshotImage, shardAlpha);
  canvas.restore();
  canvas.drawPath(poly, makeStrokePaint("#fff3d4", 1.5, shardAlpha * 0.85, BlendMode.Plus));
  canvas.restore();
}

export function drawShatterFrame(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  snapshotImage: SkImage | null,
): void {
  "worklet";
  const stage2Ms = reducedMotion ? 110 : 300;
  const burstMs = reducedMotion ? 220 : 620;
  if (elapsedMs < burstMs) {
    drawShatterPreBurst(
      canvas,
      width,
      height,
      elapsedMs,
      stage2Ms,
      burstMs,
      reducedMotion,
      snapshotImage,
    );
    return;
  }

  const burstSpanMs = Math.max(1, durationMs - burstMs);
  const burstElapsedSec = (elapsedMs - burstMs) * 0.001;
  const burstProgress = clamp01((elapsedMs - burstMs) / burstSpanMs);
  const fadeStart = reducedMotion ? 0.22 : 0.42;
  const shardAlpha = 1 - clamp01((burstProgress - fadeStart) / (1 - fadeStart));
  if (shardAlpha <= 0.01) return;

  for (const shard of SHATTER_SHARDS) {
    drawSingleShard(
      canvas,
      shard,
      width,
      height,
      burstElapsedSec,
      shardAlpha,
      reducedMotion,
      snapshotImage,
    );
  }
}
