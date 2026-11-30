# 油茶五年計畫（整枝修剪模擬器）開發資料

網站本體在 `public/pruning-sim/`，`npm run build` 後會出現在 `dist/pruning-sim/`。
本資料夾放規格與測試，不會被部署。

| 檔案 | 內容 |
|---|---|
| `ARCHITECTURE.md` | 架構規格（v0.2 修正在最上方） |
| `NOTES.md` | 實作偏離規格處與已知限制 |
| `test.cjs` | 引擎驗收測試 T01–T15：`node pruning-sim/test.cjs` |
| `yields.cjs` | 各情境不修剪五年的採收量，用來檢查數值平衡：`node pruning-sim/yields.cjs` |
| `shots.cjs` | Playwright 截圖檢查（先在 `public/pruning-sim/` 執行 `python3 -m http.server 8765`） |

## 給專家修改數值

所有規則、參數、情境與文案都在 `public/pruning-sim/data/rules.json`，不用改程式：

- `parameters`：模擬係數。`level` 為 A（技術知識）、B（研究證據）、C（模擬假設）；`status` 為「待校準」者是原型假設值。
- `leafLossTiers`：活葉面積損失風險分級（12.5／25／50%，暫定教育模擬參數）。
- `heightTiers`：樹高與採收便利性分級（200／250／300 公分）。
- `pruneModes`：幼樹整枝、一般修剪、老樹更新三種修剪強度評分方式。
- `rules`、`sources`：規則與文獻來源。文獻與參數資料仍在 `rules.json`，網站不再有獨立來源頁。

改完請執行 `node pruning-sim/test.cjs` 確認測試仍通過。
