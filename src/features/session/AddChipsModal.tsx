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
  readonly onAddChips: (participantId: string, amount: number) => void;
  readonly onClose: () => void;
}

export function AddChipsModal({ visible, participants, onAddChips, onClose }: AddChipsModalProps) {
  const [selectedId, setSelectedId] = useState<string>(participants[0]?.id ?? "");
  const [selectedAmount, setSelectedAmount] = useState<number>(1000);

  const activeId = participants.some((p) => p.id === selectedId)
    ? selectedId
    : (participants[0]?.id ?? "");

  const handleConfirm = () => {
    if (!activeId) return;
    onAddChips(activeId, selectedAmount);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>チップを追加（リバイ）</Text>

          <Text style={styles.label}>対象プレイヤー</Text>
          <View style={styles.playerList}>
            {participants.map((p) => {
              const selected = p.id === activeId;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setSelectedId(p.id)}
                  style={[styles.playerChip, selected && styles.playerChipSelected]}
                >
                  <Text style={[styles.playerName, selected && styles.playerNameSelected]}>
                    {p.displayName}
                  </Text>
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
            <Pressable style={styles.cancelButton} onPress={onClose}>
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
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    justifyContent: "center",
    padding: 20,
  },
  sheet: {
    backgroundColor: "#1E1E2E",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#31314A",
    padding: 18,
    gap: 14,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "800",
  },
  label: {
    color: "#9CA3AF",
    fontSize: 12,
    fontWeight: "700",
  },
  playerList: {
    gap: 8,
  },
  playerChip: {
    backgroundColor: "#14141F",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2E2E42",
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  playerChipSelected: {
    borderColor: "#D4AF37",
    backgroundColor: "#262338",
  },
  playerName: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "700",
  },
  playerNameSelected: {
    color: "#FACC15",
  },
  playerMeta: {
    color: "#9CA3AF",
    fontSize: 11,
  },
  playerMetaSelected: {
    color: "#E5E7EB",
  },
  amountRow: {
    flexDirection: "row",
    gap: 8,
  },
  amountPill: {
    flex: 1,
    backgroundColor: "#14141F",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2E2E42",
    paddingVertical: 10,
    alignItems: "center",
  },
  amountPillSelected: {
    backgroundColor: "#D4AF37",
    borderColor: "#D4AF37",
  },
  amountText: {
    color: "#D1D5DB",
    fontSize: 13,
    fontWeight: "800",
  },
  amountTextSelected: {
    color: "#111827",
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelText: {
    color: "#D1D5DB",
    fontSize: 14,
    fontWeight: "700",
  },
  confirmButton: {
    flex: 1,
    backgroundColor: "#D4AF37",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  confirmText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "800",
  },
});
