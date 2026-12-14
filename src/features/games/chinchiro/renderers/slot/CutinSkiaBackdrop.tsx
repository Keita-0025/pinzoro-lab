import {
  Canvas,
  Circle,
  Fill,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Skia,
  Image as SkiaImage,
  type SkPath,
  useImage,
  vec,
} from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo } from "react";
import { StyleSheet } from "react-native";
import {
  type FrameInfo,
  type SharedValue,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import {
  BLOOD_DRIP_SPECS,
  type BloodDripSpec,
  CUTIN_PARTICLES,
  CUTIN_VISUAL_SPECS,
  type CutinParticleSpec,
  type CutinVisualSpec,
  RAINBOW_PRISM_STOPS,
  VIP_CUTIN_ASSETS,
  type VipCutinAssetKey,
} from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";

const MAX_FRAME_DELTA_MS = 50;

interface RectBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface StageContext {
  readonly spec: CutinVisualSpec;
  readonly w: number;
  readonly h: number;
  readonly progress: SharedValue<number>;
  readonly reduced: boolean;
}

interface CutinSkiaBackdropProps {
  readonly kind: CutinKind;
  readonly durationMs: number;
  readonly presentationKey: number;
  readonly width: number;
  readonly height: number;
  readonly reducedMotion: boolean;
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

function CutinParticleField({ ctx, box }: { readonly ctx: StageContext; readonly box: RectBox }) {
  return (
    <Group>
      {CUTIN_PARTICLES.map((item) => (
        <CutinParticle box={box} ctx={ctx} item={item} key={item.id} />
      ))}
    </Group>
  );
}

function CutinDoubleFrame({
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

function BloodDripStrand({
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

function BannerCutinCanvas({ ctx }: { readonly ctx: StageContext }) {
  const { spec, w, h, progress, reduced } = ctx;
  const bandH = Math.min(208, Math.max(158, h * 0.24));
  const bandY = (h - bandH) * 0.5;
  const midY = bandY + bandH * 0.5;
  const shimmerW = bandH * 0.95;
  const bandBox = useMemo<RectBox>(() => ({ x: 0, y: bandY, w, h: bandH }), [bandH, bandY, w]);
  const frameBox = useMemo<RectBox>(
    () => ({ x: 12, y: bandY + 6, w: Math.max(20, w - 24), h: bandH - 12 }),
    [bandH, bandY, w],
  );
  const flareStops = [
    "rgba(255,255,255,0)",
    spec.flareColor,
    spec.flareCoreColor,
    spec.flareColor,
    "rgba(255,255,255,0)",
  ];

  const bandTransform = useDerivedValue(() => {
    if (!spec.isGlitch || reduced) return [{ translateX: 0 }];
    const burst = Math.sin(progress.value * Math.PI * 18) * Math.cos(progress.value * Math.PI * 7);
    return [{ translateX: Math.abs(burst) > 0.52 ? Math.round(burst * 7) : 0 }];
  }, [reduced, spec.isGlitch]);

  const shimmerTransform = useDerivedValue(() => {
    const t = reduced ? 0.48 : progress.value;
    return [{ translateX: -shimmerW + t * (w + shimmerW * 2) }, { skewX: -0.32 }];
  }, [reduced, shimmerW, w]);

  const glowOpacity = useDerivedValue(
    () => 0.72 + 0.26 * Math.sin((reduced ? 0.5 : progress.value) * Math.PI),
    [reduced],
  );
  const prismTransform = useDerivedValue(
    () => [{ translateX: ((reduced ? 0.2 : progress.value) - 0.5) * w * 0.28 }],
    [reduced, w],
  );

  return (
    <Canvas style={styles.canvas}>
      <Fill>
        <RadialGradient
          c={vec(w * 0.5, midY)}
          colors={[...spec.vignetteStops]}
          r={Math.max(w, h) * 0.72}
        />
      </Fill>
      <Group clip={{ height: bandH, width: w, x: 0, y: bandY }} transform={bandTransform}>
        <Rect height={bandH} width={w} x={0} y={bandY}>
          <LinearGradient
            colors={[...spec.baseGradient]}
            end={vec(w, bandY + bandH)}
            start={vec(0, bandY)}
          />
        </Rect>
        {spec.isRainbow ? (
          <Group opacity={0.85} transform={prismTransform}>
            <Rect height={bandH} width={w * 1.6} x={-w * 0.3} y={bandY}>
              <LinearGradient
                colors={[...RAINBOW_PRISM_STOPS]}
                end={vec(w * 1.3, bandY + bandH)}
                start={vec(-w * 0.3, bandY)}
              />
            </Rect>
          </Group>
        ) : null}
        <Rect height={bandH} opacity={glowOpacity} width={w} x={0} y={bandY}>
          <RadialGradient c={vec(w * 0.5, midY)} colors={[...spec.glowStops]} r={w * 0.58} />
        </Rect>
        <Rect height={20} opacity={0.34} width={w} x={0} y={midY - 10}>
          <LinearGradient colors={flareStops} end={vec(w, midY)} start={vec(0, midY)} />
        </Rect>
        <Rect height={3} opacity={0.92} width={w} x={0} y={midY - 1.5}>
          <LinearGradient colors={flareStops} end={vec(w, midY)} start={vec(0, midY)} />
        </Rect>
        <Circle cx={w * 0.5} cy={midY} opacity={glowOpacity} r={bandH * 0.26}>
          <RadialGradient
            c={vec(w * 0.5, midY)}
            colors={[spec.flareCoreColor, spec.flareColor, "rgba(255,255,255,0)"]}
            r={bandH * 0.26}
          />
        </Circle>
        <Group transform={shimmerTransform}>
          <Rect height={bandH * 1.6} width={shimmerW} x={0} y={bandY - bandH * 0.3}>
            <LinearGradient
              colors={[...spec.shimmerStops]}
              end={vec(shimmerW, bandY)}
              start={vec(0, bandY)}
            />
          </Rect>
        </Group>
        <CutinParticleField box={bandBox} ctx={ctx} />
      </Group>
      <Group transform={bandTransform}>
        <CutinDoubleFrame arm={16} box={frameBox} inset={5} spec={spec} />
      </Group>
    </Canvas>
  );
}

function BloodDripCutinCanvas({ ctx }: { readonly ctx: StageContext }) {
  const { spec, w, h, progress, reduced } = ctx;
  const bandH = Math.min(204, Math.max(152, h * 0.23));
  const bandY = (h - bandH) * 0.5;
  const midY = bandY + bandH * 0.5;
  const particleBox = useMemo<RectBox>(() => ({ x: 0, y: h * 0.14, w, h: h * 0.72 }), [h, w]);

  const pulseOpacity = useDerivedValue(() => {
    if (reduced) return 0.82;
    return 0.68 + 0.28 * (0.5 + 0.5 * Math.sin(progress.value * Math.PI * 5));
  }, [reduced]);

  return (
    <Canvas style={styles.canvas}>
      <Fill color="rgba(10, 0, 3, 0.52)" />
      <Fill opacity={pulseOpacity}>
        <RadialGradient
          c={vec(w * 0.5, midY)}
          colors={[...spec.vignetteStops]}
          r={Math.max(w, h) * 0.68}
        />
      </Fill>
      <Rect height={bandH} opacity={0.86} width={w} x={0} y={bandY}>
        <LinearGradient
          colors={["rgba(18,1,5,0)", "rgba(58,3,13,0.92)", "rgba(18,1,5,0)"]}
          end={vec(0, bandY + bandH)}
          start={vec(0, bandY)}
        />
      </Rect>
      <Rect height={bandH} opacity={pulseOpacity} width={w} x={0} y={bandY}>
        <RadialGradient c={vec(w * 0.5, midY)} colors={[...spec.glowStops]} r={w * 0.52} />
      </Rect>
      <Rect color="#34010A" height={14} width={w} x={0} y={0} />
      <Group>
        {BLOOD_DRIP_SPECS.map((drip) => (
          <BloodDripStrand ctx={ctx} key={drip.id} spec={drip} />
        ))}
      </Group>
      <CutinParticleField box={particleBox} ctx={ctx} />
    </Canvas>
  );
}

function FullscreenVipCutinCanvas({
  ctx,
  assetKey,
}: {
  readonly ctx: StageContext;
  readonly assetKey: VipCutinAssetKey;
}) {
  const { spec, w, h, progress, reduced } = ctx;
  const vipImage = useImage(VIP_CUTIN_ASSETS[assetKey]);
  const fullBox = useMemo<RectBox>(() => ({ x: 0, y: 0, w, h }), [h, w]);
  const frameBox = useMemo<RectBox>(
    () => ({ x: 14, y: 38, w: Math.max(20, w - 28), h: Math.max(20, h - 76) }),
    [h, w],
  );
  const imageTransform = useDerivedValue(
    () => [{ scale: reduced ? 1 : 1 + progress.value * 0.055 }],
    [reduced],
  );
  const shimmerTransform = useDerivedValue(() => {
    const bandW = w * 0.42;
    return [
      { translateX: -bandW + (reduced ? 0.52 : progress.value) * (w + bandW * 2) },
      { skewX: -0.25 },
    ];
  }, [reduced, w]);

  return (
    <Canvas style={styles.canvas}>
      <Fill color="#080205" />
      {vipImage ? (
        <Group origin={vec(w * 0.5, h * 0.5)} transform={imageTransform}>
          <SkiaImage fit="cover" height={h} image={vipImage} width={w} x={0} y={0} />
        </Group>
      ) : null}
      <Fill>
        <RadialGradient
          c={vec(w * 0.5, h * 0.44)}
          colors={[...spec.vignetteStops]}
          r={Math.max(w, h) * 0.68}
        />
      </Fill>
      <Rect height={h * 0.46} width={w} x={0} y={h * 0.54}>
        <LinearGradient
          colors={["rgba(8,2,5,0)", "rgba(8,2,5,0.68)", "rgba(6,1,4,0.95)"]}
          end={vec(0, h)}
          start={vec(0, h * 0.54)}
        />
      </Rect>
      <Group opacity={0.42} transform={shimmerTransform}>
        <Rect height={h} width={w * 0.42} x={0} y={0}>
          <LinearGradient
            colors={[...spec.shimmerStops]}
            end={vec(w * 0.42, 0)}
            start={vec(0, 0)}
          />
        </Rect>
      </Group>
      <CutinParticleField box={fullBox} ctx={ctx} />
      <CutinDoubleFrame arm={22} box={frameBox} inset={6} spec={spec} />
    </Canvas>
  );
}

export function CutinSkiaBackdrop({
  kind,
  durationMs,
  presentationKey,
  width,
  height,
  reducedMotion,
}: CutinSkiaBackdropProps) {
  const spec = CUTIN_VISUAL_SPECS[kind];
  const elapsedMsShared = useSharedValue(0);
  const safeDuration = Math.max(1, durationMs);

  useEffect(() => {
    void presentationKey;
    scheduleOnUI(() => {
      elapsedMsShared.value = 0;
    });
  }, [elapsedMsShared, presentationKey]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (reducedMotion) return;
      const rawDelta = frameInfo.timeSincePreviousFrame ?? 16.67;
      elapsedMsShared.value = Math.min(
        safeDuration,
        elapsedMsShared.value + Math.min(MAX_FRAME_DELTA_MS, Math.max(0, rawDelta)),
      );
    },
    [elapsedMsShared, reducedMotion, safeDuration],
  );

  useFrameCallback(handleFrame);

  const progress = useDerivedValue(
    () => (reducedMotion ? 0.5 : Math.min(1, elapsedMsShared.value / safeDuration)),
    [reducedMotion, safeDuration],
  );

  const ctx = useMemo<StageContext>(
    () => ({ spec, w: width, h: height, progress, reduced: reducedMotion }),
    [height, progress, reducedMotion, spec, width],
  );

  if (spec.stageMode === "fullscreen_vip" && spec.vipAssetKey !== null) {
    return <FullscreenVipCutinCanvas assetKey={spec.vipAssetKey} ctx={ctx} />;
  }
  if (spec.stageMode === "blood_drip") {
    return <BloodDripCutinCanvas ctx={ctx} />;
  }
  return <BannerCutinCanvas ctx={ctx} />;
}

const styles = StyleSheet.create({
  canvas: { flex: 1 },
});
