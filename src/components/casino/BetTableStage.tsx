import { Canvas, Group, Picture } from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import {
  type FrameCallback,
  type FrameInfo,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import {
  createBetShow,
  evaluateShowPlaybackTime,
  formatBetAmountBreakdown,
  pickNextThrowStyle,
} from "@/domain/chips/betMotion";
import {
  BET_AMOUNTS,
  type BetAmountOption,
  STAGE_LOGICAL_WIDTH,
  type StageModeId,
  type ThrowStyleId,
} from "@/domain/chips/betMotion.data";
import type { BetShow } from "@/domain/chips/betShowBuilder";
import {
  type BetStageResetInput,
  createBetStageResetInput,
  isSameBetStageResetInput,
  resolveInitialBetAmount,
  resolveInitialStageMode,
} from "@/domain/chips/betStageState";
import { evaluateCustomBetControlState, parseCustomBetInput } from "@/domain/chips/customBetInput";
import { BetDeckControls } from "./BetDeckControls";
import { createBackdropPicture } from "./drawBackdropSkia";
import { createRackChipPicture } from "./drawChipPicturesSkia";
import { createShowFramePicture } from "./drawShowEffectsSkia";
import { getSharedCasinoSkiaFonts, getSharedChipSpadePath } from "./skiaPrimitives";
import { CASINO_THEME } from "./theme.data";
import { useBetConfirmGuard } from "./useBetConfirmGuard";

export interface BetTableStageProps {
  readonly turnKey?: string;
  readonly initialAmount?: number;
  readonly startWithOpening?: boolean;
  readonly playerBadge?: string;
  readonly playerName?: string;
  readonly playerChips?: number;
  readonly confirmButtonLabel?: string;
  readonly confirmGuardMs?: number;
  readonly onAmountChange?: (amount: number) => void;
  readonly onConfirmBet?: (amount: number) => void;
  readonly quickStartLabel?: string;
  readonly quickStartDisabled?: boolean;
  readonly quickStartHint?: string | null;
  readonly onQuickStart?: () => void;
}

interface BetStageSnapshot {
  readonly amount: number;
  readonly mode: StageModeId;
  readonly show: BetShow;
}

const CUSTOM_THROW_DEBOUNCE_MS = 450;

function resolveClampedInitialBet(
  initialAmount: number | undefined,
  playerChips: number | undefined,
): number {
  const baseInitial = resolveInitialBetAmount(initialAmount);
  if (playerChips !== undefined && playerChips > 0) {
    return Math.min(baseInitial, playerChips);
  }
  return baseInitial;
}

function isOverPlayerChips(amount: number, playerChips: number | undefined): boolean {
  return playerChips !== undefined && (playerChips <= 0 || amount > playerChips);
}

export function BetTableStage({
  turnKey,
  initialAmount,
  startWithOpening = false,
  playerBadge,
  playerName,
  playerChips,
  confirmButtonLabel,
  confirmGuardMs = 0,
  onAmountChange,
  onConfirmBet,
  quickStartLabel,
  quickStartDisabled = false,
  quickStartHint,
  onQuickStart,
}: BetTableStageProps) {
  const reducedMotion = useReducedMotion();
  const clampedInitial = resolveClampedInitialBet(initialAmount, playerChips);
  const resetInput = useMemo(
    () => createBetStageResetInput(turnKey, clampedInitial, startWithOpening),
    [clampedInitial, startWithOpening, turnKey],
  );
  const styleBagsRef = useRef<Map<number, ThrowStyleId[]>>(new Map());
  const customThrowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [stageWidth, setStageWidth] = useState(340);
  const confirmGuard = useBetConfirmGuard(turnKey, confirmGuardMs, onConfirmBet, onQuickStart);

  const [prevResetInput, setPrevResetInput] = useState<BetStageResetInput>(resetInput);
  const [stage, setStage] = useState<BetStageSnapshot>(() => {
    const initialMode = resolveInitialStageMode(clampedInitial, startWithOpening);
    return {
      amount: clampedInitial,
      mode: initialMode,
      show: createBetShow(clampedInitial, initialMode),
    };
  });
  const [inputText, setInputText] = useState<string>(() => String(clampedInitial));
  const [initialBreakdown] = useState<string>(() =>
    formatBetAmountBreakdown(
      stage.show.amount,
      stage.show.bodies.flatMap((body) => body.ids),
    ),
  );
  const lastSyncedResetInputRef = useRef<BetStageResetInput | null>(null);
  const latestInputTextRef = useRef<string>(inputText);
  const stageAmountRef = useRef<number>(stage.amount);
  const stageModeRef = useRef<StageModeId>(stage.mode);
  const skipBlurForConfirmRef = useRef<boolean>(false);

  if (!isSameBetStageResetInput(prevResetInput, resetInput)) {
    const nextMode = resolveInitialStageMode(clampedInitial, startWithOpening, stage.mode);
    const nextShow = createBetShow(clampedInitial, nextMode);
    setPrevResetInput(resetInput);
    setStage({ amount: clampedInitial, mode: nextMode, show: nextShow });
    setInputText(String(clampedInitial));
  }

  const controlState = evaluateCustomBetControlState(inputText, stage.amount, playerChips);

  const isCompactStage = stageWidth <= 580;
  const stageAspectRatio = isCompactStage ? 800 / 680 : 800 / 540;
  const stageLogicalHeight = isCompactStage ? 680 : 540;
  const viewHeight = Math.max(1, Math.round(stageWidth / stageAspectRatio));
  const canvasScale = stageWidth / STAGE_LOGICAL_WIDTH;

  const fonts = useMemo(() => getSharedCasinoSkiaFonts(), []);
  const spadePath = useMemo(() => getSharedChipSpadePath(), []);

  const rackPictures = useMemo(
    () =>
      BET_AMOUNTS.map((value) => ({
        value,
        picture: createRackChipPicture(value, fonts, spadePath),
      })),
    [fonts, spadePath],
  );

  const backdropPicture = useMemo(
    () => createBackdropPicture(stage.amount, stageLogicalHeight, fonts),
    [stage.amount, stageLogicalHeight, fonts],
  );

  const showShared = useSharedValue<BetShow>(stage.show);
  const breakdownShared = useSharedValue<string>(initialBreakdown);
  const stageHeightShared = useSharedValue<number>(stageLogicalHeight);
  const elapsedSecShared = useSharedValue<number>(0);
  const shouldSnapInitially = stage.mode === "opening" || reducedMotion;
  const playbackSecShared = useSharedValue<number>(
    shouldSnapInitially ? stage.show.lengthSec + 1 : 0,
  );
  const isPlayingShared = useSharedValue<boolean>(false);
  const playbackIdRef = useRef<number>(0);
  const playbackIdShared = useSharedValue<number>(0);

  const frameCallbackRef = useRef<FrameCallback | null>(null);
  const stopFrameLoop = useCallback((expectedPlaybackId: number) => {
    if (playbackIdRef.current !== expectedPlaybackId) return;
    frameCallbackRef.current?.setActive(false);
  }, []);

  const clearCustomThrowTimer = useCallback(() => {
    if (customThrowTimerRef.current !== null) {
      clearTimeout(customThrowTimerRef.current);
      customThrowTimerRef.current = null;
    }
  }, []);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      if (!isPlayingShared.value) {
        scheduleOnRN(stopFrameLoop, playbackIdShared.value);
        return;
      }
      const deltaMs = frameInfo.timeSincePreviousFrame ?? 16.67;
      const deltaSec = Math.min(0.034, Math.max(0, deltaMs * 0.001));
      elapsedSecShared.value += deltaSec;
      const currentShow = showShared.value;
      const nextTime = evaluateShowPlaybackTime(elapsedSecShared.value, currentShow.endSec, 1);
      playbackSecShared.value = nextTime;
      if (nextTime >= currentShow.lengthSec) {
        isPlayingShared.value = false;
        scheduleOnRN(stopFrameLoop, playbackIdShared.value);
      }
    },
    [
      elapsedSecShared,
      isPlayingShared,
      playbackIdShared,
      playbackSecShared,
      showShared,
      stopFrameLoop,
    ],
  );

  const frameCallback = useFrameCallback(handleFrame, false);

  useEffect(() => {
    frameCallbackRef.current = frameCallback;
    return () => {
      playbackIdRef.current += 1;
      frameCallbackRef.current = null;
      lastSyncedResetInputRef.current = null;
      scheduleOnUI(() => {
        "worklet";
        isPlayingShared.value = false;
      });
    };
  }, [frameCallback, isPlayingShared]);

  const startPlayback = useCallback(
    (nextShow: BetShow, snapToEnd: boolean) => {
      const nextPlaybackId = playbackIdRef.current + 1;
      playbackIdRef.current = nextPlaybackId;
      const nextBreakdown = formatBetAmountBreakdown(
        nextShow.amount,
        nextShow.bodies.flatMap((body) => body.ids),
      );
      const shouldSnap = snapToEnd || reducedMotion;

      scheduleOnUI(() => {
        "worklet";
        showShared.value = nextShow;
        breakdownShared.value = nextBreakdown;
        elapsedSecShared.value = 0;
        playbackSecShared.value = shouldSnap ? nextShow.lengthSec + 1 : 0;
        isPlayingShared.value = !shouldSnap;
        playbackIdShared.value = nextPlaybackId;
      });

      if (shouldSnap) {
        stopFrameLoop(nextPlaybackId);
        return;
      }
      frameCallbackRef.current?.setActive(true);
    },
    [
      breakdownShared,
      elapsedSecShared,
      isPlayingShared,
      playbackIdShared,
      playbackSecShared,
      reducedMotion,
      showShared,
      stopFrameLoop,
    ],
  );

  useEffect(() => {
    stageHeightShared.value = stageLogicalHeight;
  }, [stageHeightShared, stageLogicalHeight]);

  useEffect(() => {
    if (!reducedMotion) return;
    const nextPlaybackId = playbackIdRef.current + 1;
    playbackIdRef.current = nextPlaybackId;
    scheduleOnUI(() => {
      "worklet";
      isPlayingShared.value = false;
      playbackSecShared.value = showShared.value.lengthSec + 1;
      playbackIdShared.value = nextPlaybackId;
    });
    stopFrameLoop(nextPlaybackId);
  }, [
    isPlayingShared,
    playbackIdShared,
    playbackSecShared,
    reducedMotion,
    showShared,
    stopFrameLoop,
  ]);

  useEffect(() => {
    if (isSameBetStageResetInput(lastSyncedResetInputRef.current, resetInput)) return;
    lastSyncedResetInputRef.current = resetInput;
    latestInputTextRef.current = String(stage.amount);
    stageAmountRef.current = stage.amount;
    stageModeRef.current = stage.mode;
    skipBlurForConfirmRef.current = false;
    styleBagsRef.current.clear();
    startPlayback(stage.show, stage.mode === "opening");
  }, [resetInput, stage.amount, stage.mode, stage.show, startPlayback]);

  const dynamicFramePicture = useDerivedValue(() => {
    return createShowFramePicture(
      showShared.value,
      playbackSecShared.value,
      stageHeightShared.value,
      breakdownShared.value,
      fonts,
      spadePath,
    );
  }, [fonts, spadePath]);

  const onAmountChangeRef = useRef(onAmountChange);
  useEffect(() => {
    onAmountChangeRef.current = onAmountChange;
  }, [onAmountChange]);

  const triggerThrow = useCallback(
    (nextAmount: number) => {
      const nextStyle = pickNextThrowStyle(nextAmount, stageModeRef.current, styleBagsRef.current);
      const nextShow = createBetShow(nextAmount, nextStyle);
      stageAmountRef.current = nextAmount;
      stageModeRef.current = nextStyle;
      setStage({ amount: nextAmount, mode: nextStyle, show: nextShow });
      onAmountChangeRef.current?.(nextAmount);
      startPlayback(nextShow, false);
    },
    [startPlayback],
  );

  useEffect(() => {
    void resetInput;
    clearCustomThrowTimer();
    if (!controlState.canApplyToStage || controlState.confirmAmount === null) {
      return;
    }
    const nextAmount = controlState.confirmAmount;
    customThrowTimerRef.current = setTimeout(() => {
      customThrowTimerRef.current = null;
      triggerThrow(nextAmount);
    }, CUSTOM_THROW_DEBOUNCE_MS);
    return clearCustomThrowTimer;
  }, [
    clearCustomThrowTimer,
    controlState.canApplyToStage,
    controlState.confirmAmount,
    resetInput,
    triggerThrow,
  ]);

  const commitParsedCustomAmount = useCallback(() => {
    const parsed = parseCustomBetInput(latestInputTextRef.current);
    if (!parsed.ok || isOverPlayerChips(parsed.amount, playerChips)) return;
    const normalizedText = String(parsed.amount);
    if (normalizedText !== latestInputTextRef.current) {
      latestInputTextRef.current = normalizedText;
      setInputText(normalizedText);
    }
    if (parsed.amount !== stageAmountRef.current) {
      triggerThrow(parsed.amount);
    }
  }, [playerChips, triggerThrow]);

  const handleChangeCustomAmountText = useCallback((nextText: string) => {
    skipBlurForConfirmRef.current = false;
    latestInputTextRef.current = nextText;
    setInputText(nextText);
  }, []);

  const handleSelectPreset = useCallback(
    (value: BetAmountOption) => {
      if (isOverPlayerChips(value, playerChips)) return;
      clearCustomThrowTimer();
      skipBlurForConfirmRef.current = false;
      const nextText = String(value);
      latestInputTextRef.current = nextText;
      setInputText(nextText);
      triggerThrow(value);
      Keyboard.dismiss();
    },
    [clearCustomThrowTimer, playerChips, triggerThrow],
  );

  const handleApplyCustomAmount = useCallback(() => {
    clearCustomThrowTimer();
    skipBlurForConfirmRef.current = false;
    commitParsedCustomAmount();
    Keyboard.dismiss();
  }, [clearCustomThrowTimer, commitParsedCustomAmount]);

  const handleBlurCustomAmount = useCallback(() => {
    clearCustomThrowTimer();
    if (skipBlurForConfirmRef.current) {
      skipBlurForConfirmRef.current = false;
      return;
    }
    commitParsedCustomAmount();
  }, [clearCustomThrowTimer, commitParsedCustomAmount]);

  const handleConfirmBet = useCallback(
    (confirmedAmount: number) => {
      clearCustomThrowTimer();
      skipBlurForConfirmRef.current = true;
      Keyboard.dismiss();
      confirmGuard.handleConfirmBet?.(confirmedAmount);
    },
    [clearCustomThrowTimer, confirmGuard.handleConfirmBet],
  );

  const handleQuickStart = useCallback(() => {
    clearCustomThrowTimer();
    skipBlurForConfirmRef.current = true;
    Keyboard.dismiss();
    confirmGuard.handleQuickStart?.();
  }, [clearCustomThrowTimer, confirmGuard.handleQuickStart]);

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0) {
      setStageWidth(measured);
    }
  }, []);

  const isOverChips = isOverPlayerChips(controlState.effectiveAmount, playerChips);

  return (
    <View style={styles.salon}>
      {playerName && (
        <View style={styles.playerStrip}>
          <View style={styles.playerStripLeft}>
            {playerBadge && <Text style={styles.playerBadge}>{playerBadge}</Text>}
            <Text numberOfLines={1} style={styles.playerName}>
              {playerName} のBET
            </Text>
          </View>
          {playerChips !== undefined && (
            <Text style={[styles.playerChipsText, isOverChips && styles.playerChipsWarning]}>
              所持 {playerChips.toLocaleString("en-US")} CHIPS
            </Text>
          )}
        </View>
      )}

      <View style={[styles.stageFrame, { height: viewHeight }]} onLayout={handleStageLayout}>
        <Canvas style={{ width: stageWidth, height: viewHeight }}>
          <Group transform={[{ scale: canvasScale }]}>
            <Picture picture={backdropPicture} />
            <Picture picture={dynamicFramePicture} />
          </Group>
        </Canvas>
      </View>

      <BetDeckControls
        selectedPresetAmount={controlState.selectedPresetAmount}
        maxSelectableAmount={playerChips}
        stageWidth={stageWidth}
        rackPictures={rackPictures}
        onSelectAmount={handleSelectPreset}
        customAmountText={inputText}
        customAmountError={controlState.errorMessage}
        canApplyCustomAmount={controlState.canApplyToStage}
        onChangeCustomAmountText={handleChangeCustomAmountText}
        onApplyCustomAmount={handleApplyCustomAmount}
        onBlurCustomAmount={handleBlurCustomAmount}
        confirmAmount={controlState.confirmAmount}
        confirmButtonLabel={confirmButtonLabel}
        isConfirmDisabled={confirmGuard.isConfirmDisabled || controlState.confirmAmount === null}
        onConfirmBet={confirmGuard.handleConfirmBet ? handleConfirmBet : undefined}
        quickStartLabel={quickStartLabel}
        isQuickStartDisabled={confirmGuard.isQuickStartDisabled || quickStartDisabled}
        quickStartHint={quickStartHint}
        onQuickStart={confirmGuard.handleQuickStart ? handleQuickStart : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  salon: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#1e0c14",
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
  },
  playerStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#14090e",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(235, 197, 139, 0.2)",
  },
  playerStripLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playerBadge: {
    backgroundColor: CASINO_THEME.wineFelt,
    color: CASINO_THEME.goldPrimary,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
  },
  playerName: {
    flexShrink: 1,
    color: CASINO_THEME.ivoryText,
    fontSize: 15,
    fontWeight: "800",
  },
  playerChipsText: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  playerChipsWarning: {
    color: CASINO_THEME.rubyDanger,
  },
  stageFrame: {
    width: "100%",
    overflow: "hidden",
    backgroundColor: "#060312",
  },
});
