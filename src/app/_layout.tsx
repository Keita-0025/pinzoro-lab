import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LocalSessionProvider } from "@/features/session/LocalSessionContext";

export default function RootLayout() {
  return (
    <LocalSessionProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: "#14141F" },
        }}
      />
    </LocalSessionProvider>
  );
}
