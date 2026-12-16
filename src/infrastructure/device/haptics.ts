import * as Haptics from "expo-haptics";
import type { CutinKind } from "@/domain/games/chinchiro/cutin.data";
import type { FreezePattern } from "@/domain/games/chinchiro/freeze.data";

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

const FREEZE_HAPTIC_PATTERNS: Readonly<Record<FreezePattern, readonly HapticStep[]>> = {
  signature_kiss: [
    { delayMs: 260, action: IMPACT_LIGHT },
    { delayMs: 620, action: IMPACT_MEDIUM },
    { delayMs: 1620, action: IMPACT_HEAVY },
    { delayMs: 2050, action: IMPACT_MEDIUM },
  ],
  shatter: [
    { delayMs: 0, action: IMPACT_HEAVY },
    { delayMs: 310, action: IMPACT_HEAVY },
    { delayMs: 620, action: IMPACT_HEAVY },
    { delayMs: 730, action: IMPACT_MEDIUM },
    { delayMs: 850, action: IMPACT_LIGHT },
  ],
  hip_signature: [
    { delayMs: 650, action: IMPACT_MEDIUM },
    { delayMs: 1180, action: IMPACT_LIGHT },
    { delayMs: 2240, action: IMPACT_HEAVY },
    { delayMs: 2365, action: IMPACT_MEDIUM },
  ],
};

const FREEZE_REDUCED_HAPTIC_STEPS: readonly HapticStep[] = [{ delayMs: 0, action: IMPACT_MEDIUM }];

function triggerHapticAction(action: HapticAction): void {
  try {
    if (action.kind === "impact") {
      void Promise.resolve(Haptics.impactAsync(action.style)).catch(() => undefined);
      return;
    }
    void Promise.resolve(Haptics.notificationAsync(action.type)).catch(() => undefined);
  } catch {
    return;
  }
}

export function playStartScreenTeaseHaptic(): void {
  triggerHapticAction(IMPACT_LIGHT);
}

export function playStartScreenHipJiggleHaptic(): () => void {
  triggerHapticAction(IMPACT_HEAVY);
  let cleared = false;
  const timerId = setTimeout(() => {
    if (cleared) return;
    triggerHapticAction(IMPACT_MEDIUM);
  }, 115);
  return () => {
    if (cleared) return;
    cleared = true;
    clearTimeout(timerId);
  };
}

function scheduleHapticSteps(steps: readonly HapticStep[], onComplete?: () => void): () => void {
  const timerIds: ReturnType<typeof setTimeout>[] = [];
  let maxDelay = 0;
  for (const step of steps) {
    const safeDelay = Number.isFinite(step.delayMs) ? Math.max(0, step.delayMs) : 0;
    if (safeDelay <= 0) {
      triggerHapticAction(step.action);
    } else {
      maxDelay = Math.max(maxDelay, safeDelay);
      const timerId = setTimeout(() => {
        triggerHapticAction(step.action);
      }, safeDelay);
      timerIds.push(timerId);
    }
  }
  if (onComplete) {
    if (maxDelay <= 0) {
      onComplete();
    } else {
      const doneTimerId = setTimeout(onComplete, maxDelay + 10);
      timerIds.push(doneTimerId);
    }
  }
  return () => {
    for (const timerId of timerIds) {
      clearTimeout(timerId);
    }
    timerIds.length = 0;
  };
}

export function playCutinHaptic(kind: CutinKind): () => void {
  return scheduleHapticSteps(CUTIN_HAPTIC_PATTERNS[kind]);
}

export function playLeverPullHaptic(onComplete?: () => void): () => void {
  return scheduleHapticSteps(
    [
      { delayMs: 0, action: IMPACT_MEDIUM },
      { delayMs: 55, action: IMPACT_LIGHT },
    ],
    onComplete,
  );
}

export function playReelStopHaptic(isVita: boolean): void {
  triggerHapticAction(isVita ? IMPACT_HEAVY : IMPACT_LIGHT);
}

export function playTenpaiHaptic(onComplete?: () => void): () => void {
  return scheduleHapticSteps(
    [
      { delayMs: 0, action: IMPACT_MEDIUM },
      { delayMs: 75, action: IMPACT_HEAVY },
    ],
    onComplete,
  );
}

export function playVitaTriggerHaptic(onComplete?: () => void): () => void {
  return scheduleHapticSteps(
    [
      { delayMs: 0, action: IMPACT_HEAVY },
      { delayMs: 85, action: IMPACT_MEDIUM },
      { delayMs: 170, action: IMPACT_HEAVY },
    ],
    onComplete,
  );
}

export function playVitaMissHaptic(): void {
  triggerHapticAction(NOTIFY_ERROR);
}

export function playFreezeHaptic(
  pattern: FreezePattern,
  reducedMotion: boolean,
  onComplete?: () => void,
): () => void {
  return scheduleHapticSteps(
    reducedMotion ? FREEZE_REDUCED_HAPTIC_STEPS : FREEZE_HAPTIC_PATTERNS[pattern],
    onComplete,
  );
}

export function playFreezeAutoStopHaptic(
  stopOrderIndex: 0 | 1 | 2,
  reducedMotion: boolean,
  onComplete?: () => void,
): () => void {
  if (stopOrderIndex === 0 || stopOrderIndex === 1) {
    return scheduleHapticSteps([{ delayMs: 0, action: IMPACT_MEDIUM }], onComplete);
  }
  if (reducedMotion) {
    return scheduleHapticSteps([{ delayMs: 0, action: NOTIFY_SUCCESS }], onComplete);
  }
  return scheduleHapticSteps(
    [
      { delayMs: 0, action: IMPACT_HEAVY },
      { delayMs: 130, action: NOTIFY_SUCCESS },
    ],
    onComplete,
  );
}
