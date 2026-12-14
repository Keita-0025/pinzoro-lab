import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";

type SlotSoundEffect =
  | "lever"
  | "stop"
  | "tenpai"
  | "vita_trigger"
  | "vita_miss"
  | "pinzoro_freeze"
  | "win";

export interface SlotSoundBank {
  readonly play: (effect: SlotSoundEffect) => void;
  readonly dispose: () => void;
}

const SOUND_SOURCES: Readonly<Record<SlotSoundEffect, number>> = {
  lever: require("../../../assets/sounds/slot/lever.wav"),
  stop: require("../../../assets/sounds/slot/stop.wav"),
  tenpai: require("../../../assets/sounds/slot/tenpai.wav"),
  vita_trigger: require("../../../assets/sounds/slot/vita_trigger.wav"),
  vita_miss: require("../../../assets/sounds/slot/vita_miss.wav"),
  pinzoro_freeze: require("../../../assets/sounds/slot/pinzoro_freeze.wav"),
  win: require("../../../assets/sounds/slot/win.wav"),
};

const SOUND_KEYS: readonly SlotSoundEffect[] = [
  "lever",
  "stop",
  "tenpai",
  "vita_trigger",
  "vita_miss",
  "pinzoro_freeze",
  "win",
];

let audioModeState: "idle" | "pending" | "ready" = "idle";

function configureSlotAudioMode(): void {
  if (audioModeState !== "idle") return;
  audioModeState = "pending";
  void setAudioModeAsync({
    playsInSilentMode: true,
    interruptionMode: "mixWithOthers",
  })
    .then(() => {
      audioModeState = "ready";
    })
    .catch(() => {
      audioModeState = "idle";
    });
}

function tryCreatePlayer(key: SlotSoundEffect): AudioPlayer | null {
  try {
    const player = createAudioPlayer(SOUND_SOURCES[key]);
    player.volume = key === "stop" ? 0.85 : 0.92;
    return player;
  } catch {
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
  configureSlotAudioMode();
  const players = new Map<SlotSoundEffect, AudioPlayer>();
  let disposed = false;

  for (const key of SOUND_KEYS) {
    const player = tryCreatePlayer(key);
    if (player !== null) {
      players.set(key, player);
    }
  }

  return {
    play(effect: SlotSoundEffect): void {
      if (disposed) return;
      const player = players.get(effect);
      if (!player) return;
      try {
        void player
          .seekTo(0)
          .then(() => {
            if (!disposed) safePlayPlayer(player);
          })
          .catch(() => {
            if (!disposed) safePlayPlayer(player);
          });
      } catch {
        return;
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const player of players.values()) {
        safeRemovePlayer(player);
      }
      players.clear();
    },
  };
}
