import { describe, expect, it } from "vitest";
import { parseSentryDsn } from "@/infrastructure/logger/sentrySink";

describe("parseSentryDsn", () => {
  it("有効なSentry DSNからStore URLと公開鍵を抽出する", () => {
    expect(parseSentryDsn("https://abc123@o12345.ingest.sentry.io/67890")).toEqual({
      storeUrl: "https://o12345.ingest.sentry.io/api/67890/store/",
      publicKey: "abc123",
    });
  });

  it("不正なDSNの場合はnullを返す", () => {
    expect(parseSentryDsn("not-a-url")).toBeNull();
    expect(parseSentryDsn("https://example.com/no-key")).toBeNull();
    expect(parseSentryDsn("https://key@example.com/not-numeric")).toBeNull();
  });
});
