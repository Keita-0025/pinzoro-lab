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

  it("観戦者をスキップして親を回し、負残高を丸めずに保持する", () => {
    let session = createSession({
      id: "s-4",
      mode: "local",
      initialChips: 1000,
      players: basePlayers,
    });

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: { p1: 1200, p2: -1200, p3: 0 },
    });

    expect(session.participants.find((p) => p.id === "p2")?.currentChips).toBe(-200);
    expect(session.currentParentIndex).toBe(2);
    expect(session.cycleNo).toBe(1);
  });

  it("seat 0 が観戦中でもラップアラウンド時に周数をインクリメントする", () => {
    let session = createSession({
      id: "s-5",
      mode: "local",
      initialChips: 1000,
      players: basePlayers,
    });

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: { p1: -1000, p2: 500, p3: 500 },
    });
    expect(session.currentParentIndex).toBe(1);
    expect(session.cycleNo).toBe(1);

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: {},
    });
    expect(session.currentParentIndex).toBe(2);
    expect(session.cycleNo).toBe(1);

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: {},
    });
    expect(session.currentParentIndex).toBe(1);
    expect(session.cycleNo).toBe(2);
  });

  it("局間リバイおよび人数不足からのリバイ復帰で次親と周数を再同期する", () => {
    let session = createSession({
      id: "s-6",
      mode: "local",
      initialChips: 1000,
      players: basePlayers,
    });

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: { p1: 1000, p2: -1000, p3: 0 },
    });
    expect(session.currentParentIndex).toBe(2);
    expect(session.cycleNo).toBe(1);

    session = addChipsToParticipant(session, "p2", 500);
    expect(session.currentParentIndex).toBe(1);
    expect(session.cycleNo).toBe(1);

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: { p1: -2000, p2: 2500, p3: -1000 },
      parentParticipantId: "p2",
      cycleNo: 1,
    });
    expect(session.currentParentIndex).toBe(1);
    expect(session.cycleNo).toBe(1);

    session = addChipsToParticipant(session, "p1", 1000);
    expect(session.currentParentIndex).toBe(0);
    expect(session.cycleNo).toBe(2);
  });

  it("preserveCurrentTurn指定時は進行中局の親番と周数を維持しつつチップ残高のみ更新する", () => {
    let session = createSession({
      id: "s-7",
      mode: "local",
      initialChips: 1000,
      players: basePlayers,
    });

    session = recordRoundAndAdvanceParent(session, {
      gameType: "chinchiro",
      chipDeltas: { p1: 1000, p2: -1000, p3: 0 },
    });
    expect(session.currentParentIndex).toBe(2);
    expect(session.cycleNo).toBe(1);

    const midRound = addChipsToParticipant(session, "p2", 500, { preserveCurrentTurn: true });
    expect(midRound.participants[1]?.currentChips).toBe(500);
    expect(midRound.participants[1]?.addedChips).toBe(500);
    expect(midRound.currentParentIndex).toBe(2);
    expect(midRound.cycleNo).toBe(1);

    const betweenRounds = addChipsToParticipant(session, "p2", 500);
    expect(betweenRounds.currentParentIndex).toBe(1);
    expect(betweenRounds.cycleNo).toBe(1);
  });
});
