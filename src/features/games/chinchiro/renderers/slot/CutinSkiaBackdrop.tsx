import {
  Canvas,
  createPicture,
  Fill,
  Group,
  LinearGradient,
  Picture,
  RadialGradient,
  Rect,
  type SkImage,
  Image as SkiaImage,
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
import { type BannerCutinKind, isChanceCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import {
  BloodDripStrand,
  CutinDoubleFrame,
  CutinParticleField,
  type RectBox,
  type StageContext,
} from "@/features/games/chinchiro/renderers/slot/CutinSkiaLayers";
import {
  BLOOD_DRIP_SPECS,
  CUTIN_VISUAL_SPECS,
} from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";
import { drawChanceSlashCutinFrame } from "@/features/games/chinchiro/renderers/slot/drawChanceSlashCutinSkia";
import { drawDangerNoiseCutinFrame } from "@/features/games/chinchiro/renderers/slot/drawDangerNoiseCutinSkia";

const MAX_FRAME_DELTA_MS = 50;

interface CutinSkiaBackdropProps {
  readonly kind: CutinKind;
  readonly durationMs: number;
  readonly presentationKey: number;
  readonly width: number;
  readonly height: number;
  readonly reducedMotion: boolean;
  readonly preloadedVipImage: SkImage | null;
  readonly topInset: number;
  readonly bottomInset: number;
  readonly placement?: CutinBandPlacement | null;
  readonly sharedElapsedMs?: SharedValue<number>;
  readonly sharedAnchorKey?: SharedValue<number>;
}

function BannerCutinCanvas({
  placement,
  kind,
  width,
  height,
  durationMs,
  presentationKey,
  elapsedMsShared,
  anchorKeyShared,
  reducedMotion,
}: {
  readonly placement?: CutinBandPlacement | null;
  readonly kind: BannerCutinKind;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  readonly presentationKey: number;
  readonly elapsedMsShared: SharedValue<number>;
  readonly anchorKeyShared?: SharedValue<number>;
  readonly reducedMotion: boolean;
}) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);

  const picture = useDerivedValue(() => {
    const isSynced = anchorKeyShared === undefined || anchorKeyShared.value === presentationKey;
    const elapsedMs = isSynced ? elapsedMsShared.value : 0;
    return createPicture(
      (canvas) => {
        if (isChanceCutinKind(kind)) {
          drawChanceSlashCutinFrame(
            canvas,
            safeW,
            safeH,
            kind,
            elapsedMs,
            durationMs,
            reducedMotion,
            placement,
          );
          return;
        }
        drawDangerNoiseCutinFrame(canvas, safeW, safeH, kind, elapsedMs, durationMs, reducedMotion);
      },
      { width: safeW, height: safeH },
    );
  }, [
    anchorKeyShared,
    placement,
    durationMs,
    elapsedMsShared,
    kind,
    presentationKey,
    reducedMotion,
    safeH,
    safeW,
  ]);

  return (
    <Canvas pointerEvents="none" style={styles.canvas}>
      <Picture picture={picture} />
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
  vipImage,
  topInset,
  bottomInset,
}: {
  readonly ctx: StageContext;
  readonly vipImage: SkImage | null;
  readonly topInset: number;
  readonly bottomInset: number;
}) {
  const { spec, w, h, progress, reduced } = ctx;
  const fullBox = useMemo<RectBox>(() => ({ x: 0, y: 0, w, h }), [h, w]);
  const frameBox = useMemo<RectBox>(() => {
    const top = Math.max(38, topInset + 10);
    const bottom = Math.max(38, bottomInset + 14);
    return { x: 14, y: top, w: Math.max(20, w - 28), h: Math.max(20, h - top - bottom) };
  }, [bottomInset, h, topInset, w]);
  const imageTransform = useDerivedValue(
    () => [{ scale: reduced ? 1 : 1 + progress.value * 0.055 }],
    [reduced],
  );
  const shimmerTransform = useDerivedValue(() => {
    const bandW = w * 0.42;
    const skewPad = h * 0.14;
    return [
      {
        translateX:
          -bandW - skewPad + (reduced ? 0.5 : progress.value) * (w + bandW * 2 + skewPad * 2),
      },
      { skewX: -0.25 },
    ];
  }, [h, reduced, w]);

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
      <Group opacity={0.42} origin={vec(0, h * 0.5)} transform={shimmerTransform}>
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

function LocalBannerCutinCanvas({
  kind,
  width,
  height,
  durationMs,
  presentationKey,
  reducedMotion,
}: {
  readonly kind: BannerCutinKind;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  readonly presentationKey: number;
  readonly reducedMotion: boolean;
}) {
  const localElapsedMsShared = useSharedValue(0);
  const localAnchorKeyShared = useSharedValue(-1);
  const localAnchorTimestampShared = useSharedValue(-1);
  const safeDuration = Math.max(1, durationMs);

  useEffect(() => {
    scheduleOnUI(() => {
      if (localAnchorKeyShared.value !== presentationKey) {
        localAnchorTimestampShared.value = -1;
        localElapsedMsShared.value = 0;
        localAnchorKeyShared.value = presentationKey;
      }
    });
  }, [localAnchorKeyShared, localAnchorTimestampShared, localElapsedMsShared, presentationKey]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (localAnchorKeyShared.value !== presentationKey || localAnchorTimestampShared.value < 0) {
        localAnchorTimestampShared.value = frameInfo.timestamp;
        localElapsedMsShared.value = 0;
        localAnchorKeyShared.value = presentationKey;
        return;
      }
      const nextElapsed = Math.min(
        safeDuration,
        Math.max(0, frameInfo.timestamp - localAnchorTimestampShared.value),
      );
      if (reducedMotion && nextElapsed < safeDuration - 160) return;
      localElapsedMsShared.value = nextElapsed;
    },
    [
      localAnchorKeyShared,
      localAnchorTimestampShared,
      localElapsedMsShared,
      presentationKey,
      reducedMotion,
      safeDuration,
    ],
  );

  useFrameCallback(handleFrame);

  return (
    <BannerCutinCanvas
      anchorKeyShared={localAnchorKeyShared}
      durationMs={safeDuration}
      elapsedMsShared={localElapsedMsShared}
      height={height}
      kind={kind}
      presentationKey={presentationKey}
      reducedMotion={reducedMotion}
      width={width}
    />
  );
}

function LegacyCutinBackdrop({
  kind,
  durationMs,
  presentationKey,
  width,
  height,
  reducedMotion,
  preloadedVipImage,
  topInset,
  bottomInset,
}: Omit<CutinSkiaBackdropProps, "sharedElapsedMs" | "sharedAnchorKey">) {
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
    [elapsedMsShared, reducedMotion, safeDuration],
  );

  const ctx = useMemo<StageContext>(
    () => ({ spec, w: width, h: height, progress, reduced: reducedMotion }),
    [height, progress, reducedMotion, spec, width],
  );

  if (spec.stageMode === "fullscreen_vip") {
    return (
      <FullscreenVipCutinCanvas
        bottomInset={bottomInset}
        ctx={ctx}
        topInset={topInset}
        vipImage={preloadedVipImage}
      />
    );
  }
  return <BloodDripCutinCanvas ctx={ctx} />;
}

export function CutinSkiaBackdrop({
  kind,
  durationMs,
  presentationKey,
  width,
  height,
  reducedMotion,
  preloadedVipImage,
  topInset,
  bottomInset,
  sharedElapsedMs,
  placement,
  sharedAnchorKey,
}: CutinSkiaBackdropProps) {
  const spec = CUTIN_VISUAL_SPECS[kind];
  if (spec.stageMode !== "banner") {
    return (
      <LegacyCutinBackdrop
        bottomInset={bottomInset}
        durationMs={durationMs}
        height={height}
        kind={kind}
        preloadedVipImage={preloadedVipImage}
        presentationKey={presentationKey}
        reducedMotion={reducedMotion}
        topInset={topInset}
        width={width}
      />
    );
  }

  const bannerKind: BannerCutinKind =
    isChanceCutinKind(kind) || kind === "gray" || kind === "black" ? kind : "blue";
  const safeDuration = Math.max(1, durationMs);

  if (sharedElapsedMs !== undefined) {
    return (
      <BannerCutinCanvas
        placement={placement}
        anchorKeyShared={sharedAnchorKey}
        durationMs={safeDuration}
        elapsedMsShared={sharedElapsedMs}
        height={height}
        kind={bannerKind}
        presentationKey={presentationKey}
        reducedMotion={reducedMotion}
        width={width}
      />
    );
  }

  return (
    <LocalBannerCutinCanvas
      durationMs={safeDuration}
      height={height}
      kind={bannerKind}
      presentationKey={presentationKey}
      reducedMotion={reducedMotion}
      width={width}
    />
  );
}

const styles = StyleSheet.create({
  canvas: { flex: 1 },
});
