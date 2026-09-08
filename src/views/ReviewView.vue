<script setup lang="ts">
import { onMounted } from "vue";
import { useReviewStore } from "@/stores/review";

const review = useReviewStore();
onMounted(() => review.refresh());
</script>

<template>
  <div class="review">
    <section>
      <h3>覆核佇列(低信心 / 未歸桌的取盤)</h3>
      <table>
        <thead>
          <tr><th>gid</th><th>建議桌</th><th>class</th><th>method</th><th>信心</th><th>區段</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in review.queue" :key="String(r.id)">
            <td>{{ r.gid }}</td>
            <td>{{ r.suggested_table ?? "—" }}</td>
            <td>{{ r.class }}</td>
            <td>{{ r.method }}</td>
            <td>{{ Number(r.confidence).toFixed(2) }}</td>
            <td>{{ (r.segment as string[])?.join(" → ") }}</td>
            <td>
              <button @click="review.assign(Number(r.id), String(r.suggested_table ?? prompt('table_id')))">
                指派
              </button>
              <button @click="review.dismiss(Number(r.id))">忽略</button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section>
      <h3>未處理異常</h3>
      <ul>
        <li v-for="a in review.anomalies" :key="String(a.id)">
          <strong :class="String(a.severity)">{{ a.kind }}</strong>
          {{ a.camera_id ?? "" }} — {{ a.detail }}
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
h3 { font-size: 14px; color: #9aa4b2; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #20242e; }
.critical { color: #e06c75; }
.warn { color: #f6c453; }
button { margin-right: 6px; background: #2b3040; color: #e7e9ee; border: 1px solid #3a4152; border-radius: 5px; padding: 2px 8px; cursor: pointer; }
</style>
