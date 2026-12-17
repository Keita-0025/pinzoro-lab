export function formatContinueWithShortageSpectatorsLabel(input: {
  readonly shortageParticipantIds: readonly string[];
  readonly participants: readonly { readonly id: string; readonly displayName: string }[];
  readonly continuingPlayerCount: number;
}): string {
  if (input.shortageParticipantIds.length === 1) {
    const targetId = input.shortageParticipantIds[0];
    const target = input.participants.find((participant) => participant.id === targetId);
    const trimmedName = target?.displayName.trim() ?? "";
    if (trimmedName.length > 0) {
      return `${trimmedName}を観戦にして残り${input.continuingPlayerCount}人で続行`;
    }
  }
  return `不足メンバーを観戦にして残り${input.continuingPlayerCount}人で続行`;
}
