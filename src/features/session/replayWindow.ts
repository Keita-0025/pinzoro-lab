import type { ReplayRound } from "@/domain/session/replay";
import type { SessionState, SessionSummaryEntry } from "@/domain/session/session";

export function toReplayRounds(
  rounds: SessionState["rounds"],
  summary: readonly SessionSummaryEntry[],
): ReplayRound[] {
  return rounds.map(({ gameType, chipDeltas }) => ({
    gameType,
    deltas: summary.map(({ participantId }) => chipDeltas[participantId] ?? 0),
  }));
}

export function revealRound(first: number, visible: number, index: number) {
  return Math.max(index - visible + 1, Math.min(first, index));
}

export function selectionAfterScroll(
  first: number,
  next: number,
  visible: number,
  selected: number,
) {
  if (first === next) return selected;
  return next > first ? next + visible - 1 : next;
}
