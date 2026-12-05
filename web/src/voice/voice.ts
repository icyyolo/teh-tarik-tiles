export type BotSeat = 1 | 2 | 3;
export type SpeakerSeat = 0 | 1 | 2 | 3;
export type ReactEvent = 'discard' | 'claim' | 'win' | 'draw' | 'handStart' | 'turn';

export interface AudioPayload {
  mimeType: string;
  data: string;
}

export interface VoiceHooks {
  onSpeak?(seat: SpeakerSeat, text: string, durationMs: number): void;
  onTalking?(seat: SpeakerSeat, on: boolean): void;
}

export interface CoachReply {
  heard?: string;
  text: string;
}

export interface GameStateSummaryInput {
  myHand: string[];
  discards: string[];
  wind?: string;
  tilesLeft?: number;
}

interface SpeechItem {
  seat: SpeakerSeat;
  text: string;
  audio?: AudioPayload;
}

interface RecordingSession {
  recorder: MediaRecorder;
  stream: MediaStream;
  state?: string;
  timerId: ReturnType<typeof setTimeout> | null;
  resultPromise: Promise<CoachReply | null>;
}

const MUTED_STORAGE_KEY = 'ttt-voice-muted';
const PER_SEAT_COOLDOWN_MS = 12_000;
const GLOBAL_COOLDOWN_MS = 4_000;
const MAX_WAITING_QUEUE = 2;
const DEFAULT_SPEAK_DURATION_MS = 3_000;
const MAX_RECORD_MS = 15_000;
const MAX_SUMMARY_DISCARDS = 16;
const MAX_SUMMARY_CHARS = 1_800;

const BYPASS_SEAT_THROTTLE_EVENTS = new Set<string>(['win', 'handStart']);

const PREFERRED_RECORDING_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

function readMutedFromStorage(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(MUTED_STORAGE_KEY);
    return raw === 'true' || raw === '1';
  } catch {
    return false;
  }
}

function writeMutedToStorage(muted: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(MUTED_STORAGE_KEY, String(muted));
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function normalizeMimeType(raw: string | undefined): string {
  const base = (raw ?? '').split(';')[0]?.trim();
  return base || 'audio/webm';
}

function pickRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return PREFERRED_RECORDING_MIME_TYPES.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as typeof globalThis & { webkitAudioContext?: new () => AudioContext };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function summarizeState(input: GameStateSummaryInput): string {
  const parts: string[] = [];

  if (input.wind && input.wind.trim()) {
    parts.push(`Round wind: ${input.wind.trim()}.`);
  }

  if (typeof input.tilesLeft === 'number' && Number.isFinite(input.tilesLeft)) {
    parts.push(`Tiles left: ${Math.max(0, Math.floor(input.tilesLeft))}.`);
  }

  const hand = Array.isArray(input.myHand) ? input.myHand.filter(Boolean) : [];
  if (hand.length > 0) {
    parts.push(`My hand (${hand.length}): ${hand.join(', ')}.`);
  } else {
    parts.push('My hand: empty.');
  }

  const discards = Array.isArray(input.discards) ? input.discards.filter(Boolean) : [];
  if (discards.length > 0) {
    const recent = discards.slice(-MAX_SUMMARY_DISCARDS);
    if (discards.length > MAX_SUMMARY_DISCARDS) {
      parts.push(`Recent discards (last ${recent.length} of ${discards.length}): ${recent.join(', ')}.`);
    } else {
      parts.push(`Discards: ${recent.join(', ')}.`);
    }
  } else {
    parts.push('Discards: none.');
  }

  const summary = parts.join(' ').trim();
  if (summary.length <= MAX_SUMMARY_CHARS) {
    return summary;
  }
  return `${summary.slice(0, MAX_SUMMARY_CHARS - 1).trimEnd()}…`;
}

export class Voice {
  private readonly hooks: VoiceHooks;
  private _muted: boolean;

  private lastGlobalReactAt: number | null = null;
  private readonly lastSeatReactAt = new Map<BotSeat, number>();

  private audioCtx: AudioContext | null = null;
  private audioEl: HTMLAudioElement | null = null;

  private readonly queue: SpeechItem[] = [];
  private playing = false;
  private cancelCurrentPlayback: (() => void) | null = null;

  private recordingSession: RecordingSession | null = null;
  private pendingAutoStopResult: Promise<CoachReply | null> | null = null;

  constructor(hooks: VoiceHooks = {}) {
    this.hooks = hooks;
    this._muted = readMutedFromStorage();
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    const next = Boolean(value);
    if (this._muted === next) return;
    this._muted = next;
    writeMutedToStorage(next);
    if (next) {
      this.stopActiveAudioOnly();
    }
  }

  get isListening(): boolean {
    return this.recordingSession !== null;
  }

  stop(): void {
    this.queue.length = 0;
    this.stopActiveAudioOnly();
  }

  private stopActiveAudioOnly(): void {
    if (this.cancelCurrentPlayback) {
      const cancel = this.cancelCurrentPlayback;
      this.cancelCurrentPlayback = null;
      cancel();
    }
  }

  async react(seat: BotSeat, event: ReactEvent | string, detail?: string): Promise<string | null> {
    try {
      const now = Date.now();
      if (this.lastGlobalReactAt !== null && now - this.lastGlobalReactAt < GLOBAL_COOLDOWN_MS) {
        return null;
      }

      if (!BYPASS_SEAT_THROTTLE_EVENTS.has(event)) {
        const lastSeatAt = this.lastSeatReactAt.get(seat);
        if (lastSeatAt !== undefined && now - lastSeatAt < PER_SEAT_COOLDOWN_MS) {
          return null;
        }
      }

      this.lastGlobalReactAt = now;
      this.lastSeatReactAt.set(seat, now);

      const payload: Record<string, unknown> = {
        seat,
        event,
        withAudio: !this._muted,
      };
      if (detail && detail.trim()) {
        payload.detail = detail.trim();
      }

      const res = await fetch('/api/gemini/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as { text?: unknown; audio?: AudioPayload };
      const text = typeof data.text === 'string' ? data.text.trim() : '';
      if (!text) {
        return null;
      }

      this.enqueueSpeech({ seat, text, audio: data.audio }, false);
      return text;
    } catch {
      return null;
    }
  }

  async ask(questionText: string, state?: string): Promise<CoachReply | null> {
    const question = questionText.trim();
    if (!question) return null;

    try {
      const payload: Record<string, unknown> = {
        question,
        withAudio: !this._muted,
      };
      if (state && state.trim()) {
        payload.state = state.trim();
      }

      const res = await fetch('/api/gemini/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as { heard?: unknown; text?: unknown; audio?: AudioPayload };
      const text = typeof data.text === 'string' ? data.text.trim() : '';
      if (!text) {
        return null;
      }

      const heard = typeof data.heard === 'string' && data.heard.trim() ? data.heard.trim() : undefined;
      this.enqueueSpeech({ seat: 0, text, audio: data.audio }, true);
      return heard ? { heard, text } : { text };
    } catch {
      return null;
    }
  }

  /** Synthesise and play a prepared line (e.g. Ah Ma intro, teaching hint, or unlocked line). */
  async speakText(
    rawText: string,
    options: { seat?: SpeakerSeat; voice?: string; priority?: boolean } = {},
  ): Promise<boolean> {
    const text = rawText.trim();
    if (!text) return false;

    const seat: SpeakerSeat = options.seat ?? 0;
    const priority = options.priority ?? seat === 0;
    let audio: AudioPayload | undefined;

    if (!this._muted) {
      try {
        const payload: Record<string, unknown> = { text };
        if (options.voice) {
          payload.voice = options.voice;
        }
        const res = await fetch('/api/gemini/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = (await res.json()) as { audio?: AudioPayload };
          if (data.audio?.data) {
            audio = data.audio;
          }
        }
      } catch {
        // Fall back to silent caption display when offline or TTS fails.
      }
    }

    this.enqueueSpeech({ seat, text, audio }, priority);
    return true;
  }

  async startListening(state?: string): Promise<boolean> {
    if (this.recordingSession) {
      if (state !== undefined) {
        this.recordingSession.state = state;
      }
      return true;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      console.warn('[voice] Microphone recording is not supported in this browser.');
      return false;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      console.warn('[voice] Could not access microphone:', err);
      return false;
    }

    try {
      const preferredMime = pickRecordingMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const chunks: Blob[] = [];
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      });

      let resolveResult!: (reply: CoachReply | null) => void;
      const resultPromise = new Promise<CoachReply | null>((resolve) => {
        resolveResult = resolve;
      });

      const session: RecordingSession = {
        recorder,
        stream,
        state,
        timerId: null,
        resultPromise,
      };

      recorder.addEventListener('stop', () => {
        if (session.timerId !== null) {
          clearTimeout(session.timerId);
          session.timerId = null;
        }
        stream.getTracks().forEach((track) => track.stop());

        if (this.recordingSession === session) {
          this.recordingSession = null;
          this.pendingAutoStopResult = resultPromise;
        }

        void (async () => {
          try {
            if (chunks.length === 0) {
              resolveResult(null);
              return;
            }
            const mimeType = normalizeMimeType(recorder.mimeType || preferredMime || chunks[0]?.type);
            const blob = new Blob(chunks, { type: mimeType });
            if (blob.size === 0) {
              resolveResult(null);
              return;
            }

            const buffer = await blob.arrayBuffer();
            const base64 = uint8ArrayToBase64(new Uint8Array(buffer));
            const reply = await this.sendCoachAudio({ mimeType, data: base64 }, session.state);
            resolveResult(reply);
          } catch {
            resolveResult(null);
          }
        })();
      });

      recorder.addEventListener('error', () => {
        if (session.timerId !== null) {
          clearTimeout(session.timerId);
          session.timerId = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        if (this.recordingSession === session) {
          this.recordingSession = null;
        }
        resolveResult(null);
      });

      this.pendingAutoStopResult = null;
      this.recordingSession = session;

      session.timerId = setTimeout(() => {
        session.timerId = null;
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // Ignore stop error if already inactive.
          }
        }
      }, MAX_RECORD_MS);

      recorder.start();
      return true;
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      console.warn('[voice] Failed to start MediaRecorder:', err);
      return false;
    }
  }

  async stopListening(state?: string): Promise<CoachReply | null> {
    const session = this.recordingSession;
    if (session) {
      if (state !== undefined) {
        session.state = state;
      }
      if (session.timerId !== null) {
        clearTimeout(session.timerId);
        session.timerId = null;
      }
      this.recordingSession = null;
      this.pendingAutoStopResult = null;

      if (session.recorder.state !== 'inactive') {
        try {
          session.recorder.stop();
        } catch {
          session.stream.getTracks().forEach((track) => track.stop());
          return null;
        }
      }
      return session.resultPromise;
    }

    if (this.pendingAutoStopResult) {
      const pending = this.pendingAutoStopResult;
      this.pendingAutoStopResult = null;
      return pending;
    }

    return null;
  }

  private getActiveSession(): RecordingSession | null {
    return this.recordingSession;
  }

  async askByVoice(state?: string): Promise<CoachReply | null> {
    if (this.getActiveSession()) {
      return this.stopListening(state);
    }

    const started = await this.startListening(state);
    const session = this.getActiveSession();
    if (!started || !session) {
      return null;
    }

    return session.resultPromise;
  }

  private async sendCoachAudio(audio: AudioPayload, state?: string): Promise<CoachReply | null> {
    try {
      const payload: Record<string, unknown> = {
        audio,
        withAudio: !this._muted,
      };
      if (state && state.trim()) {
        payload.state = state.trim();
      }

      const res = await fetch('/api/gemini/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as { heard?: unknown; text?: unknown; audio?: AudioPayload };
      const text = typeof data.text === 'string' ? data.text.trim() : '';
      if (!text) {
        return null;
      }

      const heard = typeof data.heard === 'string' && data.heard.trim() ? data.heard.trim() : undefined;
      this.enqueueSpeech({ seat: 0, text, audio: data.audio }, true);
      return heard ? { heard, text } : { text };
    } catch {
      return null;
    }
  }

  private enqueueSpeech(item: SpeechItem, priority: boolean): void {
    if (this.playing) {
      if (this.queue.length >= MAX_WAITING_QUEUE) {
        if (!priority) {
          return;
        }
        const botIdx = this.queue.findIndex((queued) => queued.seat !== 0);
        if (botIdx >= 0) {
          this.queue.splice(botIdx, 1);
        } else {
          this.queue.shift();
        }
      }
      this.queue.push(item);
      return;
    }

    this.playing = true;
    void this.drainQueue(item);
  }

  private async drainQueue(first: SpeechItem): Promise<void> {
    let current: SpeechItem | undefined = first;
    try {
      while (current) {
        await this.playItem(current);
        current = this.queue.shift();
      }
    } finally {
      this.playing = false;
      this.cancelCurrentPlayback = null;
    }
  }

  private async playItem(item: SpeechItem): Promise<void> {
    if (!this._muted && item.audio?.data) {
      const playedViaWebAudio = await this.tryPlayWithAudioContext(item);
      if (playedViaWebAudio) return;

      const playedViaElement = await this.tryPlayWithAudioElement(item);
      if (playedViaElement) return;
    }

    await this.playSilently(item, DEFAULT_SPEAK_DURATION_MS);
  }

  private async tryPlayWithAudioContext(item: SpeechItem): Promise<boolean> {
    const AudioCtxCtor = getAudioContextConstructor();
    if (!AudioCtxCtor || !item.audio?.data) {
      return false;
    }

    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtxCtor();
      }
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const bytes = base64ToUint8Array(item.audio.data);
      const bufferCopy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const decoded = await ctx.decodeAudioData(bufferCopy);

      if (this._muted) {
        return false;
      }

      const durationMs =
        Number.isFinite(decoded.duration) && decoded.duration > 0
          ? Math.round(decoded.duration * 1000)
          : DEFAULT_SPEAK_DURATION_MS;

      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(ctx.destination);

      this.notifySpeak(item.seat, item.text, durationMs);
      this.notifyTalking(item.seat, true);

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          this.cancelCurrentPlayback = null;
          source.onended = null;
          try {
            source.disconnect();
          } catch {
            // Ignore disconnect errors.
          }
          this.notifyTalking(item.seat, false);
          resolve();
        };

        this.cancelCurrentPlayback = () => {
          try {
            source.stop();
          } catch {
            // Ignore if already stopped.
          }
          finish();
        };

        source.onended = finish;
        source.start(0);
      });

      return true;
    } catch {
      return false;
    }
  }

  private async tryPlayWithAudioElement(item: SpeechItem): Promise<boolean> {
    if (typeof Audio === 'undefined' || !item.audio?.data) {
      return false;
    }

    let objectUrl: string | null = null;
    try {
      if (!this.audioEl) {
        this.audioEl = new Audio();
      }
      const el = this.audioEl;
      el.pause();

      const bytes = base64ToUint8Array(item.audio.data);
      const mime = item.audio.mimeType || 'audio/wav';
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
        objectUrl = URL.createObjectURL(blob);
        el.src = objectUrl;
      } else {
        el.src = `data:${mime};base64,${item.audio.data}`;
      }

      const durationMs = await new Promise<number>((resolve) => {
        const onMeta = () => {
          cleanup();
          const d = el.duration;
          resolve(Number.isFinite(d) && d > 0 ? Math.round(d * 1000) : DEFAULT_SPEAK_DURATION_MS);
        };
        const onErr = () => {
          cleanup();
          resolve(DEFAULT_SPEAK_DURATION_MS);
        };
        const timer = setTimeout(() => {
          cleanup();
          resolve(DEFAULT_SPEAK_DURATION_MS);
        }, 500);
        const cleanup = () => {
          clearTimeout(timer);
          el.removeEventListener('loadedmetadata', onMeta);
          el.removeEventListener('error', onErr);
        };
        el.addEventListener('loadedmetadata', onMeta);
        el.addEventListener('error', onErr);
        el.load();
      });

      if (this._muted) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        return false;
      }

      this.notifySpeak(item.seat, item.text, durationMs);
      this.notifyTalking(item.seat, true);

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (err?: unknown) => {
          if (settled) return;
          settled = true;
          this.cancelCurrentPlayback = null;
          el.onended = null;
          el.onerror = null;
          if (objectUrl) {
            URL.revokeObjectURL(objectUrl);
            objectUrl = null;
          }
          this.notifyTalking(item.seat, false);
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        };

        this.cancelCurrentPlayback = () => {
          el.pause();
          el.currentTime = 0;
          finish();
        };

        el.onended = () => finish();
        el.onerror = () => finish(new Error('Audio element playback failed'));

        const playPromise = el.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => finish(err));
        }
      });

      return true;
    } catch {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      return false;
    }
  }

  private async playSilently(item: SpeechItem, durationMs: number): Promise<void> {
    this.notifySpeak(item.seat, item.text, durationMs);
    this.notifyTalking(item.seat, true);

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        this.cancelCurrentPlayback = null;
        clearTimeout(timer);
        this.notifyTalking(item.seat, false);
        resolve();
      };

      const timer = setTimeout(finish, durationMs);
      this.cancelCurrentPlayback = finish;
    });
  }

  private notifySpeak(seat: SpeakerSeat, text: string, durationMs: number): void {
    try {
      this.hooks.onSpeak?.(seat, text, durationMs);
    } catch (err) {
      console.warn('[voice] onSpeak hook error:', err);
    }
  }

  private notifyTalking(seat: SpeakerSeat, on: boolean): void {
    try {
      this.hooks.onTalking?.(seat, on);
    } catch (err) {
      console.warn('[voice] onTalking hook error:', err);
    }
  }
}
