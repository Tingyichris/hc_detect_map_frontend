# CLAUDE.md — hcdmap frontend

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Standalone project. Vue 3 + Vite + TypeScript + Pinia. Talks to two separate backends over
the network; contracts are in `docs/`: `api-contract.md`, `map-schema.md`.

## What it is

- **Dashboard** — floor-plan image with the conveyor track drawn on it, live plate dots
  animating along the track, camera status, per-table plate counts + bills, alerts.
- **Map editor** — import a floor-plan image, click to trace the track path, drop camera
  markers, export the versioned map document.
- **Review queue** — resolve low-confidence / unattributed pickups and open anomalies.

## Two data sources

| Source | Transport | Data |
|--------|-----------|------|
| `hcdmap-backend` (:8000) | REST (`/api/*`), `src/api/rest.ts` | maps, sessions, bills, plate classes, review queue, anomalies, health — persisted state |
| `hcdmap-server` (:8001)  | WebSocket (`/ws`), `src/api/ws.ts` | live plate positions, camera status, pickup + belt events — ephemeral, never fetched via REST |

Dev: Vite proxy (`vite.config.ts`) maps `/api` → :8000 and `/ws` → :8001.
Prod: `nginx.conf` serves the build and reverse-proxies `/api` → `backend`, `/ws` → `server`.

## Run

```
npm install
npm run dev        # http://localhost:5173  (needs backend + server running, or just backend for editor)
npm run build      # -> dist/, served by nginx (see Dockerfile)
npm run typecheck
```

## Layout

- `lib/trackGeometry.ts` — **must stay in sync with `server/map/geometry.py`**: same
  Catmull-Rom densify + arc-length `s → pixel`. The WS feed sends `s ∈ [0,1)`; the UI converts
  it to a point on `track.path_px`.
- `components/MapCanvas.vue` — shared canvas (floor-plan + path + cameras + plate dots).
  Read-only on the dashboard; the editor wraps it with click handling.
- `stores/track.ts` — WS live feed; `stores/sessions.ts`, `stores/review.ts` — REST state.

## TODO markers in code

- `MapEditorView.vue`: view-span / counting-point picking on the path; green/yellow/red
  coverage overlay; camera_id dropdown populated from `/api/cameras`.
- `api/rest.ts`: real auth (currently sends `Authorization: Bearer dev`).
- plate dot animation is snap-to-`s` per WS frame; interpolate between frames for smoothness.

## Conventions

- Pinia stores hold all shared state; components stay thin.
- Keep `lib/trackGeometry.ts` byte-for-behaviour aligned with the server; add a fixture test if it drifts.
