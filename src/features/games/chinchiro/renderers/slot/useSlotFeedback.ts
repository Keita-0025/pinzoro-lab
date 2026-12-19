import { useCallback, useEffect, useRef } from "react";
import {
  createSlotSoundBank,
  type SlotSoundBank,
  type SlotSoundEffect,
} from "@/infrastructure/device/slotAudio";

export function useSlotFeedback() {
  const mountedRef = useRef<boolean>(true);
  const soundBankRef = useRef<SlotSoundBank | null>(null);
  const hapticCleanupsRef = useRef<Set<() => void>>(new Set());

  const clearPendingHaptics = useCallback(() => {
    for (const cleanup of hapticCleanupsRef.current) cleanup();
    hapticCleanupsRef.current.clear();
  }, []);

  const runManagedHaptic = useCallback((starter: (onComplete: () => void) => () => void) => {
    let completed = false;
    let cleanupRef: (() => void) | null = null;
    const cleanup = starter(() => {
      completed = true;
      if (cleanupRef !== null) hapticCleanupsRef.current.delete(cleanupRef);
    });
    if (!completed) {
      cleanupRef = cleanup;
      hapticCleanupsRef.current.add(cleanup);
    }
  }, []);

  const playSlotSound = useCallback((effect: SlotSoundEffect) => {
    if (!mountedRef.current) return;
    if (soundBankRef.current === null) {
      soundBankRef.current = createSlotSoundBank();
    }
    soundBankRef.current.play(effect);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      soundBankRef.current?.dispose();
      soundBankRef.current = null;
      clearPendingHaptics();
    };
  }, [clearPendingHaptics]);

  const isMounted = useCallback(() => mountedRef.current, []);

  return {
    isMounted,
    clearPendingHaptics,
    runManagedHaptic,
    playSlotSound,
  };
}
