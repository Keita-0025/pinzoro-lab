import type { BlackjackAction, BlackjackActionAttempt } from "@/domain/games/blackjack/roundState";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import type { PendingOnlineRoundStart } from "@/domain/session/onlineRoundStartEvent";
import {
  type ApplyOnlineBlackjackActionEventResult,
  applyOnlineBlackjackActionEvent,
} from "@/domain/session/onlineRoundSync";

export interface QueuedBlackjackAction {
  readonly roundNo: number;
  readonly actionIndex: number;
  readonly actorParticipantId: string;
  readonly action: BlackjackAction;
  readonly dealVersion?: number;
}

export const MAX_QUEUED_BLACKJACK_ACTIONS = 32;

function getQueuedDealVersion(item: Pick<QueuedBlackjackAction, "dealVersion">): number {
  return item.dealVersion ?? 1;
}

function compareByExecutionOrder(a: QueuedBlackjackAction, b: QueuedBlackjackAction): number {
  return (
    a.roundNo - b.roundNo ||
    getQueuedDealVersion(a) - getQueuedDealVersion(b) ||
    a.actionIndex - b.actionIndex
  );
}

function compareByRetentionPriority(a: QueuedBlackjackAction, b: QueuedBlackjackAction): number {
  return (
    b.roundNo - a.roundNo ||
    getQueuedDealVersion(b) - getQueuedDealVersion(a) ||
    a.actionIndex - b.actionIndex
  );
}

export function enqueuePendingBlackjackAction(
  queue: readonly QueuedBlackjackAction[],
  item: QueuedBlackjackAction,
): readonly QueuedBlackjackAction[] {
  if (
    !Number.isInteger(item.roundNo) ||
    item.roundNo < 1 ||
    !Number.isInteger(item.actionIndex) ||
    item.actionIndex < 0
  ) {
    return queue;
  }

  const itemDealVersion = getQueuedDealVersion(item);
  const alreadyQueued = queue.some(
    (entry) =>
      entry.roundNo === item.roundNo &&
      getQueuedDealVersion(entry) === itemDealVersion &&
      entry.actionIndex === item.actionIndex,
  );
  if (alreadyQueued) {
    return queue;
  }

  const combined = [...queue, item];
  if (combined.length <= MAX_QUEUED_BLACKJACK_ACTIONS) {
    return combined.sort(compareByExecutionOrder);
  }

  return combined
    .sort(compareByRetentionPriority)
    .slice(0, MAX_QUEUED_BLACKJACK_ACTIONS)
    .sort(compareByExecutionOrder);
}

export function prunePendingBlackjackActions(
  queue: readonly QueuedBlackjackAction[],
  settledRoundCount: number,
  activeBlackjack?: { readonly roundNo: number; readonly dealVersion: number },
): readonly QueuedBlackjackAction[] {
  if (queue.length === 0) {
    return queue;
  }
  const filtered = queue.filter((entry) => {
    if (entry.roundNo <= settledRoundCount) {
      return false;
    }
    if (
      activeBlackjack &&
      entry.roundNo === activeBlackjack.roundNo &&
      getQueuedDealVersion(entry) < activeBlackjack.dealVersion
    ) {
      return false;
    }
    return true;
  });
  return filtered.length === queue.length ? queue : filtered;
}

export function shouldBufferPendingBlackjackAction(input: {
  readonly trackedRound: TrackedActiveRound | null;
  readonly snapshotRoundCount: number;
  readonly pendingStart: PendingOnlineRoundStart | null;
  readonly attempt: BlackjackActionAttempt;
  readonly rejectReason: Extract<
    ApplyOnlineBlackjackActionEventResult,
    { readonly accepted: false }
  >["reason"];
}): boolean {
  const { trackedRound, snapshotRoundCount, pendingStart, attempt, rejectReason } = input;
  if (
    attempt.roundNo === undefined ||
    attempt.actionIndex === undefined ||
    !Number.isInteger(attempt.roundNo) ||
    attempt.roundNo < 1 ||
    !Number.isInteger(attempt.actionIndex) ||
    attempt.actionIndex < 0
  ) {
    return false;
  }

  const attemptDealVersion = attempt.dealVersion ?? 1;

  if (rejectReason === "DEAL_VERSION_MISMATCH") {
    return Boolean(
      trackedRound?.round.gameType === "blackjack" &&
        attempt.roundNo === trackedRound.roundNo &&
        attemptDealVersion > (trackedRound.dealVersion ?? 1),
    );
  }

  if (
    trackedRound?.round.gameType === "blackjack" &&
    trackedRound.round.state.phase !== "SETTLED" &&
    attempt.roundNo === trackedRound.roundNo &&
    attemptDealVersion === (trackedRound.dealVersion ?? 1) &&
    attempt.actionIndex > trackedRound.round.state.actionCount &&
    (rejectReason === "ACTION_MISMATCH" || rejectReason === "TURN_MISMATCH") &&
    trackedRound.round.state.childIds.includes(attempt.actorParticipantId)
  ) {
    return true;
  }

  const currentKnownRoundNo = trackedRound?.roundNo ?? snapshotRoundCount;
  if (attempt.roundNo > currentKnownRoundNo) {
    return true;
  }

  return (
    pendingStart?.type === "BLACKJACK_ROUND_STARTED" &&
    pendingStart.roundNo === attempt.roundNo &&
    attemptDealVersion >= (pendingStart.dealVersion ?? 1)
  );
}

export function drainPendingBlackjackActions(
  trackedRound: TrackedActiveRound | null,
  queue: readonly QueuedBlackjackAction[],
): {
  readonly trackedRound: TrackedActiveRound | null;
  readonly appliedActions: readonly QueuedBlackjackAction[];
  readonly remainingQueue: readonly QueuedBlackjackAction[];
} {
  if (
    trackedRound?.round.gameType !== "blackjack" ||
    trackedRound.round.state.phase === "SETTLED" ||
    queue.length === 0
  ) {
    return { trackedRound, appliedActions: [], remainingQueue: queue };
  }

  let current: TrackedActiveRound = trackedRound;
  let remaining = [...queue];
  const appliedActions: QueuedBlackjackAction[] = [];

  while (current.round.gameType === "blackjack" && current.round.state.phase !== "SETTLED") {
    const expectedActionIndex = current.round.state.actionCount;
    const currentDealVersion = current.dealVersion ?? 1;
    const matchIndex = remaining.findIndex(
      (entry) =>
        entry.roundNo === current.roundNo &&
        getQueuedDealVersion(entry) === currentDealVersion &&
        entry.actionIndex === expectedActionIndex,
    );
    if (matchIndex === -1) {
      break;
    }

    const matched = remaining[matchIndex];
    remaining.splice(matchIndex, 1);
    if (!matched) {
      break;
    }

    const verified = applyOnlineBlackjackActionEvent(current, matched.action, {
      actorParticipantId: matched.actorParticipantId,
      roundNo: matched.roundNo,
      actionIndex: matched.actionIndex,
      dealVersion: matched.dealVersion,
    });
    if (!verified.accepted) {
      break;
    }

    current = verified.trackedRound;
    appliedActions.push(matched);
    if (current.round.gameType === "blackjack") {
      const nextActionCount = current.round.state.actionCount;
      remaining = remaining.filter(
        (entry) =>
          !(
            entry.roundNo === current.roundNo &&
            getQueuedDealVersion(entry) === currentDealVersion &&
            entry.actionIndex < nextActionCount
          ),
      );
    }
  }

  return {
    trackedRound: current,
    appliedActions,
    remainingQueue: remaining,
  };
}
