import type { ActiveRound } from "@/domain/games/activeRound";
import {
  type ChinchiroRollAttemptIdentity,
  parseChinchiroRollAttemptKey,
} from "@/domain/games/chinchiro/roundState";
import type { GameType } from "@/domain/session/session";

export interface TrackedActiveRound {
  readonly roundNo: number;
  readonly round: ActiveRound;
}

export interface SnapshotRoundSyncInput {
  readonly sessionStatus: "waiting" | "playing" | "finished";
  readonly gameType: GameType;
  readonly roundCount: number;
}

export function resolveTrackedRoundForSnapshot(
  prev: TrackedActiveRound | null,
  next: SnapshotRoundSyncInput,
  buildChinchiroRound: () => ActiveRound | null,
): TrackedActiveRound | null {
  if (next.sessionStatus !== "playing") return null;
  if (prev && prev.round.gameType === next.gameType) {
    const isCurrentActive =
      prev.round.state.phase !== "SETTLED" && prev.roundNo === next.roundCount + 1;
    const isAwaitingNextRound =
      prev.round.state.phase === "SETTLED" &&
      (prev.roundNo === next.roundCount || prev.roundNo === next.roundCount + 1);
    if (isCurrentActive || isAwaitingNextRound) {
      return prev;
    }
  }
  if (next.gameType === "chinchiro") {
    const round = buildChinchiroRound();
    return round ? { roundNo: next.roundCount + 1, round } : null;
  }
  return null;
}

export function resolveSubmittedRollAttempt(input: {
  readonly selfParticipantId: string;
  readonly trackedRound: TrackedActiveRound | null;
  readonly attemptKey?: string;
}): ChinchiroRollAttemptIdentity | null {
  const { selfParticipantId, trackedRound, attemptKey } = input;
  if (
    trackedRound?.round.gameType !== "chinchiro" ||
    trackedRound.round.state.phase === "SETTLED"
  ) {
    return null;
  }

  if (attemptKey !== undefined) {
    const parsed = parseChinchiroRollAttemptKey(attemptKey);
    if (!parsed || parsed.actorParticipantId !== selfParticipantId) {
      return null;
    }
    return parsed;
  }

  return {
    roundNo: trackedRound.roundNo,
    actorParticipantId: selfParticipantId,
    rollIndex: trackedRound.round.state.rollsUsed,
  };
}
