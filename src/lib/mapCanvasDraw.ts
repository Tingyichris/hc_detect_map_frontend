// Drawing layers for MapCanvas.vue. Every function draws in world (floor-plan pixel) space;
// MapCanvas sets the world transform, owns caching/animation and decides the layer order.
import type { Pt, TrackGeometry } from "@/lib/trackGeometry";
import { buildArcs, coverAt } from "@/lib/coverage";
import { dishLabel, type DishInfo } from "@/lib/dish";

export type CanvasCamera = {
  id: string;
  marker_px?: Pt;
  role?: string;
  table_id?: string;
  state?: string;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
  turn_point_px?: Pt;
  span_auto?: boolean; // editor-only: span auto-seeded, not yet confirmed (WI-12)
};
export type CanvasPlate = { gid: string; s: number; class: string; color?: string; status: string } & DishInfo;

export interface MapCanvasProps {
  otherTracks?: Array<{ path_px: Pt[]; closed: boolean }>;
  imageUrl: string | null;
  path: Pt[];
  controlPath?: Pt[];
  closed: boolean;
  cameras: CanvasCamera[];
  plates: CanvasPlate[];
  classColors: Record<string, string>;
  // editor-only decorations; the dashboard leaves these undefined
  showVertices?: boolean;
  selectedVertex?: number | null;
  selectedCameraId?: string | null;
  hoverVertex?: number | null;
  hoverCameraId?: string | null;
  hoverSeg?: Pt | null;
  hideIds?: boolean;
  showTableIds?: boolean; // editor: bound table number under each camera
  outerLabels?: boolean; // dashboard: one "table + camera" tag outside the track (cameraLabels.ts)
  imageOpacity?: number; // editor: floorplan opacity, 0..1
  showDirection?: boolean;
  drawing?: boolean; // draw tool active: render open + show rubber band to `rubber`
  rubber?: Pt | null;
  snapClose?: boolean; // cursor is over the first point, releasing will close the loop
  coverage?: boolean; // shade track green/yellow/red by how many view_span arcs cover each point
  showSegmentLengths?: boolean; // calibrated camera-to-camera arc lengths
  speedMmPerSecond?: number | null;
  canvasWidth?: number;
  canvasHeight?: number;
  // Dashboard-only backing-store cap. World coordinates keep their original
  // precision while the browser draws a much smaller raster.
  maxRenderPixels?: number;
  pointScale?: number;
  // pan/zoom: world (image px) -> canvas px is  p * scale + (ox, oy)
  view?: { scale: number; ox: number; oy: number };
}

type Ctx = CanvasRenderingContext2D;

// Above this many control points the editor stops drawing every one as a labelled handle.
// An auto-expanded conveyor outline is ~75 points; a hand-clicked one is under 20.
const DENSE_PATH = 24;

/** Camera dot colours by connection state; the editor has no live state and uses `none`. */
export const CAMERA_COLORS = { online: "#4fd1c5", degraded: "#f6c453", offline: "#e06c75", none: "#7f8a9c" };

function ring(ctx: Ctx, p: Pt, r: number, color: string, scale: number, w = 2) {
  ctx.beginPath();
  ctx.arc(p[0], p[1], r * scale, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w * scale;
  ctx.stroke();
}

function arrowHead(ctx: Ctx, x: number, y: number, ang: number, scale: number) {
  const s = 7 * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-s, -s * 0.6);
  ctx.lineTo(-s, s * 0.6);
  ctx.closePath();
  ctx.fillStyle = "#7f8a9c";
  ctx.fill();
  ctx.restore();
}

// path along the forward arc s0 -> s0 + len (wraps on a closed track)
function traceArc(ctx: Ctx, g: TrackGeometry, s0: number, len: number) {
  const steps = Math.max(2, Math.ceil(len * 240));
  ctx.beginPath();
  for (let k = 0; k <= steps; k++) {
    const [x, y] = g.pointAt(s0 + (len * k) / steps);
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function plateBody(ctx: Ctx, x: number, y: number, color: string) {
  // A predicted plate is still on the belt; prediction only means it is between cameras.
  // Keep its plate colour visible and use the dashed outer ring as the status cue.
  ctx.globalAlpha = 1;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  const disc = (r: number, fill: string) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  disc(10, color);
  ctx.shadowColor = "transparent";
  disc(7, "#f7f1e8");
  disc(4.2, "#ffffff");
  ctx.beginPath();
  ctx.ellipse(x, y - 0.3, 4.6, 2.4, -0.25, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x - 2.2, y - 1.1, 1, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.fill();
}

export function drawSushiPlate(
  ctx: Ctx, p: Pt, gid: string, color: string, scale: number, predicted: boolean, suspected = false,
  dish = "",
) {
  const [x, y] = p;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  plateBody(ctx, x, y, color);
  if (predicted) {
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(207,214,228,0.75)";
    ctx.lineWidth = 1.5 * scale;
    ctx.stroke();
  }
  if (suspected) {
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = "#e06c75";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  // Keep the Fusion global ID readable at the map's configured point scale.
  // Draw a compact dark backing so the label stays legible over the floor plan.
  ctx.setLineDash([]);
  ctx.shadowColor = "transparent";
  ctx.font = "600 9px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const labelX = x + 13;
  const labelY = y - 11;
  const labelWidth = ctx.measureText(gid).width;
  ctx.fillStyle = "rgba(20, 30, 28, 0.78)";
  ctx.beginPath();
  ctx.roundRect(labelX - 3, labelY - 6, labelWidth + 6, 12, 3);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(gid, labelX, labelY);
  if (dish) {
    // Chinese needs a larger size than the plate number to stay readable.
    ctx.font = "600 14px system-ui, sans-serif";
    const dishY = labelY + 15;
    ctx.fillStyle = "rgba(20, 30, 28, 0.78)";
    ctx.beginPath();
    ctx.roundRect(labelX - 3, dishY - 9, ctx.measureText(dish).width + 6, 18, 3);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(dish, labelX, dishY);
  }
  ctx.restore();
}

// control polygon: straight guides between consecutive points, so click order is always legible
export function drawControlPolygon(ctx: Ctx, props: MapCanvasProps, controls: Pt[], scale: number) {
  if (!props.showVertices || controls.length <= 1) return;
  ctx.save();
  ctx.setLineDash([6 * scale, 6 * scale]);
  ctx.strokeStyle = "#4a5163";
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(controls[0][0], controls[0][1]);
  for (const [x, y] of controls) ctx.lineTo(x, y);
  if (props.closed && !props.drawing) ctx.lineTo(controls[0][0], controls[0][1]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

export function drawTrack(ctx: Ctx, g: TrackGeometry, scale: number) {
  ctx.beginPath();
  ctx.moveTo(g.fine[0][0], g.fine[0][1]);
  for (const [x, y] of g.fine) ctx.lineTo(x, y);
  ctx.strokeStyle = "#d5dfdc";
  ctx.lineWidth = 10 * scale;
  ctx.stroke();
}

// coverage overlay: colour each fine segment by how many view_span arcs cover it
// (green >=2, yellow 1, red 0). Cameras with no span yet don't contribute.
export function drawCoverage(ctx: Ctx, g: TrackGeometry, cameras: CanvasCamera[], scale: number) {
  const arcs = buildArcs(g, cameras);
  if (!arcs.length) return;
  const L = g.lengthPx;
  ctx.lineWidth = 12 * scale;
  for (let i = 1; i < g.fine.length; i++) {
    const n = coverAt(g, arcs, (g.cum[i - 1] + g.cum[i]) / 2 / L);
    ctx.strokeStyle =
      n >= 2 ? "rgba(79,209,197,0.55)" : n === 1 ? "rgba(246,196,83,0.55)" : "rgba(224,108,117,0.65)";
    ctx.beginPath();
    ctx.moveTo(g.fine[i - 1][0], g.fine[i - 1][1]);
    ctx.lineTo(g.fine[i][0], g.fine[i][1]);
    ctx.stroke();
  }
}

// travel-direction arrows along the spline
export function drawDirection(ctx: Ctx, g: TrackGeometry, scale: number) {
  let acc = 0;
  for (let i = 1; i < g.fine.length; i++) {
    acc += g.cum[i] - g.cum[i - 1];
    if (acc < 140 * scale) continue;
    acc = 0;
    const [x0, y0] = g.fine[i - 1];
    const [x1, y1] = g.fine[i];
    arrowHead(ctx, x1, y1, Math.atan2(y1 - y0, x1 - x0), scale);
  }
}

function segmentLabel(ctx: Ctx, text: string, at: Pt, scale: number) {
  const boxWidth = ctx.measureText(text).width + 12 * scale;
  const boxHeight = 22 * scale;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.strokeStyle = "rgba(35,126,104,0.45)";
  ctx.lineWidth = scale;
  ctx.beginPath();
  ctx.roundRect(at[0] - boxWidth / 2, at[1] - boxHeight / 2, boxWidth, boxHeight, 6 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#245f51";
  ctx.fillText(text, at[0], at[1]);
}

// The fusion engine defines a route segment as one camera checkpoint to the next,
// ordered along the track. Label each segment's arc length and, with a belt speed, travel time.
export function drawSegmentLengths(ctx: Ctx, g: TrackGeometry, props: MapCanvasProps, scale: number) {
  const checkpoints = props.cameras
    .map((cam) => {
      const marker = cam.marker_px ?? cam.counting_point_px;
      return marker ? { id: cam.id, s: g.nearestS(marker) } : null;
    })
    .filter((item): item is { id: string; s: number } => item !== null)
    .sort((a, b) => a.s - b.s);
  const segmentCount = props.closed ? checkpoints.length : Math.max(0, checkpoints.length - 1);
  ctx.save();
  ctx.font = `600 ${12 * scale}px system-ui`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < segmentCount; i++) {
    const current = checkpoints[i];
    const next = checkpoints[(i + 1) % checkpoints.length];
    const gap = g.forwardGap(current.s, next.s);
    if (gap <= 0) continue;
    const distanceCm = gap * g.lengthPx / 10;
    const speed = props.speedMmPerSecond;
    const travel = speed && speed > 0 ? ` · ${((distanceCm * 10) / speed).toFixed(1)} 秒` : "";
    const label = `${current.id} → ${next.id} · ${distanceCm.toFixed(1)} cm${travel}`;
    segmentLabel(ctx, label, g.pointAt(current.s + gap / 2), scale);
  }
  ctx.restore();
}

// rubber band from the last point to the cursor while drawing
export function drawRubberBand(ctx: Ctx, props: MapCanvasProps, controls: Pt[], scale: number) {
  if (!props.drawing || !props.rubber || !controls.length) return;
  const last = controls[controls.length - 1];
  ctx.save();
  ctx.setLineDash([4 * scale, 4 * scale]);
  ctx.strokeStyle = "#f6c453";
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(last[0], last[1]);
  ctx.lineTo(props.rubber[0], props.rubber[1]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  if (props.snapClose && controls.length >= 3) ring(ctx, controls[0], 12, "#f6c453", scale, 2);
}

function spanArc(ctx: Ctx, g: TrackGeometry, cam: CanvasCamera, sp: Pt[], sel: boolean, props: MapCanvasProps,
  scale: number) {
  const s0 = g.nearestS(sp[0]);
  traceArc(ctx, g, s0, g.forwardGap(s0, g.nearestS(sp[1])));
  // WI-12: an unconfirmed auto-seeded span must not look like calibration data. Draw it
  // hollow + dashed in a cooler colour so it reads as "a suggestion you still owe us".
  const auto = !!cam.span_auto;
  if (auto) ctx.setLineDash([6 * scale, 6 * scale]);
  const autoStroke = sel ? "rgba(122,162,247,0.85)" : "rgba(122,162,247,0.45)";
  const confirmedStroke = sel ? "rgba(246,196,83,0.85)" : "rgba(246,196,83,0.4)";
  ctx.strokeStyle = auto ? autoStroke : confirmedStroke;
  ctx.lineWidth = (auto ? 6 : 12) * scale;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.setLineDash([]);
  ctx.fillStyle = auto ? (sel ? "#7aa2f7" : "#5a7bb8") : sel ? "#f6c453" : "#b9903a";
  for (const e of sp) {
    ctx.beginPath();
    ctx.arc(e[0], e[1], (sel ? 6 : 5) * scale, 0, Math.PI * 2);
    if (auto) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 2 * scale;
      ctx.stroke();
    } else ctx.fill();
  }
  if (!props.hideIds) {
    ctx.fillStyle = auto ? "#7aa2f7" : "#f6c453";
    ctx.font = `${11 * scale}px system-ui`;
    ctx.fillText(auto ? "▲ 上游(自動)" : "▲ 上游", sp[0][0] + 8 * scale, sp[0][1] - 8 * scale);
  }
}

// counting_point_px: short tick perpendicular to the track. Dashed = defaulted to the
// upstream span edge (unset); solid = operator-placed.
function countingTick(ctx: Ctx, g: TrackGeometry, cam: CanvasCamera, sp: Pt[], sel: boolean, scale: number) {
  const isDefault = !cam.counting_point_px;
  const cp = cam.counting_point_px ?? sp[0];
  const sc = g.nearestS(cp);
  const a = g.pointAt(sc);
  const b = g.pointAt(sc + 0.002);
  let nx = -(b[1] - a[1]);
  let ny = b[0] - a[0];
  const nl = Math.hypot(nx, ny) || 1;
  nx = (nx / nl) * 11 * scale;
  ny = (ny / nl) * 11 * scale;
  ctx.save();
  ctx.setLineDash(isDefault ? [3 * scale, 3 * scale] : []);
  ctx.strokeStyle = sel ? "#4fd1c5" : "rgba(79,209,197,0.6)";
  ctx.lineWidth = 3 * scale;
  ctx.beginPath();
  ctx.moveTo(cp[0] - nx, cp[1] - ny);
  ctx.lineTo(cp[0] + nx, cp[1] + ny);
  ctx.stroke();
  ctx.restore();
}

// pickup_zone_px (optional): thinner dashed inset arc along the track
function pickupZone(ctx: Ctx, g: TrackGeometry, zn: Pt[], sel: boolean, scale: number) {
  const z0 = g.nearestS(zn[0]);
  ctx.save();
  traceArc(ctx, g, z0, g.forwardGap(z0, g.nearestS(zn[1])));
  ctx.setLineDash([2 * scale, 4 * scale]);
  ctx.strokeStyle = sel ? "rgba(224,108,117,0.9)" : "rgba(224,108,117,0.45)";
  ctx.lineWidth = 4 * scale;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = sel ? "#e06c75" : "#9c5157";
  for (const e of zn) {
    ctx.beginPath();
    ctx.arc(e[0], e[1], (sel ? 5 : 4) * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// per-camera view_span_px: thick highlighted forward arc s0 -> s1 (wraps if closed),
// with a "▲ 上游" tag on view_span_px[0], plus counting tick and optional pickup zone
export function drawCameraSpans(ctx: Ctx, g: TrackGeometry, props: MapCanvasProps, scale: number) {
  for (const cam of props.cameras) {
    const sp = cam.view_span_px;
    if (!sp || sp.length !== 2) continue;
    const sel = props.selectedCameraId === cam.id;
    spanArc(ctx, g, cam, sp, sel, props, scale);
    countingTick(ctx, g, cam, sp, sel, scale);
    if (cam.pickup_zone_px?.length === 2) pickupZone(ctx, g, cam.pickup_zone_px, sel, scale);
  }
}

export function drawCameras(ctx: Ctx, props: MapCanvasProps, scale: number) {
  for (const cam of props.cameras) {
    const p = cam.marker_px;
    if (!p) continue;
    // coverage mode: cameras without a span yet are not counted — mark them neutral
    if (props.coverage && (!cam.view_span_px || cam.view_span_px.length !== 2)) {
      ctx.save();
      ctx.setLineDash([3 * scale, 3 * scale]);
      ring(ctx, p, 16, "#8892a6", scale, 1.5);
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (props.selectedCameraId === cam.id) ring(ctx, p, 14, "#f6c453", scale, 2);
    if (props.hoverCameraId === cam.id && props.selectedCameraId !== cam.id) ring(ctx, p, 13, "#8892a6", scale, 1.5);
    if (cam.turn_point_px) ring(ctx, cam.turn_point_px, 12, "#a879f2", scale, 2);
    ctx.beginPath();
    ctx.arc(p[0], p[1], 9 * scale, 0, Math.PI * 2);
    const state = (cam.state ?? "none") as keyof typeof CAMERA_COLORS;
    ctx.fillStyle = CAMERA_COLORS[state] ?? CAMERA_COLORS.offline;
    ctx.fill();
    if (props.outerLabels) continue;
    if (!props.hideIds) {
      ctx.fillStyle = "#435b55";
      ctx.font = `${11 * scale}px system-ui`;
      ctx.fillText(cam.id, p[0] + 12 * scale, p[1] + 4 * scale);
    }
    if (props.showTableIds && cam.table_id) drawTableTag(ctx, p, `${cam.table_id} 號桌`, scale);
  }
}

function drawTableTag(ctx: Ctx, p: Pt, text: string, scale: number) {
  ctx.font = `600 ${11 * scale}px system-ui`;
  const width = ctx.measureText(text).width + 10 * scale;
  const x = p[0] - width / 2;
  const y = p[1] + 13 * scale;
  ctx.fillStyle = "#146c59";
  ctx.beginPath();
  ctx.roundRect(x, y, width, 16 * scale, 4 * scale);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(text, x + 5 * scale, y + 12 * scale);
}

// plates (dashboard live feed); plates closer than 18 px fan out around their shared point
export function drawPlates(ctx: Ctx, g: TrackGeometry, props: MapCanvasProps, positionOf: (p: CanvasPlate) => number,
  scale: number) {
  const rendered = props.plates.map((plate) => ({ plate, point: g.pointAt(positionOf(plate)) as Pt }));
  const groups: Array<typeof rendered> = [];
  for (const item of rendered) {
    const group = groups.find((candidate) => {
      const [x, y] = candidate[0].point;
      return Math.hypot(item.point[0] - x, item.point[1] - y) < 18;
    });
    if (group) group.push(item);
    else groups.push([item]);
  }
  for (const group of groups) {
    group.forEach(({ plate, point }, index) => {
      const angle = group.length > 1 ? (Math.PI * 2 * index) / group.length : 0;
      const radius = group.length > 1 ? Math.min(18, 7 + group.length * 1.5) : 0;
      const at: Pt = [point[0] + Math.cos(angle) * radius, point[1] + Math.sin(angle) * radius];
      const color = plate.color ?? props.classColors[plate.class] ?? "#8892a6";
      drawSushiPlate(ctx, at, plate.gid, color, scale, plate.status === "predicted", plate.status === "suspected",
        dishLabel(plate));
    });
  }
}

// hover affordance for the segment-insert point
export function drawHoverSegment(ctx: Ctx, hoverSeg: Pt, scale: number) {
  ctx.beginPath();
  ctx.arc(hoverSeg[0], hoverSeg[1], 5 * scale, 0, Math.PI * 2);
  ctx.strokeStyle = "#f6c453";
  ctx.lineWidth = 1.5 * scale;
  ctx.stroke();
}

// editor: draggable track vertices (drawn on top).
//
// D-15 follow-up: 折線化 turns ~5 clicked corners into ~75 control points. Drawing all of
// them as 6 px numbered handles buried the track under a chain of overlapping circles
// (結果2.png). Past DENSE_PATH the non-interesting points become faint 2 px dots with no
// label — the start point, the selection and whatever is hovered stay full size, so the
// path is still fully editable, just legible.
export function drawVertices(ctx: Ctx, props: MapCanvasProps, controls: Pt[], scale: number) {
  const dense = controls.length > DENSE_PATH;
  controls.forEach(([x, y], i) => {
    const sel = i === props.selectedVertex;
    const hov = i === props.hoverVertex;
    if (!(sel || hov || i === 0 || !dense)) {
      ctx.beginPath();
      ctx.arc(x, y, 2 * scale, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(231,233,238,0.55)";
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.arc(x, y, (sel || hov ? 8 : 6) * scale, 0, Math.PI * 2);
    ctx.fillStyle = sel ? "#f6c453" : i === 0 ? "#4fd1c5" : "#e7e9ee";
    ctx.strokeStyle = "#12151c";
    ctx.lineWidth = 2 * scale;
    ctx.fill();
    ctx.stroke();
    if (hov && !sel) ring(ctx, [x, y], 11, "#8892a6", scale, 1.5);
    // labels are the worst offender when dense: keep only the ones that mean something
    if (!props.hideIds && (!dense || sel || hov || i === 0)) {
      ctx.fillStyle = "#cfd6e4";
      ctx.font = `${11 * scale}px system-ui`;
      ctx.fillText(i === 0 ? "1 起" : String(i + 1), x + 10 * scale, y - 8 * scale);
    }
  });
}
