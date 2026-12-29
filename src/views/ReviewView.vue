<script setup lang="ts">
import { onMounted } from "vue";
import { dishLabel } from "@/lib/dish";
import { useReviewStore } from "@/stores/review";

const review = useReviewStore();
onMounted(() => review.refresh());

// A bare `prompt(...)` in a template resolves against the component instance, which has no
// such property — that TS2339 was failing `vue-tsc -b`, i.e. `npm run build` produced nothing
// at all. Same behaviour (only ask when the server sent no suggestion), via window.
function askTable(suggested: unknown): string {
  return String(suggested ?? window.prompt("table_id") ?? "");
}
</script>

<template>
  <div class="review">
    <section>
      <h3>覆核佇列(低信心 / 未歸桌的取盤)</h3>
      <table>
        <thead>
          <tr><th>gid</th><th>建議桌</th><th>class</th><th>菜名</th><th>method</th><th>信心</th><th>區段</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in review.queue" :key="String(r.id)">
            <td>{{ r.gid }}</td>
            <td>{{ r.suggested_table ?? "—" }}</td>
            <td>{{ r.class }}</td>
            <td>{{ dishLabel(r) || "—" }}</td>
            <td>{{ r.method }}</td>
            <td>{{ Number(r.confidence).toFixed(2) }}</td>
            <td>{{ (r.segment as string[])?.join(" → ") }}</td>
            <td>
              <button @click="review.assign(Number(r.id), askTable(r.suggested_table))">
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
.review { display: grid; gap: 18px; max-width: 1200px; margin: 0 auto; }
section {
  background: #fff;
  border: 1px solid #dfe8e5;
  border-radius: 14px;
  padding: 18px;
  box-shadow: 0 5px 18px rgba(32,63,55,.045);
}
h3 { margin: 0 0 14px; font-size: 16px; color: #39534c; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { color: #75827e; font-weight: 600; background: #f7faf9; }
th, td { text-align: left; padding: 10px 9px; border-bottom: 1px solid #e8eeec; }
ul { margin: 0; padding-left: 20px; } li { padding: 5px 0; }
.critical { color: #e06c75; }
.warn { color: #f6c453; }
button {
  margin-right: 6px;
  background: #eef7f4;
  color: #176653;
  border: 1px solid #d8e8e3;
  border-radius: 7px;
  padding: 5px 9px;
  cursor: pointer;
}
</style>
