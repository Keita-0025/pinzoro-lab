import { describe, expect, it } from "vitest";
import type { PlayingCard } from "@/domain/games/blackjack/cards";
import {
  resolveOnlineBlackjackRoundFromEvent,
  resolveOnlineChinchiroRoundFromSnapshot,
  resolveOnlinePlanCycleNo,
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

describe("onlineRoundSync shortage spectate", () => {
  it("resolveOnlinePlanCycleNo は ready および continuationLineup ありの fixed_bet_shortage から cycleNo を返し、それ以外は fallback を返す", () => {
    expect(
      resolveOnlinePlanCycleNo(
        {
          status: "ready",
          lineup: { parentId: "p1", childIds: ["p2"], cycleNo: 3 },
          eligibleParticipantIds: ["p1", "p2"],
          spectatingParticipantIds: [],
        },
        1,
      ),
    ).toBe(3);

    expect(
      resolveOnlinePlanCycleNo(
        {
          status: "blocked",
          reason: "fixed_bet_shortage",
          continuationLineup: { parentId: "p2", childIds: ["p3"], cycleNo: 4 },
          shortageParticipantIds: ["p1"],
          requiredBet: 100,
          eligibleParticipantIds: ["p2", "p3"],
          spectatingParticipantIds: [],
        },
        1,
      ),
    ).toBe(4);

    expect(
      resolveOnlinePlanCycleNo(
        {
          status: "blocked",
          reason: "fixed_bet_shortage",
          continuationLineup: null,
          shortageParticipantIds: ["p1"],
          requiredBet: 100,
          eligibleParticipantIds: ["p2"],
          spectatingParticipantIds: [],
        },
        2,
      ),
    ).toBe(2);

    expect(
      resolveOnlinePlanCycleNo(
        {
          status: "blocked",
          reason: "insufficient_players",
          eligibleParticipantIds: ["p1"],
          spectatingParticipantIds: ["p2"],
        },
        5,
      ),
    ).toBe(5);

    expect(resolveOnlinePlanCycleNo(null, 6)).toBe(6);
  });

  it("resolveOnlineChinchiroRoundFromSnapshot とイベントフォールバックで acknowledgedShortageSpectatorIds の不足メンバーを観戦除外して残りメンバーで編成する", () => {
    const members: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 50 },
      { id: "p2", seatOrder: 1, currentChips: 500 },
      { id: "p3", seatOrder: 2, currentChips: 600 },
      { id: "p4", seatOrder: 3, currentChips: 700 },
    ];

    expect(
      resolveOnlineChinchiroRoundFromSnapshot({
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 2,
        baseBet: 100,
        maxRolls: 3,
        participants: members,
        lastRound: { parentParticipantId: "p4", cycleNo: 1 },
        persistedLineup: undefined,
      }),
    ).toBeNull();

    const continued = resolveOnlineChinchiroRoundFromSnapshot({
      sessionStatus: "playing",
      gameType: "chinchiro",
      roundCount: 2,
      baseBet: 100,
      maxRolls: 3,
      participants: members,
      lastRound: { parentParticipantId: "p4", cycleNo: 1 },
      persistedLineup: undefined,
      acknowledgedShortageSpectatorIds: ["p1"],
    });

    expect(continued?.roundNo).toBe(3);
    expect(continued?.cycleNo).toBe(2);
    expect(continued?.round.state.parentId).toBe("p2");
    expect(continued?.round.state.childIds).toEqual(["p3", "p4"]);

    const fromEvent = resolveOnlineBlackjackRoundFromEvent({
      sessionStatus: "playing",
      gameType: "blackjack",
      roundCount: 2,
      baseBet: 100,
      participants: members,
      lastRound: { parentParticipantId: "p4", cycleNo: 1 },
      persistedLineup: undefined,
      acknowledgedShortageSpectatorIds: ["p1"],
      event: {
        roundNo: 3,
        cycleNo: 2,
        deck: SAMPLE_DECK,
      },
    });

    expect(fromEvent?.roundNo).toBe(3);
    expect(fromEvent?.cycleNo).toBe(2);
    expect(fromEvent?.round.state.parentId).toBe("p2");
    expect(fromEvent?.round.state.childIds).toEqual(["p3", "p4"]);
  });
});
