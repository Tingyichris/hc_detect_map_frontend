const BASE = import.meta.env.VITE_API_BASE ?? "/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json", Authorization: "Bearer dev" },
    ...init,
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export interface CameraInfo {
  id: string;
  role: string;
  table_id: string | null;
  state: string;
  last_reason: string;
}
export interface TrackMapDoc {
  version: number;
  store_id: string;
  floorplan: { image_id: string; width_px: number; height_px: number };
  track: { path_px: [number, number][]; closed: boolean; approx_loop_seconds?: number };
  cameras: Array<Record<string, unknown>>;
}

export const api = {
  currentMap: () => req<TrackMapDoc>("/maps/current"),
  listMaps: () => req<Array<{ version: number; active: boolean }>>("/maps"),
  saveMap: (doc: unknown) => req<{ version: number }>("/maps", { method: "POST", body: JSON.stringify(doc) }),
  activateMap: (v: number) => req(`/maps/${v}/activate`, { method: "POST" }),
  cameras: () => req<CameraInfo[]>("/cameras"),
  plateClasses: () => req<Array<{ name: string; price: number; color: string }>>("/plate-classes"),
  sessions: (status = "open") => req<Array<Record<string, unknown>>>(`/sessions?status=${status}`),
  session: (id: number) => req<Record<string, unknown>>(`/sessions/${id}`),
  openSession: (t: string) => req(`/sessions/${t}/open`, { method: "POST" }),
  closeSession: (t: string) => req(`/sessions/${t}/close`, { method: "POST" }),
  anomalies: (status = "open") => req<Array<Record<string, unknown>>>(`/anomalies?status=${status}`),
  reviewQueue: () => req<Array<Record<string, unknown>>>("/review"),
  assignReview: (id: number, table_id: string) =>
    req(`/review/${id}/assign`, { method: "POST", body: JSON.stringify({ table_id }) }),
  dismissReview: (id: number) => req(`/review/${id}/dismiss`, { method: "POST" }),
  health: () => req<Record<string, unknown>>("/health"),
};
