'use client';

import { motion } from 'framer-motion';
import { Mic, AudioWaveform, Activity, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import VoiceWaveform from '@/components/viz/VoiceWaveform';

interface IdleScreenProps {
  onStart: () => void;
  onSample: () => void;
}

const steps = [
  { num: '01', text: 'Breathe in when the circle expands' },
  { num: '02', text: 'Hum as you breathe out. Pause for breath as needed.' },
  { num: '03', text: 'See your profile after 15 seconds, or end early' },
];

const howItWorks = [
  {
    icon: AudioWaveform,
    title: 'Your frequency signature',
    text: 'See your average pitch, nearest musical note and the overtones in your hum.',
  },
  {
    icon: Activity,
    title: 'Vocal measurements',
    text: 'We analyse jitter, shimmer, harmonics, formants, and more in just 15 seconds.',
  },
  {
    icon: Sparkles,
    title: 'Personalised guidance',
    text: 'Explore tones based on your pitch and compare a second hum.',
  },
];

const stagger = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.12 },
  },
};

const fadeInUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } },
};

export function IdleScreen({ onStart, onSample }: IdleScreenProps) {
  return (
    <motion.div
      className="flex min-h-screen flex-col items-center justify-center px-6 py-12"
      variants={stagger}
      initial="hidden"
      animate="visible"
    >
      <div className="w-full max-w-[420px] space-y-8 text-center">
        {/* Tagline */}
        <motion.p
          variants={fadeInUp}
          className="font-mono text-xs tracking-[0.3em] text-text-muted uppercase"
        >
          Voice · Frequency · Insight
        </motion.p>

        {/* Title */}
        <motion.h1
          variants={fadeInUp}
          className="text-shimmer font-display text-5xl font-light leading-tight"
        >
          Harmonic
          <br />
          Intake
        </motion.h1>

        {/* Subtitle */}
        <motion.p variants={fadeInUp} className="text-sm text-text-secondary">
          Real-time vocal frequency analysis for practitioners
        </motion.p>

        {/* Ambient waveform */}
        <motion.div variants={fadeInUp}>
          <VoiceWaveform
            timeDomainData={null}
            rmsEnergy={0}
            chakraColor="#4FA8D6"
            mode="idle"
            height={80}
          />
        </motion.div>

        {/* Steps card */}
        <motion.div variants={fadeInUp}>
          <Card>
            <div className="space-y-4">
              {steps.map((step) => (
                <div key={step.num} className="flex items-start gap-3 text-left">
                  <span className="font-mono text-xs text-accent-primary">{step.num}</span>
                  <p className="text-sm text-text-secondary">{step.text}</p>
                </div>
              ))}
            </div>
          </Card>
        </motion.div>

        {/* CTA */}
        <motion.div variants={fadeInUp}>
          <Button onClick={onStart} className="w-full py-4 text-base">
            <Mic size={18} />
            Begin Analysis
          </Button>
        </motion.div>

        {/* How It Works — horizontal scroll cards */}
        <motion.div variants={fadeInUp} className="-mx-6">
          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-2 scrollbar-hide">
            {howItWorks.map((card) => (
              <div
                key={card.title}
                className="w-[260px] flex-shrink-0 snap-center rounded-xl border border-border/50 bg-bg-card/60 p-4 text-left backdrop-blur-sm"
              >
                <card.icon size={16} className="mb-2 text-accent-primary" />
                <p className="mb-1 text-xs font-medium text-text-primary">{card.title}</p>
                <p className="text-[11px] leading-relaxed text-text-muted">{card.text}</p>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div variants={fadeInUp}>
          <Button variant="ghost" onClick={onSample}>
            View sample profile
          </Button>
        </motion.div>

        {/* Footer */}
        <motion.p variants={fadeInUp} className="text-xs text-text-dim">
          No data stored · Works entirely in your browser
        </motion.p>

        <motion.p
          variants={fadeInUp}
          className="mt-8 font-mono text-[12px] text-text-primary opacity-40"
        >
          Built by Remigijus Dzingelevi&#269;ius
        </motion.p>
      </div>
    </motion.div>
  );
}
