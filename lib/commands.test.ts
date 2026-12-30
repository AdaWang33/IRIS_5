import { describe, expect, it } from "vitest";
import { parseCommand, parseDuration } from "./commands";
import { findRecipe } from "./search";
import recipes from "../data/recipes.json";
import type { Recipe } from "./recipe";

describe("parseCommand", () => {
  it.each([
    ["Next.", "next"], ["NEXT STEP", "next"], ["go back", "back"], ["again", "repeat"],
    ["ingredients", "ingredients"], ["Stop timer", "timer_cancel"], ["Finish cooking", "finished"], ["bye bye", null], ["FINISHED", null],
  ])("%s -> %s", (text, kind) => expect(parseCommand(text)?.kind ?? null).toBe(kind));

  it("reads timers", () => {
    expect(parseCommand("Timer five minutes")).toEqual({ kind: "timer_start", seconds: 300 });
    expect(parseCommand("set timer 10 min")).toEqual({ kind: "timer_start", seconds: 600 });
  });

  it("leaves questions to Claude", () => {
    expect(parseCommand("How much salt?")).toBeNull();
    expect(parseCommand("what heat")).toBeNull();
  });

  it("parses durations", () => expect(parseDuration("an hour")).toBe(3600));
});

describe("findRecipe", () => {
  const list = recipes as Recipe[];
  it.each([
    ["PANCAKES", "pancakes"], ["EGG BREAKFAST", "eggs"], ["PASTA DINNER", "pasta"], ["fried rice", "fried-rice"], ["avocado dip", "guacamole"],
  ])("%s -> %s", (text, id) => expect(findRecipe(list, text)?.id).toBe(id));
  it("returns null for unknown dishes", () => expect(findRecipe(list, "chocolate cake")).toBeNull());
});

describe("recipes", () => {
  it("every recipe has prep and cook steps", () => {
    for (const r of recipes as Recipe[]) {
      expect(r.steps.some((s) => s.phase === "prep")).toBe(true);
      expect(r.steps.some((s) => s.phase === "cook")).toBe(true);
      // prep steps come first
      const firstCook = r.steps.findIndex((s) => s.phase === "cook");
      expect(r.steps.slice(firstCook).every((s) => s.phase === "cook")).toBe(true);
    }
  });
});
