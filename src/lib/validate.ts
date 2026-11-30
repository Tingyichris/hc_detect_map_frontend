// The map-schema.md "Editor validation" rules, as pure functions.
//
// Extracted from MapEditorView.vue `preSaveBlock()` (WI-8) so that BOTH the save gate and the
// WI-11 sidebar checklist judge from one source — a checklist that could disagree with the
// gate would be worse than no checklist. Behaviour is unchanged: `blockingMessage()` returns
// exactly what `preSaveBlock()` used to return, in the same order.
//
// Being in lib/ (not inside the SFC) also means these rules are finally unit-testable; before
// this they could only be "verified by inspection" — see the scope note in editorMaps.spec.ts.

import { TrackGeometry, type Pt } from "./trackGeometry";

// D-3: a stored on-track point may sit at most this far from the fine polyline. Snapped picks
// are ~1e-12 away; the allowance exists for maps loaded from the backend, whose points were
// never required to be snapped (map-schema.md's own example is off-path).
export const TRACK_HIT_PX = 8;

export type ValCam = {
  id: string;
  source_id?: string;
  role: string;
  table_id?: string;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
  span_auto?: boolean;
};

export type ValInput = { path: Pt[]; closed: boolean; cameras: ValCam[] };

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function duplicateIds(cameras: ValCam[]): Set<string> {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const c of cameras) (seen.has(c.id) ? dup : seen).add(c.id);
  return dup;
}

/** Points of one camera that sit further than TRACK_HIT_PX from the track, as `field` labels. */
export function offPathFields(c: ValCam, g: TrackGeometry): string[] {
  const pts: [string, Pt][] = [];
  (c.view_span_px ?? []).forEach((p, i) => pts.push([`view_span_px[${i}]`, p]));
  if (c.counting_point_px) pts.push(["counting_point_px", c.counting_point_px]);
  (c.pickup_zone_px ?? []).forEach((p, i) => pts.push([`pickup_zone_px[${i}]`, p]));
  return pts.filter(([, p]) => dist(g.snap(p).pt, p) > TRACK_HIT_PX).map(([f]) => f);
}

/** True when the counting point is set but lies outside the forward span arc s0 -> s1 (D-4). */
export function countingOutsideSpan(c: ValCam, g: TrackGeometry): boolean {
  if (c.view_span_px?.length !== 2 || !c.counting_point_px) return false;
  const s0 = g.nearestS(c.view_span_px[0]);
  const arcLen = g.forwardGap(s0, g.nearestS(c.view_span_px[1]));
  return g.forwardGap(s0, g.nearestS(c.counting_point_px)) > arcLen + 1e-6;
}

/** Everything wrong with one camera, in operator-facing words. Empty = ready to save. */
export function cameraProblems(c: ValCam, g: TrackGeometry): string[] {
  const out: string[] = [];
  if (c.view_span_px?.length !== 2) out.push("缺視野範圍");
  const off = offPathFields(c, g);
  if (off.length) out.push(`不在軌道上(${off.join(", ")})`);
  if (countingOutsideSpan(c, g)) out.push("計數點不在視野範圍內");
  if (c.role === "table" && !c.table_id?.trim()) out.push("缺桌號");
  return out;
}

/**
 * The blocking message for the save gate, or null when the map may be saved.
 * Order and wording are preserved from the original preSaveBlock() (WI-8).
 */
export function blockingMessage(input: ValInput): string | null {
  const { path, closed, cameras } = input;
  if (path.length < 3) return "軌道至少需要 3 個點才能存檔。";
  const dup = duplicateIds(cameras);
  if (dup.size) return `鏡頭 id 重複,請先改掉:${[...dup].join(", ")}`;
  const seenSources = new Set<string>();
  const duplicateSources = new Set<string>();
  for (const camera of cameras) {
    const source = camera.source_id?.trim() || camera.id;
    (seenSources.has(source) ? duplicateSources : seenSources).add(source);
  }
  if (duplicateSources.size)
    return `實體來源鏡頭重複配置:${[...duplicateSources].join(", ")}`;

  const g = new TrackGeometry(path, closed, 24, true);
  const noSpan = cameras.filter((c) => c.view_span_px?.length !== 2);
  if (noSpan.length)
    return `以下鏡頭尚未畫視野範圍 view_span_px(需軌道上 2 點):${noSpan.map((c) => c.id).join(", ")}`;

  const offPath: string[] = [];
  for (const c of cameras) for (const f of offPathFields(c, g)) offPath.push(`${c.id}.${f}`);
  if (offPath.length)
    return `這些點離軌道超過 ${TRACK_HIT_PX}px,請重新放到軌道上:\n${offPath.join("\n")}`;

  const cpOut = cameras.filter((c) => countingOutsideSpan(c, g)).map((c) => c.id);
  if (cpOut.length) return `這些鏡頭的計數點不在視野範圍弧段內:${cpOut.join(", ")}`;

  const noTable = cameras.filter((c) => c.role === "table" && !c.table_id?.trim());
  if (noTable.length)
    return `以下 table 鏡頭尚未填桌號 table_id:${noTable.map((c) => c.id).join(", ")}`;

  return null;
}

export type Step = { n: number; label: string; done: boolean; detail: string };

/**
 * WI-11: the four things an operator must do, with live state. Same judgments as
 * blockingMessage() — derived from the same helpers, so the checklist can never claim "ready"
 * while the save gate disagrees.
 */
export function steps(input: ValInput, hasImage: boolean): Step[] {
  const { path, closed, cameras } = input;
  const dup = duplicateIds(cameras);
  const g = new TrackGeometry(path, closed, 24, true);
  const perCam = cameras.map((c) => ({ id: c.id, problems: path.length >= 3 ? cameraProblems(c, g) : [] }));
  const bad = perCam.filter((p) => p.problems.length);
  const autos = cameras.filter((c) => c.span_auto).map((c) => c.id);

  return [
    {
      n: 1,
      label: "匯入底圖",
      done: hasImage,
      detail: hasImage ? "已載入" : "選一張平面圖(可略過,但比例會不準)",
    },
    {
      n: 2,
      label: "描軌道",
      done: path.length >= 3,
      detail:
        path.length >= 3
          ? `${path.length} 點${closed ? " · 封閉環" : " · 開放"}`
          : `還需 ${3 - path.length} 點 — 直線段多點幾下才不會鼓出去`,
    },
    {
      n: 3,
      label: "放鏡頭",
      done: cameras.length > 0 && dup.size === 0,
      detail: dup.size
        ? `id 重複:${[...dup].join(", ")}`
        : cameras.length
          ? `${cameras.length} 台`
          : "尚未放置",
    },
    {
      n: 4,
      label: "每台標視野/計數點/桌號",
      done: cameras.length > 0 && bad.length === 0,
      detail: !cameras.length
        ? "先放鏡頭"
        : bad.length
          ? bad.map((p) => `${p.id}:${p.problems.join("、")}`).join(" · ")
          : autos.length
            ? `全部齊備,但 ${autos.length} 台仍是自動預設範圍(${autos.join(", ")})`
            : "全部齊備",
    },
  ];
}
