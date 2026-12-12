'use client';

import { useRef, useState, useCallback } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { renderPNG, savePNG } from '@/lib/share/export-image';
import { ProfileCard } from './ProfileCard';
import type { FrequencyProfile } from '@/lib/types';

interface SaveCardProps {
  profile: FrequencyProfile;
}

export function SaveCard({ profile }: SaveCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);

  const [failed, setFailed] = useState(false);

  const handleSave = useCallback(async () => {
    if (!cardRef.current || generating) return;

    setGenerating(true);
    setFailed(false);

    try {
      const blob = await renderPNG(cardRef.current);
      await savePNG(blob, 'harmonic-intake-profile.png', 'Frequency Profile');
    } catch {
      setFailed(true);
    } finally {
      setGenerating(false);
    }
  }, [generating]);

  return (
    <>
      <ProfileCard ref={cardRef} profile={profile} />
      <Button variant="secondary" onClick={handleSave} disabled={generating} className="w-full">
        <Download size={16} />
        {generating ? 'Generating...' : 'Save Card'}
      </Button>
      {failed && (
        <p role="alert" className="text-sm text-error">
          Could not save your card. Please try again.
        </p>
      )}
    </>
  );
}
