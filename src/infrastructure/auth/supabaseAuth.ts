import type { SupabaseClient, User } from "@supabase/supabase-js";
import * as AuthSession from "expo-auth-session";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import {
  extractAuthParams,
  hasOAuthCallbackPayload,
  normalizeOAuthRedirectUri,
} from "@/infrastructure/auth/oauthRedirect";
import type { AuthPort } from "@/infrastructure/auth/types";
import { type AppUserRecord, parseUserRow } from "@/infrastructure/db/mappers";
import { appLogger } from "@/infrastructure/logger/appLogger";
import { getSupabaseClient, isSupabaseConfigured } from "@/infrastructure/supabase/client";

WebBrowser.maybeCompleteAuthSession();

const FRIEND_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let inFlightSignIn = false;
let lastHandledCode: string | null = null;

function generateFriendCode(length = 8): string {
  const bytes = Crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => FRIEND_CODE_ALPHABET[b % FRIEND_CODE_ALPHABET.length]).join("");
}

function deriveInitialDisplayName(authUser: User): string {
  const metaName = authUser.user_metadata?.full_name ?? authUser.user_metadata?.name;
  if (typeof metaName === "string" && metaName.trim().length > 0) {
    return metaName.trim().slice(0, 24);
  }
  return "研究員";
}

function deriveAvatarUrl(authUser: User): string | null {
  const avatar = authUser.user_metadata?.avatar_url ?? authUser.user_metadata?.picture;
  return typeof avatar === "string" && avatar.startsWith("http") ? avatar : null;
}

async function ensureAppUser(client: SupabaseClient, authUser: User): Promise<AppUserRecord> {
  const existing = await client
    .from("users")
    .select("*")
    .eq("auth_subject", authUser.id)
    .maybeSingle();

  if (existing.error) {
    throw new Error(existing.error.message);
  }
  if (existing.data) {
    return parseUserRow(existing.data);
  }

  const inserted = await client
    .from("users")
    .insert({
      auth_provider: "supabase",
      auth_subject: authUser.id,
      display_name: deriveInitialDisplayName(authUser),
      friend_code: generateFriendCode(),
      avatar_url: deriveAvatarUrl(authUser),
    })
    .select("*")
    .single();

  if (inserted.error) {
    throw new Error(inserted.error.message);
  }
  return parseUserRow(inserted.data);
}

async function exchangeCallbackCode(client: SupabaseClient, code: string): Promise<AppUserRecord> {
  if (code === lastHandledCode) {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      throw new Error(error?.message ?? "認証済みユーザーの取得に失敗しました");
    }
    return ensureAppUser(client, data.user);
  }

  lastHandledCode = code;
  const exchanged = await client.auth.exchangeCodeForSession(code);
  if (exchanged.error || !exchanged.data.user) {
    lastHandledCode = null;
    throw new Error(exchanged.error?.message ?? "セッション交換に失敗しました");
  }
  return ensureAppUser(client, exchanged.data.user);
}

async function finalizeCallbackSession(
  client: SupabaseClient,
  callbackUrl: string,
): Promise<AppUserRecord> {
  const { code, accessToken, refreshToken, errorDescription } = extractAuthParams(callbackUrl);
  if (errorDescription) {
    throw new Error(errorDescription);
  }

  if (code) {
    return exchangeCallbackCode(client, code);
  }

  if (accessToken && refreshToken) {
    const restored = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (restored.error || !restored.data.user) {
      throw new Error(restored.error?.message ?? "セッション設定に失敗しました");
    }
    return ensureAppUser(client, restored.data.user);
  }

  throw new Error("認証コールバックからトークンを取得できませんでした");
}

export const supabaseAuthPort: AuthPort = {
  isConfigured: isSupabaseConfigured,

  async getCurrentUser() {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return ensureAppUser(client, data.user);
  },

  async signInWithGoogle() {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error("Supabase の環境変数が設定されていません");
    }

    inFlightSignIn = true;
    try {
      const redirectTo = normalizeOAuthRedirectUri(
        AuthSession.makeRedirectUri({ path: "auth/callback", preferLocalhost: true }),
      );
      const { data, error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          skipBrowserRedirect: true,
        },
      });
      if (error || !data.url) {
        throw new Error(error?.message ?? "GoogleログインURLの生成に失敗しました");
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== "success") {
        return null;
      }

      return await finalizeCallbackSession(client, result.url);
    } finally {
      inFlightSignIn = false;
    }
  },

  async completeOAuthCallbackUrl(callbackUrl: string) {
    if (inFlightSignIn || !hasOAuthCallbackPayload(callbackUrl)) {
      return null;
    }
    const client = getSupabaseClient();
    if (!client) {
      throw new Error("Supabase の環境変数が設定されていません");
    }
    return finalizeCallbackSession(client, callbackUrl);
  },

  async updateDisplayName(displayName: string) {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error("Supabase の環境変数が設定されていません");
    }
    const trimmed = displayName.trim();
    if (trimmed.length === 0) {
      throw new Error("表示名を入力してください");
    }
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user) {
      throw new Error("ログインが必要です");
    }
    const updated = await client
      .from("users")
      .update({ display_name: trimmed.slice(0, 24) })
      .eq("auth_subject", authData.user.id)
      .select("*")
      .single();

    if (updated.error) {
      throw new Error(updated.error.message);
    }
    return parseUserRow(updated.data);
  },

  async signOut() {
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
  },

  onAuthStateChange(listener) {
    const client = getSupabaseClient();
    if (!client) {
      return () => undefined;
    }
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        listener(null);
        return;
      }
      void ensureAppUser(client, session.user)
        .then(listener)
        .catch((err: unknown) => {
          appLogger.error("認証状態変更時のユーザー同期に失敗しました", err);
          listener(null);
        });
    });
    return () => data.subscription.unsubscribe();
  },
};
