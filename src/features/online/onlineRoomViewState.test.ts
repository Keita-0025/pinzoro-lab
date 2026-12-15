import { describe, expect, it } from "vitest";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import { createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import { deriveRoomViewState } from "@/features/online/onlineRoomViewState";
import type { RoomSnapshot } from "@/infrastructure/db/sessionRepository";

function createSnapshot(overrides?: Partial<RoomSnapshot>): RoomSnapshot {
  return {
    session: {
      id: "session-1",
      mode: "online",
      status: "playing",
      inviteCode: "ABC123",
      hostUserId: "u1",
      createdAt: "2026-12-15T00:00:00Z",
      endedAt: null,
      settings: {
        gameType: "blackjack",
        initialChips: 1000,
        baseBet: 100,
        maxRolls: 3,
        allowVita: false,
        vitaTriggerRate: 0,
        chipTheme: "classic",
        activeRoundLineup: {
          roundNo: 2,
          cycleNo: 1,
          gameType: "blackjack",
          parentId: "p1",
          childIds: ["p2"],
          baseBet: 100,
        },
      },
    },
    participants: [
      {
        id: "p1",
        sessionId: "session-1",
        userId: "u1",
        displayName: "親",
        seatOrder: 0,
        initialChips: 1000,
        addedChips: 0,
        currentChips: 1000,
      },
      {
        id: "p2",
        sessionId: "session-1",
        userId: "u2",
        displayName: "子",
        seatOrder: 1,
        initialChips: 1000,
        addedChips: 0,
        currentChips: 1000,
      },
      {
        id: "p3",
        sessionId: "session-1",
        userId: "u3",
        displayName: "復帰者",
        seatOrder: 2,
        initialChips: 1000,
        addedChips: 50,
        currentChips: 50,
      },
    ],
    roundCount: 1,
    lastRound: { roundNo: 1, cycleNo: 1, parentParticipantId: "p1" },
    ...overrides,
  };
}

describe("deriveRoomViewState", () => {
  it("進行中の親を起点に次局BET不足を見積もり、次局親になるリバイ復帰者は不足扱いにしない", () => {
    const parentBSnapshot = createSnapshot({
      session: {
        ...createSnapshot().session,
        settings: {
          ...createSnapshot().session.settings,
          gameType: "chinchiro",
          activeRoundLineup: {
            roundNo: 2,
            cycleNo: 1,
            gameType: "chinchiro",
            parentId: "p2",
            childIds: ["p1"],
            baseBet: 100,
          },
        },
      },
      lastRound: { roundNo: 1, cycleNo: 1, parentParticipantId: "p1" },
    });
    const parentBTracked: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: createChinchiroRound({ parentId: "p2", childIds: ["p1"], baseBet: 100 }),
      },
    };

    const nextParentView = deriveRoomViewState(parentBSnapshot, parentBTracked, "u3");
    expect(nextParentView.selfTableStatus).toBe("pending_return");
    expect(nextParentView.selfNextRoundBetShortage).toBe(false);

    const parentASnapshot = createSnapshot({
      session: {
        ...createSnapshot().session,
        settings: {
          ...createSnapshot().session.settings,
          gameType: "chinchiro",
          activeRoundLineup: {
            roundNo: 2,
            cycleNo: 1,
            gameType: "chinchiro",
            parentId: "p1",
            childIds: ["p2"],
            baseBet: 100,
          },
        },
      },
      lastRound: { roundNo: 1, cycleNo: 1, parentParticipantId: "p3" },
    });
    const parentATracked: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: createChinchiroRound({ parentId: "p1", childIds: ["p2"], baseBet: 100 }),
      },
    };

    const shortChildView = deriveRoomViewState(parentASnapshot, parentATracked, "u3");
    expect(shortChildView.selfTableStatus).toBe("pending_return");
    expect(shortChildView.selfNextRoundBetShortage).toBe(true);

    const enoughSnapshot = createSnapshot({
      ...parentASnapshot,
      participants: parentASnapshot.participants.map((p) =>
        p.id === "p3" ? { ...p, addedChips: 100, currentChips: 100 } : p,
      ),
    });
    const enoughView = deriveRoomViewState(enoughSnapshot, parentATracked, "u3");
    expect(enoughView.selfTableStatus).toBe("pending_return");
    expect(enoughView.selfNextRoundBetShortage).toBe(false);
  });

  it("BJ局中の再読込でtrackedRound=nullでもpersisted activeRoundLineupから状態を表示し、isMyTurnはfalseを維持する", () => {
    const snap = createSnapshot();

    const returnerView = deriveRoomViewState(snap, null, "u3");
    expect(returnerView.activeLineup).toEqual({ parentId: "p1", childIds: ["p2"] });
    expect(returnerView.selfTableStatus).toBe("pending_return");
    expect(returnerView.selfNextRoundBetShortage).toBe(true);
    expect(returnerView.isMyTurn).toBe(false);

    const activeChildView = deriveRoomViewState(snap, null, "u2");
    expect(activeChildView.selfTableStatus).toBe("active");
    expect(activeChildView.isMyTurn).toBe(false);

    const zeroChipSnapshot = createSnapshot({
      participants: snap.participants.map((p) =>
        p.id === "p3" ? { ...p, addedChips: 0, currentChips: 0 } : p,
      ),
    });
    const spectatorView = deriveRoomViewState(zeroChipSnapshot, null, "u3");
    expect(spectatorView.selfTableStatus).toBe("spectating");
    expect(spectatorView.isMyTurn).toBe(false);

    const staleLineupSnapshot = createSnapshot({
      roundCount: 2,
    });
    const staleView = deriveRoomViewState(staleLineupSnapshot, null, "u3");
    expect(staleView.activeLineup).toBeNull();
    expect(staleView.selfTableStatus).toBe("bet_shortage");
    expect(staleView.selfNextRoundBetShortage).toBe(true);
  });
});
