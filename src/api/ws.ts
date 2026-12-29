// Live plate feed from the fusion server. See docs/api-contract.md section 3.
export interface PlateMsg {
  type: "plates";
  ts: number;
  plates: Array<{
    gid: string; s: number; class: string; color: string; status: string;
    seen_by: string[]; confidence: number; dish?: string | null; dish_name?: string | null;
  }>;
  count_total: number;
  count_by_class: Record<string, number>;
  integrity: string;
}
export interface CameraStatusMsg {
  type: "camera_status";
  camera_id: string;
  state: string;
  reason: string;
  ts: number;
}
export interface PickupMsg {
  type: "pickup";
  table_id: string;
  class: string;
  gid: string;
  ts: number;
  confidence: number;
  dish?: string | null;
  dish_name?: string | null;
}
export interface BeltMsg {
  type: "belt";
  moving: boolean;
  loop_seconds_est: number;
  ts: number;
}
export type ServerMsg = PlateMsg | CameraStatusMsg | PickupMsg | BeltMsg;

export interface LiveConnection {
  disconnect: () => void;
  send: (message: Record<string, unknown>) => boolean;
}

const WS_URL = import.meta.env.VITE_WS_URL ?? "/ws";

export function connectLiveFeed(onMsg: (m: ServerMsg) => void): LiveConnection {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 1000;

  const open = () => {
    const url = WS_URL.startsWith("ws")
      ? WS_URL
      : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${WS_URL}`;
    ws = new WebSocket(url);
    ws.onmessage = (e) => {
      try {
        onMsg(JSON.parse(e.data) as ServerMsg);
      } catch {
        /* ignore malformed frame */
      }
    };
    ws.onopen = () => (retry = 1000);
    ws.onclose = () => {
      if (stopped) return;
      setTimeout(open, retry);
      retry = Math.min(retry * 2, 15000);
    };
    ws.onerror = () => ws?.close();
  };
  open();

  return {
    disconnect: () => {
      stopped = true;
      ws?.close();
    },
    send: (message) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(message));
      return true;
    },
  };
}
