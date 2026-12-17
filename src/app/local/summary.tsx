import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CASINO_THEME } from "@/components/casino/theme.data";
import { useLocalSession } from "@/features/session/LocalSessionContext";
import { toReplayRounds } from "@/features/session/replayWindow";
import { SessionSummaryView } from "@/features/session/SessionSummaryView";

export default function LocalSummaryScreen() {
  const router = useRouter();
  const { state, resumeSession, resetSession } = useLocalSession();

  if (!state.session || state.summary.length === 0) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <Text style={styles.emptyTitle}>精算データがありません</Text>
          <Pressable style={styles.button} onPress={() => router.replace("/")}>
            <Text style={styles.buttonText}>ホームへ戻る</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <SessionSummaryView
        rounds={toReplayRounds(state.session.rounds, state.summary)}
        settings={{ ...state.config }}
        summary={state.summary}
        onResumeSession={() => {
          resumeSession();
          router.replace("/local/play");
        }}
        onFinishAndGoHome={() => {
          resetSession();
          router.replace("/");
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: CASINO_THEME.lacquerBg,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    padding: 24,
  },
  emptyTitle: {
    color: CASINO_THEME.ivoryText,
    fontSize: 18,
    fontWeight: "800",
  },
  button: {
    backgroundColor: CASINO_THEME.cardBg,
    borderWidth: 1,
    borderColor: CASINO_THEME.goldBorder,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  buttonText: {
    color: CASINO_THEME.goldWarmText,
    fontSize: 14,
    fontWeight: "700",
  },
});
