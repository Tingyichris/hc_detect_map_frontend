<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import { buildArcs, coverAt } from "@/lib/coverage";

// Shared canvas: floor-plan image + track path + camera markers + live plate dots.
// The editor extends this with click handling; the dashboard uses it read-only.
const props = defineProps<{
  imageUrl: string | null;
  path: Pt[];
  controlPath?: Pt[];
  closed: boolean;
  cameras: Array<{
    id: string;
    marker_px?: Pt;
    role?: string;
    state?: string;
    view_span_px?: Pt[];
    counting_point_px?: Pt;
    pickup_zone_px?: Pt[];
    span_auto?: boolean; // editor-only: span auto-seeded, not yet confirmed (WI-12)
  }>;
  plates: Array<{ gid: string; s: number; class: string; color?: string; status: string }>;
  classColors: Record<string, string>;
  // editor-only decorations; the dashboard leaves these undefined
  showVertices?: boolean;
  selectedVertex?: number | null;
  selectedCameraId?: string | null;
  hoverVertex?: number | null;
  hoverCameraId?: string | null;
  hoverSeg?: Pt | null;
  hideIds?: boolean;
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
  linearPath?: boolean;
  // pan/zoom: world (image px) -> canvas px is  p * scale + (ox, oy)
  view?: { scale: number; ox: number; oy: number };
}>();

// Above this many control points the editor stops drawing every one as a labelled handle.
// An auto-expanded conveyor outline is ~75 points; a hand-clicked one is under 20.
const DENSE_PATH = 24;

const canvas = ref<HTMLCanvasElement | null>(null);
const img = ref<HTMLImageElement | null>(null);
const geom = computed(() => new TrackGeometry(props.path, props.closed && !props.drawing, 24, props.linearPath));
const editPath = computed(() => props.controlPath ?? props.path);
const animatedPositions = new Map<
  string,
  { start: number; current: number; target: number; started: number }
>();
const staticLayer = document.createElement("canvas");
let staticLayerDirty = true;
let animationFrame = 0;
let lastAnimationDraw = 0;

function worldSize() {
  return {
    width: Math.max(1, props.canvasWidth ?? img.value?.naturalWidth ?? 1280),
    height: Math.max(1, props.canvasHeight ?? img.value?.naturalHeight ?? 720),
  };
}

function renderSize() {
  const world = worldSize();
  const cap = props.maxRenderPixels;
  if (!cap || world.width * world.height <= cap) return world;
  const scale = Math.sqrt(cap / (world.width * world.height));
  return {
    width: Math.max(1, Math.round(world.width * scale)),
    height: Math.max(1, Math.round(world.height * scale)),
  };
}

function resizeCanvas() {
  const c = canvas.value;
  if (!c) return;
  const size = renderSize();
  if (c.width === size.width && c.height === size.height) return;
  c.width = size.width;
  c.height = size.height;
  staticLayerDirty = true;
}

function setWorldTransform(ctx: CanvasRenderingContext2D) {
  const world = worldSize();
  const c = canvas.value!;
  const v = props.view ?? { scale: 1, ox: 0, oy: 0 };
  const sx = c.width / world.width;
  const sy = c.height / world.height;
  ctx.setTransform(sx * v.scale, 0, 0, sy * v.scale, sx * v.ox, sy * v.oy);
}

function ring(ctx: CanvasRenderingContext2D, p: Pt, r: number, color: string, w = 2) {
  const scale = props.pointScale ?? 1;
  ctx.beginPath();
  ctx.arc(p[0], p[1], r * scale, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w * (props.pointScale ?? 1);
  ctx.stroke();
}

function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number) {
  const s = 7 * (props.pointScale ?? 1);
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

function drawSushiPlate(
  ctx: CanvasRenderingContext2D,
  p: Pt,
  gid: string,
  color: string,
  predicted: boolean,
  suspected = false,
) {
  const [x, y] = p;
  const scale = props.pointScale ?? 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  // A predicted plate is still on the belt; prediction only means it is between cameras.
  // Keep its plate colour visible and use the dashed outer ring below as the status cue.
  ctx.globalAlpha = 1;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#f7f1e8";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(x, y - 0.3, 4.6, 2.4, -0.25, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x - 2.2, y - 1.1, 1, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.fill();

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
  ctx.restore();
}

function draw() {
  const c = canvas.value;
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const pointScale = props.pointScale ?? 1;
  const g = geom.value;
  const controls = editPath.value;
  const useStaticLayer = !props.showVertices && !props.drawing && !props.coverage;

  if (
    useStaticLayer
    && !staticLayerDirty
    && staticLayer.width === c.width
    && staticLayer.height === c.height
  ) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(staticLayer, 0, 0);
    setWorldTransform(ctx);
  } else {

  // background is painted in identity space so panned-out areas stay filled
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#f8faf9";
  ctx.fillRect(0, 0, c.width, c.height);
  setWorldTransform(ctx);

  if (img.value) {
    const world = worldSize();
    ctx.drawImage(img.value, 0, 0, world.width, world.height);
  }

  // control polygon: straight guides between consecutive points, so click order is always legible
  if (props.showVertices && controls.length > 1) {
    ctx.save();
    ctx.setLineDash([6 * pointScale, 6 * pointScale]);
    ctx.strokeStyle = "#4a5163";
    ctx.lineWidth = 1.5 * pointScale;
    ctx.beginPath();
    ctx.moveTo(controls[0][0], controls[0][1]);
    for (const [x, y] of controls) ctx.lineTo(x, y);
    if (props.closed && !props.drawing) ctx.lineTo(controls[0][0], controls[0][1]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // smooth track spline
  if (props.path.length > 1) {
    ctx.beginPath();
    ctx.moveTo(g.fine[0][0], g.fine[0][1]);
    for (const [x, y] of g.fine) ctx.lineTo(x, y);
    ctx.strokeStyle = "#d5dfdc";
    ctx.lineWidth = 10 * pointScale;
    ctx.stroke();
  }

  // coverage overlay: colour each fine segment by how many view_span arcs cover it
  // (green >=2, yellow 1, red 0). Cameras with no span yet don't contribute.
  if (props.coverage && props.path.length > 1) {
    const arcs = buildArcs(g, props.cameras);
    if (arcs.length) {
      const L = g.lengthPx;
      ctx.lineWidth = 12 * pointScale;
      for (let i = 1; i < g.fine.length; i++) {
        const sMid = (g.cum[i - 1] + g.cum[i]) / 2 / L;
        const n = coverAt(g, arcs, sMid);
        ctx.strokeStyle =
          n >= 2 ? "rgba(79,209,197,0.55)" : n === 1 ? "rgba(246,196,83,0.55)" : "rgba(224,108,117,0.65)";
        ctx.beginPath();
        ctx.moveTo(g.fine[i - 1][0], g.fine[i - 1][1]);
        ctx.lineTo(g.fine[i][0], g.fine[i][1]);
        ctx.stroke();
      }
    }
  }

  // travel-direction arrows along the spline
  if (props.showDirection && props.path.length > 1) {
    let acc = 0;
    for (let i = 1; i < g.fine.length; i++) {
      acc += g.cum[i] - g.cum[i - 1];
      if (acc >= 140 * pointScale) {
        acc = 0;
        const [x0, y0] = g.fine[i - 1];
        const [x1, y1] = g.fine[i];
        arrowHead(ctx, x1, y1, Math.atan2(y1 - y0, x1 - x0));
      }
    }
  }

  // The fusion engine defines a route segment as one camera checkpoint to the next,
  // ordered along the track. Until the map has a physical scale, label the exact arc
  // length in floor-plan pixels rather than pretending the value is metres.
  if (props.showSegmentLengths && props.path.length > 1 && props.cameras.length > 1) {
    const checkpoints = props.cameras
      .map((cam) => {
        const marker = cam.marker_px ?? cam.counting_point_px;
        return marker ? { id: cam.id, s: g.nearestS(marker) } : null;
      })
      .filter((item): item is { id: string; s: number } => item !== null)
      .sort((a, b) => a.s - b.s);
    const segmentCount = props.closed ? checkpoints.length : Math.max(0, checkpoints.length - 1);
    ctx.save();
    const labelFontSize = 12 * pointScale;
    ctx.font = `600 ${labelFontSize}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < segmentCount; i++) {
      const current = checkpoints[i];
      const next = checkpoints[(i + 1) % checkpoints.length];
      const gap = g.forwardGap(current.s, next.s);
      if (gap <= 0) continue;
      const midpoint = g.pointAt(current.s + gap / 2);
      const distanceMm = gap * g.lengthPx;
      const travelSeconds = props.speedMmPerSecond && props.speedMmPerSecond > 0
        ? distanceMm / props.speedMmPerSecond
        : null;
      const label = `${current.id} → ${next.id} · ${Math.round(distanceMm)} mm${
        travelSeconds === null ? "" : ` · ${travelSeconds.toFixed(1)} 秒`
      }`;
      const metrics = ctx.measureText(label);
      const boxWidth = metrics.width + 12 * pointScale;
      const boxHeight = 22 * pointScale;
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.strokeStyle = "rgba(35,126,104,0.45)";
      ctx.lineWidth = pointScale;
      ctx.beginPath();
      ctx.roundRect(
        midpoint[0] - boxWidth / 2,
        midpoint[1] - boxHeight / 2,
        boxWidth,
        boxHeight,
        6 * pointScale,
      );
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#245f51";
      ctx.fillText(label, midpoint[0], midpoint[1]);
    }
    ctx.restore();
  }

  // rubber band from the last point to the cursor while drawing
  if (props.drawing && props.rubber && controls.length) {
    const last = controls[controls.length - 1];
    ctx.save();
    ctx.setLineDash([4 * pointScale, 4 * pointScale]);
    ctx.strokeStyle = "#f6c453";
    ctx.lineWidth = 1.5 * pointScale;
    ctx.beginPath();
    ctx.moveTo(last[0], last[1]);
    ctx.lineTo(props.rubber[0], props.rubber[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    if (props.snapClose && controls.length >= 3) ring(ctx, controls[0], 12, "#f6c453", 2);
  }

  // per-camera view_span_px: thick highlighted forward arc s0 -> s1 (wraps if closed),
  // with a "▲ 上游" tag on view_span_px[0] and draggable endpoint handles
  if (props.path.length > 1) {
    for (const cam of props.cameras) {
      const sp = cam.view_span_px;
      if (!sp || sp.length !== 2) continue;
      const sel = props.selectedCameraId === cam.id;
      const s0 = g.nearestS(sp[0]);
      const len = g.forwardGap(s0, g.nearestS(sp[1]));
      const steps = Math.max(2, Math.ceil(len * 240));
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const [x, y] = g.pointAt(s0 + (len * k) / steps);
        k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      // WI-12: an unconfirmed auto-seeded span must not look like calibration data. Draw it
      // hollow + dashed in a cooler colour so it reads as "a suggestion you still owe us".
      const auto = !!cam.span_auto;
      if (auto) ctx.setLineDash([6 * pointScale, 6 * pointScale]);
      ctx.strokeStyle = auto
        ? sel
          ? "rgba(122,162,247,0.85)"
          : "rgba(122,162,247,0.45)"
        : sel
          ? "rgba(246,196,83,0.85)"
          : "rgba(246,196,83,0.4)";
      ctx.lineWidth = (auto ? 6 : 12) * pointScale;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.setLineDash([]);
      ctx.fillStyle = auto ? (sel ? "#7aa2f7" : "#5a7bb8") : sel ? "#f6c453" : "#b9903a";
      for (const e of sp) {
        ctx.beginPath();
        ctx.arc(e[0], e[1], (sel ? 6 : 5) * pointScale, 0, Math.PI * 2);
        auto ? ((ctx.strokeStyle = ctx.fillStyle), (ctx.lineWidth = 2 * pointScale), ctx.stroke()) : ctx.fill();
      }
      if (!props.hideIds) {
        ctx.fillStyle = auto ? "#7aa2f7" : "#f6c453";
        ctx.font = `${11 * pointScale}px system-ui`;
        ctx.fillText(
          auto ? "▲ 上游(自動)" : "▲ 上游",
          sp[0][0] + 8 * pointScale,
          sp[0][1] - 8 * pointScale,
        );
      }

      // counting_point_px: short tick perpendicular to the track. Dashed = defaulted to the
      // upstream span edge (unset); solid = operator-placed.
      const isDefault = !cam.counting_point_px;
      const cp = cam.counting_point_px ?? sp[0];
      const sc = g.nearestS(cp);
      const a = g.pointAt(sc);
      const b = g.pointAt(sc + 0.002);
      let nx = -(b[1] - a[1]);
      let ny = b[0] - a[0];
      const nl = Math.hypot(nx, ny) || 1;
      nx = (nx / nl) * 11 * pointScale;
      ny = (ny / nl) * 11 * pointScale;
      ctx.save();
      ctx.setLineDash(isDefault ? [3 * pointScale, 3 * pointScale] : []);
      ctx.strokeStyle = sel ? "#4fd1c5" : "rgba(79,209,197,0.6)";
      ctx.lineWidth = 3 * pointScale;
      ctx.beginPath();
      ctx.moveTo(cp[0] - nx, cp[1] - ny);
      ctx.lineTo(cp[0] + nx, cp[1] + ny);
      ctx.stroke();
      ctx.restore();

      // pickup_zone_px (optional): thinner dashed inset arc along the track
      const zn = cam.pickup_zone_px;
      if (zn && zn.length === 2) {
        const z0 = g.nearestS(zn[0]);
        const zlen = g.forwardGap(z0, g.nearestS(zn[1]));
        const zsteps = Math.max(2, Math.ceil(zlen * 240));
        ctx.save();
        ctx.beginPath();
        for (let k = 0; k <= zsteps; k++) {
          const [x, y] = g.pointAt(z0 + (zlen * k) / zsteps);
          k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.setLineDash([2 * pointScale, 4 * pointScale]);
        ctx.strokeStyle = sel ? "rgba(224,108,117,0.9)" : "rgba(224,108,117,0.45)";
        ctx.lineWidth = 4 * pointScale;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = sel ? "#e06c75" : "#9c5157";
        for (const e of zn) {
          ctx.beginPath();
          ctx.arc(e[0], e[1], (sel ? 5 : 4) * pointScale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  // cameras
  for (const cam of props.cameras) {
    const p = cam.marker_px;
    if (!p) continue;
    // coverage mode: cameras without a span yet are not counted — mark them neutral
    if (props.coverage && (!cam.view_span_px || cam.view_span_px.length !== 2)) {
      ctx.save();
      ctx.setLineDash([3 * pointScale, 3 * pointScale]);
      ring(ctx, p, 16, "#8892a6", 1.5);
      ctx.setLineDash([]);
      ctx.restore();
    }
    if (props.selectedCameraId === cam.id) ring(ctx, p, 14, "#f6c453", 2);
    if (props.hoverCameraId === cam.id && props.selectedCameraId !== cam.id)
      ring(ctx, p, 13, "#8892a6", 1.5);
    ctx.beginPath();
    ctx.arc(p[0], p[1], 9 * pointScale, 0, Math.PI * 2);
    ctx.fillStyle =
      cam.state === "online" ? "#4fd1c5" : cam.state === "degraded" ? "#f6c453" : "#e06c75";
    ctx.fill();
    if (!props.hideIds) {
      ctx.fillStyle = "#435b55";
      ctx.font = `${11 * pointScale}px system-ui`;
      ctx.fillText(cam.id, p[0] + 12 * pointScale, p[1] + 4 * pointScale);
    }
  }

    if (useStaticLayer) {
      staticLayer.width = c.width;
      staticLayer.height = c.height;
      const staticContext = staticLayer.getContext("2d");
      staticContext?.drawImage(c, 0, 0);
      staticLayerDirty = false;
    }
  }

  // plates (dashboard live feed)
  const rendered = props.plates.map((pl) => ({
    plate: pl,
    point: g.pointAt(animatedPositions.get(pl.gid)?.current ?? pl.s) as Pt,
  }));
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
    group.forEach(({ plate: pl, point }, index) => {
      const angle = group.length > 1 ? (Math.PI * 2 * index) / group.length : 0;
      const radius = group.length > 1 ? Math.min(18, 7 + group.length * 1.5) : 0;
      const x = point[0] + Math.cos(angle) * radius;
      const y = point[1] + Math.sin(angle) * radius;
    drawSushiPlate(
      ctx,
      [x, y],
      pl.gid,
      pl.color ?? props.classColors[pl.class] ?? "#8892a6",
      pl.status === "predicted",
      pl.status === "suspected",
    );
    });
  }

  // hover affordance for the segment-insert point
  if (props.hoverSeg) {
    ctx.beginPath();
    ctx.arc(props.hoverSeg[0], props.hoverSeg[1], 5 * pointScale, 0, Math.PI * 2);
    ctx.strokeStyle = "#f6c453";
    ctx.lineWidth = 1.5 * pointScale;
    ctx.stroke();
  }

  // editor: draggable track vertices (drawn on top).
  //
  // D-15 follow-up: 折線化 turns ~5 clicked corners into ~75 control points. Drawing all of
  // them as 6 px numbered handles buried the track under a chain of overlapping circles
  // (結果2.png). Past DENSE_PATH the non-interesting points become faint 2 px dots with no
  // label — the start point, the selection and whatever is hovered stay full size, so the
  // path is still fully editable, just legible.
  if (props.showVertices) {
    const dense = controls.length > DENSE_PATH;
    controls.forEach(([x, y], i) => {
      const sel = i === props.selectedVertex;
      const hov = i === props.hoverVertex;
      const major = sel || hov || i === 0 || !dense;
      if (!major) {
        ctx.beginPath();
        ctx.arc(x, y, 2 * pointScale, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(231,233,238,0.55)";
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.arc(x, y, (sel || hov ? 8 : 6) * pointScale, 0, Math.PI * 2);
      ctx.fillStyle = sel ? "#f6c453" : i === 0 ? "#4fd1c5" : "#e7e9ee";
      ctx.strokeStyle = "#12151c";
      ctx.lineWidth = 2 * pointScale;
      ctx.fill();
      ctx.stroke();
      if (hov && !sel) ring(ctx, [x, y], 11, "#8892a6", 1.5);
      // labels are the worst offender when dense: keep only the ones that mean something
      if (!props.hideIds && (!dense || sel || hov || i === 0)) {
        ctx.fillStyle = "#cfd6e4";
        ctx.font = `${11 * pointScale}px system-ui`;
        ctx.fillText(
          i === 0 ? "1 起" : String(i + 1),
          x + 10 * pointScale,
          y - 8 * pointScale,
        );
      }
    });
  }
}

onMounted(() => {
  watch(
    () => props.plates,
    (plates) => {
      const now = performance.now();
      const live = new Set(plates.map((plate) => plate.gid));
      for (const gid of animatedPositions.keys()) {
        if (!live.has(gid)) animatedPositions.delete(gid);
      }
      for (const plate of plates) {
        const prior = animatedPositions.get(plate.gid);
        animatedPositions.set(plate.gid, {
          start: prior?.current ?? plate.s,
          current: prior?.current ?? plate.s,
          target: plate.s,
          started: now,
        });
      }
    },
    { deep: true, immediate: true },
  );

  const animate = (now: number) => {
    const c = canvas.value;
    const frameInterval = c && c.width * c.height > 2_000_000 ? 50 : 33;
    if (now - lastAnimationDraw < frameInterval) {
      animationFrame = requestAnimationFrame(animate);
      return;
    }
    lastAnimationDraw = now;
    for (const position of animatedPositions.values()) {
      const t = Math.min(1, Math.max(0, (now - position.started) / 140));
      const eased = t * (2 - t);
      const gap = (position.target - position.start + 1) % 1;
      position.current = (position.start + gap * eased) % 1;
    }
    draw();
    animationFrame = requestAnimationFrame(animate);
  };
  animationFrame = requestAnimationFrame(animate);

  watch(
    () => props.imageUrl,
    (url) => {
      staticLayerDirty = true;
      if (!url) {
        img.value = null;
        draw();
        return;
      }
      const el = new Image();
      el.onload = () => {
        img.value = el;
        resizeCanvas();
        staticLayerDirty = true;
        draw();
      };
      el.src = url;
    },
    { immediate: true },
  );
  watch(
    () => [
      props.path,
      props.controlPath,
      props.classColors,
      props.cameras,
      props.showVertices,
      props.selectedVertex,
      props.selectedCameraId,
      props.hoverVertex,
      props.hoverCameraId,
      props.hoverSeg,
      props.hideIds,
      props.showDirection,
      props.drawing,
      props.rubber,
      props.snapClose,
      props.coverage,
      props.showSegmentLengths,
      props.speedMmPerSecond,
      props.canvasWidth,
      props.canvasHeight,
      props.maxRenderPixels,
      props.pointScale,
      props.linearPath,
      props.view,
    ],
    () => {
      staticLayerDirty = true;
      draw();
    },
    { deep: true },
  );
  watch(
    () => [props.canvasWidth, props.canvasHeight, props.maxRenderPixels],
    () => {
      if (!canvas.value) return;
      resizeCanvas();
      staticLayerDirty = true;
      draw();
    },
  );
});

onUnmounted(() => cancelAnimationFrame(animationFrame));

defineExpose({ canvas, geom });
</script>

<template>
  <canvas ref="canvas" width="1280" height="720" class="map-canvas" />
</template>

<style scoped>
.map-canvas {
  box-sizing: border-box;
  width: 100%;
  height: auto;
  background: #f8faf9;
  border: 1px solid #e3ebe8;
  border-radius: 10px;
}
</style>
