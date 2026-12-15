import { useImage } from "@shopify/react-native-skia";
import { useCallback, useEffect, useState } from "react";
import {
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  type FrameInfo,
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
import {
  type BannerCutinKind,
  isChanceCutinKind,
  isDangerBannerCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import { CutinBannerTypography } from "@/features/games/chinchiro/renderers/slot/CutinBannerTypography";
import { CutinSkiaBackdrop } from "@/features/games/chinchiro/renderers/slot/CutinSkiaBackdrop";
import {
  CUTIN_VISUAL_SPECS,
  type CutinVisualSpec,
  VIP_CUTIN_ASSETS,
} from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";
import { FullscreenPresentationOverlay } from "@/features/games/chinchiro/renderers/slot/FullscreenPresentationOverlay";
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
  readonly onDismiss: () => void;
}

function isBannerCutinKind(kind: CutinKind): kind is BannerCutinKind {
  return isChanceCutinKind(kind) || isDangerBannerCutinKind(kind);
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

interface BannerCutinStageProps {
  readonly placement: CutinBandPlacement | null;
  readonly startedAtMs: number;
  readonly interrupt: boolean;
  readonly kind: BannerCutinKind;
  readonly message: string;
  readonly spec: CutinVisualSpec;
  readonly durationMs: number;
  readonly presentationKey: number;
  readonly width: number;
  readonly height: number;
  readonly topInset: number;
  readonly bottomInset: number;
  readonly reducedMotion: boolean;
}

function BannerCutinStage({
  placement,
  startedAtMs,
  interrupt,
  kind,
  message,
  spec,
  durationMs,
  presentationKey,
  width,
  height,
  topInset,
  bottomInset,
  reducedMotion,
}: BannerCutinStageProps) {
  const safeDuration = Math.max(1, durationMs);

  const anchorTimestampShared = useSharedValue(-1);
  const anchorElapsedShared = useSharedValue(0);
  const elapsedMsShared = useSharedValue(0);
  const anchorKeyShared = useSharedValue(-1);

  useEffect(() => {
    scheduleOnUI(() => {
      if (anchorKeyShared.value !== presentationKey) {
        anchorTimestampShared.value = -1;
        anchorElapsedShared.value = 0;
        elapsedMsShared.value = 0;
        anchorKeyShared.value = presentationKey;
      }
    });
  }, [
    anchorElapsedShared,
    anchorKeyShared,
    anchorTimestampShared,
    elapsedMsShared,
    presentationKey,
  ]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (anchorKeyShared.value !== presentationKey || anchorTimestampShared.value < 0) {
        const initialElapsed = Math.min(safeDuration, Math.max(0, Date.now() - startedAtMs));
        anchorTimestampShared.value = frameInfo.timestamp;
        anchorElapsedShared.value = initialElapsed;
        elapsedMsShared.value =
          reducedMotion && initialElapsed < safeDuration - 160 ? 0 : initialElapsed;
        anchorKeyShared.value = presentationKey;
        return;
      }
      const nextElapsed = Math.min(
        safeDuration,
        anchorElapsedShared.value + Math.max(0, frameInfo.timestamp - anchorTimestampShared.value),
      );
      if (reducedMotion && nextElapsed < safeDuration - 160) {
        return;
      }
      elapsedMsShared.value = nextElapsed;
    },
    [
      anchorElapsedShared,
      anchorKeyShared,
      anchorTimestampShared,
      elapsedMsShared,
      presentationKey,
      reducedMotion,
      safeDuration,
      startedAtMs,
    ],
  );

  useFrameCallback(handleFrame);
  const shutterStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: interrupt
          ? height * evaluateShutterOffset(elapsedMsShared.value, reducedMotion)
          : 0,
      },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shutterStyle]}>
      <CutinSkiaBackdrop
        bottomInset={bottomInset}
        durationMs={safeDuration}
        height={height}
        kind={kind}
        preloadedVipImage={null}
        presentationKey={presentationKey}
        reducedMotion={reducedMotion}
        placement={placement}
        sharedAnchorKey={anchorKeyShared}
        sharedElapsedMs={elapsedMsShared}
        topInset={topInset}
        width={width}
      />
      <CutinBannerTypography
        height={height}
        placement={placement}
        anchorKeyShared={anchorKeyShared}
        durationMs={safeDuration}
        elapsedMsShared={elapsedMsShared}
        kind={kind}
        message={message}
        presentationKey={presentationKey}
        reducedMotion={reducedMotion}
        spec={spec}
        width={width}
      />
    </Animated.View>
  );
}

function BannerStack({
  cutin,
  onDismiss,
  width,
  height,
  reducedMotion,
  topInset,
  bottomInset,
  onLayout,
}: {
  readonly cutin: ActiveCutinPresentation;
  readonly onDismiss: () => void;
  readonly width: number;
  readonly height: number;
  readonly reducedMotion: boolean;
  readonly topInset: number;
  readonly bottomInset: number;
  readonly onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { started, state, end, onTap } = useCutinStackPlayback(cutin, reducedMotion, onDismiss);
  const visible = cutin.steps.slice(0, state.revealedCount);
  const latest = visible[visible.length - 1];
  useEffect(() => {
    return latest ? playCutinHaptic(latest.kind) : undefined;
  }, [latest]);
  return (
    <FullscreenPresentationOverlay
      accessibilityLabel={`カットイン演出: ${latest?.message ?? ""}`}
      allowSkip
      durationMs={null}
      fadeInMs={0}
      inputGuardMs={0}
      mode="cutin"
      onAdvance={onTap}
      onDismiss={onDismiss}
      presentationKey={cutin.id}
      visible
    >
      <View onLayout={onLayout} style={styles.stage}>
        {visible.map((step, index) => {
          const at = state.revealedAtMs[index] ?? 0;
          if (!isBannerCutinKind(step.kind)) return null;
          return (
            <BannerCutinStage
              key={step.message}
              bottomInset={bottomInset}
              durationMs={end < 0 ? Number.MAX_SAFE_INTEGER : end - at}
              startedAtMs={started + at}
              interrupt={index > 0 && isDangerBannerCutinKind(step.kind)}
              placement={step.placement}
              height={height}
              kind={step.kind}
              message={step.message}
              presentationKey={cutin.id}
              reducedMotion={reducedMotion}
              spec={CUTIN_VISUAL_SPECS[step.kind]}
              topInset={topInset}
              width={width}
            />
          );
        })}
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

  if (!cutin) return null;

  const spec = CUTIN_VISUAL_SPECS[cutin.kind];
  const width = stageSize?.w ?? windowWidth;
  const height = stageSize?.h ?? windowHeight;
  if (isBannerCutinKind(cutin.kind))
    return (
      <BannerStack
        key={cutin.id}
        cutin={cutin}
        onDismiss={onDismiss}
        onLayout={handleStageLayout}
        width={width}
        height={height}
        reducedMotion={reducedMotion}
        topInset={insets.top}
        bottomInset={insets.bottom}
      />
    );
  const vipImages = {
    vip_hip: vipHipImage,
    vip_cleavage: vipCleavageImage,
    vip_mpose: vipMposeImage,
  };
  const preloadedVipImage = spec.vipAssetKey !== null ? vipImages[spec.vipAssetKey] : null;

  return (
    <FullscreenPresentationOverlay
      accessibilityLabel={`カットイン演出: ${cutin.message}`}
      allowSkip
      durationMs={cutin.durationMs}
      inputGuardMs={CUTIN_INPUT_GUARD_MS}
      mode="cutin"
      onDismiss={onDismiss}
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
