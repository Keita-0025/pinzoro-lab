import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { InviteQrCard } from "@/components/InviteQrCard";
import { getActiveRoundParentId } from "@/domain/games/activeRound";
import { getGameCatalogEntry } from "@/domain/games/catalog.data";
import type { ParticipantTableStatus } from "@/domain/session/participation";
import { OnlineActiveRoundSection } from "@/features/online/OnlineActiveRoundSection";
import { OnlineParticipantRoster } from "@/features/online/OnlineParticipantRoster";
import type { OnlineRoundBlock } from "@/features/online/onlineRoomViewState";
import { useOnlineRoomSession } from "@/features/online/useOnlineRoomSession";
import { AddChipsModal } from "@/features/session/AddChipsModal";
import { GameSwitcherModal } from "@/features/session/GameSwitcherModal";
import type { ParticipantRecord } from "@/infrastructure/db/mappers";

interface OnlineRoomViewProps {
  readonly sessionId: string;
  readonly onExit: () => void;
}

function resolveStartButtonLabel(
  roundBlock: OnlineRoundBlock | null,
  participantCount: number,
  gameShortLabel: string,
): string {
  if (roundBlock?.reason === "insufficient_players") {
    return participantCount < 2
      ? "2人以上揃うと開始できます"
      : "参加可能メンバーが2人以上揃うと開始できます";
  }
  if (roundBlock?.reason === "fixed_bet_shortage") {
    return `基本ベット（${roundBlock.requiredBet}）以上のチップが必要です`;
  }
  return `${gameShortLabel}を開始する`;
}

function SelfStatusBanner({
  status,
  baseBet,
  isHost,
  isNextRoundBetShortage,
}: {
  readonly status: ParticipantTableStatus | null;
  readonly baseBet: number;
  readonly isHost: boolean;
  readonly isNextRoundBetShortage: boolean;
}) {
  if (status === "spectating") {
    return (
      <View style={[styles.statusBanner, styles.spectatorBanner]}>
        <Text style={styles.spectatorBannerTitle}>観戦中（この局には参加できません）</Text>
        <Text style={styles.spectatorBannerBody}>
          {isHost
            ? "所持チップが0以下のため観戦モードになっています。上部の『＋チップ』から補充すると、次の局から自動で復帰します。"
            : "所持チップが0以下のため観戦モードになっています。ホストにチップを補充してもらうと、次の局から自動で復帰します。"}
        </Text>
      </View>
    );
  }
  if (status === "pending_return") {
    return (
      <View
        style={[
          styles.statusBanner,
          isNextRoundBetShortage ? styles.shortageBanner : styles.pendingBanner,
        ]}
      >
        <Text
          style={isNextRoundBetShortage ? styles.shortageBannerTitle : styles.pendingBannerTitle}
        >
          {isNextRoundBetShortage ? "次局復帰にチップ不足の見込み" : "次局から自動復帰予定"}
        </Text>
        <Text style={isNextRoundBetShortage ? styles.shortageBannerBody : styles.pendingBannerBody}>
          {isNextRoundBetShortage
            ? `現在の残高では次局の基本ベット（${baseBet}）に不足する見込みです（進行中局の精算結果により変わる場合があります）。追加で補充すると次の局から参加できます。`
            : "チップが補充されました。進行中の局が終わると、次の局から自動で参加します。"}
        </Text>
      </View>
    );
  }
  if (status === "bet_shortage") {
    return (
      <View style={[styles.statusBanner, styles.shortageBanner]}>
        <Text style={styles.shortageBannerTitle}>基本ベット（{baseBet}）未満のため待機中</Text>
        <Text style={styles.shortageBannerBody}>
          所持チップが基本ベットに足りていません。チップ補充後に次の局を開始できます。
        </Text>
      </View>
    );
  }
  return null;
}

function BlockedPlayingCard({
  roundBlock,
  participants,
  isHost,
  isMutating,
  onOpenAddChips,
  onFinishGame,
}: {
  readonly roundBlock: OnlineRoundBlock;
  readonly participants: readonly ParticipantRecord[];
  readonly isHost: boolean;
  readonly isMutating: boolean;
  readonly onOpenAddChips: () => void;
  readonly onFinishGame: () => void;
}) {
  const isShortage = roundBlock.reason === "fixed_bet_shortage";
  const shortageNames = isShortage
    ? roundBlock.shortageParticipantIds
        .map((id) => participants.find((p) => p.id === id)?.displayName ?? "参加者")
        .join("・")
    : "";

  return (
    <View style={styles.eventBanner}>
      <Text style={styles.blockTitle}>
        {isShortage ? "基本ベット不足のため待機中" : "参加可能メンバーが2名未満のため待機中"}
      </Text>
      <Text style={styles.statusText}>
        {isShortage
          ? `${shortageNames} の所持チップが基本ベット（${roundBlock.requiredBet}）未満です。`
          : "チップ残高が1以上の参加者が2名以上揃うと次の局を開始できます。"}
      </Text>
      {isHost ? (
        <View style={styles.blockActions}>
          <Pressable
            disabled={isMutating}
            style={[styles.primaryButton, isMutating && styles.disabled]}
            onPress={onOpenAddChips}
          >
            <Text style={styles.primaryText}>＋チップ（リバイ）</Text>
          </Pressable>
          <Pressable
            disabled={isMutating}
            style={[styles.finishButton, isMutating && styles.disabled]}
            onPress={onFinishGame}
          >
            <Text style={styles.finishText}>セッション終了（履歴へ確定）</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.statusText}>
          {isShortage
            ? "ホストのチップ補充を待機中..."
            : "ホストがチップ補充またはセッション終了を選択するのを待機中..."}
        </Text>
      )}
    </View>
  );
}

function resolveIdleActionLabel(
  currentGameType: "chinchiro" | "blackjack",
  isInterruptedBlackjack: boolean,
): string {
  if (isInterruptedBlackjack) return "進行中の局を配り直す";
  if (currentGameType === "blackjack") return "カードを配って開始する";
  return "次の局を開始する";
}

function resolveIdleWaitingText(
  currentGameType: "chinchiro" | "blackjack",
  isInterruptedBlackjack: boolean,
): string {
  if (isInterruptedBlackjack) return "進行中のブラックジャック局を再同期・再配札待機中...";
  if (currentGameType === "blackjack") return "ホストがカードを配るのを待機中...";
  return "ホストが次の局を開始するのを待機中...";
}

function IdlePlayingPanel({
  roundBlock,
  participants,
  currentGameType,
  hasActivePersistedLineup,
  isHost,
  isMutating,
  onNextRound,
  onOpenAddChips,
  onFinishGame,
}: {
  readonly roundBlock: OnlineRoundBlock | null;
  readonly participants: readonly ParticipantRecord[];
  readonly currentGameType: "chinchiro" | "blackjack";
  readonly hasActivePersistedLineup: boolean;
  readonly isHost: boolean;
  readonly isMutating: boolean;
  readonly onNextRound: () => void;
  readonly onOpenAddChips: () => void;
  readonly onFinishGame: () => void;
}) {
  const isInterruptedBlackjack = currentGameType === "blackjack" && hasActivePersistedLineup;

  if (roundBlock && !isInterruptedBlackjack) {
    return (
      <BlockedPlayingCard
        roundBlock={roundBlock}
        participants={participants}
        isHost={isHost}
        isMutating={isMutating}
        onOpenAddChips={onOpenAddChips}
        onFinishGame={onFinishGame}
      />
    );
  }

  return (
    <View style={styles.eventBanner}>
      {isHost ? (
        <View style={styles.blockActions}>
          {isInterruptedBlackjack && (
            <Text style={styles.statusText}>
              再読込により進行中のブラックジャック手札がリセットされました。同じ編成のままこの局を配り直せます。
            </Text>
          )}
          <Pressable
            disabled={isMutating}
            style={[styles.primaryButton, isMutating && styles.disabled]}
            onPress={onNextRound}
          >
            <Text style={styles.primaryText}>
              {resolveIdleActionLabel(currentGameType, isInterruptedBlackjack)}
            </Text>
          </Pressable>
          <Pressable
            disabled={isMutating}
            style={[styles.finishButton, isMutating && styles.disabled]}
            onPress={onFinishGame}
          >
            <Text style={styles.finishText}>セッション終了（履歴へ確定）</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.statusText}>
          {resolveIdleWaitingText(currentGameType, isInterruptedBlackjack)}
        </Text>
      )}
    </View>
  );
}

function RoomTopActions({
  isHost,
  status,
  isMutating,
  onOpenGameModal,
  onOpenAddModal,
  onExit,
}: {
  readonly isHost: boolean;
  readonly status: "waiting" | "playing" | "finished";
  readonly isMutating: boolean;
  readonly onOpenGameModal: () => void;
  readonly onOpenAddModal: () => void;
  readonly onExit: () => void;
}) {
  return (
    <View style={styles.topActions}>
      {isHost && status !== "finished" && (
        <Pressable
          disabled={isMutating}
          style={[styles.switchButton, isMutating && styles.disabled]}
          onPress={onOpenGameModal}
        >
          <Text style={styles.switchText}>ゲーム切替</Text>
        </Pressable>
      )}
      {isHost && status === "playing" && (
        <Pressable
          disabled={isMutating}
          style={[styles.addChipsButton, isMutating && styles.disabled]}
          onPress={onOpenAddModal}
        >
          <Text style={styles.addChipsText}>＋チップ</Text>
        </Pressable>
      )}
      <Pressable style={styles.exitButton} onPress={onExit}>
        <Text style={styles.exitText}>退出</Text>
      </Pressable>
    </View>
  );
}

export function OnlineRoomView({ sessionId, onExit }: OnlineRoomViewProps) {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [gameModalOpen, setGameModalOpen] = useState(false);
  const room = useOnlineRoomSession(sessionId);

  if (!room.snapshot) {
    return (
      <View style={styles.centered}>
        <Text style={styles.statusText}>{room.error ?? "ルームを読み込み中..."}</Text>
        <Pressable style={styles.secondaryButton} onPress={onExit}>
          <Text style={styles.secondaryText}>戻る</Text>
        </Pressable>
      </View>
    );
  }

  const { snapshot } = room;
  const { status } = snapshot.session;
  const currentGame = getGameCatalogEntry(room.currentGameType);
  const startLabel = resolveStartButtonLabel(
    room.roundBlock,
    snapshot.participants.length,
    currentGame.shortLabel,
  );
  const startDisabled = room.roundBlock !== null || room.isMutating;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <View style={styles.topInfo}>
          <Text style={styles.badge}>
            {currentGame.shortLabel} ・ {room.cycleNo}周目・
            {snapshot.roundCount + (room.isSettled ? 0 : 1)}局目 ・ {status.toUpperCase()}
          </Text>
          {snapshot.session.inviteCode && (
            <Text style={styles.inviteCode}>招待コード：{snapshot.session.inviteCode}</Text>
          )}
        </View>
        <RoomTopActions
          isHost={room.isHost}
          status={status}
          isMutating={room.isMutating}
          onOpenGameModal={() => setGameModalOpen(true)}
          onOpenAddModal={() => setAddModalOpen(true)}
          onExit={onExit}
        />
      </View>

      <View style={styles.eventBanner}>
        <Text style={styles.eventText}>{room.lastEventText}</Text>
      </View>

      {status === "playing" && (
        <SelfStatusBanner
          status={room.selfTableStatus}
          baseBet={snapshot.session.settings.baseBet}
          isHost={room.isHost}
          isNextRoundBetShortage={room.selfNextRoundBetShortage}
        />
      )}

      {status === "waiting" && snapshot.session.inviteCode && (
        <InviteQrCard inviteCode={snapshot.session.inviteCode} />
      )}

      {status === "waiting" && room.isHost && (
        <Pressable
          disabled={startDisabled}
          onPress={() => void room.startGame()}
          style={[styles.primaryButton, startDisabled && styles.disabled]}
        >
          <Text style={styles.primaryText}>{startLabel}</Text>
        </Pressable>
      )}

      {status === "playing" && room.activeRound && (
        <OnlineActiveRoundSection
          activeRound={room.activeRound}
          activeRoundNo={room.activeRoundNo}
          participants={snapshot.participants}
          activePlayer={room.activePlayer}
          rollAttemptKey={room.rollAttemptKey}
          isHost={room.isHost}
          isSettled={room.isSettled}
          isSettling={room.isSettling}
          isMutating={room.isMutating}
          isMyTurn={room.isMyTurn}
          onNextRound={() => void room.nextRound()}
          onRollComplete={room.submitMyRoll}
          onBlackjackAction={room.submitBlackjackAction}
          onFinishGame={() => void room.finishGame()}
        />
      )}

      {status === "playing" && !room.activeRound && (
        <IdlePlayingPanel
          roundBlock={room.roundBlock}
          participants={snapshot.participants}
          currentGameType={room.currentGameType}
          hasActivePersistedLineup={room.activeLineup !== null}
          isHost={room.isHost}
          isMutating={room.isMutating}
          onNextRound={() => void room.nextRound()}
          onOpenAddChips={() => setAddModalOpen(true)}
          onFinishGame={() => void room.finishGame()}
        />
      )}

      <OnlineParticipantRoster
        participants={snapshot.participants}
        activePlayerId={room.activePlayerId}
        parentId={
          room.activeRound
            ? getActiveRoundParentId(room.activeRound)
            : (room.activeLineup?.parentId ?? null)
        }
        activeLineup={room.activeLineup}
        shortageParticipantIds={room.shortageParticipantIds}
      />

      {room.error && <Text style={styles.errorText}>{room.error}</Text>}

      <AddChipsModal
        visible={addModalOpen}
        participants={snapshot.participants}
        onAddChips={(participantId, amount) => {
          void room.addChips(participantId, amount);
        }}
        onClose={() => setAddModalOpen(false)}
      />

      <GameSwitcherModal
        visible={gameModalOpen}
        currentGameType={room.currentGameType}
        onSelectGame={(gameType) => {
          void room.switchGame(gameType);
        }}
        onClose={() => setGameModalOpen(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },
  statusText: {
    color: "#D1D5DB",
    fontSize: 14,
    textAlign: "center",
  },
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 40,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  topInfo: {
    flex: 1,
  },
  topActions: {
    flexDirection: "row",
    gap: 6,
  },
  badge: {
    color: "#D4AF37",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  inviteCode: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 2,
  },
  switchButton: {
    backgroundColor: "#1F2937",
    borderWidth: 1,
    borderColor: "#60A5FA",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  switchText: {
    color: "#93C5FD",
    fontSize: 12,
    fontWeight: "700",
  },
  addChipsButton: {
    backgroundColor: "#262338",
    borderWidth: 1,
    borderColor: "#D4AF37",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  addChipsText: {
    color: "#FACC15",
    fontSize: 12,
    fontWeight: "700",
  },
  exitButton: {
    backgroundColor: "#2E2E42",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  exitText: {
    color: "#D1D5DB",
    fontSize: 12,
    fontWeight: "700",
  },
  eventBanner: {
    backgroundColor: "#1E1E2E",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 12,
    gap: 8,
  },
  eventText: {
    color: "#FACC15",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  blockTitle: {
    color: "#F9FAFB",
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  blockActions: {
    gap: 8,
    marginTop: 4,
  },
  statusBanner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  spectatorBanner: {
    backgroundColor: "#1F2937",
    borderColor: "#6B7280",
  },
  spectatorBannerTitle: {
    color: "#F3F4F6",
    fontSize: 13,
    fontWeight: "800",
  },
  spectatorBannerBody: {
    color: "#D1D5DB",
    fontSize: 12,
    lineHeight: 18,
  },
  pendingBanner: {
    backgroundColor: "#064E3B",
    borderColor: "#34D399",
  },
  pendingBannerTitle: {
    color: "#A7F3D0",
    fontSize: 13,
    fontWeight: "800",
  },
  pendingBannerBody: {
    color: "#D1FAE5",
    fontSize: 12,
    lineHeight: 18,
  },
  shortageBanner: {
    backgroundColor: "#450A0A",
    borderColor: "#F87171",
  },
  shortageBannerTitle: {
    color: "#FECACA",
    fontSize: 13,
    fontWeight: "800",
  },
  shortageBannerBody: {
    color: "#FEE2E2",
    fontSize: 12,
    lineHeight: 18,
  },
  primaryButton: {
    backgroundColor: "#D4AF37",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "800",
  },
  finishButton: {
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  finishText: {
    color: "#F87171",
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryButton: {
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  secondaryText: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "700",
  },
  errorText: {
    color: "#F87171",
    fontSize: 13,
  },
  disabled: {
    opacity: 0.5,
  },
});
