import React, { useState } from 'react';
import { ChevronDown, Database } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { DATA_STATUS_LABEL, datasetCatalog, DataStatus } from '../data/provenance';
import { Badge, Card, CardHeader, cx, Tone } from './ui/ui';

const TONE: Record<DataStatus, Tone> = {
  reelle: 'teal',
  importee: 'sky',
  calculee: 'teal',
  hypothese: 'rose',
  synthetique: 'violet',
  procedurale: 'amber',
  indisponible: 'slate',
  non_verifiee: 'rose',
};

/** Panneau « Sources et statut des données » : qualification explicite de chaque jeu de données. */
export function DataStatusCard({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const { def, terrain } = useAppState();
  const imported = def.source === 'imported';
  const [open, setOpen] = useState(defaultOpen);
  const catalog = datasetCatalog(def, terrain);
  return (
    <Card className="p-4">
      <CardHeader
        icon={<Database className="w-4 h-4" />}
        accent="amber"
        title="Sources et statut des données"
        subtitle={imported ? 'MNT importé : altitudes du fichier, paramètres hydrologiques = hypothèses' : 'Bassin de démonstration : aucune donnée observée'}
        actions={
          <button
            onClick={() => setOpen((o) => !o)}
            className="w-8 h-8 rounded-lg text-ink-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center"
            aria-expanded={open}
            aria-label={open ? 'Masquer le détail des sources' : 'Afficher le détail des sources'}
          >
            <ChevronDown className={cx('w-4 h-4 transition-transform', open && 'rotate-180')} />
          </button>
        }
      />
      <div className="flex flex-col gap-2 mt-3">
        {catalog.map((d) => (
          <div key={d.id} className="text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-100 min-w-0 truncate">{d.label}</span>
              <Badge tone={TONE[d.status]} className="shrink-0">
                {DATA_STATUS_LABEL[d.status].split(' (')[0]}
              </Badge>
            </div>
            {open && (
              <div className="text-[11px] text-ink-400 leading-snug mt-1 mb-1.5 pl-0.5">
                {d.source}
                {d.resolution !== '—' && <> · {d.resolution}</>}
                {d.unit !== '—' && <> · unité : {d.unit}</>}
                {d.transformations.length > 0 && <> · {d.transformations.join(' ; ')}</>}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
