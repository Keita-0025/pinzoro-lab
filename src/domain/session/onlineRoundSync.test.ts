import { describe, expect, it } from "vitest";
import type { PlayingCard } from "@/domain/games/blackjack/cards";
import { resolveSubmittedRollAttempt } from "@/domain/games/chinchiro/onlineRollSync";
import { applyVerifiedRollToRound } from "@/domain/games/chinchiro/roundState";
import {
  applyOnlineBlackjackActionEvent,
  canActorSubmitBlackjackAction,
  isValidOnlineLineupForParticipants,
  type OnlineActiveRoundLineup,
  resolveOnlineBlackjackRoundFromEvent,
  resolveOnlineChinchiroRoundFromEvent,
  resolveOnlineChinchiroRoundFromSnapshot,
  resolveSubmittedBlackjackAttempt,
} from "@/domain/session/onlineRoundSync";
import type { RoomMemberChipSnapshot } from "@/domain/session/participation";

const SAMPLE_DECK: readonly PlayingCard[] = [
  { suit: "spades", rank: 9 },
  { suit: "hearts", rank: 8 },
  { suit: "diamonds", rank: 10 },
  { suit: "clubs", rank: 7 },
  { suit: "spades", rank: 6 },
  { suit: "hearts", rank: 9 },
  { suit: "diamonds", rank: 5 },
  { suit: "clubs", rank: 4 },
  { suit: "spades", rank: 3 },
  { suit: "hearts", rank: 2 },
];

describe("onlineRoundSync", () => {
  it("確定ラインナップの妥当性を検証し、重複・不在・親の混入・子0名を拒否する", () => {
    const members: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 1000 },
      { id: "p3", seatOrder: 2, currentChips: 0 },
    ];

    expect(isValidOnlineLineupForParticipants({ parentId: "p1", childIds: ["p2"] }, members)).toBe(
      true,
    );
    expect(isValidOnlineLineupForParticipants({ parentId: "p1", childIds: [] }, members)).toBe(
      false,
    );
    expect(isValidOnlineLineupForParticipants({ parentId: "p1", childIds: ["p1"] }, members)).toBe(
      false,
    );
    expect(
      isValidOnlineLineupForParticipants({ parentId: "p1", childIds: ["p2", "p2"] }, members),
    ).toBe(false);
    expect(
      isValidOnlineLineupForParticipants({ parentId: "missing", childIds: ["p2"] }, members),
    ).toBe(false);
    expect(
      isValidOnlineLineupForParticipants({ parentId: "p1", childIds: ["missing"] }, members),
    ).toBe(false);
  });

  it("局中リバイ後に再読込してもpersistedLineupの確定メンバーをそのまま復元し、途中合流させない", () => {
    const persistedLineup: OnlineActiveRoundLineup = {
      roundNo: 2,
      cycleNo: 1,
      gameType: "chinchiro",
      parentId: "p2",
      childIds: ["p1"],
      baseBet: 100,
    };
    const participantsAfterMidRoundRebuy: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 800 },
      { id: "p2", seatOrder: 1, currentChips: 1200 },
      { id: "p3", seatOrder: 2, currentChips: 1000 },
    ];

    const restored = resolveOnlineChinchiroRoundFromSnapshot({
      sessionStatus: "playing",
      gameType: "chinchiro",
      roundCount: 1,
      baseBet: 100,
      maxRolls: 3,
      participants: participantsAfterMidRoundRebuy,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      persistedLineup,
    });

    expect(restored).not.toBeNull();
    expect(restored?.roundNo).toBe(2);
    expect(restored?.cycleNo).toBe(1);
    expect(restored?.round.state.parentId).toBe("p2");
    expect(restored?.round.state.childIds).toEqual(["p1"]);
  });

  it("ホストが明示停止したpersistedLineup=nullでは再読込時に自動開始しない", () => {
    const members: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 1000 },
    ];

    expect(
      resolveOnlineChinchiroRoundFromSnapshot({
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 1,
        baseBet: 100,
        maxRolls: 3,
        participants: members,
        lastRound: { parentParticipantId: "p1", cycleNo: 1 },
        persistedLineup: null,
      }),
    ).toBeNull();
  });

  it("旧セッション(persistedLineup=undefined)では2名未満や固定ベット不足で自動開始をブロックし、親スキップと周数を引き継ぐ", () => {
    expect(
      resolveOnlineChinchiroRoundFromSnapshot({
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 1,
        baseBet: 100,
        maxRolls: 3,
        participants: [
          { id: "p1", seatOrder: 0, currentChips: 1000 },
          { id: "p2", seatOrder: 1, currentChips: 0 },
        ],
        lastRound: { parentParticipantId: "p1", cycleNo: 1 },
        persistedLineup: undefined,
      }),
    ).toBeNull();

    expect(
      resolveOnlineChinchiroRoundFromSnapshot({
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 1,
        baseBet: 200,
        maxRolls: 3,
        participants: [
          { id: "p1", seatOrder: 0, currentChips: 1000 },
          { id: "p2", seatOrder: 1, currentChips: 150 },
        ],
        lastRound: { parentParticipantId: "p2", cycleNo: 1 },
        persistedLineup: undefined,
      }),
    ).toBeNull();

    const skippedAndWrapped = resolveOnlineChinchiroRoundFromSnapshot({
      sessionStatus: "playing",
      gameType: "chinchiro",
      roundCount: 2,
      baseBet: 100,
      maxRolls: 3,
      participants: [
        { id: "p1", seatOrder: 0, currentChips: 0 },
        { id: "p2", seatOrder: 1, currentChips: 900 },
        { id: "p3", seatOrder: 2, currentChips: 1100 },
      ],
      lastRound: { parentParticipantId: "p3", cycleNo: 1 },
      persistedLineup: undefined,
    });

    expect(skippedAndWrapped?.roundNo).toBe(3);
    expect(skippedAndWrapped?.cycleNo).toBe(2);
    expect(skippedAndWrapped?.round.state.parentId).toBe("p2");
    expect(skippedAndWrapped?.round.state.childIds).toEqual(["p3"]);
  });

  it("遅延到着したBLACKJACK_ROUND_STARTEDやNEXT_ROUND_STARTEDでも局中リバイ前の確定メンバーを適用する", () => {
    const participantsAfterRebuy: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 1000 },
      { id: "p3", seatOrder: 2, currentChips: 1000 },
    ];

    const bj = resolveOnlineBlackjackRoundFromEvent({
      sessionStatus: "playing",
      gameType: "blackjack",
      roundCount: 1,
      participants: participantsAfterRebuy,
      baseBet: 100,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      persistedLineup: null,
      event: {
        roundNo: 2,
        cycleNo: 1,
        deck: SAMPLE_DECK,
        parentId: "p2",
        childIds: ["p1"],
        baseBet: 100,
      },
    });
    expect(bj?.roundNo).toBe(2);
    expect(bj?.cycleNo).toBe(1);
    expect(bj?.round.state.parentId).toBe("p2");
    expect(bj?.round.state.childIds).toEqual(["p1"]);

    const chinchiro = resolveOnlineChinchiroRoundFromEvent({
      sessionStatus: "playing",
      gameType: "chinchiro",
      roundCount: 1,
      baseBet: 100,
      maxRolls: 3,
      participants: participantsAfterRebuy,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      persistedLineup: null,
      event: {
        roundNo: 2,
        cycleNo: 2,
        parentId: "p2",
        childIds: ["p1"],
        baseBet: 150,
      },
    });
    expect(chinchiro?.roundNo).toBe(2);
    expect(chinchiro?.cycleNo).toBe(2);
    expect(chinchiro?.round.state.parentId).toBe("p2");
    expect(chinchiro?.round.state.childIds).toEqual(["p1"]);
    expect(chinchiro?.round.state.baseBet).toBe(150);
  });

  it("観戦者・親・手番外の子・重複actionIndex・古いroundNoによる操作をチンチロとBJの両方で拒否する", () => {
    const members: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 1000 },
      { id: "p3", seatOrder: 2, currentChips: 1000 },
      { id: "spectator", seatOrder: 3, currentChips: 0 },
    ];

    const chinchiro = resolveOnlineChinchiroRoundFromSnapshot({
      sessionStatus: "playing",
      gameType: "chinchiro",
      roundCount: 0,
      baseBet: 100,
      maxRolls: 3,
      participants: members,
      lastRound: null,
      persistedLineup: {
        roundNo: 1,
        cycleNo: 1,
        gameType: "chinchiro",
        parentId: "p1",
        childIds: ["p2", "p3"],
        baseBet: 100,
      },
    });
    expect(chinchiro).not.toBeNull();
    if (chinchiro?.round.gameType !== "chinchiro") return;

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "spectator",
        trackedRound: chinchiro,
      }),
    ).toBeNull();
    expect(
      applyVerifiedRollToRound(
        chinchiro.round.state,
        [1, 1, 1],
        { actorParticipantId: "spectator", roundNo: 1, rollIndex: 0 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    const bj = resolveOnlineBlackjackRoundFromEvent({
      sessionStatus: "playing",
      gameType: "blackjack",
      roundCount: 1,
      participants: members,
      baseBet: 100,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      persistedLineup: null,
      event: {
        roundNo: 2,
        cycleNo: 1,
        deck: SAMPLE_DECK,
        parentId: "p1",
        childIds: ["p2", "p3"],
        baseBet: 100,
      },
    });
    expect(bj).not.toBeNull();
    if (!bj) return;

    expect(
      resolveSubmittedBlackjackAttempt({ selfParticipantId: "spectator", trackedRound: bj }),
    ).toBeNull();
    expect(
      resolveSubmittedBlackjackAttempt({ selfParticipantId: "p1", trackedRound: bj }),
    ).toBeNull();
    expect(
      resolveSubmittedBlackjackAttempt({ selfParticipantId: "p3", trackedRound: bj }),
    ).toBeNull();
    expect(
      canActorSubmitBlackjackAction({ actorParticipantId: "spectator", trackedRound: bj }),
    ).toBe(false);
    expect(canActorSubmitBlackjackAction({ actorParticipantId: "p2", trackedRound: bj })).toBe(
      true,
    );

    const attempt = resolveSubmittedBlackjackAttempt({ selfParticipantId: "p2", trackedRound: bj });
    expect(attempt).toEqual({ roundNo: 2, actorParticipantId: "p2", actionIndex: 0 });

    expect(
      applyOnlineBlackjackActionEvent(bj, "HIT", {
        actorParticipantId: "spectator",
        roundNo: 2,
        actionIndex: 0,
      }),
    ).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    expect(
      applyOnlineBlackjackActionEvent(bj, "HIT", {
        actorParticipantId: "p2",
        roundNo: 1,
        actionIndex: 0,
      }),
    ).toEqual({ accepted: false, reason: "ROUND_MISMATCH" });

    const first = applyOnlineBlackjackActionEvent(bj, "STAND", {
      actorParticipantId: "p2",
      roundNo: 2,
      actionIndex: 0,
    });
    expect(first.accepted).toBe(true);
    if (!first.accepted) return;
    expect(first.trackedRound.cycleNo).toBe(1);

    expect(
      applyOnlineBlackjackActionEvent(first.trackedRound, "STAND", {
        actorParticipantId: "p2",
        roundNo: 2,
        actionIndex: 0,
      }),
    ).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    expect(
      applyOnlineBlackjackActionEvent(first.trackedRound, "STAND", {
        actorParticipantId: "p3",
        roundNo: 2,
        actionIndex: 0,
      }),
    ).toEqual({ accepted: false, reason: "ACTION_MISMATCH" });
  });
});
