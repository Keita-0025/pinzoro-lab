export type SlotSoundEffect =
  | "lever"
  | "stop"
  | "tenpai"
  | "vita_trigger"
  | "vita_miss"
  | "pinzoro_freeze"
  | "win";

export function resolveSlotSoundSource(key: SlotSoundEffect): number {
  switch (key) {
    case "lever":
      return require("../../../assets/sounds/slot/lever.wav");
    case "stop":
      return require("../../../assets/sounds/slot/stop.wav");
    case "tenpai":
      return require("../../../assets/sounds/slot/tenpai.wav");
    case "vita_trigger":
      return require("../../../assets/sounds/slot/vita_trigger.wav");
    case "vita_miss":
      return require("../../../assets/sounds/slot/vita_miss.wav");
    case "pinzoro_freeze":
      return require("../../../assets/sounds/slot/pinzoro_freeze.wav");
    case "win":
      return require("../../../assets/sounds/slot/win.wav");
  }
}
