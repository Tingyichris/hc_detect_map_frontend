import type { CameraInfo } from "@/api/rest";

type ListCameras = () => Promise<CameraInfo[]>;

export async function snapshotTime(list: ListCameras, sourceId: string): Promise<string | null> {
  return (await list()).find((c) => c.source_id === sourceId)?.snapshot_updated_at ?? null;
}

/**
 * The request only asks the Pi to take a picture; the backend keeps serving the
 * previous file until the upload arrives. Wait until its timestamp changes.
 * Returns false when no new picture arrived in time.
 */
export async function waitForNewSnapshot(
  list: ListCameras, sourceId: string, before: string | null,
  { attempts = 16, delayMs = 500 } = {},
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    const now = await snapshotTime(list, sourceId).catch(() => before);
    if (now && now !== before) return true;
  }
  return false;
}
