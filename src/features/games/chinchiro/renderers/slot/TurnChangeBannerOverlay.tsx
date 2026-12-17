import { useEffect, useLayoutEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { PlayerRoleBadge } from "@/components/PlayerColorBadge";
import {
  formatTurnBannerAccessibilityLabel,
  type TurnBannerDescriptor,
} from "@/domain/games/chinchiro/turnBanner";
import { resolvePlayerColorBySeatIndex } from "@/domain/session/playerColors";
import { PARENT_GOLD_DECORATION, type PlayerColorToken } from "@/domain/session/playerColors.data";

interface TurnChangeBannerOverlayProps {
  readonly banner: TurnBannerDescriptor | null;
  readonly isDismissable: boolean;
  readonly guideText?: string;
  readonly reducedMotion: boolean;
  readonly onTap: () => void;
}

const PARENT_GOLD_GRADIENT_ID = "turn-banner-parent-gold-frame";
const PARENT_GOLD_STOPS = [
  { offset: "0%", color: PARENT_GOLD_DECORATION.frameGradientStops[0] },
  { offset: "20%", color: PARENT_GOLD_DECORATION.frameGradientStops[1] },
  { offset: "45%", color: PARENT_GOLD_DECORATION.frameGradientStops[2] },
  { offset: "68%", color: PARENT_GOLD_DECORATION.frameGradientStops[3] },
  { offset: "85%", color: PARENT_GOLD_DECORATION.frameGradientStops[4] },
  { offset: "100%", color: PARENT_GOLD_DECORATION.frameGradientStops[5] },
] as const;

function ParentGoldCorners() {
  return (
    <>
      <View pointerEvents="none" style={[styles.cornerBracket, styles.cornerTopLeft]} />
      <View pointerEvents="none" style={[styles.cornerBracket, styles.cornerTopRight]} />
      <View pointerEvents="none" style={[styles.cornerBracket, styles.cornerBottomLeft]} />
      <View pointerEvents="none" style={[styles.cornerBracket, styles.cornerBottomRight]} />
    </>
  );
}

function TurnBannerContent({
  banner,
  playerColor,
  isDismissable,
  resolvedGuide,
}: {
  readonly banner: TurnBannerDescriptor;
  readonly playerColor: PlayerColorToken;
  readonly isDismissable: boolean;
  readonly resolvedGuide: string;
}) {
  return (
    <>
      <Text style={[styles.eyebrowText, { color: playerColor.onSolidMuted }]}>NEXT PLAYER</Text>

      <PlayerRoleBadge color={playerColor} playerRole={banner.role} size="md" />

      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.68}
        numberOfLines={1}
        style={[styles.titleText, { color: playerColor.onSolid }]}
      >
        {banner.displayName}
      </Text>

      {banner.parentHandLabel ? (
        <View style={styles.parentHandPill}>
          <Text
            style={[
              styles.parentHandText,
              {
                color: banner.parentHandAccentColor ?? "#FFF6E5",
              },
            ]}
          >
            親：{banner.parentHandLabel}
          </Text>
        </View>
      ) : null}

      <Text
        style={[
          styles.guideText,
          { color: isDismissable ? playerColor.onSolidMuted : playerColor.onSolidDim },
        ]}
      >
        {resolvedGuide}
      </Text>
    </>
  );
}

export function TurnChangeBannerOverlay({
  banner,
  isDismissable,
  guideText,
  reducedMotion,
  onTap,
}: TurnChangeBannerOverlayProps) {
  const initiallyVisible = reducedMotion && banner !== null;
  const opacityShared = useSharedValue(initiallyVisible ? 1 : 0);
  const scaleShared = useSharedValue(initiallyVisible ? 1 : 0.94);
  const bannerKey = banner?.turnKey ?? null;

  useLayoutEffect(() => {
    if (bannerKey === null) {
      cancelAnimation(opacityShared);
      cancelAnimation(scaleShared);
      opacityShared.value = 0;
      scaleShared.value = 0.94;
      return;
    }

    if (reducedMotion) {
      cancelAnimation(opacityShared);
      cancelAnimation(scaleShared);
      opacityShared.value = 1;
      scaleShared.value = 1;
    }
  }, [bannerKey, opacityShared, reducedMotion, scaleShared]);

  useEffect(() => {
    if (bannerKey === null || reducedMotion) {
      return;
    }

    cancelAnimation(opacityShared);
    cancelAnimation(scaleShared);
    opacityShared.value = 0;
    scaleShared.value = 0.94;
    opacityShared.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
    scaleShared.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });

    return () => {
      cancelAnimation(opacityShared);
      cancelAnimation(scaleShared);
    };
  }, [bannerKey, opacityShared, reducedMotion, scaleShared]);

  const animatedBandStyle = useAnimatedStyle(() => ({
    opacity: opacityShared.value,
    transform: [{ scale: scaleShared.value }],
  }));

  if (banner === null) {
    return null;
  }

  const playerColor = resolvePlayerColorBySeatIndex(banner.seatOrder);
  const isParent = banner.role === "parent";
  const resolvedGuide = guideText ?? "TAP TO START";
  const accessibilityLabel = formatTurnBannerAccessibilityLabel(banner, resolvedGuide);

  return (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={{ disabled: !isDismissable }}
        onPress={onTap}
        style={[StyleSheet.absoluteFill, styles.scrim]}
      >
        <Animated.View
          style={[
            styles.bandOuter,
            isParent
              ? styles.bandOuterParent
              : {
                  backgroundColor: playerColor.solid,
                  shadowColor: playerColor.solid,
                },
            animatedBandStyle,
          ]}
        >
          {isParent ? (
            <View style={styles.parentGoldFrame}>
              <Svg
                pointerEvents="none"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFill}
                viewBox="0 0 100 100"
              >
                <Defs>
                  <LinearGradient id={PARENT_GOLD_GRADIENT_ID} x1="0%" x2="100%" y1="0%" y2="100%">
                    {PARENT_GOLD_STOPS.map((stop) => (
                      <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
                    ))}
                  </LinearGradient>
                </Defs>
                <Rect
                  fill={`url(#${PARENT_GOLD_GRADIENT_ID})`}
                  height="100"
                  width="100"
                  x="0"
                  y="0"
                />
              </Svg>
              <View style={styles.parentGroove}>
                <View
                  style={[
                    styles.bandBody,
                    styles.bandBodyParent,
                    { backgroundColor: playerColor.solid },
                  ]}
                >
                  <ParentGoldCorners />
                  <TurnBannerContent
                    banner={banner}
                    isDismissable={isDismissable}
                    playerColor={playerColor}
                    resolvedGuide={resolvedGuide}
                  />
                </View>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.childFrame,
                {
                  backgroundColor: playerColor.solid,
                  borderColor: playerColor.border,
                },
              ]}
            >
              <View
                style={[
                  styles.bandBody,
                  styles.bandBodyChild,
                  { borderColor: playerColor.innerBorder },
                ]}
              >
                <TurnBannerContent
                  banner={banner}
                  isDismissable={isDismissable}
                  playerColor={playerColor}
                  resolvedGuide={resolvedGuide}
                />
              </View>
            </View>
          )}
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    backgroundColor: "rgba(7, 3, 6, 0.74)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  bandOuter: {
    width: "92%",
    maxWidth: 420,
    borderRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.58,
    shadowRadius: 18,
    elevation: 12,
  },
  bandOuterParent: {
    backgroundColor: PARENT_GOLD_DECORATION.outerBorder,
    shadowColor: PARENT_GOLD_DECORATION.glowColor,
    shadowOpacity: 0.85,
    shadowRadius: 22,
    elevation: 14,
  },
  parentGoldFrame: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: PARENT_GOLD_DECORATION.outerHighlight,
    padding: 6,
    overflow: "hidden",
  },
  parentGroove: {
    borderRadius: 14,
    padding: 2,
    backgroundColor: PARENT_GOLD_DECORATION.grooveBg,
  },
  childFrame: {
    borderRadius: 20,
    borderWidth: 2,
    padding: 5,
    overflow: "hidden",
  },
  bandBody: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 18,
    paddingHorizontal: 18,
    gap: 8,
    position: "relative",
  },
  bandBodyParent: {
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PARENT_GOLD_DECORATION.innerBorder,
  },
  bandBodyChild: {
    borderRadius: 13,
    borderWidth: 1,
  },
  cornerBracket: {
    position: "absolute",
    width: 14,
    height: 14,
    borderColor: PARENT_GOLD_DECORATION.cornerAccent,
  },
  cornerTopLeft: {
    top: 7,
    left: 7,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 3,
  },
  cornerTopRight: {
    top: 7,
    right: 7,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 3,
  },
  cornerBottomLeft: {
    bottom: 7,
    left: 7,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 3,
  },
  cornerBottomRight: {
    bottom: 7,
    right: 7,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 3,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 2.4,
  },
  titleText: {
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 0.6,
    textAlign: "center",
    maxWidth: "100%",
  },
  parentHandPill: {
    backgroundColor: "rgba(14, 7, 11, 0.84)",
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.56)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  parentHandText: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  guideText: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.8,
  },
});
