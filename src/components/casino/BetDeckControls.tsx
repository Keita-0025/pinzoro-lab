import { Canvas, Group, Picture, type SkPicture } from "@shopify/react-native-skia";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { isThrowStyleAvailable } from "@/domain/chips/betMotion";
import {
  type BetAmountOption,
  SELECTABLE_THROW_STYLES,
  type StageModeId,
  THROW_STYLE_LABELS,
  type ThrowStyleId,
} from "@/domain/chips/betMotion.data";
import type { BetTierLook } from "./palette.data";
import { CASINO_THEME } from "./theme.data";

interface RackChipPictureItem {
  readonly value: BetAmountOption;
  readonly picture: SkPicture;
}

interface BetDeckControlsProps {
  readonly amount: number;
  readonly mode: StageModeId;
  readonly tierLook: BetTierLook;
  readonly stageWidth: number;
  readonly isSlowDisabled: boolean;
  readonly rackPictures: readonly RackChipPictureItem[];
  readonly onSelectAmount: (amount: BetAmountOption) => void;
  readonly onSelectStyle: (styleId: ThrowStyleId) => void;
  readonly onReplayRandom: () => void;
  readonly onSlowReplay: () => void;
  readonly confirmButtonLabel?: string;
  readonly isConfirmDisabled?: boolean;
  readonly onConfirmBet?: (amount: number) => void;
  readonly quickStartLabel?: string;
  readonly isQuickStartDisabled?: boolean;
  readonly onQuickStart?: () => void;
}

const RACK_LOGICAL_WIDTH = 164;
const RACK_LOGICAL_HEIGHT = 110;
const TOP_ROW_STYLES = SELECTABLE_THROW_STYLES.slice(0, 4);
const BOTTOM_ROW_STYLES = SELECTABLE_THROW_STYLES.slice(4);

export function BetDeckControls({
  amount,
  mode,
  tierLook,
  stageWidth,
  isSlowDisabled,
  rackPictures,
  onSelectAmount,
  onSelectStyle,
  onReplayRandom,
  onSlowReplay,
  confirmButtonLabel,
  isConfirmDisabled = false,
  onConfirmBet,
  quickStartLabel,
  isQuickStartDisabled = false,
  onQuickStart,
}: BetDeckControlsProps) {
  const rackItemWidth = Math.max(24, Math.floor((stageWidth - 20 - 6 * 5) / 7));
  const rackCanvasWidth = Math.min(82, Math.max(20, rackItemWidth - 4));
  const rackCanvasHeight = Math.round((rackCanvasWidth * RACK_LOGICAL_HEIGHT) / RACK_LOGICAL_WIDTH);
  const rackScale = rackCanvasWidth / RACK_LOGICAL_WIDTH;

  const renderStyleButton = (styleId: ThrowStyleId) => {
    const available = isThrowStyleAvailable(amount, styleId);
    const active = mode === styleId;
    return (
      <Pressable
        key={styleId}
        disabled={!available}
        onPress={() => onSelectStyle(styleId)}
        style={({ pressed }) => [
          styles.takeButton,
          active && styles.takeButtonActive,
          !available && styles.takeButtonDisabled,
          pressed && available && styles.buttonPressed,
        ]}
      >
        <Text
          numberOfLines={1}
          style={[styles.takeButtonText, active && styles.takeButtonTextActive]}
        >
          {THROW_STYLE_LABELS[styleId]}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={styles.deck}>
      <View style={styles.rackRow}>
        {rackPictures.map(({ value, picture }) => {
          const selected = value === amount;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={`${value}を投げる`}
              accessibilityState={{ selected }}
              onPress={() => onSelectAmount(value)}
              style={[styles.rackSlot, selected && styles.rackSlotSelected]}
            >
              {selected && (
                <View style={styles.rackCheckBadge}>
                  <Text style={styles.rackCheckMark}>✓</Text>
                </View>
              )}
              <Canvas style={{ width: rackCanvasWidth, height: rackCanvasHeight }}>
                <Group transform={[{ scale: rackScale }]}>
                  <Picture picture={picture} />
                </Group>
              </Canvas>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.rackAmountText, selected && styles.rackAmountTextSelected]}
              >
                {value.toLocaleString("en-US")}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actionRow}>
        <View style={styles.tierInfo}>
          <Text style={[styles.tierRange, { color: tierLook.tint }]}>
            {tierLook.rangeLabel}
            {mode !== "opening" ? ` · ${THROW_STYLE_LABELS[mode]}` : ""}
          </Text>
          <Text style={styles.tierDetail}>{tierLook.moodLabel}</Text>
        </View>

        <View style={styles.replayControls}>
          {!isSlowDisabled && (
            <Pressable
              onPress={onSlowReplay}
              style={({ pressed }) => [styles.slowButton, pressed && styles.buttonPressed]}
            >
              <Text style={styles.slowButtonText}>スロー再生</Text>
            </Pressable>
          )}
          <Pressable
            onPress={onReplayRandom}
            style={({ pressed }) => [styles.replayButton, pressed && styles.buttonPressed]}
          >
            <Text style={styles.replayIcon}>↻</Text>
            <Text style={styles.replayButtonText}>ランダムに投げる</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.takesGrid}>
        <View style={styles.takesRow}>{TOP_ROW_STYLES.map(renderStyleButton)}</View>
        <View style={styles.takesRow}>{BOTTOM_ROW_STYLES.map(renderStyleButton)}</View>
      </View>

      {onConfirmBet && (
        <View style={styles.confirmBlock}>
          <Pressable
            disabled={isConfirmDisabled}
            onPress={() => {
              if (isConfirmDisabled) return;
              onConfirmBet(amount);
            }}
            style={({ pressed }) => [
              styles.confirmButton,
              isConfirmDisabled && styles.confirmButtonDisabled,
              pressed && !isConfirmDisabled && styles.buttonPressed,
            ]}
          >
            <Text style={styles.confirmButtonText}>
              {confirmButtonLabel ?? `${amount.toLocaleString("en-US")} で BET確定`}
            </Text>
          </Pressable>
          {onQuickStart && quickStartLabel && (
            <Pressable
              disabled={isQuickStartDisabled}
              onPress={() => {
                if (isQuickStartDisabled) return;
                onQuickStart();
              }}
              style={({ pressed }) => [
                styles.quickStartButton,
                isQuickStartDisabled && styles.confirmButtonDisabled,
                pressed && !isQuickStartDisabled && styles.buttonPressed,
              ]}
            >
              <Text style={styles.quickStartText}>{quickStartLabel}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  deck: {
    backgroundColor: CASINO_THEME.deckBg,
    borderTopWidth: 1,
    borderTopColor: "rgba(235, 197, 139, 0.34)",
    paddingHorizontal: 10,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 11,
  },
  rackRow: {
    flexDirection: "row",
    gap: 5,
  },
  rackSlot: {
    flex: 1,
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 7,
    paddingBottom: 7,
    borderRadius: 8,
    backgroundColor: CASINO_THEME.rackSlotBg,
    borderWidth: 1,
    borderColor: "rgba(247, 222, 198, 0.16)",
    gap: 3,
  },
  rackSlotSelected: {
    transform: [{ translateY: -3 }],
    backgroundColor: CASINO_THEME.rackSlotSelectedBg,
    borderColor: "#f6d296",
    borderWidth: 1.5,
  },
  rackCheckBadge: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#f9dda2",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  rackCheckMark: {
    color: "#211805",
    fontSize: 9,
    fontWeight: "800",
  },
  rackAmountText: {
    color: "#fff3db",
    fontSize: 11,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  rackAmountTextSelected: {
    color: "#ffe6ae",
    fontWeight: "800",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  tierInfo: {
    flex: 1,
    gap: 2,
  },
  tierRange: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  tierDetail: {
    color: CASINO_THEME.mutedText,
    fontSize: 11,
  },
  replayControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  slowButton: {
    borderWidth: 1,
    borderColor: "rgba(246, 215, 155, 0.28)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: 40,
    justifyContent: "center",
  },
  slowButtonText: {
    color: "#f2dcba",
    fontSize: 11,
    fontWeight: "700",
  },
  replayButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 40,
    borderRadius: 10,
    backgroundColor: "#2d171d",
    borderWidth: 1,
    borderColor: "rgba(219, 181, 126, 0.5)",
  },
  replayIcon: {
    color: "#ffebbb",
    fontSize: 16,
    fontWeight: "600",
  },
  replayButtonText: {
    color: "#ffebbb",
    fontSize: 12,
    fontWeight: "700",
  },
  takesGrid: {
    gap: 6,
  },
  takesRow: {
    flexDirection: "row",
    gap: 5,
  },
  takeButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 7,
    backgroundColor: CASINO_THEME.takeSlotBg,
    borderWidth: 1,
    borderColor: "rgba(213, 225, 253, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  takeButtonActive: {
    backgroundColor: CASINO_THEME.takeSlotSelectedBg,
    borderColor: "#c09b5b",
  },
  takeButtonDisabled: {
    opacity: 0.32,
  },
  takeButtonText: {
    color: "#e1d5ce",
    fontSize: 11,
    fontWeight: "600",
  },
  takeButtonTextActive: {
    color: "#ffe1a3",
    fontWeight: "700",
  },
  confirmBlock: {
    gap: 8,
    marginTop: 4,
  },
  confirmButton: {
    backgroundColor: CASINO_THEME.goldPrimary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  confirmButtonText: {
    color: CASINO_THEME.inkOnGold,
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  quickStartButton: {
    backgroundColor: "rgba(255, 246, 228, 0.06)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    paddingVertical: 10,
    alignItems: "center",
  },
  quickStartText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 12,
    fontWeight: "700",
  },
  confirmButtonDisabled: {
    opacity: 0.55,
  },
  buttonPressed: {
    opacity: 0.82,
  },
});
