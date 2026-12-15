import { getActiveRoundParentId, isActiveRoundSettled } from "@/domain/games/activeRound";
import type { PlayingCard } from "@/domain/games/blackjack/cards";
import type { BlackjackAction } from "@/domain/games/blackjack/roundState";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import type { RoundLineup } from "@/domain/session/participation";
import type { GameType } from "@/domain/session/session";
import type { ParticipantRecord } from "@/infrastructure/db/mappers";
import type { RoomSnapshot } from "@/infrastructure/db/sessionRepository";
import type { ActiveRoundLineup } from "@/infrastructure/db/sessionSettings.schema";
import type { RoomChannel } from "@/infrastructure/realtime/roomChannel";

export function formatBlackjackActionEventText(
  participants: readonly ParticipantRecord[],
  actorParticipantId: string,
  action: BlackjackAction,
): string {
  const actor = participants.find((participant) => participant.id === actorParticipantId);
  return `${actor?.displayName ?? "プレイヤー"} が ${action === "HIT" ? "ヒット" : "スタンド"}`;
}

export function buildActiveRoundLineup(
  snap: RoomSnapshot,
  gameType: GameType,
  lineup: RoundLineup,
): ActiveRoundLineup {
  return {
    roundNo: snap.roundCount + 1,
    cycleNo: lineup.cycleNo,
    gameType,
    parentId: lineup.parentId,
    childIds: [...lineup.childIds],
    baseBet: snap.session.settings.baseBet,
  };
}

export function shouldPreserveActiveChinchiroRound(
  currentTracked: TrackedActiveRound | null,
  lineup: ActiveRoundLineup,
): boolean {
  if (lineup.gameType !== "chinchiro" || currentTracked?.round.gameType !== "chinchiro") {
    return false;
  }
  const { state } = currentTracked.round;
  if (
    currentTracked.roundNo !== lineup.roundNo ||
    state.parentId !== lineup.parentId ||
    state.childIds.length !== lineup.childIds.length ||
    !state.childIds.every((childId, index) => childId === lineup.childIds[index])
  ) {
    return false;
  }
  return state.rollsUsed > 0 || state.phase !== "PARENT_TURN";
}

export function isStillCurrentSettledRound(
  tracked: TrackedActiveRound,
  currentTracked: TrackedActiveRound | null,
  currentSnap: RoomSnapshot,
): boolean {
  return (
    currentSnap.session.status === "playing" &&
    currentSnap.session.settings.gameType === tracked.round.gameType &&
    currentSnap.roundCount < tracked.roundNo &&
    currentTracked !== null &&
    currentTracked.roundNo === tracked.roundNo &&
    currentTracked.round.gameType === tracked.round.gameType &&
    isActiveRoundSettled(currentTracked.round) &&
    getActiveRoundParentId(currentTracked.round) === getActiveRoundParentId(tracked.round)
  );
}

export function needsSettlementFlushBeforeSwitch(
  currentTracked: TrackedActiveRound | null,
  currentSnap: RoomSnapshot,
): {
  readonly hasUnpersistedSettled: boolean;
  readonly hasPendingSettlement: boolean;
} {
  return {
    hasUnpersistedSettled: Boolean(
      currentTracked &&
        isActiveRoundSettled(currentTracked.round) &&
        currentSnap.roundCount < currentTracked.roundNo,
    ),
    hasPendingSettlement: currentSnap.session.settings.pendingSettlement != null,
  };
}

export async function broadcastDealtRound(
  channel: RoomChannel | null,
  lineup: ActiveRoundLineup,
  deck: readonly PlayingCard[] | undefined,
): Promise<void> {
  const lineupPayload = {
    roundNo: lineup.roundNo,
    cycleNo: lineup.cycleNo,
    parentId: lineup.parentId,
    childIds: [...lineup.childIds],
    baseBet: lineup.baseBet,
  };
  if (lineup.gameType === "blackjack" && deck) {
    await channel?.broadcast({
      type: "BLACKJACK_ROUND_STARTED",
      ...lineupPayload,
      deck: [...deck],
    });
    return;
  }
  await channel?.broadcast({ type: "NEXT_ROUND_STARTED", ...lineupPayload });
}
