import * as Haptics from "expo-haptics";
import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";

type HapticAction =
  | { readonly kind: "impact"; readonly style: Haptics.ImpactFeedbackStyle }
  | { readonly kind: "notification"; readonly type: Haptics.NotificationFeedbackType };

interface HapticStep {
  readonly delayMs: number;
  readonly action: HapticAction;
}

const IMPACT_LIGHT: HapticAction = {
  kind: "impact",
  style: Haptics.ImpactFeedbackStyle.Light,
};
const IMPACT_MEDIUM: HapticAction = {
  kind: "impact",
  style: Haptics.ImpactFeedbackStyle.Medium,
};
const IMPACT_HEAVY: HapticAction = {
  kind: "impact",
  style: Haptics.ImpactFeedbackStyle.Heavy,
};
const NOTIFY_SUCCESS: HapticAction = {
  kind: "notification",
  type: Haptics.NotificationFeedbackType.Success,
};
const NOTIFY_WARNING: HapticAction = {
  kind: "notification",
  type: Haptics.NotificationFeedbackType.Warning,
};
const NOTIFY_ERROR: HapticAction = {
  kind: "notification",
  type: Haptics.NotificationFeedbackType.Error,
};

const CUTIN_HAPTIC_PATTERNS: Readonly<Record<CutinKind, readonly HapticStep[]>> = {
  blue: [{ delayMs: 0, action: IMPACT_LIGHT }],
  green: [{ delayMs: 0, action: IMPACT_MEDIUM }],
  yellow: [
    { delayMs: 0, action: IMPACT_MEDIUM },
    { delayMs: 110, action: IMPACT_LIGHT },
  ],
  red: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 120, action: IMPACT_MEDIUM },
    { delayMs: 260, action: IMPACT_HEAVY },
  ],
  rainbow: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 90, action: IMPACT_MEDIUM },
    { delayMs: 185, action: IMPACT_HEAVY },
    { delayMs: 310, action: NOTIFY_SUCCESS },
  ],
  vip_hip: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 115, action: IMPACT_MEDIUM },
    { delayMs: 245, action: IMPACT_HEAVY },
  ],
  vip_cleavage: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 110, action: IMPACT_LIGHT },
    { delayMs: 230, action: IMPACT_MEDIUM },
  ],
  vip_mpose: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 130, action: IMPACT_HEAVY },
    { delayMs: 270, action: IMPACT_HEAVY },
    { delayMs: 410, action: NOTIFY_SUCCESS },
  ],
  gray: [{ delayMs: 0, action: IMPACT_LIGHT }],
  black: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 145, action: NOTIFY_WARNING },
  ],
  blood: [
    { delayMs: 0, action: NOTIFY_ERROR },
    { delayMs: 155, action: IMPACT_HEAVY },
    { delayMs: 330, action: NOTIFY_ERROR },
  ],
};

function triggerHapticAction(action: HapticAction): void {
  if (action.kind === "impact") {
    void Haptics.impactAsync(action.style).catch(() => undefined);
    return;
  }
  void Haptics.notificationAsync(action.type).catch(() => undefined);
}

export function playStartScreenTeaseHaptic(): void {
  triggerHapticAction(IMPACT_LIGHT);
}

export function playStartScreenHipJiggleHaptic(): () => void {
  triggerHapticAction(IMPACT_HEAVY);
  const timerId = setTimeout(() => {
    triggerHapticAction(IMPACT_MEDIUM);
  }, 115);
  return () => {
    clearTimeout(timerId);
  };
}

export function playCutinHaptic(kind: CutinKind): () => void {
  const steps = CUTIN_HAPTIC_PATTERNS[kind];
  const timerIds: ReturnType<typeof setTimeout>[] = [];

  for (const step of steps) {
    if (step.delayMs <= 0) {
      triggerHapticAction(step.action);
    } else {
      const timerId = setTimeout(() => {
        triggerHapticAction(step.action);
      }, step.delayMs);
      timerIds.push(timerId);
    }
  }

  return () => {
    for (const timerId of timerIds) {
      clearTimeout(timerId);
    }
  };
}

export function playReelStopHaptic(isVita: boolean): void {
  triggerHapticAction(isVita ? IMPACT_HEAVY : IMPACT_LIGHT);
}

export function playVitaMissHaptic(): void {
  triggerHapticAction(NOTIFY_ERROR);
}
