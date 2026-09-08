import { defineStore } from "pinia";
import { api } from "@/api/rest";

export const useSessionsStore = defineStore("sessions", {
  state: () => ({
    open: [] as Array<Record<string, unknown>>,
    classes: [] as Array<{ name: string; price: number; color: string }>,
  }),
  actions: {
    async refresh() {
      [this.open, this.classes] = await Promise.all([api.sessions("open"), api.plateClasses()]);
    },
    close(table_id: string) {
      return api.closeSession(table_id).then(() => this.refresh());
    },
    reopen(table_id: string) {
      return api.openSession(table_id).then(() => this.refresh());
    },
  },
});
