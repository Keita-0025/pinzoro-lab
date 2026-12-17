import { describe, expect, it } from "vitest";
import { formatContinueWithShortageSpectatorsLabel } from "@/features/session/shortageSpectateLabel";

describe("formatContinueWithShortageSpectatorsLabel", () => {
  const participants = [
    { id: "p1", displayName: "タロウ" },
    { id: "p2", displayName: "ハナコ" },
    { id: "p3", displayName: "ジロウ" },
  ] as const;

  it("不足者が1名で表示名が見つかる場合は名前付きラベルを返す", () => {
    expect(
      formatContinueWithShortageSpectatorsLabel({
        shortageParticipantIds: ["p2"],
        participants,
        continuingPlayerCount: 3,
      }),
    ).toBe("ハナコを観戦にして残り3人で続行");
  });

  it("不足者が複数名の場合は汎用ラベルを返す", () => {
    expect(
      formatContinueWithShortageSpectatorsLabel({
        shortageParticipantIds: ["p1", "p2"],
        participants,
        continuingPlayerCount: 2,
      }),
    ).toBe("不足メンバーを観戦にして残り2人で続行");
  });

  it("不足者が1名でも参加者一覧に名前が見つからない場合や空文字・空白のみの場合は汎用ラベルを返す", () => {
    expect(
      formatContinueWithShortageSpectatorsLabel({
        shortageParticipantIds: ["unknown"],
        participants,
        continuingPlayerCount: 2,
      }),
    ).toBe("不足メンバーを観戦にして残り2人で続行");

    expect(
      formatContinueWithShortageSpectatorsLabel({
        shortageParticipantIds: ["p4"],
        participants: [...participants, { id: "p4", displayName: "" }],
        continuingPlayerCount: 2,
      }),
    ).toBe("不足メンバーを観戦にして残り2人で続行");

    expect(
      formatContinueWithShortageSpectatorsLabel({
        shortageParticipantIds: ["p5"],
        participants: [...participants, { id: "p5", displayName: "  \t　 " }],
        continuingPlayerCount: 2,
      }),
    ).toBe("不足メンバーを観戦にして残り2人で続行");
  });

  it("表示名の前後に空白がある場合はトリムした名前付きラベルを返す", () => {
    expect(
      formatContinueWithShortageSpectatorsLabel({
        shortageParticipantIds: ["p6"],
        participants: [...participants, { id: "p6", displayName: " ハナコ " }],
        continuingPlayerCount: 3,
      }),
    ).toBe("ハナコを観戦にして残り3人で続行");
  });
});
