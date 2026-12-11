import { describe, expect, it } from "vitest";
import {
  addChipsToParticipant,
  createSession,
  finishSession,
  recordRoundAndAdvanceParent,
} from "@/domain/session/session";

const basePlayers = [
  { id: "p1", userId: "u1", displayName: "ケイタ" },
  { id: "p2", userId: null, displayName: "タロウ" },
  { id: "p3", userId: null, displayName: "ハナコ" },
] as const;

describe("session", () => {
  it("参加者の初期チップを設定し、途中追加チップを純収支へ反映する", () => {
    let session = createSession({
      id: "s-1",
      mode: "local",
      initialChips: 1000,
      players: basePlayers,
    });

    session = addChipsToParticipant(session, "p2", 500);
    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: { p1: 300, p2: -200, p3: -100 },
    });

    const { session: ended, summary } = finishSession(session);
    expect(ended.status).toBe("finished");
    expect(summary).toEqual([
      {
        participantId: "p1",
        displayName: "ケイタ",
        initialChips: 1000,
        addedChips: 0,
        currentChips: 1300,
        netProfit: 300,
        rank: 1,
      },
      {
        participantId: "p3",
        displayName: "ハナコ",
        initialChips: 1000,
        addedChips: 0,
        currentChips: 900,
        netProfit: -100,
        rank: 2,
      },
      {
        participantId: "p2",
        displayName: "タロウ",
        initialChips: 1000,
        addedChips: 500,
        currentChips: 1300,
        netProfit: -200,
        rank: 3,
      },
    ]);
  });

  it("親が一巡して先頭へ戻ったタイミングで周数をインクリメントする", () => {
    let session = createSession({
      id: "s-2",
      mode: "online",
      initialChips: 1000,
      players: basePlayers,
    });

    expect(session.cycleNo).toBe(1);
    expect(session.currentParentIndex).toBe(0);

    session = recordRoundAndAdvanceParent(session, { gameType: "chinchiro", chipDeltas: {} });
    expect(session.cycleNo).toBe(1);
    expect(session.currentParentIndex).toBe(1);

    session = recordRoundAndAdvanceParent(session, { gameType: "chinchiro", chipDeltas: {} });
    expect(session.cycleNo).toBe(1);
    expect(session.currentParentIndex).toBe(2);

    session = recordRoundAndAdvanceParent(session, { gameType: "chinchiro", chipDeltas: {} });
    expect(session.cycleNo).toBe(2);
    expect(session.currentParentIndex).toBe(0);
    expect(session.rounds).toHaveLength(3);
  });

  it("不正な初期化や終了済みセッションへのチップ追加を拒否する", () => {
    expect(() =>
      createSession({ id: "s-bad", mode: "local", initialChips: 1000, players: [basePlayers[0]] }),
    ).toThrow();

    const { session: ended } = finishSession(
      createSession({ id: "s-3", mode: "local", initialChips: 1000, players: basePlayers }),
    );
    expect(() => addChipsToParticipant(ended, "p1", 100)).toThrow();
  });
});
