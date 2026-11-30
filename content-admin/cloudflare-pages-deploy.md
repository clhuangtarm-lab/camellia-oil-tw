# Cloudflare Pages 部署與舊站轉址（更新：2026-11-30）

正式網址：`https://camellia-oil-tw.pages.dev`（Cloudflare Pages 專案 `camellia-oil-tw`）
舊網址：`https://clhuangtarm-lab.github.io/camellia-oil-tw/`（已改成轉址頁，見第三節）

建置腳本會自動產生 `sitemap.xml`、`robots.txt` 和每頁的 canonical 標籤，網址以 `SITE_URL` 為準。

## 一、日常更新：推送 master 就自動部署（2026-11-30 起）

GitHub `master` 分支一有更新（合併 PR 或直接推送），GitHub Actions 就會自動：

1. `npm ci` 安裝套件
2. `npm run build` 建置到 `dist/`
3. 把 `dist/` 部署到 Cloudflare Pages 正式環境

約 30～60 秒後網站更新，本機不需要跑 build 或 wrangler。流程定義在 `.github/workflows/deploy-cloudflare-pages.yml`。

**看部署結果**：GitHub repo →「Actions」分頁 →「Deploy to Cloudflare Pages」。綠勾代表成功；失敗時 GitHub 會寄信通知。

**手動重新部署**：同一頁按「Run workflow」，選 `master`。

### 自動部署需要的設定（已設好，壞掉時再看）

| 位置 | 名稱 | 內容 |
|---|---|---|
| GitHub repo → Settings → Secrets and variables → Actions → Secrets | `CLOUDFLARE_API_TOKEN` | Cloudflare API 代幣 `github-actions-camellia-oil-tw`，權限只有「帳戶 › Cloudflare Pages › 編輯」 |
| 同上 → Variables | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 帳戶 ID |

代幣被刪除或過期時，部署會在「Deploy dist to Cloudflare Pages」步驟失敗。重建方式：

1. 到 https://dash.cloudflare.com/profile/api-tokens →「建立代幣」→「從頭開始」。
2. 權限加「帳戶 › Cloudflare Pages › 編輯」，帳戶資源選「包含」自己的帳戶，建立後複製代幣。
3. 在專案資料夾執行下列指令，貼上代幣後按 Enter：

```bash
gh secret set CLOUDFLARE_API_TOKEN -R clhuangtarm-lab/camellia-oil-tw
```

4. 到 Actions 頁按「Run workflow」重跑一次。

### 為什麼不用 Cloudflare 內建的「連接 GitHub」

`camellia-oil-tw` 專案當初用 wrangler 直接上傳建立（Direct Upload）。Cloudflare 不允許這類專案改接 Git，要改只能刪掉專案重建，網址可能保不住，所以改由 GitHub Actions 呼叫 wrangler 部署。

## 二、備用做法：從本機手動部署

GitHub Actions 故障、又急著更新時才用。在專案資料夾依序執行：

```bash
npm run build
```

```bash
npx wrangler login
```

瀏覽器會開啟授權頁，按「Allow」（已登入過可略過）。

```bash
npx wrangler pages deploy dist --project-name camellia-oil-tw --branch main
```

注意：本機的 Avira 曾把 `public/pruning-sim/js/render.js` 誤判為病毒並隔離（2026-11-30），造成建置失敗或 `dist/` 缺檔。本機部署前確認 Avira 已排除該檔或專案資料夾。

**不要執行 `npm run deploy`**：它會把完整網站推到舊的 GitHub Pages，蓋掉第三節的轉址頁。

## 三、舊站轉址（已完成）

舊 GitHub Pages（`gh-pages` 分支）每一頁都已換成轉址頁，指向新網址同一路徑，並帶 canonical。
GitHub Pages 不支援 301，只能用 meta refresh 加 JS 轉址，Google 通常會把它當成搬家訊號處理。

只有在新增頁面、或要重做轉址頁時才需要重跑：

```bash
npm run redirect:deploy
```

注意：GitHub 免費方案只有公開 repo 能用 GitHub Pages。repo 改成私密，舊網址的轉址頁就會下架。等 Google 收錄新網址後再考慮改私密。

## 四、讓 Google 收錄新網址

1. 開 https://search.google.com/search-console ，用你的 Google 帳號登入。
2. 新增資源，選「網址前置字元」，輸入 `https://camellia-oil-tw.pages.dev/`。
3. 驗證方式選「HTML 標記」，Google 會給一行 `<meta name="google-site-verification" ...>`。把這行交給 Claude，加進首頁並推送到 master 後會自動部署，再回 Search Console 按驗證。
4. 左側「Sitemap」輸入 `sitemap.xml` 送出。
5. 左側「網址檢查」貼上首頁網址，按「要求建立索引」。

Google 收錄通常要數天到數週，這是正常的。

## 換網址

若要改用別的網域或專案名稱 `NAME`，建置時要帶 `SITE_URL`，否則 sitemap 與 canonical 會指向舊網址：

- 自動部署：在 `.github/workflows/deploy-cloudflare-pages.yml` 的 `npm run build` 步驟加上 `env: SITE_URL: https://NAME.pages.dev`，並把 `--project-name` 改成新名稱；或直接改 `scripts/build.mjs` 裡 `SITE_URL` 的預設值。
- 本機建置：PowerShell 用 `$env:SITE_URL="https://NAME.pages.dev"; npm run build`；cmd 用 `set SITE_URL=https://NAME.pages.dev&& npm run build`。
- 轉址同理：`redirect:deploy` 前先設同一個 `SITE_URL`。
