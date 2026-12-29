import { describe, expect, it } from "vitest";
import { evidenceInRecipe } from "./grounded";
const recipe = "Ingredients:\n- 1 teaspoon salt for the water\nSteps:\n1. [cook] Boil a big pot of water and add the salt.";
describe("evidenceInRecipe", () => {
  it("accepts verbatim recipe evidence", () => {
    expect(evidenceInRecipe("1 teaspoon salt for the water", recipe)).toBe(true);
    expect(evidenceInRecipe("Boil a big pot of water", recipe)).toBe(true);
  });
  it("rejects invented or empty evidence", () => {
    expect(evidenceInRecipe("2 tablespoons sugar", recipe)).toBe(false);
    expect(evidenceInRecipe(null, recipe)).toBe(false);
    expect(evidenceInRecipe("salt", recipe)).toBe(false);
  });
});
