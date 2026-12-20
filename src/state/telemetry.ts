/**
 * Télémétrie SIMULÉE des stations fictives : historique de 24 h au pas de
 * 15 min puis lectures périodiques. Les valeurs sont une fonction déterministe
 * de (bassin, station, horodatage) : un rechargement redonne la même série.
 */
import { BasinDefinition, StationLive, StationReading, StationStatus } from '../types';
import { TerrainModel } from '../lib/hydro';
import { mulberry32 } from '../lib/noise';

export const STEP_MS = 15 * 60 * 1000;
export const HISTORY_POINTS = 96; // 24 h

export const ratingStage = (q: number, base: number) => 0.32 * Math.pow(q, 0.42) + (base > 20 ? 0.4 : 0.15);

export function stationBaseDischarge(def: BasinDefinition, accRatio: number) {
  return Math.max(0.4, def.baseflowM3s * Math.pow(accRatio, 0.9));
}

/** Graine déterministe d'une mesure : même station + même horodatage ⇒ même valeur. */
const readingRand = (def: BasinDefinition, k: number, t: number) => mulberry32((def.seed * 100 + k) * 1_000_003 + Math.floor(t / 1000))();

/**
 * Débit simulé (m³/s) à l'instant t : débit de référence modulé par un cycle
 * journalier de fonte nivale (maximum en fin d'après-midi, déphasé vers
 * l'aval) et un bruit de ±2 %. Pas de saisonnalité ni de réponse à la pluie :
 * série de DÉMONSTRATION, sans lien avec une observation.
 */
export function simulatedDischarge(def: BasinDefinition, role: string, base: number, t: number, k: number) {
  const hour = new Date(t).getHours() + new Date(t).getMinutes() / 60;
  const melt = role === 'headwater' ? 0.32 : role === 'tributary' ? 0.16 : 0.08;
  const lag = role === 'outlet' ? 5 : role === 'tributary' ? 3 : 1;
  const diurnal = Math.sin(((hour - 11 - lag) / 24) * Math.PI * 2);
  return base * (1 + melt * diurnal + (readingRand(def, k, t) - 0.5) * 0.04);
}

export function statusFor(q: number, base: number, role: string): StationStatus {
  if (q > base * 2.2) return 'alerte';
  if (q > base * 1.25 || (role === 'headwater' && q > base * 1.22)) return 'vigilance';
  return 'normal';
}

export function initialTelemetry(def: BasinDefinition, terrain: TerrainModel, now = Date.now()): StationLive[] {
  return def.stations.map((st, k) => {
    const placement = terrain.stations.find((p) => p.role === st.role);
    const base = stationBaseDischarge(def, placement?.accRatio ?? 0.1);
    const start = Math.floor(now / STEP_MS) * STEP_MS - (HISTORY_POINTS - 1) * STEP_MS;
    const history: StationReading[] = [];
    for (let p = 0; p < HISTORY_POINTS; p++) {
      const t = start + p * STEP_MS;
      const q = simulatedDischarge(def, st.role, base, t, k);
      history.push({ t, discharge: q, gaugeHeight: ratingStage(q, base) });
    }
    return liveFromHistory(def, st.id, st.role, base, history, history[history.length - 1], terrain, k);
  });
}

function liveFromHistory(
  def: BasinDefinition,
  id: string,
  role: string,
  base: number,
  history: StationReading[],
  last: StationReading,
  terrain: TerrainModel,
  k: number,
): StationLive {
  const placement = terrain.stations.find((p) => p.role === role);
  const elev = placement ? terrain.elev[placement.cell] : def.minElevationM;
  const hour = new Date(last.t).getHours();
  const width = Math.max(3, def.channelWidthM * Math.sqrt(placement?.accRatio ?? 0.1));
  const temperature = 14 - (elev - 400) * 0.0055 + 3 * Math.sin(((hour - 9) / 24) * Math.PI * 2) + k * 0.1;
  return {
    id,
    discharge: last.discharge,
    gaugeHeight: last.gaugeHeight,
    velocity: last.discharge / (width * Math.max(0.2, last.gaugeHeight)),
    temperature,
    swe: role === 'headwater' ? Math.round(180 + (elev - def.minElevationM) * 0.22) : undefined,
    status: statusFor(last.discharge, base, role),
    history,
  };
}

export function advanceTelemetry(def: BasinDefinition, terrain: TerrainModel, current: StationLive[], now = Date.now()) {
  return current.map((live, k) => {
    const st = def.stations.find((s) => s.id === live.id)!;
    const placement = terrain.stations.find((p) => p.role === st.role);
    const base = stationBaseDischarge(def, placement?.accRatio ?? 0.1);
    const q = simulatedDischarge(def, st.role, base, now, k);
    const reading = { t: now, discharge: q, gaugeHeight: ratingStage(q, base) };
    // Rattrapage : chaque pas de 15 min écoulé (onglet en veille, par ex.) est
    // calculé à son propre horodatage, l'historique reste continu et à jour.
    let history = live.history;
    const lastT = history[history.length - 1].t;
    if (now - lastT >= STEP_MS) {
      const added: StationReading[] = [];
      const firstT = Math.max(lastT + STEP_MS, Math.floor(now / STEP_MS) * STEP_MS - (HISTORY_POINTS - 1) * STEP_MS);
      for (let t = firstT; t <= now; t += STEP_MS) {
        const qt = simulatedDischarge(def, st.role, base, t, k);
        added.push({ t, discharge: qt, gaugeHeight: ratingStage(qt, base) });
      }
      history = [...history, ...added].slice(-HISTORY_POINTS);
    }
    return liveFromHistory(def, st.id, st.role, base, history, reading, terrain, k);
  });
}
