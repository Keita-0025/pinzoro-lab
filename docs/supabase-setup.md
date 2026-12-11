# Supabase セットアップ手順

`pinzoro-lab` で認証（Googleログイン）・履歴保存・オンライン対戦を動かすための初期設定ガイド。

## 1. Supabase プロジェクト作成

1. https://supabase.com/dashboard で新規プロジェクトを作成（リージョンは `Northeast Asia (Tokyo)` 推奨）。
2. **Project Settings → API** から以下を取得し、リポジトリ直下に `.env`（Git管理外）を作成する：

```bash
cp .env.example .env
```

```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon-public-key>
```

## 2. マイグレーション適用

### 方法A：Supabase SQL Editor（最速・CLI不要）

1. ダッシュボードの **SQL Editor** を開く。
2. `supabase/migrations/20261212000001_initial_schema.sql` の中身を貼り付けて実行。

### 方法B：Supabase CLI（ローカル開発＆マイグレーション管理）

```bash
supabase login
supabase link --project-ref <project-ref>
supabase db push
```

## 3. Google ログイン設定（Expo Go 対応）

1. Google Cloud Console で OAuth 2.0 クライアント ID（種別：**ウェブ アプリケーション**）を作成。
2. 承認済みリダイレクト URI に以下を登録：
   - `https://<project-ref>.supabase.co/auth/v1/callback`
3. Supabase ダッシュボードの **Authentication → Providers → Google** を有効化し、Client ID / Client Secret を設定。
4. **Authentication → URL Configuration → Redirect URLs** にアプリのリダイレクトURIを追加：
   - `pinzoro-lab://auth/callback`
   - `exp://**`（Expo Go での手元検証用）

## 4. Realtime 有効化

- Broadcast は標準で有効。
- `sessions` / `session_participants` / `session_rounds` の DB変更通知を使う場合は、**Database → Publications → `supabase_realtime`** で該当3テーブルを有効化する。
