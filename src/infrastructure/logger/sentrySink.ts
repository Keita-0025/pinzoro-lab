import type { LogEntry, LogSink } from "@/infrastructure/logger/logger";

export interface ParsedSentryDsn {
  readonly storeUrl: string;
  readonly publicKey: string;
}

export function parseSentryDsn(dsn: string): ParsedSentryDsn | null {
  try {
    const parsed = new URL(dsn.trim());
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, "");
    if (!publicKey || !projectId || !/^\d+$/.test(projectId)) {
      return null;
    }
    return {
      storeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`,
      publicKey,
    };
  } catch {
    return null;
  }
}

export function createSentryLogSink(dsn: string | undefined): LogSink {
  const parsed = dsn ? parseSentryDsn(dsn) : null;
  if (!parsed) {
    return { write: () => undefined };
  }

  return {
    write(entry: LogEntry) {
      if (entry.level === "info") return;

      const errorDetail =
        entry.error instanceof Error
          ? { name: entry.error.name, message: entry.error.message, stack: entry.error.stack }
          : entry.error !== undefined
            ? { raw: String(entry.error) }
            : undefined;

      void fetch(parsed.storeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=pinzoro-lab/1.0`,
        },
        body: JSON.stringify({
          level: entry.level,
          message: entry.message,
          platform: "javascript",
          extra: {
            ...entry.context,
            ...(errorDetail ? { error: errorDetail } : {}),
          },
        }),
      }).catch(() => undefined);
    },
  };
}
