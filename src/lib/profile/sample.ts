import { extractOvertones } from '@/lib/audio/overtone-analysis';
import { buildProfile } from '@/lib/profile/build-profile';
import type { FrequencyProfile } from '@/lib/types';

const SAMPLE_RATE = 48000;
const FFT_SIZE = 4096;
const A3 = 220;
const SECONDS = 15;
const FRAMES_PER_SECOND = 30;
const TAU = 2 * Math.PI;

/** Simulate a sustained A3 locally, without requesting or playing audio. */
export function buildSampleProfile(): FrequencyProfile {
  const harmonics = [1, 0.46, 0.31, 0.16, 0.12, 0.14, 0.09, 0.05, 0.04, 0.05, 0.03, 0.02];
  const pitch = (t: number) => A3 + 1.8 * Math.sin(TAU * t / 5) + 0.35 * Math.sin(TAU * 4 * t);
  const gain = (t: number) => 0.115 + 0.025 * Math.sin(TAU * t / 3);

  // The harmonic mix stays fixed. Use one representative frame at the
  // centre pitch for both the frozen waveform and the spectrum.
  const frozenWaveform = new Float32Array(FFT_SIZE);
  const binHz = SAMPLE_RATE / FFT_SIZE;
  const spectrum = Float32Array.from({ length: FFT_SIZE / 2 }, (_, bin) =>
    -69 - (bin * binHz) / 180,
  );
  harmonics.forEach((level, index) => {
    const hz = A3 * (index + 1);
    const amplitude = gain(0) * level;
    spectrum[Math.round(hz / binHz)] = 20 * Math.log10(amplitude / 2);
    for (let i = 0; i < FFT_SIZE; i++) {
      frozenWaveform[i] += amplitude * Math.cos((TAU * hz * i) / SAMPLE_RATE);
    }
  });

  const totalFrames = SECONDS * FRAMES_PER_SECOND;
  const readings = Array.from({ length: totalFrames }, (_, i) => pitch(i / FRAMES_PER_SECOND));
  const rmsGain = Math.sqrt(harmonics.reduce((sum, h) => sum + h * h, 0) / 2);
  const rmsHistory = readings.map((_, i) => rmsGain * gain(i / FRAMES_PER_SECOND));

  // Add small, repeatable cycle-to-cycle variations for jitter and shimmer.
  const peakGain = harmonics.reduce((sum, h) => sum + h, 0);
  const allCycles = Array.from({ length: SECONDS * A3 }, (_, i) => {
    const t = i / A3;
    const periodSeconds = (1 + 0.004 * Math.sin(1.7 * i)) / pitch(t);
    return {
      periodSeconds,
      periodSamples: Math.round(SAMPLE_RATE * periodSeconds),
      peakAmplitude: peakGain * gain(t) * (1 + 0.025 * Math.sin(1.3 * i)),
    };
  });

  return buildProfile({
    readings,
    overtoneSnapshots: [extractOvertones(spectrum, A3, SAMPLE_RATE, FFT_SIZE)],
    frequencyDataSnapshots: [spectrum],
    allCycles,
    rmsHistory,
    sampleRate: SAMPLE_RATE,
    fftSize: FFT_SIZE,
    frozenWaveform,
    voiceFrames: totalFrames,
    totalFrames,
  });
}
