export interface ChipDenomination {
  readonly id: "gold" | "purple" | "black" | "green" | "red" | "white";
  readonly label: string;
  readonly value: number;
  readonly colorHex: string;
  readonly accentHex: string;
}

export const CLASSIC_CHIP_DENOMINATIONS: readonly ChipDenomination[] = [
  { id: "gold", label: "金", value: 1000, colorHex: "#D4AF37", accentHex: "#FFF3B0" },
  { id: "purple", label: "紫", value: 500, colorHex: "#7C3AED", accentHex: "#DDD6FE" },
  { id: "black", label: "黒", value: 100, colorHex: "#1F2937", accentHex: "#9CA3AF" },
  { id: "green", label: "緑", value: 25, colorHex: "#15803D", accentHex: "#BBF7D0" },
  { id: "red", label: "赤", value: 5, colorHex: "#DC2626", accentHex: "#FECACA" },
  { id: "white", label: "白", value: 1, colorHex: "#F3F4F6", accentHex: "#D1D5DB" },
] as const;
