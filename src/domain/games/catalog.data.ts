import type { GameType } from "@/domain/session/session";

export interface GameCatalogEntry {
  readonly id: GameType;
  readonly label: string;
  readonly shortLabel: string;
  readonly badge: string;
  readonly description: string;
}

export const GAME_CATALOG: readonly GameCatalogEntry[] = [
  {
    id: "chinchiro",
    label: "スロット × チンチロ",
    shortLabel: "チンチロ",
    badge: "3 REEL",
    description: "6×6×6のサイコロ抽選。ピンゾロ5倍・アラシ3倍・ヒフミ2倍負け。",
  },
  {
    id: "blackjack",
    label: "ブラックジャック",
    shortLabel: "ブラックジャック",
    badge: "21",
    description: "親（ディーラー）vs 子で21を目指す。ナチュラルBJは1.5倍配当。",
  },
] as const;

export function getGameCatalogEntry(gameType: GameType): GameCatalogEntry {
  const entry = GAME_CATALOG.find((item) => item.id === gameType);
  if (!entry) {
    throw new Error(`未対応のゲーム種別です: ${gameType}`);
  }
  return entry;
}
