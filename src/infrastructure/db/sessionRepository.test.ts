import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { supabaseSessionRepository } from "./sessionRepository";

vi.mock("expo-crypto", () => ({}));
vi.mock("@/infrastructure/supabase/client", () => ({ getSupabaseClient: () => client }));

const id = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const request = vi.fn<typeof fetch>();
const client = createClient("https://example.invalid", "test", {
  global: { fetch: request },
  auth: { persistSession: false, autoRefreshToken: false },
});
const session = {
  id,
  mode: "online",
  status: "finished",
  invite_code: null,
  host_user_id: id,
  created_at: "2026-12-14",
  ended_at: null,
  settings_json: {},
};
const participants = [id, other].map((pid, i) => ({
  id: pid,
  session_id: id,
  user_id: pid,
  seat_order: i,
  display_name: "ゲスト",
  initial_chips: 1000,
  added_chips: 0,
  current_chips: 1000,
}));
const round = {
  session_id: id,
  game_type: "blackjack",
  result_json: { chipDeltas: { [other]: 100, [id]: -100 } },
};
async function history(rows: unknown[], sessions: unknown[] = [session]) {
  request.mockImplementation(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/sessions")) return Response.json(sessions);
    if (url.pathname.endsWith("/session_participants")) return Response.json(participants);
    const offset = Number(url.searchParams.get("offset"));
    return Response.json(rows.slice(offset, offset + Number(url.searchParams.get("limit"))));
  });
  return supabaseSessionRepository.listUserSessionHistory(id);
}

it("取得上限を超える履歴も局順と参加者順を維持する", async () => {
  const [item] = await history(
    Array.from({ length: 620 }, (_, i) => ({ ...round, round_no: i + 1 })),
  );
  expect(item?.rounds).toHaveLength(620);
  expect(item?.rounds[619]).toEqual({ gameType: "blackjack", deltas: [-100, 100] });
});
it("途中や末尾の局が壊れている場合は最終収支だけを残す", async () => {
  for (const rows of [
    [{ ...round, round_no: 2 }],
    [
      { ...round, round_no: 1 },
      { ...round, round_no: 2, result_json: null },
    ],
  ]) {
    const [item] = await history(rows);
    expect(item?.participants).toHaveLength(2);
    expect(item?.rounds).toEqual([]);
  }
});
it("1台回しは保存した増減を復元し、旧履歴は内訳を推測しない", async () => {
  const replay = [{ gameType: "chinchiro", deltas: [100, -100] }];
  const local = { ...session, mode: "local" };
  const result = await history(
    [],
    [
      { ...local, settings_json: { replay } },
      { ...local, id: other },
    ],
  );
  expect(result.map((item) => item.rounds)).toEqual([replay, []]);
});

it("ページの境界で進行中の対戦に局が増えても、終了済みの最終局を残す", async () => {
  const rows = [id, other].flatMap((session_id) =>
    Array.from({ length: 500 }, (_, i) => ({ ...round, session_id, round_no: i + 1 })),
  );
  request.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/sessions"))
      return Response.json([
        { ...session, status: "playing" },
        { ...session, id: other },
      ]);
    if (url.pathname.endsWith("/session_participants"))
      return Response.json([
        ...participants,
        ...participants.map((p) => ({ ...p, session_id: other })),
      ]);
    const offset = Number(url.searchParams.get("offset"));
    if (offset === 500 && rows.length === 1000) rows.splice(500, 0, { ...round, round_no: 501 });
    const page = rows.slice(offset, offset + Number(url.searchParams.get("limit")));
    const total = new Headers(init?.headers).get("prefer")?.includes("count=exact")
      ? rows.length
      : "*";
    return Response.json(page, {
      headers: { "Content-Range": `${offset}-${offset + page.length - 1}/${total}` },
    });
  });
  const result = await supabaseSessionRepository.listUserSessionHistory(id);
  expect(result.map((item) => item.rounds.length)).toEqual([501, 500]);
});
