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
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SignSession } from "@/lib/client/signSession";
import savedClips from "@/data/test-clips.json";
import { btnPrimary, btnSoft, card } from "./screens";

const PHRASES = [
  { text: "Next step", meaning: "Asks for the next step of the recipe" },
  { text: "Back", meaning: "Asks to go back a step" },
  { text: "How much salt should I add?", meaning: "A free-form cooking question" },
  { text: "5 mins", meaning: "States a duration of five minutes" },
  { text: "Set up the timer", meaning: "Asks to set up a timer" },
  { text: "Go back to previous step", meaning: "Asks to go back to the previous step" },
  { text: "Finish cooking", meaning: "Says cooking is finished" },
  { text: "What is the capital of France?", meaning: "Off-topic question (should be refused)" },

  
];

// v2: ignore v1 ids so the committed extended local clips are not overridden
// by stale slggen ids saved on this device.
const LOCAL_KEY = "signchef.testClips.v2";

type Purpose = "cook" | "search" | "spike-sad";
type IrisParams = {
  rate: number;
  lead: number;
  tail: number;
  purpose: Purpose;
  width: number;
  height: number;
  loop: number;
};
const DEFAULT_PARAMS: IrisParams = { rate: 1, lead: 0, tail: 0, purpose: "search", width: 0, height: 0, loop: 1 };

function numParam(q: URLSearchParams, key: string, fallback: number, min: number, max: number) {
  const raw = q.get(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

// Read window.location directly instead of useSearchParams so this page needs
// no Suspense boundary; params are re-read on every run.
function parseParams(): IrisParams {
  if (typeof window === "undefined") return DEFAULT_PARAMS;
  const q = new URLSearchParams(window.location.search);
  const pr = q.get("purpose");
  return {
    rate: numParam(q, "rate", DEFAULT_PARAMS.rate, 0.1, 2),
    lead: Math.round(numParam(q, "lead", DEFAULT_PARAMS.lead, 0, 10000)),
    tail: Math.round(numParam(q, "tail", DEFAULT_PARAMS.tail, 0, 10000)),
    purpose: pr === "cook" || pr === "search" || pr === "spike-sad" ? pr : DEFAULT_PARAMS.purpose,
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

type ClipState = { videoId?: string; rendering?: boolean; error?: string; reading?: string; interim?: string };

export default function TestVideos() {
  const [clips, setClips] = useState<Record<string, ClipState>>(() =>
    Object.fromEntries(PHRASES.map((p) => [p.text, { videoId: (savedClips as Record<string, string>)[p.text] }])),
  );
  const [params, setParams] = useState<IrisParams>(DEFAULT_PARAMS);
  const [lastRun, setLastRun] = useState("(no run yet)");
  const [logLines, setLogLines] = useState<string[]>([]);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  function log(msg: string) {
    const stamp = new Date().toISOString().slice(11, 23);
    setLogLines((prev) => [...prev.slice(-199), `${stamp} ${msg}`]);
  }

  useEffect(() => {
    const p = parseParams();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read URL params once after mount
    setParams(p);
    log(`params ${describeParams(p)} (defaults rate=1 lead=0 tail=0 purpose=search canvas=native loop=1)`);
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, string>;
      setClips((prev) => {
        const next = { ...prev };
        for (const [text, videoId] of Object.entries(local)) if (videoId) next[text] = { ...next[text], videoId };
        return next;
      });
    } catch { /* no saved clips */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  function remember(text: string, videoId: string) {
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, string>;
      local[text] = videoId;
      localStorage.setItem(LOCAL_KEY, JSON.stringify(local));
    } catch { /* storage unavailable */ }
  }

  async function render(text: string) {
    setClips((p) => ({ ...p, [text]: { ...p[text], rendering: true, error: undefined } }));
    log(`make-video start "${text}" (regeneration replaces the extended local clip with an unextended slggen render)`);
    try {
      const start = await fetch("/api/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const started = await start.json();
      if (!start.ok) throw new Error(started.error ?? "The avatar could not start.");
      const id = started.videoId as string;
      for (let i = 0; i < 60; i++) {
        const r = await fetch(`/api/avatar?id=${encodeURIComponent(id)}`);
        const j = await r.json();
        if (j.status === "completed") {
          setClips((p) => ({ ...p, [text]: { videoId: id } }));
          remember(text, id);
          log(`make-video ready "${text}" id=${id}`);
          return;
        }
        if (j.status === "failed") throw new Error("The avatar render failed. Try again.");
        await new Promise((res) => setTimeout(res, 5000));
      }
      throw new Error("The avatar is taking too long. Try again.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Something went wrong.";
      setClips((p) => ({ ...p, [text]: { ...p[text], rendering: false, error: msg } }));
      log(`make-video error "${text}": ${msg}`);
    }
  }

  // Play the clip into an IRIS session and show what it reads.
  async function read(text: string) {
    const video = videoRefs.current[text];
    if (!video) return;
    const p = parseParams();
    setParams(p);
    const runDesc = `"${text}" src=${video.currentSrc || video.src} native=${video.videoWidth}x${video.videoHeight} duration=${video.duration?.toFixed(2)}s ${describeParams(p)}`;
    setLastRun(runDesc);
    log(`run start ${runDesc}`);
    setClips((prev) => ({ ...prev, [text]: { ...prev[text], reading: "Connecting…", interim: undefined } }));
    let session: SignSession | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (reading: string) => {
      if (timer) clearTimeout(timer);
      session?.close();
      setClips((prev) => ({ ...prev, [text]: { ...prev[text], reading, interim: undefined } }));
      log(`run finish reading=${JSON.stringify(reading)}`);
    };
    try {
      video.pause();
      video.currentTime = 0;
      video.playbackRate = p.rate;
      await new Promise<void>((resolve) => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener("canplay", () => resolve(), { once: true });
      });
      // Stream through a canvas redrawn on every animation frame, so held
      // frames are duplicated into the stream during any lead/tail hold (a
      // paused video element's captureStream may emit nothing). The extended
      // local files already bake in 1.5s/2s duplicated-frame padding, so the
      // default lead/tail are 0 and rate is 1; the draw loop stays as a
      // frame guarantee and enables width/height letterboxing.
      const canvas = document.createElement("canvas");
      canvas.width = p.width || video.videoWidth || 720;
      canvas.height = p.height || video.videoHeight || 512;
      const ctx = canvas.getContext("2d")!;
      let drawing = true;
      const draw = () => {
        if (!drawing) return;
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
      const capture = canvas.captureStream(30);
      log(`stream canvas=${canvas.width}x${canvas.height} captureStream(30)`);
      session = new SignSession(p.purpose, capture, {
        status: (s) => log(`status ${s}`),
        interim: (t) => {
          log(`interim ${JSON.stringify(t)}`);
          setClips((prev) => ({ ...prev, [text]: { ...prev[text], interim: t } }));
        },
        final: (t) => {
          log(`final ${JSON.stringify(t)}`);
          finish(`IRIS read: ${t || "(nothing recognized)"}`);
        },
        activity: (state) => log(`activity ${state}`),
        renderStarted: () => log("renderStarted"),
        renderIdle: () => log("renderIdle"),
        avatarStream: () => log("avatarStream"),
        raw: (ev, at) => {
          try { log(`raw at=${at} ${JSON.stringify(ev).slice(0, 300)}`); } catch { log("raw (unserializable)"); }
        },
      });
      await session.connect();
      log("session connected");
      session.startRecognition();
      log("startRecognition sent");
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
          new Promise<void>((resolve) => setTimeout(resolve, ((video.duration || 8) / p.rate) * 1000 + 5000)),
        ]);
        log(`ended ${i}/${p.loop}`);
      }
      if (p.tail > 0) {
        log(`tail hold ${p.tail}ms (last frame duplicated by draw loop)`);
        await new Promise((r) => setTimeout(r, p.tail));
      }
      drawing = false;
      session.stopRecognition();
      log("stopRecognition sent; waiting up to 8s for final");
      timer = setTimeout(() => { log("timeout: no final within 8s"); finish("IRIS read: (no result in 8 s)"); }, 8000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "IRIS could not read the video.";
      log(`run error ${msg}`);
      finish(msg);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-6 pt-8 pb-16">
      <Link href="/" className="w-fit rounded-lg px-2 py-1 text-sm text-muted hover:bg-mint-hover hover:text-ink">
        ← SignChef home
      </Link>

      <header>
        <p className="text-xs font-medium tracking-wider text-brand">SIGN TESTS</p>
        <h1 className="mt-1 font-serif text-4xl leading-tight text-ink">Reference signing videos</h1>
        <p className="mt-3 text-muted">
          Each video is the avatar signing a known phrase. Press <span className="font-medium text-ink">Read with IRIS</span> to
          send it through the same recognition the cooking screen uses. If IRIS reads these correctly, the pipeline works and
          any trouble is in how a phrase is signed to the camera.
        </p>
      </header>

      <div className="rounded-2xl bg-mint px-5 py-4 text-sm text-forest">
        Clips are slowed to half speed with a 1.5 s lead-in and a 2 s tail, at 720×512 and 30 fps (4.8 to 7.4 s long).
      </div>

      {PHRASES.map((phrase) => {
        const clip = clips[phrase.text] ?? {};
        return (
          <section key={phrase.text} className={`${card} p-5`}>
            <h2 className="font-serif text-2xl text-ink">“{phrase.text}”</h2>
            <p className="mt-0.5 text-sm text-muted">{phrase.meaning}</p>
            {clip.videoId ? (
              <video
                ref={(el) => { videoRefs.current[phrase.text] = el; }}
                src={srcFor(clip.videoId)}
                controls
                playsInline
                preload="auto"
                className="mt-4 aspect-video w-full rounded-xl bg-forest object-contain"
              />
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                No video yet. Making one takes a minute or two.
              </p>
            )}
            {clip.error && <p className="mt-3 text-sm text-red-700">{clip.error}</p>}
            {clip.interim && <p className="mt-3 text-sm italic text-muted">Hearing: {clip.interim}</p>}
            {clip.reading && (
              <p className="mt-3 rounded-xl bg-mint px-4 py-2.5 text-sm font-medium text-forest">{clip.reading}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {clip.videoId && (
                <button type="button" className={btnPrimary} onClick={() => void read(phrase.text)}>Read with IRIS</button>
              )}
              <button type="button" className={btnSoft} disabled={clip.rendering} onClick={() => void render(phrase.text)}>
                {clip.rendering ? "Making…" : clip.videoId ? "Make it again" : "Make the video"}
              </button>
            </div>
          </section>
        );
      })}

      <details className={`${card} p-5`} aria-label="Debug log">
        <summary className="cursor-pointer text-sm font-medium text-ink">Debug log</summary>
        <p className="mt-3 text-xs text-muted">
          Override with URL params: ?rate=0.75, ?lead=1500&amp;tail=2000, ?purpose=cook, ?width=1280&amp;height=720, ?loop=3.
        </p>
        <p className="mt-2 font-mono text-[11px] text-muted">params: {describeParams(params)}</p>
        <p className="font-mono text-[11px] text-muted">last run: {lastRun}</p>
        <pre className="mt-2 max-h-64 overflow-auto p-3 text-[11px] leading-relaxed whitespace-pre-wrap break-all text-muted">
          {logLines.length ? logLines.join(String.fromCharCode(10)) : "(no events yet)"}
        </pre>
        <button type="button" className={`${btnSoft} mt-3`} onClick={() => setLogLines([])}>Clear log</button>
      </details>
    </main>
  );
}
