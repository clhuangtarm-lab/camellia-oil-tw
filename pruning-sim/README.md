# 油茶五年計畫（整枝修剪模擬器）開發資料

網站本體在 `public/pruning-sim/`，`npm run build` 後會出現在 `dist/pruning-sim/`。
本資料夾放規格與測試，不會被部署。

| 檔案 | 內容 |
|---|---|
| `GAME-DESIGN.md` | v0.4 遊戲化改版規格（先玩、再教；優先於 ARCHITECTURE 的繪圖、介面、流程、視覺） |
| `GAME-DESIGN-v05.md` | v0.5 修正規格（焦點式教學、點枝說明面板、拖曳旋轉縮放、下一根與教練提示、隨時離開、枝條圖示、全螢幕手冊；與 v0.4 衝突處以本檔為準） |
| `GAME-DESIGN-v06.md` | v0.6 規格：給 40–60 歲農友的操作優化（大字模式、大按鈕、旋轉按鈕、點枝選擇清單、按「剪」才剪與剪後提示列、符號不只靠顏色、播放可暫停）、§11 計分介面、§12 先花後果的季節順序；與前版衝突處以本檔為準 |
| `ARCHITECTURE.md` | 架構規格（v0.2 修正在最上方；模擬引擎部分仍有效） |
| `NOTES.md` | 實作偏離規格處與已知限制 |
| `test.cjs` | 引擎驗收測試 T01–T19：`node pruning-sim/test.cjs` |
| `yields.cjs` | 各情境不修剪五年的採收量，用來檢查數值平衡：`node pruning-sim/yields.cjs` |
| `check-game.cjs` | 遊戲流程驗收（v0.6：字級與按鈕尺寸稽核、大字模式、選擇清單與觸控命中率、旋轉按鈕、按「剪」才剪與提示列、播放暫停、計分介面、季節順序取樣，另含 v0.5 全部項目），截圖存 `shots/v06-*.png`：先在 `dist/` 執行 `python3 -m http.server 8770`，或以 `BASE=` 指定網址（約 6–8 分鐘） |
| `check-export.cjs` | 匯出／匯入／結果圖檢查（先在 `dist/` 執行 `python3 -m http.server 8767`，或以 `BASE=` 指定網址） |
| `public/pruning-sim/js/icons.js` | 枝條類型示意圖（OC.icons，canvas 畫 64×64 圖示；用在手冊與說明面板）。檔案在網站目錄，列在此處方便查找 |
| `shots.cjs` | v0.3 舊介面的截圖腳本，選擇器已不適用，僅留作參考 |

## 給專家修改數值

所有規則、參數、情境與文案都在 `public/pruning-sim/data/rules.json`，不用改程式：

- `parameters`：模擬係數。`level` 為 A（技術知識）、B（研究證據）、C（模擬假設）、T（網路教學，只用在 `sources`）；`status` 為「待校準」者是原型假設值。
- `leafLossTiers`：活葉面積損失風險分級（12.5／25／50%，暫定教育模擬參數）。
- `heightTiers`：樹高與採收便利性分級（200／250／300 公分）。
- `pruneModes`：幼樹整枝、一般修剪、老樹更新三種修剪強度評分方式。
- `rules`、`sources`：規則與文獻來源。手冊的「生育曆、樹形、老樹改造、技術參考值」各頁最下方會列出來源名稱與連結（取自 `sources`），不顯示內部代號。
- `techRefs`：手冊「技術參考值」表格，每一列的 `source` 會顯示成來源名稱；只放查得到出處的數值。

- `parameters` 的 `sun.*`：日照。`tilt` 太陽偏南角度、`directShare` 直射光占比、`sideGain` 南北側差距、`siteSunny`／`siteShade` 坡向倍率。
- `tutorialTips`、`tutorialNote`：手冊「向陽與剪法」的教學整理，每則的 `sources` 要對得到 `sources` 裡的項目。

改完請執行 `node pruning-sim/test.cjs` 確認測試仍通過。
