import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { CASINO_THEME } from "@/components/casino/theme.data";
import { AuthProvider } from "@/features/auth/AuthContext";
import { LocalSessionProvider } from "@/features/session/LocalSessionContext";
import { StartScreenHost } from "@/features/startScreen/StartScreenHost";

export default function RootLayout() {
  return (
    <AuthProvider>
      <LocalSessionProvider>
        <StatusBar style="light" />
        <StartScreenHost>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: CASINO_THEME.lacquerBg },
            }}
          />
        </StartScreenHost>
      </LocalSessionProvider>
    </AuthProvider>
  );
}
