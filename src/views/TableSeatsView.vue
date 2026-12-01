<script setup lang="ts">
import { seatLabel } from "@/api/tables";
import { useSeatRegistry } from "@/components/seats/useSeatRegistry";
import { orderNo } from "@/lib/format";

const {
  rows, canEdit, busy, notice, adding, newCode, editingId, editCode, counts,
  startAdding, create, startEditing, rename, remove,
} = useSeatRegistry();
</script>

<template>
  <section class="page-frame seats">
    <header class="page-head">
      <div>
        <h1>桌位資料</h1>
        <p>桌號是鏡頭綁定與訂單共用的編號。修改桌號時，地圖上的鏡頭與歷史訂單會一起改成新桌號。</p>
      </div>
      <button v-if="canEdit && !adding" class="page-action" :disabled="busy" @click="startAdding">
        <span aria-hidden="true">＋</span> 新增桌位
      </button>
    </header>
    <div class="summary">
      <span>共 <strong>{{ rows.length }}</strong> 桌</span>
      <span>營業中 <strong>{{ counts.open }}</strong></span>
      <span :class="{ warn: counts.unbound }">未綁鏡頭 <strong>{{ counts.unbound }}</strong></span>
    </div>
    <p v-if="notice" class="notice" :class="{ ok: notice.ok }" role="status">{{ notice.text }}</p>
    <div class="list">
      <table>
        <thead><tr><th>桌號</th><th>綁定鏡頭</th><th>目前狀態</th><th v-if="canEdit" class="actions">操作</th></tr></thead>
        <tbody>
          <tr v-if="adding" class="editing">
            <td colspan="3">
              <form class="inline" @submit.prevent="create" @keydown.esc="adding = false">
                <input v-model.trim="newCode" maxlength="32" placeholder="輸入桌號，例如 13" aria-label="新桌號" required />
                <span class="hint">新桌位建立後，到地圖編輯幫它綁定鏡頭。</span>
              </form>
            </td>
            <td class="actions">
              <button class="primary" :disabled="busy || !newCode" @click="create">新增</button>
              <button :disabled="busy" @click="adding = false">取消</button>
            </td>
          </tr>
          <tr v-for="seat in rows" :key="seat.id" :class="{ editing: editingId === seat.id }">
            <td>
              <form v-if="editingId === seat.id" class="inline" @submit.prevent="rename(seat)" @keydown.esc="editingId = null">
                <input v-model.trim="editCode" maxlength="32" aria-label="桌號" required />
              </form>
              <strong v-else class="code">{{ seatLabel(seat) }}</strong>
            </td>
            <td>
              <span v-for="camera in seat.cameras" :key="camera" class="chip">{{ camera }}</span>
              <span v-if="!seat.cameras.length" class="chip warn">尚未綁定</span>
            </td>
            <td>
              <span class="state" :class="{ open: seat.order }">{{ seat.order ? "營業中" : "空桌" }}</span>
              <small v-if="seat.order">{{ orderNo(seat.order.id) }}</small>
            </td>
            <td v-if="canEdit" class="actions">
              <template v-if="editingId === seat.id">
                <button class="primary" :disabled="busy" @click="rename(seat)">儲存</button>
                <button :disabled="busy" @click="editingId = null">取消</button>
              </template>
              <template v-else>
                <button class="ghost" :disabled="busy" @click="startEditing(seat)">編輯</button>
                <button class="ghost danger" :disabled="busy" @click="remove(seat)">刪除</button>
              </template>
            </td>
          </tr>
          <tr v-if="!rows.length && !adding"><td :colspan="canEdit ? 4 : 3" class="empty">尚無桌位資料。</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped src="./TableSeatsView.css"></style>
