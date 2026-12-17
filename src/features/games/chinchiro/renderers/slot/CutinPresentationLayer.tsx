import { useImage } from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type FrameInfo,
  type SharedValue,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnUI } from "react-native-worklets";
import type { CutinTrigger } from "@/domain/games/chinchiro/cutin";
import { CUTIN_INPUT_GUARD_MS, type CutinKind } from "@/domain/games/chinchiro/cutin.data";
import { evaluateShutterOffset } from "@/domain/games/chinchiro/cutinMotion";
import type { BannerCutinKind } from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import { CutinBannerTypography } from "@/features/games/chinchiro/renderers/slot/CutinBannerTypography";
import {
  CutinSkiaBackdrop,
  StackedBannerCutinCanvas,
} from "@/features/games/chinchiro/renderers/slot/CutinSkiaBackdrop";
import {
  type BannerTextOcclusionSpec,
  buildBannerStackPlan,
  evaluateBannerTextOcclusionOpacity,
  isBannerCutinKind,
  resolveBannerStackFailsafeMs,
} from "@/features/games/chinchiro/renderers/slot/cutinBannerStackModel";
import {
  CUTIN_VISUAL_SPECS,
  type CutinVisualSpec,
  VIP_CUTIN_ASSETS,
} from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";
import { FullscreenPresentationOverlay } from "@/features/games/chinchiro/renderers/slot/FullscreenPresentationOverlay";
import { PresentationErrorBoundary } from "@/features/games/chinchiro/renderers/slot/PresentationErrorBoundary";
import { useCutinStackPlayback } from "@/features/games/chinchiro/renderers/slot/useCutinStackPlayback";
import { playCutinHaptic } from "@/infrastructure/device/haptics";

export interface ActiveCutinPresentation extends Pick<CutinTrigger, "steps" | "progressionMode"> {
  readonly id: number;
  readonly kind: CutinKind;
  readonly message: string;
  readonly durationMs: number;
}

interface CutinPresentationLayerProps {
  readonly cutin: ActiveCutinPresentation | null;
  readonly onDismiss: (cutinId: number) => void;
}

function resolveCutinFontFamily(kind: "mincho" | "gothic"): string | undefined {
  if (kind === "mincho") {
    return Platform.select({ ios: "Hiragino Mincho ProN", default: "serif" });
  }
  return Platform.select({ ios: "Hiragino Sans", default: "sans-serif" });
}

interface CutinTypographyStageProps {
  readonly message: string;
  readonly spec: CutinVisualSpec;
  readonly presentationKey: number;
  readonly reducedMotion: boolean;
  readonly bottomInset: number;
}

function CutinTypographyStage({
  message,
  spec,
  presentationKey,
  reducedMotion,
  bottomInset,
}: CutinTypographyStageProps) {
  const scaleShared = useSharedValue(1);
  const translateXShared = useSharedValue(0);
  const opacityShared = useSharedValue(1);

  useEffect(() => {
    void presentationKey;
    cancelAnimation(scaleShared);
    cancelAnimation(translateXShared);
    cancelAnimation(opacityShared);

    if (reducedMotion) {
      scaleShared.value = 1;
      translateXShared.value = 0;
      opacityShared.value = 1;
      return;
    }

    scaleShared.value = 0.88;
    opacityShared.value = 0;
    translateXShared.value = 0;

    opacityShared.value = withTiming(1, { duration: 130, easing: Easing.out(Easing.cubic) });
    scaleShared.value = withSequence(
      withTiming(1.04, { duration: 150, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) }),
    );

    if (spec.isGlitch) {
      translateXShared.value = withRepeat(
        withSequence(
          withTiming(-5, { duration: 36 }),
          withTiming(6, { duration: 36 }),
          withTiming(-3, { duration: 32 }),
          withTiming(0, { duration: 120 }),
        ),
        -1,
        false,
      );
    } else if (spec.isBloodPulse) {
      scaleShared.value = withSequence(
        withTiming(1.06, { duration: 150 }),
        withRepeat(
          withSequence(withTiming(0.98, { duration: 200 }), withTiming(1.03, { duration: 200 })),
          -1,
          true,
        ),
      );
    }

    return () => {
      cancelAnimation(scaleShared);
      cancelAnimation(translateXShared);
      cancelAnimation(opacityShared);
    };
  }, [
    opacityShared,
    presentationKey,
    reducedMotion,
    scaleShared,
    spec.isBloodPulse,
    spec.isGlitch,
    translateXShared,
  ]);

  const animatedTextStyle = useAnimatedStyle(() => ({
    opacity: opacityShared.value,
    transform: [{ translateX: translateXShared.value }, { scale: scaleShared.value }],
  }));

  const isVip = spec.stageMode === "fullscreen_vip";
  const fontFamily = resolveCutinFontFamily(spec.typography.fontFamilyKind);

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.textOverlay,
        isVip && [styles.vipTextOverlay, { paddingBottom: Math.max(84, bottomInset + 64) }],
      ]}
    >
      <Animated.View style={[styles.textFrame, animatedTextStyle]}>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.72}
          numberOfLines={2}
          style={[
            styles.mainMessage,
            {
              color: spec.typography.textColor,
              fontFamily,
              fontSize: spec.typography.fontSize,
              fontStyle: spec.typography.fontStyle,
              fontWeight: spec.typography.fontWeight,
              letterSpacing: spec.typography.letterSpacing,
              textShadowColor: spec.typography.glowColor,
              textShadowRadius: spec.typography.glowRadius,
            },
          ]}
        >
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

interface BannerTypographyOverlayProps {
  readonly placement: CutinBandPlacement | null;
  readonly revealedAtMs: number;
  readonly durationMs: number;
  readonly interrupt: boolean;
  readonly occlusion: BannerTextOcclusionSpec | null;
  readonly kind: BannerCutinKind;
  readonly message: string;
  readonly spec: CutinVisualSpec;
  readonly presentationKey: number;
  readonly width: number;
  readonly height: number;
  readonly stackElapsedMsShared: SharedValue<number>;
  readonly anchorKeyShared: SharedValue<number>;
  readonly reducedMotion: boolean;
}

function BannerTypographyOverlay({
  placement,
  revealedAtMs,
  durationMs,
  interrupt,
  occlusion,
  kind,
  message,
  spec,
  presentationKey,
  width,
  height,
  stackElapsedMsShared,
  anchorKeyShared,
  reducedMotion,
}: BannerTypographyOverlayProps) {
  const safeDuration = Math.max(1, durationMs);

  const containerStyle = useAnimatedStyle(() => {
    const isSynced = anchorKeyShared.value === presentationKey;
    const stackElapsed = isSynced ? stackElapsedMsShared.value : 0;
    const stepElapsed = Math.max(0, stackElapsed - revealedAtMs);
    const translateY = interrupt ? height * evaluateShutterOffset(stepElapsed, reducedMotion) : 0;
    const opacity = evaluateBannerTextOcclusionOpacity(stackElapsed, occlusion, reducedMotion);

    return {
      opacity,
      transform: [{ translateY }],
    };
  }, [
    anchorKeyShared,
    height,
    interrupt,
    occlusion,
    presentationKey,
    reducedMotion,
    revealedAtMs,
    stackElapsedMsShared,
  ]);

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, containerStyle]}>
      <CutinBannerTypography
        anchorKeyShared={anchorKeyShared}
        durationMs={safeDuration}
        elapsedMsShared={stackElapsedMsShared}
        height={height}
        kind={kind}
        message={message}
        placement={placement}
        presentationKey={presentationKey}
        reducedMotion={reducedMotion}
        spec={spec}
        startOffsetMs={revealedAtMs}
        width={width}
      />
    </Animated.View>
  );
}

function clampFiniteElapsed(rawValue: number, maxDuration: number, fallback: number): number {
  "worklet";
  if (!Number.isFinite(rawValue)) return fallback;
  return Math.min(maxDuration, Math.max(0, rawValue));
}

function BannerStack({
  cutin,
  onDismiss,
  width,
  height,
  reducedMotion,
  onLayout,
}: {
  readonly cutin: ActiveCutinPresentation;
  readonly onDismiss: (cutinId: number) => void;
  readonly width: number;
  readonly height: number;
  readonly reducedMotion: boolean;
  readonly onLayout: (event: LayoutChangeEvent) => void;
}) {
  const handleDismiss = useCallback(() => {
    onDismiss(cutin.id);
  }, [cutin.id, onDismiss]);

  const { started, state, end, onTap } = useCutinStackPlayback(cutin, reducedMotion, handleDismiss);
  const latest = cutin.steps[state.revealedCount - 1];

  const cutinId = cutin.id;
  const anchorTimestampShared = useSharedValue(-1);
  const anchorElapsedShared = useSharedValue(0);
  const stackElapsedMsShared = useSharedValue(0);
  const anchorKeyShared = useSharedValue(-1);
  const safeMaxDuration = end < 0 ? Number.MAX_SAFE_INTEGER : Math.max(1, end);
  const safeMaxDurationShared = useSharedValue(safeMaxDuration);
  const failsafeDurationMs = useMemo(
    () => resolveBannerStackFailsafeMs(cutin.steps.length, cutin.durationMs),
    [cutin.durationMs, cutin.steps.length],
  );

  useEffect(() => {
    scheduleOnUI(() => {
      safeMaxDurationShared.value = safeMaxDuration;
    });
  }, [safeMaxDuration, safeMaxDurationShared]);

  useEffect(() => {
    scheduleOnUI(() => {
      if (anchorKeyShared.value !== cutinId) {
        anchorTimestampShared.value = -1;
        anchorElapsedShared.value = 0;
        stackElapsedMsShared.value = 0;
        anchorKeyShared.value = cutinId;
      }
    });
  }, [anchorElapsedShared, anchorKeyShared, anchorTimestampShared, cutinId, stackElapsedMsShared]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (!Number.isFinite(frameInfo.timestamp)) return;
      const maxDuration = safeMaxDurationShared.value;
      if (anchorKeyShared.value !== cutinId || anchorTimestampShared.value < 0) {
        const initialElapsed = clampFiniteElapsed(Date.now() - started, maxDuration, 0);
        anchorTimestampShared.value = frameInfo.timestamp;
        anchorElapsedShared.value = initialElapsed;
        stackElapsedMsShared.value =
          reducedMotion && initialElapsed < maxDuration - 160 ? 0 : initialElapsed;
        anchorKeyShared.value = cutinId;
        return;
      }
      const nextElapsed = clampFiniteElapsed(
        anchorElapsedShared.value + Math.max(0, frameInfo.timestamp - anchorTimestampShared.value),
        maxDuration,
        maxDuration,
      );
      if (reducedMotion && nextElapsed < maxDuration - 160) {
        return;
      }
      if (stackElapsedMsShared.value !== nextElapsed) {
        stackElapsedMsShared.value = nextElapsed;
      }
    },
    [
      anchorElapsedShared,
      anchorKeyShared,
      anchorTimestampShared,
      cutinId,
      reducedMotion,
      safeMaxDurationShared,
      stackElapsedMsShared,
      started,
    ],
  );

  const frameCallback = useFrameCallback(handleFrame, false);
  useEffect(() => {
    frameCallback.setActive(true);
    return () => {
      frameCallback.setActive(false);
    };
  }, [frameCallback]);

  useEffect(() => {
    return latest ? playCutinHaptic(latest.kind) : undefined;
  }, [latest]);

  const plan = useMemo(
    () => buildBannerStackPlan(cutin.id, cutin.steps, state.revealedAtMs, state.revealedCount, end),
    [cutin.id, cutin.steps, end, state.revealedAtMs, state.revealedCount],
  );
  const layers = useMemo(() => plan.map((item) => item.layer), [plan]);

  return (
    <FullscreenPresentationOverlay
      accessibilityLabel={`カットイン演出: ${latest?.message ?? ""}`}
      allowSkip
      durationMs={failsafeDurationMs}
      fadeInMs={0}
      inputGuardMs={0}
      mode="cutin"
      onAdvance={onTap}
      onDismiss={handleDismiss}
      presentationKey={cutin.id}
      visible
    >
      <View onLayout={onLayout} style={styles.stage}>
        <StackedBannerCutinCanvas
          anchorKeyShared={anchorKeyShared}
          height={height}
          layers={layers}
          presentationKey={cutin.id}
          reducedMotion={reducedMotion}
          stackElapsedMsShared={stackElapsedMsShared}
          width={width}
        />
        {plan.map((item) => (
          <BannerTypographyOverlay
            anchorKeyShared={anchorKeyShared}
            durationMs={item.layer.durationMs}
            height={height}
            interrupt={item.layer.interrupt}
            key={item.key}
            kind={item.layer.kind}
            message={item.message}
            occlusion={item.occlusion}
            placement={item.layer.placement}
            presentationKey={cutin.id}
            reducedMotion={reducedMotion}
            revealedAtMs={item.layer.revealedAtMs}
            spec={CUTIN_VISUAL_SPECS[item.layer.kind]}
            stackElapsedMsShared={stackElapsedMsShared}
            width={width}
          />
        ))}
      </View>
    </FullscreenPresentationOverlay>
  );
}

function handleCutinImageError(_error: Error): void {
  return;
}

export function CutinPresentationLayer({ cutin, onDismiss }: CutinPresentationLayerProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [stageSize, setStageSize] = useState<{ readonly w: number; readonly h: number } | null>(
    null,
  );
  const vipHipImage = useImage(VIP_CUTIN_ASSETS.vip_hip, handleCutinImageError);
  const vipCleavageImage = useImage(VIP_CUTIN_ASSETS.vip_cleavage, handleCutinImageError);
  const vipMposeImage = useImage(VIP_CUTIN_ASSETS.vip_mpose, handleCutinImageError);

  useEffect(() => {
    if (!cutin || isBannerCutinKind(cutin.kind)) return;
    return playCutinHaptic(cutin.kind);
  }, [cutin]);

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: measuredW, height: measuredH } = event.nativeEvent.layout;
    if (measuredW <= 0 || measuredH <= 0) return;
    setStageSize((prev) =>
      prev && prev.w === measuredW && prev.h === measuredH ? prev : { w: measuredW, h: measuredH },
    );
  }, []);

  const handleSingleDismiss = useCallback(() => {
    if (!cutin) return;
    onDismiss(cutin.id);
  }, [cutin, onDismiss]);

  if (!cutin) return null;

  const spec = CUTIN_VISUAL_SPECS[cutin.kind];
  const width = stageSize?.w ?? windowWidth;
  const height = stageSize?.h ?? windowHeight;

  if (isBannerCutinKind(cutin.kind)) {
    return (
      <PresentationErrorBoundary
        onRecover={handleSingleDismiss}
        presentationId={cutin.id}
        presentationKind={cutin.kind}
        presentationType="cutin"
      >
        <BannerStack
          cutin={cutin}
          height={height}
          key={cutin.id}
          onDismiss={onDismiss}
          onLayout={handleStageLayout}
          reducedMotion={reducedMotion}
          width={width}
        />
      </PresentationErrorBoundary>
    );
  }

  const vipImages = {
    vip_hip: vipHipImage,
    vip_cleavage: vipCleavageImage,
    vip_mpose: vipMposeImage,
  };
  const preloadedVipImage = spec.vipAssetKey !== null ? vipImages[spec.vipAssetKey] : null;

  return (
    <PresentationErrorBoundary
      onRecover={handleSingleDismiss}
      presentationId={cutin.id}
      presentationKind={cutin.kind}
      presentationType="cutin"
    >
      <FullscreenPresentationOverlay
        accessibilityLabel={`カットイン演出: ${cutin.message}`}
        allowSkip
        durationMs={cutin.durationMs}
        inputGuardMs={CUTIN_INPUT_GUARD_MS}
        key={cutin.id}
        mode="cutin"
        onDismiss={handleSingleDismiss}
        presentationKey={cutin.id}
        visible
      >
        <View onLayout={handleStageLayout} style={styles.stage}>
          <CutinSkiaBackdrop
            bottomInset={insets.bottom}
            durationMs={cutin.durationMs}
            height={height}
            kind={cutin.kind}
            preloadedVipImage={preloadedVipImage}
            presentationKey={cutin.id}
            reducedMotion={reducedMotion}
            topInset={insets.top}
            width={width}
          />
          <CutinTypographyStage
            bottomInset={insets.bottom}
            message={cutin.message}
            presentationKey={cutin.id}
            reducedMotion={reducedMotion}
            spec={spec}
          />
        </View>
      </FullscreenPresentationOverlay>
    </PresentationErrorBoundary>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
  },
  textOverlay: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  vipTextOverlay: {
    justifyContent: "flex-end",
  },
  textFrame: {
    alignItems: "center",
    justifyContent: "center",
    maxWidth: "92%",
  },
  mainMessage: {
    textAlign: "center",
    textShadowOffset: { width: 0, height: 0 },
  },
});
