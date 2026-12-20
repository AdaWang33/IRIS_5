import { rateLimit, tooMany } from "../../../lib/rate-limit";
// Saves ratings to Supabase feedback table using the secret key (server-side only).
export async function POST(req) {
  if (!rateLimit(req, { limit: 20, windowMs: 3600_000 })) return tooMany();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return Response.json({ error: "Supabase env not set" }, { status: 500 });
  const body = await req.json().catch(() => ({}));
  const res = await fetch(`${url}/rest/v1/feedback`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({
      experience_rating: body.experience_rating ?? null,
      recipe_rating: body.recipe_rating ?? null,
      recipe_id: body.recipe_id ?? null,
      comment: body.comment ?? null,
    }),
  });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}
