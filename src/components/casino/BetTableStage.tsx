import { Canvas, Group, Picture } from "@shopify/react-native-skia";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import {
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
  createBetShow,
  evaluateShowPlaybackTime,
  formatBetChipBreakdown,
  pickNextThrowStyle,
} from "@/domain/chips/betMotion";
import {
  BET_AMOUNTS,
  STAGE_LOGICAL_WIDTH,
  type StageModeId,
  type ThrowStyleId,
} from "@/domain/chips/betMotion.data";
import type { BetShow } from "@/domain/chips/betShowBuilder";
import { BetDeckControls } from "./BetDeckControls";
import { createBackdropPicture } from "./drawBackdropSkia";
import { createRackChipPicture } from "./drawChipPicturesSkia";
import { createShowFramePicture } from "./drawShowEffectsSkia";
import { TIER_LOOKS } from "./palette.data";
import { getSharedCasinoSkiaFonts, getSharedChipSpadePath } from "./skiaPrimitives";
import { CASINO_THEME } from "./theme.data";

export interface BetTableStageProps {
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
  readonly onQuickStart?: () => void;
}

function resolveInitialBetAmount(candidate: number | undefined): number {
  if (candidate !== undefined && candidate > 0) {
    return candidate;
  }
  return 5000;
}

function useBetConfirmGuard(
  confirmGuardMs: number,
  onConfirmBet: ((amount: number) => void) | undefined,
  onQuickStart: (() => void) | undefined,
) {
  const hasConfirmedRef = useRef<boolean>(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isConfirmGuarded, setIsConfirmGuarded] = useState(() => confirmGuardMs > 0);

  useEffect(() => {
    if (confirmGuardMs <= 0) {
      setIsConfirmGuarded(false);
      return;
    }
    setIsConfirmGuarded(true);
    const timer = setTimeout(() => {
      setIsConfirmGuarded(false);
    }, confirmGuardMs);
    return () => clearTimeout(timer);
  }, [confirmGuardMs]);

  const handleConfirmBet = useCallback(
    (confirmedAmount: number) => {
      if (!onConfirmBet || hasConfirmedRef.current || isConfirmGuarded) return;
      hasConfirmedRef.current = true;
      setIsConfirming(true);
      onConfirmBet(confirmedAmount);
    },
    [isConfirmGuarded, onConfirmBet],
  );

  const handleQuickStart = useCallback(() => {
    if (!onQuickStart || hasConfirmedRef.current) return;
    hasConfirmedRef.current = true;
    setIsConfirming(true);
    onQuickStart();
  }, [onQuickStart]);

  return {
    isConfirmDisabled: isConfirming || isConfirmGuarded,
    isQuickStartDisabled: isConfirming,
    handleConfirmBet: onConfirmBet ? handleConfirmBet : undefined,
    handleQuickStart: onQuickStart ? handleQuickStart : undefined,
  };
}

export function BetTableStage({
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
  onQuickStart,
}: BetTableStageProps) {
  const reducedMotion = useReducedMotion();
  const resolvedInitial = resolveInitialBetAmount(initialAmount);
  const previousInitialRef = useRef<number>(resolvedInitial);
  const styleBagsRef = useRef<Map<number, ThrowStyleId[]>>(new Map());
  const [stageWidth, setStageWidth] = useState(340);
  const confirmGuard = useBetConfirmGuard(confirmGuardMs, onConfirmBet, onQuickStart);

  const initialMode: StageModeId =
    startWithOpening && resolvedInitial === 5000 ? "opening" : "stack";
  const [amount, setAmount] = useState<number>(resolvedInitial);
  const [mode, setMode] = useState<StageModeId>(initialMode);
  const [show, setShow] = useState<BetShow>(() => createBetShow(resolvedInitial, initialMode));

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
    () => createBackdropPicture(amount, stageLogicalHeight, fonts),
    [amount, stageLogicalHeight, fonts],
  );

  const breakdownLabel = useMemo(
    () => formatBetChipBreakdown(show.bodies.flatMap((body) => body.ids)),
    [show],
  );

  const showShared = useSharedValue<BetShow>(show);
  const breakdownShared = useSharedValue<string>(breakdownLabel);
  const stageHeightShared = useSharedValue<number>(stageLogicalHeight);
  const elapsedSecShared = useSharedValue<number>(0);
  const speedShared = useSharedValue<number>(1);
  const shouldStartPlaying = !(initialMode === "opening" || reducedMotion);
  const playbackSecShared = useSharedValue<number>(shouldStartPlaying ? 0 : show.lengthSec + 1);
  const isPlayingShared = useSharedValue<boolean>(shouldStartPlaying);
  const playbackIdRef = useRef<number>(0);
  const playbackIdShared = useSharedValue<number>(0);

  const frameCallbackRef = useRef<{ setActive: (active: boolean) => void } | null>(null);
  const stopFrameLoop = useCallback((expectedPlaybackId: number) => {
    if (playbackIdRef.current !== expectedPlaybackId) return;
    frameCallbackRef.current?.setActive(false);
  }, []);

  const frameCallback = useFrameCallback((frameInfo) => {
    if (!isPlayingShared.value) {
      scheduleOnRN(stopFrameLoop, playbackIdShared.value);
      return;
    }
    const deltaMs = frameInfo.timeSincePreviousFrame ?? 16.67;
    const deltaSec = Math.min(0.034, Math.max(0, deltaMs * 0.001));
    elapsedSecShared.value += deltaSec;
    const currentShow = showShared.value;
    const nextTime = evaluateShowPlaybackTime(
      elapsedSecShared.value,
      currentShow.endSec,
      speedShared.value,
    );
    playbackSecShared.value = nextTime;
    if (nextTime >= currentShow.lengthSec) {
      isPlayingShared.value = false;
      scheduleOnRN(stopFrameLoop, playbackIdShared.value);
    }
  }, shouldStartPlaying);

  frameCallbackRef.current = frameCallback;

  const startPlayback = useCallback(
    (nextShow: BetShow, speed: number, snapToEnd: boolean) => {
      const nextPlaybackId = playbackIdRef.current + 1;
      playbackIdRef.current = nextPlaybackId;
      showShared.value = nextShow;
      breakdownShared.value = formatBetChipBreakdown(nextShow.bodies.flatMap((body) => body.ids));
      speedShared.value = speed;
      elapsedSecShared.value = 0;
      if (snapToEnd || reducedMotion) {
        playbackSecShared.value = nextShow.lengthSec + 1;
        isPlayingShared.value = false;
        playbackIdShared.value = nextPlaybackId;
        stopFrameLoop(nextPlaybackId);
        return;
      }
      playbackSecShared.value = 0;
      isPlayingShared.value = true;
      playbackIdShared.value = nextPlaybackId;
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
      speedShared,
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
    isPlayingShared.value = false;
    playbackSecShared.value = showShared.value.lengthSec + 1;
    playbackIdShared.value = nextPlaybackId;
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
    if (previousInitialRef.current === resolvedInitial) return;
    previousInitialRef.current = resolvedInitial;
    const nextMode: StageModeId =
      startWithOpening && resolvedInitial === 5000 ? "opening" : "stack";
    const nextShow = createBetShow(resolvedInitial, nextMode);
    setAmount(resolvedInitial);
    setMode(nextMode);
    setShow(nextShow);
    startPlayback(nextShow, 1, nextMode === "opening");
  }, [resolvedInitial, startPlayback, startWithOpening]);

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

  const triggerThrow = useCallback(
    (nextAmount: number, chosenStyle?: ThrowStyleId) => {
      const nextStyle = chosenStyle ?? pickNextThrowStyle(nextAmount, mode, styleBagsRef.current);
      const nextShow = createBetShow(nextAmount, nextStyle);
      setAmount(nextAmount);
      setMode(nextStyle);
      setShow(nextShow);
      onAmountChange?.(nextAmount);
      startPlayback(nextShow, 1, false);
    },
    [mode, onAmountChange, startPlayback],
  );

  const handleSlowReplay = useCallback(() => {
    if (mode === "opening" || reducedMotion) return;
    startPlayback(show, 0.35, false);
  }, [mode, reducedMotion, show, startPlayback]);

  const handleStageLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured > 0) {
      setStageWidth(measured);
    }
  }, []);

  const isOverChips = playerChips !== undefined && (playerChips < 0 || amount > playerChips);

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
        amount={amount}
        mode={mode}
        tierLook={TIER_LOOKS[show.tier]}
        stageWidth={stageWidth}
        isSlowDisabled={mode === "opening" || reducedMotion}
        rackPictures={rackPictures}
        onSelectAmount={(value) => triggerThrow(value)}
        onSelectStyle={(styleId) => triggerThrow(amount, styleId)}
        onReplayRandom={() => triggerThrow(amount)}
        onSlowReplay={handleSlowReplay}
        confirmButtonLabel={confirmButtonLabel}
        isConfirmDisabled={confirmGuard.isConfirmDisabled}
        onConfirmBet={confirmGuard.handleConfirmBet}
        quickStartLabel={quickStartLabel}
        isQuickStartDisabled={confirmGuard.isQuickStartDisabled}
        onQuickStart={confirmGuard.handleQuickStart}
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
