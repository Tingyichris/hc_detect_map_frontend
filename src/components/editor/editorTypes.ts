import type { Pt } from "@/lib/trackGeometry";

export type Cam = {
  id: string;
  source_id?: string;
  marker_px: Pt;
  role: string;
  table_id?: string;
  t_id?: number;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
  turn_point_px?: Pt;
  // WI-12 (D-8b): true = span was auto-seeded by the editor and NOT yet confirmed by a human.
  // EDITOR-LOCAL ONLY. map-schema.md has no such field, so buildMapDoc() must never emit it;
  // a loaded map's spans are confirmed by definition (they passed the save gate once).
  span_auto?: boolean;
};
export type Snapshot = { path: Pt[]; cameras: Cam[]; closed: boolean };
// pan: left-drag moves the view · edit: select / drag points and cameras · insert: click a
// segment to add a corner · turn: place the selected camera's turn point
export type Tool = "pan" | "edit" | "draw" | "insert" | "camera" | "turn" | "floorplan";
export type CameraAnchorS = {
  cam: Cam;
  span?: number[];
  count?: number;
  zone?: number[];
};
export type Drag =
  | { kind: "vertex"; i: number }
  | { kind: "segment"; index: number; last: Pt; moved: boolean }
  | { kind: "camera"; id: string }
  | { kind: "span"; id: string; idx: number };

export const ROLES = ["table", "source"];

/** Editor tools, top to bottom in the rail; `key` is the keyboard shortcut. `rail: false`
 *  tools are opened from the camera panel instead of the rail. */
export const TOOLS: Array<{ id: Tool; label: string; icon: string; key: string; hint: string; rail?: boolean }> = [
  { id: "pan", label: "拖曳畫布", icon: "✥", key: "h",
    hint: "按住左鍵拖曳地圖；滾輪縮放。任何工具下都可以用右鍵或空白鍵拖曳。" },
  { id: "edit", label: "選取調整", icon: "➤", key: "v",
    hint: "點選轉角或鏡頭來編輯；拖曳可移動，拖曳線段可整段平移，Delete 刪除選取的項目。" },
  { id: "draw", label: "描繪軌道", icon: "✎", key: "p",
    hint: "沿輸送帶方向依序點出轉角；點回起點、雙擊或按 Enter 完成。按住 Shift 鎖定水平／垂直／45°。" },
  { id: "insert", label: "插入點", icon: "＋", key: "i",
    hint: "點在軌道線段上，會在該位置加入一個轉角，可以直接拖曳。" },
  { id: "camera", label: "放置鏡頭", icon: "◉", key: "c",
    hint: "點在軌道線上新增鏡頭（點在軌道外不會新增）；拖曳鏡頭會沿軌道移動。" },
  { id: "turn", label: "設定轉彎點", icon: "↱", key: "t", rail: false,
    hint: "點這台鏡頭之後軌道上的轉彎位置；轉彎後到下一台鏡頭之間不算任何桌的拿取。" },
  { id: "floorplan", label: "調整底圖", icon: "▣", key: "b",
    hint: "在右側更換底圖、調整尺寸與透明度；此時拖曳只會移動畫面。" },
];
export const HIT_PX = 10;
// TRACK_HIT_PX (=8, D-3) is imported from lib/validate.ts — the save gate and the click
// tolerance must be the same number, or a click could place a point the gate then rejects.
export const MIN_SCALE = 0.2;
export const MAX_SCALE = 8;

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
