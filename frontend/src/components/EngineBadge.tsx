import { useEffect } from 'react';
import { initWasm } from '@/lib/wasm';

/**
 * Keeps background runtime warmup intact without displaying internal engine jargon in the UI.
 */
export function EngineBadge(_props: { className?: string }) {
  useEffect(() => {
    initWasm().catch(() => {});
  }, []);

  return null;
}
