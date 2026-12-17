import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChipStackView } from "@/components/ChipStackView";
import { BetTableStage } from "@/components/casino/BetTableStage";
import { CASINO_THEME } from "@/components/casino/theme.data";
import { PlayerColorDot, PlayerRoleBadge } from "@/components/PlayerColorBadge";
import type { ActiveRound } from "@/domain/games/activeRound";
import type { BlackjackAction } from "@/domain/games/blackjack/roundState";
import { formatChinchiroRollAttemptKey } from "@/domain/games/chinchiro/roundState";
import type { DiceRoll } from "@/domain/games/chinchiro/rules";
import { createChinchiroTurnBannerDescriptor } from "@/domain/games/chinchiro/turnBanner";
import {
  findDefaultBetShortageChildIds,
  type RoundLineup,
  resolveParticipantTableStatus,
} from "@/domain/session/participation";
import { resolveParticipantColor } from "@/domain/session/playerColors";
import { PARENT_GOLD_DECORATION } from "@/domain/session/playerColors.data";
import type { SessionState } from "@/domain/session/session";
import { BlackjackTableView } from "@/features/games/blackjack/BlackjackTableView";
import { formatHandLabel, getHandAccentColor } from "@/features/games/chinchiro/handLabel";
import { SlotMachineRenderer } from "@/features/games/chinchiro/renderers/slot/SlotMachineRenderer";
import { LocalPauseCard } from "@/features/session/LocalPauseCard";
import type { LocalBetPhase, LocalRoundBlock } from "@/features/session/localSessionReducer";

type SessionParticipant = SessionState["participants"][number];

function resolveChinchiroSlotMeta(activeRound: ActiveRound) {
  if (activeRound.gameType !== "chinchiro" || activeRound.state.phase === "SETTLED") {
    return { remainingRolls: undefined, tableLabel: undefined };
  }
  return {
    remainingRolls: activeRound.state.maxRolls - activeRound.state.rollsUsed,
    tableLabel: activeRound.state.phase === "PARENT_TURN" ? PARENT_GOLD_DECORATION.roleLabel : "子",
  };
}

function TurnStatusCard({
  activeRound,
  participants,
  activePlayer,
  isSettled,
  chipDeltas,
  onNextRound,
}: {
  readonly activeRound: ActiveRound;
  readonly participants: readonly SessionParticipant[];
  readonly activePlayer: SessionParticipant | undefined;
  readonly isSettled: boolean;
  readonly chipDeltas: Readonly<Record<string, number>>;
  readonly onNextRound: () => void;
}) {
  if (isSettled) {
    const participatingIds = new Set<string>([
      activeRound.state.parentId,
      ...activeRound.state.childIds,
    ]);
    return (
      <View style={styles.turnCard}>
        <Text style={styles.turnBadge}>SETTLED</Text>
        <Text style={styles.turnHeading}>精算完了</Text>
        <View style={styles.deltaList}>
          {participants.map((participant) => {
            if (!participatingIds.has(participant.id)) {
              return (
                <View key={participant.id} style={styles.deltaRow}>
                  <Text style={styles.deltaNameMuted}>{participant.displayName}</Text>
                  <Text style={styles.deltaSpectating}>観戦（対象外）</Text>
                </View>
              );
            }
            const delta = chipDeltas[participant.id] ?? 0;
            return (
              <View key={participant.id} style={styles.deltaRow}>
                <Text style={styles.deltaName}>{participant.displayName}</Text>
                <Text
                  style={[
                    styles.deltaValue,
                    delta > 0 && styles.deltaPlus,
                    delta < 0 && styles.deltaMinus,
                  ]}
                >
                  {delta > 0 ? `+${delta.toLocaleString("en-US")}` : delta.toLocaleString("en-US")}
                </Text>
              </View>
            );
          })}
        </View>
        <Pressable style={styles.nextRoundButton} onPress={onNextRound}>
          <Text style={styles.nextRoundText}>次の局へ（親交代）</Text>
        </Pressable>
      </View>
    );
  }

  if (activeRound.gameType === "chinchiro") {
    const remainingRolls = activeRound.state.maxRolls - activeRound.state.rollsUsed;
    const isParent = activeRound.state.phase === "PARENT_TURN";
    const activeIndex = activePlayer
      ? participants.findIndex((participant) => participant.id === activePlayer.id)
      : 0;
    const playerColor = resolveParticipantColor(
      activePlayer ?? { seatOrder: 0 },
      Math.max(activeIndex, 0),
    );
    return (
      <View
        style={[
          styles.compactTurnBar,
          {
            borderColor: isParent ? PARENT_GOLD_DECORATION.outerBorder : playerColor.border,
            borderLeftWidth: 4,
            borderLeftColor: playerColor.solid,
          },
          isParent && { backgroundColor: CASINO_THEME.cardElevatedBg },
        ]}
      >
        <View style={styles.compactTurnMain}>
          <PlayerRoleBadge color={playerColor} playerRole={isParent ? "parent" : "child"} />
          <PlayerColorDot color={playerColor} isParent={isParent} size={9} />
          <Text numberOfLines={1} style={styles.compactTurnPlayer}>
            {activePlayer?.displayName}
          </Text>
          <Text style={styles.compactRemaining}>残り{remainingRolls}回</Text>
        </View>
        {activeRound.state.parentHand && (
          <Text
            style={[
              styles.compactParentHand,
              { color: getHandAccentColor(activeRound.state.parentHand) },
            ]}
          >
            親：{formatHandLabel(activeRound.state.parentHand)}
          </Text>
        )}
      </View>
    );
  }

  return (
    <View style={styles.turnCard}>
      <Text style={styles.turnBadge}>ブラックジャック ・ 子のターン</Text>
      <Text style={styles.turnHeading}>{activePlayer?.displayName} の番</Text>
    </View>
  );
}

function formatBetProgressStatus(confirmedBet: number | undefined, isCurrent: boolean): string {
  if (confirmedBet !== undefined) {
    return `BET ${confirmedBet.toLocaleString("en-US")}`;
  }
  return isCurrent ? "選択中" : "待機";
}

function BetPhaseProgressBar({
  betPhase,
  participants,
}: {
  readonly betPhase: LocalBetPhase;
  readonly participants: readonly SessionParticipant[];
}) {
  const nameById = new Map(
    participants.map((participant) => [participant.id, participant.displayName]),
  );
  return (
    <View style={styles.betProgressRow}>
      {betPhase.childIds.map((childId, index) => {
        const confirmedBet = betPhase.bets[childId];
        const isCurrent = index === betPhase.activeChildIndex;
        return (
          <View
            key={childId}
            style={[
              styles.betProgressPill,
              isCurrent && styles.betProgressPillActive,
              confirmedBet !== undefined && styles.betProgressPillDone,
            ]}
          >
            <Text style={styles.betProgressName}>{nameById.get(childId) ?? "-"}</Text>
            <Text style={styles.betProgressValue}>
              {formatBetProgressStatus(confirmedBet, isCurrent)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function resolveQuickStartShortage(
  participants: readonly SessionParticipant[],
  betPhase: LocalBetPhase,
  baseBet: number,
): { readonly disabled: boolean; readonly hint: string | null } {
  const shortageChildIds = findDefaultBetShortageChildIds({
    participants,
    childIds: betPhase.childIds,
    confirmedBets: betPhase.bets,
    baseBet,
  });
  if (shortageChildIds.length === 0) {
    return { disabled: false, hint: null };
  }
  const shortageNames = shortageChildIds
    .map((id) => participants.find((participant) => participant.id === id)?.displayName)
    .filter((name): name is string => Boolean(name));
  return {
    disabled: true,
    hint: `${shortageNames.join("・")} は所持チップが基本BET（${baseBet.toLocaleString("en-US")}）未満のため一括開始できません`,
  };
}

function resolveLocalChinchiroStageMeta(
  activeRound: ActiveRound,
  activePlayer: SessionParticipant | undefined,
  roundCount: number,
) {
  if (activeRound.gameType !== "chinchiro") {
    return {
      remainingRolls: undefined,
      tableLabel: undefined,
      rollAttemptKey: undefined,
      turnBanner: null,
    };
  }
  const { phase, parentHand } = activeRound.state;
  const slotMeta = resolveChinchiroSlotMeta(activeRound);
  const rollAttemptKey =
    phase !== "SETTLED" && activePlayer
      ? formatChinchiroRollAttemptKey({
          roundNo: roundCount + 1,
          actorParticipantId: activePlayer.id,
          rollIndex: activeRound.state.rollsUsed,
        })
      : undefined;
  const turnBanner = createChinchiroTurnBannerDescriptor({
    roundNo: roundCount + 1,
    phase,
    activePlayer,
    parentHandLabel: parentHand ? formatHandLabel(parentHand) : undefined,
    parentHandAccentColor: parentHand ? getHandAccentColor(parentHand) : undefined,
  });
  return { ...slotMeta, rollAttemptKey, turnBanner };
}

function resolveRosterCardBorderColor(
  isTurn: boolean,
  showParentDecoration: boolean,
  borderColor: string,
): string | undefined {
  if (isTurn) {
    return showParentDecoration ? PARENT_GOLD_DECORATION.outerBorder : borderColor;
  }
  return showParentDecoration ? PARENT_GOLD_DECORATION.innerBorder : undefined;
}

export function ActiveGameStageSection({
  betPhase,
  activeRound,
  roundBlock,
  participants,
  activePlayer,
  activeBetChildId,
  roundCount,
  isSettled,
  chipDeltas,
  baseBet,
  allowVita,
  vitaTriggerRate,
  onConfirmBet,
  onSkipBet,
  onApplyRoll,
  onApplyBlackjackAction,
  onNextRound,
  onOpenAddChips,
  onSwitchToChinchiro,
  onFinishSession,
}: {
  readonly betPhase: LocalBetPhase | null;
  readonly activeRound: ActiveRound | null;
  readonly roundBlock: LocalRoundBlock | null;
  readonly participants: readonly SessionParticipant[];
  readonly activePlayer: SessionParticipant | undefined;
  readonly activeBetChildId: string | null;
  readonly roundCount: number;
  readonly isSettled: boolean;
  readonly chipDeltas: Readonly<Record<string, number>>;
  readonly baseBet: number;
  readonly allowVita: boolean;
  readonly vitaTriggerRate: number;
  readonly onConfirmBet: (childId: string, roundIndex: number, amount: number) => void;
  readonly onSkipBet: () => void;
  readonly onApplyRoll: (dice: DiceRoll) => void;
  readonly onApplyBlackjackAction: (action: BlackjackAction) => void;
  readonly onNextRound: () => void;
  readonly onOpenAddChips: () => void;
  readonly onSwitchToChinchiro: () => void;
  readonly onFinishSession: () => void;
}) {
  if (betPhase) {
    const currentChildId = activeBetChildId ?? betPhase.childIds[betPhase.activeChildIndex] ?? null;
    const hasConfirmedBets = Object.keys(betPhase.bets).length > 0;
    const quickStartPrefix = hasConfirmedBets ? "残りをデフォルトBET" : "全員デフォルトBET";
    const quickStartShortage = resolveQuickStartShortage(participants, betPhase, baseBet);
    return (
      <View style={styles.betSection}>
        <BetPhaseProgressBar betPhase={betPhase} participants={participants} />
        <BetTableStage
          turnKey={`${roundCount}-${betPhase.activeChildIndex}-${currentChildId ?? "bet"}`}
          initialAmount={baseBet}
          playerBadge={`子 ${betPhase.activeChildIndex + 1}/${betPhase.childIds.length}`}
          playerName={activePlayer?.displayName ?? "子プレイヤー"}
          playerChips={activePlayer?.currentChips}
          confirmGuardMs={betPhase.activeChildIndex > 0 ? 400 : 0}
          onConfirmBet={
            currentChildId
              ? (amount) => onConfirmBet(currentChildId, roundCount, amount)
              : undefined
          }
          quickStartLabel={`${quickStartPrefix}（${baseBet.toLocaleString("en-US")}）で即開始`}
          quickStartDisabled={quickStartShortage.disabled}
          quickStartHint={quickStartShortage.hint}
          onQuickStart={onSkipBet}
        />
      </View>
    );
  }
  if (!activeRound) {
    return (
      <LocalPauseCard
        roundBlock={roundBlock}
        participants={participants}
        onNextRound={onNextRound}
        onOpenAddChips={onOpenAddChips}
        onSwitchToChinchiro={onSwitchToChinchiro}
        onFinishSession={onFinishSession}
      />
    );
  }
  const { remainingRolls, tableLabel, rollAttemptKey, turnBanner } = resolveLocalChinchiroStageMeta(
    activeRound,
    activePlayer,
    roundCount,
  );

  return (
    <>
      <TurnStatusCard
        activeRound={activeRound}
        participants={participants}
        activePlayer={activePlayer}
        isSettled={isSettled}
        chipDeltas={chipDeltas}
        onNextRound={onNextRound}
      />

      {activeRound.gameType === "chinchiro" ? (
        <View style={styles.slotStageExpand}>
          <SlotMachineRenderer
            disabled={isSettled}
            allowVita={allowVita}
            vitaTriggerRate={vitaTriggerRate}
            rollAttemptKey={rollAttemptKey}
            playerName={activePlayer?.displayName}
            remainingRolls={remainingRolls}
            tableLabel={tableLabel}
            turnBanner={turnBanner}
            onRollComplete={onApplyRoll}
          />
        </View>
      ) : (
        <BlackjackTableView
          round={activeRound.state}
          participants={participants}
          disabled={isSettled}
          onAction={onApplyBlackjackAction}
        />
      )}
    </>
  );
}

export function MemberRosterSection({
  participants,
  parentId,
  activePlayerId,
  isBetPhase,
  childBetsMap,
  activeLineup,
  shortageIds,
}: {
  readonly participants: readonly SessionParticipant[];
  readonly parentId: string;
  readonly activePlayerId: string | null;
  readonly isBetPhase: boolean;
  readonly childBetsMap: Readonly<Record<string, number>> | undefined;
  readonly activeLineup: Pick<RoundLineup, "parentId" | "childIds"> | null;
  readonly shortageIds: readonly string[];
}) {
  return (
    <View style={styles.roster}>
      <Text style={styles.rosterTitle}>参加メンバーの持ちチップ</Text>
      {participants.map((participant, index) => {
        const isParent = participant.id === parentId;
        const isTurn = participant.id === activePlayerId;
        const participantBet = childBetsMap?.[participant.id];
        const tableStatus = resolveParticipantTableStatus({
          participant,
          activeLineup,
          fixedBetShortageIds: shortageIds,
        });
        const isSpectating = tableStatus === "spectating";
        const isPendingReturn = tableStatus === "pending_return";
        const isBetShortage =
          tableStatus === "bet_shortage" || shortageIds.includes(participant.id);
        const playerColor = resolveParticipantColor(participant, index);
        const showParentDecoration = !isSpectating && isParent;
        const borderColor = resolveRosterCardBorderColor(
          isTurn,
          showParentDecoration,
          playerColor.border,
        );
        return (
          <View
            key={participant.id}
            style={[
              styles.playerCard,
              {
                borderLeftWidth: 4,
                borderLeftColor: playerColor.solid,
                ...(borderColor ? { borderColor } : {}),
              },
              isTurn && styles.playerCardActive,
              isSpectating && styles.playerCardSpectating,
            ]}
          >
            <View style={styles.playerHeader}>
              <View style={styles.playerIdentity}>
                <PlayerColorDot color={playerColor} isParent={showParentDecoration} size={10} />
                <Text
                  numberOfLines={1}
                  style={[styles.playerName, isSpectating && styles.playerNameMuted]}
                >
                  {participant.displayName}
                </Text>
              </View>
              <View style={styles.badges}>
                {isSpectating && (
                  <Text style={[styles.badgeBase, styles.spectatingBadge]}>観戦中</Text>
                )}
                {isPendingReturn && (
                  <Text style={[styles.badgeBase, styles.pendingReturnBadge]}>次局復帰予定</Text>
                )}
                {isBetShortage && (
                  <Text style={[styles.badgeBase, styles.shortageBadge]}>BET不足</Text>
                )}
                {!isSpectating && participantBet !== undefined && (
                  <Text style={[styles.badgeBase, styles.betBadge]}>
                    BET {participantBet.toLocaleString("en-US")}
                  </Text>
                )}
                {showParentDecoration && (
                  <PlayerRoleBadge color={playerColor} playerRole="parent" />
                )}
                {isTurn && (
                  <Text style={[styles.badgeBase, styles.turnMiniBadge]}>
                    {isBetPhase ? "BET中" : "手番"}
                  </Text>
                )}
              </View>
            </View>
            <ChipStackView amount={participant.currentChips} compact />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  betSection: { gap: 10 },
  betProgressRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  betProgressPill: {
    flexGrow: 1,
    minWidth: 96,
    backgroundColor: CASINO_THEME.cardBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
    paddingVertical: 7,
    paddingHorizontal: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
  },
  betProgressPillActive: {
    borderColor: CASINO_THEME.goldPrimary,
    backgroundColor: CASINO_THEME.wineSurface,
  },
  betProgressPillDone: {
    borderColor: "rgba(75, 255, 202, 0.45)",
    backgroundColor: "#14241E",
  },
  betProgressName: { color: CASINO_THEME.ivoryText, fontSize: 12, fontWeight: "700" },
  betProgressValue: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 11,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  turnCard: {
    backgroundColor: CASINO_THEME.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    padding: 14,
    gap: 8,
  },
  compactTurnBar: {
    backgroundColor: CASINO_THEME.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  compactTurnMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  compactTurnPlayer: {
    flexShrink: 1,
    color: CASINO_THEME.ivoryText,
    fontSize: 14,
    fontWeight: "800",
  },
  compactRemaining: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  compactParentHand: { fontSize: 12, fontWeight: "800" },
  slotStageExpand: { marginHorizontal: -8 },
  turnBadge: { color: CASINO_THEME.goldPrimary, fontSize: 12, fontWeight: "700" },
  turnHeading: { color: CASINO_THEME.ivoryText, fontSize: 20, fontWeight: "900" },
  deltaList: { gap: 6 },
  deltaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  deltaName: { color: CASINO_THEME.ivoryText, fontSize: 14, fontWeight: "600" },
  deltaNameMuted: { color: CASINO_THEME.dimText, fontSize: 14, fontWeight: "600" },
  deltaValue: {
    color: CASINO_THEME.mutedText,
    fontSize: 15,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  deltaSpectating: { color: CASINO_THEME.dimText, fontSize: 12, fontWeight: "700" },
  deltaPlus: { color: CASINO_THEME.emeraldWin },
  deltaMinus: { color: CASINO_THEME.rubyDanger },
  nextRoundButton: {
    marginTop: 6,
    backgroundColor: CASINO_THEME.goldPrimary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  nextRoundText: { color: CASINO_THEME.inkOnGold, fontSize: 15, fontWeight: "900" },
  roster: { gap: 10 },
  rosterTitle: {
    color: CASINO_THEME.goldPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  playerCard: {
    backgroundColor: CASINO_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
    padding: 12,
    gap: 8,
  },
  playerCardActive: {
    backgroundColor: CASINO_THEME.cardElevatedBg,
  },
  playerCardSpectating: { opacity: 0.62, backgroundColor: CASINO_THEME.cardDeepBg },
  playerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  playerIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  playerName: { color: CASINO_THEME.ivoryText, fontSize: 15, fontWeight: "700", flexShrink: 1 },
  playerNameMuted: { color: CASINO_THEME.mutedText },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 6,
  },
  badgeBase: {
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  spectatingBadge: {
    backgroundColor: "rgba(143, 126, 120, 0.2)",
    color: CASINO_THEME.mutedText,
    borderWidth: 1,
    borderColor: CASINO_THEME.subtleBorder,
  },
  pendingReturnBadge: {
    backgroundColor: "rgba(75, 255, 202, 0.14)",
    color: CASINO_THEME.emeraldWin,
    borderWidth: 1,
    borderColor: "rgba(75, 255, 202, 0.45)",
  },
  shortageBadge: {
    backgroundColor: "rgba(255, 98, 117, 0.16)",
    color: CASINO_THEME.rubyDanger,
    borderWidth: 1,
    borderColor: "rgba(255, 98, 117, 0.45)",
  },
  betBadge: {
    backgroundColor: "rgba(246, 211, 149, 0.16)",
    color: CASINO_THEME.goldWarmText,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    fontVariant: ["tabular-nums"],
  },
  turnMiniBadge: {
    backgroundColor: CASINO_THEME.goldPrimary,
    color: CASINO_THEME.inkOnGold,
    paddingHorizontal: 8,
  },
});
