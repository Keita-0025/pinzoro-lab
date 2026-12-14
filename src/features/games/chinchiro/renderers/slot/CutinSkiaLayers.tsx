import {
  Circle,
  Group,
  LinearGradient,
  Path,
  Rect,
  Skia,
  type SkPath,
  vec,
} from "@shopify/react-native-skia";
import { useMemo } from "react";
import { type SharedValue, useDerivedValue } from "react-native-reanimated";
import {
  type BloodDripSpec,
  CUTIN_PARTICLES,
  type CutinParticleSpec,
  type CutinVisualSpec,
} from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";

export interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface StageContext {
  readonly spec: CutinVisualSpec;
  readonly w: number;
  readonly h: number;
  readonly progress: SharedValue<number>;
  readonly reduced: boolean;
}

function buildCornerAccentsPath(box: RectBox, arm: number): SkPath {
  const r = box.x + box.w;
  const b = box.y + box.h;
  const corners: readonly (readonly [number, number, number, number])[] = [
    [box.x, box.y, 1, 1],
    [r, box.y, -1, 1],
    [box.x, b, 1, -1],
    [r, b, -1, -1],
  ];
  const builder = Skia.PathBuilder.Make();
  for (const [cx, cy, dx, dy] of corners) {
    builder.moveTo(cx, cy + dy * arm);
    builder.lineTo(cx, cy);
    builder.lineTo(cx + dx * arm, cy);
  }
  return builder.detach();
}

function computeBloodDripLen(
  spec: BloodDripSpec,
  w: number,
  h: number,
  p: number,
  reduced: boolean,
) {
  "worklet";
  const local = Math.min(
    1,
    Math.max(0, ((reduced ? 0.85 : p) - spec.delayProgress) * spec.speedScale),
  );
  const eased = 1 - (1 - local) * (1 - local);
  const halfW = Math.max(6, spec.baseWidthNorm * w * 0.5);
  return { halfW, len: Math.max(halfW * 1.4, spec.maxLengthNorm * h * eased) };
}

function buildBloodDripPath(
  spec: BloodDripSpec,
  w: number,
  h: number,
  p: number,
  reduced: boolean,
): SkPath {
  "worklet";
  const { halfW, len } = computeBloodDripLen(spec, w, h, p, reduced);
  const cx = spec.xNorm * w;
  const neck = halfW * 0.34;
  const bulb = Math.max(4.5, halfW * 0.52 * spec.dropletRadiusScale);
  const b = Skia.PathBuilder.Make();
  b.moveTo(cx - halfW, 0);
  b.cubicTo(cx - halfW, len * 0.24, cx - neck, len * 0.5, cx - neck, len - bulb * 1.25);
  b.cubicTo(cx - bulb * 1.15, len - bulb * 0.35, cx - bulb, len + bulb * 0.85, cx, len + bulb);
  b.cubicTo(
    cx + bulb,
    len + bulb * 0.85,
    cx + bulb * 1.15,
    len - bulb * 0.35,
    cx + neck,
    len - bulb * 1.25,
  );
  b.cubicTo(cx + neck, len * 0.5, cx + halfW, len * 0.24, cx + halfW, 0);
  b.close();
  return b.detach();
}

function CutinParticle({
  item,
  box,
  ctx,
}: {
  readonly item: CutinParticleSpec;
  readonly box: RectBox;
  readonly ctx: StageContext;
}) {
  const { progress, reduced, spec } = ctx;
  const cx = useDerivedValue(() => {
    const raw = (item.xNorm + (reduced ? 0.35 : progress.value) * item.speedX) % 1;
    return box.x + (raw < 0 ? raw + 1 : raw) * box.w;
  }, [box.x, box.w, reduced]);
  const cy = useDerivedValue(() => {
    const raw = (item.yNorm + (reduced ? 0.35 : progress.value) * item.speedY) % 1;
    return box.y + (raw < 0 ? raw + 1 : raw) * box.h;
  }, [box.y, box.h, reduced]);
  const opacity = useDerivedValue(
    () =>
      0.22 +
      (0.5 + 0.5 * Math.sin((reduced ? 0.5 : progress.value) * Math.PI * 3 + item.phaseRad)) * 0.62,
    [reduced],
  );
  const color = item.useAltColor ? spec.particleAltColor : spec.particleColor;
  return <Circle color={color} cx={cx} cy={cy} opacity={opacity} r={item.radiusPx} />;
}

export function CutinParticleField({
  ctx,
  box,
}: {
  readonly ctx: StageContext;
  readonly box: RectBox;
}) {
  return (
    <Group>
      {CUTIN_PARTICLES.map((item) => (
        <CutinParticle box={box} ctx={ctx} item={item} key={item.id} />
      ))}
    </Group>
  );
}

export function CutinDoubleFrame({
  box,
  inset,
  arm,
  spec,
}: {
  readonly box: RectBox;
  readonly inset: number;
  readonly arm: number;
  readonly spec: CutinVisualSpec;
}) {
  const cornerPath = useMemo(() => buildCornerAccentsPath(box, arm), [arm, box]);
  return (
    <Group>
      <Rect
        color={spec.outerFrameColor}
        height={box.h}
        strokeWidth={1.5}
        style="stroke"
        width={box.w}
        x={box.x}
        y={box.y}
      />
      <Rect
        color={spec.innerFrameColor}
        height={Math.max(10, box.h - inset * 2)}
        strokeWidth={0.85}
        style="stroke"
        width={Math.max(10, box.w - inset * 2)}
        x={box.x + inset}
        y={box.y + inset}
      />
      <Path color={spec.flareCoreColor} path={cornerPath} strokeWidth={2.2} style="stroke" />
    </Group>
  );
}

export function BloodDripStrand({
  spec,
  ctx,
}: {
  readonly spec: BloodDripSpec;
  readonly ctx: StageContext;
}) {
  const { w, h, progress, reduced } = ctx;
  const dripPath = useDerivedValue(
    () => buildBloodDripPath(spec, w, h, progress.value, reduced),
    [w, h, reduced],
  );
  const highlightCx = spec.xNorm * w - Math.max(2, spec.baseWidthNorm * w * 0.08);
  const highlightCy = useDerivedValue(() => {
    const { halfW, len } = computeBloodDripLen(spec, w, h, progress.value, reduced);
    return len + halfW * 0.08;
  }, [w, h, reduced]);

  return (
    <Group>
      <Path path={dripPath}>
        <LinearGradient
          colors={["#2B0008", "#7A0418", "#B90B26", "#E01634"]}
          end={vec(0, h * 0.65)}
          start={vec(0, 0)}
        />
      </Path>
      <Circle color="rgba(255, 175, 185, 0.34)" cx={highlightCx} cy={highlightCy} r={2.2} />
    </Group>
  );
}
