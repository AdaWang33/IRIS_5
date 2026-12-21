"use client";

import { useCallback, useEffect, useState } from "react";

export type KitchenTimer = {
  id: string;
  label: string;
  totalSeconds: number;
  /** Epoch ms when it ends, while running. */
  endsAt: number | null;
  /** Seconds left, while paused. */
  pausedRemaining: number | null;
  done: boolean;
};

export function remaining(t: KitchenTimer, now: number): number {
  if (t.done) return 0;
  if (t.pausedRemaining !== null) return t.pausedRemaining;
  return Math.max(0, ((t.endsAt ?? now) - now) / 1000);
}

/** Visual kitchen timers: several at once, they flash and vibrate instead of beeping. */
export function useTimers() {
  const [timers, setTimers] = useState<KitchenTimer[]>([]);
  const [now, setNow] = useState(0); // set by the first tick, so the server prerender stays static

  // Tick, and mark finished timers as done (vibrating where supported).
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setTimers((ts) => {
        if (!ts.some((x) => !x.done && x.endsAt !== null && x.endsAt <= t)) return ts;
        navigator.vibrate?.([400, 200, 400, 200, 400]);
        return ts.map((x) => (!x.done && x.endsAt !== null && x.endsAt <= t ? { ...x, done: true } : x));
      });
    }, 250);
    return () => clearInterval(id);
  }, []);

  const add = useCallback((seconds: number, label: string) => {
    const t: KitchenTimer = {
      id: crypto.randomUUID(),
      label,
      totalSeconds: seconds,
      endsAt: Date.now() + seconds * 1000,
      pausedRemaining: null,
      done: false,
    };
    setTimers((ts) => [...ts, t]);
    return t;
  }, []);

  /** Pause/resume/cancel act on the newest timer that is not done (or all done ones for dismiss). */
  const pauseLatest = useCallback(() => {
    setTimers((ts) => {
      const idx = ts.findLastIndex((t) => !t.done && t.pausedRemaining === null);
      if (idx < 0) return ts;
      const t = ts[idx];
      const copy = [...ts];
      copy[idx] = { ...t, pausedRemaining: remaining(t, Date.now()), endsAt: null };
      return copy;
    });
  }, []);

  const resumeLatest = useCallback(() => {
    setTimers((ts) => {
      const idx = ts.findLastIndex((t) => !t.done && t.pausedRemaining !== null);
      if (idx < 0) return ts;
      const t = ts[idx];
      const copy = [...ts];
      copy[idx] = { ...t, endsAt: Date.now() + (t.pausedRemaining ?? 0) * 1000, pausedRemaining: null };
      return copy;
    });
  }, []);

  /** Dismisses ringing timers first; if none are ringing, cancels the newest running one. */
  const cancelLatest = useCallback(() => {
    setTimers((ts) => {
      if (ts.some((t) => t.done)) return ts.filter((t) => !t.done);
      const idx = ts.findLastIndex((t) => !t.done);
      return idx < 0 ? ts : ts.filter((_, i) => i !== idx);
    });
  }, []);

  const remove = useCallback((id: string) => setTimers((ts) => ts.filter((t) => t.id !== id)), []);
  const dismissDone = useCallback(() => setTimers((ts) => ts.filter((t) => !t.done)), []);

  return { timers, now, add, pauseLatest, resumeLatest, cancelLatest, remove, dismissDone };
}
