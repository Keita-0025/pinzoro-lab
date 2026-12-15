import { getActiveRoundTurnPlayerId, isActiveRoundSettled } from "@/domain/games/activeRound";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import { formatChinchiroRollAttemptKey } from "@/domain/games/chinchiro/roundState";
import { resolveOnlinePlanCycleNo } from "@/domain/session/onlineRoundSync";
import {
  planNextRound,
  type RoundLineup,
  type RoundPlanResult,
  resolveParticipantTableStatus,
} from "@/domain/session/participation";
import type { GameType } from "@/domain/session/session";
import type { RoomSnapshot } from "@/infrastructure/db/sessionRepository";

export type OnlineRoundBlock = Extract<RoundPlanResult, { readonly status: "blocked" }>;

export function formatBlockMessage(plan: OnlineRoundBlock, context: "start" | "idle"): string {
  if (plan.reason === "insufficient_players") {
    return context === "start"
      ? "チップを持つ参加者が2名以上揃うと開始できます"
      : "参加可能メンバーが2名未満のため待機中（チップ補充で再開できます）";
  }
  return context === "start"
    ? `基本ベット（${plan.requiredBet}）以上のチップを持つ子が揃うと開始できます`
    : `基本ベット（${plan.requiredBet}）未満のメンバーがいるため待機中`;
}

export function planSnapshotNextRound(snap: RoomSnapshot): RoundPlanResult {
  return planNextRound({
    participants: snap.participants,
    lastRound: snap.lastRound,
    betMode: "fixed",
    baseBet: snap.session.settings.baseBet,
  });
}

export function toSnapshotSyncFields(snap: RoomSnapshot) {
  return {
    sessionStatus: snap.session.status,
    gameType: snap.session.settings.gameType,
    roundCount: snap.roundCount,
    baseBet: snap.session.settings.baseBet,
    maxRolls: snap.session.settings.maxRolls,
    participants: snap.participants,
    lastRound: snap.lastRound,
    persistedLineup: snap.session.settings.activeRoundLineup,
  };
}

function resolveRollAttemptKey(
  trackedRound: TrackedActiveRound | null,
  activePlayerId: string | null,
): string | undefined {
  if (
    trackedRound?.round.gameType !== "chinchiro" ||
    trackedRound.round.state.phase === "SETTLED" ||
    activePlayerId === null
  ) {
    return undefined;
  }
  return formatChinchiroRollAttemptKey({
    roundNo: trackedRound.roundNo,
    actorParticipantId: activePlayerId,
    rollIndex: trackedRound.round.state.rollsUsed,
  });
}

export function deriveRoomViewState(
  snapshot: RoomSnapshot | null,
  trackedRound: TrackedActiveRound | null,
  userId: string | undefined,
) {
  const activeRound = trackedRound?.round ?? null;
  const isSettled = activeRound ? isActiveRoundSettled(activeRound) : false;
  const activePlayerId = activeRound ? getActiveRoundTurnPlayerId(activeRound) : null;
  const selfParticipant = userId
    ? snapshot?.participants.find((p) => p.userId === userId)
    : undefined;
  const nextRoundPlan = snapshot ? planSnapshotNextRound(snapshot) : null;
  const roundBlock = nextRoundPlan?.status === "blocked" ? nextRoundPlan : null;
  const shortageParticipantIds: readonly string[] =
    roundBlock?.reason === "fixed_bet_shortage" ? roundBlock.shortageParticipantIds : [];
  const activeLineup: Pick<RoundLineup, "parentId" | "childIds"> | null =
    activeRound && !isSettled
      ? { parentId: activeRound.state.parentId, childIds: activeRound.state.childIds }
      : null;

  return {
    activeRound,
    currentGameType: (activeRound?.gameType ??
      snapshot?.session.settings.gameType ??
      "chinchiro") as GameType,
    selfParticipant,
    isSettled,
    activePlayerId,
    isMyTurn: Boolean(selfParticipant && activePlayerId === selfParticipant.id && !isSettled),
    activePlayer: snapshot?.participants.find((p) => p.id === activePlayerId),
    rollAttemptKey: resolveRollAttemptKey(trackedRound, activePlayerId),
    roundBlock,
    shortageParticipantIds,
    activeLineup,
    selfTableStatus: selfParticipant
      ? resolveParticipantTableStatus({
          participant: selfParticipant,
          activeLineup,
          fixedBetShortageIds: shortageParticipantIds,
        })
      : null,
    cycleNo:
      trackedRound?.cycleNo ??
      resolveOnlinePlanCycleNo(nextRoundPlan, snapshot?.lastRound?.cycleNo ?? 1),
  };
}
