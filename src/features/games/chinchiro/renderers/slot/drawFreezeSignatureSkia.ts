import {
  BlendMode,
  createPicture,
  type SkCanvas,
  Skia,
  type SkPath,
  type SkPicture,
  type SkRuntimeEffect,
  StrokeCap,
  StrokeJoin,
} from "@shopify/react-native-skia";
import { PINZORO_SIGNATURE_COMMANDS } from "@/components/casino/pinzoroSignature.data";
import {
  createLinearShader,
  makeFillPaint,
  makeStrokePaint,
  parseSvgPathSafe,
} from "@/components/casino/skiaPrimitives";
import {
  SIGNATURE_VIEWBOX,
  SMOKY_WINE_KISS_STOPS,
} from "@/features/games/chinchiro/renderers/slot/freezeVisuals.data";
import {
  KISS_ALL_WEDGES,
  KISS_VIEWBOX_HEIGHT,
  KISS_VIEWBOX_WIDTH,
  type KissWedgeSpec,
  LOWER_LIP_SVG_PATH,
  UPPER_LIP_SVG_PATH,
} from "@/features/games/chinchiro/renderers/slot/slotKissMark.data";
import { HIP_INTRO_SKSL } from "@/features/startScreen/hipShader.data";

interface CompiledSignaturePath {
  readonly kind: "stroke" | "fill";
  readonly path: SkPath;
  readonly strokeWidth: number;
  readonly orderIndex: number;
}

export interface FreezeSkiaResources {
  readonly signaturePaths: readonly CompiledSignaturePath[];
  readonly totalSteps: number;
  readonly smokyWineKissPicture: SkPicture;
}

export interface FreezeDrawRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const GOLD_FOIL_STOPS: readonly string[] = ["#fff5cc", "#eac373", "#b88435", "#f6da95"];
const GOLD_STROKE_STOPS: readonly string[] = ["#fff8dc", "#f0c978", "#d29f4a", "#fff2bd"];

let cachedResources: FreezeSkiaResources | null = null;
let cachedHipRuntimeEffect: SkRuntimeEffect | null | undefined;

export function clamp01(value: number): number {
  "worklet";
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function easeOutCubic(t: number): number {
  "worklet";
  const c = clamp01(t);
  return 1 - (1 - c) ** 3;
}

function buildWedgePath(spec: KissWedgeSpec): SkPath {
  const dx = spec.x1 - spec.x0;
  const dy = spec.y1 - spec.y0;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (spec.x0 + spec.x1) * 0.5 + nx * spec.bend;
  const my = (spec.y0 + spec.y1) * 0.5 + ny * spec.bend;

  const builder = Skia.PathBuilder.Make();
  builder.moveTo(spec.x0 + nx * spec.w0, spec.y0 + ny * spec.w0);
  builder.quadTo(
    mx + nx * spec.wMid,
    my + ny * spec.wMid,
    spec.x1 + nx * spec.w1,
    spec.y1 + ny * spec.w1,
  );
  builder.lineTo(spec.x1 - nx * spec.w1, spec.y1 - ny * spec.w1);
  builder.quadTo(
    mx - nx * spec.wMid,
    my - ny * spec.wMid,
    spec.x0 - nx * spec.w0,
    spec.y0 - ny * spec.w0,
  );
  builder.close();
  return builder.detach();
}

function getSmokyWineKissPicture(): SkPicture {
  const upperPath = parseSvgPathSafe(UPPER_LIP_SVG_PATH);
  const lowerPath = parseSvgPathSafe(LOWER_LIP_SVG_PATH);
  const bounds = Skia.XYWHRect(0, 0, KISS_VIEWBOX_WIDTH, KISS_VIEWBOX_HEIGHT);

  return createPicture(
    (canvas) => {
      canvas.saveLayer(undefined, bounds);
      const upperShader = createLinearShader(40, 32, 280, 120, SMOKY_WINE_KISS_STOPS);
      const lowerShader = createLinearShader(50, 124, 265, 200, SMOKY_WINE_KISS_STOPS);
      if (upperPath) canvas.drawPath(upperPath, makeFillPaint(upperShader));
      if (lowerPath) canvas.drawPath(lowerPath, makeFillPaint(lowerShader));
      const cutoutPaint = makeFillPaint("#000000", 1, BlendMode.DstOut);
      for (const wedge of KISS_ALL_WEDGES) {
        canvas.drawPath(buildWedgePath(wedge), cutoutPaint);
      }
      canvas.restore();
    },
    { width: KISS_VIEWBOX_WIDTH, height: KISS_VIEWBOX_HEIGHT },
  );
}

export function getSharedFreezeSkiaResources(): FreezeSkiaResources {
  if (cachedResources) return cachedResources;
  const signaturePaths: CompiledSignaturePath[] = [];
  let strokeStep = 0;
  for (const cmd of PINZORO_SIGNATURE_COMMANDS) {
    const compiled = parseSvgPathSafe(cmd.svg);
    if (!compiled) continue;
    if (cmd.kind === "stroke") {
      signaturePaths.push({
        kind: "stroke",
        path: compiled,
        strokeWidth: cmd.width,
        orderIndex: strokeStep,
      });
      strokeStep += 1;
    } else {
      signaturePaths.push({
        kind: "fill",
        path: compiled,
        strokeWidth: 0,
        orderIndex: Math.max(0, strokeStep - 1),
      });
    }
  }
  cachedResources = {
    signaturePaths,
    totalSteps: Math.max(1, strokeStep),
    smokyWineKissPicture: getSmokyWineKissPicture(),
  };
  return cachedResources;
}

export function getSharedHipFreezeRuntimeEffect(): SkRuntimeEffect | null {
  if (cachedHipRuntimeEffect === undefined) {
    cachedHipRuntimeEffect = Skia.RuntimeEffect.Make(HIP_INTRO_SKSL);
  }
  return cachedHipRuntimeEffect;
}

function drawSignatureCommand(
  canvas: SkCanvas,
  cmd: CompiledSignaturePath,
  localT: number,
  reducedMotion: boolean,
  strokeShader: ReturnType<typeof createLinearShader>,
  fillShader: ReturnType<typeof createLinearShader>,
): void {
  "worklet";
  if (cmd.kind === "fill") {
    const fillAlpha = reducedMotion ? 0.94 : clamp01((localT - 0.15) / 0.85) * 0.94;
    if (fillAlpha > 0.005) canvas.drawPath(cmd.path, makeFillPaint(fillShader, fillAlpha));
    return;
  }

  const targetPath =
    reducedMotion || localT >= 0.999 ? cmd.path : Skia.Path.Trim(cmd.path, 0, localT, false);
  if (!targetPath) return;

  const glowPaint = makeStrokePaint("#f5c96b", cmd.strokeWidth * 3.1, 0.22, BlendMode.Plus);
  glowPaint.setStrokeCap(StrokeCap.Round);
  glowPaint.setStrokeJoin(StrokeJoin.Round);
  canvas.drawPath(targetPath, glowPaint);

  const strokePaint = makeStrokePaint(strokeShader, cmd.strokeWidth * 1.12, 0.98);
  strokePaint.setStrokeCap(StrokeCap.Round);
  strokePaint.setStrokeJoin(StrokeJoin.Round);
  canvas.drawPath(targetPath, strokePaint);
}

function drawSignatureShimmer(
  canvas: SkCanvas,
  shimmerProgress: number,
  reducedMotion: boolean,
): void {
  "worklet";
  if (shimmerProgress <= 0.001 || shimmerProgress >= 0.999) return;
  const bandW = 68;
  const sweepX = -bandW + shimmerProgress * (SIGNATURE_VIEWBOX.width + bandW * 2);
  const shimmerShader = createLinearShader(sweepX, 0, sweepX + bandW, 46, [
    "#fff9e200",
    "#fff7d6b8",
    "#ffffffe6",
    "#fff7d6b8",
    "#fff9e200",
  ]);
  canvas.drawRect(
    Skia.XYWHRect(-12, -8, SIGNATURE_VIEWBOX.width + 24, SIGNATURE_VIEWBOX.height + 16),
    makeFillPaint(shimmerShader, reducedMotion ? 0.35 : 0.9, BlendMode.SrcATop),
  );
}

export function drawAnimatedGoldSignature(
  canvas: SkCanvas,
  resources: FreezeSkiaResources,
  rect: FreezeDrawRect,
  progress: number,
  shimmerProgress: number,
  alpha: number,
  reducedMotion: boolean,
): void {
  "worklet";
  if (alpha <= 0.002 || progress <= 0.001) return;

  const layerPaint = Skia.Paint();
  layerPaint.setAlphaf(clamp01(alpha));
  const bounds = Skia.XYWHRect(rect.x - 24, rect.y - 24, rect.width + 48, rect.height + 48);

  canvas.save();
  canvas.saveLayer(layerPaint, bounds);
  canvas.translate(rect.x, rect.y);
  canvas.scale(rect.width / SIGNATURE_VIEWBOX.width, rect.height / SIGNATURE_VIEWBOX.height);

  const strokeShader = createLinearShader(0, 8, SIGNATURE_VIEWBOX.width, 84, GOLD_STROKE_STOPS);
  const fillShader = createLinearShader(0, 12, SIGNATURE_VIEWBOX.width, 82, GOLD_FOIL_STOPS);
  const stepProgress = clamp01(progress) * resources.totalSteps;

  for (const cmd of resources.signaturePaths) {
    const localT = clamp01(stepProgress - cmd.orderIndex);
    if (localT > 0.001) {
      drawSignatureCommand(canvas, cmd, localT, reducedMotion, strokeShader, fillShader);
    }
  }

  drawSignatureShimmer(canvas, shimmerProgress, reducedMotion);
  canvas.restore();
  canvas.restore();
}
