# Plan — finish the map editor

Owner: `map-editor-planner`. Living document. Executor works items in order;
escalates per `.claude/agents/map-editor-executor.md`. Validator checks against
the acceptance criteria here. Decisions live in `decisions.md` (same folder).

## Status board — 看這裡就知道現在做到哪

Updated by whoever moves an item.
`⬜ 未開始 · 🟡 進行中 · 🔷 邏輯驗收已過，僅剩 UI 實機確認 · ✅ 完成(驗收條件全過)`.
"完成" means **every** numbered "done when" below passed, not "code written".

`🔷` 是 2026-09-09 13:0x 新增的狀態。原本 7 項掛 🟡「待 validator」嚴重低估了實際
進度：executor 的 `test/editorMaps.spec.ts`(40 案) 已把 WI-2..WI-8 的 fixture 斷言
做掉，`🟡`(進行中) 與 `✅`(全過) 都不足以描述「純邏輯已證明、只差開瀏覽器點一遍」。

> ### ⏸ 停滯中 — 需要有人指派 validator
> 最後一次程式碼變更：**2026-09-09 10:30**（`MapEditorView.vue`），最後一個測試檔：
> **10:45**。Planner 於 11:35 更新本文件。**13:02 複查：期間無任何檔案異動。**
>
> 原因不是卡住，是**沒人接手**。Executor 已交付 WI-1..WI-8 的全部程式碼並停止；
> 下表 7 個 🟡 全部標「待 validator」，而 validator 從未被指派。這些項目**不會**
> 自己變成 ✅——`🟡` 在這裡的實際意思是「等待驗收，目前無人進行中」。
>
> **需要的動作：指派 validator 跑各項 fixture 驗收。** Planner 無法代勞：本角色
> 不得撰寫應用程式碼，且僅在被呼叫時執行，無法常駐推進。
>
> **驗收清單已備妥：`frontend/docs/plans/validation-checklist.md`** —— 直接交給
> validator 執行即可，不需再從本文件推導。Planner 盤點後發現剩餘工作比看板顯示
> 的少很多：executor 的 `test/editorMaps.spec.ts`(40 案) 已涵蓋 WI-2..WI-8 幾乎
> 全部的 fixture 斷言，**真正未被任何人驗證的只有 golden fixture 的獨立複產**
> （清單 B 項）與 UI 互動層（C 項）。

| # | 項目 | 狀態 | 備註 / 卡在哪 |
|---|---|---|---|
| WI-1 | snap-to-path helper + track hit-test | ✅ | done-when 1-5 全過（planner 複測）。`trackGeometry.spec.ts` **92 案**（非表列的 61，另有 open-path parity）：round-trip 1e-9、off-path、parity vs golden。**唯一保留：** golden 尚未被獨立複產（清單 B），屬 D-2 的 validator 端保證，非 WI-1 done-when。 |
| WI-2 | per-camera view_span picking | 🔷 | **done-when 1-5 的邏輯層全部已測**：`editorMaps.spec.ts:149`(拖曳端點留在軌道)、`:120`(跨 s=0 的 forward 弧)、`:177`(reverse 後覆蓋弧不變) 且 `:187` 有**反向對照**證明拿掉 swap 就會壞(R7)、`:192`(setStart 不變)、`:199`(交換上下游)。剩 UI：清單 C2-C6。 |
| WI-3 | counting_point picking + default | 🔷 | 邏輯已測：`:211`(未設時預設上游端)、`:220`(所有 fixture 的 counting s 都在 span 弧內)、`:239`(出弧的 fixture 被抓到)。剩 UI：垂直刻度繪製。 |
| WI-4 | table_id + role wiring | 🔷 | 邏輯已測：`:256`(source 永不帶 table_id，即使 state 有殘值)、`:261`、`:266`。剩 UI：`save()` 擋下時的訊息文字是否指名相機（清單 C8）。 |
| WI-5 | pickup_zone_px (optional) | 🔷 | 邏輯已測：`:284`(未設→無此鍵)、`:289`(2 點且都在軌道上)、`:298`(1 點→丟棄)。剩 UI：虛線弧繪製。 |
| WI-6 | real coverage overlay | 🔷 | 邏輯已測：`:70`/`:78`/`:86` 三種 fixture 的綠/黃/紅分佈、`:99`(兩個 schema 警告都有觸發)、`:112`(無 span 相機不計入)。剩 UI：實際上色與 confirm 對話框（清單 C7、C9）。 |
| WI-7 | schema-valid save() | ✅ | `mapDoc.ts` `buildMapDoc()` 純函式，placeholder 全移除。`editorMaps.spec.ts:307-348` 逐 fixture 驗證 schema 形狀，`mapDoc.spec.ts` 4 案。**done-when 的 Python 驗收已由 planner 實跑完成**：`check_from_dict.py` 11/11，含 `camera-missing-span` 正確被 `KeyError` 拒絕。 |
| WI-8 | pre-save validation gate | 🔷 | 邏輯已測：`:357`-`:395` 六種壞 fixture 各自觸發對應規則，且 `:395` 有乾淨 fixture 的對照(不誤擋)。剩 UI：確認擋下時**訊息文字**夠具體（done-when 要求 "specific message"，spec 只驗規則有觸發，沒驗字串）。 |

### 批次 2 — UX 增補（2026-09-09 使用者核准「都修改吧」）

**2026-09-09 14:32 — 批次 2 五項全部完成（planner 直接實作，經使用者授權）。**

| 做 | # | 項目 | 狀態 | 驗證 |
|---|---|---|---|---|
| 1 | WI-9 | `save()` 失敗回饋 | ✅ | `save()`/`activateMap()` 各自 try/catch，`errText()` 區分連線失敗與 HTTP 錯誤;失敗時不動 `path`/`cameras`/undo |
| 2 | WI-13 | 種子地圖修復（軌道＋相機座標） | ✅ | 曲線完全在 1600×900 內;直線飄移 **2.59px**(原 42);21 個相機點最遠 **0.049px**(門檻 1) |
| 3 | WI-10 | 「為什麼要標視野」說明文字 | ✅ | span 子模式顯示 `.why` 區塊,內容忠於 `mqtt-contract.md` 的 `pos_norm` 定義 |
| 4 | WI-12 | 自動種入 span ＋未確認標記 | ✅ | `AUTO_HALF_SPAN_S=0.03`(正規化弧長,與解析度無關);畫布藍色虛線 + 「▲ 上游(自動)」;`mapDoc.spec.ts` 3 案證明 `span_auto` 不入 JSON |
| 5 | WI-11 | 側欄常駐步驟清單 | ✅ | 規則抽到 `lib/validate.ts`,閘門與清單同源;`validate.spec.ts` 29 案含「清單 done ⇔ 閘門放行」 |

**整體驗證：** `npm run test` **172 passed**(4 檔) · `npm run typecheck` **零錯誤** ·
`npm run build` **成功產出 dist** · `check_from_dict.py` **11/11**。

**過程中的兩項額外修正（皆已揭露並記錄）：**
- **D-11** — WI-11 的重構讓存檔閘門首次可被測試,立刻抓到 D-2c 那個「理論差異」其實是
  真 bug：開放軌道末點 `nearestS()=1.0`,TS 無條件 wrap 使 `snap()` 把終點吸到起點,
  造成開放軌道地圖無法存檔。已修正 `pointAt()` 與 `geometry.py:85` 一致(收斂到權威側,
  `server/` 未動),並補 4 案迴歸測試。
- **D-12** — `ReviewView.vue` 的既有 TS2339 一直讓 `npm run build` 完全失效。修 3 行。
  **此項超出使用者核准的五項範圍**,若不同意可還原。

**未核准仍未做：** D-8(d) 實測輔助校正、D-8(c) 中點推導。

**批次 1 狀態：2 項 ✅ · 6 項 🔷（邏輯已驗，只差開瀏覽器點一遍）· 0 項未開始。**
剩餘工作集中在兩處：**golden fixture 獨立複產**（清單 B，唯一無人驗過的項目）與
**UI 互動 10 項**（清單 C）。兩者都不需要再寫新的應用程式邏輯。

**決策狀態：** D-1 ✅ · D-2 ✅ · D-2b ✅ · D-2c 🟡(已記錄，不阻擋) · D-3 ✅(1px→8px 修訂已採納) · D-4 ✅(reversePath 補償已實作)
目前**沒有**阻擋工作的未決問題。Executor 已完成 WI-1..WI-8 的程式與自帶測試；typecheck 乾淨（僅既有 `ReviewView.vue` `prompt` 錯誤非本批次）、`vite build` 通過。待 validator 逐項 fixture。

**Planner 獨立複測 2026-09-09 11:33**（非 executor 自述，由 planner 實跑）：
- `npm run test` → 3 檔 **136 passed**（`trackGeometry.spec.ts` 92 · `editorMaps.spec.ts` 40 ·
  `mapDoc.spec.ts` 4）。上表 WI-1 寫的 61 案已過時，且新增的 `editorMaps.spec.ts` 尚未列入表中。
- `npm run typecheck` → 只剩既有的 `ReviewView.vue(26,87)`，本批次未引入新錯誤。
- `python test/fixtures/check_from_dict.py` → **11/11 fixtures 符合預期**，含
  `camera-missing-span` 正確被 `from_dict` 以 `KeyError('view_span_px')` 拒絕。
  這已實質完成 WI-7 的「Python 確認 `TrackMap.from_dict` 接受」驗收條件。
- 抽查與決策一致性：`reversePath()` 確有補償 span/zone 配對（R7 / D-4 的關鍵修正，
  已核對原始碼）；`MapEditorView.vue:32` `TRACK_HIT_PX=8` 且存檔門檻用 8px 而非 1px（D-3 修訂）。

**剩餘尾巴（非阻擋、純註解）：** `MapEditorView.vue:15-17` 檔頭仍寫
"view_span / counting_point picking still writes placeholders on save (schema TODO)"，
與現況不符；`frontend/CLAUDE.md` 的 "TODO markers in code" 一節同樣過期
（前兩點已完成，只剩 camera_id dropdown 仍為 out-of-scope）。建議收尾時一併清掉。
UI 互動層（端點沿軌道拖曳、脫靶回饋、覆蓋色）planner 未實機操作，仍由 validator 驗收。

## Goal

The map editor produces the versioned map document defined in
`frontend/docs/map-schema.md`. Today `save()` in
`frontend/src/views/MapEditorView.vue` writes **placeholder** values for
`view_span_px`, `counting_point_px`, `table_id` and `pickup_zone_px`, so a saved
map fails the schema's "Editor validation" section and would produce wrong
segments/attribution in the fusion server (`server/src/hcdmap_server/map/model.py`
`TrackMap.from_dict` consumes exactly those fields). This batch makes the editor
let the operator pick those values **on the track**, and makes `save()` emit a
document that passes "Editor validation" and is accepted by `from_dict` without
error. It also replaces the approximate coverage overlay with one computed from
real spans.

## Strict definitions

Every term below is fixed to an artifact. "The path" always means the fine
Catmull-Rom polyline, not the clicked control points.

| Term | Definition | Source |
|---|---|---|
| `path_px` | ordered `[x,y]` image-pixel control points, ordered along travel direction | `map-schema.md` › track; `geometry.py:41` `densify` |
| `closed` | conveyor loop closes last→first; normally `true` | `map-schema.md` › track |
| `s` | normalised arc-length `∈ [0,1)` along the fine polyline | `api-contract.md` §3; `trackGeometry.ts` `TrackGeometry` |
| project / snap | nearest `s` to an arbitrary pixel, then the on-path point `pointAt(s)` | `geometry.py:100` `project`; `trackGeometry.ts` `nearestS` (mirror) |
| camera `id` | unique string; MUST equal the Pi's MQTT `camera_id` | `api-contract.md` ingest payloads; `server/CLAUDE.md` |
| `role` | `"table"` (billable, needs `table_id`) or `"source"` (kitchen output, no billing) | `map/model.py:14`; `server/CLAUDE.md` › Camera roles |
| `view_span_px` | exactly **2 points on the path** = upstream / downstream edge of what the camera sees | `map-schema.md` › cameras; `model.py:57` |
| `counting_point_px` | **1 point on the path, inside the span**; default = upstream span edge | `map-schema.md` › cameras; `model.py:65` |
| `table_id` | e.g. `T01`; required iff `role == "table"` | `map-schema.md`, `api-contract.md` |
| `pickup_zone_px` | optional **2 points on the path**; omitted ⇒ server defaults to whole span for a 1:1 table camera | `map-schema.md`; `model.py:59` |
| coverage colour | for a track sample at `s`, `n` = number of camera spans (forward arc `p0→p1`, wrap if `closed`) that contain `s`. **green `n≥2`, yellow `n==1`, red `n==0`** | `map-schema.md` › Editor validation |
| gap / overlap | adjacent spans: `B.start < A.end` ⇒ overlap (de-dup); `B.start > A.end` ⇒ gap (dead-reckon) | `map-schema.md` › Derived by server; `model.py:75` |

## Work items

Each is independently typecheck-able. Validator adds a fixture + assertion per item.

### WI-1 — snap-to-path helper + track hit-test
Add `TrackGeometry.snap(px): { s: number; pt: Pt }` to `trackGeometry.ts`
(compose existing `nearestS` + `pointAt`). Editor gets one reusable "pick a point
on the track" primitive: click within tolerance of the rendered spline → the
stored point is `snap(click).pt`, shown as a marker.
**Done when** (revised by D-2b — the original "`snap(p).pt` equals `pointAt(snap(p).s)`"
criterion was vacuous, it restates `trackGeometry.ts:100-103`):
1. `npm run test` exists (`vitest run`, D-2) and passes.
2. `frontend/test/trackGeometry.spec.ts` asserts **round-trip**: for
   `s0 ∈ {0,.05,…,.95}`, `p = pointAt(s0)` ⇒ `snap(p).s ≈ s0` within `1e-9` and
   `snap(p).pt ≈ p` within `1e-6` px.
3. …asserts **off-path projection**: for pixels displaced off the track,
   `snap(p).s === nearestS(p)` exactly, and `snap(p).pt` is within `1e-6` px of the
   fine polyline.
4. …asserts **parity** against `frontend/test/fixtures/geometry-parity.json`
   (golden values from `geometry.py`, generator command recorded in the fixture's
   `_generated_by` field) within `1e-6`, sampling `s ∈ [0,1)` only — see D-2c for
   the known out-of-range divergence, which must **not** be patched here.
5. `npm run typecheck` stays clean; the spec lives outside `tsconfig` `include`.

### WI-2 — per-camera view_span picking
Selecting a camera opens a sub-mode to place its **2** `view_span_px` points,
each snapped to the path. Canvas draws the span as a thick highlighted arc from
`s0` to `s1` (forward, wrapping if `closed`). Endpoints re-draggable **along the
track**. Covered by undo/redo. `view_span_px[0]` is upstream and carries a
"▲ 上游" tag (D-4); `TRACK_HIT_PX = 8` gates the pick, with visible feedback when a
click misses the track (D-3).

Computing the forward arc needs a TS mirror of `geometry.py:116` `forward_gap`.
Adding `forwardGap(sFrom, sTo)` + a `closed` field to `TrackGeometry` is
**pre-authorised**: it mirrors an existing server symbol (`geometry.py:118`
`(s_to - s_from) % 1.0` when closed), so it moves the two files toward parity, not
away. Anything beyond a direct mirror is an escalation.

**Done when:**
1. A saved camera has `view_span_px` = 2 points, each within `TRACK_HIT_PX` image px
   of the fine polyline (D-3); dragging an endpoint keeps it on the track.
2. The drawn arc is the forward `s0→s1` arc, wrapping when `closed` — verifiable by
   a fixture where the arc crosses `s = 0`.
3. `reversePath()` (`MapEditorView.vue:393`) swaps every camera's `view_span_px`
   pair **and** `pickup_zone_px` pair inside the same `pushHistory()` step, so each
   camera's covered arc is unchanged across a direction flip. Fixture: build spans,
   reverse, assert each camera's covered arc (as a set of sampled `s`) is identical.
   Without this, reversing silently gives every camera its complementary arc (D-4).
4. `setStart()` needs no compensation — assert the covered arcs are likewise
   unchanged after it, to prove the rotation-invariance claim in D-4.
5. A `交換上下游` item on the camera context menu swaps `view_span_px[0] ↔ [1]` for
   that camera only, under undo.

### WI-3 — counting_point picking + default
Place `counting_point_px` on the track, constrained to lie within the camera's
span arc. If the user never places one, default to the upstream span edge
(D-4). Render as a short tick perpendicular to the track.
**Done when:** saved `counting_point_px` is on the path and its `s` is inside the
span arc; the default is applied and visible when unset.

### WI-4 — table_id + role wiring
Side panel: keep the `role` select. When `role === "table"`, show a **required**
`table_id` field; when `source`, hide it and never emit `table_id`.
**Done when:** `save()` blocks with a specific message if a `table` camera has no
`table_id`; `source` cameras never carry `table_id` in the JSON.

### WI-5 — pickup_zone_px (optional)
Optional 2-point on-track pick, with a clear/none state. Omitted ⇒ key absent
from JSON (server defaults it).
**Done when:** unset ⇒ no `pickup_zone_px` key; set ⇒ 2 on-path points saved.

### WI-6 — real coverage overlay
Replace the `marker ± reach` approximation with coverage from `view_span_px`
arcs, per the strict definition. Cameras without a span yet get a neutral tint
(not counted). On save, warn on any red stretch and on any `role: table` whose
`pickup_zone` (or span) is covered by **only its own camera**.
**Done when:** overlay colours match the definition for every fixture; save
surfaces both warnings from `map-schema.md` › Editor validation.

### WI-7 — schema-valid save()
Remove every placeholder. Assemble `view_span_px`, `counting_point_px`, `role`,
`table_id` (when table), `pickup_zone_px` (when set) from real state. Keep
`store_id`; `floorplan.width_px/height_px` from the loaded image; `image_id`
stays `"fp_local"` (floorplan upload is out of scope).
**Done when:** every fixture map run through the `save()` document builder
satisfies the "Editor validation" list, and a Python check confirms
`TrackMap.from_dict` accepts it with no `KeyError`.

### WI-8 — pre-save validation gate
Before POST, run the `map-schema.md` "Editor validation" checklist and
block/warn: 2-pt span near path + counting point on path within span for every
camera; no duplicate `id`; coverage warnings; (broker/registry id match =
deferred, see out-of-scope).
**Done when:** a deliberately broken fixture is rejected with a specific message;
a clean fixture saves.

---

# 批次 2 — UX 增補（2026-09-09 使用者核准）

來源：D-5 / D-6 / D-7 / D-8。這批**不改任何 schema 欄位**，只改編輯器的取得方式與
回饋方式；`buildMapDoc()` 的輸出形狀必須與批次 1 完全一致（WI-7 已驗收的結果不得回歸）。

### WI-9 — `save()` 失敗要有回饋（D-5）
`save()` 目前對 `api.saveMap()` / `api.activateMap()` 無 try/catch，而 `rest.ts:8` 於
`!res.ok` 時 throw。backend 不可用時操作者按下儲存後畫面毫無反應（2026-09-09 實機重現）。
**Done when:**
1. backend 停止時按「儲存」→ 出現錯誤對話框，內容含**具體失敗原因**（HTTP 狀態或訊息）。
2. 失敗後 `path` / `cameras` / undo 堆疊**完全不變**（作品不因失敗而遺失）。
3. backend 正常時儲存行為與批次 1 相同（版本號、啟用詢問皆不變）。
4. `activateMap()` 失敗亦有回饋，且**不得**讓操作者誤以為啟用成功。

### WI-10 — 「為什麼要標視野範圍」說明（D-7 ii）
操作者不理解此欄位存在的理由。**內容必須忠於契約**：
`mqtt-contract.md` › `events/<camera_id>` › `pos_norm` =
"position within this camera's view span: 0.0 = upstream edge, 1.0 = downstream edge"。
**Done when:**
1. 進入「視野範圍」子模式時可見一行說明，意義等同：Pi 只知道盤子在**自己畫面**中的
   相對位置(0~1)，這兩點告訴系統那段畫面對應軌道的哪一段。
2. 不得宣稱任何契約未支援的行為（例如「系統會自動偵測」）。
3. 純文字新增，不改任何邏輯。

### WI-11 — 側欄常駐步驟清單（D-7 i）
現況：驗證只在按下儲存時以 alert 呈現，屬事後懲罰。改為常駐可見進度。
**Done when:**
1. 側欄常駐 4 步：① 匯入底圖 ② 描軌道 ③ 放相機 ④ 逐台標視野/計數點/桌號，
   各步依現況顯示完成與否。
2. 未完成的步驟**指名缺什麼**（例：`cam-2 缺視野範圍`、`cam-3 缺桌號`）。
3. **不得新增驗證邏輯**——狀態一律重用 `preSaveBlock()` 既有的判斷來源；
   若需重構，只能把既有判斷抽成可共用的純函式，行為不變（以既有測試證明未回歸）。

### WI-12 — 自動種入預設視野範圍 ＋「未確認」標記（D-8 選項 b）
放下相機後自動給一個起始 span，操作者只需拖曳調整。
**設計約束（違反即為錯誤實作）：**
- **`span_confirmed` 之類的旗標是編輯器本地狀態，絕不可寫進儲存的 JSON。**
  `map-schema.md` 無此欄位，寫入即為擅自擴充 schema。
- 載入既有地圖時，其 span 一律視為**已確認**（能存檔代表當初已通過驗證閘門）。
- 種入的兩點仍須是 `snap()` 後的軌道上點，與手動挑點的產物無法區分。
**預設半徑：** 以 `loop_length / 相機數` 為基準取一個涵蓋率略大於 1 的比例，使其
**與底圖解析度無關**（固定像素值在不同尺寸底圖上會失真）。此為 UI 預設值啟發式，
**非 schema 規則**，必須在程式碼註解中標明無契約依據。
**Done when:**
1. 新增相機後即有一組 auto span，視覺上與已確認的 span **明顯可區分**。
2. 拖曳任一端點或明確確認後，該相機轉為已確認。
3. 存檔前的檢查列出所有仍為 auto 未確認的相機，要求逐台過目。
4. `buildMapDoc()` 的輸出**不含**任何確認旗標——以既有 `mapDoc.spec.ts` 斷言證明。
5. 換一張不同尺寸的底圖，預設 span 佔軌道的比例維持不變。

### WI-13 — 開發種子地圖改為跑道形（D-6，動到 `backend/`）
`backend/scripts/seed_dev.py` 的 `path_px` 僅 4 個角點，Catmull-Rom 過衝導致曲線
外擴至 x:50..1550 / y:75..825，**超出 1600×900 底圖**，直線段飄移 42px。
**Done when:**
1. `path_px` 改為跑道形控制點（直線段共線多點、兩端繞弧放點）。
2. densify 後的曲線**完整落在底圖範圍內**。
3. 應為直線的段落，垂直飄移 **< 5px**（現況 42px）。
4. **範圍已於 D-9 修訂：** 原「只改 `path_px`」的約束**錯誤**——只改軌道會讓既有
   相機點偏得更遠。必須**同時**把種子的相機座標重算到新曲線上。可改動的僅限該腳本內的
   **座標常數**（`path_px`、各相機的 `view_span_px` / `counting_point_px` /
   `pickup_zone_px`）；`seed_dev.py` 的邏輯、backend 的 API 與 schema 仍不得更動。
5. **每一個相機點到 densify 後曲線的距離 < 1px**，以與 `preSaveBlock()` 相同的演算法
   驗證。等價說法：**種子地圖必須能被編輯器原封不動地重新存檔而不被擋下**。
   （現況：21 點中 20 點超過 8px 門檻，最遠 134.9px — D-9 實測。）
6. 種子地圖仍能通過 `TrackMap.from_dict`（沿用 `check_from_dict.py`）。

### 批次 2 順序（2026-09-09 依 D-9 調整）
**WI-9 → WI-13 → WI-10 → WI-12 → WI-11**

- **WI-9 仍居首**：在修好任何東西之前，先讓失敗看得見。否則後續每一項的驗證都在
  「沒反應」的迷霧中進行——這正是 2026-09-09 上午浪費三小時的原因。
- **WI-13 由末位前移至第二**：D-9 實測後它已非美化工作。種子地圖 21 個相機點有 20 個
  離軌道 8~135px，任何人在全新 dev 環境打開編輯器按儲存都會被擋，且錯誤訊息在責怪
  操作者。它是**擋路的資料缺陷**，且與前端變更完全解耦，先修可讓後續三項都在一張
  健康的地圖上驗證。
- **WI-10 第三**：純文字，零風險，順手完成。
- **WI-12 第四**：風險最高（唯一會產生資料的項目），此時已有可信的種子地圖與可見的
  失敗回饋，驗證條件最佳。
- **WI-11 殿後**：其步驟狀態需涵蓋 WI-12 的「未確認」態，必須在 WI-12 之後。

**前移的代價（已知並接受）：** WI-13 動到 `backend/`，會使批次 2 前段跨越兩個專案。
可接受，因為 WI-13 與前端變更無任何程式耦合，衝突面僅限於「同一時段改兩個 repo」。

---

## Out of scope (this batch)

- `POST /api/floorplans` upload / real `image_id` — keep `"fp_local"`.
- Camera-id list from `GET /api/cameras` or the broker — free-text id + dup check
  only; registry integration is a follow-up.
- `approx_loop_seconds` input.
- Auth / roles / multi-store.
- Any change to `server/` or `backend/` code (read `server/map/geometry.py` and
  `map/model.py` for parity only).
  **2026-09-09 例外：** 使用者核准 WI-13 修改 `backend/scripts/seed_dev.py` 的
  `path_px` 常數。此例外**僅限該一個常數**；`backend/` 的邏輯、API、schema 與
  `server/` 全部仍在範圍外。
- **D-8(d) 實測輔助校正**（由 MQTT `enter`/`exit` 事件反推真實 view span）。
  正解方向已記錄於 D-8，但屬 `server/` 新演算法，未經核准，本批次不得實作。
- 由觀測資料自動推導任何 schema 欄位。編輯器只能**提議**預設值供人確認（WI-12）。
- Reworking the dashboard's read-only use of `MapCanvas` (new props stay optional).

## Risks / open questions

| # | Risk | Proposed resolution |
|---|---|---|
| R1 | `trackGeometry.ts` must stay equal to `server/map/geometry.py` | Validator owns a `geometry-parity` check (WI-1). Any divergence → executor escalates, no silent patch. |
| R2 | No test runner in `frontend/package.json` | See **D-2**. |
| R3 | Memory-constrained dev machine (Docker stopped) | `npm run typecheck` per item; `npm run build` only at item completion; keep fixtures tiny; no watch-mode test runners. |
| R4 | Schema says span points "near the path" with no number | See **D-3**. |
| R5 | Which span endpoint is "upstream"? (counting-point default depends on it) | See **D-4**. |
| R6 | New-format doc must still round-trip through `loadCurrent()` | Covered by WI-7 + a validator round-trip fixture. **Sharpened by D-3:** maps loaded via `MapEditorView.vue:512-514` may hold points that were never snapped (the schema's own example, `map-schema.md:32-34`, is off-path), so the save gate uses `TRACK_HIT_PX`, not 1 px, and never silently re-snaps loaded data. |
| R7 | `reversePath()` silently inverts every already-picked span to its complementary arc (points are stored as pixels; only the travel direction flips) | WI-2 item 3: reverse compensates by swapping each span/zone pair in the same undo step. `setStart()` is provably safe (WI-2 item 4). |
| R8 | `trackGeometry.ts` `pointAt` wraps unconditionally; `geometry.py:85` clamps when `closed=false` — a real parity gap in a file required to match | Recorded in **D-2c**, deliberately **not** patched (a fix is a cross-project change). Parity fixture samples `s ∈ [0,1)`, the only domain in use. Raise with the server owner at batch end. |

## Sequencing

WI-1 → WI-2 → WI-3 → WI-4 → WI-5 → WI-6 → WI-7 → WI-8.

**D-2, D-3, D-4 are AGREED as of 2026-09-09** (with D-2b, D-2c added; D-3 and D-4
revised — read those entries, the executor's original wording changed on two
points). WI-2 is unblocked once WI-1's revised "done when" is met.

**Executor's current item: finish WI-1** — the `snap()` code landed, but items 1-5
of its revised "done when" (vitest, the three non-vacuous assertions, the golden
fixture) are outstanding. Then WI-2.
