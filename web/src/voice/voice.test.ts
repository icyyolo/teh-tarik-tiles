import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Voice, summarizeState } from './voice';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('summarizeState', () => {
  it('formats wind, tilesLeft, hand, and discards into a short summary', () => {
    const summary = summarizeState({
      myHand: ['1 Dots', '2 Dots', '3 Dots', 'Red Dragon'],
      discards: ['East', '9 Bamboo'],
      wind: 'East',
      tilesLeft: 48,
    });

    expect(summary).toContain('Round wind: East.');
    expect(summary).toContain('Tiles left: 48.');
    expect(summary).toContain('My hand (4): 1 Dots, 2 Dots, 3 Dots, Red Dragon.');
    expect(summary).toContain('Discards: East, 9 Bamboo.');
  });

  it('handles missing optional fields and empty arrays cleanly', () => {
    const summary = summarizeState({
      myHand: [],
      discards: [],
    });

    expect(summary).not.toContain('Round wind:');
    expect(summary).not.toContain('Tiles left:');
    expect(summary).toContain('My hand: empty.');
    expect(summary).toContain('Discards: none.');
  });

  it('truncates long discard histories to the most recent tiles', () => {
    const discards = Array.from({ length: 24 }, (_, i) => `Tile-${i + 1}`);
    const summary = summarizeState({
      myHand: ['1 Bamboo', '2 Bamboo'],
      discards,
    });

    expect(summary).toContain('last 16 of 24');
    expect(summary).toContain('Tile-24');
    expect(summary).not.toContain('Tile-1,');
  });
});

describe('Voice throttling and client behavior', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let storage: Storage;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-17T12:00:00.000Z'));
    fetchMock = vi.fn();
    storage = createMemoryStorage();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('enforces 4s global throttle and 12s per-seat throttle', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ text: 'Wah steady lah!' }),
    );

    const voice = new Voice();

    // First call succeeds immediately.
    const first = await voice.react(1, 'discard', '5 Dots');
    expect(first).toBe('Wah steady lah!');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/gemini/react');
    expect(JSON.parse(String(init.body))).toEqual({
      seat: 1,
      event: 'discard',
      detail: '5 Dots',
      withAudio: true,
    });

    // Different seat within 4s is blocked by global throttle.
    vi.advanceTimersByTime(3999);
    expect(await voice.react(2, 'discard')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // At 4000ms, a different seat succeeds.
    vi.advanceTimersByTime(1);
    expect(await voice.react(2, 'claim')).toBe('Wah steady lah!');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // At +4000ms (total 8000ms since seat 1), seat 1 is still within its 12s per-seat cooldown.
    vi.advanceTimersByTime(4000);
    expect(await voice.react(1, 'discard')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // At 11999ms since seat 1's first line, still blocked.
    vi.advanceTimersByTime(3999);
    expect(await voice.react(1, 'discard')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // At 12000ms since seat 1's first line, seat 1 succeeds again.
    vi.advanceTimersByTime(1);
    expect(await voice.react(1, 'draw')).toBe('Wah steady lah!');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    voice.stop();
  });

  it('allows win and handStart to bypass per-seat throttle while respecting 4s global throttle', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ text: 'Huat ah!' }),
    );

    const voice = new Voice();

    // Seat 1 reacts at t=0.
    expect(await voice.react(1, 'discard')).toBe('Huat ah!');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Within 4s global window, even 'win' is throttled.
    vi.advanceTimersByTime(3999);
    expect(await voice.react(1, 'win')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // At t=4000ms (< 12s per-seat), seat 1 'win' bypasses per-seat throttle.
    vi.advanceTimersByTime(1);
    expect(await voice.react(1, 'win', 'self-draw')).toBe('Huat ah!');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // At t=8000ms (< 12s since t=4000ms), seat 1 'handStart' also bypasses per-seat throttle.
    vi.advanceTimersByTime(4000);
    expect(await voice.react(1, 'handStart')).toBe('Huat ah!');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // At t=12000ms (< 12s since t=8000ms), normal 'discard' for seat 1 is blocked.
    vi.advanceTimersByTime(4000);
    expect(await voice.react(1, 'discard')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    voice.stop();
  });

  it('never throws on network failure or HTTP error responses', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    const voice = new Voice();

    await expect(voice.react(1, 'discard')).resolves.toBeNull();

    vi.advanceTimersByTime(4000);
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'Upstream failure' }, 502));
    await expect(voice.react(2, 'claim')).resolves.toBeNull();

    voice.stop();
  });

  it('persists muted state in localStorage and sends withAudio=false when muted', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ text: 'Steady pom pi pi!' }));

    const voice = new Voice();
    expect(voice.muted).toBe(false);

    voice.muted = true;
    expect(storage.getItem('ttt-voice-muted')).toBe('true');

    // New instance picks up persisted muted state.
    const voice2 = new Voice();
    expect(voice2.muted).toBe(true);

    await voice2.react(3, 'discard');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body)).withAudio).toBe(false);

    voice.stop();
    voice2.stop();
  });

  it('calls onSpeak/onTalking hooks and plays queued lines sequentially without overlap', async () => {
    const spoke: Array<{ seat: number; text: string; durationMs: number }> = [];
    const talking: Array<{ seat: number; on: boolean }> = [];

    const voice = new Voice({
      onSpeak: (seat, text, durationMs) => spoke.push({ seat, text, durationMs }),
      onTalking: (seat, on) => talking.push({ seat, on }),
    });

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ text: 'Line 1' }))
      .mockResolvedValueOnce(jsonResponse({ text: 'Line 2' }))
      .mockResolvedValueOnce(jsonResponse({ text: 'Line 3' }));

    // Start playing Line 1 (seat 1) immediately (duration 3000ms).
    expect(await voice.react(1, 'discard')).toBe('Line 1');
    expect(spoke).toEqual([{ seat: 1, text: 'Line 1', durationMs: 3000 }]);
    expect(talking).toEqual([{ seat: 1, on: true }]);

    // Enqueue 2 waiting items via coach ask().
    expect(await voice.ask('Q2')).toEqual({ text: 'Line 2' });
    expect(await voice.ask('Q3')).toEqual({ text: 'Line 3' });

    // Only Line 1 is speaking so far; Line 2 & Line 3 wait in queue.
    expect(spoke).toHaveLength(1);

    // Advance 3000ms -> Line 1 ends, Line 2 starts.
    await vi.advanceTimersByTimeAsync(3000);
    expect(spoke.map((s) => s.text)).toEqual(['Line 1', 'Line 2']);

    // Advance another 3000ms -> Line 2 ends, Line 3 starts.
    await vi.advanceTimersByTimeAsync(3000);
    expect(spoke.map((s) => s.text)).toEqual(['Line 1', 'Line 2', 'Line 3']);

    // Advance another 3000ms -> Line 3 ends.
    await vi.advanceTimersByTimeAsync(3000);
    expect(talking).toEqual([
      { seat: 1, on: true },
      { seat: 1, on: false },
      { seat: 0, on: true },
      { seat: 0, on: false },
      { seat: 0, on: true },
      { seat: 0, on: false },
    ]);
  });

  it('drops non-priority bot reactions when 2 items are already waiting in the playback queue', async () => {
    const spoke: string[] = [];
    const voice = new Voice({
      onSpeak: (_seat, text) => spoke.push(text),
    });

    // Use a custom AudioContext with a long 20s clip so the first clip stays playing across 4s throttle windows.
    const endCallbacks: Array<() => void> = [];
    class FakeAudioContext {
      state = 'running';
      destination = {};
      async resume() {}
      async decodeAudioData() {
        return { duration: 20 };
      }
      createBufferSource() {
        const src = {
          buffer: null as unknown,
          onended: null as (() => void) | null,
          connect() {},
          disconnect() {},
          start() {
            endCallbacks.push(() => src.onended?.());
          },
          stop() {
            src.onended?.();
          },
        };
        return src;
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);

    const fakeAudio = { mimeType: 'audio/wav', data: 'UklGRg==' };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ text: 'First', audio: fakeAudio }))
      .mockResolvedValueOnce(jsonResponse({ text: 'Wait-1', audio: fakeAudio }))
      .mockResolvedValueOnce(jsonResponse({ text: 'Wait-2', audio: fakeAudio }))
      .mockResolvedValueOnce(jsonResponse({ text: 'Dropped-3', audio: fakeAudio }));

    expect(await voice.react(1, 'discard')).toBe('First');
    // Wait a microtask for decodeAudioData + start()
    await Promise.resolve();
    await Promise.resolve();
    expect(spoke).toEqual(['First']);

    // Queue Wait-1 at +4s
    vi.advanceTimersByTime(4000);
    expect(await voice.react(2, 'discard')).toBe('Wait-1');

    // Queue Wait-2 at +8s
    vi.advanceTimersByTime(4000);
    expect(await voice.react(3, 'discard')).toBe('Wait-2');

    // Queue now has 2 waiting -> Dropped-3 at +12s should still return text but be dropped from playback
    vi.advanceTimersByTime(4000);
    expect(await voice.react(1, 'discard')).toBe('Dropped-3');

    // Drain playback queue completely
    for (let i = 0; i < 4; i += 1) {
      endCallbacks.shift()?.();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }

    expect(spoke).toEqual(['First', 'Wait-1', 'Wait-2']);
    voice.stop();
  });

  it('posts text questions to /api/gemini/coach and triggers seat 0 hooks', async () => {
    const spoke: Array<{ seat: number; text: string; durationMs: number }> = [];
    const talking: Array<{ seat: number; on: boolean }> = [];

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ text: 'Try keeping your triplets and discard lone winds.' }),
    );

    const voice = new Voice({
      onSpeak: (seat, text, durationMs) => spoke.push({ seat, text, durationMs }),
      onTalking: (seat, on) => talking.push({ seat, on }),
    });

    const reply = await voice.ask('What should I discard?', 'My hand (3): 1 Dots, 2 Dots, East.');
    expect(reply).toEqual({
      text: 'Try keeping your triplets and discard lone winds.',
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/gemini/coach');
    expect(JSON.parse(String(init.body))).toEqual({
      question: 'What should I discard?',
      state: 'My hand (3): 1 Dots, 2 Dots, East.',
      withAudio: true,
    });

    expect(spoke).toEqual([
      { seat: 0, text: 'Try keeping your triplets and discard lone winds.', durationMs: 3000 },
    ]);
    expect(talking).toEqual([{ seat: 0, on: true }]);

    vi.advanceTimersByTime(3000);
    await Promise.resolve();
    expect(talking).toEqual([
      { seat: 0, on: true },
      { seat: 0, on: false },
    ]);
  });

  it('calls /api/gemini/tts for speakText and gracefully falls back when muted or offline', async () => {
    const spoke: Array<{ seat: number; text: string }> = [];
    const voice = new Voice({
      onSpeak: (seat, text) => spoke.push({ seat, text }),
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ audio: { mimeType: 'audio/wav', data: '' } }));
    expect(await voice.speakText('Welcome to Block 88!', { seat: 0, voice: 'Aoede' })).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/gemini/tts', expect.objectContaining({ method: 'POST' }));
    expect(spoke).toEqual([{ seat: 0, text: 'Welcome to Block 88!' }]);

    // When muted, skips TTS fetch but still emits onSpeak caption.
    await vi.advanceTimersByTimeAsync(3000);
    voice.muted = true;
    fetchMock.mockClear();
    expect(await voice.speakText('Muted caption still shows.')).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(spoke).toHaveLength(2);
    voice.stop();
  });
});
