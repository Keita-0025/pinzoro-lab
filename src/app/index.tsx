import { StyleSheet, Text, View } from "react-native";
import { ChipStackView } from "@/components/ChipStackView";
import { useLocalSession } from "@/features/session/LocalSessionContext";

export default function HomeScreen() {
  const { state } = useLocalSession();

  return (
    <View style={styles.container}>
      <Text style={styles.badge}>PINZORO LAB</Text>
      <Text style={styles.title}>ピンゾロ研究所</Text>
      <Text style={styles.subtitle}>スロット × チンチロ</Text>
      <View style={styles.previewCard}>
        <Text style={styles.previewLabel}>デフォルト持ちチップ</Text>
        <ChipStackView amount={state.config.initialChips} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#14141F",
    padding: 24,
    gap: 14,
  },
  badge: {
    color: "#D4AF37",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 3,
  },
  title: {
    color: "#F9FAFB",
    fontSize: 32,
    fontWeight: "800",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 14,
  },
  previewCard: {
    marginTop: 16,
    width: "100%",
    maxWidth: 340,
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
});
