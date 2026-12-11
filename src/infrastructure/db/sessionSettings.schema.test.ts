import { describe, expect, it } from "vitest";
import { parseSessionSettings } from "@/infrastructure/db/sessionSettings.schema";

describe("parseSessionSettings", () => {
  it("空オブジェクトからデフォルト設定を補完する", () => {
    expect(parseSessionSettings({})).toEqual({
      initialChips: 1000,
      baseBet: 100,
      maxRolls: 3,
      allowVita: false,
      vitaTriggerRate: 0.15,
      chipTheme: "classic",
    });
  });

  it("不正なベット額や確率値で例外を送出する", () => {
    expect(() => parseSessionSettings({ baseBet: 0 })).toThrow();
    expect(() => parseSessionSettings({ baseBet: "100" })).toThrow();
    expect(() => parseSessionSettings({ vitaTriggerRate: 1.5 })).toThrow();
  });
});
