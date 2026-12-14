import type { DiceRoll } from "@/domain/games/chinchiro/rules";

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
}
