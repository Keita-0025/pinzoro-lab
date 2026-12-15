import { describe, expect, it } from "vitest";
import type { ActiveRound } from "@/domain/games/activeRound";
import {
  resolveSubmittedRollAttempt,
  resolveTrackedRoundForSnapshot,
  type TrackedActiveRound,
} from "@/domain/games/chinchiro/onlineRollSync";
import { applyRollToRound, createChinchiroRound } from "@/domain/games/chinchiro/roundState";

type ChinchiroActiveRound = Extract<ActiveRound, { readonly gameType: "chinchiro" }>;

function makeActiveChinchiro(parentId = "p1"): ChinchiroActiveRound {
  return {
    gameType: "chinchiro",
    state: createChinchiroRound({
      parentId,
      childIds: parentId === "p1" ? ["p2", "p3"] : ["p1", "p3"],
      baseBet: 100,
    }),
  };
}

describe("onlineRollSync", () => {
  it("精算直後にDBのroundCountが増えてもSETTLED画面を維持し、進行中ラウンドの局ズレは新局へ更新する", () => {
    const round1Chinchiro = makeActiveChinchiro("p1");
    const round1Active: TrackedActiveRound = { roundNo: 1, round: round1Chinchiro };
    const keptActive = resolveTrackedRoundForSnapshot(
      round1Active,
      { sessionStatus: "playing", gameType: "chinchiro", roundCount: 0 },
      () => makeActiveChinchiro("p2"),
    );
    expect(keptActive).toBe(round1Active);

    const settledRound1: TrackedActiveRound = {
      roundNo: 1,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(round1Chinchiro.state, [1, 1, 1]),
      },
    };
    const keptAfterDbIncrement = resolveTrackedRoundForSnapshot(
      settledRound1,
      { sessionStatus: "playing", gameType: "chinchiro", roundCount: 1 },
      () => makeActiveChinchiro("p2"),
    );
    expect(keptAfterDbIncrement).toBe(settledRound1);

    const replacedStaleActive = resolveTrackedRoundForSnapshot(
      round1Active,
      { sessionStatus: "playing", gameType: "chinchiro", roundCount: 1 },
      () => makeActiveChinchiro("p2"),
    );
    expect(replacedStaleActive?.roundNo).toBe(2);
    expect(replacedStaleActive?.round.state.parentId).toBe("p2");

    const clearedAfterFinish = resolveTrackedRoundForSnapshot(
      settledRound1,
      { sessionStatus: "finished", gameType: "chinchiro", roundCount: 1 },
      () => makeActiveChinchiro("p2"),
    );
    expect(clearedAfterFinish).toBeNull();
  });

  it("ロール送信時のattemptKeyを厳密検証し、空文字・不正形式・他者ID・精算済みラウンドを拒否する", () => {
    const chinchiroRound = makeActiveChinchiro("p1");
    const tracked: TrackedActiveRound = { roundNo: 2, round: chinchiroRound };

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "p1",
        trackedRound: tracked,
        attemptKey: "2:p1:0",
      }),
    ).toEqual({ roundNo: 2, actorParticipantId: "p1", rollIndex: 0 });

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "p1",
        trackedRound: tracked,
      }),
    ).toEqual({ roundNo: 2, actorParticipantId: "p1", rollIndex: 0 });

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "p1",
        trackedRound: tracked,
        attemptKey: "",
      }),
    ).toBeNull();

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "p1",
        trackedRound: tracked,
        attemptKey: "2:p2:0",
      }),
    ).toBeNull();

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "p1",
        trackedRound: tracked,
        attemptKey: "broken",
      }),
    ).toBeNull();

    const settled: TrackedActiveRound = {
      roundNo: 2,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(chinchiroRound.state, [1, 1, 1]),
      },
    };
    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "p1",
        trackedRound: settled,
        attemptKey: "2:p1:0",
      }),
    ).toBeNull();

    expect(
      resolveSubmittedRollAttempt({
        selfParticipantId: "spectator",
        trackedRound: tracked,
      }),
    ).toBeNull();
  });

  it("expectedLineupと一致する進行中ラウンドは維持し、食い違う古い端末は確定メンバーへ再構築する", () => {
    const round2Active: TrackedActiveRound = {
      roundNo: 2,
      cycleNo: 1,
      round: makeActiveChinchiro("p1"),
    };

    const keptSameLineup = resolveTrackedRoundForSnapshot(
      round2Active,
      {
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 1,
        expectedLineup: { parentId: "p1", childIds: ["p2", "p3"] },
        nextCycleNo: 1,
      },
      () => makeActiveChinchiro("p2"),
    );
    expect(keptSameLineup).toBe(round2Active);

    const rebuiltForAuthoritativeLineup = resolveTrackedRoundForSnapshot(
      round2Active,
      {
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 1,
        expectedLineup: { parentId: "p2", childIds: ["p1", "p3"] },
        nextCycleNo: 2,
      },
      () => makeActiveChinchiro("p2"),
    );
    expect(rebuiltForAuthoritativeLineup?.roundNo).toBe(2);
    expect(rebuiltForAuthoritativeLineup?.cycleNo).toBe(2);
    expect(rebuiltForAuthoritativeLineup?.round.state.parentId).toBe("p2");

    const settledRound1: TrackedActiveRound = {
      roundNo: 1,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(makeActiveChinchiro("p1").state, [1, 1, 1]),
      },
    };
    const advancedFromDbLineup = resolveTrackedRoundForSnapshot(
      settledRound1,
      {
        sessionStatus: "playing",
        gameType: "chinchiro",
        roundCount: 1,
        expectedLineup: { parentId: "p2", childIds: ["p1", "p3"] },
        nextCycleNo: 1,
      },
      () => makeActiveChinchiro("p2"),
    );
    expect(advancedFromDbLineup?.roundNo).toBe(2);
    expect(advancedFromDbLineup?.round.state.parentId).toBe("p2");
  });

  it("明示停止(isExplicitlyPaused)でDB精算済みのSETTLEDを解除し、DB未反映や通常精算時はSETTLEDを維持する", () => {
    const settledChinchiro: TrackedActiveRound = {
      roundNo: 1,
      cycleNo: 1,
      round: {
        gameType: "chinchiro",
        state: applyRollToRound(makeActiveChinchiro("p1").state, [1, 1, 1]),
      },
    };

    expect(
      resolveTrackedRoundForSnapshot(
        settledChinchiro,
        {
          sessionStatus: "playing",
          gameType: "chinchiro",
          roundCount: 1,
          isExplicitlyPaused: true,
        },
        () => null,
      ),
    ).toBeNull();

    expect(
      resolveTrackedRoundForSnapshot(
        settledChinchiro,
        {
          sessionStatus: "playing",
          gameType: "chinchiro",
          roundCount: 0,
          isExplicitlyPaused: true,
        },
        () => null,
      ),
    ).toBe(settledChinchiro);

    expect(
      resolveTrackedRoundForSnapshot(
        settledChinchiro,
        {
          sessionStatus: "playing",
          gameType: "chinchiro",
          roundCount: 1,
          isExplicitlyPaused: false,
        },
        () => null,
      ),
    ).toBe(settledChinchiro);
  });
});
