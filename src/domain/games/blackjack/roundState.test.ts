import { describe, expect, it } from "vitest";
import type { PlayingCard } from "@/domain/games/blackjack/cards";
import {
  applyBlackjackAction,
  applyVerifiedBlackjackAction,
  createBlackjackRound,
} from "@/domain/games/blackjack/roundState";

const c = (rank: PlayingCard["rank"], suit: PlayingCard["suit"] = "spades"): PlayingCard => ({
  suit,
  rank,
});

describe("blackjack roundState", () => {
  it("子2人→親の順でヒット/スタンドし、ディーラーが17以上まで自動ドローして精算する", () => {
    const deck: PlayingCard[] = [c(10), c(9), c(6), c(7), c(9), c(10), c(2), c(5)];

    const initial = createBlackjackRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
      deck,
    });

    expect(initial.phase).toBe("CHILD_TURNS");
    expect(initial.activeChildIndex).toBe(0);
    expect(initial.actionCount).toBe(0);
    expect(initial.childCards.p2).toEqual([c(10), c(7)]);
    expect(initial.childCards.p3).toEqual([c(9), c(9)]);
    expect(initial.dealerCards).toEqual([c(6), c(10)]);

    const afterP2Hit = applyBlackjackAction(initial, "HIT");
    expect(afterP2Hit.childCards.p2).toEqual([c(10), c(7), c(2)]);
    expect(afterP2Hit.activeChildIndex).toBe(0);
    expect(afterP2Hit.actionCount).toBe(1);

    const afterP2Stand = applyBlackjackAction(afterP2Hit, "STAND");
    expect(afterP2Stand.childStatuses.p2).toBe("STOOD");
    expect(afterP2Stand.activeChildIndex).toBe(1);
    expect(afterP2Stand.actionCount).toBe(2);

    const settled = applyBlackjackAction(afterP2Stand, "STAND");
    expect(settled.phase).toBe("SETTLED");
    expect(settled.actionCount).toBe(3);
    expect(settled.dealerCards).toEqual([c(6), c(10), c(5)]);
    expect(settled.chipDeltas).toEqual({
      p1: 200,
      p2: -100,
      p3: -100,
    });
  });

  it("全員バースト時はディーラーが追加ドローせず即精算する", () => {
    const deck: PlayingCard[] = [c(10), c(5), c(6), c(4), c(10)];

    const initial = createBlackjackRound({
      parentId: "p1",
      childIds: ["p2"],
      baseBet: 100,
      deck,
    });

    const settled = applyBlackjackAction(initial, "HIT");
    expect(settled.phase).toBe("SETTLED");
    expect(settled.childStatuses.p2).toBe("BUST");
    expect(settled.dealerCards).toEqual([c(5), c(4)]);
    expect(settled.chipDeltas).toEqual({
      p1: 100,
      p2: -100,
    });
  });

  it("子が全員ナチュラルBJなら初期配布時点でディーラー精算まで完了する", () => {
    const deck: PlayingCard[] = [c(1), c(10), c(13), c(8)];

    const settled = createBlackjackRound({
      parentId: "p1",
      childIds: ["p2"],
      baseBet: 100,
      deck,
    });

    expect(settled.phase).toBe("SETTLED");
    expect(settled.childStatuses.p2).toBe("BLACKJACK");
    expect(settled.chipDeltas).toEqual({
      p1: -150,
      p2: 150,
    });
  });

  it("精算済みラウンドへの操作は例外を投げる", () => {
    const deck: PlayingCard[] = [c(1), c(10), c(13), c(8)];
    const settled = createBlackjackRound({
      parentId: "p1",
      childIds: ["p2"],
      baseBet: 100,
      deck,
    });

    expect(() => applyBlackjackAction(settled, "STAND")).toThrow(
      "精算済みのラウンドには操作できません",
    );
  });

  it("applyVerifiedBlackjackAction は手番外・観戦者・親・ラウンド不一致・actionIndex不一致・精算済みを拒否する", () => {
    const deck: PlayingCard[] = [c(10), c(9), c(6), c(7), c(9), c(10), c(2), c(5)];
    const initial = createBlackjackRound({
      parentId: "p1",
      childIds: ["p2", "p3"],
      baseBet: 100,
      deck,
    });

    expect(
      applyVerifiedBlackjackAction(
        initial,
        "HIT",
        { roundNo: 2, actorParticipantId: "p2", actionIndex: 0 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "ROUND_MISMATCH" });

    expect(
      applyVerifiedBlackjackAction(
        initial,
        "HIT",
        { roundNo: 1, actorParticipantId: "spectator-1", actionIndex: 0 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    expect(
      applyVerifiedBlackjackAction(
        initial,
        "HIT",
        { roundNo: 1, actorParticipantId: "p1", actionIndex: 0 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    expect(
      applyVerifiedBlackjackAction(
        initial,
        "HIT",
        { roundNo: 1, actorParticipantId: "p3", actionIndex: 0 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "TURN_MISMATCH" });

    expect(
      applyVerifiedBlackjackAction(
        initial,
        "HIT",
        { roundNo: 1, actorParticipantId: "p2", actionIndex: 1 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "ACTION_MISMATCH" });

    const first = applyVerifiedBlackjackAction(
      initial,
      "HIT",
      { roundNo: 1, actorParticipantId: "p2", actionIndex: 0 },
      1,
    );
    expect(first.accepted).toBe(true);
    if (!first.accepted) return;
    expect(first.state.actionCount).toBe(1);

    expect(
      applyVerifiedBlackjackAction(
        first.state,
        "STAND",
        { roundNo: 1, actorParticipantId: "p2", actionIndex: 0 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "ACTION_MISMATCH" });

    const second = applyVerifiedBlackjackAction(
      first.state,
      "STAND",
      { actorParticipantId: "p2" },
      1,
    );
    expect(second.accepted).toBe(true);
    if (!second.accepted) return;
    expect(second.state.activeChildIndex).toBe(1);
    expect(second.state.actionCount).toBe(2);

    const third = applyVerifiedBlackjackAction(
      second.state,
      "STAND",
      { roundNo: 1, actorParticipantId: "p3", actionIndex: 2 },
      1,
    );
    expect(third.accepted).toBe(true);
    if (!third.accepted) return;
    expect(third.state.phase).toBe("SETTLED");

    expect(
      applyVerifiedBlackjackAction(
        third.state,
        "STAND",
        { roundNo: 1, actorParticipantId: "p3", actionIndex: 3 },
        1,
      ),
    ).toEqual({ accepted: false, reason: "ROUND_SETTLED" });
  });
});
