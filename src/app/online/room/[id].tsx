import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OnlineRoomView } from "@/features/online/OnlineRoomView";

export default function OnlineRoomScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const sessionId = typeof params.id === "string" ? params.id : "";

  return (
    <SafeAreaView style={styles.safeArea}>
      <OnlineRoomView sessionId={sessionId} onExit={() => router.replace("/online")} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#14141F",
  },
});
