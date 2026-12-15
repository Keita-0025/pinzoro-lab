# Preview ビルド & 配信運用（EAS ビルド枠 0 消費）

`pinzoro-lab` の Preview 配信は、JS のみの変更とネイティブ構成変更を自動で分離して運用する：

1. **JS のみの変更（日常の開発）**：`.github/workflows/eas-update-preview.yml` が `main` への push 時（および手動 `workflow_dispatch` 時）に、`--channel preview --environment preview` へ 2 つの独立したジョブで 1〜2 分で OTA 自動配信する。
   - `publish-preview`：専用アプリ向け（`app.json` 既定の `fingerprint` ポリシー）。
   - `publish-preview-expo-go`：Expo Go（SDK 58）向け（`app.config.js` 経由で `EXPO_UPDATE_RUNTIME_POLICY=sdkVersion` → `exposdk:58.0.0`）。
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

---

## 4. Expo Go（SDK 58）向け自動配信と共有 URL

`.github/workflows/eas-update-preview.yml` は `main` push / `workflow_dispatch` 時に、`--channel preview --environment preview` へ独立 2 ジョブ（`needs` なし）で配信する：

| ジョブ                    | 対象              | `EXPO_UPDATE_RUNTIME_POLICY` | 実効 `runtimeVersion`                  |
| ------------------------- | ----------------- | ---------------------------- | -------------------------------------- |
| `publish-preview`         | 専用アプリ        | 未指定（`app.json` 既定）    | プラットフォーム別 `@expo/fingerprint` |
| `publish-preview-expo-go` | Expo Go（SDK 58） | `sdkVersion`                 | `exposdk:58.0.0`（Android / iOS 共通） |

- 片方のジョブが失敗しても他方の配信を妨げず、`runtimeVersion` が異なるため専用アプリと Expo Go は同一 `preview` チャンネル上で干渉しない。
- `app.config.js` は未指定時に `app.json` をそのまま返すため通常ビルドや fingerprint に影響しない。不正値はエラー終了する。

### 共有 URL（`projectId`: `da331907-4066-4c10-815c-41cb9b596211` / `channel`: `preview`）

- QR コード：`https://qr.expo.dev/eas-update?projectId=da331907-4066-4c10-815c-41cb9b596211&runtimeVersion=exposdk:58.0.0&channel=preview`
- URL テキスト取得：`https://qr.expo.dev/eas-update?projectId=da331907-4066-4c10-815c-41cb9b596211&runtimeVersion=exposdk:58.0.0&channel=preview&format=url`
- Expo Go 直接起動：`exp://u.expo.dev/da331907-4066-4c10-815c-41cb9b596211?channel-name=preview&runtime-version=exposdk:58.0.0`

### 利用条件・制約

- **SDK 一致**：端末の Expo Go が SDK 58 であること。
- **友達の iPhone から Mac なしで Viewer 利用**：Expo の Personal アカウントは招待不可（ログイン情報共有は禁止）。Organization アカウント（または Personal → Organization 変換後）へ友達を **Viewer** ロール（Expo Go 閲覧専用）で招待し、友達が iPhone の Expo Go に招待済みアカウントでサインインして共有 URL / QR または Projects タブの `preview` を開く。
- **Expo Go の制約**：カスタム URL scheme（`pinzoro-lab://`）、一部 `expo-updates` JS API、カスタムネイティブ設定は制限される（OAuth は `exp://**/**` を使用）。Expo Go 非対応ネイティブ追加時は専用アプリ Preview ビルドを使う。

### 配信後の確認手順

1. GitHub Actions `EAS Update Preview` で `Publish Preview Update` と `Publish Preview Update (Expo Go)` の両方が成功したことを確認する。
2. EAS Dashboard または `npx eas-cli update:list --branch preview` で、同一 `preview` ブランチに `exposdk:58.0.0` と fingerprint の両 Update が登録されていることを確認する。
3. 実機 iPhone の Expo Go（SDK 58）で共有 URL / QR を開き最新 JS で起動することを確認する。

### Expo Go だけを止めて復旧する

1. **新規配信を止める**：GitHub で承認必須の Environment を用意し、`publish-preview-expo-go` ジョブだけに `environment: expo-go-hold`（作成した名前）を設定する。保留中は承認せず、既に始まった配信の成否は別途確認する。ワークフロー全体や `publish-preview`、共有の `preview` チャンネルは変更しない。停止だけでは配信済みの版は戻らない。
2. **正常版に戻す**：`npx eas-cli update:list --branch preview` で Android / iOS ともに正常だった `exposdk:58.0.0` のグループ ID を確認し、`npx eas-cli update:republish --group <正常版のグループID> --destination-branch preview --platform all` でそのグループだけを再配信する。
3. **確認して再開する**：一覧で SDK 版の新しいグループと専用アプリの fingerprint 版が意図どおりか確認し、両 OS の Expo Go で共有 QR を開いて正常版の動作を確かめる。原因修正後、保留中の古い配信を却下してから一時設定を外し、次の配信で両ジョブの成功を確認する。
