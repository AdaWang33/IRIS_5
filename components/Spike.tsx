"use client";

// Go/no-go tests for the risky parts of SignChef, run by a signer on a real device.
// Each test writes numbers into one results object that can be copied into the team doc.
// Keep tests short: recognition costs about $0.05/min and each connect uses one of the
// 10 session secrets per hour.

import { useCallback, useEffect, useRef, useState } from "react";
import { SignSession, cameraErrorMessage, closeCamera, openCamera, type CallStatus } from "@/lib/client/signSession";
import { WakeDetector, type WakeFrame } from "@/lib/client/wake";
import { parseCommand } from "@/lib/commands";
import { btnPrimary, btnSoft, card } from "./screens";

const COMMANDS: { sign: string; expect: string }[] = [
  { sign: "NEXT", expect: "next" },
  { sign: "BACK", expect: "back" },
  { sign: "REPEAT / AGAIN", expect: "repeat" },
  { sign: "INGREDIENTS", expect: "ingredients" },
  { sign: "TIMER 5 MINUTES", expect: "timer_start" },
  { sign: "STOP TIMER", expect: "timer_cancel" },
  { sign: "FINISHED", expect: "finished" },
];
const AVATAR_LINES = [
  "Cook for 3 minutes, then flip.",
  "Bake at 350 degrees for 20 minutes.",
  "Add 2 cups of rice and half a teaspoon of salt.",
  "Yes. Use medium heat so the eggs stay soft.",
];
const WAKE_WINDOW_MS = 5000;

type Try = { sign: string; expect: string; heard: string; got: string; ok: boolean; finalMs: number | null };
type Render = { text: string; startMs: number | null; totalMs: number | null };

export default function Spike() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const avatarRef = useRef<HTMLVideoElement>(null);
  const camRef = useRef<MediaStream | null>(null);
  const wakeRef = useRef<WakeDetector | null>(null);
  const sessRef = useRef<SignSession | null>(null);
  const sadRef = useRef<SignSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [frame, setFrame] = useState<WakeFrame | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const addLog = useCallback((s: string) => setLog((l) => [`${new Date().toLocaleTimeString()} ${s}`, ...l].slice(0, 200)), []);

  /* wake test */
  const attemptRef = useRef<number | null>(null);
  const [attempting, setAttempting] = useState(false);
  const [wake, setWake] = useState({ attempts: 0, hits: 0, misWakes: 0, times: [] as number[] });

  /* live call */
  const [status, setStatus] = useState<CallStatus | "off">("off");
  const [cmd, setCmd] = useState(0);
  const [recording, setRecording] = useState(false);
  const [interim, setInterim] = useState("");
  const [tries, setTries] = useState<Try[]>([]);
  const pendingTry = useRef<{ sign: string; expect: string; stopAt: number } | null>(null);
  const [renders, setRenders] = useState<Render[]>([]);
  const renderAt = useRef<{ text: string; at: number; started: number | null } | null>(null);
  const [line, setLine] = useState(AVATAR_LINES[0]);

  /* sign activity detection */
  const [sadStatus, setSadStatus] = useState<CallStatus | "off">("off");
  const [sad, setSad] = useState({ signing: 0, idle: 0, firstSigningMs: [] as number[] });
  const sadSince = useRef<number | null>(null);

  const startCamera = async () => {
    setError(null);
    try {
      const cam = await openCamera();
      camRef.current = cam;
      setCamOn(true);
      if (videoRef.current) {
        videoRef.current.srcObject = new MediaStream(cam.getVideoTracks().map((t) => t.clone()));
        await videoRef.current.play().catch(() => {});
        const w = new WakeDetector(
          videoRef.current,
          () => {
            const at = attemptRef.current;
            if (at !== null) {
              const ms = Math.round(performance.now() - at);
              attemptRef.current = null;
              setAttempting(false);
              setWake((s) => ({ ...s, hits: s.hits + 1, times: [...s.times, ms] }));
              addLog(`wake ✓ in ${ms} ms`);
            } else {
              setWake((s) => ({ ...s, misWakes: s.misWakes + 1 }));
              addLog("wake fired outside an attempt (mis-wake)");
            }
          },
          (f) => setFrame(f),
        );
        wakeRef.current = w;
        w.start().catch((e) => setError(`MediaPipe failed: ${e instanceof Error ? e.message : e}`));
      }
    } catch (e) {
      setError(cameraErrorMessage(e));
    }
  };

  const attempt = () => {
    attemptRef.current = performance.now();
    setAttempting(true);
    setWake((s) => ({ ...s, attempts: s.attempts + 1 }));
    setTimeout(() => {
      if (attemptRef.current !== null && performance.now() - attemptRef.current >= WAKE_WINDOW_MS - 50) {
        attemptRef.current = null;
        setAttempting(false);
        addLog("wake ✗ (no wake within 5 s)");
      }
    }, WAKE_WINDOW_MS);
  };

  const connect = async () => {
    if (!camRef.current) return setError("Turn on the camera first.");
    const cam = camRef.current;
    cam.getVideoTracks()[0].enabled = false;
    const s = new SignSession("cook", cam, {
      status: (st, info) => {
        setStatus(st);
        addLog(`call ${st}${info?.queuePosition != null ? ` (queue ${info.queuePosition})` : ""}${info?.message ? `: ${info.message}` : ""}`);
      },
      interim: setInterim,
      final: (text) => {
        s.setVideoSending(false);
        setRecording(false);
        setInterim("");
        const p = pendingTry.current;
        pendingTry.current = null;
        if (!p) return addLog(`final (no test running): ${text}`);
        const got = parseCommand(text)?.kind ?? "none (would ask Claude)";
        const t: Try = { ...p, heard: text, got, ok: got === p.expect, finalMs: Math.round(performance.now() - p.stopAt) };
        setTries((x) => [...x, t]);
      },
      renderStarted: () => {
        const r = renderAt.current;
        if (r && r.started === null) r.started = performance.now();
      },
      renderIdle: () => {
        const r = renderAt.current;
        if (!r) return;
        renderAt.current = null;
        // renderIdle fires 1.2 s after the last slg.render.done; take that back off.
        const end = performance.now() - 1200;
        setRenders((x) => [
          ...x,
          { text: r.text, startMs: r.started ? Math.round(r.started - r.at) : null, totalMs: Math.round(end - r.at) },
        ]);
      },
      avatarStream: (st) => {
        if (avatarRef.current) avatarRef.current.srcObject = st;
      },
      raw: (ev) => {
        if (ev.type !== "slr.transcript.delta") addLog(`← ${String(ev.type)}`);
      },
    });
    sessRef.current = s;
    try {
      await s.connect();
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const recordTry = () => {
    const s = sessRef.current;
    if (!s || status !== "live") return;
    const c = COMMANDS[cmd];
    setRecording(true);
    s.setVideoSending(true);
    s.startRecognition();
    setTimeout(() => {
      pendingTry.current = { ...c, stopAt: performance.now() };
      s.stopRecognition();
    }, 4000);
  };

  const render = () => {
    const s = sessRef.current;
    if (!s || status !== "live") return;
    renderAt.current = { text: line, at: performance.now(), started: null };
    s.render(line);
  };

  const connectSad = async () => {
    if (!camRef.current) return setError("Turn on the camera first.");
    sessRef.current?.close();
    setStatus("off");
    const cam = camRef.current;
    cam.getVideoTracks()[0].enabled = true;
    const s = new SignSession("spike-sad", cam, {
      status: (st) => {
        setSadStatus(st);
        if (st === "live") s.startRecognition();
      },
      activity: (state) => {
        if (state === "signing") {
          const since = sadSince.current;
          sadSince.current = null;
          setSad((x) => ({
            ...x,
            signing: x.signing + 1,
            firstSigningMs: since !== null ? [...x.firstSigningMs, Math.round(performance.now() - since)] : x.firstSigningMs,
          }));
        } else setSad((x) => ({ ...x, idle: x.idle + 1 }));
        addLog(`activity: ${state}`);
      },
      final: (t) => addLog(`SAD final: ${t}`),
      raw: (ev) => addLog(`← ${String(ev.type)}`),
    });
    sadRef.current = s;
    try {
      await s.connect();
    } catch (e) {
      setSadStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const stopAll = useCallback(() => {
    wakeRef.current?.stop();
    sessRef.current?.close();
    sadRef.current?.close();
    closeCamera(camRef.current);
    const v = videoRef.current?.srcObject;
    if (v instanceof MediaStream) closeCamera(v);
    camRef.current = null;
    setCamOn(false);
    setStatus("off");
    setSadStatus("off");
  }, []);
  useEffect(() => stopAll, [stopAll]);

  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const results = {
    wake: { ...wake, successRate: wake.attempts ? +(wake.hits / wake.attempts).toFixed(2) : null, avgMs: avg(wake.times) },
    commands: COMMANDS.map((c) => {
      const t = tries.filter((x) => x.sign === c.sign);
      return { sign: c.sign, tries: t.length, correct: t.filter((x) => x.ok).length, heard: t.map((x) => x.heard) };
    }),
    finalLatencyMs: avg(tries.map((t) => t.finalMs ?? 0).filter(Boolean)),
    avatar: renders,
    sad: { ...sad, avgFirstSigningMs: avg(sad.firstSigningMs) },
  };

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <header>
        <h1 className="text-3xl font-serif font-medium">SignChef spike tests</h1>
        <p className="mt-1 text-muted">
          Go/no-go numbers for the wake sign, sign commands, the live avatar and Sign Activity Detection. Keep runs short: recognition is billed by
          the minute.
        </p>
        {error && <p className="mt-3 rounded-xl bg-[#f6e3dc] p-3 text-[#8f3b22]">{error}</p>}
      </header>

      <section className={`${card} grid gap-4 p-4 md:grid-cols-2`}>
        <div>
          <video ref={videoRef} muted playsInline className="aspect-video w-full -scale-x-100 rounded-xl bg-stone-800 object-cover" />
          <p className="mt-2 font-mono text-sm">
            {frame ? `hands ${frame.hands} · ${frame.gesture ?? "–"} ${frame.score.toFixed(2)}` : "camera off"}
          </p>
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button className={btnPrimary} onClick={startCamera}>
              1. Turn on camera
            </button>
            <button className={btnSoft} onClick={stopAll}>
              Stop everything
            </button>
          </div>
          <h2 className="text-xl font-semibold">A. Open-palm wake (aim: ≥18 of 20, ≤1 mis-wake)</h2>
          <p>Press the button, then show an open palm within 5 seconds. Between attempts, cook-like moves (stirring, pointing) test mis-wakes.</p>
          <button className={btnPrimary} onClick={attempt} disabled={attempting || !camOn}>
            {attempting ? "Show your palm now…" : `Attempt ${wake.attempts + 1}`}
          </button>
          <p className="font-mono">
            {wake.hits}/{wake.attempts} woke · {wake.misWakes} mis-wakes · avg {avg(wake.times) ?? "–"} ms
          </p>
        </div>
      </section>

      <section className={`${card} grid gap-4 p-4 md:grid-cols-2`}>
        <div className="space-y-3">
          <h2 className="text-xl font-semibold">B. Sign commands (5 tries each)</h2>
          <button className={btnPrimary} onClick={connect} disabled={status === "connecting" || status === "live"}>
            2. Connect live call ({status})
          </button>
          <div className="flex flex-wrap gap-2">
            {COMMANDS.map((c, i) => (
              <button key={c.sign} onClick={() => setCmd(i)} className={`${btnSoft} ${i === cmd ? "ring-2 ring-ink" : ""}`}>
                {c.sign} ({tries.filter((t) => t.sign === c.sign).length})
              </button>
            ))}
          </div>
          <button className={btnPrimary} onClick={recordTry} disabled={recording || status !== "live"}>
            {recording ? `Sign ${COMMANDS[cmd].sign} now (4 s)…` : `Record a try of ${COMMANDS[cmd].sign}`}
          </button>
          <p className="min-h-6 font-mono">{interim}</p>
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Sign</th>
                <th>Read as</th>
                <th>Command</th>
                <th>ms</th>
              </tr>
            </thead>
            <tbody>
              {tries.map((t, i) => (
                <tr key={i} className={t.ok ? "text-green-800" : "text-[#8f3b22]"}>
                  <td>{t.sign}</td>
                  <td>{t.heard || "(nothing)"}</td>
                  <td>{t.got}</td>
                  <td>{t.finalMs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-3">
          <h2 className="text-xl font-semibold">C. Live avatar with numbers and units</h2>
          <video ref={avatarRef} autoPlay playsInline muted className="aspect-video w-full rounded-xl bg-stone-800" />
          <select className="w-full rounded-lg border p-2" value={line} onChange={(e) => setLine(e.target.value)}>
            {AVATAR_LINES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <button className={btnPrimary} onClick={render} disabled={status !== "live"}>
            Sign it with the avatar
          </button>
          <ul className="font-mono text-sm">
            {renders.map((r, i) => (
              <li key={i}>
                start {r.startMs ?? "–"} ms · done {r.totalMs ?? "–"} ms · {r.text}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">Ask a signer to mark whether numbers and units were signed clearly.</p>
        </div>
      </section>

      <section className={`${card} space-y-3 p-4`}>
        <h2 className="text-xl font-semibold">D. Sign Activity Detection as a wake alternative (preview feature)</h2>
        <p>This closes the live call above and opens one that sends video all the time, so it costs more. Sign, rest, and sign again; we count signing/idle events and how fast they come.</p>
        <button
          className={btnPrimary}
          onClick={() => {
            sadSince.current = performance.now();
            if (sadStatus !== "live") connectSad();
          }}
        >
          {sadStatus === "live" ? "Mark: I start signing now" : `3. Connect SAD call (${sadStatus})`}
        </button>
        <p className="font-mono">
          {sad.signing} signing · {sad.idle} idle · avg detect {avg(sad.firstSigningMs) ?? "–"} ms
        </p>
      </section>

      <section className={`${card} space-y-3 p-4`}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Results</h2>
          <button className={btnSoft} onClick={() => navigator.clipboard?.writeText(
                JSON.stringify({ when: new Date().toISOString(), device: navigator.userAgent, ...results }, null, 2),
              )}>
            Copy results JSON
          </button>
        </div>
        <pre className="max-h-72 overflow-auto rounded-lg bg-stone-900 p-3 text-xs text-yellow-100">{JSON.stringify(results, null, 2)}</pre>
        <details>
          <summary className="cursor-pointer font-semibold">Event log</summary>
          <pre className="max-h-72 overflow-auto text-xs">{log.join("\n")}</pre>
        </details>
      </section>
    </main>
  );
}
