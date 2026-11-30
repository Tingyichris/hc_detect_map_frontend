// Floor-plan upload, map load / save / activate, and the step-by-step save guide.
import { computed } from "vue";
import { api, type EditorTrackDoc, type TrackMapDoc } from "@/api/rest";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import { onlySelfCovered } from "@/lib/coverage";
import { buildMapDoc } from "@/lib/mapDoc";
import { blockingMessage, steps as buildSteps } from "@/lib/validate";
import { simplifyPathForEditing } from "@/lib/trackShape";
import type { EditorState } from "./editorState";
import type { EditorHistory } from "./useEditorHistory";
import type { TrackOps } from "./useTrackOps";
import { useMapLibrary } from "./useMapLibrary";

// WI-9: rest.ts throws `new Error(\`${status} ${body}\`)`; a network failure throws TypeError
// with no status. Surface something specific either way — never a bare "失敗".
export function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return /failed to fetch|networkerror|load failed/i.test(m)
    ? `無法連線到後端 (${m})。請確認 backend 已啟動。`
    : m || "未知錯誤";
}

function imageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("cannot read image dimensions"));
    img.src = url;
  });
}

const pair = (v: unknown): Pt[] | undefined =>
  Array.isArray(v) && v.length === 2 ? v.map((p) => [p[0], p[1]] as Pt) : undefined;
const one = (v: unknown): Pt | undefined =>
  Array.isArray(v) && v.length === 2 && typeof v[0] === "number" ? [v[0], v[1]] : undefined;

export function useMapPersistence(s: EditorState, ops: TrackOps, history: EditorHistory) {
  const library = useMapLibrary();
  const {
    imageUrl, floorplanId, maps, selectedVersion, loadedVersion, path, renderPath, closed, tool,
    floorplanWidth, floorplanHeight, beltSpeedMmS, pointScale, cameras, guideStep, selCam,
    coverageModel, coverageStats, pct,
  } = s;
  let appliedFloorplanWidth = 1920;
  let appliedFloorplanHeight = 1080;

  async function onFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const localUrl = URL.createObjectURL(f);
    imageUrl.value = localUrl;
    try {
      const dims = await imageDimensions(localUrl);
      floorplanWidth.value = dims.width;
      floorplanHeight.value = dims.height;
      resizeFloorplan();
      const fp = await api.uploadFloorplan(f, dims.width, dims.height);
      floorplanId.value = fp.id;
      imageUrl.value = api.floorplanFileUrl(fp.id);
      ops.resetView();
    } catch (err) {
      alert(`底圖上傳失敗，請確認 backend 是否正常。\n\n錯誤:${errText(err)}`);
    }
  }

  function resizeFloorplan() {
    const nextWidth = Math.max(1, Math.round(Number(floorplanWidth.value) || appliedFloorplanWidth));
    const nextHeight = Math.max(1, Math.round(Number(floorplanHeight.value) || appliedFloorplanHeight));
    floorplanWidth.value = nextWidth;
    floorplanHeight.value = nextHeight;
    if (nextWidth === appliedFloorplanWidth && nextHeight === appliedFloorplanHeight) return;

    const sx = nextWidth / appliedFloorplanWidth;
    const sy = nextHeight / appliedFloorplanHeight;
    pointScale.value *= Math.sqrt(sx * sy);
    const scalePoint = (point: Pt): Pt => [point[0] * sx, point[1] * sy];
    path.value = path.value.map(scalePoint);
    cameras.value = cameras.value.map((camera) => ({
      ...camera,
      marker_px: scalePoint(camera.marker_px),
      view_span_px: camera.view_span_px?.map(scalePoint),
      counting_point_px: camera.counting_point_px ? scalePoint(camera.counting_point_px) : undefined,
      pickup_zone_px: camera.pickup_zone_px?.map(scalePoint),
      turn_point_px: camera.turn_point_px ? scalePoint(camera.turn_point_px) : undefined,
    }));
    appliedFloorplanWidth = nextWidth;
    appliedFloorplanHeight = nextHeight;
    ops.resetView();
  }

  async function loadCurrent() {
    try {
      await refreshMaps();
      applyMap(await api.currentMap());
      tool.value = "edit";
      history.clearHistory();
    } catch {
      // no map yet — start blank in draw mode
    }
  }

  function remapToEditorPath(savedPath: Pt[], loadedClosed: boolean) {
    const oldG = new TrackGeometry(savedPath, loadedClosed);
    const newG = new TrackGeometry(renderPath.value, loadedClosed, 24, true);
    const move = (p: Pt) => newG.pointAt(oldG.nearestS(p));
    for (const cam of cameras.value) {
      if (cam.view_span_px) cam.view_span_px = cam.view_span_px.map(move);
      if (cam.counting_point_px) cam.counting_point_px = move(cam.counting_point_px);
      if (cam.pickup_zone_px) cam.pickup_zone_px = cam.pickup_zone_px.map(move);
      if (cam.turn_point_px) cam.turn_point_px = move(cam.turn_point_px);
    }
  }

  function applyMap(m: TrackMapDoc) {
    applyTrack(library.load(m), m.floorplan);
    loadedVersion.value = m.version ?? null;
    selectedVersion.value = loadedVersion.value;
  }

  function applyTrack(m: EditorTrackDoc, floorplan?: TrackMapDoc["floorplan"]) {
    const savedPath = m.track.path_px.map((p) => [p[0], p[1]] as Pt);
    const loadedClosed = m.track.closed ?? true;
    const editorPath = Array.isArray(m._editor?.author_path_px)
      ? m._editor.author_path_px.map((p) => [p[0], p[1]] as Pt)
      : null;
    closed.value = loadedClosed;
    if (floorplan) {
      floorplanWidth.value = floorplan.width_px || 1920;
      floorplanHeight.value = floorplan.height_px || 1080;
      appliedFloorplanWidth = floorplanWidth.value;
      appliedFloorplanHeight = floorplanHeight.value;
      floorplanId.value = floorplan.image_id || "fp_dev";
      imageUrl.value = api.floorplanFileUrl(floorplanId.value);
    }
    pointScale.value = m._editor?.point_scale ?? 1;
    beltSpeedMmS.value =
      typeof m.track.belt_speed_mm_s === "number" && m.track.belt_speed_mm_s > 0
        ? m.track.belt_speed_mm_s
        : undefined;
    path.value = editorPath?.length ? editorPath : simplifyPathForEditing(savedPath, loadedClosed);
    cameras.value = (m.cameras ?? []).map((c, i) => {
      const rec = c as Record<string, unknown>;
      return {
        id: String(rec.id ?? `cam-${i + 1}`),
        source_id: typeof rec.source_id === "string" ? rec.source_id : undefined,
        role: String(rec.role ?? "table"),
        table_id: typeof rec.table_id === "string" ? rec.table_id : undefined,
        marker_px: (rec.marker_px as Pt) ?? (rec.counting_point_px as Pt) ?? [0, 0],
        view_span_px: pair(rec.view_span_px),
        counting_point_px: one(rec.counting_point_px),
        pickup_zone_px: pair(rec.pickup_zone_px),
        turn_point_px: one(rec.turn_point_px),
      };
    });
    if (!editorPath?.length && savedPath.length >= 2 && renderPath.value.length >= 2) {
      remapToEditorPath(savedPath, loadedClosed);
    }
    ops.syncSpansBetweenCameras();
    selCam.value = null;
    tool.value = savedPath.length ? "edit" : "draw";
    guideStep.value = imageUrl.value ? 2 : 1;
    history.clearHistory();
  }

  function currentDocument() {
    return buildMapDoc({
      storeId: "store-001",
      imageId: floorplanId.value,
      width: floorplanWidth.value,
      height: floorplanHeight.value,
      path: renderPath.value,
      closed: closed.value,
      speedMmPerSecond: beltSpeedMmS.value,
      cameras: cameras.value,
      editor: { authorPath: path.value, pointScale: pointScale.value },
    });
  }

  function rememberTrack() {
    const { track, cameras, _editor } = currentDocument();
    library.updateTrack({ track, cameras, _editor } as EditorTrackDoc);
  }

  function newMap() {
    if ((path.value.length || loadedVersion.value) && !confirm("開啟新地圖？目前未儲存的修改會捨棄。")) return;
    applyTrack(library.createMap(), { image_id: "fp_dev", width_px: 1920, height_px: 1080 });
    imageUrl.value = "";
    loadedVersion.value = selectedVersion.value = null;
    ops.resetView();
  }

  function addTrack() {
    rememberTrack();
    applyTrack(library.addTrack());
  }

  function selectTrack(id: string) {
    if (id === library.trackId.value) return;
    const target = library.tracks.value.find((track) => track.id === id);
    if (!target) return;
    rememberTrack();
    library.trackId.value = id;
    applyTrack(target);
  }

  function removeTrack() {
    if (library.tracks.value.length < 2 || !confirm("刪除此軌道及其鏡頭設定？")) return;
    library.tracks.value = library.tracks.value.filter((track) => track.id !== library.trackId.value);
    const first = library.tracks.value[0];
    library.trackId.value = first.id;
    applyTrack(first);
  }

  async function refreshMaps() {
    try {
      maps.value = await api.listMaps();
    } catch {
      maps.value = [];
    }
  }
  async function loadSelectedMap() {
    if (!selectedVersion.value) return;
    try {
      applyMap(await api.getMap(selectedVersion.value));
      tool.value = "edit";
      history.clearHistory();
    } catch (e) {
      alert(`載入地圖版本失敗。\n\n錯誤:${errText(e)}`);
    }
  }
  async function activateLoadedMap() {
    if (!loadedVersion.value) return;
    try {
      await api.activateMap(loadedVersion.value);
      await refreshMaps();
    } catch (e) {
      alert(`啟用 v${loadedVersion.value} 失敗。\n\n錯誤:${errText(e)}`);
    }
  }

  // map-schema.md "Editor validation". The rules themselves live in lib/validate.ts so the
  // WI-11 checklist below judges from the same source — a checklist that disagreed with the
  // save gate would be worse than none.
  const valInput = computed(() => ({ path: renderPath.value, closed: closed.value, cameras: cameras.value }));
  // WI-11: the steps, always visible, instead of only telling the operator at save time.
  const steps = computed(() => buildSteps(valInput.value, !!imageUrl.value));
  const blocking = computed(() => blockingMessage(valInput.value));
  const guideSteps = computed(() => [
    { n: 1, label: "準備底圖", done: steps.value[0].done, disabled: false },
    { n: 2, label: "描繪軌道", done: steps.value[1].done, disabled: false },
    { n: 3, label: "放置鏡頭", done: steps.value[2].done, disabled: !steps.value[1].done },
    { n: 4, label: "設定鏡頭", done: steps.value[3].done, disabled: !steps.value[2].done },
    { n: 5, label: "檢查並儲存", done: !blocking.value, disabled: !steps.value[3].done },
  ]);
  const currentStepReady = computed(() => {
    if (guideStep.value === 1) return true;
    if (guideStep.value === 2) return steps.value[1].done;
    if (guideStep.value === 3) return steps.value[2].done;
    if (guideStep.value === 4) return steps.value[3].done;
    return !blocking.value;
  });
  function goGuideStep(n: number) {
    const target = guideSteps.value[n - 1];
    if (!target || target.disabled) return;
    guideStep.value = n;
    if (n === 2) tool.value = path.value.length >= 3 ? "edit" : "draw";
    if (n >= 3 && n <= 4) {
      tool.value = "camera";
      if (n === 4 && !selCam.value && cameras.value.length) selCam.value = cameras.value[0].id;
    }
  }

  // Returns false when the operator cancels one of the pre-save warnings.
  function confirmWarnings(): boolean {
    // WI-12: an auto-seeded span is a guess, not a measurement. Make the operator look at every
    // one before it becomes calibration data — a wrong span skews that camera's pos_norm and can
    // attribute plates to the wrong table.
    const unconfirmed = cameras.value.filter((c) => c.span_auto);
    if (unconfirmed.length) {
      const who = unconfirmed.map((c) => c.id).join(", ");
      const message =
        `這些鏡頭的視野範圍是編輯器自動預設的,還沒有人確認過:\n${who}\n\n` +
        `自動值只是猜測 — 相機實際看多遠只有裝機的人知道。` +
        `範圍標錯會讓盤子算到隔壁桌。\n\n仍要以預設值儲存嗎?`;
      if (!confirm(message)) return false;
    }
    if (coverageStats.value.total && coverageStats.value.red > 0) {
      const red = pct(coverageStats.value.red);
      if (!confirm(`軌道有 ${red}% 沒有任何鏡頭覆蓋(紅色段),仍要儲存嗎?`)) return false;
    }
    const cm = coverageModel.value;
    if (cm) {
      const selfOnly = cameras.value.filter((c) => c.role === "table" && onlySelfCovered(cm.g, cm.arcs, c));
      if (selfOnly.length) {
        const who = selfOnly.map((c) => c.table_id || c.id).join(", ");
        if (!confirm(`這些 table 鏡頭的取貨區只有自己覆蓋(建議與上/下游相機重疊):${who}。仍要儲存嗎?`)) {
          return false;
        }
      }
    }
    return true;
  }

  async function save() {
    if (tool.value === "draw") {
      alert("請先生成線段。");
      return;
    }
    ops.syncSpansBetweenCameras();
    const extraTrack = library.tracks.value[0]?.id !== library.trackId.value;
    const drawingOnly = extraTrack && !closed.value && path.value.length === 2 && !cameras.value.length;
    const block = drawingOnly ? null : blockingMessage(valInput.value);
    if (block) {
      alert(block);
      return;
    }
    if (!confirmWarnings()) return;
    rememberTrack();
    const tracks = library.tracks.value;
    if (tracks.some(({ track }) => track.path_px.length < (track.closed ? 3 : 2))) {
      alert("有軌道尚未畫完，請完成或刪除後再儲存。");
      return;
    }
    const primary = tracks[0];
    if (primary.track.path_px.length < 3) {
      alert("主軌道至少需要 3 個點。");
      return;
    }
    const doc = {
      ...currentDocument(), track: primary.track, cameras: primary.cameras, _editor: primary._editor,
      map_id: library.mapId.value,
      map_name: library.mapName.value.trim() || "未命名地圖",
      tracks,
    };
    // WI-9 (D-5): a failed POST used to reject silently — the operator saw nothing and could
    // not tell "saved" from "backend is down". Never leave the editor state changed on failure.
    let version: number;
    let active: boolean;
    try {
      ({ version, active } = await api.saveMap(doc));
      loadedVersion.value = version;
      selectedVersion.value = version;
      await refreshMaps();
    } catch (e) {
      alert(`儲存失敗,地圖沒有存進後端。你畫的內容仍在編輯器中,請修正後再試。\n\n原因:${errText(e)}`);
      return;
    }
    if (active) {
      alert(tracks.length > 1 ? "已儲存所有軌道。即時追蹤仍使用主軌道。" : "已儲存。");
      return;
    }
    if (tracks.length > 1) {
      alert(`已儲存多軌地圖 v${version}。目前僅能啟用單軌地圖做即時追蹤。`);
      return;
    }
    if (!confirm(`已存為 v${version}。要立即啟用嗎?(會通知 fusion server 重載)`)) return;
    try {
      await api.activateMap(version);
      await refreshMaps();
    } catch (e) {
      alert(
        `v${version} 已儲存,但「啟用」失敗 — fusion server 仍在使用舊地圖。\n` +
          `可稍後重新啟用該版本。\n\n原因:${errText(e)}`,
      );
    }
  }

  return {
    onFile, resizeFloorplan, loadCurrent, refreshMaps, loadSelectedMap, activateLoadedMap, save, steps, blocking,
    guideSteps, currentStepReady, goGuideStep, library, newMap, addTrack, selectTrack, removeTrack,
  };
}
