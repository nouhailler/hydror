import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Braces, FileImage, Image, Printer, Trash2 } from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { downloadBlob, exportSvg, svgToPng } from '../../lib/export';
import { Button, IconButton, useEscape } from '../ui/ui';
import { ReportDocument, useReportData } from './ReportDocument';
import { SavedReport } from '../../types';

export function ReportViewer() {
  const { viewedReport, setViewedReportId } = useAppState();
  return (
    <AnimatePresence>
      {viewedReport && <ViewerInner key={viewedReport.id} report={viewedReport} onClose={() => setViewedReportId(null)} />}
    </AnimatePresence>
  );
}

function ViewerInner({ report, onClose }: { report: SavedReport; onClose: () => void }) {
  const { telemetry, basinId, deleteReport, notify } = useAppState();
  const data = useReportData(report, report.basinId === basinId ? telemetry : undefined);
  const mapRef = useRef<SVGSVGElement>(null);
  const [busy, setBusy] = useState(false);
  useEscape(true, onClose);

  // Taille de page dynamique pour l'impression
  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `@page { size: A4 ${report.config.pageOrientation}; margin: 0; }`;
    document.head.appendChild(style);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      style.remove();
      document.body.style.overflow = prevOverflow;
    };
  }, [report.config.pageOrientation]);

  const slug = `${data.def.code}-${report.id}`.toLowerCase();

  const exportMapPng = async () => {
    if (!mapRef.current) return;
    setBusy(true);
    try {
      const blob = await svgToPng(mapRef.current, report.config.resolutionDpi, '#eef2f7');
      downloadBlob(blob, `${slug}-carte.png`);
      notify(`Carte exportée en PNG (${report.config.resolutionDpi} dpi)`, 'success');
    } catch {
      notify('Échec de l’export PNG', 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportJson = () => {
    const { def, terrain, network, peak, hydrograph, flood, telemetry: tel } = data;
    const s = terrain.stats;
    const payload = {
      report: { id: report.id, title: report.config.title, author: report.config.author, createdAt: report.createdAt },
      basin: { id: def.id, code: def.code, name: def.name, region: def.region, projection: def.projection },
      parameters: { streamThresholdKm2: report.streamThresholdKm2, floodReturnPeriod: report.floodReturnPeriod },
      morphometry: {
        areaKm2: s.areaKm2,
        perimeterKm: s.perimeterKm,
        graveliusKc: s.graveliusKc,
        elevation: { min: s.minElevationM, mean: s.meanElevationM, median: s.medianElevationM, max: s.maxElevationM },
        meanSlopeDeg: s.meanSlopeDeg,
        hypsometricIntegral: s.hypsometricIntegral,
        concentrationTimeH: s.concentrationTimeH,
        mainChannelLengthKm: s.mainChannelLengthKm,
        equivalentRectangle: s.equivalentRectangle,
      },
      network: {
        maxOrder: network.maxOrder,
        countByOrder: network.countByOrder,
        lengthByOrderKm: network.lengthByOrderKm,
        drainageDensity: network.drainageDensity,
        bifurcationRatio: network.bifurcationRatio,
      },
      landCover: { percent: s.landCoverPercent, km2: s.landCoverKm2, compositeC: s.compositeC },
      zones: s.zonesKm2,
      flood: {
        peakM3s: hydrograph.peak,
        intensityMmH: peak.intensity,
        arf: peak.arf,
        areaKm2: flood.areaKm2,
        urbanKm2: flood.urbanKm2,
        outletRiseM: flood.outletRiseM,
        floodedPois: terrain.pois.filter((p) => flood.floodedPois.includes(p.id)).map((p) => p.name),
      },
      stations: tel.map((t) => ({ id: t.id, discharge: t.discharge, gaugeHeight: t.gaugeHeight, status: t.status })),
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `${slug}.json`);
  };

  return (
    <motion.div
      className="print-host fixed inset-0 z-[60] bg-abyss-950/92 backdrop-blur-md flex flex-col"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="no-print flex items-center gap-2 px-3 sm:px-5 h-16 border-b border-white/[0.07] bg-abyss-900/80">
        <Button variant="ghost" size="sm" icon={<ArrowLeft className="w-4 h-4" />} onClick={onClose}>
          <span className="hidden sm:inline">Retour</span>
        </Button>
        <div className="min-w-0 flex-1 px-1">
          <div className="text-sm font-medium text-ink-50 truncate">{report.config.title}</div>
          <div className="text-[11px] text-ink-400 truncate">
            {data.def.name} · {new Date(report.createdAt).toLocaleString('fr-FR')}
          </div>
        </div>
        <IconButton label="Exporter la carte en PNG" onClick={exportMapPng} disabled={busy}>
          <Image className="w-4 h-4" />
        </IconButton>
        <IconButton label="Exporter la carte en SVG" onClick={() => mapRef.current && exportSvg(mapRef.current, `${slug}-carte.svg`)}>
          <FileImage className="w-4 h-4" />
        </IconButton>
        <IconButton label="Exporter les données (JSON)" onClick={exportJson}>
          <Braces className="w-4 h-4" />
        </IconButton>
        <IconButton
          label="Supprimer le rapport"
          className="hover:!text-rose-300 hover:!bg-rose-500/10"
          onClick={() => {
            deleteReport(report.id);
            onClose();
            notify('Rapport supprimé', 'info');
          }}
        >
          <Trash2 className="w-4 h-4" />
        </IconButton>
        <Button variant="primary" size="sm" icon={<Printer className="w-4 h-4" />} onClick={() => window.print()} className="ml-1">
          <span className="hidden sm:inline">Imprimer / PDF</span>
        </Button>
      </div>
      <div className="print-scroll flex-1 overflow-auto py-6 sm:py-10 px-2 sm:px-6">
        <motion.div
          className="print-root"
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 26, delay: 0.05 }}
        >
          <ReportDocument report={report} data={data} mapRef={mapRef} />
        </motion.div>
      </div>
    </motion.div>
  );
}
