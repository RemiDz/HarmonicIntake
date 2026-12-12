import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import html2canvas from 'html2canvas';
import { copyText, useClipboard } from '@/hooks/useClipboard';
import { buildProfile } from '@/lib/profile/build-profile';
import { generateShareCard } from '@/lib/share/generate-card';
import {
  generateChangeSummary,
  generateComparisonCard,
} from '@/lib/share/generate-comparison-card';
import { generateHTMLReport } from '@/lib/share/generate-report';

vi.mock('html2canvas', () => ({ default: vi.fn() }));

const profile = buildProfile({
  readings: Array(12).fill(220),
  overtoneSnapshots: [],
  frequencyDataSnapshots: [],
  allCycles: [],
  rmsHistory: [],
  sampleRate: 44100,
  fftSize: 4096,
  frozenWaveform: null,
  voiceFrames: 12,
  totalFrames: 12,
});

function mockRenderer(blob: Blob | null = new Blob(['test'], { type: 'image/png' })) {
  const canvas = document.createElement('canvas');
  canvas.toBlob = (callback) => callback(blob);
  vi.mocked(html2canvas).mockResolvedValue(canvas);
}

function mockSharing() {
  const share = vi.fn();
  const canShare = vi.fn(() => true);
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal('navigator', { share, canShare });
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
  mockRenderer();
  return { share, click };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

describe('comparison summary', () => {
  it('flags a pitch shift even if all other metrics match', () => {
    const changes = generateChangeSummary(profile, { ...profile, fundamental: 243.5 });
    expect(changes).toEqual(['Fundamental frequency moved from 220 Hz to 243.5 Hz.']);
  });

  it('preserves fractional harmonic clarity in both values', () => {
    const before = { ...profile, voiceProfile: { ...profile.voiceProfile, hnr: 19.8 } };
    const after = { ...profile, voiceProfile: { ...profile.voiceProfile, hnr: 22.1 } };
    expect(generateChangeSummary(before, after)).toEqual([
      'Harmonic clarity increased from 19.8 dB to 22.1 dB.',
    ]);
  });

  it('distinguishes voice detection from harmonic clarity', () => {
    const voiceValidation = { ...profile.voiceValidation, voiceRatio: 0.6 };
    const changes = generateChangeSummary(profile, { ...profile, voiceValidation });
    expect(changes).toEqual(['Voice detection decreased from 100% to 60%.']);
    expect(generateChangeSummary(profile, profile)[0]).toContain('consistent');
  });
});

describe('export cards', () => {
  it('keeps decimal pitch deltas and honours Download even when sharing is supported', async () => {
    vi.useFakeTimers();
    const { click, share } = mockSharing();
    await generateComparisonCard(
      profile,
      { ...profile, fundamental: 220.3 },
      { forceDownload: true },
    );
    expect(vi.mocked(html2canvas).mock.calls[0][0].textContent).toContain('+0.3 Hz');
    expect(click).toHaveBeenCalledOnce();
    expect(share).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    expect(document.body.childElementCount).toBe(0);
  });

  it('does not download when the native share sheet is dismissed', async () => {
    const { share, click } = mockSharing();
    share.mockRejectedValue(new DOMException('Dismissed', 'AbortError'));
    await generateShareCard(profile);
    await generateComparisonCard(profile, profile);
    expect(share).toHaveBeenCalledTimes(2);
    expect(click).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('still downloads on other native sharing errors', async () => {
    vi.useFakeTimers();
    const { share, click } = mockSharing();
    share.mockRejectedValue(new DOMException('Unsupported', 'NotAllowedError'));
    await generateShareCard(profile);
    expect(click).toHaveBeenCalledOnce();
    vi.runAllTimers();
  });

  it('rejects an empty canvas export and cleans up the hidden card', async () => {
    mockRenderer(null);
    await expect(generateShareCard(profile)).rejects.toThrow('PNG');
    expect(document.body.childElementCount).toBe(0);
  });
});

describe('report', () => {
  it('tells the caller if the report window was blocked', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    expect(() => generateHTMLReport(profile)).toThrow('pop-ups');
  });

  it('needs no external scripts and lets the user retry a failed image export', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const popup = frame.contentWindow!;
    vi.spyOn(window, 'open').mockReturnValue(popup);
    mockRenderer(null);
    generateHTMLReport({ ...profile, timestamp: new Date(2026, 1, 1) });
    const doc = popup.document;
    expect(doc.querySelector('script, link')).toBeNull();
    const levels = [...doc.querySelectorAll('.quality-level')];
    expect(levels.slice(0, 2).map((el) => el.textContent)).toEqual(['Unavailable', 'Unavailable']);
    const button = doc.querySelector<HTMLButtonElement>('#dl-btn')!;
    button.click();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(doc.querySelector('[role=alert]')?.textContent).toContain('Try again');

    const share = vi.fn();
    Object.defineProperties(popup.navigator, {
      share: { value: share },
      canShare: { value: () => true },
    });
    mockRenderer();
    button.click();
    await vi.waitFor(() => expect(share).toHaveBeenCalledOnce());
    expect(share.mock.calls[0][0].files[0].name).toBe('harmonic-intake-report-2026-02-01.png');
    expect(button.disabled).toBe(false);
    expect(doc.querySelector('[role=alert]')?.textContent).toBe('');
  });
});

describe('promo clipboard', () => {
  it('shows success only after the clipboard accepts the text and clears it on denial', async () => {
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { result } = renderHook(useClipboard);
    await act(async () => {
      await result.current.copy('Hook');
    });
    expect(result.current.copiedText).toBe('Hook');
    await act(async () => {
      await result.current.copy('Caption');
    });
    expect(result.current.copied).toBe(false);
    expect(result.current.failedText).toBe('Caption');
  });

  it('reports an unsupported clipboard and removes the fallback textarea', async () => {
    vi.stubGlobal('navigator', {});
    await expect(copyText('Hook')).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });
});
