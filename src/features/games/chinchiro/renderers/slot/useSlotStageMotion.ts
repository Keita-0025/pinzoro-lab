import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type FrameInfo,
  type SharedValue,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { NORMAL_REEL_MS_PER_FACE } from "@/domain/games/chinchiro/cutin.data";
import type { ReelIndex } from "@/domain/games/chinchiro/presentation";
import {
  createReelMotion,
  type ReelMotionState,
  rebaseReelMotion,
  sampleReelFaceAt,
} from "@/domain/games/chinchiro/reelClock";
import type { DieValue } from "@/domain/games/chinchiro/rules";
import {
  createIdlePinzoroFreezeClock,
  type PinzoroFreezeClockState,
  startPinzoroFreezeClock,
  stepPinzoroFreezeClock,
  type TenpaiPairInfo,
} from "@/domain/games/chinchiro/slotMotion";
import { PINZORO_FREEZE_DURATION_MS } from "@/domain/games/chinchiro/slotMotion.data";
import {
  createSlotDynamicFramePicture,
  getCachedSlotStaticPicture,
  getSharedSlotSkiaFonts,
  type MarqueeDisplayMode,
  resolveStaticMarqueeVariant,
} from "@/features/games/chinchiro/renderers/slot/drawSlotCabinetSkia";
import type { SlotMarqueePresentation } from "@/features/games/chinchiro/renderers/slot/slotMarqueeViewModel";

const INITIAL_SPIN_FACES: readonly [DieValue, DieValue, DieValue] = [1, 3, 5];
const MAX_FRAME_DELTA_MS = 50;
const INACTIVE_FREEZE_START_MS = -1;

function resolveSafeDieFace(value: number): DieValue {
  "worklet";
  return value >= 1 && value <= 6 ? (value as DieValue) : 1;
}

export interface SlotStageSyncInput {
  readonly disabled: boolean;
  readonly isSpinning: boolean;
  readonly canStopReels: boolean;
  readonly leverDisabled: boolean;
  readonly isVitaActive: boolean;
  readonly remainingReel: ReelIndex | null;
  readonly tenpai: TenpaiPairInfo | null;
  readonly marquee: SlotMarqueePresentation;
  readonly hasTopPill: boolean;
  readonly reducedMotion: boolean;
}

export function useSlotStageMotion(sync: SlotStageSyncInput) {
  const fonts = useMemo(() => getSharedSlotSkiaFonts(), []);
  const staticMarqueeVariant = resolveStaticMarqueeVariant(sync.marquee.mode);
  const staticPicture = useMemo(
    () =>
      getCachedSlotStaticPicture({
        isVitaActive: sync.isVitaActive,
        marqueeVariant: staticMarqueeVariant,
        hasTopPill: sync.hasTopPill,
      }),
    [staticMarqueeVariant, sync.hasTopPill, sync.isVitaActive],
  );
  const { reducedMotion } = sync;
  const [freezeAnimActive, setFreezeAnimActive] = useState(false);
  const mountedRef = useRef(true);
  const freezeGenerationRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clockMsShared = useSharedValue(0);
  const ambientSecShared = useSharedValue(0);
  const reelMotion0 = useSharedValue(createReelMotion(1, 0, NORMAL_REEL_MS_PER_FACE));
  const reelMotion1 = useSharedValue(createReelMotion(3, 0, NORMAL_REEL_MS_PER_FACE));
  const reelMotion2 = useSharedValue(createReelMotion(5, 0, NORMAL_REEL_MS_PER_FACE));
  const reelLock0 = useSharedValue<number>(1);
  const reelLock1 = useSharedValue<number>(3);
  const reelLock2 = useSharedValue<number>(5);
  const bounceStart0 = useSharedValue<number>(0);
  const bounceStart1 = useSharedValue<number>(0);
  const bounceStart2 = useSharedValue<number>(0);
  const leverPulledAtShared = useSharedValue<number>(0);
  const vitaTriggeredAtShared = useSharedValue<number>(0);
  const pinzoroFreezeAtShared = useSharedValue<number>(INACTIVE_FREEZE_START_MS);
  const freezeClockShared = useSharedValue<PinzoroFreezeClockState>(createIdlePinzoroFreezeClock());

  const isSpinningShared = useSharedValue<boolean>(sync.isSpinning);
  const canStopReelsShared = useSharedValue<boolean>(sync.canStopReels);
  const isLeverReadyShared = useSharedValue<boolean>(!sync.leverDisabled);
  const isVitaActiveShared = useSharedValue<boolean>(sync.isVitaActive);
  const vitaTargetIndexShared = useSharedValue<number>(
    sync.isVitaActive && sync.remainingReel !== null ? sync.remainingReel : -1,
  );
  const tenpaiPairAShared = useSharedValue<number>(
    sync.tenpai !== null ? sync.tenpai.pairIndices[0] : -1,
  );
  const tenpaiPairBShared = useSharedValue<number>(
    sync.tenpai !== null ? sync.tenpai.pairIndices[1] : -1,
  );
  const marqueeModeShared = useSharedValue<MarqueeDisplayMode>(sync.marquee.mode);
  const marqueeEyebrowShared = useSharedValue<string>(sync.marquee.eyebrow);
  const marqueeHeadlineShared = useSharedValue<string>(sync.marquee.headline);
  const microLabelShared = useSharedValue<string>(sync.marquee.microLabel);
  const hasTopPillShared = useSharedValue<boolean>(sync.hasTopPill);

  const reelMotions = useMemo<readonly SharedValue<ReelMotionState>[]>(
    () => [reelMotion0, reelMotion1, reelMotion2],
    [reelMotion0, reelMotion1, reelMotion2],
  );
  const reelLocks = useMemo<readonly SharedValue<number>[]>(
    () => [reelLock0, reelLock1, reelLock2],
    [reelLock0, reelLock1, reelLock2],
  );
  const bounceStarts = useMemo<readonly SharedValue<number>[]>(
    () => [bounceStart0, bounceStart1, bounceStart2],
    [bounceStart0, bounceStart1, bounceStart2],
  );

  const {
    isSpinning,
    canStopReels,
    leverDisabled,
    isVitaActive,
    remainingReel,
    tenpai,
    marquee,
    hasTopPill,
  } = sync;
  const tenpaiPairA = tenpai !== null ? tenpai.pairIndices[0] : -1;
  const tenpaiPairB = tenpai !== null ? tenpai.pairIndices[1] : -1;
  const {
    mode: marqueeMode,
    eyebrow: marqueeEyebrow,
    headline: marqueeHeadline,
    microLabel,
  } = marquee;

  useEffect(() => {
    if (!reducedMotion) return;
    freezeGenerationRef.current += 1;
    setFreezeAnimActive(false);
    scheduleOnUI(() => {
      pinzoroFreezeAtShared.value = INACTIVE_FREEZE_START_MS;
      freezeClockShared.value = createIdlePinzoroFreezeClock();
    });
  }, [freezeClockShared, pinzoroFreezeAtShared, reducedMotion]);

  const completeFreezeOnJS = useCallback((generation: number) => {
    if (!mountedRef.current || freezeGenerationRef.current !== generation) return;
    setFreezeAnimActive(false);
  }, []);

  useEffect(() => {
    const vitaIdx = isVitaActive && remainingReel !== null ? remainingReel : -1;
    scheduleOnUI(() => {
      isSpinningShared.value = isSpinning;
      canStopReelsShared.value = canStopReels;
      isLeverReadyShared.value = !leverDisabled;
      isVitaActiveShared.value = isVitaActive;
      vitaTargetIndexShared.value = vitaIdx;
      tenpaiPairAShared.value = tenpaiPairA;
      tenpaiPairBShared.value = tenpaiPairB;
      marqueeModeShared.value = marqueeMode;
      marqueeEyebrowShared.value = marqueeEyebrow;
      marqueeHeadlineShared.value = marqueeHeadline;
      microLabelShared.value = microLabel;
      hasTopPillShared.value = hasTopPill;
    });
  }, [
    canStopReels,
    canStopReelsShared,
    hasTopPill,
    hasTopPillShared,
    isLeverReadyShared,
    isSpinning,
    isSpinningShared,
    isVitaActive,
    isVitaActiveShared,
    leverDisabled,
    marqueeEyebrow,
    marqueeEyebrowShared,
    marqueeHeadline,
    marqueeHeadlineShared,
    marqueeMode,
    marqueeModeShared,
    microLabel,
    microLabelShared,
    remainingReel,
    tenpaiPairA,
    tenpaiPairAShared,
    tenpaiPairB,
    tenpaiPairBShared,
    vitaTargetIndexShared,
  ]);

  const handleFrame = useCallback(
    (frameInfo: FrameInfo) => {
      "worklet";
      const rawDelta = frameInfo.timeSincePreviousFrame ?? 16.67;
      const clampedDelta = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, rawDelta));
      clockMsShared.value += clampedDelta;
      if (!reducedMotion) {
        ambientSecShared.value += clampedDelta * 0.001;
      }
      const currentFreeze = freezeClockShared.value;
      if (currentFreeze.phase !== "idle") {
        const nextFreeze = stepPinzoroFreezeClock(currentFreeze, clampedDelta);
        freezeClockShared.value = nextFreeze.state;
        if (nextFreeze.shouldClearFreezeStart) {
          pinzoroFreezeAtShared.value = INACTIVE_FREEZE_START_MS;
        }
        if (nextFreeze.completedGeneration !== null) {
          scheduleOnRN(completeFreezeOnJS, nextFreeze.completedGeneration);
        }
      }
    },
    [
      ambientSecShared,
      clockMsShared,
      completeFreezeOnJS,
      freezeClockShared,
      pinzoroFreezeAtShared,
      reducedMotion,
    ],
  );

  const shouldRunClock =
    freezeAnimActive || (!sync.disabled && (sync.isSpinning || !reducedMotion));
  const frameCallback = useFrameCallback(handleFrame, false);
  useEffect(() => {
    frameCallback.setActive(shouldRunClock);
  }, [frameCallback, shouldRunClock]);

  const restartReelsOnUI = useCallback(
    (indices: readonly ReelIndex[], useStaggeredStart = false) => {
      for (const idx of indices) {
        const motionShared = reelMotions[idx];
        const lockShared = reelLocks[idx];
        const bounceShared = bounceStarts[idx];
        if (!motionShared || !lockShared || !bounceShared) continue;
        const staggeredFace = INITIAL_SPIN_FACES[idx];
        scheduleOnUI(() => {
          const baseFace = useStaggeredStart ? staggeredFace : resolveSafeDieFace(lockShared.value);
          motionShared.value = createReelMotion(
            baseFace,
            clockMsShared.value,
            NORMAL_REEL_MS_PER_FACE,
          );
          lockShared.value = 0;
          bounceShared.value = 0;
        });
      }
    },
    [bounceStarts, clockMsShared, reelLocks, reelMotions],
  );

  const lockReelOnUI = useCallback(
    (reelIndex: ReelIndex, value: DieValue) => {
      const lockShared = reelLocks[reelIndex];
      const bounceShared = bounceStarts[reelIndex];
      if (!lockShared || !bounceShared) return;
      scheduleOnUI(() => {
        lockShared.value = value;
        bounceShared.value = clockMsShared.value;
      });
    },
    [bounceStarts, clockMsShared, reelLocks],
  );

  const rebaseReelOnUI = useCallback(
    (reelIndex: ReelIndex, msPerFace: number) => {
      const motionShared = reelMotions[reelIndex];
      if (!motionShared) return;
      scheduleOnUI(() => {
        motionShared.value = rebaseReelMotion(motionShared.value, clockMsShared.value, msPerFace);
        vitaTriggeredAtShared.value = clockMsShared.value;
      });
    },
    [clockMsShared, reelMotions, vitaTriggeredAtShared],
  );

  const markLeverPulledOnUI = useCallback(() => {
    freezeGenerationRef.current += 1;
    setFreezeAnimActive(false);
    scheduleOnUI(() => {
      leverPulledAtShared.value = clockMsShared.value;
      pinzoroFreezeAtShared.value = INACTIVE_FREEZE_START_MS;
      freezeClockShared.value = createIdlePinzoroFreezeClock();
      vitaTriggeredAtShared.value = 0;
    });
  }, [
    clockMsShared,
    freezeClockShared,
    leverPulledAtShared,
    pinzoroFreezeAtShared,
    vitaTriggeredAtShared,
  ]);

  const markPinzoroFreezeOnUI = useCallback(() => {
    if (reducedMotion || PINZORO_FREEZE_DURATION_MS <= 0) {
      freezeGenerationRef.current += 1;
      setFreezeAnimActive(false);
      scheduleOnUI(() => {
        pinzoroFreezeAtShared.value = INACTIVE_FREEZE_START_MS;
        freezeClockShared.value = createIdlePinzoroFreezeClock();
      });
      return;
    }
    const nextGeneration = freezeGenerationRef.current + 1;
    freezeGenerationRef.current = nextGeneration;
    setFreezeAnimActive(true);
    scheduleOnUI(() => {
      pinzoroFreezeAtShared.value = clockMsShared.value;
      freezeClockShared.value = startPinzoroFreezeClock(nextGeneration, PINZORO_FREEZE_DURATION_MS);
    });
  }, [clockMsShared, freezeClockShared, pinzoroFreezeAtShared, reducedMotion]);

  const sampleAndLockVitaReelOnUI = useCallback(
    (reelIndex: ReelIndex, onSampled: (idx: ReelIndex, face: DieValue) => void) => {
      const motionShared = reelMotions[reelIndex];
      const lockShared = reelLocks[reelIndex];
      const bounceShared = bounceStarts[reelIndex];
      if (!motionShared || !lockShared || !bounceShared) return;

      scheduleOnUI(() => {
        if (lockShared.value !== 0) return;
        const sampled = sampleReelFaceAt(motionShared.value, clockMsShared.value);
        lockShared.value = sampled.face;
        bounceShared.value = clockMsShared.value;
        scheduleOnRN(onSampled, reelIndex, sampled.face);
      });
    },
    [bounceStarts, clockMsShared, reelLocks, reelMotions],
  );

  const dynamicFramePicture = useDerivedValue(() => {
    const locked0 = reelLock0.value >= 1 && reelLock0.value <= 6;
    const locked1 = reelLock1.value >= 1 && reelLock1.value <= 6;
    const locked2 = reelLock2.value >= 1 && reelLock2.value <= 6;
    return createSlotDynamicFramePicture(
      {
        reelStage: {
          reels: [
            {
              motion: reelMotion0.value,
              lockedFace: reelLock0.value,
              stopBounceStartMs: bounceStart0.value,
            },
            {
              motion: reelMotion1.value,
              lockedFace: reelLock1.value,
              stopBounceStartMs: bounceStart1.value,
            },
            {
              motion: reelMotion2.value,
              lockedFace: reelLock2.value,
              stopBounceStartMs: bounceStart2.value,
            },
          ],
          clockMs: clockMsShared.value,
          ambientSec: ambientSecShared.value,
          isVitaActive: isVitaActiveShared.value,
          vitaTargetIndex: vitaTargetIndexShared.value,
          vitaTriggeredAtMs: vitaTriggeredAtShared.value,
          tenpaiPairA: tenpaiPairAShared.value,
          tenpaiPairB: tenpaiPairBShared.value,
          reducedMotion,
        },
        controls: {
          isSpinning: isSpinningShared.value,
          canStopReels: canStopReelsShared.value,
          isLeverReady: isLeverReadyShared.value,
          leverPulledAtMs: leverPulledAtShared.value,
          clockMs: clockMsShared.value,
          ambientSec: ambientSecShared.value,
          isVitaActive: isVitaActiveShared.value,
          vitaTargetIndex: vitaTargetIndexShared.value,
          tenpaiPairA: tenpaiPairAShared.value,
          tenpaiPairB: tenpaiPairBShared.value,
          lockedStates: [locked0, locked1, locked2],
          microLabel: microLabelShared.value,
          reducedMotion,
        },
        marqueeMode: marqueeModeShared.value,
        marqueeEyebrow: marqueeEyebrowShared.value,
        marqueeHeadline: marqueeHeadlineShared.value,
        hasTopPill: hasTopPillShared.value,
        pinzoroFreezeStartMs: pinzoroFreezeAtShared.value,
      },
      fonts,
    );
  }, [fonts, reducedMotion]);

  return {
    staticPicture,
    dynamicFramePicture,
    restartReelsOnUI,
    lockReelOnUI,
    rebaseReelOnUI,
    markLeverPulledOnUI,
    markPinzoroFreezeOnUI,
    sampleAndLockVitaReelOnUI,
  };
}
