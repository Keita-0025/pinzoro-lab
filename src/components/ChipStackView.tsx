import { StyleSheet, Text, View } from "react-native";
import { breakdownChips } from "@/domain/chips/calculator";
import type { ChipDenomination } from "@/domain/chips/denominations.data";

interface ChipStackViewProps {
  readonly amount: number;
  readonly compact?: boolean;
}

function CasinoChipToken({
  denomination,
  count,
  compact,
}: {
  readonly denomination: ChipDenomination;
  readonly count: number;
  readonly compact: boolean;
}) {
  const isLight = denomination.id === "white" || denomination.id === "gold";
  const textColor = isLight ? "#111827" : "#F9FAFB";

  return (
    <View style={styles.tokenGroup}>
      <View
        style={[
          styles.chipOuter,
          compact ? styles.chipCompact : styles.chipRegular,
          {
            backgroundColor: denomination.colorHex,
            borderColor: denomination.accentHex,
          },
        ]}
      >
        <Text
          style={[
            styles.chipValue,
            compact ? styles.chipValueCompact : styles.chipValueRegular,
            { color: textColor },
          ]}
        >
          {denomination.value}
        </Text>
      </View>
      <Text style={styles.countText}>×{count}</Text>
    </View>
  );
}

export function ChipStackView({ amount, compact = false }: ChipStackViewProps) {
  const isNegative = amount < 0;
  const stacks = breakdownChips(Math.abs(amount));

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.totalText, isNegative && styles.negativeText]}>
          {isNegative ? "-" : ""}
          {Math.abs(amount).toLocaleString()}
        </Text>
        <Text style={styles.unitText}>CHIPS</Text>
      </View>
      {stacks.length > 0 ? (
        <View style={styles.stacksRow}>
          {stacks.map((stack) => (
            <CasinoChipToken
              key={stack.denomination.id}
              denomination={stack.denomination}
              count={stack.count}
              compact={compact}
            />
          ))}
        </View>
      ) : (
        <Text style={styles.emptyText}>チップなし</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  totalText: {
    color: "#F9FAFB",
    fontSize: 20,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  negativeText: {
    color: "#F87171",
  },
  unitText: {
    color: "#9CA3AF",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
  },
  stacksRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  tokenGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  chipOuter: {
    borderWidth: 2,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  chipRegular: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  chipCompact: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  chipValue: {
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  chipValueRegular: {
    fontSize: 10,
  },
  chipValueCompact: {
    fontSize: 9,
  },
  countText: {
    color: "#D1D5DB",
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  emptyText: {
    color: "#6B7280",
    fontSize: 12,
  },
});
