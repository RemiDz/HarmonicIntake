import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRecording } from '@/lib/audio/recorder';
import { useAudioAnalysis } from '@/hooks/useAudioAnalysis';
import { useTonePlayer } from '@/hooks/useTonePlayer';

vi.mock('@/lib/audio/ui-sounds', () => ({
  playTing: vi.fn(),
  playChord: vi.fn(),
  hapticBuzz: vi.fn(),
  hapticDoubleBuzz: vi.fn(),
}));

const mockPitch = vi.hoisted(() => vi.fn(() => 220));
vi.mock('@/lib/audio/pitch-detection', () => ({ detectPitch: mockPitch }));

function mockStream() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn(), readyState: 'live' });
  return { track, getTracks: () => [track] };
}

const contexts: AudioMock[] = [];
const userMedia = vi.fn();
const connected = vi.fn();
const oscillators = vi.fn();
const frequencies = vi.fn();
const panning = vi.fn();
const stopTone = vi.fn();
const resume = vi.fn();
let hasVoice = true;
let suspended = false;
class AudioMock extends EventTarget {
  constructor() {
    super();
    contexts.push(this);
  }
  state = suspended ? 'suspended' : 'running';
  currentTime = 0;
  sampleRate = 44100;
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  resume = resume;
  createMediaStreamSource = () => ({ connect: connected, disconnect: vi.fn() });
  destination = {};
  createGain = vi.fn(() => ({
    gain: {
      value: 1,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    },
    connect: vi.fn((target: unknown) => target),
    disconnect: vi.fn(),
  }));
  analyserConnect = vi.fn();
  analyserDisconnect = vi.fn();
  createAnalyser = () => ({
    connect: this.analyserConnect,
    disconnect: this.analyserDisconnect,
    fftSize: 4096,
    frequencyBinCount: 2048,
    minDecibels: -100,
    getFloatTimeDomainData: (array: Float32Array) => array.fill(hasVoice ? 0.1 : 0),
    getFloatFrequencyData: (array: Float32Array) => {
      array.fill(-Infinity);
      if (hasVoice) array[20] = -12;
    },
  });
  createOscillator = () => ({
    frequency: { setValueAtTime: frequencies },
    connect: (target: unknown) => target,
    start: oscillators,
    stop: stopTone,
    disconnect: vi.fn(),
  });
  createStereoPanner = () => ({
    pan: { setValueAtTime: panning },
    connect: (target: unknown) => target,
  });
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'setTimeout',
      'clearTimeout',
      'performance',
      'Date',
    ],
  });
  vi.stubGlobal('AudioContext', AudioMock);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: userMedia } });
  contexts.length = 0;
  hasVoice = true;
  suspended = false;
  mockPitch.mockImplementation(() => (hasVoice ? 220 : -1));
  userMedia.mockImplementation(async () => mockStream());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('microphone lifecycle', () => {
  it('keeps the input graph active through a muted output and disconnects on stop', async () => {
    const recorder = await startRecording();
    const ctx = contexts[0];
    const request = userMedia.mock.calls[0][0].audio;
    expect(request.channelCount.ideal).toBe(1);
    expect(request.sampleRate).toBeUndefined();
    const outputGain = ctx.createGain.mock.results[0].value;
    expect(outputGain.gain.value).toBe(0);
    expect(outputGain.connect).toHaveBeenCalledWith(ctx.destination);
    expect(ctx.analyserConnect).toHaveBeenCalledWith(outputGain);
    expect(outputGain.connect.mock.invocationCallOrder[0]).toBeLessThan(
      connected.mock.invocationCallOrder[0],
    );
    recorder.stop();
    recorder.stop();
    expect(outputGain.disconnect).toHaveBeenCalledOnce();
    expect(ctx.analyserDisconnect).toHaveBeenCalledOnce();
  });

  it('releases the track and audio context on connection failure', async () => {
    const stream = mockStream();
    userMedia.mockResolvedValueOnce(stream);
    connected.mockImplementationOnce(() => {
      throw Error('failed to connect');
    });
    await expect(startRecording()).rejects.toThrow('failed to connect');
    expect(stream.track.stop).toHaveBeenCalledOnce();
    expect(contexts[0].close).toHaveBeenCalledOnce();
  });

  it('prepares on the permission tap, starts sampling only after the countdown and releases on unmount', async () => {
    const stream = mockStream();
    userMedia.mockResolvedValueOnce(stream);
    const { result, unmount } = renderHook(useAudioAnalysis);
    act(() => {
      result.current.start();
    });
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    expect(userMedia).toHaveBeenCalledOnce();
    expect(result.current.screen).toBe('countdown');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(mockPitch).not.toHaveBeenCalled();
    act(() => result.current.beginRecording());
    expect(result.current.screen).toBe('recording');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(mockPitch).toHaveBeenCalled();
    unmount();
    expect(stream.track.stop).toHaveBeenCalledOnce();
    expect(contexts[0].close).toHaveBeenCalledOnce();
  });

  it('ignores a late permission grant after cancellation and stops the incoming track', async () => {
    const stream = mockStream();
    let grant!: () => void;
    userMedia.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          grant = () => resolve(stream);
        }),
    );
    const { result } = renderHook(useAudioAnalysis);
    act(() => {
      result.current.confirmMicPermission();
      result.current.confirmMicPermission();
    });
    expect(userMedia).toHaveBeenCalledOnce();
    expect(result.current.micPending).toBe(true);
    act(() => result.current.cancel());
    await act(async () => grant());
    expect(stream.track.stop).toHaveBeenCalledOnce();
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(result.current.screen).toBe('idle');
    expect(result.current.micPending).toBe(false);
  });

  it('responds to device loss and prevents the old countdown from starting a recording', async () => {
    const stream = mockStream();
    userMedia.mockResolvedValueOnce(stream);
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    act(() => {
      stream.track.dispatchEvent(new Event('ended'));
    });
    act(() => result.current.beginRecording());
    expect(result.current.screen).toBe('mic-permission');
    expect(result.current.error).toBeTruthy();
    expect(stream.track.stop).toHaveBeenCalledOnce();
  });

  it('stops capturing when the page is hidden even if animation frames are suspended', async () => {
    const stream = mockStream();
    userMedia.mockResolvedValueOnce(stream);
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    act(() => result.current.beginRecording());
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(stream.track.stop).toHaveBeenCalledOnce();
    expect(result.current.screen).toBe('mic-permission');
    expect(result.current.profile).toBeNull();
  });

  it('times out a blocked audio context and releases the microphone', async () => {
    suspended = true;
    resume.mockImplementationOnce(() => new Promise(() => {}));
    const stream = mockStream();
    userMedia.mockResolvedValueOnce(stream);
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      const startup = result.current.confirmMicPermission();
      await vi.advanceTimersByTimeAsync(5001);
      await startup;
    });
    expect(stream.track.stop).toHaveBeenCalledOnce();
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(result.current.micPending).toBe(false);
    expect(result.current.error).toBeTruthy();
  });

  it('finishes automatically, retries a rejected comparison and can return to the original', async () => {
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    act(() => result.current.beginRecording());
    act(() => {
      vi.advanceTimersByTime(17000);
    });
    expect(result.current.screen).toBe('complete');
    expect(contexts[0].close).toHaveBeenCalledOnce();
    const first = result.current.profile;
    expect(first?.voiceValidation.status).toBe('pass');

    userMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
    await act(async () => {
      await result.current.startComparison();
    });
    expect(result.current.screen).toBe('mic-permission');
    expect(result.current.previousProfile).toBe(first);
    expect(result.current.error).toMatch(/allow/i);
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.error).toBeNull();
    act(() => result.current.beginRecording());
    hasVoice = false;
    act(() => {
      vi.advanceTimersByTime(500);
      result.current.stop();
      vi.advanceTimersByTime(1800);
    });
    expect(result.current.profile?.voiceValidation.status).toBe('fail');
    expect(result.current.previousProfile).toBe(first);
    await act(async () => {
      await result.current.retry();
    });
    hasVoice = true;
    act(() => result.current.beginRecording());
    act(() => {
      vi.advanceTimersByTime(500);
      result.current.stop();
      vi.advanceTimersByTime(1800);
    });
    expect(result.current.profile?.voiceValidation.status).toBe('pass');
    expect(result.current.previousProfile).toBe(first);
    act(() => result.current.backToOriginalResults());
    expect(result.current.profile).toBe(first);
    expect(result.current.previousProfile).toBeNull();
  });

  it('prevents a tiny End Early sample from returning a complete profile', async () => {
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    act(() => result.current.beginRecording());
    act(() => {
      vi.advanceTimersByTime(80);
      result.current.stop();
    });
    expect(result.current.profile?.voiceValidation.status).toBe('fail');
  });

  it('protects the spectrum from silent startup bins and can restore the first take', async () => {
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    act(() => result.current.beginRecording());
    hasVoice = false;
    act(() => {
      vi.advanceTimersByTime(80);
    });
    hasVoice = true;
    act(() => {
      vi.advanceTimersByTime(500);
      result.current.stop();
      vi.advanceTimersByTime(1800);
    });
    const first = result.current.profile;
    expect(first?.voiceProfile.spectralCentroid).toBeGreaterThan(200);
    expect(first?.voiceValidation.status).toBe('pass');
    await act(async () => {
      await result.current.startComparison();
    });
    expect(result.current.previousProfile).toBe(first);
    act(() => result.current.cancel());
    expect(result.current.profile).toBe(first);
    expect(result.current.screen).toBe('complete');
    expect(result.current.previousProfile).toBeNull();
  });
});

describe('pitch tracking', () => {
  function advance(ms: number) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  async function startHum(hz: number, durationMs: number) {
    mockPitch.mockImplementation(() => (hasVoice ? hz : -1));
    const { result } = renderHook(useAudioAnalysis);
    await act(async () => {
      await result.current.confirmMicPermission();
    });
    act(() => result.current.beginRecording());
    advance(durationMs);
    return result;
  }

  it.each([110, 440])('excludes a single %i Hz glitch from a 220 Hz recording', async (hz) => {
    const result = await startHum(220, 640);
    mockPitch.mockReturnValueOnce(hz);
    advance(32);
    expect(result.current.realTimeData.currentHz).toBe(220);
    advance(320);
    act(() => result.current.stop());
    expect(result.current.profile?.fundamental).toBe(220);
    expect(result.current.profile?.voiceProfile.pitchRange.rangeHz).toBe(0);
  });

  it.each([110, 440])('recovers when a brief %i Hz onset settles at 220 Hz', async (hz) => {
    const result = await startHum(hz, 192);
    mockPitch.mockReturnValue(220);
    advance(320);
    expect(result.current.realTimeData.currentHz).toBe(220);
    advance(3000);
    act(() => result.current.stop());
    expect(result.current.profile?.voiceValidation.status).toBe('pass');
    expect(Math.abs(result.current.profile!.fundamental - 220)).toBeLessThan(15);
  });

  it('accepts a new octave immediately after a pause', async () => {
    const result = await startHum(220, 640);
    hasVoice = false;
    advance(480);
    expect(result.current.realTimeData.liveVoiceStatus).toBe('silence');
    expect(result.current.realTimeData.currentHz).toBe(0);
    hasVoice = true;
    mockPitch.mockReturnValue(440);
    advance(32);
    expect(result.current.realTimeData.currentHz).toBe(440);
    expect(result.current.realTimeData.currentNote?.octave).toBe(4);
  });

  it('bridges only one missing pitch estimate after a long hum', async () => {
    const result = await startHum(220, 8000);
    mockPitch.mockReturnValue(-1);
    advance(32);
    expect(result.current.realTimeData.liveVoiceStatus).toBe('voice-detected');
    advance(96);
    expect(result.current.realTimeData.liveVoiceStatus).not.toBe('voice-detected');
  });
});

describe('listening tones', () => {
  it('uses the audio clock for progress', async () => {
    const { result } = renderHook(useTonePlayer);
    await act(async () => {
      await result.current.play('test', { duration: 10, frequency: 220 });
    });
    contexts[0].currentTime = 4;
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(result.current.state.progress).toBeCloseTo(0.4);
    contexts[0].currentTime = 10;
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(result.current.state.isPlaying).toBe(false);
  });

  it('keeps binaural tones in separate channels and stops both on a switch', async () => {
    const { result, unmount } = renderHook(useTonePlayer);
    await act(async () => {
      await result.current.play('stereo', { duration: 10, frequency: 220, binaural: true });
    });
    expect(frequencies.mock.calls).toEqual([
      [220, 0],
      [227.83, 0],
    ]);
    expect(panning.mock.calls).toEqual([
      [-1, 0],
      [1, 0],
    ]);
    contexts[0].currentTime = 1;
    stopTone.mockClear();
    await act(async () => {
      await result.current.play('mono', { duration: 10, frequency: 220 });
    });
    expect(stopTone.mock.calls).toEqual([[1.045], [1.045], [11]]);
    expect(result.current.state.activeId).toBe('mono');
    unmount();
    expect(contexts[0].close).toHaveBeenCalledOnce();
  });

  it('cannot start a cancelled tone when a pending context resumes', async () => {
    suspended = true;
    let unlock!: () => void;
    resume.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          unlock = resolve;
        }),
    );
    const { result } = renderHook(useTonePlayer);
    act(() => {
      void result.current.play('test', { duration: 10, frequency: 220 });
    });
    act(() => result.current.stop());
    contexts[0].state = 'running';
    await act(async () => unlock());
    expect(oscillators).not.toHaveBeenCalled();
    expect(result.current.state.error).toBeNull();
    expect(result.current.state.isPlaying).toBe(false);
  });

  it('recovers when a browser blocks audio playback', async () => {
    suspended = true;
    resume.mockRejectedValueOnce(Error('blocked'));
    const { result } = renderHook(useTonePlayer);
    await act(async () => {
      await result.current.play('test', { duration: 10, frequency: 220 });
    });
    expect(oscillators).not.toHaveBeenCalled();
    expect(result.current.state.error).toBeTruthy();
    expect(result.current.state.isPlaying).toBe(false);
  });
});
