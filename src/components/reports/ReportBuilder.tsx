import React, { useEffect, useState } from 'react';
import { FileText, GitBranch, Leaf, Map as MapIcon, Mountain, Radio, Waves } from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { ReportConfig } from '../../types';
import { Button, CloseButton, cx, Modal, Segmented, Switch } from '../ui/ui';

const SECTIONS: { key: keyof ReportConfig; label: string; hint: string; icon: React.ElementType }[] = [
  { key: 'includeHydroStrahler', label: 'Réseau hydrographique', hint: 'Ordres de Strahler, densité de drainage, Rb', icon: GitBranch },
  { key: 'includeDemRelief', label: 'Relief & hypsométrie', hint: 'Courbe hypsométrique, histogramme, indices', icon: Mountain },
  { key: 'includeCorineLulc', label: 'Occupation du sol', hint: 'Occupation procédurale (type CORINE), coefficient C', icon: Leaf },
  { key: 'includeEnvironmentalRamsar', label: 'Zonages environnementaux', hint: 'Zonages fictifs de démonstration', icon: MapIcon },
  { key: 'includeFloodVulnerability', label: 'Aléa inondation', hint: 'Débit de projet, hydrogramme, enjeux', icon: Waves },
  { key: 'includeStations', label: 'Réseau de mesure', hint: 'Stations fictives, débits simulés', icon: Radio },
];

const ELEMENTS: { key: keyof ReportConfig; label: string }[] = [
  { key: 'includeScaleRose', label: 'Échelle et flèche du nord' },
  { key: 'includeDynamicLegend', label: 'Légende cartographique' },
  { key: 'includeInventoryTables', label: 'Tableaux d’inventaire détaillés' },
];

export function ReportBuilder() {
  const { reportBuilderOpen, setReportBuilderOpen, lastReportConfig, saveReport, setViewedReportId, def, returnPeriod, notify } = useAppState();
  const [cfg, setCfg] = useState<ReportConfig>(lastReportConfig);

  useEffect(() => {
    if (reportBuilderOpen) setCfg(lastReportConfig);
  }, [reportBuilderOpen, lastReportConfig]);

  const set = <K extends keyof ReportConfig>(k: K, v: ReportConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const sectionCount = SECTIONS.filter((s) => cfg[s.key]).length;
  const close = () => setReportBuilderOpen(false);

  const generate = () => {
    const report = saveReport({ ...cfg, title: cfg.title.trim() || 'Diagnostic hydrologique du bassin versant', author: cfg.author.trim() });
    close();
    setViewedReportId(report.id);
    notify('Rapport généré et enregistré dans la bibliothèque', 'success');
  };

  return (
    <Modal open={reportBuilderOpen} onClose={close} className="sm:max-w-2xl" labelledBy="report-builder-title">
      <div className="flex items-start justify-between gap-4 p-5 sm:p-6 border-b border-white/[0.06]">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-300/25 to-teal-300/5 ring-1 ring-inset ring-cyan-200/20 flex items-center justify-center text-cyan-200">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 id="report-builder-title" className="font-display text-lg font-semibold text-ink-50">
              Nouveau rapport d’analyse
            </h2>
            <p className="text-xs text-ink-400 mt-0.5">
              {def.name} · scénario de crue T{returnPeriod} · paramètres actuels de l’application
            </p>
          </div>
        </div>
        <CloseButton onClick={close} />
      </div>

      <div className="overflow-y-auto p-5 sm:p-6 flex flex-col gap-6 [&>*]:shrink-0">
        <div className="grid sm:grid-cols-[1.4fr_1fr] gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-300">Titre du rapport</span>
            <input
              value={cfg.title}
              onChange={(e) => set('title', e.target.value)}
              data-demo-id="rapport-titre"
              className="h-10 px-3 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 text-sm text-ink-50 placeholder:text-ink-500 focus:outline-none focus:ring-cyan-300/50"
              placeholder="Diagnostic hydrologique du bassin versant"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink-300">Auteur / organisme</span>
            <input
              value={cfg.author}
              onChange={(e) => set('author', e.target.value)}
              data-demo-id="rapport-auteur"
              className="h-10 px-3 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 text-sm text-ink-50 placeholder:text-ink-500 focus:outline-none focus:ring-cyan-300/50"
              placeholder="Service hydrologie"
            />
          </label>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-medium text-ink-300">Chapitres</span>
            <span className="text-[11px] text-ink-500">{sectionCount} / {SECTIONS.length} sélectionnés</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2" data-demo-id="rapport-chapitres">
            {SECTIONS.map(({ key, label, hint, icon: Icon }) => {
              const on = cfg[key] as boolean;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => set(key, !on as never)}
                  aria-pressed={on}
                  className={cx(
                    'flex items-start gap-3 p-3 rounded-2xl text-left ring-1 ring-inset transition-all',
                    on ? 'bg-cyan-400/[0.08] ring-cyan-300/35' : 'bg-white/[0.02] ring-white/[0.07] hover:bg-white/[0.04]',
                  )}
                >
                  <span className={cx('w-8 h-8 shrink-0 rounded-xl flex items-center justify-center', on ? 'bg-cyan-300/20 text-cyan-100' : 'bg-white/[0.05] text-ink-400')}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0">
                    <span className={cx('block text-sm font-medium', on ? 'text-ink-50' : 'text-ink-200')}>{label}</span>
                    <span className="block text-[11px] text-ink-400 leading-snug mt-0.5">{hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div className="flex flex-col gap-3">
            <span className="text-xs font-medium text-ink-300">Mise en page</span>
            <Segmented
              value={cfg.pageOrientation}
              onChange={(v) => set('pageOrientation', v)}
              options={[
                { value: 'portrait', label: 'A4 portrait' },
                { value: 'landscape', label: 'A4 paysage' },
              ]}
            />
            <Segmented
              value={cfg.resolutionDpi}
              onChange={(v) => set('resolutionDpi', v)}
              options={[
                { value: 150, label: '150 dpi' },
                { value: 300, label: '300 dpi' },
              ]}
            />
          </div>
          <div className="flex flex-col gap-3">
            <span className="text-xs font-medium text-ink-300">Éléments</span>
            {ELEMENTS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3 text-sm text-ink-200">
                <span>{label}</span>
                <Switch checked={cfg[key] as boolean} onChange={(v) => set(key, v as never)} label={label} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 p-4 sm:px-6 border-t border-white/[0.06] bg-white/[0.015]">
        <Button variant="ghost" onClick={close}>
          Annuler
        </Button>
        <Button variant="primary" icon={<FileText className="w-4 h-4" />} onClick={generate} disabled={sectionCount === 0} data-demo-id="rapport-generer">
          Générer le rapport
        </Button>
      </div>
    </Modal>
  );
}
