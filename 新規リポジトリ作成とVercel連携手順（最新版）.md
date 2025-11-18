# 新規リポジトリ作成とVercel連携手順（最新版）

## ステップ1: GitHubでリポジトリを作成

1. GitHubにログイン: https://github.com
2. 右上の「+」→「New repository」をクリック
3. リポジトリ名を入力（例: `AIshow-production`）
4. **Public**または**Private**を選択
5. **「Initialize this repository with a README」のチェックを外す**（重要）
6. 「Create repository」をクリック

## ステップ2: ローカルリポジトリを設定

ターミナルで以下のコマンドを実行：

```bash
cd "/Users/daichishimizu/Documents/01. Private/AIshow-test"

# 既存のリモートを削除
git remote remove origin

# 新しいリモートを追加（YOUR_USERNAMEとYOUR_REPO_NAMEを実際の値に置き換え）
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git

# 変更をプッシュ
git push -u origin main
```

## ステップ3: Vercelでプロジェクトを作成

1. Vercelにログイン: https://vercel.com
2. 「Add New...」→「Project」をクリック
3. 「Import Git Repository」で作成したGitHubリポジトリを選択
4. プロジェクト設定：
   - **Framework Preset**: Vite
   - **Root Directory**: `./`（そのまま）
   - **Build Command**: `npm run build`（自動入力される）
   - **Output Directory**: `dist`（自動入力される）

## ステップ4: 環境変数を設定

Vercelのプロジェクト設定で、以下の環境変数を追加：

1. Vercelダッシュボードでプロジェクトを開く
2. 「Settings」→「Environment Variables」をクリック
3. 以下の環境変数を追加：

```
VITE_SUPABASE_URL=https://olzjxrwakkhcyqeguotn.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9semp4cndha2toY3lxZWd1b3RuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjI5NDM3MTgsImV4cCI6MjA3ODUxOTcxOH0.kCvW_8fvxtOWobrt9GGSZc9y3HYBk3P16837itsTxv0
```

4. 「Save」をクリック

## ステップ5: デプロイ

1. 「Deployments」タブを開く
2. 「Redeploy」をクリック（初回は自動でデプロイが開始されます）
3. デプロイが完了するまで待機（通常2-3分）

## ステップ6: デプロイ完了後の確認

1. デプロイが完了したら、Vercelが提供するURL（例: `https://your-project.vercel.app`）にアクセス
2. サイトが正常に表示されることを確認
3. Supabaseとの連携が正常に動作することを確認

## トラブルシューティング

### デプロイエラーが発生した場合

1. Vercelの「Deployments」タブでエラーログを確認
2. 環境変数が正しく設定されているか確認
3. `vercel.json`が正しく配置されているか確認

### Supabase接続エラーが発生した場合

1. Supabaseのダッシュボードでプロジェクトがアクティブか確認
2. 環境変数の値が正しいか確認
3. SupabaseのRLS（Row Level Security）ポリシーが正しく設定されているか確認

## 自動デプロイの設定

GitHubにプッシュするたびに自動でデプロイされるように設定されています。
- `main`ブランチへのプッシュ → 本番環境に自動デプロイ
- 他のブランチへのプッシュ → プレビュー環境に自動デプロイ

