'use client';

import { MotionConfig, motion } from 'framer-motion';
import { useAudioAnalysis } from '@/hooks/useAudioAnalysis';
import { useState, useRef, useEffect } from 'react';
import { buildSampleProfile } from '@/lib/profile/sample';
import type { FrequencyProfile } from '@/lib/types';
import { ParticleField } from '@/components/ui/ParticleField';
import { IdleScreen } from '@/components/screens/IdleScreen';
import { CountdownScreen } from '@/components/screens/CountdownScreen';
import { LiveScreen } from '@/components/screens/LiveScreen';
import { AnalysingScreen } from '@/components/screens/AnalysingScreen';
import { ResultScreen } from '@/components/screens/ResultScreen';
import { ComparisonScreen } from '@/components/screens/ComparisonScreen';
import { MicPermissionScreen } from '@/components/screens/MicPermissionScreen';
import { VoiceValidationFailed } from '@/components/screens/VoiceValidationFailed';

export default function Home() {
  const {
    screen,
    realTimeData,
    profile,
    previousProfile,
    error,
    micPending,
    start,
    stop,
    reset,
    retry,
    cancel,
    beginRecording,
    confirmMicPermission,
    startComparison,
    backToOriginalResults,
  } = useAudioAnalysis();
  const [sample, setSample] = useState<FrequencyProfile | null>(null);
  const failed = profile?.voiceValidation.status === 'fail';
  const view = sample
    ? 'sample'
    : screen === 'complete' && previousProfile && !failed
      ? 'comparison'
      : screen;
  const container = useRef<HTMLDivElement>(null);
  const previousView = useRef(view);
  useEffect(() => {
    if (view === previousView.current) return;
    previousView.current = view;
    window.scrollTo(0, 0);
    container.current?.focus({ preventScroll: true });
  }, [view]);
  return (
    <main className="relative min-h-screen">
      <ParticleField
        mode={sample ? 'complete' : screen}
        accentColor={
          screen === 'recording'
            ? realTimeData.currentChakra?.color
            : (sample ?? profile)?.dominantChakra.color
        }
        rmsEnergy={realTimeData.rmsEnergy}
      />
      <MotionConfig reducedMotion="user">
        <motion.div
          key={view}
          ref={container}
          tabIndex={-1}
          className="relative outline-none"
          initial={
            view === 'idle' || view === 'countdown' || view === 'recording'
              ? false
              : { opacity: 0, y: 6 }
          }
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: 'easeOut' }}
        >
          {view === 'idle' && (
            <IdleScreen onStart={start} onSample={() => setSample(buildSampleProfile())} />
          )}
          {sample && (
            <ResultScreen
              sample
              profile={sample}
              onReset={() => setSample(null)}
              onCompare={() => {
                setSample(null);
                start();
              }}
            />
          )}
          {view === 'mic-permission' && (
            <MicPermissionScreen
              onConfirm={confirmMicPermission}
              pending={micPending}
              error={error}
              comparing={!!previousProfile}
              onCancel={cancel}
            />
          )}
          {view === 'countdown' && (
            <CountdownScreen onComplete={beginRecording} onCancel={cancel} />
          )}
          {view === 'recording' && <LiveScreen data={realTimeData} onStop={stop} />}
          {view === 'analysing' && profile && (
            <AnalysingScreen
              frozenWaveform={profile.frozenWaveform}
              chakraColor={profile.dominantChakra.color}
            />
          )}
          {view === 'complete' &&
            profile &&
            (failed ? (
              <VoiceValidationFailed
                onRetry={retry}
                onReset={cancel}
                comparing={!!previousProfile}
              />
            ) : (
              <ResultScreen profile={profile} onReset={reset} onCompare={startComparison} />
            ))}
          {view === 'comparison' && profile && previousProfile && (
            <ComparisonScreen
              before={previousProfile}
              after={profile}
              onReset={reset}
              onBackToResults={backToOriginalResults}
            />
          )}
        </motion.div>
      </MotionConfig>
    </main>
  );
}
