import * as MediaLibrary from "expo-media-library";
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";
import { captureRef } from "react-native-view-shot";

export type CaptureViewTarget = ComponentRef<typeof View>;

export type SavePhotoResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "permission_denied" | "capture_failed" };

export async function saveViewToPhotoLibrary(
  viewRef: RefObject<CaptureViewTarget | null>,
): Promise<SavePhotoResult> {
  if (!viewRef.current) {
    return { ok: false, reason: "capture_failed" };
  }

  try {
    const permission = await MediaLibrary.requestPermissionsAsync(true);
    if (!permission.granted) {
      return { ok: false, reason: "permission_denied" };
    }

    const uri = await captureRef(viewRef, {
      format: "png",
      quality: 1,
    });
    await MediaLibrary.Asset.create(uri);
    return { ok: true };
  } catch {
    return { ok: false, reason: "capture_failed" };
  }
}
