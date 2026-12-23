# Guide — Simulation GR4J, comparaison aux observations, calage, sensibilité et scénarios

Ce guide décrit l'écran **Modèle pluie–débit (GR4J)**. On y simule le débit journalier d'un bassin à partir de la pluie
et de l'ETP, puis on compare la simulation au débit observé à l'exutoire.

> Les résultats sont **calculés**. Un bon indicateur sur une période ne valide pas le modèle pour un autre usage.
> HydroR ne convient ni à une étude réglementaire, ni à l'alerte de crue, ni à une décision de sécurité.

## 1. Fournir la pluie et l'ETP

HydroR ne télécharge **aucune donnée météorologique**. Cliquez sur **« Importer un CSV »** et fournissez :

- `date` : AAAA-MM-JJ, AAAAMMJJ ou JJ/MM/AAAA ;
- la **pluie de bassin** en mm/j (`pluie`, `p`, `precip`…). C'est une moyenne spatiale ; une pluie ponctuelle est une approximation ;
- **soit** l'ETP en mm/j (`etp`, `pet`…), **soit** la température moyenne en °C (`tmoy`, `t`…). Dans ce cas l'ETP est calculée par la
  formule d'Oudin, à la latitude du MNT ou à celle que vous saisissez.

```
# source : station X, réanalyse Y…
date;pluie;etp
2015-01-01;4,2;0,3
```

- Séparateurs acceptés : « ; » (avec virgule décimale), « , » ou tabulation.
- Les lignes « # » sont conservées comme provenance.
- Les **lacunes ne sont jamais comblées**. Une simulation refuse une période qui en contient. La mise en route est raccourcie si une lacune la précède.
- Le **forçage synthétique de démonstration** sert à découvrir l'écran. Il est étiqueté comme tel partout, et aucune comparaison réelle ne doit en être tirée.

## 2. Simuler

1. **Paramètres et période.**
   - X1 (mm), X2 (mm/j), X3 (mm), X4 (j). Par défaut, ce sont les médianes publiées (350 ; 0 ; 90 ; 1,7), qui ne représentent aucun bassin.
   - Une valeur hors des plages usuelles est signalée, sans être refusée.
2. **Mise en route.** 365 jours par défaut, avant la période. Elle rend l'état initial des réservoirs sans effet mesurable (ANALYSE_SENSIBILITE.md).
3. **« Lancer la simulation »** donne l'hydrogramme, la pointe journalière, le volume, la lame écoulée, le **bilan hydrique** (résidu affiché) et la durée du calcul.
4. Exportez au besoin en CSV ou JSON (paramètres, forçage, avertissements, provenance).

### Module neige CemaNeige (V6.4)

En montagne ou dans les régions où la neige compte, GR4J seul est **hors domaine** : il traite toute la précipitation comme de la pluie.
La carte **« Module neige CemaNeige »** ajoute, en amont de GR4J, le modèle de neige de Valéry et al. (2014), dans la version d'airGR.

- **Condition** : le forçage doit contenir une **température journalière** (colonne `tmoy`, `t`…). Sans elle, la carte indique que le module est indisponible.
- **Paramètres** :
  - CNX1 (de 0 à 1), inertie thermique du manteau ;
  - CNX2 (mm/°C/j), facteur degré-jour de fonte.
  - Les valeurs proposées (0,0425 et 4,96) sont le centre de la grille de départ du calage d'airGR. Elles ne représentent aucun bassin.
- **Bandes d'altitude** (1 à 10, 5 par défaut) : elles découpent la **courbe hypsométrique** du bassin délimité en surfaces égales.
  - Pour un MNT importé, ce sont les altitudes des cellules du bassin.
  - Pour un bassin de démonstration, c'est le relief synthétique.
  - Dans chaque bande, la pluie est corrigée de 0,041 % par mètre et la température suit un gradient journalier fixe (Valéry, 2010).
  - La part solide dépend de la seule température moyenne (USACE : tout en neige sous −1 °C, tout en pluie au-dessus de 3 °C).
- **Altitude des données** : altitude à laquelle la pluie et la température fournies sont représentatives. Vide, c'est l'**altitude médiane** du bassin.
  - C'est une **hypothèse** : une station de fond de vallée est bien plus basse que la médiane.
- **Résultats** :
  - le stock de neige moyen du bassin est tracé sous l'hydrogramme ;
  - le bilan inclut la variation du stock de neige ;
  - l'export CSV ajoute la neige tombée, la fonte et le stock.
- **Calage** : les six paramètres (X1 à X4, CNX1, CNX2) sont calés ensemble. Comptez de 1,5 à 2 fois plus de temps qu'avec GR4J seul.
- **Sensibilité** : CNX1 et CNX2 varient de ± 20 % (CNX1 plafonné à 1), et la température de ± 1 °C pour le seul module neige, l'ETP restant celle du forçage.
- **Scénarios** : un scénario enregistre aussi la configuration de neige.

**Limites.**
- Pas d'hystérésis du manteau (variante à 4 paramètres d'airGR non implémentée).
- Pas de glacier.
- Manteau vide au début de la mise en route : commencez la période hors de l'hiver, ou gardez au moins un an de mise en route.
- Recoupement avec airGR et validation sur 644 bassins : `reports/v6/CEMANEIGE.md`.

## 3. Comparer au débit observé

La carte **« Comparaison »** suppose :

- un MNT importé, et non le bassin de démonstration ;
- une station placée à l'exutoire (voir STATIONS.md) ;
- sa chronique téléchargée.

Sinon, la carte indique ce qui manque.

- **Surface de conversion.** Choisissez la surface délimitée sur le MNT ou la surface publiée. Si le MNT tronque le bassin, la surface publiée est plus sûre.
- **Appariement.** Les jours sont appariés par date. Les jours sans observation sont exclus et comptés ; rien n'est interpolé. La couverture est affichée.
- **Indicateurs** : NSE, KGE (avec r, α, β), RMSE, MAE, biais, PBIAS. Chaque indicateur a une aide dépliable (définition, lecture, précaution).
  - **PBIAS > 0 = surestimation** : c'est la convention inverse de Moriasi et al. (2007).
  - La **référence « régime moyen »** est le NSE obtenu en prédisant, chaque jour, la moyenne observée du même jour calendaire. Un NSE qui ne la dépasse pas n'apporte rien au-delà de la saisonnalité.
- **Indicateurs non calculés** (motif affiché) : moins de 365 jours appariés, couverture inférieure à 70 %, débit observé constant ou de moyenne nulle.
- La carte affiche aussi l'hydrogramme superposé, le régime mensuel, les volumes et les maximums annuels (écart et décalage en jours).
- Exportez en CSV ou JSON : l'observation porte le statut `reelle`, la simulation le statut `calculee`.

## 4. Caler et contrôler

**« Caler sur la 1re moitié, contrôler sur la 2de »** :

- ajuste X1 à X4 sur la première moitié de la période, selon le KGE ou le NSE ;
- évalue ensuite le jeu obtenu sur la seconde moitié, qu'il n'a pas vue. C'est le test en deux périodes de Klemeš (1986).

**Seul le score de contrôle** renseigne sur la capacité à simuler des débits non vus.

- Un paramètre en butée des bornes est signalé : il compense probablement un défaut des données ou de structure.
- **« Appliquer ces paramètres »** les reporte dans la configuration. Relancez ensuite la simulation.
- **« Enregistrer comme scénario »** les conserve sous un nom.
- Durée mesurée : environ 0,8 s pour 11 ans de calage. Le calcul bloque l'interface pendant ce temps, et environ 5 s pour 50 ans (AUDIT_PERFORMANCES.md).

### Méthode de calage : locale ou globale (V6.5)

Le sélecteur **« Locale / Globale (SCE-UA) »**, à côté du choix KGE / NSE, choisit l'algorithme. Changer de méthode efface le calage affiché.

- **Locale** (défaut) : criblage d'une grille de 81 jeux, puis Hooke et Jeeves, puis Nelder et Mead. Déterministe.
- **Globale (SCE-UA)** : *Shuffled Complex Evolution* (Duan et al., 1992, 1994). Une population de jeux tirés dans **tout** le domaine des bornes évolue
  par complexes, remélangés à chaque boucle. La graine du tirage est fixée (1) : le même calage donne toujours le même résultat.
  - Plus coûteuse : environ 2 000 simulations pour GR4J seul (4 complexes), davantage avec le module neige (6 complexes). L'interface reste figée pendant le calcul.
  - Elle réduit le risque de s'arrêter sur un optimum local, sans le supprimer. Elle ne mesure pas l'incertitude des paramètres.

Sous le résultat, la ligne de méthode indique, pour SCE-UA, la graine, le nombre de complexes, le nombre de brassages et le motif d'arrêt :

- **meilleur score stabilisé** : moins de 0,001 % de progrès en 10 brassages ;
- **population resserrée** : tous les jeux de la population sont presque identiques ;
- **plafond d'évaluations** : 10 000 simulations (20 000 avec la neige) atteintes avant convergence. Un avertissement est alors affiché.

### Équifinalité

Le bloc **« Équifinalité »** compte les jeux évalués pendant le calage dont le score est à moins de **0,01** du meilleur, et donne l'étendue de chaque
paramètre parmi eux. Une étendue large signifie que des paramètres très différents simulent presque aussi bien la période de calage : la valeur calée
de ce paramètre est peu contrainte par les données.

Ces étendues **ne sont pas des intervalles d'incertitude** : elles ne portent que sur les jeux que l'algorithme a évalués, concentrés autour de
l'optimum (SCE-UA) ou le long de son chemin (méthode locale). Aucune probabilité ne leur est associée. Le nom du scénario enregistré après un calage
reprend la méthode dans sa note.

## 5. Sensibilité

La carte **« Sensibilité locale »** fait varier un facteur à la fois :

- X1, X3 et X4 de ± 20 % ;
- X2 de ± 1 mm/j ;
- les réservoirs initiaux à 10 % ou à 90 % ;
- la pluie et l'ETP de ± 10 % ;
- avec le module neige : CNX1 et CNX2 de ± 20 %, et la température de ± 1 °C (module neige seul).

Elle affiche l'effet de chaque variation sur la pointe, le volume et, si une observation existe, sur le KGE.
C'est une analyse de **sensibilité**, pas d'**incertitude** : aucune probabilité n'est associée aux variations, et ni les interactions entre facteurs ni l'incertitude de structure ne sont représentées.

## 6. Scénarios

La carte **« Scénarios »** :

- **Enregistre** la configuration courante sous un nom : paramètres, période, mise en route, état initial, surface, et module neige s'il est actif.
  Des **facteurs pluie / ETP** (de 0,5 à 1,5) peuvent s'y ajouter. Ce sont des **hypothèses** (« et si… »), ni des projections climatiques, ni des probabilités.
- **Duplique, recharge ou supprime** un scénario. Recharger reporte la configuration, mais pas les facteurs, qui ne s'appliquent qu'en comparaison.
- **Compare** jusqu'à 4 scénarios cochés : hydrogrammes, pointes, volumes, écarts au premier scénario, et KGE / NSE si une observation existe.
  - Si les périodes diffèrent, les pointes et les volumes ne sont pas comparables.
- **Exporte** en CSV (un débit par scénario) ou en JSON (définitions, statut des entrées : `donnees` ou `hypothese`).

Un scénario n'est recalculé **que sur le forçage avec lequel il a été créé** (empreinte des dates et des valeurs).
Avec un autre forçage, il est déclaré non recalculable, et le motif est affiché.

## Pour aller plus loin

- `reports/v5/VALIDATION_MODELES.md` : choix de GR4J, équations, vérifications, ce qui n'est pas vérifié.
- `reports/v5/COMPARAISON_OBSERVATIONS.md` : indicateurs et résultats sur 5 bassins réels.
- `reports/v6/CEMANEIGE.md` : module neige, recoupement avec airGR et validation sur l'échantillon CAMELS.
- `reports/v5/ANALYSE_SENSIBILITE.md` : méthode et résultats.
- `reports/v5/LIMITES_SCIENTIFIQUES.md` : synthèse des limites.
