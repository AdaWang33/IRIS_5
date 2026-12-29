"use client";

/**
 * One live Sign-Speak call over WebRTC (docs.sign-speak.com/guides/realtime).
 * - Recognition (slr): camera video in, text events out on the "sign-speak-events" data channel.
 * - Avatar (slg, "cook" sessions only): slg.render text in, signing avatar out on the incoming video track.
 *
 * Privacy: the camera track stays attached for the whole session, but it is disabled
 * (black frames) except while the cook is talking to SignChef after the wake sign.
 */

export type Purpose = "cook" | "search" | "spike-sad";
export type CallStatus = "connecting" | "waiting" | "live" | "ended" | "error";

export type SessionHandlers = {
  status?: (s: CallStatus, info?: { queuePosition?: number | null; message?: string }) => void;
  interim?: (text: string) => void;
  final?: (text: string, confidence: number | null) => void;
  renderStarted?: (text: string) => void;
  /** Fired once the avatar has finished everything it was asked to sign. */
  renderIdle?: () => void;
  activity?: (state: "signing" | "idle") => void;
  avatarStream?: (stream: MediaStream) => void;
  /** Every raw event, for the spike page. */
  raw?: (ev: Record<string, unknown>, at: number) => void;
};

type Ev = Record<string, unknown>;

export class SignSession {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private callUrl: string | null = null;
  private secret: string | null = null;
  private admitted = false;
  private waiting = false; private startEvent: Ev | null = null; private startSent = false; private admitTimer: ReturnType<typeof setTimeout> | null = null; private mintAttempt = 0;
  private queue: Ev[] = [];
  private renderOpen = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private videoTrack: MediaStreamTrack | null;
  closed = false;

  constructor(
    private purpose: Purpose,
    private camera: MediaStream,
    private on: SessionHandlers,
    private opts: { avatar?: string } = {},
  ) {
    this.videoTrack = camera.getVideoTracks()[0] ?? null;
  }

  async connect(): Promise<void> {
    this.on.status?.("connecting");
    const mint = await fetch("/api/realtime-secret", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose: this.purpose, avatar: this.opts.avatar }),
    });
    const minted = await mint.json().catch(() => ({}));
    // A chosen avatar Sign-Speak won't take: fall back to the default one.
    if (mint.status === 400 && this.opts.avatar) {
      this.opts = {};
      return this.connect();
    }
    if (!mint.ok) { if (mint.status === 429 && this.mintAttempt < 3 && !this.closed) { const delay = [15000, 30000, 60000][this.mintAttempt++]; this.on.status?.("waiting", { message: `Queued — retrying in ${delay / 1000}s (429)` }); this.on.raw?.({ type: "client.retry_429", delay_ms: delay }, Date.now()); await new Promise((r) => setTimeout(r, delay)); if (this.closed) throw new Error("session closed while queued"); return this.connect(); }
      const msg =
        mint.status === 429
          ? "Too many camera sessions from this network. Try again in a while."
          : minted?.error?.message ?? minted?.error ?? `Could not start (${mint.status})`;
      throw new Error(String(msg));
    }
    this.secret = minted.client_secret?.value;
    if (!this.secret) throw new Error("Sign-Speak did not return a session secret");

    const pc = new RTCPeerConnection({ iceServers: minted.ice_servers ?? [] });
    this.pc = pc;
    const dc = pc.createDataChannel("sign-speak-events");
    this.dc = dc;
    dc.onmessage = (m) => this.handle(typeof m.data === "string" ? m.data : "");

    // The server reads audio from the first media section and video from the second,
    // so an audio section must come first even though we never send sound.
    pc.addTransceiver("audio", { direction: "sendonly" });
    if (this.videoTrack) {
      pc.addTransceiver(this.videoTrack, {
        direction: this.purpose === "cook" ? "sendrecv" : "sendonly",
        streams: [this.camera],
      });
    }
    pc.ontrack = (e) => {
      if (e.track.kind === "video") this.on.avatarStream?.(e.streams[0] ?? new MediaStream([e.track]));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") this.on.status?.("error", { message: "Connection to Sign-Speak failed." });
    };

    await pc.setLocalDescription(await pc.createOffer());
    await new Promise<void>((resolve) => {
      if (pc.iceGatheringState === "complete") return resolve();
      const done = () => pc.iceGatheringState === "complete" && resolve();
      pc.addEventListener("icegatheringstatechange", done);
      setTimeout(resolve, 2500);
    });

    const answer = await fetch("https://api.sign-speak.com/v1/realtime/calls", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.secret}`, "Content-Type": "application/sdp" },
      body: pc.localDescription?.sdp,
    });
    if (!answer.ok) {
      const err = await answer.json().catch(() => null);
      this.close(); throw new Error(err?.error?.message ?? `Sign-Speak refused the call (${answer.status})`);
    }
    const loc = answer.headers.get("Location");
    if (loc) this.callUrl = new URL(loc, "https://api.sign-speak.com/v1/realtime/calls").toString();
    try { await pc.setRemoteDescription({ type: "answer", sdp: await answer.text() }); } catch (e) { this.close(); throw e; }
  }

  /** Send camera frames to Sign-Speak (true) or black frames (false). */
  setVideoSending(on: boolean) {
    if (this.videoTrack) this.videoTrack.enabled = on;
  }

  startRecognition() {
    this.send({ type: "slr.start" });
  }
  stopRecognition() {
    this.send({ type: "slr.stop" });
  }

  /** Sign free text with the live avatar (cook sessions only). */
  render(text: string) {
    if (this.purpose !== "cook" || !text.trim()) return;
    this.renderOpen = Math.max(this.renderOpen, 0);
    this.armIdle(8000 + text.split(/\s+/).length * 900); // safety net if no events come back
    this.send({ type: "slg.render", text: text.slice(0, 10_000) });
  }
  cancelRender() {
    this.send({ type: "slg.cancel" });
  }

  close() {
    if (this.closed) return;
    this.closed = true; if (this.admitTimer) clearTimeout(this.admitTimer); this.queue = []; if (this.admitted && this.startSent && this.dc?.readyState === "open") { try { this.dc.send(JSON.stringify({ event_id: `evt_${crypto.randomUUID()}`, type: "slr.stop" })); } catch {} } this.startEvent = null; this.startSent = false; this.admitted = false; this.waiting = false;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    try {
      if (this.dc) { this.dc.onmessage = null; this.dc.onopen = null; this.dc.onclose = null; } this.dc?.close();
      if (this.pc) { this.pc.onconnectionstatechange = null; this.pc.ontrack = null; } this.pc?.close();
    } catch {
      /* already closed */
    }
    if (this.callUrl && this.secret) {
      fetch(this.callUrl, { method: "DELETE", keepalive: true, headers: { Authorization: `Bearer ${this.secret}` } }).catch(() => {});
    }
    this.on.status?.("ended");
  }

  private send(ev: Ev) { if (ev.type === "slr.start") { this.startEvent = ev; this.startSent = false; } if (ev.type === "slr.stop") { this.startEvent = null; this.startSent = false; }
    const full = { event_id: `evt_${crypto.randomUUID()}`, ...ev };
    // Events sent before the waiting room admits us are errors, so hold them.
    if (!this.admitted || this.dc?.readyState !== "open") {
      this.queue.push(full);
      return;
    }
    this.dc.send(JSON.stringify(full)); if (ev.type === "slr.start") this.startSent = true;
  }

  private flush() {
    const q = this.queue;
    this.queue = [];
    for (const ev of q) { this.dc?.send(JSON.stringify(ev)); if (ev.type === "slr.start") this.startSent = true; }
  }

  private admit() { if (this.closed) return; this.waiting = false; if (this.admitTimer) { clearTimeout(this.admitTimer); this.admitTimer = null; }
    if (this.admitted) return;
    this.admitted = true;
    this.on.status?.("live");
    this.flush();
  }

  private armIdle(ms: number) {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.renderOpen = 0;
      this.on.renderIdle?.();
    }, ms);
  }

  private handle(raw: string) {
    let ev: Ev;
    try {
      ev = JSON.parse(raw);
    } catch {
      return;
    }
    this.on.raw?.(ev, performance.now());
    const session = ev.session as { status?: string } | undefined;
    switch (ev.type) {
      case "session.created":
        if (session?.status === "active") this.admit();
        // If no waiting-room event follows, treat the session as admitted.
        else this.admitTimer = setTimeout(() => !this.waiting && !this.closed && this.admit(), 10000); // fallback only; late session.waiting/session_waiting re-queues slr.start until session.admitted
        break;
      case "session.waiting": this.admitted = false; if (this.startEvent && this.startSent) { this.startSent = false; this.queue.unshift({ event_id: `evt_${crypto.randomUUID()}`, ...this.startEvent }); this.on.raw?.({ type: "client.slr_start_requeued" }, Date.now()); }
        this.waiting = true;
        this.on.status?.("waiting", { queuePosition: (ev.queue_position as number | null) ?? null });
        break;
      case "session.admitted":
        this.admit();
        break;
      case "session.ended":
        this.on.status?.("ended");
        break;
      case "slr.transcript.delta":
        this.on.interim?.(String(ev.text ?? ""));
        break;
      case "slr.transcript.done":
        this.on.final?.(String(ev.text ?? "").trim(), typeof ev.confidence === "number" ? ev.confidence : null);
        break;
      case "sign_activity_detection.activity":
        this.on.activity?.(ev.state === "signing" ? "signing" : "idle");
        break;
      case "slg.render.started":
        this.renderOpen++;
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.on.renderStarted?.(String(ev.text ?? ""));
        break;
      case "slg.render.done":
        this.renderOpen = Math.max(0, this.renderOpen - 1);
        // The next sentence usually starts right away; call it idle after a short gap.
        if (this.renderOpen === 0) this.armIdle(1200);
        break;
      case "error": { if (String((ev.error as { code?: string; message?: string } | undefined)?.code ?? ev.code ?? "").includes("session_waiting") || String((ev.error as { code?: string; message?: string } | undefined)?.message ?? ev.message ?? "").includes("session_waiting")) { this.waiting = true; this.admitted = false; if (this.startEvent && this.startSent) { this.startSent = false; this.queue.unshift({ event_id: `evt_${crypto.randomUUID()}`, ...this.startEvent }); } this.on.status?.("waiting", { message: "Queued for a Sign-Speak slot (session_waiting) — will start on admission" }); this.on.raw?.({ type: "client.session_waiting_queued" }, Date.now()); break; }
        const err = (ev.error ?? ev) as { message?: string; fatal?: boolean };
        if (err.fatal || ev.fatal) this.on.status?.("error", { message: err.message ?? "Sign-Speak error" });
        break;
      }
    }
  }
}

export async function openCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
}

export function closeCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function cameraErrorMessage(e: unknown): string {
  if (e instanceof DOMException) {
    if (e.name === "NotAllowedError") return "Camera access was blocked. Allow the camera for this site in your browser settings, then try again.";
    if (e.name === "NotFoundError") return "No camera found on this device.";
    if (e.name === "NotReadableError") return "The camera is in use by another app.";
  }
  return e instanceof Error ? e.message : "Something went wrong with the camera.";
}
