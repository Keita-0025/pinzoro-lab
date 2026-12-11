import { detectReach, type ReachType } from "@/domain/games/chinchiro/probability";
import type { ChinchiroHand, DiceRoll, DieValue } from "@/domain/games/chinchiro/rules";

export type PresentationCue =
  | { readonly type: "FREEZE" }
  | { readonly type: "REEL_STOP"; readonly reelIndex: 0 | 1 | 2; readonly value: DieValue }
  | { readonly type: "REACH_ALERT"; readonly reach: Exclude<ReachType, "NONE"> }
  | { readonly type: "VITA_CHANCE"; readonly reach: Exclude<ReachType, "NONE"> }
  | { readonly type: "CUT_IN"; readonly tier: "normal" | "hot" | "danger" }
  | { readonly type: "HAND_BANNER"; readonly hand: ChinchiroHand };

export interface PresentationOptions {
  readonly triggerVita: boolean;
  readonly triggerFreeze: boolean;
}

export function buildPresentationPlan(
  dice: DiceRoll,
  hand: ChinchiroHand,
  options: PresentationOptions,
): PresentationCue[] {
  const cues: PresentationCue[] = [];
  const reach = detectReach(dice[0], dice[1]);

  if (options.triggerFreeze && hand.kind === "PINZORO") {
    cues.push({ type: "FREEZE" });
  }

  cues.push({ type: "REEL_STOP", reelIndex: 0, value: dice[0] });
  cues.push({ type: "REEL_STOP", reelIndex: 1, value: dice[1] });

  if (reach !== "NONE") {
    cues.push({ type: "REACH_ALERT", reach });
    if (options.triggerVita) {
      cues.push({ type: "VITA_CHANCE", reach });
    } else if (reach === "PINZORO" || reach === "ARASHI") {
      cues.push({ type: "CUT_IN", tier: "hot" });
    } else if (reach === "HIFUMI") {
      cues.push({ type: "CUT_IN", tier: "danger" });
    }
  }

  cues.push({ type: "REEL_STOP", reelIndex: 2, value: dice[2] });
  cues.push({ type: "HAND_BANNER", hand });

  return cues;
}
