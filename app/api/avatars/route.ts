import { HOUR, rateLimit, tooMany } from "@/lib/server/rate-limit";
import { SIGN_SPEAK_BASE, missingKey, signSpeakHeaders } from "@/lib/server/signspeak";

// Lists Sign-Speak's signing avatars (free to list) so the cook can pick who signs to them.
export async function GET(req: Request) {
  if (!rateLimit(req, { limit: 60, windowMs: HOUR })) return tooMany();
  if (!process.env.SIGN_SPEAK_API_KEY) return missingKey();
  const res = await fetch(`${SIGN_SPEAK_BASE}/avatars?limit=50`, { headers: signSpeakHeaders() });
  const data = (await res.json().catch(() => ({}))) as {
    data?: { id: string; name?: string; preview_url?: string | null }[];
  };
  if (!res.ok) return Response.json({ error: "avatars_unavailable" }, { status: 502 });
  const avatars = (data.data ?? []).map((a) => ({ id: a.id, name: a.name ?? a.id, preview: a.preview_url ?? null }));
  return Response.json({ avatars }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
