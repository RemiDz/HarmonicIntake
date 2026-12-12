'use client';

import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';

const INHALE_MS = 3000;

interface CountdownScreenProps {
  onComplete: () => void;
  onCancel: () => void;
}

export function CountdownScreen({ onComplete, onCancel }: CountdownScreenProps) {
  // Start listening exactly when the circle finishes expanding. The hum
  // itself is the out-breath, so there is no intervening exhale or hold.
  useEffect(() => {
    const timer = setTimeout(onComplete, INHALE_MS);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-bg-deep/95 backdrop-blur-sm">
      {/* Breathing circle */}
      <motion.div
        className="mb-10 flex items-center justify-center rounded-full"
        style={{
          width: 120,
          height: 120,
          background:
            'radial-gradient(circle, rgba(79,168,214,0.25) 0%, rgba(79,168,214,0.05) 70%, transparent 100%)',
          border: '1px solid rgba(79,168,214,0.3)',
        }}
        initial={{ scale: 1 }}
        animate={{ scale: 1.6 }}
        transition={{ duration: INHALE_MS / 1000, ease: 'easeInOut' }}
      >
        <motion.div
          className="rounded-full"
          style={{
            width: 8,
            height: 8,
            backgroundColor: 'rgba(79,168,214,0.6)',
          }}
          initial={{ scale: 1, opacity: 0.5 }}
          animate={{ scale: 2.5, opacity: 0.8 }}
          transition={{ duration: INHALE_MS / 1000, ease: 'easeInOut' }}
        />
      </motion.div>

      <div role="status" className="mt-5 px-6 text-center">
        <p className="font-display text-3xl font-light text-text-primary">Breathe in…</p>
        <p className="mt-3 text-sm text-text-secondary">
          When the circle stops, hum as you breathe out.
        </p>
      </div>
      <Button onClick={onCancel} className="mt-6" variant="ghost">
        Cancel
      </Button>
    </div>
  );
}
