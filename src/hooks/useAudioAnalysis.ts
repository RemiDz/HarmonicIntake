'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import type {
  AppScreen,
  FrequencyProfile,
  RealTimeData,
  Overtone,
  LiveVoiceStatus,
} from '@/lib/types';
import { detectPitch } from '@/lib/audio/pitch-detection';
import { extractOvertones } from '@/lib/audio/overtone-analysis';
import { extractGlottalCycles, type GlottalCycle } from '@/lib/audio/glottal-cycles';
import { frequencyToNote } from '@/lib/music/note-mapping';
import { frequencyToChakra } from '@/lib/music/chakra-mapping';
import { buildProfile } from '@/lib/profile/build-profile';
import { startRecording, type AudioRecorderHandle } from '@/lib/audio/recorder';
import { getRMSEnergy } from '@/lib/audio/vocal-qualities';
import { calculateLiveChakraScores } from '@/lib/scoring/chakra-scoring';
import { getSpectralFlatness } from '@/lib/audio/spectral-features';
import { playTing, playChord, hapticBuzz, hapticDoubleBuzz } from '@/lib/audio/ui-sounds';

const RECORDING_DURATION = 15;

function isOctaveGlitch(hz: number, history: number[]): boolean {
  const sorted = history.filter((pitch) => pitch > 0);
  if (sorted.length < 5) return false;
  sorted.sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const ratio = hz / median;
  return (ratio > 1.8 && ratio < 2.2) || (ratio > 0.4 && ratio < 0.6);
}

const EMPTY_REALTIME: RealTimeData = {
  timeDomainData: null,
  currentHz: 0,
  currentNote: null,
  currentChakra: null,
  elapsed: 0,
  chakraScores: [],
  rmsEnergy: 0,
  liveVoiceStatus: 'silence',
  voiceClarity: 0,
};

export function useAudioAnalysis() {
  const [screen, setScreen] = useState<AppScreen>('idle');
  const [realTimeData, setRealTimeData] = useState<RealTimeData>(EMPTY_REALTIME);
  const [profile, setProfile] = useState<FrequencyProfile | null>(null);
  const [previousProfile, setPreviousProfile] = useState<FrequencyProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const micGrantedRef = useRef(false);
  const [micPending, setMicPending] = useState(false);
  const sessionRef = useRef<AbortController | null>(null);

  const recorderRef = useRef<AudioRecorderHandle | null>(null);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const readingsRef = useRef<number[]>([]);
  // Last valid values — persist across frames where pitch detection fails
  const lastValidHzRef = useRef<number>(0);
  const lastValidNoteRef = useRef<RealTimeData['currentNote']>(null);
  const lastValidChakraRef = useRef<RealTimeData['currentChakra']>(null);
  const overtoneSnapshotsRef = useRef<Overtone[][]>([]);
  const frequencyDataSnapshotsRef = useRef<Float32Array[]>([]);
  const allCyclesRef = useRef<GlottalCycle[]>([]);
  const rmsHistoryRef = useRef<number[]>([]);
  const frozenWaveformRef = useRef<Float32Array | null>(null);
  const recentF0sRef = useRef<number[]>([]);
  const frameCountRef = useRef(0);
  const lastHzRef = useRef(-1);
  const noisyRef = useRef(false);
  const voiceFramesRef = useRef(0);
  const totalFramesRef = useRef(0);
  const pitchStreakRef = useRef(0);
  const dropoutFramesRef = useRef(0);

  const analysingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearSamples = useCallback(() => {
    readingsRef.current = [];
    overtoneSnapshotsRef.current = [];
    frequencyDataSnapshotsRef.current = [];
    allCyclesRef.current = [];
    rmsHistoryRef.current = [];
    frozenWaveformRef.current = null;
    recentF0sRef.current = [];
    lastValidHzRef.current = 0;
    lastValidNoteRef.current = null;
    lastValidChakraRef.current = null;
    frameCountRef.current = 0;
    lastHzRef.current = -1;
    noisyRef.current = false;
    voiceFramesRef.current = 0;
    totalFramesRef.current = 0;
    pitchStreakRef.current = 0;
    dropoutFramesRef.current = 0;
  }, []);

  const cleanup = useCallback(() => {
    sessionRef.current?.abort();
    sessionRef.current = null;
    recorderRef.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (analysingTimerRef.current) {
      clearTimeout(analysingTimerRef.current);
      analysingTimerRef.current = null;
    }
  }, []);

  const interrupt = useCallback(() => {
    if (!sessionRef.current) return;
    cleanup();
    clearSamples();
    setMicPending(false);
    setRealTimeData(EMPTY_REALTIME);
    setError('Microphone access was interrupted. Return to Sonarus and try again.');
    setScreen('mic-permission');
  }, [cleanup, clearSamples]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && recorderRef.current) interrupt();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', interrupt);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', interrupt);
      cleanup();
    };
  }, [cleanup, interrupt]);

  const doFinish = useCallback(
    (sampleRate: number, fftSize: number) => {
      const result = buildProfile({
        readings: readingsRef.current,
        overtoneSnapshots: overtoneSnapshotsRef.current,
        frequencyDataSnapshots: frequencyDataSnapshotsRef.current,
        allCycles: allCyclesRef.current,
        rmsHistory: rmsHistoryRef.current,
        sampleRate,
        fftSize,
        frozenWaveform: frozenWaveformRef.current,
        voiceFrames: voiceFramesRef.current,
        totalFrames: totalFramesRef.current,
      });

      // A tiny End Early sample can have 100% pitch coverage, but still lack
      // the ten readings needed to calculate pitch range.
      if (readingsRef.current.filter((reading) => reading > 0).length < 10) {
        result.voiceValidation.status = 'fail';
      }
      clearSamples();
      setRealTimeData(EMPTY_REALTIME);
      setProfile(result);
      setScreen('analysing');
      hapticDoubleBuzz();

      // Transition to complete after 1.8s "analysing" moment
      analysingTimerRef.current = setTimeout(() => {
        setScreen('complete');
        if (result.voiceValidation.status !== 'fail') playChord();
      }, 1800);
    },
    [clearSamples],
  );

  const analysisLoop = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;

    const elapsed = (performance.now() - startTimeRef.current) / 1000;

    if (elapsed >= RECORDING_DURATION) {
      const sampleRate = recorder.sampleRate;
      const fftSize = recorder.analyser.fftSize;
      cleanup();
      doFinish(sampleRate, fftSize);
      return;
    }

    // Extract audio data
    const timeDomain = recorder.getTimeDomainData();
    const freqDomain = recorder.getFrequencyData();
    frameCountRef.current++;

    // RMS energy (cheap — every frame)
    const rms = getRMSEnergy(timeDomain);
    rmsHistoryRef.current.push(rms);

    // Pitch detection + glottal cycles — every 2nd frame (~30Hz) to reduce CPU load.
    // Autocorrelation is ~200M multiply-add ops/sec at 60fps; halving saves ~50% CPU.
    // 450 readings over 15s at 30Hz is more than sufficient for accurate results.
    const tracking = lastValidHzRef.current;
    let hz = rms < (tracking ? 0.001 : 0.003) ? -1 : lastHzRef.current;
    const runPitchFrame = frameCountRef.current % 2 === 0;

    if (runPitchFrame) {
      hz = detectPitch(timeDomain, recorder.sampleRate, tracking);

      // Reject noise-like signals via spectral flatness (white noise ≈ 1, tonal ≈ 0)
      noisyRef.current =
        (rms >= 0.003 || hz > 0) &&
        getSpectralFlatness(freqDomain, recorder.sampleRate, recorder.analyser.fftSize) > 0.5;
      if (noisyRef.current) hz = -1;

      // Age the median with every observation, including rejected pitches
      // and gaps. Five matching observations can replace the previous octave.
      const recent = recentF0sRef.current;
      recent.push(hz);
      if (recent.length > 9) recent.shift();
      if (hz > 0 && isOctaveGlitch(hz, recent)) hz = -1;
      if (hz <= 0 && recent.every((pitch) => pitch <= 0)) {
        lastValidHzRef.current = 0;
        lastValidNoteRef.current = null;
        lastValidChakraRef.current = null;
      }

      lastHzRef.current = hz;
      readingsRef.current.push(hz);

      // Glottal cycles for jitter/shimmer (depends on pitch, so also every 2nd frame)
      if (hz > 0) {
        const cycles = extractGlottalCycles(timeDomain, recorder.sampleRate, hz);
        allCyclesRef.current.push(...cycles);
      }
    }

    // ── Voice validation tracking ──
    // Pitch is the PRIMARY signal — if autocorrelation found a fundamental,
    // it's voice regardless of amplitude (quiet humming is still tonal).
    totalFramesRef.current++;
    let liveVoiceStatus: LiveVoiceStatus;

    if (hz > 0) {
      liveVoiceStatus = 'voice-detected';
      voiceFramesRef.current++;
      pitchStreakRef.current++;
      dropoutFramesRef.current = 0;
    } else if (
      pitchStreakRef.current >= 120 &&
      dropoutFramesRef.current < 2 &&
      rms >= 0.003 &&
      !noisyRef.current
    ) {
      // Bridge one missing pitch estimate (two animation frames) after a
      // sustained hum. A longer hum should never extend the grace period.
      liveVoiceStatus = 'voice-detected';
      voiceFramesRef.current++;
      dropoutFramesRef.current++;
    } else {
      pitchStreakRef.current = 0;
      if (rms < 0.003) {
        liveVoiceStatus = 'silence';
      } else if (noisyRef.current) {
        liveVoiceStatus = 'noise';
      } else {
        liveVoiceStatus = 'low-volume';
      }
    }

    const voiceClarity =
      totalFramesRef.current > 0
        ? Math.round((voiceFramesRef.current / totalFramesRef.current) * 100)
        : 0;

    // Keep the spectrum of the measured voice, excluding silence and rejected noise.
    if (runPitchFrame && hz > 0) {
      frequencyDataSnapshotsRef.current.push(new Float32Array(freqDomain));
      overtoneSnapshotsRef.current.push(
        extractOvertones(freqDomain, hz, recorder.sampleRate, recorder.analyser.fftSize),
      );
      // Store last valid values so we can hold them when pitch drops out
      lastValidHzRef.current = Math.round(hz * 10) / 10;
      lastValidNoteRef.current = frequencyToNote(hz);
      lastValidChakraRef.current = frequencyToChakra(hz);
      // Keep just the latest valid waveform, including quieter voiced frames.
      frozenWaveformRef.current ??= new Float32Array(timeDomain.length);
      frozenWaveformRef.current.set(timeDomain);
    }

    // Live chakra scores (lightweight, spectral-only)
    const chakraScores = calculateLiveChakraScores(
      freqDomain,
      recorder.sampleRate,
      recorder.analyser.fftSize,
    );

    setRealTimeData({
      currentHz: lastValidHzRef.current,
      currentNote: lastValidNoteRef.current,
      currentChakra: lastValidChakraRef.current,
      // The visualiser reads the current analyser buffer. Only the result
      // waveform needs to outlive the next audio frame.
      timeDomainData: timeDomain,
      elapsed,
      chakraScores,
      rmsEnergy: rms,
      liveVoiceStatus,
      voiceClarity,
    });

    rafRef.current = requestAnimationFrame(analysisLoop);
  }, [cleanup, doFinish]);

  const beginRecording = useCallback(() => {
    // An exiting countdown may still call onComplete after cancellation.
    if (!recorderRef.current || rafRef.current) return;
    if (document.hidden) {
      interrupt();
      return;
    }
    setScreen('recording');
    startTimeRef.current = performance.now();
    rafRef.current = requestAnimationFrame(analysisLoop);
    hapticBuzz();
  }, [analysisLoop, interrupt]);

  const confirmMicPermission = useCallback(async () => {
    if (sessionRef.current) return;
    const session = new AbortController();
    sessionRef.current = session;
    clearSamples();
    setProfile(null);
    setRealTimeData(EMPTY_REALTIME);
    setError(null);
    setScreen('mic-permission');
    setMicPending(true);
    try {
      const recorder = await startRecording(session.signal, interrupt);
      if (session.signal.aborted) return;
      recorderRef.current = recorder;
      micGrantedRef.current = true;
      if (document.hidden) {
        interrupt();
        return;
      }
      setMicPending(false);
      setScreen('countdown');
      // Let the cue decay during the breathing guide, before measuring pitch.
      playTing();
    } catch (err) {
      if (session.signal.aborted) return;
      cleanup();
      micGrantedRef.current = false;
      setMicPending(false);
      const name = err instanceof Error || err instanceof DOMException ? err.name : '';
      const messages: Record<string, string> = {
        NotAllowedError: 'Allow microphone access in your browser settings, then try again.',
        NotFoundError: 'No microphone found. Connect a microphone and try again.',
        NotReadableError: 'The microphone did not start. Close other apps using it and try again.',
        NotSupportedError:
          'Open this page over HTTPS in a browser that supports microphone access.',
      };
      setError(
        messages[name] ||
          'Could not access the microphone. Check your browser settings and try again.',
      );
    }
  }, [cleanup, clearSamples, interrupt]);

  const start = useCallback(() => {
    if (micGrantedRef.current) return confirmMicPermission();
    setError(null);
    setScreen('mic-permission');
  }, [confirmMicPermission]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || !rafRef.current) return;
    cleanup();
    doFinish(recorder.sampleRate, recorder.analyser.fftSize);
  }, [cleanup, doFinish]);

  const reset = useCallback(() => {
    cleanup();
    clearSamples();
    setMicPending(false);
    setProfile(null);
    setPreviousProfile(null);
    setRealTimeData(EMPTY_REALTIME);
    setError(null);
    setScreen('idle');
  }, [cleanup, clearSamples]);

  const startComparison = useCallback(() => {
    if (!profile || profile.voiceValidation.status === 'fail') return;
    setPreviousProfile(profile);
    return confirmMicPermission();
  }, [profile, confirmMicPermission]);

  const cancel = useCallback(() => {
    reset();
    if (previousProfile) {
      setProfile(previousProfile);
      setScreen('complete');
    }
  }, [previousProfile, reset]);

  return {
    screen,
    realTimeData,
    profile,
    previousProfile,
    error,
    micPending,
    start,
    stop,
    reset,
    cancel,
    retry: confirmMicPermission,
    beginRecording,
    confirmMicPermission,
    startComparison,
    backToOriginalResults: cancel,
  };
}
