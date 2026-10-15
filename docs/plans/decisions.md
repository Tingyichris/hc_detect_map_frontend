# Decision log — map editor

Append-only. Newest at the bottom of each list. Format: id · date · question ·
options · decision · rationale. A decision stays **PROPOSED** until the planner
and executor both agree; then mark **AGREED** with the date.

---

### D-1 · 2026-09-09 · Coverage overlay: approximate vs real — **AGREED**
- **Question:** the current overlay shades the track by `camera marker ± reach
  radius`, not by `view_span_px`. Keep or replace?
- **Options:** (a) leave approximate; (b) replace now; (c) approximate now,
  replace once spans exist.
- **Decision:** (c). Approximate stays through WI-1…WI-5; WI-6 replaces it with
  coverage computed from `view_span_px` arcs, with a neutral tint for cameras
  that have no span yet.
- **Rationale:** real coverage is undefined until `view_span_px` picking exists
  (WI-2). The approximation is still a useful "where's the gap" hint meanwhile.

### D-2 · 2026-09-09 · Test runner for the frontend — **AGREED**
- **Question:** `frontend/package.json` has no test runner. The validator needs
  to run schema-conformance and geometry-parity checks.
- **Options:**
  - (a) add `vitest` as a devDependency (vite-native, ~no config);
  - (b) `npx tsx` ad-hoc scripts (no install, slower per run, extra download);
  - (c) hand-copy the pure geometry into a `.mjs` and check with plain `node`.
- **Recommendation:** (a) `vitest`. It is small, shares Vite's transform (so it
  can import `.ts`/`.vue` helpers directly), and gives the validator a real
  `npm run test`. Risk R3 (memory) is acceptable because runs are one-shot
  (`vitest run`, not watch).
- **Needs:** planner + executor to confirm before WI-2, given the "no new
  dependencies" guardrail — this is the one sanctioned exception, dev-only.
- **Decision (AGREED 2026-09-09, planner + executor):** option (a). Exactly:
  `vitest` in `devDependencies`, `"test": "vitest run"` in scripts. Nothing else.
  - **No `jsdom` / `happy-dom` / `@vue/test-utils` in this batch.** `trackGeometry.ts`
    is pure and needs no DOM; vitest's default `node` environment is sufficient.
    A component test would need those and is out of scope.
  - **No `test` key in `vite.config.ts`.** `defineConfig` is imported from `vite`,
    not `vitest/config`; adding a `test` key would force that import to change.
    Vitest's zero-config defaults are sufficient.
  - **Location: `frontend/test/`, not `src/lib/__tests__/`.** `tsconfig.json`
    `include` is `["src/**/*.ts", "src/**/*.vue", "env.d.ts"]` and `types` is
    `["vite/client"]`. A spec under `src/` would be pulled into
    `npm run typecheck` and `vue-tsc -b` (build); `frontend/test/` is outside
    `include`, so the test file cannot break either. Vitest does not use
    tsconfig `include`, so it still finds `frontend/test/*.spec.ts`.
  - Specs import test fns explicitly (`import { describe, it, expect } from "vitest"`),
    never globals — so no `types` edit is needed.
- **Decision on the Python parity reference — golden fixture, NOT a live shell-out.**
  The executor proposed the cross-language check be a validator-only script that
  shells `python -c ...` at `server/src/hcdmap_server/map/geometry.py`. Rejected as
  the *only* mechanism, for two reasons:
  1. `frontend/CLAUDE.md` opens with "Standalone project." Making `npm run test`
     require a Python interpreter and a sibling checkout breaks that, and fails in
     the `frontend/Dockerfile` build context.
  2. R1 requires drift to be *caught*, which means the reference must be committed
     and diffable — an ad-hoc run leaves no artifact.
  So: a golden fixture `frontend/test/fixtures/geometry-parity.json`, containing a
  fixture `path_px` + `closed`, and the Python-produced expected values for
  `point_at(s)` and `project(px)`. The exact one-off generator command is recorded
  verbatim in a `_generated_by` string field inside the JSON so anyone can
  reproduce it. Generating it is read-only use of `server/` and does **not**
  breach the "no changes to `server/`" scope line. `trackGeometry.spec.ts` asserts
  the TS output matches the golden within `1e-6`. The validator independently
  re-runs the generator against live `geometry.py` and diffs, to prove the golden
  is not stale — that half stays validator-owned, as the executor proposed.

### D-2b · 2026-09-09 · WI-1's self-consistency assertion is vacuous — **AGREED**
- **Question:** the executor proposed asserting `snap(p).pt` deep-equals
  `pointAt(snap(p).s)`.
- **Finding:** that assertion can never fail. `trackGeometry.ts:100-103` is
  literally `const s = this.nearestS(p); return { s, pt: this.pointAt(s) };` — the
  test asserts `x === x`. It would pass against an arbitrarily broken `nearestS`.
- **Decision:** replace it with three assertions that can actually fail:
  - **(a) round-trip / inverse.** For `s0 ∈ {0, .05, …, .95}`, let `p = pointAt(s0)`.
    Assert `snap(p).s ≈ s0` within `1e-9` and `snap(p).pt ≈ p` within `1e-6` px.
    This is the real property: it couples `nearestS` to `pointAt` and fails if
    either drifts.
  - **(b) off-path projection.** For pixels displaced off the track, assert
    `snap(p).s === nearestS(p)` exactly, and that `snap(p).pt` lies within `1e-6`
    px of the fine polyline (distance to nearest segment).
  - **(c) cross-language parity** against the golden fixture, within `1e-6`.
- **Rationale:** a test that cannot fail is worse than no test — it makes R1 look
  discharged when it is not.

### D-2c · 2026-09-09 · Known TS↔Python divergence in `pointAt` when `closed=false` — **PROPOSED, non-blocking**
- **Finding (planner, while checking WI-1):** the two implementations are not
  behaviourally identical outside `s ∈ [0,1)`.
  - `trackGeometry.ts:53` — `const target = (((s % 1) + 1) % 1) * this.lengthPx;`
    always **wraps**, and the TS class does not store `closed` at all.
  - `geometry.py:85` — `s = s % 1.0 if self.closed else max(0.0, min(1.0, s))`
    **clamps** when the track is open.
  So for an open track and `s < 0` or `s > 1` they disagree. Inside `s ∈ [0,1)`
  they agree, which is the only domain the WS feed and this batch use
  (`api-contract.md` §3 defines `s ∈ [0,1)`).
- **Options:** (a) patch `trackGeometry.ts` to store `closed` and clamp;
  (b) record it, restrict the parity fixture to `s ∈ [0,1)`, defer.
- **Decision:** (b) for this batch. Per R1 the executor must **not** silently patch
  a divergence; a fix is a cross-project change needing the server owner. The
  parity fixture therefore samples `s ∈ [0,1)` only, and this entry is the record
  that the gap is known and deliberate, not missed.
- **Needs:** no action to start WI-2. Flag to the server owner at batch end.

### D-3 · 2026-09-09 · "On the path" tolerance for span / counting points — **AGREED (revised)**
- **Question:** schema says span points must be "near the path" but gives no
  number.
- **Recommendation:** hit tolerance = **8 screen pixels at 100 % zoom**
  (`HIT_PX` is already 10 for vertices; use a slightly tighter value for the
  track line). The editor always **stores the snapped on-path point**
  (`TrackGeometry.snap(click).pt`), never the raw click, so "near" becomes
  "exactly on" by construction and validation only needs to re-check
  `distance(pt, polyline) < 1px`.
- **Needs:** confirm the 8 px value and the "store snapped, not raw" rule.
- **Decision (AGREED 2026-09-09) — confirmed, with one revision:**
  - **Confirmed:** `TRACK_HIT_PX = 8`, a new const in `MapEditorView.vue`, applied
    as `TRACK_HIT_PX * t.k` to match the existing world/screen convention at
    `MapEditorView.vue:221` (`const r = HIT_PX * t.k`). Vertex `HIT_PX` stays 10, so
    a click near both a vertex and the line resolves to the vertex.
  - **Confirmed:** the editor stores `TrackGeometry.snap(click).pt`, never the raw
    click, for `view_span_px`, `counting_point_px` and `pickup_zone_px`.
  - **Confirmed:** the 8 px tolerance is a **UX mis-click guard only**, not a schema
    requirement. `map-schema.md:58` only says "near the path"; snapping satisfies it
    by construction at any tolerance. Consequence: a click farther than
    `TRACK_HIT_PX` must give **visible** feedback (the sub-mode must not silently
    swallow clicks). A cursor/hint change is enough; no toast component.
  - **REVISED — the save-gate threshold is `TRACK_HIT_PX` (8 image px), not 1 px.**
    The proposed `distance(pt, polyline) < 1px` gate is wrong for **loaded** maps and
    would break R6. `MapEditorView.vue:512-514` loads camera points straight out of
    `api.currentMap()`, and those points were never required to be snapped — the
    schema's own example at `map-schema.md:32-34` has `cam_kitchen`'s
    `counting_point_px: [150, 430]` and span points tens of pixels off the listed
    `path_px`, and `model.py:57,65` accepts them because it just calls
    `geom.project()`. A 1 px gate would make the editor refuse to re-save a map the
    server accepts today. One rule, both cases: **save is blocked if any stored
    on-track point is more than `TRACK_HIT_PX` image px from the fine polyline.**
    Freshly snapped points pass at ~1e-12; loaded points normally pass too.
  - **Loaded points are never silently re-snapped.** If a loaded point exceeds
    `TRACK_HIT_PX`, the validation panel names the camera and the field, and the
    operator re-places it. Auto-moving persisted calibration data without the
    operator seeing it is the one failure mode that is invisible until plates are
    attributed to the wrong table. No "snap all" button in this batch.

### D-4 · 2026-09-09 · Which `view_span_px` endpoint is "upstream" — **AGREED**
- **Question:** `counting_point_px` defaults to "the upstream edge"
  (`map-schema.md`). The editor must know which of the 2 span points that is.
- **Recommendation:** the **first-placed** point is `view_span_px[0]` = upstream;
  the span arc is the **forward** arc `s(p0) → s(p1)` (wrapping if `closed`), and
  the counting-point default is `p0`. Show a small "▲ 上游" tag on `p0` in the
  canvas so it is unambiguous; the right-click "反轉方向" already exists if the
  operator placed them backwards.
- **Needs:** confirm first-placed = upstream, and that the arc is the forward
  arc (matches `geom.forward_gap` in `server/map/model.py:75`).
- **Decision (AGREED 2026-09-09) — confirmed, and it is not a convention but a
  server-imposed fact.** `model.py:57` builds
  `span = (geom.project(span_px[0]), geom.project(span_px[1]))` — index order is
  preserved into `Camera.span`. `model.py:75` then reads
  `overlap = geom.forward_gap(dn.span[0], up.span[1]) < 0.5`, i.e. it treats
  `span[0]` as the **start** and `span[1]` as the **end**, and `model.py:76`
  `gap = geom.forward_gap(up.span[1], dn.span[0])` measures the gap from one
  camera's end to the next camera's start. `geometry.py:118` defines
  `forward_gap = (s_to - s_from) % 1.0` when closed. So:
  - `view_span_px[0]` = upstream = `s_start`; `view_span_px[1]` = downstream = `s_end`;
  - the span arc is the **forward** arc `s0 → s1`, wrapping when `closed`;
  - `counting_point_px` defaults to `view_span_px[0]`.
  If the editor emits them backwards the server does not error — it silently
  computes the complementary arc and mislabels overlap/gap. There is no server-side
  guard. The editor is the only place this can be caught.
  - **Confirmed:** first-placed = `view_span_px[0]`, and the "▲ 上游" tag on `p0`.
- **Sub-question (executor): add a per-camera span-swap in WI-2?** — **Yes, approved,
  tightly bounded**, and the executor's diagnosis is correct but incomplete.
  - Correct: `MapEditorView.vue:367,379` puts `反轉方向` on the **path/vertex** context
    menu under the draw/edit tool, and `reversePath()` at `:393-397` reverses the
    whole `path_px`. It is not, and must not become, a per-camera fix.
  - **Incomplete — the real hazard is the other direction.** Span points are stored
    as *pixels* and re-projected by the server, so `reversePath()` leaves them where
    they are but flips the direction of travel. Every already-picked span therefore
    silently becomes its **complementary arc** — a camera that saw 10 % of the loop
    now claims 90 %. So `reversePath()` must, in the **same undo step**, swap each
    camera's `view_span_px` pair and each `pickup_zone_px` pair. Swapping the pair is
    exactly the transform that preserves the covered arc under a direction flip, so
    the operator's picks survive. This is a correctness fix, not a feature — it is
    part of WI-2, ~5 lines.
    (`setStart()` at `:388-392` is **safe** and needs no compensation: rotating the
    origin of a closed loop leaves `(s1 - s0) mod 1` unchanged.)
  - **Approved scope of the swap affordance:** one item, `交換上下游`, on the **camera**
    context-menu branch (`MapEditorView.vue:359-361`), swapping that camera's
    `view_span_px[0] ↔ [1]`, covered by `pushHistory()`. No new panel, no new mode,
    no drag handle.
  - **Rationale for approving it despite "smallest change":** re-placing the two
    points already works and costs zero code, so on pure code size the swap loses.
    It is approved because once `reversePath()` compensates (above), the only
    "reverse"-labelled control in the UI provably will *not* fix a backwards span,
    and the operator's next move is to reverse the whole track to make one camera
    look right — corrupting every other camera. The swap is the cheapest way to make
    the wrong tool unnecessary.

### D-5 · 2026-09-09 · `save()` 在 backend 不可用時沒有任何失敗回饋 — **OPEN，需決定**
- **發現經過（planner，實測 dev server 時）：** `npm run dev` 正常、所有模組轉譯乾淨，
  但 backend :8000 未啟動時 `/api/maps/current` 經 vite proxy 回 500。
- **載入端沒問題：** `MapEditorView.vue:696` 的 `catch {}` 會吞掉失敗並以空白 draw 模式
  開啟，這是合理行為（「還沒有地圖」與「backend 掛了」對編輯器而言結果相同）。
- **存檔端有問題：** `save()` 對 `api.saveMap(doc)` **沒有 try/catch**，而
  `rest.ts:8` 是 `if (!res.ok) throw new Error(...)`。因此 backend 不可用時，操作者
  通過所有驗證、按下「儲存」後會得到 **unhandled promise rejection**——畫面毫無反應，
  沒有錯誤訊息，剛畫好的地圖看起來就像「按了沒事」。這是本批次最可能實際傷到使用者的
  行為，且與地圖正確性無關（純粹是失敗回饋缺口）。
- **為何列為 OPEN 而非直接排入工作項：** `map-schema.md` 與 `api-contract.md` 都沒有
  規範錯誤 UI。依 guardrail「schema 沒寫的不得自行發明需求」，planner 不逕自認定它是
  必做項，改列未決問題交由人決定。
- **選項：** (a) 本批次修（`save()` 包 try/catch，失敗時 alert 具體訊息，約 3 行）；
  (b) 列為後續批次；(c) 不處理，視為部署層問題（backend 本來就該在）。
- **Planner 傾向 (a)：** 成本極低，且它保護的是操作者最花時間的產出（手工描的軌道與
  相機校正）。但**需要人核准**才能動——這已超出本批次原訂範圍。
- **Needs:** 使用者或主 agent 裁示。不阻擋現有 8 個工作項的驗收。
- **2026-09-09 追記 — 已於實機重現，非理論風險。** 使用者回報「按了儲存沒反應，
  切到儀表板也是空的」。根因確認：`start.py` 於 08:29 啟動的 5 個程序中，
  broker/backend/server/fakepi 於 **10:00 被強制終止**（`logs/backend.log`、
  `logs/server.log` 皆在正常運作中途無錯誤、無 traceback、無關閉訊息即中斷，
  為 OOM 或外部 kill 的特徵，呼應 R3 記憶體受限），僅 npm 的孤兒 vite 子程序存活，
  故前端仍在 :5173 服務而後端全滅。
  **這正是 D-5 描述的路徑：** backend 不可用 → `api.saveMap()` throw →
  `save()` 無 catch → 畫面完全無回饋。使用者無從得知失敗原因，也不知道作品是否遺失。
  此事件將選項 (a) 的價值從「防禦性」提升為「已驗證必要」，但仍**維持 OPEN**，
  等待人核准後才可動工——planner 不得以既成事實自行擴張範圍。

### D-6 · 2026-09-09 · 開發用種子地圖的軌道形狀難看 — **OPEN，需決定**
- **回報：** 使用者反映儀表板/編輯器載入的軌道「好醜，不像旋轉壽司軌道」。
- **診斷（planner 以 server 的 `geometry.py` 實算，非目測）：** 種子地圖的
  `track.path_px` 只有 4 個角點 `[[200,150],[1400,150],[1400,750],[200,750]]`。
  Catmull-Rom 通過稀疏轉角時必然過衝：控制點範圍 x:200..1400 / y:150..750，
  densify 後實際曲線為 **x:50..1550 / y:75..825**——左右各外擴 150px、上下各 75px，
  **且已超出 1600×900 底圖邊界**；本應為直線的上緣 y=150 實際在 75..117 間飄移 42px。
- **這不是缺陷：** TS 與 Python 兩邊行為一致（R1 無漂移），是 Catmull-Rom 的固有性質，
  也不是編輯器產生的資料。**問題純粹是種子資料給的控制點太少。**
- **對照驗證：** 同為封閉環，改用跑道形 20 個控制點（直線段沿線放點使其共線、兩端
  繞弧放點）後，曲線完整落在 x:160..1440 / y:187..713 框內，直線段飄移僅 **2.6px**，
  周長 3144px。技巧成立。
- **選項：**
  - (a) 不改任何程式，由操作者在編輯器自行描繪——編輯器本來就是為此存在；
  - (b) 更新 `backend/scripts/seed_dev.py` 的 `path_px` 為跑道形；
  - (c) 兩者都做。
- **Planner 傾向 (a)：** (b) 會動到 `backend/`，而本批次「Out of scope」明列
  「Any change to `server/` or `backend/` code」。種子資料只是開發樣本，不影響
  任何驗收條件，也不影響編輯器正確性。若要做 (b)，應視為 backend 專案的獨立小工作，
  不併入本批次，以免範圍蔓延。
- **Needs:** 使用者裁示。不阻擋任何 WI。

### D-7 · 2026-09-09 · 編輯器不直觀、缺教學；並質疑「為何需要手動標視野邊界」 — **OPEN，需決定**
- **回報：** 使用者反映 (1) 編輯器很難用、不直觀、應該有教學；(2) 為何需要設定
  視野邊界，裝鏡頭還要對照編輯器很麻煩。

**(2) 視野邊界為何無法省略 — 已查明，屬硬性需求，非編輯器包袱**
- `server/docs/mqtt-contract.md` › `events/<camera_id>` payload 定義
  `pos_norm` = **"position within this camera's view span: 0.0 = upstream edge,
  1.0 = downstream edge"**。Pi 回報的是**相對於自己視野的比例**，不是軌道座標；
  Pi 完全不知道自己裝在軌道的哪一段。
- 因此 `view_span_px` 就是把 camera-local `pos_norm ∈ [0,1]` 轉換成
  track-global `s ∈ [0,1)` 的**座標轉換基準**。沒有它，每一筆偵測都無處安放。
- 硬性程度已實證：`check_from_dict.py` 的 `camera-missing-span` fixture 會讓
  `TrackMap.from_dict` 直接拋 `KeyError('view_span_px')`（planner 實跑確認）。
  這不是驗證規則，是載入器層級的必要欄位。
- **結論：** 這兩點擊無法用「改善編輯器」消除，它就是這台相機與軌道之間的全部校正資訊。
  可討論的是**降低取得成本**（例如由觀測資料自動推估 span），但那是 `server/` 的
  演算法功能，本批次 out of scope，且 schema 目前無任何欄位支援，**不得逕自承諾**。

**(1) 缺乏引導 — 屬實，但目前計畫無此工作項**
- 現況：`MapEditorView.vue` 各子模式有 hint 文字（視野/計數點/取貨區各一行），
  但**沒有整體流程引導**——操作者不知道正確順序、不知道還差什麼才能存檔。
  驗證結果只在按下「儲存」時以 alert 呈現，屬事後懲罰而非事前引導。
- **Planner 提議的最小方案（WI-9 候選，尚未排入）：**
  - (i) 側欄常駐一個**有序步驟清單**：① 匯入底圖 ② 描軌道 ③ 放相機 ④ 逐台標視野/
    計數點/桌號，每步依現有狀態顯示 ✓/未完成。資料可直接重用 `preSaveBlock()`
    已經算出來的東西，不需新邏輯。把既有的隱形驗證變成可見進度。
  - (ii) 在「視野範圍」按鈕旁加一行說明**為什麼**要標：
    「Pi 只知道盤子在自己畫面中的相對位置(0~1)，這兩點告訴系統那段畫面對應軌道的哪一段」。
    直接消除本次回報的困惑。
- **為何不逕自動工：** 這是新增範圍，本批次 8 個 WI 均與 schema 欄位正確性有關，
  引導性 UI 不在其中。依 guardrail 需先取得同意。
- **Needs:** 使用者裁示是否新增 WI-9。不阻擋現有驗收。

### D-8 · 2026-09-09 · 使用者提案：由編輯器自動抓相機左右兩側的點當視野範圍 — **OPEN，需決定**
- **提案：** 放下相機後，編輯器自動取該相機在軌道左右兩側的點作為 `view_span_px`，
  免去手動點兩下。
- **可行性前提查證（planner）：** 系統中**不存在**任何可推導視野大小的資料——
  `api-contract.md:70` `GET /api/cameras` 僅回 `id / role / table_id / state /
  last_reason`（見 `rest.ts:12` `CameraInfo`）；`map-schema.md` 無鏡頭光學欄位；
  `mqtt-contract.md` 的 `status` payload 也只有 `state`/`reason`。
  **因此任何自動 span 都是憑空猜一個半徑，不是依據。**
- **為何不能悄悄猜：** `mqtt-contract.md` 定義 `pos_norm` 是**線性映射到 span 兩端**，
  span 猜錯會等比例扭曲該相機所有盤子的位置。以本機跑道形地圖實算
  （周長 3144px、7 台相機、平均區段 449px、真實 span 假設 300px）：
  | 猜測 span | 最大位置誤差 | 佔一個區段 |
  |---|---|---|
  | 200px | 50px | 11.1% |
  | 450px | 75px | 16.7% |
  | 600px | 150px | **33.4%** |
  誤差達區段的三分之一即足以把盤子算進**相鄰區段**，導致歸錯桌 → 帳單錯誤。
  這不是外觀問題，是金額問題。
- **本質結論：** span 對應的是**鏡頭真實光學視野**（Pi 依自己畫面算 `pos_norm`），
  是安裝現場的物理屬性，只有裝機的人看得到。編輯器可以**提議**一個起始值省下點擊，
  但不能**代替**現場確認。
- **選項：**
  - (a) 維持現狀，全手動兩點；
  - (b) 自動種入預設 span（例如沿軌道 ±固定距離），並標記為**未確認(auto)**，
    存檔前的驗證把未確認的 span 列為必須逐台確認的項目；
  - (c) 以相鄰相機中點推導——**planner 不建議**：中點與鏡頭光學無關，且會產生
    恰好 1× 覆蓋（schema 期望重疊 ≥2 才是綠色），與 `map-schema.md` 覆蓋目標相悖；
  - (d) **實測輔助校正**（原則上最正確）：`mqtt-contract.md` 已有 `event: enter/exit`
    與 `pos_norm`，讓一個盤子走完一圈，即可由各相機首次/末次看見的時刻反推真實 span。
    **屬 `server/` + 前端的新功能，本批次 out of scope，不得逕自承諾。**
- **Planner 傾向 (b)**：保留使用者要的省事，但以「未確認」標記守住正確性；(d) 列為
  未來的正解方向。
- **Needs:** 使用者裁示。不阻擋現有驗收。

---

### 核准紀錄 · 2026-09-09 · 使用者裁示「都修改吧」
使用者核准 D-5 / D-6 / D-7 / D-8 全部動工。Planner 依各條 planner 傾向定案：

| 決策 | 狀態 | 採用選項 | 產出工作項 |
|---|---|---|---|
| D-5 | **AGREED** | (a) `save()` 包 try/catch，失敗時顯示具體訊息 | WI-9 |
| D-7(ii) | **AGREED** | 視野範圍旁加一行「為什麼」說明 | WI-10 |
| D-8 | **AGREED** | **(b)** 自動種入預設 span ＋「未確認(auto)」標記 | WI-12 |
| D-7(i) | **AGREED** | 側欄常駐有序步驟清單 | WI-11 |
| D-6 | **AGREED** | (b) 更新 `backend/scripts/seed_dev.py` 的 `path_px` | WI-13 |

**明確排除（未經核准，不得實作）：**
- **D-8(d) 實測輔助校正**（由 `enter`/`exit` 事件反推真實 span）。這是 `server/` 的
  新演算法功能，成本與風險都與上述五項不同級。使用者說的「都修改」指的是檯面上四條
  待決事項，planner 不將其擴張解釋為核准 (d)。若要做，另開批次。
- **D-8(c) 相鄰相機中點推導**：planner 已論證與鏡頭光學無關且違背 schema 覆蓋目標，
  不予採用。

**範圍變更聲明：** WI-9..WI-12 為前端 UX 增補，WI-13 動到 `backend/`。原批次
「Out of scope」曾明列不改 `backend/`，此限制**僅就 WI-13 一項、且僅限種子資料的
`path_px` 常數**解除；`backend/` 的任何邏輯、API、schema 仍不得更動。

### D-9 · 2026-09-09 · 種子地圖的相機點根本不在自己的軌道上 — **AGREED（WI-13 範圍修訂）**
- **發現經過：** 使用者在編輯器按儲存，被擋下並顯示「這些點離軌道超過 8px」。
  Planner 以 server 的 `TrackGeometry.project` 逐點實測 `GET /api/maps/current`：
  **21 個相機點中 20 個超過 8px 門檻，最遠 `cam_t03.view_span_px[1]` 偏離 134.9px**，
  另有多點落在 60~80px。
- **根因（同 D-6）：** 種子軌道只有 4 個角點，作者依「角與角之間是直線」放置相機
  （多數點在 y=150），但 Catmull-Rom densify 後上緣實際落在 y=75..117。
  **相機點放在想像的直線上，不在真實曲線上。**
- **編輯器行為正確，不得放寬門檻。** 偏離 134px 代表該相機的 `pos_norm` 會被映射到
  軌道上完全錯誤的位置。`model.py:57,65` 只是無聲地 `geom.project()` 把它吸附到最近點，
  所以 fusion server 照收不誤——**編輯器的檢查揭露了 server 會默默吞下的既有資料問題**。
  這正是 D-3 保留該檢查的價值。
- **後果：** 全新 dev 環境的操作者一打開編輯器就會撞牆，而訊息「請重新放到軌道上」
  在責怪操作者，資料卻是進來就壞的。
- **WI-13 範圍修訂（推翻先前約束）：** 原本限定「只改 `path_px` 這一個常數」。
  該約束**錯誤**——只改軌道會讓既有相機點偏離得更嚴重。WI-13 必須**同時**把種子的
  相機點重新計算到新曲線上。仍不得更動 `seed_dev.py` 的任何邏輯、backend 的 API 或
  schema；改動範圍限於該腳本內的**座標常數**（`path_px` 與各相機的
  `view_span_px` / `counting_point_px` / `pickup_zone_px`）。
- **新增驗收條件（WI-13）：** 種子地圖每一個相機點到 densify 後曲線的距離 **< 1px**，
  以與 `preSaveBlock()` 相同的演算法驗證；亦即**種子地圖必須能被編輯器原封不動地重新存檔**。

### D-10 · 2026-09-09 · 批次 2 順序調整：WI-13 由末位前移至第二 — **AGREED**
- **問題：** WI-13 原以「開發用種子資料的美化」定位，排在批次 2 最後。D-9 實測推翻此定位。
- **決定：** 順序改為 **WI-9 → WI-13 → WI-10 → WI-12 → WI-11**（使用者裁示）。
- **理由：**
  - WI-13 已是**擋路的資料缺陷**：21 個相機點中 20 個離軌道 8~135px，任何人在全新
    dev 環境打開編輯器按儲存都會被擋，錯誤訊息還在責怪操作者。
  - 先修可讓 WI-10/WI-12/WI-11 全部在一張**健康的地圖**上驗證，而非在一張連自己都
    存不回去的地圖上。
  - WI-9 仍居首：在修任何東西之前先讓失敗看得見，否則後續驗證都在「沒反應」的迷霧
    中進行（即 2026-09-09 上午浪費三小時的成因）。
- **已知代價：** 批次 2 前段跨越 frontend 與 backend 兩個專案。可接受——WI-13 與前端
  變更無程式耦合，衝突面僅限「同一時段改兩個 repo」。

### D-11 · 2026-09-09 · D-2c 的 TS/Python 差異已在現實中造成 bug，予以修正 — **AGREED**
- **前情：** D-2c 記錄 `trackGeometry.ts` 的 `pointAt` 無條件 wrap，而
  `geometry.py:85` 在 `closed=false` 時 clamp；當時判定「只在 s 超出 [0,1) 時有差異，
  不在本批次使用範圍內」，決議記錄但不修。
- **推翻的證據：** WI-11 把存檔閘門抽到 `lib/validate.ts` 後，`open-path` fixture
  首次能被真正的閘門測試，立刻失敗：
  `cam_o2.view_span_px[1]` 與 `pickup_zone_px[1]` 被判定離軌道 884px。
  原因是開放軌道最末點的 `nearestS()` 回傳 **1.0**，wrap 使 `pointAt(1.0)` 變成
  `pointAt(0)`，於是 `snap()` 把軌道**終點**的點吸附到**起點**。
  **後果：開放軌道的地圖無法存檔，且在末端根本無法正確放點。** 這不是理論差異。
- **決定：修正 TS 使其與 Python 一致** — `closed` 時取模，否則 clamp。
- **這不是擅自變更契約，而是收斂：** Python 是權威實作（`map/model.py` 使用它），
  TS 是本應同步的鏡像。修正方向是讓漂移的一方回到權威側，正是 R1 的要求。
  `server/` 一個字都沒動。
- **迴歸防護：** `trackGeometry.spec.ts` 新增 4 案（開放軌道 s=1 不回捲、末點自我吸附、
  超範圍雙向 clamp、封閉軌道仍 wrap）。全部 172 測試通過。
- **教訓：** D-2c 當時的判斷「不在使用範圍內」是錯的。無法被測試的程式碼裡，
  「理論上的差異」與「未被發現的 bug」無法區分。

### D-12 · 2026-09-09 · 順帶修復 `ReviewView.vue` 的 TS2339（超出批次範圍，已揭露） — **AGREED**
- **問題：** `ReviewView.vue:26` 在 template 直接呼叫 `prompt('table_id')`。template 的
  識別字解析到元件實例，實例上沒有 `prompt`，故 `vue-tsc -b` 失敗 —— 亦即
  **`npm run build` 完全無法產出，整個專案無法出正式版**。此錯誤早於本批次即存在，
  歷次紀錄都以「既有錯誤,非本批次」帶過。
- **為何仍動手：** 它擋住 `npm run build`，使本批次無法完成「建置通過」的驗證。
  修法為 3 行：在 `<script setup>` 加 `askTable()` 使用 `window.prompt`，行為不變
  （僅在後端未給 `suggested_table` 時詢問）。
- **揭露：** 這是使用者核准的五項之外的變更，動到 `ReviewView.vue`。若不同意可還原，
  代價是 `npm run build` 繼續失效。
- **結果：** `npm run typecheck` 首次**零錯誤**；`npm run build` 成功產出 dist。

### D-13 · 2026-09-09 · 實機回報：直線被鄰近點拉歪、找不到刪除單點 — **OPEN，需決定**
使用者實際操作編輯器後回報兩件事。分開處理,因為性質完全不同。

**(1) 「不能刪單一個點」— 功能存在,是找不到,不是缺功能**
- 現有三種刪除單點的方式:右鍵頂點 →「刪除點 #N」(`MapEditorView.vue:513`)、
  選取後按 Delete/Backspace(`:685`)、側欄每個點右側的 ✕ 按鈕(`:1023`)。
- **真正的缺口是可發現性**:繪製模式的提示文字(`:1002`)只講怎麼新增與收尾,
  完全沒提刪除;刪除的說明只出現在編輯模式的提示(`:1006`)。使用者停在繪製模式就看不到。
- 「刪一條線」確實不存在。對封閉環而言語意不明(刪掉一段等於把環打開),
  **schema 無任何支援,不得自行發明**。
- **建議:** 只補提示文字(零風險)。

**(2) 「直線會被其他點影響而算歪」— 屬實,且無法用『多點幾下』解決**
- 機制:Catmull-Rom 在控制點 Pi 的切線 = (P(i+1) − P(i−1))/2,
  **每個點的走向由前後鄰居決定**。方向改變處(轉角、封閉環的接合點)兩側必然鼓出。
- 實測(以 server 的 `geometry.py` 計算,情境:上緣 y=200 直線接 90° 轉角):
  | 直線段控制點數 | 最大偏離 |
  |---|---|
  | 2 | 50.0 px |
  | 3 | 29.6 px |
  | 4 / 5 / 7 / 9 | **29.6 px(不再改善)** |
  **加點在 3 點之後完全無效** —— planner 先前給使用者的建議「直線段多點幾下」
  只在 2→3 點有效,之後是錯的,特此更正。
- 亦實測:把點擠在轉角附近會**更糟**(端點內縮 80px → 118.5px;內縮 160px → 179.2px)。
- 種子跑道形能達到 2.59px,是因為它**全程沒有急遽的方向改變**(兩端用弧點漸變),
  而非因為直線段點多。
- **根治方法是換一種不過衝的曲線**(如 centripetal Catmull-Rom 或直接折線模式)。
  但 `trackGeometry.ts` 必須與 `server/map/geometry.py` 逐行為一致(R1),
  且 `map-schema.md` 沒有「曲線型別」欄位。**這是跨專案變更,planner 不得片面實施。**
- **選項:**
  - (a) 只補教學:說明方向要漸變、轉角用弧點,不改程式;
  - (b) 編輯器加「圓角化」輔助:選兩段之間的轉角,自動插入弧點(純編輯器,不動 schema);
  - (c) 為 `track` 增加曲線型別欄位並在三個專案同步實作(schema + server + frontend);
  - (d) 維持現狀。
- **Planner 傾向 (a)+(b)**:(b) 只產生更多 `path_px` 控制點,輸出仍是既有 schema,
  不觸碰跨專案契約,卻能直接解掉使用者的痛點。(c) 最根治但成本與風險最高,需另開批次。
- **Needs:** 使用者裁示。

### D-14 · 2026-09-09 · 右鍵選單從未真正運作過(使用者實測發現) — **已修正**
- **回報:** 「右鍵後按刪除點,結果新增了一個點」。
- **根因:** 選單 `<ul class="ctx">` 是 `.stage` 的子元素,而 `.stage` 綁的是
  `@mousedown="onDown"`。選單只有 `@click.stop`,**沒有擋 mousedown**。
  且 `onDown()` 的第一行就是 `menu.value = null`。因此按下選單項目時:
  1. `mousedown` 冒泡到 stage → 選單被關閉並從 DOM 移除;
  2. 同一個 `onDown` 繼續執行 → 繪製模式新增一個軌道點 / 鏡頭模式新增一台相機 /
     編輯模式在線段上插入一個點;
  3. 隨後的 `click` 因為 `<li>` 已不在 DOM,**永遠不會觸發 `runMenu()`**。
- **影響範圍遠大於回報內容:整個右鍵選單的每一項都從未執行過** ——
  刪除點、設為起點、反轉方向、在此插入點、刪除鏡頭、交換上下游(WI-2)。
- **與驗收的關係:** 驗收清單 C5(交換上下游)、C6(反轉方向後覆蓋弧不變)必然會失敗。
  批次 1 把這兩項標為「邏輯已驗、待 UI 驗收」是正確的判斷 —— 邏輯層測試全綠
  (`editorMaps.spec.ts:177/187/199`),但 UI 根本呼叫不到那些函式。
  **這正是「不能用單元測試代替實機驗收」的教科書案例。**
- **修正:** 在選單上補 `@mousedown.stop @mouseup.stop @dblclick.stop
  @contextmenu.stop.prevent`,讓整個指標事件序列都不落到畫布上。
- **測試缺口(誠實揭露):** 此為 DOM 事件冒泡行為,存在於 `.vue` SFC 中,
  以目前的測試設定(D-2 明確排除 jsdom/@vue/test-utils)**無法寫自動化迴歸測試**。
  只能靠實機驗收。若要涵蓋這類 bug,需重開 D-2 討論是否引入元件測試環境。

### D-15 · 2026-09-09 · 軌道繪製產生無法使用的形狀 — **已修正(使用者核准直接實作)**
- **回報:** 使用者附上實機截圖(`結果.png`),沿餐廳平面圖描出輸送帶輪廓,得到一條
  向外爆開、且自我交叉的曲線,並質疑「你覺得這樣的軌道合理嗎」。**不合理,是工具的缺陷。**
- **實測(從截圖還原控制點 5 個):**
  | | 曲線範圍 | 控制點 | 相鄰間距 最長/最短 |
  |---|---|---|---|
  | 使用者原本 | x:**25**..610 y:**20**..**667**(控制點框為 x:65..610 y:80..635) | 5 | **13.2 倍** |
  | 展開後 | x:65..585 y:80..625(**完全在框內**) | 75 | 9.4 倍 |
- **根因:** `densify()` 是**均勻參數化** Catmull-Rom。它在兩種情況必然過衝:
  (1) 相鄰控制點間距懸殊(此例 13.2 倍),(2) 穿過銳角轉角。
  在平面圖上描輸送帶輪廓**兩者同時發生**。
- **兩個先前建議都經實測否定,予以更正:**
  - 「直線段多點幾下」(planner 於對話中給出) —— 3 點之後完全無改善(50→29.6→29.6px)。
  - 「改用 centripetal Catmull-Rom」(D-13 提出) —— 只消除底部迴圈,左上仍爆出 43/57px。
    且它是跨專案變更。**兩者皆為未經實測的推論,是 planner 的錯誤。**
- **採用的解法:不換曲線,改變餵給曲線的東西。** 新增 `src/lib/trackShape.ts`
  `expandCorners()`:把使用者點的**轉角**展開成「直線段等距取樣 + 轉角二次貝茲圓角」,
  再交給**既有的** Catmull-Rom。曲線因此無銳角可過衝。
  **輸出仍是普通的 `path_px`,schema 未變,`server/` 未動,fusion server 無感。**
- **UI:** 工具列新增「折線軌道」勾選(預設開啟)與「折線化」按鈕;繪製模式提示改為
  「只要點轉角就好」,並補上「右鍵可刪除該點」(D-13 的可發現性缺口一併解決)。
- **測試:** `test/trackShape.spec.ts` 10 案,含**以使用者實際軌道為基準的迴歸對照**——
  先斷言未展開時確實爆框(重現 bug),再斷言展開後完全在框內;另有矩形直線段
  飄移 < 1px(未展開時 > 20px)、開放軌道端點不被圓角化等。全套 182 測試通過,
  typecheck 零錯誤。

### D-16 · 2026-09-09 · 折線化後畫布被 75 個節點淹沒 — **已修正**
- **回報:** 使用者附 `結果2.png`:折線化後的軌道形狀正確(上緣直、轉角圓、左側直),
  但整條線被一串重疊的大圓圈與編號蓋住,無法辨識。
- **根因(planner 的疏失):** D-15 讓 `expandCorners()` 把 5 個轉角展開成 **75 個控制點**,
  但 `MapCanvas.vue:300` 仍把**每一個**控制點畫成 6px 圓圈 + 編號文字。
  幾何改對了,卻沒同步調整渲染 —— 我只驗證了曲線座標,沒有看畫面。
- **修正:** 控制點超過 `DENSE_PATH=24` 時,只有**起點、選取中、滑鼠滑過**的點畫成
  完整把手與標籤,其餘畫成 2px 淡點。命中測試與拖曳行為完全不變,只是視覺降噪。
  側欄另加一段說明,解釋點數為何變多、以及小點仍可拖曳。
- **教訓:** 與 D-14(右鍵選單從未運作)同一類錯誤 —— **單元測試驗證了資料正確,
  但沒有任何東西驗證使用者看到什麼。** 本批次已連續兩次由使用者截圖才發現。
  這是目前測試策略的結構性缺口(D-2 排除了元件測試環境),不是個案。
