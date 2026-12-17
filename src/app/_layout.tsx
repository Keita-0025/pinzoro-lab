import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { CASINO_THEME } from "@/components/casino/theme.data";
import { FullscreenOverlayHost } from "@/components/FullscreenOverlayHost";
import { RootErrorBoundary } from "@/components/RootErrorBoundary";
import { AuthProvider } from "@/features/auth/AuthContext";
import { LocalSessionProvider } from "@/features/session/LocalSessionContext";
import { StartScreenHost } from "@/features/startScreen/StartScreenHost";

export default function RootLayout() {
  return (
    <RootErrorBoundary>
      <AuthProvider>
        <LocalSessionProvider>
          <StatusBar style="light" />
          <StartScreenHost>
            <FullscreenOverlayHost>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: CASINO_THEME.lacquerBg },
                }}
              />
            </FullscreenOverlayHost>
          </StartScreenHost>
        </LocalSessionProvider>
      </AuthProvider>
    </RootErrorBoundary>
  );
}
