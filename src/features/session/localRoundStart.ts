import type { ActiveRound } from "@/domain/games/activeRound";
import { createBlackjackRound } from "@/domain/games/blackjack/roundState";
import {
  planNextRound,
  pruneShortageSpectatorIds,
  type RoundLineup,
  type RoundPlanResult,
} from "@/domain/session/participation";
import {
  EMPTY_REJOIN_CHOICE,
  openRejoinChoice,
  type RejoinChoiceState,
  toKeepSpectatingPolicy,
} from "@/domain/session/rejoinChoice";
import {
  type GameType,
  recordRoundAndAdvanceParent,
  type SessionState,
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
  readonly cycleNo: number;
  readonly activeChildIndex: number;
  readonly bets: Readonly<Record<string, number>>;
}

export type LocalRoundBlock =
  | {
      readonly reason: "insufficient_players";
      readonly eligibleParticipantIds: readonly string[];
      readonly spectatingParticipantIds: readonly string[];
    }
  | {
      readonly reason: "fixed_bet_shortage";
      readonly continuationLineup: RoundLineup | null;
      readonly shortageParticipantIds: readonly string[];
      readonly requiredBet: number;
      readonly eligibleParticipantIds: readonly string[];
      readonly spectatingParticipantIds: readonly string[];
    };

export function toRoundBlock(
  plan: Extract<RoundPlanResult, { status: "blocked" }>,
): LocalRoundBlock {
  if (plan.reason === "insufficient_players") {
    return {
      reason: "insufficient_players",
      eligibleParticipantIds: plan.eligibleParticipantIds,
      spectatingParticipantIds: plan.spectatingParticipantIds,
    };
  }
  return {
    reason: "fixed_bet_shortage",
    continuationLineup: plan.continuationLineup,
    shortageParticipantIds: plan.shortageParticipantIds,
    requiredBet: plan.requiredBet,
    eligibleParticipantIds: plan.eligibleParticipantIds,
    spectatingParticipantIds: plan.spectatingParticipantIds,
  };
}

export function syncShortageSpectatorIds(
  session: SessionState,
  config: LocalSessionConfig,
  shortageSpectatorIds: readonly string[],
): readonly string[] {
  if (config.gameType !== "blackjack") {
    return [];
  }
  return pruneShortageSpectatorIds({
    participants: session.participants,
    baseBet: config.baseBet,
    acknowledgedIds: shortageSpectatorIds,
  });
}

export function resolveBetMode(config: LocalSessionConfig): "fixed" | "custom" {
  return config.gameType === "blackjack" ? "fixed" : "custom";
}

export function settleRoundChoices(
  session: SessionState,
  config: LocalSessionConfig,
  shortageSpectatorIds: readonly string[],
): { readonly shortageSpectatorIds: readonly string[]; readonly rejoinChoice: RejoinChoiceState } {
  const nextShortageSpectatorIds = syncShortageSpectatorIds(session, config, shortageSpectatorIds);
  return {
    shortageSpectatorIds: nextShortageSpectatorIds,
    rejoinChoice: openRejoinChoice({
      participants: session.participants,
      betMode: resolveBetMode(config),
      baseBet: config.baseBet,
      acknowledgedShortageSpectatorIds: nextShortageSpectatorIds,
    }),
  };
}

export function planSessionRound(
  session: SessionState,
  config: LocalSessionConfig,
  shortageSpectatorIds: readonly string[],
  rejoinChoice: RejoinChoiceState,
): RoundPlanResult {
  const lastRoundRecord = session.rounds[session.rounds.length - 1] ?? null;
  const betMode = resolveBetMode(config);
  return planNextRound({
    participants: session.participants,
    lastRound: lastRoundRecord
      ? {
          parentParticipantId: lastRoundRecord.parentParticipantId,
          cycleNo: lastRoundRecord.cycleNo,
        }
      : null,
    betMode,
    baseBet: config.baseBet,
    acknowledgedShortageSpectatorIds: betMode === "fixed" ? shortageSpectatorIds : [],
    policy: toKeepSpectatingPolicy(rejoinChoice),
  });
}

export function startRoundForSession(
  session: SessionState,
  config: LocalSessionConfig,
  shortageSpectatorIds: readonly string[],
  rejoinChoice: RejoinChoiceState = EMPTY_REJOIN_CHOICE,
): {
  readonly session: SessionState;
  readonly betPhase: LocalBetPhase | null;
  readonly activeRound: ActiveRound | null;
  readonly activeCycleNo: number | null;
  readonly roundBlock: LocalRoundBlock | null;
  readonly shortageSpectatorIds: readonly string[];
  readonly rejoinChoice: RejoinChoiceState;
} {
  const nextShortageSpectatorIds = syncShortageSpectatorIds(session, config, shortageSpectatorIds);
  const plan = planSessionRound(session, config, nextShortageSpectatorIds, rejoinChoice);
  if (plan.status === "blocked") {
    return {
      session,
      betPhase: null,
      activeRound: null,
      activeCycleNo: null,
      roundBlock: toRoundBlock(plan),
      shortageSpectatorIds: nextShortageSpectatorIds,
      rejoinChoice,
    };
  }

  const { parentId, childIds, cycleNo } = plan.lineup;

  if (config.gameType === "blackjack") {
    const bjState = createBlackjackRound({
      parentId,
      childIds,
      baseBet: config.baseBet,
    });
    const activeRound: ActiveRound = { gameType: "blackjack", state: bjState };
    if (bjState.phase === "SETTLED") {
      const updatedSession = recordRoundAndAdvanceParent(session, {
        gameType: "blackjack",
        parentParticipantId: parentId,
        cycleNo,
        chipDeltas: bjState.chipDeltas,
      });
      return {
        session: updatedSession,
        betPhase: null,
        activeRound,
        activeCycleNo: cycleNo,
        roundBlock: null,
        ...settleRoundChoices(updatedSession, config, nextShortageSpectatorIds),
      };
    }
    return {
      session,
      betPhase: null,
      activeRound,
      activeCycleNo: cycleNo,
      roundBlock: null,
      shortageSpectatorIds: nextShortageSpectatorIds,
      rejoinChoice: EMPTY_REJOIN_CHOICE,
    };
  }

  return {
    session,
    betPhase: {
      parentId,
      childIds,
      cycleNo,
      activeChildIndex: 0,
      bets: {},
    },
    activeRound: null,
    activeCycleNo: cycleNo,
    roundBlock: null,
    shortageSpectatorIds: nextShortageSpectatorIds,
    rejoinChoice: EMPTY_REJOIN_CHOICE,
  };
}
