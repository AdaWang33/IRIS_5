import { rateLimit, tooMany } from "../../../lib/rate-limit";
// Mints a one-session Sign-Speak client secret. The secret key never reaches the browser.
export async function POST(req) {
  if (!rateLimit(req, { limit: 10, windowMs: 3600_000 })) return tooMany();
  const key = process.env.SIGN_SPEAK_API_KEY;
  if (!key) return Response.json({ error: "SIGN_SPEAK_API_KEY not set" }, { status: 500 });
  const res = await fetch("https://api.sign-speak.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      expires_after_seconds: 60,
      session: {
        modalities: ["slr", "slg"],
        slr: { model: "iris.5.glance", fps: 15, interim: { model: "iris.5.glimpse", rate_hz: 2 } },
        slg: { avatar: "default-female" },
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  return Response.json(data, { status: res.status });
}
