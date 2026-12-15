import { Canvas, Group, Picture, type SkPicture } from "@shopify/react-native-skia";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { BetAmountOption } from "@/domain/chips/betMotion.data";
import { CUSTOM_BET_RANGE_LABEL } from "@/domain/chips/customBetInput";
import { CASINO_THEME } from "./theme.data";

interface RackChipPictureItem {
  readonly value: BetAmountOption;
  readonly picture: SkPicture;
}

interface BetDeckControlsProps {
  readonly selectedPresetAmount: BetAmountOption | null;
  readonly maxSelectableAmount?: number;
  readonly stageWidth: number;
  readonly rackPictures: readonly RackChipPictureItem[];
  readonly onSelectAmount: (amount: BetAmountOption) => void;
  readonly customAmountText: string;
  readonly customAmountError: string | null;
  readonly canApplyCustomAmount: boolean;
  readonly onChangeCustomAmountText: (text: string) => void;
  readonly onApplyCustomAmount: () => void;
  readonly onBlurCustomAmount: () => void;
  readonly confirmAmount: number | null;
  readonly confirmButtonLabel?: string;
  readonly isConfirmDisabled?: boolean;
  readonly onConfirmBet?: (amount: number) => void;
  readonly quickStartLabel?: string;
  readonly isQuickStartDisabled?: boolean;
  readonly quickStartHint?: string | null;
  readonly onQuickStart?: () => void;
}

const RACK_LOGICAL_WIDTH = 164;
const RACK_LOGICAL_HEIGHT = 110;

function resolveConfirmButtonLabel(
  confirmButtonLabel: string | undefined,
  confirmAmount: number | null,
): string {
  if (confirmButtonLabel) {
    return confirmButtonLabel;
  }
  if (confirmAmount !== null) {
    return `${confirmAmount.toLocaleString("en-US")} で BET確定`;
  }
  return "BET額を入力してください";
}

export function BetDeckControls({
  selectedPresetAmount,
  maxSelectableAmount,
  stageWidth,
  rackPictures,
  onSelectAmount,
  customAmountText,
  customAmountError,
  canApplyCustomAmount,
  onChangeCustomAmountText,
  onApplyCustomAmount,
  onBlurCustomAmount,
  confirmAmount,
  confirmButtonLabel,
  isConfirmDisabled = false,
  onConfirmBet,
  quickStartLabel,
  isQuickStartDisabled = false,
  quickStartHint,
  onQuickStart,
}: BetDeckControlsProps) {
  const rackItemWidth = Math.max(24, Math.floor((stageWidth - 20 - 6 * 5) / 7));
  const rackCanvasWidth = Math.min(82, Math.max(20, rackItemWidth - 4));
  const rackCanvasHeight = Math.round((rackCanvasWidth * RACK_LOGICAL_HEIGHT) / RACK_LOGICAL_WIDTH);
  const rackScale = rackCanvasWidth / RACK_LOGICAL_WIDTH;
  const confirmDisabled = isConfirmDisabled || confirmAmount === null;
  const resolvedConfirmLabel = resolveConfirmButtonLabel(confirmButtonLabel, confirmAmount);

  return (
    <View style={styles.deck}>
      <View style={styles.rackRow}>
        {rackPictures.map(({ value, picture }) => {
          const disabled =
            maxSelectableAmount !== undefined &&
            (maxSelectableAmount <= 0 || value > maxSelectableAmount);
          const selected = !disabled && selectedPresetAmount === value;
          return (
            <Pressable
              key={value}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`${value}を投げる`}
              accessibilityState={{ selected, disabled }}
              onPress={() => {
                if (disabled) return;
                onSelectAmount(value);
              }}
              style={[
                styles.rackSlot,
                selected && styles.rackSlotSelected,
                disabled && styles.rackSlotDisabled,
              ]}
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
                style={[
                  styles.rackAmountText,
                  selected && styles.rackAmountTextSelected,
                  disabled && styles.rackAmountTextDisabled,
                ]}
              >
                {value.toLocaleString("en-US")}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.customBetBlock}>
        <View style={styles.customBetHeader}>
          <Text style={styles.customBetLabel}>自由入力 BET</Text>
          <Text style={styles.customBetHint}>{CUSTOM_BET_RANGE_LABEL}</Text>
        </View>
        <View style={styles.customInputRow}>
          <TextInput
            value={customAmountText}
            onChangeText={onChangeCustomAmountText}
            onSubmitEditing={onApplyCustomAmount}
            onEndEditing={onBlurCustomAmount}
            keyboardType="number-pad"
            returnKeyType="done"
            maxLength={12}
            placeholder="金額を入力"
            placeholderTextColor={CASINO_THEME.dimText}
            accessibilityLabel="自由BET額を入力"
            style={[styles.customInput, customAmountError !== null && styles.customInputError]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="自由BET額を反映"
            disabled={!canApplyCustomAmount}
            onPress={onApplyCustomAmount}
            style={({ pressed }) => [
              styles.applyButton,
              !canApplyCustomAmount && styles.applyButtonDisabled,
              pressed && canApplyCustomAmount && styles.buttonPressed,
            ]}
          >
            <Text
              style={[
                styles.applyButtonText,
                !canApplyCustomAmount && styles.applyButtonTextDisabled,
              ]}
            >
              反映
            </Text>
          </Pressable>
        </View>
        {customAmountError !== null && (
          <Text style={styles.customErrorText}>{customAmountError}</Text>
        )}
      </View>

      {onConfirmBet && (
        <View style={styles.confirmBlock}>
          <Pressable
            disabled={confirmDisabled}
            onPress={() => {
              if (confirmDisabled || confirmAmount === null) return;
              onConfirmBet(confirmAmount);
            }}
            style={({ pressed }) => [
              styles.confirmButton,
              confirmDisabled && styles.confirmButtonDisabled,
              pressed && !confirmDisabled && styles.buttonPressed,
            ]}
          >
            <Text style={styles.confirmButtonText}>{resolvedConfirmLabel}</Text>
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
          {quickStartHint && <Text style={styles.quickStartHint}>{quickStartHint}</Text>}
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
  rackSlotDisabled: {
    opacity: 0.35,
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
  rackAmountTextDisabled: {
    color: CASINO_THEME.dimText,
  },
  customBetBlock: {
    gap: 6,
  },
  customBetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  customBetLabel: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  customBetHint: {
    color: CASINO_THEME.mutedText,
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  customInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  customInput: {
    flex: 1,
    minHeight: 42,
    backgroundColor: CASINO_THEME.cardDeepBg,
    color: CASINO_THEME.ivoryText,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 16,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  customInputError: {
    borderColor: CASINO_THEME.rubyDanger,
  },
  applyButton: {
    minWidth: 68,
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CASINO_THEME.rackSlotSelectedBg,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorderStrong,
  },
  applyButtonDisabled: {
    backgroundColor: CASINO_THEME.cardDeepBg,
    borderColor: CASINO_THEME.subtleBorder,
    opacity: 0.48,
  },
  applyButtonText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 13,
    fontWeight: "800",
  },
  applyButtonTextDisabled: {
    color: CASINO_THEME.mutedText,
  },
  customErrorText: {
    color: CASINO_THEME.rubyDanger,
    fontSize: 11,
    fontWeight: "600",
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
  quickStartHint: {
    color: CASINO_THEME.rubyDanger,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  confirmButtonDisabled: {
    opacity: 0.55,
  },
  buttonPressed: {
    opacity: 0.82,
  },
});
