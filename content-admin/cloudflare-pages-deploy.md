# 搬到 Cloudflare Pages 與舊站轉址（2026-11-17）

新網址：`https://camellia-oil-tw.pages.dev`（專案名稱 `camellia-oil-tw`；若名稱被占用，Cloudflare 會要你改名，改名後見文末「換網址」）
舊網址：`https://clhuangtarm-lab.github.io/camellia-oil-tw/`

建置腳本已會自動產生 `sitemap.xml`、`robots.txt` 和每頁的 canonical 標籤，網址以 `SITE_URL` 為準。

## 一、部署到 Cloudflare Pages（免 Git 做法）

1. 到 https://dash.cloudflare.com/sign-up 用 email 註冊免費帳號，完成信箱驗證。
2. 在專案資料夾開終端機，依序執行：

```bash
npm run build
```

```bash
npx wrangler login
```

瀏覽器會開啟授權頁，按「Allow」。

```bash
npx wrangler pages deploy dist --project-name camellia-oil-tw --branch main
```

第一次會問是否建立專案，選 Create，Production branch 填 `main`。完成後終端機會印出網址。

3. 用瀏覽器開 `https://camellia-oil-tw.pages.dev`，確認首頁、文章頁、圖片都正常。
4. 開 `https://camellia-oil-tw.pages.dev/sitemap.xml` 和 `/robots.txt`，確認內容正確。

之後更新網站：`npm run build` 後重跑最後那行 `wrangler pages deploy`。

## 二、讓 Google 收錄新網址

1. 開 https://search.google.com/search-console ，用你的 Google 帳號登入。
2. 新增資源，選「網址前置字元」，輸入 `https://camellia-oil-tw.pages.dev/`。
3. 驗證方式選「HTML 標記」，Google 會給一行 `<meta name="google-site-verification" ...>`。把這行交給 Claude，會加進首頁後重新部署，再回 Search Console 按驗證。
4. 左側「Sitemap」輸入 `sitemap.xml` 送出。
5. 左側「網址檢查」貼上首頁網址，按「要求建立索引」。

Google 收錄通常要數天到數週，這是正常的。

## 三、舊站轉址（新站確認正常後再做）

先確認第一節第 3 步沒問題，再執行：

```bash
npm run redirect:deploy
```

這會把舊 GitHub Pages 每一頁換成轉址頁，指向新網址同一路徑，並帶 canonical。
GitHub Pages 不支援 301，只能用 meta refresh 加 JS 轉址，Google 通常會把它當成搬家訊號處理。

舊站轉址部署後，若新站要重新部署，只需重跑第一節的 `wrangler` 指令，不用再動舊站。

## 換網址

若 `camellia-oil-tw.pages.dev` 被占用，改用別的名稱 `NAME`：

```bash
set SITE_URL=https://NAME.pages.dev&& npm run build
```

（PowerShell 用 `$env:SITE_URL="https://NAME.pages.dev"; npm run build`）
轉址同理：`redirect:deploy` 前先設同一個 `SITE_URL`。

## 備註
- 專案目前有大量未提交的修改，本做法不需要提交或推送 Git。
- 若之後想改成「推送 GitHub 就自動更新」，可在 Cloudflare Pages 連 GitHub 儲存庫，建置指令 `npm run build`，輸出目錄 `dist`。
