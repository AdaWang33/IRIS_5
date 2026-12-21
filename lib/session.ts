import type { Recipe } from "./recipe";

/**
 * The SignChef session state machine. Every screen and every teammate codes
 * against these states and actions. Pure functions, so they are unit tested.
 *
 * Screens: home → inspire → recipe → permission → cooking → finished → feedback → results → home
 * While cooking, `mode` is: sleeping (camera on, nothing sent) → listening (after the wake sign,
 * video sent to Sign-Speak) → thinking (asking Claude) → asking (full-screen avatar answer) → sleeping.
 */

export type Screen = "home" | "inspire" | "recipe" | "permission" | "cooking" | "finished" | "feedback" | "results";
export type Mode = "sleeping" | "listening" | "thinking" | "asking";
/** What the cooking screen shows: a step, the "ready to cook?" break between phases, or the ingredients. */
export type View = "step" | "ready" | "ingredients";

export type Stats = { startedAt: number; endedAt: number | null; timers: number; questions: number; commands: number };

export type State = {
  screen: Screen;
  recipeId: string | null;
  step: number;
  view: View;
  mode: Mode;
  /** Live caption of what the cook is signing. */
  caption: string;
  heard: { text: string; action: string } | null;
  answer: { question: string; text: string } | null;
  stats: Stats;
  rating: { experience: number; recipe: number; comment: string } | null;
  /** Note shown on the inspiration page, e.g. when a search found nothing. */
  inspireNote: string | null;
};

export type Action =
  | { type: "home" }
  | { type: "inspire"; note?: string }
  | { type: "openRecipe"; id: string }
  | { type: "start" }
  | { type: "cameraReady"; now: number }
  | { type: "cameraDenied" }
  | { type: "next"; recipe: Recipe }
  | { type: "back"; recipe: Recipe }
  | { type: "show"; view: View }
  | { type: "finish"; now: number }
  | { type: "resume" }
  /** BACK from Congratulations while the camera is still on: straight back to the last step. */
  | { type: "backToCooking" }
  | { type: "toFeedback" }
  | { type: "feedbackDone"; rating: State["rating"] }
  | { type: "wake" }
  | { type: "caption"; text: string }
  | { type: "sleep" }
  | { type: "heard"; text: string; action: string; command?: boolean; timer?: boolean }
  | { type: "thinking" }
  | { type: "answer"; question: string; text: string }
  | { type: "answerDone" };

export const initialState: State = {
  screen: "home",
  recipeId: null,
  step: 0,
  view: "step",
  mode: "sleeping",
  caption: "",
  heard: null,
  answer: null,
  stats: { startedAt: 0, endedAt: null, timers: 0, questions: 0, commands: 0 },
  rating: null,
  inspireNote: null,
};

const lastPrepIndex = (r: Recipe) => r.steps.findLastIndex((s) => s.phase === "prep");

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "home":
      return { ...initialState };
    case "inspire":
      return { ...s, screen: "inspire", inspireNote: a.note ?? null };
    case "openRecipe":
      return { ...s, screen: "recipe", recipeId: a.id };
    case "start":
      return { ...s, screen: "permission" };
    case "cameraDenied":
      return { ...s, screen: "permission" };
    case "cameraReady":
      // A fresh start resets progress; resuming from "finished" keeps it.
      if (s.screen === "permission" && s.stats.startedAt === 0) {
        return {
          ...s,
          screen: "cooking",
          step: 0,
          view: "step",
          mode: "sleeping",
          stats: { ...initialState.stats, startedAt: a.now },
        };
      }
      return { ...s, screen: "cooking", mode: "sleeping" };

    case "next": {
      const r = a.recipe;
      const lastPrep = lastPrepIndex(r);
      if (s.view === "ingredients") return { ...s, view: "step", answer: null };
      if (s.view === "ready") return { ...s, view: "step", step: lastPrep + 1, answer: null };
      if (s.step === lastPrep && lastPrep < r.steps.length - 1) return { ...s, view: "ready", answer: null };
      if (s.step >= r.steps.length - 1) return { ...s, screen: "finished", mode: "sleeping", answer: null, stats: { ...s.stats, endedAt: Date.now() } };
      return { ...s, step: s.step + 1, view: "step", answer: null };
    }
    case "back": {
      const r = a.recipe;
      if (s.view === "ingredients") return { ...s, view: "step", answer: null };
      if (s.view === "ready") return { ...s, view: "step", step: lastPrepIndex(r), answer: null };
      if (s.step === lastPrepIndex(r) + 1 && s.step > 0) return { ...s, view: "ready", answer: null };
      return { ...s, step: Math.max(0, s.step - 1), view: "step", answer: null };
    }
    case "show":
      return { ...s, view: a.view, answer: null };
    case "finish":
      return { ...s, screen: "finished", mode: "sleeping", answer: null, caption: "", stats: { ...s.stats, endedAt: a.now } };
    case "resume":
      return { ...s, screen: "permission" };
    case "backToCooking":
      return s.screen === "finished"
        ? { ...s, screen: "cooking", mode: "sleeping", caption: "", stats: { ...s.stats, endedAt: null } }
        : s;
    case "toFeedback":
      return { ...s, screen: "feedback" };
    case "feedbackDone":
      return { ...s, screen: "results", rating: a.rating };

    case "wake":
      return (s.screen === "cooking" || s.screen === "finished") && s.mode === "sleeping" ? { ...s, mode: "listening", caption: "" } : s;
    case "caption":
      return { ...s, caption: a.text };
    case "sleep":
      return { ...s, mode: "sleeping", caption: "" };
    case "heard":
      return {
        ...s,
        heard: { text: a.text, action: a.action },
        mode: s.mode === "asking" ? s.mode : "sleeping",
        caption: "",
        stats: {
          ...s.stats,
          commands: s.stats.commands + (a.command ? 1 : 0),
          timers: s.stats.timers + (a.timer ? 1 : 0),
        },
      };
    case "thinking":
      return { ...s, mode: "thinking" };
    case "answer":
      return {
        ...s,
        mode: "asking",
        answer: { question: a.question, text: a.text },
        heard: { text: a.question, action: "Answered your question" },
        stats: { ...s.stats, questions: s.stats.questions + 1 },
      };
    case "answerDone":
      return { ...s, mode: "sleeping" };
  }
}

/** "Prep 2 of 3" style label for the current position. */
export function positionLabel(r: Recipe, s: State): string {
  if (s.view === "ready") return "Prep done";
  const step = r.steps[s.step];
  const list = r.steps.filter((x) => x.phase === step.phase);
  return `${step.phase === "prep" ? "Prep" : "Cook"} ${list.indexOf(step) + 1} of ${list.length}`;
}
