// Catch errors nobody handled: tell the user once and record them in the server's system log.
import { ref, type App } from "vue";
import { authorization } from "@/api/session";
import { apiStatus, errorMessage } from "./apiError";

const BASE = import.meta.env.VITE_API_BASE ?? "/api";
const REPEAT_WINDOW_MS = 60_000;
const recent = new Map<string, number>();

export const errorNotice = ref<string | null>(null);

export function reportError(error: unknown, context: string) {
  // Failed API calls are already logged by the backend; only report the frontend's own errors.
  if (apiStatus(error) !== null || !authorization().Authorization) return;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const now = Date.now();
  if (now - (recent.get(message) ?? 0) < REPEAT_WINDOW_MS) return;
  recent.set(message, now);
  const detail = { context, stack: error instanceof Error ? error.stack?.slice(0, 2000) : undefined };
  void fetch(`${BASE}/logs/client`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", ...authorization() },
    body: JSON.stringify({ message: message.slice(0, 500), page: location.pathname, detail }),
  }).catch(() => undefined);
}

function handle(error: unknown, context: string) {
  reportError(error, context);
  errorNotice.value = errorMessage(error, "畫面發生錯誤，已自動記錄。若持續發生，請重新整理頁面。");
}

export function installErrorHandling(app: App) {
  app.config.errorHandler = (error, _instance, info) => handle(error, `vue: ${info}`);
  window.addEventListener("unhandledrejection", event => handle(event.reason, "unhandledrejection"));
  window.addEventListener("error", event => reportError(event.error ?? event.message, "window"));
}
