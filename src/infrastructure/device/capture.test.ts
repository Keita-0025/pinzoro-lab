import { expect, it, vi } from "vitest";
import { type CaptureViewTarget, saveViewToPhotoLibrary } from "./capture";

const { permission, create } = vi.hoisted(() => ({
  permission: vi.fn(async () => ({ granted: true })),
  create: vi.fn(async (uri: string) => {
    if (!uri.endsWith(".png")) throw Error("invalid image");
  }),
}));
vi.mock("expo-media-library", () => ({ requestPermissionsAsync: permission, Asset: { create } }));
vi.mock("react-native-view-shot", () => ({ captureRef: async () => "file:///result.png" }));
const card = { current: {} as CaptureViewTarget };

it("SDK 58の写真ライブラリで精算カードの保存に成功する", async () => {
  expect(await saveViewToPhotoLibrary(card)).toEqual({ ok: true });
});
it("写真の許可がなければ拒否を返す", async () => {
  permission.mockResolvedValueOnce({ granted: false });
  expect(await saveViewToPhotoLibrary(card)).toEqual({ ok: false, reason: "permission_denied" });
});
it("保存に失敗しても画面に失敗を返せる", async () => {
  create.mockRejectedValueOnce(new Error("disk full"));
  expect(await saveViewToPhotoLibrary(card)).toEqual({ ok: false, reason: "capture_failed" });
});
