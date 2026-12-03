import type { LogCategory, LogLevel } from "@/api/logs";

export const CATEGORY_LABELS: Record<LogCategory, string> = {
  mqtt: "MQTT 盤子／鏡頭",
  fusion: "融合判斷",
  pi: "樹莓派",
  server: "伺服器回報",
  api: "操作",
  error: "後端錯誤",
  client: "前端錯誤",
};
export const LEVEL_LABELS: Record<LogLevel, string> = { info: "資訊", warn: "警告", error: "錯誤" };
export const RANGES = [
  ["900", "最近 15 分鐘"], ["3600", "最近 1 小時"], ["today", "今天"], ["604800", "最近 7 天"],
] as const;

export function rangeStart(range: string, now = new Date()): number {
  if (range === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start.getTime() / 1000;
  }
  return now.getTime() / 1000 - Number(range);
}
