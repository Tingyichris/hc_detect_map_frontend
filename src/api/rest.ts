import { authorization, expireSession } from "./session";
import type { DishInfo } from "@/lib/dish";

export const API_BASE = import.meta.env.VITE_API_BASE ?? "/api";
export type PlateSetting = { name: string; price: number; color: string; label?: string | null };
export type TableSeat = { id: number; code: string };
export type Staff = { id: number; username: string; nickname: string; permission: number; freeze: boolean };
export type StaffChanges = Pick<Staff, "nickname" | "permission" | "freeze"> & { password?: string };

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API_BASE + path, {
    headers: { "Content-Type": "application/json", ...authorization() },
    ...init,
  });
  if (res.status === 401 && path !== "/auth/login") expireSession();
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

async function upload<T>(path: string, body: FormData): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method: "POST",
    headers: authorization(),
    body,
  });
  if (res.status === 401) expireSession();
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

/** GET that bypasses the HTTP cache, for data that must always be current. */
async function fetchFresh(path: string): Promise<Response> {
  const res = await fetch(API_BASE + path, {
    headers: authorization(),
    cache: "no-store",
  });
  if (res.status === 401) expireSession();
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res;
}

export async function getFresh<T>(path: string): Promise<T> {
  return (await fetchFresh(path)).json() as Promise<T>;
}

async function blob(path: string): Promise<Blob> {
  return (await fetchFresh(path)).blob();
}

export interface CameraInfo {
  id: string;
  source_id: string;
  pi_id: string | null;
  camera_id: string;
  snapshot_url: string | null;
  has_aoi: boolean;
  role: string;
  table_id: string | null;
  state: string;
  reported_state: string;
  last_reason: string;
  last_seen_at: string;
  last_seen_age_s: number;
  snapshot_updated_at: string | null;
}
export interface TrackMapDoc {
  version: number;
  store_id: string;
  map_id?: string;
  map_name?: string;
  tracks?: EditorTrackDoc[];
  floorplan: { image_id: string; width_px: number; height_px: number };
  track: {
    path_px: [number, number][];
    closed: boolean;
    approx_loop_seconds?: number;
    belt_speed_mm_s?: number;
  };
  cameras: Array<Record<string, unknown>>;
  _editor?: {
    author_path_px?: [number, number][];
    point_scale?: number;
  };
}
export interface MapSummary {
  version: number;
  active: boolean;
  author?: string | null;
  map_id?: string;
  map_name?: string;
}
export type EditorTrackDoc = Pick<TrackMapDoc, "track" | "cameras" | "_editor"> & {
  id: string;
  name: string;
};
export interface FloorplanUpload {
  id: string;
  url: string;
  filename: string;
  width_px: number;
  height_px: number;
}
export interface SessionPickup extends DishInfo {
  gid: string;
  class: string;
  ts: number;
  confidence: number;
  method: string;
  camera_id: string;
  review_status: string | null;
}
export interface TableSessionDetail {
  id: number;
  table_id: string;
  status: string;
  opened_at: string;
  closed_at: string | null;
  bill: number | null;
  integrity: string;
  pickups: SessionPickup[];
}
export type OrderSummary = Pick<TableSessionDetail, "id" | "table_id" | "status" | "opened_at" | "closed_at" | "bill">
  & { total_plates?: number };

export const api = {
  tableSeats: () => req<TableSeat[]>("/table-seats"),
  createTableSeat: (code: string) =>
    req<TableSeat>("/table-seats", { method: "POST", body: JSON.stringify({ code }) }),
  renameTableSeat: (id: number, code: string) =>
    req<TableSeat>(`/table-seats/${id}`, { method: "PATCH", body: JSON.stringify({ code }) }),
  deleteTableSeat: (id: number) => req(`/table-seats/${id}`, { method: "DELETE" }),
  login: (username: string, password: string) =>
    req<{ token: string }>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => req("/auth/logout", { method: "POST" }),
  me: () => req<Staff>("/auth/me"),
  staff: () => req<Staff[]>("/auth/users"),
  addStaff: (data: StaffChanges & { username: string }) =>
    req<Staff>("/auth/users", { method: "POST", body: JSON.stringify(data) }),
  updateStaff: (id: number, data: StaffChanges) =>
    req<Staff>(`/auth/users/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  currentMap: () => req<TrackMapDoc>("/maps/current"),
  floorplanFileUrl: (id: string) => `${API_BASE}/floorplans/${encodeURIComponent(id)}/file`,
  uploadFloorplan: (file: File, width: number, height: number) => {
    const body = new FormData();
    body.append("file", file);
    body.append("width_px", String(width));
    body.append("height_px", String(height));
    return upload<FloorplanUpload>("/floorplans", body);
  },
  listMaps: () => req<MapSummary[]>("/maps"),
  getMap: (v: number) => req<TrackMapDoc & { active?: boolean }>(`/maps/${v}`),
  saveMap: (doc: unknown) => req<{ version: number; active: boolean }>("/maps", { method: "POST", body: JSON.stringify(doc) }),
  deleteMap: (id: string) => req(`/maps/${encodeURIComponent(id)}`, { method: "DELETE" }),
  activateMap: (v: number) => req(`/maps/${v}/activate`, { method: "POST" }),
  cameras: () => req<CameraInfo[]>("/cameras"),
  cameraSnapshot: (sourceId: string) => blob(`/cameras/snapshot?source_id=${encodeURIComponent(sourceId)}&t=${Date.now()}`),
  requestCameraSnapshot: (sourceId: string) =>
    req<{ status: string; source_id: string; request_id: string }>(
      `/cameras/snapshot/request?source_id=${encodeURIComponent(sourceId)}`, { method: "POST" },
    ),
  cameraAoi: (sourceId: string) =>
    req<{ source_id: string; points: number[][] }>(`/cameras/aoi?source_id=${encodeURIComponent(sourceId)}`),
  saveCameraAoi: (sourceId: string, points: number[][]) =>
    req(`/cameras/aoi?source_id=${encodeURIComponent(sourceId)}`, {
    method: "PUT", body: JSON.stringify({ points }),
  }),
  plateClasses: () => req<PlateSetting[]>("/plate-classes"),
  savePlateClasses: (items: PlateSetting[]) =>
    req<{ count: number }>("/plate-classes", { method: "PUT", body: JSON.stringify(items) }),
  sessions: (status = "open") => req<Array<Record<string, unknown>>>(`/sessions?status=${status}`),
  session: (id: number) => req<TableSessionDetail>(`/sessions/${id}`),
  orderSummaries: (status: "open" | "closed") => req<OrderSummary[]>(`/sessions?status=${status}`),
  deleteOrder: (id: number) => req(`/sessions/${id}`, { method: "DELETE" }),
  openSession: (t: string) => req(`/sessions/${encodeURIComponent(t)}/open`, { method: "POST" }),
  closeSession: (t: string, expectedId?: number) =>
    req(`/sessions/${encodeURIComponent(t)}/close${expectedId === undefined ? "" : `?expected_id=${expectedId}`}`, { method: "POST" }),
  anomalies: (status = "open") => req<Array<Record<string, unknown>>>(`/anomalies?status=${status}`),
  reviewQueue: () => req<Array<Record<string, unknown>>>("/review"),
  assignReview: (id: number, table_id: string) =>
    req(`/review/${id}/assign`, { method: "POST", body: JSON.stringify({ table_id }) }),
  dismissReview: (id: number) => req(`/review/${id}/dismiss`, { method: "POST" }),
};
