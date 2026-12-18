import { describe, expect, it } from "vitest";
import { TOAST_MESSAGES, toastMessage, withToast } from "./toast";

describe("toast keys", () => {
  it("maps known keys to fixed messages", () => {
    expect(toastMessage("task-added")).toBe(TOAST_MESSAGES["task-added"]);
    expect(toastMessage("saved")).toBe("Saved");
  });

  it("ignores unknown keys, so a link cannot show made-up text", () => {
    expect(toastMessage("You won a prize")).toBeNull();
    expect(toastMessage("constructor")).toBeNull();
    expect(toastMessage("")).toBeNull();
    expect(toastMessage(null)).toBeNull();
  });
});

describe("withToast", () => {
  it("adds the key to an address without a query", () => {
    expect(withToast("/projects/p1", "task-added")).toBe("/projects/p1?toast=task-added");
  });

  it("keeps the other query values and the anchor", () => {
    expect(withToast("/projects/p1?tab=tasks#board", "task-added")).toBe("/projects/p1?tab=tasks&toast=task-added#board");
  });

  it("replaces an earlier toast key", () => {
    expect(withToast("/clients?toast=saved", "client-added")).toBe("/clients?toast=client-added");
  });
});
