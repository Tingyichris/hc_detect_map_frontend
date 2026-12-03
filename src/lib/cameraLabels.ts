// Dashboard camera labels: one white tag per camera ("N 號桌" over the camera id), placed on
// the outer side of the track so it never covers the opposite lane, plates or other cameras.
import type { CanvasCamera } from "@/lib/mapCanvasDraw";
import type { Pt, TrackGeometry } from "@/lib/trackGeometry";

type Ctx = CanvasRenderingContext2D;

const GAP = 16; // marker centre -> tag edge, in point-scale units
const PAD_X = 6;
const PAD_Y = 4;
const TABLE_FONT = 15;
const CAMERA_FONT = 11;
const LINE_GAP = 2;

/** Unit vector perpendicular to the track at `p`, pointing away from the track's centre. */
function outward(g: TrackGeometry, p: Pt, centre: Pt): Pt {
  const s = g.nearestS(p);
  const step = 2 / g.lengthPx;
  const [ax, ay] = g.pointAt(s - step);
  const [bx, by] = g.pointAt(s + step);
  const length = Math.hypot(bx - ax, by - ay) || 1;
  let nx = -(by - ay) / length;
  let ny = (bx - ax) / length;
  if (nx * (p[0] - centre[0]) + ny * (p[1] - centre[1]) < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

function trackCentre(path: Pt[]): Pt {
  const xs = path.map((p) => p[0]);
  const ys = path.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

export function drawCameraLabels(ctx: Ctx, g: TrackGeometry, path: Pt[], cameras: CanvasCamera[],
  scale: number) {
  if (path.length < 2) return;
  const centre = trackCentre(path);
  for (const cam of cameras) {
    const p = cam.marker_px;
    if (!p) continue;
    const table = cam.table_id ? `${cam.table_id} 號桌` : "";
    ctx.font = `700 ${TABLE_FONT * scale}px system-ui`;
    const tableWidth = table ? ctx.measureText(table).width : 0;
    ctx.font = `${CAMERA_FONT * scale}px system-ui`;
    const cameraWidth = ctx.measureText(cam.id).width;
    const width = Math.max(tableWidth, cameraWidth) + PAD_X * 2 * scale;
    const height = ((table ? TABLE_FONT + LINE_GAP : 0) + CAMERA_FONT + PAD_Y * 2) * scale;

    // Anchor the tag's nearest edge GAP away from the marker along the outward normal.
    const [nx, ny] = outward(g, p, centre);
    const cx = p[0] + nx * (GAP * scale + width / 2);
    const cy = p[1] + ny * (GAP * scale + height / 2);
    const x = cx - width / 2;
    const y = cy - height / 2;

    ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
    ctx.strokeStyle = "#146c59";
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 5 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let lineY = y + PAD_Y * scale;
    if (table) {
      ctx.fillStyle = "#0f4f41";
      ctx.font = `700 ${TABLE_FONT * scale}px system-ui`;
      ctx.fillText(table, cx, lineY);
      lineY += (TABLE_FONT + LINE_GAP) * scale;
    }
    ctx.fillStyle = "#5b6b67";
    ctx.font = `${CAMERA_FONT * scale}px system-ui`;
    ctx.fillText(cam.id, cx, lineY);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }
}
