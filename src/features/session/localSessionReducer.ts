import {
  applyRollToRound,
  type ChinchiroRoundState,
  createChinchiroRound,
} from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import {
  addChipsToParticipant,
  createSession,
  finishSession,
  recordRoundAndAdvanceParent,
  type SessionState,
  type SessionSummaryEntry,
} from "@/domain/session/session";

export interface LocalSessionConfig {
  readonly initialChips: number;
  readonly baseBet: number;
  readonly maxRolls: number;
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
}

export interface LocalSessionStoreState {
  readonly config: LocalSessionConfig;
  readonly session: SessionState | null;
  readonly activeRound: ChinchiroRoundState | null;
  readonly summary: readonly SessionSummaryEntry[];
}

export type LocalSessionAction =
  | {
      readonly type: "START_SESSION";
      readonly playerNames: readonly string[];
      readonly config: LocalSessionConfig;
    }
  | { readonly type: "APPLY_ROLL"; readonly dice: DiceRoll }
  | { readonly type: "NEXT_ROUND" }
  | { readonly type: "ADD_CHIPS"; readonly participantId: string; readonly amount: number }
  | { readonly type: "FINISH_SESSION" }
  | { readonly type: "RESET" };

export const INITIAL_LOCAL_SESSION_STATE: LocalSessionStoreState = {
  config: {
    initialChips: 1000,
    baseBet: 100,
    maxRolls: 3,
    allowVita: true,
    vitaTriggerRate: 0.25,
  },
  session: null,
  activeRound: null,
  summary: [],
};

function createRoundFromSession(
  session: SessionState,
  config: LocalSessionConfig,
): ChinchiroRoundState {
  const parent = session.participants[session.currentParentIndex];
  if (!parent) {
    throw new Error("親プレイヤーが見つかりません");
  }
  const childIds = session.participants.filter((p) => p.id !== parent.id).map((p) => p.id);
  return createChinchiroRound({
    parentId: parent.id,
    childIds,
    baseBet: config.baseBet,
    maxRolls: config.maxRolls,
  });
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
      const session = createSession({
        id: `local-session-${Date.now()}`,
        mode: "local",
        initialChips: action.config.initialChips,
        players,
      });
      const activeRound = createRoundFromSession(session, action.config);
      return {
        config: action.config,
        session,
        activeRound,
        summary: [],
      };
    }

    case "APPLY_ROLL": {
      if (!state.session || !state.activeRound || state.activeRound.phase === "SETTLED") {
        return state;
      }
      const nextRound = applyRollToRound(state.activeRound, action.dice);
      if (nextRound.phase !== "SETTLED") {
        return { ...state, activeRound: nextRound };
      }
      const updatedSession = recordRoundAndAdvanceParent(state.session, {
        gameType: "chinchiro",
        chipDeltas: nextRound.chipDeltas,
      });
      return {
        ...state,
        session: updatedSession,
        activeRound: nextRound,
      };
    }

    case "NEXT_ROUND": {
      if (state.session?.status !== "playing") {
        return state;
      }
      return {
        ...state,
        activeRound: createRoundFromSession(state.session, state.config),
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
        activeRound: null,
        summary,
      };
    }

    case "RESET": {
      return INITIAL_LOCAL_SESSION_STATE;
    }
  }
}
