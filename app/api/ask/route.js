import { rateLimit, tooMany } from "../../../lib/rate-limit";
// TODO: send recognized text + recipe + current step to Claude; return command or answer.
export async function POST(req) {
  if (!rateLimit(req, { limit: 60, windowMs: 3600_000 })) return tooMany();
  const body = await req.json().catch(() => ({}));
  return Response.json({ type: "answer", text: "Not implemented yet.", echo: body?.text ?? null });
}
