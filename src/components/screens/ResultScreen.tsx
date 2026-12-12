'use client';

import { motion } from 'framer-motion';
import { useState } from 'react';
import {
  ArrowLeft,
  Mic,
  RotateCcw,
  Sparkles,
  FileText,
  Share2,
  Mail,
  GitCompareArrows,
} from 'lucide-react';
import type { FrequencyProfile, NoteInfo } from '@/lib/types';
import VoiceWaveform from '@/components/viz/VoiceWaveform';
import { OvertoneSpiral } from '@/components/viz/OvertoneSpiral';
import { OvertoneChart } from '@/components/viz/OvertoneChart';
import { ChakraBodyMap } from '@/components/viz/ChakraBodyMap';
import { VoiceQualityBar } from '@/components/viz/VoiceQualityBar';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CountingNumber } from '@/components/ui/CountingNumber';
import { PlayableTone } from '@/components/ui/PlayableTone';
import { useTonePlayer } from '@/hooks/useTonePlayer';
import { generateHTMLReport } from '@/lib/share/generate-report';
import { generateShareCard } from '@/lib/share/generate-card';
import {
  formatHumanEmailSubject,
  formatHumanEmailBody,
  getJitterDescription,
  getShimmerDescription,
  getHnrDescription,
  getPitchRangeDescription,
  getHumanInstrumentSuggestion,
  getToneDescription,
  getChakraDescription,
} from '@/lib/profile/humanize';

interface ResultScreenProps {
  profile: FrequencyProfile;
  sample?: boolean;
  onReset: () => void;
  onCompare: () => void;
}

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
};

const fadeInUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
};

const displayNote = ({ note, octave }: NoteInfo) => note.replace('#', '♯') + octave;

export function ResultScreen({ profile, onReset, onCompare, sample = false }: ResultScreenProps) {
  const { noteInfo, voiceProfile: vp, voiceValidation } = profile;
  const stabilityPct = Math.round(profile.stability * 100);
  const hasCycles = vp.cycleCount >= 3;
  const slope = vp.spectralSlope * 1000;
  const { state: toneState, play: playTone, stop: stopTone } = useTonePlayer();
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const runExport = async (action: () => Promise<void> | void) => {
    if (generating) return;
    setGenerating(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to export. Please try again.');
    } finally {
      setGenerating(false);
    }
  };
  const handleEmail = () => {
    const subject = encodeURIComponent(formatHumanEmailSubject(profile));
    const body = encodeURIComponent(formatHumanEmailBody(profile));
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const handleRecord = () => {
    stopTone();
    onCompare();
  };
  const handleReset = () => {
    stopTone();
    onReset();
  };

  // Format note with proper sharp symbol
  const noteDisplay = profile.noteInfo.note.replace('#', '\u266F');

  return (
    <motion.div
      className="flex min-h-screen flex-col items-center px-6 py-8"
      variants={stagger}
      initial="hidden"
      animate="visible"
    >
      <div className="w-full max-w-[420px] space-y-6">
        {/* ── Header ── */}
        <motion.div variants={fadeInUp} className="text-center">
          {sample && (
            <Button variant="ghost" onClick={handleReset} className="mb-2">
              <ArrowLeft size={16} />
              Back to start
            </Button>
          )}
          <div className="mb-1 flex items-center justify-center gap-2 text-accent-primary">
            <Sparkles size={16} />
            <span className="font-mono text-xs tracking-wider uppercase">
              {sample ? 'Sample · Synthesised A3' : 'Analysis Complete'}
            </span>
          </div>
          <h2 className="font-display text-3xl font-light text-text-primary">Frequency Profile</h2>
          <p className="mt-1 font-mono text-[10px] text-text-dim">
            {sample ? (
              'Generated example · No microphone used.'
            ) : (
              <>
                {profile.timestamp.toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}{' '}
                ·{' '}
                {profile.timestamp.toLocaleTimeString('en-GB', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </>
            )}
          </p>
        </motion.div>

        {/* ── Voice quality warning banner ── */}
        {profile.voiceValidation.status === 'warn' && (
          <motion.div variants={fadeInUp}>
            <div className="rounded-xl border border-warning/20 bg-warning/5 px-4 py-3">
              <p role="alert" className="text-xs leading-relaxed text-warning/80">
                <span className="font-medium text-warning">
                  Limited pitch data or a wide pitch range may affect these results.
                </span>{' '}
                Try a steadier hum in a quiet spot.
              </p>
            </div>
          </motion.div>
        )}

        {/* ── Voice Signature waveform ── */}
        <motion.div variants={fadeInUp}>
          <VoiceWaveform
            timeDomainData={profile.frozenWaveform}
            rmsEnergy={profile.voiceProfile.rmsEnergy}
            chakraColor={profile.dominantChakra.color}
            mode="result"
            height={120}
          />
        </motion.div>

        {/* ── Hero Note Display ── */}
        <motion.div variants={fadeInUp} className="text-center">
          <p
            className="font-display text-[72px] font-light leading-none"
            style={{
              color: profile.dominantChakra.color,
              textShadow: `0 0 30px ${profile.dominantChakra.color}40`,
            }}
          >
            {noteDisplay}
            <span className="text-4xl">{profile.noteInfo.octave}</span>
          </p>
          <p className="mt-2 font-mono text-lg text-text-secondary">
            <CountingNumber value={profile.fundamental} decimals={1} duration={1000} />{' '}
            <span className="text-sm text-text-muted">Hz</span>
          </p>
          <p className="mt-2 text-sm italic text-text-muted">
            {getToneDescription(profile.fundamental)}
          </p>
          <p className="mt-1 font-mono text-[10px] text-text-dim">
            {noteInfo.cents === 0
              ? 'Matches'
              : Math.abs(noteInfo.cents) +
                (Math.abs(noteInfo.cents) === 1 ? ' cent ' : ' cents ') +
                (noteInfo.cents < 0 ? 'below' : 'above')}{' '}
            {displayNote(noteInfo)}
            {!sample && (
              <>
                {' '}
                · Pitch detected in {Math.round(voiceValidation.voiceRatio * 100)}% of this take.
              </>
            )}
          </p>
        </motion.div>

        {/* ── 3-column key metrics ── */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-[10px] tracking-wider text-text-dim uppercase">Stability</p>
                <p className="mt-1 font-mono text-lg font-medium text-text-primary">
                  <CountingNumber value={stabilityPct} suffix="%" duration={1000} />
                </p>
                <p className="text-[10px] text-text-muted">Pitch</p>
              </div>
              <div>
                <p className="text-[10px] tracking-wider text-text-dim uppercase">Clarity</p>
                <p className="mt-1 font-mono text-lg font-medium text-text-primary">
                  {vp.hnr >= 50 ? '≥50' : vp.hnr.toFixed(1)}
                </p>
                <p className="text-[10px] text-text-muted">dB HNR</p>
              </div>
              <div>
                <p className="text-[10px] tracking-wider text-text-dim uppercase">Richness</p>
                <p className="mt-1 font-mono text-lg font-medium text-text-primary">
                  <CountingNumber value={profile.richness} suffix="%" duration={1000} />
                </p>
                <p className="text-[10px] text-text-muted">Overtones</p>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* ── Compare Sessions CTA ── */}
        <motion.div variants={fadeInUp}>
          <button
            onClick={handleRecord}
            className="compare-cta group relative w-full cursor-pointer overflow-hidden rounded-xl px-6 py-4 text-left backdrop-blur-md transition-all hover:scale-[1.01]"
            style={{
              background: `linear-gradient(135deg, ${profile.dominantChakra.color}08, ${profile.dominantChakra.color}15)`,
              border: `1.5px solid ${profile.dominantChakra.color}50`,
              boxShadow: `0 0 20px ${profile.dominantChakra.color}10, inset 0 1px 0 ${profile.dominantChakra.color}15`,
            }}
          >
            {/* Animated pulsing glow border */}
            <span
              className="pointer-events-none absolute inset-[-1px] rounded-xl"
              style={{
                border: `1.5px solid ${profile.dominantChakra.color}`,
                animation: 'compare-pulse 2.5s ease-in-out infinite',
              }}
            />
            {/* Subtle background shimmer */}
            <span
              className="pointer-events-none absolute inset-0 rounded-xl opacity-30"
              style={{
                background: `radial-gradient(ellipse at 30% 50%, ${profile.dominantChakra.color}20 0%, transparent 70%)`,
              }}
            />
            <p className="relative mb-2 text-[11px] tracking-wide text-text-secondary">
              {sample
                ? 'Ready to try your own hum?'
                : 'Compare two takes using the same mic and distance.'}
            </p>
            <div className="relative flex items-center gap-3">
              <div
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
                style={{ background: `${profile.dominantChakra.color}20` }}
              >
                {sample ? (
                  <Mic size={16} style={{ color: profile.dominantChakra.color }} />
                ) : (
                  <GitCompareArrows size={16} style={{ color: profile.dominantChakra.color }} />
                )}
              </div>
              <span className="text-sm font-medium text-text-primary group-hover:text-white">
                {sample ? 'Begin Analysis' : 'Record Again to Compare'}
              </span>
              <span
                className="ml-auto rounded-md px-2 py-0.5 font-mono text-[10px]"
                style={{
                  background: `${profile.dominantChakra.color}15`,
                  color: profile.dominantChakra.color,
                }}
              >
                {sample ? '15 seconds' : 'Before & After'}
              </span>
            </div>
          </button>
        </motion.div>

        {/* ── Voice Quality Bars ── */}
        <motion.div variants={fadeInUp}>
          <p className="mb-3 text-[10px] tracking-wider text-text-dim uppercase">Voice Qualities</p>
          <div className="space-y-2">
            {hasCycles ? (
              <>
                <VoiceQualityBar
                  label="Cycle variation · jitter"
                  leftLabel="0%"
                  rightLabel="2%+"
                  position={(vp.jitter.relative / 2) * 100}
                  valueLabel={`${vp.jitter.relative.toFixed(2)}%`}
                  description={getJitterDescription(vp.jitter.relative)}
                  color={profile.dominantChakra.color}
                  delay={0}
                />
                <VoiceQualityBar
                  label="Amplitude variation · shimmer"
                  leftLabel="0 dB"
                  rightLabel="1 dB+"
                  position={vp.shimmer.db * 100}
                  valueLabel={`${vp.shimmer.db.toFixed(2)} dB`}
                  description={getShimmerDescription(vp.shimmer.db)}
                  color={profile.dominantChakra.color}
                  delay={0.08}
                />
              </>
            ) : (
              <p className="rounded-xl border border-border bg-bg-card/60 p-3 text-xs text-text-secondary">
                Too few voice cycles were detected to estimate jitter and shimmer.
              </p>
            )}
            <VoiceQualityBar
              label="Harmonic clarity"
              leftLabel="0 dB or less"
              rightLabel="50 dB+"
              position={(vp.hnr / 50) * 100}
              valueLabel={vp.hnr >= 50 ? '≥50 dB' : `${vp.hnr.toFixed(1)} dB`}
              description={getHnrDescription(vp.hnr)}
              color={profile.dominantChakra.color}
              delay={0.16}
            />
            <VoiceQualityBar
              label="Pitch range"
              leftLabel="0 semitones"
              rightLabel="12 semitones+"
              position={(vp.pitchRange.rangeSemitones / 12) * 100}
              valueLabel={`${vp.pitchRange.rangeHz.toFixed(1)} Hz`}
              description={getPitchRangeDescription(vp.pitchRange.rangeSemitones)}
              color={profile.dominantChakra.color}
              delay={0.24}
            />
            <VoiceQualityBar
              label="Spectral balance"
              leftLabel="−10 dB/kHz or less"
              rightLabel="+10 dB/kHz or more"
              position={((slope + 10) / 20) * 100}
              valueLabel={`${slope.toFixed(1)} dB/kHz`}
              description="A steeper drop means less energy at higher frequencies."
              color={profile.dominantChakra.color}
              delay={0.32}
            />
            <p className="text-[11px] leading-relaxed text-text-secondary">
              Average signal level was {(vp.rmsEnergy * 100).toFixed(1)}% of full scale (RMS). Mic
              distance and gain affect this value.
            </p>
          </div>
        </motion.div>

        {/* ── Harmonic Fingerprint (Overtone Spiral) ── */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <p className="mb-1 text-center text-[10px] tracking-wider text-text-dim uppercase">
              Your Harmonic Fingerprint
            </p>
            <p className="mb-4 text-center text-[10px] text-text-dim">
              The overtone pattern of this recording
            </p>
            <OvertoneSpiral overtones={profile.overtones} fundamental={profile.fundamental} />
          </Card>
        </motion.div>

        {/* ── Chakra Energy Map ── */}
        {profile.chakraScores.length > 0 && (
          <motion.div variants={fadeInUp}>
            <Card className="p-4">
              <p className="mb-2 text-center text-[10px] tracking-wider text-text-dim uppercase">
                Chakra Map
              </p>
              <p className="mb-3 text-center text-[10px] text-text-dim">
                These scores show symbolic associations for reflection. Tap a chakra to explore it.
              </p>
              <ChakraBodyMap
                scores={profile.chakraScores}
                dominantName={profile.dominantChakra.name}
              />
            </Card>
          </motion.div>
        )}

        {/* ── Dominant Chakra Insight ── */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <div className="flex items-start gap-3">
              <div
                className="mt-1 h-3 w-3 flex-shrink-0 rounded-full"
                style={{
                  backgroundColor: profile.dominantChakra.color,
                  boxShadow: `0 0 8px ${profile.dominantChakra.color}`,
                }}
              />
              <div>
                <p className="text-sm font-medium text-text-primary">
                  {profile.dominantChakra.name} Chakra
                  <span className="ml-2 font-mono text-xs text-text-muted">
                    <CountingNumber
                      value={profile.dominantChakra.score}
                      suffix="%"
                      duration={800}
                    />{' '}
                    match
                  </span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                  {getChakraDescription(profile.dominantChakra.name)}
                </p>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* ── Overtone Presence (bar breakdown) ── */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] tracking-wider text-text-dim uppercase">
                Overtone Presence
              </p>
              <Badge
                label={`${profile.richness}% richness`}
                color="var(--color-accent-secondary)"
              />
            </div>
            <p className="mb-3 text-[10px] text-text-muted">
              The bars compare each harmonic with the fundamental (H1), up to 100%.
            </p>
            <OvertoneChart overtones={profile.overtones} animate={false} />
          </Card>
        </motion.div>

        {/* ── Session Guidance: Playable Tones ── */}
        <motion.div variants={fadeInUp}>
          <Card className="p-4">
            <p className="mb-3 text-[10px] tracking-wider text-text-dim uppercase">
              Session Guidance
            </p>
            <p className="mb-3 text-[11px] text-text-muted">
              Start at low volume. These are generated tones based on the hum.
            </p>
            {toneState.error && (
              <p role="alert" className="mb-3 text-xs text-error">
                {toneState.error}
              </p>
            )}
            <div className="space-y-2">
              <PlayableTone
                id="grounding"
                label="Grounding Tone"
                note={displayNote(noteInfo)}
                frequency={profile.fundamental}
                description="Matches the mean pitch of this hum."
                duration={10}
                accentColor={profile.dominantChakra.color}
                isPlaying={toneState.activeId === 'grounding'}
                progress={toneState.activeId === 'grounding' ? toneState.progress : 0}
                onPlay={() =>
                  playTone('grounding', { frequency: profile.fundamental, duration: 10 })
                }
                onStop={stopTone}
              />
              <PlayableTone
                id="expansion"
                label="Expansion Tone"
                note={displayNote(profile.fifth.note)}
                frequency={profile.fifth.freq}
                description="A perfect fifth above the hum."
                duration={10}
                accentColor={profile.dominantChakra.color}
                isPlaying={toneState.activeId === 'expansion'}
                progress={toneState.activeId === 'expansion' ? toneState.progress : 0}
                onPlay={() =>
                  playTone('expansion', { frequency: profile.fifth.freq, duration: 10 })
                }
                onStop={stopTone}
              />
              <PlayableTone
                id="release"
                label="Release Tone"
                note={displayNote(profile.third.note)}
                frequency={profile.third.freq}
                description="A minor third above the hum."
                duration={10}
                accentColor={profile.dominantChakra.color}
                isPlaying={toneState.activeId === 'release'}
                progress={toneState.activeId === 'release' ? toneState.progress : 0}
                onPlay={() => playTone('release', { frequency: profile.third.freq, duration: 10 })}
                onStop={stopTone}
              />
              <PlayableTone
                id="binaural"
                label="Binaural Tone"
                note={displayNote(noteInfo)}
                frequency={profile.fundamental}
                description="Two tones separated by 7.83 Hz."
                duration={30}
                binaural
                accentColor={profile.dominantChakra.color}
                isPlaying={toneState.activeId === 'binaural'}
                progress={toneState.activeId === 'binaural' ? toneState.progress : 0}
                onPlay={() =>
                  playTone('binaural', {
                    frequency: profile.fundamental,
                    duration: 30,
                    binaural: true,
                  })
                }
                onStop={stopTone}
              />
            </div>
            <div className="mt-3 rounded-xl bg-bg-mid p-3">
              <p className="text-[10px] text-text-dim">Instruments</p>
              <p className="mt-0.5 text-xs text-text-secondary">
                {getHumanInstrumentSuggestion(profile.richness)}
              </p>
            </div>
          </Card>
        </motion.div>

        {!sample && (
          <>
            {/* ── Share actions — primary row ── */}
            <motion.div variants={fadeInUp} className="flex gap-3">
              <Button
                onClick={() => runExport(() => generateHTMLReport(profile))}
                disabled={generating}
                className="flex-1 py-3"
                style={{ background: profile.dominantChakra.color, color: '#fff' }}
              >
                <FileText size={16} />
                View Report
              </Button>
              <Button
                variant="secondary"
                onClick={() => runExport(() => generateShareCard(profile))}
                disabled={generating}
                className="flex-1 py-3"
                style={{ borderColor: `${profile.dominantChakra.color}60` }}
              >
                <Share2 size={16} />
                {generating ? 'Generating...' : 'Share Card'}
              </Button>
            </motion.div>

            {error && (
              <p role="alert" className="text-center text-xs text-error">
                {error}
              </p>
            )}
            {/* ── Share actions — secondary ── */}
            <motion.div variants={fadeInUp} className="flex justify-center">
              <Button variant="ghost" onClick={() => runExport(handleEmail)} disabled={generating}>
                <Mail size={16} />
                Email Summary
              </Button>
            </motion.div>
          </>
        )}

        {/* ── New Analysis ── */}
        <motion.div variants={fadeInUp} className="flex justify-center">
          <Button variant="ghost" onClick={handleReset}>
            {sample ? (
              <>
                <ArrowLeft size={16} />
                Back to start
              </>
            ) : (
              <>
                <RotateCcw size={16} />
                New Analysis
              </>
            )}
          </Button>
        </motion.div>

        {/* ── Recording quality note ── */}
        {profile.voiceValidation.status === 'warn' && (
          <motion.p
            variants={fadeInUp}
            className="rounded-xl border border-warning/10 bg-warning/5 px-4 py-3 text-center text-[10px] leading-relaxed text-warning/60"
          >
            Try humming at a consistent pitch for a clearer comparison.
          </motion.p>
        )}

        {/* ── Disclaimer ── */}
        <motion.p
          variants={fadeInUp}
          className="px-4 text-center text-[9px] leading-relaxed text-text-dim"
        >
          This analysis explores the acoustic qualities of your voice through a wellness lens. It is
          not a medical, diagnostic, or clinical assessment. For voice health concerns, please
          consult a qualified healthcare professional.
        </motion.p>

        {/* ── Footer ── */}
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
