import { defineStore } from "pinia";
import { api } from "@/api/rest";

/** An open order as `/api/sessions?status=open` returns it: live plate count and bill. */
export type OpenOrder = { id: number; table_id: string; opened_at: string; total_plates: number; bill: number };

export const useSessionsStore = defineStore("sessions", {
  state: () => ({
    open: [] as OpenOrder[],
    classes: [] as Array<{ name: string; price: number; color: string }>,
  }),
  actions: {
    async refresh() {
      const [open, classes] = await Promise.all([api.sessions("open"), api.plateClasses()]);
      this.open = (open as unknown as OpenOrder[]).sort((a, b) =>
        a.table_id.length - b.table_id.length || a.table_id.localeCompare(b.table_id));
      this.classes = classes;
    },
    close(table_id: string) {
      return api.closeSession(table_id).then(() => this.refresh());
    },
    reopen(table_id: string) {
      return api.openSession(table_id).then(() => this.refresh());
    },
  },
});
