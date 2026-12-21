import { HOUR, rateLimit, tooMany } from "@/lib/server/rate-limit";

const stars = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5 ? (v as number) : null);

// Saves ratings to the Supabase feedback table using the secret key (server-side only).
// RLS has no public policies on purpose: only this route can insert.
export async function POST(req: Request) {
  if (!rateLimit(req, { limit: 20, windowMs: HOUR })) return tooMany();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return Response.json({ error: "Supabase env not set" }, { status: 500 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const experience = stars(body.experience_rating);
  if (experience === null) return Response.json({ error: "experience_rating must be 1-5" }, { status: 400 });
  const res = await fetch(`${url}/rest/v1/feedback`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      experience_rating: experience,
      recipe_rating: stars(body.recipe_rating),
      recipe_id: typeof body.recipe_id === "string" ? body.recipe_id.slice(0, 64) : null,
      comment: typeof body.comment === "string" && body.comment.trim() ? body.comment.trim().slice(0, 2000) : null,
    }),
  });
  if (!res.ok) return Response.json({ error: "save_failed" }, { status: 502 });
  return Response.json({ ok: true }, { status: 201 });
}
