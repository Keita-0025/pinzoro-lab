import { StyleSheet, Text, View } from "react-native";
import {
  PARENT_GOLD_DECORATION,
  type ParticipantRole,
  type PlayerColorToken,
} from "@/domain/session/playerColors.data";

interface PlayerRoleBadgeProps {
  readonly playerRole: ParticipantRole;
  readonly color: PlayerColorToken;
  readonly size?: "xs" | "sm" | "md";
}

function resolveBadgeSizeStyle(size: "xs" | "sm" | "md") {
  if (size === "md") return { pill: styles.pillMd, text: styles.textMd };
  if (size === "xs") return { pill: styles.pillXs, text: styles.textXs };
  return { pill: styles.pillSm, text: styles.textSm };
}

export function PlayerRoleBadge({ playerRole, color, size = "sm" }: PlayerRoleBadgeProps) {
  const { pill, text } = resolveBadgeSizeStyle(size);
  const maxFontSizeMultiplier = size === "xs" ? 1.1 : 1.25;
  if (playerRole === "parent") {
    return (
      <View style={[styles.parentPill, pill, size === "xs" && styles.parentPillXs]}>
        <Text maxFontSizeMultiplier={maxFontSizeMultiplier} style={[styles.parentText, text]}>
          {PARENT_GOLD_DECORATION.roleLabel}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.childPill,
        pill,
        { backgroundColor: color.badgeBg, borderColor: color.badgeBorder },
      ]}
    >
      <Text
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={[styles.childText, text, { color: color.onSolid }]}
      >
        子
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pillXs: {
    paddingHorizontal: 6,
    paddingVertical: 0,
    borderRadius: 999,
  },
  pillSm: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pillMd: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
  },
  parentPill: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PARENT_GOLD_DECORATION.badgeBg,
    borderColor: PARENT_GOLD_DECORATION.badgeBorder,
    borderWidth: 1.5,
    shadowColor: "#1A0D02",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.45,
    shadowRadius: 3,
    elevation: 2,
  },
  parentPillXs: {
    borderWidth: 1,
  },
  parentText: {
    color: PARENT_GOLD_DECORATION.badgeText,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  childPill: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  childText: {
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  textXs: {
    fontSize: 10,
    lineHeight: 12,
    includeFontPadding: false,
  },
  textSm: {
    fontSize: 11,
  },
  textMd: {
    fontSize: 13,
  },
});
