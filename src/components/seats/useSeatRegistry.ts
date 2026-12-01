import { computed, nextTick, onMounted, ref } from "vue";
import { api } from "@/api/rest";
import { seatLabel, seatStatus, type SeatStatus } from "@/api/tables";
import { errorMessage } from "@/lib/apiError";

/** Seat registry page state: list, add, rename and delete, one action at a time. */
export function useSeatRegistry() {
  const rows = ref<SeatStatus[]>([]);
  const canEdit = ref(false);
  const busy = ref(false);
  const notice = ref<{ text: string; ok: boolean } | null>(null);
  const adding = ref(false);
  const newCode = ref("");
  const editingId = ref<number | null>(null);
  const editCode = ref("");
  const counts = computed(() => ({
    open: rows.value.filter(seat => seat.order).length,
    unbound: rows.value.filter(seat => !seat.cameras.length).length,
  }));

  onMounted(async () => {
    try {
      const [items, user] = await Promise.all([seatStatus(), api.me()]);
      rows.value = items;
      canEdit.value = user.permission === 1;
    } catch (error) { notice.value = { text: errorMessage(error, "無法載入桌位資料"), ok: false }; }
  });

  async function run(action: () => Promise<unknown>, done: string, fallback: string) {
    if (busy.value) return false;
    busy.value = true;
    notice.value = null;
    try {
      await action();
      rows.value = await seatStatus();
      notice.value = { text: done, ok: true };
      return true;
    } catch (error) {
      notice.value = { text: errorMessage(error, fallback), ok: false };
      return false;
    } finally { busy.value = false; }
  }

  const focusEditingRow = () => nextTick(() => document.querySelector<HTMLInputElement>("tr.editing input")?.focus());
  function startAdding() {
    adding.value = true;
    editingId.value = null;
    focusEditingRow();
  }
  async function create() {
    const code = newCode.value;
    if (!code) return;
    if (await run(() => api.createTableSeat(code), `已新增 ${code} 號桌`, "新增失敗，請確認桌號")) {
      newCode.value = "";
      adding.value = false;
    }
  }
  function startEditing(seat: SeatStatus) {
    adding.value = false;
    editingId.value = seat.id;
    editCode.value = seat.code;
    focusEditingRow();
  }
  async function rename(seat: SeatStatus) {
    const code = editCode.value;
    if (!code || code === seat.code) { editingId.value = null; return; }
    const done = `已將 ${seat.code} 號桌改為 ${code} 號桌，鏡頭綁定與歷史訂單已一併更新`;
    if (await run(() => api.renameTableSeat(seat.id, code), done, "修改失敗，請確認桌號")) editingId.value = null;
  }
  async function remove(seat: SeatStatus) {
    if (!confirm(`刪除 ${seatLabel(seat)}？歷史訂單會保留，但之後無法再用這個桌號開桌。`)) return;
    await run(() => api.deleteTableSeat(seat.id), `已刪除 ${seatLabel(seat)}`, "刪除失敗");
  }

  return {
    rows, canEdit, busy, notice, adding, newCode, editingId, editCode, counts,
    startAdding, create, startEditing, rename, remove,
  };
}
