import type { DiceRoll } from "@/domain/games/chinchiro/rules";

export interface ChinchiroRendererProps {
  readonly disabled: boolean;
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
  readonly onRollComplete: (dice: DiceRoll) => void;
  readonly playerName?: string;
  readonly remainingRolls?: number;
  readonly tableLabel?: string;
}
