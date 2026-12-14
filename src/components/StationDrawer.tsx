import React from 'react';
import { Activity, Droplets, Gauge, MapPin, Mountain, Snowflake, Thermometer, Waves } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { stationBaseDischarge } from '../state/telemetry';
import { formatLatLon, gridToLonLat } from '../lib/render';
import { STATUS_COLORS } from './map/MapSvg';
import { Badge, CloseButton, Drawer, fmt, Stat } from './ui/ui';
import { LineChart, niceTicks } from './ui/charts';

const TYPE_LABEL = { limnigraph: 'Limnigraphe', runoff: 'Station de jaugeage', snotel: 'Station nivo-météo SNOTEL' };
const STATUS_LABEL = { normal: 'Nominal', vigilance: 'Vigilance', alerte: 'Alerte' };
const STATUS_TONE = { normal: 'teal', vigilance: 'amber', alerte: 'rose' } as const;

export function StationDrawer() {
  const { selectedStationId, setSelectedStationId, def, terrain, telemetry } = useAppState();
  const st = def.stations.find((s) => s.id === selectedStationId);
  const live = telemetry.find((t) => t.id === selectedStationId);
  const placement = st ? terrain.stations.find((p) => p.role === st.role) : undefined;
  const open = !!(st && live && placement);

  return (
    <Drawer open={open} onClose={() => setSelectedStationId(null)}>
      {open && st && live && placement && (
        <>
          <div className="p-5 pb-4 border-b border-white/[0.07] flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl flex items-center justify-center ring-1 ring-inset ring-white/10" style={{ background: `${STATUS_COLORS[live.status]}22`, color: STATUS_COLORS[live.status] }}>
              {st.type === 'snotel' ? <Snowflake className="w-5 h-5" /> : <Gauge className="w-5 h-5" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge tone={STATUS_TONE[live.status]} dot>
                  {STATUS_LABEL[live.status]}
                </Badge>
                <span className="text-[11px] text-ink-400">{TYPE_LABEL[st.type]}</span>
              </div>
              <h2 className="font-display text-lg font-semibold text-ink-50 mt-1 leading-tight">{st.name}</h2>
              <div className="text-[11px] font-mono text-ink-400 mt-0.5">{st.id}</div>
            </div>
            <CloseButton onClick={() => setSelectedStationId(null)} />
          </div>
          <StationBody />
        </>
      )}
    </Drawer>
  );

  function StationBody() {
    if (!st || !live || !placement) return null;
    const base = stationBaseDischarge(def, placement.accRatio);
    const hist = live.history;
    const values = hist.map((h) => h.discharge);
    const yMin = Math.min(...values, base) * 0.92;
    const yMax = Math.max(...values, base * 1.25) * 1.05;
    const t0 = hist[0].t;
    const pts = hist.map((h) => ({ x: (h.t - t0) / 3600000, y: h.discharge }));
    const xMax = pts[pts.length - 1].x;
    const yTicks = niceTicks(yMin, yMax, 4);
    const ll = gridToLonLat(terrain, def.centerLat, def.centerLon, placement.x + 0.5, placement.y + 0.5);
    const trend = values[values.length - 1] - values[values.length - 5];
    return (
      <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4 [&>*]:shrink-0">
        <div className="grid grid-cols-2 gap-2.5">
          <Stat label="Débit instantané" value={fmt(live.discharge, live.discharge < 10 ? 2 : 1)} unit="m³/s" icon={<Droplets className="w-4 h-4" />} hint={`${trend >= 0 ? '↗' : '↘'} ${fmt(Math.abs(trend), 2)} m³/s sur 1 h`} />
          <Stat label="Hauteur d’eau" value={fmt(live.gaugeHeight, 2)} unit="m" accent="sky" icon={<Waves className="w-4 h-4" />} hint="Courbe de tarage H = f(Q)" />
          <Stat label="Vitesse moyenne" value={fmt(live.velocity, 2)} unit="m/s" accent="teal" icon={<Activity className="w-4 h-4" />} />
          {live.swe !== undefined ? (
            <Stat label="Équivalent en eau du manteau" value={fmt(live.swe)} unit="mm" accent="violet" icon={<Snowflake className="w-4 h-4" />} />
          ) : (
            <Stat label="Température de l’eau" value={fmt(live.temperature, 1)} unit="°C" accent="amber" icon={<Thermometer className="w-4 h-4" />} />
          )}
        </div>

        <div className="surface rounded-2xl p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="font-display text-sm font-semibold text-ink-50">Hydrogramme — 24 dernières heures</div>
              <div className="text-[11px] text-ink-400">Pas de 15 min · mise à jour toutes les 5 s</div>
            </div>
            <Badge tone="cyan">{hist.length} mesures</Badge>
          </div>
          <LineChart
            height={220}
            series={[{ points: pts, color: STATUS_COLORS[live.status], fill: true }]}
            xDomain={[0, xMax]}
            yDomain={[yTicks[0] ?? yMin, yTicks[yTicks.length - 1] ?? yMax]}
            xTicks={[0, 6, 12, 18, 24].filter((v) => v <= xMax)}
            yTicks={yTicks}
            formatX={(v) => `${v - Math.round(xMax)}h`}
            formatY={(v) => fmt(v, v < 10 ? 1 : 0)}
            marker={{ y: base * 1.25, color: '#fbbf24' }}
            tooltip={(x) => {
              const i = Math.min(hist.length - 1, Math.max(0, Math.round((x / xMax) * (hist.length - 1))));
              const h = hist[i];
              return (
                <>
                  <div className="text-ink-400 text-[10px]">{new Date(h.t).toLocaleString('fr-FR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}</div>
                  <div className="font-mono text-ink-50">{fmt(h.discharge, 2)} m³/s</div>
                  <div className="font-mono text-ink-300">{fmt(h.gaugeHeight, 2)} m</div>
                </>
              );
            }}
          />
          <div className="flex items-center gap-2 text-[11px] text-ink-400 mt-1">
            <span className="w-4 border-t-2 border-dashed border-amber-300" /> Seuil de vigilance ({fmt(base * 1.25, 1)} m³/s)
          </div>
        </div>

        <div className="surface rounded-2xl p-4 grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
          <div className="col-span-2 flex items-center gap-2 text-ink-100 font-medium mb-1">
            <MapPin className="w-4 h-4 text-cyan-300" /> Implantation
          </div>
          <span className="text-ink-400">Coordonnées</span>
          <span className="text-ink-100 font-mono text-right text-[11px]">{formatLatLon(...ll)}</span>
          <span className="text-ink-400">Altitude</span>
          <span className="text-ink-100 font-mono text-right">{fmt(terrain.elev[placement.cell])} m</span>
          <span className="text-ink-400">Surface drainée</span>
          <span className="text-ink-100 font-mono text-right">{fmt(terrain.acc[placement.cell] * terrain.cellAreaKm2, 1)} km²</span>
          <span className="text-ink-400">Part du bassin</span>
          <span className="text-ink-100 font-mono text-right">{fmt(placement.accRatio * 100, 1)} %</span>
          <span className="text-ink-400">Débit de référence</span>
          <span className="text-ink-100 font-mono text-right">{fmt(base, 2)} m³/s</span>
          <span className="text-ink-400 flex items-center gap-1">
            <Mountain className="w-3.5 h-3.5" /> Rôle
          </span>
          <span className="text-ink-100 text-right">{{ outlet: 'Exutoire', tributary: 'Affluent', headwater: 'Tête de bassin' }[st.role]}</span>
        </div>
        <p className="text-[11px] text-ink-500 leading-relaxed">
          Télémétrie simulée (démonstration) : régime d’étiage modulé par le cycle journalier de fonte nivale, débit de référence proportionnel à la
          surface drainée calculée par le modèle D8.
        </p>
      </div>
    );
  }
}
