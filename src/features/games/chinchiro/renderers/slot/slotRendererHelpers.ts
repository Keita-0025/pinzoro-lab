import { AccessibilityInfo } from "react-native";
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
  try {
    if (typeof AccessibilityInfo.announceForAccessibilityWithOptions === "function") {
      AccessibilityInfo.announceForAccessibilityWithOptions(announcement, { queue: true });
    } else if (typeof AccessibilityInfo.announceForAccessibility === "function") {
      AccessibilityInfo.announceForAccessibility(announcement);
    }
  } catch {
    return;
  }
}
