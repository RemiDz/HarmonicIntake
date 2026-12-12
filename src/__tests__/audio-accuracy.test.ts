import { describe, expect, it } from 'vitest';
import { calculateHNR, recordingHNR } from '@/lib/audio/hnr';
import { extractOvertones } from '@/lib/audio/overtone-analysis';
import { detectPitch } from '@/lib/audio/pitch-detection';
import { getSpectralFlatness } from '@/lib/audio/spectral-features';
import { frequencyToNote } from '@/lib/music/note-mapping';
import { buildProfile } from '@/lib/profile/build-profile';

const fftSize = 4096;

describe.each([44100, 48000])('pitch accuracy at %i Hz', (sampleRate) => {
  function tone(hz: number, phase = 0) {
    return Float32Array.from(
      { length: fftSize },
      (_, i) => 0.3 * Math.sin((2 * Math.PI * hz * i) / sampleRate + phase),
    );
  }

  it.each([50, 55, 110, 220, 261.63, 440, 523.251, 599, 600])(
    'measures %f Hz to within 0.05 Hz at different phases',
    (hz) => {
      for (const phase of [0, 1.5]) {
        expect(detectPitch(tone(hz, phase), sampleRate)).toBeCloseTo(hz, 1);
      }
    },
  );

  it('follows a fading hum without accepting quiet unrelated sounds', () => {
    const quiet = tone(220).map((x) => x / 120);
    expect(detectPitch(quiet, sampleRate)).toBe(-1);
    expect(detectPitch(quiet, sampleRate, 219)).toBeCloseTo(220, 1);
    expect(detectPitch(quiet, sampleRate, 160)).toBe(-1);
    expect(detectPitch(new Float32Array(fftSize), sampleRate, 220)).toBe(-1);
  });

  it('maps a concert A to A4 with no cents offset', () => {
    const note = frequencyToNote(detectPitch(tone(440), sampleRate));
    expect(note.note).toBe('A');
    expect(note.octave).toBe(4);
    expect(Math.abs(note.cents)).toBe(0);
  });

  it('finds the fundamental under a stronger harmonic and DC offset', () => {
    const low = tone(110);
    const high = tone(220);
    const signal = low.map((x, i) => 0.15 + x / 4 + high[i]);
    expect(detectPitch(signal, sampleRate)).toBeCloseTo(110, 1);
  });

  it('keeps the same fundamental as the second harmonic becomes dominant', () => {
    const low = tone(110);
    const high = tone(220);
    for (const level of [0.2, 0.15, 0.13]) {
      const frame = low.map((sample, i) => sample * level + high[i]);
      expect(detectPitch(frame, sampleRate)).toBeCloseTo(110, 1);
    }
  });

  it('rejects tones outside the supported range without guessing another octave', () => {
    expect(detectPitch(tone(40), sampleRate)).toBe(-1);
    expect(detectPitch(tone(880), sampleRate)).toBe(-1);
  });
});

describe('windowed harmonic-to-noise ratio', () => {
  // Compute an independent DFT of a Blackman-windowed hum, including leakage
  // between bins instead of placing idealised peaks at integer bin indices.
  function humSpectrum(hz: number, sampleRate: number) {
    const frame = Float64Array.from({ length: fftSize }, (_, i) => {
      const phase = (2 * Math.PI * hz * i) / sampleRate;
      let sample = 0;
      for (let h = 1; h <= 8; h++) {
        sample += (0.175 / h) * Math.sin(h * (phase + 0.6));
      }
      const angle = (2 * Math.PI * i) / fftSize;
      return sample * (0.42 - 0.5 * Math.cos(angle) + 0.08 * Math.cos(2 * angle));
    });

    const spectrum = new Float32Array(fftSize / 2).fill(-Infinity);
    for (let bin = 1; (bin * sampleRate) / fftSize <= 4000; bin++) {
      let real = 0;
      let imaginary = 0;
      const step = (2 * Math.PI * bin) / fftSize;
      for (let i = 0; i < fftSize; i++) {
        real += frame[i] * Math.cos(step * i);
        imaginary -= frame[i] * Math.sin(step * i);
      }
      spectrum[bin] = 20 * Math.log10(Math.hypot(real, imaginary) / fftSize);
    }
    return spectrum;
  }

  it.each([
    [50, 48000],
    [82.4, 48000],
    [220, 44100],
    [261.63, 44100],
    [440, 48000],
  ])('recognises off-bin harmonics at %f Hz and %i samples/s', (hz, sampleRate) => {
    const spectrum = humSpectrum(hz, sampleRate);
    expect(calculateHNR(spectrum, hz, sampleRate, fftSize)).toBeGreaterThan(30);
  });

  it('does not count a genuine note change as added noise', () => {
    const pitches = [110, 220];
    const spectra = pitches.map((hz) => humSpectrum(hz, 48000));
    expect(recordingHNR(spectra, pitches, 48000, fftSize)).toBeGreaterThan(30);
  });

  it('recovers the power ratio when broadband noise is added to a hum', () => {
    const spectrum = humSpectrum(220, 44100);
    const harmonicPower = spectrum.reduce((sum, db) => sum + 10 ** (db / 10), 0);
    const bins = Math.floor((4000 * fftSize) / 44100);
    const noisePerBin = harmonicPower / (100 * bins); // 100:1 power ratio = 20 dB
    const mixture = spectrum.map((db) => 10 * Math.log10(10 ** (db / 10) + noisePerBin));
    expect(Math.abs(calculateHNR(mixture, 220, 44100, fftSize) - 20)).toBeLessThan(1);
  });

  it('keeps broadband noise low even when the expected harmonics are close together', () => {
    const noise = new Float32Array(fftSize / 2).fill(-60);
    expect(calculateHNR(noise, 50, 48000, fftSize)).toBeLessThan(-8);
    // Restrict noise to the same low band as the first twelve harmonics.
    noise.fill(-Infinity, Math.ceil((625 * fftSize) / 48000));
    expect(calculateHNR(noise, 50, 48000, fftSize)).toBeLessThan(0);
  });
});

describe('silent FFT bins', () => {
  const sampleRate = 48000;
  const fundamental = (20 * sampleRate) / fftSize;
  const silence = new Float32Array(fftSize / 2).fill(-Infinity);

  it('distinguishes a single tone from a flat noise spectrum', () => {
    const tone = silence.slice();
    tone[20] = -12;
    expect(getSpectralFlatness(tone, sampleRate, fftSize)).toBeLessThan(0.01);
    expect(getSpectralFlatness(tone.fill(-12), sampleRate, fftSize)).toBeCloseTo(1);
  });

  it('reports no harmonic energy in silence and keeps overtone values finite', () => {
    expect(calculateHNR(silence, fundamental, sampleRate, fftSize)).toBe(0);
    const overtones = extractOvertones(silence, fundamental, sampleRate, fftSize);
    expect(overtones).toHaveLength(7);
    for (const overtone of overtones) {
      expect(overtone.amplitude).toBe(0);
      expect(Number.isFinite(overtone.db)).toBe(true);
    }
  });

  it('uses a 0 dB fundamental as a valid reference', () => {
    const tone = silence.slice();
    tone[20] = 0;
    tone[40] = -6;
    const overtones = extractOvertones(tone, fundamental, sampleRate, fftSize);
    expect(overtones[0].amplitude).toBeCloseTo(0.501, 3);
    expect(overtones[1].amplitude).toBe(0);
  });

  it('averages valid measurements per bin after a silent first frame', () => {
    const tone = silence.slice();
    tone[20] = -12;
    const withHarmonic = tone.slice();
    withHarmonic[40] = -12;
    const profile = buildProfile({
      readings: [-1, fundamental, fundamental],
      overtoneSnapshots: [],
      frequencyDataSnapshots: [silence, tone, withHarmonic],
      allCycles: [],
      rmsHistory: [0, 0.2, 0.2],
      sampleRate,
      fftSize,
      frozenWaveform: null,
      voiceFrames: 2,
      totalFrames: 3,
    });
    // Both observed bins average -12 dB, so the centroid is midway between them.
    expect(profile.voiceProfile.spectralCentroid).toBe(Math.round(1.5 * fundamental));
  });
});
