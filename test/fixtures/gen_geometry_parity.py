"""Regenerate geometry-parity.json from the live server geometry.

Read-only use of ../server: loads server/src/hcdmap_server/map/geometry.py by path
(the module is pure — imports only math / dataclasses) and dumps golden values for
TrackGeometry.point_at(s) and .project(px) that frontend/test/trackGeometry.spec.ts
checks the TS mirror against within 1e-6.

Run from the frontend/ directory:
    python test/fixtures/gen_geometry_parity.py
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve()
FRONTEND = HERE.parents[2]
GEOM_PY = FRONTEND.parent / "server" / "src" / "hcdmap_server" / "map" / "geometry.py"

spec = importlib.util.spec_from_file_location("_geom", GEOM_PY)
geom = importlib.util.module_from_spec(spec)
sys.modules["_geom"] = geom  # dataclass(slots=True) resolves KW_ONLY via sys.modules
spec.loader.exec_module(geom)

PATH_PX = [[120, 340], [430, 332], [760, 350], [1180, 520], [430, 720], [120, 540]]
CLOSED = True
SAMPLES_S = [round(i * 0.05, 2) for i in range(20)]  # 0, .05, ... , .95  (s in [0,1) only, see D-2c)
PIXELS = [
    [125, 345], [300, 330], [760, 360], [1180, 500], [800, 700], [430, 730],
    [200, 540], [120, 400], [500, 600], [1000, 450],
]

# WI-2 adds open-path usage (view_span picking on a non-closed track). geometry.py:48,55
# densify takes a different branch when closed=False; guard that branch too. Still s in [0,1).
OPEN_PATH_PX = [[100, 100], [300, 120], [520, 140], [760, 160], [980, 180]]
OPEN_PIXELS = [
    [100, 100], [210, 108], [400, 128], [520, 140], [640, 150],
    [760, 160], [900, 172], [980, 180], [300, 60], [700, 250],
]

g = geom.TrackGeometry.build([tuple(p) for p in PATH_PX], closed=CLOSED)
go = geom.TrackGeometry.build([tuple(p) for p in OPEN_PATH_PX], closed=False)

doc = {
    "_generated_by": "python test/fixtures/gen_geometry_parity.py  "
    "(loads ../server/src/hcdmap_server/map/geometry.py by path, read-only)",
    "path_px": PATH_PX,
    "closed": CLOSED,
    "point_at": [{"s": s, "pt": list(g.point_at(s))} for s in SAMPLES_S],
    "project": [{"px": px, "s": g.project(tuple(px))} for px in PIXELS],
    "open": {
        "path_px": OPEN_PATH_PX,
        "closed": False,
        "point_at": [{"s": s, "pt": list(go.point_at(s))} for s in SAMPLES_S],
        "project": [{"px": px, "s": go.project(tuple(px))} for px in OPEN_PIXELS],
    },
}

out = HERE.parent / "geometry-parity.json"
out.write_text(json.dumps(doc, indent=2) + "\n")
print(
    f"wrote {out}  ({len(doc['point_at'])} point_at, {len(doc['project'])} project, "
    f"+open {len(doc['open']['point_at'])}/{len(doc['open']['project'])})"
)
