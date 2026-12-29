const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Evidence must be a verbatim (normalized) quote from the recipe text. No evidence, no answer. */
export function evidenceInRecipe(evidence: string | null, recipeText: string): boolean {
  if (!evidence) return false;
  const e = norm(evidence);
  return e.length >= 8 && norm(recipeText).includes(e);
}
export const OFF_TOPIC = "I can only answer about this recipe.";
export const NOT_IN_RECIPE = "That is not in this recipe.";
