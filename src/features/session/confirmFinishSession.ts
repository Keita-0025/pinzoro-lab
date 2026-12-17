import { Alert } from "react-native";

let isFinishConfirmOpen = false;

export function confirmFinishSession(onConfirm: () => void): void {
  if (isFinishConfirmOpen) {
    return;
  }
  isFinishConfirmOpen = true;
  Alert.alert(
    "遊びを終了しますか？",
    "現在のチップ残高で結果を確定して終了します。",
    [
      {
        text: "キャンセル",
        style: "cancel",
        onPress: () => {
          isFinishConfirmOpen = false;
        },
      },
      {
        text: "終了する",
        style: "destructive",
        onPress: () => {
          try {
            onConfirm();
          } finally {
            isFinishConfirmOpen = false;
          }
        },
      },
    ],
    {
      cancelable: true,
      onDismiss: () => {
        isFinishConfirmOpen = false;
      },
    },
  );
}
