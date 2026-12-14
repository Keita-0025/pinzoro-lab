import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { GAME_CATALOG } from "@/domain/games/catalog.data";
import type { GameType } from "@/domain/session/session";

interface GameSwitcherModalProps {
  readonly visible: boolean;
  readonly currentGameType: GameType;
  readonly onSelectGame: (gameType: GameType) => void;
  readonly onClose: () => void;
}

export function GameSwitcherModal({
  visible,
  currentGameType,
  onSelectGame,
  onClose,
}: GameSwitcherModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>ゲームを切り替える</Text>
          <Text style={styles.subtitle}>持ちチップと親の順番はそのまま引き継がれます</Text>

          <View style={styles.list}>
            {GAME_CATALOG.map((game) => {
              const isSelected = game.id === currentGameType;
              return (
                <Pressable
                  key={game.id}
                  style={[styles.gameOption, isSelected && styles.gameOptionSelected]}
                  onPress={() => {
                    if (!isSelected) {
                      onSelectGame(game.id);
                    }
                    onClose();
                  }}
                >
                  <View style={styles.optionHeader}>
                    <Text style={styles.optionTitle}>{game.label}</Text>
                    <Text style={[styles.badge, isSelected && styles.badgeSelected]}>
                      {isSelected ? "プレイ中" : game.badge}
                    </Text>
                  </View>
                  <Text style={styles.optionDesc}>{game.description}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>閉じる</Text>
          </Pressable>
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
  card: {
    backgroundColor: "#1E0F16",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(246, 211, 149, 0.45)",
    padding: 20,
    gap: 14,
  },
  title: {
    color: "#FFF6E4",
    fontSize: 18,
    fontWeight: "800",
  },
  subtitle: {
    color: "#C7B8B2",
    fontSize: 12,
  },
  list: {
    gap: 10,
  },
  gameOption: {
    backgroundColor: "#14090E",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(247, 222, 198, 0.14)",
    padding: 14,
    gap: 6,
  },
  gameOptionSelected: {
    borderColor: "#F6D395",
    backgroundColor: "#381120",
  },
  optionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  optionTitle: {
    color: "#FFF6E4",
    fontSize: 15,
    fontWeight: "800",
  },
  badge: {
    backgroundColor: "#28141D",
    color: "#C7B8B2",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  badgeSelected: {
    backgroundColor: "#F6D395",
    color: "#1D1206",
  },
  optionDesc: {
    color: "#C7B8B2",
    fontSize: 12,
    lineHeight: 18,
  },
  closeButton: {
    backgroundColor: "#28141D",
    borderWidth: 1,
    borderColor: "rgba(247, 222, 198, 0.16)",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  closeText: {
    color: "#FFF6E4",
    fontSize: 14,
    fontWeight: "700",
  },
});
