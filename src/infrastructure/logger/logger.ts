type LogLevel = "info" | "warn" | "error";

export interface LogEntry {
  readonly level: LogLevel;
  readonly message: string;
  readonly context?: Record<string, unknown>;
  readonly error?: unknown;
}

export interface LogSink {
  write(entry: LogEntry): void;
}

export interface Logger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, error?: unknown, context?: Record<string, unknown>): void;
}

export function createLogger(sinks: readonly LogSink[]): Logger {
  const emit = (entry: LogEntry) => {
    for (const sink of sinks) {
      sink.write(entry);
    }
  };

  return {
    info: (message, context) => emit({ level: "info", message, context }),
    warn: (message, context) => emit({ level: "warn", message, context }),
    error: (message, error, context) => emit({ level: "error", message, error, context }),
  };
}
