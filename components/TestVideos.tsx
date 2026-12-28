"use client";

// Reference signing videos made by Sign-Speak's avatar, and a check of what IRIS reads
// from them. Each video plays into a live IRIS session the same way the camera does in
// the app, so a good result here means the pipeline works and the signing is what matters.
// Budget: each phrase is rendered once (about $0.40 per minute of video, these are a few
// seconds each). Sources are kept in data/test-clips.json, or on this device until committed.
//
// The committed clips are local, frame-duplicated extensions of the original avatar
// renders (public/test-videos/*.mp4, 720x512, 30fps): every frame duplicated (0.5x
// slowdown), first frame duplicated for a 1.5s lead-in, last frame duplicated for a
// 2s tail. Originals were 0.65-1.95s; extended files are 4.8s (Back), 5.77s
// (Next step) and 7.4s (salt question), so the player shows true extended durations
// and no extra lead/tail holds or slowdown are needed at read time by default.
// Regenerating with "Make the video" replaces a clip with a fresh, unextended
// slggen render (stored on this device); use ?rate=0.5&lead=1500&tail=2000 for those.
//
// Experiment without a deploy via URL query parameters on /test-videos:
//   ?rate=0.75            playbackRate (default 1)
//   ?lead=1500&tail=2000  extra held-frame lead-in / tail in ms (default 0 / 0)
//   ?purpose=cook         SignSession purpose: search (default) | cook | spike-sad
//   ?width=1280&height=720  canvas size, video letterboxed to fit (default native)
//   ?loop=3               repeat the clip N times during playback (default 1)
// A debug log panel below shows timestamped status/interim/final/activity/raw
// events and the effective parameters of the last run, no devtools needed.
import { useEffect, useRef, useState } from "react";
import saved from "@/data/test-clips.json";
import { SignSession, type CallStatus } from "@/lib/client/signSession";
import { btnPrimary, btnSoft, card } from "./screens";

const PHRASES = ["Next step", "Back", "How much salt should I add?"];
// v2: ignore v1 ids so the committed extended local clips are not overridden
// by stale slggen ids saved on this device.
const LOCAL_KEY = "signchef.testClips.v2";

type Purpose = "cook" | "search" | "spike-sad";
type IrisParams = {
  rate: number;
  lead: number;
  tail: number;
  purpose: Purpose;
  width: number; // 0 = native videoWidth
  height: number; // 0 = native videoHeight
  loop: number;
};
const DEFAULT_PARAMS: IrisParams = {
  rate: 1,
  lead: 0,
  tail: 0,
  purpose: "search",
  width: 0,
  height: 0,
  loop: 1,
};

function numParam(q: URLSearchParams, key: string, fallback: number, min: number, max: number) {
  const raw = q.get(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// Read window.location directly instead of useSearchParams so this page needs
// no Suspense boundary; params are re-read on every run.
function parseParams(): IrisParams {
  if (typeof window === "undefined") return DEFAULT_PARAMS;
  const q = new URLSearchParams(window.location.search);
  const purposeRaw = q.get("purpose");
  const purpose: Purpose =
    purposeRaw === "cook" || purposeRaw === "search" || purposeRaw === "spike-sad"
      ? purposeRaw
      : DEFAULT_PARAMS.purpose;
  return {
    rate: numParam(q, "rate", DEFAULT_PARAMS.rate, 0.1, 2),
    lead: Math.round(numParam(q, "lead", DEFAULT_PARAMS.lead, 0, 10000)),
    tail: Math.round(numParam(q, "tail", DEFAULT_PARAMS.tail, 0, 10000)),
    purpose,
    width: Math.round(numParam(q, "width", 0, 0, 3840)),
    height: Math.round(numParam(q, "height", 0, 0, 3840)),
    loop: Math.round(numParam(q, "loop", DEFAULT_PARAMS.loop, 1, 10)),
  };
}

function describeParams(p: IrisParams) {
  const size = p.width || p.height ? `${p.width || "native"}x${p.height || "native"}` : "native";
  return `rate=${p.rate} lead=${p.lead}ms tail=${p.tail}ms purpose=${p.purpose} canvas=${size} loop=${p.loop}`;
}

// Committed clips are local paths; regenerated clips are slggen video ids.
function srcFor(id: string) {
  return id.startsWith("/") ? id : `/api/avatar/video?id=${encodeURIComponent(id)}`;
}

type Clip = { id: string | null; state: "none" | "rendering" | "ready" | "error"; note?: string };
type Reading = { text: string; confidence: number | null; at: string };

export default function TestVideos() {
  const [clips, setClips] = useState<Record<string, Clip>>(() =>
    Object.fromEntries(
      PHRASES.map((p) => {
        const id = (saved as Record<string, string>)[p] ?? null;
        return [p, { id, state: id ? "ready" : "none" }];
      }),
    ),
  );
  const [readings, setReadings] = useState<Record<string, Reading[]>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const [status, setStatus] = useState<CallStatus | "off">("off");
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useState<IrisParams>(DEFAULT_PARAMS);
  const [lastRun, setLastRun] = useState<string>("(no run yet)");
  const [logLines, setLogLines] = useState<string[]>([]);
  const videos = useRef<Record<string, HTMLVideoElement | null>>({});
  const sessRef = useRef<SignSession | null>(null);
  const finalRef = useRef<((t: string, c: number | null) => void) | null>(null);

  function log(msg: string) {
    const stamp = new Date().toISOString().slice(11, 23);
    setLogLines((prev) => [...prev.slice(-199), `${stamp} ${msg}`]);
  }

  // Ids made earlier on this device but not committed yet, plus URL params.
  useEffect(() => {
    const p = parseParams();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read URL params once after mount
    setParams(p);
    log(`params ${describeParams(p)} (defaults rate=1 lead=0 tail=0 purpose=search canvas=native loop=1)`);
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, string>;
      setClips((c) => {
        const next = { ...c };
        for (const [phrase, id] of Object.entries(local)) {
          if (next[phrase] && id) next[phrase] = { id, state: "ready" };
        }
        return next;
      });
    } catch {
      /* keep committed clips */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  async function makeVideo(phrase: string) {
    setBusy(phrase);
    setError(null);
    setClips((c) => ({ ...c, [phrase]: { id: c[phrase]?.id ?? null, state: "rendering" } }));
    log(`make-video start "${phrase}" (regeneration replaces the extended local clip with an unextended slggen render)`);
    try {
      const r = await fetch("/api/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: phrase }),
      });
      const j = (await r.json()) as { videoId?: string; error?: string };
      if (!r.ok || !j.videoId) throw new Error(j.error ?? "The video could not be made.");
      setClips((c) => ({ ...c, [phrase]: { id: j.videoId!, state: "ready" } }));
      log(`make-video ready "${phrase}" id=${j.videoId}`);
      try {
        const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, string>;
        local[phrase] = j.videoId;
        localStorage.setItem(LOCAL_KEY, JSON.stringify(local));
      } catch {
        /* device storage is a convenience */
      }
    } catch (e) {
      setClips((c) => ({
        ...c,
        [phrase]: { id: c[phrase]?.id ?? null, state: "error", note: e instanceof Error ? e.message : "Failed" },
      }));
      log(`make-video error "${phrase}": ${e instanceof Error ? e.message : "Failed"}`);
    } finally {
      setBusy(null);
    }
  }

  async function readWithIris(phrase: string) {
    const video = videos.current[phrase];
    if (!video || busy) return;
    const p = parseParams();
    setParams(p);
    setBusy(phrase);
    setError(null);
    setLive("");
    sessRef.current?.stop();
    const started = Date.now();
    const runDesc = `"${phrase}" src=${video.currentSrc || video.src} native=${video.videoWidth}x${video.videoHeight} duration=${video.duration?.toFixed(2)}s ${describeParams(p)}`;
    setLastRun(runDesc);
    log(`run start ${runDesc}`);
    try {
      video.pause();
      video.muted = true;
      video.currentTime = 0;
      video.playbackRate = p.rate;
      await new Promise<void>((resolve) => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener("canplay", () => resolve(), { once: true });
      });
      // Padding must duplicate frames, not just wait: a paused/ended video
      // element's captureStream may emit no frames during a hold. Draw the
      // video onto a canvas and stream canvas.captureStream(30), redrawing
      // the current frame at ~30fps through any lead hold, playback, and
      // tail hold. The extended local files already bake in 1.5s/2s
      // duplicated-frame padding, so default lead/tail are 0 and rate is 1.
      const canvas = document.createElement("canvas");
      canvas.width = p.width || video.videoWidth || 720;
      canvas.height = p.height || video.videoHeight || 512;
      const ctx = canvas.getContext("2d")!;
      let drawing = true;
      const draw = () => {
        if (!drawing) return;
        // Letterbox: scale to fit the canvas, centered on black.
        const vw = video.videoWidth || canvas.width;
        const vh = video.videoHeight || canvas.height;
        const scale = Math.min(canvas.width / vw, canvas.height / vh);
        const dw = Math.round(vw * scale);
        const dh = Math.round(vh * scale);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(video, Math.round((canvas.width - dw) / 2), Math.round((canvas.height - dh) / 2), dw, dh);
        requestAnimationFrame(draw);
      };
      draw();
      const stream = canvas.captureStream(30);
      log(`stream canvas=${canvas.width}x${canvas.height} captureStream(30)`);
      const result = new Promise<{ text: string; confidence: number | null }>((resolve) => {
        finalRef.current = (text, confidence) => resolve({ text, confidence });
      });
      const sess = new SignSession({
        purpose: p.purpose,
        onStatus: (s) => {
          setStatus(s);
          log(`status ${s}`);
        },
        onInterim: (t) => {
          setLive(t);
          log(`interim ${JSON.stringify(t)}`);
        },
        onFinal: (t, c) => {
          log(`final ${JSON.stringify(t)} confidence=${c}`);
          finalRef.current?.(t, c);
        },
        onActivity: (a) => log(`activity ${JSON.stringify(a)}`),
        onRenderStarted: () => log("renderStarted"),
        onRenderIdle: () => log("renderIdle"),
        onRaw: (msg) => {
          try {
            log(`raw ${JSON.stringify(msg).slice(0, 300)}`);
          } catch {
            log("raw (unserializable message)");
          }
        },
        onError: (m) => {
          setError(m);
          log(`error ${m}`);
        },
      });
      sessRef.current = sess;
      await sess.start(stream);
      log("session started; stop-slr is sent by stop() after playback + tail");
      if (p.lead > 0) {
        log(`lead hold ${p.lead}ms (first frame duplicated by draw loop)`);
        await new Promise((r) => setTimeout(r, p.lead));
      }
      for (let i = 1; i <= p.loop; i++) {
        video.currentTime = 0;
        video.playbackRate = p.rate;
        log(`play ${i}/${p.loop} at rate=${p.rate}`);
        await video.play();
        await Promise.race([
          new Promise<void>((resolve) => video.addEventListener("ended", () => resolve(), { once: true })),
          new Promise<void>((resolve) =>
            setTimeout(resolve, ((video.duration || 8) / p.rate) * 1000 + 5000),
          ),
        ]);
        log(`ended ${i}/${p.loop}`);
      }
      if (p.tail > 0) {
        log(`tail hold ${p.tail}ms (last frame duplicated by draw loop)`);
        await new Promise((r) => setTimeout(r, p.tail));
      }
      drawing = false;
      sess.stop();
      log("stop sent; waiting up to 8s for final");
      const got = await Promise.race([
        result,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
      if (!got) log("timeout: no final within 8s of stop");
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      setReadings((r) => ({
        ...r,
        [phrase]: [
          { text: got?.text ?? "(no result in 8 s)", confidence: got?.confidence ?? null, at: `${secs}s` },
          ...(r[phrase] ?? []),
        ],
      }));
      log(`run done in ${secs}s result=${JSON.stringify(got?.text ?? "(no result in 8 s)")}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "IRIS could not read the video.");
      log(`run error ${e instanceof Error ? e.message : "unknown"}`);
    } finally {
      sessRef.current?.stop();
      sessRef.current = null;
      setStatus("off");
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">Reference signing videos</h1>
        <p className="mt-1 text-sm text-stone-500">
          Avatar signing of known phrases, extended by duplicating frames (0.5x, 1.5s lead-in, 2s tail;
          4.8-7.4s at 720x512, 30fps). Read each with IRIS to check the recognition pipeline end to end.
          Override with URL params: ?rate=0.75, ?lead=1500&amp;tail=2000, ?purpose=cook, ?width=1280&amp;height=720,
          ?loop=3.
        </p>
      </div>
      <section className={`${card} p-4`} aria-label="Debug log">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Debug log</h2>
          <button type="button" className={btnSoft} onClick={() => setLogLines([])}>
            Clear log
          </button>
        </div>
        <p className="mt-1 font-mono text-[11px] text-stone-500">params: {describeParams(params)}</p>
        <p className="font-mono text-[11px] text-stone-500">last run: {lastRun}</p>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-stone-100 p-2 font-mono text-[11px] leading-relaxed text-stone-700">
          {logLines.length ? logLines.join("\n") : "(no events yet)"}
        </pre>
      </section>
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {PHRASES.map((phrase) => {
        const clip = clips[phrase];
        return (
          <section key={phrase} className={`${card} p-4`}>
            <h2 className="text-lg font-semibold">“{phrase}”</h2>
            {clip?.state === "ready" && clip.id ? (
              <video
                ref={(el) => {
                  videos.current[phrase] = el;
                }}
                src={srcFor(clip.id)}
                controls
                playsInline
                preload="auto"
                className="mt-3 aspect-video w-full rounded-xl bg-black object-contain"
              />
            ) : (
              <p className="mt-2 text-sm text-stone-500">
                {clip?.state === "rendering"
                  ? "The avatar is signing this now. It takes a minute or two."
                  : clip?.state === "error"
                    ? (clip.note ?? "That did not work. Try again.")
                    : "No video yet for this phrase."}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" className={btnSoft} disabled={busy !== null} onClick={() => void makeVideo(phrase)}>
                {clip?.state === "rendering" ? "Making…" : clip?.id ? "Make it again" : "Make the video"}
              </button>
              {clip?.state === "ready" && (
                <button type="button" className={btnPrimary} disabled={busy !== null} onClick={() => void readWithIris(phrase)}>
                  {busy === phrase ? "Reading…" : "Read with IRIS"}
                </button>
              )}
              {busy === phrase && status !== "off" && <span className="text-sm text-stone-500">{status}…</span>}
            </div>
            {busy === phrase && live && <p className="mt-2 text-sm italic text-stone-500">Hearing: {live}</p>}
            {(readings[phrase] ?? []).map((r, i) => (
              <p key={i} className="mt-2 text-sm">
                <span className="text-stone-500">IRIS read ({r.at}):</span> {r.text || "(nothing recognized)"}
                {r.confidence !== null && <span className="text-stone-400"> · {Math.round(r.confidence * 100)}%</span>}
              </p>
            ))}
          </section>
        );
      })}
    </div>
  );
}
