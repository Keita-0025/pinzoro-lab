import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUTIN_KINDS } from "@/domain/games/chinchiro/cutin.data";
import { FREEZE_PATTERNS } from "@/domain/games/chinchiro/freeze.data";

const { impactAsyncMock, notificationAsyncMock } = vi.hoisted(() => ({
  impactAsyncMock: vi.fn(),
  notificationAsyncMock: vi.fn(),
}));

vi.mock("expo-haptics", () => ({
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
  impactAsync: impactAsyncMock,
  notificationAsync: notificationAsyncMock,
}));

describe("haptics endurance and exception safety", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    impactAsyncMock.mockReset();
    notificationAsyncMock.mockReset();
    impactAsyncMock.mockResolvedValue(undefined);
    notificationAsyncMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("同期・非同期の例外を吸収し200回連続キャンセル後にタイマーを残さない", async () => {
    impactAsyncMock
      .mockImplementationOnce(() => {
        throw new Error("sync impact error");
      })
      .mockRejectedValueOnce(new Error("async impact error"))
      .mockResolvedValue(undefined);
    notificationAsyncMock
      .mockImplementationOnce(() => {
        throw new Error("sync notify error");
      })
      .mockRejectedValueOnce(new Error("async notify error"))
      .mockResolvedValue(undefined);

    const haptics = await import("./haptics");
    const cleanups: (() => void)[] = [];

    for (let i = 0; i < 200; i += 1) {
      const kind = CUTIN_KINDS[i % CUTIN_KINDS.length];
      const pattern = FREEZE_PATTERNS[i % FREEZE_PATTERNS.length];
      if (!kind || !pattern) continue;
      expect(() => {
        cleanups.push(haptics.playCutinHaptic(kind));
        cleanups.push(haptics.playFreezeHaptic(pattern, i % 5 === 0));
        cleanups.push(haptics.playLeverPullHaptic());
        cleanups.push(haptics.playTenpaiHaptic());
        cleanups.push(haptics.playVitaTriggerHaptic());
        cleanups.push(haptics.playFreezeAutoStopHaptic((i % 3) as 0 | 1 | 2, i % 4 === 0));
        cleanups.push(haptics.playStartScreenHipJiggleHaptic());
        haptics.playReelStopHaptic(i % 2 === 0);
        haptics.playVitaMissHaptic();
      }).not.toThrow();

      for (const cleanup of cleanups) {
        cleanup();
        cleanup();
      }
      cleanups.length = 0;
    }

    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("遅延タイマーの完走時に全ステップとonCompleteが発火してタイマーが0へ収束する", async () => {
    const haptics = await import("./haptics");
    let completedCount = 0;
    const onDone = () => {
      completedCount += 1;
    };

    haptics.playLeverPullHaptic(onDone);
    haptics.playTenpaiHaptic(onDone);
    haptics.playVitaTriggerHaptic(onDone);
    haptics.playFreezeHaptic("shatter", false, onDone);
    haptics.playFreezeAutoStopHaptic(2, false, onDone);
    const hipCancel = haptics.playStartScreenHipJiggleHaptic();

    expect(vi.getTimerCount()).toBeGreaterThan(0);
    vi.advanceTimersByTime(5_000);
    hipCancel();

    expect(completedCount).toBe(5);
    expect(vi.getTimerCount()).toBe(0);
    expect(impactAsyncMock.mock.calls.length).toBeGreaterThan(10);
    expect(notificationAsyncMock.mock.calls.length).toBeGreaterThanOrEqual(1);
  });
});
