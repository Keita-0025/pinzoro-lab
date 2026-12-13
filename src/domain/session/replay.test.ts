import { describe, expect, it } from "vitest";
import { buildReplay, type ReplayRound } from "@/domain/session/replay";

describe("buildReplay", () => {
  it("空配列に対して空の集計とnullハイライトを返す", () => {
    expect(buildReplay([])).toEqual({
      counts: {},
      totals: [],
      win: null,
      loss: null,
    });
  });

  it("ゲーム種別ごとの局数・各局終了時の累計・最大勝ちと最大負けを集計する", () => {
    const rounds: readonly ReplayRound[] = [
      { gameType: "chinchiro", deltas: [200, -100, -100] },
      { gameType: "blackjack", deltas: [-300, 400, -100] },
      { gameType: "chinchiro", deltas: [100, -200, 100] },
    ];

    expect(buildReplay(rounds)).toEqual({
      counts: { chinchiro: 2, blackjack: 1 },
      totals: [
        [200, -100, -100],
        [-100, 300, -200],
        [0, 100, -100],
      ],
      win: { index: 1, player: 1, delta: 400 },
      loss: { index: 1, player: 0, delta: -300 },
    });
  });

  it("最大勝ち・最大負けが同点の場合は最初に出た局と参加者を優先する", () => {
    const rounds: readonly ReplayRound[] = [
      { gameType: "chinchiro", deltas: [300, -200, -200] },
      { gameType: "blackjack", deltas: [-200, 300, 300] },
    ];

    const result = buildReplay(rounds);
    expect(result.win).toEqual({ index: 0, player: 0, delta: 300 });
    expect(result.loss).toEqual({ index: 0, player: 1, delta: -200 });
  });

  it("deltaが0の要素は最大勝ち・最大負けの対象から除外する", () => {
    expect(buildReplay([{ gameType: "chinchiro", deltas: [0, 0, 0] }])).toEqual({
      counts: { chinchiro: 1 },
      totals: [[0, 0, 0]],
      win: null,
      loss: null,
    });

    const onlyPositive = buildReplay([{ gameType: "chinchiro", deltas: [0, 150, 150] }]);
    expect(onlyPositive.win).toEqual({ index: 0, player: 1, delta: 150 });
    expect(onlyPositive.loss).toBeNull();

    const onlyNegative = buildReplay([{ gameType: "blackjack", deltas: [0, -150, -150] }]);
    expect(onlyNegative.win).toBeNull();
    expect(onlyNegative.loss).toEqual({ index: 0, player: 1, delta: -150 });
  });

  it("参加人数が局ごとに不揃いな場合や空deltasでも累計と集計を破綻させない", () => {
    const jagged = buildReplay([
      { gameType: "chinchiro", deltas: [100, -100] },
      { gameType: "blackjack", deltas: [50, -20, -30] },
    ]);
    expect(jagged.totals).toEqual([
      [100, -100, 0],
      [150, -120, -30],
    ]);

    const emptyPlayers = buildReplay([{ gameType: "chinchiro", deltas: [] }]);
    expect(emptyPlayers).toEqual({
      counts: { chinchiro: 1 },
      totals: [[]],
      win: null,
      loss: null,
    });
  });

  it("入力配列を変更せず各局の累計を独立した配列として返す", () => {
    const rounds: ReplayRound[] = [
      { gameType: "chinchiro", deltas: [100, -100] },
      { gameType: "chinchiro", deltas: [50, -50] },
    ];
    const result = buildReplay(rounds);
    expect(result.totals[0]).not.toBe(result.totals[1]);
    expect(rounds[0]?.deltas).toEqual([100, -100]);
  });
});
