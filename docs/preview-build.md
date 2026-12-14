# Preview ビルド & 配信運用（EAS ビルド枠 0 消費）

`pinzoro-lab` の Preview 配信は、JS のみの変更とネイティブ構成変更を自動で分離して運用する：

1. **JS のみの変更（日常の開発）**：`.github/workflows/eas-update-preview.yml` が `eas update --channel preview` で 1〜2 分で OTA 配信する。
2. **ネイティブ構成の変更（`@expo/fingerprint` 変化時）**：`.github/workflows/eas-build-preview.yml` が GitHub Actions 無料ランナー上で `eas build --local` を実行し、ビルド済み APK を GitHub Releases（`preview-android-<fingerprint>`）へ自動公開する。EAS の月間ビルド枠は消費しない。

---

## 1. 署名鍵（Android Keystore）の運用

`build-android` ジョブは GitHub Secrets の有無に応じて署名方式を自動で切り替える：

### 既定：EAS リモート管理の Keystore を使う

- 必要な GitHub Secret：`EXPO_TOKEN`（設定済み）
- 初回のみ、EAS に `preview` プロファイル用の Android Keystore が未登録だと `--non-interactive` ビルドが失敗する。ローカル端末で 1 回だけ以下を実行して Keystore を作成する：

```bash
npx eas-cli credentials -p android
```

- 対話メニューで `preview` → `Keystore: Manage everything needed to build your project` → `Set up a new Android Keystore` を選ぶ。以降は GitHub Actions 側で自動取得・署名される。

### 任意：GitHub Secrets でローカル署名を使う

EAS サーバーへ Keystore を置かずに完結させたい場合は、`EXPO_TOKEN` に加えて以下の 4 つの GitHub Secrets をすべて登録する（1〜3 個だけ設定した中途半端な状態は設定ミス防止のため即時エラーとする）：

- `ANDROID_KEYSTORE_BASE64`（Keystore ファイルの Base64 文字列）
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

4 つすべてが揃っている場合、ジョブ実行中のみ一時ファイル（`$RUNNER_TEMP` の keystore と `credentials.json`）および一時的な `eas.json` 設定を用いてローカル署名し、終了時に必ず削除・復元する。

---

## 2. 手動実行（`workflow_dispatch`）

GitHub Actions の `EAS Build Preview` から手動実行できる：

- `force_build`（boolean、既定 `false`）：既存リリースがある場合でも再ビルドし、APK を `--clobber` で上書き更新する。
- `platform`（choice、既定 `android`）：ビルド対象プラットフォームを指定する。

---

## 3. 将来の iOS 拡張手順

`detect-fingerprint` ジョブはプラットフォーム別の出力（`android_fingerprint`・`android_release_tag`・`needs_android_build`）に分離しており、`push` 時は既定で `all` として全プラットフォームを判定するため、iOS を追加する際は以下を横並びに追加するだけで拡張できる：

1. `workflow_dispatch.inputs.platform.options` に `ios`・`all` を追加し、必要に応じて `default` を `all` にする。
2. `detect-fingerprint` に `platforms: ["ios"]` の fingerprint 計算と `preview-ios-<fingerprint>` リリース確認を追加し、`ios_fingerprint`・`ios_release_tag`・`needs_ios_build` を出力する。
3. `build-android` と横並びに `build-ios` ジョブ（`runs-on: macos-latest`、`needs: detect-fingerprint`、`if: needs.detect-fingerprint.outputs.needs_ios_build == 'true'`）を追加する。あわせて `eas.json` の `build.preview.ios` で配布方式（Ad Hoc 実機配布か `simulator: true` か）を決める。
