import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  __resetSfxForTest,
  isMuted,
  playChime,
  playClack,
  playDraw,
  playGong,
  playHover,
  setMuted,
  toggleMute,
  unlockAudio,
} from './sfx.js';

function createFakeAudioContext() {
  const oscCalls: { type: string; started: boolean; stopped: boolean }[] = [];
  const bufferSourceCalls: { started: boolean; stopped: boolean }[] = [];
  const filterCalls: { type: string }[] = [];
  let masterGainValue = 0;

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn((v: number) => {
      masterGainValue = v;
    }),
  });

  class FakeAudioContext {
    public state: AudioContextState = 'running';
    public currentTime = 1.0;
    public sampleRate = 44100;
    public destination = {};

    createGain() {
      const gain = makeParam(0.5);
      return {
        gain,
        connect: vi.fn(),
      };
    }

    createBuffer(_ch: number, length: number, sampleRate: number) {
      const data = new Float32Array(length);
      return {
        sampleRate,
        getChannelData: () => data,
      };
    }

    createBufferSource() {
      const rec = { started: false, stopped: false };
      bufferSourceCalls.push(rec);
      return {
        buffer: null,
        loop: false,
        connect: vi.fn(),
        start: vi.fn(() => {
          rec.started = true;
        }),
        stop: vi.fn(() => {
          rec.stopped = true;
        }),
      };
    }

    createBiquadFilter() {
      const rec = { type: 'lowpass' };
      filterCalls.push(rec);
      return {
        get type() {
          return rec.type;
        },
        set type(v: string) {
          rec.type = v;
        },
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect: vi.fn(),
      };
    }

    createOscillator() {
      const rec = { type: 'sine', started: false, stopped: false };
      oscCalls.push(rec);
      return {
        get type() {
          return rec.type;
        },
        set type(v: string) {
          rec.type = v;
        },
        frequency: makeParam(440),
        connect: vi.fn(),
        start: vi.fn(() => {
          rec.started = true;
        }),
        stop: vi.fn(() => {
          rec.stopped = true;
        }),
      };
    }

    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
  }

  return {
    FakeAudioContext,
    oscCalls,
    bufferSourceCalls,
    filterCalls,
    getMasterGainValue: () => masterGainValue,
  };
}

describe('WebAudio sfx synthesizer', () => {
  const storage = new Map<string, string>();
  const origWindow = globalThis.window;
  const origLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    });
    __resetSfxForTest();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origWindow !== undefined) {
      globalThis.window = origWindow;
    }
    if (origLocalStorage !== undefined) {
      globalThis.localStorage = origLocalStorage;
    }
    __resetSfxForTest();
  });

  it('persists mute state in localStorage key ttt-muted', () => {
    expect(isMuted()).toBe(false);
    setMuted(true);
    expect(isMuted()).toBe(true);
    expect(storage.get('ttt-muted')).toBe('1');

    __resetSfxForTest();
    expect(isMuted()).toBe(true);

    expect(toggleMute()).toBe(false);
    expect(storage.get('ttt-muted')).toBe('0');
  });

  it('is a safe no-op before AudioContext unlock or when muted', () => {
    const fake = createFakeAudioContext();
    vi.stubGlobal('window', {
      AudioContext: fake.FakeAudioContext,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    // Before unlockAudio, no nodes should be scheduled
    playClack();
    playDraw();
    playChime();
    playGong();
    playHover();
    expect(fake.oscCalls.length).toBe(0);
    expect(fake.bufferSourceCalls.length).toBe(0);

    // After unlockAudio, sounds synthesize expected WebAudio nodes
    expect(unlockAudio()).not.toBeNull();
    playClack();
    expect(fake.bufferSourceCalls.length).toBe(1);
    expect(fake.filterCalls[0].type).toBe('bandpass');
    expect(fake.oscCalls.length).toBe(1);

    playDraw();
    expect(fake.bufferSourceCalls.length).toBe(2);

    const oscBeforeChime = fake.oscCalls.length;
    playChime();
    expect(fake.oscCalls.length - oscBeforeChime).toBe(3);

    const oscBeforeGong = fake.oscCalls.length;
    playGong();
    expect(fake.oscCalls.length - oscBeforeGong).toBeGreaterThanOrEqual(5);

    // When muted, no new nodes are created
    setMuted(true);
    const countWhenMuted = fake.bufferSourceCalls.length;
    playClack();
    playGong();
    expect(fake.bufferSourceCalls.length).toBe(countWhenMuted);
    expect(fake.getMasterGainValue()).toBe(0);
  });

  it('throttles rapid playHover calls', () => {
    const fake = createFakeAudioContext();
    vi.stubGlobal('window', {
      AudioContext: fake.FakeAudioContext,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    let fakeNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);

    unlockAudio();
    playHover();
    expect(fake.bufferSourceCalls.length).toBe(1);

    // Within throttle window -> suppressed
    fakeNow += 20;
    playHover();
    expect(fake.bufferSourceCalls.length).toBe(1);

    // Past throttle window -> plays again
    fakeNow += 80;
    playHover();
    expect(fake.bufferSourceCalls.length).toBe(2);
  });
});
