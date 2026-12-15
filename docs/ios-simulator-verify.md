# オンデマンド型 iOS シミュレーター検証（GitHub Actions + Maestro）

クラウド上の各 AI セッション（Antigravity Remote / Codex Cloud / Claude Code Cloud）から、必要な時だけ並列・独立に iOS シミュレーター上で実画面検証を実行するための基盤です。

- 通常の小さな PR では起動しません（オンデマンド専用）。
- `ci.yml`・`auto-merge.yml` の必須チェックには含まれず、Auto Merge をブロックしません。
- マージ前に iOS 検証の完了を待ちたい場合は、PR を Draft のまま検証してから Ready for review にするか、`gh workflow run` で手動起動してください。
- Apple 有料アカウント不要の Simulator 向け Debug `.app` をビルドして `actions/cache` に保存し、ネイティブ構成（iOS `@expo/fingerprint`）が変わらない実行では再ビルドをスキップして最新 JS バンドルを Metro 経由で読み込みます。

---

## 1. 起動方法（3 パターン）

### A. `gh workflow run` で手動起動（推奨：任意ブランチ・任意フロー）

```bash
gh workflow run ios-simulator-verify.yml \
  -R Keita-0025/pinzoro-lab \
  --ref <branch-name> \
  -f flow=.maestro/smoke.yaml \
  -f pr_number=<PR番号>
```

| 入力パラメータ      | 既定値                | 説明                                                                                 |
| ------------------- | --------------------- | ------------------------------------------------------------------------------------ |
| `flow`              | `.maestro/smoke.yaml` | 実行する Maestro フローファイル（リポジトリ相対パス）                                |
| `pr_number`         | `""`                  | 結果コメントを投稿・更新する PR 番号（任意・先頭ゼロなしの正整数）                   |
| `force_rebuild_app` | `false`               | `true` にするとキャッシュを無視して Debug `.app` を強制再ビルド                      |
| `ios_simulator`     | `""`                  | 使用する iOS シミュレーター機種名（空なら最新ランタイムの `iPhone 17` 等を自動選択） |

### B. PR に `verify:ios` ラベルを付与

- PR に `verify:ios` ラベルを付けると起動します（`labeled`）。
- `verify:ios` ラベルが付いた状態で追加 push すると再実行されます（`synchronize`）。
- 他のラベルを付けただけでは起動しません。

### C. PR 本文に `[verify:ios]` を含める

- PR 本文に `[verify:ios]` を含めて作成・push（`opened` / `synchronize`）するか、本文編集で初めて `[verify:ios]` を追記（`edited`）すると起動します。
- すでに `[verify:ios]` が含まれている PR の本文追記（CodeRabbit サマリー更新など）やタイトル変更では再発火しません。
- 不要になったら本文から `[verify:ios]` を外すだけで以後の push では起動しなくなります。

---

## 2. 並列実行の扱い

- `pull_request` トリガーはジョブ単位で PR 番号ごとにグルーピングし、同一 PR への連続 push のみ古い実行をキャンセルします（スキップ対象イベントで実行中の検証がキャンセルされることはありません）。
- `workflow_dispatch` は `ref` と `flow` 単位で分離され、別ブランチや別セッションの実行を互いにキャンセルしません。

---

## 3. 結果と Artifact（スクショ・録画・ログ）の確認方法

実行完了後、以下から結果を確認できます：

1. **PR コメント**：`pull_request` 実行または `pr_number` 指定時は、対象 PR に結果テーブル（合否・キャッシュ状況・所要時間・Artifact 名）が投稿されます。コメント投稿だけを PR 番号単位で直列化し、[最大100件を待機](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)させます。PR イベントの head（手動実行では checkout した SHA）が投稿時の PR head と一致する場合に限り更新します。すでに新しい実行番号・試行番号の結果があれば更新しません。
2. **GitHub Actions Summary**：投稿を見送った場合も結果が残ります。Checked-out commit が実際の検証対象で、PR イベントでは通常テスト用マージコミットです。PR head (event) は別に表示します。Metro の初回バンドルを90秒待っても完了ログがない場合は、ログ末尾を出力し、録画・Maestro の前に失敗します。
3. **Artifact ダウンロード**：アップロードが成功し、Artifact ID を取得できたときだけダウンロード手順が表示されます。検証の合否と成果物の有無は別々に確認してください。

```bash
gh run list -R Keita-0025/pinzoro-lab -w ios-simulator-verify.yml --limit 5
gh run download <RUN_ID> -R Keita-0025/pinzoro-lab -n ios-simulator-verify-<RUN_ID>-<ATTEMPT> -D /tmp/ios-sim-artifacts
```

Artifact の構成：

- `screenshots/*.png`：Maestro の `takeScreenshot` で撮影した各画面＋終了時スナップショット（`99-final-state.png`）
- `recording.mp4`：`xcrun simctl io <UDID> recordVideo` による H.264 画面録画
- `logs/metro.log`：Metro バンドラーログ
- `logs/maestro.log`・`logs/maestro-debug/`：Maestro 実行ログ・デバッグ出力
- `logs/prebuild.log`・`logs/xcodebuild.log`：キャッシュミス時／強制再ビルド時のビルドログ

### PR 証跡の扱い

- スクショ・録画・ログはリポジトリ外（`$RUNNER_TEMP`）で生成され、GitHub Actions Artifact に保存されます。**リポジトリの PR 差分には絶対にコミットしないでください。**
- PR 本文・コメントへ画像や動画を添付する場合は、共通 PR 証跡ルール（`Keita-0025/agents` の `shared/cloud/PR-EVIDENCE.md`）に従い、`gh pr comment --attach` または受け渡し口経由で添付します。

---

## 4. 新しい Maestro フローの追加方法

1. `.maestro/<name>.yaml` を追加します（`appId: com.ku74n1.pinzorolab`）。
2. `takeScreenshot` にはディレクトリを含めないベース名（例：`01-home`）を指定すると、ワークフロー側が自動的に Artifact の `screenshots/` 配下へ保存します。
3. 起動直後は `StartScreenOverlay` が表示されます。`ENTER THE SALON` ボタンは Debug ビルドの LogBox 警告トーストに隠れることがあるため、`Pinzoro Lab スタート画面`（画面中央のヒップ）をタップしてホーム画面へ遷移させてください。画面最下部のボタンを押す場合は、LogBox 警告トースト（`.*Open debugger to view warnings.*`）の右端（`point: "94%,50%"`, `optional: true`）を閉じてから操作すると安定します。
4. `gh workflow run ios-simulator-verify.yml --ref <branch> -f flow=.maestro/<name>.yaml` で単独実行できます。

---

## 5. キャッシュ仕様と制限事項

- **キャッシュキー**：`runner.os`・アーキテクチャ・Xcode バージョン/ビルド番号・iOS Simulator SDK バージョン・iOS `@expo/fingerprint` をベースに、ビルドごとに一意なキーで保存し、同一構成の最新キャッシュを優先復元します。
- **JS のみの変更**：キャッシュヒットして `expo prebuild` / `xcodebuild` をスキップし、Metro から対象ブランチの最新 JS バンドルを読み込みます。
- **ネイティブ変更時**：iOS `@expo/fingerprint` が変わるため自動で再ビルドします。強制再ビルド時も含め、新しいキーで保存を試みます。ビルド成功だけでは保存の成否は分かりません。
- **ランナー**：`macos-26`（Xcode 26 系）を使います。Expo SDK 58 の `ExpoModulesJSI` が Swift tools 6.2 を要求し、`macos-15` 既定の Xcode 16.4（Swift 6.1）ではビルドできないためです。
- **所要時間**：キャッシュミス時の初回ビルドは約 35 分かかります（ジョブ上限 90 分、Maestro 工程は 25 分で打ち切り）。キャッシュヒット時はビルドを飛ばします。
- **視差効果を減らす**：スタート画面の常時アニメーションで Maestro の画面安定待ちが長引くため、シミュレーターの「視差効果を減らす（Reduce Motion）」を有効にして起動します。スモークはこの設定での導線を確認します。
- **制限事項**：
  - Simulator 向け Debug ビルドのため、実機専用機能（カメラ撮影、実機 Haptics、Push 通知、App Store 課金・署名検証）は検証対象外です。
  - セキュリティ保護のため、Fork からの `pull_request` では実行されません。
  - `recording.mp4` やスクショは Artifact の保持期間（14 日間）で自動削除されます。

## 6. レポートの回帰テスト

Python 3.9 以上、PyYAML、Node.js、Bash、jq のある環境で `python3 scripts/test_ios_report.py -v` を実行します。GitHub API は模擬応答を使い、実際の PR には投稿しません。
