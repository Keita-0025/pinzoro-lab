import { describe, expect, it } from "vitest";
import { planNextRound } from "@/domain/session/participation";
import {
  applyChipsToRejoinChoice,
  chooseKeepSpectating,
  EMPTY_REJOIN_CHOICE,
  hasPendingRejoinChoice,
  openRejoinChoice,
  requiredChipsToRejoin,
  toKeepSpectatingPolicy,
} from "@/domain/session/rejoinChoice";

describe("rejoinChoice", () => {
  it("負残高の候補は基本BET未満の補充では未選択のまま残り、基本BET以上で候補から外れる", () => {
    const opened = openRejoinChoice({
      participants: [
        { id: "p1", currentChips: -250 },
        { id: "p2", currentChips: 800 },
      ],
      betMode: "fixed",
      baseBet: 500,
      acknowledgedShortageSpectatorIds: [],
    });
    expect(opened).toEqual({ pendingIds: ["p1"], keepSpectatingIds: [] });

    const partial = applyChipsToRejoinChoice(opened, {
      participantId: "p1",
      currentChips: 250,
      requiredChips: requiredChipsToRejoin("fixed", 500),
    });
    expect(hasPendingRejoinChoice(partial)).toBe(true);

    const enough = applyChipsToRejoinChoice(partial, {
      participantId: "p1",
      currentChips: 750,
      requiredChips: requiredChipsToRejoin("fixed", 500),
    });
    expect(enough).toEqual(EMPTY_REJOIN_CHOICE);
  });

  it("観戦を続けるを選ぶと未選択から外れ、本人に十分な補充をした時だけ本人の観戦継続が解除される", () => {
    const opened = { pendingIds: ["p1", "p3"], keepSpectatingIds: [] };
    const kept = chooseKeepSpectating(opened, "p1");
    expect(kept).toEqual({ pendingIds: ["p3"], keepSpectatingIds: ["p1"] });
    expect(chooseKeepSpectating(kept, "p1")).toBe(kept);
    expect(chooseKeepSpectating(kept, "p2")).toBe(kept);

    const otherToppedUp = applyChipsToRejoinChoice(kept, {
      participantId: "p2",
      currentChips: 900,
      requiredChips: requiredChipsToRejoin("custom", 100),
    });
    expect(otherToppedUp).toEqual(kept);

    const toppedUp = applyChipsToRejoinChoice(kept, {
      participantId: "p1",
      currentChips: 1,
      requiredChips: requiredChipsToRejoin("custom", 100),
    });
    expect(toppedUp).toEqual({ pendingIds: ["p3"], keepSpectatingIds: [] });
  });

  it("観戦継続を選んだ基本BET未満の正残高メンバーはチンチロの自由額BETでも次局の編成から外れる", () => {
    const participants = [
      { id: "p1", seatOrder: 0, currentChips: 50 },
      { id: "p2", seatOrder: 1, currentChips: 800 },
      { id: "p3", seatOrder: 2, currentChips: 800 },
    ];
    const plan = planNextRound({
      participants,
      lastRound: { parentParticipantId: "p3", cycleNo: 1 },
      betMode: "custom",
      baseBet: 100,
      policy: toKeepSpectatingPolicy({ pendingIds: [], keepSpectatingIds: ["p1"] }),
    });
    expect(plan.status === "ready" && plan.lineup).toEqual({
      parentId: "p2",
      childIds: ["p3"],
      cycleNo: 2,
    });
    expect(toKeepSpectatingPolicy(EMPTY_REJOIN_CHOICE)).toBeUndefined();
  });
});
