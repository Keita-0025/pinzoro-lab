import { Canvas, Group, Picture } from "@shopify/react-native-skia";
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { CUTIN_DEFINITIONS } from "@/domain/games/chinchiro/cutin.data";
import type { PresentationCue, ReelIndex } from "@/domain/games/chinchiro/presentation";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import { detectTenpaiPair, resolveRemainingReelIndex } from "@/domain/games/chinchiro/slotMotion";
import {
  SLOT_CANVAS_HEIGHT,
  SLOT_CANVAS_WIDTH,
  SLOT_LAYOUT,
  type SlotRect,
} from "@/domain/games/chinchiro/slotMotion.data";
import {
  createInitialSlotSpinState,
  type SlotSpinConfig,
  type SlotSpinState,
  transitionSlotSpin,
} from "@/domain/games/chinchiro/slotSession";
import { resolvePlayerColorBySeatIndex } from "@/domain/session/playerColors";
import { formatHandLabel } from "@/features/games/chinchiro/handLabel";
import {
  type ActiveCutinPresentation,
  CutinPresentationLayer,
} from "@/features/games/chinchiro/renderers/slot/CutinPresentationLayer";
import { FreezePresentationLayer } from "@/features/games/chinchiro/renderers/slot/FreezePresentationLayer";
import { FreezeRespinAuraOverlay } from "@/features/games/chinchiro/renderers/slot/FreezeRespinAuraOverlay";
import { SlotTopPillOverlay } from "@/features/games/chinchiro/renderers/slot/SlotTopPillOverlay";
import {
  formatSlotTopPillText,
  resolveSlotMarqueePresentation,
} from "@/features/games/chinchiro/renderers/slot/slotMarqueeViewModel";
import { dismissCutinById } from "@/features/games/chinchiro/renderers/slot/slotPresentationQueue";
import { TurnChangeBannerOverlay } from "@/features/games/chinchiro/renderers/slot/TurnChangeBannerOverlay";
import { useFreezeOrchestrator } from "@/features/games/chinchiro/renderers/slot/useFreezeOrchestrator";
import {
  announceFinalHandForIos,
  useSlotFeedback,
} from "@/features/games/chinchiro/renderers/slot/useSlotFeedback";
import { useSlotStageMotion } from "@/features/games/chinchiro/renderers/slot/useSlotStageMotion";
import { useTurnChangeBanner } from "@/features/games/chinchiro/renderers/slot/useTurnChangeBanner";
import { VitaMissStamp } from "@/features/games/chinchiro/renderers/slot/VitaMissStamp";
import type { ChinchiroRendererProps } from "@/features/games/chinchiro/renderers/types";
import {
  playLeverPullHaptic,
  playReelStopHaptic,
  playTenpaiHaptic,
  playVitaMissHaptic,
  playVitaTriggerHaptic,
} from "@/infrastructure/device/haptics";

const REEL_INDICES: readonly ReelIndex[] = [0, 1, 2];
const SLOT_ASPECT_RATIO = SLOT_CANVAS_WIDTH / SLOT_CANVAS_HEIGHT;

function toScaledRectStyle(rect: SlotRect, scale: number) {
  return {
    left: rect.x * scale,
    top: rect.y * scale,
    width: rect.w * scale,
    height: rect.h * scale,
  };
}

function resolveEffectiveTurnBannerOverlay(input: {
  readonly turnBanner: ChinchiroRendererProps["turnBanner"];
  readonly turnBannerGuideText: string | undefined;
  readonly turnBannerWaitingForOthers: boolean | undefined;
  readonly turnBannerWaitingGuideText: string | undefined;
  readonly isPresentationBusy: boolean;
  readonly ctrl: ReturnType<typeof useTurnChangeBanner>;
}) {
  const normalizedBanner = input.turnBanner ?? null;
  const waitingForOthers = Boolean(normalizedBanner && input.turnBannerWaitingForOthers);
  const isWaitingExternalAck =
    waitingForOthers && input.ctrl.isDismissedForCurrentTurn && !input.isPresentationBusy;
  const visible = input.ctrl.visibleDescriptor;
  return {
    isInputLocked: input.ctrl.isInputLocked || waitingForOthers,
    banner: visible ?? (isWaitingExternalAck ? normalizedBanner : null),
    isDismissable: visible !== null ? input.ctrl.isDismissable : false,
    guideText:
      visible !== null
        ? input.turnBannerGuideText
        : (input.turnBannerWaitingGuideText ?? input.turnBannerGuideText),
  };
}

export function SlotMachineRenderer({
  disabled,
  allowVita,
  vitaTriggerRate,
  onRollComplete,
  rollAttemptKey,
  playerName,
  remainingRolls,
  tableLabel,
  turnBanner,
  turnBannerGuideText,
  turnBannerWaitingForOthers,
  turnBannerWaitingGuideText,
  onTurnBannerDismiss,
}: ChinchiroRendererProps) {
  const reducedMotion = useReducedMotion();
  const [stageWidth, setStageWidth] = useState(344);
  const [spinState, setSpinState] = useState<SlotSpinState>(() => createInitialSlotSpinState());
  const [isResultCommitted, setIsResultCommitted] = useState(false);
  const [cutinQueue, setCutinQueue] = useState<readonly ActiveCutinPresentation[]>([]);

  const stageViewRef = useRef<ComponentRef<typeof View> | null>(null);
  const spinStateRef = useRef<SlotSpinState>(spinState);
  const resultCommittedRef = useRef<boolean>(false);
  const inFlightAttemptKeyRef = useRef<string | null>(null);
  const lastCommittedAttemptKeyRef = useRef<string | null>(null);
  const rollAttemptKeyRef = useRef<string | undefined>(rollAttemptKey);
  const cutinQueueCountRef = useRef<number>(0);
  const cutinSeqRef = useRef<number>(0);
  const disabledRef = useRef<boolean>(disabled);
  const startSlowRespinRef = useRef<(msPerFace: number) => void>(() => undefined);
  const autoStopReelRef = useRef<(reelIndex: ReelIndex) => void>(() => undefined);
  const announcedSpinRef = useRef<SlotSpinState | null>(null);
  const { isMounted, clearPendingHaptics, runManagedHaptic, playSlotSound } = useSlotFeedback();

  useLayoutEffect(() => {
    disabledRef.current = disabled;
    rollAttemptKeyRef.current = rollAttemptKey;
    if (rollAttemptKey !== lastCommittedAttemptKeyRef.current) {
      lastCommittedAttemptKeyRef.current = null;
    }
  }, [disabled, rollAttemptKey]);

  const freezeOrchestrator = useFreezeOrchestrator({
    stageViewRef,
    disabled,
    reducedMotion,
    playSlotSound,
    onStartSlowRespin: (msPerFace) => startSlowRespinRef.current(msPerFace),
    onAutoStopReel: (reelIndex) => autoStopReelRef.current(reelIndex),
  });
  const {
    startFreezeSequence,
    dismissActiveFreeze,
    scheduleCompletionCooldown,
    cancelFreeze,
    isInputLocked: isFreezeLocked,
  } = freezeOrchestrator;

  const resetCompletedMarquee = useCallback(() => {
    if (spinStateRef.current.phase !== "completed" && !resultCommittedRef.current) return;
    resultCommittedRef.current = false;
    setIsResultCommitted(false);
    if (spinStateRef.current.phase === "completed") {
      const idle = createInitialSlotSpinState();
      spinStateRef.current = idle;
      setSpinState(idle);
    }
  }, []);

  const activeCutin = cutinQueue[0] ?? null;
  const isCutinOpen = activeCutin !== null;
  const isPresentationBusy = isCutinOpen || isFreezeLocked;
  const turnBannerCtrl = useTurnChangeBanner({
    descriptor: turnBanner,
    isPresentationBusy,
    onBannerShown: resetCompletedMarquee,
    onBannerDismiss: onTurnBannerDismiss,
  });
  const turnBannerOverlay = resolveEffectiveTurnBannerOverlay({
    turnBanner,
    turnBannerGuideText,
    turnBannerWaitingForOthers,
    turnBannerWaitingGuideText,
    isPresentationBusy,
    ctrl: turnBannerCtrl,
  });

  const isFreezeLockedRef = useRef<boolean>(isFreezeLocked);
  const isTurnBannerLockedRef = useRef<boolean>(turnBannerOverlay.isInputLocked);

  useLayoutEffect(() => {
    isFreezeLockedRef.current = isFreezeLocked;
    isTurnBannerLockedRef.current = turnBannerOverlay.isInputLocked;
  }, [isFreezeLocked, turnBannerOverlay.isInputLocked]);

  const spinConfig = useMemo<SlotSpinConfig>(
    () => ({ allowVita, vitaTriggerRate }),
    [allowVita, vitaTriggerRate],
  );

  const isSpinning = spinState.phase === "spinning";
  const canStopReels =
    isSpinning && !disabled && !isPresentationBusy && !turnBannerOverlay.isInputLocked;
  const leverDisabled =
    disabled || isSpinning || isPresentationBusy || turnBannerOverlay.isInputLocked;
  const tenpai = useMemo(() => detectTenpaiPair(spinState.stoppedReels), [spinState.stoppedReels]);
  const remainingReel = useMemo(
    () => resolveRemainingReelIndex(spinState.stoppedReels),
    [spinState.stoppedReels],
  );
  const marquee = useMemo(
    () =>
      resolveSlotMarqueePresentation(
        spinState,
        disabled || turnBannerOverlay.isInputLocked,
        isResultCommitted,
      ),
    [disabled, isResultCommitted, spinState, turnBannerOverlay.isInputLocked],
  );
  const topPillPlayerColor = turnBanner
    ? resolvePlayerColorBySeatIndex(turnBanner.seatOrder)
    : null;
  const isTopPillParent = turnBanner?.role === "parent";
  const topPillText = useMemo(
    () =>
      formatSlotTopPillText(
        playerName,
        remainingRolls,
        topPillPlayerColor ? undefined : tableLabel,
      ),
    [playerName, remainingRolls, tableLabel, topPillPlayerColor],
  );
  const hasTopPill = topPillText.length > 0 || topPillPlayerColor !== null;
  const isVitaPresentationActive = isSpinning && spinState.vita.active;
  const finalHandAnnouncement =
    isResultCommitted && spinState.phase === "completed" && spinState.finalHand !== null
      ? `確定結果：${formatHandLabel(spinState.finalHand)}`
      : "";

  useEffect(() => {
    if (!isMounted()) return;
    if (finalHandAnnouncement.length === 0) {
      announcedSpinRef.current = null;
      return;
    }
    if (announcedSpinRef.current === spinState) return;
    announcedSpinRef.current = spinState;
    announceFinalHandForIos(finalHandAnnouncement);
  }, [finalHandAnnouncement, isMounted, spinState]);

  const stageMotion = useSlotStageMotion({
    disabled,
    isSpinning,
    canStopReels,
    leverDisabled,
    isVitaActive: isVitaPresentationActive,
    remainingReel,
    tenpai,
    marquee,
    hasTopPill,
    reducedMotion,
  });

  useLayoutEffect(() => {
    startSlowRespinRef.current = (msPerFace: number) => {
      stageMotion.restartReelsOnUI(REEL_INDICES, true, msPerFace);
    };
  }, [stageMotion]);

  const resetUncommittedSpin = useCallback(() => {
    cancelFreeze();
    isFreezeLockedRef.current = false;
    inFlightAttemptKeyRef.current = null;
    lastCommittedAttemptKeyRef.current = null;
    resultCommittedRef.current = false;
    setIsResultCommitted(false);
    const reset = createInitialSlotSpinState();
    spinStateRef.current = reset;
    setSpinState(reset);
    cutinQueueCountRef.current = 0;
    setCutinQueue([]);
    clearPendingHaptics();
    stageMotion.lockReelOnUI(0, 1);
    stageMotion.lockReelOnUI(1, 3);
    stageMotion.lockReelOnUI(2, 5);
  }, [cancelFreeze, clearPendingHaptics, stageMotion]);

  useEffect(() => {
    if (!disabled) return;
    const current = spinStateRef.current;
    const hasUncommitted =
      current.phase === "spinning" ||
      (current.phase === "completed" && !resultCommittedRef.current);
    if (!hasUncommitted) return;
    resetUncommittedSpin();
  }, [disabled, resetUncommittedSpin]);

  useEffect(() => {
    const inFlightKey = inFlightAttemptKeyRef.current;
    if (inFlightKey === null || rollAttemptKey === inFlightKey) return;
    resetUncommittedSpin();
  }, [resetUncommittedSpin, rollAttemptKey]);

  useLayoutEffect(() => {
    cutinQueueCountRef.current = cutinQueue.length;
  }, [cutinQueue]);

  const dismissActiveCutin = useCallback((cutinId: number) => {
    setCutinQueue((prev) => dismissCutinById(prev, cutinId));
  }, []);

  const handleReelStopCue = useCallback(
    (
      cue: Extract<PresentationCue, { readonly type: "REEL_STOP" }>,
      wasVitaStop: boolean,
      wasFreezeAutoStop: boolean,
    ) => {
      const isFinalVita = wasVitaStop && cue.stopOrderIndex === 2;
      if (!isFinalVita) stageMotion.lockReelOnUI(cue.reelIndex, cue.value);
      if (wasFreezeAutoStop) return;
      playReelStopHaptic(isFinalVita);
      playSlotSound("stop");
    },
    [playSlotSound, stageMotion],
  );

  const applySingleCue = useCallback(
    (
      cue: PresentationCue,
      nextState: SlotSpinState,
      wasVitaStop: boolean,
      wasFreezeAutoStop: boolean,
      pendingCutins: ActiveCutinPresentation[],
    ) => {
      switch (cue.type) {
        case "REEL_STOP":
          handleReelStopCue(cue, wasVitaStop, wasFreezeAutoStop);
          return;
        case "CUT_IN":
          cutinSeqRef.current += 1;
          pendingCutins.push({
            id: cutinSeqRef.current,
            kind: cue.kind,
            message: cue.message,
            steps: cue.steps,
            progressionMode: cue.progressionMode,
            durationMs: CUTIN_DEFINITIONS[cue.kind].durationMs,
          });
          return;
        case "VITA_CHANCE": {
          const targetIdx = resolveRemainingReelIndex(nextState.stoppedReels);
          if (targetIdx !== null) stageMotion.rebaseReelOnUI(targetIdx, cue.msPerFace);
          runManagedHaptic(playVitaTriggerHaptic);
          playSlotSound("vita_trigger");
          return;
        }
        case "VITA_MISS":
          playVitaMissHaptic();
          playSlotSound("vita_miss");
          return;
        case "FREEZE":
          clearPendingHaptics();
          if (startFreezeSequence(cue)) {
            isFreezeLockedRef.current = true;
          }
          return;
        case "HAND_BANNER":
          if (!wasFreezeAutoStop && cue.hand.rank >= 11) {
            playSlotSound("win");
          }
          return;
        case "REEL_RESPIN":
          if (cue.reason !== "freeze_override") {
            stageMotion.restartReelsOnUI(cue.reelIndices, false, cue.msPerFace);
          }
          return;
        default:
          return;
      }
    },
    [
      clearPendingHaptics,
      handleReelStopCue,
      playSlotSound,
      runManagedHaptic,
      stageMotion,
      startFreezeSequence,
    ],
  );

  const verifyAndCommitCompletedRoll = useCallback(
    (nextState: SlotSpinState): boolean => {
      if (nextState.phase !== "completed" || nextState.finalDice === null) return true;
      const capturedKey = inFlightAttemptKeyRef.current;
      if (capturedKey !== null && rollAttemptKeyRef.current !== capturedKey) {
        resetUncommittedSpin();
        return false;
      }
      const accepted = onRollComplete(nextState.finalDice, capturedKey ?? undefined) !== false;
      if (!accepted) {
        resetUncommittedSpin();
        return false;
      }
      lastCommittedAttemptKeyRef.current = capturedKey;
      inFlightAttemptKeyRef.current = null;
      resultCommittedRef.current = true;
      setIsResultCommitted(true);
      return true;
    },
    [onRollComplete, resetUncommittedSpin],
  );

  const commitTransition = useCallback(
    (
      emittedCues: readonly PresentationCue[],
      nextState: SlotSpinState,
      wasVitaStop: boolean,
      wasFreezeAutoStop = false,
    ) => {
      if (!verifyAndCommitCompletedRoll(nextState)) return;

      const hadTenpai = detectTenpaiPair(spinStateRef.current.stoppedReels) !== null;
      const hasTenpaiNow = detectTenpaiPair(nextState.stoppedReels) !== null;
      spinStateRef.current = nextState;
      setSpinState(nextState);

      const pendingCutins: ActiveCutinPresentation[] = [];
      for (const cue of emittedCues) {
        applySingleCue(cue, nextState, wasVitaStop, wasFreezeAutoStop, pendingCutins);
      }
      if (!hadTenpai && hasTenpaiNow && !nextState.vita.active && !wasFreezeAutoStop) {
        runManagedHaptic(playTenpaiHaptic);
        playSlotSound("tenpai");
      }
      if (pendingCutins.length > 0) {
        cutinQueueCountRef.current += pendingCutins.length;
        setCutinQueue((prev) => [...prev, ...pendingCutins]);
      }
      if (nextState.phase === "completed" && nextState.freeze.triggered) {
        scheduleCompletionCooldown();
      }
    },
    [
      applySingleCue,
      playSlotSound,
      runManagedHaptic,
      scheduleCompletionCooldown,
      verifyAndCommitCompletedRoll,
    ],
  );

  useLayoutEffect(() => {
    autoStopReelRef.current = (reelIndex: ReelIndex) => {
      if (!isMounted() || disabledRef.current) return;
      const current = spinStateRef.current;
      if (current.phase !== "spinning" || current.stoppedReels[reelIndex] !== null) return;
      const result = transitionSlotSpin(current, { type: "REEL_STOP", reelIndex }, spinConfig);
      commitTransition(result.emittedCues, result.state, false, true);
    };
  }, [commitTransition, isMounted, spinConfig]);

  const startSpin = useCallback(() => {
    if (
      disabled ||
      isFreezeLockedRef.current ||
      isTurnBannerLockedRef.current ||
      spinStateRef.current.phase === "spinning" ||
      cutinQueueCountRef.current > 0 ||
      (rollAttemptKeyRef.current !== undefined &&
        rollAttemptKeyRef.current === lastCommittedAttemptKeyRef.current)
    ) {
      return;
    }
    const result = transitionSlotSpin(spinStateRef.current, { type: "SPIN_START" }, spinConfig);
    if (result.state.phase !== "spinning") return;
    inFlightAttemptKeyRef.current = rollAttemptKeyRef.current ?? null;
    resultCommittedRef.current = false;
    setIsResultCommitted(false);
    clearPendingHaptics();
    const hasFreezeCue = result.emittedCues.some((cue) => cue.type === "FREEZE");
    if (!hasFreezeCue) {
      stageMotion.markLeverPulledOnUI();
      runManagedHaptic(playLeverPullHaptic);
      playSlotSound("lever");
      stageMotion.restartReelsOnUI(REEL_INDICES, true);
    }
    commitTransition(result.emittedCues, result.state, false);
  }, [
    clearPendingHaptics,
    commitTransition,
    disabled,
    playSlotSound,
    runManagedHaptic,
    spinConfig,
    stageMotion,
  ]);

  const commitVitaStop = useCallback(
    (reelIndex: ReelIndex, observedFace: DieValue) => {
      if (
        !isMounted() ||
        disabledRef.current ||
        isFreezeLockedRef.current ||
        isTurnBannerLockedRef.current
      ) {
        return;
      }
      const current = spinStateRef.current;
      if (current.phase !== "spinning" || current.stoppedReels[reelIndex] !== null) return;
      const result = transitionSlotSpin(
        current,
        { type: "REEL_STOP", reelIndex, observedFace },
        spinConfig,
      );
      commitTransition(result.emittedCues, result.state, true);
    },
    [commitTransition, isMounted, spinConfig],
  );

  const handleVitaStopPressIn = useCallback(
    (reelIndex: ReelIndex) => {
      const current = spinStateRef.current;
      if (
        disabled ||
        isFreezeLockedRef.current ||
        isTurnBannerLockedRef.current ||
        cutinQueueCountRef.current > 0 ||
        current.phase !== "spinning" ||
        current.stopOrder.length < 2 ||
        !current.vita.active ||
        current.stoppedReels[reelIndex] !== null
      ) {
        return;
      }
      stageMotion.sampleAndLockVitaReelOnUI(reelIndex, commitVitaStop);
    },
    [commitVitaStop, disabled, stageMotion],
  );

  const stopReelStandard = useCallback(
    (reelIndex: ReelIndex) => {
      const current = spinStateRef.current;
      if (
        disabled ||
        isFreezeLockedRef.current ||
        isTurnBannerLockedRef.current ||
        cutinQueueCountRef.current > 0 ||
        current.phase !== "spinning"
      ) {
        return;
      }
      if (current.stoppedReels[reelIndex] !== null) return;
      if (current.vita.active && current.stopOrder.length >= 2) {
        handleVitaStopPressIn(reelIndex);
        return;
      }
      const result = transitionSlotSpin(current, { type: "REEL_STOP", reelIndex }, spinConfig);
      commitTransition(result.emittedCues, result.state, false);
    },
    [commitTransition, disabled, handleVitaStopPressIn, spinConfig],
  );

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0) setStageWidth(measured);
  }, []);

  const stageHeight = Math.max(1, Math.round(stageWidth / SLOT_ASPECT_RATIO));
  const canvasScale = stageWidth / SLOT_CANVAS_WIDTH;
  const missOverlayStyle = toScaledRectStyle(SLOT_LAYOUT.reelWindow, canvasScale);

  return (
    <View
      collapsable={false}
      onLayout={handleStageLayout}
      ref={stageViewRef}
      style={[styles.stageRoot, { height: stageHeight }]}
    >
      <Canvas pointerEvents="none" style={{ width: stageWidth, height: stageHeight }}>
        <Group transform={[{ scale: canvasScale }]}>
          <Picture picture={stageMotion.staticPicture} />
          <Picture picture={stageMotion.dynamicFramePicture} />
        </Group>
      </Canvas>

      <FreezeRespinAuraOverlay
        active={freezeOrchestrator.isAuraActive}
        canvasScale={canvasScale}
        reducedMotion={reducedMotion}
        stageHeight={stageHeight}
        stageWidth={stageWidth}
        stopPulses={freezeOrchestrator.stopPulses}
      />

      <SlotTopPillOverlay
        canvasScale={canvasScale}
        isParent={isTopPillParent}
        isVitaPresentationActive={isVitaPresentationActive}
        playerColor={topPillPlayerColor}
        rect={SLOT_LAYOUT.topPill}
        text={topPillText}
      />

      <View
        accessibilityLiveRegion="polite"
        accessible={finalHandAnnouncement.length > 0}
        pointerEvents="none"
        style={styles.srOnly}
      >
        <Text>{finalHandAnnouncement}</Text>
      </View>

      {spinState.vita.missed ? (
        <View pointerEvents="none" style={[styles.missOverlay, missOverlayStyle]}>
          <VitaMissStamp visible={spinState.vita.missed} />
        </View>
      ) : null}

      <Pressable
        accessibilityLabel="スタートレバーを引く"
        accessibilityRole="button"
        disabled={leverDisabled}
        onPress={startSpin}
        style={[styles.hitZone, toScaledRectStyle(SLOT_LAYOUT.leverHitBox, canvasScale)]}
      />

      {REEL_INDICES.map((index) => {
        const isLocked = spinState.stoppedReels[index] !== null;
        const buttonDisabled = !canStopReels || isLocked;
        const isVitaTarget = !buttonDisabled && spinState.vita.active && remainingReel === index;

        return (
          <Pressable
            accessibilityLabel={
              isVitaTarget ? `リール${index + 1}をビタ押し停止` : `リール${index + 1}を停止`
            }
            accessibilityRole="button"
            disabled={buttonDisabled}
            key={index}
            onPress={
              isVitaTarget ? () => handleVitaStopPressIn(index) : () => stopReelStandard(index)
            }
            onPressIn={isVitaTarget ? () => handleVitaStopPressIn(index) : undefined}
            style={[
              styles.hitZone,
              toScaledRectStyle(SLOT_LAYOUT.stopButtonHitBoxes[index], canvasScale),
            ]}
          />
        );
      })}

      <TurnChangeBannerOverlay
        banner={turnBannerOverlay.banner}
        guideText={turnBannerOverlay.guideText}
        isDismissable={turnBannerOverlay.isDismissable}
        onTap={turnBannerCtrl.handleTap}
        reducedMotion={reducedMotion}
      />
      <CutinPresentationLayer cutin={activeCutin} onDismiss={dismissActiveCutin} />
      <FreezePresentationLayer
        freeze={freezeOrchestrator.activeFreeze}
        onDismiss={dismissActiveFreeze}
        snapshotImage={freezeOrchestrator.snapshotImage}
        stageBounds={freezeOrchestrator.stageBounds}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stageRoot: {
    width: "100%",
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#0a0205",
    position: "relative",
  },
  srOnly: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  hitZone: { position: "absolute" },
  missOverlay: { position: "absolute", alignItems: "center", justifyContent: "center" },
});
