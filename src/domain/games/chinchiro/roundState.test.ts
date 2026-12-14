import { describe, expect, it } from "vitest";
import {
  applyRollToRound,
  applyVerifiedRollToRound,
  createChinchiroRound,
  formatChinchiroRollAttemptKey,
  getChinchiroTurnPlayerId,
  parseChinchiroRollAttemptKey,
} from "@/domain/games/chinchiro/roundState";

describe("chinchiro roundState", () => {
  it("親のピンゾロで全員から5倍を即回収して精算する", () => {
    const initial = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
    });

    const settled = applyRollToRound(initial, [1, 1, 1]);
    expect(settled.phase).toBe("SETTLED");
    expect(settled.chipDeltas).toEqual({ p1: 1000, p2: -500, p3: -500 });
  });

  it("親が3回連続目なしで全員へ1倍払いして即精算する", () => {
    let state = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
    });

    state = applyRollToRound(state, [1, 4, 6]);
    expect(state.phase).toBe("PARENT_TURN");
    expect(state.rollsUsed).toBe(1);

    state = applyRollToRound(state, [2, 3, 5]);
    expect(state.phase).toBe("PARENT_TURN");
    expect(state.rollsUsed).toBe(2);

    state = applyRollToRound(state, [1, 2, 5]);
    expect(state.phase).toBe("SETTLED");
    expect(state.chipDeltas).toEqual({ p1: -200, p2: 100, p3: 100 });
  });

  it("親のヒフミで全員へ2倍払いして即精算する", () => {
    const initial = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
    });

    const settled = applyRollToRound(initial, [3, 1, 2]);
    expect(settled.phase).toBe("SETTLED");
    expect(settled.chipDeltas).toEqual({ p1: -400, p2: 200, p3: 200 });
  });

  it("親と子全員のロール完了後にチップ収支合計がゼロサムで精算される", () => {
    let state = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
    });

    state = applyRollToRound(state, [2, 2, 4]);
    expect(state.phase).toBe("CHILD_TURNS");

    state = applyRollToRound(state, [1, 4, 6]);
    expect(state.activeChildIndex).toBe(0);
    expect(state.rollsUsed).toBe(1);

    state = applyRollToRound(state, [4, 5, 6]);
    expect(state.activeChildIndex).toBe(1);
    expect(state.rollsUsed).toBe(0);

    state = applyRollToRound(state, [5, 5, 2]);
    expect(state.phase).toBe("SETTLED");
    expect(state.chipDeltas).toEqual({ p1: -100, p2: 200, p3: -100 });

    const sum = Object.values(state.chipDeltas).reduce((acc, v) => acc + v, 0);
    expect(sum).toBe(0);
  });

  it("子ごとの個別BET額で通常対戦と親ピンゾロ即精算がゼロサムで計算される", () => {
    let normal = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
      childBets: { p2: 500, p3: 50 },
    });
    normal = applyRollToRound(normal, [2, 2, 4]);
    normal = applyRollToRound(normal, [4, 5, 6]);
    normal = applyRollToRound(normal, [5, 5, 2]);
    expect(normal.phase).toBe("SETTLED");
    expect(normal.chipDeltas).toEqual({ p1: -950, p2: 1000, p3: -50 });

    const pinzoro = applyRollToRound(
      createChinchiroRound({
        parentId: "p1",
        childIds: ["p2", "p3"],
        baseBet: 100,
        childBets: { p2: 1000, p3: 200 },
      }),
      [1, 1, 1],
    );
    expect(pinzoro.phase).toBe("SETTLED");
    expect(pinzoro.chipDeltas).toEqual({ p1: 6000, p2: -5000, p3: -1000 });

    const hifumi = applyRollToRound(
      createChinchiroRound({
        parentId: "p1",
        childIds: ["p2", "p3"],
        baseBet: 100,
        childBets: { p2: 500 },
      }),
      [1, 2, 3],
    );
    expect(hifumi.phase).toBe("SETTLED");
    expect(hifumi.chipDeltas).toEqual({ p1: -1200, p2: 1000, p3: 200 });

    let menashi = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
      childBets: { p2: 300, p3: 200 },
    });
    menashi = applyRollToRound(menashi, [1, 4, 6]);
    menashi = applyRollToRound(menashi, [2, 3, 5]);
    menashi = applyRollToRound(menashi, [1, 2, 5]);
    expect(menashi.phase).toBe("SETTLED");
    expect(menashi.chipDeltas).toEqual({ p1: -500, p2: 300, p3: 200 });

    for (const invalidBet of [0, -50, 1.5, Number.NaN]) {
      expect(() =>
        createChinchiroRound({
          parentId: "p1",
          childIds: ["p2"],
          baseBet: 100,
          childBets: { p2: invalidBet },
        }),
      ).toThrow("子のベットは正の整数である必要があります");
    }
  });

  it("保留中に同参加者の別端末から目なしが先に反映された場合、古い試行番号の保留結果を拒否する", () => {
    const initial = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
    });

    const firstFromOtherDevice = applyVerifiedRollToRound(
      initial,
      [1, 4, 6],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 0 },
      1,
    );
    expect(firstFromOtherDevice.accepted).toBe(true);
    if (!firstFromOtherDevice.accepted) return;
    expect(firstFromOtherDevice.state.phase).toBe("PARENT_TURN");
    expect(firstFromOtherDevice.state.rollsUsed).toBe(1);

    const stalePendingFreeze = applyVerifiedRollToRound(
      firstFromOtherDevice.state,
      [1, 1, 1],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 0 },
      1,
    );
    expect(stalePendingFreeze).toEqual({ accepted: false, reason: "ATTEMPT_MISMATCH" });
    expect(firstFromOtherDevice.state.rollsUsed).toBe(1);
    expect(firstFromOtherDevice.state.chipDeltas).toEqual({});
  });

  it("保留中に別端末の有効な出目で手番や局が進んだ場合、古い保留結果が別参加者の手番や精算を汚染しない", () => {
    const initial = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
    });

    const parentCommitted = applyVerifiedRollToRound(
      initial,
      [2, 2, 4],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 0 },
      1,
    );
    expect(parentCommitted.accepted).toBe(true);
    if (!parentCommitted.accepted) return;
    expect(getChinchiroTurnPlayerId(parentCommitted.state)).toBe("p2");

    const staleParentRoll = applyVerifiedRollToRound(
      parentCommitted.state,
      [1, 1, 1],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 0 },
      1,
    );
    expect(staleParentRoll).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    const legacyWrongTurnRoll = applyVerifiedRollToRound(
      parentCommitted.state,
      [1, 1, 1],
      { actorParticipantId: "p1" },
      1,
    );
    expect(legacyWrongTurnRoll).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    const wrongRoundRoll = applyVerifiedRollToRound(
      parentCommitted.state,
      [4, 5, 6],
      { roundNo: 1, actorParticipantId: "p2", rollIndex: 0 },
      2,
    );
    expect(wrongRoundRoll).toEqual({ accepted: false, reason: "ROUND_MISMATCH" });

    const child1Committed = applyVerifiedRollToRound(
      parentCommitted.state,
      [4, 5, 6],
      { roundNo: 1, actorParticipantId: "p2", rollIndex: 0 },
      1,
    );
    expect(child1Committed.accepted).toBe(true);
    if (!child1Committed.accepted) return;

    const settled = applyVerifiedRollToRound(
      child1Committed.state,
      [5, 5, 2],
      { roundNo: 1, actorParticipantId: "p3", rollIndex: 0 },
      1,
    );
    expect(settled.accepted).toBe(true);
    if (!settled.accepted) return;
    expect(settled.state.phase).toBe("SETTLED");
    expect(getChinchiroTurnPlayerId(settled.state)).toBeNull();

    const afterSettled = applyVerifiedRollToRound(
      settled.state,
      [1, 1, 1],
      { roundNo: 1, actorParticipantId: "p3", rollIndex: 0 },
      1,
    );
    expect(afterSettled).toEqual({ accepted: false, reason: "ROUND_SETTLED" });
  });

  it("試行キーの生成とパースが往復一致し、不正形式を拒否する", () => {
    const key = formatChinchiroRollAttemptKey({
      roundNo: 3,
      actorParticipantId: "11111111-1111-4111-8111-111111111111",
      rollIndex: 2,
    });
    expect(key).toBe("3:11111111-1111-4111-8111-111111111111:2");
    expect(parseChinchiroRollAttemptKey(key)).toEqual({
      roundNo: 3,
      actorParticipantId: "11111111-1111-4111-8111-111111111111",
      rollIndex: 2,
    });

    for (const bad of ["", "0:p1:0", "1::0", "1:p1:-1", "1:p1:abc", "abc:p1:0", "1:p1"]) {
      expect(parseChinchiroRollAttemptKey(bad)).toBeNull();
    }
  });

  it("同局・同手番で先行の目なし配信が欠落しても後続試行番号で追従して進行・精算でき、上限超過と再送は拒否する", () => {
    const initial = createChinchiroRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
      maxRolls: 3,
    });

    const outOfRange = applyVerifiedRollToRound(
      initial,
      [1, 1, 1],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 3 },
      1,
    );
    expect(outOfRange).toEqual({ accepted: false, reason: "ATTEMPT_MISMATCH" });

    const secondAttemptMenashi = applyVerifiedRollToRound(
      initial,
      [1, 4, 6],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 1 },
      1,
    );
    expect(secondAttemptMenashi.accepted).toBe(true);
    if (!secondAttemptMenashi.accepted) return;
    expect(secondAttemptMenashi.state.phase).toBe("PARENT_TURN");
    expect(secondAttemptMenashi.state.rollsUsed).toBe(2);

    const lateFirstAttempt = applyVerifiedRollToRound(
      secondAttemptMenashi.state,
      [1, 1, 1],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 0 },
      1,
    );
    expect(lateFirstAttempt).toEqual({ accepted: false, reason: "ATTEMPT_MISMATCH" });

    const duplicateSecondAttempt = applyVerifiedRollToRound(
      secondAttemptMenashi.state,
      [1, 1, 1],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 1 },
      1,
    );
    expect(duplicateSecondAttempt).toEqual({ accepted: false, reason: "ATTEMPT_MISMATCH" });

    const finalAttemptMenashi = applyVerifiedRollToRound(
      secondAttemptMenashi.state,
      [2, 3, 5],
      { roundNo: 1, actorParticipantId: "p1", rollIndex: 2 },
      1,
    );
    expect(finalAttemptMenashi.accepted).toBe(true);
    if (!finalAttemptMenashi.accepted) return;
    expect(finalAttemptMenashi.state.phase).toBe("SETTLED");
    expect(finalAttemptMenashi.state.chipDeltas).toEqual({ p1: -200, p2: 100, p3: 100 });
  });
});
