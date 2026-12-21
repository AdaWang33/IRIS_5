"use client";

import type { GestureRecognizer } from "@mediapipe/tasks-vision";

/**
 * On-device wake sign: an open palm held up to the camera.
 * Runs MediaPipe's Gesture Recognizer in the browser, so no video leaves the
 * device for this. Also reports whether hands are in view, which tells us when
 * the cook has finished signing a request (hands drop).
 */

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

export type WakeOptions = {
  /** How long the palm must be held, ms. */
  holdMs?: number;
  /** Minimum gesture score, 0-1. */
  minScore?: number;
  /** Ignore new wakes for this long after one, ms. */
  cooldownMs?: number;
};

export type WakeFrame = { gesture: string | null; score: number; hands: number; at: number };

let recognizerPromise: Promise<GestureRecognizer> | null = null;

async function loadRecognizer(): Promise<GestureRecognizer> {
  if (!recognizerPromise) {
    recognizerPromise = (async () => {
      const { FilesetResolver, GestureRecognizer } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks(WASM);
      const make = (delegate: "GPU" | "CPU") =>
        GestureRecognizer.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL, delegate },
          runningMode: "VIDEO",
          numHands: 2,
        });
      try {
        return await make("GPU");
      } catch {
        return await make("CPU");
      }
    })();
    recognizerPromise.catch(() => (recognizerPromise = null));
  }
  return recognizerPromise;
}

export class WakeDetector {
  private raf = 0;
  private stopped = false;
  private palmSince = 0;
  private lastWake = 0;
  private lastRun = 0;
  paused = false;
  /** Last time any hand was seen (performance.now()). */
  lastHandsAt = 0;

  constructor(
    private video: HTMLVideoElement,
    private onWake: () => void,
    private onFrame?: (f: WakeFrame) => void,
    private opts: WakeOptions = {},
  ) {}

  async start() {
    const recognizer = await loadRecognizer();
    const hold = this.opts.holdMs ?? 600;
    const minScore = this.opts.minScore ?? 0.7;
    const cooldown = this.opts.cooldownMs ?? 2500;

    const loop = () => {
      if (this.stopped) return;
      this.raf = requestAnimationFrame(loop);
      const now = performance.now();
      if (now - this.lastRun < 80 || this.video.readyState < 2) return; // ~12 fps is plenty
      this.lastRun = now;
      let result;
      try {
        result = recognizer.recognizeForVideo(this.video, now);
      } catch {
        return;
      }
      const hands = result.landmarks?.length ?? 0;
      if (hands) this.lastHandsAt = now;
      const top = result.gestures?.flat().sort((a, b) => b.score - a.score)[0];
      const gesture = top?.categoryName ?? null;
      const score = top?.score ?? 0;
      this.onFrame?.({ gesture, score, hands, at: now });

      if (this.paused) {
        this.palmSince = 0;
        return;
      }
      if (gesture === "Open_Palm" && score >= minScore) {
        if (!this.palmSince) this.palmSince = now;
        if (now - this.palmSince >= hold && now - this.lastWake >= cooldown) {
          this.lastWake = now;
          this.palmSince = 0;
          this.onWake();
        }
      } else {
        this.palmSince = 0;
      }
    };
    loop();
  }

  /** Follow the preview when React moves it to a new <video> element. */
  setVideo(video: HTMLVideoElement) {
    this.video = video;
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }
}

/** Start loading the model early (e.g. on the recipe page) so the wake works at once. */
export function preloadWake() {
  loadRecognizer().catch(() => {});
}
