import type { ReachType } from "@/domain/games/chinchiro/probability";
import type { ChinchiroHand, DieValue } from "@/domain/games/chinchiro/rules";

const DIE_SYMBOLS: Record<DieValue, string> = {
  1: "⚀",
  2: "⚁",
  3: "⚂",
  4: "⚃",
  5: "⚄",
  6: "⚅",
};

export function formatDieSymbol(value: DieValue): string {
  return DIE_SYMBOLS[value];
}

export function formatHandLabel(hand: ChinchiroHand): string {
  switch (hand.kind) {
    case "PINZORO":
      return "ピンゾロ（5倍）";
    case "ARASHI":
      return `${hand.value}のアラシ（3倍）`;
    case "SHIGORO":
      return "シゴロ（2倍）";
    case "POINT":
      return `${hand.value}の目`;
    case "MENASHI":
      return "目なし";
    case "HIFUMI":
      return "ヒフミ（2倍払い）";
  }
}

export function getHandAccentColor(hand: ChinchiroHand): string {
  switch (hand.kind) {
    case "PINZORO":
      return "#FACC15";
    case "ARASHI":
      return "#F59E0B";
    case "SHIGORO":
      return "#38BDF8";
    case "POINT":
      return "#34D399";
    case "MENASHI":
      return "#9CA3AF";
    case "HIFUMI":
      return "#F87171";
  }
}

export function formatReachBanner(reach: Exclude<ReachType, "NONE">, isVita: boolean): string {
  if (reach === "HIFUMI") {
    return isVita ? "危険！ヒフミ回避ビタ押し！" : "危険！ヒフミリーチ！";
  }
  if (reach === "PINZORO") {
    return isVita ? "激アツ！ピンゾロ ビタ押しチャンス！" : "激アツ！ピンゾロリーチ！";
  }
  if (reach === "ARASHI") {
    return isVita ? "アツい！アラシ ビタ押しチャンス！" : "アラシリーチ！";
  }
  return isVita ? "シゴロ ビタ押しチャンス！" : "シゴロリーチ！";
}
