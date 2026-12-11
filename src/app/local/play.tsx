import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChipStackView } from "@/components/ChipStackView";
import { useLocalSession } from "@/features/session/LocalSessionContext";

export default function LocalPlayScreen() {
  const router = useRouter();
  const { state, resetSession } = useLocalSession();

  if (!state.session) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <Text style={styles.title}>セッションが開始されていません</Text>
          <Pressable style={styles.button} onPress={() => router.replace("/local/setup")}>
            <Text style={styles.buttonText}>セットアップへ戻る</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.meta}>
          {state.session.cycleNo}周目 / 基本ベット {state.config.baseBet}
        </Text>
        <Text style={styles.title}>スロットチンチロ（PR-Cでリール実装予定）</Text>
        {state.session.participants.map((participant) => (
          <View key={participant.id} style={styles.card}>
            <Text style={styles.playerName}>{participant.displayName}</Text>
            <ChipStackView amount={participant.currentChips} compact />
          </View>
        ))}
        <Pressable
          style={styles.button}
          onPress={() => {
            resetSession();
            router.replace("/");
          }}
        >
          <Text style={styles.buttonText}>ホームへ戻る</Text>
        </Pressable>
      </View>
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
  container: {
    flex: 1,
    padding: 20,
    gap: 12,
  },
  meta: {
    color: "#D4AF37",
    fontSize: 13,
    fontWeight: "700",
  },
  title: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "800",
  },
  card: {
    backgroundColor: "#1E1E2E",
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  playerName: {
    color: "#F9FAFB",
    fontSize: 15,
    fontWeight: "700",
  },
  button: {
    marginTop: 8,
    backgroundColor: "#2E2E42",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "700",
  },
});
