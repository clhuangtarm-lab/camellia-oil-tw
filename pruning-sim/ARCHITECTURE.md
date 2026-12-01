# 油茶五年計畫 — 架構規格 v0.1

> 實作者請完整閱讀本文件與 `data/rules.json` 後再動工。本文件已決定所有設計與模擬規則；
> 實作時**不需再做產品或設計判斷**，遇到規格未涵蓋處，選最簡單且不違背本文件的做法，並在 `NOTES.md` 記錄。

## ⚠ v0.2 修正（優先於本文其他段落）

**A. 修剪強度：取消「單一冬季修剪上限 25%」，改為「活葉面積損失風險」分級**（rules.json `leafLossTiers`、`pruneModes`、參數 `leafLoss.*`）
- `prune.heavyRatio` 已刪除。程式中所有原本用它的地方改用 `P['leafLoss.highRisk']`（0.25，重剪生理反應起點：徒長枝、vigor 加成、花芽 ×heavyPruneFactor）。`leafLoss.severe`（0.5）以上：徒長枝公式照算（自然更多），另外次年 `vigor` 不加成反而 ×0.85 並在年度文案顯示恢復風險。
- `leafLoss = 本冬剪除的「活葉量」/ 冬初「活葉總量」`。活葉 = health≠dead 的 leaf 加總。**剪枯枝不計入**（枯枝 leaf=0；若子樹含活枝則只計活枝的葉）。**不是枝條數量**。
- 分 4 級（較低 <12.5%、需留意 12.5–<25%、較高 25–<50%、高 ≥50%），預測條顯示目前級別顏色與 `message`（`{pct}` 代入百分比），刻度標在 12.5／25／50。
- **任何程度都允許修剪與推進**。刪除 §7 推進前的頁內確認區塊；改為推進按鈕旁顯示目前風險級別小標籤。
- `pruneIntensity` 指標依情境 `pruneMode`（young=training、early/mature=routine、old=renewal）的 `score` 折線線性內插計分。一般修剪與老樹更新評估方式不同。
- 年度與總評文案不得寫「超過上限」，改用「活葉面積損失」。

**B. 樹高與採收便利性**（rules.json `heightTiers`、參數 `height.easy/target/difficult`）
- `harvest.maxHeight` 已刪除。`tooHigh` 旗標改用 `height.target`（250）。
- `harvestEase` = 所有花芽與果實依**實際著生高度**（所在枝 p1.z）套 `heightTiers` 的 ease 後平均（250–300 線性 0.9→0.4）。整株樹高只做提示。
- 畫布刻度尺畫三條水平虛線：200（人工採收便利）、250（建議管理高度上緣）、300（建議評估矮化）；200–250 之間淡色帶狀標示「建議管理高度」。
- 頂列或資訊區顯示「樹高 N 公分 · {tier label}」。老樹情境 `formTarget.maxHeight` = 250。

**C. 資料來源頁**：參數表新增 `evidence` 欄；`leafLossTiers.note`、`heightTiers.note` 要原文顯示。`value` 為 null 的參數顯示「待補充研究」。

## ⚠ v0.3 修正（優先於 §7 的 `#sources` 與相簿描述）

**A. 研究筆記可匯出／匯入**（`js/export.js`、`ui.js` 的「保存紀錄」區塊）
- 下載表格（CSV，UTF-8 BOM、CRLF，每年一列）、下載備份（JSON：`{app:'oc-pruning-sim', format:1, exportedAt, save}`，`save` 與 `oc.save` 同結構，不含相簿圖片）、匯入備份（檢查 app／format／情境／樹結構；已有進行中的樹時，在頁內確認後才取代）。沒有逐年紀錄時下載按鈕停用。
- `YearRecord` 新增 `height`（該年秋末樹高，公分）；舊存檔沒有此欄，CSV 該格留空。
- 相簿寫入 `oc.album` 失敗時，年度視窗與筆記頁都會顯示「瀏覽器空間不足，這張照片沒有保存」。

**B. 五年總評結果圖**：總評彈窗與（已完成五年的）研究筆記頁有「下載結果圖」，以離屏 canvas 產生 1080×1350 PNG，固定淺色配色。樹的側視圖重用 `OC.render.create(canvas, {size:{w,h}, colors})`（新增的離屏選項，不讀 DOM 尺寸與 CSS 變數）。

**C. 取消 `#sources` 資料來源頁**：選單、首頁連結、`renderSources` 與路由都已移除；`#sources` 會導回 `#home`。文獻與參數仍在 `rules.json`。規則編號 R## 一律是純文字。

## 0. 目標與定位

- 一個可在瀏覽器操作的**油茶整枝修剪與多年生長模擬器**（教育用途）。
- 使用者在「冬季修剪期」對樹剪枝 → 按「推進一年」→ 觀察春梢、夏季樹冠、秋季花果 → 下一個冬季再剪。共 5 個冬季，最後給五年總評。
- 核心教學點：**今年的修剪決策如何影響明年與五年後**（採光、樹勢、花芽、產量穩定、採收便利）。
- 介面語言：繁體中文（臺灣用語）。所有數值皆為「教育用相對指數」，不得顯示「公斤」等實際產量。頁尾與總評必有免責聲明（見 rules.json `meta.disclaimer`）。
- 參考網站僅借鏡「互動類型」（點枝修剪、逐年推進、五年評價、同條件重來）。**不得**複製其名稱、文案、美術、圖示或版面。

## 1. 技術約束

- 純靜態：`index.html` + `css/style.css` + `js/*.js`（**classic script，非 ES module**）+ `data/rules.json`。不用任何框架、不用 build。
- 全域命名空間：`window.OC = {}`；每個 js 檔以 IIFE 包裝，掛在 `OC.xxx`。載入順序：`rng.js → tree.js → scenarios.js → sim.js → metrics.js → render.js → ui.js → app.js`。
- 資料：`app.js` 以 `fetch('data/rules.json')` 載入（相對路徑）。本機開發用 `python3 -m http.server`。
- 繪圖：Canvas 2D（不引外部庫）。字型僅可用 Google Fonts。
- `index.html` 會以 claude.ai Artifact 發佈：**不要寫** `<!doctype>`、`<html>`、`<head>`、`<body>` 標籤；檔案最上方放 `<title>油茶五年計畫</title>`、`<meta name="claude:viewport-fit-sides" content="cover">`、Google Fonts `<link>`、`<link rel="stylesheet" href="css/style.css">`，然後直接是頁面內容與 `<script src>`。
- 不使用 `alert/confirm/prompt`、`window.print`、`<a download>`。確認步驟做在頁面內。
- `localStorage` 只存便利資訊（相簿縮圖、最後情境），所有讀寫包 `try/catch`，失敗時正常運作。
- 必須支援手機寬度 400px（觸控操作）、深淺兩種主題、`prefers-reduced-motion`。

## 2. 檔案與職責

| 檔案 | 職責 | 主要 API |
|---|---|---|
| `js/rng.js` | 可重現亂數 | `OC.rng(seed) → {next():0..1, range(a,b), int(a,b), pick(arr)}`（mulberry32） |
| `js/tree.js` | 枝條資料結構、幾何、修剪操作 | 見 §3 |
| `js/scenarios.js` | 四種初始情境的程序化生成 | `OC.scenarios.create(id, seed) → Tree` |
| `js/sim.js` | 季節推進與生長反應 | `OC.sim.advanceSeason(tree, P, rng) → SeasonReport`；`OC.sim.advanceYear(tree,P,rng) → YearReport` |
| `js/metrics.js` | 光照計算、指標、即時預測、五年總評 | 見 §5 |
| `js/render.js` | Canvas 側視／俯視、疊圖、命中測試 | 見 §6 |
| `js/ui.js` | DOM 面板、資訊卡、彈窗、筆記、圖表 | 見 §7 |
| `js/app.js` | 狀態機、流程、存讀、事件串接 | 見 §8 |
| `css/style.css` | 全部樣式，依 §9 tokens | — |
| `tools/test.js` | Node 無頭測試（引擎層） | `node tools/test.js` 跑完 §10 驗收測試 |

引擎層（rng/tree/scenarios/sim/metrics）**不得碰 DOM**，必須可在 Node 以 `vm` 或 `require` 載入測試（檔尾加 `if (typeof module!=='undefined') module.exports = OC.xxx;`，並以 `var OC = (typeof window!=='undefined'?window:globalThis).OC = ... || {}` 取得命名空間）。

## 3. 資料模型（tree.js）

單位：公分、度。座標：原點在地面樹基，`z` 向上，`x` 東、`y` 北（俯視圖）。

```js
Tree = {
  scenarioId, seed, species: 'large' | 'small',   // 大果／小果油茶（v0.1 皆用 'large' 參數，切換只顯示提示 R38）
  age,                 // 樹齡（年）
  year,                // 模擬第幾年 1..5
  season,              // 'winter' | 'spring' | 'summer' | 'autumn'
  branches: Map<id, Branch>,
  rootId,
  fruitsOnTree: [{branchId, cohortYear, count}],   // 發育中果實（跨年，R20）
  flowersOpen:  [{branchId, count}],              // 本秋開花
  history: [YearRecord],                           // 每年紀錄，見 §8
  log: [Action]                                    // 本冬修剪操作（可 undo）
}

Branch = {
  id, parentId, children: [id],
  order,            // 0 主幹, 1 主枝, 2 側枝, 3+ 枝梢
  t,                // 在母枝上的著生位置 0..1（0=基部）
  length,           // 公分
  elev,             // 仰角：與水平面夾角，-30..90（90=直立）
  azim,             // 方位角 0..360（俯視，0=東，逆時針）
  diameter,         // 基部直徑 公分
  bornYear,         // 模擬年（初始枝為負值表示既有枝齡）
  kind,             // 'trunk'|'scaffold'|'lateral'|'shoot'|'waterSprout'
  health,           // 'healthy'|'weak'|'dead'
  leaf,             // 葉量（相對單位，1 = 一根健康 15cm 枝梢的葉量）
  vigor,            // 生長勢 0..1.5
  buds,             // 已分化的花芽數（夏季形成，秋季開花）
  headed,           // 本冬是否被短截過（布林）
  shadeYears,       // 連續低光年數
  // 衍生（每次 recompute 後更新，勿手動改）
  p0, p1,           // 3D 起點、終點 {x,y,z}
  light,            // 0..1
  flags: []         // 'waterSprout'|'crossing'|'inward'|'overlap'|'dead'|'weak'|'fruiting'|'tooHigh'|'lowHanging'
}
```

函式（全部純函式或只改傳入的 tree）：

- `OC.tree.create(meta) / addBranch(tree, parentId, props) → Branch`
- `OC.tree.recompute(tree)`：由根遞迴計算 `p0/p1`（子枝起點 = 母枝 p0 + t×(p1-p0)；方向由 elev/azim），再呼叫 `classify`。
- `OC.tree.classify(tree)`：設定 `flags`（規則見 rules.json R08–R14；判定法：
  - `waterSprout`：kind 為 waterSprout，或 elev ≥ 70 且 order≥2 且當年長度 ≥ P.waterSprout.minLen
  - `inward`：枝梢方向（俯視向量）與「自樹幹中心指向該枝起點」的向量夾角 > 110°，且 order≥2
  - `crossing`：兩枝 3D 線段最短距離 < 6cm 且非父子／兄弟相鄰端點
  - `overlap`：兩枝方位角差 < 15°、高度差 < 20cm、平行（夾角 < 20°）、都 order≥2，標記較弱者
  - `tooHigh`：p1.z > P.harvest.maxHeight
  - `fruiting`：buds>0 或掛果
- `OC.tree.cut(tree, branchId, t) → CutResult`：`t ≤ P.cut.thinMaxT`（0.12）→ **疏剪**（移除整枝與其子孫）；否則 **短截**（長度改為 `length*t`，移除著生位置 > t 的子孫，標 `headed=true`，保留切口下的芽點）。記錄 Action（含被移除 branch 的深拷貝，供 undo）。不可剪主幹基部（order 0 且 t<0.3 時拒絕，回傳 `{ok:false, reason}`）。
- `OC.tree.undo(tree)`：回復最後一個 Action。
- `OC.tree.subtreeLeaf(tree, id)`、`totalLeaf(tree)`、`clone(tree)`（深拷貝，供「重做這個冬天」）。

## 4. 季節與生長模擬（sim.js）

一年 = 冬（使用者修剪，不自動推進）→ 春 → 夏 → 秋 → 下一冬。`advanceYear` 依序呼叫 `advanceSeason` 三次（春、夏、秋），再把季節設為冬、`year+1`、`age+1`，並寫入 `YearRecord`。
參數 `P` 一律取自 `rules.json.parameters`（以 `P.<key>.value` 讀取）。**禁止在程式裡寫死係數**。

**春（春梢萌發，R16–R19、R23–R26）**
1. 計算本冬修剪強度 `cutRatio = 本冬移除葉量 / 冬初葉量`。
2. 對每個存活且 health≠dead 的枝：
   - 頂芽：若未被短截且為枝梢末端（無 order 更高的子枝在 t>0.85），以機率 `P.shoot.terminalProb × vigorFactor × lightFactor` 長 1 根新梢（延續方向，elev 稍隨機 ±10）。
   - 短截切口：`headed=true` 的枝，於 t∈[0.75,1] 長出 `P.shoot.afterHeading.value` ±1 根新梢（方位分散 ±40°），之後 `headed=false`。
   - 側芽：order≥2、light ≥ 0.35 的枝，以 `P.shoot.lateralProb` 長 0–1 根側梢。
   - 新梢長度 = `P.shoot.baseLen × vigor × (0.6 + 0.8×light) × rng.range(0.8,1.2)`；leaf = 長度/15。
3. **徒長枝**：若 `cutRatio > P.prune.heavyRatio`，徒長枝數 = `round((cutRatio − heavyRatio) × P.waterSprout.perExcess × 樹體規模係數)`，生在大切口附近的 order 1–2 枝上（t 0.2–0.6），elev 75–88，長度 `P.waterSprout.len`，vigor 1.3。另，若本冬短截次數 ≥ `P.prune.headingManyCount`，額外 +1–2 根（R25）。
4. 頂端優勢（R15）：每枝 `vigor` 更新 = 基礎 × (0.7 + 0.5×elev/90) × 樹勢係數；直立枝長得更長。
5. 回傳 SeasonReport：新梢數、徒長枝數、`newShootIds`。

**夏（樹冠密度、花芽分化，R19、R21、R29）**
1. 新梢延長 `P.shoot.summerGrowth`（徒長枝 ×1.5）。
2. `metrics.computeLight(tree)` 更新所有 light。
3. 花芽分化：每根**今年春梢**若 kind≠waterSprout、light ≥ `P.flowerBud.lightMin`、0.5 ≤ vigor ≤ 1.1，則 `buds = round(P.flowerBud.perShoot × light × loadFactor)`；`loadFactor = clamp(1 − (掛果量/葉量 − P.load.balance) × P.load.penalty, 0.3, 1)`（大小年 R30）。
4. 遮蔭：light < `P.shade.weakLight` 的枝 `shadeYears++`；≥2 年 → weak（leaf×0.5）；≥ `P.shade.deadYears` → dead（leaf=0）。光照恢復則 `shadeYears=0`、weak 可回 healthy。

**秋（採收與開花並存，R20、R27、R28）**
1. 採收：`fruitsOnTree` 中 `cohortYear === year−1` 的果實全部採收，計入本年 `harvest`；同時計算 `harvestReach`（p1.z ≤ maxHeight 的果實比例）。
2. 開花：所有 buds 轉為 `flowersOpen`；buds 歸零。
3. 結實：`set = flowers × P.pollination.rate × resourceFactor`（resourceFactor = clamp(葉量/(flowers×P.load.leafPerFruit),0.3,1)），寫入 `fruitsOnTree`（cohortYear=year），隔年秋才採收。**花數 ≠ 果數**（R28）。
4. 枝條加粗：diameter += 0.05×leaf 子樹；長度不變。

**重剪後樹勢**：`cutRatio > heavyRatio` 時，次年所有枝 vigor×1.15（營養生長旺）但 flowerBud 形成 ×0.6（R34）。

**情境初始果實**：成年樹／老樹初始化時要預放一批 `fruitsOnTree`（cohortYear=0）與 buds，讓第 1 年秋就有採收、開花（體現 R20 跨年花果）。

## 5. 光照與指標（metrics.js）

- `computeLight(tree)`：把每根有葉枝的 p1 投入 20cm 立方體素網格，記葉量。每根枝的 light = `exp(−P.light.k × Σ上方(z更高)且水平距離 ≤ 40cm 體素葉量 / 正規化)`，再 ×（外圍加成：距樹幹中心水平距離 / 冠幅半徑 × 0.2）。clamp 0..1。
- `metrics.evaluate(tree) → {key:0..100}`，10 項（定義與權重見 rules.json `metrics`）：
  `light 樹冠採光、airflow 通風、balance 樹體平衡、vigor 樹勢、pruneIntensity 修剪強度（越接近建議區間越高）、fruitPotential 結果潛力、stability 生產穩定性（歷年 harvest 變異係數）、harvestEase 採收便利、pestRisk 病蟲害風險（分數越高越安全）、form 樹形達成度（依情境目標，見 scenarios[].goals）`。
- `metrics.predict(tree) → {summerDensity:'疏'|'適中'|'密'|'過密', cutRatio, nextBuds, warnings:[]}`：冬季修剪時**即時**更新（不改原樹：clone 後跑簡化的春＋夏預測，或用解析近似）。`cutRatio > heavyRatio` 時 warnings 加入 R34 提示。
- `metrics.finalReview(tree) → {grade:'甲'|'乙'|'丙'|'丁', score, summary, strengths:[...], improvements:[...], ruleRefs:[...]}`：五年平均 + 最後一年指標加權；文字由 rules.json `reviewTexts` 依門檻組合，不得寫死在程式。

## 6. 繪圖（render.js）

`OC.render.create(canvas, opts) → Renderer`：
- `draw(tree, state)`：state 含 `view:'side'|'top'`、`overlay:'none'|'light'|'vigor'`、`selectedId`、`hoverId`、`cutPreview:{id,t}`、`hintIds:Set`、`seasonVisual`、`anim:0..1`。
- 自適應 DPR、等比縮放：樹高 400cm 對應畫布高 90%（情境決定 `viewHeight`）。地面線 + 1m 刻度尺（左側，標 `1 m`、`2 m`、`3 m`；並畫 `採收高度上限` 虛線）。
- 枝條：線寬 = max(1.5, diameter×比例)；顏色依健康（健康褐、weak 灰褐、dead 灰白虛線）。新梢（今年生）淡綠。
- 葉：在有 leaf 的枝末段散佈橢圓葉片（數量 ∝ leaf，深綠、具光澤：主色 + 一道高光），以 `rng(branch.id)` 固定位置避免閃爍。俯視圖畫葉簇圓斑。
- 花：白色五瓣 + 黃色花蕊（秋季與 flowersOpen）。花芽：小圓點。果：圓形青→紅褐色蒴果（依 cohort 年齡）。
- 疊圖 light：葉簇著色由暗藍（0）→ 金黃（1）；vigor：枝條沿線畫流動虛線，速度 ∝ vigor（reduced-motion 時靜態）。
- 提示枝：**橘紅色虛線**外框（rules.json R08 註：「待評估枝條，不代表必須剪除」）。
- 選取：枝條加亮 + 在 cutPreview.t 位置畫剪刀標記（疏剪＝基部橫線；短截＝斜切線）；將被移除的部分半透明。
- 季節動畫：推進一年時依序播放春（新梢由 0 長到全長）、夏（葉量增）、秋（花開、果掉落/採收），每季約 1.2s，可按「跳到結果」（v0.6 由「略過」改名）。
- `hitTest(x,y) → {id, t}`：找螢幕上距離 ≤ 12px（觸控 18px）最近的枝段，回傳投影參數 t。

## 7. 介面（ui.js + index.html）

**畫面（以 location.hash 切換：`#home`、`#field`、`#guide`、`#notes`、`#sources`）**

1. `#home` 首頁：品牌名「油茶五年計畫」、一句說明（「冬天修剪，等待一年，看油茶怎麼回應。」）、四張情境卡（名稱、樹齡、學習目標，取自 rules.json `scenarios`）、按鈕「到園裡」、連結「修剪手冊」「資料來源」。若有存檔顯示「繼續上次的樹」。
2. `#field` 主畫面（桌面兩欄：左畫布 / 右面板；手機：畫布在上、面板成底部抽屜）：
   - 頂列：情境名、`第 N 年 · 冬`、季節月份（冬＝12–2 月）、視圖切換（側視／俯視）、疊圖（無／光照／生長勢）、提示（顯示候選枝數）。
   - 即時預測條（三格）：`夏季樹冠密度 預測`、`本冬修剪量 X%（建議上限 25%）` 含進度條與上限刻度、`明年花芽 約 N`。
   - 枝條資訊卡（選取時）：類型名稱、枝齡、長度、受光（條）、生長勢、標記（徒長／交叉／內向／重疊／枯／弱／結果枝）、**「判斷考量」**文字取自對應規則 R##（呈現利弊，不直接下指令）、按鈕「疏剪（從基部）」「短截（在標記處）」「先保留」「取消」。也支援：點一下選取＋定位剪點，再點同一位置即確認剪下。
   - 操作列：`復原`、`重做這個冬天`、`推進一年 ▶`。修剪量超過上限時，推進按鈕前出現頁內確認區塊（說明 R34 風險，選「仍要推進」或「回去調整」）。
3. 年度結果彈窗（每次推進後）：本年新梢、徒長枝、開花數、結果數、採收量（相對）、10 項指標雷達或條狀圖（與去年比較 ▲▼）、2–3 句觀察（由 rules.json `yearTexts` 依條件挑選）、按鈕「存進相簿」「下一個冬天」。
4. 第 5 年秋後：五年總評彈窗（等第、分數、優點、可改進、相關規則連結、免責聲明）、「同一棵樹重新來過」（同 seed）、「換一棵樹」。
5. `#notes` 研究筆記：每年表格（修剪次數、疏剪/短截、修剪量、採收、指標）＋ 折線圖（Canvas 手繪：採收、採光、樹勢 5 年），相簿縮圖格（每年冬末畫布截圖 dataURL，最多 10 張）。
6. `#guide` 修剪手冊：分頁或區段 —「年度生育曆」（rules.json `calendar` 12 個月條狀圖：春梢、夏梢、花芽分化、開花、果實發育、採收、建議修剪期）、「樹形」（開心形 / 自然圓頭形，以 canvas 或 inline SVG 畫示意，附 rules.json 技術參考值表）、「枝條辨識」（6 類卡片，文字取自 rules）、「老樹改造順序」（R14：先內再外、先下再上、先大枝再中小枝）。
7. `#sources` 資料來源：依層級 A（技術知識）/ B（研究證據）/ C（模擬假設）分組，列出 rules.json `sources` 與 `parameters` 中 status=待校準 的參數表，說明「C 層數值僅供原型測試，不是實測結果」。

**文案原則**：用農友會說的話（疏剪、短截、徒長枝、內膛、樹冠鬱閉、春梢、花芽），句子短，不說教。規則提示一律寫「為什麼」而非「必須」。

## 8. 狀態與流程（app.js）

```
state = { screen, tree, winterSnapshot, scenarioId, seed, view, overlay, selected:{id,t}|null,
          hints:boolean, animating:boolean, album:[], P (由 parameters 展開) }
```
- 開始情境：`seed = Date.now() % 1e6`（或沿用）→ `scenarios.create` → `recompute` → `computeLight` → `winterSnapshot = clone(tree)`。
- 每次 cut/undo → `recompute` → `computeLight` → `predict` → 重繪 + 更新 UI。
- 推進一年：`animating=true` → `sim.advanceYear` 期間逐季播動畫 → 寫 `YearRecord = {year, actions:[...], cutRatio, newShoots, waterSprouts, flowers, set, harvest, metrics}` → 顯示年度彈窗 → `winterSnapshot = clone(tree)`。
- 「重做這個冬天」：`tree = clone(winterSnapshot)`，rng 狀態同步回復（rng 以 `seed + year` 重新建立，確保同條件可比較，R37）。
- 存檔：`localStorage['oc.save']` 存 `{scenarioId, seed, year, log歷史}`，以「重播操作」還原（不要序列化整棵樹以外的函式）。可簡化為直接 JSON 樹（Map 轉陣列）。

## 9. 視覺設計（tokens，寫進 css/style.css 最上方）

概念：「田間記錄簿」— 油茶常綠革質葉的深綠作為底色系，茶籽油的金色是唯一強調色，白花黃蕊作為點綴。版面像攤開在田埂上的工作手冊：左邊是樹，右邊是記錄欄。避免米白＋襯線＋陶土紅的組合、避免紫藍漸層、避免 emoji 當標記。

```css
/* Layout: field notebook — canvas stage left, ruled record column right; stacks on phone */
:root{
  --bg:#eef1ea;        /* 帶綠的淺灰，非奶油色 */
  --surface:#f8faf5;
  --ink:#1d2a22;       /* 深墨綠 */
  --muted:#5b6b60;
  --line:#cdd6cb;
  --leaf:#24533b;      /* 油茶葉 */
  --leaf-2:#3f7a55;
  --shoot:#8fbf5a;     /* 新梢 */
  --bark:#6b4a33;
  --oil:#c8922a;       /* 茶籽油金：唯一強調色 */
  --oil-ink:#7a5410;
  --petal:#ffffff; --stamen:#f2c230;
  --fruit:#8a5a3c;
  --warn:#c4472d;      /* 橘紅：提示枝、警示 */
  --ok:#3d8a5a;
  --sky:#e3ebe4; --soil:#d9cbb4;
  --font-display:"LXGW WenKai TC","Noto Serif TC",serif;
  --font-body:"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;
  --font-data:"IBM Plex Mono",ui-monospace,monospace;
}
@media (prefers-color-scheme: dark){ :root:not([data-theme="light"]){
  --bg:#121a15; --surface:#1a241e; --ink:#e4ece5; --muted:#9bab9f; --line:#2c3a31;
  --leaf:#3f8a5e; --leaf-2:#5fa577; --shoot:#a6d474; --bark:#a07858;
  --oil:#e0aa45; --oil-ink:#f3cf86; --petal:#f4f4ee; --stamen:#f2c230; --fruit:#b07a55;
  --warn:#ec6a4c; --ok:#5fb47e; --sky:#18241d; --soil:#2e2820; color-scheme:dark }}
:root[data-theme="dark"]{ /* 同上深色值 */ }
```
- Google Fonts：`LXGW WenKai TC`（標題、品牌、年份大字，克制使用）、`Noto Sans TC` 400/500/700、`IBM Plex Mono` 500（數字、百分比，`tabular-nums`）。
- 品牌記號：一朵簡化油茶花（白五瓣＋金蕊）inline SVG，用於首頁與 favicon 尺寸。
- 卡片只用在：情境卡、枝條資訊卡、彈窗。其餘區塊用細線分隔。圓角 6px。
- 版面寬：最大 1200px；側邊留白 `padding-left/right: max(16px, env(safe-area-inset-*))`。畫布容器 `aspect-ratio: 4/5`（手機）/ 填滿左欄（桌面，高度 `min(78vh, 760px)`）。
- 動態：只有季節推進動畫與選取高光；`prefers-reduced-motion` 時季節動畫改為直接切換。

## 10. 驗收測試（tools/test.js 必須全部通過）

T01 同 seed 產生的樹完全相同（JSON 比對）。
T02 疏剪後該枝與其子孫消失；`undo` 後完全恢復。
T03 短截後長度變短、`headed=true`；下一個春天切口附近新梢 ≥ 2。
T04 剪除 dead 枝：枝數減少、總葉量不變（R07）。
T05 本冬修剪量 > heavyRatio → 下一春徒長枝 ≥ 1；修剪量 < 10% → 徒長枝 = 0。
T06 不修剪連續 3 年（成年樹情境）→ 內膛平均 light 下降、出現 weak 或 dead 枝。
T07 秋季同時存在「本年採收的果」與「本年新開的花」（成年樹第 1 年）。
T08 花數 > 結實數（R28）。
T09 老樹情境：分 3 年每年剪 ~20% 高枝 → 第 5 年 harvestEase 高於不修剪者。
T10 「重做這個冬天」：同操作得到完全相同的年度結果（決定性）。
T11 所有指標為 0..100 有限數字；任何情境任何操作不產生 NaN。
T12 程式中無寫死的模擬係數：`grep` js/sim.js 不得出現 0.25、0.3 等參數字面值以外的魔術數字（允許 0、1、0.5、2 與幾何常數）。

## 11. 交付與檢查

1. `node tools/test.js` 全數通過並輸出摘要。
2. 以 Playwright（環境已預裝 `require('playwright')`）在 `python3 -m http.server` 下開啟，截圖：首頁、田間（桌面 1280×800）、田間（手機 390×844）、年度彈窗、五年總評、手冊；存到 `shots/`。檢查無 console error、無水平捲動。
3. 撰寫 `NOTES.md`：實作偏離規格處、已知限制。
