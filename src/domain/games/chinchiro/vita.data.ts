export type VitaRuleMode = "hit" | "avoid";
export type VitaEligibleHandKind = "PINZORO" | "ARASHI" | "SHIGORO" | "HIFUMI";

export const VITA_TRIGGER_RATE_BY_HAND: Readonly<Record<VitaEligibleHandKind, number>> = {
  PINZORO: 0.5,
  ARASHI: 0.4,
  SHIGORO: 0.3,
  HIFUMI: 0.5,
};

export const VITA_MS_PER_FACE_BY_HAND: Readonly<Record<VitaEligibleHandKind, number>> = {
  PINZORO: 165,
  ARASHI: 145,
  SHIGORO: 125,
  HIFUMI: 105,
};
