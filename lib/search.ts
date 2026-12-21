import type { Recipe } from "./recipe";

/** Finds the built-in recipe that best matches what the cook signed or typed. */
export function findRecipe(recipes: Recipe[], text: string): Recipe | null {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let best: Recipe | null = null;
  let bestScore = 0;
  for (const r of recipes) {
    const title = r.title.toLowerCase().match(/[a-z]+/g) ?? [];
    let score = 0;
    for (const w of words) {
      if (w.length > 2 && title.some((t) => t === w || t === `${w}s` || `${t}s` === w)) score += 2;
      else if (r.keywords.includes(w)) score += 1;
    }
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}
