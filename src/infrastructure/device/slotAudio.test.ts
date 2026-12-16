import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SlotSoundEffect } from "@/infrastructure/device/slotAudioSources.data";

interface FakeAudioPlayer {
  volume: number;
  seekTo: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

const SOURCE_IDS: Readonly<Record<SlotSoundEffect, number>> = {
  lever: 101,
  stop: 102,
  tenpai: 103,
  vita_trigger: 104,
  vita_miss: 105,
  pinzoro_freeze: 106,
  win: 107,
};

const { createAudioPlayerMock, resolveSlotSoundSourceMock, setAudioModeAsyncMock } = vi.hoisted(
  () => ({
    createAudioPlayerMock: vi.fn(),
    resolveSlotSoundSourceMock: vi.fn((key: SlotSoundEffect) => SOURCE_IDS[key]),
    setAudioModeAsyncMock: vi.fn(),
  }),
);

vi.mock("expo-audio", () => ({
  createAudioPlayer: createAudioPlayerMock,
  setAudioModeAsync: setAudioModeAsyncMock,
}));

vi.mock("@/infrastructure/device/slotAudioSources.data", () => ({
  resolveSlotSoundSource: resolveSlotSoundSourceMock,
}));

function makeFakePlayer(): FakeAudioPlayer {
  return {
    volume: 1,
    seekTo: vi.fn(async () => undefined),
    play: vi.fn(),
    remove: vi.fn(),
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("createSlotSoundBank", () => {
  beforeEach(() => {
    vi.resetModules();
    createAudioPlayerMock.mockReset();
    resolveSlotSoundSourceMock.mockClear();
    setAudioModeAsyncMock.mockReset();
    setAudioModeAsyncMock.mockResolvedValue(undefined);
  });

  it("生成直後はオーディオモード設定・アセット解決・プレイヤー作成を一切実行しない", async () => {
    const { createSlotSoundBank } = await import("./slotAudio");
    createSlotSoundBank();

    expect(setAudioModeAsyncMock).not.toHaveBeenCalled();
    expect(resolveSlotSoundSourceMock).not.toHaveBeenCalled();
    expect(createAudioPlayerMock).not.toHaveBeenCalled();
  });

  it("初回playで要求された1本のみ生成してキャッシュ再利用する", async () => {
    let resolveAudioMode: () => void = () => undefined;
    setAudioModeAsyncMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAudioMode = resolve;
        }),
    );
    const leverPlayer = makeFakePlayer();
    const stopPlayer = makeFakePlayer();
    createAudioPlayerMock.mockReturnValueOnce(leverPlayer).mockReturnValueOnce(stopPlayer);

    const { createSlotSoundBank } = await import("./slotAudio");
    const bank = createSlotSoundBank();

    bank.play("lever");
    bank.play("stop");
    expect(setAudioModeAsyncMock).toHaveBeenCalledTimes(1);
    expect(setAudioModeAsyncMock).toHaveBeenCalledWith({
      playsInSilentMode: true,
      interruptionMode: "mixWithOthers",
    });

    resolveAudioMode();
    await flushMicrotasks();

    expect(resolveSlotSoundSourceMock).toHaveBeenCalledTimes(2);
    expect(createAudioPlayerMock).toHaveBeenCalledTimes(2);
    expect(createAudioPlayerMock).toHaveBeenNthCalledWith(1, SOURCE_IDS.lever);
    expect(createAudioPlayerMock).toHaveBeenNthCalledWith(2, SOURCE_IDS.stop);
    expect(leverPlayer.volume).toBe(0.92);
    expect(stopPlayer.volume).toBe(0.85);
    expect(leverPlayer.seekTo).toHaveBeenCalledWith(0);
    expect(leverPlayer.play).toHaveBeenCalledTimes(1);
    expect(stopPlayer.play).toHaveBeenCalledTimes(1);

    bank.play("lever");
    await flushMicrotasks();

    expect(setAudioModeAsyncMock).toHaveBeenCalledTimes(1);
    expect(createAudioPlayerMock).toHaveBeenCalledTimes(2);
    expect(leverPlayer.play).toHaveBeenCalledTimes(2);
  });

  it("同一効果音の連続play時は最新世代のseek完了分のみ再生する", async () => {
    let resolveFirstSeek: () => void = () => undefined;
    let resolveSecondSeek: () => void = () => undefined;
    const stopPlayer = makeFakePlayer();
    stopPlayer.seekTo
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveFirstSeek = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSecondSeek = resolve;
          }),
      );
    createAudioPlayerMock.mockReturnValueOnce(stopPlayer);

    const { createSlotSoundBank } = await import("./slotAudio");
    const bank = createSlotSoundBank();

    bank.play("stop");
    bank.play("stop");

    resolveFirstSeek();
    await flushMicrotasks();
    expect(stopPlayer.play).not.toHaveBeenCalled();

    resolveSecondSeek();
    await flushMicrotasks();
    expect(stopPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("dispose時は生成済みプレイヤーのみremoveし、以降のplayや待機中seekの解決・拒否は無操作となる", async () => {
    let resolveLeverSeek: () => void = () => undefined;
    let rejectStopSeek: (err: Error) => void = () => undefined;
    const leverPlayer = makeFakePlayer();
    const stopPlayer = makeFakePlayer();
    leverPlayer.seekTo.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveLeverSeek = resolve;
        }),
    );
    stopPlayer.seekTo.mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectStopSeek = reject;
        }),
    );
    createAudioPlayerMock.mockReturnValueOnce(leverPlayer).mockReturnValueOnce(stopPlayer);

    const { createSlotSoundBank } = await import("./slotAudio");
    const bank = createSlotSoundBank();

    bank.play("lever");
    bank.play("stop");
    bank.dispose();
    bank.dispose();
    resolveLeverSeek();
    rejectStopSeek(new Error("seek aborted"));
    await flushMicrotasks();

    expect(leverPlayer.remove).toHaveBeenCalledTimes(1);
    expect(stopPlayer.remove).toHaveBeenCalledTimes(1);
    expect(leverPlayer.play).not.toHaveBeenCalled();
    expect(stopPlayer.play).not.toHaveBeenCalled();

    bank.play("win");
    await flushMicrotasks();

    expect(createAudioPlayerMock).toHaveBeenCalledTimes(2);
    expect(setAudioModeAsyncMock).toHaveBeenCalledTimes(1);
  });

  it("setAudioModeAsync・createAudioPlayer・volume設定・seekTo・play・removeの例外をすべて吸収しリークしない", async () => {
    setAudioModeAsyncMock
      .mockImplementationOnce(() => {
        throw new Error("sync mode failed");
      })
      .mockRejectedValueOnce(new Error("async mode failed"));
    createAudioPlayerMock.mockImplementationOnce(() => {
      throw new Error("create failed");
    });

    const volumeErrorPlayer = makeFakePlayer();
    Object.defineProperty(volumeErrorPlayer, "volume", {
      set() {
        throw new Error("volume setter failed");
      },
    });

    const brokenPlayer = makeFakePlayer();
    brokenPlayer.seekTo.mockRejectedValueOnce(new Error("seek failed"));
    brokenPlayer.play.mockImplementation(() => {
      throw new Error("play failed");
    });
    brokenPlayer.remove.mockImplementation(() => {
      throw new Error("remove failed");
    });

    const healthyPlayer = makeFakePlayer();
    healthyPlayer.seekTo.mockImplementationOnce(() => {
      throw new Error("sync seek failed");
    });

    createAudioPlayerMock
      .mockReturnValueOnce(volumeErrorPlayer)
      .mockReturnValueOnce(brokenPlayer)
      .mockReturnValueOnce(healthyPlayer);

    const { createSlotSoundBank } = await import("./slotAudio");
    const bank = createSlotSoundBank();

    expect(() => bank.play("lever")).not.toThrow();
    await flushMicrotasks();
    expect(setAudioModeAsyncMock).toHaveBeenCalledTimes(1);

    expect(() => bank.play("lever")).not.toThrow();
    await flushMicrotasks();
    expect(setAudioModeAsyncMock).toHaveBeenCalledTimes(2);
    expect(volumeErrorPlayer.remove).toHaveBeenCalledTimes(1);

    expect(() => bank.play("lever")).not.toThrow();
    await flushMicrotasks();
    expect(setAudioModeAsyncMock).toHaveBeenCalledTimes(3);
    expect(brokenPlayer.play).toHaveBeenCalledTimes(1);

    expect(() => bank.play("win")).not.toThrow();
    await flushMicrotasks();
    expect(healthyPlayer.play).toHaveBeenCalledTimes(1);

    expect(() => bank.dispose()).not.toThrow();
    expect(brokenPlayer.remove).toHaveBeenCalledTimes(1);
    expect(healthyPlayer.remove).toHaveBeenCalledTimes(1);
  });

  it("200スピン相当の連続再生でもプレイヤー数は効果音種別数(7本)を超えずdisposeで全解放される", async () => {
    const createdPlayers: FakeAudioPlayer[] = [];
    createAudioPlayerMock.mockImplementation(() => {
      const player = makeFakePlayer();
      createdPlayers.push(player);
      return player;
    });

    const { createSlotSoundBank } = await import("./slotAudio");
    const bank = createSlotSoundBank();
    const effects: readonly SlotSoundEffect[] = [
      "lever",
      "stop",
      "tenpai",
      "vita_trigger",
      "vita_miss",
      "pinzoro_freeze",
      "win",
    ];

    for (let spin = 0; spin < 200; spin += 1) {
      const effect = effects[spin % effects.length];
      if (!effect) continue;
      bank.play("lever");
      bank.play("stop");
      bank.play("stop");
      bank.play(effect);
      bank.play("stop");
    }
    await flushMicrotasks();

    expect(createdPlayers).toHaveLength(effects.length);
    bank.dispose();
    for (const player of createdPlayers) {
      expect(player.remove).toHaveBeenCalledTimes(1);
    }
  });
});
