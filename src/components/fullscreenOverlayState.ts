export interface FullscreenOverlayEntry<T> {
  readonly id: string;
  readonly node: T;
  readonly scope: string | null;
}

export const MIN_OVERLAY_AUTO_DISMISS_MS = 100;
export const MAX_OVERLAY_AUTO_DISMISS_MS = 2_147_483_647;

export function upsertFullscreenOverlayEntry<T>(
  entries: readonly FullscreenOverlayEntry<T>[],
  id: string,
  node: T,
  scope: string | null = null,
): readonly FullscreenOverlayEntry<T>[] {
  const existingIndex = entries.findIndex((entry) => entry.id === id);
  if (existingIndex < 0) {
    return [...entries, { id, node, scope }];
  }
  const existing = entries[existingIndex];
  const resolvedScope = existing?.scope ?? scope;
  if (existing?.node === node && existing.scope === resolvedScope) {
    return entries;
  }
  return entries.map((entry, index) =>
    index === existingIndex ? { id, node, scope: resolvedScope } : entry,
  );
}

export function removeFullscreenOverlayEntry<T>(
  entries: readonly FullscreenOverlayEntry<T>[],
  id: string,
): readonly FullscreenOverlayEntry<T>[] {
  if (!entries.some((entry) => entry.id === id)) {
    return entries;
  }
  return entries.filter((entry) => entry.id !== id);
}

export function resolveVisibleFullscreenOverlayEntries<T>(
  entries: readonly FullscreenOverlayEntry<T>[],
  activeScope: string | null,
): readonly FullscreenOverlayEntry<T>[] {
  if (activeScope === null || entries.length === 0) {
    return entries;
  }
  return entries.filter((entry) => entry.scope === null || entry.scope === activeScope);
}

export function resolveSafeOverlayAutoDismissMs(durationMs: number | null): number | null {
  if (durationMs === null || !Number.isFinite(durationMs)) {
    return null;
  }
  if (durationMs > MAX_OVERLAY_AUTO_DISMISS_MS) {
    return null;
  }
  return Math.max(MIN_OVERLAY_AUTO_DISMISS_MS, Math.round(durationMs));
}
