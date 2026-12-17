import { useEffect } from "react";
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

export function TurnChangeBannerOverlay({
  banner,
  isDismissable,
  guideText,
  reducedMotion,
  onTap,
}: TurnChangeBannerOverlayProps) {
  const opacityShared = useSharedValue(0);
  const scaleShared = useSharedValue(0.94);
  const bannerKey = banner?.turnKey ?? null;

  useEffect(() => {
    cancelAnimation(opacityShared);
    cancelAnimation(scaleShared);

    if (bannerKey === null) {
      opacityShared.value = 0;
      scaleShared.value = 0.94;
      return;
    }

    if (reducedMotion) {
      opacityShared.value = 1;
      scaleShared.value = 1;
      return;
    }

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
  const accessibilityRoleLabel = isParent ? "親" : "子";

  return (
    <Pressable
      accessibilityLabel={`${accessibilityRoleLabel} ${banner.displayName} の番。${resolvedGuide}`}
      accessibilityRole="button"
      onPress={onTap}
      style={[StyleSheet.absoluteFill, styles.scrim]}
    >
      <Animated.View
        style={[
          styles.bandOuter,
          isParent
            ? styles.bandOuterParent
            : {
                borderColor: playerColor.solid,
                shadowColor: playerColor.solid,
              },
          animatedBandStyle,
        ]}
      >
        {isParent ? (
          <View style={styles.dualBarTop}>
            <View style={styles.goldAccentBar} />
            <View style={[styles.playerStripeBar, { backgroundColor: playerColor.solid }]} />
          </View>
        ) : (
          <View style={[styles.childAccentBar, { backgroundColor: playerColor.solid }]} />
        )}

        <View
          style={[
            styles.bandSurface,
            {
              backgroundColor: isParent ? PARENT_GOLD_DECORATION.surfaceTint : playerColor.surface,
            },
          ]}
        >
          <View
            style={[
              styles.bandInner,
              isParent && [styles.bandInnerParent, { borderLeftColor: playerColor.solid }],
            ]}
          >
            <PlayerRoleBadge
              color={playerColor}
              playerRole={isParent ? "parent" : "child"}
              size="md"
            />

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
                    { color: banner.parentHandAccentColor ?? PARENT_GOLD_DECORATION.outerBorder },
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

        {isParent ? (
          <View style={styles.dualBarBottom}>
            <View style={[styles.playerStripeBar, { backgroundColor: playerColor.solid }]} />
            <View style={styles.goldAccentBar} />
          </View>
        ) : (
          <View style={[styles.childAccentBar, { backgroundColor: playerColor.solid }]} />
        )}
      </Animated.View>
    </Pressable>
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
    borderWidth: 2,
    overflow: "hidden",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 16,
    elevation: 10,
  },
  bandOuterParent: {
    borderWidth: 2.5,
    borderColor: PARENT_GOLD_DECORATION.outerBorder,
    shadowColor: PARENT_GOLD_DECORATION.outerBorder,
    shadowOpacity: 0.68,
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
