import { StyleSheet, Text, View } from "react-native";

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.badge}>PINZORO LAB</Text>
      <Text style={styles.title}>ピンゾロ研究所</Text>
      <Text style={styles.subtitle}>スロット × チンチロ 実験準備中</Text>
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
    gap: 12,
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
});
