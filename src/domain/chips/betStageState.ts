import { pickNextThrowStyle } from "./betMotion";
import type { StageModeId, ThrowStyleId } from "./betMotion.data";
import { MAX_CUSTOM_BET_AMOUNT, MIN_CUSTOM_BET_AMOUNT } from "./customBetInput";

const DEFAULT_BET_STAGE_TURN_KEY = "__default__";

export interface BetStageResetInput {
  readonly turnKey: string;
  readonly initialAmount: number;
  readonly startWithOpening: boolean;
}

interface ClearedConfirmGuard {
  readonly turnKey: string;
  readonly confirmGuardMs: number;
}

export interface BetConfirmGuardState {
  readonly turnKey: string;
  readonly confirmGuardMs: number;
  readonly confirmedTurnKey: string | null;
  readonly guardCleared: ClearedConfirmGuard | null;
}

interface BetConfirmGuardFlags {
  readonly isConfirming: boolean;
  readonly isConfirmGuarded: boolean;
  readonly isConfirmDisabled: boolean;
  readonly isQuickStartDisabled: boolean;
}

function isSameGuardTarget(
  cleared: ClearedConfirmGuard | null,
  turnKey: string,
  confirmGuardMs: number,
): boolean {
  return (
    cleared !== null && cleared.turnKey === turnKey && cleared.confirmGuardMs === confirmGuardMs
  );
}

function isPositiveGuardDuration(confirmGuardMs: number): boolean {
  return Number.isFinite(confirmGuardMs) && confirmGuardMs > 0;
}

export function normalizeBetStageTurnKey(turnKey: string | undefined): string {
  return turnKey ?? DEFAULT_BET_STAGE_TURN_KEY;
}

export function resolveInitialBetAmount(candidate: number | undefined): number {
  if (
    candidate !== undefined &&
    Number.isSafeInteger(candidate) &&
    candidate >= MIN_CUSTOM_BET_AMOUNT &&
    candidate <= MAX_CUSTOM_BET_AMOUNT
  ) {
    return candidate;
  }
  return 5000;
}

export function resolveInitialStageMode(
  amount: number,
  startWithOpening: boolean,
  previousMode: StageModeId = "opening",
  bags: Map<number, ThrowStyleId[]> = new Map(),
  rng: () => number = Math.random,
): StageModeId {
  if (startWithOpening && amount === 5000) {
    return "opening";
  }
  return pickNextThrowStyle(amount, previousMode, bags, rng);
}

export function createBetStageResetInput(
  turnKey: string | undefined,
  initialAmount: number,
  startWithOpening: boolean,
): BetStageResetInput {
  return {
    turnKey: normalizeBetStageTurnKey(turnKey),
    initialAmount,
    startWithOpening,
  };
}

export function isSameBetStageResetInput(
  left: BetStageResetInput | null,
  right: BetStageResetInput,
): boolean {
  return (
    left !== null &&
    left.turnKey === right.turnKey &&
    left.initialAmount === right.initialAmount &&
    left.startWithOpening === right.startWithOpening
  );
}

export function createBetConfirmGuardState(
  turnKey: string | undefined,
  confirmGuardMs: number,
): BetConfirmGuardState {
  return {
    turnKey: normalizeBetStageTurnKey(turnKey),
    confirmGuardMs,
    confirmedTurnKey: null,
    guardCleared: null,
  };
}

export function syncBetConfirmGuardTurn(
  state: BetConfirmGuardState,
  turnKey: string | undefined,
  confirmGuardMs: number,
): BetConfirmGuardState {
  const nextTurnKey = normalizeBetStageTurnKey(turnKey);
  const confirmedTurnKey = state.confirmedTurnKey === nextTurnKey ? state.confirmedTurnKey : null;
  const guardCleared = isSameGuardTarget(state.guardCleared, nextTurnKey, confirmGuardMs)
    ? state.guardCleared
    : null;

  if (
    state.turnKey === nextTurnKey &&
    state.confirmGuardMs === confirmGuardMs &&
    state.confirmedTurnKey === confirmedTurnKey &&
    state.guardCleared === guardCleared
  ) {
    return state;
  }

  return {
    turnKey: nextTurnKey,
    confirmGuardMs,
    confirmedTurnKey,
    guardCleared,
  };
}

export function evaluateBetConfirmGuard(
  state: BetConfirmGuardState,
  turnKey: string | undefined,
  confirmGuardMs: number,
): BetConfirmGuardFlags {
  const activeTurnKey = normalizeBetStageTurnKey(turnKey);
  const isConfirming = state.confirmedTurnKey === activeTurnKey;
  const isConfirmGuarded =
    isPositiveGuardDuration(confirmGuardMs) &&
    !isSameGuardTarget(state.guardCleared, activeTurnKey, confirmGuardMs);

  return {
    isConfirming,
    isConfirmGuarded,
    isConfirmDisabled: isConfirming || isConfirmGuarded,
    isQuickStartDisabled: isConfirming,
  };
}

export function clearBetConfirmGuard(
  state: BetConfirmGuardState,
  turnKey: string | undefined,
  confirmGuardMs: number,
): BetConfirmGuardState {
  const targetTurnKey = normalizeBetStageTurnKey(turnKey);
  if (state.turnKey !== targetTurnKey || state.confirmGuardMs !== confirmGuardMs) {
    return state;
  }
  if (isSameGuardTarget(state.guardCleared, targetTurnKey, confirmGuardMs)) {
    return state;
  }
  return {
    ...state,
    guardCleared: { turnKey: targetTurnKey, confirmGuardMs },
  };
}

export function tryConfirmBetTurn(
  state: BetConfirmGuardState,
  turnKey: string | undefined,
  confirmGuardMs: number,
): { readonly accepted: boolean; readonly nextState: BetConfirmGuardState } {
  const activeTurnKey = normalizeBetStageTurnKey(turnKey);
  const flags = evaluateBetConfirmGuard(state, activeTurnKey, confirmGuardMs);
  if (flags.isConfirmDisabled) {
    return { accepted: false, nextState: state };
  }
  return {
    accepted: true,
    nextState: {
      ...syncBetConfirmGuardTurn(state, activeTurnKey, confirmGuardMs),
      confirmedTurnKey: activeTurnKey,
    },
  };
}

export function tryQuickStartTurn(
  state: BetConfirmGuardState,
  turnKey: string | undefined,
  confirmGuardMs: number,
): { readonly accepted: boolean; readonly nextState: BetConfirmGuardState } {
  const activeTurnKey = normalizeBetStageTurnKey(turnKey);
  const flags = evaluateBetConfirmGuard(state, activeTurnKey, confirmGuardMs);
  if (flags.isQuickStartDisabled) {
    return { accepted: false, nextState: state };
  }
  return {
    accepted: true,
    nextState: {
      ...syncBetConfirmGuardTurn(state, activeTurnKey, confirmGuardMs),
      confirmedTurnKey: activeTurnKey,
    },
  };
}
