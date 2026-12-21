import { HOUR, rateLimit, tooMany } from "@/lib/server/rate-limit";
import { MODELS, SIGN_SPEAK_BASE, missingKey, signSpeakHeaders } from "@/lib/server/signspeak";

// Pre-rendered signing clips for recipe steps.
// POST { text } starts a generation job. It is used only by scripts/prerender-avatars.mjs,
// once per recipe step (budget rule: never render per user or per session).
// GET ?id= returns the job, with a fresh short-lived video URL once it is complete.
const BASE = `${SIGN_SPEAK_BASE}/sign/generations`;

export async function POST(req: Request) {
  if (!rateLimit(req, { limit: 30, windowMs: HOUR })) return tooMany();
  if (!process.env.SIGN_SPEAK_API_KEY) return missingKey();
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text || typeof text !== "string" || text.length > 1000) {
    return Response.json({ error: "text required (max 1000 chars)" }, { status: 400 });
  }
  const res = await fetch(BASE, {
    method: "POST",
    headers: signSpeakHeaders(),
    body: JSON.stringify({ model: MODELS.generation, input: { text }, avatar: MODELS.avatar }),
  });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}

export async function GET(req: Request) {
  if (!process.env.SIGN_SPEAK_API_KEY) return missingKey();
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[\w-]+$/.test(id)) return Response.json({ error: "id required" }, { status: 400 });
  const res = await fetch(`${BASE}/${encodeURIComponent(id)}`, { headers: signSpeakHeaders() });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}
