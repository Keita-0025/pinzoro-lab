import { getInitialURL, useLinkingURL } from "expo-linking";
import { useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/features/auth/AuthContext";

interface AuthCallbackViewProps {
  readonly onFinished: () => void;
}

export function AuthCallbackView({ onFinished }: AuthCallbackViewProps) {
  const { loading, user, completeOAuthCallbackUrl } = useAuth();
  const linkingUrl = useLinkingURL();
  const handledRef = useRef(false);

  useEffect(() => {
    if (loading || handledRef.current) return;
    handledRef.current = true;

    if (user) {
      onFinished();
      return;
    }

    const resolveUrl = linkingUrl ? Promise.resolve(linkingUrl) : getInitialURL();
    void resolveUrl
      .then((url) => (url ? completeOAuthCallbackUrl(url) : undefined))
      .finally(() => {
        onFinished();
      });
  }, [loading, user, linkingUrl, completeOAuthCallbackUrl, onFinished]);

  return (
    <View style={styles.container}>
      <ActivityIndicator color="#D4AF37" size="large" />
      <Text style={styles.label}>認証情報を確認中...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },
  label: {
    color: "#D1D5DB",
    fontSize: 14,
    fontWeight: "600",
  },
});
