import {
  BlendMode,
  Canvas,
  createPicture,
  Group,
  Picture,
  type SkCanvas,
  Skia,
} from "@shopify/react-native-skia";
import { useCallback, useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import {
  type FrameInfo,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import {
  createLinearShader,
  drawGlowSkia,
  drawTwinkleSkia,
  makeFillPaint,
  makeStrokePaint,
} from "@/components/casino/skiaPrimitives";
import {
  SLOT_CANVAS_HEIGHT,
  SLOT_CANVAS_WIDTH,
  SLOT_LAYOUT,
  type SlotRect,
} from "@/domain/games/chinchiro/slotMotion.data";
import { clamp01 } from "@/features/games/chinchiro/renderers/slot/drawFreezeSignatureSkia";
import {
  FREEZE_GOD_RAY_COUNT,
  FREEZE_RESPIN_PARTICLES,
  type FreezeRespinParticleSpec,
} from "@/features/games/chinchiro/renderers/slot/freezeVisuals.data";

const MAX_FRAME_DELTA_MS = 50;
const SHOCKWAVE_DURATION_MS = 640;

interface FreezeRespinAuraOverlayProps {
  readonly active: boolean;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly canvasScale: number;
  readonly stopPulses: readonly [number, number, number];
  readonly reducedMotion: boolean;
}

function drawGodRays(
  canvas: SkCanvas,
  cx: number,
  cy: number,
  timeSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const len = 620;
  const spread = 0.085;
  const base = reducedMotion ? 0.14 : timeSec * 0.42;
  const alpha = reducedMotion ? 0.075 : 0.15 + 0.05 * Math.sin(timeSec * 3.1);

  for (let i = 0; i < FREEZE_GOD_RAY_COUNT; i += 1) {
    const theta = base + (i / FREEZE_GOD_RAY_COUNT) * Math.PI * 2;
    const p1 = Skia.Point(cx + Math.cos(theta - spread) * len, cy + Math.sin(theta - spread) * len);
    const p2 = Skia.Point(cx + Math.cos(theta + spread) * len, cy + Math.sin(theta + spread) * len);
    const rayPath = Skia.Path.Polygon([Skia.Point(cx, cy), p1, p2], true);
    const tint = i % 2 === 0 ? "#ffe39d" : "#f4b956";
    const shader = createLinearShader(
      cx,
      cy,
      cx + Math.cos(theta) * len,
      cy + Math.sin(theta) * len,
      [`${tint}cc`, `${tint}44`, `${tint}00`],
    );
    canvas.drawPath(rayPath, makeFillPaint(shader, alpha, BlendMode.Plus));
  }
}

function drawOuterAuraFrame(canvas: SkCanvas, timeSec: number, reducedMotion: boolean): void {
  "worklet";
  const pulse = reducedMotion ? 0.65 : 0.62 + 0.36 * (0.5 + 0.5 * Math.sin(timeSec * 4.4));
  const outer = Skia.RRectXY(
    Skia.XYWHRect(12, 12, SLOT_CANVAS_WIDTH - 24, SLOT_CANVAS_HEIGHT - 24),
    26,
    26,
  );
  const inner = Skia.RRectXY(
    Skia.XYWHRect(22, 22, SLOT_CANVAS_WIDTH - 44, SLOT_CANVAS_HEIGHT - 44),
    20,
    20,
  );
  const gold = createLinearShader(0, 0, SLOT_CANVAS_WIDTH, SLOT_CANVAS_HEIGHT, [
    "#fff2bd",
    "#e0a94c",
    "#a81539",
    "#f7d78b",
  ]);
  const crimson = createLinearShader(SLOT_CANVAS_WIDTH, 0, 0, SLOT_CANVAS_HEIGHT, [
    "#ff3b6b",
    "#ffd989",
    "#b3163b",
    "#fff4cf",
  ]);
  canvas.drawRRect(outer, makeStrokePaint(gold, 10, 0.24 * pulse, BlendMode.Plus));
  canvas.drawRRect(outer, makeStrokePaint(gold, 3.2, 0.85 * pulse, BlendMode.Plus));
  canvas.drawRRect(inner, makeStrokePaint(crimson, 2.2, 0.68 * pulse, BlendMode.Plus));
}

function drawReelLightPillars(canvas: SkCanvas, timeSec: number, reducedMotion: boolean): void {
  "worklet";
  for (let i = 0; i < 3; i += 1) {
    const reel = SLOT_LAYOUT.reels[i];
    if (!reel) continue;
    const wave = reducedMotion ? 0.72 : 0.65 + 0.35 * Math.sin(timeSec * 5.2 + i * 1.15);
    const top = reel.y - 125;
    const h = reel.h + 210;
    const shader = createLinearShader(reel.x, top, reel.x, top + h, [
      "#ffe59900",
      "#ffdf8558",
      "#fff7d688",
      "#e8a43e48",
      "#ffe59900",
    ]);
    canvas.drawRect(
      Skia.XYWHRect(reel.x + 10, top, reel.w - 20, h),
      makeFillPaint(shader, 0.36 * wave, BlendMode.Plus),
    );
  }
}

function drawSingleParticle(
  canvas: SkCanvas,
  spec: FreezeRespinParticleSpec,
  timeSec: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const rawY = reducedMotion ? spec.yPhase : (spec.yPhase - timeSec * spec.speedPerSec) % 1;
  const wrappedY = rawY < 0 ? rawY + 1 : rawY;
  const x =
    spec.xNorm * SLOT_CANVAS_WIDTH +
    (reducedMotion ? 0 : Math.sin(timeSec * 2.1 + spec.phaseRad) * spec.driftX);
  const y = wrappedY * SLOT_CANVAS_HEIGHT;
  const flicker = reducedMotion ? 0.65 : 0.45 + 0.55 * Math.sin(timeSec * 4.8 + spec.phaseRad);
  const alpha = clamp01(Math.sin(wrappedY * Math.PI) * flicker * (reducedMotion ? 0.36 : 0.82));
  const color = spec.isWarmGold ? "#ffe49a" : "#fff7dc";
  if (spec.radiusPx >= 3 && !reducedMotion) {
    drawTwinkleSkia(canvas, x, y, spec.radiusPx * 3.8, color, alpha * 0.85, BlendMode.Plus);
    return;
  }
  canvas.drawCircle(x, y, spec.radiusPx, makeFillPaint(color, alpha, BlendMode.Plus));
}

function drawRisingGoldParticles(canvas: SkCanvas, timeSec: number, reducedMotion: boolean): void {
  "worklet";
  const count = reducedMotion ? 8 : FREEZE_RESPIN_PARTICLES.length;
  for (let i = 0; i < count; i += 1) {
    const spec = FREEZE_RESPIN_PARTICLES[i];
    if (spec) drawSingleParticle(canvas, spec, timeSec, reducedMotion);
  }
}

function drawSingleShockwave(
  canvas: SkCanvas,
  reel: SlotRect,
  elapsed: number,
  reducedMotion: boolean,
): void {
  "worklet";
  const cx = reel.x + reel.w * 0.5;
  const cy = reel.y + reel.h * 0.5;
  const t = clamp01(elapsed / SHOCKWAVE_DURATION_MS);
  const ease = 1 - (1 - t) ** 3;
  const fade = 1 - t;
  const ring1R = 32 + ease * (reducedMotion ? 92 : 168);
  const ring1W = (reducedMotion ? 2.5 : 5.2) * fade + 1;
  canvas.drawCircle(
    cx,
    cy,
    ring1R,
    makeStrokePaint("#fff1be", ring1W, fade * 0.88, BlendMode.Plus),
  );
  if (reducedMotion) return;

  canvas.drawCircle(
    cx,
    cy,
    16 + ease * 118,
    makeStrokePaint("#ff4d7d", 3.4 * fade + 0.8, fade * 0.72, BlendMode.Plus),
  );
  const flashT = 1 - clamp01(elapsed / 140);
  if (flashT > 0.01) {
    drawGlowSkia(canvas, cx, cy, 128, 152, "#fff5cc", flashT * 0.85, 0, BlendMode.Plus);
  }
}

function drawStopShockwaves(
  canvas: SkCanvas,
  clockMs: number,
  pulseStarts: readonly [number, number, number],
  reducedMotion: boolean,
): void {
  "worklet";
  for (let i = 0; i < 3; i += 1) {
    const startMs = pulseStarts[i] ?? -1;
    const elapsed = clockMs - startMs;
    const reel = SLOT_LAYOUT.reels[i];
    if (reel && startMs >= 0 && elapsed >= 0 && elapsed <= SHOCKWAVE_DURATION_MS) {
      drawSingleShockwave(canvas, reel, elapsed, reducedMotion);
    }
  }
}

function FreezeRespinAuraCanvas(props: Omit<FreezeRespinAuraOverlayProps, "active">) {
  const { stageWidth, stageHeight, canvasScale, stopPulses, reducedMotion } = props;
  const clockMsShared = useSharedValue(0);
  const pulseStartsShared = useSharedValue<readonly [number, number, number]>([-1, -1, -1]);
  const prevPulsesRef = useRef<readonly [number, number, number]>(stopPulses);

  useEffect(() => {
    const prev = prevPulsesRef.current;
    const c0 = stopPulses[0] !== prev[0];
    const c1 = stopPulses[1] !== prev[1];
    const c2 = stopPulses[2] !== prev[2];
    prevPulsesRef.current = stopPulses;
    if (!c0 && !c1 && !c2) return;
    scheduleOnUI(() => {
      const now = clockMsShared.value;
      const cur = pulseStartsShared.value;
      pulseStartsShared.value = [c0 ? now : cur[0], c1 ? now : cur[1], c2 ? now : cur[2]];
    });
  }, [clockMsShared, pulseStartsShared, stopPulses]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      const raw = frameInfo.timeSincePreviousFrame;
      const safeDelta =
        raw === null || raw === undefined || !Number.isFinite(raw)
          ? 16.67
          : Math.min(MAX_FRAME_DELTA_MS, Math.max(0, raw));
      const base = Number.isFinite(clockMsShared.value) ? clockMsShared.value : 0;
      clockMsShared.value = base + safeDelta;
    },
    [clockMsShared],
  );

  const frameCallback = useFrameCallback(handleFrame, false);
  useEffect(() => {
    frameCallback.setActive(true);
    return () => {
      frameCallback.setActive(false);
    };
  }, [frameCallback]);

  const picture = useDerivedValue(() => {
    const clockMs = clockMsShared.value;
    const timeSec = clockMs * 0.001;
    const win = SLOT_LAYOUT.reelWindow;
    const cx = win.x + win.w * 0.5;
    const cy = win.y + win.h * 0.5;
    const starts = pulseStartsShared.value;
    return createPicture(
      (canvas) => {
        const aura = reducedMotion ? 0.52 : 0.48 + 0.24 * Math.sin(timeSec * 3.8);
        drawGlowSkia(canvas, cx, cy, 360, 310, "#9e1237", 0.42 * aura, 0, BlendMode.Plus);
        drawGlowSkia(canvas, cx, cy, 280, 210, "#f4c15d", 0.34 * aura, 0, BlendMode.Plus);
        drawGodRays(canvas, cx, cy, timeSec, reducedMotion);
        drawReelLightPillars(canvas, timeSec, reducedMotion);
        drawRisingGoldParticles(canvas, timeSec, reducedMotion);
        drawOuterAuraFrame(canvas, timeSec, reducedMotion);
        drawStopShockwaves(canvas, clockMs, starts, reducedMotion);
      },
      { width: SLOT_CANVAS_WIDTH, height: SLOT_CANVAS_HEIGHT },
    );
  }, [reducedMotion]);

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.overlay, { width: stageWidth, height: stageHeight }]}
    >
      <Group transform={[{ scale: canvasScale }]}>
        <Picture picture={picture} />
      </Group>
    </Canvas>
  );
}

export function FreezeRespinAuraOverlay({ active, ...rest }: FreezeRespinAuraOverlayProps) {
  if (!active) return null;
  return <FreezeRespinAuraCanvas {...rest} />;
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", left: 0, top: 0 },
});
