import type { FrequencyProfile } from '@/lib/types';
import {
  getChakraDescription,
  getToneDescription,
  getJitterDescription,
  getShimmerDescription,
  getHnrDescription,
  getPitchRangeDescription,
  getHumanInstrumentSuggestion,
} from '@/lib/profile/humanize';
import { escapeHtml, formatNote, renderPNG, savePNG } from '@/lib/share/export-image';

function formatCents(cents: number): string {
  if (cents === 0) return '±0';
  return cents > 0 ? `+${cents}` : `${cents}`;
}

function buildChakraRows(profile: FrequencyProfile): string {
  // Display Crown at top, Root at bottom
  const reversed = [...profile.chakraScores].reverse();
  return reversed
    .map(
      (cs) => `
      <div class="chakra-row">
        <span class="chakra-percent">${cs.score}/100</span>
        <div class="chakra-dot-container">
          <div class="chakra-bar-bg">
            <div class="chakra-bar-fill" style="width: ${cs.score}%; background: ${cs.color};"></div>
          </div>
        </div>
        <span class="chakra-name">${escapeHtml(cs.name)}</span>
      </div>`,
    )
    .join('\n');
}

function buildQualityItems(profile: FrequencyProfile): string {
  const vp = profile.voiceProfile;
  const hasCycles = vp.cycleCount >= 3;
  const unavailable = 'Too few voice cycles were detected for this estimate.';
  const items = [
    {
      name: 'Cycle variation (jitter)',
      unavailable: !hasCycles,
      desc: hasCycles ? getJitterDescription(vp.jitter.relative) : unavailable,
    },
    {
      name: 'Amplitude variation (shimmer)',
      unavailable: !hasCycles,
      desc: hasCycles ? getShimmerDescription(vp.shimmer.db) : unavailable,
    },
    {
      name: 'Harmonic clarity (HNR)',
      desc: getHnrDescription(vp.hnr),
    },
    {
      name: 'Pitch range',
      desc: getPitchRangeDescription(vp.pitchRange.rangeSemitones),
    },
  ];

  return items
    .map(
      (q) => `
      <div class="quality-item">
        <div class="quality-header">
          <span class="quality-name">${q.name}</span>
          ${q.unavailable ? '<span class="quality-level">Unavailable</span>' : ''}
        </div>
        <div class="quality-description">${escapeHtml(q.desc)}</div>
      </div>`,
    )
    .join('\n');
}

export function generateHTMLReport(profile: FrequencyProfile): void {
  const { noteInfo, fundamental, stability, richness, fifth, third, dominantChakra } = profile;

  const date = profile.timestamp.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const time = profile.timestamp.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const stabilityPct = Math.round(stability * 100);
  const accent = dominantChakra.color;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Frequency Profile — ${formatNote(noteInfo)} ${fundamental}Hz — Harmonic Intake</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: Georgia, serif;
      background: linear-gradient(180deg, #050c15 0%, #091623 50%, #0a1520 100%);
      color: #d8e8f5;
      min-height: 100vh;
      padding: 0 12px;
    }

    .container { max-width: 480px; margin: 0 auto; padding: 28px 16px; }

    .header { text-align: center; margin-bottom: 40px; }
    .header .label {
      font-family: monospace;
      font-size: 11px;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #99b4ca;
      margin-bottom: 12px;
    }
    .header h1 { font-size: 32px; font-weight: 300; margin-bottom: 8px; }
    .header .date {
      font-family: monospace;
      font-size: 13px;
      color: #99b4ca;
    }

    .divider {
      width: 60px; height: 1px;
      background: linear-gradient(90deg, transparent, #345d80, transparent);
      margin: 32px auto;
    }

    .tone-card {
      background: #0d1e30;
      border: 1px solid #1a354e;
      border-radius: 16px;
      padding: 32px;
      text-align: center;
      margin-bottom: 24px;
    }
    .tone-card .note { font-size: 64px; font-weight: 600; line-height: 1; }
    .tone-card .freq {
      font-family: monospace;
      font-size: 18px;
      color: #bfd3e4;
      margin-top: 4px;
    }
    .tone-card .description {
      font-size: 18px;
      color: #bfd3e4;
      margin-top: 16px;
      line-height: 1.5;
    }

    .metrics {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 12px;
      margin-bottom: 24px;
    }
    .metric {
      background: #0d1e30;
      border: 1px solid #1a354e;
      border-radius: 12px;
      padding: 16px;
      text-align: center;
    }
    .metric .label {
      font-family: monospace;
      font-size: 10px;
      letter-spacing: 2px;
      text-transform: uppercase;
      color: #99b4ca;
      margin-bottom: 8px;
    }
    .metric .value {
      font-family: monospace;
      font-size: 24px;
      font-weight: 400;
    }
    .metric .sub {
      font-family: monospace;
      font-size: 12px;
      color: #99b4ca;
      margin-top: 4px;
    }

    .qualities {
      background: #0d1e30;
      border: 1px solid #1a354e;
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 24px;
    }
    .qualities h2 {
      font-family: monospace;
      font-size: 11px;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #99b4ca;
      margin-bottom: 20px;
    }
    .quality-item {
      margin-bottom: 20px;
      padding-bottom: 20px;
      border-bottom: 1px solid #1a354e;
    }
    .quality-item:last-child { margin-bottom: 0; padding-bottom: 0; border-bottom: none; }
    .quality-header { display: flex; flex-wrap: wrap; gap: 6px; justify-content: space-between; margin-bottom: 8px; }
    .quality-name { font-size: 16px; color: #95ceea; }
    .quality-level { font-family: monospace; font-size: 13px; color: #bfd3e4; }
    .quality-description { font-size: 16px; color: #bfd3e4; line-height: 1.5; }

    .chakra-section {
      background: #0d1e30;
      border: 1px solid #1a354e;
      border-radius: 16px;
      padding: 32px 24px;
      margin-bottom: 24px;
    }
    .chakra-section h2 {
      font-family: monospace;
      font-size: 11px;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #99b4ca;
      margin-bottom: 24px;
      text-align: center;
    }
    .chakra-row { display: flex; align-items: center; margin-bottom: 16px; }
    .chakra-row:last-child { margin-bottom: 0; }
    .chakra-percent {
      font-family: monospace;
      font-size: 14px;
      width: 64px;
      text-align: right;
      color: #bfd3e4;
    }
    .chakra-dot-container { flex: 1; display: flex; align-items: center; padding: 0 16px; }
    .chakra-bar-bg {
      flex: 1; height: 8px;
      background: #1a354e;
      border-radius: 4px;
      overflow: hidden;
    }
    .chakra-bar-fill { height: 100%; border-radius: 4px; }
    .chakra-name { font-size: 14px; width: 100px; color: #bfd3e4; }

    .dominant-card {
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 24px;
    }
    .dominant-card .chakra-title { font-size: 22px; font-weight: 600; margin-bottom: 4px; }
    .dominant-card .chakra-score {
      font-family: monospace;
      font-size: 14px;
      margin-bottom: 12px;
    }
    .dominant-card .chakra-insight { font-size: 16px; line-height: 1.6; color: #bfd3e4; }

    .guidance {
      background: #0d1e30;
      border: 1px solid #1a354e;
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 24px;
    }
    .guidance h2 {
      font-family: monospace;
      font-size: 11px;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #99b4ca;
      margin-bottom: 20px;
    }
    .guidance-item { display: flex; align-items: baseline; margin-bottom: 12px; }
    .guidance-icon { margin-right: 12px; font-size: 14px; }
    .guidance-text { font-size: 16px; line-height: 1.5; }
    .guidance-note { font-family: monospace; font-size: 14px; margin-left: 4px; }
    .instruments {
      font-size: 16px; line-height: 1.6; color: #bfd3e4;
      margin-top: 16px; padding-top: 16px; border-top: 1px solid #1a354e;
    }

    .footer { text-align: center; margin-top: 40px; padding-top: 24px; border-top: 1px solid #1a354e; }
    .footer .brand {
      font-family: monospace;
      font-size: 11px;
      letter-spacing: 3px;
      text-transform: uppercase;
      color: #99b4ca;
    }
    .footer .disclaimer {
      font-size: 12px; color: #99b4ca; margin-top: 12px; line-height: 1.5;
    }
    .footer a { color: #70c1e8; text-decoration: none; }

    .nav-bar {
      position: sticky;
      top: 0;
      z-index: 100;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 16px;
      background: rgba(9, 10, 25, 0.95);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid #1a354e;
    }
    .nav-btn {
      font-family: monospace;
      font-size: 12px;
      color: #bfd3e4;
      text-decoration: none;
      background: none;
      border: 1px solid #1a354e;
      border-radius: 8px;
      padding: 8px 16px;
      cursor: pointer;
      transition: all 0.2s;
      white-space: nowrap;
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      line-height: 1;
    }
    .nav-btn:hover {
      color: #d8e8f5;
      border-color: #345d80;
      background: rgba(22, 37, 53, 0.5);
    }
    .nav-btn:disabled {
      opacity: 0.5;
      cursor: wait;
    }
    #report-error { max-width: 480px; margin: 0 auto; color: #95ceea; line-height: 1.5; text-align:center; }
    .header .label, .container h2 { color: #70c1e8; }
    .header .label, .footer .brand { font-weight: bold; }
    .chakra-section .subtitle { color:#99b4ca; font-size:14px; text-align:center; margin: -12px 0 24px; }

    @media (max-width: 440px) {
      body { padding: 0; }
      .nav-bar { padding: 8px; gap: 6px; }
      .nav-btn { padding: 8px 10px; }
      .metrics { gap: 6px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .metric { padding: 12px 4px; }
      .metric .label { letter-spacing: 0; }
      .metric .value { font-size: 20px; }
      .metric .sub { font-size: 11px; }
      .qualities, .guidance, .chakra-section, .dominant-card { padding: 18px; }
      .chakra-percent { width: 55px; font-size: 12px; }
      .chakra-name { width: 80px; }
    }

    @media print {
      body { background: white; padding: 0; }
      body, body * { color: #0d1e30 !important; }
      .container { max-width: 100%; padding: 0; }
      .container > div, .metric { background: white !important; break-inside: avoid; }
      .chakra-bar-bg, .chakra-bar-fill { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .nav-bar, #report-error { display: none; }
    }
  </style>
</head>
<body>
  <div class="nav-bar">
    <button class="nav-btn" id="back-btn">← Back</button>
    <button class="nav-btn" id="print-btn">Print</button>
    <button class="nav-btn" id="dl-btn">Download</button>
  </div>
  <div role="alert" id="report-error"></div>
  <div class="container">

    <div class="header">
      <div class="label">✦ Harmonic Intake</div>
      <h1>Frequency Profile</h1>
      <div class="date">${escapeHtml(date)} · ${escapeHtml(time)}</div>
    </div>

    <div class="divider"></div>

    <div class="tone-card">
      <div class="note" style="color: ${accent}">${formatNote(noteInfo)}</div>
      <div class="freq">${fundamental.toFixed(1)} Hz</div>
      <div class="description">${escapeHtml(getToneDescription(fundamental))}</div>
    </div>

    <div class="metrics">
      <div class="metric">
        <div class="label">Richness</div>
        <div class="value">${richness}%</div>
        <div class="sub">Overtones</div>
      </div>
      <div class="metric">
        <div class="label">Note</div>
        <div class="value">${formatNote(noteInfo)}</div>
        <div class="sub">${formatCents(noteInfo.cents)}¢</div>
      </div>
      <div class="metric">
        <div class="label">Stability</div>
        <div class="value">${stabilityPct}%</div>
        <div class="sub">Pitch</div>
      </div>
    </div>

    <div class="qualities">
      <h2>Voice measurements</h2>
      ${buildQualityItems(profile)}
    </div>

    ${
      profile.chakraScores.length
        ? `
    <div class="chakra-section">
      <h2>Optional reflection</h2>
      <div class="subtitle">Harmonic Intake uses symbolic associations to map these measurements to seven chakras.</div>
      ${buildChakraRows(profile)}
    </div>

    <div class="dominant-card" style="background: #0d1e30; border: 1px solid ${accent}40;">
      <div class="chakra-title" style="color: ${accent}">● ${escapeHtml(dominantChakra.name)} Chakra — ${dominantChakra.score}/100</div>
      <div class="chakra-insight">${escapeHtml(getChakraDescription(dominantChakra.name))}</div>
    </div>`
        : ''
    }

    <div class="guidance">
      <h2>Tones to explore</h2>
      <div class="guidance-item">
        <span class="guidance-icon">◆</span>
        <span class="guidance-text">Average pitch
          <span class="guidance-note" style="color: ${accent}">${formatNote(noteInfo)}</span>
          · ${fundamental.toFixed(1)} Hz
        </span>
      </div>
      <div class="guidance-item">
        <span class="guidance-icon">◆</span>
        <span class="guidance-text">Perfect fifth
          <span class="guidance-note" style="color: ${accent}">${formatNote(fifth.note)}</span>
          · ${fifth.freq.toFixed(1)} Hz
        </span>
      </div>
      <div class="guidance-item">
        <span class="guidance-icon">◆</span>
        <span class="guidance-text">Minor third
          <span class="guidance-note" style="color: ${accent}">${formatNote(third.note)}</span>
          · ${third.freq.toFixed(1)} Hz
        </span>
      </div>
      <div class="guidance-item">
        <span class="guidance-icon">◆</span>
        <span class="guidance-text">The optional binaural tone plays two frequencies 7.83 Hz apart. Use headphones to hear one in each ear.</span>
      </div>
      <div class="instruments">${escapeHtml(getHumanInstrumentSuggestion(richness))}</div>
    </div>

    ${
      profile.voiceValidation?.status === 'warn'
        ? `
    <div style="background:rgba(240,145,58,0.05);border:1px solid rgba(240,145,58,0.2);border-radius:12px;padding:16px;margin-bottom:24px;text-align:center;">
      <div style="font-family:monospace;font-size:12px;color:#95ceea;">
        Voice detected in ${Math.round(profile.voiceValidation.voiceRatio * 100)}% of frames.
        Limited pitch data or a wide pitch range may affect these results.
      </div>
    </div>`
        : ''
    }

    <div class="footer">
      <div class="brand">Harmonic Intake</div>
      <div class="disclaimer">
        These acoustic estimates are for personal exploration. The symbolic associations are optional.<br><br>
        <a href="https://sonarus.app">sonarus.app</a>
      </div>
    </div>

  </div>
</body>
</html>`;

  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Allow pop-ups to open your report.');

  const doc = popup.document;
  doc.open();
  doc.write(html);
  doc.close();

  const content = doc.querySelector<HTMLElement>('.container')!;
  const error = doc.getElementById('report-error')!;
  const download = doc.querySelector<HTMLButtonElement>('#dl-btn')!;
  doc.getElementById('back-btn')!.onclick = () => popup.close();
  doc.getElementById('print-btn')!.onclick = () => popup.print();

  // Load the app's own renderer while the report is open. A failed load can be retried on tap.
  void import('html2canvas').catch(() => undefined);
  download.onclick = async () => {
    download.disabled = true;
    download.textContent = 'Saving…';
    error.textContent = '';
    try {
      const blob = await renderPNG(content);
      const recorded = profile.timestamp;
      const month = String(recorded.getMonth() + 1).padStart(2, '0');
      const day = String(recorded.getDate()).padStart(2, '0');
      const filename = `harmonic-intake-report-${recorded.getFullYear()}-${month}-${day}.png`;
      await savePNG(blob, filename, 'My Frequency Profile', false, popup);
    } catch {
      error.textContent = 'Could not save your report. Try again or use Print.';
      error.scrollIntoView?.({ block: 'center' });
    } finally {
      download.disabled = false;
      download.textContent = 'Download';
    }
  };
}
