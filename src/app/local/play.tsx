import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChipStackView } from "@/components/ChipStackView";
import { formatHandLabel, getHandAccentColor } from "@/features/games/chinchiro/handLabel";
import { SlotMachineRenderer } from "@/features/games/chinchiro/renderers/slot/SlotMachineRenderer";
import { AddChipsModal } from "@/features/session/AddChipsModal";
import { useLocalSession } from "@/features/session/LocalSessionContext";

export default function LocalPlayScreen() {
  const router = useRouter();
  const [addModalOpen, setAddModalOpen] = useState(false);
  const { state, applyRoll, nextRound, addChips, finishSession } = useLocalSession();
  const { session, activeRound, config } = state;

  if (!session || !activeRound) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <Text style={styles.title}>セッションが開始されていません</Text>
          <Pressable style={styles.secondaryButton} onPress={() => router.replace("/local/setup")}>
            <Text style={styles.secondaryButtonText}>セットアップへ戻る</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const parent = session.participants.find((p) => p.id === activeRound.parentId);
  const activePlayerId =
    activeRound.phase === "PARENT_TURN"
      ? activeRound.parentId
      : activeRound.phase === "CHILD_TURNS"
        ? activeRound.childIds[activeRound.activeChildIndex]
        : null;
  const activePlayer = session.participants.find((p) => p.id === activePlayerId);
  const remainingRolls = activeRound.maxRolls - activeRound.rollsUsed;
  const isSettled = activeRound.phase === "SETTLED";
  const displayCycleNo = isSettled
    ? (session.rounds[session.rounds.length - 1]?.cycleNo ?? session.cycleNo)
    : session.cycleNo;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.meta}>
              {displayCycleNo}周目・{session.rounds.length + (isSettled ? 0 : 1)}局目 / BET{" "}
              {config.baseBet}
            </Text>
            <Text style={styles.parentLabel}>親：{parent?.displayName ?? "-"}</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable style={styles.addChipsButton} onPress={() => setAddModalOpen(true)}>
              <Text style={styles.addChipsButtonText}>＋チップ</Text>
            </Pressable>
            <Pressable
              style={styles.endButton}
              onPress={() => {
                finishSession();
                router.replace("/local/summary");
              }}
            >
              <Text style={styles.endButtonText}>終了</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.turnCard}>
          {isSettled ? (
            <>
              <Text style={styles.turnHeading}>精算完了！</Text>
              <View style={styles.deltaList}>
                {session.participants.map((p) => {
                  const delta = activeRound.chipDeltas[p.id] ?? 0;
                  return (
                    <View key={p.id} style={styles.deltaRow}>
                      <Text style={styles.deltaName}>{p.displayName}</Text>
                      <Text
                        style={[
                          styles.deltaValue,
                          delta > 0 && styles.deltaPlus,
                          delta < 0 && styles.deltaMinus,
                        ]}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <Pressable style={styles.nextRoundButton} onPress={nextRound}>
                <Text style={styles.nextRoundText}>次の局へ（親交代）</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.turnBadge}>
                {activeRound.phase === "PARENT_TURN" ? "親のターン" : "子のターン"} ・ 残り
                {remainingRolls}回
              </Text>
              <Text style={styles.turnHeading}>{activePlayer?.displayName} の番</Text>
              {activeRound.parentHand && (
                <Text
                  style={[
                    styles.parentHandText,
                    { color: getHandAccentColor(activeRound.parentHand) },
                  ]}
                >
                  親の役：{formatHandLabel(activeRound.parentHand)}
                </Text>
              )}
            </>
          )}
        </View>

        <SlotMachineRenderer
          disabled={isSettled}
          allowVita={config.allowVita}
          vitaTriggerRate={config.vitaTriggerRate}
          onRollComplete={applyRoll}
        />

        <View style={styles.roster}>
          <Text style={styles.rosterTitle}>参加メンバーの持ちチップ</Text>
          {session.participants.map((participant) => {
            const isParent = participant.id === activeRound.parentId;
            const isTurn = participant.id === activePlayerId;
            return (
              <View
                key={participant.id}
                style={[styles.playerCard, isTurn && styles.playerCardActive]}
              >
                <View style={styles.playerHeader}>
                  <Text style={styles.playerName}>{participant.displayName}</Text>
                  <View style={styles.badges}>
                    {isParent && <Text style={styles.parentBadge}>親</Text>}
                    {isTurn && <Text style={styles.turnMiniBadge}>手番</Text>}
                  </View>
                </View>
                <ChipStackView amount={participant.currentChips} compact />
              </View>
            );
          })}
        </View>
      </ScrollView>

      <AddChipsModal
        visible={addModalOpen}
        participants={session.participants}
        onAddChips={addChips}
        onClose={() => setAddModalOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#14141F",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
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
  },
  meta: {
    color: "#D4AF37",
    fontSize: 12,
    fontWeight: "700",
  },
  parentLabel: {
    color: "#F9FAFB",
    fontSize: 16,
    fontWeight: "800",
  },
  topActions: {
    flexDirection: "row",
    gap: 8,
  },
  addChipsButton: {
    backgroundColor: "#262338",
    borderWidth: 1,
    borderColor: "#D4AF37",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  addChipsButtonText: {
    color: "#FACC15",
    fontSize: 13,
    fontWeight: "700",
  },
  endButton: {
    backgroundColor: "#2E2E42",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  endButtonText: {
    color: "#F87171",
    fontSize: 13,
    fontWeight: "700",
  },
  turnCard: {
    backgroundColor: "#1E1E2E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 14,
    gap: 8,
  },
  turnBadge: {
    color: "#D4AF37",
    fontSize: 12,
    fontWeight: "700",
  },
  turnHeading: {
    color: "#F9FAFB",
    fontSize: 20,
    fontWeight: "900",
  },
  parentHandText: {
    fontSize: 13,
    fontWeight: "800",
  },
  deltaList: {
    gap: 6,
  },
  deltaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  deltaName: {
    color: "#D1D5DB",
    fontSize: 14,
    fontWeight: "600",
  },
  deltaValue: {
    color: "#9CA3AF",
    fontSize: 15,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  deltaPlus: {
    color: "#34D399",
  },
  deltaMinus: {
    color: "#F87171",
  },
  nextRoundButton: {
    marginTop: 6,
    backgroundColor: "#D4AF37",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  nextRoundText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "800",
  },
  roster: {
    gap: 10,
  },
  rosterTitle: {
    color: "#9CA3AF",
    fontSize: 12,
    fontWeight: "700",
  },
  playerCard: {
    backgroundColor: "#1E1E2E",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 12,
    gap: 8,
  },
  playerCardActive: {
    borderColor: "#D4AF37",
  },
  playerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  playerName: {
    color: "#F9FAFB",
    fontSize: 15,
    fontWeight: "700",
  },
  badges: {
    flexDirection: "row",
    gap: 6,
  },
  parentBadge: {
    backgroundColor: "#7C3AED",
    color: "#F9FAFB",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  turnMiniBadge: {
    backgroundColor: "#D4AF37",
    color: "#111827",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "800",
  },
  secondaryButton: {
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  secondaryButtonText: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "700",
  },
});
