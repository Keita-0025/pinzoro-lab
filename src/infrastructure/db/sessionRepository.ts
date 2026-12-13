import * as Crypto from "expo-crypto";
import type { ReplayRound } from "@/domain/session/replay";
import type { GameType } from "@/domain/session/session";
import {
  type AppUserRecord,
  type ParsedSessionHistoryRow,
  type ParticipantRecord,
  parseParticipantRow,
  parseSessionRow,
  parseSettingsReplay,
  type SessionRecord,
  type SessionRoundRecord,
  safeParseParticipantRow,
  safeParseSessionHistoryRow,
  safeParseSessionRoundRow,
  toOnlineReplayRounds,
} from "@/infrastructure/db/mappers";
import type { SessionSettings } from "@/infrastructure/db/sessionSettings.schema";
import { getSupabaseClient } from "@/infrastructure/supabase/client";

const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const HISTORY_SESSION_LIMIT = 30;
const ROUNDS_PAGE_SIZE = 500;

function generateInviteCode(length = 6): string {
  const bytes = Crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => INVITE_CODE_ALPHABET[b % INVITE_CODE_ALPHABET.length]).join("");
}

export interface RoomSnapshot {
  readonly session: SessionRecord;
  readonly participants: readonly ParticipantRecord[];
  readonly roundCount: number;
}

export interface SessionHistoryItem {
  readonly session: SessionRecord;
  readonly participants: readonly ParticipantRecord[];
  readonly rounds: readonly ReplayRound[];
}

export interface CreateOnlineRoomInput {
  readonly hostUser: AppUserRecord;
  readonly gameType?: GameType;
  readonly initialChips: number;
  readonly baseBet: number;
}

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("Supabase の環境変数が設定されていません");
  }
  return client;
}

async function fetchOnlineSessionRounds(
  client: ReturnType<typeof requireClient>,
  onlineSessionIds: readonly string[],
  retryOnChange = true,
): Promise<readonly unknown[]> {
  if (onlineSessionIds.length === 0) return [];

  const rows: unknown[] = [];
  let total: number | null = null;

  do {
    const res = await client
      .from("session_rounds")
      .select("session_id, game_type, round_no, result_json", { count: "exact" })
      .in("session_id", [...onlineSessionIds])
      .order("session_id", { ascending: true })
      .order("round_no", { ascending: true })
      .range(rows.length, rows.length + ROUNDS_PAGE_SIZE - 1);

    if (res.error) return [];

    if (total !== null && res.count !== total) {
      return retryOnChange ? fetchOnlineSessionRounds(client, onlineSessionIds, false) : [];
    }
    total ??= res.count;
    if (!res.data?.length) break;
    rows.push(...res.data);
  } while (total === null || rows.length < total);
  return total !== null && rows.length !== total ? [] : rows;
}

export const supabaseSessionRepository = {
  async createOnlineRoom(input: CreateOnlineRoomInput): Promise<SessionRecord> {
    const client = requireClient();
    const inviteCode = generateInviteCode();

    const created = await client
      .from("sessions")
      .insert({
        mode: "online",
        status: "waiting",
        invite_code: inviteCode,
        host_user_id: input.hostUser.id,
        settings_json: {
          gameType: input.gameType ?? "chinchiro",
          initialChips: input.initialChips,
          baseBet: input.baseBet,
          maxRolls: 3,
          allowVita: false,
          vitaTriggerRate: 0,
          chipTheme: "classic",
        },
      })
      .select("*")
      .single();

    if (created.error) {
      throw new Error(created.error.message);
    }

    const session = parseSessionRow(created.data);
    const joinedHost = await client.from("session_participants").insert({
      session_id: session.id,
      user_id: input.hostUser.id,
      display_name: input.hostUser.displayName,
      seat_order: 0,
      initial_chips: input.initialChips,
      added_chips: 0,
      current_chips: input.initialChips,
    });

    if (joinedHost.error) {
      throw new Error(joinedHost.error.message);
    }

    return session;
  },

  async joinRoomByInviteCode(inviteCode: string): Promise<string> {
    const client = requireClient();
    const normalized = inviteCode.trim().toUpperCase();
    if (normalized.length === 0) {
      throw new Error("招待コードを入力してください");
    }

    const { data, error } = await client.rpc("join_session_by_invite_code", {
      p_invite_code: normalized,
    });
    if (error || typeof data !== "string") {
      throw new Error(error?.message ?? "ルームが見つかりませんでした");
    }
    return data;
  },

  async loadRoomSnapshot(sessionId: string): Promise<RoomSnapshot> {
    const client = requireClient();

    const [sessionRes, participantsRes, roundsRes] = await Promise.all([
      client.from("sessions").select("*").eq("id", sessionId).single(),
      client
        .from("session_participants")
        .select("*")
        .eq("session_id", sessionId)
        .order("seat_order", { ascending: true }),
      client
        .from("session_rounds")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId),
    ]);

    if (sessionRes.error) throw new Error(sessionRes.error.message);
    if (participantsRes.error) throw new Error(participantsRes.error.message);
    if (roundsRes.error) throw new Error(roundsRes.error.message);

    return {
      session: parseSessionRow(sessionRes.data),
      participants: (participantsRes.data ?? []).map(parseParticipantRow),
      roundCount: roundsRes.count ?? 0,
    };
  },

  async updateSessionStatus(
    sessionId: string,
    status: "playing" | "finished",
  ): Promise<SessionRecord> {
    const client = requireClient();
    const payload =
      status === "finished" ? { status, ended_at: new Date().toISOString() } : { status };
    const updated = await client
      .from("sessions")
      .update(payload)
      .eq("id", sessionId)
      .select("*")
      .single();

    if (updated.error) throw new Error(updated.error.message);
    return parseSessionRow(updated.data);
  },

  async updateSessionGameType(
    sessionId: string,
    currentSettings: SessionSettings,
    gameType: GameType,
  ): Promise<SessionRecord> {
    const client = requireClient();
    const updated = await client
      .from("sessions")
      .update({
        settings_json: {
          ...currentSettings,
          gameType,
        },
      })
      .eq("id", sessionId)
      .select("*")
      .single();

    if (updated.error) throw new Error(updated.error.message);
    return parseSessionRow(updated.data);
  },

  async recordOnlineRound(input: {
    readonly sessionId: string;
    readonly gameType: GameType;
    readonly cycleNo: number;
    readonly roundNo: number;
    readonly parentParticipantId: string;
    readonly chipDeltas: Readonly<Record<string, number>>;
    readonly participants: readonly ParticipantRecord[];
  }): Promise<void> {
    const client = requireClient();

    const roundInsert = await client.from("session_rounds").insert({
      session_id: input.sessionId,
      game_type: input.gameType,
      cycle_no: input.cycleNo,
      round_no: input.roundNo,
      parent_participant_id: input.parentParticipantId,
      result_json: { chipDeltas: input.chipDeltas },
    });
    if (roundInsert.error) throw new Error(roundInsert.error.message);

    const updates = input.participants
      .filter((p) => (input.chipDeltas[p.id] ?? 0) !== 0)
      .map((p) =>
        client
          .from("session_participants")
          .update({ current_chips: p.currentChips + (input.chipDeltas[p.id] ?? 0) })
          .eq("id", p.id),
      );

    const results = await Promise.all(updates);
    const failed = results.find((res) => res.error);
    if (failed?.error) throw new Error(failed.error.message);
  },

  async addChipsToParticipant(input: {
    readonly participantId: string;
    readonly nextAddedChips: number;
    readonly nextCurrentChips: number;
  }): Promise<void> {
    const client = requireClient();
    const updated = await client
      .from("session_participants")
      .update({
        added_chips: input.nextAddedChips,
        current_chips: input.nextCurrentChips,
      })
      .eq("id", input.participantId);

    if (updated.error) throw new Error(updated.error.message);
  },

  async saveLocalSessionHistory(input: {
    readonly hostUser: AppUserRecord;
    readonly settings: Record<string, unknown>;
    readonly participants: readonly {
      readonly displayName: string;
      readonly seatOrder: number;
      readonly initialChips: number;
      readonly addedChips: number;
      readonly currentChips: number;
    }[];
  }): Promise<string> {
    const client = requireClient();
    const now = new Date().toISOString();

    const created = await client
      .from("sessions")
      .insert({
        mode: "local",
        status: "finished",
        invite_code: null,
        host_user_id: input.hostUser.id,
        settings_json: input.settings,
        ended_at: now,
      })
      .select("id")
      .single();

    if (created.error || !created.data?.id) {
      throw new Error(created.error?.message ?? "ローカル履歴の保存に失敗しました");
    }

    const sessionId = String(created.data.id);
    const rows = input.participants.map((p, index) => ({
      session_id: sessionId,
      user_id: index === 0 ? input.hostUser.id : null,
      display_name: p.displayName,
      seat_order: p.seatOrder,
      initial_chips: p.initialChips,
      added_chips: p.addedChips,
      current_chips: p.currentChips,
    }));

    const inserted = await client.from("session_participants").insert(rows);
    if (inserted.error) throw new Error(inserted.error.message);
    return sessionId;
  },

  async listUserSessionHistory(userId: string): Promise<SessionHistoryItem[]> {
    const client = requireClient();

    const memberships = await client
      .from("session_participants")
      .select("session_id")
      .eq("user_id", userId);
    if (memberships.error) throw new Error(memberships.error.message);

    const sessionIds = Array.from(
      new Set((memberships.data ?? []).map((row) => String(row.session_id))),
    );
    if (sessionIds.length === 0) return [];

    const sessionsRes = await client
      .from("sessions")
      .select("*")
      .in("id", sessionIds)
      .order("created_at", { ascending: false })
      .limit(HISTORY_SESSION_LIMIT);
    if (sessionsRes.error) throw new Error(sessionsRes.error.message);

    const parsedSessions: ParsedSessionHistoryRow[] = [];
    for (const raw of sessionsRes.data ?? []) {
      const parsed = safeParseSessionHistoryRow(raw);
      if (parsed) parsedSessions.push(parsed);
    }
    if (parsedSessions.length === 0) return [];

    const targetSessionIds = parsedSessions.map(({ session }) => session.id);
    const onlineSessionIds = parsedSessions
      .filter(({ session }) => session.mode === "online")
      .map(({ session }) => session.id);

    const [participantsRes, rawRoundRows] = await Promise.all([
      client
        .from("session_participants")
        .select("*")
        .in("session_id", targetSessionIds)
        .order("seat_order", { ascending: true }),
      fetchOnlineSessionRounds(client, onlineSessionIds),
    ]);

    if (participantsRes.error) throw new Error(participantsRes.error.message);

    const participantsBySession = groupParticipantsBySession(participantsRes.data ?? []);
    const { roundsBySession, incomplete } = groupRoundsBySession(rawRoundRows);

    return parsedSessions.map(({ session, rawSettingsJson }) => {
      const participants = participantsBySession.get(session.id) ?? [];
      const rounds =
        session.mode === "online"
          ? toOnlineReplayRounds(
              incomplete.has(session.id) ? [] : (roundsBySession.get(session.id) ?? []),
              participants,
            )
          : parseSettingsReplay(rawSettingsJson, participants.length);
      return {
        session,
        participants,
        rounds,
      };
    });
  },
};

function groupParticipantsBySession(rawRows: readonly unknown[]): Map<string, ParticipantRecord[]> {
  const grouped = new Map<string, ParticipantRecord[]>();
  for (const raw of rawRows) {
    const parsed = safeParseParticipantRow(raw);
    if (!parsed) continue;
    const list = grouped.get(parsed.sessionId) ?? [];
    list.push(parsed);
    grouped.set(parsed.sessionId, list);
  }
  return grouped;
}

function groupRoundsBySession(rawRows: readonly unknown[]): {
  roundsBySession: Map<string, SessionRoundRecord[]>;
  incomplete: Set<string>;
} {
  const roundsBySession = new Map<string, SessionRoundRecord[]>();
  const incomplete = new Set<string>();
  for (const raw of rawRows) {
    const parsed = safeParseSessionRoundRow(raw);
    if (!parsed) {
      if (
        raw &&
        typeof raw === "object" &&
        "session_id" in raw &&
        typeof raw.session_id === "string"
      ) {
        incomplete.add(raw.session_id);
      }
      continue;
    }
    const list = roundsBySession.get(parsed.sessionId) ?? [];
    list.push(parsed);
    roundsBySession.set(parsed.sessionId, list);
  }
  return { roundsBySession, incomplete };
}
