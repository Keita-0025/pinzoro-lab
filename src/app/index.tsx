import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChipStackView } from "@/components/ChipStackView";
import { useAuth } from "@/features/auth/AuthContext";
import { useLocalSession } from "@/features/session/LocalSessionContext";

export default function HomeScreen() {
  const router = useRouter();
  const { state } = useLocalSession();
  const { user } = useAuth();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topHeader}>
        <Pressable style={styles.accountPill} onPress={() => router.push("/profile")}>
          <Text style={styles.accountPillText}>{user ? user.displayName : "ログイン / 設定"}</Text>
        </Pressable>
      </View>
      <View style={styles.container}>
        <View style={styles.hero}>
          <Text style={styles.badge}>PINZORO LAB</Text>
          <Text style={styles.title}>ピンゾロ研究所</Text>
          <Text style={styles.subtitle}>スロット × チンチロ</Text>
        </View>

        <View style={styles.previewCard}>
          <Text style={styles.previewLabel}>デフォルト持ちチップ</Text>
          <ChipStackView amount={state.config.initialChips} />
        </View>

        <View style={styles.actions}>
          <Pressable
            style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
            onPress={() => router.push("/local/setup")}
          >
            <Text style={styles.primaryButtonText}>1台回しで遊ぶ</Text>
            <Text style={styles.primaryButtonSub}>オフラインOK・ビタ押しあり</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
            onPress={() => router.push("/online")}
          >
            <Text style={styles.secondaryButtonText}>オンラインルームで遊ぶ</Text>
            <Text style={styles.secondaryButtonSub}>招待コード参加・リアルタイム同期</Text>
          </Pressable>

          <View style={styles.footerRow}>
            <Pressable
              style={({ pressed }) => [styles.ghostButton, pressed && styles.buttonPressed]}
              onPress={() => router.push("/friends")}
            >
              <Text style={styles.ghostButtonText}>フレンド</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.ghostButton, pressed && styles.buttonPressed]}
              onPress={() => router.push("/history")}
            >
              <Text style={styles.ghostButtonText}>対戦履歴</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#14141F",
  },
  topHeader: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  accountPill: {
    backgroundColor: "#1E1E2E",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#2E2E42",
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  accountPillText: {
    color: "#E5E7EB",
    fontSize: 12,
    fontWeight: "700",
  },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 24,
  },
  hero: {
    alignItems: "center",
    gap: 8,
  },
  badge: {
    color: "#D4AF37",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 3,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 34,
    fontWeight: "800",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 14,
  },
  previewCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#1E1E2E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#2E2E42",
    padding: 16,
    gap: 10,
  },
  previewLabel: {
    color: "#9CA3AF",
    fontSize: 12,
    fontWeight: "600",
  },
  actions: {
    width: "100%",
    maxWidth: 360,
    gap: 12,
  },
  primaryButton: {
    backgroundColor: "#D4AF37",
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 4,
  },
  buttonPressed: {
    opacity: 0.85,
  },
  primaryButtonText: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "800",
  },
  primaryButtonSub: {
    color: "#374151",
    fontSize: 12,
    fontWeight: "600",
  },
  secondaryButton: {
    backgroundColor: "#1E1E2E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#31314A",
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: "center",
    gap: 4,
  },
  secondaryButtonText: {
    color: "#F9FAFB",
    fontSize: 16,
    fontWeight: "800",
  },
  secondaryButtonSub: {
    color: "#9CA3AF",
    fontSize: 11,
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 24,
  },
  ghostButton: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  ghostButtonText: {
    color: "#D4AF37",
    fontSize: 14,
    fontWeight: "700",
  },
});
