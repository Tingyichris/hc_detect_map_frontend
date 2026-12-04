import { getFresh } from "./rest";

export type LogCategory = "mqtt" | "fusion" | "pi" | "server" | "api" | "error" | "client";
export type LogLevel = "info" | "warn" | "error";
export interface LogEntry {
  id: number;
  ts: number;
  category: LogCategory;
  level: LogLevel;
  source: string;
  message: string;
  detail: Record<string, unknown> | null;
}
export interface LogQuery {
  category?: string;
  level?: string;
  q?: string;
  since?: number;
  until?: number;
  before_id?: number;
  limit?: number;
}

/** Read the server-side system log once; the page never polls it. */
export async function fetchLogs(query: LogQuery): Promise<{ items: LogEntry[]; next_before_id: number | null }> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return getFresh(`/logs?${params}`);
}
