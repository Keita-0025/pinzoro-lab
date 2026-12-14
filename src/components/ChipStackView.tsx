import { Canvas, Group, Picture } from "@shopify/react-native-skia";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { createSingleChipPicture } from "@/components/casino/drawChipPicturesSkia";
import { DENOMINATION_TO_CHIP_INDEX } from "@/components/casino/palette.data";
import {
  getSharedCasinoSkiaFonts,
  getSharedChipSpadePath,
} from "@/components/casino/skiaPrimitives";
import { CASINO_THEME } from "@/components/casino/theme.data";
import { breakdownChips } from "@/domain/chips/calculator";
import type { ChipDenomination } from "@/domain/chips/denominations.data";

interface ChipStackViewProps {
  readonly amount: number;
  readonly compact?: boolean;
}

const CHIP_LOGICAL_SIZE = 104;

function TitaniumChipToken({
  denomination,
  count,
  compact,
}: {
  readonly denomination: ChipDenomination;
  readonly count: number;
  readonly compact: boolean;
}) {
  const chipIndex = DENOMINATION_TO_CHIP_INDEX[denomination.id];
  const displaySize = compact ? 36 : 46;
  const scale = displaySize / CHIP_LOGICAL_SIZE;
  const stackDepth = Math.min(3, count);

  const picture = useMemo(() => {
    return createSingleChipPicture(
      chipIndex,
      stackDepth,
      getSharedCasinoSkiaFonts(),
      getSharedChipSpadePath(),
    );
  }, [chipIndex, stackDepth]);

  return (
    <View
      style={styles.tokenGroup}
      accessible
      accessibilityLabel={`${denomination.value}のチップ、${count}枚`}
    >
      <Canvas style={{ width: displaySize, height: displaySize }}>
        <Group transform={[{ scale }]}>
          <Picture picture={picture} />
        </Group>
      </Canvas>
      <View
        style={styles.countPill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={styles.countText}>×{count}</Text>
      </View>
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
          {Math.abs(amount).toLocaleString("en-US")}
        </Text>
        <Text style={styles.unitText}>CHIPS</Text>
      </View>
      {stacks.length > 0 ? (
        <View style={styles.stacksRow}>
          {stacks.map((stack) => (
            <TitaniumChipToken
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
    color: CASINO_THEME.ivoryText,
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  negativeText: {
    color: CASINO_THEME.rubyDanger,
  },
  unitText: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  stacksRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
  },
  tokenGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  countPill: {
    backgroundColor: "rgba(246, 211, 149, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.3)",
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  countText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 11,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  emptyText: {
    color: CASINO_THEME.dimText,
    fontSize: 12,
  },
});
