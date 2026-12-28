"use client";

// Reference signing videos made by Sign-Speak's avatar, and a check of what IRIS reads
// from them. Each video plays into a live IRIS session the same way the camera does in
// the app, so a good result here means the pipeline works and the signing is what matters.
//
// Budget: each phrase is rendered once (about $0.40 per minute of video, these are a few
// seconds each). Ids are kept in data/test-clips.json, or on this device until committed.

import { useEffect, useRef, useState } from "react";
import saved from "@/data/test-clips.json";
import { SignSession, type CallStatus } from "@/lib/client/signSession";
import { btnPrimary, btnSoft, card } from "./screens";

const PHRASES = ["Next step", "Back", "How much salt should I add?"];
const LOCAL_KEY = "signchef.testClips.v1";

// Avatar clips are only 0.65-1.96s, too short for IRIS to segment and
// finalize even with the existing short lead-in/tail waits. Hold the first frame
// (letting the data channel open), play at half speed, and hold the last
// frame before stop-slr. The final caption is timed from stop-slr, so
// the 8s result timeout armed after it needs no extension.
// Padding must duplicate frames, not just wait: a paused/ended video
// element's captureStream may emit no frames during the hold, so IRIS
// still receives only the ~1s clip. The read path therefore draws the
// video onto a canvas and streams canvas.captureStream(30), redrawing
// the current frame at ~30fps through the lead-in hold, the half-speed
// playback, and the tail hold. Streamed totals are ~4.8s (Back),
// ~5.8s (Next step) and ~7.4s (salt question) - each at least 3s of
// real frames.
const IRIS_LEAD_IN_MS = 1500;
const IRIS_TAIL_MS = 2000;
const IRIS_PLAYBACK_RATE = 0.5;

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
  const videos = useRef<Record<string, HTMLVideoElement | null>>({});
  const sessRef = useRef<SignSession | null>(null);
  const finalRef = useRef<((t: string, c: number | null) => void) | null>(null);

  // Ids made earlier on this device but not committed yet.
  useEffect(() => {
    try {
      const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, string>;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved ids once after mount
      setClips((c) => {
        const next = { ...c };
        for (const p of PHRASES) if (!next[p].id && local[p]) next[p] = { id: local[p], state: "ready" };
        return next;
      });
    } catch {
      /* nothing saved */
    }
    return () => sessRef.current?.close();
  }, []);

  const setClip = (p: string, c: Clip) => setClips((all) => ({ ...all, [p]: c }));

  const render = async (p: string) => {
    setClip(p, { id: null, state: "rendering", note: "Asking Sign-Speak…" });
    try {
      const res = await fetch("/api/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: p }),
      });
      const job = await res.json().catch(() => ({}));
      if (!res.ok || !job.id) throw new Error(job?.error?.message ?? job?.error ?? `HTTP ${res.status}`);
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const g = await fetch(`/api/avatar?id=${encodeURIComponent(job.id)}`).then((r) => r.json());
        setClip(p, { id: null, state: "rendering", note: `Rendering (${g.status ?? "…"})` });
        if (g.status === "completed") {
          const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}");
          localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...local, [p]: job.id }));
          setClip(p, { id: job.id, state: "ready" });
          return;
        }
        if (g.status === "failed" || g.status === "canceled") throw new Error(`Sign-Speak says ${g.status}`);
      }
      throw new Error("Timed out");
    } catch (e) {
      setClip(p, { id: null, state: "error", note: e instanceof Error ? e.message : String(e) });
    }
  };

  /** Play the clip into a live IRIS session (as if it were the camera) and collect the text. */
  const read = async (p: string) => {
    const v = videos.current[p];
    if (!v) return;
    setError(null);
    setBusy(p);
    setLive("");
    let stopDraw: (() => void) | undefined;
    try {
      v.muted = true;
      v.currentTime = 0;
      await v.play();
      v.pause();
      v.currentTime = 0;
      // Canvas stream at native resolution: the draw loop runs from before
      // connect through the lead-in hold, half-speed playback and tail
      // hold, redrawing the current frame at ~30fps so held first/last
      // frames are duplicated into the stream as real frames.
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth || 640;
      canvas.height = v.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      const draw = () => { try { ctx?.drawImage(v, 0, 0, canvas.width, canvas.height); } catch { /* frame not ready yet */ } };
      draw();
      const drawTimer = setInterval(draw, 1000 / 30);
      stopDraw = () => clearInterval(drawTimer);
      const capture = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream?.(30);
      if (!capture || !capture.getVideoTracks().length) throw new Error("This browser can't feed a video to IRIS. Use Chrome or Edge.");

      sessRef.current?.close();
      const done = new Promise<{ text: string; confidence: number | null }>((resolve) => {
        finalRef.current = (text, confidence) => resolve({ text, confidence });
      });
      const s = new SignSession("search", capture, {
        status: (st, info) => {
          console.debug("[test-videos] status", st, info);
          setStatus(st);
          if (st === "error") setError(info?.message ?? "Sign-Speak stopped the session.");
        },
        interim: (t) => { console.debug("[test-videos] interim", t); setLive(t); },
        final: (t, c) => { console.debug("[test-videos] final", t, c); finalRef.current?.(t, c); },
      });
      sessRef.current = s;
      await s.connect();
      s.startRecognition(); // held until the session is admitted
      await new Promise<void>((resolve) => {
        const go = () => {
          if (s.closed) return resolve();
          // Wait until admitted (status "live") before playing, so no signing is missed.
          if ((statusRef.current ?? "") !== "live") return void setTimeout(go, 200);
          setTimeout(() => {
            v.playbackRate = IRIS_PLAYBACK_RATE;
          v.play().catch(() => {});
            v.onended = () => resolve();
          }, IRIS_LEAD_IN_MS);
        };
        go();
      });
      await new Promise((r) => setTimeout(r, IRIS_TAIL_MS));
      s.stopRecognition();
      stopDraw?.();
      const result = await Promise.race([
        done,
        new Promise<{ text: string; confidence: number | null }>((r) => setTimeout(() => r({ text: "(no result in 8 s)", confidence: null }), 8000)),
      ]);
      s.close();
      sessRef.current = null;
      setReadings((all) => ({
        ...all,
        [p]: [{ text: result.text || "(nothing recognized)", confidence: result.confidence, at: new Date().toLocaleTimeString() }, ...(all[p] ?? [])],
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      stopDraw?.();
      v.playbackRate = 1; // restore normal preview speed
      setBusy(null);
      setLive("");
    setStatus("off");
    }
  };

  const statusRef = useRef<CallStatus | "off">("off");
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const newIds = Object.fromEntries(
    PHRASES.filter((p) => clips[p].id && clips[p].id !== (saved as Record<string, string>)[p]).map((p) => [p, clips[p].id]),
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-3xl font-black">IRIS test videos</h1>
      <p className="mt-1 max-w-3xl text-stone-700">
        Sign-Speak&rsquo;s avatar signs each phrase. <b>Read with IRIS</b> plays the video into a live IRIS session, exactly where your camera
        would go in the app, and shows the text IRIS reads. Use the videos as a reference for your own signing, then try yourself on{" "}
        <a className="underline" href="/translate">
          /translate
        </a>
        .
      </p>
      {error && <p className="mt-3 rounded-xl bg-red-100 p-3 text-red-800">{error}</p>}

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        {PHRASES.map((p) => {
          const c = clips[p];
          return (
            <section key={p} className={`${card} flex flex-col gap-3 p-4`}>
              <h2 className="text-xl font-black">&ldquo;{p}&rdquo;</h2>
              {c.id ? (
                <video
                  ref={(el) => {
                    videos.current[p] = el;
                  }}
                  src={`/api/avatar/video?id=${encodeURIComponent(c.id)}`}
                  controls
                  playsInline
                  muted
                  className="aspect-video w-full rounded-xl bg-amber-100"
                />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-amber-100 p-3 text-center text-stone-600">
                  {c.state === "rendering" ? c.note : c.state === "error" ? `Failed: ${c.note}` : "No video yet"}
                </div>
              )}
              {c.id ? (
                <button className={btnPrimary} onClick={() => read(p)} disabled={busy !== null}>
                  {busy === p ? (status === "live" ? "IRIS is reading…" : "Connecting…") : "Read with IRIS"}
                </button>
              ) : (
                <button className={btnSoft} onClick={() => render(p)} disabled={c.state === "rendering"}>
                  {c.state === "rendering" ? "Making the video…" : "Make the video"}
                </button>
              )}
              {busy === p && <p className="min-h-6 font-mono text-sm">{live || "…"}</p>}
              <ul className="space-y-1">
                {(readings[p] ?? []).map((r, i) => (
                  <li key={i} className="text-sm">
                    <span className="font-bold">IRIS read: {r.text}</span>
                    <span className="text-stone-500">
                      {" "}
                      {r.confidence !== null ? `· ${Math.round(r.confidence * 100)}%` : ""} · {r.at}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {Object.keys(newIds).length > 0 && (
        <section className={`${card} mt-5 p-4`}>
          <h2 className="font-bold">New video ids (send these to Claude so they&rsquo;re saved for everyone)</h2>
          <pre className="mt-2 overflow-auto rounded-lg bg-stone-900 p-3 text-xs text-yellow-100">{JSON.stringify(newIds, null, 2)}</pre>
        </section>
      )}
    </main>
  );
}
