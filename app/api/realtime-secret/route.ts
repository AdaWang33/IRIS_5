import { HOUR, rateLimit, tooMany } from "@/lib/server/rate-limit";
import { MODELS, SIGN_SPEAK_BASE, missingKey, signSpeakHeaders } from "@/lib/server/signspeak";

type Purpose = "cook" | "search" | "spike-sad";

/**
 * Mints a one-session Sign-Speak client secret. The secret key never reaches the browser.
 * - cook: recognition + live avatar (ask mode answers are signed in the same call)
 * - search: recognition only, for the home page "Sign it" button
 * - spike-sad: recognition with Sign Activity Detection (preview), for the wake spike
 */
export async function POST(req: Request) {
  if (!rateLimit(req, { limit: 10, windowMs: HOUR })) return tooMany();
  if (!process.env.SIGN_SPEAK_API_KEY) return missingKey();

  const body = (await req.json().catch(() => ({}))) as { purpose?: Purpose; avatar?: string };
  const purpose: Purpose = body.purpose === "search" || body.purpose === "spike-sad" ? body.purpose : "cook";

  const slr: Record<string, unknown> = {
    model: MODELS.recognition,
    fps: 15,
    interim: { model: MODELS.interim, rate_hz: 2 },
  };
  if (purpose === "spike-sad") slr.sign_activity_detection = { enabled: true, autotrigger: true };

  const session: Record<string, unknown> =
    purpose === "cook"
      ? { modalities: ["slr", "slg"], slr, slg: avatarConfig(body.avatar) }
      : { modalities: ["slr"], slr };

  const res = await fetch(`${SIGN_SPEAK_BASE}/realtime/client_secrets`, {
    method: "POST",
    headers: signSpeakHeaders(purpose === "spike-sad" ? ["sign-activity-detection"] : undefined),
    body: JSON.stringify({ expires_after_seconds: 60, session }),
  });
  const data = await res.json().catch(() => ({}));
  return Response.json(data, { status: res.status });
}

/** The cook's chosen signer. v2 avatars can sit on a warm solid backdrop that matches the app. */
function avatarConfig(choice: unknown): Record<string, unknown> {
  const avatar = typeof choice === "string" && /^[\w-]{1,64}$/.test(choice) ? choice : MODELS.avatar;
  return avatar.startsWith("v2-") ? { avatar, background: "solid", background_color: "#F5F1EB" } : { avatar };
}
