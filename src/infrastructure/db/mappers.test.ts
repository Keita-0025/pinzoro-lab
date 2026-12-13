import { describe, expect, it } from "vitest";
import {
  parseParticipantRow,
  parseRoomEvent,
  parseSessionRow,
  parseUserRow,
} from "@/infrastructure/db/mappers";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("DB boundary mappers", () => {
  it("ユーザー行をIDaaS疎結合なドメイン型へ変換する", () => {
    const user = parseUserRow({
      id: UUID_1,
      auth_provider: "supabase",
      auth_subject: "sub-abc",
      display_name: "ケイタ",
      friend_code: "PNZ123",
      avatar_url: null,
      created_at: "2026-12-12T00:00:00Z",
    });

    expect(user).toEqual({
      id: UUID_1,
      authProvider: "supabase",
      authSubject: "sub-abc",
      displayName: "ケイタ",
      friendCode: "PNZ123",
      avatarUrl: null,
      createdAt: "2026-12-12T00:00:00Z",
    });
  });

  it("セッション行のsettings_jsonをデフォルト補完付きで変換する", () => {
    const session = parseSessionRow({
      id: UUID_1,
      mode: "online",
      status: "waiting",
      invite_code: "AB12CD",
      host_user_id: UUID_2,
      settings_json: { baseBet: 200 },
      created_at: "2026-12-12T00:00:00Z",
      ended_at: null,
    });

    expect(session.settings.baseBet).toBe(200);
    expect(session.settings.initialChips).toBe(1000);
    expect(session.settings.allowVita).toBe(false);
  });

  it("1台回し未登録ゲスト（user_id = null）の参加行を変換できる", () => {
    const participant = parseParticipantRow({
      id: UUID_1,
      session_id: UUID_2,
      user_id: null,
      display_name: "タロウ",
      seat_order: 1,
      initial_chips: 1000,
      added_chips: 500,
      current_chips: 1200,
    });

    expect(participant.userId).toBeNull();
    expect(participant.addedChips).toBe(500);
  });

  it("Realtime Broadcastイベントの妥当性を検証し不正値を拒否する", () => {
    const event = parseRoomEvent({
      type: "ROLL_COMPLETED",
      actorParticipantId: UUID_1,
      dice: [1, 1, 1],
    });
    expect(event.type).toBe("ROLL_COMPLETED");

    expect(() =>
      parseRoomEvent({
        type: "ROLL_COMPLETED",
        actorParticipantId: UUID_1,
        dice: [1, 1, 7],
      }),
    ).toThrow();
  });

  it("ブラックジャック・ゲーム切替イベントを検証し不正値を拒否する", () => {
    const bjAction = parseRoomEvent({
      type: "BLACKJACK_ACTION",
      actorParticipantId: UUID_1,
      action: "HIT",
    });
    expect(bjAction.type).toBe("BLACKJACK_ACTION");

    const gameChanged = parseRoomEvent({
      type: "GAME_CHANGED",
      gameType: "blackjack",
    });
    expect(gameChanged.type).toBe("GAME_CHANGED");

    expect(() =>
      parseRoomEvent({
        type: "BLACKJACK_ROUND_STARTED",
        roundNo: 1,
        cycleNo: 1,
        deck: [{ suit: "spades", rank: 14 }],
      }),
    ).toThrow();
  });
});
