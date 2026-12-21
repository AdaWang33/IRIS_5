export type Phase = "prep" | "cook";

export type Step = {
  phase: Phase;
  text: string;
  /** Suggested timer for this step, in seconds, if the step involves waiting. */
  timerSeconds?: number | null;
};

export type Recipe = {
  id: string;
  title: string;
  servings: string;
  minutes: number;
  /** Words people might sign or type to find this recipe. */
  keywords: string[];
  ingredients: string[];
  steps: Step[];
};

export const phaseSteps = (r: Recipe, phase: Phase) => r.steps.filter((s) => s.phase === phase);

/** Position of a step inside its phase, e.g. "Prep 2 of 3". */
export function phasePosition(r: Recipe, index: number) {
  const step = r.steps[index];
  const list = phaseSteps(r, step.phase);
  return { phase: step.phase, n: list.indexOf(step) + 1, of: list.length };
}

export function recipeAsText(r: Recipe): string {
  return [
    `Title: ${r.title} (${r.servings})`,
    "Ingredients:",
    ...r.ingredients.map((i) => `- ${i}`),
    "Steps:",
    ...r.steps.map((s, i) => `${i + 1}. [${s.phase}] ${s.text}`),
  ].join("\n");
}
