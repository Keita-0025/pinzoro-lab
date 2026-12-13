import { describe, expect, it } from "vitest";
import {
  parseSessionSettings,
  safeParseSessionSettings,
} from "@/infrastructure/db/sessionSettings.schema";

describe("parseSessionSettings", () => {
  it("空オブジェクトからデフォルト設定を補完する", () => {
    expect(parseSessionSettings({})).toEqual({
      gameType: "chinchiro",
      initialChips: 1000,
      baseBet: 100,
      maxRolls: 3,
      allowVita: false,
      vitaTriggerRate: 0.15,
      chipTheme: "classic",
    });
  });

  it("gameTypeにblackjackを指定してパースできる", () => {
    expect(parseSessionSettings({ gameType: "blackjack" }).gameType).toBe("blackjack");
  });

  it("不正なベット額や確率値・未対応ゲーム種別で例外を送出する", () => {
    expect(() => parseSessionSettings({ baseBet: 0 })).toThrow();
    expect(() => parseSessionSettings({ baseBet: "100" })).toThrow();
    expect(() => parseSessionSettings({ vitaTriggerRate: 1.5 })).toThrow();
    expect(() => parseSessionSettings({ gameType: "poker" })).toThrow();
  });

  it("safeParseSessionSettingsは壊れた設定でも例外を出さずデフォルトへフォールバックする", () => {
    expect(safeParseSessionSettings({ baseBet: 250 }).baseBet).toBe(250);
    expect(safeParseSessionSettings({ baseBet: 0 })).toEqual(parseSessionSettings({}));
    expect(safeParseSessionSettings("broken")).toEqual(parseSessionSettings({}));
    expect(safeParseSessionSettings(null)).toEqual(parseSessionSettings({}));
  });
});
