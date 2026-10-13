import { describe, it, expect } from "vitest";
import { TrackGeometry, type Pt } from "../src/lib/trackGeometry";
import {
  blockingMessage,
  cameraProblems,
  steps,
  type ValCam,
  type ValInput,
} from "../src/lib/validate";
import fixtures from "./fixtures/editor-maps.json";

// WI-11 refactor payoff: the save gate used to live inside MapEditorView.vue's <script setup>
// and could not be imported, so editorMaps.spec.ts could only assert that fixture DATA would
// trip each rule and noted the gate itself was "verified by inspection". Now that the rules
// are in lib/validate.ts we can run the real gate against the same fixtures.

type Fixture = {
  name: string;
  expect: Record<string, unknown>;
  editor: { path: Pt[]; closed: boolean; cameras: ValCam[] };
};
const maps = (fixtures as unknown as { maps: Fixture[] }).maps;

describe("blockingMessage() — the real save gate, against every fixture", () => {
  for (const f of maps) {
    it(`${f.name}`, () => {
      const msg = blockingMessage(f.editor as ValInput);
      if (f.expect.block === null) {
        expect(msg, `${f.name} must be savable`).toBeNull();
      } else if (typeof f.expect.block === "string") {
        expect(msg).toBe(f.expect.block);
      }
      if (typeof f.expect.block_contains === "string") {
        expect(msg, `${f.name} must be blocked`).not.toBeNull();
        expect(msg).toContain(f.expect.block_contains);
      }
    });
  }

  it("names the exact off-path field, so the operator knows what to re-place", () => {
    const f = maps.find((m) => m.name === "counting-point-off-path")!;
    expect(blockingMessage(f.editor as ValInput)).toContain(f.expect.off_path_field as string);
  });
});

describe("steps() — WI-11 checklist agrees with the gate", () => {
  // The checklist claiming "ready" while 儲存 refuses would be worse than no checklist.
  for (const f of maps) {
    it(`${f.name}: all steps done <=> gate passes`, () => {
      const input = f.editor as ValInput;
      const st = steps(input, true);
      const allDone = st.every((s) => s.done);
      const gateOk = blockingMessage(input) === null;
      // Zero cameras is the one legitimate asymmetry: the gate has nothing left to check but
      // the operator still has work, so step 4 stays open regardless of what the gate says.
      if (input.cameras.length) expect(allDone).toBe(gateOk);
      else expect(allDone).toBe(false);
    });
  }

  it("step 2 counts the track points and step 3 the cameras", () => {
    const f = maps.find((m) => m.name === "clean-loop-full-coverage")!;
    const st = steps(f.editor as ValInput, true);
    expect(st[1].detail).toContain(String(f.editor.path.length));
    expect(st[2].detail).toContain(String(f.editor.cameras.length));
  });

  it("reports an un-imported floor plan as the only open step when nothing else is drawn", () => {
    const st = steps({ path: [], closed: true, cameras: [] }, false);
    expect(st[0].done).toBe(false);
    expect(st.filter((s) => s.done)).toHaveLength(0);
  });

  it("surfaces auto-seeded spans once everything else is complete (WI-12)", () => {
    const f = maps.find((m) => m.name === "clean-loop-full-coverage")!;
    const withAuto: ValInput = {
      ...(f.editor as ValInput),
      cameras: f.editor.cameras.map((c, i) => (i === 0 ? { ...c, span_auto: true } : c)),
    };
    const step4 = steps(withAuto, true)[3];
    expect(step4.done).toBe(true); // an auto span is complete data, just unconfirmed
    expect(step4.detail).toContain("自動預設");
    expect(step4.detail).toContain(withAuto.cameras[0].id);
  });
});

describe("cameraProblems() — per-camera detail", () => {
  const g = new TrackGeometry(
    (maps.find((m) => m.name === "clean-loop-full-coverage")!.editor.path as Pt[]),
    true,
  );

  it("a table camera with no span and no table_id reports both", () => {
    const problems = cameraProblems({ id: "cam_x", role: "table" }, g);
    expect(problems).toContain("缺視野範圍");
    expect(problems).toContain("缺桌號");
  });

  it("a source camera is never asked for a table_id", () => {
    const problems = cameraProblems({ id: "cam_k", role: "source" }, g);
    expect(problems).not.toContain("缺桌號");
  });

  it("a fully specified camera has no problems", () => {
    const f = maps.find((m) => m.name === "clean-loop-full-coverage")!;
    for (const c of f.editor.cameras) expect(cameraProblems(c, g)).toEqual([]);
  });
});
