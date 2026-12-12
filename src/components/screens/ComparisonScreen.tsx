'use client';

import { motion } from 'framer-motion';
import { useState } from 'react';
import { RotateCcw, ArrowRight, ArrowLeft, Share2, Download } from 'lucide-react';
import type { FrequencyProfile } from '@/lib/types';
import VoiceWaveform from '@/components/viz/VoiceWaveform';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import {
  generateComparisonCard,
  generateChangeSummary,
} from '@/lib/share/generate-comparison-card';

interface ComparisonScreenProps {
  before: FrequencyProfile;
  after: FrequencyProfile;
  onReset: () => void;
  onBackToResults: () => void;
}

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
};

const fadeInUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
};

export function ComparisonScreen({
  before,
  after,
  onReset,
  onBackToResults,
}: ComparisonScreenProps) {
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const [error, setError] = useState('');
  const handleExport = async (action: 'share' | 'download') => {
    if (busy) return;
    setBusy(action);
    setError('');
    try {
      await generateComparisonCard(before, after, { forceDownload: action === 'download' });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not create the comparison. Please try again.',
      );
    } finally {
      setBusy(null);
    }
  };

  const changes = generateChangeSummary(before, after);
  const chakraPairsReversed = [...before.chakraScores].reverse().flatMap((first) => {
    const second = after.chakraScores.find((item) => item.name === first.name);
    if (!second) return [];
    return [{ name: first.name, color: first.color, before: first.score, after: second.score }];
  });

  return (
    <motion.div
      className="flex min-h-screen flex-col items-center px-6 py-8"
      variants={stagger}
      initial="hidden"
      animate="visible"
    >
      <div className="w-full max-w-[420px] space-y-6">
        {/* Top action bar */}
        <motion.div
          variants={fadeInUp}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <button
            onClick={onBackToResults}
            className="group flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-text-secondary transition-colors hover:border-border-hover hover:text-text-primary"
          >
            <ArrowLeft size={14} />
            Back
          </button>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              className="max-[420px]:px-3"
              onClick={() => handleExport('share')}
              disabled={!!busy}
            >
              <Share2 size={14} />
              {busy === 'share' ? 'Sharing...' : 'Share'}
            </Button>
            <Button
              variant="secondary"
              className="max-[420px]:px-3"
              onClick={() => handleExport('download')}
              disabled={!!busy}
            >
              <Download size={14} />
              {busy === 'download' ? 'Saving...' : 'Download'}
            </Button>
          </div>
        </motion.div>

        {error && (
          <p role="alert" className="text-center text-xs text-error">
            {error}
          </p>
        )}

        {/* Header */}
        <motion.div variants={fadeInUp} className="text-center">
          <div className="mb-1 flex items-center justify-center gap-2 text-accent-primary">
            <ArrowRight size={16} />
            <span className="font-mono text-xs tracking-wider uppercase">Before &amp; After</span>
          </div>
          <h2 className="font-display text-3xl font-light text-text-primary">Voice Comparison</h2>
        </motion.div>

        {(before.voiceValidation.status === 'warn' || after.voiceValidation.status === 'warn') && (
          <motion.p
            variants={fadeInUp}
            role="alert"
            className="rounded-xl border border-warning/20 bg-warning/5 px-4 py-3 text-xs leading-relaxed text-warning"
          >
            One or both takes had limited pitch data or a wide pitch range. Compare with care.
          </motion.p>
        )}

        {/* Recorded waveforms */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <div className="space-y-3">
              <div>
                <p className="mb-1 font-mono text-[10px] text-text-dim">
                  Before · {before.noteInfo.note.replace('#', '♯')}
                  {before.noteInfo.octave} · {before.fundamental.toFixed(1)} Hz
                </p>
                <VoiceWaveform
                  timeDomainData={before.frozenWaveform}
                  rmsEnergy={before.voiceProfile.rmsEnergy}
                  chakraColor={before.dominantChakra.color}
                  mode="result"
                  height={80}
                />
              </div>
              <div>
                <p className="mb-1 font-mono text-[10px] text-text-dim">
                  After · {after.noteInfo.note.replace('#', '♯')}
                  {after.noteInfo.octave} · {after.fundamental.toFixed(1)} Hz
                </p>
                <VoiceWaveform
                  timeDomainData={after.frozenWaveform}
                  rmsEnergy={after.voiceProfile.rmsEnergy}
                  chakraColor={after.dominantChakra.color}
                  mode="result"
                  height={80}
                />
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Key metrics comparison */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <p className="mb-3 text-[10px] tracking-wider text-text-dim uppercase">Key Metrics</p>
            <div className="space-y-3">
              <MetricRow
                label="Fundamental"
                a={before.fundamental}
                b={after.fundamental}
                unit="Hz"
              />
              <MetricRow
                label="Stability"
                a={before.stability * 100}
                b={after.stability * 100}
                unit="%"
              />
              <MetricRow
                label="Clarity (HNR)"
                a={before.voiceProfile.hnr}
                b={after.voiceProfile.hnr}
                unit="dB"
              />
              <MetricRow label="Richness" a={before.richness} b={after.richness} unit="%" />
              <MetricRow
                label="Voice detection"
                a={before.voiceValidation.voiceRatio * 100}
                b={after.voiceValidation.voiceRatio * 100}
                unit="%"
              />
            </div>
            <p className="mt-3 text-[10px] text-text-dim">
              Changes in percentages are shown in percentage points (pp).
            </p>
          </Card>
        </motion.div>

        {/* Chakra comparison */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <p className="mb-3 text-[10px] tracking-wider text-text-dim uppercase">
              Chakra Comparison
            </p>
            <p className="mb-3 text-[10px] text-text-dim">
              These symbolic associations offer a starting point for reflection.
            </p>
            <div className="space-y-2.5">
              {chakraPairsReversed.map((pair) => (
                <div key={pair.name}>
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: pair.color }}
                      />
                      <span className="font-mono text-[10px] text-text-muted">{pair.name}</span>
                    </div>
                    <span className="font-mono text-[10px] text-text-dim">
                      {pair.before}% → {pair.after}%
                    </span>
                  </div>
                  {/* Overlaid bars */}
                  <div className="relative h-2.5 overflow-hidden rounded-full bg-bg-mid">
                    {/* Before bar (dimmer) */}
                    <motion.div
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{ backgroundColor: pair.color, opacity: 0.3 }}
                      initial={{ width: 0 }}
                      animate={{ width: `${pair.before}%` }}
                      transition={{ duration: 0.5, ease: 'easeOut' }}
                    />
                    {/* After bar (brighter, narrower to show overlay) */}
                    <motion.div
                      className="absolute left-0 top-[2px] bottom-[2px] rounded-full"
                      style={{ backgroundColor: pair.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${pair.after}%` }}
                      transition={{ duration: 0.5, delay: 0.2, ease: 'easeOut' }}
                    />
                  </div>
                </div>
              ))}
              <div className="mt-2 flex items-center gap-4 pt-1 text-[9px] text-text-dim">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-1.5 w-4 rounded-full bg-text-dim opacity-40" />{' '}
                  Before
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-1 w-4 rounded-full bg-text-dim" /> After
                </span>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Change Summary */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <p className="mb-3 text-[10px] tracking-wider text-text-dim uppercase">
              Change Summary
            </p>
            <div className="space-y-2">
              {changes.map((line, i) => (
                <p key={i} className="text-xs leading-relaxed text-text-secondary">
                  {line}
                </p>
              ))}
            </div>
          </Card>
        </motion.div>

        {/* Dominant chakra shift */}
        {before.dominantChakra.name !== after.dominantChakra.name && (
          <motion.div variants={fadeInUp}>
            <Card className="p-4">
              <div className="flex items-center justify-center gap-4">
                <div className="text-center">
                  <div
                    className="mx-auto mb-1 h-4 w-4 rounded-full"
                    style={{ backgroundColor: before.dominantChakra.color }}
                  />
                  <p className="font-mono text-[10px] text-text-muted">
                    {before.dominantChakra.name}
                  </p>
                  <p className="text-[9px] text-text-dim">Before</p>
                </div>
                <ArrowRight size={14} className="text-text-dim" />
                <div className="text-center">
                  <div
                    className="mx-auto mb-1 h-4 w-4 rounded-full"
                    style={{
                      backgroundColor: after.dominantChakra.color,
                      boxShadow: `0 0 8px ${after.dominantChakra.color}`,
                    }}
                  />
                  <p className="font-mono text-[10px] text-text-muted">
                    {after.dominantChakra.name}
                  </p>
                  <p className="text-[9px] text-text-dim">After</p>
                </div>
              </div>
            </Card>
          </motion.div>
        )}

        {/* Actions */}
        <motion.div variants={fadeInUp} className="flex justify-center">
          <Button variant="ghost" onClick={onReset}>
            <RotateCcw size={16} />
            New Analysis
          </Button>
        </motion.div>

        {/* Footer */}
        <motion.p
          variants={fadeInUp}
          className="text-center text-[10px] tracking-wider text-text-dim uppercase"
        >
          Harmonic Intake · No data stored · Browser only
        </motion.p>

        <motion.p
          variants={fadeInUp}
          className="pb-8 pt-6 text-center font-mono text-[12px] text-text-primary opacity-40"
        >
          Built by Remigijus Dzingelevi&#269;ius
        </motion.p>
      </div>
    </motion.div>
  );
}

/** Comparison metric row */
function MetricRow({ label, a, b, unit }: { label: string; a: number; b: number; unit: string }) {
  const places = unit === '%' ? 0 : 1;
  const left = a.toFixed(places);
  const right = b.toFixed(places);
  const delta = Number((Number(right) - Number(left)).toFixed(places));
  const suffix = unit === '%' ? '%' : ' ' + unit;
  const change = (delta > 0 ? '+' : '') + delta.toFixed(places);
  return (
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="text-[10px] text-text-dim">{label}</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-text-muted">
          {left}
          {suffix}
        </span>
        <ArrowRight size={10} className="text-text-dim" />
        <span className="font-mono text-[10px] text-text-secondary">
          {right}
          {suffix}
        </span>
        <span
          className={`font-mono text-[9px] ${
            change.startsWith('+')
              ? 'text-success'
              : change.startsWith('-')
                ? 'text-warning'
                : 'text-text-dim'
          }`}
        >
          {change}
          {unit === '%' ? ' pp' : ''}
        </span>
      </div>
    </div>
  );
}
