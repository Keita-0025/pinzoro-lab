import { StyleSheet, Text, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";
import { type ReelMotionState, sampleReelFaceAt } from "@/domain/games/chinchiro/reelClock";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import { formatDieSymbol } from "@/features/games/chinchiro/handLabel";

interface StripSlot {
  readonly id: string;
  readonly face: DieValue;
}

const STRIP_SLOTS: readonly StripSlot[] = [
  { id: "top-wrap-2", face: 2 },
  { id: "top-wrap-1", face: 1 },
  { id: "main-6", face: 6 },
  { id: "main-5", face: 5 },
  { id: "main-4", face: 4 },
  { id: "main-3", face: 3 },
  { id: "main-2", face: 2 },
  { id: "main-1", face: 1 },
  { id: "bot-wrap-6", face: 6 },
  { id: "bot-wrap-5", face: 5 },
];
const CELL_HEIGHT = 76;
const WINDOW_HEIGHT = 96;
const CENTER_OFFSET = (WINDOW_HEIGHT - CELL_HEIGHT) * 0.5;
const BASE_FACE_INDEX = 8;

interface SlotReelStripProps {
  readonly clockMsShared: SharedValue<number>;
  readonly motionShared: SharedValue<ReelMotionState>;
  readonly lockedFaceShared: SharedValue<number>;
  readonly isHighlighted: boolean;
  readonly isDanger: boolean;
  readonly reducedMotion: boolean;
}

function resolvePaylineStyle(isDanger: boolean, isHighlighted: boolean) {
  if (isDanger) return styles.paylineDanger;
  if (isHighlighted) return styles.paylineHighlight;
  return styles.paylineIdle;
}

export function SlotReelStrip({
  clockMsShared,
  motionShared,
  lockedFaceShared,
  isHighlighted,
  isDanger,
  reducedMotion,
}: SlotReelStripProps) {
  const stripAnimatedStyle = useAnimatedStyle(() => {
    const locked = lockedFaceShared.value;
    if (locked >= 1 && locked <= 6) {
      return {
        transform: [{ translateY: CENTER_OFFSET - (BASE_FACE_INDEX - locked) * CELL_HEIGHT }],
      };
    }

    const sample = sampleReelFaceAt(motionShared.value, clockMsShared.value);
    const scrollPx = reducedMotion ? 0 : sample.centeredOffset * CELL_HEIGHT;
    return {
      transform: [
        { translateY: CENTER_OFFSET - (BASE_FACE_INDEX - sample.face) * CELL_HEIGHT + scrollPx },
      ],
    };
  }, [reducedMotion]);

  const paylineColorStyle = resolvePaylineStyle(isDanger, isHighlighted);

  return (
    <View
      style={[
        styles.window,
        isHighlighted && (isDanger ? styles.windowDanger : styles.windowHighlight),
      ]}
    >
      <Animated.View style={[styles.strip, stripAnimatedStyle]}>
        {STRIP_SLOTS.map((slot) => (
          <View key={slot.id} style={styles.cell}>
            <Text style={[styles.dieSymbol, slot.face === 1 && styles.dieSymbolAce]}>
              {formatDieSymbol(slot.face)}
            </Text>
            <Text style={[styles.dieNumber, slot.face === 1 && styles.dieNumberAce]}>
              {slot.face}
            </Text>
          </View>
        ))}
      </Animated.View>

      <View pointerEvents="none" style={[styles.payline, paylineColorStyle]} />
      <View pointerEvents="none" style={styles.topShade} />
      <View pointerEvents="none" style={styles.bottomShade} />
    </View>
  );
}

const styles = StyleSheet.create({
  window: {
    flex: 1,
    height: WINDOW_HEIGHT,
    backgroundColor: "#0E050A",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "rgba(246, 211, 149, 0.28)",
    overflow: "hidden",
  },
  windowHighlight: {
    borderColor: "#F6D395",
  },
  windowDanger: {
    borderColor: "#FF6275",
  },
  strip: {
    width: "100%",
  },
  cell: {
    height: CELL_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
  },
  dieSymbol: {
    color: "#FFF6E4",
    fontSize: 44,
    lineHeight: 48,
  },
  dieSymbolAce: {
    color: "#FF5673",
  },
  dieNumber: {
    color: "#C7B8B2",
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  dieNumberAce: {
    color: "#FFA3B3",
  },
  payline: {
    position: "absolute",
    left: 6,
    right: 6,
    top: WINDOW_HEIGHT * 0.5 - 1,
    height: 2,
    borderRadius: 1,
  },
  paylineIdle: {
    backgroundColor: "rgba(246, 211, 149, 0.12)",
  },
  paylineHighlight: {
    backgroundColor: "rgba(246, 211, 149, 0.42)",
  },
  paylineDanger: {
    backgroundColor: "rgba(255, 98, 117, 0.48)",
  },
  topShade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 18,
    backgroundColor: "rgba(8, 2, 5, 0.62)",
  },
  bottomShade: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 18,
    backgroundColor: "rgba(8, 2, 5, 0.62)",
  },
});
