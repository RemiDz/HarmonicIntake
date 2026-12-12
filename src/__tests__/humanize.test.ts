import { describe, expect, it } from 'vitest';
import {
  formatHumanEmailBody,
  formatHumanEmailSubject,
  getHnrDescription,
  getJitterDescription,
  getPitchRangeDescription,
  getShimmerDescription,
  getToneDescription,
} from '@/lib/profile/humanize';
import { buildSampleProfile } from '@/lib/profile/sample';

describe('recording descriptions', () => {
  it('uses middle C as the pitch reference', () => {
    expect(getToneDescription(220)).toContain('3 semitones below middle C');
    expect(getToneDescription(261.63)).toContain('close to middle C');
    expect(getToneDescription(277.18)).toContain('1 semitone above middle C');
  });

  it('reports the measured values with units and marks the HNR ceiling', () => {
    expect(getJitterDescription(0.387)).toContain('0.39%');
    expect(getShimmerDescription(0.176)).toContain('0.18 dB');
    expect(getHnrDescription(19.8)).toContain('19.8 dB');
    expect(getHnrDescription(50)).toContain('50.0 dB or more');
    expect(getPitchRangeDescription(1)).toContain('1 semitone apart');
    expect(getPitchRangeDescription(3.2)).toContain('3.2 semitones apart');
  });
});

describe('email profile', () => {
  it('separates measurements from optional reflection and excludes scoring commentary', () => {
    const profile = buildSampleProfile();
    profile.dominantChakra.description = 'Private commentary';
    const email = formatHumanEmailBody(profile);
    expect(formatHumanEmailSubject(profile)).toContain('A3 (220 Hz)');
    expect(email).toContain('220 Hz');
    expect(email).toContain('330 Hz');
    expect(email).toContain('264 Hz');
    expect(email).not.toContain('Private commentary');
    const [measurements, reflection] = email.split('OPTIONAL REFLECTION');
    expect(measurements).not.toMatch(/chakra/i);
    expect(reflection).toContain('symbolic');
    expect(reflection).toContain(profile.dominantChakra.name);
  });

  it.each([0, 2, 3])('checks cycle availability with %i cycles', (cycleCount) => {
    const profile = buildSampleProfile();
    const vp = profile.voiceProfile;
    vp.cycleCount = cycleCount;
    const email = formatHumanEmailBody(profile);
    expect(email.includes(getJitterDescription(vp.jitter.relative))).toBe(cycleCount >= 3);
    expect(email.includes(getShimmerDescription(vp.shimmer.db))).toBe(cycleCount >= 3);
    expect(email).toContain(getHnrDescription(vp.hnr));
    expect(email).toContain(getPitchRangeDescription(vp.pitchRange.rangeSemitones));
  });

  it('identifies voice detection separately from harmonic clarity', () => {
    const profile = buildSampleProfile();
    profile.voiceValidation.status = 'warn';
    profile.voiceValidation.voiceRatio = 0.2;
    expect(formatHumanEmailBody(profile)).toContain('detected a voice in 20%');
  });

  it('omits measurements and associations for a failed recording', () => {
    const profile = buildSampleProfile();
    profile.voiceValidation.status = 'fail';
    expect(formatHumanEmailSubject(profile)).not.toContain('Hz');
    expect(formatHumanEmailBody(profile)).not.toMatch(/Hz|chakra/i);
  });
});
