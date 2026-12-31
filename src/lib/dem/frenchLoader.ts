/**
 * Chargement d'un bassin versant français réel du catalogue en réutilisant
 * intégralement la chaîne d'import de MNT existante (GeoTIFF → Worker →
 * analyzeDem → IndexedDB), avec exutoire calé sur la station Hub'Eau.
 */
import type { FrenchBasinEntry } from '../../data/frenchBasins';
import { importDemFile, inspectDemFile, type Progress } from './client';
import { createImportedBasin } from './importedBasins';

export async function loadFrenchBasinFromCatalog(entry: FrenchBasinEntry, onProgress?: Progress) {
  onProgress?.(`Téléchargement local de ${entry.name}`, 0.05);
  const res = await fetch(entry.file);
  if (!res.ok) throw new Error(`Extrait MNT introuvable (${entry.file}, HTTP ${res.status})`);
  const blob = await res.blob();
  const fileName = `${entry.slug}.tif`;
  const file = new File([blob], fileName, { type: 'image/tiff' });

  onProgress?.('Lecture des métadonnées GeoTIFF', 0.15);
  const inspected = await inspectDemFile(file);
  if (!inspected.meta) {
    throw new Error(`Métadonnées illisibles pour « ${entry.name} »`);
  }
  const meta = inspected.meta;
  const imported = await importDemFile(
    file,
    {},
    1,
    {
      id: entry.id,
      runoffC: entry.defaults.runoffC,
      outlet: entry.outletCell,
      snapRadiusCells: 0,
    },
    (stage, f) => onProgress?.(stage, 0.2 + f * 0.78),
  );

  const pixelLabel = `${(meta.pixelX * 3600).toFixed(2)}″ × ${(meta.pixelY * 3600).toFixed(2)}″ (≈ ${meta.pixelXm.toFixed(0)} × ${meta.pixelYm.toFixed(0)} m)`;

  return createImportedBasin(
    imported,
    {
      crsName: meta.crsName,
      epsg: meta.epsg,
      crsKind: meta.crsKind,
      width: meta.width,
      height: meta.height,
      pixelLabel,
      compression: meta.compression,
      dataType: meta.dataType,
      verticalUnit: meta.verticalUnit,
      noData: meta.noData,
    },
    {
      id: entry.id,
      code: entry.stationCode,
      region: `${entry.region} · ${entry.regime}`,
      description: entry.description,
      name: entry.name,
      fileName,
      fileBytes: file.size,
      declaredSource: `Copernicus DEM GLO-90 (${entry.tiles.join(', ')}) — exutoire Hub’Eau ${entry.stationCode}`,
      declaredLicence: 'Licence Copernicus DEM (ESA) / Licence Ouverte Etalab (Hub’Eau)',
      verticalScale: 1,
      params: entry.defaults,
      outlet: imported.terrain.outlet,
      outletMode: 'user',
      outletStation: {
        provider: 'hubeau',
        id: entry.stationCode,
        name: entry.name,
        areaKm2: entry.publishedAreaKm2,
        snap: 'surface',
      },
    },
  );
}
