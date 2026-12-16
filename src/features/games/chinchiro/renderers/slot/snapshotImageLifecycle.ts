export interface DisposableSkImage {
  dispose(): void;
}

const DEFERRED_DISPOSE_FALLBACK_MS = 64;
const disposedImages = new WeakSet<DisposableSkImage>();

export interface DeferredDisposeScheduler {
  readonly requestFrame?: (cb: () => void) => number;
  readonly cancelFrame?: (id: number) => void;
  readonly scheduleTimeout?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly cancelTimeout?: (id: ReturnType<typeof setTimeout>) => void;
}

export function disposeSnapshotImageOnce(image: DisposableSkImage | null | undefined): boolean {
  if (!image || disposedImages.has(image)) {
    return false;
  }
  disposedImages.add(image);
  try {
    image.dispose();
  } catch {
    return true;
  }
  return true;
}

function scheduleDeferredSnapshotDispose(
  image: DisposableSkImage | null | undefined,
  scheduler?: DeferredDisposeScheduler,
): void {
  if (!image || disposedImages.has(image)) {
    return;
  }
  const requestFrame =
    scheduler?.requestFrame ??
    (typeof globalThis.requestAnimationFrame === "function"
      ? (cb: () => void) => globalThis.requestAnimationFrame(cb)
      : undefined);
  const cancelFrame =
    scheduler?.cancelFrame ??
    (typeof globalThis.cancelAnimationFrame === "function"
      ? (id: number) => globalThis.cancelAnimationFrame(id)
      : undefined);
  const scheduleTimeout =
    scheduler?.scheduleTimeout ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const cancelTimeout =
    scheduler?.cancelTimeout ?? ((id: ReturnType<typeof setTimeout>) => clearTimeout(id));

  let frameId1: number | null = null;
  let frameId2: number | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let completed = false;

  const finalize = () => {
    if (completed) return;
    completed = true;
    if (frameId1 !== null && cancelFrame) {
      cancelFrame(frameId1);
      frameId1 = null;
    }
    if (frameId2 !== null && cancelFrame) {
      cancelFrame(frameId2);
      frameId2 = null;
    }
    if (timeoutId !== null) {
      cancelTimeout(timeoutId);
      timeoutId = null;
    }
    disposeSnapshotImageOnce(image);
  };

  // Skia Canvas が直前フレームの Picture 描画を終えるまで待ってから native SkImage を解放する
  timeoutId = scheduleTimeout(finalize, DEFERRED_DISPOSE_FALLBACK_MS);
  if (requestFrame) {
    frameId1 = requestFrame(() => {
      frameId1 = null;
      if (completed) return;
      frameId2 = requestFrame(() => {
        frameId2 = null;
        finalize();
      });
    });
  }
}

export interface SnapshotImageLifecycle<T extends DisposableSkImage> {
  readonly getCurrent: () => T | null;
  readonly replace: (nextImage: T | null) => T | null;
  readonly disposeImmediately: (image: T | null | undefined) => boolean;
  readonly clear: () => void;
}

export function createSnapshotImageLifecycle<T extends DisposableSkImage>(
  scheduler?: DeferredDisposeScheduler,
): SnapshotImageLifecycle<T> {
  let current: T | null = null;

  return {
    getCurrent: () => current,
    replace: (nextImage: T | null) => {
      const previous = current;
      if (previous === nextImage) {
        return current;
      }
      current = nextImage;
      if (previous !== null) {
        scheduleDeferredSnapshotDispose(previous, scheduler);
      }
      return current;
    },
    disposeImmediately: (image: T | null | undefined) => {
      if (image && image === current) {
        current = null;
      }
      return disposeSnapshotImageOnce(image);
    },
    clear: () => {
      const previous = current;
      current = null;
      if (previous !== null) {
        scheduleDeferredSnapshotDispose(previous, scheduler);
      }
    },
  };
}
