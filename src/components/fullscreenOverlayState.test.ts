import { describe, expect, it } from "vitest";
import {
  type FullscreenOverlayEntry,
  MAX_OVERLAY_AUTO_DISMISS_MS,
  MIN_OVERLAY_AUTO_DISMISS_MS,
  removeFullscreenOverlayEntry,
  resolveSafeOverlayAutoDismissMs,
  upsertFullscreenOverlayEntry,
} from "@/components/fullscreenOverlayState";

describe("fullscreenOverlayState", () => {
  it("連続12回のマウント・更新・アンマウントでポータル残存や重複が起きない", () => {
    let entries: readonly FullscreenOverlayEntry<string>[] = [];

    for (let i = 1; i <= 12; i += 1) {
      const id = `cutin-${i}`;
      entries = upsertFullscreenOverlayEntry(entries, id, `v1-${i}`);
      expect(entries).toEqual([{ id, node: `v1-${i}` }]);

      entries = upsertFullscreenOverlayEntry(entries, id, `v2-${i}`);
      expect(entries).toEqual([{ id, node: `v2-${i}` }]);

      entries = removeFullscreenOverlayEntry(entries, id);
      expect(entries).toEqual([]);
    }
  });

  it("複数オーバーレイの順序を維持し同一参照更新と未登録ID削除を冪等に扱う", () => {
    let entries: readonly FullscreenOverlayEntry<string>[] = [];
    entries = upsertFullscreenOverlayEntry(entries, "a", "node-a");
    entries = upsertFullscreenOverlayEntry(entries, "b", "node-b");

    const sameRef = upsertFullscreenOverlayEntry(entries, "a", "node-a");
    expect(sameRef).toBe(entries);

    const updated = upsertFullscreenOverlayEntry(entries, "a", "node-a2");
    expect(updated).toEqual([
      { id: "a", node: "node-a2" },
      { id: "b", node: "node-b" },
    ]);

    const missingRemoved = removeFullscreenOverlayEntry(updated, "missing");
    expect(missingRemoved).toBe(updated);

    const afterFirstRemoved = removeFullscreenOverlayEntry(updated, "a");
    expect(afterFirstRemoved).toEqual([{ id: "b", node: "node-b" }]);
    expect(removeFullscreenOverlayEntry(afterFirstRemoved, "b")).toEqual([]);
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
});
