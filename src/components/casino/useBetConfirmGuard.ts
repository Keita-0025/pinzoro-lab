import { useCallback, useEffect, useRef, useState } from "react";
import {
  type BetConfirmGuardState,
  clearBetConfirmGuard,
  createBetConfirmGuardState,
  evaluateBetConfirmGuard,
  normalizeBetStageTurnKey,
  syncBetConfirmGuardTurn,
  tryConfirmBetTurn,
  tryQuickStartTurn,
} from "@/domain/chips/betStageState";

export function useBetConfirmGuard(
  turnKey: string | undefined,
  confirmGuardMs: number,
  onConfirmBet: ((amount: number) => void) | undefined,
  onQuickStart: (() => void) | undefined,
) {
  const resolvedTurnKey = normalizeBetStageTurnKey(turnKey);
  const confirmedTurnKeyRef = useRef<string | null>(null);
  const [guardState, setGuardState] = useState<BetConfirmGuardState>(() =>
    createBetConfirmGuardState(resolvedTurnKey, confirmGuardMs),
  );

  const flags = evaluateBetConfirmGuard(guardState, resolvedTurnKey, confirmGuardMs);

  useEffect(() => {
    if (confirmedTurnKeyRef.current !== resolvedTurnKey) {
      confirmedTurnKeyRef.current = null;
    }
    setGuardState((prev) => syncBetConfirmGuardTurn(prev, resolvedTurnKey, confirmGuardMs));
    if (!Number.isFinite(confirmGuardMs) || confirmGuardMs <= 0) {
      return;
    }
    const timer = setTimeout(() => {
      setGuardState((prev) => clearBetConfirmGuard(prev, resolvedTurnKey, confirmGuardMs));
    }, confirmGuardMs);
    return () => clearTimeout(timer);
  }, [confirmGuardMs, resolvedTurnKey]);

  const handleConfirmBet = useCallback(
    (confirmedAmount: number) => {
      if (
        !onConfirmBet ||
        confirmedTurnKeyRef.current === resolvedTurnKey ||
        flags.isConfirmDisabled
      ) {
        return;
      }
      confirmedTurnKeyRef.current = resolvedTurnKey;
      setGuardState((prev) => tryConfirmBetTurn(prev, resolvedTurnKey, confirmGuardMs).nextState);
      onConfirmBet(confirmedAmount);
    },
    [confirmGuardMs, flags.isConfirmDisabled, onConfirmBet, resolvedTurnKey],
  );

  const handleQuickStart = useCallback(() => {
    if (
      !onQuickStart ||
      confirmedTurnKeyRef.current === resolvedTurnKey ||
      flags.isQuickStartDisabled
    ) {
      return;
    }
    confirmedTurnKeyRef.current = resolvedTurnKey;
    setGuardState((prev) => tryQuickStartTurn(prev, resolvedTurnKey, confirmGuardMs).nextState);
    onQuickStart();
  }, [confirmGuardMs, flags.isQuickStartDisabled, onQuickStart, resolvedTurnKey]);

  return {
    isConfirmDisabled: flags.isConfirmDisabled,
    isQuickStartDisabled: flags.isQuickStartDisabled,
    handleConfirmBet: onConfirmBet ? handleConfirmBet : undefined,
    handleQuickStart: onQuickStart ? handleQuickStart : undefined,
  };
}
