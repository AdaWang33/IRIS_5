import "server-only";

export const SIGN_SPEAK_BASE = "https://api.sign-speak.com/v1";

export const MODELS = {
  recognition: "iris.5.glance",
  interim: "iris.5.glimpse",
  generation: "slg.3.md",
  avatar: "default-female",
};

export function signSpeakHeaders(beta?: string[]): HeadersInit {
  const h: Record<string, string> = {
    Authorization: `Bearer ${process.env.SIGN_SPEAK_API_KEY}`,
    "Content-Type": "application/json",
  };
  if (beta?.length) h["Sign-Speak-Beta"] = beta.join(",");
  return h;
}

export const missingKey = () => Response.json({ error: "SIGN_SPEAK_API_KEY not set" }, { status: 500 });
