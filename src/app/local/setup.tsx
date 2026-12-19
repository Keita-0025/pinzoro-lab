import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CASINO_THEME } from "@/components/casino/theme.data";
import {
  isPresentationFrequencyE2eFlow,
  PRESENTATION_FREQUENCY_E2E_FLOW,
} from "@/features/games/chinchiro/renderers/slot/e2eSlotRng";
import { useLocalSession } from "@/features/session/LocalSessionContext";
import { LocalSetupForm } from "@/features/session/LocalSetupForm";

export default function LocalSetupScreen() {
  const router = useRouter();
  const { e2eFlow } = useLocalSearchParams<{ e2eFlow?: string | string[] }>();
  const { state, startSession } = useLocalSession();
  const isE2eFlow = isPresentationFrequencyE2eFlow(e2eFlow);

  return (
    <SafeAreaView style={styles.safeArea}>
      <LocalSetupForm
        defaultConfig={state.config}
        onBack={() => router.back()}
        onStart={(playerNames, config) => {
          startSession(playerNames, config);
          if (isE2eFlow) {
            router.replace({
              pathname: "/local/play",
              params: { e2eFlow: PRESENTATION_FREQUENCY_E2E_FLOW },
            });
            return;
          }
          router.replace("/local/play");
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: CASINO_THEME.lacquerBg,
  },
});
