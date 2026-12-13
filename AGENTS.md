# AGENTS.md — pinzoro-lab 開発憲法

このリポジトリは複数人・複数AIエージェントが並列で高速開発することを前提に設計されている。
詳細設計は [docs/architecture.md](./docs/architecture.md) を参照すること。

## 1. 最優先コマンド

作業完了前・PR作成前に必ずローカルで並列検証を通すこと：

```bash
pnpm verify          # 並列実行: format/lint + typecheck + 依存境界 + 差分関連テスト
pnpm verify:all      # 全テスト込みの完全検証
pnpm format          # Biome 自動整形
```

## 2. Expo / React Native の注意

- 対象は **iOS / Android ネイティブアプリのみ**（Web向け実装・設定は書かない）。
- Expo SDK のAPIはメジャーバージョンで変わるため、実装前に `package.json` の `expo` バージョンと公式ドキュメント（`https://docs.expo.dev/versions/v<major>.0.0/`）を確認すること。
- パッケージ追加は原則禁止。やむを得ず Expo 関連を追加する場合は `npx expo install <pkg>` を使う。勝手に不要な外部ライブラリ（状態管理ライブラリ等）を増やさない。
- `ios/`・`android/` を手で編集しない（CNG / `app.json` で管理）。

## 3. アーキテクチャ & SOLID ルール（機械チェックあり）

- **依存方向（`dependency-cruiser` で強制）**：
  - `src/domain/**` は純粋 TypeScript のみ。`react`、`react-native`、`expo-*`、外部SDK、`infrastructure`、`features`、`app` を import 禁止。
  - `src/app/**`、`src/features/**`、`src/components/**` から外部SDK（`@supabase/*`、`@sentry/*` 等）を直接 import 禁止。必ず `src/infrastructure/**` の Port 経由で呼ぶ。
  - 循環依存は禁止。
- **並列開発コンフリクト防止**：
  - フォルダ内の全ファイルを re-export するバレルファイル（`index.ts`）を作らない。直接ファイルパスで `@/...` import する。
- **SOLID の実践**：
  - 1モジュール1責務。新ゲーム・新演出スキンは既存ロジックを改造せず追加実装で拡張する。
  - 巨大クライアントを作らず、小さな Port（`AuthPort`, `SessionRepo`, `RoomChannel`, `Logger`）に分ける。
- **ファイルサイズ目安**（週次Actionsでチェック・PR CIでは止めない）：
  - 通常ファイルは 500行で注意、700行を限界とする。データ・定数専用ファイルは `*.data.ts` に分離する。

## 4. コメント禁止ルール

**不要なコメントは害悪（実装と乖離したコメントをAIが誤信するため）。以下を厳守すること：**

- コードを読めばわかる説明コメント（`// ユーザーを取得する`、`// Step 1:` 等）は **一切書かない**。
- コメントアウトされた残骸コードは **一切残さない**。
- 例外的に書いてよいのは、コードだけでは絶対に読み取れない **「外部SDKのバグ回避・OS固有制約などの Why」** のみ（1〜2行）。

## 5. テスト基準（迷わず判断すること）

### 書くテスト（MUST）

1. `src/domain/**` の全純粋ロジック（役判定・確率・ビタ押し・チップ両替/収支・状態遷移・演出Cue生成）
2. 外部データ境界の Zod スキーマ検証・mapper（欠損・不正データ時の挙動）
3. バグ修正時の回帰テスト（再現ケースを1件追加）

### 書かないテスト（MUST NOT）

1. UI・レイアウト・スナップショットテスト（`src/app/**`, `src/components/**`, `renderers/**`）
2. モック呼び出し回数だけを確認する実装詳細テスト
3. TypeScript の型チェックがすでに保証していることの重複テスト
4. 実時間待ち（`sleep` / 実タイマー）や外部ネットワーク通信をするテスト（タイマーは必ず `vi.useFakeTimers()`）

## 6. DB・マイグレーションルール（Atlas 宣言型管理）

将来の Go バックエンド移行（`sqlc` / `golang-migrate`）を見据え、DB 定義は純粋な PostgreSQL スキーマと Supabase 直結用の一時ポリシーに分離して管理する。

1. **マイグレーションは `up / down` ペア自動生成（手書き・過去改変禁止）**：
   - `db/migrations/` 配下のファイルを人間や AI が手書き・直接編集してはならない。`main` マージ済みマイグレーションの変更・削除も厳禁。
   - スキーマ変更時は必ず正本 [db/schema.sql](./db/schema.sql)（理想の最終形）を編集し、`pnpm db:diff <変更名>` で `.up.sql` / `.down.sql` ペアと `atlas.sum` を自動生成する（CI の `atlas migrate validate` で強制）。
2. **本番 DB への `down` 実行は禁止**：
   - `.down.sql`（`DROP` ロールバック）の実行はローカル開発・検証環境専用とする。
   - 本番・共有 DB（`DATABASE_URL`）を戻す・削除する場合は `down` を流さず、必ず `db/schema.sql` を更新して **新しい前進マイグレーション（`up`）** として積む。
3. **テーブル正本と仮門番（RLS / RPC）の分離厳守**：
   - `db/schema.sql` には純粋な PostgreSQL テーブル・制約・インデックスのみを記述し、Supabase 固有の記述（`auth.uid()`・RLS・RPC）を一切混ぜない。
   - バックエンド新設までの仮門番（RLS ポリシー・`security definer` 関数）は [db/supabase_policies.sql](./db/supabase_policies.sql) にべき等 SQL（`drop policy if exists` / `create or replace function`）で隔離する。
4. **破壊的変更（既存テーブル・カラムの `DROP` / 型変更）は事前確認必須**：
   - 既存データが消失する変更を含むマイグレーションは AI の独断で自動マージまで進めず、必ず事前にユーザーへ影響範囲を確認する。

## 7. ブランチ・PR・コミットルール

- **ブランチ**：常に `main` から作業ブランチを切って PR を出す。
- **通常のPRは自動マージまで事前承認済み**：このリポジトリで合意した範囲の変更は、ローカル検証・事前レビュー後に作業ブランチへ push し、マージ可否を聞かずに進める。画面変更の証跡添付などで Draft を使った場合も、準備が整い次第、自分で Ready for review にする。
  - [Auto Merge](.github/workflows/auto-merge.yml) が非 Draft の PR に Squash 自動マージを設定する。最新のコミットで CodeRabbit と必須 CI の結果を確認し、指摘があれば対応する。通過後は `main` へのマージ結果まで確認する。
  - 破壊的な DB 変更など事前確認が必要な変更や、ユーザーがマージ前の確認を指定した PR は、承認まで Draft に保つ。レビューや CI が未完了の場合は必須チェックを迂回しない。
- **PR 粒度**：1PR＝1機能・1トピック。人間がサッと読めるサイズ（目安 200〜300行以内）に分割し、複数機能を1PRに混ぜない。
- **コミット**：粒度は細かく、**人間が読んで一発で本質がわかる端的な日本語**で書く。
  - 良い例：`ピンゾロ判定の倍率を5倍に修正`、`カジノチップの色別両替ロジックを追加`
  - 悪い例：`feat: update logic`、`〜を実装しました。これにより保守性が向上します。`
- **セキュリティ（Public リポジトリ）**：`.env` や API キー・秘密鍵は絶対にコミットしない。
