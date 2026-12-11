import { describe, expect, it } from "vitest";
import { createLogger, type LogEntry, type LogSink } from "@/infrastructure/logger/logger";

describe("createLogger", () => {
  it("登録した複数Sinkすべてにログを配信する", () => {
    const sinkAEntries: LogEntry[] = [];
    const sinkBEntries: LogEntry[] = [];

    const sinkA: LogSink = { write: (entry) => sinkAEntries.push(entry) };
    const sinkB: LogSink = { write: (entry) => sinkBEntries.push(entry) };

    const logger = createLogger([sinkA, sinkB]);
    logger.error("精算エラー", new Error("boom"), { sessionId: "s-1" });

    expect(sinkAEntries).toHaveLength(1);
    expect(sinkBEntries).toHaveLength(1);
    expect(sinkAEntries[0]?.message).toBe("精算エラー");
    expect(sinkBEntries[0]?.context).toEqual({ sessionId: "s-1" });
  });
});
