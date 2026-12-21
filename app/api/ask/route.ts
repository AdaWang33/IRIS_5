import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { HOUR, rateLimit, tooMany } from "@/lib/server/rate-limit";
import { CLAUDE_MODEL, claude } from "@/lib/server/claude";
import recipes from "@/data/recipes.json";
import { recipeAsText, type Recipe } from "@/lib/recipe";

const Reply = z.object({
  kind: z.enum([
    "next", "back", "repeat", "ingredients", "timer_start", "timer_cancel", "finished",
    "answer", "unclear",
  ]),
  timer_seconds: z.number().int().nullable(),
  answer: z.string().nullable(),
});

// Kept short on purpose: the Anthropic workspace has a $20/month cap.
const SYSTEM = `You help a Deaf cook in SignChef. You get English text that a sign language recognizer read from their ASL. It may be rough.
Pick one:
- a command: next, back, repeat, ingredients, timer_start (set timer_seconds; use the step's suggested time if none given), timer_cancel, finished (done cooking)
- answer: a question about the recipe or cooking. Put the reply in "answer": at most 25 words, plain English that signs well, exact amounts and times from the recipe.
- unclear: too garbled; "answer" asks them to sign again.
Use null for fields that don't apply.`;

export async function POST(req: Request) {
  if (!rateLimit(req, { limit: 60, windowMs: HOUR })) return tooMany();
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "ANTHROPIC_API_KEY not set" }, { status: 500 });

  const body = (await req.json().catch(() => null)) as { text?: string; recipeId?: string; stepIndex?: number } | null;
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 300) : "";
  const recipe = (recipes as Recipe[]).find((r) => r.id === body?.recipeId);
  if (!text || !recipe) return Response.json({ error: "text and recipeId required" }, { status: 400 });

  const i = Math.min(Math.max(0, Number(body?.stepIndex) || 0), recipe.steps.length - 1);
  const step = recipe.steps[i];
  const context = `${recipeAsText(recipe)}\nCurrent step ${i + 1}: ${step.text}${
    step.timerSeconds ? ` (suggested timer ${step.timerSeconds} s)` : ""
  }`;

  try {
    const res = await claude().messages.parse({
      model: CLAUDE_MODEL,
      max_tokens: 1024,
      output_config: { effort: "low", format: zodOutputFormat(Reply) },
      system: SYSTEM,
      messages: [{ role: "user", content: `<recipe>\n${context}\n</recipe>\n<signed>${text}</signed>` }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) {
      return Response.json({ kind: "unclear", timer_seconds: null, answer: "Sorry, please sign that again." });
    }
    return Response.json(res.parsed_output);
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return tooMany();
    if (err instanceof Anthropic.APIError) {
      // Shows in Vercel's function logs. The message names the problem (bad key, model, credit), never the key.
      console.error("Claude API error", err.status, err.message);
      return Response.json({ error: `assistant_${err.status ?? "error"}` }, { status: 502 });
    }
    console.error("ask failed", err);
    return Response.json({ error: "assistant_error" }, { status: 500 });
  }
}
