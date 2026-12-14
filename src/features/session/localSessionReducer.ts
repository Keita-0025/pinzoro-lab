import { type ActiveRound, isActiveRoundSettled } from "@/domain/games/activeRound";
import {
  applyBlackjackAction,
  type BlackjackAction,
  createBlackjackRound,
} from "@/domain/games/blackjack/roundState";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import {
  addChipsToParticipant,
  createSession,
  finishSession,
  type GameType,
  recordRoundAndAdvanceParent,
  type SessionState,
  type SessionSummaryEntry,
} from "@/domain/session/session";

export interface LocalSessionConfig {
  readonly gameType: GameType;
  readonly initialChips: number;
  readonly baseBet: number;
  readonly maxRolls: number;
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
}

export interface LocalBetPhase {
  readonly parentId: string;
  readonly childIds: readonly string[];
  readonly activeChildIndex: number;
  readonly bets: Readonly<Record<string, number>>;
}

export interface LocalSessionStoreState {
  readonly config: LocalSessionConfig;
  readonly session: SessionState | null;
  readonly betPhase: LocalBetPhase | null;
  readonly activeRound: ActiveRound | null;
  readonly summary: readonly SessionSummaryEntry[];
}

export type LocalSessionAction =
  | {
      readonly type: "START_SESSION";
      readonly playerNames: readonly string[];
      readonly config: LocalSessionConfig;
    }
  | {
      readonly type: "CONFIRM_CHILD_BET";
      readonly childId: string;
      readonly roundIndex: number;
      readonly amount: number;
    }
  | { readonly type: "SKIP_BET_PHASE_WITH_DEFAULT" }
  | { readonly type: "APPLY_ROLL"; readonly dice: DiceRoll }
  | { readonly type: "APPLY_BLACKJACK_ACTION"; readonly action: BlackjackAction }
  | { readonly type: "SWITCH_GAME"; readonly gameType: GameType }
  | { readonly type: "NEXT_ROUND" }
  | { readonly type: "ADD_CHIPS"; readonly participantId: string; readonly amount: number }
  | { readonly type: "FINISH_SESSION" }
  | { readonly type: "RESET" };

export const INITIAL_LOCAL_SESSION_STATE: LocalSessionStoreState = {
  config: {
    gameType: "chinchiro",
    initialChips: 1000,
    baseBet: 100,
    maxRolls: 3,
    allowVita: true,
    vitaTriggerRate: 0.25,
  },
  session: null,
  betPhase: null,
  activeRound: null,
  summary: [],
};

function startRoundForSession(
  session: SessionState,
  config: LocalSessionConfig,
): {
  readonly session: SessionState;
  readonly betPhase: LocalBetPhase | null;
  readonly activeRound: ActiveRound | null;
} {
  const parent = session.participants[session.currentParentIndex];
  if (!parent) {
    throw new Error("親プレイヤーが見つかりません");
  }
  const childIds = session.participants.filter((p) => p.id !== parent.id).map((p) => p.id);

  if (config.gameType === "blackjack") {
    const bjState = createBlackjackRound({
      parentId: parent.id,
      childIds,
      baseBet: config.baseBet,
    });
    const activeRound: ActiveRound = { gameType: "blackjack", state: bjState };
    if (bjState.phase === "SETTLED") {
      return {
        session: recordRoundAndAdvanceParent(session, {
          gameType: "blackjack",
          chipDeltas: bjState.chipDeltas,
        }),
        betPhase: null,
        activeRound,
      };
    }
    return { session, betPhase: null, activeRound };
  }

  return {
    session,
    betPhase: {
      parentId: parent.id,
      childIds,
      activeChildIndex: 0,
      bets: {},
    },
    activeRound: null,
  };
}

function reduceConfirmChildBet(
  state: LocalSessionStoreState,
  childId: string,
  roundIndex: number,
  amount: number,
): LocalSessionStoreState {
  if (state.session?.status !== "playing" || !state.betPhase) {
    return state;
  }
  if (state.session.rounds.length !== roundIndex) {
    return state;
  }
  if (!Number.isInteger(amount) || amount <= 0) {
    return state;
  }

  const activeChildId = state.betPhase.childIds[state.betPhase.activeChildIndex];
  if (!activeChildId || activeChildId !== childId) {
    return state;
  }

  const nextBets: Record<string, number> = {
    ...state.betPhase.bets,
    [activeChildId]: amount,
  };
  const nextIndex = state.betPhase.activeChildIndex + 1;

  if (nextIndex < state.betPhase.childIds.length) {
    return {
      ...state,
      betPhase: {
        ...state.betPhase,
        activeChildIndex: nextIndex,
        bets: nextBets,
      },
    };
  }

  const chinchiroState = createChinchiroRound({
    parentId: state.betPhase.parentId,
    childIds: state.betPhase.childIds,
    baseBet: state.config.baseBet,
    childBets: nextBets,
    maxRolls: state.config.maxRolls,
  });

  return {
    ...state,
    betPhase: null,
    activeRound: { gameType: "chinchiro", state: chinchiroState },
  };
}

function reduceSkipBetPhaseWithDefault(state: LocalSessionStoreState): LocalSessionStoreState {
  if (state.session?.status !== "playing" || !state.betPhase) {
    return state;
  }

  const resolvedBets: Record<string, number> = {};
  for (const childId of state.betPhase.childIds) {
    resolvedBets[childId] = state.betPhase.bets[childId] ?? state.config.baseBet;
  }

  const chinchiroState = createChinchiroRound({
    parentId: state.betPhase.parentId,
    childIds: state.betPhase.childIds,
    baseBet: state.config.baseBet,
    childBets: resolvedBets,
    maxRolls: state.config.maxRolls,
  });

  return {
    ...state,
    betPhase: null,
    activeRound: { gameType: "chinchiro", state: chinchiroState },
  };
}

function reduceApplyRoll(
  state: LocalSessionStoreState,
  dice: Extract<LocalSessionAction, { type: "APPLY_ROLL" }>["dice"],
): LocalSessionStoreState {
  if (
    !state.session ||
    state.betPhase !== null ||
    !state.activeRound ||
    state.activeRound.gameType !== "chinchiro" ||
    state.activeRound.state.phase === "SETTLED"
  ) {
    return state;
  }
  const nextState = applyRollToRound(state.activeRound.state, dice);
  const nextRound: ActiveRound = { gameType: "chinchiro", state: nextState };
  if (nextState.phase !== "SETTLED") {
    return { ...state, activeRound: nextRound };
  }
  const updatedSession = recordRoundAndAdvanceParent(state.session, {
    gameType: "chinchiro",
    chipDeltas: nextState.chipDeltas,
  });
  return {
    ...state,
    session: updatedSession,
    activeRound: nextRound,
  };
}

function reduceApplyBlackjackAction(
  state: LocalSessionStoreState,
  blackjackAction: Extract<LocalSessionAction, { type: "APPLY_BLACKJACK_ACTION" }>["action"],
): LocalSessionStoreState {
  if (
    !state.session ||
    !state.activeRound ||
    state.activeRound.gameType !== "blackjack" ||
    state.activeRound.state.phase === "SETTLED"
  ) {
    return state;
  }
  const nextState = applyBlackjackAction(state.activeRound.state, blackjackAction);
  const nextRound: ActiveRound = { gameType: "blackjack", state: nextState };
  if (nextState.phase !== "SETTLED") {
    return { ...state, activeRound: nextRound };
  }
  const updatedSession = recordRoundAndAdvanceParent(state.session, {
    gameType: "blackjack",
    chipDeltas: nextState.chipDeltas,
  });
  return {
    ...state,
    session: updatedSession,
    activeRound: nextRound,
  };
}

export function localSessionReducer(
  state: LocalSessionStoreState,
  action: LocalSessionAction,
): LocalSessionStoreState {
  switch (action.type) {
    case "START_SESSION": {
      const players = action.playerNames.map((name, index) => ({
        id: `local-${index + 1}`,
        userId: null,
        displayName: name.trim() || `プレイヤー${index + 1}`,
      }));
      const baseSession = createSession({
        id: `local-session-${Date.now()}`,
        mode: "local",
        initialChips: action.config.initialChips,
        players,
      });
      const started = startRoundForSession(baseSession, action.config);
      return {
        config: action.config,
        session: started.session,
        betPhase: started.betPhase,
        activeRound: started.activeRound,
        summary: [],
      };
    }

    case "CONFIRM_CHILD_BET":
      return reduceConfirmChildBet(state, action.childId, action.roundIndex, action.amount);

    case "SKIP_BET_PHASE_WITH_DEFAULT":
      return reduceSkipBetPhaseWithDefault(state);

    case "APPLY_ROLL":
      return reduceApplyRoll(state, action.dice);

    case "APPLY_BLACKJACK_ACTION":
      return reduceApplyBlackjackAction(state, action.action);

    case "SWITCH_GAME": {
      if (
        action.gameType === state.config.gameType &&
        (state.betPhase !== null || state.activeRound !== null)
      ) {
        return state;
      }
      const nextConfig: LocalSessionConfig = {
        ...state.config,
        gameType: action.gameType,
      };
      if (state.session?.status !== "playing") {
        return { ...state, config: nextConfig };
      }
      const started = startRoundForSession(state.session, nextConfig);
      return {
        ...state,
        config: nextConfig,
        session: started.session,
        betPhase: started.betPhase,
        activeRound: started.activeRound,
      };
    }

    case "NEXT_ROUND": {
      if (
        state.session?.status !== "playing" ||
        state.betPhase !== null ||
        !state.activeRound ||
        !isActiveRoundSettled(state.activeRound)
      ) {
        return state;
      }
      const started = startRoundForSession(state.session, state.config);
      return {
        ...state,
        session: started.session,
        betPhase: started.betPhase,
        activeRound: started.activeRound,
      };
    }

    case "ADD_CHIPS": {
      if (state.session?.status !== "playing") {
        return state;
      }
      return {
        ...state,
        session: addChipsToParticipant(state.session, action.participantId, action.amount),
      };
    }

    case "FINISH_SESSION": {
      if (!state.session) return state;
      const { session, summary } = finishSession(state.session);
      return {
        ...state,
        session,
        betPhase: null,
        activeRound: null,
        summary,
      };
    }

    case "RESET": {
      return INITIAL_LOCAL_SESSION_STATE;
    }
  }
}
