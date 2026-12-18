import type { CutinTrigger } from "@/domain/games/chinchiro/cutin";
import { CUTIN_DEFINITIONS, type CutinKind } from "@/domain/games/chinchiro/cutin.data";
import { DEFAULT_SINGLE_BAND_PLACEMENT } from "@/domain/games/chinchiro/cutinStack";
import {
  FREEZE_RESPIN_MS_PER_FACE,
  type FreezePattern,
  type FreezeTiming,
} from "@/domain/games/chinchiro/freeze.data";
import { detectReach, type ReachType } from "@/domain/games/chinchiro/probability";
import type { ChinchiroHand, DiceRoll, DieValue } from "@/domain/games/chinchiro/rules";
import {
  getVitaTriggerRate,
  nextDieFace,
  prevDieFace,
  resolveVitaMsPerFace,
} from "@/domain/games/chinchiro/vita";
import type { VitaRuleMode } from "@/domain/games/chinchiro/vita.data";

export type ReelIndex = 0 | 1 | 2;
export type ReelRespinReason = "reversal" | "upgrade" | "freeze_override";

export type PresentationCue =
  | {
      readonly type: "FREEZE";
      readonly pattern: FreezePattern;
      readonly timing: FreezeTiming;
      readonly targetDice: DiceRoll;
      readonly silentDelayMs: number;
      readonly respinMsPerFace: number;
    }
  | {
      readonly type: "REEL_STOP";
      readonly reelIndex: ReelIndex;
      readonly value: DieValue;
      readonly stopOrderIndex: 0 | 1 | 2;
    }
  | ({ readonly type: "CUT_IN" } & CutinTrigger)
  | { readonly type: "REACH_ALERT"; readonly reach: Exclude<ReachType, "NONE"> }
  | {
      readonly type: "VITA_CHANCE";
      readonly reach: ReachType;
      readonly msPerFace: number;
      readonly mode: VitaRuleMode;
      readonly targetFaces: readonly DieValue[];
      readonly cutinKind: CutinKind | null;
    }
  | {
      readonly type: "VITA_MISS";
      readonly actualFace: DieValue;
      readonly targetFaces: readonly DieValue[];
      readonly mode: VitaRuleMode;
    }
  | {
      readonly type: "REEL_RESPIN";
      readonly reelIndices: readonly ReelIndex[];
      readonly reason: ReelRespinReason;
      readonly nextPlannedDice: DiceRoll;
      readonly msPerFace?: number;
    }
  | { readonly type: "HAND_BANNER"; readonly hand: ChinchiroHand };

export interface PresentationOptions {
  readonly triggerVita: boolean;
  readonly triggerFreeze: boolean;
}

function resolveReachVitaCue(
  first: DieValue,
  second: DieValue,
  reach: Exclude<ReachType, "NONE">,
  hand: ChinchiroHand,
): Extract<PresentationCue, { readonly type: "VITA_CHANCE" }> {
  const msPerFace = resolveVitaMsPerFace(hand);
  if (reach === "HIFUMI") {
    const danger = (6 - first - second) as DieValue;
    return {
      type: "VITA_CHANCE",
      reach,
      msPerFace,
      mode: "avoid",
      targetFaces: [prevDieFace(danger), danger, nextDieFace(danger)],
      cutinKind: null,
    };
  }
  if (reach === "PINZORO") {
    return {
      type: "VITA_CHANCE",
      reach,
      msPerFace,
      mode: "hit",
      targetFaces: [1],
      cutinKind: null,
    };
  }
  if (reach === "ARASHI") {
    return {
      type: "VITA_CHANCE",
      reach,
      msPerFace,
      mode: "hit",
      targetFaces: [first],
      cutinKind: null,
    };
  }
  const target = (15 - first - second) as DieValue;
  return {
    type: "VITA_CHANCE",
    reach,
    msPerFace,
    mode: "hit",
    targetFaces: [prevDieFace(target), target, nextDieFace(target)],
    cutinKind: null,
  };
}

function appendReachCues(
  cues: PresentationCue[],
  dice: DiceRoll,
  hand: ChinchiroHand,
  reach: Exclude<ReachType, "NONE">,
  triggerVita: boolean,
): void {
  cues.push({ type: "REACH_ALERT", reach });

  if (triggerVita) {
    cues.push(resolveReachVitaCue(dice[0], dice[1], reach, hand));
    return;
  }
  if (reach === "PINZORO" || reach === "ARASHI") {
    cues.push({
      type: "CUT_IN",
      kind: "red",
      timing: "after_second_stop",
      message: CUTIN_DEFINITIONS.red.repertoire[0],
      progressionMode: "single",
      steps: [
        {
          kind: "red",
          message: CUTIN_DEFINITIONS.red.repertoire[0],
          placement: DEFAULT_SINGLE_BAND_PLACEMENT,
        },
      ],
    });
    return;
  }
  if (reach === "HIFUMI") {
    cues.push({
      type: "CUT_IN",
      kind: "blood",
      timing: "after_second_stop",
      message: CUTIN_DEFINITIONS.blood.repertoire[0],
      progressionMode: "single",
      steps: [{ kind: "blood", message: CUTIN_DEFINITIONS.blood.repertoire[0], placement: null }],
    });
  }
}

export function buildPresentationPlan(
  dice: DiceRoll,
  hand: ChinchiroHand,
  options: PresentationOptions,
): PresentationCue[] {
  const cues: PresentationCue[] = [];
  const reach = detectReach(dice[0], dice[1]);
  const isFreeze = options.triggerFreeze && (hand.kind === "PINZORO" || hand.kind === "ARASHI");

  if (isFreeze) {
    cues.push({
      type: "FREEZE",
      pattern: "signature_kiss",
      timing: "spin_start",
      targetDice: dice,
      silentDelayMs: 0,
      respinMsPerFace: FREEZE_RESPIN_MS_PER_FACE,
    });
  }

  cues.push({ type: "REEL_STOP", reelIndex: 0, value: dice[0], stopOrderIndex: 0 });
  cues.push({ type: "REEL_STOP", reelIndex: 1, value: dice[1], stopOrderIndex: 1 });

  if (reach !== "NONE" && !isFreeze) {
    appendReachCues(cues, dice, hand, reach, options.triggerVita && getVitaTriggerRate(hand) > 0);
  }

  cues.push({ type: "REEL_STOP", reelIndex: 2, value: dice[2], stopOrderIndex: 2 });
  cues.push({ type: "HAND_BANNER", hand });

  return cues;
}
