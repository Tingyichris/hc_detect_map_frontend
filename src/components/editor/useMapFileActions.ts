// Whole-map actions from the action bar: export / import a map file and reset the drawing.
import type { TrackMapDoc } from "@/api/rest";
import type { EditorState } from "./editorState";
import type { EditorHistory } from "./useEditorHistory";
import type { useMapPersistence } from "./useMapPersistence";
import type { TrackOps } from "./useTrackOps";

type Persistence = ReturnType<typeof useMapPersistence>;

export function useMapFileActions(
  s: EditorState, history: EditorHistory, ops: TrackOps, io: Persistence,
  flash: (message: string) => void,
) {
  function exportMap() {
    if (s.tool.value === "draw" && s.path.value.length) return flash("請先完成描繪軌道再匯出。");
    const doc = io.fullDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${doc.map_name}.map.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    flash(`已匯出「${doc.map_name}」。`);
  }

  async function importMap(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    let doc: TrackMapDoc;
    try {
      doc = JSON.parse(await file.text());
      if (!doc?.track?.path_px && !doc?.tracks?.length) throw new Error("not a map");
    } catch {
      return flash("這個檔案不是匯出的地圖檔，無法讀取。");
    }
    if (!confirm(`讀取「${doc.map_name ?? file.name}」？目前未儲存的修改會被取代。`)) return;
    io.applyMap(doc);
    s.loadedVersion.value = s.selectedVersion.value = null; // not saved in the system yet
    history.clearHistory();
    ops.resetView();
    flash("已讀取地圖檔，確認無誤後按「儲存」才會存進系統。");
  }

  function resetMap() {
    if (!s.path.value.length && !s.cameras.value.length) return;
    if (!confirm("清空這條軌道的所有轉角與鏡頭？底圖會保留，可以用「復原」找回。")) return;
    history.pushHistory();
    s.path.value = [];
    s.cameras.value = [];
    s.selVertex.value = null;
    s.selCam.value = null;
    s.tool.value = "draw";
    flash("已清空軌道與鏡頭，請重新描繪軌道。");
  }

  return { exportMap, importMap, resetMap };
}
