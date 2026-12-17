import { MAX_CUSTOM_BET_AMOUNT } from "@/domain/chips/customBetInput";
import { type ActiveRound, isActiveRoundSettled } from "@/domain/games/activeRound";
import { applyBlackjackAction, type BlackjackAction } from "@/domain/games/blackjack/roundState";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import {
  canPlaceBetAmount,
  findDefaultBetShortageChildIds,
  mergeShortageSpectatorIds,
} from "@/domain/session/participation";
import {
  applyChipsToRejoinChoice,
  chooseKeepSpectating,
  EMPTY_REJOIN_CHOICE,
  hasPendingRejoinChoice,
  type RejoinChoiceState,
  requiredChipsToRejoin,
} from "@/domain/session/rejoinChoice";
import {
  addChipsToParticipant,
  createSession,
  finishSession,
  type GameType,
  recordRoundAndAdvanceParent,
  resumeSession,
  type SessionState,
  type SessionSummaryEntry,
} from "@/domain/session/session";
import {
  type LocalBetPhase,
  type LocalRoundBlock,
  type LocalSessionConfig,
  planSessionRound,
  resolveBetMode,
  settleRoundChoices,
  startRoundForSession,
  syncShortageSpectatorIds,
  toRoundBlock,
} from "@/features/session/localRoundStart";

interface LocalResumeSnapshot {
  readonly betPhase: LocalBetPhase | null;
  readonly activeRound: ActiveRound | null;
  readonly activeCycleNo: number | null;
  readonly roundBlock: LocalRoundBlock | null;
  readonly shortageSpectatorIds: readonly string[];
  readonly rejoinChoice: RejoinChoiceState;
}

export interface LocalSessionStoreState {
  readonly config: LocalSessionConfig;
  readonly session: SessionState | null;
  readonly betPhase: LocalBetPhase | null;
  readonly activeRound: ActiveRound | null;
  readonly activeCycleNo: number | null;
  readonly roundBlock: LocalRoundBlock | null;
  readonly shortageSpectatorIds: readonly string[];
  readonly rejoinChoice: RejoinChoiceState;
  readonly resumeSnapshot: LocalResumeSnapshot | null;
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
  | { readonly type: "CONTINUE_WITH_SHORTAGE_SPECTATORS" }
  | { readonly type: "KEEP_SPECTATING"; readonly participantId: string }
  | { readonly type: "ADD_CHIPS"; readonly participantId: string; readonly amount: number }
  | { readonly type: "FINISH_SESSION" }
  | { readonly type: "RESUME_SESSION" }
  | { readonly type: "RESET" };

export const INITIAL_LOCAL_SESSION_STATE: LocalSessionStoreState = {
  config: {
    gameType: "chinchiro",
    initialChips: 1000,
    baseBet: 100,
    maxRolls: 3,
    allowVita: true,
    vitaTriggerRate: 0.2,
  },
  session: null,
  betPhase: null,
  activeRound: null,
  activeCycleNo: null,
  roundBlock: null,
  shortageSpectatorIds: [],
  rejoinChoice: EMPTY_REJOIN_CHOICE,
  resumeSnapshot: null,
  summary: [],
};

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

  const activeChildId = state.betPhase.childIds[state.betPhase.activeChildIndex];
  if (!activeChildId || activeChildId !== childId) {
    return state;
  }

  const child = state.session.participants.find((participant) => participant.id === activeChildId);
  if (!child || amount > MAX_CUSTOM_BET_AMOUNT || !canPlaceBetAmount(child.currentChips, amount)) {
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
    activeCycleNo: state.betPhase.cycleNo,
    roundBlock: null,
  };
}

function reduceSkipBetPhaseWithDefault(state: LocalSessionStoreState): LocalSessionStoreState {
  if (state.session?.status !== "playing" || !state.betPhase) {
    return state;
  }

  const shortageChildIds = findDefaultBetShortageChildIds({
    participants: state.session.participants,
    childIds: state.betPhase.childIds,
    confirmedBets: state.betPhase.bets,
    baseBet: state.config.baseBet,
  });
  if (shortageChildIds.length > 0) {
    return state;
  }

  const participantById = new Map(
    state.session.participants.map((participant) => [participant.id, participant]),
  );
  const resolvedBets: Record<string, number> = {};
  for (const childId of state.betPhase.childIds) {
    const confirmed = state.betPhase.bets[childId];
    if (confirmed !== undefined) {
      resolvedBets[childId] = confirmed;
      continue;
    }
    const child = participantById.get(childId);
    if (
      !child ||
      state.config.baseBet > MAX_CUSTOM_BET_AMOUNT ||
      !canPlaceBetAmount(child.currentChips, state.config.baseBet)
    ) {
      return state;
    }
    resolvedBets[childId] = state.config.baseBet;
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
    activeCycleNo: state.betPhase.cycleNo,
    roundBlock: null,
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
    parentParticipantId: nextState.parentId,
    cycleNo: state.activeCycleNo ?? state.session.cycleNo,
    chipDeltas: nextState.chipDeltas,
  });
  return {
    ...state,
    session: updatedSession,
    activeRound: nextRound,
    ...settleRoundChoices(updatedSession, state.config, state.shortageSpectatorIds),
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
    parentParticipantId: nextState.parentId,
    cycleNo: state.activeCycleNo ?? state.session.cycleNo,
    chipDeltas: nextState.chipDeltas,
  });
  return {
    ...state,
    session: updatedSession,
    activeRound: nextRound,
    ...settleRoundChoices(updatedSession, state.config, state.shortageSpectatorIds),
  };
}

function reduceSwitchGame(
  state: LocalSessionStoreState,
  gameType: GameType,
): LocalSessionStoreState {
  if (state.session?.status === "finished" || hasPendingRejoinChoice(state.rejoinChoice)) {
    return state;
  }
  if (
    gameType === state.config.gameType &&
    (state.betPhase !== null || state.activeRound !== null)
  ) {
    return state;
  }
  const nextConfig: LocalSessionConfig = {
    ...state.config,
    gameType,
  };
  const nextShortageSpectatorIds = gameType === "chinchiro" ? [] : state.shortageSpectatorIds;
  if (state.session?.status !== "playing") {
    return { ...state, config: nextConfig, shortageSpectatorIds: nextShortageSpectatorIds };
  }
  return {
    ...state,
    config: nextConfig,
    ...startRoundForSession(
      state.session,
      nextConfig,
      nextShortageSpectatorIds,
      state.rejoinChoice,
    ),
  };
}

function reduceNextRound(state: LocalSessionStoreState): LocalSessionStoreState {
  if (
    state.session?.status !== "playing" ||
    state.betPhase !== null ||
    hasPendingRejoinChoice(state.rejoinChoice)
  ) {
    return state;
  }
  const canStartFromSettled = state.activeRound !== null && isActiveRoundSettled(state.activeRound);
  const canResumeFromPaused = state.activeRound === null;
  if (!canStartFromSettled && !canResumeFromPaused) {
    return state;
  }
  return {
    ...state,
    ...startRoundForSession(
      state.session,
      state.config,
      state.shortageSpectatorIds,
      state.rejoinChoice,
    ),
  };
}

function reduceKeepSpectating(
  state: LocalSessionStoreState,
  participantId: string,
): LocalSessionStoreState {
  if (state.session?.status !== "playing") {
    return state;
  }
  const nextRejoinChoice = chooseKeepSpectating(state.rejoinChoice, participantId);
  return nextRejoinChoice === state.rejoinChoice
    ? state
    : { ...state, rejoinChoice: nextRejoinChoice };
}

function reduceContinueWithShortageSpectators(
  state: LocalSessionStoreState,
): LocalSessionStoreState {
  if (
    state.session?.status !== "playing" ||
    state.config.gameType !== "blackjack" ||
    state.betPhase !== null ||
    state.activeRound !== null ||
    state.roundBlock?.reason !== "fixed_bet_shortage" ||
    state.roundBlock.continuationLineup === null
  ) {
    return state;
  }
  const mergedShortageSpectatorIds = mergeShortageSpectatorIds({
    participants: state.session.participants,
    baseBet: state.config.baseBet,
    existingIds: state.shortageSpectatorIds,
    newlyAcknowledgedIds: state.roundBlock.shortageParticipantIds,
  });
  return {
    ...state,
    ...startRoundForSession(
      state.session,
      state.config,
      mergedShortageSpectatorIds,
      state.rejoinChoice,
    ),
  };
}

function reduceAddChips(
  state: LocalSessionStoreState,
  participantId: string,
  amount: number,
): LocalSessionStoreState {
  if (state.session?.status !== "playing") {
    return state;
  }
  const isInProgressRound =
    state.betPhase !== null ||
    (state.activeRound !== null && !isActiveRoundSettled(state.activeRound));
  const updatedSession = addChipsToParticipant(state.session, participantId, amount, {
    preserveCurrentTurn: isInProgressRound,
  });
  const nextShortageSpectatorIds = syncShortageSpectatorIds(
    updatedSession,
    state.config,
    state.shortageSpectatorIds,
  );
  const nextRejoinChoice = applyChipsToRejoinChoice(state.rejoinChoice, {
    participantId,
    currentChips:
      updatedSession.participants.find((participant) => participant.id === participantId)
        ?.currentChips ?? 0,
    requiredChips: requiredChipsToRejoin(resolveBetMode(state.config), state.config.baseBet),
  });
  if (state.betPhase !== null || state.activeRound !== null) {
    return {
      ...state,
      session: updatedSession,
      shortageSpectatorIds: nextShortageSpectatorIds,
      rejoinChoice: nextRejoinChoice,
    };
  }
  const plan = planSessionRound(
    updatedSession,
    state.config,
    nextShortageSpectatorIds,
    nextRejoinChoice,
  );
  return {
    ...state,
    session: updatedSession,
    roundBlock: plan.status === "blocked" ? toRoundBlock(plan) : null,
    shortageSpectatorIds: nextShortageSpectatorIds,
    rejoinChoice: nextRejoinChoice,
  };
}

function reduceFinishSession(state: LocalSessionStoreState): LocalSessionStoreState {
  if (!state.session || state.session.status === "finished") {
    return state;
  }
  const resumeSnapshot: LocalResumeSnapshot = {
    betPhase: state.betPhase,
    activeRound: state.activeRound,
    activeCycleNo: state.activeCycleNo,
    roundBlock: state.roundBlock,
    shortageSpectatorIds: state.shortageSpectatorIds,
    rejoinChoice: state.rejoinChoice,
  };
  const { session, summary } = finishSession(state.session);
  return {
    ...state,
    session,
    betPhase: null,
    activeRound: null,
    activeCycleNo: null,
    roundBlock: null,
    shortageSpectatorIds: [],
    rejoinChoice: EMPTY_REJOIN_CHOICE,
    resumeSnapshot,
    summary,
  };
}

function reduceResumeSession(state: LocalSessionStoreState): LocalSessionStoreState {
  if (state.session?.status !== "finished") {
    return state;
  }
  const resumedSession = resumeSession(state.session);
  if (state.resumeSnapshot) {
    return {
      ...state,
      session: resumedSession,
      betPhase: state.resumeSnapshot.betPhase,
      activeRound: state.resumeSnapshot.activeRound,
      activeCycleNo: state.resumeSnapshot.activeCycleNo,
      roundBlock: state.resumeSnapshot.roundBlock,
      shortageSpectatorIds: syncShortageSpectatorIds(
        resumedSession,
        state.config,
        state.resumeSnapshot.shortageSpectatorIds,
      ),
      rejoinChoice: state.resumeSnapshot.rejoinChoice,
      resumeSnapshot: null,
      summary: [],
    };
  }
  return {
    ...state,
    ...startRoundForSession(resumedSession, state.config, []),
    resumeSnapshot: null,
    summary: [],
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
      return {
        config: action.config,
        ...startRoundForSession(baseSession, action.config, []),
        resumeSnapshot: null,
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

    case "SWITCH_GAME":
      return reduceSwitchGame(state, action.gameType);

    case "NEXT_ROUND":
      return reduceNextRound(state);

    case "CONTINUE_WITH_SHORTAGE_SPECTATORS":
      return reduceContinueWithShortageSpectators(state);

    case "KEEP_SPECTATING":
      return reduceKeepSpectating(state, action.participantId);

    case "ADD_CHIPS":
      return reduceAddChips(state, action.participantId, action.amount);

    case "FINISH_SESSION":
      return reduceFinishSession(state);

    case "RESUME_SESSION":
      return reduceResumeSession(state);

    case "RESET": {
      return INITIAL_LOCAL_SESSION_STATE;
    }
  }
}
