import * as Haptics from "expo-haptics";

export function playStartScreenTeaseHaptic(): void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

export function playStartScreenHipJiggleHaptic(): () => void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
  const timerId = setTimeout(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
  }, 115);
  return () => {
    clearTimeout(timerId);
  };
}
