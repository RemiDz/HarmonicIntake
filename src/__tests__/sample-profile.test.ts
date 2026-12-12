import { describe, expect, it } from 'vitest';
import { detectPitch } from '@/lib/audio/pitch-detection';
import { buildSampleProfile } from '@/lib/profile/sample';

describe('buildSampleProfile', () => {
  it('creates a 15-second A3 profile whose waveform and harmonics match the reported tone', () => {
    const profile = buildSampleProfile();
    expect(profile.voiceValidation.status).toBe('pass');
    expect(profile.fundamental).toBe(220);
    expect(profile.noteInfo).toEqual({ note: 'A', octave: 3, cents: 0 });
    expect(profile.voiceProfile.cycleCount).toBe(15 * 220);
    expect(detectPitch(profile.frozenWaveform!, 48000)).toBeCloseTo(220, 1);
    expect(profile.overtones).toHaveLength(7);
    for (const overtone of profile.overtones) {
      expect(overtone.freq).toBe(overtone.harmonic * 220);
      expect(overtone.amplitude).toBeGreaterThan(0);
    }
  });

  it('generates consistent results with small variations in pitch and volume', () => {
    const { voiceProfile, chakraScores, stability } = buildSampleProfile();
    expect(voiceProfile).toEqual(buildSampleProfile().voiceProfile);
    expect(voiceProfile.jitter.relative).toBeGreaterThan(0);
    expect(voiceProfile.shimmer.db).toBeGreaterThan(0);
    expect(voiceProfile.dynamicRange).toBeGreaterThan(0);
    expect(voiceProfile.pitchRange.rangeHz).toBeGreaterThan(0);
    expect(stability).toBeGreaterThan(0.9);
    expect(stability).toBeLessThan(1);
    expect(chakraScores).toHaveLength(7);
    for (const { score } of chakraScores) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });
});
