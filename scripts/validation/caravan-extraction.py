"""
Forçages de bassin pour l'échantillon élargi (V6.2) : extraction des séries
journalières ERA5-Land moyennées par bassin publiées par Caravan-MultiMet
(Kratzert et al., Caravan, 2023 ; extension MultiMet v1.1, publication du
2024-11-18), pour les 671 bassins CAMELS (Addor et al., 2017 ; identifiant
= numéro de station USGS).

Hors de l'application : HydroR n'en dépend pas. Le script lit directement les
tableaux Zarr publics (bucket Google Cloud Storage `caravan-multimet`,
compression Blosc/LZ4) avec numpy et numcodecs, puis écrit un CSV par
bassin lisible par le lecteur de l'application (parseForcingCsv) :

    date;pluie;temperature
    1999-01-01;0.12;-3.41

- pluie : ERA5-Land total_precipitation, mm/j, moyenne sur le bassin ;
- temperature : ERA5-Land temperature_2m, °C, moyenne journalière sur le
  bassin ; HydroR en déduit l'ETP d'Oudin (2005) à la latitude de la station ;
- indices climatiques (JSON) sur 1999–2023, calculés ici : pluie et ETP
  FAO Penman-Monteith (Caravan) moyennes, aridité ETP/P, fraction de la pluie
  tombée les jours de température moyenne < 0 °C, équivalent en eau de la
  neige (SWE) moyen et maximal.

Licence indiquée dans les métadonnées du jeu : licence des produits
Copernicus (ERA5-Land, C3S), attribution requise. Les CSV ne sont pas
versionnés dans le dépôt.

    python3 -I scripts/validation/caravan-extraction.py <dossier de sortie>
(nécessite numpy et numcodecs, par exemple dans un environnement virtuel)
"""
import json
import os
import sys
import urllib.request

import numcodecs
import numpy as np

BASE = 'https://storage.googleapis.com/caravan-multimet/v1.1/ERA5_LAND/timeseries.zarr/'
START, END = '1999-01-01', '2023-12-31'
VARS = {
    'p': 'era5land_total_precipitation',
    't': 'era5land_temperature_2m',
    'pet': 'era5land_potential_evaporation_FAO_PENMAN_MONTEITH',
    'swe': 'era5land_snow_depth_water_equivalent',
}
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
blosc = numcodecs.Blosc()


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=300) as r:
        return r.read()


meta = json.loads(get('.zmetadata'))['metadata']
nb = meta['basin/.zarray']['shape'][0]
cb = meta['basin/.zarray']['chunks'][0]
ids = []
for c in range((nb + cb - 1) // cb):
    ids += list(np.frombuffer(blosc.decode(get(f'basin/{c}')), dtype='<U22'))
ids = ids[:nb]
days = np.frombuffer(blosc.decode(get('date/0')), dtype='<i8')
dates = np.datetime64('1950-01-01') + days.astype('timedelta64[D]')
i0 = int(np.where(dates == np.datetime64(START))[0][0])
i1 = int(np.where(dates == np.datetime64(END))[0][0])
dstr = [str(d) for d in dates[i0:i1 + 1]]
camels = [i for i, b in enumerate(ids) if b.startswith('camels_')]
nd = meta[VARS['p'] + '/.zarray']['shape'][1]
rows = meta[VARS['p'] + '/.zarray']['chunks'][0]
info = {}
for chunk in sorted({i // rows for i in camels}):
    data = {}
    for k, v in VARS.items():
        a = np.frombuffer(blosc.decode(get(f'{v}/{chunk}.0')), dtype='<f4')
        data[k] = a.reshape(-1, nd)[:, i0:i1 + 1]
    for i in camels:
        if i // rows != chunk:
            continue
        r = i - chunk * rows
        sid = ids[i].split('_', 1)[1]
        p, t, pet, swe = (data[k][r].astype(float) for k in ('p', 't', 'pet', 'swe'))
        ok = np.isfinite(p) & np.isfinite(t)
        with open(os.path.join(out, f'forcage_{sid}.csv'), 'w') as f:
            f.write('# Pluie et température : ERA5-Land (Copernicus C3S, Muñoz Sabater 2019), moyennes sur le bassin '
                    f'publiées par Caravan-MultiMet v1.1, bassin {ids[i]}\n')
            f.write('# Extraction : scripts/validation/caravan-extraction.py ; ETP calculée par HydroR (Oudin, 2005)\n')
            f.write('date;pluie;temperature\n')
            for d, pv, tv in zip(dstr, p, t):
                f.write(f'{d};{"" if not np.isfinite(pv) else f"{max(pv, 0):.2f}"};{"" if not np.isfinite(tv) else f"{tv:.2f}"}\n')
        pm, petm = float(np.nanmean(p)), float(np.nanmean(pet))
        info[sid] = {
            'caravanId': ids[i],
            'days': len(dstr),
            'missing': int((~ok).sum()),
            'pMean': round(pm, 3),
            'petPmMean': round(petm, 3),
            'aridityPm': round(petm / pm, 3) if pm > 0 else None,
            'snowFraction': round(float(np.nansum(np.where(t < 0, p, 0)) / np.nansum(p)), 3),
            'sweMean': round(float(np.nanmean(swe)), 1),
            'sweMax': round(float(np.nanmax(swe)), 1),
            'tMean': round(float(np.nanmean(t)), 2),
        }
    print(f'bloc {chunk} : {len(info)} bassins', flush=True)
with open(os.path.join(out, 'climat.json'), 'w') as f:
    json.dump(info, f, indent=1)
print(f'{len(info)} bassins, {START} → {END}')
