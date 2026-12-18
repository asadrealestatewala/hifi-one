import { describe, expect, it } from "vitest";
import { readTaskView } from "./task-view";

describe("task view choice", () => {
  it("accepts the three views and falls back to the board", () => {
    expect(readTaskView("list")).toBe("list");
    expect(readTaskView("timeline")).toBe("timeline");
    expect(readTaskView("board")).toBe("board");
    expect(readTaskView("calendar")).toBe("board");
    expect(readTaskView(undefined)).toBe("board");
  });
});
