# 移機設定說明｜好油品味國產油茶資訊網

在新電腦上重新建立開發環境，並恢復更新與部署能力。

---

## 前置需求

| 工具 | 說明 | 下載 |
|------|------|------|
| Node.js 20+ | 建置腳本執行環境 | https://nodejs.org |
| Git | 版本控管與部署 | https://git-scm.com |
| GitHub 帳號 | 部署至 clhuangtarm-lab 組織 | — |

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

> 注意：clone 下來的是 `gh-pages` 分支的已建置內容，**不包含** `src/` 原始碼。
> 原始碼唯一的保存位置是 OneDrive。請確認 OneDrive 同步正常後再進行後續步驟。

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

部署時需要 GitHub 帳號權限（clhuangtarm-lab 組織成員）。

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
2. 執行 `npm run build`
3. 執行 `npm run deploy`

### 更新得獎名單

1. 編輯 `src/data/awards.json`（新年度加在 `years` 陣列最前方）
2. 同步更新 `src/data/purchase-info.json`
3. 執行 `npm run build`
4. 確認 `dist/awards.html` 與 `dist/purchase.html` 正確
5. 執行 `npm run deploy`

### 新增文章 / 活動 / 出版品

```bash
npm run content:new article 文章slug
npm run content:new activity 活動slug
npm run content:new resource 資源slug
```

編輯產生的 Markdown 檔後，執行 `npm run content:check` → `npm run build` → `npm run deploy`。

---

## 部署指令

```bash
npm run deploy
```

等同於先執行 `npm run build`，再將 `dist/` 推送至 GitHub Pages。

部署成功後，正式網址約 1～3 分鐘生效（GitHub CDN 快取）：
https://clhuangtarm-lab.github.io/camellia-oil-tw/

---

## 重要規則

- **不要直接編輯 `dist/` 下的任何檔案**，每次 build 都會覆蓋
- `src/data/awards.json` 與 `src/data/purchase-info.json` 是資料源，改這裡
- 原始碼（`src/`、`public/`、`scripts/`）只存在 OneDrive，GitHub 上只有建置後的靜態檔

---

## 常見問題

**Q：`npm run deploy` 顯示 `ProcessError: destination path already exists`**

gh-pages 快取衝突。執行以下指令清除後重試：

```bash
node -e "import('gh-pages').then(m => m.default.clean())"
npm run deploy
```

**Q：部署後網站沒有更新**

瀏覽器或 GitHub CDN 快取。等待 1～3 分鐘，或以 Ctrl+Shift+R 強制重新整理。

**Q：`npm run build` 失敗**

先執行 `npm run content:check`，根據錯誤訊息修正 JSON 或 Markdown 格式。
常見錯誤對照見 `upload-checklist.md`。
