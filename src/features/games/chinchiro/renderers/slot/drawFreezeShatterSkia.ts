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
import {
  clamp01,
  type FreezeDrawRect,
} from "@/features/games/chinchiro/renderers/slot/drawFreezeSignatureSkia";
import {
  SHATTER_CRACK_STAGE1_SEGMENTS,
  SHATTER_CRACK_STAGE2_SEGMENTS,
  SHATTER_SHARDS,
  type ShatterCrackSegment,
  type ShatterShardSpec,
} from "@/features/games/chinchiro/renderers/slot/freezeVisuals.data";

function drawSnapshotOrFallback(
  canvas: SkCanvas,
  bounds: FreezeDrawRect,
  snapshotImage: SkImage | null,
  alpha: number,
): void {
  "worklet";
  if (snapshotImage) {
    const imgW = Math.max(1, snapshotImage.width());
    const imgH = Math.max(1, snapshotImage.height());
    const src = Skia.XYWHRect(0, 0, imgW, imgH);
    const dst = Skia.XYWHRect(bounds.x, bounds.y, bounds.width, bounds.height);
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setAlphaf(clamp01(alpha));
    canvas.drawImageRect(snapshotImage, src, dst, paint);
    return;
  }

  const bgShader = createLinearShader(
    bounds.x,
    bounds.y,
    bounds.x + bounds.width,
    bounds.y + bounds.height,
    ["#16040a", "#090104", "#21060f"],
  );
  canvas.drawRect(
    Skia.XYWHRect(bounds.x, bounds.y, bounds.width, bounds.height),
    makeFillPaint(bgShader, alpha),
  );
  const inset = Math.min(bounds.width, bounds.height) * 0.045;
  canvas.drawRect(
    Skia.XYWHRect(
      bounds.x + inset,
      bounds.y + inset,
      bounds.width - inset * 2,
      bounds.height - inset * 2,
    ),
    makeStrokePaint("#d4a456", 2.2, alpha * 0.72),
  );
}

function drawCrackSegments(
  canvas: SkCanvas,
  bounds: FreezeDrawRect,
  segments: readonly ShatterCrackSegment[],
  progress: number,
  alpha: number,
): void {
  "worklet";
  const clamped = clamp01(progress);
  if (clamped <= 0.001 || alpha <= 0.001) return;

  for (const seg of segments) {
    const x0 = bounds.x + seg[0] * bounds.width;
    const y0 = bounds.y + seg[1] * bounds.height;
    const x1 = x0 + (bounds.x + seg[2] * bounds.width - x0) * clamped;
    const y1 = y0 + (bounds.y + seg[3] * bounds.height - y0) * clamped;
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
  bounds: FreezeDrawRect,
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

  const backingRect = Skia.RRectXY(
    Skia.XYWHRect(bounds.x, bounds.y, bounds.width, bounds.height),
    20,
    20,
  );
  canvas.drawRRect(backingRect, makeFillPaint("#0a0205", 1));

  canvas.save();
  canvas.translate(shakeX, shakeY);
  drawSnapshotOrFallback(canvas, bounds, snapshotImage, 1);

  const stage1T = clamp01(elapsedMs / Math.max(1, stage2Ms * 0.72));
  drawCrackSegments(canvas, bounds, SHATTER_CRACK_STAGE1_SEGMENTS, stage1T, 0.94);

  if (isStage2) {
    const stage2T = clamp01((elapsedMs - stage2Ms) / Math.max(1, (burstMs - stage2Ms) * 0.7));
    drawCrackSegments(canvas, bounds, SHATTER_CRACK_STAGE2_SEGMENTS, stage2T, 0.96);
    const flashT = 1 - clamp01((elapsedMs - stage2Ms) / 140);
    if (flashT > 0.01) {
      const flashAlpha = (reducedMotion ? 0.14 : 0.34) * flashT;
      canvas.drawRect(
        Skia.XYWHRect(bounds.x, bounds.y, bounds.width, bounds.height),
        makeFillPaint("#fff4d8", flashAlpha, BlendMode.Plus),
      );
    }
  }
  canvas.restore();
}

function drawSingleShard(
  canvas: SkCanvas,
  shard: ShatterShardSpec,
  bounds: FreezeDrawRect,
  burstElapsedSec: number,
  shardAlpha: number,
  reducedMotion: boolean,
  snapshotImage: SkImage | null,
): void {
  "worklet";
  const motionScale = reducedMotion ? 0.26 : 1;
  const gravityNorm = reducedMotion ? 0.35 : 1.75;
  const tSec = Math.max(0, burstElapsedSec - shard.delaySec * motionScale);
  const dx = shard.vx * bounds.width * tSec * motionScale;
  const dy =
    (shard.vy * tSec + 0.5 * gravityNorm * shard.gravityScale * tSec * tSec) *
    bounds.height *
    motionScale;
  const rotDeg = shard.spinDegPerSec * tSec * (reducedMotion ? 0.14 : 1);
  const pivotX = bounds.x + shard.cx * bounds.width;
  const pivotY = bounds.y + shard.cy * bounds.height;
  const poly: SkPath = Skia.Path.Polygon(
    shard.points.map(([px, py]) =>
      Skia.Point(bounds.x + px * bounds.width, bounds.y + py * bounds.height),
    ),
    true,
  );

  canvas.save();
  canvas.translate(pivotX + dx, pivotY + dy);
  canvas.rotate(rotDeg, 0, 0);
  canvas.translate(-pivotX, -pivotY);
  canvas.save();
  canvas.clipPath(poly, ClipOp.Intersect, true);
  drawSnapshotOrFallback(canvas, bounds, snapshotImage, shardAlpha);
  canvas.restore();
  canvas.drawPath(poly, makeStrokePaint("#fff3d4", 1.5, shardAlpha * 0.85, BlendMode.Plus));
  canvas.restore();
}

function resolveShatterBounds(
  width: number,
  height: number,
  snapshotImage: SkImage | null,
  stageBounds: FreezeDrawRect | null,
): FreezeDrawRect {
  "worklet";
  if (stageBounds && stageBounds.width > 1 && stageBounds.height > 1) {
    return stageBounds;
  }
  if (snapshotImage) {
    const imgW = Math.max(1, snapshotImage.width());
    const imgH = Math.max(1, snapshotImage.height());
    const aspect = imgW / imgH;
    const fitW = Math.min(width, height * aspect);
    const fitH = fitW / aspect;
    return {
      x: (width - fitW) * 0.5,
      y: (height - fitH) * 0.5,
      width: fitW,
      height: fitH,
    };
  }
  return { x: 0, y: 0, width, height };
}

export function drawShatterFrame(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedMs: number,
  durationMs: number,
  reducedMotion: boolean,
  snapshotImage: SkImage | null,
  stageBounds: FreezeDrawRect | null,
): void {
  "worklet";
  const bounds = resolveShatterBounds(width, height, snapshotImage, stageBounds);
  const stage2Ms = reducedMotion ? 110 : 300;
  const burstMs = reducedMotion ? 220 : 620;
  if (elapsedMs < burstMs) {
    drawShatterPreBurst(canvas, bounds, elapsedMs, stage2Ms, burstMs, reducedMotion, snapshotImage);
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
      bounds,
      burstElapsedSec,
      shardAlpha,
      reducedMotion,
      snapshotImage,
    );
  }
}
