import { createRouter, createWebHistory } from "vue-router";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: "/dashboard" },
    { path: "/dashboard", component: () => import("./views/DashboardView.vue") },
    { path: "/plates", component: () => import("./views/PlateSettingsView.vue") },
    { path: "/tables", component: () => import("./views/TablesView.vue") },
    { path: "/editor", component: () => import("./views/MapEditorView.vue") },
    { path: "/review", component: () => import("./views/ReviewView.vue") },
    { path: "/camera-aoi", component: () => import("./views/CameraAoiView.vue") },
  ],
});
