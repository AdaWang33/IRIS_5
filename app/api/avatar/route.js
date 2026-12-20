import { rateLimit, tooMany } from "../../../lib/rate-limit";
// Pre-render a signing clip: POST { text } -> Sign-Speak generation job. GET ?id= polls it.
const BASE = "https://api.sign-speak.com/v1/sign/generations";
function headers() {
  return { Authorization: `Bearer ${process.env.SIGN_SPEAK_API_KEY}`, "Content-Type": "application/json" };
}
export async function POST(req) {
  if (!rateLimit(req, { limit: 30, windowMs: 3600_000 })) return tooMany();
  if (!process.env.SIGN_SPEAK_API_KEY) return Response.json({ error: "SIGN_SPEAK_API_KEY not set" }, { status: 500 });
  const { text } = await req.json().catch(() => ({}));
  if (!text) return Response.json({ error: "text required" }, { status: 400 });
  const res = await fetch(BASE, {
    method: "POST", headers: headers(),
    body: JSON.stringify({ model: "slg.3.md", input: { text }, avatar: "default-female" }),
  });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}
export async function GET(req) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "id required" }, { status: 400 });
  const res = await fetch(`${BASE}/${id}`, { headers: headers() });
  return Response.json(await res.json().catch(() => ({})), { status: res.status });
}
