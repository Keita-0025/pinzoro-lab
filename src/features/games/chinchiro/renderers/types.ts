import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import type { TurnBannerDescriptor } from "@/domain/games/chinchiro/turnBanner";

export type ChinchiroRollCompleteHandler =
  | ((dice: DiceRoll, attemptKey?: string) => boolean)
  | ((dice: DiceRoll, attemptKey?: string) => void);

export interface ChinchiroRendererProps {
  readonly disabled: boolean;
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
  readonly onRollComplete: ChinchiroRollCompleteHandler;
  readonly rollAttemptKey?: string;
  readonly playerName?: string;
  readonly remainingRolls?: number;
  readonly tableLabel?: string;
  readonly turnBanner?: TurnBannerDescriptor | null;
  readonly turnBannerGuideText?: string;
  readonly turnBannerWaitingForOthers?: boolean;
  readonly turnBannerWaitingGuideText?: string;
  readonly onTurnBannerDismiss?: (turnKey: string) => void;
}
