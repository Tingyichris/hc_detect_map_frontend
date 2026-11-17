# 前端架構

本文描述 `hcdmap-frontend` 的目前實作，以及新增頁面或資料流程時應遵守的邊界。前端負責呈現與編輯，不負責辨識鏡頭、維護 MQTT 連線或決定實體鏡頭身分；這些工作分別由樹莓派、融合服務與後端處理。

## 1. 技術與執行方式

- Vue 3 Composition API + TypeScript
- Vite：開發與建置
- Vue Router：頁面路由
- Pinia：跨頁或持續更新的狀態
- Canvas：平面圖、軌道、鏡頭覆蓋範圍與餐盤動態
- SVG：單一鏡頭快照上的 AOI 四點編輯
- REST：讀取與修改持久化資料
- WebSocket：接收融合服務的即時狀態

開發環境預設由 Vite 將 `/api` 代理到後端、`/ws` 代理到融合服務。正式環境則由 nginx 使用相同路徑代理，因此元件不應寫死主機名稱或連接埠。

## 2. 分層

```text
App.vue / router.ts
        │
        ├── views/                 頁面、使用者流程、頁面內狀態
        │   ├── DashboardView      即時軌道總覽
        │   ├── TablesView         桌次與結帳
        │   ├── MapEditorView      軌道及邏輯鏡頭編輯
        │   ├── ReviewView         異常與人工覆核
        │   └── CameraAoiView      實體鏡頭快照與 AOI
        │
        ├── stores/                跨元件狀態與即時訊息歸併
        │   ├── track.ts           地圖、餐盤、鏡頭、輸送帶
        │   ├── sessions.ts        開啟中的桌次與盤種
        │   └── review.ts          覆核佇列與異常
        │
        ├── components/
        │   └── MapCanvas.vue      可重用的地圖繪製核心
        │
        ├── api/
        │   ├── rest.ts            後端 REST 型別與請求
        │   └── ws.ts              即時訊息型別、重連與傳送
        │
        └── lib/                   無 UI 的純函式
            ├── trackGeometry.ts   軌道幾何與位置換算
            ├── trackShape.ts      編輯路徑簡化
            ├── coverage.ts        鏡頭覆蓋區段
            ├── mapDoc.ts          建立可儲存的地圖文件
            └── validate.ts        儲存前驗證
```

依賴方向應維持為 `view/store -> api/lib`。`api` 與 `lib` 不應反向引用頁面，純幾何與驗證邏輯也不應直接呼叫網路。

## 3. 頁面職責

| 路由 | 頁面 | 職責 |
| --- | --- | --- |
| `/dashboard` | `DashboardView.vue` | 顯示目前地圖、餐盤位置、盤種統計、鏡頭與輸送帶狀態 |
| `/tables` | `TablesView.vue` | 顯示開啟中的桌次、取盤記錄與結帳操作 |
| `/editor` | `MapEditorView.vue` | 上傳平面圖、畫軌道、放置邏輯鏡頭、設定覆蓋範圍及實體來源，儲存與啟用地圖版本 |
| `/review` | `ReviewView.vue` | 處理低信心事件、人工指定桌次或排除異常 |
| `/camera-aoi` | `CameraAoiView.vue` | 一次展開一支實體鏡頭，載入快照並繪製四點 AOI |

地圖編輯與 AOI 編輯刻意分頁：前者使用餐廳平面圖座標，後者使用鏡頭影像座標，把兩種座標系混在同一編輯器容易造成誤存。

## 4. 鏡頭身分模型

每支鏡頭同時有兩種身分：

- `id`：地圖上的邏輯鏡頭名稱，例如依軌道順序命名的 `cam-1` 到 `cam-12`。
- `source_id`：實際資料來源，格式為 `<pi_id>/<camera_id>`，例如 `pi-02/cam-1`。

`camera_id` 只需在同一台樹莓派內唯一；真正跨設備唯一的是 `source_id`。地圖編輯器透過後端回傳的已註冊鏡頭清單，讓操作人員把邏輯鏡頭對應到實體來源。前端不根據 USB 孔位猜測對應，也不重新命名 MQTT 資料。

```text
地圖邏輯 cam-7
       │ source_id
       ▼
pi-02/cam-1
       │ MQTT: sushi/pi-02/events/cam-1
       ▼
融合服務換回 cam-7，供軌道演算使用
```

同一個 `source_id` 在同一版地圖中不可重複指派。地圖儲存前由 `validate.ts` 擋下重複值，後端仍需做最終驗證。

## 5. 主要資料流

### 即時總覽

1. 頁面以 `GET /api/maps/current` 載入持久化地圖。
2. `track` store 建立 WebSocket 連線。
3. `plates`、`camera_status`、`pickup`、`belt` 訊息被歸併進 store。
4. `MapCanvas` 只接收 props 並繪圖，不直接連線或保存資料。
5. WebSocket 中斷時由 `api/ws.ts` 指數退避重連；頁面卸載時主動斷線。

### 地圖與鏡頭來源對照

1. 編輯器載入目前地圖與 `GET /api/cameras` 的已註冊實體來源。
2. 操作人員畫軌道並依順序建立邏輯鏡頭。
3. 每個邏輯鏡頭以選單指定一個 `source_id`。
4. `mapDoc.ts` 組成版本化地圖文件，`validate.ts` 先檢查完整性。
5. `POST /api/maps` 建立新版本；啟用後由後端通知融合服務重載地圖。

### AOI

1. AOI 頁向 `GET /api/cameras` 取得依 `source_id` 區分的鏡頭清單。
2. 選取鏡頭後，同時取得該鏡頭快照與既有 AOI。
3. 使用者在快照上建立、拖曳四個點。
4. 前端將點轉成 `0..1` 的正規化座標，避免受原圖解析度及畫面縮放影響。
5. `PUT /api/cameras/aoi?source_id=...` 保存；後端透過 retained MQTT 同步到對應樹莓派，由樹莓派落盤保存並套用。

前端只負責送出 AOI，不直接和樹莓派連線，也不需要等待所有鏡頭上線才可編輯。離線鏡頭可以顯示最後一張已保存的快照與 AOI；若從未上傳快照，頁面應明確顯示尚無畫面。

## 6. 座標與資料規則

| 資料 | 座標 | 範圍 |
| --- | --- | --- |
| 軌道、鏡頭標記、覆蓋範圍、取盤區 | 平面圖像素 | `0..width_px`, `0..height_px` |
| 餐盤位置 | 軌道弧長比例 `s` | `0..1`，封閉軌道可循環 |
| 鏡頭 AOI | 影像正規化座標 | x、y 均為 `0..1` |
| 瀏覽器縮放與平移 | Canvas 顯示座標 | 僅 UI 使用，不可寫入地圖文件 |

所有滑鼠事件都應先轉回資料所屬座標後才存入狀態。禁止把 CSS 像素或 Canvas backing-store 像素直接寫入 API。

## 7. 狀態歸屬

- 只有單一頁面使用、離開頁面即可丟棄的狀態留在 view，例如 AOI 控制點、編輯器選取項目與 undo/redo。
- 多個元件共用或持續接收即時訊息的狀態放入 Pinia。
- 可從既有狀態計算的值使用 `computed`，不要建立第二份可變資料。
- 後端是地圖、AOI、桌次與覆核結果的唯一持久化來源；不要使用 localStorage 當正式資料庫。

## 8. 錯誤處理與安全邊界

- REST 非 2xx 回應統一轉成例外，頁面必須提供可理解的錯誤與重試操作。
- 儲存按鈕在資料不完整或請求進行中停用，避免重複提交。
- Blob URL 在切換鏡頭與卸載頁面時必須 `URL.revokeObjectURL`。
- 前端驗證改善操作體驗，但不能取代後端的權限、唯一性與 schema 驗證。
- `Authorization: Bearer dev` 只適用目前開發環境；導入登入後應由統一的認證層提供 token，不可散落在元件中。

## 9. 測試邊界

- `lib` 的幾何、覆蓋率、地圖組裝及驗證使用 Vitest 單元測試。
- 地圖 schema fixture 應與融合服務的解析結果保持一致。
- 頁面層至少覆蓋：鏡頭來源不可重複、AOI 必須四點、切換鏡頭會釋放舊 Blob URL、REST 失敗可重試。
- 每次修改需執行 `npm test` 與 `npm run build`；型別檢查及正式建置都通過才算完成。

## 10. 後續擴充建議

當頁面持續成長時，優先做以下拆分：

1. 將 `CameraAoiView` 的影像標註區抽成 `CameraAoiEditor`，頁面只處理選擇鏡頭與請求狀態。
2. 將 `MapEditorView` 依工具列、鏡頭屬性、版本管理拆成子元件，但保留單一編輯狀態來源。
3. 在 `rest.ts` 加入統一的認證與可辨識錯誤型別。
4. 若需要即時預覽，沿用同一個 `source_id`，新增串流 URL；不要另外建立第三套鏡頭編號。
