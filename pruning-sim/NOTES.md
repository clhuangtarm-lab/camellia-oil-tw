# 實作備註

## 偏離規格處
- rules.json 新增頂層 `algo` 區段（約 50 個演算法常數，C 層、狀態「演算法常數」），讓 sim.js 不含魔術數字（T12）。未改動任何既有參數值。
- 另加 `algo.severeVigor`（0.85）：活葉損失 >= leafLoss.severe 時次年 vigor 不加成、反而 x0.85（v0.2 A 節）。
- 結果指標的換算常數（如 `lightFull`、`potRef`）放在 metrics.js 的 `C` 物件，尚未搬進 rules.json。
- `stability` 指標只計第 2 年起的採收量（第 1 年採收的是情境預設的初始果實，不反映玩家決策）；少於 2 筆給 60。
- 預測（predict）使用另一組亂數（seed+year+1000），是估計值而非實際結果。
- `index.html` 在最上方多了 `<meta charset="utf-8">` 與一般 viewport meta（本機伺服器需要；發佈時可移除）。
- 新梢階次：頂梢與側梢以 `algo.shootOrder`（3）為最小階次。提示枝只標 order>=2 的枝。
- 老枝葉量每年遞減（`algo.leafAge`/`leafDecay`），以免樹冠葉量無限增長。
- 重做這個冬天用 `seed+year` 重建亂數，結果決定性（T10）。
- 存檔存整棵樹 JSON（localStorage `oc.save`），載入時回復所有 undo 取得冬季快照。

## 已知限制
- 係數皆為原型假設；mature 情境第 1 年採收（初始果實 120）明顯高於之後，屬情境初始值造成。
- 樹形為程序化生成，葉形、果形為示意，非實際油茶照片校正。
- 俯視圖只畫枝與葉團，沒有花果。
- 手機的枝條資訊卡為固定底部抽屜，會遮住下半部樹冠；「判斷考量」預設收合。
- 小果油茶切換（R38）尚未做介面。
- 字型由 Google Fonts 載入，離線時退回系統字型。
