// Shared display formatting for orders, tables and logs.
export const money = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 });

export const orderNo = (id: number) => `#${String(id).padStart(6, "0")}`;

/** The backend stores naive UTC datetimes; treat a value without a zone as UTC. */
export function parseServerTime(value?: string | null): Date | null {
  if (!value) return null;
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
}

export function dateTime(value?: string | null): string {
  return parseServerTime(value)?.toLocaleString("zh-TW", { hour12: false }) ?? "—";
}

export function clock(epochSeconds: number, withMs = false): string {
  const date = new Date(epochSeconds * 1000);
  const time = date.toLocaleTimeString("zh-TW", { hour12: false });
  return withMs ? `${time}.${String(date.getMilliseconds()).padStart(3, "0").slice(0, 1)}` : time;
}

export function minutesBetween(start?: string | null, end?: string | null): number | null {
  const from = parseServerTime(start);
  const to = parseServerTime(end);
  return from && to ? Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000)) : null;
}
