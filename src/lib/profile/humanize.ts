import { noteToFrequency } from '@/lib/music/note-mapping';
import type { FrequencyProfile, VoiceProfile } from '@/lib/types';

/** Short pitch label for the shared cards. */
export function getFrequencyRangeDescription(hz: number): string {
  if (hz < 150) return 'low-pitched';
  if (hz < 250) return 'lower mid-range';
  if (hz < 350) return 'mid-range';
  if (hz < 450) return 'higher mid-range';
  return 'high-pitched';
}

/** Give the average pitch a familiar musical reference. */
export function getToneDescription(hz: number): string {
  if (!(hz > 0)) return 'No pitch was detected.';
  const distance = Math.round(12 * Math.log2(hz / noteToFrequency('C', 4)));
  if (distance === 0) return 'The average pitch was close to middle C.';
  const count = Math.abs(distance);
  const direction = distance < 0 ? 'below' : 'above';
  return `The average pitch was about ${count} semitone${count === 1 ? '' : 's'} ${direction} middle C.`;
}

export function getStabilityDescription(stability: number): string {
  if (stability > 0.8) return 'Pitch generally stayed close to the average.';
  if (stability > 0.6) return 'Pitch varied slightly around the average.';
  if (stability > 0.4) return 'Pitch varied moderately during the hum.';
  return 'Pitch varied widely during the hum.';
}

export function getRichnessDescription(richness: number): string {
  return `The first seven overtones gave a richness score of ${richness}%.`;
}

export function getJitterDescription(relativePercent: number): string {
  return `Cycle length varied by ${relativePercent.toFixed(2)}% on average.`;
}

export function getShimmerDescription(db: number): string {
  return `Peak amplitude varied by ${db.toFixed(2)} dB on average between cycles.`;
}

export function getHnrDescription(hnr: number): string {
  return `The harmonic-to-noise ratio was ${hnr.toFixed(1)} dB${hnr >= 50 ? ' or more' : ''}.`;
}

export function getPitchRangeDescription(semitones: number): string {
  if (semitones === 0) return 'The measured pitch range rounded to zero semitones.';
  return `The lowest and highest pitches were ${semitones} semitone${semitones === 1 ? '' : 's'} apart.`;
}

/** Keep reflective associations separate from measurements of the recording. */
export function getChakraDescription(chakraName: string): string {
  const themes: Record<string, string> = {
    Root: 'grounding',
    Sacral: 'creativity',
    'Solar Plexus': 'purpose',
    Heart: 'compassion',
    Throat: 'communication',
    'Third Eye': 'intuition',
    Crown: 'connection',
  };
  const theme = themes[chakraName];
  return theme ? `If you like, reflect on ${theme}, a theme associated with the ${chakraName} chakra.` : '';
}

export function getHumanInstrumentSuggestion(richness: number): string {
  return richness > 50
    ? 'Try humming alongside a sustained note and listen for the overtones.'
    : 'Try comparing the sound of the hum with the overtones of a singing bowl.';
}

export function formatHumanEmailSubject(profile: FrequencyProfile): string {
  const { fundamental, noteInfo } = profile;
  const title = 'Harmonic Intake — Frequency profile';
  if (!(fundamental > 0) || profile.voiceValidation?.status === 'fail') return title;
  return `${title} · ${noteInfo.note}${noteInfo.octave} (${fundamental} Hz)`;
}

function getVoiceQualitySummary(vp: VoiceProfile): string {
  const lines = [getPitchRangeDescription(vp.pitchRange.rangeSemitones), getHnrDescription(vp.hnr)];
  if (vp.cycleCount >= 3) {
    lines.push(getJitterDescription(vp.jitter.relative), getShimmerDescription(vp.shimmer.db));
  }
  return lines.join('\n');
}

export function formatHumanEmailBody(profile: FrequencyProfile): string {
  const {
    noteInfo, stability, richness, fifth, third, fundamental, chakraScores,
    dominantChakra, voiceProfile, voiceValidation,
  } = profile;
  const date = profile.timestamp.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const heading = `Harmonic Intake — Frequency profile\n${date}`;
  if (!(fundamental > 0) || voiceValidation?.status === 'fail') {
    return `${heading}\n\nThere was too little consistent pitch to analyse this recording. Try a steady hum in a quiet space.\n\nsonarus.app`;
  }

  const sections = [
    heading,
    `The average pitch in this recording was ${fundamental} Hz. The nearest note was ${noteInfo.note}${noteInfo.octave}.`,
  ];

  if (voiceValidation?.status === 'warn') {
    const coverage = Math.round(voiceValidation.voiceRatio * 100);
    sections.push(`The app detected a voice in ${coverage}% of the recording. For a more consistent reading, try a steady hum in a quiet space.`);
  }

  sections.push(
    `MEASUREMENTS
Pitch stability was ${Math.round(stability * 100)}%. ${getStabilityDescription(stability)}
${getRichnessDescription(richness)}
${getVoiceQualitySummary(voiceProfile)}`,

    `TONES TO EXPLORE
Perfect fifth above the average pitch — ${fifth.freq} Hz (near ${fifth.note.note}${fifth.note.octave})
Minor third above the average pitch — ${third.freq} Hz (near ${third.note.note}${third.note.octave})
${getHumanInstrumentSuggestion(richness)}`,
  );

  if (chakraScores.length > 0) {
    const scores = chakraScores.map(({ name, score }) => `${name} ${score}/100`).join(' · ');
    sections.push(`OPTIONAL REFLECTION
Harmonic Intake uses symbolic associations to map these measurements to seven chakras.
${scores}

${getChakraDescription(dominantChakra.name)}`);
  }

  return [...sections, 'sonarus.app'].join('\n\n');
}
