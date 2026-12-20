// Simple in-memory per-IP rate limit. Serverless instances are ephemeral, so this
// is a speed bump against casual abuse, not a hard quota. Hard caps live in the
// providers: Sign-Speak key credit allocation, Anthropic workspace spend limit.
const buckets = new Map();
export function rateLimit(req, { limit, windowMs }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const key = `${ip}:${limit}:${windowMs}`;
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) return false;
  hits.push(now);
  buckets.set(key, hits);
  return true;
}
export const tooMany = () => Response.json({ error: "rate_limited" }, { status: 429 });
