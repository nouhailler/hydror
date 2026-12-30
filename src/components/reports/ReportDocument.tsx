import React, { useMemo } from 'react';
import { getBasinDefinition, LAND_COVER_CLASSES } from '../../data/basins';
import { computeNetwork, TerrainModel } from '../../lib/hydro';
import { buildHydrograph, floodExtent, peakDischarge } from '../../lib/flood';
import { HYPSO_GRADIENT } from '../../lib/render';
import { crsLabel, DATA_STATUS_LABEL, datasetCatalog, demResolutionLabel, ENGINE_VERSION, formatLocalKm } from '../../data/provenance';
import { gammaShapeIntegral, HYDROGRAPH_SHAPE_M, RETURN_PERIOD_NOTE } from '../../lib/flood';
import { computeReportData, ReportData } from '../../lib/reportData';
import { initialTelemetry } from '../../state/telemetry';
import { LayerState, SavedReport, StationLive } from '../../types';
import { MapSvg, ORDER_COLORS, STATUS_COLORS } from '../map/MapSvg';
import { LineChart, niceTicks } from '../ui/charts';
import { cx, fmt, roundSig } from '../ui/ui';

const STATUS_LABEL = { normal: 'Normal', vigilance: 'Vigilance', alerte: 'Alerte' } as const;
const ROLE_LABEL = { outlet: 'Exutoire', tributary: 'Affluent', headwater: 'Tête de bassin' } as const;
const ZONE_LABEL = { natura2000: 'Zone de protection (fictive)', znieff: 'Zone d’inventaire (fictive)', trameBleue: 'Corridor aquatique (fictif)' } as const;

/** Calcule toutes les données nécessaires à un rapport (reproductible : bassin + paramètres enregistrés). */
export function useReportData(report: SavedReport, liveTelemetry?: StationLive[]) {
  return useMemo(() => computeReportData(report, liveTelemetry), [report, liveTelemetry]);
}

export type { ReportData };

function Section({ n, title, children, className, demoId }: { n: number; title: string; children: React.ReactNode; className?: string; demoId?: string }) {
  return (
    <section className={cx('mt-8', className)} data-demo-id={demoId}>
      <div className="flex items-baseline gap-3 border-b-2 border-sky-700 pb-1.5 mb-4 avoid-break [break-after:avoid]">
        <span className="font-display text-sky-700 font-bold text-lg">{String(n).padStart(2, '0')}</span>
        <h2 className="font-display text-[17px] font-semibold text-slate-900">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, unit }: { label: string; value: React.ReactNode; unit?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 avoid-break">
      <div className="text-[9.5px] uppercase tracking-wider text-slate-500 font-semibold">{label}</div>
      <div className="font-display text-lg font-semibold text-slate-900 tabular mt-0.5">
        {value}
        {unit && <span className="text-xs font-normal text-slate-500 ml-1">{unit}</span>}
      </div>
    </div>
  );
}

function Table({ head, rows, align }: { head: string[]; rows: React.ReactNode[][]; align?: ('l' | 'r')[] }) {
  return (
    <table className="w-full text-[11.5px] border-collapse avoid-break">
      <thead>
        <tr className="bg-slate-100 text-slate-600">
          {head.map((h, i) => (
            <th key={i} className={cx('px-2.5 py-1.5 font-semibold border-b border-slate-300', align?.[i] === 'r' ? 'text-right' : 'text-left')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-b border-slate-200 text-slate-800">
            {r.map((c, j) => (
              <td key={j} className={cx('px-2.5 py-1.5', align?.[j] === 'r' && 'text-right tabular')}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Swatch({ color, line }: { color: string; line?: boolean }) {
  return line ? (
    <span className="inline-block w-4 h-[3px] rounded-full align-middle mr-1.5" style={{ background: color }} />
  ) : (
    <span className="inline-block w-2.5 h-2.5 rounded-sm align-middle mr-1.5" style={{ background: color }} />
  );
}

export function ReportDocument({ report, data, mapRef }: { report: SavedReport; data: ReportData; mapRef?: React.Ref<SVGSVGElement> }) {
  const { config } = report;
  const { def, terrain, network, peak, hydrograph, flood, telemetry } = data;
  const s = terrain.stats;
  const landscape = config.pageOrientation === 'landscape';
  const created = new Date(report.createdAt);
  let n = 0;

  const layers: LayerState = {
    base: 'relief',
    contours: true,
    streams: true,
    flowDirections: false,
    zones: config.includeEnvironmentalRamsar,
    flood: config.includeFloodVulnerability,
    stations: config.includeStations,
    boundary: true,
    outside: false,
  };
  const outletXY = formatLocalKm(terrain, (terrain.outlet % terrain.grid.w) + 0.5, Math.floor(terrain.outlet / terrain.grid.w) + 0.5);
  const catalog = datasetCatalog(def, terrain);
  // V5 : bassin issu d'un MNT importé (altitudes du fichier, paramètres hydrologiques = hypothèses)
  const imp = def.source === 'imported';

  return (
    <article
      className={cx(
        'print-page mx-auto bg-white text-slate-800 shadow-2xl shadow-black/40 rounded-sm',
        landscape ? 'w-[297mm] max-w-full' : 'w-[210mm] max-w-full',
      )}
      style={{ fontFamily: 'Inter Variable, Inter, sans-serif' }}
    >
      {/* En-tête */}
      <header className="relative overflow-hidden bg-gradient-to-br from-sky-900 via-sky-800 to-teal-700 text-white px-[14mm] pt-[12mm] pb-[9mm]">
        <svg className="absolute inset-0 w-full h-full opacity-[0.13]" preserveAspectRatio="none" viewBox="0 0 400 120" aria-hidden>
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} d={`M0 ${20 + i * 12} C 80 ${8 + i * 12}, 160 ${34 + i * 12}, 240 ${18 + i * 12} S 360 ${6 + i * 13}, 400 ${22 + i * 12}`} fill="none" stroke="white" strokeWidth="0.8" />
          ))}
        </svg>
        <div className="relative flex items-start justify-between gap-6">
          <div>
            <div className="text-[10px] uppercase tracking-[0.22em] text-sky-100/80 font-semibold">HydroSphere · Rapport d’analyse · {imp ? 'MNT importé' : 'Données de démonstration'}</div>
            <h1 className="font-display text-[26px] leading-tight font-semibold mt-2">{config.title}</h1>
            <div className="text-sm text-sky-50/90 mt-1.5">
              {def.name} — {def.region}
            </div>
          </div>
          <div className="text-right text-[11px] text-sky-50/85 leading-relaxed shrink-0">
            <div className="font-mono">{def.code}</div>
            <div>{imp ? 'MNT importé' : 'Bassin synthétique'}</div>
            <div>{created.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
            {config.author && <div className="font-medium text-white">{config.author}</div>}
          </div>
        </div>
      </header>

      <div className="px-[14mm] py-[8mm]">
        <p className="text-[12px] leading-relaxed text-slate-600">{def.description}</p>
        {imp ? (
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 avoid-break">
            <strong>Avertissement.</strong> Le relief provient du MNT importé « {def.imported!.fileName} » ; limite du bassin, réseau et indices
            morphométriques en sont calculés. Aucune occupation du sol, pluie, station ni enjeu n’est associé à ce MNT : le coefficient de
            ruissellement, la pluie de projet, le débit de base et le lit mineur sont des hypothèses saisies par l’utilisateur. Les débits et
            emprises sont des résultats de modèles simplifiés, non comparés à des observations : ils ne peuvent fonder aucune décision
            opérationnelle, réglementaire ou de sécurité.
            {terrain.edgeContactCells > 0 && <> Le bassin touche le bord du MNT ou une zone NoData : il est peut-être tronqué.</>}
          </div>
        ) : (
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11px] leading-relaxed text-amber-900 avoid-break" data-demo-id="rapport-avertissement">
          <strong>Avertissement.</strong> Ce rapport porte sur un bassin de démonstration entièrement synthétique (relief procédural, non
          géoréférencé). Aucune valeur n’est une observation : les débits, emprises et séries de stations sont des résultats de modèles
          simplifiés appliqués à des données fictives. Ils illustrent la méthode et ne peuvent fonder aucune décision opérationnelle.
        </div>
        )}

        {/* Synthèse */}
        <Section n={++n} title="Synthèse morphométrique" demoId="rapport-synthese">
          <div className={cx('grid gap-2', landscape ? 'grid-cols-6' : 'grid-cols-3')}>
            <Kpi label={imp ? 'Superficie (délimitée)' : 'Superficie (paramètre)'} value={fmt(s.areaKm2, 1)} unit="km²" />
            <Kpi label="Périmètre" value={fmt(s.perimeterKm, 1)} unit="km" />
            <Kpi label="Indice de Gravelius" value={fmt(s.graveliusKc, 2)} />
            <Kpi label="Dénivelée" value={fmt(s.reliefM)} unit="m" />
            <Kpi label="Altitude moyenne" value={fmt(s.meanElevationM)} unit="m" />
            <Kpi label="Temps de concentration" value={fmt(s.concentrationTimeH, 1)} unit="h" />
          </div>

          <figure className="mt-5 avoid-break">
            <div className={cx('grid gap-4 items-start', landscape ? 'grid-cols-[1.4fr_1fr]' : 'grid-cols-[1.3fr_1fr]')}>
              <div className="rounded-lg overflow-hidden border border-slate-200 aspect-square">
                <MapSvg
                  def={def}
                  terrain={terrain}
                  network={network}
                  layers={layers}
                  floodDepth={config.includeFloodVulnerability ? flood.depth : null}
                  floodedPois={flood.floodedPois}
                  telemetry={telemetry}
                  animated={false}
                  print
                  symbolScale={1.4}
                  staticDecorations={config.includeScaleRose ? { scale: true, north: true } : undefined}
                  svgRef={mapRef}
                  className="w-full h-full block"
                />
              </div>
              {config.includeDynamicLegend && (
                <div className="text-[10.5px] text-slate-700 flex flex-col gap-3">
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Altitude ({imp ? 'MNT importé' : 'MNT procédural'}, {demResolutionLabel(terrain)})</div>
                    <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${HYPSO_GRADIENT})` }} />
                    <div className="flex justify-between text-[10px] text-slate-500 mt-0.5 tabular">
                      <span>{fmt(s.minElevationM)} m</span>
                      <span>{fmt(s.maxElevationM)} m</span>
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Réseau (ordre de Strahler)</div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {Array.from({ length: network.maxOrder }, (_, i) => (
                        <span key={i}>
                          <Swatch line color={['#0ea5e9', '#38bdf8', '#0ea5e9', '#0284c7', '#0369a1', '#075985', '#0c4a6e'][i]} />
                          Ordre {i + 1}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span>
                      <Swatch line color="#0369a1" />
                      Limite du bassin versant
                    </span>
                    <span>
                      <Swatch line color="#94a3b8" />
                      Courbes de niveau
                    </span>
                    {config.includeFloodVulnerability && (
                      <span>
                        <Swatch color="#2563eb" />
                        Zone potentiellement inondable (T{report.floodReturnPeriod}, pointe, estimation HAND)
                      </span>
                    )}
                    {config.includeEnvironmentalRamsar && !imp && (
                      <span>
                        <Swatch color="#22c55e" />
                        Zonages fictifs
                      </span>
                    )}
                    {config.includeStations && !imp && (
                      <span>
                        <Swatch color={STATUS_COLORS.normal} />
                        Stations fictives
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 leading-snug border-t border-slate-200 pt-2">
                    {crsLabel(def)}. Exutoire : {imp ? `colonne ${terrain.outlet % terrain.grid.w}, ligne ${Math.floor(terrain.outlet / terrain.grid.w)} de la grille d’analyse` : outletXY}. Seuil de genèse du réseau : {fmt(report.streamThresholdKm2, 1)} km².
                  </div>
                </div>
              )}
            </div>
            <figcaption className="text-[10.5px] text-slate-500 mt-1.5">
              {imp
                ? `Figure 1 — Carte de synthèse du bassin ${def.name} (relief du MNT importé ombré, réseau hydrographique calculé).`
                : `Figure 1 — Carte de synthèse du bassin synthétique ${def.name} (relief procédural ombré, réseau hydrographique calculé).`}
            </figcaption>
          </figure>
        </Section>

        {config.includeDemRelief && <ReliefSection n={++n} terrain={terrain} inventory={config.includeInventoryTables} />}

        {config.includeHydroStrahler && (
          <Section n={++n} title="Réseau hydrographique">
            <div className={cx('grid gap-2 mb-4', landscape ? 'grid-cols-5' : 'grid-cols-3')}>
              <Kpi label="Ordre maximal" value={network.maxOrder} />
              <Kpi label="Longueur totale" value={fmt(network.totalLengthKm, 1)} unit="km" />
              <Kpi label="Densité de drainage" value={fmt(network.drainageDensity, 2)} unit="km/km²" />
              <Kpi label="Rapport de confluence" value={fmt(network.bifurcationRatio, 2)} />
              <Kpi label="Cours d’eau principal" value={fmt(s.mainChannelLengthKm, 1)} unit="km" />
              {!landscape && <Kpi label="Pente du drain" value={fmt(s.mainChannelSlope * 1000, 1)} unit="‰" />}
            </div>
            <Table
              head={['Ordre de Strahler', 'Nombre de tronçons', 'Longueur (km)', 'Part du linéaire']}
              align={['l', 'r', 'r', 'r']}
              rows={network.countByOrder.slice(1).map((c, k) => [
                <span>
                  <Swatch line color={ORDER_COLORS[k]} />
                  Ordre {k + 1}
                </span>,
                fmt(c),
                fmt(network.lengthByOrderKm[k + 1], 1),
                `${fmt((network.lengthByOrderKm[k + 1] / Math.max(network.totalLengthKm, 1e-6)) * 100, 1)} %`,
              ])}
            />
            <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
              Réseau extrait du MNT par directions d’écoulement D8 (Priority-Flood) et accumulation de flux ; un rapport de confluence de{' '}
              {fmt(network.bifurcationRatio, 1)} traduit un réseau {network.bifurcationRatio > 4 ? 'allongé, peu hiérarchisé' : 'dendritique équilibré'}.
            </p>
          </Section>
        )}

        {config.includeCorineLulc && !imp && (
          <Section n={++n} title="Occupation du sol (procédurale, classes type CORINE)">
            <div className="flex h-3 rounded-full overflow-hidden mb-3">
              {LAND_COVER_CLASSES.map((c) => (
                <div key={c.id} style={{ width: `${s.landCoverPercent[c.id]}%`, background: c.color }} />
              ))}
            </div>
            <Table
              head={['Classe', 'Code', 'Surface (km²)', 'Part', 'Coef. C']}
              align={['l', 'l', 'r', 'r', 'r']}
              rows={LAND_COVER_CLASSES.map((c) => [
                <span>
                  <Swatch color={c.color} />
                  {c.name}
                </span>,
                c.code,
                fmt(s.landCoverKm2[c.id], 1),
                `${fmt(s.landCoverPercent[c.id], 1)} %`,
                fmt(c.runoffCoefficient, 2),
              ])}
            />
            <p className="text-[11px] text-slate-500 mt-2">
              Coefficient de ruissellement pondéré du bassin : <strong className="text-slate-800">C = {fmt(s.compositeC, 2)}</strong>. Occupation
              générée par le logiciel (ce n’est pas un extrait CORINE Land Cover) ; coefficients C usuels de la méthode rationnelle, non calés.
            </p>
          </Section>
        )}

        {config.includeEnvironmentalRamsar && !imp && (
          <Section n={++n} title="Zonages environnementaux (fictifs)">
            <div className="grid grid-cols-4 gap-2 mb-4">
              <Kpi label="Protection (fictive)" value={fmt(s.zonesKm2.natura2000, 1)} unit="km²" />
              <Kpi label="Inventaire (fictif)" value={fmt(s.zonesKm2.znieff, 1)} unit="km²" />
              <Kpi label="Corridor (fictif)" value={fmt(s.zonesKm2.trameBleue, 1)} unit="km²" />
              <Kpi label="Bassin couvert" value={fmt(s.zonesPercent, 1)} unit="%" />
            </div>
            {config.includeInventoryTables && (
              <Table
                head={['Type', 'Code', 'Désignation', 'Statut']}
                rows={def.zones.map((z) => [ZONE_LABEL[z.kind], <span className="font-mono">{z.code}</span>, z.name, z.status])}
              />
            )}
          </Section>
        )}

        {config.includeFloodVulnerability && (
          <Section n={++n} title={`Estimation de crue — période de retour ${report.floodReturnPeriod} ans`}>
            <div className={cx('grid gap-2 mb-4', landscape ? 'grid-cols-6' : 'grid-cols-3')}>
              <Kpi label="Débit de pointe total" value={`≈ ${fmt(roundSig(hydrograph.peak, 2))}`} unit="m³/s" />
              <Kpi label="Intensité de pluie" value={fmt(peak.intensity, 1)} unit="mm/h" />
              <Kpi label="Surélévation exutoire" value={`+${fmt(flood.outletRiseM, 1)}`} unit="m" />
              <Kpi label="Zone potentiellement inondable" value={fmt(flood.areaKm2, 1)} unit="km²" />
              <Kpi label="Dont urbain" value={fmt(flood.urbanKm2, 1)} unit="km²" />
              <Kpi label="Volume ruisselé" value={fmt(hydrograph.volumeHm3, 1)} unit="hm³" />
            </div>
            <div className={cx('grid gap-5', landscape ? 'grid-cols-2' : 'grid-cols-1')}>
              <figure className="avoid-break">
                <HydrographChart hydrograph={hydrograph} />
                <figcaption className="text-[10.5px] text-slate-500 mt-1">Figure — Hydrogramme synthétique (gamma, m = {HYDROGRAPH_SHAPE_M}) à l’exutoire : pointe à {fmt(hydrograph.timeToPeakH, 1)} h, débit de base {fmt(hydrograph.base, 1)} m³/s inclus.</figcaption>
              </figure>
              <Table
                head={[imp ? 'Enjeu' : 'Enjeu fictif', 'Altitude', 'Exposition estimée']}
                align={['l', 'r', 'l']}
                rows={terrain.pois.map((p) => {
                  const hit = flood.floodedPois.includes(p.id);
                  return [
                    p.name,
                    `${fmt(terrain.elev[p.cell])} m`,
                    <span className={cx('font-semibold', hit ? 'text-rose-600' : 'text-emerald-700')}>{hit ? 'Potentiellement inondé' : 'Hors emprise estimée'}</span>,
                  ];
                })}
              />
            </div>
            <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
              Méthode rationnelle (Q = C·i·A·ARF/3,6) avec pluie de Montana illustrative sur tc = {fmt(peak.tc, 1)} h, abattement spatial ARF ={' '}
              {fmt(peak.arf, 2)}. La méthode rationnelle est ici appliquée bien au-delà de son domaine usuel (petits bassins) : ordre de grandeur
              uniquement. L’emprise est une estimation de zones potentiellement inondables (HAND + hauteur normale de Manning-Strickler, n ={' '}
              {def.manningN}), pas une simulation hydraulique ; elle ne se substitue à aucune étude réglementaire.
            </p>
          </Section>
        )}

        {config.includeStations && !imp && (
          <Section n={++n} title="Stations (fictives) et télémétrie simulée">
            <Table
              head={['Station', 'Type', 'Position', 'Débit (m³/s)', 'Hauteur (m)', 'Statut']}
              align={['l', 'l', 'l', 'r', 'r', 'l']}
              rows={def.stations.map((st) => {
                const live = telemetry.find((t) => t.id === st.id);
                return [
                  <span>
                    <span className="font-medium">{st.name}</span> <span className="text-slate-400 font-mono text-[10px]">{st.id}</span>
                  </span>,
                  st.type,
                  ROLE_LABEL[st.role],
                  live ? fmt(live.discharge, 1) : '—',
                  live ? fmt(live.gaugeHeight, 2) : '—',
                  live ? (
                    <span className="font-semibold" style={{ color: live.status === 'normal' ? '#0891b2' : STATUS_COLORS[live.status] }}>
                      {STATUS_LABEL[live.status]}
                    </span>
                  ) : (
                    '—'
                  ),
                ];
              })}
            />
            <p className="text-[11px] text-slate-500 mt-2">
              Valeurs SIMULÉES (aucune mesure) à l’ouverture du rapport ({new Date().toLocaleString('fr-FR')}) : cycle journalier fictif autour d’un
              débit de référence proportionnel à la surface drainée.
            </p>
          </Section>
        )}

        <Section n={++n} title="Données d’entrée, paramètres et limites" className="print-break" demoId="rapport-limites">
          <Table
            head={['Jeu de données', 'Statut', 'Source', 'Résolution / unité']}
            rows={catalog.map((d) => [
              d.label,
              <span className="font-semibold">{DATA_STATUS_LABEL[d.status]}</span>,
              d.source,
              [d.resolution, d.unit].filter((v) => v !== '—').join(' · ') || '—',
            ])}
          />
          <div className={cx('grid gap-4 mt-4', landscape ? 'grid-cols-2' : 'grid-cols-1')}>
            <Table
              head={['Paramètre de calcul', 'Valeur']}
              align={['l', 'r']}
              rows={[
                ['Seuil de genèse du réseau', `${fmt(report.streamThresholdKm2, 1)} km²`],
                ['Période de retour', `${report.floodReturnPeriod} ans`],
                ['Montana a (T = 100 ans) ; b', `${def.montanaA100} mm/h ; ${def.montanaB}`],
                ['Rapport de pluie de la période de retour', RETURN_PERIOD_NOTE],
                [imp ? 'Coefficient de ruissellement C (hypothèse)' : 'Coefficient de ruissellement composite C', fmt(s.compositeC, 2)],
                ['Débit de base', `${fmt(def.baseflowM3s, 1)} m³/s`],
                ['Manning n ; largeur du lit à l’exutoire', `${fmt(def.manningN, 3)} ; ${fmt(def.channelWidthM)} m`],
                ['Maille du MNT', demResolutionLabel(terrain)],
              ]}
            />
            <ul className="text-[11px] text-slate-600 leading-relaxed list-disc pl-4 flex flex-col gap-1">
              {imp ? (
                <li>
                  Relief du MNT importé ({crsLabel(def)}), agrégé à la maille d’analyse ; dépressions comblées pour l’écoulement. Un MNT de surface
                  (bâti, végétation) ou un MNT ancien peut fausser les directions d’écoulement.
                </li>
              ) : (
                <li>Superficie et altitudes extrêmes sont des paramètres imposés ; la taille de maille en est déduite.</li>
              )}
              <li>Directions D8 : un seul exutoire par cellule, dispersion non représentée ; tracés dépendants de la maille.</li>
              {imp ? (
                <li>Pente moyenne dépendante de la maille d’analyse (lissage du relief par agrégation des pixels).</li>
              ) : (
                <li>Pente moyenne sous-estimée par la maille kilométrique (lissage du relief).</li>
              )}
              <li>Temps de concentration de Giandotti : formule empirique calée sur des bassins italiens de 170 à 70 000 km².</li>
              <li>Méthode rationnelle hors domaine (bassin ≫ 10 km²) ; hydrogramme gamma à volume conservé (tp = tc / {fmt(gammaShapeIntegral(HYDROGRAPH_SHAPE_M), 2)}).</li>
              <li>Emprise HAND : régime permanent uniforme, sans laminage, ouvrages ni débordements entre tronçons.</li>
              {imp ? (
                <li>Aucune comparaison avec des observations n’est faite dans ce rapport : débits et emprises ne sont pas validés.</li>
              ) : (
                <li>Aucune comparaison avec des observations n’est possible : les bassins ne sont pas réels.</li>
              )}
            </ul>
          </div>
        </Section>

        <footer className="mt-10 print:mt-3 pt-3 border-t border-slate-200 flex justify-between text-[10px] text-slate-400 break-inside-avoid">
          <span>HydroSphere — {imp ? 'MNT importé' : 'bassin de démonstration'} · moteur v{report.engineVersion ?? '< 4.0'} (actuel v{ENGINE_VERSION})</span>
          <span className="font-mono">
            {report.id} · {config.resolutionDpi} dpi · A4 {landscape ? 'paysage' : 'portrait'}
          </span>
        </footer>
      </div>
    </article>
  );
}

function ReliefSection({ n, terrain, inventory }: { n: number; terrain: TerrainModel; inventory: boolean }) {
  const s = terrain.stats;
  const yTicks = niceTicks(s.minElevationM, s.maxElevationM, 5);
  return (
    <Section n={n} title="Relief et hypsométrie">
      <div className="grid grid-cols-[1.2fr_1fr] gap-5 items-start">
        <figure className="avoid-break">
          <LineChart
            theme="light"
            height={210}
            series={[{ points: s.hypsometricCurve.map((p) => ({ x: p.aRel * 100, y: p.altM })), color: '#0369a1', fill: true, width: 2.2 }]}
            xDomain={[0, 100]}
            yDomain={[yTicks[0], yTicks[yTicks.length - 1]]}
            xTicks={[0, 20, 40, 60, 80, 100]}
            yTicks={yTicks}
            formatX={(v) => `${v} %`}
            formatY={(v) => fmt(v)}
            xLabel="Surface cumulée au-dessus de l’altitude"
          />
          <figcaption className="text-[10.5px] text-slate-500 mt-1">Figure — Courbe hypsométrique (intégrale HI = {fmt(s.hypsometricIntegral, 2)}).</figcaption>
        </figure>
        <div className="flex flex-col gap-2">
          <Table
            head={['Indicateur', 'Valeur']}
            align={['l', 'r']}
            rows={[
              ['Altitude minimale', `${fmt(s.minElevationM)} m`],
              ['Altitude médiane', `${fmt(s.medianElevationM)} m`],
              ['Altitude maximale', `${fmt(s.maxElevationM)} m`],
              ['Pente moyenne', `${fmt(s.meanSlopeDeg, 1)}° (${fmt(s.meanSlopePercent, 1)} %)`],
              ['Intégrale hypsométrique', fmt(s.hypsometricIntegral, 3)],
              ...(s.equivalentRectangle
                ? [['Rectangle équivalent', `${fmt(s.equivalentRectangle.lengthKm, 1)} × ${fmt(s.equivalentRectangle.widthKm, 1)} km`]]
                : []),
            ]}
          />
          <p className="text-[10.5px] text-slate-500 leading-snug">
            {s.hypsometricIntegral > 0.6
              ? 'Bassin jeune, en déséquilibre : forte capacité érosive.'
              : s.hypsometricIntegral > 0.35
                ? 'Bassin en équilibre (stade de maturité).'
                : 'Bassin vieilli, relief largement aplani (stade monadnock).'}
          </p>
        </div>
      </div>
      {inventory && (
        <div className="mt-4">
          <Table
            head={['Tranche d’altitude', 'Surface (km²)', 'Part']}
            align={['l', 'r', 'r']}
            rows={s.elevationHistogram.map((b) => [
              `${fmt(b.fromM)} – ${fmt(b.toM)} m`,
              fmt(b.areaKm2, 1),
              `${fmt((b.areaKm2 / s.areaKm2) * 100, 1)} %`,
            ])}
          />
        </div>
      )}
    </Section>
  );
}

function HydrographChart({ hydrograph }: { hydrograph: ReportData['hydrograph'] }) {
  const pts = Array.from({ length: hydrograph.durationH * 2 + 1 }, (_, i) => ({ x: i / 2, y: hydrograph.at(i / 2) }));
  const yTicks = niceTicks(0, hydrograph.peak * 1.08, 5);
  return (
    <LineChart
      theme="light"
      height={200}
      series={[{ points: pts, color: '#0284c7', fill: true, width: 2.2 }]}
      xDomain={[0, hydrograph.durationH]}
      yDomain={[0, yTicks[yTicks.length - 1]]}
      xTicks={niceTicks(0, hydrograph.durationH, 6)}
      yTicks={yTicks}
      formatX={(v) => `${fmt(v)} h`}
      xLabel="Temps (h)"
      yLabel="m³/s"
      marker={{ x: hydrograph.timeToPeakH, color: '#e11d48' }}
    />
  );
}
