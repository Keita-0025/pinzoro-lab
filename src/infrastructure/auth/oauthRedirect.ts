export function normalizeOAuthRedirectUri(rawUri: string): string {
  return rawUri.replace(/^exp:\/\/(?:\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/, "exp://localhost$1$2");
}

export function extractAuthParams(callbackUrl: string): {
  readonly code: string | null;
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
} {
  const parsed = new URL(callbackUrl);
  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  return {
    code: parsed.searchParams.get("code"),
    accessToken: hashParams.get("access_token"),
    refreshToken: hashParams.get("refresh_token"),
  };
}
