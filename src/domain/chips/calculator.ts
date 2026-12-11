import {
  type ChipDenomination,
  CLASSIC_CHIP_DENOMINATIONS,
} from "@/domain/chips/denominations.data";

export interface ChipStack {
  readonly denomination: ChipDenomination;
  readonly count: number;
}

export function breakdownChips(
  amount: number,
  denominations: readonly ChipDenomination[] = CLASSIC_CHIP_DENOMINATIONS,
): ChipStack[] {
  if (!Number.isInteger(amount) || amount <= 0) {
    return [];
  }

  const sorted = [...denominations].sort((a, b) => b.value - a.value);
  let remaining = amount;
  const stacks: ChipStack[] = [];

  for (const denomination of sorted) {
    if (denomination.value <= 0) continue;
    const count = Math.floor(remaining / denomination.value);
    if (count > 0) {
      stacks.push({ denomination, count });
      remaining -= count * denomination.value;
    }
  }

  return stacks;
}

export function calculateNetProfit(
  initialChips: number,
  addedChips: number,
  currentChips: number,
): number {
  return currentChips - (initialChips + addedChips);
}
