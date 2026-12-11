import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FriendsPanel } from "@/features/friends/FriendsPanel";

export default function FriendsScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <FriendsPanel onBack={() => router.back()} onOpenProfile={() => router.push("/profile")} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#14141F",
  },
});
