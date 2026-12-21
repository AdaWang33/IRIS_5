"use client";

import { useEffect, useRef, useState } from "react";
import { SignSession, cameraErrorMessage, closeCamera, openCamera } from "@/lib/client/signSession";
import { btnSoft } from "./screens";

type SignState = "off" | "starting" | "waiting" | "reading" | "done";

/**
 * Home: one box, "What's on your mind?". Type, or press Sign it to sign the dish.
 * Sign it turns the camera on only while reading, then off right after.
 */
export default function Home({ onSearch, onInspire }: { onSearch: (text: string, signed: boolean) => void; onInspire: () => void }) {
  const [text, setText] = useState("");
  const [sign, setSign] = useState<SignState>("off");
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const camRef = useRef<MediaStream | null>(null);
  const sessRef = useRef<SignSession | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stopSigning = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    sessRef.current?.close();
    sessRef.current = null;
    closeCamera(camRef.current);
    camRef.current = null;
  };
  useEffect(() => stopSigning, []);

  const startSigning = async () => {
    if (sign !== "off") {
      stopSigning();
      setSign("off");
      return;
    }
    setError(null);
    setSign("starting");
    try {
      const cam = await openCamera();
      camRef.current = cam;
      if (videoRef.current) videoRef.current.srcObject = cam;
      let lastInterimAt = 0;
      const s = new SignSession("search", cam, {
        status: (st, info) => {
          if (st === "waiting") setSign("waiting");
          if (st === "live") setSign("reading");
          if (st === "error") setError(info?.message ?? "Sign recognition failed.");
        },
        interim: (t) => {
          setText(t);
          lastInterimAt = Date.now();
        },
        final: (t) => {
          setSign("done");
          stopSigning();
          setText(t);
          if (t) setTimeout(() => onSearch(t, true), 900);
          else setError("I didn't catch that. Try again, or type it.");
          setTimeout(() => setSign("off"), 900);
        },
      });
      sessRef.current = s;
      await s.connect();
      s.startRecognition();
      // Stop when the signing pauses for 1.5 s, or after 10 s at most.
      const started = Date.now();
      const tick = () => {
        const now = Date.now();
        if ((lastInterimAt && now - lastInterimAt > 1500) || now - started > 10_000) {
          s.stopRecognition();
          timers.current.push(
            setTimeout(() => {
              if (!s.closed) {
                stopSigning();
                setSign("off");
                setError("I didn't catch that. Try again, or type it.");
              }
            }, 6000),
          );
          return;
        }
        timers.current.push(setTimeout(tick, 250));
      };
      tick();
    } catch (e) {
      stopSigning();
      setSign("off");
      setError(cameraErrorMessage(e));
    }
  };

  const camOn = sign !== "off" && sign !== "done";

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 pb-[12vh] text-center">
      <h1 className="text-7xl font-black tracking-tight sm:text-8xl">
        Sign<span className="text-gold">Chef</span>
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onSearch(text.trim(), false);
        }}
        className="flex w-full max-w-2xl items-center gap-2 rounded-full border-2 border-ink bg-white py-1.5 pr-1.5 pl-6 focus-within:ring-4 focus-within:ring-sun"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What's on your mind?"
          aria-label="What's on your mind?"
          className="min-h-12 flex-1 bg-transparent text-xl outline-none"
        />
        <button
          type="button"
          onClick={startSigning}
          aria-pressed={camOn}
          className={`flex min-h-11 items-center gap-2 rounded-full px-5 font-extrabold ${camOn ? "bg-green-700 text-white" : "bg-ink text-butter"}`}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12.5 2a1.5 1.5 0 0 1 1.5 1.5V10h.5V4.5a1.5 1.5 0 0 1 3 0V11h.5V7.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1a7 7 0 0 1-6.3-4l-2.6-5.4a1.5 1.5 0 0 1 2.6-1.5L8 13V5.5a1.5 1.5 0 0 1 3 0V10h.5V3.5A1.5 1.5 0 0 1 12.5 2z"
            />
          </svg>
          {camOn ? "Stop" : "Sign it"}
        </button>
      </form>

      {camOn && (
        <div className="w-full max-w-2xl rounded-2xl border-4 border-green-700 bg-white p-3 text-left">
          <div className="flex items-center gap-3">
            <video ref={videoRef} autoPlay playsInline muted className="h-24 w-32 -scale-x-100 rounded-lg bg-black object-cover" />
            <div>
              <div className="font-bold">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-red-600" />
                Camera on, just for this
              </div>
              <div className="text-stone-600">
                {sign === "starting" && "Starting…"}
                {sign === "waiting" && "Waiting for a free slot…"}
                {sign === "reading" && "Sign what you'd like to cook. It turns off when you stop."}
              </div>
            </div>
          </div>
        </div>
      )}
      {error && <p className="max-w-2xl text-lg text-red-700">{error}</p>}

      <button onClick={onInspire} className={`${btnSoft} text-xl`}>
        Give me some inspiration
      </button>
    </main>
  );
}
