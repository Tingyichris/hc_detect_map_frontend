import { getFresh } from "./rest";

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
  cameras: string[];
  order: SeatOrder | null;
}

export const seatStatus = () => getFresh<SeatStatus[]>("/table-seats/status");

export const seatLabel = (seat: Pick<SeatStatus, "code">) => `${seat.code} 號桌`;
