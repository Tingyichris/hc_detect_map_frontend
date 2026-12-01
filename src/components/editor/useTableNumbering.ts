// One-click table numbers: bind registered seats to table cameras in track order, or clear them.
import type { Ref } from "vue";
import type { TableSeat } from "@/api/rest";
import type { EditorState } from "./editorState";
import type { EditorHistory } from "./useEditorHistory";
import type { useEditorEdits } from "./useEditorEdits";

type Edits = ReturnType<typeof useEditorEdits>;

export function useTableNumbering(
  s: EditorState, history: EditorHistory, edits: Edits, seats: Ref<TableSeat[]>,
  flash: (message: string) => void,
) {
  /** Table cameras ordered along the track from its start point. */
  function tableCamerasInOrder() {
    const geometry = s.coverageModel.value?.g;
    const tableCameras = s.cameras.value.filter((camera) => camera.role === "table");
    if (!geometry) return tableCameras;
    return tableCameras
      .map((camera) => ({ camera, at: geometry.nearestS(camera.marker_px) }))
      .sort((a, b) => a.at - b.at)
      .map((item) => item.camera);
  }

  function autoNumber() {
    const ordered = tableCamerasInOrder();
    if (!ordered.length) return flash("沒有桌邊鏡頭可以編號，請先放置鏡頭。");
    if (!seats.value.length) return flash("還沒有登記桌位，請先到「桌位資料」新增。");
    if (ordered.some((camera) => camera.table_id)
      && !confirm("部分鏡頭已有桌號，要依軌道順序全部重新編號嗎？")) return;
    history.pushHistory();
    ordered.forEach((camera, index) => {
      const seat = seats.value[index];
      camera.table_id = seat?.code;
      camera.t_id = seat?.id;
    });
    const missing = ordered.length - seats.value.length;
    flash(missing > 0
      ? `已依軌道順序編號；還有 ${missing} 台鏡頭沒有對應的桌位，請到「桌位資料」新增。`
      : `已依軌道順序為 ${ordered.length} 台鏡頭編上桌號。`);
  }

  function clearNumbers() {
    const bound = s.cameras.value.filter((camera) => camera.table_id);
    if (!bound.length) return flash("目前沒有鏡頭綁定桌號。");
    if (!confirm(`清除 ${bound.length} 台鏡頭的桌號？`)) return;
    history.pushHistory();
    for (const camera of bound) {
      camera.table_id = undefined;
      camera.t_id = undefined;
    }
    flash(`已清除 ${bound.length} 台鏡頭的桌號。`);
  }

  function bindTable(code: string) {
    const camera = s.selCamObj.value;
    if (camera) edits.setTableId(camera, code, seats.value.find((seat) => seat.code === code)?.id);
  }

  return { autoNumber, clearNumbers, bindTable };
}
