import { makeImageFromView, type SkImage } from "@shopify/react-native-skia";
import { type ComponentRef, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { findNodeHandle, type View } from "react-native";
import {
  type FreezeAutoStopSchedule,
  resolveEffectiveSilentDelayMs,
  resolveFreezeAutoStopSchedule,
} from "@/domain/games/chinchiro/freeze";
import {
  FREEZE_COMPLETION_HOLD_MS,
  FREEZE_PATTERN_TIMELINES,
  type FreezePattern,
} from "@/domain/games/chinchiro/freeze.data";
import type { PresentationCue, ReelIndex } from "@/domain/games/chinchiro/presentation";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import type { ActiveFreezePresentation } from "@/features/games/chinchiro/renderers/slot/FreezePresentationLayer";
import { playFreezeAutoStopHaptic } from "@/infrastructure/device/haptics";
import type { SlotSoundBank } from "@/infrastructure/device/slotAudio";

type FreezeCue = Extract<PresentationCue, { readonly type: "FREEZE" }>;
type FreezeStageViewRef = RefObject<ComponentRef<typeof View> | null>;

const SNAPSHOT_TIMEOUT_MS = 250;
const INITIAL_PULSES: readonly [number, number, number] = [0, 0, 0];
const AUTO_STOP_ORDERS: readonly (0 | 1 | 2)[] = [0, 1, 2];

export interface UseFreezeOrchestratorParams {
  readonly stageViewRef: FreezeStageViewRef;
  readonly reducedMotion: boolean;
  readonly soundBankRef: RefObject<SlotSoundBank | null>;
  readonly onStartSlowRespin: (msPerFace: number) => void;
  readonly onAutoStopReel: (reelIndex: ReelIndex, stopOrderIndex: 0 | 1 | 2) => void;
  readonly onFinalComplete: (finalDice: DiceRoll) => void;
}

export interface FreezeOrchestratorHandle {
  readonly isInputLocked: boolean;
  readonly activeFreeze: ActiveFreezePresentation | null;
  readonly snapshotImage: SkImage | null;
  readonly isAuraActive: boolean;
  readonly stopPulses: readonly [number, number, number];
  readonly startFreezeSequence: (cue: FreezeCue) => void;
  readonly dismissActiveFreeze: () => void;
  readonly scheduleFinalCompletion: (finalDice: DiceRoll) => void;
}

function resolveFreezeSoundDelayMs(pattern: FreezePattern, reducedMotion: boolean): number {
  if (pattern === "shatter") return 0;
  if (reducedMotion) return pattern === "hip_signature" ? 220 : 160;
  return FREEZE_PATTERN_TIMELINES[pattern].blackoutMs;
}

async function captureStageSnapshotSafe(stageViewRef: FreezeStageViewRef): Promise<SkImage | null> {
  if (!stageViewRef.current) return null;
  const viewTag = findNodeHandle(stageViewRef.current);
  if (viewTag === null || viewTag === undefined || viewTag === 0) return null;

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const capturePromise = makeImageFromView({ current: viewTag });
    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutId = setTimeout(() => resolve(null), SNAPSHOT_TIMEOUT_MS);
    });
    return await Promise.race([capturePromise, timeoutPromise]);
  } catch {
    return null;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

export function useFreezeOrchestrator({
  stageViewRef,
  reducedMotion,
  soundBankRef,
  onStartSlowRespin,
  onAutoStopReel,
  onFinalComplete,
}: UseFreezeOrchestratorParams): FreezeOrchestratorHandle {
  const [isInputLocked, setIsInputLocked] = useState(false);
  const [activeFreeze, setActiveFreeze] = useState<ActiveFreezePresentation | null>(null);
  const [snapshotImage, setSnapshotImage] = useState<SkImage | null>(null);
  const [isAuraActive, setIsAuraActive] = useState(false);
  const [stopPulses, setStopPulses] = useState<readonly [number, number, number]>(INITIAL_PULSES);

  const mountedRef = useRef(true);
  const runIdRef = useRef(0);
  const freezeSeqRef = useRef(0);
  const completionEmittedRef = useRef(false);
  const scheduleRef = useRef<FreezeAutoStopSchedule | null>(null);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const hapticCleanupsRef = useRef<Set<() => void>>(new Set());

  const latestRef = useRef({ reducedMotion, onStartSlowRespin, onAutoStopReel, onFinalComplete });
  latestRef.current = { reducedMotion, onStartSlowRespin, onAutoStopReel, onFinalComplete };

  const clearManagedResources = useCallback(() => {
    for (const timerId of timersRef.current) clearTimeout(timerId);
    timersRef.current.clear();
    for (const cleanup of hapticCleanupsRef.current) cleanup();
    hapticCleanupsRef.current.clear();
  }, []);

  const scheduleTimer = useCallback((delayMs: number, task: () => void) => {
    const timerId = setTimeout(
      () => {
        timersRef.current.delete(timerId);
        task();
      },
      Math.max(0, delayMs),
    );
    timersRef.current.add(timerId);
  }, []);

  const runManagedHaptic = useCallback((starter: (onComplete: () => void) => () => void) => {
    let done = false;
    let ref: (() => void) | null = null;
    const cleanup = starter(() => {
      done = true;
      if (ref !== null) hapticCleanupsRef.current.delete(ref);
    });
    if (!done) {
      ref = cleanup;
      hapticCleanupsRef.current.add(cleanup);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      clearManagedResources();
    };
  }, [clearManagedResources]);

  const bumpStopPulse = useCallback((reelIndex: ReelIndex) => {
    setStopPulses((prev) => {
      if (reelIndex === 0) return [prev[0] + 1, prev[1], prev[2]];
      if (reelIndex === 1) return [prev[0], prev[1] + 1, prev[2]];
      return [prev[0], prev[1], prev[2] + 1];
    });
  }, []);

  const beginFreezeOverlay = useCallback(
    (cue: FreezeCue, schedule: FreezeAutoStopSchedule, runId: number, captured: SkImage | null) => {
      if (!mountedRef.current || runIdRef.current !== runId) return;

      const isReduced = latestRef.current.reducedMotion;
      freezeSeqRef.current += 1;
      setSnapshotImage(captured);
      setActiveFreeze({
        id: freezeSeqRef.current,
        pattern: cue.pattern,
        durationMs: schedule.overlayDurationMs,
        targetDice: cue.targetDice,
      });

      const soundDelayMs = resolveFreezeSoundDelayMs(cue.pattern, isReduced);
      if (soundDelayMs <= 0) {
        soundBankRef.current?.play("pinzoro_freeze");
      } else {
        scheduleTimer(soundDelayMs, () => {
          if (mountedRef.current && runIdRef.current === runId) {
            soundBankRef.current?.play("pinzoro_freeze");
          }
        });
      }

      scheduleTimer(schedule.respinStartDelayMs, () => {
        if (!mountedRef.current || runIdRef.current !== runId) return;
        setIsAuraActive(true);
        latestRef.current.onStartSlowRespin(cue.respinMsPerFace);
      });

      for (const orderIdx of AUTO_STOP_ORDERS) {
        scheduleTimer(schedule.stopDelaysMs[orderIdx], () => {
          if (!mountedRef.current || runIdRef.current !== runId) return;
          bumpStopPulse(orderIdx);
          runManagedHaptic((onDone) => playFreezeAutoStopHaptic(orderIdx, isReduced, onDone));
          soundBankRef.current?.play("stop");
          latestRef.current.onAutoStopReel(orderIdx, orderIdx);
          if (orderIdx === 2) soundBankRef.current?.play("win");
        });
      }
    },
    [bumpStopPulse, runManagedHaptic, scheduleTimer, soundBankRef],
  );

  const startFreezeSequence = useCallback(
    (cue: FreezeCue) => {
      clearManagedResources();
      runIdRef.current += 1;
      const runId = runIdRef.current;
      const isReduced = latestRef.current.reducedMotion;
      const schedule = resolveFreezeAutoStopSchedule(cue.pattern, isReduced);
      const silentDelayMs = resolveEffectiveSilentDelayMs(cue.silentDelayMs, isReduced);

      scheduleRef.current = schedule;
      completionEmittedRef.current = false;
      setIsInputLocked(true);
      setIsAuraActive(false);
      setActiveFreeze(null);
      setSnapshotImage(null);
      setStopPulses(INITIAL_PULSES);

      const launch = () => {
        if (!mountedRef.current || runIdRef.current !== runId) return;
        if (cue.pattern !== "shatter") {
          beginFreezeOverlay(cue, schedule, runId, null);
          return;
        }
        void captureStageSnapshotSafe(stageViewRef).then((captured) => {
          beginFreezeOverlay(cue, schedule, runId, captured);
        });
      };

      if (silentDelayMs <= 0) launch();
      else scheduleTimer(silentDelayMs, launch);
    },
    [beginFreezeOverlay, clearManagedResources, scheduleTimer, stageViewRef],
  );

  const dismissActiveFreeze = useCallback(() => {
    setActiveFreeze(null);
    setSnapshotImage(null);
  }, []);

  const scheduleFinalCompletion = useCallback(
    (finalDice: DiceRoll) => {
      if (completionEmittedRef.current) return;
      const runId = runIdRef.current;
      const holdMs = scheduleRef.current?.completionHoldMs ?? FREEZE_COMPLETION_HOLD_MS;
      scheduleTimer(holdMs, () => {
        if (!mountedRef.current || completionEmittedRef.current || runIdRef.current !== runId) {
          return;
        }
        completionEmittedRef.current = true;
        scheduleRef.current = null;
        setIsInputLocked(false);
        setIsAuraActive(false);
        setActiveFreeze(null);
        setSnapshotImage(null);
        latestRef.current.onFinalComplete(finalDice);
      });
    },
    [scheduleTimer],
  );

  return {
    isInputLocked,
    activeFreeze,
    snapshotImage,
    isAuraActive,
    stopPulses,
    startFreezeSequence,
    dismissActiveFreeze,
    scheduleFinalCompletion,
  };
}
