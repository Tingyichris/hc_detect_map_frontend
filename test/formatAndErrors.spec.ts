import { describe, expect, it } from "vitest";
import { apiStatus, errorMessage } from "../src/lib/apiError";
import { minutesBetween, orderNo, parseServerTime } from "../src/lib/format";
import { rangeStart } from "../src/components/logs/logLabels";

describe("API error wording", () => {
  it("shows the backend's own detail when it gives one", () => {
    const error = new Error('404 {"detail":"找不到這個桌位，請先在桌位資料新增"}');
    expect(apiStatus(error)).toBe(404);
    expect(errorMessage(error)).toBe("找不到這個桌位，請先在桌位資料新增");
  });

  it("explains permission, expiry, crashes and lost connections", () => {
    expect(errorMessage(new Error("403 {}"))).toBe("需要管理員權限。");
    expect(errorMessage(new Error("401 "))).toBe("登入已過期，請重新登入。");
    expect(errorMessage(new Error('500 {"detail":"伺服器發生錯誤（紀錄編號 ab12）"}')))
      .toBe("伺服器發生錯誤（紀錄編號 ab12）");
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe("無法連線到伺服器，請確認網路後再試。");
  });

  it("falls back for validation lists and non-API errors", () => {
    expect(errorMessage(new Error('422 {"detail":[{"msg":"x"}]}'), "請確認輸入")).toBe("請確認輸入");
    expect(apiStatus(new Error("boom"))).toBeNull();
  });
});

describe("display formatting", () => {
  it("pads order numbers and treats zone-less server times as UTC", () => {
    expect(orderNo(42)).toBe("#000042");
    expect(parseServerTime("2026-12-01T01:00:00")?.toISOString()).toBe("2026-12-01T01:00:00.000Z");
    expect(minutesBetween("2026-12-01T01:00:00", "2026-12-01T01:47:20")).toBe(47);
    expect(minutesBetween("2026-12-01T01:00:00", null)).toBeNull();
  });

  it("log time ranges count back from now or from local midnight", () => {
    const now = new Date(2026, 11, 1, 15, 30);
    expect(rangeStart("900", now)).toBe(now.getTime() / 1000 - 900);
    expect(rangeStart("today", now)).toBe(new Date(2026, 11, 1).getTime() / 1000);
  });
});
