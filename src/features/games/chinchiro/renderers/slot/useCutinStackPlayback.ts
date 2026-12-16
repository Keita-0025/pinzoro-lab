import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const onDismissRef = useRef(onDismiss);

  useLayoutEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  const advance = useCallback(
    (tap: boolean, due = 0) => {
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
    const timer = setTimeout(() => advance(false, due), Math.max(0, started + due - Date.now()));
    return () => clearTimeout(timer);
  }, [advance, state, started, end]);

  const onTap = useCallback(() => {
    advance(true);
  }, [advance]);

  return { started, state, end, onTap };
}
