import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { buildPresentationPlan } from "@/domain/games/chinchiro/presentation";
import {
  detectReach,
  type ReachType,
  rollDie,
  shouldTriggerVitaChance,
} from "@/domain/games/chinchiro/probability";
import {
  type ChinchiroHand,
  type DiceRoll,
  type DieValue,
  evaluateHand,
} from "@/domain/games/chinchiro/rules";
import {
  formatDieSymbol,
  formatHandLabel,
  formatReachBanner,
  getHandAccentColor,
} from "@/features/games/chinchiro/handLabel";
import type { ChinchiroRendererProps } from "@/features/games/chinchiro/renderers/types";

const NORMAL_SPIN_MS = 75;
const VITA_SPIN_MS = 165;

function nextDieFace(value: DieValue): DieValue {
  return value === 6 ? 1 : ((value + 1) as DieValue);
}

export function SlotMachineRenderer({
  disabled,
  allowVita,
  vitaTriggerRate,
  onRollComplete,
}: ChinchiroRendererProps) {
  const [spinning, setSpinning] = useState(false);
  const [displayed, setDisplayed] = useState<[DieValue, DieValue, DieValue]>([1, 1, 1]);
  const [locked, setLocked] = useState<[boolean, boolean, boolean]>([true, true, true]);
  const [reach, setReach] = useState<ReachType>("NONE");
  const [vitaActive, setVitaActive] = useState(false);
  const [lastHand, setLastHand] = useState<ChinchiroHand | null>(null);
  const [cueBanner, setCueBanner] = useState<string | null>(null);

  const displayedRef = useRef<[DieValue, DieValue, DieValue]>(displayed);
  const lockedRef = useRef<[boolean, boolean, boolean]>(locked);

  displayedRef.current = displayed;
  lockedRef.current = locked;

  useEffect(() => {
    if (!spinning || disabled) return;
    const intervalMs = vitaActive ? VITA_SPIN_MS : NORMAL_SPIN_MS;
    const timer = setInterval(() => {
      setDisplayed((prev) => {
        const next: [DieValue, DieValue, DieValue] = [
          lockedRef.current[0] ? prev[0] : nextDieFace(prev[0]),
          lockedRef.current[1] ? prev[1] : nextDieFace(prev[1]),
          lockedRef.current[2] ? prev[2] : nextDieFace(prev[2]),
        ];
        displayedRef.current = next;
        return next;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [spinning, disabled, vitaActive]);

  const startSpin = () => {
    if (disabled || spinning) return;
    setLastHand(null);
    setReach("NONE");
    setVitaActive(false);
    setCueBanner(null);
    setLocked([false, false, false]);
    lockedRef.current = [false, false, false];
    setSpinning(true);
  };

  const handleReachCheck = (firstDie: DieValue, secondDie: DieValue) => {
    const detected = detectReach(firstDie, secondDie);
    setReach(detected);
    if (detected === "NONE") return;
    const triggerVita = shouldTriggerVitaChance(detected, { allowVita, vitaTriggerRate });
    setVitaActive(triggerVita);
    setCueBanner(formatReachBanner(detected, triggerVita));
  };

  const finalizeSpin = (finalDice: DiceRoll) => {
    const hand = evaluateHand(finalDice);
    const cues = buildPresentationPlan(finalDice, hand, {
      triggerVita: vitaActive,
      triggerFreeze: hand.kind === "PINZORO",
    });
    const hasFreeze = cues.some((cue) => cue.type === "FREEZE");
    setSpinning(false);
    setVitaActive(false);
    setLastHand(hand);
    setCueBanner(hasFreeze ? "⚡ FREEZE! ピンゾロ降臨 ⚡" : null);
    onRollComplete(finalDice);
  };

  const canStopReel = (index: 0 | 1 | 2): boolean => {
    if (!spinning || lockedRef.current[index]) return false;
    if (index === 2 && (!lockedRef.current[0] || !lockedRef.current[1])) return false;
    return true;
  };

  const stopReel = (index: 0 | 1 | 2) => {
    if (!canStopReel(index)) return;

    const chosen: DieValue = index === 2 && vitaActive ? displayedRef.current[2] : rollDie();

    const nextDisplayed: [DieValue, DieValue, DieValue] = [...displayedRef.current];
    nextDisplayed[index] = chosen;
    displayedRef.current = nextDisplayed;
    setDisplayed(nextDisplayed);

    const nextLocked: [boolean, boolean, boolean] = [...lockedRef.current];
    nextLocked[index] = true;
    lockedRef.current = nextLocked;
    setLocked(nextLocked);

    if (nextLocked[0] && nextLocked[1] && !nextLocked[2]) {
      handleReachCheck(nextDisplayed[0], nextDisplayed[1]);
      return;
    }

    if (nextLocked[0] && nextLocked[1] && nextLocked[2]) {
      finalizeSpin([nextDisplayed[0], nextDisplayed[1], nextDisplayed[2]]);
    }
  };

  const firstTwoStopped = locked[0] && locked[1];
  const isDanger = reach === "HIFUMI";

  const renderBanner = () => {
    if (cueBanner) {
      return (
        <Text style={[styles.bannerText, isDanger ? styles.bannerDanger : styles.bannerHot]}>
          {cueBanner}
        </Text>
      );
    }
    if (lastHand) {
      return (
        <Text style={[styles.handText, { color: getHandAccentColor(lastHand) }]}>
          {formatHandLabel(lastHand)}
        </Text>
      );
    }
    return (
      <Text style={styles.idleBanner}>
        {spinning ? "1・2ボタンでストップ！" : "レバーを押してスタート"}
      </Text>
    );
  };

  return (
    <View
      style={[styles.cabinet, vitaActive && (isDanger ? styles.cabinetDanger : styles.cabinetVita)]}
    >
      <View style={styles.bannerArea}>{renderBanner()}</View>

      <View style={styles.reelsRow}>
        {([0, 1, 2] as const).map((index) => {
          const isThirdReady = index === 2 && spinning && firstTwoStopped && !locked[2];
          return (
            <View
              key={index}
              style={[
                styles.reelWindow,
                isThirdReady && (isDanger ? styles.reelDanger : styles.reelHighlight),
              ]}
            >
              <Text style={styles.dieSymbol}>{formatDieSymbol(displayed[index])}</Text>
              <Text style={styles.dieNumber}>{displayed[index]}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.stopButtonsRow}>
        {([0, 1, 2] as const).map((index) => {
          const buttonDisabled = !spinning || locked[index] || (index === 2 && !firstTwoStopped);
          const isVitaTarget = index === 2 && !buttonDisabled && vitaActive;

          return (
            <Pressable
              key={index}
              disabled={buttonDisabled}
              onPress={() => stopReel(index)}
              style={({ pressed }) => [
                styles.stopButton,
                buttonDisabled && styles.stopButtonDisabled,
                isVitaTarget && (isDanger ? styles.stopButtonDanger : styles.stopButtonVita),
                pressed && !buttonDisabled && styles.buttonPressed,
              ]}
            >
              <Text style={styles.stopButtonText}>{isVitaTarget ? "ビタ!" : "STOP"}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        disabled={disabled || spinning}
        onPress={startSpin}
        style={({ pressed }) => [
          styles.leverButton,
          (disabled || spinning) && styles.leverDisabled,
          pressed && !disabled && !spinning && styles.buttonPressed,
        ]}
      >
        <Text style={styles.leverText}>{spinning ? "回転中..." : "レバーを叩く（SPIN）"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  cabinet: {
    backgroundColor: "#1B1B2B",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#31314A",
    padding: 16,
    gap: 14,
  },
  cabinetVita: {
    borderColor: "#FACC15",
  },
  cabinetDanger: {
    borderColor: "#F87171",
  },
  bannerArea: {
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#12121C",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  idleBanner: {
    color: "#9CA3AF",
    fontSize: 13,
    fontWeight: "600",
  },
  bannerText: {
    fontSize: 14,
    fontWeight: "800",
  },
  bannerHot: {
    color: "#FACC15",
  },
  bannerDanger: {
    color: "#F87171",
  },
  handText: {
    fontSize: 18,
    fontWeight: "900",
  },
  reelsRow: {
    flexDirection: "row",
    gap: 10,
  },
  reelWindow: {
    flex: 1,
    backgroundColor: "#0F0F18",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#2E2E45",
    paddingVertical: 14,
    alignItems: "center",
    gap: 2,
  },
  reelHighlight: {
    borderColor: "#FACC15",
  },
  reelDanger: {
    borderColor: "#F87171",
  },
  dieSymbol: {
    color: "#F9FAFB",
    fontSize: 44,
    lineHeight: 50,
  },
  dieNumber: {
    color: "#9CA3AF",
    fontSize: 12,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  stopButtonsRow: {
    flexDirection: "row",
    gap: 10,
  },
  stopButton: {
    flex: 1,
    backgroundColor: "#DC2626",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  stopButtonDisabled: {
    backgroundColor: "#2A2A3C",
    opacity: 0.55,
  },
  stopButtonVita: {
    backgroundColor: "#EAB308",
  },
  stopButtonDanger: {
    backgroundColor: "#EF4444",
  },
  stopButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 1,
  },
  leverButton: {
    backgroundColor: "#D4AF37",
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
  },
  leverDisabled: {
    backgroundColor: "#2E2E42",
    opacity: 0.5,
  },
  leverText: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },
  buttonPressed: {
    opacity: 0.8,
  },
});
