'use client';

import { useState, useCallback, useEffect, useRef } from 'react';

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }

    // Older browsers can copy only a selected, mounted element.
    const previous = document.activeElement;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(textarea);
    try {
      textarea.select();
      return document.execCommand?.('copy') === true;
    } finally {
      textarea.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
  } catch {
    return false;
  }
}

export function useClipboard() {
  const [result, setResult] = useState<{ text: string; success: boolean } | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout>>();
  const request = useRef(0);

  useEffect(
    () => () => {
      request.current++;
      clearTimeout(timeout.current);
    },
    [],
  );

  const copy = useCallback(async (text: string) => {
    const current = ++request.current;
    clearTimeout(timeout.current);
    setResult(null);
    const success = await copyText(text);
    if (current === request.current) {
      setResult({ text, success });
      timeout.current = setTimeout(() => setResult(null), success ? 2000 : 5000);
    }
    return success;
  }, []);

  return {
    copy,
    copied: result?.success ?? false,
    copiedText: result?.success ? result.text : null,
    failedText: result && !result.success ? result.text : null,
  };
}
