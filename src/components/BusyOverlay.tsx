import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppState } from '../state/AppState';
import { fmt, ProgressBar } from './ui/ui';

/** Indicateur des calculs longs (analyse d'un MNT importé, nouvel exutoire). */
export function BusyOverlay() {
  const { busy } = useAppState();
  return (
    <AnimatePresence>
      {busy && (
        <motion.div
          className="fixed left-1/2 -translate-x-1/2 top-20 z-[60] glass rounded-2xl px-4 py-3 w-[320px] max-w-[calc(100vw-2rem)]"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          role="status"
          aria-live="polite"
        >
          <div className="text-[12px] text-ink-200 mb-1.5">
            {busy.label} · {fmt(busy.fraction * 100)} %
          </div>
          <ProgressBar value={busy.fraction * 100} color="linear-gradient(90deg,#67e8f9,#38bdf8)" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
