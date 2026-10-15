# Validator 驗收清單 — map editor 批次

給接手 validator 的 agent。**照順序做，每項都有明確的通過條件。**
Planner 於 2026-09-09 13:0x 盤點：多數驗收條件**已由 executor 自帶測試涵蓋**，
本清單只列「尚未被涵蓋」與「需要獨立複驗」的部分。不要重做已綠的項目。

工作目錄一律 `D:\AI\hc_detext_map\frontend`。

---

## A. 機械複驗（3 個指令，約 2 分鐘）

Planner 已於 11:33 跑過並全綠，但你必須自己再跑一次確認沒有回歸。

| # | 指令 | 通過條件 |
|---|---|---|
| A1 | `npm run test` | 3 檔 **136 passed**，0 failed |
| A2 | `npm run typecheck` | 只剩 `ReviewView.vue(26,87)` 的 `prompt` 錯誤（既有、非本批次）。**出現任何其他錯誤即為回歸** |
| A3 | `python test/fixtures/check_from_dict.py` | **11/11**，且 `camera-missing-span` 必須是 `rejects-KeyError` |

A3 直接對應 WI-7 的 done-when「Python 確認 `TrackMap.from_dict` 接受且無 KeyError」。

---

## B. golden fixture 獨立複產 — ✅ 已完成 2026-09-09 14:34

Planner 執行：備份已提交的 `geometry-parity.json` → 重跑 `gen_geometry_parity.py`
（對 live `server/.../map/geometry.py`）→ 比對 → 還原 repo 檔案。
**結果：逐位元完全相同(IDENTICAL)。** golden 未過期,`geometry.py` 未變動,
`trackGeometry.spec.ts` 的 92 案 parity 斷言確實有效。R1 的防線首次被真正驗證。
（原文保留於下,供日後重驗。）

## B(原文). golden fixture 獨立複產

**這是目前唯一未被任何人驗證的項目，優先做。**

D-2 明訂：跨語言 parity 的 golden 由 executor 產生並提交，但
**validator 必須獨立重跑產生器、與已提交檔案比對**，以證明 golden 沒有過期
（否則 `trackGeometry.ts` 與 `geometry.py` 同時漂移也不會被抓到，R1 形同虛設）。
executor 產生了 `test/fixtures/geometry-parity.json`，但**沒有人獨立複產過**。

做法：
1. 讀 `test/fixtures/geometry-parity.json` 的 `_generated_by` 欄位，裡面有原始指令。
2. 依該指令重跑 `test/fixtures/gen_geometry_parity.py`，輸出到暫存檔
   （**不要覆蓋** repo 內的檔案）。
3. 與已提交的 `geometry-parity.json` 逐值比對。

**通過條件：** 所有數值在 `1e-9` 內相同。
**若不同：** 依 R1 立刻停止並升級，**不得**直接更新 golden 檔案 —— 差異可能代表
`geometry.py` 已經改了而 `trackGeometry.ts` 沒跟上，那是跨專案問題。

---

## C. UI 互動層（需開瀏覽器，pure logic 已測完）

> **2026-09-09 排程修訂：C 項請等批次 2 完成後再做。**
> 使用者核准的 WI-9..WI-12 會直接改動 C 項要驗的同一批畫面（span 的建立方式、
> 錯誤回饋、側欄內容）。現在驗一次、改完再驗一次是浪費，且中間狀態的驗收結果
> 沒有保存價值。**B 項不受影響，請照常先做**——它是純資料比對，與 UI 無關。



`lib/` 底下的純函式（`trackGeometry` / `coverage` / `mapDoc`）已被 136 個單元測試覆蓋。
**剩下沒被覆蓋的只有 Vue 元件的命令式外殼**：事件處理、canvas 繪製、對話框文字。

`npm run dev` 後開 `/editor`，逐項確認：

| # | 操作 | 通過條件 | 對應 |
|---|---|---|---|
| C1 | 匯入底圖，畫一條含 ≥4 點的封閉軌道 | 軌道以 Catmull-Rom 曲線繪出，方向箭頭朝行進方向 | 既有功能 |
| C2 | 放 1 台相機 → 進入 span 子模式 → 點軌道 2 點 | 兩點吸附到軌道線上；第一點顯示 **▲ 上游** | WI-2 |
| C3 | 在**離軌道很遠**處點一下 | 出現「請點在軌道線上(誤差 8px 內)」提示，且**不會**新增點 | D-3 脫靶回饋 |
| C4 | 拖曳 span 端點 | 端點沿軌道滑動，不會脫離曲線 | WI-2 done-when 1 |
| C5 | 右鍵相機 → 「交換上下游」 | 弧變成互補弧，▲ 上游 換到另一端；Ctrl+Z 可復原 | WI-2 done-when 5 |
| C6 | 右鍵軌道 → 「反轉方向」 | **每台相機的彩色覆蓋弧維持在原本的位置**（不是跳到互補弧）；Ctrl+Z 一次即可全部復原 | R7 / D-4，本批次最關鍵的一項 |
| C7 | 開啟「覆蓋率」，放 2 台重疊相機 | 重疊段綠、單一段黃、無相機段紅 | WI-6 |
| C8 | `role` 切 `table` 但不填桌號 → 儲存 | 被擋下，訊息**明確指出是哪台相機缺 table_id** | WI-4 done-when |
| C9 | 留一段紅色未覆蓋 → 儲存 | 跳出紅段百分比確認框，可取消 | WI-6 done-when |
| C10 | 全部填好 → 儲存 | 成功存檔並詢問是否啟用 | WI-7 |

C6 是重點：那是 planner 發現的靜默資料損壞（R7），單元測試已證明邏輯正確
（`editorMaps.spec.ts:177` 正向 + `:187` 反向對照），這裡只是確認 UI 有接上。

---

## D. 收尾（純註解，不影響功能）

兩處文字已與事實不符，會誤導下一個接手的人：

| # | 檔案 | 現況 | 應改為 |
|---|---|---|---|
| D1 | `src/views/MapEditorView.vue:15-17` | 檔頭寫 "view_span / counting_point picking still writes placeholders on save (schema TODO)" | placeholder 已於 WI-7 全數移除，改寫或刪除 |
| D2 | `frontend/CLAUDE.md` "TODO markers in code" | 列了 view-span/counting-point picking 與 coverage overlay 為 TODO | 這兩項已完成；只剩 `camera_id dropdown from /api/cameras` 仍為 out-of-scope |

---

## E. 完成後

1. 更新 `map-editor.md` status board：通過的項目 🟡 → ✅，並移除最上方的「⏸ 停滯中」警示。
2. 若 B 項發現 parity 漂移，或任何 done-when 無法達成 → **不要自行修改計畫或程式**，
   依 guardrail 升級給 planner，結果記入 `decisions.md`。
3. `decisions.md` 的 **D-2c** 是已知且刻意不修的 TS/Python 差異
   （`closed=false` 時一個 wrap、一個 clamp）。**看到它不要當成 bug 去修**，
   那是跨專案變更，批次結束後回報 server 端即可。
