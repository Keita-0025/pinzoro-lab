import { useEffect, useLayoutEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { PlayerColorDot, PlayerRoleBadge } from "@/components/PlayerColorBadge";
import type { TurnBannerDescriptor } from "@/domain/games/chinchiro/turnBanner";
import { resolvePlayerColorBySeatIndex } from "@/domain/session/playerColors";
import { PARENT_GOLD_DECORATION } from "@/domain/session/playerColors.data";

interface TurnChangeBannerOverlayProps {
  readonly banner: TurnBannerDescriptor | null;
  readonly isDismissable: boolean;
  readonly guideText?: string;
  readonly reducedMotion: boolean;
  readonly onTap: () => void;
}

function buildTurnBannerAccessibilityLabel(
  banner: TurnBannerDescriptor,
  resolvedGuide: string,
): string {
  const roleLabel = banner.role === "parent" ? "親" : "子";
  const parentHandAnnouncement = banner.parentHandLabel ? `親の役 ${banner.parentHandLabel}。` : "";
  return `${roleLabel} ${banner.displayName} の番。${parentHandAnnouncement}${resolvedGuide}`;
}

function BannerAccentEdge({
  isParent,
  position,
  solidColor,
}: {
  readonly isParent: boolean;
  readonly position: "top" | "bottom";
  readonly solidColor: string;
}) {
  if (!isParent) {
    return <View style={[styles.childAccentBar, { backgroundColor: solidColor }]} />;
  }
  const stripe = <View style={[styles.playerStripeBar, { backgroundColor: solidColor }]} />;
  const gold = <View style={styles.goldAccentBar} />;
  return (
    <View style={position === "top" ? styles.dualBarTop : styles.dualBarBottom}>
      {position === "top" ? gold : stripe}
      {position === "top" ? stripe : gold}
    </View>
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
  const resolvedGuide = guideText ?? "タップして開始";
  const accessibilityLabel = buildTurnBannerAccessibilityLabel(banner, resolvedGuide);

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
            isParent ? styles.bandOuterParent : { shadowColor: playerColor.solid },
            animatedBandStyle,
          ]}
        >
          <View
            style={[
              styles.bandClip,
              isParent ? styles.bandClipParent : { borderColor: playerColor.solid },
            ]}
          >
            <BannerAccentEdge isParent={isParent} position="top" solidColor={playerColor.solid} />

            <View
              style={[
                styles.bandSurface,
                {
                  backgroundColor: isParent
                    ? PARENT_GOLD_DECORATION.surfaceTint
                    : playerColor.surface,
                },
              ]}
            >
              <View
                style={[
                  styles.bandInner,
                  isParent && [styles.bandInnerParent, { borderLeftColor: playerColor.solid }],
                ]}
              >
                <PlayerRoleBadge color={playerColor} playerRole={banner.role} size="md" />

                <View style={styles.titleRow}>
                  <PlayerColorDot color={playerColor} isParent={isParent} size={12} />
                  <Text
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                    numberOfLines={1}
                    style={styles.titleText}
                  >
                    {banner.displayName} の番
                  </Text>
                </View>

                {banner.parentHandLabel ? (
                  <View style={styles.parentHandPill}>
                    <Text
                      style={[
                        styles.parentHandText,
                        {
                          color: banner.parentHandAccentColor ?? PARENT_GOLD_DECORATION.outerBorder,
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
                    isDismissable ? styles.guideTextReady : styles.guideTextDim,
                  ]}
                >
                  {resolvedGuide}
                </Text>
              </View>
            </View>

            <BannerAccentEdge
              isParent={isParent}
              position="bottom"
              solidColor={playerColor.solid}
            />
          </View>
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
    backgroundColor: "#140A10",
    borderRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 16,
    elevation: 10,
  },
  bandOuterParent: {
    shadowColor: PARENT_GOLD_DECORATION.outerBorder,
    shadowOpacity: 0.68,
  },
  bandClip: {
    borderRadius: 16,
    borderWidth: 2,
    overflow: "hidden",
  },
  bandClipParent: {
    borderWidth: 2.5,
    borderColor: PARENT_GOLD_DECORATION.outerBorder,
  },
  dualBarTop: {
    width: "100%",
  },
  dualBarBottom: {
    width: "100%",
  },
  goldAccentBar: {
    height: 4,
    width: "100%",
    backgroundColor: PARENT_GOLD_DECORATION.outerBorder,
  },
  playerStripeBar: {
    height: 3,
    width: "100%",
  },
  childAccentBar: {
    height: 4,
    width: "100%",
  },
  bandSurface: {
    padding: 5,
  },
  bandInner: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 8,
  },
  bandInnerParent: {
    borderWidth: 1,
    borderColor: PARENT_GOLD_DECORATION.innerBorder,
    borderLeftWidth: 4,
    borderRadius: 10,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    maxWidth: "100%",
  },
  titleText: {
    color: "#FFF6E5",
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 0.5,
    textAlign: "center",
    flexShrink: 1,
  },
  parentHandPill: {
    backgroundColor: "rgba(12, 5, 9, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.48)",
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
    letterSpacing: 0.8,
  },
  guideTextReady: {
    color: "#F6D395",
  },
  guideTextDim: {
    color: "rgba(246, 211, 149, 0.42)",
  },
});
