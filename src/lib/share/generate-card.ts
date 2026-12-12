import type { FrequencyProfile } from '@/lib/types';
import { getChakraDescription, getToneDescription } from '@/lib/profile/humanize';
import { escapeHtml, formatNote, exportCard } from '@/lib/share/export-image';

function buildCardHTML(profile: FrequencyProfile): string {
  const {
    noteInfo,
    fundamental,
    stability,
    richness,
    fifth,
    third,
    dominantChakra,
    chakraScores,
    voiceProfile,
  } = profile;

  const date = profile.timestamp.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const stabilityPct = Math.round(stability * 100);
  const accent = dominantChakra.color;

  // Chakra bars — Crown at top, Root at bottom
  const reversed = [...chakraScores].reverse();
  const chakraRowsHtml = reversed
    .map(
      (cs) => `
    <div style="display:flex;align-items:center;margin-bottom:14px;">
      <span style="font-family:monospace;font-size:22px;width:106px;text-align:right;color:#bfd3e4;">${cs.score}/100</span>
      <div style="flex:1;padding:0 20px;">
        <div style="height:12px;background:#1a354e;border-radius:6px;overflow:hidden;">
          <div style="height:100%;width:${cs.score}%;background:${cs.color};border-radius:6px;"></div>
        </div>
      </div>
      <span style="font-size:22px;width:160px;color:#bfd3e4;">${escapeHtml(cs.name)}</span>
    </div>`,
    )
    .join('\n');

  return `
<div style="width:1080px;height:1350px;background:linear-gradient(180deg,#050c15 0%,#0a1520 40%,#091623 100%);color:#d8e8f5;font-family:Georgia,serif;padding:48px 72px;line-height:1.2;box-sizing:border-box;position:relative;">

  <!-- Header -->
  <div style="text-align:center;margin-bottom:24px;">
    <div style="font-family:monospace;font-size:18px;letter-spacing:4px;text-transform:uppercase;color:#70c1e8;margin-bottom:12px;">✦ Harmonic Intake</div>
    <div style="font-size:48px;font-weight:300;">Frequency Profile</div>
    <div style="font-family:monospace;font-size:18px;color:#99b4ca;margin-top:8px;">${escapeHtml(date)}</div>
  </div>

  <!-- Tone Card -->
  <div style="background:#0d1e30;border:1px solid #1a354e;border-radius:24px;padding:24px;text-align:center;margin-bottom:24px;">
    <div style="font-size:96px;font-weight:600;line-height:1;color:${accent};">${formatNote(noteInfo)}</div>
    <div style="font-family:monospace;font-size:28px;color:#bfd3e4;margin-top:8px;">${fundamental.toFixed(1)} Hz</div>
    <div style="font-size:26px;color:#bfd3e4;margin-top:16px;">${escapeHtml(getToneDescription(fundamental))}</div>
  </div>

  <!-- Metrics Row -->
  <div style="display:flex;gap:16px;margin-bottom:24px;">
    <div style="flex:1;text-align:center;padding:16px;background:#0d1e30;border-radius:16px;border:1px solid #1a354e;">
      <div style="font-family:monospace;font-size:18px;letter-spacing:2px;text-transform:uppercase;color:#70c1e8;margin-bottom:8px;">Richness</div>
      <div style="font-family:monospace;font-size:36px;">${richness}%</div>
      <div style="font-family:monospace;font-size:18px;color:#99b4ca;margin-top:4px;">Overtones</div>
    </div>
    <div style="flex:1;text-align:center;padding:16px;background:#0d1e30;border-radius:16px;border:1px solid #1a354e;">
      <div style="font-family:monospace;font-size:18px;letter-spacing:2px;text-transform:uppercase;color:#70c1e8;margin-bottom:8px;">Stability</div>
      <div style="font-family:monospace;font-size:36px;">${stabilityPct}%</div>
      <div style="font-family:monospace;font-size:18px;color:#99b4ca;margin-top:4px;">Pitch</div>
    </div>
    <div style="flex:1;text-align:center;padding:16px;background:#0d1e30;border-radius:16px;border:1px solid #1a354e;">
      <div style="font-family:monospace;font-size:18px;letter-spacing:2px;text-transform:uppercase;color:#70c1e8;margin-bottom:8px;">Harmonic clarity</div>
      <div style="font-family:monospace;font-size:36px;">${voiceProfile.hnr >= 50 ? '≥50' : voiceProfile.hnr.toFixed(1)} dB</div>
      <div style="font-family:monospace;font-size:18px;color:#99b4ca;margin-top:4px;">HNR</div>
    </div>
  </div>

  ${
    chakraScores.length
      ? `
  <!-- Symbolic associations -->
  <div style="margin-bottom:24px;">
    <div style="font-family:monospace;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#70c1e8;margin-bottom:20px;">Optional reflection · Symbolic chakra scores</div>
    ${chakraRowsHtml}
  </div>

  <!-- Dominant Chakra -->
  <div style="background:#0d1e30;border:1px solid ${accent}40;border-radius:20px;padding:22px;margin-bottom:24px;">
    <div style="font-size:28px;font-weight:600;color:${accent};margin-bottom:6px;">● ${escapeHtml(dominantChakra.name)} Chakra — ${dominantChakra.score}/100</div>
    <div style="font-size:22px;line-height:1.5;color:#bfd3e4;">${escapeHtml(getChakraDescription(dominantChakra.name))}</div>
  </div>

  `
      : ''
  }

  <!-- Intervals -->
  <div style="margin-bottom:12px;">
    <div style="font-family:monospace;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#70c1e8;margin-bottom:16px;">Tones to explore</div>
    <div style="font-size:22px;line-height:1.8;color:#bfd3e4;">
      Average pitch <span style="font-family:monospace;color:#95ceea;">${formatNote(noteInfo)}</span> ·
      Perfect fifth <span style="font-family:monospace;color:#95ceea;">${formatNote(fifth.note)}</span> ·
      Minor third <span style="font-family:monospace;color:#95ceea;">${formatNote(third.note)}</span>
    </div>
  </div>

  ${profile.voiceValidation?.status === 'warn' ? '<div style="font-size:20px;color:#95ceea;">Limited pitch data or a wide pitch range may affect these results.</div>' : ''}

  <!-- Footer -->
  <div style="position:absolute;bottom:40px;left:72px;right:72px;text-align:center;border-top:1px solid #1a354e;padding-top:20px;">
    <div style="font-family:monospace;font-size:18px;letter-spacing:4px;text-transform:uppercase;color:#70c1e8;">sonarus.app</div>
  </div>

</div>`;
}

export async function generateShareCard(profile: FrequencyProfile): Promise<void> {
  await exportCard(buildCardHTML(profile), 'frequency-profile.png', 'My Frequency Profile');
}
