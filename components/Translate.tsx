"use client";

// Bare test of Sign-Speak IRIS: your camera, and the English it reads from your signing.
// Video goes to Sign-Speak only between Start and Stop (recognition is billed by the minute).

import { useCallback, useEffect, useRef, useState } from "react";
import { SignSession, cameraErrorMessage, closeCamera, openCamera, type CallStatus } from "@/lib/client/signSession";
import { btnPrimary, btnSoft, card } from "./screens";

const MAX_TRY_MS = 30_000; // a single try stops itself after 30 s
const IDLE_CLOSE_MS = 120_000; // hang up after 2 min with no try

type Result = { text: string; confidence: number | null; seconds: number };

export default function Translate() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const camRef = useRef<MediaStream | null>(null);
  const sessRef = useRef<SignSession | null>(null);
  const tryRef = useRef<{ start: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const idleRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [camOn, setCamOn] = useState(false);
  const [status, setStatus] = useState<CallStatus | "off">("off");
  const [queue, setQueue] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [waitingFinal, setWaitingFinal] = useState(false);
  const [interim, setInterim] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState<string | null>(null);

  const hangUp = useCallback(() => {
    if (idleRef.current) clearTimeout(idleRef.current);
    if (tryRef.current) clearTimeout(tryRef.current.timer);
    tryRef.current = null;
    sessRef.current?.close();
    sessRef.current = null;
    setRecording(false);
    setWaitingFinal(false);
    setStatus("off");
  }, []);

  const armIdle = useCallback(() => {
    if (idleRef.current) clearTimeout(idleRef.current);
    idleRef.current = setTimeout(hangUp, IDLE_CLOSE_MS);
  }, [hangUp]);

  const cameraOff = useCallback(() => {
    hangUp();
    closeCamera(camRef.current);
    camRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
  }, [hangUp]);

  useEffect(() => cameraOff, [cameraOff]);

  const cameraOn = async () => {
    setError(null);
    try {
      const cam = await openCamera();
      camRef.current = cam;
      if (videoRef.current) {
        // The preview gets its own copy so it keeps showing while nothing is sent.
        videoRef.current.srcObject = new MediaStream(cam.getVideoTracks().map((t) => t.clone()));
        await videoRef.current.play().catch(() => {});
      }
      cam.getVideoTracks()[0].enabled = false;
      setCamOn(true);
    } catch (e) {
      setError(cameraErrorMessage(e));
    }
  };

  const ensureSession = async (): Promise<SignSession | null> => {
    if (sessRef.current) return sessRef.current;
    if (!camRef.current) return null;
    const s = new SignSession("search", camRef.current, {
      status: (st, info) => {
        setStatus(st);
        if (st === "waiting") setQueue(info?.queuePosition ?? null);
        if (st === "error") setError(info?.message ?? "Sign-Speak stopped the session.");
        if (st === "ended" || st === "error") {
          sessRef.current = null;
          setRecording(false);
          setWaitingFinal(false);
        }
      },
      interim: setInterim,
      final: (text, confidence) => {
        const t = tryRef.current;
        tryRef.current = null;
        s.setVideoSending(false);
        setRecording(false);
        setWaitingFinal(false);
        setInterim("");
        setResults((r) => [
          { text: text || "(nothing recognized)", confidence, seconds: t ? Math.round((performance.now() - t.start) / 100) / 10 : 0 },
          ...r,
        ]);
        armIdle();
      },
    });
    sessRef.current = s;
    try {
      await s.connect();
      return s;
    } catch (e) {
      sessRef.current = null;
      setStatus("error");
      setError(e instanceof Error ? e.message : "Couldn't connect to Sign-Speak.");
      return null;
    }
  };

  const stop = useCallback(() => {
    const s = sessRef.current;
    if (!s || !tryRef.current) return;
    clearTimeout(tryRef.current.timer);
    s.stopRecognition();
    setRecording(false);
    setWaitingFinal(true);
  }, []);

  const start = async () => {
    setError(null);
    if (idleRef.current) clearTimeout(idleRef.current);
    const s = await ensureSession();
    if (!s) return;
    setInterim("");
    s.setVideoSending(true);
    s.startRecognition(); // held until Sign-Speak admits the session
    tryRef.current = { start: performance.now(), timer: setTimeout(stop, MAX_TRY_MS) };
    setRecording(true);
  };

  const statusText =
    status === "off"
      ? "Not connected (connects when you press Start)"
      : status === "connecting"
        ? "Connecting to Sign-Speak…"
        : status === "waiting"
          ? `Waiting for a free slot${queue ? ` (#${queue})` : ""}…`
          : status === "live"
            ? "Connected"
            : status === "ended"
              ? "Disconnected"
              : "Error";

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <h1 className="text-3xl font-serif font-medium">IRIS translation test</h1>
      <p className="mt-1 text-muted">
        Turn on the camera, press <b>Start</b>, sign, then press <b>Stop</b>. Video goes to Sign-Speak only between Start and Stop.
      </p>
      {error && <p className="mt-3 rounded-xl bg-[#f6e3dc] p-3 text-[#8f3b22]">{error}</p>}

      <div className="mt-5 grid gap-5 md:grid-cols-[3fr_2fr]">
        <div>
          <div
            className={`relative overflow-hidden rounded-2xl border bg-[#2d2d2a] ${
              recording ? "border-terracotta ring-4 ring-terracotta-soft/30" : "border-line"
            }`}
          >
            <video ref={videoRef} muted playsInline className="aspect-video w-full -scale-x-100 object-cover" />
            {recording && (
              <div className="absolute top-2 left-2 rounded-full bg-terracotta px-3 py-1 text-sm font-semibold text-white">● Sending to IRIS</div>
            )}
            {!camOn && <div className="absolute inset-0 flex items-center justify-center text-lg font-semibold text-white">Camera off</div>}
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            {!camOn ? (
              <button className={`${btnPrimary} text-xl`} onClick={cameraOn}>
                Turn on camera
              </button>
            ) : recording ? (
              <button className={`${btnPrimary} text-xl`} onClick={stop}>
                ■ Stop
              </button>
            ) : (
              <button className={`${btnPrimary} text-xl`} onClick={start} disabled={waitingFinal || status === "connecting"}>
                {waitingFinal ? "Reading…" : "● Start"}
              </button>
            )}
            {camOn && (
              <button className={btnSoft} onClick={cameraOff}>
                Turn off camera
              </button>
            )}
          </div>
          <p className="mt-2 text-sm text-muted">{statusText}</p>
        </div>

        <div className="space-y-4">
          <section className={`${card} p-4`} aria-live="polite">
            <div className="text-xs font-medium tracking-wider text-muted">LIVE</div>
            <div className="mt-1 min-h-16 text-2xl font-semibold">{interim || (recording ? "…" : "—")}</div>
          </section>
          <section className={`${card} p-4`}>
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium tracking-wider text-muted">FINAL TRANSLATIONS</div>
              {results.length > 0 && (
                <button className="text-sm underline" onClick={() => setResults([])}>
                  Clear
                </button>
              )}
            </div>
            {results.length === 0 ? (
              <p className="mt-2 text-muted">Nothing yet.</p>
            ) : (
              <ol className="mt-2 space-y-3">
                {results.map((r, i) => (
                  <li key={results.length - i} className="border-b border-line pb-2 last:border-0">
                    <div className="text-xl font-semibold">{r.text}</div>
                    <div className="text-sm text-muted">
                      {r.confidence !== null ? `confidence ${Math.round(r.confidence * 100)}% · ` : ""}
                      {r.seconds}s
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
