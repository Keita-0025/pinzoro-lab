export function normalizeOAuthRedirectUri(rawUri: string): string {
  return rawUri.replace(/^exp:\/\/(?:\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/, "exp://localhost$1$2");
}

export interface ExtractedAuthParams {
  readonly code: string | null;
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
  readonly errorDescription: string | null;
}

export function extractAuthParams(callbackUrl: string): ExtractedAuthParams {
  const parsed = new URL(callbackUrl);
  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  const errorDescription =
    parsed.searchParams.get("error_description") ??
    hashParams.get("error_description") ??
    parsed.searchParams.get("error") ??
    hashParams.get("error");

  return {
    code: parsed.searchParams.get("code"),
    accessToken: hashParams.get("access_token"),
    refreshToken: hashParams.get("refresh_token"),
    errorDescription,
  };
}

export function hasOAuthCallbackPayload(callbackUrl: string): boolean {
  try {
    const parsed = new URL(callbackUrl);
    const routePath = `${parsed.host}${parsed.pathname}`.replace(/\/+$/, "");
    if (!routePath.endsWith("auth/callback")) {
      return false;
    }
    const params = extractAuthParams(callbackUrl);
    return Boolean(params.code || params.accessToken || params.errorDescription);
  } catch {
    return false;
  }
}
