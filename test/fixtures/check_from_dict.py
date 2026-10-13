"""WI-7 cross-language check: every editor fixture, after buildMapDoc(), must be accepted by
the fusion server's TrackMap.from_dict() with no KeyError.

Validator-run only (NOT wired into `npm run test`; per decisions.md D-2 the npm test path must
not require a Python interpreter). Run from frontend/ AFTER `npm run test` has produced
test/fixtures/_generated_docs.json:

    cd frontend && npm run test && python test/fixtures/check_from_dict.py

Read-only use of ../server: `sys.path.insert(0, '<repo>/server/src')` then import the real
hcdmap_server.map.model. Exit code 0 = all fixtures behaved as their `expect_from_dict` says.
"""
from __future__ import annotations

import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve()
FRONTEND = HERE.parents[2]
REPO = FRONTEND.parent
sys.path.insert(0, str(REPO / "server" / "src"))

from hcdmap_server.map.model import TrackMap  # noqa: E402

GEN = HERE.parent / "_generated_docs.json"
if not GEN.exists():
    sys.exit(f"missing {GEN} — run `npm run test` first (editorMaps.spec.ts writes it)")

cases = json.loads(GEN.read_text())
fails: list[str] = []
for case in cases:
    name = case["name"]
    want = case["expect_from_dict"]  # "accepts" | "rejects-KeyError"
    try:
        m = TrackMap.from_dict(case["doc"])
        got = "accepts"
        detail = f"{len(m.cameras)} cameras, {len(m.segments)} segments"
    except KeyError as e:
        got = "rejects-KeyError"
        detail = f"KeyError({e})"
    except Exception as e:  # noqa: BLE001 - any other error is an unexpected failure
        got = f"rejects-{type(e).__name__}"
        detail = str(e)

    ok = got == want
    print(f"{'PASS' if ok else 'FAIL'}  {name:38}  want={want:18} got={got:18} {detail}")
    if not ok:
        fails.append(name)

print()
if fails:
    sys.exit(f"{len(fails)} fixture(s) did not match expected from_dict behaviour: {', '.join(fails)}")
print(f"all {len(cases)} fixtures matched expected from_dict behaviour")
