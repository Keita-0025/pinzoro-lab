import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import {
  resolveSlotSoundSource,
  type SlotSoundEffect,
} from "@/infrastructure/device/slotAudioSources.data";

export type { SlotSoundEffect };

export interface SlotSoundBank {
  readonly play: (effect: SlotSoundEffect) => void;
  readonly dispose: () => void;
}

let audioModeState: "idle" | "pending" | "ready" = "idle";

function configureSlotAudioMode(): void {
  if (audioModeState !== "idle") return;
  audioModeState = "pending";
  try {
    void Promise.resolve(
      setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: "mixWithOthers",
      }),
    )
      .then(() => {
        audioModeState = "ready";
      })
      .catch(() => {
        audioModeState = "idle";
      });
  } catch {
    audioModeState = "idle";
  }
}

function tryCreatePlayer(key: SlotSoundEffect): AudioPlayer | null {
  let player: AudioPlayer | null = null;
  try {
    player = createAudioPlayer(resolveSlotSoundSource(key));
    player.volume = key === "stop" ? 0.85 : 0.92;
    return player;
  } catch {
    if (player !== null) {
      safeRemovePlayer(player);
    }
    return null;
  }
}

function safeRemovePlayer(player: AudioPlayer): void {
  try {
    player.remove();
  } catch {
    return;
  }
}

function safePlayPlayer(player: AudioPlayer): void {
  try {
    player.play();
  } catch {
    return;
  }
}

export function createSlotSoundBank(): SlotSoundBank {
  const players = new Map<SlotSoundEffect, AudioPlayer>();
  const playVersions = new Map<SlotSoundEffect, number>();
  let disposed = false;

  return {
    play(effect: SlotSoundEffect): void {
      if (disposed) return;
      configureSlotAudioMode();
      let player = players.get(effect);
      if (!player) {
        const created = tryCreatePlayer(effect);
        if (created === null) return;
        players.set(effect, created);
        player = created;
      }
      const nextVersion = (playVersions.get(effect) ?? 0) + 1;
      playVersions.set(effect, nextVersion);
      const isCurrent = () => !disposed && playVersions.get(effect) === nextVersion;
      try {
        void Promise.resolve(player.seekTo(0))
          .then(() => {
            if (isCurrent()) safePlayPlayer(player);
          })
          .catch(() => {
            if (isCurrent()) safePlayPlayer(player);
          });
      } catch {
        if (isCurrent()) safePlayPlayer(player);
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const player of players.values()) {
        safeRemovePlayer(player);
      }
      players.clear();
      playVersions.clear();
    },
  };
}
