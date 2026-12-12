import { useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthCallbackView } from "@/features/auth/AuthCallbackView";

export default function AuthCallbackScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <AuthCallbackView onFinished={() => router.replace("/profile")} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#14141F",
  },
});
