import { describe, expect, it, vi } from "vitest";
import type { CameraInfo } from "@/api/rest";
import { waitForNewSnapshot } from "@/lib/cameraSnapshot";

const cams = (time: string | null) =>
  [{ source_id: "pi/cam-1", snapshot_updated_at: time }] as CameraInfo[];
const fast = { attempts: 4, delayMs: 0 };

describe("waitForNewSnapshot", () => {
  it("keeps waiting while the backend still has the previous picture", async () => {
    const list = vi.fn().mockResolvedValueOnce(cams("old")).mockResolvedValueOnce(cams("old"))
      .mockResolvedValue(cams("new"));
    expect(await waitForNewSnapshot(list, "pi/cam-1", "old", fast)).toBe(true);
    expect(list).toHaveBeenCalledTimes(3);
  });
  it("reports when no new picture arrives", async () => {
    expect(await waitForNewSnapshot(async () => cams("old"), "pi/cam-1", "old", fast)).toBe(false);
  });
  it("accepts the first picture of a new camera", async () => {
    expect(await waitForNewSnapshot(async () => cams("new"), "pi/cam-1", null, fast)).toBe(true);
  });
  it("survives a failed poll", async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(cams("new"));
    expect(await waitForNewSnapshot(list, "pi/cam-1", "old", fast)).toBe(true);
  });
});
