import { createRouter, createWebHistory } from "vue-router";
import { authorization } from "./api/session";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: "/dashboard" },
    { path: "/login", component: () => import("./views/LoginView.vue") },
    { path: "/dashboard", component: () => import("./views/DashboardView.vue") },
    { path: "/orders", component: () => import("./views/OrderHistoryView.vue") },
    { path: "/tables/status", component: () => import("./views/TableStatusView.vue") },
    { path: "/staff", component: () => import("./views/StaffView.vue") },
    { path: "/plates", component: () => import("./views/PlateSettingsView.vue") },
    { path: "/tables", component: () => import("./views/TableSeatsView.vue") },
    { path: "/tables/detail", component: () => import("./views/TablesView.vue") },
    { path: "/editor", component: () => import("./views/MapEditorView.vue") },
    { path: "/review", component: () => import("./views/ReviewView.vue") },
    { path: "/camera-aoi", component: () => import("./views/CameraAoiView.vue") },
    { path: "/logs", component: () => import("./views/LogsView.vue") },
    { path: "/legend", component: () => import("./views/LegendView.vue") },
  ],
});

router.beforeEach(to => {
  if (to.path !== "/login" && !authorization().Authorization) {
    return { path: "/login", query: { redirect: to.fullPath } };
  }
});
