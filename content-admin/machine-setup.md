# 移機設定說明｜好油品味國產油茶資訊網

在新電腦上重新建立開發環境，並恢復更新與部署能力。

---

## 前置需求

| 工具 | 說明 | 下載 |
|------|------|------|
| Node.js 20+ | 建置腳本執行環境 | https://nodejs.org |
| Git | 版本控管；推送到 master 即自動部署 | https://git-scm.com |
| GitHub 帳號 | 推送至 clhuangtarm-lab/camellia-oil-tw | — |

---

## 步驟一：取得專案檔案

專案原始碼存放在 OneDrive 同步資料夾，移機後同步完成即可使用，**不需重新 clone**。

```
C:\Users\{使用者名稱}\OneDrive\AI_農業知識庫\87_Camellia oil\website\
```

若 OneDrive 尚未同步，或需從零重建：

```bash
git clone https://github.com/clhuangtarm-lab/camellia-oil-tw.git website
```

> clone 下來的是 `master` 分支，包含完整原始碼（`src/`、`public/`、`scripts/`）。
> 以下檔案刻意不進 GitHub，只存在 OneDrive：根目錄的 `*.xlsx` 內容資料庫、`pic/` 原始照片、`機能性/` 文獻 PDF。需要這些檔案時，請確認 OneDrive 同步正常。

---

## 步驟二：安裝依賴套件

在專案根目錄執行：

```bash
npm install
```

完成後會產生 `node_modules/` 資料夾（約 15MB）。

---

## 步驟三：確認 Git 遠端設定

```bash
git remote -v
```

應顯示：

```
origin  https://github.com/clhuangtarm-lab/camellia-oil-tw.git (fetch)
origin  https://github.com/clhuangtarm-lab/camellia-oil-tw.git (push)
```

若無輸出，執行：

```bash
git remote add origin https://github.com/clhuangtarm-lab/camellia-oil-tw.git
```

---

## 步驟四：確認 GitHub 登入

推送到 GitHub 需要 clhuangtarm-lab 帳號權限。推送到 master 後會自動部署，所以本機不需要登入 Cloudflare。

```bash
# 確認目前登入身分
git config user.email
```

若需重新設定：

```bash
git config --global user.name "你的名字"
git config --global user.email "clhuang.tarm@gmail.com"
```

首次推送時，Git 會彈出 GitHub 登入視窗，完成一次驗證後即自動記住憑證。

---

## 步驟五：測試建置

```bash
npm run build
```

成功輸出如下：

```
好油品味｜開始建置...
  ✓ public/ assets copied
  ✓ Static pages copied from src/pages/
  ✓ dist/awards.html
  ✓ dist/purchase.html
  ✓ Markdown articles compiled
✓ 建置完成 → dist/
```

---

## 日常更新流程

### 更新靜態頁面內容（如 resources.html）

1. 直接編輯 `src/pages/` 下的 HTML 檔
2. 執行 `npm run build`，確認建置成功
3. 提交並推送到 master（見下方「部署方式」）

### 更新得獎名單

1. 編輯 `src/data/awards.json`（新年度加在 `years` 陣列最前方）
2. 同步更新 `src/data/purchase-info.json`
3. 執行 `npm run build`
4. 確認 `dist/awards.html` 與 `dist/purchase.html` 正確
5. 提交並推送到 master

### 新增文章 / 活動 / 出版品

```bash
npm run content:new article 文章slug
npm run content:new activity 活動slug
npm run content:new resource 資源slug
```

編輯產生的 Markdown 檔後，執行 `npm run content:check` → `npm run build` → 提交並推送到 master。

---

## 部署方式

推送到 GitHub `master`（或在 GitHub 合併 PR）就會自動部署到 Cloudflare Pages：

```bash
git add -A
git commit -m "說明這次改了什麼"
git push origin master
```

GitHub Actions 會在雲端重新建置並部署，約 30～60 秒後生效：
https://camellia-oil-tw.pages.dev

部署進度看 GitHub repo 的「Actions」分頁。細節、手動備用做法與代幣重建步驟見 `cloudflare-pages-deploy.md`。

**不要執行 `npm run deploy`**：它是舊的 GitHub Pages 部署，會蓋掉舊網址上的轉址頁。

---

## 重要規則

- **不要直接編輯 `dist/` 下的任何檔案**，每次 build 都會覆蓋
- `src/data/awards.json` 與 `src/data/purchase-info.json` 是資料源，改這裡
- 原始碼在 GitHub `master` 與 OneDrive 各有一份；`dist/` 不進版控，由部署流程自行建置

---

## 常見問題

**Q：推送後 Actions 顯示紅叉（部署失敗）**

點進失敗的那次執行，看是哪一步失敗：
- `npm run build` 失敗：在本機跑 `npm run build`，依錯誤訊息修正後再推送。
- `Deploy dist to Cloudflare Pages` 失敗、訊息提到 authentication 或 token：Cloudflare 代幣被刪除或過期，依 `cloudflare-pages-deploy.md` 重建代幣。

**Q：部署後網站沒有更新**

先到 Actions 分頁確認這次部署是綠勾。成功後仍看到舊內容，多半是瀏覽器快取，以 Ctrl+Shift+R 強制重新整理。

**Q：本機建置時檔案突然不見或顯示 Permission denied**

Avira 可能把檔案誤判為病毒並隔離（2026-11-30 發生在 `public/pruning-sim/js/render.js`）。在 Avira 隔離區確認後，把專案資料夾或該檔加入排除，再用 `git checkout -- 檔案路徑` 從 Git 還原。

**Q：`npm run build` 失敗**

先執行 `npm run content:check`，根據錯誤訊息修正 JSON 或 Markdown 格式。
常見錯誤對照見 `upload-checklist.md`。
