import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MAX_OVERLAY_AUTO_DISMISS_MS } from "@/components/fullscreenOverlayState";
import type { CutinTrigger } from "@/domain/games/chinchiro/cutin";
import {
  createCutinStackPlaybackState,
  handleCutinStackTap,
  handleCutinStackTick,
  resolveCutinStackExitStartMs,
} from "@/domain/games/chinchiro/cutinStack";

export function useCutinStackPlayback(
  cutin: Pick<CutinTrigger, "progressionMode" | "steps"> & { readonly durationMs: number },
  reducedMotion: boolean,
  onDismiss: () => void,
) {
  const [started] = useState(() => Date.now());
  const autoFrom = cutin.steps.findIndex((step) => step.mode === "auto");
  const [state, setState] = useState(() =>
    createCutinStackPlaybackState(
      cutin.progressionMode,
      cutin.steps.length,
      cutin.durationMs,
      reducedMotion,
      autoFrom < 0 ? Infinity : autoFrom,
    ),
  );
  const current = useRef(state);
  const mountedRef = useRef(true);
  const onDismissRef = useRef(onDismiss);

  useLayoutEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const advance = useCallback(
    (tap: boolean, due = 0) => {
      if (!mountedRef.current) return;
      const elapsed = Math.max(due, Date.now() - started);
      const result = tap
        ? handleCutinStackTap(current.current, elapsed)
        : handleCutinStackTick(current.current, elapsed);
      current.current = result.state;
      if (result.action.kind === "dismiss") {
        setState(result.state);
        onDismissRef.current();
      } else if (result.action.kind === "reveal") {
        setState(result.state);
      }
    },
    [started],
  );

  const end = resolveCutinStackExitStartMs(state, 0);

  useEffect(() => {
    if (state.completed) return;
    if (end < 0 && state.mode !== "auto_burst") return;
    const due = end < 0 ? state.lastRevealAtMs + state.autoBurstIntervalMs : end;
    if (!Number.isFinite(due)) return;
    const rawDelay = started + due - Date.now();
    const delayMs = Number.isFinite(rawDelay)
      ? Math.min(MAX_OVERLAY_AUTO_DISMISS_MS, Math.max(0, Math.round(rawDelay)))
      : 0;
    const timer = setTimeout(() => advance(false, due), delayMs);
    return () => clearTimeout(timer);
  }, [advance, state, started, end]);

  const onTap = useCallback(() => {
    advance(true);
  }, [advance]);

  return { started, state, end, onTap };
}
