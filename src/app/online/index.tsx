import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OnlineLobbyPanel } from "@/features/online/OnlineLobbyPanel";

export default function OnlineLobbyScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <OnlineLobbyPanel
        onBack={() => router.back()}
        onOpenProfile={() => router.push("/profile")}
        onEnterRoom={(sessionId) => router.push(`/online/room/${sessionId}`)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#14141F",
  },
});
