import { describe, expect, it } from "vitest";
import { createStandardDeck, type PlayingCard } from "@/domain/games/blackjack/cards";
import { applyBlackjackAction, createBlackjackRound } from "@/domain/games/blackjack/roundState";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import {
  drainPendingBlackjackActions,
  enqueuePendingBlackjackAction,
  prunePendingBlackjackActions,
  shouldBufferPendingBlackjackAction,
} from "@/domain/session/onlineBlackjackQueue";
import {
  applyOnlineRoundStartEvent,
  type PendingOnlineRoundStart,
  reconcilePendingStartOnSnapshot,
} from "@/domain/session/onlineRoundStartEvent";
import {
  applyOnlineBlackjackActionEvent,
  reconcileTrackedRoundWithSnapshot,
} from "@/domain/session/onlineRoundSync";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const P3 = "33333333-3333-4333-8333-333333333333";

const NON_BJ_DECK: readonly PlayingCard[] = [
  { suit: "spades", rank: 5 },
  { suit: "hearts", rank: 6 },
  { suit: "clubs", rank: 7 },
  { suit: "diamonds", rank: 8 },
  { suit: "spades", rank: 9 },
  { suit: "hearts", rank: 10 },
  { suit: "clubs", rank: 2 },
  { suit: "diamonds", rank: 3 },
];

const THREE_PARTICIPANTS = [
  { id: P1, seatOrder: 0, currentChips: 1000 },
  { id: P2, seatOrder: 1, currentChips: 1000 },
  { id: P3, seatOrder: 2, currentChips: 1000 },
] as const;

describe("onlineRoundStartEvent concurrency regressions", () => {
  it("精算済みチンチロ/BJ局へDB反映前に同一roundNoの開始イベントが重複到着しても未プレイ状態へ巻き戻さない", () => {
    const settledChinchiro: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(
          createChinchiroRound({ parentId: P2, childIds: [P1, P3], baseBet: 100 }),
          [1, 1, 1],
        ),
      },
    };
    const chinchiroEvent: PendingOnlineRoundStart = {
      type: "NEXT_ROUND_STARTED",
      roundNo: 2,
      cycleNo: 1,
      parentId: P2,
      childIds: [P1, P3],
      baseBet: 100,
    };
    const chinchiroSnapshot = {
      sessionStatus: "playing" as const,
      gameType: "chinchiro" as const,
      roundCount: 1,
      baseBet: 100,
      maxRolls: 3,
      participants: THREE_PARTICIPANTS,
      lastRound: { parentParticipantId: P1, cycleNo: 1 },
      persistedLineup: {
        roundNo: 2,
        cycleNo: 1,
        gameType: "chinchiro" as const,
        parentId: P2,
        childIds: [P1, P3],
        baseBet: 100,
      },
    };

    expect(
      applyOnlineRoundStartEvent({
        currentTracked: settledChinchiro,
        snapshot: chinchiroSnapshot,
        event: chinchiroEvent,
      }),
    ).toEqual({ action: "ignore" });
    expect(
      reconcilePendingStartOnSnapshot(settledChinchiro, chinchiroSnapshot, chinchiroEvent),
    ).toEqual({
      trackedRound: settledChinchiro,
      nextPending: null,
    });

    const bjInitial = createBlackjackRound({
      parentId: P2,
      childIds: [P1],
      baseBet: 100,
      deck: NON_BJ_DECK,
    });
    const settledBj: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      round: {
        gameType: "blackjack",
        state: applyBlackjackAction(bjInitial, "STAND"),
      },
    };
    const bjEvent: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 2,
      cycleNo: 1,
      parentId: P2,
      childIds: [P1],
      baseBet: 100,
      deck: NON_BJ_DECK,
    };
    const bjSnapshot = {
      sessionStatus: "playing" as const,
      gameType: "blackjack" as const,
      roundCount: 1,
      baseBet: 100,
      maxRolls: 3,
      participants: THREE_PARTICIPANTS.slice(0, 2),
      lastRound: { parentParticipantId: P1, cycleNo: 1 },
      persistedLineup: {
        roundNo: 2,
        cycleNo: 1,
        gameType: "blackjack" as const,
        parentId: P2,
        childIds: [P1],
        baseBet: 100,
      },
    };

    expect(
      applyOnlineRoundStartEvent({
        currentTracked: settledBj,
        snapshot: bjSnapshot,
        event: bjEvent,
      }),
    ).toEqual({ action: "ignore" });
    expect(reconcilePendingStartOnSnapshot(settledBj, bjSnapshot, bjEvent)).toEqual({
      trackedRound: settledBj,
      nextPending: null,
    });
  });

  it("複数開始イベントが順不同でdeferされても古いroundNoで新しいpendingを上書きしない", () => {
    const deck4 = createStandardDeck();
    const deck3 = [...createStandardDeck()].reverse();
    const round4Event: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 4,
      cycleNo: 2,
      parentId: P1,
      childIds: [P2, P3],
      baseBet: 100,
      deck: deck4,
    };
    const round3Event: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 3,
      cycleNo: 1,
      parentId: P3,
      childIds: [P1, P2],
      baseBet: 100,
      deck: deck3,
    };
    const laggedSnapshot = {
      sessionStatus: "playing" as const,
      gameType: "blackjack" as const,
      roundCount: 1,
      baseBet: 100,
      maxRolls: 3,
      participants: THREE_PARTICIPANTS,
      lastRound: { parentParticipantId: P1, cycleNo: 1 },
      persistedLineup: null,
    };

    const first = applyOnlineRoundStartEvent({
      currentTracked: null,
      snapshot: laggedSnapshot,
      event: round4Event,
      currentPending: null,
    });
    expect(first).toEqual({ action: "defer", pending: round4Event, clearTracked: false });

    const second = applyOnlineRoundStartEvent({
      currentTracked: null,
      snapshot: laggedSnapshot,
      event: round3Event,
      currentPending: round4Event,
    });
    expect(second).toEqual({ action: "ignore" });

    const oneRoundLagSnapshot = {
      ...laggedSnapshot,
      roundCount: 2,
      lastRound: { parentParticipantId: P2, cycleNo: 1 },
    };
    const oneRoundLagLateRound3 = applyOnlineRoundStartEvent({
      currentTracked: null,
      snapshot: oneRoundLagSnapshot,
      event: round3Event,
      currentPending: round4Event,
    });
    expect(oneRoundLagLateRound3).toEqual({ action: "ignore" });

    const caughtUpSnapshot = {
      ...laggedSnapshot,
      roundCount: 3,
      lastRound: { parentParticipantId: P3, cycleNo: 1 },
      persistedLineup: {
        roundNo: 4,
        cycleNo: 2,
        gameType: "blackjack" as const,
        parentId: P1,
        childIds: [P2, P3],
        baseBet: 100,
      },
    };
    const reconciled = reconcilePendingStartOnSnapshot(null, caughtUpSnapshot, round4Event);
    expect(reconciled.nextPending).toBeNull();
    expect(reconciled.trackedRound?.roundNo).toBe(4);
    expect(reconciled.trackedRound?.round.state.parentId).toBe(P1);
  });

  it("参加者未同期のスナップショットへ届いた正当なBJ開始イベントは破棄せずdeferして再取得後に復元し、不正デッキは破棄する", () => {
    const deck = createStandardDeck();
    const validEvent: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 1,
      cycleNo: 1,
      parentId: P1,
      childIds: [P2, P3],
      baseBet: 100,
      deck,
    };
    const staleParticipantsSnapshot = {
      sessionStatus: "playing" as const,
      gameType: "blackjack" as const,
      roundCount: 0,
      baseBet: 100,
      maxRolls: 3,
      participants: THREE_PARTICIPANTS.slice(0, 2),
      lastRound: null,
      persistedLineup: undefined,
    };

    const deferred = applyOnlineRoundStartEvent({
      currentTracked: null,
      snapshot: staleParticipantsSnapshot,
      event: validEvent,
      currentPending: null,
    });
    expect(deferred).toEqual({ action: "defer", pending: validEvent, clearTracked: false });

    const refreshedSnapshot = {
      ...staleParticipantsSnapshot,
      participants: THREE_PARTICIPANTS,
      persistedLineup: {
        roundNo: 1,
        cycleNo: 1,
        gameType: "blackjack" as const,
        parentId: P1,
        childIds: [P2, P3],
        baseBet: 100,
      },
    };
    const recovered = reconcilePendingStartOnSnapshot(null, refreshedSnapshot, validEvent);
    expect(recovered.nextPending).toBeNull();
    expect(recovered.trackedRound?.roundNo).toBe(1);
    expect(recovered.trackedRound?.round.state.childIds).toEqual([P2, P3]);

    const shortDeckEvent: PendingOnlineRoundStart = {
      ...validEvent,
      deck: NON_BJ_DECK.slice(0, 4),
    };
    expect(
      applyOnlineRoundStartEvent({
        currentTracked: null,
        snapshot: staleParticipantsSnapshot,
        event: shortDeckEvent,
        currentPending: null,
      }),
    ).toEqual({ action: "ignore" });

    const legacyShortDeckEvent: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 1,
      cycleNo: 1,
      deck: NON_BJ_DECK.slice(0, 4),
    };
    expect(
      applyOnlineRoundStartEvent({
        currentTracked: null,
        snapshot: refreshedSnapshot,
        event: legacyShortDeckEvent,
        currentPending: null,
      }),
    ).toEqual({ action: "ignore" });

    const legacyTinyDeckEvent: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 1,
      cycleNo: 1,
      deck: NON_BJ_DECK.slice(0, 2),
    };
    expect(
      applyOnlineRoundStartEvent({
        currentTracked: null,
        snapshot: staleParticipantsSnapshot,
        event: legacyTinyDeckEvent,
        currentPending: null,
      }),
    ).toEqual({ action: "ignore" });
  });

  it("参加者未同期のrefreshが2回続いてもpendingを保持し、同期完了で復元・不正デッキや進行済みroundCountでは破棄する", () => {
    const deck = createStandardDeck();
    const validEvent: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 1,
      cycleNo: 1,
      parentId: P1,
      childIds: [P2, P3],
      baseBet: 100,
      deck,
    };
    const firstStaleRefresh = {
      sessionStatus: "playing" as const,
      gameType: "blackjack" as const,
      roundCount: 0,
      baseBet: 100,
      maxRolls: 3,
      participants: THREE_PARTICIPANTS.slice(0, 2),
      lastRound: null,
      persistedLineup: {
        roundNo: 1,
        cycleNo: 1,
        gameType: "blackjack" as const,
        parentId: P1,
        childIds: [P2, P3],
        baseBet: 100,
      },
    };

    const afterFirstRefresh = reconcilePendingStartOnSnapshot(null, firstStaleRefresh, validEvent);
    expect(afterFirstRefresh).toEqual({
      trackedRound: null,
      nextPending: validEvent,
    });

    const secondSyncedRefresh = {
      ...firstStaleRefresh,
      participants: THREE_PARTICIPANTS,
    };
    const afterSecondRefresh = reconcilePendingStartOnSnapshot(
      null,
      secondSyncedRefresh,
      afterFirstRefresh.nextPending,
    );
    expect(afterSecondRefresh.nextPending).toBeNull();
    expect(afterSecondRefresh.trackedRound?.roundNo).toBe(1);
    expect(afterSecondRefresh.trackedRound?.round.gameType).toBe("blackjack");
    expect(afterSecondRefresh.trackedRound?.round.state.childIds).toEqual([P2, P3]);

    const shortDeckPending: PendingOnlineRoundStart = {
      ...validEvent,
      deck: NON_BJ_DECK.slice(0, 4),
    };
    expect(reconcilePendingStartOnSnapshot(null, firstStaleRefresh, shortDeckPending)).toEqual({
      trackedRound: null,
      nextPending: null,
    });

    expect(
      reconcilePendingStartOnSnapshot(null, { ...firstStaleRefresh, roundCount: 1 }, validEvent),
    ).toEqual({
      trackedRound: null,
      nextPending: null,
    });

    expect(
      reconcilePendingStartOnSnapshot(
        null,
        { ...firstStaleRefresh, sessionStatus: "finished" },
        validEvent,
      ),
    ).toEqual({
      trackedRound: null,
      nextPending: null,
    });
  });

  it("ホスト再読込後の同一roundNo BJ再配札(dealVersion=2)はゲストの進行中局を新しい山札へ置き換え、旧dealVersion=1の開始・操作イベントを拒否する", () => {
    const deckV1 = NON_BJ_DECK;
    const deckV2: readonly PlayingCard[] = [
      { suit: "clubs", rank: 4 },
      { suit: "diamonds", rank: 5 },
      { suit: "spades", rank: 6 },
      { suit: "hearts", rank: 7 },
      { suit: "clubs", rank: 8 },
      { suit: "diamonds", rank: 9 },
      { suit: "spades", rank: 10 },
      { suit: "hearts", rank: 2 },
    ];
    const guestTrackedV1: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      dealVersion: 1,
      round: {
        gameType: "blackjack",
        state: createBlackjackRound({
          parentId: P1,
          childIds: [P2],
          baseBet: 100,
          deck: deckV1,
        }),
      },
    };
    const snapshotV2 = {
      sessionStatus: "playing" as const,
      gameType: "blackjack" as const,
      roundCount: 1,
      baseBet: 100,
      maxRolls: 3,
      participants: THREE_PARTICIPANTS.slice(0, 2),
      lastRound: { parentParticipantId: P2, cycleNo: 1 },
      persistedLineup: {
        roundNo: 2,
        cycleNo: 1,
        gameType: "blackjack" as const,
        parentId: P1,
        childIds: [P2],
        baseBet: 100,
        dealVersion: 2,
      },
    };
    const redealEventV2: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 2,
      cycleNo: 1,
      parentId: P1,
      childIds: [P2],
      baseBet: 100,
      dealVersion: 2,
      deck: deckV2,
    };

    const applied = applyOnlineRoundStartEvent({
      currentTracked: guestTrackedV1,
      snapshot: snapshotV2,
      event: redealEventV2,
    });
    expect(applied.action).toBe("apply");
    if (applied.action !== "apply") return;
    expect(applied.trackedRound.dealVersion).toBe(2);
    expect(applied.trackedRound.round.gameType).toBe("blackjack");
    if (applied.trackedRound.round.gameType === "blackjack") {
      expect(applied.trackedRound.round.state.childCards[P2]?.[0]).toEqual(deckV2[0]);
    }

    const lateStartV1: PendingOnlineRoundStart = {
      type: "BLACKJACK_ROUND_STARTED",
      roundNo: 2,
      cycleNo: 1,
      parentId: P1,
      childIds: [P2],
      baseBet: 100,
      dealVersion: 1,
      deck: deckV1,
    };
    expect(
      applyOnlineRoundStartEvent({
        currentTracked: applied.trackedRound,
        snapshot: snapshotV2,
        event: lateStartV1,
      }),
    ).toEqual({ action: "ignore" });

    expect(reconcileTrackedRoundWithSnapshot(guestTrackedV1, snapshotV2)).toBeNull();
    expect(
      reconcileTrackedRoundWithSnapshot(applied.trackedRound, {
        ...snapshotV2,
        persistedLineup: { ...snapshotV2.persistedLineup, dealVersion: 1 },
      }),
    ).toBe(applied.trackedRound);

    const staleAction = applyOnlineBlackjackActionEvent(applied.trackedRound, "STAND", {
      actorParticipantId: P2,
      roundNo: 2,
      actionIndex: 0,
      dealVersion: 1,
    });
    expect(staleAction).toEqual({ accepted: false, reason: "DEAL_VERSION_MISMATCH" });
    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: applied.trackedRound,
        snapshotRoundCount: 1,
        pendingStart: null,
        attempt: { actorParticipantId: P2, roundNo: 2, actionIndex: 0, dealVersion: 1 },
        rejectReason: "DEAL_VERSION_MISMATCH",
      }),
    ).toBe(false);

    const earlyV2Action = {
      roundNo: 2,
      actionIndex: 0,
      actorParticipantId: P2,
      action: "STAND" as const,
      dealVersion: 2,
    };
    expect(
      shouldBufferPendingBlackjackAction({
        trackedRound: guestTrackedV1,
        snapshotRoundCount: 1,
        pendingStart: null,
        attempt: earlyV2Action,
        rejectReason: "DEAL_VERSION_MISMATCH",
      }),
    ).toBe(true);

    const mixedQueue = enqueuePendingBlackjackAction(
      enqueuePendingBlackjackAction([], {
        roundNo: 2,
        actionIndex: 0,
        actorParticipantId: P2,
        action: "HIT",
        dealVersion: 1,
      }),
      earlyV2Action,
    );
    const pruned = prunePendingBlackjackActions(mixedQueue, 1, { roundNo: 2, dealVersion: 2 });
    expect(pruned).toEqual([earlyV2Action]);
    const drained = drainPendingBlackjackActions(applied.trackedRound, pruned);
    expect(drained.appliedActions).toEqual([earlyV2Action]);
    expect(drained.trackedRound?.dealVersion).toBe(2);
    expect(drained.trackedRound?.round.state.phase).toBe("SETTLED");
  });
});
