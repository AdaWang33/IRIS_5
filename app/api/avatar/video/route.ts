import { SIGN_SPEAK_BASE, missingKey, signSpeakHeaders } from "@/lib/server/signspeak";

// Streams a finished avatar clip through our own site. Sign-Speak's download link is
// short-lived and on another origin; served from here, the test page can also feed the
// clip into a live IRIS session (video.captureStream needs a same-origin video).
export async function GET(req: Request) {
  if (!process.env.SIGN_SPEAK_API_KEY) return missingKey();
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[\w-]+$/.test(id)) return Response.json({ error: "id required" }, { status: 400 });

  const gen = await fetch(`${SIGN_SPEAK_BASE}/sign/generations/${encodeURIComponent(id)}`, { headers: signSpeakHeaders() });
  const data = (await gen.json().catch(() => ({}))) as { status?: string; output?: { url?: string; mime_type?: string } };
  if (!gen.ok || data.status !== "completed" || !data.output?.url) {
    return Response.json({ error: "clip_not_ready", status: data.status ?? gen.status }, { status: 404 });
  }
  const file = await fetch(data.output.url);
  if (!file.ok || !file.body) return Response.json({ error: "download_failed" }, { status: 502 });
  const headers: Record<string, string> = {
    "Content-Type": data.output.mime_type ?? "video/mp4",
    "Cache-Control": "private, max-age=600",
  };
  const length = file.headers.get("Content-Length");
  if (length) headers["Content-Length"] = length;
  return new Response(file.body, { headers });
}
