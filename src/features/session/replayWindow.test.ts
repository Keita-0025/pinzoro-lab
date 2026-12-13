import { describe, expect, it } from "vitest";
import {
  createSession,
  finishSession,
  recordRoundAndAdvanceParent,
} from "@/domain/session/session";
import { revealRound, selectionAfterScroll, toReplayRounds } from "./replayWindow";

describe("対戦の振り返り", () => {
  it("同名でも最終順位に合わせて各局の増減を並べる", () => {
    const session = createSession({
      id: "s",
      mode: "local",
      initialChips: 1000,
      players: ["a", "b", "c"].map((id) => ({ id, userId: null, displayName: "ゲスト" })),
    });
    const { session: finished, summary } = finishSession(
      recordRoundAndAdvanceParent(session, {
        gameType: "blackjack",
        chipDeltas: { a: -150, c: 150 },
      }),
    );
    expect(toReplayRounds(finished.rounds, summary)).toEqual([
      { gameType: "blackjack", deltas: [150, 0, -150] },
    ]);
  });
  it("画面内の局は動かさず、画面外の局は近い端に出す", () => {
    expect(revealRound(0, 6, 3)).toBe(0);
    expect(revealRound(0, 6, 11)).toBe(6);
    expect(revealRound(6, 6, 2)).toBe(2);
  });
  it("スクロール方向に合わせて先頭と最終局まで往復する", () => {
    expect(selectionAfterScroll(0, 6, 6, 0)).toBe(11);
    expect(selectionAfterScroll(6, 0, 6, 11)).toBe(0);
    expect(selectionAfterScroll(0, 0, 6, 3)).toBe(3);
  });
});
