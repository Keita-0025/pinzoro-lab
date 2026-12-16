import { Platform, StyleSheet, Text, type TextStyle, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { evaluateChanceSlashFrame } from "@/domain/games/chinchiro/cutinMotion";
import {
  type BannerCutinKind,
  type ChanceCutinKind,
  isChanceCutinKind,
} from "@/domain/games/chinchiro/cutinMotion.data";
import type { CutinBandPlacement } from "@/domain/games/chinchiro/cutinStack";
import { evaluateDangerNoiseFrame } from "@/domain/games/chinchiro/dangerCutinMotion";
import {
  CHANCE_SLASH_PALETTES,
  DANGER_NOISE_PALETTES,
} from "@/features/games/chinchiro/renderers/slot/cutinBannerVisuals.data";
import type { CutinVisualSpec } from "@/features/games/chinchiro/renderers/slot/cutinVisuals.data";

interface CutinBannerTypographyProps {
  readonly placement?: CutinBandPlacement | null;
  readonly height: number;
  readonly kind: BannerCutinKind;
  readonly message: string;
  readonly spec: CutinVisualSpec;
  readonly durationMs: number;
  readonly startOffsetMs: number;
  readonly presentationKey: number;
  readonly width: number;
  readonly elapsedMsShared: SharedValue<number>;
  readonly anchorKeyShared: SharedValue<number>;
  readonly reducedMotion: boolean;
}

const OUTLINE_OFFSETS: readonly (readonly [number, number])[] = [
  [-1.8, -1.2],
  [1.8, -1.2],
  [-1.8, 1.5],
  [1.8, 1.5],
];

function resolveBannerFontFamily(kind: "mincho" | "gothic"): string | undefined {
  if (kind === "mincho") {
    return Platform.select({ ios: "Hiragino Mincho ProN", default: "serif" });
  }
  return Platform.select({ ios: "Hiragino Sans", default: "sans-serif" });
}

function buildBaseTextStyle(spec: CutinVisualSpec): TextStyle {
  return {
    fontFamily: resolveBannerFontFamily(spec.typography.fontFamilyKind),
    fontSize: spec.typography.fontSize,
    fontStyle: spec.typography.fontStyle,
    fontWeight: spec.typography.fontWeight,
    letterSpacing: spec.typography.letterSpacing,
    textAlign: "center",
    width: "100%",
  };
}

function readSyncedElapsedMs(
  elapsedMsShared: SharedValue<number>,
  anchorKeyShared: SharedValue<number>,
  presentationKey: number,
  startOffsetMs: number,
): number {
  "worklet";
  if (anchorKeyShared.value !== presentationKey) return 0;
  return Math.max(0, elapsedMsShared.value - startOffsetMs);
}

function OutlinedMessageStack({
  message,
  baseStyle,
  outlineColor,
  textColor,
  shadowColor,
  shadowRadius,
}: {
  readonly message: string;
  readonly baseStyle: TextStyle;
  readonly outlineColor: string;
  readonly textColor: string;
  readonly shadowColor: string;
  readonly shadowRadius: number;
}) {
  return (
    <View style={styles.stackRoot}>
      {OUTLINE_OFFSETS.map(([dx, dy]) => (
        <Text
          accessibilityElementsHidden
          adjustsFontSizeToFit
          importantForAccessibility="no-hide-descendants"
          key={`${dx}_${dy}`}
          minimumFontScale={0.72}
          numberOfLines={2}
          style={[
            styles.layerText,
            baseStyle,
            {
              color: outlineColor,
              textShadowColor: outlineColor,
              textShadowOffset: { width: 0, height: 2 },
              textShadowRadius: 6,
              transform: [{ translateX: dx }, { translateY: dy }],
            },
          ]}
        >
          {message}
        </Text>
      ))}
      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        numberOfLines={2}
        style={[
          styles.mainText,
          baseStyle,
          {
            color: textColor,
            textShadowColor: shadowColor,
            textShadowOffset: { width: 0, height: 0 },
            textShadowRadius: shadowRadius,
          },
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

function ChanceSlashTypography({
  placement,
  height,
  kind,
  message,
  spec,
  durationMs,
  startOffsetMs,
  presentationKey,
  width,
  elapsedMsShared,
  anchorKeyShared,
  reducedMotion,
}: Omit<CutinBannerTypographyProps, "kind"> & { readonly kind: ChanceCutinKind }) {
  const palette = CHANCE_SLASH_PALETTES[kind];
  const baseStyle = buildBaseTextStyle(spec);
  const safeW = Math.max(1, width);

  const mainContainerStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateChanceSlashFrame(kind, elapsedMs, durationMs, reducedMotion, placement);
    return {
      opacity: frame.textAlpha,
      transform: [
        { translateX: frame.textTranslateXNorm * safeW + frame.shakeX },
        {
          translateY:
            frame.textTranslateYNorm * safeW +
            frame.shakeY +
            height * (placement?.offsetYNorm ?? 0),
        },
        { rotate: `${frame.textAngleDeg}deg` },
        { scale: frame.textScale },
      ],
    };
  }, [
    anchorKeyShared,
    placement,
    height,
    durationMs,
    elapsedMsShared,
    kind,
    presentationKey,
    reducedMotion,
    safeW,
    startOffsetMs,
  ]);

  const ghostStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateChanceSlashFrame(kind, elapsedMs, durationMs, reducedMotion, placement);
    return {
      opacity: frame.textGhostAlpha,
      transform: [
        { translateX: frame.textGhostOffsetX },
        { scale: 1 + frame.textGhostAlpha * 0.1 },
      ],
    };
  }, [
    anchorKeyShared,
    placement,
    durationMs,
    elapsedMsShared,
    kind,
    presentationKey,
    reducedMotion,
    startOffsetMs,
  ]);

  return (
    <Animated.View style={[styles.textFrame, mainContainerStyle]}>
      <Animated.View pointerEvents="none" style={[styles.absoluteLayer, ghostStyle]}>
        <Text
          accessibilityElementsHidden
          adjustsFontSizeToFit
          importantForAccessibility="no-hide-descendants"
          minimumFontScale={0.72}
          numberOfLines={2}
          style={[
            styles.mainText,
            baseStyle,
            {
              color: palette.textGhostColor,
              textShadowColor: palette.bladeGlowColor,
              textShadowOffset: { width: 0, height: 0 },
              textShadowRadius: spec.typography.glowRadius + 6,
            },
          ]}
        >
          {message}
        </Text>
      </Animated.View>
      <OutlinedMessageStack
        baseStyle={baseStyle}
        message={message}
        outlineColor={palette.textOutlineColor}
        shadowColor={spec.typography.glowColor}
        shadowRadius={spec.typography.glowRadius}
        textColor={spec.typography.textColor}
      />
    </Animated.View>
  );
}

function DangerGrayTypography({
  message,
  spec,
  durationMs,
  startOffsetMs,
  presentationKey,
  elapsedMsShared,
  anchorKeyShared,
  reducedMotion,
}: Omit<CutinBannerTypographyProps, "kind" | "width">) {
  const palette = DANGER_NOISE_PALETTES.gray;
  const baseStyle = buildBaseTextStyle(spec);

  const mainStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateDangerNoiseFrame("gray", elapsedMs, durationMs, reducedMotion);
    return {
      opacity: frame.textAlpha,
      transform: [
        { translateX: frame.textOffsetX },
        { translateY: frame.textOffsetY },
        { scale: frame.textScale },
      ],
    };
  }, [anchorKeyShared, durationMs, elapsedMsShared, presentationKey, reducedMotion, startOffsetMs]);

  const driftGhostStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateDangerNoiseFrame("gray", elapsedMs, durationMs, reducedMotion);
    return {
      transform: [{ translateX: frame.ghostDriftX }, { translateY: 1.5 }],
    };
  }, [anchorKeyShared, durationMs, elapsedMsShared, presentationKey, reducedMotion, startOffsetMs]);

  return (
    <Animated.View style={[styles.textFrame, mainStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.absoluteLayer, styles.grayGhostOpacity, driftGhostStyle]}
      >
        <Text
          accessibilityElementsHidden
          adjustsFontSizeToFit
          importantForAccessibility="no-hide-descendants"
          minimumFontScale={0.72}
          numberOfLines={2}
          style={[styles.mainText, baseStyle, { color: palette.textGhostColor }]}
        >
          {message}
        </Text>
      </Animated.View>
      <OutlinedMessageStack
        baseStyle={baseStyle}
        message={message}
        outlineColor={palette.textOutlineColor}
        shadowColor="rgba(15, 23, 42, 0.9)"
        shadowRadius={10}
        textColor={spec.typography.textColor}
      />
    </Animated.View>
  );
}

function DangerBlackTypography({
  message,
  spec,
  durationMs,
  startOffsetMs,
  presentationKey,
  elapsedMsShared,
  anchorKeyShared,
  reducedMotion,
}: Omit<CutinBannerTypographyProps, "kind" | "width">) {
  const palette = DANGER_NOISE_PALETTES.black;
  const baseStyle = buildBaseTextStyle(spec);

  const mainStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateDangerNoiseFrame("black", elapsedMs, durationMs, reducedMotion);
    return {
      opacity: frame.textAlpha,
      transform: [
        { translateX: frame.textOffsetX },
        { translateY: frame.textOffsetY },
        { scale: frame.textScale },
      ],
    };
  }, [anchorKeyShared, durationMs, elapsedMsShared, presentationKey, reducedMotion, startOffsetMs]);

  const redChromaticStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateDangerNoiseFrame("black", elapsedMs, durationMs, reducedMotion);
    return {
      transform: [
        { translateX: -frame.chromaticOffsetPx },
        { translateY: frame.sliceGlitchActive ? -1.5 : -0.6 },
      ],
    };
  }, [anchorKeyShared, durationMs, elapsedMsShared, presentationKey, reducedMotion, startOffsetMs]);

  const cyanChromaticStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateDangerNoiseFrame("black", elapsedMs, durationMs, reducedMotion);
    return {
      transform: [
        { translateX: frame.chromaticOffsetPx },
        { translateY: frame.sliceGlitchActive ? 1.5 : 0.6 },
      ],
    };
  }, [anchorKeyShared, durationMs, elapsedMsShared, presentationKey, reducedMotion, startOffsetMs]);

  const sliceNoiseStyle = useAnimatedStyle(() => {
    const elapsedMs = readSyncedElapsedMs(
      elapsedMsShared,
      anchorKeyShared,
      presentationKey,
      startOffsetMs,
    );
    const frame = evaluateDangerNoiseFrame("black", elapsedMs, durationMs, reducedMotion);
    return {
      opacity: frame.sliceGlitchActive ? 0.92 : 0,
      transform: [{ translateX: frame.stutterOffsetX * -0.9 }],
    };
  }, [anchorKeyShared, durationMs, elapsedMsShared, presentationKey, reducedMotion, startOffsetMs]);

  return (
    <Animated.View style={[styles.textFrame, mainStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.absoluteLayer, styles.redChromaticOpacity, redChromaticStyle]}
      >
        <Text
          accessibilityElementsHidden
          adjustsFontSizeToFit
          importantForAccessibility="no-hide-descendants"
          minimumFontScale={0.72}
          numberOfLines={2}
          style={[styles.mainText, baseStyle, { color: palette.chromaticRedColor }]}
        >
          {message}
        </Text>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[styles.absoluteLayer, styles.cyanChromaticOpacity, cyanChromaticStyle]}
      >
        <Text
          accessibilityElementsHidden
          adjustsFontSizeToFit
          importantForAccessibility="no-hide-descendants"
          minimumFontScale={0.72}
          numberOfLines={2}
          style={[styles.mainText, baseStyle, { color: palette.chromaticCyanColor }]}
        >
          {message}
        </Text>
      </Animated.View>
      <OutlinedMessageStack
        baseStyle={baseStyle}
        message={message}
        outlineColor={palette.textOutlineColor}
        shadowColor="#000000"
        shadowRadius={4}
        textColor={spec.typography.textColor}
      />
      <Animated.View pointerEvents="none" style={[styles.sliceOverlay, sliceNoiseStyle]}>
        <View style={styles.sliceDarkStrip} />
        <View style={styles.sliceCrimsonStrip} />
      </Animated.View>
    </Animated.View>
  );
}

function BannerTypographyContent(props: CutinBannerTypographyProps) {
  if (isChanceCutinKind(props.kind)) {
    return <ChanceSlashTypography {...props} kind={props.kind} />;
  }
  if (props.kind === "gray") {
    return <DangerGrayTypography {...props} />;
  }
  return <DangerBlackTypography {...props} />;
}

export function CutinBannerTypography(props: CutinBannerTypographyProps) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.textOverlay]}>
      <BannerTypographyContent {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  textOverlay: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  textFrame: {
    alignItems: "center",
    justifyContent: "center",
    width: "92%",
  },
  stackRoot: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  absoluteLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  layerText: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    textAlign: "center",
  },
  mainText: {
    textAlign: "center",
  },
  grayGhostOpacity: {
    opacity: 0.28,
  },
  redChromaticOpacity: {
    opacity: 0.72,
  },
  cyanChromaticOpacity: {
    opacity: 0.68,
  },
  sliceOverlay: {
    position: "absolute",
    left: -18,
    right: -18,
    top: "38%",
    gap: 7,
  },
  sliceDarkStrip: {
    height: 3.5,
    backgroundColor: "rgba(3, 2, 5, 0.94)",
  },
  sliceCrimsonStrip: {
    height: 2,
    backgroundColor: "rgba(190, 18, 60, 0.78)",
    marginLeft: 16,
  },
});
