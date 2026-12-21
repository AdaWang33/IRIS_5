/**
 * Turns the English text that Sign-Speak recognized into a kitchen command.
 * Fast keyword rules run first in the browser; anything they can't place is
 * sent to /api/interpret, where Claude reads it against the recipe.
 */

export type Command =
  | { kind: "next" }
  | { kind: "back" }
  | { kind: "repeat" }
  | { kind: "ingredients" }
  | { kind: "steps" }
  | { kind: "timer_start"; seconds: number; label?: string }
  | { kind: "timer_pause" }
  | { kind: "timer_resume" }
  | { kind: "timer_cancel" }
  | { kind: "restart" }
  | { kind: "finished" }
  | { kind: "question"; text: string };

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45,
  sixty: 60, ninety: 90, half: 0.5, a: 1, an: 1,
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Finds a duration like "5 minutes", "ten min", "30 seconds", "an hour". */
export function parseDuration(text: string): number | null {
  const t = normalize(text);
  const m = t.match(/\b(\d+(?:\.\d+)?|[a-z-]+)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/);
  if (!m) return null;
  const raw = m[1];
  const n = /^\d/.test(raw) ? parseFloat(raw) : NUMBER_WORDS[raw];
  if (n === undefined || isNaN(n)) return null;
  const unit = m[2];
  if (unit.startsWith("h")) return Math.round(n * 3600);
  if (unit.startsWith("m")) return Math.round(n * 60);
  return Math.round(n);
}

const has = (t: string, words: string[]) => words.some((w) => new RegExp(`\\b${w}\\b`).test(t));

/** Returns a command, or null when the rules can't tell (ask Claude then). */
export function parseCommand(text: string): Command | null {
  const t = normalize(text);
  if (!t) return null;

  const timerWord = has(t, ["timer", "alarm", "clock", "remind"]);
  const duration = parseDuration(t);

  if (timerWord && has(t, ["stop", "cancel", "off", "end", "finish", "delete"])) return { kind: "timer_cancel" };
  if (timerWord && has(t, ["pause", "wait", "hold"])) return { kind: "timer_pause" };
  if (timerWord && has(t, ["resume", "continue", "unpause"])) return { kind: "timer_resume" };
  if (duration && (timerWord || has(t, ["set", "start", "wait", "count"]) || t.split(" ").length <= 3)) {
    return { kind: "timer_start", seconds: duration };
  }

  // Questions go to Claude, even if they contain a command word.
  if (/^(how|what|when|where|which|why|can|should|do|does|is|are)\b/.test(t) || text.includes("?")) return null;

  if (has(t, ["finished", "finish", "all done", "done cooking", "finish cooking"])) return { kind: "finished" };
  if (has(t, ["next", "continue", "forward", "done", "finished", "ready", "go on"])) return { kind: "next" };
  if (has(t, ["back", "previous", "before", "last step", "go back"])) return { kind: "back" };
  if (has(t, ["repeat", "again", "say again", "show again"])) return { kind: "repeat" };
  if (has(t, ["ingredients", "ingredient", "shopping", "list"])) return { kind: "ingredients" };
  if (has(t, ["steps", "all steps", "overview"])) return { kind: "steps" };
  if (has(t, ["start over", "restart", "beginning", "first step"])) return { kind: "restart" };

  return null;
}

export function describeCommand(c: Command): string {
  switch (c.kind) {
    case "next": return "Next step";
    case "back": return "Previous step";
    case "repeat": return "Show this step again";
    case "ingredients": return "Show ingredients";
    case "steps": return "Show all steps";
    case "timer_start": return `Start a ${formatDuration(c.seconds)} timer`;
    case "timer_pause": return "Pause timer";
    case "timer_resume": return "Resume timer";
    case "timer_cancel": return "Cancel timer";
    case "restart": return "Start over";
    case "finished": return "Finish cooking";
    case "question": return `Question: ${c.text}`;
  }
}

export function formatDuration(seconds: number): string {
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m ? `${h} hr ${m} min` : `${h} hr`;
  }
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s ? `${m} min ${s} sec` : `${m} min`;
  }
  return `${seconds} sec`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
