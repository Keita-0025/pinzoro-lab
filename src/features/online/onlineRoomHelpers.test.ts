import { describe, expect, it } from "vitest";
import type { TrackedActiveRound } from "@/domain/games/chinchiro/onlineRollSync";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";
import {
  needsSettlementFlushBeforeSwitch,
  shouldPreserveActiveChinchiroRound,
} from "@/features/online/onlineRoomHelpers";
import type { RoomSnapshot } from "@/infrastructure/db/sessionRepository";

function makeSnap(overrides?: Partial<RoomSnapshot>): RoomSnapshot {
  return {
    session: {
      id: "s1",
      mode: "online",
      status: "playing",
      inviteCode: "ABC123",
      hostUserId: "u1",
      createdAt: "2026-12-15T00:00:00Z",
      endedAt: null,
      settings: {
        gameType: "chinchiro",
        initialChips: 1000,
        baseBet: 100,
        maxRolls: 3,
        allowVita: false,
        vitaTriggerRate: 0,
        chipTheme: "classic",
        activeRoundLineup: null,
        pendingSettlement: null,
      },
    },
    participants: [],
    roundCount: 0,
    lastRound: null,
    ...overrides,
  };
}

describe("onlineRoomHelpers", () => {
  it("shouldPreserveActiveChinchiroRound は同一lineupで進行済みチンチロ局のみ保護する", () => {
    const lineup = {
      roundNo: 1,
      cycleNo: 1,
      gameType: "chinchiro" as const,
      parentId: "p1",
      childIds: ["p2"],
      baseBet: 100,
    };
    const initial: TrackedActiveRound = {
      roundNo: 1,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: createChinchiroRound({ parentId: "p1", childIds: ["p2"], baseBet: 100 }),
      },
    };
    expect(shouldPreserveActiveChinchiroRound(initial, lineup)).toBe(false);

    const rolledOnce: TrackedActiveRound = {
      ...initial,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(
          createChinchiroRound({ parentId: "p1", childIds: ["p2"], baseBet: 100 }),
          [1, 2, 4],
        ),
      },
    };
    expect(shouldPreserveActiveChinchiroRound(rolledOnce, lineup)).toBe(true);

    const childTurn: TrackedActiveRound = {
      ...initial,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(
          createChinchiroRound({ parentId: "p1", childIds: ["p2"], baseBet: 100 }),
          [2, 2, 5],
        ),
      },
    };
    expect(shouldPreserveActiveChinchiroRound(childTurn, lineup)).toBe(true);
    expect(shouldPreserveActiveChinchiroRound(childTurn, { ...lineup, roundNo: 2 })).toBe(false);
    expect(shouldPreserveActiveChinchiroRound(childTurn, { ...lineup, childIds: ["p3"] })).toBe(
      false,
    );
  });

  it("needsSettlementFlushBeforeSwitch は未保存精算済み局とpendingSettlementを検知する", () => {
    const settledRound: TrackedActiveRound = {
      roundNo: 1,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(
          createChinchiroRound({ parentId: "p1", childIds: ["p2"], baseBet: 100 }),
          [1, 1, 1],
        ),
      },
    };

    expect(needsSettlementFlushBeforeSwitch(settledRound, makeSnap({ roundCount: 0 }))).toEqual({
      hasUnpersistedSettled: true,
      hasPendingSettlement: false,
    });
    expect(needsSettlementFlushBeforeSwitch(settledRound, makeSnap({ roundCount: 1 }))).toEqual({
      hasUnpersistedSettled: false,
      hasPendingSettlement: false,
    });

    const withPending = makeSnap({
      roundCount: 0,
      session: {
        ...makeSnap().session,
        settings: {
          ...makeSnap().session.settings,
          pendingSettlement: {
            roundNo: 1,
            cycleNo: 1,
            gameType: "chinchiro",
            parentParticipantId: "p1",
            chipDeltas: { p1: 100, p2: -100 },
            appliedParticipantIds: ["p1"],
          },
        },
      },
    });
    expect(needsSettlementFlushBeforeSwitch(null, withPending)).toEqual({
      hasUnpersistedSettled: false,
      hasPendingSettlement: true,
    });
  });
});
