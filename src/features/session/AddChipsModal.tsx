import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

const ADD_AMOUNT_OPTIONS = [500, 1000, 2000, 5000] as const;

interface AddChipsParticipant {
  readonly id: string;
  readonly displayName: string;
  readonly currentChips: number;
  readonly addedChips: number;
}

interface AddChipsModalProps {
  readonly visible: boolean;
  readonly participants: readonly AddChipsParticipant[];
  readonly preferredTargetId?: string | null;
  readonly onAddChips: (participantId: string, amount: number) => void;
  readonly onClose: () => void;
}

export function AddChipsModal({
  visible,
  participants,
  preferredTargetId,
  onAddChips,
  onClose,
}: AddChipsModalProps) {
  const defaultTargetId =
    participants.find((p) => p.id === preferredTargetId)?.id ??
    participants.find((p) => p.currentChips <= 0)?.id ??
    participants[0]?.id ??
    "";
  const [selectedId, setSelectedId] = useState<string>("");
  const [selectedAmount, setSelectedAmount] = useState<number>(1000);

  const activeId = participants.some((p) => p.id === selectedId) ? selectedId : defaultTargetId;

  const handleClose = () => {
    setSelectedId("");
    onClose();
  };

  const handleConfirm = () => {
    if (!activeId) return;
    onAddChips(activeId, selectedAmount);
    handleClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>チップを追加（リバイ）</Text>

          <Text style={styles.label}>対象プレイヤー</Text>
          <View style={styles.playerList}>
            {participants.map((p) => {
              const selected = p.id === activeId;
              const isSpectating = p.currentChips <= 0;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setSelectedId(p.id)}
                  style={[styles.playerChip, selected && styles.playerChipSelected]}
                >
                  <View style={styles.playerNameRow}>
                    <Text style={[styles.playerName, selected && styles.playerNameSelected]}>
                      {p.displayName}
                    </Text>
                    {isSpectating && <Text style={styles.spectatorTag}>観戦中</Text>}
                  </View>
                  <Text style={[styles.playerMeta, selected && styles.playerMetaSelected]}>
                    所持 {p.currentChips} / 追加済 {p.addedChips}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>追加チップ数</Text>
          <View style={styles.amountRow}>
            {ADD_AMOUNT_OPTIONS.map((amount) => {
              const selected = selectedAmount === amount;
              return (
                <Pressable
                  key={amount}
                  onPress={() => setSelectedAmount(amount)}
                  style={[styles.amountPill, selected && styles.amountPillSelected]}
                >
                  <Text style={[styles.amountText, selected && styles.amountTextSelected]}>
                    +{amount}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actions}>
            <Pressable style={styles.cancelButton} onPress={handleClose}>
              <Text style={styles.cancelText}>キャンセル</Text>
            </Pressable>
            <Pressable style={styles.confirmButton} onPress={handleConfirm}>
              <Text style={styles.confirmText}>+{selectedAmount} 追加</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(6, 2, 5, 0.78)",
    justifyContent: "center",
    padding: 20,
  },
  sheet: {
    backgroundColor: "#1E0F16",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.45)",
    padding: 18,
    gap: 14,
  },
  title: {
    color: "#FFF6E4",
    fontSize: 18,
    fontWeight: "800",
  },
  label: {
    color: "#C7B8B2",
    fontSize: 12,
    fontWeight: "700",
  },
  playerList: {
    gap: 8,
  },
  playerChip: {
    backgroundColor: "#14090E",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(247, 222, 198, 0.14)",
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  playerChipSelected: {
    borderColor: "#F6D395",
    backgroundColor: "#381120",
  },
  playerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  spectatorTag: {
    backgroundColor: "rgba(156, 163, 175, 0.2)",
    color: "#D1D5DB",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  playerName: {
    color: "#FFF6E4",
    fontSize: 14,
    fontWeight: "700",
  },
  playerNameSelected: {
    color: "#FFE6AE",
  },
  playerMeta: {
    color: "#C7B8B2",
    fontSize: 11,
  },
  playerMetaSelected: {
    color: "#FFF6E4",
  },
  amountRow: {
    flexDirection: "row",
    gap: 8,
  },
  amountPill: {
    flex: 1,
    backgroundColor: "#14090E",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(247, 222, 198, 0.14)",
    paddingVertical: 10,
    alignItems: "center",
  },
  amountPillSelected: {
    backgroundColor: "#F6D395",
    borderColor: "#FFF1C9",
  },
  amountText: {
    color: "#FFF6E4",
    fontSize: 13,
    fontWeight: "800",
  },
  amountTextSelected: {
    color: "#1D1206",
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: "#28141D",
    borderWidth: 1,
    borderColor: "rgba(247, 222, 198, 0.16)",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelText: {
    color: "#C7B8B2",
    fontSize: 14,
    fontWeight: "700",
  },
  confirmButton: {
    flex: 1,
    backgroundColor: "#F6D395",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  confirmText: {
    color: "#1D1206",
    fontSize: 14,
    fontWeight: "800",
  },
});
