import type { FrequencyProfile } from '@/lib/types';
import { escapeHtml, formatNote, exportCard } from '@/lib/share/export-image';

// Frequency and HNR are reported to tenths. Round subtraction before comparing thresholds.
function difference(before: number, after: number): number {
  return Math.round((after - before) * 10) / 10;
}

export function generateChangeSummary(before: FrequencyProfile, after: FrequencyProfile): string[] {
  const lines: string[] = [];

  const addChange = (label: string, a: number, b: number, unit: string, threshold: number) => {
    if (Math.abs(difference(a, b)) > threshold) {
      const direction = b > a ? 'increased' : 'decreased';
      lines.push(`${label} ${direction} from ${a}${unit} to ${b}${unit}.`);
    }
  };

  addChange(
    'Stability',
    Math.round(before.stability * 100),
    Math.round(after.stability * 100),
    '%',
    2,
  );
  addChange('Overtone richness', before.richness, after.richness, '%', 3);
  addChange('Harmonic clarity', before.voiceProfile.hnr, after.voiceProfile.hnr, ' dB', 2);

  if (before.dominantChakra.name !== after.dominantChakra.name) {
    lines.push(
      `The top symbolic chakra score shifted from ${before.dominantChakra.name} to ${after.dominantChakra.name}.`,
    );
  }

  if (Math.abs(difference(before.fundamental, after.fundamental)) > 5) {
    lines.push(
      `Fundamental frequency moved from ${before.fundamental} Hz to ${after.fundamental} Hz.`,
    );
  }

  if (before.voiceValidation && after.voiceValidation) {
    addChange(
      'Voice detection',
      Math.round(before.voiceValidation.voiceRatio * 100),
      Math.round(after.voiceValidation.voiceRatio * 100),
      '%',
      5,
    );
  }

  if (lines.length === 0) {
    lines.push('Your voice profile remained consistent between recordings.');
  }
  return lines;
}

function comparisonRow(label: string, before: string, after: string, change = '→'): string {
  return `
  <div style="display:flex;align-items:center;text-align:center;background:#0d1e30;border:1px solid #1a354e;border-radius:20px;padding:20px 30px;margin-bottom:12px;">
    <div style="width:220px;text-align:left;font-size:25px;color:#bfd3e4;">${label}</div>
    <div style="width:250px;font-size:32px;">${before}</div>
    <div style="flex:1;font-family:monospace;font-size:21px;color:#95ceea;">${change}</div>
    <div style="width:250px;font-size:32px;">${after}</div>
  </div>`;
}

function metricRow(label: string, before: number, after: number, unit: string): string {
  const delta = difference(before, after);
  const deltaUnit = unit === '%' ? ' pp' : unit;
  return comparisonRow(
    label,
    `${before}${unit}`,
    `${after}${unit}`,
    `${delta > 0 ? '+' : ''}${delta}${deltaUnit}`,
  );
}

function buildComparisonCardHTML(before: FrequencyProfile, after: FrequencyProfile): string {
  const date = after.timestamp.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const summaryHtml = generateChangeSummary(before, after)
    .map(
      (line) =>
        `<div style="margin-top:8px;"><span style="color:#70c1e8;">◆</span> ${escapeHtml(line)}</div>`,
    )
    .join('');

  const chakra = ({ dominantChakra }: FrequencyProfile) =>
    `<span style="color:${dominantChakra.color};">●</span> ${escapeHtml(dominantChakra.name)}`;

  return `
<div style="width:1080px;height:1350px;background:linear-gradient(180deg,#050c15 0%,#091623 100%);color:#d8e8f5;font-family:Georgia,serif;line-height:1.25;padding:56px 64px;box-sizing:border-box;position:relative;">

  <div style="text-align:center;margin-bottom:36px;">
    <div style="font-family:monospace;font-size:20px;letter-spacing:4px;text-transform:uppercase;color:#70c1e8;margin-bottom:12px;">✦ Harmonic Intake</div>
    <div style="font-size:52px;">My Voice Journey</div>
    <div style="font-family:monospace;font-size:20px;color:#99b4ca;margin-top:8px;">${escapeHtml(date)}</div>
  </div>

  <div style="display:flex;padding:0 31px;margin-bottom:16px;text-align:center;font-family:monospace;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#70c1e8;">
    <div style="width:220px;"></div>
    <div style="width:250px;">First take</div>
    <div style="flex:1;">Change</div>
    <div style="width:250px;">Second take</div>
  </div>

  ${metricRow('Fundamental', before.fundamental, after.fundamental, ' Hz')}
  ${comparisonRow('Note', formatNote(before.noteInfo), formatNote(after.noteInfo))}
  ${metricRow('Stability', Math.round(before.stability * 100), Math.round(after.stability * 100), '%')}
  ${metricRow('Harmonic clarity', before.voiceProfile.hnr, after.voiceProfile.hnr, ' dB')}
  ${metricRow('Richness', before.richness, after.richness, '%')}
  ${
    before.voiceValidation && after.voiceValidation
      ? metricRow(
          'Voice detection',
          Math.round(before.voiceValidation.voiceRatio * 100),
          Math.round(after.voiceValidation.voiceRatio * 100),
          '%',
        )
      : ''
  }
  ${comparisonRow('Symbolic chakra', chakra(before), chakra(after))}
  <div style="font-family:monospace;font-size:18px;color:#99b4ca;text-align:right;">Harmonic clarity = HNR · pp = percentage points</div>

  <div style="margin-top:28px;padding:0 30px;">
    <div style="font-family:monospace;font-size:18px;letter-spacing:3px;text-transform:uppercase;color:#70c1e8;margin-bottom:16px;">Change Summary</div>
    <div style="font-size:24px;line-height:1.25;color:#c4d6e5;">${summaryHtml}</div>
  </div>

  <div style="position:absolute;bottom:40px;left:64px;right:64px;text-align:center;border-top:1px solid #1a354e;padding-top:18px;">
    <div style="font-family:monospace;font-size:18px;letter-spacing:4px;text-transform:uppercase;color:#70c1e8;">sonarus.app</div>
  </div>

</div>`;
}

export async function generateComparisonCard(
  before: FrequencyProfile,
  after: FrequencyProfile,
  options?: { forceDownload?: boolean },
): Promise<void> {
  await exportCard(
    buildComparisonCardHTML(before, after),
    'voice-comparison.png',
    'My Voice Journey',
    options?.forceDownload,
  );
}
