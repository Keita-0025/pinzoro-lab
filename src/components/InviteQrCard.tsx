import { StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

interface InviteQrCardProps {
  readonly inviteCode: string;
}

export function InviteQrCard({ inviteCode }: InviteQrCardProps) {
  const payload = `pinzoro-lab://join/${inviteCode}`;

  return (
    <View style={styles.card}>
      <Text style={styles.label}>友達にスキャンしてもらう</Text>
      <View style={styles.qrFrame}>
        <QRCode value={payload} size={160} backgroundColor="#FFFFFF" color="#111827" />
      </View>
      <Text style={styles.codeText}>{inviteCode}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1E1E2E",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#D4AF37",
    padding: 16,
    alignItems: "center",
    gap: 12,
  },
  label: {
    color: "#D1D5DB",
    fontSize: 12,
    fontWeight: "700",
  },
  qrFrame: {
    backgroundColor: "#FFFFFF",
    padding: 12,
    borderRadius: 12,
  },
  codeText: {
    color: "#FACC15",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 4,
  },
});
