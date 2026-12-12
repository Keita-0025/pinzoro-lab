# DB（Atlas）& Supabase セットアップ手順

`pinzoro-lab` の DB スキーマは、将来の Go バックエンド移行（`sqlc` / `pgx`）を見据えて以下の2層に分離して管理する：

1. **`db/schema.sql`（正本・テーブル構造）**：純粋な PostgreSQL 定義（Supabase 固有コードなし）。**Atlas OSS（無料・ログイン不要・`golang-migrate` 形式）** で `db/migrations/*.{up,down}.sql` の差分マイグレーションをペア自動生成する。
2. **`db/supabase_policies.sql`（仮の門番・RLS & RPC）**：自前バックエンドサーバーが無い期間だけ使う Supabase 用の行レベル権限ポリシーと RPC 関数（何度流しても安全なべき等 SQL）。将来 Go サーバーを追加した際はこのファイルを削除するだけで移行できる。

---

## 1. 事前準備

```bash
brew install ariga/tap/atlas libpq
```

Supabase ダッシュボードでプロジェクト（`Northeast Asia (Tokyo)` 推奨）を作成し、リポジトリ直下の `.env`（Git管理外）に以下を設定する：

```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
EXPO_PUBLIC_SENTRY_DSN=<sentry-dsn>
DATABASE_URL=postgresql://postgres.<project-ref>:<db-password>@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres
```

> `DATABASE_URL` は `EXPO_PUBLIC_` プレフィックスを付けないこと（マイグレーション CLI 専用・アプリ本体にはバンドルされない）。

---

## 2. テーブル変更・マイグレーション運用（普段の開発）

1. **`db/schema.sql` に「理想の最終形」を書く**（手書きで `ALTER TABLE` を書く必要はない）。
2. Docker を起動した状態で差分マイグレーションを自動生成する：

```bash
pnpm db:diff <変更名>
pnpm db:validate
```

3. 本番・開発 DB（`DATABASE_URL`）へ適用する：

```bash
set -a && source .env && set +a
pnpm db:migrate
```

> すでに初期テーブル作成済みの既存 DB に初めて Atlas を繋ぐ場合のみ、初回だけベースライン指定を付ける：
> `atlas migrate apply --env remote --baseline <初期マイグレーション番号>`

4. 仮門番（RLS ポリシー・RPC 関数）を更新した場合は以下で反映する（何度実行しても安全）：

```bash
set -a && source .env && set +a
pnpm db:policies
```

---

## 3. Google ログイン & Realtime 設定

1. Google Cloud Console で OAuth 2.0 クライアント ID（種別：**ウェブ アプリケーション**）を作成し、承認済みリダイレクト URI に `https://<project-ref>.supabase.co/auth/v1/callback` を登録。
2. Supabase の **Authentication → Providers → Google** に Client ID / Secret を設定。
3. **Authentication → URL Configuration → Redirect URLs** に以下を追加：
   - `pinzoro-lab://auth/callback`
   - `exp://**/**`
4. **Database → Publications → `supabase_realtime`** で `sessions` / `session_participants` / `session_rounds` の3テーブルを有効化。
