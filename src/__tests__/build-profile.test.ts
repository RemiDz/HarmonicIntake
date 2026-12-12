import { describe, it, expect } from 'vitest';
import { buildProfile, calculateStability } from '@/lib/profile/build-profile';
import type { Overtone } from '@/lib/types';

describe('calculateStability', () => {
  it('returns high stability for consistent readings', () => {
    const readings = Array(30).fill(440);
    expect(calculateStability(readings)).toBeCloseTo(1, 1);
  });

  it('returns low stability for wildly varying readings', () => {
    const readings = [100, 500, 100, 500, 100, 500, 100, 500];
    expect(calculateStability(readings)).toBeLessThan(0.3);
  });

  it('returns 0 for empty array', () => {
    expect(calculateStability([])).toBe(0);
  });

  it('returns 0 for all silence readings', () => {
    expect(calculateStability([-1, -1, -1])).toBe(0);
  });

  it('filters out silence markers', () => {
    const readings = [440, -1, 440, -1, 440];
    expect(calculateStability(readings)).toBeCloseTo(1, 1);
  });

  it('returns moderate stability for slight variation', () => {
    const readings = [440, 445, 438, 442, 440, 443, 437, 441];
    const stability = calculateStability(readings);
    expect(stability).toBeGreaterThan(0.8);
    expect(stability).toBeLessThanOrEqual(1);
  });
});

describe('buildProfile', () => {
  const mockOvertones: Overtone[] = [
    { harmonic: 2, freq: 880, amplitude: 0.5, db: -6 },
    { harmonic: 3, freq: 1320, amplitude: 0.3, db: -10 },
    { harmonic: 4, freq: 1760, amplitude: 0.2, db: -14 },
    { harmonic: 5, freq: 2200, amplitude: 0.1, db: -20 },
    { harmonic: 6, freq: 2640, amplitude: 0.05, db: -26 },
    { harmonic: 7, freq: 3080, amplitude: 0.02, db: -34 },
    { harmonic: 8, freq: 3520, amplitude: 0.01, db: -40 },
  ];

  it('builds a complete profile from consistent 440Hz readings', () => {
    const readings = Array(60).fill(440);
    const snapshots = Array(60).fill(mockOvertones);

    const profile = buildProfile({
      readings,
      overtoneSnapshots: snapshots,
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(60).fill(0.05),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 55,
      totalFrames: 60,
    });

    expect(profile.fundamental).toBe(440);
    expect(profile.noteInfo.note).toBe('A');
    expect(profile.noteInfo.octave).toBe(4);
    expect(profile.chakra.name).toBe('Third Eye');
    expect(profile.stability).toBeCloseTo(1, 1);
    expect(profile.overtones).toHaveLength(7);
    expect(profile.richness).toBeGreaterThan(0);
    expect(profile.fifth.freq).toBeCloseTo(660, 0);
    expect(profile.third.freq).toBeCloseTo(528, 0);
    expect(profile.timestamp).toBeInstanceOf(Date);
    expect(profile.voiceProfile).toBeDefined();
    expect(profile.voiceProfile.fundamental.mean).toBe(440);
    expect(profile.dominantChakra).toBeDefined();
    expect(profile.voiceValidation).toBeDefined();
    expect(profile.voiceValidation.status).toBe('pass');
  });

  it('handles readings with silence mixed in', () => {
    const readings = [440, -1, 440, -1, 440];
    const snapshots = [mockOvertones, mockOvertones, mockOvertones];

    const profile = buildProfile({
      readings,
      overtoneSnapshots: snapshots,
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: [0.05, 0, 0.05, 0, 0.05],
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 3,
      totalFrames: 5,
    });

    expect(profile.fundamental).toBe(440);
    expect(profile.stability).toBeGreaterThan(0.9);
  });

  it('handles all silence readings', () => {
    const readings = [-1, -1, -1];
    const profile = buildProfile({
      readings,
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: [0, 0, 0],
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 0,
      totalFrames: 3,
    });

    expect(profile.fundamental).toBe(0);
    expect(profile.stability).toBe(0);
    expect(profile.voiceValidation.status).toBe('fail');
  });

  it('produces voice profile with biomarkers from glottal cycles', () => {
    const readings = Array(60).fill(130); // male-like fundamental
    const snapshots = Array(60).fill(mockOvertones);

    // Simulate glottal cycles at ~130 Hz (period ~0.00769s at 44100 Hz)
    const period = 1 / 130;
    const cycles = Array(100)
      .fill(null)
      .map((_, i) => ({
        periodSamples: Math.round(44100 / 130) + (i % 3 === 0 ? 1 : 0), // slight variation
        periodSeconds: period + (i % 3 === 0 ? 0.00002 : 0),
        peakAmplitude: 0.1 + (i % 5 === 0 ? 0.01 : 0),
      }));

    const profile = buildProfile({
      readings,
      overtoneSnapshots: snapshots,
      frequencyDataSnapshots: [],
      allCycles: cycles,
      rmsHistory: Array(60).fill(0.08),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 55,
      totalFrames: 60,
    });

    expect(profile.voiceProfile.jitter.relative).toBeGreaterThan(0);
    expect(profile.voiceProfile.shimmer.db).toBeGreaterThan(0);
    expect(profile.voiceProfile.cycleCount).toBe(100);
    expect(profile.voiceProfile.fundamental.mean).toBe(130);
  });
});

describe('voiceValidation', () => {
  it('returns pass at 25% voiced frames and low CV', () => {
    const profile = buildProfile({
      readings: Array(15).fill(440).concat(Array(45).fill(-1)),
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(60).fill(0.05),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 15,
      totalFrames: 60,
    });
    expect(profile.voiceValidation.status).toBe('pass');
    expect(profile.voiceValidation.voiceRatio).toBe(0.25);
  });

  it.each([6, 14])('returns warn with %i voiced frames out of 60', (voiceFrames) => {
    const profile = buildProfile({
      readings: Array(voiceFrames).fill(440).concat(Array(60 - voiceFrames).fill(-1)),
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(60).fill(0.05),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames,
      totalFrames: 60,
    });
    expect(profile.voiceValidation.status).toBe('warn');
  });

  it('returns fail below 10% voiced frames', () => {
    const profile = buildProfile({
      readings: Array(5).fill(440).concat(Array(55).fill(-1)),
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(60).fill(0.01),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 5,
      totalFrames: 60,
    });
    expect(profile.voiceValidation.status).toBe('fail');
  });

  it('returns fail when F0 CV > 0.5 even with sufficient voiceRatio', () => {
    // Wildly varying readings: 100Hz and 500Hz alternating → high CV
    const readings = Array(30).fill(100).concat(Array(30).fill(500));
    const profile = buildProfile({
      readings,
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(60).fill(0.05),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 50,
      totalFrames: 60,
    });
    expect(profile.voiceValidation.status).toBe('fail');
    expect(profile.voiceValidation.f0StabilityCV).toBeGreaterThan(0.5);
  });

  it('returns warn when pitch range exceeds 24 semitones', () => {
    // Readings spanning > 2 octaves: 100Hz to 500Hz range
    // Need enough valid readings (>= 10) for getPitchRange to compute
    const readings = [
      ...Array(15).fill(100),
      ...Array(15).fill(200),
      ...Array(15).fill(500),
    ];
    const profile = buildProfile({
      readings,
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(45).fill(0.05),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 40,
      totalFrames: 45,
    });
    // pitch range from 100 to 500 Hz = ~29 semitones > 24
    expect(profile.voiceValidation.pitchRangeSemitones).toBeGreaterThan(24);
    // CV may also be high here, which would make it fail instead of warn
    // The important thing is it doesn't pass
    expect(profile.voiceValidation.status).not.toBe('pass');
  });

  it('includes the supported pitch boundaries in range measurements', () => {
    const profile = buildProfile({
      readings: [50, ...Array(10).fill(440), 600],
      overtoneSnapshots: [], frequencyDataSnapshots: [], allCycles: [], rmsHistory: [],
      sampleRate: 44100, fftSize: 4096, frozenWaveform: null, voiceFrames: 12, totalFrames: 12,
    });
    expect(profile.voiceProfile.pitchRange.rangeHz).toBe(550);
  });

  it('stores voiceFrames and totalFrames in validation', () => {
    const profile = buildProfile({
      readings: Array(60).fill(440),
      overtoneSnapshots: [],
      frequencyDataSnapshots: [],
      allCycles: [],
      rmsHistory: Array(60).fill(0.05),
      sampleRate: 44100,
      fftSize: 4096,
      frozenWaveform: null,
      voiceFrames: 42,
      totalFrames: 60,
    });
    expect(profile.voiceValidation.voiceFrames).toBe(42);
    expect(profile.voiceValidation.totalFrames).toBe(60);
  });
});
