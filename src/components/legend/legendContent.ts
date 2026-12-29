// Text of the 狀態說明 page. Every rule here mirrors the fusion server (server/src/hcdmap_server/
// fusion) and the map drawing (lib/mapCanvasDraw.ts); update both together.

export type SwatchKind =
  | "plate-tracked" | "plate-predicted" | "plate-suspected"
  | "camera-online" | "camera-degraded" | "camera-offline" | "camera-none" | "table-tag"
  | "track" | "direction" | "segment-length" | "other-track"
  | "span-confirmed" | "span-auto" | "control-polygon" | "rubber-band" | "coverage" | "coverage-nospan";

export type LegendItem = { swatch: SwatchKind; name: string; meaning: string; next?: string };
export type Situation = { swatch?: SwatchKind; title: string; why: string; causes?: string[]; then: string };

export const PLATES: LegendItem[] = [
  { swatch: "plate-tracked", name: "鏡頭看得到（沒有外圈）",
    meaning: "至少有一台鏡頭正在看到這個盤子。盤子會從這台鏡頭往下一台鏡頭的位置移動，速度依實際經過的時間估算。旁邊的 p_000012 是系統給這個盤子的編號，換鏡頭時會沿用同一個編號。編號下面是鏡頭認出的菜名，看不準時顯示「未辨識」；菜名只供參考，不影響記帳。",
    next: "鏡頭回報盤子離開後，變成「推算中」。" },
  { swatch: "plate-predicted", name: "推算中（白色虛線外圈）",
    meaning: "盤子已經離開上一台鏡頭的畫面，還沒被下一台鏡頭接到。這段時間的位置是依輸送帶速度推算的，不是鏡頭直接看到的。",
    next: "下一台鏡頭接到後，外圈消失、變回「鏡頭看得到」。" },
  { swatch: "plate-suspected", name: "疑似被拿走（紅色外圈）",
    meaning: "樹莓派發現盤子在走出鏡頭畫面之前就不見了，正在確認是不是被客人拿走，通常 2～3 秒內會有結果。",
    next: "確認被拿走：盤子從地圖消失，記到這台鏡頭的桌號。只是被擋住又出現：紅圈消失。" },
];

export const SITUATIONS: Situation[] = [
  { swatch: "plate-predicted", title: "停在下一台鏡頭的位置，外圈是虛線",
    why: "上一台鏡頭回報盤子離開了，但下一台鏡頭一直沒回報看到它。推算的位置最多只會走到下一台鏡頭，然後停在那裡等。",
    causes: ["下一台鏡頭離線、被擋住或漏看", "下一台鏡頭把顏色認成別的顏色，對不上", "盤子被拿走了"],
    then: "下一台漏看時，再下一台接到就會接回原本的編號，不會記帳。下一台和再下一台都超過預期時間沒接到，而且這個盤子曾被兩台鏡頭接力確認過，才判定在這段被拿走，記給這段的桌號。只被一台鏡頭看過的盤子、或這段設了轉彎點，不記帳，直接移除。" },
  { swatch: "plate-tracked", title: "停在下一台鏡頭的位置，沒有外圈",
    why: "鏡頭還「抓著」這個盤子：樹莓派回報盤子進入畫面，之後一直沒有回報離開、被拿走或追蹤失聯。只要鏡頭沒放手，系統不會自己刪掉它。",
    causes: ["盤子真的停住了，例如輸送帶停止或被東西卡住", "樹莓派追蹤中斷，但沒有送出結束事件"],
    then: "樹莓派送出「離開」或「被拿走」就會更新。送出「追蹤失聯」時，盤子會變成虛線的推算中；同一台鏡頭幾秒內又抓到同顏色的盤子，會接回原本的編號。之後下一台和再下一台都沒接到，才跟一般情況一樣判定被拿走，記到這台鏡頭的桌號。" },
  { swatch: "plate-suspected", title: "紅色外圈一直不消失",
    why: "樹莓派送出「疑似被拿走」之後，沒有再送出確認或取消。",
    then: "到「系統紀錄」用鏡頭和盤子編號搜尋，看樹莓派最後送了什麼事件；必要時檢查那台樹莓派。" },
  { title: "盤子突然消失",
    why: "盤子從地圖上移除有四種原因。",
    causes: ["客人拿走：確認被拿走，記到那一桌", "下一台和再下一台鏡頭都沒接到：判定這段被拿走（見第一種情況）",
      "只有一台鏡頭看過（可能是反光或誤判）：其他鏡頭都沒接到時直接移除，不記帳", "有人按了總覽的「一鍵清空」"],
    then: "想知道是哪一種，到「系統紀錄」搜尋盤子編號，或到「事件覆核」看低信心的拿取。" },
  { title: "新盤子晚幾秒才出現",
    why: "鏡頭看到一個在上一台找不到對應的盤子時，系統會先把它藏幾秒，等看看它是不是上一台的盤子晚到，或同一個盤子換了編號，避免同一個盤子在地圖上出現兩次。",
    then: "對上了就接續原本的編號；對不上才當成新盤子顯示。" },
  { title: "同一個盤子出現兩個",
    why: "上下游鏡頭對不起來時（兩台認的顏色不同，或移動時間超出預期範圍），下一台會把它當成新盤子，原本那個留在推算中。",
    then: "原本那個到期時，系統會把附近新出現、同顏色的盤子併回原本的編號，不會記帳。常發生的話，到「系統紀錄」用兩個盤子編號查兩台鏡頭各自認的顏色，調整鏡頭或顏色辨識。" },
];

export const CAMERAS: LegendItem[] = [
  { swatch: "camera-online", name: "在線", meaning: "樹莓派連線正常，鏡頭正在回報。" },
  { swatch: "camera-degraded", name: "狀況不佳",
    meaning: "鏡頭有連線，但畫面有問題，例如被擋住、光線不足或鏡頭被移動。這段如果有盤子沒接到，會記成信心較低的拿取，可以到「事件覆核」確認。" },
  { swatch: "camera-offline", name: "離線", meaning: "樹莓派或這台鏡頭斷線。經過這台的盤子都接不到，前一段的盤子會停在推算中。" },
  { swatch: "camera-none", name: "地圖編輯中", meaning: "地圖編輯器不顯示連線狀態，鏡頭一律是灰色。" },
  { swatch: "table-tag", name: "桌號標籤", meaning: "這台鏡頭綁定的桌號。總覽固定顯示在軌道外側的白色標籤（上面是桌號、下面是鏡頭編號）；地圖編輯要勾選「顯示桌號」才會出現。" },
];

export const LINES: Array<LegendItem & { where: string }> = [
  { swatch: "track", where: "總覽、地圖編輯", name: "軌道", meaning: "輸送帶的路線。" },
  { swatch: "segment-length", where: "地圖編輯", name: "區段長度",
    meaning: "兩台鏡頭之間的軌道長度；地圖有設定輸送帶速度時，會一起顯示預計經過的秒數。" },
  { swatch: "direction", where: "地圖編輯", name: "方向箭頭", meaning: "輸送帶前進的方向。" },
  { swatch: "span-confirmed", where: "地圖編輯", name: "鏡頭負責的區段（黃色粗線）",
    meaning: "從這台鏡頭到下一台鏡頭的範圍，這段被拿走的盤子算這台鏡頭的桌號。" },
  { swatch: "span-auto", where: "地圖編輯", name: "未確認的區段（藍色虛線）",
    meaning: "系統自動預設、還沒有人確認的範圍，舊地圖才可能出現。選取那台鏡頭按「範圍正確」，或拖曳兩端即可確認。" },
  { swatch: "control-polygon", where: "地圖編輯", name: "轉角連線（灰色虛線）",
    meaning: "依序連起你點過的轉角，方便看出點的順序。" },
  { swatch: "rubber-band", where: "地圖編輯", name: "描繪預覽（黃色虛線）",
    meaning: "描繪軌道時，從最後一個點拉到滑鼠位置的預覽線，點下去才會成為軌道。" },
  { swatch: "coverage", where: "地圖編輯", name: "鏡頭覆蓋率",
    meaning: "勾選「顯示鏡頭覆蓋率」時出現：綠色是兩台以上鏡頭看得到，黃色只有一台，紅色沒有鏡頭看得到。" },
  { swatch: "coverage-nospan", where: "地圖編輯", name: "沒有區段的鏡頭（灰色虛線圈）",
    meaning: "覆蓋率模式下，還沒有負責區段的鏡頭，不計入覆蓋率。通常是整條軌道只有一台鏡頭。" },
  { swatch: "other-track", where: "地圖編輯", name: "其他軌道（淡色）",
    meaning: "同一張地圖上目前沒有在編輯的軌道。" },
];
