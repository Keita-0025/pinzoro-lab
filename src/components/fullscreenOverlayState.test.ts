import { describe, expect, it } from "vitest";
import { formatRuntimeErrorSummary } from "@/components/errorBoundaryModel";
import {
  type FullscreenOverlayEntry,
  MAX_OVERLAY_AUTO_DISMISS_MS,
  MIN_OVERLAY_AUTO_DISMISS_MS,
  removeFullscreenOverlayEntry,
  resolveSafeOverlayAutoDismissMs,
  resolveVisibleFullscreenOverlayEntries,
  upsertFullscreenOverlayEntry,
} from "@/components/fullscreenOverlayState";

describe("fullscreenOverlayState", () => {
  it("連続12回のマウント・更新・アンマウントでポータル残存や重複が起きない", () => {
    let entries: readonly FullscreenOverlayEntry<string>[] = [];

    for (let i = 1; i <= 12; i += 1) {
      const id = `cutin-${i}`;
      entries = upsertFullscreenOverlayEntry(entries, id, `v1-${i}`, "/local/play");
      expect(entries).toEqual([{ id, node: `v1-${i}`, scope: "/local/play" }]);

      entries = upsertFullscreenOverlayEntry(entries, id, `v2-${i}`, "/local/play");
      expect(entries).toEqual([{ id, node: `v2-${i}`, scope: "/local/play" }]);

      entries = removeFullscreenOverlayEntry(entries, id);
      expect(entries).toEqual([]);
    }
  });

  it("複数オーバーレイの順序を維持し同一参照更新と未登録ID削除を冪等に扱う", () => {
    let entries: readonly FullscreenOverlayEntry<string>[] = [];
    const onErrorA = () => undefined;
    entries = upsertFullscreenOverlayEntry(entries, "a", "node-a", "/local/play", {
      label: "カットイン演出",
      onError: onErrorA,
    });
    entries = upsertFullscreenOverlayEntry(entries, "b", "node-b", "/local/play");

    const sameRef = upsertFullscreenOverlayEntry(entries, "a", "node-a", "/local/play", {
      label: "カットイン演出",
      onError: onErrorA,
    });
    expect(sameRef).toBe(entries);

    const optionsOnlyUpdated = upsertFullscreenOverlayEntry(entries, "a", "node-a", "/local/play", {
      label: "カットイン演出(更新)",
      onError: onErrorA,
    });
    expect(optionsOnlyUpdated).not.toBe(entries);
    expect(optionsOnlyUpdated[0]).toEqual({
      id: "a",
      node: "node-a",
      scope: "/local/play",
      label: "カットイン演出(更新)",
      onError: onErrorA,
    });

    const updated = upsertFullscreenOverlayEntry(entries, "a", "node-a2", "/local/play", {
      label: "カットイン演出2",
      onError: onErrorA,
    });
    expect(updated).toEqual([
      {
        id: "a",
        node: "node-a2",
        scope: "/local/play",
        label: "カットイン演出2",
        onError: onErrorA,
      },
      { id: "b", node: "node-b", scope: "/local/play" },
    ]);

    const missingRemoved = removeFullscreenOverlayEntry(updated, "missing");
    expect(missingRemoved).toBe(updated);

    const afterFirstRemoved = removeFullscreenOverlayEntry(updated, "a");
    expect(afterFirstRemoved).toEqual([{ id: "b", node: "node-b", scope: "/local/play" }]);
    expect(removeFullscreenOverlayEntry(afterFirstRemoved, "b")).toEqual([]);
  });

  it("別画面へ遷移した際に背面画面のオーバーレイが前面画面の入力を遮断せずスコープも乗っ取らない", () => {
    let entries: readonly FullscreenOverlayEntry<string>[] = [];
    const onError = () => undefined;
    entries = upsertFullscreenOverlayEntry(entries, "slot-cutin", "cutin-v1", "/local/play", {
      label: "カットイン",
      onError,
    });

    expect(resolveVisibleFullscreenOverlayEntries(entries, "/local/play")).toHaveLength(1);
    expect(resolveVisibleFullscreenOverlayEntries(entries, "/auth/callback")).toEqual([]);
    expect(resolveVisibleFullscreenOverlayEntries(entries, "/profile")).toEqual([]);

    entries = upsertFullscreenOverlayEntry(entries, "slot-cutin", "cutin-v2", "/auth/callback", {
      label: "カットイン更新",
      onError,
    });
    expect(entries[0]?.scope).toBe("/local/play");
    expect(resolveVisibleFullscreenOverlayEntries(entries, "/auth/callback")).toEqual([]);
    expect(resolveVisibleFullscreenOverlayEntries(entries, "/local/play")).toEqual([
      {
        id: "slot-cutin",
        node: "cutin-v2",
        scope: "/local/play",
        label: "カットイン更新",
        onError,
      },
    ]);

    entries = removeFullscreenOverlayEntry(entries, "slot-cutin");
    expect(entries).toEqual([]);
  });

  it("非有限値や32bit上限超過のdurationMsを安全なnullへ変換し通常値はクランプする", () => {
    expect(resolveSafeOverlayAutoDismissMs(null)).toBeNull();
    expect(resolveSafeOverlayAutoDismissMs(Number.NaN)).toBeNull();
    expect(resolveSafeOverlayAutoDismissMs(Number.POSITIVE_INFINITY)).toBeNull();
    expect(resolveSafeOverlayAutoDismissMs(Number.NEGATIVE_INFINITY)).toBeNull();
    expect(resolveSafeOverlayAutoDismissMs(Number.MAX_SAFE_INTEGER)).toBeNull();
    expect(resolveSafeOverlayAutoDismissMs(MAX_OVERLAY_AUTO_DISMISS_MS + 1)).toBeNull();

    expect(resolveSafeOverlayAutoDismissMs(-50)).toBe(MIN_OVERLAY_AUTO_DISMISS_MS);
    expect(resolveSafeOverlayAutoDismissMs(0)).toBe(MIN_OVERLAY_AUTO_DISMISS_MS);
    expect(resolveSafeOverlayAutoDismissMs(1120.4)).toBe(1120);
    expect(resolveSafeOverlayAutoDismissMs(MAX_OVERLAY_AUTO_DISMISS_MS)).toBe(
      MAX_OVERLAY_AUTO_DISMISS_MS,
    );
  });

  it("formatRuntimeErrorSummaryはエラー詳細を安全な短い要約へ整形する", () => {
    expect(formatRuntimeErrorSummary(new TypeError("fn is not a function"))).toBe(
      "TypeError: fn is not a function",
    );
    expect(formatRuntimeErrorSummary("  行1\n  行2  ")).toBe("行1 行2");
    expect(formatRuntimeErrorSummary(new Error("   "))).toBe("Error:");
    expect(formatRuntimeErrorSummary(null)).toBe("予期しない表示エラーが発生しました");

    const longMessage = "x".repeat(220);
    const formatted = formatRuntimeErrorSummary(longMessage);
    expect(formatted.length).toBe(160);
    expect(formatted.endsWith("…")).toBe(true);
  });
});
