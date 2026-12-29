import { describe, expect, it, vi } from "vitest";
import { dishLabel } from "../src/lib/dish";
import { drawSushiPlate } from "../src/lib/mapCanvasDraw";

describe("dishLabel", () => {
  it("shows the name, 未辨識 when no camera could tell, and nothing for old records", () => {
    expect(dishLabel({ dish: "d005", dish_name: "鮭魚" })).toBe("鮭魚");
    expect(dishLabel({ dish: "d005", dish_name: null })).toBe("d005");
    expect(dishLabel({ dish: "unknown", dish_name: null })).toBe("未辨識");
    expect(dishLabel({ dish: null, dish_name: null })).toBe("");
    expect(dishLabel({})).toBe("");
  });
});

describe("plate label on the map", () => {
  const drawn = (dish?: string) => {
    const fillText = vi.fn();
    const gradient = { addColorStop: () => undefined };
    const ctx = new Proxy({ fillText } as Record<string, unknown>, {
      get: (target, key: string) => target[key]
        ?? (key === "measureText" ? () => ({ width: 40 }) : key.startsWith("create") ? () => gradient : () => undefined),
    });
    drawSushiPlate(ctx as unknown as CanvasRenderingContext2D, [40, 40], "p_000012", "#f00", 1, false, false, dish);
    return fillText.mock.calls.map(call => call[0]);
  };
  it("adds the dish under the plate number", () => {
    expect(drawn("鮭魚")).toEqual(["p_000012", "鮭魚"]);
    expect(drawn("")).toEqual(["p_000012"]);
    expect(drawn()).toEqual(["p_000012"]);
  });
});
