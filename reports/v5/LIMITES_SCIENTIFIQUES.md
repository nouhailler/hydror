# HydroR V5 — Limites scientifiques et opérationnelles

Ce document rassemble les limites de chaque méthode de la V5. Le détail figure dans les rapports cités.
Aucune limite connue n'est omise volontairement.

> **Usage.** HydroR **ne convient pas** aux études réglementaires (PPRi, dossiers loi sur l'eau, dimensionnement d'ouvrages),
> à l'alerte ou à la prévision des crues, ni à aucune décision de sécurité. Aucune validation indépendante n'a été menée.
> Ce que la V5 démontre est indiqué au § 7.

## 1. Données de terrain (MNT importé)

| Limite | Conséquence | Source |
|---|---|---|
| Copernicus GLO-30 est un DSM (végétation, bâti) | Altitudes relevées, écoulements barrés par des ponts ou des digues | IMPORT_MNT § 7 |
| Pas de mosaïque | Bassin tronqué s'il déborde de la tuile ; la troncature est signalée, pas corrigée | IMPORT_MNT § 7 |
| Plafond de 1 048 576 cellules, avec agrégation | Petits bassins moins précis sur un MNT de grande emprise | IMPORT_MNT § 7 |
| Maille constante en CRS géographique ou Web Mercator | Erreur d'échelle sur une grande emprise en latitude (0,86 % sur une tuile de 1°) | IMPORT_MNT § 7 |
| D8 et comblement des dépressions | Réseaux rectilignes ; dépressions réelles (karst, lacs) effacées | IMPORT_MNT § 7 |
| Changement de datum ignoré (RGF93, ETRS89 et NAD83 confondus avec WGS 84) | Écart métrique, négligeable devant la maille | SOURCES § 7 |
| Surfaces délimitées : −3,6 % à +4,5 % sur 6 bassins ardéchois | Contrôle géométrique, pas une validation du moteur | IMPORT_MNT § 5 |

## 2. Données hydrométriques

| Limite | Conséquence | Source |
|---|---|---|
| Débits **moyens journaliers** seulement | Aucune pointe instantanée, aucune hauteur, aucun temps réel | SOURCES § 7 |
| Deux producteurs (France, États-Unis) | Ailleurs, aucune observation | SOURCES § 7 |
| Statut de validation figé au téléchargement | Une valeur provisoire peut changer | STATIONS (guide) |
| Unité de `drainage_area` USGS supposée en mi² | Corroborée, pas démontrée | SOURCES § 7 |
| Jour du producteur (fuseau USGS non précisé) | Décalage possible d'un jour entre producteurs | SOURCES § 7 |
| Recalage de l'exutoire par la surface publiée | L'écart de surface n'est plus une vérification indépendante | SOURCES § 5.5 |
| API sans clé, sans garantie de disponibilité | 429, arrêts ou changements de schéma possibles | SOURCES § 7 |

## 3. Pluie et ETP

- **HydroR ne fournit aucune pluie.** La qualité de toute simulation GR4J dépend du CSV fourni par l'utilisateur.
- Une **pluie ponctuelle** (pluviomètre) utilisée comme pluie de bassin est une approximation. C'est le cas de la validation de l'étape E : stations d'aéroport situées à 6–19 km des stations hydrométriques.
- L'**ETP d'Oudin** dépend seulement de la température et du rayonnement extraterrestre. Elle convient aux modèles GR, mais ce n'est pas une évapotranspiration mesurée.
- La validation de l'étape E a utilisé un **régime interannuel d'ETP** : la variabilité d'une année à l'autre y est perdue.

## 4. Méthodes de calcul

### Méthode rationnelle (V4, conservée)

- Domaine usuel : petits bassins urbains ou ruraux de moins de 10 km² environ. Un avertissement s'affiche au-delà.
- Coefficient C, Montana et Manning d'un bassin importé : **hypothèses** de l'utilisateur.
- Zones potentiellement inondables par HAND et Manning, en régime permanent : ce n'est pas une simulation hydraulique. Elles sont surestimées en plaine (VALIDATION_SCIENTIFIQUE V4).

### GR4J (V5.3)

- Modèle **global**, sans variabilité spatiale, au **pas journalier** : la pointe simulée est inférieure à la pointe instantanée des crues rapides.
- **Pas de neige** : CemaNeige serait nécessaire en montagne. Le bassin de démonstration « montagne nivale » est hors domaine.
  *Mise à jour V6.4 :* le module neige CemaNeige est disponible si le forçage contient une température. Il est recoupé avec airGR et confronté à 644 bassins CAMELS (`reports/v6/CEMANEIGE.md`).
  Limites :
  - pas d'hystérésis, part solide selon la seule température moyenne, gradients fixes ;
  - altitude des données supposée (médiane du bassin par défaut) ;
  - aucun glacier ;
  - neige simulée jamais comparée à une observation de neige.
- Bassins influencés (barrages, prélèvements, karst, glaciers) : structure inadaptée.
- Paramètres sans signification physique directe. X2 (échanges souterrains) peut compenser des erreurs de données.
- **Recoupement avec airGR 1.7.9 (V6).** Les sorties journalières de GR4J (débit, réservoirs, ETR, échange) coïncident à 1e-6 mm/j près sur 14 cas et 115 056 jours. L'écart résiduel vient du coefficient 0,9 déclaré en simple précision dans airGR (`reports/v6/RECOUPEMENT_AIRGR.md`). Ce recoupement vérifie **l'implémentation**, pas l'aptitude du modèle à représenter un bassin. L'ETP d'Oudin, la sensibilité et les scénarios n'ont pas été recoupés.

### Indicateurs (V5.4)

- **NSE** : dominé par les forts débits ; élevé sur un régime saisonnier même pour un modèle médiocre. Il faut donc le lire avec la référence « régime moyen ».
- **KGE** : sur une échelle différente du NSE (un modèle qui prédit la moyenne obtient −0,41). Ses composantes se lisent séparément.
- **PBIAS** : convention de signe inverse de Moriasi et al. (2007).
- **Seuils de calcul** (365 couples, 70 % de couverture) : choix de prudence, pas des normes.
- Un indicateur décrit une **période** ; il ne valide ni une autre période, ni un autre bassin, ni un autre usage.

### Calage (V5.4)

- **Optimum local** possible : pas de méthode globale.
- Le test en deux périodes ne garantit rien hors de la période de contrôle, en particulier sous un climat différent.
- Calage sur le fil principal : l'interface est figée environ 5 s pour 50 ans de données (AUDIT_PERFORMANCES).

### Sensibilité (V5.5)

- Analyse **locale** et **un facteur à la fois**, avec des amplitudes fixées.
- Ce **n'est pas une analyse d'incertitude**. Il n'y a aucune probabilité ni aucune interaction.
- L'incertitude **structurelle** et celle des **débits observés** (courbe de tarage) ne sont pas traitées.

### Scénarios (V5.6)

- Les facteurs pluie / ETP sont des **hypothèses uniformes** (le même facteur chaque jour). Ce ne sont pas des projections climatiques : ils ne modifient ni la saisonnalité ni la distribution des pluies.
- Un scénario n'est recalculé que sur son forçage d'origine. Il n'existe pas de réimport de scénarios depuis un fichier.

## 5. Résultats de la confrontation aux observations (étape E)

| Constat mesuré | Portée |
|---|---|
| NSE de contrôle de 0,67 à 0,89, supérieur à la référence « régime moyen » (0,26 à 0,53) | 5 bassins océaniques de plaine (92 à 787 km²), 2013–2023 |
| Volume sous-estimé en contrôle sur les 5 bassins (−3,9 % à −19,4 %) | Causes non départagées : pluie ponctuelle, ETP de régime, non-stationnarité, structure |
| Pointes annuelles journalières sous-estimées (écart médian de −29 % à −5 %), sauf la Seiche (+19 %) | Débits journaliers, pas instantanés |
| Brenne : KGE de 0,83 en calage, 0,67 en contrôle | Dégradation marquée entre périodes |
| *V6.2 :* KGE de contrôle médian de 0,61 sur 411 bassins CAMELS du domaine visé (0,68 en climat humide, 96 % ≥ 0,5) | États-Unis seulement, pluie ERA5-Land, un seul découpage de périodes (`reports/v6/ECHANTILLON_ELARGI.md`) |
| *V6.2 :* climat aride : KGE médian de 0,22, perte de 0,32 entre calage et contrôle ; volume surestimé de 43 à 401 % sur les 10 plus mauvais bassins | Cours d'eau intermittents : GR4J calé sur une période ne se transpose pas |
| *V6.3 :* 36 bassins français, pluie GHCN : KGE de contrôle médian de 0,73 (station la plus proche) et 0,75 (2 à 4 stations) ; \|PBIAS\| inchangé (≈ 9 %) | Pas une pluie de bassin ; échantillon restreint, proche des stations GHCN (`reports/v6/FRANCE_GHCN.md`) |
| *V6.2 :* part nivale ≥ 30 % : KGE médian de 0,30 ; NSE supérieur à la référence « régime » dans 13 % des bassins | Neige non représentée ; le calage compense par X4 (borne de 20 j atteinte dans 60 bassins nivaux) |

**Non testé :**

- bassins de montagne, nivaux, karstiques, méditerranéens, urbains ;
- bassins de moins de 90 km² ou de plus de 800 km² ;
- climats autres qu'océanique ;
- bassins des États-Unis avec GR4J.

## 6. Limites opérationnelles

- Fonctionnement dans un seul navigateur. Les données restent dans le stockage local de ce navigateur : il n'y a ni synchronisation ni sauvegarde, et l'effacement du navigateur les supprime.
- Chromium seul testé ; aucun appareil mobile réel testé ; aucun test d'accessibilité.
- Le bundle principal fait 605 kB : chargement initial plus long sur un réseau lent.

## 7. Ce que la V5 démontre, et ce qu'elle ne démontre pas

| Niveau | Démontré ? |
|---|---|
| Technique (compilation, build, dépendances) | Oui |
| Fonctionnel (parcours de bout en bout) | Oui, pour les 125 contrôles de parcours exécutés |
| Numérique (formules, bilans, cas calculés à la main, exemples publiés) | Oui |
| Sur données réelles | Partiellement : géométrie sur 6 bassins, fidélité des débits restitués, GR4J sur 5 bassins français (V5) et 644 bassins américains (V6.2) |
| Scientifique (recoupement indépendant, domaine large, revue) | **Partiellement** : GR4J recoupé avec airGR (V6) ; domaine testé étroit ; aucune revue indépendante |

Une application techniquement fonctionnelle n'est pas un outil scientifiquement validé.
