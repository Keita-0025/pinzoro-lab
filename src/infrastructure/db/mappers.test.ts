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
      type: "REEL_STOPPED",
      actorParticipantId: UUID_1,
      reelIndex: 2,
      value: 6,
    });
    expect(event.type).toBe("REEL_STOPPED");

    expect(() =>
      parseRoomEvent({
        type: "REEL_STOPPED",
        actorParticipantId: UUID_1,
        reelIndex: 2,
        value: 7,
      }),
    ).toThrow();
  });
});
