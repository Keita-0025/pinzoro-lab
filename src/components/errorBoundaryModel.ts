const MAX_SUMMARY_LENGTH = 160;
const FALLBACK_SUMMARY = "予期しない表示エラーが発生しました";

function extractRawErrorText(error: unknown): string {
  if (error instanceof Error) {
    const prefix = error.name ? `${error.name}: ` : "";
    return `${prefix}${error.message}`.trim();
  }
  if (typeof error === "string") {
    return error.trim();
  }
  return "";
}

export function formatRuntimeErrorSummary(error: unknown): string {
  const normalized = extractRawErrorText(error).replace(/\s+/g, " ").trim();
  if (normalized.length === 0) {
    return FALLBACK_SUMMARY;
  }
  if (normalized.length <= MAX_SUMMARY_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_SUMMARY_LENGTH - 1)}…`;
}
