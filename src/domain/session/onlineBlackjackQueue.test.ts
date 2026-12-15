import { describe, expect, it } from "vitest";
import type { PlayingCard } from "@/domain/games/blackjack/cards";
import { createBlackjackRound } from "@/domain/games/blackjack/roundState";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import { createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import {
  drainPendingBlackjackActions,
  enqueuePendingBlackjackAction,
  MAX_QUEUED_BLACKJACK_ACTIONS,
  prunePendingBlackjackActions,
  type QueuedBlackjackAction,
  shouldBufferPendingBlackjackAction,
} from "@/domain/session/onlineBlackjackQueue";
import { applyOnlineBlackjackActionEvent } from "@/domain/session/onlineRoundSync";

const c = (rank: PlayingCard["rank"], suit: PlayingCard["suit"] = "spades"): PlayingCard => ({
  suit,
  rank,
});

const TWO_CHILD_DECK: readonly PlayingCard[] = [
  c(10),
  c(9),
  c(6),
  c(7),
  c(9),
  c(10),
  c(2),
  c(5),
  c(3),
  c(4),
];

function createTrackedBj(roundNo = 1): TrackedActiveRound {
  return {
    roundNo,
    cycleNo: 1,
    round: {
      gameType: "blackjack",
      state: createBlackjackRound({
        parentId: "p1",
        childIds: ["p2", "p3"],
        baseBet: 100,
        deck: TWO_CHILD_DECK,
      }),
    },
  };
}

describe("onlineBlackjackQueue", () => {
  it("重複排除・roundNo/actionIndex昇順ソート・上限32件の保持優先順位を満たす", () => {
    let queue: readonly QueuedBlackjackAction[] = [];
    queue = enqueuePendingBlackjackAction(queue, {
      roundNo: 2,
      actionIndex: 1,
      actorParticipantId: "p3",
      action: "STAND",
    });
    queue = enqueuePendingBlackjackAction(queue, {
      roundNo: 1,
      actionIndex: 2,
      actorParticipantId: "p3",
      action: "STAND",
    });
    queue = enqueuePendingBlackjackAction(queue, {
      roundNo: 1,
      actionIndex: 1,
      actorParticipantId: "p2",
      action: "STAND",
    });
    queue = enqueuePendingBlackjackAction(queue, {
      roundNo: 1,
      actionIndex: 1,
      actorParticipantId: "p3",
      action: "HIT",
    });

    expect(queue).toEqual([
      { roundNo: 1, actionIndex: 1, actorParticipantId: "p2", action: "STAND" },
      { roundNo: 1, actionIndex: 2, actorParticipantId: "p3", action: "STAND" },
      { roundNo: 2, actionIndex: 1, actorParticipantId: "p3", action: "STAND" },
    ]);

    let sameRoundQueue: readonly QueuedBlackjackAction[] = [];
    for (let i = MAX_QUEUED_BLACKJACK_ACTIONS + 3; i >= 0; i -= 1) {
      sameRoundQueue = enqueuePendingBlackjackAction(sameRoundQueue, {
        roundNo: 1,
        actionIndex: i,
        actorParticipantId: "p2",
        action: "HIT",
      });
    }
    expect(sameRoundQueue).toHaveLength(MAX_QUEUED_BLACKJACK_ACTIONS);
    expect(sameRoundQueue[0]?.actionIndex).toBe(0);
    expect(sameRoundQueue[MAX_QUEUED_BLACKJACK_ACTIONS - 1]?.actionIndex).toBe(
      MAX_QUEUED_BLACKJACK_ACTIONS - 1,
    );

    let multiRoundQueue: readonly QueuedBlackjackAction[] = [];
    for (let i = 0; i < 20; i += 1) {
      multiRoundQueue = enqueuePendingBlackjackAction(multiRoundQueue, {
        roundNo: 1,
        actionIndex: i,
        actorParticipantId: "p2",
        action: "HIT",
      });
    }
    for (let i = 0; i < 20; i += 1) {
      multiRoundQueue = enqueuePendingBlackjackAction(multiRoundQueue, {
        roundNo: 2,
        actionIndex: i,
        actorParticipantId: "p2",
        action: "HIT",
      });
    }
    expect(multiRoundQueue).toHaveLength(MAX_QUEUED_BLACKJACK_ACTIONS);
    expect(multiRoundQueue.filter((item) => item.roundNo === 2)).toHaveLength(20);
    const remainingRound1 = multiRoundQueue.filter((item) => item.roundNo === 1);
    expect(remainingRound1).toHaveLength(12);
    expect(remainingRound1[0]?.actionIndex).toBe(0);
    expect(remainingRound1[11]?.actionIndex).toBe(11);
  });

  it("prunePendingBlackjackActions は精算済みroundNo以下のキューを削除する", () => {
    const queue: readonly QueuedBlackjackAction[] = [
      { roundNo: 1, actionIndex: 0, actorParticipantId: "p2", action: "HIT" },
      { roundNo: 2, actionIndex: 0, actorParticipantId: "p2", action: "STAND" },
      { roundNo: 3, actionIndex: 0, actorParticipantId: "p3", action: "STAND" },
    ];
    expect(prunePendingBlackjackActions(queue, 2)).toEqual([
      { roundNo: 3, actionIndex: 0, actorParticipantId: "p3", action: "STAND" },
    ]);
  });

  it("順不同到着したactionIndex=1と2をactionIndex=0適用後に連続ドレインして精算まで進める", () => {
    const round = createTrackedBj(1);
    let queue: readonly QueuedBlackjackAction[] = [];

    const prematureP2Stand = applyOnlineBlackjackActionEvent(round, "STAND", {
      roundNo: 1,
      actionIndex: 1,
      actorParticipantId: "p2",
    });
    expect(prematureP2Stand).toEqual({ accepted: false, reason: "ACTION_MISMATCH" });
    if (prematureP2Stand.accepted) return;
    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: round,
        snapshotRoundCount: 0,
        pendingStart: null,
        attempt: { roundNo: 1, actionIndex: 1, actorParticipantId: "p2" },
        rejectReason: prematureP2Stand.reason,
      }),
    ).toBe(true);
    queue = enqueuePendingBlackjackAction(queue, {
      roundNo: 1,
      actionIndex: 1,
      actorParticipantId: "p2",
      action: "STAND",
    });

    const prematureP3Stand = applyOnlineBlackjackActionEvent(round, "STAND", {
      roundNo: 1,
      actionIndex: 2,
      actorParticipantId: "p3",
    });
    expect(prematureP3Stand).toEqual({ accepted: false, reason: "TURN_MISMATCH" });
    if (prematureP3Stand.accepted) return;
    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: round,
        snapshotRoundCount: 0,
        pendingStart: null,
        attempt: { roundNo: 1, actionIndex: 2, actorParticipantId: "p3" },
        rejectReason: prematureP3Stand.reason,
      }),
    ).toBe(true);
    queue = enqueuePendingBlackjackAction(queue, {
      roundNo: 1,
      actionIndex: 2,
      actorParticipantId: "p3",
      action: "STAND",
    });

    const spectatorAttempt = applyOnlineBlackjackActionEvent(round, "HIT", {
      roundNo: 1,
      actionIndex: 1,
      actorParticipantId: "spectator",
    });
    expect(spectatorAttempt).toEqual({ accepted: false, reason: "TURN_MISMATCH" });
    if (spectatorAttempt.accepted) return;
    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: round,
        snapshotRoundCount: 0,
        pendingStart: null,
        attempt: { roundNo: 1, actionIndex: 1, actorParticipantId: "spectator" },
        rejectReason: spectatorAttempt.reason,
      }),
    ).toBe(false);

    const first = applyOnlineBlackjackActionEvent(round, "HIT", {
      roundNo: 1,
      actionIndex: 0,
      actorParticipantId: "p2",
    });
    expect(first.accepted).toBe(true);
    if (!first.accepted) return;

    const drained = drainPendingBlackjackActions(first.trackedRound, queue);
    expect(drained.appliedActions).toHaveLength(2);
    expect(drained.remainingQueue).toEqual([]);
    expect(drained.trackedRound?.round.gameType).toBe("blackjack");
    if (drained.trackedRound?.round.gameType !== "blackjack") return;
    expect(drained.trackedRound.round.state.phase).toBe("SETTLED");
    expect(drained.trackedRound.round.state.actionCount).toBe(3);
  });

  it("BLACKJACK_ROUND_STARTED遅延中に届いたactionIndex=0をバッファし、ラウンド開始後にドレインする", () => {
    const pendingStart = {
      type: "BLACKJACK_ROUND_STARTED" as const,
      roundNo: 2,
      cycleNo: 1,
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
      deck: TWO_CHILD_DECK,
    };
    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: null,
        snapshotRoundCount: 1,
        pendingStart,
        attempt: { roundNo: 2, actionIndex: 0, actorParticipantId: "p2" },
        rejectReason: "NO_ACTIVE_BLACKJACK",
      }),
    ).toBe(true);

    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: null,
        snapshotRoundCount: 1,
        pendingStart: null,
        attempt: { roundNo: 1, actionIndex: 0, actorParticipantId: "p2" },
        rejectReason: "NO_ACTIVE_BLACKJACK",
      }),
    ).toBe(false);

    const queue: readonly QueuedBlackjackAction[] = [
      { roundNo: 2, actionIndex: 0, actorParticipantId: "p2", action: "STAND" },
      { roundNo: 2, actionIndex: 1, actorParticipantId: "p3", action: "STAND" },
      { roundNo: 3, actionIndex: 0, actorParticipantId: "p2", action: "HIT" },
    ];
    const round2 = createTrackedBj(2);
    const drained = drainPendingBlackjackActions(round2, queue);
    expect(drained.appliedActions).toHaveLength(2);
    expect(drained.remainingQueue).toEqual([
      { roundNo: 3, actionIndex: 0, actorParticipantId: "p2", action: "HIT" },
    ]);
    expect(drained.trackedRound?.round.state.phase).toBe("SETTLED");

    const chinchiro: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: createChinchiroRound({ parentId: "p1", childIds: ["p2"], baseBet: 100 }),
      },
    };
    expect(drainPendingBlackjackActions(chinchiro, queue)).toEqual({
      trackedRound: chinchiro,
      appliedActions: [],
      remainingQueue: queue,
    });
  });

  it("現行局が再配札済み(dealVersion=2)でも未来局(roundNo+1, dealVersion=1)の操作を配札version比較より前に保留する", () => {
    const round1V2: TrackedActiveRound = {
      ...createTrackedBj(1),
      dealVersion: 2,
    };

    const futureAttempt = {
      roundNo: 2,
      actionIndex: 0,
      actorParticipantId: "p2",
      dealVersion: 1,
    };
    const rejected = applyOnlineBlackjackActionEvent(round1V2, "STAND", futureAttempt);
    expect(rejected).toEqual({ accepted: false, reason: "ROUND_MISMATCH" });

    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: round1V2,
        snapshotRoundCount: 0,
        pendingStart: null,
        attempt: futureAttempt,
        rejectReason: "ROUND_MISMATCH",
      }),
    ).toBe(true);

    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: round1V2,
        snapshotRoundCount: 0,
        pendingStart: null,
        attempt: futureAttempt,
        rejectReason: "DEAL_VERSION_MISMATCH",
      }),
    ).toBe(true);

    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: round1V2,
        snapshotRoundCount: 0,
        pendingStart: null,
        attempt: {
          roundNo: 1,
          actionIndex: 0,
          actorParticipantId: "p2",
          dealVersion: 1,
        },
        rejectReason: "DEAL_VERSION_MISMATCH",
      }),
    ).toBe(false);
  });
});
