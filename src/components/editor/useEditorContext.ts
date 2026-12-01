// Builds the whole map editor once and shares it with the editor's panels via provide/inject,
// so each panel reads the state it needs instead of the page passing dozens of props.
import { inject, provide, ref, type InjectionKey } from "vue";
import { api, type TableSeat } from "@/api/rest";
import { createEditorState } from "./editorState";
import { useEditorEdits } from "./useEditorEdits";
import { useEditorHistory } from "./useEditorHistory";
import { useEditorPointer } from "./useEditorPointer";
import { useMapFileActions } from "./useMapFileActions";
import { useMapPersistence } from "./useMapPersistence";
import { useTableNumbering } from "./useTableNumbering";
import { useTrackOps } from "./useTrackOps";

function createEditorContext() {
  const state = createEditorState();
  const history = useEditorHistory(state);
  const ops = useTrackOps(state);
  const pointer = useEditorPointer(state, ops, history);
  const edits = useEditorEdits(state, ops, history, pointer.finishDraw);
  const io = useMapPersistence(state, ops, history);

  // One-line feedback for one-click actions, shown in the status bar.
  const notice = ref("");
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function flash(message: string) {
    notice.value = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice.value = ""), 6000);
  }

  const tableSeats = ref<TableSeat[]>([]);
  const seatsUnavailable = ref(false);
  let cameraSourcesLoaded = false;
  /** Seats and physical camera sources for the property panel; called when the editor opens. */
  function loadReferenceData() {
    seatsUnavailable.value = false;
    api.tableSeats().then((rows) => {
      tableSeats.value = rows;
      for (const camera of state.cameras.value) {
        if (camera.role !== "table" || camera.t_id !== undefined) continue;
        camera.t_id = rows.find((seat) => seat.code === camera.table_id)?.id;
      }
    }).catch(() => (seatsUnavailable.value = true));
    if (cameraSourcesLoaded) return;
    api.cameras().then((rows) => {
      state.cameraSources.value = rows;
      cameraSourcesLoaded = true;
    }).catch(() => undefined);
  }

  const tables = useTableNumbering(state, history, edits, tableSeats, flash);
  const files = useMapFileActions(state, history, ops, io, flash);
  return {
    state, history, ops, pointer, edits, io, tables, files, notice, flash,
    tableSeats, seatsUnavailable, loadReferenceData,
  };
}

export type EditorContext = ReturnType<typeof createEditorContext>;
const EDITOR: InjectionKey<EditorContext> = Symbol("map-editor");

export function provideEditor(): EditorContext {
  const context = createEditorContext();
  provide(EDITOR, context);
  return context;
}

export function useEditor(): EditorContext {
  const context = inject(EDITOR);
  if (!context) throw new Error("useEditor() must be used inside the map editor");
  return context;
}
