"use client";

import type { GestureRecognizer } from "@mediapipe/tasks-vision";

/**
 * On-device wake sign: an open palm held up to the camera.
 * Runs MediaPipe's Gesture Recognizer in the browser, so no video leaves the
 * device for this. Also reports whether hands are in view, which tells us when
 * the cook has finished signing a request (hands drop).
 */

// Served from our own site (copied from node_modules by scripts/copy-mediapipe.mjs).
const WASM = "/mediapipe";
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

export type WakeOptions = {
  /** How long the palm must be held, ms. */
  holdMs?: number;
  /** Minimum gesture score, 0-1. */
  minScore?: number;
  /** Ignore new wakes for this long after one, ms. */
  cooldownMs?: number;
  /** Hand tracking keeps failing on this device. */
  onError?: (e: unknown) => void;
};

export type WakeFrame = { gesture: string | null; score: number; hands: number; at: number };

let recognizerPromise: Promise<GestureRecognizer> | null = null;
let cpuPromise: Promise<GestureRecognizer> | null = null;

async function make(delegate: "GPU" | "CPU"): Promise<GestureRecognizer> {
  const { FilesetResolver, GestureRecognizer } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  return GestureRecognizer.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
  });
}

async function loadRecognizer(): Promise<GestureRecognizer> {
  if (!recognizerPromise) {
    recognizerPromise = make("GPU").catch(() => loadCpu());
    recognizerPromise.catch(() => (recognizerPromise = null));
  }
  return recognizerPromise;
}

/** Some GPUs load the model but then fail on every frame; the CPU is slower but works everywhere. */
function loadCpu(): Promise<GestureRecognizer> {
  if (!cpuPromise) {
    cpuPromise = make("CPU");
    cpuPromise.catch(() => (cpuPromise = null));
  }
  return cpuPromise;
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
    let recognizer = await loadRecognizer();
    const hold = this.opts.holdMs ?? 500;
    const minScore = this.opts.minScore ?? 0.6;
    let failures = 0;
    let switching = false;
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
        failures = 0;
      } catch (e) {
        failures++;
        if (failures === 15 && !switching) {
          switching = true;
          loadCpu()
            .then((r) => {
              recognizer = r;
              failures = 0;
            })
            .catch(() => this.opts.onError?.(e))
            .finally(() => (switching = false));
        } else if (failures === 200) this.opts.onError?.(e);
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
