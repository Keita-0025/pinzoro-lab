import { StyleSheet, Text, View } from "react-native";
import type { TurnPlayerRole } from "@/domain/games/chinchiro/turnBanner";
import { PARENT_GOLD_DECORATION, type PlayerColorToken } from "@/domain/session/playerColors.data";

interface PlayerColorDotProps {
  readonly color: PlayerColorToken;
  readonly isParent?: boolean;
  readonly size?: number;
}

export function PlayerColorDot({ color, isParent = false, size = 10 }: PlayerColorDotProps) {
  const diameter = isParent ? size + 2 : size;
  return (
    <View
      style={[
        styles.dot,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: color.solid,
        },
        isParent && styles.dotParentRing,
      ]}
    />
  );
}

interface PlayerRoleBadgeProps {
  readonly playerRole: TurnPlayerRole;
  readonly color: PlayerColorToken;
  readonly size?: "sm" | "md";
}

export function PlayerRoleBadge({ playerRole, color, size = "sm" }: PlayerRoleBadgeProps) {
  const isMedium = size === "md";
  if (playerRole === "parent") {
    const dotSize = isMedium ? 9 : 7;
    return (
      <View style={[styles.parentPill, isMedium ? styles.pillMd : styles.pillSm]}>
        <View
          style={[
            styles.parentColorPip,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: color.solid,
            },
          ]}
        />
        <Text style={[styles.parentText, isMedium ? styles.textMd : styles.textSm]}>
          {PARENT_GOLD_DECORATION.roleLabel}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.childPill,
        isMedium ? styles.pillMd : styles.pillSm,
        { backgroundColor: color.solid },
      ]}
    >
      <Text
        style={[
          styles.childText,
          isMedium ? styles.textMd : styles.textSm,
          { color: color.onSolid },
        ]}
      >
        子
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    flexShrink: 0,
  },
  dotParentRing: {
    borderWidth: 1.5,
    borderColor: PARENT_GOLD_DECORATION.outerBorder,
  },
  pillSm: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
  },
  pillMd: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 6,
  },
  parentPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: PARENT_GOLD_DECORATION.badgeBg,
    borderColor: PARENT_GOLD_DECORATION.badgeBorder,
    borderWidth: 1,
  },
  parentColorPip: {
    borderWidth: 1,
    borderColor: "rgba(29, 18, 6, 0.45)",
    flexShrink: 0,
  },
  parentText: {
    color: PARENT_GOLD_DECORATION.badgeText,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  childPill: {
    alignItems: "center",
    justifyContent: "center",
  },
  childText: {
    fontWeight: "900",
  },
  textSm: {
    fontSize: 11,
  },
  textMd: {
    fontSize: 13,
  },
});
