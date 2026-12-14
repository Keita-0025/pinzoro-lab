import { describe, expect, it } from "vitest";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";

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
});
