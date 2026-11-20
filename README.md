# hcdmap-frontend

Standalone Vue 3 + Vite + TS dashboard and map editor for the sushi plate tracker.

```
npm install
npm run dev          # http://localhost:5173
npm run build        # -> dist/  (nginx serves it, see Dockerfile / nginx.conf)
```

Reads persisted state from `hcdmap-backend` over REST and the live plate feed from
`hcdmap-server` over WebSocket. See `CLAUDE.md`,
[`docs/frontend-architecture.md`](docs/frontend-architecture.md), and the other files in `docs/`.

## 鏡頭綁定、AOI 與 OTA 流程

狀態說明：鏡頭綁定與 AOI 是目前已實作的流程；OTA 尚未實作，以下是預定的安全架構。系統以 `source_id = <pi_id>/<camera_id>` 作為實體鏡頭的全域唯一識別，例如 `pi-02/cam-1`。

### 1. 鏡頭綁定

綁定分成兩層：樹莓派本機把 USB 實體孔位綁到本機 `camera_id`；前端則把平面圖上的邏輯鏡頭 `id` 綁到全域唯一的 `source_id`。前端不直接修改 USB 綁定。

```mermaid
flowchart LR
    subgraph PI[樹莓派]
        USB[USB 鏡頭與穩定 device path]
        CFG[device_config.json]
        DET[辨識程序]
        USB -->|本機 camera-bind| CFG
        CFG -->|pi_id + camera_id + device_path| DET
    end

    DET -->|狀態與事件<br/>sushi/pi_id/status 或 events/camera_id| MQ[(MQTT Broker)]
    DET -->|定期 JPEG<br/>POST camera-snapshot?source_id=pi_id/camera_id| API[Backend API]
    MQ --> FUSION[Fusion Server]
    FUSION -->|POST camera-status| API
    API --> REG[(Camera Registry)]

    FE[MapEditorView<br/>邏輯鏡頭 cam-1..cam-N] -->|GET /api/cameras| API
    REG --> API
    API -->|可選的 pi_id/camera_id 清單| FE
    OP((操作人員)) -->|選擇 source_id| FE
    FE -->|POST /api/maps<br/>id 對應 source_id| API
    API --> MAP[(Map Version)]
    API -->|啟用地圖：retained config/map| MQ
    MQ -->|重載 id 與 source_id 對照| FUSION
```

資料對照範例：

```text
USB device path ──本機綁定──> pi-02 + cam-1
地圖邏輯 cam-7 ──前端綁定──> source_id: pi-02/cam-1
MQTT 實體事件 ──Fusion 對照──> 地圖邏輯 cam-7
```

### 2. AOI 設定與同步

AOI 固定為四個 `[x, y]` 點，座標皆正規化為 `0..1`。因此前端顯示尺寸、瀏覽器縮放或原始鏡頭解析度改變時，不需要重新換算已保存的 AOI。

```mermaid
sequenceDiagram
    autonumber
    participant CAM as 樹莓派辨識程序
    participant API as Backend API
    participant DB as Camera Registry
    participant FE as CameraAoiView
    participant MQ as MQTT Broker

    CAM->>API: POST /api/ingest/camera-snapshot<br/>source_id=pi_id/camera_id + JPEG
    API->>DB: 登記鏡頭並保存最新快照路徑
    FE->>API: GET /api/cameras
    API-->>FE: 鏡頭清單、在線狀態、has_aoi
    FE->>API: GET /api/cameras/snapshot + GET /api/cameras/aoi
    API-->>FE: 最新 JPEG + 既有四點 AOI
    Note over FE: 一次顯示一支鏡頭<br/>點選或拖曳四個正規化座標點
    FE->>API: PUT /api/cameras/aoi?source_id=...<br/>{ points: [[x,y] × 4] }
    API->>DB: 保存 AOI
    API->>MQ: retained sushi/pi_id/config/camera_id/aoi
    MQ-->>CAM: 收到最新 AOI（斷線重連仍可取得）
    CAM->>CAM: 驗證四點與 0..1 範圍<br/>暫存檔原子取代 camera AOI JSON
    CAM->>CAM: 下一輪影像立即重新載入並套用
    API-->>FE: 保存成功
```

### 3. OTA 更新（規劃中）

OTA 以整台樹莓派為更新單位，不以單支鏡頭為單位。同一台 Pi 上的多個鏡頭程序共用程式版本，但保留各自的 `camera_id`、USB 綁定與 AOI 設定檔。

```mermaid
flowchart TD
    OP((管理者)) -->|選擇 pi_id、版本與更新時段| OTAUI[Frontend OTA 頁面]
    OTAUI -->|POST /api/ota/jobs| OTAAPI[Backend OTA API]
    OTAAPI -->|建立 pending job| JOB[(OTA Jobs DB)]
    OTAAPI -->|retained 通知<br/>sushi/pi_id/config/ota| MQ[(MQTT Broker)]

    subgraph PI[目標樹莓派]
        AGENT[獨立 OTA Agent]
        VERIFY[驗證版本、SHA-256 與數位簽章]
        STAGE[下載至 staging slot]
        RESTART[切換版本並重啟服務]
        HEALTH[啟動與鏡頭健康檢查]
        ROLLBACK[回滾上一個可用版本]
        CONFIG[(device_config 與 AOI<br/>持久化資料目錄)]

        AGENT --> VERIFY --> STAGE --> RESTART --> HEALTH
        HEALTH -->|失敗或逾時| ROLLBACK
        HEALTH -->|成功| COMMIT[標記新版本可用]
        CONFIG -.不隨版本覆寫.-> RESTART
    end

    MQ --> AGENT
    AGENT -->|HTTPS 取得 manifest 與簽章套件| ART[(Artifact Storage)]
    AGENT -->|download / verifying / restarting / healthy / rolled_back| OTAAPI
    OTAAPI --> JOB
    OTAAPI -->|輪詢或 WebSocket 狀態| OTAUI
```

OTA 實作時必須遵守：

- 更新通知只攜帶 job 與 manifest 位置，套件本體使用 HTTPS 下載，不經 MQTT 傳送。
- Pi 必須先驗證數位簽章與 SHA-256，驗證失敗不可切換版本。
- OTA Agent 必須獨立於辨識程序，避免更新辨識程式時同時失去回報與回滾能力。
- `device_config.json`、鏡頭 USB 綁定與 AOI 放在版本目錄之外，更新不得覆寫。
- 更新採 staging/active 雙版本或等效的原子切換；啟動失敗、鏡頭無法開啟或健康檢查逾時時自動回滾。
- 前端只建立工作與顯示進度；更新判定、套件驗證、切換及回滾都由 Backend 與 Pi OTA Agent 負責。
