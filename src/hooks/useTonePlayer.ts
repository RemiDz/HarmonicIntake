'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { resumeAudio } from '@/lib/audio/recorder';

export interface ToneConfig {
  frequency: number;
  duration: number;
  binaural?: boolean;
  waveType?: OscillatorType;
}

interface TonePlayerState {
  isPlaying: boolean;
  activeId: string | null;
  progress: number;
  error: string | null;
}

const IDLE: TonePlayerState = { isPlaying: false, activeId: null, progress: 0, error: null };
const BINAURAL_OFFSET = 7.83; // Schumann Resonance

export function useTonePlayer() {
  const [state, setState] = useState<TonePlayerState>(IDLE);
  const ctxRef = useRef<AudioContext | null>(null);
  const sessionRef = useRef<AbortController | null>(null);
  const nodesRef = useRef<{ osc: OscillatorNode; gain: GainNode }[]>([]);
  const rafRef = useRef(0);

  const silence = useCallback(() => {
    sessionRef.current?.abort();
    sessionRef.current = null;
    cancelAnimationFrame(rafRef.current);
    const ctx = ctxRef.current;
    const nodes = nodesRef.current;
    nodesRef.current = [];
    if (!ctx || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    for (const { osc, gain } of nodes) {
      osc.onended = null;
      try {
        // A short fade on manual stop avoids clicks and long overlaps when switching.
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + 0.04);
        osc.stop(now + 0.045);
      } catch {
        // Setup may have failed before the oscillator started.
        osc.disconnect();
      }
    }
  }, []);

  const close = useCallback(() => {
    silence();
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  }, [silence]);

  useEffect(() => close, [close]);

  const stop = useCallback(() => {
    silence();
    setState(IDLE);
  }, [silence]);

  const play = useCallback(
    async (id: string, config: ToneConfig) => {
      silence();
      const session = new AbortController();
      sessionRef.current = session;
      setState({ ...IDLE, activeId: id });

      try {
        if (!ctxRef.current || ctxRef.current.state === 'closed') {
          ctxRef.current = new AudioContext();
        }
        const ctx = ctxRef.current;
        if (ctx.state !== 'running') await resumeAudio(ctx, session.signal);
        if (session.signal.aborted) return;
        if (ctx.state !== 'running') throw Error('Audio unavailable');

        const { frequency, duration, binaural = false, waveType = 'sine' } = config;
        const now = ctx.currentTime;
        const fade = Math.min(1, duration / 2);
        const volume = binaural ? 0.25 : 0.3;

        const complete = () => {
          if (sessionRef.current !== session) return;
          cancelAnimationFrame(rafRef.current);
          nodesRef.current = [];
          sessionRef.current = null;
          setState(IDLE);
        };

        for (let channel = 0; channel < (binaural ? 2 : 1); channel++) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          nodesRef.current.push({ osc, gain });
          osc.type = waveType;
          osc.frequency.setValueAtTime(frequency + channel * BINAURAL_OFFSET, now);
          osc.connect(gain);
          if (binaural) {
            const pan = ctx.createStereoPanner();
            pan.pan.setValueAtTime(channel === 0 ? -1 : 1, now);
            gain.connect(pan).connect(ctx.destination);
          } else {
            gain.connect(ctx.destination);
          }
          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(volume, now + fade);
          gain.gain.setValueAtTime(volume, now + duration - fade);
          gain.gain.linearRampToValueAtTime(0, now + duration);
          if (channel === 0) osc.onended = complete;
          osc.start(now);
          osc.stop(now + duration);
        }

        // Web Audio time pauses during interruptions. Wall time keeps advancing.
        const updateProgress = () => {
          if (sessionRef.current !== session) return;
          const progress = (ctx.currentTime - now) / duration;
          if (progress >= 1) return complete();
          setState({ activeId: id, error: null, isPlaying: true, progress });
          rafRef.current = requestAnimationFrame(updateProgress);
        };
        updateProgress();
      } catch {
        if (session.signal.aborted) return;
        close();
        setState({
          ...IDLE,
          error: 'Audio could not start. Check your sound settings and try again.',
        });
      }
    },
    [silence, close],
  );

  return { state, play, stop };
}
