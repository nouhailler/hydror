# HydroR — Feuille de route V6 (proposée, non implémentée)

Ce document propose des évolutions. **Aucune n'était implémentée à la fin de la V5.** Mise à jour V6 : le recoupement avec airGR
est réalisé (§ 1, marqué ✅) ; l'échantillon élargi l'est pour les États-Unis (◐, la France reste à faire). L'ordre suit ce que la V5 a mis en évidence : la crédibilité
scientifique d'abord, la robustesse ensuite, l'extension enfin.

Barèmes :

- complexité : F (faible), M (moyenne), É (élevée) ;
- valeur : ★ à ★★★.

## 1. Crédibilité scientifique (priorité haute)

| Évolution | Pourquoi (constat V5) | Données / moyens | Complexité | Valeur |
|---|---|---|---|---|
| ✅ **Recoupement de GR4J avec airGR** sur une longue chronique (jeu L0123001, ou bassins de l'étape E) — **réalisé en V6.1** : écart ≤ 1,04e-6 mm/j, cause identifiée (`reports/v6/RECOUPEMENT_AIRGR.md`) | Seule vérification externe manquante. Elle a été bloquée en V5 (VALIDATION_MODELES § 7) | Environnement disposant de R et d'airGR, ou de hydrogr ; écart attendu au niveau de l'arrondi | F | ★★★ |
| ◐ Validation sur un **échantillon plus large** de bassins (types climatiques, tailles de 10 à 5 000 km²) — **réalisée en V6.2 pour les États-Unis** : 671 bassins CAMELS, pluie de bassin ERA5-Land, débits USGS (`reports/v6/ECHANTILLON_ELARGI.md`). **Reste à faire pour la France** (SAFRAN / SIM2, hôte non autorisé dans cet environnement) | 5 bassins océaniques seulement en V5 | Pluie de bassin de qualité (SAFRAN ou réanalyse) préparée hors de l'application ; Hub'Eau | M | ★★★ |
| **Pluie de bassin** plutôt que ponctuelle | Le volume est sous-estimé en contrôle sur les 5 bassins ; la pluie ponctuelle est une cause possible, non départagée. *V6.3 :* sur 36 bassins français, une moyenne de 2 à 4 pluviomètres GHCN améliore un peu le KGE mais pas le volume (`reports/v6/FRANCE_GHCN.md`) ; SAFRAN reste à essayer | Moyenne de plusieurs pluviomètres (Thiessen) ou grille. Aucune source sans compte n'est accessible au navigateur aujourd'hui : il faudrait l'importer | M | ★★★ |
| ✅ **CemaNeige** (couplé à GR4J) — **réalisé en V6.4** : recoupé avec airGR (écart ≤ 7,7e-7 mm/j, expliqué), intégré à l'écran GR4J ; sur 644 bassins CAMELS, KGE de contrôle médian au-delà de 30 % de part nivale 0,30 → 0,83 (`reports/v6/CEMANEIGE.md`). Restent : hystérésis, contrôle de la neige simulée (SNOTEL, MODIS) | GR4J seul est hors domaine en montagne nivale. *V6.2 :* KGE de contrôle médian de 0,30 au-delà de 30 % de part nivale ; X4 bute sur 20 j dans 60 bassins, tous à part nivale ≥ 15 % | Température journalière, hypsométrie (déjà calculée par le MNT) | M | ★★ |
| Calage **global** (SCE-UA ou multi-départs) et rapport d'équifinalité | Optimum local possible ; X2 compense des erreurs de données | Aucune | M | ★★ |
| Incertitude **probabiliste** justifiée (GLUE ou bayésien, avec lois documentées) | V5 : sensibilité locale seulement, volontairement | Choix et justification des lois ; temps de calcul (Worker) | É | ★★ |

## 2. Robustesse et ergonomie

| Évolution | Pourquoi | Complexité | Valeur |
|---|---|---|---|
| **Calage dans un Web Worker**, avec progression et annulation | Interface figée environ 5 s pour 50 ans (AUDIT_PERFORMANCES) | F à M | ★★★ |
| Résultats GR4J dans le **rapport A4** (forçage et configuration figés dans le rapport) | Rapport A4 limité à la méthode rationnelle | M | ★★ |
| **Réimport** des scénarios (JSON) et des comparaisons | Export seul en V5 ; l'exigence « export puis réimport » n'est que partiellement couverte | F | ★★ |
| **Parcours navigateur versionnés** dans le dépôt, avec données de test légères, et intégration continue (GitHub Actions) | Les 125 contrôles V5 sont exécutés hors du dépôt | M | ★★ |
| Découpage du bundle par écran (import dynamique) | Bundle principal de 605 kB | F | ★ |
| Mesure de la mémoire du navigateur sur plusieurs tuiles et plusieurs machines | Facteur 2 à 3 établi sur une seule mesure | F | ★ |
| Accessibilité (clavier, lecteur d'écran, contrastes) | Non testée | M | ★★ |

## 3. Extensions

| Évolution | Prérequis | Complexité | Valeur |
|---|---|---|---|
| Mosaïque de tuiles MNT | Gestion mémoire (le plafond reste nécessaire) | M | ★★ |
| Sous-bassins (plusieurs exutoires, bilans par sous-bassin) | Moteur de terrain (déjà généralisé) | M | ★★ |
| Autres producteurs de débits (Europe, Canada) | API publiques vérifiées, sans clé | M | ★ |
| Débits instantanés et hauteurs (Hub'Eau temps réel) | Modèle à pas horaire. Hors objet tant que HydroR ne fait pas d'alerte | É | ★ |
| Scénarios d'épisodes (pluie de projet injectée dans un forçage) | Générateur d'épisodes documenté ; distinction stricte entre hypothèse et observation | M | ★ |

## 4. À ne pas faire sans démonstration préalable

- Présenter des **projections climatiques** à partir de facteurs uniformes.
- Ajouter **plusieurs modèles pluie–débit** pour multiplier les fonctionnalités : la V5 a retenu GR4J seul, sur argument.
- Introduire un **backend** ou un **compte** : contraire au principe local-first.
- Toute communication d'aptitude à l'**alerte de crue** ou aux **études réglementaires** sans validation indépendante.
