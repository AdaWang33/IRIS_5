import { describe, expect, it } from "vitest";
import { initialState, positionLabel, reducer, type State } from "./session";
import recipes from "../data/recipes.json";
import type { Recipe } from "./recipe";

const eggs = (recipes as Recipe[]).find((r) => r.id === "eggs")!; // 2 prep + 4 cook steps

function cooking(): State {
  let s = reducer(initialState, { type: "openRecipe", id: "eggs" });
  s = reducer(s, { type: "start" });
  return reducer(s, { type: "cameraReady", now: 1 });
}

describe("session", () => {
  it("starts cooking only after the camera is ready", () => {
    let s = reducer(initialState, { type: "openRecipe", id: "eggs" });
    s = reducer(s, { type: "start" });
    expect(s.screen).toBe("permission");
    s = reducer(s, { type: "cameraReady", now: 5 });
    expect(s.screen).toBe("cooking");
    expect(s.stats.startedAt).toBe(5);
  });

  it("shows Ready to cook between prep and cook, and BACK returns", () => {
    let s = cooking();
    s = reducer(s, { type: "next", recipe: eggs });
    expect(positionLabel(eggs, s)).toBe("Prep 2 of 2");
    s = reducer(s, { type: "next", recipe: eggs });
    expect(s.view).toBe("ready");
    s = reducer(s, { type: "back", recipe: eggs });
    expect(s.view).toBe("step");
    expect(s.step).toBe(1);
    s = reducer(s, { type: "next", recipe: eggs });
    s = reducer(s, { type: "next", recipe: eggs });
    expect(positionLabel(eggs, s)).toBe("Cook 1 of 4");
    s = reducer(s, { type: "back", recipe: eggs });
    expect(s.view).toBe("ready");
  });

  it("NEXT on the last step finishes; resume keeps progress", () => {
    let s = { ...cooking(), step: eggs.steps.length - 1 };
    s = reducer(s, { type: "next", recipe: eggs });
    expect(s.screen).toBe("finished");
    s = reducer(s, { type: "resume" });
    s = reducer(s, { type: "cameraReady", now: 99 });
    expect(s.screen).toBe("cooking");
    expect(s.step).toBe(eggs.steps.length - 1);
    expect(s.stats.startedAt).toBe(1);
  });

  it("BACK from Congratulations with the camera on goes straight to the last step", () => {
    let s = { ...cooking(), step: eggs.steps.length - 1 };
    s = reducer(s, { type: "finish", now: 50 });
    expect(s.screen).toBe("finished");
    expect(reducer(s, { type: "wake" }).mode).toBe("listening");
    s = reducer(s, { type: "backToCooking" });
    expect(s.screen).toBe("cooking");
    expect(s.step).toBe(eggs.steps.length - 1);
    expect(s.stats.endedAt).toBeNull();
    expect(reducer(initialState, { type: "backToCooking" }).screen).toBe("home");
  });

  it("only wakes while cooking and asleep", () => {
    expect(reducer(initialState, { type: "wake" }).mode).toBe("sleeping");
    const s = reducer(cooking(), { type: "wake" });
    expect(s.mode).toBe("listening");
    expect(reducer({ ...s, mode: "asking" }, { type: "wake" }).mode).toBe("asking");
  });

  it("counts questions and returns to sleep after the answer", () => {
    let s = reducer(cooking(), { type: "answer", question: "how much salt", text: "One pinch." });
    expect(s.mode).toBe("asking");
    expect(s.stats.questions).toBe(1);
    s = reducer(s, { type: "answerDone" });
    expect(s.mode).toBe("sleeping");
  });
});
