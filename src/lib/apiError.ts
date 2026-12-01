// API errors are thrown as Error("<status> <body>") by api/rest.ts; turn them into staff wording.
export function apiStatus(error: unknown): number | null {
  const match = error instanceof Error ? /^(\d{3}) /.exec(error.message) : null;
  return match ? Number(match[1]) : null;
}

function detailOf(error: Error): string {
  try {
    const body = JSON.parse(error.message.slice(4)) as { detail?: unknown };
    return typeof body.detail === "string" ? body.detail : "";
  } catch {
    return "";
  }
}

export function errorMessage(error: unknown, fallback = "操作失敗，請稍後再試。"): string {
  if (!(error instanceof Error)) return fallback;
  const status = apiStatus(error);
  if (status === null) {
    return error instanceof TypeError ? "無法連線到伺服器，請確認網路後再試。" : fallback;
  }
  const detail = detailOf(error);
  if (status === 401) return "登入已過期，請重新登入。";
  if (status === 403) return detail || "需要管理員權限。";
  if (status >= 500) return detail || "伺服器發生錯誤，請稍後再試。";
  return detail || fallback;
}
