import { defineStore } from "pinia";
import { api } from "@/api/rest";

export const useReviewStore = defineStore("review", {
  state: () => ({
    queue: [] as Array<Record<string, unknown>>,
    anomalies: [] as Array<Record<string, unknown>>,
  }),
  actions: {
    async refresh() {
      [this.queue, this.anomalies] = await Promise.all([api.reviewQueue(), api.anomalies("open")]);
    },
    assign(id: number, table_id: string) {
      return api.assignReview(id, table_id).then(() => this.refresh());
    },
    dismiss(id: number) {
      return api.dismissReview(id).then(() => this.refresh());
    },
  },
});
