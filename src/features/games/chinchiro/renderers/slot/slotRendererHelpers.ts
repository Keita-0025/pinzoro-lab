import { AccessibilityInfo, Platform } from "react-native";
import type { SlotRect } from "@/domain/games/chinchiro/slotMotion.data";

export function toScaledRectStyle(rect: SlotRect, scale: number) {
  return {
    left: rect.x * scale,
    top: rect.y * scale,
    width: rect.w * scale,
    height: rect.h * scale,
  };
}

export function announceFinalHandForIos(announcement: string): void {
  if (Platform.OS !== "ios") return;
  try {
    if (typeof AccessibilityInfo.announceForAccessibilityWithOptions === "function") {
      AccessibilityInfo.announceForAccessibilityWithOptions(announcement, { queue: true });
      return;
    }
    if (typeof AccessibilityInfo.announceForAccessibility === "function") {
      AccessibilityInfo.announceForAccessibility(announcement);
    }
  } catch {
    return;
  }
}
