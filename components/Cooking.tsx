"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Recipe } from "@/lib/recipe";
import { positionLabel, type State } from "@/lib/session";
import { formatClock, formatDuration } from "@/lib/commands";
import { remaining, type KitchenTimer } from "@/lib/client/useTimers";
import clips from "@/data/avatar-clips.json";
import { btnPrimary, btnSoft, card } from "./screens";

/** Pre-rendered signing clip for a step, if one was made by scripts/prerender-avatars.mjs. */
function useStepClip(text: string | null) {
  const [clip, setClip] = useState<{ text: string; url: string | null } | null>(null);
  const id = text ? (clips as Record<string, string>)[text] : undefined;
  useEffect(() => {
    if (!id || !text) return;
    let off = false;
    fetch(`/api/avatar?id=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => !off && setClip({ text, url: d?.output?.url ?? null }))
      .catch(() => !off && setClip({ text, url: null }));
    return () => {
      off = true;
    };
  }, [id, text]);
  return id && clip?.text === text ? clip.url : null;
}

/** Compact brand send button, as in the bottom-right corner of a chat box. */
export function SendButton({ label }: { label: string }) {
  return (
    <button
      type="submit"
      aria-label={label}
      title={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-paper hover:bg-forest"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
      </svg>
    </button>
  );
}

export type WakeStatus = { state: "off" | "loading" | "ready" | "error"; hand: boolean; palm: boolean };

export default function Cooking({
  recipe,
  state,
  camera,
  callStatus,
  wakeStatus,
  queuePosition,
  avatar,
  timers,
  demoClip,
  now,
  replay,
  onNext,
  onBack,
  onIngredients,
  onStartTimer,
  onRemoveTimer,
  onDismissTimers,
  onFinish,
  onCloseAnswer,
  onTypeCommand,
  voice = false,
}: {
  recipe: Recipe;
  state: State;
  camera: ReactNode;
  callStatus: string;
  wakeStatus: WakeStatus;
  queuePosition: number | null;
  avatar: MediaStream | null;
  timers: KitchenTimer[];
  demoClip?: string | null;
  now: number;
  replay: number;
  onNext: () => void;
  onBack: () => void;
  onIngredients: () => void;
  onStartTimer: (seconds: number) => void;
  onRemoveTimer: (id: string) => void;
  onDismissTimers: () => void;
  onFinish: () => void;
  onCloseAnswer: () => void;
  onTypeCommand: (text: string) => void;
  voice?: boolean;
}) {
  const step = recipe.steps[state.step];
  const firstCook = recipe.steps.findIndex((s) => s.phase === "cook");
  const ringing = timers.filter((t) => t.done);
  const clipUrl = useStepClip(state.view === "step" ? step.text : null);
  const avatarRef = useRef<HTMLVideoElement>(null);
  const [typed, setTyped] = useState("");
  const [voiceOn, setVoiceOn] = useState(false);
  const [speakOn, setSpeakOn] = useState(false);
  const recogRef = useRef<any>(null);
  useEffect(() => {
    if (!speakOn || !state.heard?.action) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(state.heard.action));
  }, [speakOn, state.heard]);
  const toggleVoice = () => {
    if (voiceOn) { recogRef.current?.stop(); setVoiceOn(false); return; }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { alert("Voice recognition is not supported in this browser. Try Chrome."); return; }
    const r = new SR(); r.lang = "en-US"; r.interimResults = false; r.continuous = true;
    r.onresult = (e: any) => { const t = e.results[e.results.length-1][0].transcript.trim(); if (t) onTypeCommand(t); };
    r.onend = () => setVoiceOn(false);
    recogRef.current = r; r.start(); setVoiceOn(true);
  };

  useEffect(() => {
    if (avatarRef.current) avatarRef.current.srcObject = avatar;
  }, [avatar, state.mode]);

  const askOpen = state.mode === "thinking" || state.mode === "asking";

  return (
    <div className="flex min-h-screen flex-col">
      {ringing.length > 0 && (
        <button onClick={onDismissTimers} className="timer-flash fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 text-center" role="alert">
          <span className="text-[18vw] leading-tight font-serif font-medium">TIME!</span>
          <span className="text-4xl font-semibold">{ringing.map((t) => t.label).join(", ")}</span>
          <span className="text-xl">Open palm to stop the timer</span>
        </button>
      )}

      {/* Ask mode: full-screen signing avatar answers the question. */}
      {askOpen && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-cream p-4" aria-live="polite">
          <div className="text-sm font-medium tracking-wide text-gold uppercase">You asked</div>
          <div className="max-w-3xl text-center font-serif text-3xl italic">&ldquo;{state.answer?.question ?? state.heard?.text ?? state.caption}&rdquo;</div>
          <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-line bg-mint shadow-soft">
            {/* contain, not cover: cropping cuts off the signer's hands */}
            <video ref={avatarRef} autoPlay playsInline muted className="max-h-[55vh] w-full object-contain" />
          </div>
          <div className="max-w-3xl text-center text-4xl leading-tight font-serif font-medium">{state.mode === "thinking" ? "Thinking…" : state.answer?.text}</div>
          <button onClick={onCloseAnswer} className={`${btnSoft} text-lg`}>
            Back to the recipe
          </button>
        </div>
      )}

      <header className="flex flex-col items-start gap-2 border-b border-line bg-cream/90 px-5 py-3 backdrop-blur">
        <h1 className="font-serif text-xl">{recipe.title}</h1>
        <div className="flex items-center gap-3"><div className="flex gap-1" aria-hidden="true">
          {recipe.steps.map((s, i) => (
            <i
              key={i}
              className={`h-1.5 w-4 rounded-full sm:w-10 ${
                i < state.step || (state.view === "ready" && i <= state.step) ? "bg-brand" : i === state.step && state.view !== "ready" ? "bg-brand ring-4 ring-brand-soft/30" : s.phase === "prep" ? "bg-mint-hover" : "bg-line"
              }`}
            />
          ))}
        </div>
        <div className="text-sm font-medium text-gold">{positionLabel(recipe, state)}</div></div>
      </header>

      <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="flex flex-col gap-4">
          {timers.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="Timers">
              {timers.map((t) => {
                const left = remaining(t, now);
                return (
                  <div key={t.id} className="relative min-w-48 overflow-hidden rounded-xl border border-line bg-paper px-4 py-2">
                    <div className="absolute inset-y-0 left-0 bg-brand-soft/20" style={{ width: `${t.totalSeconds ? (left / t.totalSeconds) * 100 : 0}%` }} />
                    <div className="relative flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm">{t.label}{t.pausedRemaining !== null ? " · paused" : ""}</div>
                        <div className="text-4xl font-serif font-medium tabular-nums">{formatClock(left)}</div>
                      </div>
                      <button onClick={() => onRemoveTimer(t.id)} aria-label={`Cancel ${t.label} timer`} className="min-h-11 px-2 text-xl">
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {state.view === "ready" ? (
            <div key="ready" className={`${card} step-enter flex flex-1 flex-col justify-center p-5 sm:p-8`}>
              <div className="text-base font-medium tracking-wide text-gold">Prep done</div>
              <p className="mt-2 text-6xl leading-tight font-serif font-medium">Ready to cook?</p>
              <p className="mt-4 text-xl">
                Next up: <b>{recipe.steps[firstCook]?.text}</b>
              </p>
              <p className="mt-4 text-lg text-muted">Sign NEXT to start cooking, or BACK to the last prep step.</p>
            </div>
          ) : state.view === "ingredients" ? (
            <div key="ingr" className={`${card} step-enter flex-1 p-8`}>
              <div className="text-base font-medium tracking-wide text-gold">Ingredients ({recipe.servings})</div>
              <ul className="mt-3 list-disc space-y-1 pl-8 text-3xl">
                {recipe.ingredients.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
              <p className="mt-4 text-lg text-muted">Sign NEXT or BACK to return to the step.</p>
            </div>
          ) : (
            <div key={`${state.step}-${replay}`} className={`${card} step-enter flex flex-1 flex-col justify-center p-5 sm:p-8`}>
              <div className="text-base font-medium tracking-wide text-gold">{positionLabel(recipe, state)}</div>
              <p className="mt-2 text-3xl leading-tight font-serif font-medium sm:text-5xl">{step.text}</p>
              {step.timerSeconds ? (
                <button onClick={() => onStartTimer(step.timerSeconds!)} className={`${btnSoft} mt-6 self-start text-xl`}>
                  Start {formatDuration(step.timerSeconds)} timer (or sign TIMER)
                </button>
              ) : null}
              {state.step === recipe.steps.length - 1 && (
                <p className="mt-6 text-2xl font-semibold text-forest">Last step. Sign NEXT or FINISHED when you&rsquo;re done.</p>
              )}
            </div>
          )}

        </section>

        <aside className="flex flex-col gap-3">
          <div
            className={`relative overflow-hidden rounded-2xl border bg-forest text-white transition ${
              state.mode === "listening" ? "border-brand ring-4 ring-brand-soft/30" : "border-line"
            }`}
          >
            {camera}
            {demoClip && <video key={demoClip} src={demoClip} autoPlay muted playsInline className="absolute inset-0 h-full w-full bg-forest object-contain" />}
            <div className="absolute top-2 left-2 rounded-full bg-black/70 px-3 py-1 text-sm font-semibold">
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-red-500" />
              Camera on
            </div>
            {wakeStatus.state === "ready" && state.mode === "sleeping" && (
              <div
                className={`absolute top-2 right-2 rounded-full px-3 py-1 text-sm font-semibold ${
                  wakeStatus.palm ? "bg-brand text-paper" : wakeStatus.hand ? "bg-paper text-ink" : "bg-black/70 text-white"
                }`}
              >
                {wakeStatus.palm ? "✋ Palm seen, hold it" : wakeStatus.hand ? "✋ Hand seen" : "No hand in view"}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3 font-semibold">
              {wakeStatus.state === "error"
                ? "The wake sign can't run on this device. Use the buttons or type."
                : wakeStatus.state === "loading"
                  ? "Loading the wake sign…"
                  : callStatus === "waiting"
                ? `Waiting for a free slot${queuePosition ? ` (#${queuePosition})` : ""}…`
                : callStatus === "connecting"
                  ? "Connecting to Sign-Speak…"
                  : callStatus === "error" || callStatus === "ended"
                    ? "Sign reading is offline. Use the buttons."
                    : state.mode === "listening"
                      ? "Listening… sign your request"
                      : "Hold up an open palm to wake me"}
            </div>
          </div>

          <div className={`${card} min-h-16 p-3`} aria-live="polite">
            <div className="text-xs font-medium tracking-wider text-muted">I READ</div>
            <div className="text-2xl font-semibold text-forest">{state.caption || state.heard?.text || "—"}</div>
          </div>

          <div className={`${card} min-h-16 p-3`} aria-live="polite">
            <div className="text-xs font-medium tracking-wider text-muted">RESPONSE</div>
            <div className="text-2xl font-semibold text-ink">
              {ringing.length > 0
                ? "Time! Open palm to stop the timer"
                : timers.length > 0
                  ? `Timer: ${timers.map((t) => formatClock(remaining(t, now))).join(" · ")}`
                  : state.mode === "thinking"
                    ? "Thinking…"
                    : state.heard?.action && state.heard.action !== "Answered your question"
                      ? state.heard.action
                      : state.answer?.text || state.heard?.action || "—"}
            </div>
            {timers.length > 0 && ringing.length === 0 && (
              <div className="mt-1 text-muted">
                {timers.map((t) => `${t.label}: ${formatClock(remaining(t, now))}`).join(" · ")}
              </div>
            )}
          </div>

          <nav className="grid grid-cols-3 gap-2 text-base">
            <button onClick={onBack} className={btnSoft}>
              ← Back
            </button>
            <button onClick={onIngredients} className={`${btnSoft} min-w-0 px-2`}>
              Ingredients
            </button>
            <button onClick={onNext} className={btnPrimary}>
              Next →
            </button>
          </nav>
          <button onClick={onFinish} className={btnSoft}>
            Finish cooking
          </button>

          {(!demoClip && clipUrl) && (
            <div className={`${card} overflow-hidden`}>
              <div className="px-4 pt-3 text-xs font-medium tracking-wider text-muted">THIS STEP IN ASL</div>
              <video key={`${clipUrl}-${replay}`} src={clipUrl ?? undefined} autoPlay muted playsInline controls className="aspect-video w-full" />
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) onTypeCommand(typed.trim());
              setTyped("");
            }}
            className="flex items-end gap-2 rounded-[18px] border border-line bg-paper p-2 pl-4 shadow-soft focus-within:border-brand-soft"
          >
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Type, speak, or sign a command or question"
              aria-label="Type a command or question"
              className="min-h-10 flex-1 bg-transparent text-base outline-none"
            />
            {voice && <button type="button" onClick={toggleVoice} className="min-h-10 rounded-full border border-line px-3 font-semibold">{voiceOn ? "Stop voice" : "Voice"}</button>}
            {voice && <button type="button" onClick={() => setSpeakOn(!speakOn)} className="min-h-10 rounded-full border border-line px-3 font-semibold">{speakOn ? "Mute" : "Speak"}</button>}
            <SendButton label="Send" />
          </form>

          <details className={`${card} p-4`}>
            <summary className="cursor-pointer font-semibold">What can I sign?</summary>
            <ul className="mt-2 space-y-1">
              <li>First, an open palm held up for a second</li>
              <li>NEXT · BACK · AGAIN · INGREDIENTS</li>
              <li>TIMER 5 MINUTES · STOP TIMER</li>
              <li>FINISH COOKING</li>
              <li>Any question, like HOW-MUCH SALT?</li>
            </ul>
          </details>
        </aside>
      </div>
    </div>
  );
}
