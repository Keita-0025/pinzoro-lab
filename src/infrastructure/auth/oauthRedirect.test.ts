import { describe, expect, it } from "vitest";
import { extractAuthParams, normalizeOAuthRedirectUri } from "@/infrastructure/auth/oauthRedirect";

describe("normalizeOAuthRedirectUri", () => {
  it("Supabase GoTrue が拒否する LAN 生IPv4 の Expo Go URI を localhost へ正規化する", () => {
    expect(normalizeOAuthRedirectUri("exp://192.168.1.7:8081/--/auth/callback")).toBe(
      "exp://localhost:8081/--/auth/callback",
    );
  });

  it("トンネルホスト名や本番カスタムスキームはそのまま維持する", () => {
    expect(normalizeOAuthRedirectUri("exp://abc.exp.direct/--/auth/callback")).toBe(
      "exp://abc.exp.direct/--/auth/callback",
    );
    expect(normalizeOAuthRedirectUri("pinzoro-lab://auth/callback")).toBe(
      "pinzoro-lab://auth/callback",
    );
  });
});

describe("extractAuthParams", () => {
  it("PKCE コールバック URL から code を抽出する", () => {
    expect(extractAuthParams("exp://localhost:8081/--/auth/callback?code=pkce_123")).toEqual({
      code: "pkce_123",
      accessToken: null,
      refreshToken: null,
    });
  });

  it("Implicit ハッシュフラグメントからトークンを抽出する", () => {
    expect(
      extractAuthParams(
        "pinzoro-lab://auth/callback#access_token=acc_1&refresh_token=ref_2&token_type=bearer",
      ),
    ).toEqual({
      code: null,
      accessToken: "acc_1",
      refreshToken: "ref_2",
    });
  });
});
