"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import recipesJson from "@/data/recipes.json";
import type { Recipe } from "@/lib/recipe";
import { initialState, reducer } from "@/lib/session";
import { type Command, describeCommand, formatClock, parseCommand } from "@/lib/commands";
import { findRecipe } from "@/lib/search";
import { SignSession, cameraErrorMessage, closeCamera, openCamera, type CallStatus } from "@/lib/client/signSession";
import { WakeDetector, preloadWake } from "@/lib/client/wake";
import { useTimers } from "@/lib/client/useTimers";
import Home from "./Home";
import Cooking, { type WakeStatus } from "./Cooking";
import AvatarPicker, { AVATAR_KEY } from "./AvatarPicker";
import Sidebar from "./Sidebar";
import { Feedback, Finished, Inspire, Permission, RecipePage, Results, resultTitle } from "./screens";

const RECIPES = recipesJson as Recipe[];
const HISTORY_KEY = "signchef.history.v1";
const SIDEBAR_KEY = "signchef.sidebar.v1";
const LISTEN_MAX_MS = 10_000;
const HANDS_DOWN_MS = 1200;

type History = { recipe: string; title: string; when: string }[];

export default function SignChefApp({ demo = false }: { demo?: boolean }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const recipe = RECIPES.find((r) => r.id === state.recipeId) ?? null;

  const [camError, setCamError] = useState<string | null>(null);
  const [camLive, setCamLive] = useState(false);
  const [camBusy, setCamBusy] = useState(false);
  const [callStatus, setCallStatus] = useState<CallStatus>("connecting");
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const [avatar, setAvatar] = useState<MediaStream | null>(null);
  const [replay, setReplay] = useState(0);
  const [wakeStatus, setWakeStatus] = useState<WakeStatus>({ state: "off", hand: false, palm: false });
  const [history, setHistory] = useState<History>([]);
  const [avatarChoice, setAvatarChoice] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [demoClip, setDemoClip] = useState<string | null>(null);
  const demoIdxRef = useRef(0);
  const demoBusyRef = useRef(false);
  const { timers, now, add, pauseLatest, resumeLatest, cancelLatest, remove, dismissDone } = useTimers();

  const camRef = useRef<MediaStream | null>(null);
  const previewRef = useRef<MediaStream | null>(null);
  const sessRef = useRef<SignSession | null>(null);
  const wakeRef = useRef<WakeDetector | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  /** The preview <video> remounts when the screen changes; keep the stream and the wake detector on it. */
  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (!el) return;
    if (previewRef.current && el.srcObject !== previewRef.current) {
      el.srcObject = previewRef.current;
      el.play().catch(() => {});
    }
    wakeRef.current?.setVideo(el);
  }, []);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const listenRef = useRef<{ since: number; timer: ReturnType<typeof setInterval> } | null>(null);
  const callStatusRef = useRef<CallStatus>("connecting");
  const onWakeRef = useRef<() => void>(() => {});
  const finishRef = useRef<() => void>(() => {});
  const avatarRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    avatarRef.current = avatarChoice;
  }, [avatarChoice]);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read saved history once after mount
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"));
      setAvatarChoice(localStorage.getItem(AVATAR_KEY));
      setSidebarCollapsed(localStorage.getItem(SIDEBAR_KEY) === "collapsed");
    } catch {
      /* no saved history */
    }
  }, []);

  /* ---------- camera + live call lifecycle ---------- */

  const endListening = useCallback(() => {
    if (listenRef.current) clearInterval(listenRef.current.timer);
    listenRef.current = null;
    sessRef.current?.setVideoSending(false);
    if (wakeRef.current) wakeRef.current.paused = false;
  }, []);

  const stopCamera = useCallback(() => {
    endListening();
    wakeRef.current?.stop();
    wakeRef.current = null;
    setWakeStatus({ state: "off", hand: false, palm: false });
    sessRef.current?.close();
    sessRef.current = null;
    closeCamera(camRef.current);
    closeCamera(previewRef.current);
    camRef.current = null;
    previewRef.current = null;
    setCamLive(false);
    if (videoRef.current) videoRef.current.srcObject = null;
    setAvatar(null);
    wakeLockRef.current?.release().catch(() => {});
    wakeLockRef.current = null;
  }, [endListening]);

  useEffect(() => stopCamera, [stopCamera]);

  /* ---------- acting on what the cook signed ---------- */

  const run = useCallback(
    (c: Command) => {
      const r = RECIPES.find((x) => x.id === stateRef.current.recipeId);
      if (!r) return;
      const s = stateRef.current;
      if (s.screen === "finished") {
        if (c.kind === "back") dispatch({ type: "backToCooking" });
        else if (c.kind === "next" || c.kind === "finished") dispatch({ type: "toFeedback" });
        return;
      }
      switch (c.kind) {
        case "next":
          dispatch({ type: "next", recipe: r });
          break;
        case "back":
          dispatch({ type: "back", recipe: r });
          break;
        case "repeat":
          dispatch({ type: "show", view: "step" });
          setReplay((n) => n + 1);
          break;
        case "ingredients":
          dispatch({ type: "show", view: s.view === "ingredients" ? "step" : "ingredients" });
          break;
        case "steps":
        case "restart":
          dispatch({ type: "show", view: "step" });
          break;
        case "timer_start":
          add(c.seconds, `Step ${s.step + 1}`);
          break;
        case "timer_pause":
          pauseLatest();
          break;
        case "timer_resume":
          resumeLatest();
          break;
        case "timer_cancel":
          cancelLatest();
          break;
        case "finished":
          finishRef.current();
          break;
        case "question":
          break;
      }
    },
    [add, pauseLatest, resumeLatest, cancelLatest],
  );

  const handlePhrase = useCallback(
    async (text: string) => {
      const s = stateRef.current;
      const r = RECIPES.find((x) => x.id === s.recipeId);
      if (!r || !text) return;
      const step = r.steps[s.step];
      if (s.screen === "finished") {
        const c = parseCommand(text);
        if (c && (c.kind === "back" || c.kind === "next" || c.kind === "finished")) {
          dispatch({ type: "heard", text, action: c.kind === "back" ? "Back to your last step" : "On to rating", command: true });
          run(c);
        } else dispatch({ type: "heard", text, action: "Sign BACK to keep cooking, or NEXT to rate it." });
        return;
      }
      let cmd = parseCommand(text);
      const bareTimer = /^\W*(set |start )?(a |the )?timer\W*$/i.test(text);
      if (!cmd && /\btimer\b/i.test(text) && step?.timerSeconds) cmd = { kind: "timer_start", seconds: step.timerSeconds };
      if (!cmd && bareTimer) {
        dispatch({ type: "heard", text, action: "How long? Sign TIMER with a time, like TIMER 5 MINUTES." });
        return;
      }
      if (cmd) {
        dispatch({ type: "heard", text, action: describeCommand(cmd), command: true, timer: cmd.kind === "timer_start" });
        run(cmd);
        return;
      }
      // Not a simple command: ask Claude whether it's a command in other words, or a question.
      dispatch({ type: "thinking" });
      try {
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, recipeId: r.id, stepIndex: s.step }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(res.status === 429 ? "busy" : String(data?.error ?? res.status));
        if (data.kind === "answer" || data.kind === "unclear") {
          const answer = data.answer || "Sorry, please sign that again.";
          dispatch({ type: "answer", question: text, text: answer });
          sessRef.current?.render(answer);
          if (!sessRef.current || callStatusRef.current !== "live") {
            // No avatar available: leave the text up for a few seconds.
            setTimeout(() => stateRef.current.mode === "asking" && dispatch({ type: "answerDone" }), 6000 + answer.length * 60);
          }
        } else {
          const c: Command =
            data.kind === "timer_start"
              ? { kind: "timer_start", seconds: data.timer_seconds ?? step?.timerSeconds ?? 60 }
              : ({ kind: data.kind } as Command);
          dispatch({ type: "heard", text, action: describeCommand(c), command: true, timer: c.kind === "timer_start" });
          run(c);
        }
      } catch (e) {
        const why = e instanceof Error ? e.message : "";
        dispatch({
          type: "heard",
          text,
          action:
            why === "busy"
              ? "The assistant is busy. Try again in a minute, or use a simple sign like NEXT."
              : `The assistant isn't answering right now${why ? ` (${why})` : ""}. Simple signs like NEXT still work.`,
        });
      }
    },
    [run],
  );

  const setCall = (s: CallStatus) => {
    callStatusRef.current = s;
    setCallStatus(s);
  };

  /** The wake sign: start sending video and reading signs until the hands drop. */
  const onWake = useCallback(() => {
    if (demo) {
      const s0 = stateRef.current;
      if ((s0.screen !== "cooking" && s0.screen !== "finished") || demoBusyRef.current) return;
      if (timers.some((t) => t.done)) { dismissDone(); return; }
      if (timers.some((t) => !t.done)) { dispatch({ type: "heard", text: "✋", action: "Timer is still running." }); return; }
      const seq = [
        { text: "Next", clip: "/test-videos/next-step.mp4", ms: 5800 },
        { text: "How much salt should I add?", clip: "/test-videos/how-much-salt.mp4", ms: 7500 },
        { text: "Set up the timer", clip: "/test-videos/setup-timer.mp4", ms: 6500 },
        { text: "5 mins", clip: "/test-videos/5-mins.mp4", ms: 5700 },
      ];
      const item = seq[demoIdxRef.current];
      if (!item) return;
      demoBusyRef.current = true;
      setDemoClip(item.clip);
      dispatch({ type: "wake" });
      dispatch({ type: "caption", text: item.text });
      setTimeout(() => {
        setDemoClip(null);
        demoBusyRef.current = false;
        demoIdxRef.current += 1;
        const r = RECIPES.find((x) => x.id === stateRef.current.recipeId);
        if (item.text === "Next") { dispatch({ type: "heard", text: item.text, action: "Next step", command: true }); run({ kind: "next" }); }
        else if (item.text.startsWith("How much salt")) {
          const salt = r?.ingredients.find((i) => /salt/i.test(i)) ?? "salt to taste";
          dispatch({ type: "answer", question: item.text, text: `Add ${salt}.` });
          setTimeout(() => stateRef.current.mode === "asking" && dispatch({ type: "answerDone" }), 6000);
        }
        else if (item.text === "Set up the timer") dispatch({ type: "heard", text: item.text, action: "How long? Sign TIMER with a time, like TIMER 5 MINUTES." });
        else if (item.text === "5 mins") { dispatch({ type: "heard", text: item.text, action: "Started a 0:10 timer", command: true, timer: true }); add(10, `Step ${stateRef.current.step + 1}`); }
      }, item.ms);
      return;
    }
    const s = stateRef.current;
    const sess = sessRef.current;
    if ((s.screen !== "cooking" && s.screen !== "finished") || s.mode !== "sleeping") return;
    if (!sess || callStatusRef.current !== "live") {
      dispatch({ type: "heard", text: "✋", action: "I saw your palm, but sign reading isn't connected. Use the buttons or type for now." });
      return;
    }
    dispatch({ type: "wake" });
    if (wakeRef.current) wakeRef.current.paused = true;
    sess.setVideoSending(true);
    sess.startRecognition();
    const since = performance.now();
    const timer = setInterval(() => {
      const t = performance.now();
      const lastHands = wakeRef.current?.lastHandsAt ?? 0;
      const signedAfterWake = lastHands > since + 800;
      const handsDown = signedAfterWake && t - lastHands > HANDS_DOWN_MS;
      if (handsDown || t - since > LISTEN_MAX_MS) {
        clearInterval(timer);
        sess.stopRecognition();
        // The final text arrives about 2 s after stop. If nothing comes, go back to sleep.
        setTimeout(() => {
          if (listenRef.current?.timer === timer) {
            endListening();
            if (stateRef.current.mode === "listening") dispatch({ type: "sleep" });
          }
        }, 5000);
      }
    }, 150);
    listenRef.current = { since, timer };
  }, [demo, timers, dismissDone, run, add, endListening]);

  const startCamera = useCallback(async () => {
    setCamError(null);
    setCamBusy(true);
    try {
      const cam = await openCamera();
      camRef.current = cam;
      setCamLive(true);
      cam.getVideoTracks()[0].enabled = false; // nothing goes to Sign-Speak until the wake sign
      // On-device wake needs the camera frames even while the outgoing track is disabled,
      // so the preview element gets its own clone of the track.
      const preview = new MediaStream(cam.getVideoTracks().map((t) => t.clone()));
      preview.getVideoTracks().forEach((t) => (t.enabled = true));
      previewRef.current = preview;
      if (videoRef.current) {
        videoRef.current.srcObject = preview;
        await videoRef.current.play().catch(() => {});
      }

      dispatch({ type: "cameraReady", now: Date.now() });
      navigator.wakeLock?.request("screen").then((l) => (wakeLockRef.current = l)).catch(() => {});

      if (videoRef.current) {
        setWakeStatus({ state: "loading", hand: false, palm: false });
        const w = new WakeDetector(
          videoRef.current,
          () => onWakeRef.current(),
          (f) => {
            const hand = f.hands > 0;
            const palm = f.gesture === "Open_Palm" && f.score >= 0.5;
            setWakeStatus((p) => (p.state === "ready" && p.hand === hand && p.palm === palm ? p : { state: "ready", hand, palm }));
          },
          { onError: () => setWakeStatus({ state: "error", hand: false, palm: false }), ...(demo ? { holdMs: 300, minScore: 0.45, cooldownMs: 3500 } : {}) },
        );
        wakeRef.current = w;
        w.start().catch(() => setWakeStatus({ state: "error", hand: false, palm: false }));
      }

      if (demo) { setCall("live"); return; }
      setCall("connecting");
      const sess = new SignSession("cook", cam, {
        status: (st, info) => {
          setCall(st);
          if (st === "waiting") setQueuePosition(info?.queuePosition ?? null);
        },
        interim: (t) => dispatch({ type: "caption", text: t }),
        final: (t) => {
          endListening();
          if (t) handlePhrase(t);
          else dispatch({ type: "sleep" });
        },
        avatarStream: setAvatar,
        renderIdle: () => stateRef.current.mode === "asking" && dispatch({ type: "answerDone" }),
      }, { avatar: avatarRef.current ?? undefined });
      sessRef.current = sess;
      sess.connect().catch((e) => {
        setCall("error");
        setCamError(e instanceof Error ? e.message : "Couldn't connect to Sign-Speak.");
      });
    } catch (e) {
      stopCamera();
      setCamError(cameraErrorMessage(e));
      dispatch({ type: "cameraDenied" });
    } finally {
      setCamBusy(false);
    }
  }, [demo, endListening, handlePhrase, stopCamera]);

  useEffect(() => {
    onWakeRef.current = onWake;
  }, [onWake]);

  // The camera stays on at Congratulations, so the cook can sign BACK to keep cooking.
  const finish = useCallback(() => {
    endListening();
    sessRef.current?.cancelRender();
    dispatch({ type: "finish", now: Date.now() });
  }, [endListening]);
  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  // The camera turns off once the cook leaves Congratulations for feedback (or goes home).
  useEffect(() => {
    const camScreens = ["permission", "cooking", "finished"];
    if (!camScreens.includes(state.screen) && camRef.current) stopCamera();
  }, [state.screen, stopCamera]);

  /* ---------- screens ---------- */

  const camera = <video ref={attachVideo} autoPlay playsInline muted className="aspect-video w-full -scale-x-100 object-cover" />;

  const view = (() => {
    if (state.screen === "home" || !recipe) {
      if (state.screen === "inspire") {
        return (
          <Inspire
            recipes={RECIPES}
            note={state.inspireNote}
            history={history}
            onOpen={(id) => {
              preloadWake();
              dispatch({ type: "openRecipe", id });
            }}
            onHome={() => dispatch({ type: "home" })}
          />
        );
      }
      return (
        <Home
          recipes={RECIPES}
          onOpen={(id) => {
            preloadWake();
            dispatch({ type: "openRecipe", id });
          }}
          onInspire={() => dispatch({ type: "inspire" })}
          onSearch={(text: string) => {
            const r = findRecipe(RECIPES, text);
            if (r) {
              preloadWake();
              dispatch({ type: "openRecipe", id: r.id });
            } else dispatch({ type: "inspire", note: `I don't have "${text}" yet. These are ready to cook.` });
          }}
        />
      );
    }

    switch (state.screen) {
      case "inspire":
        return (
          <Inspire recipes={RECIPES} note={state.inspireNote} history={history} onOpen={(id) => dispatch({ type: "openRecipe", id })} onHome={() => dispatch({ type: "home" })} />
        );
      case "recipe":
        return <RecipePage recipe={recipe} onStart={() => dispatch({ type: "start" })} onBack={() => dispatch({ type: "inspire" })} />;
      case "permission":
        return (
          <>
            <Permission
              error={camError}
              busy={camBusy}
              resuming={state.stats.startedAt > 0}
              onAllow={startCamera}
              onBack={() => (state.stats.startedAt > 0 ? dispatch({ type: "finish", now: Date.now() }) : dispatch({ type: "openRecipe", id: recipe.id }))}
            >
              <AvatarPicker
                value={avatarChoice}
                onChange={(id) => {
                  setAvatarChoice(id);
                  try {
                    localStorage.setItem(AVATAR_KEY, id);
                  } catch {
                    /* storage blocked */
                  }
                }}
              />
            </Permission>
            <div className="hidden">{camera}</div>
          </>
        );
      case "cooking":
        return (
          <Cooking
            recipe={recipe}
            state={state}
            camera={camera}
            callStatus={callStatus}
            wakeStatus={wakeStatus}
            queuePosition={queuePosition}
            avatar={avatar}
            timers={timers}
          demoClip={demoClip}
            now={now}
            replay={replay}
            onNext={() => run({ kind: "next" })}
            onBack={() => run({ kind: "back" })}
            onIngredients={() => run({ kind: "ingredients" })}
            onStartTimer={(sec) => {
              add(sec, `Step ${state.step + 1}`);
              dispatch({ type: "heard", text: "(button)", action: `Started a ${formatClock(sec)} timer`, timer: true });
            }}
            onRemoveTimer={remove}
            onDismissTimers={dismissDone}
            onFinish={finish}
            onCloseAnswer={() => {
              sessRef.current?.cancelRender();
              dispatch({ type: "answerDone" });
            }}
            onTypeCommand={handlePhrase}
          />
        );
      case "finished":
        return (
          <Finished
            recipe={recipe}
            stepNumber={state.step + 1}
            allDone={state.step === recipe.steps.length - 1 && state.view === "step"}
            camera={camLive ? camera : null}
            cameraNote={
              state.mode === "listening"
                ? state.caption || "Listening… sign BACK or NEXT"
                : state.heard?.action && state.heard.text !== "(button)"
                  ? state.heard.action
                  : "Hold up an open palm, then sign BACK to keep cooking or NEXT to rate it."
            }
            listening={state.mode === "listening"}
            onBack={() => dispatch({ type: camLive ? "backToCooking" : "resume" })}
            onNext={() => dispatch({ type: "toFeedback" })}
          />
        );
      case "feedback":
        return (
          <Feedback
            recipe={recipe}
            onDone={(rating) => {
              const allDone = state.step === recipe.steps.length - 1;
              const entry = {
                recipe: recipe.title,
                title: resultTitle(recipe, allDone, state.stats.timers, state.stats.questions),
                when: new Date().toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
              };
              const next = [entry, ...history].slice(0, 20);
              setHistory(next);
              try {
                localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
              } catch {
                /* storage full or blocked */
              }
              dispatch({ type: "feedbackDone", rating });
            }}
          />
        );
      case "results": {
        const allDone = state.step === recipe.steps.length - 1;
        const secs = ((state.stats.endedAt ?? now) - state.stats.startedAt) / 1000;
        return (
          <Results
            recipe={recipe}
            title={resultTitle(recipe, allDone, state.stats.timers, state.stats.questions)}
            stats={[
              ["Time", formatClock(secs)],
              ["Steps", `${state.step + 1}/${recipe.steps.length}`],
              ["Timers", state.stats.timers],
              ["Questions", state.stats.questions],
            ]}
            rating={state.rating}
            onHome={() => dispatch({ type: "home" })}
            onAgain={() => {
              dispatch({ type: "home" });
              dispatch({ type: "openRecipe", id: recipe.id });
            }}
          />
        );
      }
      default:
        return null;
    }
  })();

  // The sidebar frames the browsing screens; the camera and cooking screens stay full width.
  const withSidebar = state.screen === "home" || state.screen === "inspire" || state.screen === "recipe" || state.screen === "feedback" || state.screen === "results" || !recipe;
  if (!withSidebar) return view;
  return (
    <Sidebar
      recent={history}
      collapsed={sidebarCollapsed}
      onToggle={() => {
        setSidebarCollapsed((c) => {
          try {
            localStorage.setItem(SIDEBAR_KEY, c ? "open" : "collapsed");
          } catch {
            /* storage blocked */
          }
          return !c;
        });
      }}
      onHome={() => dispatch({ type: "home" })}
      onRecipes={() => dispatch({ type: "inspire" })}
      onRecent={(title) => {
        const r = RECIPES.find((x) => x.title === title);
        if (r) dispatch({ type: "openRecipe", id: r.id });
        else dispatch({ type: "inspire" });
      }}
    >
      {view}
    </Sidebar>
  );
}
