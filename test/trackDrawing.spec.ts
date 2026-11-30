import { describe, it, expect } from "vitest";
import type { Pt } from "../src/lib/trackGeometry";
import { createEditorState } from "../src/components/editor/editorState";
import { useEditorHistory } from "../src/components/editor/useEditorHistory";
import { useTrackOps } from "../src/components/editor/useTrackOps";
import { constrainAngle, useTrackDrawing } from "../src/components/editor/useTrackDrawing";

function setup() {
  const state = createEditorState();
  const history = useEditorHistory(state);
  const drawing = useTrackDrawing(state, useTrackOps(state), history);
  const click = (p: Pt, shift = false) => drawing.drawDown({ p, k: 1 }, shift);
  return { state, drawing, click };
}

describe("constrainAngle (Shift)", () => {
  it("locks a nearly horizontal run to horizontal", () => {
    const [x, y] = constrainAngle([100, 100], [300, 108]);
    expect(x).toBeCloseTo(300, 6);
    expect(y).toBeCloseTo(100, 6);
  });

  it("locks a nearly vertical run to vertical", () => {
    const [x, y] = constrainAngle([100, 100], [93, 400]);
    expect(x).toBeCloseTo(100, 6);
    expect(y).toBeCloseTo(400, 6);
  });

  it("locks a diagonal run to 45°", () => {
    const [x, y] = constrainAngle([0, 0], [100, 90]);
    expect(x).toBeCloseTo(y, 6);
  });
});

describe("drawing the track in one mode", () => {
  it("clicking empty map adds corners; Shift squares the new run", () => {
    const { state, click } = setup();
    click([100, 100]);
    click([300, 106], true);
    expect(state.path.value).toHaveLength(2);
    expect(state.path.value[1][1]).toBeCloseTo(100, 6);
  });

  it("pressing on a placed corner grabs it for dragging instead of adding a point", () => {
    const { state, click } = setup();
    click([100, 100]);
    click([300, 100]);
    const drag = click([302, 101]);
    expect(drag).toEqual({ kind: "vertex", i: 1 });
    expect(state.path.value).toHaveLength(2);
  });

  it("clicking the start point closes the loop and finishes drawing", () => {
    const { state, click } = setup();
    for (const p of [[100, 100], [300, 100], [300, 300]] as Pt[]) click(p);
    click([104, 98]);
    expect(state.path.value).toHaveLength(3);
    expect(state.tool.value).toBe("edit");
  });

  it("a double-click finishes with exactly one new corner", () => {
    const { state, drawing, click } = setup();
    for (const p of [[100, 100], [300, 100]] as Pt[]) click(p);
    click([300, 300]); // first press of the double-click
    click([300, 300]); // second press lands on the corner just placed
    drawing.finishDraw();
    expect(state.path.value).toHaveLength(3);
    expect(state.tool.value).toBe("edit");
  });

  it("dragging a corner with Shift keeps it square to the previous corner", () => {
    const { state, drawing, click } = setup();
    for (const p of [[100, 100], [300, 100], [300, 300]] as Pt[]) click(p);
    const [x] = drawing.vertexTarget(2, [310, 280], true);
    expect(x).toBeCloseTo(300, 6);
  });
});
