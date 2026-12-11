import { createLogger, type LogSink } from "@/infrastructure/logger/logger";
import { createSentryLogSink } from "@/infrastructure/logger/sentrySink";

const consoleSink: LogSink = {
  write(entry) {
    if (entry.level === "error") {
      console.error(entry.message, entry.error ?? "", entry.context ?? "");
      return;
    }
    if (entry.level === "warn") {
      console.warn(entry.message, entry.context ?? "");
      return;
    }
    console.log(entry.message, entry.context ?? "");
  },
};

export const appLogger = createLogger([
  consoleSink,
  createSentryLogSink(process.env.EXPO_PUBLIC_SENTRY_DSN),
]);
