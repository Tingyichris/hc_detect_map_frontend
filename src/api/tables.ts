import { authorization, expireSession } from "./session";

const BASE = import.meta.env.VITE_API_BASE ?? "/api";

export interface SeatOrder {
  id: number;
  opened_at: string;
  total_plates: number;
  bill: number;
}
/** A registered seat with its open order and the cameras bound to it in the active map. */
export interface SeatStatus {
  id: number;
  code: string;
  name: string;
  cameras: string[];
  order: SeatOrder | null;
}

export async function seatStatus(): Promise<SeatStatus[]> {
  const res = await fetch(`${BASE}/table-seats/status`, { headers: authorization(), cache: "no-store" });
  if (res.status === 401) expireSession();
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

export const seatLabel = (seat: Pick<SeatStatus, "code" | "name">) =>
  seat.name && seat.name !== seat.code ? `${seat.name}（${seat.code}）` : `${seat.code} 號桌`;
