import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  type FrameInfo,
  type SharedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { CUTIN_DEFINITIONS, NORMAL_REEL_MS_PER_FACE } from "@/domain/games/chinchiro/cutin.data";
import type { PresentationCue, ReelIndex } from "@/domain/games/chinchiro/presentation";
import {
  createReelMotion,
  type ReelMotionState,
  rebaseReelMotion,
  sampleReelFaceAt,
} from "@/domain/games/chinchiro/reelClock";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  type SlotVitaState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";
import { formatHandLabel, getHandAccentColor } from "@/features/games/chinchiro/handLabel";
import {
  type ActiveCutinPresentation,
  CutinPresentationLayer,
} from "@/features/games/chinchiro/renderers/slot/CutinPresentationLayer";
import { SlotReelStrip } from "@/features/games/chinchiro/renderers/slot/SlotReelStrip";
import { VitaMissStamp } from "@/features/games/chinchiro/renderers/slot/VitaMissStamp";
import type { ChinchiroRendererProps } from "@/features/games/chinchiro/renderers/types";
import { playReelStopHaptic, playVitaMissHaptic } from "@/infrastructure/device/haptics";

const REEL_INDICES: readonly ReelIndex[] = [0, 1, 2];
const INITIAL_SPIN_FACES: readonly [DieValue, DieValue, DieValue] = [1, 3, 5];
const MAX_FRAME_DELTA_MS = 50;

interface BannerDisplay {
  readonly text: string;
  readonly tone: "idle" | "hot" | "danger" | "hand";
  readonly color?: string;
}

function resolveVitaPromptBanner(vita: SlotVitaState): BannerDisplay {
  return vita.target?.mode === "avoid"
    ? { text: "狙いを外せ！", tone: "danger" }
    : { text: "狙い撃て！ビタ押しチャンス", tone: "hot" };
}

function resolveCabinetBanner(state: SlotSpinState): BannerDisplay {
  if (state.phase === "completed" && state.finalHand !== null) {
    return state.cues.some((cue) => cue.type === "FREEZE")
      ? { text: "⚡ FREEZE! ピンゾロ降臨 ⚡", tone: "hot" }
      : {
          text: formatHandLabel(state.finalHand),
          tone: "hand",
          color: getHandAccentColor(state.finalHand),
        };
  }
  if (state.phase !== "spinning") return { text: "レバーを押してスタート", tone: "idle" };
  if (state.stopOrder.length < 2) return { text: "左・中を好きな順でストップ", tone: "idle" };
  if (state.vita.active) return resolveVitaPromptBanner(state.vita);
  if (state.reach === "HIFUMI") return { text: "緊張の第3リール", tone: "danger" };
  if (state.reach !== "NONE") return { text: "運命の第3リール", tone: "hot" };
  return { text: "第3リールをストップ", tone: "idle" };
}

function isDangerCabinetState(state: SlotSpinState): boolean {
  if (state.vita.active && state.vita.target?.mode === "avoid") return true;
  const kind = state.latestCutin?.kind;
  return kind === "gray" || kind === "black" || kind === "blood";
}

function resolveRemainingSpinningReel(state: SlotSpinState): ReelIndex {
  if (state.stoppedReels[2] === null) return 2;
  if (state.stoppedReels[1] === null) return 1;
  return 0;
}

function resolveSafeDieFace(value: number): DieValue {
  "worklet";
  return value >= 1 && value <= 6 ? (value as DieValue) : 1;
}

function CabinetBanner({ banner }: { readonly banner: BannerDisplay }) {
  if (banner.tone === "hand") {
    return <Text style={[styles.handText, { color: banner.color }]}>{banner.text}</Text>;
  }
  if (banner.tone === "hot" || banner.tone === "danger") {
    return (
      <Text
        style={[
          styles.bannerText,
          banner.tone === "danger" ? styles.bannerDanger : styles.bannerHot,
        ]}
      >
        {banner.text}
      </Text>
    );
  }
  return <Text style={styles.idleBanner}>{banner.text}</Text>;
}

export function SlotMachineRenderer({
  disabled,
  allowVita,
  vitaTriggerRate,
  onRollComplete,
}: ChinchiroRendererProps) {
  const reducedMotion = useReducedMotion();
  const [spinState, setSpinState] = useState<SlotSpinState>(() => createInitialSlotSpinState());
  const [cutinQueue, setCutinQueue] = useState<readonly ActiveCutinPresentation[]>([]);

  const spinStateRef = useRef<SlotSpinState>(spinState);
  const cutinQueueCountRef = useRef<number>(0);
  const cutinSeqRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const disabledRef = useRef<boolean>(disabled);

  spinStateRef.current = spinState;
  cutinQueueCountRef.current = cutinQueue.length;
  disabledRef.current = disabled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const spinConfig = useMemo<SlotSpinConfig>(
    () => ({ allowVita, vitaTriggerRate }),
    [allowVita, vitaTriggerRate],
  );

  const clockMsShared = useSharedValue(0);
  const clockActiveShared = useSharedValue(false);
  const reelMotion0 = useSharedValue(createReelMotion(1, 0, NORMAL_REEL_MS_PER_FACE));
  const reelMotion1 = useSharedValue(createReelMotion(1, 0, NORMAL_REEL_MS_PER_FACE));
  const reelMotion2 = useSharedValue(createReelMotion(1, 0, NORMAL_REEL_MS_PER_FACE));
  const reelLock0 = useSharedValue<number>(1);
  const reelLock1 = useSharedValue<number>(1);
  const reelLock2 = useSharedValue<number>(1);

  const reelMotions = useMemo<readonly SharedValue<ReelMotionState>[]>(
    () => [reelMotion0, reelMotion1, reelMotion2],
    [reelMotion0, reelMotion1, reelMotion2],
  );
  const reelLocks = useMemo<readonly SharedValue<number>[]>(
    () => [reelLock0, reelLock1, reelLock2],
    [reelLock0, reelLock1, reelLock2],
  );

  const isSpinning = spinState.phase === "spinning";

  const handleClockFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (!clockActiveShared.value) return;
      const rawDelta = frameInfo.timeSincePreviousFrame ?? 16.67;
      clockMsShared.value += Math.min(MAX_FRAME_DELTA_MS, Math.max(0, rawDelta));
    },
    [clockActiveShared, clockMsShared],
  );

  const clockFrameCallback = useFrameCallback(handleClockFrame, false);

  useEffect(() => {
    const shouldRun = isSpinning && !disabled;
    clockFrameCallback.setActive(shouldRun);
    scheduleOnUI(() => {
      clockActiveShared.value = shouldRun;
    });
  }, [clockActiveShared, clockFrameCallback, disabled, isSpinning]);

  const dismissActiveCutin = useCallback(() => {
    cutinQueueCountRef.current = Math.max(0, cutinQueueCountRef.current - 1);
    setCutinQueue((prev) => prev.slice(1));
  }, []);

  const restartReelsOnUI = useCallback(
    (indices: readonly ReelIndex[], useStaggeredStart = false) => {
      for (const idx of indices) {
        const motionShared = reelMotions[idx];
        const lockShared = reelLocks[idx];
        if (!motionShared || !lockShared) continue;
        const staggeredFace = INITIAL_SPIN_FACES[idx];
        scheduleOnUI(() => {
          const baseFace = useStaggeredStart ? staggeredFace : resolveSafeDieFace(lockShared.value);
          motionShared.value = createReelMotion(
            baseFace,
            clockMsShared.value,
            NORMAL_REEL_MS_PER_FACE,
          );
          lockShared.value = 0;
          clockActiveShared.value = true;
        });
      }
    },
    [clockActiveShared, clockMsShared, reelLocks, reelMotions],
  );

  const lockReelOnUI = useCallback(
    (reelIndex: ReelIndex, value: DieValue) => {
      const lockShared = reelLocks[reelIndex];
      if (!lockShared) return;
      scheduleOnUI(() => {
        lockShared.value = value;
      });
    },
    [reelLocks],
  );

  const rebaseReelOnUI = useCallback(
    (reelIndex: ReelIndex, msPerFace: number) => {
      const motionShared = reelMotions[reelIndex];
      if (!motionShared) return;
      scheduleOnUI(() => {
        motionShared.value = rebaseReelMotion(motionShared.value, clockMsShared.value, msPerFace);
      });
    },
    [clockMsShared, reelMotions],
  );

  const applySingleCue = useCallback(
    (
      cue: PresentationCue,
      nextState: SlotSpinState,
      wasVitaStop: boolean,
      pendingCutins: ActiveCutinPresentation[],
    ) => {
      switch (cue.type) {
        case "REEL_STOP":
          lockReelOnUI(cue.reelIndex, cue.value);
          playReelStopHaptic(wasVitaStop && cue.stopOrderIndex === 2);
          return;
        case "CUT_IN":
          cutinSeqRef.current += 1;
          pendingCutins.push({
            id: cutinSeqRef.current,
            kind: cue.kind,
            message: cue.message,
            durationMs: CUTIN_DEFINITIONS[cue.kind].durationMs,
          });
          return;
        case "VITA_CHANCE":
          rebaseReelOnUI(resolveRemainingSpinningReel(nextState), cue.msPerFace);
          return;
        case "VITA_MISS":
          playVitaMissHaptic();
          return;
        case "REEL_RESPIN":
          restartReelsOnUI(cue.reelIndices);
          return;
        default:
          return;
      }
    },
    [lockReelOnUI, rebaseReelOnUI, restartReelsOnUI],
  );

  const commitTransition = useCallback(
    (emittedCues: readonly PresentationCue[], nextState: SlotSpinState, wasVitaStop: boolean) => {
      spinStateRef.current = nextState;
      setSpinState(nextState);

      const pendingCutins: ActiveCutinPresentation[] = [];
      for (const cue of emittedCues) {
        applySingleCue(cue, nextState, wasVitaStop, pendingCutins);
      }
      if (pendingCutins.length > 0) {
        cutinQueueCountRef.current += pendingCutins.length;
        setCutinQueue((prev) => [...prev, ...pendingCutins]);
      }

      if (nextState.phase === "completed" && nextState.finalDice !== null) {
        scheduleOnUI(() => {
          clockActiveShared.value = false;
        });
        onRollComplete(nextState.finalDice);
      }
    },
    [applySingleCue, clockActiveShared, onRollComplete],
  );

  const startSpin = useCallback(() => {
    if (disabled || spinStateRef.current.phase === "spinning" || cutinQueueCountRef.current > 0) {
      return;
    }
    const result = transitionSlotSpin(spinStateRef.current, { type: "SPIN_START" }, spinConfig);
    if (result.state.phase !== "spinning") return;
    restartReelsOnUI(REEL_INDICES, true);
    commitTransition(result.emittedCues, result.state, false);
  }, [commitTransition, disabled, restartReelsOnUI, spinConfig]);

  const stopReelStandard = useCallback(
    (reelIndex: ReelIndex) => {
      const current = spinStateRef.current;
      if (disabled || cutinQueueCountRef.current > 0 || current.phase !== "spinning") return;
      if (current.stoppedReels[reelIndex] !== null) return;
      if (reelIndex === 2 && current.stopOrder.length < 2) return;
      const result = transitionSlotSpin(current, { type: "REEL_STOP", reelIndex }, spinConfig);
      commitTransition(result.emittedCues, result.state, false);
    },
    [commitTransition, disabled, spinConfig],
  );

  const commitVitaThirdStop = useCallback(
    (observedFace: DieValue) => {
      if (!mountedRef.current || disabledRef.current) return;
      const current = spinStateRef.current;
      if (current.phase !== "spinning" || current.stoppedReels[2] !== null) return;
      const result = transitionSlotSpin(
        current,
        { type: "REEL_STOP", reelIndex: 2, observedFace },
        spinConfig,
      );
      commitTransition(result.emittedCues, result.state, true);
    },
    [commitTransition, spinConfig],
  );

  const handleVitaThirdPressIn = useCallback(() => {
    const current = spinStateRef.current;
    if (
      disabled ||
      cutinQueueCountRef.current > 0 ||
      current.phase !== "spinning" ||
      current.stopOrder.length < 2 ||
      !current.vita.active
    ) {
      return;
    }
    scheduleOnUI(() => {
      if (reelLock2.value !== 0) return;
      const sampled = sampleReelFaceAt(reelMotion2.value, clockMsShared.value);
      reelLock2.value = sampled.face;
      clockActiveShared.value = false;
      scheduleOnRN(commitVitaThirdStop, sampled.face);
    });
  }, [clockActiveShared, clockMsShared, commitVitaThirdStop, disabled, reelLock2, reelMotion2]);

  const activeCutin = cutinQueue[0] ?? null;
  const isCutinOpen = activeCutin !== null;
  const firstTwoStopped = spinState.stopOrder.length >= 2;
  const isDanger = isDangerCabinetState(spinState);
  const banner = resolveCabinetBanner(spinState);
  const leverDisabled = disabled || isSpinning || isCutinOpen;

  return (
    <View
      style={[
        styles.cabinet,
        spinState.vita.active && (isDanger ? styles.cabinetDanger : styles.cabinetVita),
      ]}
    >
      <View style={styles.bannerArea}>
        <CabinetBanner banner={banner} />
      </View>

      <View style={styles.reelsStage}>
        <View style={styles.reelsRow}>
          {REEL_INDICES.map((index) => {
            const motionShared = reelMotions[index];
            const lockShared = reelLocks[index];
            if (!motionShared || !lockShared) return null;
            const isThirdReady =
              index === 2 && isSpinning && firstTwoStopped && spinState.stoppedReels[2] === null;
            return (
              <SlotReelStrip
                clockMsShared={clockMsShared}
                isDanger={isDanger}
                isHighlighted={isThirdReady}
                key={index}
                lockedFaceShared={lockShared}
                motionShared={motionShared}
                reducedMotion={reducedMotion}
              />
            );
          })}
        </View>

        {spinState.vita.missed ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.missOverlay]}>
            <VitaMissStamp visible={spinState.vita.missed} />
          </View>
        ) : null}
      </View>

      <View style={styles.stopButtonsRow}>
        {REEL_INDICES.map((index) => {
          const isLocked = spinState.stoppedReels[index] !== null;
          const buttonDisabled =
            disabled || !isSpinning || isCutinOpen || isLocked || (index === 2 && !firstTwoStopped);
          const isVitaTarget = index === 2 && !buttonDisabled && spinState.vita.active;

          return (
            <Pressable
              disabled={buttonDisabled}
              key={index}
              onPress={isVitaTarget ? handleVitaThirdPressIn : () => stopReelStandard(index)}
              onPressIn={isVitaTarget ? handleVitaThirdPressIn : undefined}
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
        disabled={leverDisabled}
        onPress={startSpin}
        style={({ pressed }) => [
          styles.leverButton,
          leverDisabled && styles.leverDisabled,
          pressed && !leverDisabled && styles.buttonPressed,
        ]}
      >
        <Text style={styles.leverText}>{isSpinning ? "回転中..." : "レバーを叩く（SPIN）"}</Text>
      </Pressable>

      <CutinPresentationLayer cutin={activeCutin} onDismiss={dismissActiveCutin} />
    </View>
  );
}

const styles = StyleSheet.create({
  cabinet: {
    backgroundColor: "#200C15",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "rgba(246, 211, 149, 0.45)",
    padding: 16,
    gap: 14,
  },
  cabinetVita: { borderColor: "#F6D395" },
  cabinetDanger: { borderColor: "#FF6275" },
  bannerArea: {
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#11070B",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.2)",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  idleBanner: { color: "#C7B8B2", fontSize: 13, fontWeight: "600" },
  bannerText: { fontSize: 14, fontWeight: "800" },
  bannerHot: { color: "#F6D395" },
  bannerDanger: { color: "#FF6275" },
  handText: { fontSize: 18, fontWeight: "900" },
  reelsStage: { position: "relative" },
  reelsRow: { flexDirection: "row", gap: 10 },
  missOverlay: { alignItems: "center", justifyContent: "center" },
  stopButtonsRow: { flexDirection: "row", gap: 10 },
  stopButton: {
    flex: 1,
    backgroundColor: "#A6173C",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 214, 153, 0.35)",
    paddingVertical: 14,
    alignItems: "center",
  },
  stopButtonDisabled: {
    backgroundColor: "#26161C",
    borderColor: "rgba(247, 222, 198, 0.12)",
    opacity: 0.55,
  },
  stopButtonVita: { backgroundColor: "#D8AE68" },
  stopButtonDanger: { backgroundColor: "#D11842" },
  stopButtonText: { color: "#FFF6E4", fontSize: 14, fontWeight: "900", letterSpacing: 1 },
  leverButton: {
    backgroundColor: "#F6D395",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FFF1C9",
    paddingVertical: 15,
    alignItems: "center",
  },
  leverDisabled: {
    backgroundColor: "#2B1920",
    borderColor: "rgba(247, 222, 198, 0.14)",
    opacity: 0.5,
  },
  leverText: { color: "#1D1206", fontSize: 16, fontWeight: "900" },
  buttonPressed: { opacity: 0.8 },
});
