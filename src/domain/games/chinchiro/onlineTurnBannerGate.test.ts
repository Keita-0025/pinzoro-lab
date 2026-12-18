import { describe, expect, it } from "vitest";
import {
  createInitialOnlineTurnBannerGateState,
  formatOnlineTurnBannerWaitingText,
  recordOnlineTurnBannerAck,
  resolveOnlineTurnBannerGateStatus,
  syncOnlineTurnBannerGate,
} from "@/domain/games/chinchiro/onlineTurnBannerGate";

const TURN_1 = "1:PARENT_TURN:p1";
const TURN_2 = "1:CHILD_TURNS:p2";
const THREE_PLAYERS = ["p1", "p2", "p3"] as const;

describe("onlineTurnBannerGate", () => {
  it("3人オンライン対戦では0/3・1/3・2/3で未完了のままになり、全員3/3タップでのみ進行可能になる", () => {
    let state = syncOnlineTurnBannerGate(createInitialOnlineTurnBannerGateState(), TURN_1);

    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 3,
      acknowledgedCount: 0,
      selfAcknowledged: false,
      isReady: false,
    });

    state = recordOnlineTurnBannerAck(state, {
      turnKey: TURN_1,
      participantId: "p1",
      requiredParticipantIds: THREE_PLAYERS,
    });
    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 3,
      acknowledgedCount: 1,
      selfAcknowledged: true,
      isReady: false,
    });
    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p2",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 3,
      acknowledgedCount: 1,
      selfAcknowledged: false,
      isReady: false,
    });

    state = recordOnlineTurnBannerAck(state, {
      turnKey: TURN_1,
      participantId: "p2",
      requiredParticipantIds: THREE_PLAYERS,
    });
    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p3",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 3,
      acknowledgedCount: 2,
      selfAcknowledged: false,
      isReady: false,
    });

    state = recordOnlineTurnBannerAck(state, {
      turnKey: TURN_1,
      participantId: "p3",
      requiredParticipantIds: THREE_PLAYERS,
    });
    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 3,
      acknowledgedCount: 3,
      selfAcknowledged: true,
      isReady: true,
    });
  });

  it("同一参加者の重複タップは冪等に無視され二重カウントされない", () => {
    const synced = syncOnlineTurnBannerGate(createInitialOnlineTurnBannerGateState(), TURN_1);
    const acked = recordOnlineTurnBannerAck(synced, {
      turnKey: TURN_1,
      participantId: "p1",
      requiredParticipantIds: THREE_PLAYERS,
    });
    const duplicated = recordOnlineTurnBannerAck(acked, {
      turnKey: TURN_1,
      participantId: "p1",
      requiredParticipantIds: THREE_PLAYERS,
    });

    expect(duplicated).toBe(acked);
    expect(
      resolveOnlineTurnBannerGateStatus(duplicated, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 0,
      }).acknowledgedCount,
    ).toBe(1);
  });

  it("未参加IDや別turnKeyのACKは無視され状態参照が変わらない", () => {
    const synced = syncOnlineTurnBannerGate(createInitialOnlineTurnBannerGateState(), TURN_1);

    const unknownParticipant = recordOnlineTurnBannerAck(synced, {
      turnKey: TURN_1,
      participantId: "spectator-99",
      requiredParticipantIds: THREE_PLAYERS,
    });
    expect(unknownParticipant).toBe(synced);

    const staleTurnAck = recordOnlineTurnBannerAck(synced, {
      turnKey: TURN_2,
      participantId: "p1",
      requiredParticipantIds: THREE_PLAYERS,
    });
    expect(staleTurnAck).toBe(synced);
  });

  it("turnKeyが変わると全ACKがリセットされ、同一turnKeyでは参照が保たれる", () => {
    const initial = syncOnlineTurnBannerGate(createInitialOnlineTurnBannerGateState(), TURN_1);
    const acked = recordOnlineTurnBannerAck(initial, {
      turnKey: TURN_1,
      participantId: "p1",
      requiredParticipantIds: THREE_PLAYERS,
    });

    expect(syncOnlineTurnBannerGate(acked, TURN_1)).toBe(acked);

    expect(
      resolveOnlineTurnBannerGateStatus(acked, {
        turnKey: TURN_2,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_2,
      requiredCount: 3,
      acknowledgedCount: 0,
      selfAcknowledged: false,
      isReady: false,
    });

    const nextTurn = syncOnlineTurnBannerGate(acked, TURN_2);
    expect(nextTurn).toEqual({
      turnKey: TURN_2,
      acknowledgedParticipantIds: [],
    });
  });

  it("同一ターンの2投目以降やturnKeyなし・対象0名では再ロックされない", () => {
    const unacked = syncOnlineTurnBannerGate(createInitialOnlineTurnBannerGateState(), TURN_1);

    expect(
      resolveOnlineTurnBannerGateStatus(unacked, {
        turnKey: TURN_1,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 1,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 3,
      acknowledgedCount: 3,
      selfAcknowledged: true,
      isReady: true,
    });

    expect(
      resolveOnlineTurnBannerGateStatus(unacked, {
        turnKey: null,
        requiredParticipantIds: THREE_PLAYERS,
        selfParticipantId: "p1",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: null,
      requiredCount: 3,
      acknowledgedCount: 3,
      selfAcknowledged: true,
      isReady: true,
    });

    expect(
      resolveOnlineTurnBannerGateStatus(unacked, {
        turnKey: TURN_1,
        requiredParticipantIds: [],
        selfParticipantId: null,
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 0,
      acknowledgedCount: 0,
      selfAcknowledged: true,
      isReady: true,
    });
  });

  it("途中退出で対象参加者が減っても分母分子が再計算されてデッドロックしない", () => {
    let state = syncOnlineTurnBannerGate(createInitialOnlineTurnBannerGateState(), TURN_1);
    state = recordOnlineTurnBannerAck(state, {
      turnKey: TURN_1,
      participantId: "p1",
      requiredParticipantIds: THREE_PLAYERS,
    });
    state = recordOnlineTurnBannerAck(state, {
      turnKey: TURN_1,
      participantId: "p2",
      requiredParticipantIds: THREE_PLAYERS,
    });

    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: ["p1", "p2"],
        selfParticipantId: "p1",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 2,
      acknowledgedCount: 2,
      selfAcknowledged: true,
      isReady: true,
    });

    expect(
      resolveOnlineTurnBannerGateStatus(state, {
        turnKey: TURN_1,
        requiredParticipantIds: ["p1", "p3", "p1"],
        selfParticipantId: "p2",
        rollsUsed: 0,
      }),
    ).toEqual({
      turnKey: TURN_1,
      requiredCount: 2,
      acknowledgedCount: 1,
      selfAcknowledged: false,
      isReady: false,
    });
  });

  it("formatOnlineTurnBannerWaitingText は確認済み人数と必要人数を整形する", () => {
    expect(formatOnlineTurnBannerWaitingText({ acknowledgedCount: 1, requiredCount: 3 })).toBe(
      "他のメンバーの確認待ち（1/3）",
    );
    expect(formatOnlineTurnBannerWaitingText({ acknowledgedCount: 2, requiredCount: 3 })).toBe(
      "他のメンバーの確認待ち（2/3）",
    );
  });
});
