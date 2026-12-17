import { describe, expect, it } from "vitest";
import { calculateNetProfit } from "@/domain/chips/calculator";
import {
  canPlaceBetAmount,
  evaluateParticipantEligibility,
  findDefaultBetShortageChildIds,
  findRejoinChoiceCandidateIds,
  isFixedBetShortageAmount,
  isParticipantEligible,
  mergeShortageSpectatorIds,
  planNextRound,
  pruneShortageSpectatorIds,
  type RoomMemberChipSnapshot,
  resolveParticipantTableStatus,
  sortParticipantsBySeat,
} from "@/domain/session/participation";

describe("participation", () => {
  it("所持チップが0または負数の参加者は観戦扱いとし、純収支が負でも所持チップが正なら参加可能と判定する", () => {
    expect(evaluateParticipantEligibility({ id: "p0", currentChips: 0 })).toEqual({
      eligible: false,
      reason: "non_positive_chips",
    });
    expect(evaluateParticipantEligibility({ id: "p-neg", currentChips: -250 })).toEqual({
      eligible: false,
      reason: "non_positive_chips",
    });
    expect(isParticipantEligible({ id: "p0", currentChips: 0 })).toBe(false);

    const netProfit = calculateNetProfit(1000, 2000, 500);
    expect(netProfit).toBe(-2500);
    expect(evaluateParticipantEligibility({ id: "p-rebuy", currentChips: 500 })).toEqual({
      eligible: true,
    });
    expect(isParticipantEligible({ id: "p-rebuy", currentChips: 500 })).toBe(true);
  });

  it("将来の自己同意境界で未同意の参加者を consent_required として除外し、所持チップ不足を優先する", () => {
    const policy = {
      isConsentGranted: (participantId: string) => participantId !== "p2",
    };

    expect(evaluateParticipantEligibility({ id: "p1", currentChips: 500 }, policy)).toEqual({
      eligible: true,
    });
    expect(evaluateParticipantEligibility({ id: "p2", currentChips: 500 }, policy)).toEqual({
      eligible: false,
      reason: "consent_required",
    });
    expect(evaluateParticipantEligibility({ id: "p2", currentChips: 0 }, policy)).toEqual({
      eligible: false,
      reason: "non_positive_chips",
    });
  });

  it("複数の観戦者をスキップして席順通りに次の親と子を選出する", () => {
    const participants: readonly RoomMemberChipSnapshot[] = [
      { id: "p4", seatOrder: 3, currentChips: 800 },
      { id: "p2", seatOrder: 1, currentChips: 0 },
      { id: "p1", seatOrder: 0, currentChips: 1200 },
      { id: "p3", seatOrder: 2, currentChips: -100 },
    ];

    expect(sortParticipantsBySeat(participants).map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);

    const plan = planNextRound({
      participants,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      betMode: "custom",
      baseBet: 100,
    });

    expect(plan).toEqual({
      status: "ready",
      lineup: {
        parentId: "p4",
        childIds: ["p1"],
        cycleNo: 1,
      },
      eligibleParticipantIds: ["p1", "p4"],
      spectatingParticipantIds: ["p2", "p3"],
    });
  });

  it("seatOrder 0 の参加者が観戦中でもラップアラウンド時に cycleNo をインクリメントする", () => {
    const participants: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 0 },
      { id: "p2", seatOrder: 1, currentChips: 900 },
      { id: "p3", seatOrder: 2, currentChips: 1100 },
    ];

    const plan = planNextRound({
      participants,
      lastRound: { parentParticipantId: "p3", cycleNo: 2 },
      betMode: "custom",
      baseBet: 100,
    });

    expect(plan).toEqual({
      status: "ready",
      lineup: {
        parentId: "p2",
        childIds: ["p3"],
        cycleNo: 3,
      },
      eligibleParticipantIds: ["p2", "p3"],
      spectatingParticipantIds: ["p1"],
    });
  });

  it("局中リバイした観戦者は pending_return になり、次局で親を奪い返さず通常の親ローテーションへ合流する", () => {
    const p1AfterRebuy: RoomMemberChipSnapshot = { id: "p1", seatOrder: 0, currentChips: 1000 };
    const p2: RoomMemberChipSnapshot = { id: "p2", seatOrder: 1, currentChips: 1000 };
    const p3: RoomMemberChipSnapshot = { id: "p3", seatOrder: 2, currentChips: 1000 };

    const activeLineup = { parentId: "p2", childIds: ["p3"] };
    expect(
      resolveParticipantTableStatus({
        participant: p1AfterRebuy,
        activeLineup,
      }),
    ).toBe("pending_return");
    expect(
      resolveParticipantTableStatus({
        participant: p2,
        activeLineup,
      }),
    ).toBe("active");
    expect(
      resolveParticipantTableStatus({
        participant: { id: "p4", seatOrder: 3, currentChips: 0 },
        activeLineup,
      }),
    ).toBe("spectating");

    const nextPlan = planNextRound({
      participants: [p1AfterRebuy, p2, p3],
      lastRound: { parentParticipantId: "p2", cycleNo: 1 },
      betMode: "custom",
      baseBet: 100,
    });

    expect(nextPlan).toEqual({
      status: "ready",
      lineup: {
        parentId: "p3",
        childIds: ["p1", "p2"],
        cycleNo: 1,
      },
      eligibleParticipantIds: ["p1", "p2", "p3"],
      spectatingParticipantIds: [],
    });
  });

  it("局間リバイした参加者が前回の親の次席であれば、席順通りに次局の親番を受け取る", () => {
    const beforeRebuy: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 0 },
      { id: "p3", seatOrder: 2, currentChips: 1000 },
    ];
    const afterRebuy: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 500 },
      { id: "p3", seatOrder: 2, currentChips: 1000 },
    ];

    const planBefore = planNextRound({
      participants: beforeRebuy,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      betMode: "custom",
      baseBet: 100,
    });
    expect(planBefore.status === "ready" ? planBefore.lineup.parentId : null).toBe("p3");

    const planAfter = planNextRound({
      participants: afterRebuy,
      lastRound: { parentParticipantId: "p1", cycleNo: 1 },
      betMode: "custom",
      baseBet: 100,
    });
    expect(planAfter).toEqual({
      status: "ready",
      lineup: {
        parentId: "p2",
        childIds: ["p1", "p3"],
        cycleNo: 1,
      },
      eligibleParticipantIds: ["p1", "p2", "p3"],
      spectatingParticipantIds: [],
    });
  });

  it("参加可能人数が2名未満のときは insufficient_players でブロックする", () => {
    const oneEligible = planNextRound({
      participants: [
        { id: "p1", seatOrder: 0, currentChips: 1000 },
        { id: "p2", seatOrder: 1, currentChips: 0 },
        { id: "p3", seatOrder: 2, currentChips: -50 },
      ],
      lastRound: null,
      betMode: "custom",
      baseBet: 100,
    });

    expect(oneEligible).toEqual({
      status: "blocked",
      reason: "insufficient_players",
      eligibleParticipantIds: ["p1"],
      spectatingParticipantIds: ["p2", "p3"],
    });

    const zeroEligible = planNextRound({
      participants: [
        { id: "p1", seatOrder: 0, currentChips: 0 },
        { id: "p2", seatOrder: 1, currentChips: -10 },
      ],
      lastRound: null,
      betMode: "fixed",
      baseBet: 100,
    });

    expect(zeroEligible).toEqual({
      status: "blocked",
      reason: "insufficient_players",
      eligibleParticipantIds: [],
      spectatingParticipantIds: ["p1", "p2"],
    });
  });

  it("固定BETモードで4人中1人（子・親それぞれ）が基本BET未満のときは fixed_bet_shortage と3人の continuationLineup を返す", () => {
    const childShortage: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 500 },
      { id: "p2", seatOrder: 1, currentChips: 80 },
      { id: "p3", seatOrder: 2, currentChips: 300 },
      { id: "p4", seatOrder: 3, currentChips: 400 },
    ];

    expect(
      planNextRound({
        participants: childShortage,
        lastRound: null,
        betMode: "fixed",
        baseBet: 100,
      }),
    ).toEqual({
      status: "blocked",
      reason: "fixed_bet_shortage",
      continuationLineup: {
        parentId: "p1",
        childIds: ["p3", "p4"],
        cycleNo: 1,
      },
      shortageParticipantIds: ["p2"],
      requiredBet: 100,
      eligibleParticipantIds: ["p1", "p3", "p4"],
      spectatingParticipantIds: [],
    });

    const parentShortage: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 50 },
      { id: "p2", seatOrder: 1, currentChips: 300 },
      { id: "p3", seatOrder: 2, currentChips: 400 },
      { id: "p4", seatOrder: 3, currentChips: 500 },
    ];

    expect(
      planNextRound({
        participants: parentShortage,
        lastRound: { parentParticipantId: "p4", cycleNo: 1 },
        betMode: "fixed",
        baseBet: 100,
      }),
    ).toEqual({
      status: "blocked",
      reason: "fixed_bet_shortage",
      continuationLineup: {
        parentId: "p2",
        childIds: ["p3", "p4"],
        cycleNo: 2,
      },
      shortageParticipantIds: ["p1"],
      requiredBet: 100,
      eligibleParticipantIds: ["p2", "p3", "p4"],
      spectatingParticipantIds: [],
    });
  });

  it("acknowledgedShortageSpectatorIds に含まれる不足メンバーは毎局止まらず観戦除外し、親スキップと周数を保つ", () => {
    const participants: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 50 },
      { id: "p2", seatOrder: 1, currentChips: 300 },
      { id: "p3", seatOrder: 2, currentChips: 400 },
      { id: "p4", seatOrder: 3, currentChips: 500 },
    ];

    const round1 = planNextRound({
      participants,
      lastRound: { parentParticipantId: "p2", cycleNo: 1 },
      betMode: "fixed",
      baseBet: 100,
      acknowledgedShortageSpectatorIds: ["p1"],
    });
    expect(round1).toEqual({
      status: "ready",
      lineup: {
        parentId: "p3",
        childIds: ["p2", "p4"],
        cycleNo: 1,
      },
      eligibleParticipantIds: ["p2", "p3", "p4"],
      spectatingParticipantIds: ["p1"],
    });

    const roundWrap = planNextRound({
      participants,
      lastRound: { parentParticipantId: "p4", cycleNo: 1 },
      betMode: "fixed",
      baseBet: 100,
      acknowledgedShortageSpectatorIds: ["p1"],
    });
    expect(roundWrap).toEqual({
      status: "ready",
      lineup: {
        parentId: "p2",
        childIds: ["p3", "p4"],
        cycleNo: 2,
      },
      eligibleParticipantIds: ["p2", "p3", "p4"],
      spectatingParticipantIds: ["p1"],
    });
  });

  it("承認済み観戦者がいる状態で別メンバーが新たに不足した場合は新規不足者だけを shortageParticipantIds に入れ、残り2人の continuationLineup を返す", () => {
    const participants: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 50 },
      { id: "p2", seatOrder: 1, currentChips: 80 },
      { id: "p3", seatOrder: 2, currentChips: 300 },
      { id: "p4", seatOrder: 3, currentChips: 400 },
    ];

    expect(
      planNextRound({
        participants,
        lastRound: { parentParticipantId: "p1", cycleNo: 1 },
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toEqual({
      status: "blocked",
      reason: "fixed_bet_shortage",
      continuationLineup: {
        parentId: "p3",
        childIds: ["p4"],
        cycleNo: 1,
      },
      shortageParticipantIds: ["p2"],
      requiredBet: 100,
      eligibleParticipantIds: ["p3", "p4"],
      spectatingParticipantIds: ["p1"],
    });
  });

  it("固定BETで基本BET以上の参加者が2名未満のときは continuationLineup が null、未承認不足者がいなければ insufficient_players になる", () => {
    const participants: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 50 },
      { id: "p2", seatOrder: 1, currentChips: 80 },
      { id: "p3", seatOrder: 2, currentChips: 300 },
      { id: "p4", seatOrder: 3, currentChips: 0 },
    ];

    expect(
      planNextRound({
        participants,
        lastRound: null,
        betMode: "fixed",
        baseBet: 100,
      }),
    ).toEqual({
      status: "blocked",
      reason: "fixed_bet_shortage",
      continuationLineup: null,
      shortageParticipantIds: ["p1", "p2"],
      requiredBet: 100,
      eligibleParticipantIds: ["p3"],
      spectatingParticipantIds: ["p4"],
    });

    expect(
      planNextRound({
        participants,
        lastRound: null,
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1", "p2"],
      }),
    ).toEqual({
      status: "blocked",
      reason: "insufficient_players",
      eligibleParticipantIds: ["p3"],
      spectatingParticipantIds: ["p1", "p2", "p4"],
    });
  });

  it("customモードでは acknowledgedShortageSpectatorIds を無視して基本BET未満の正残高も参加可能とする", () => {
    const plan = planNextRound({
      participants: [
        { id: "p1", seatOrder: 0, currentChips: 50 },
        { id: "p2", seatOrder: 1, currentChips: 300 },
      ],
      lastRound: null,
      betMode: "custom",
      baseBet: 100,
      acknowledgedShortageSpectatorIds: ["p1"],
    });

    expect(plan).toEqual({
      status: "ready",
      lineup: {
        parentId: "p1",
        childIds: ["p2"],
        cycleNo: 1,
      },
      eligibleParticipantIds: ["p1", "p2"],
      spectatingParticipantIds: [],
    });
  });

  it("isFixedBetShortageAmount / pruneShortageSpectatorIds / mergeShortageSpectatorIds が残高変化に応じて観戦IDを整理する", () => {
    expect(isFixedBetShortageAmount(0, 100)).toBe(false);
    expect(isFixedBetShortageAmount(-10, 100)).toBe(false);
    expect(isFixedBetShortageAmount(1, 100)).toBe(true);
    expect(isFixedBetShortageAmount(99, 100)).toBe(true);
    expect(isFixedBetShortageAmount(100, 100)).toBe(false);

    expect(
      pruneShortageSpectatorIds({
        participants: [
          { id: "p1", currentChips: 80 },
          { id: "p2", currentChips: 100 },
          { id: "p3", currentChips: 0 },
          { id: "p4", currentChips: 50 },
        ],
        baseBet: 100,
        acknowledgedIds: ["p4", "p1", "p2", "p3", "missing", "p1"],
      }),
    ).toEqual(["p1", "p4"]);

    expect(
      mergeShortageSpectatorIds({
        participants: [
          { id: "p1", currentChips: 80 },
          { id: "p2", currentChips: 120 },
          { id: "p3", currentChips: 40 },
          { id: "p4", currentChips: 0 },
        ],
        baseBet: 100,
        existingIds: ["p1", "p2", "p4"],
        newlyAcknowledgedIds: ["p3", "p1"],
      }),
    ).toEqual(["p1", "p3"]);
  });

  it("findRejoinChoiceCandidateIds は残高0以下と観戦承認済みの基本BET不足者だけを席順で返し、未承認の不足者と補充済みの人は含めない", () => {
    const participants = [
      { id: "p1", currentChips: 50 },
      { id: "p2", currentChips: 0 },
      { id: "p3", currentChips: 40 },
      { id: "p4", currentChips: 300 },
      { id: "p5", currentChips: -20 },
    ];

    expect(
      findRejoinChoiceCandidateIds({
        participants,
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1", "p4"],
      }),
    ).toEqual(["p1", "p2", "p5"]);

    expect(
      findRejoinChoiceCandidateIds({
        participants,
        betMode: "custom",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toEqual(["p2", "p5"]);

    expect(
      findRejoinChoiceCandidateIds({
        participants: [
          { id: "p1", currentChips: 100 },
          { id: "p2", currentChips: 500 },
        ],
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toEqual([]);
  });

  it("resolveParticipantTableStatus は観戦承認済みの不足メンバーを局中・局間とも spectating とし、基本BET以上補充後は復帰状態へ戻す", () => {
    const activeLineup = { parentId: "p2", childIds: ["p3"] };

    expect(
      resolveParticipantTableStatus({
        participant: { id: "p1", seatOrder: 0, currentChips: 50 },
        activeLineup,
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toBe("spectating");

    expect(
      resolveParticipantTableStatus({
        participant: { id: "p1", seatOrder: 0, currentChips: 50 },
        activeLineup: null,
        fixedBetShortageIds: ["p1"],
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toBe("spectating");

    expect(
      resolveParticipantTableStatus({
        participant: { id: "p1", seatOrder: 0, currentChips: 50 },
        activeLineup: null,
        fixedBetShortageIds: ["p1"],
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: [],
      }),
    ).toBe("bet_shortage");

    expect(
      resolveParticipantTableStatus({
        participant: { id: "p1", seatOrder: 0, currentChips: 150 },
        activeLineup,
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toBe("pending_return");

    expect(
      resolveParticipantTableStatus({
        participant: { id: "p1", seatOrder: 0, currentChips: 150 },
        activeLineup: null,
        betMode: "fixed",
        baseBet: 100,
        acknowledgedShortageSpectatorIds: ["p1"],
      }),
    ).toBe("active");
  });

  it("未確定の子の中から baseBet 未満の参加者だけを抽出し、確定済みの子は除外する", () => {
    const participants: readonly RoomMemberChipSnapshot[] = [
      { id: "p1", seatOrder: 0, currentChips: 1000 },
      { id: "p2", seatOrder: 1, currentChips: 50 },
      { id: "p3", seatOrder: 2, currentChips: 80 },
      { id: "p4", seatOrder: 3, currentChips: 100 },
    ];

    expect(
      findDefaultBetShortageChildIds({
        participants,
        childIds: ["p2", "p3", "p4"],
        confirmedBets: { p2: 50 },
        baseBet: 100,
      }),
    ).toEqual(["p3"]);
  });

  it("canPlaceBetAmount は正の整数かつ所持チップ以下の範囲のみ許可する", () => {
    expect(canPlaceBetAmount(100, 1)).toBe(true);
    expect(canPlaceBetAmount(100, 100)).toBe(true);
    expect(canPlaceBetAmount(100, 101)).toBe(false);
    expect(canPlaceBetAmount(100, 0)).toBe(false);
    expect(canPlaceBetAmount(100, -10)).toBe(false);
    expect(canPlaceBetAmount(100, 10.5)).toBe(false);
    expect(canPlaceBetAmount(0, 1)).toBe(false);
    expect(canPlaceBetAmount(-100, 1)).toBe(false);
  });

  it("前回の親が参加者一覧に見つからない場合は先頭の参加可能プレイヤーを親にして周数を維持する", () => {
    const plan = planNextRound({
      participants: [
        { id: "p1", seatOrder: 0, currentChips: 0 },
        { id: "p2", seatOrder: 1, currentChips: 500 },
        { id: "p3", seatOrder: 2, currentChips: 500 },
      ],
      lastRound: { parentParticipantId: "unknown", cycleNo: 4 },
      betMode: "custom",
      baseBet: 100,
    });

    expect(plan).toEqual({
      status: "ready",
      lineup: {
        parentId: "p2",
        childIds: ["p3"],
        cycleNo: 4,
      },
      eligibleParticipantIds: ["p2", "p3"],
      spectatingParticipantIds: ["p1"],
    });
  });
});
