# Audit de l’interface et des visualisations

Méthode :

- lecture des vues (`src/views`, `src/components`) ;
- parcours Playwright sur le build de production (Chromium, 1 440 × 900 et 390 × 844) ;
- captures et rendu PDF du rapport.

Aucune refonte graphique n’a été faite. Les changements sont des corrections de libellés, de légendes et d’états, avec une justification fonctionnelle.

## 1. Correspondance entre visuels et calculs

| Élément | Constat avant V4 | Correction |
|---|---|---|
| Mini-hydrogramme de la synthèse (Carte) | Gaussienne décorative, sans lien avec le calcul | Échantillonne l’hydrogramme calculé |
| Débit de pointe de la synthèse | Valeur à 4 chiffres significatifs, pointe de ruissellement présentée comme débit total | « ≈ 1 100 m³/s à l’exutoire (dont 43 de base) », arrondi à 2 chiffres significatifs (`roundSig`) |
| Écran Crues, KPI « Débit à t » | Pointe sans le débit de base | « Pointe ≈ … (dont … de base) à … h » |
| Écran Sols, KPI « Débit de pointe » | Pointe de ruissellement non qualifiée | « Pointe de ruissellement Q100 (hors débit de base) » |
| Légende des hauteurs d’eau | « Zone inondée (hauteur d’eau) », sans échelle | « Zone potentiellement inondable (0 → ≥ 3 m) », qui correspond à la saturation de la palette à 3 m |
| Légende des pentes | « ≥ 25° » | Conforme à la palette (saturation à 25°) : inchangée |
| Repère cartographique | « EPSG:32611 · UTM 11N » affiché sur la carte alors que la grille n’est pas géoréférencée | « Repère local · maille N m » ; identification et fiche station en X/Y km |

## 2. Statut des données dans l’interface

Le statut des données apparaît aux endroits suivants :

- **Barre supérieure** : « 3 stations simulées · … » ; infobulle « télémétrie simulée ».
- **Sélecteur de bassin** : « Bassin synthétique ».
- **Carte** :
  - carte dépliable « Sources et statut des données », avec un badge de statut par jeu ;
  - onglet Stations : « Stations fictives · séries simulées », badge « Simulation ».
- **Panneau des couches** : « Stations fictives · télémétrie simulée », « Zonages fictifs de démonstration ».
- **Légende** :
  - « Occupation du sol (procédurale) » ;
  - « Zone de protection (fictive) », « Inventaire écologique (fictif) », « Corridor aquatique (fictif) ».
- **Écran Crues** :
  - le titre devient « Estimation de crue » ;
  - le sous-titre précise « ordres de grandeur, pas une simulation hydraulique » ;
  - le badge « Vigilance rouge/orange/jaune » devient « Exposition estimée élevée/modérée/faible » ;
  - les enjeux sont « Potentiellement touché » ou « Hors emprise estimée » ;
  - le pied de page signale la méthode rationnelle hors domaine.
- **Écran Sols** : « Occupation du sol procédurale (classes inspirées de CORINE, non issues d’un inventaire réel) ».
- **Palette de commandes et générateur de rapport** : plus de « temps réel », « Corine Land Cover » ni « Natura 2000, ZNIEFF ».
- **Rapport** : voir AUDIT_EXPORTS.

## 3. États vides et erreurs

| Cas | Comportement vérifié |
|---|---|
| Stockage local corrompu (JSON invalide, bassin inconnu, seuil non numérique) | L’application démarre sur Démo A avec les valeurs par défaut (parcours J12, aucune erreur console) |
| Bibliothèque de rapports vide | Message et bouton « Nouveau rapport » (déjà présents) |
| Aucun chapitre coché dans le générateur | Bouton « Générer » désactivé (déjà présent) |
| Export PNG impossible (navigateur) | Notification d’erreur (code existant, non provoquée en test) |

## 4. Accessibilité (P2)

- Les boutons de navigation (rail et barre mobile) n’avaient pour nom accessible que le libellé court (« Crues »). Ils ont reçu `aria-label` avec le libellé complet, et `aria-current` sur mobile.
- Les boutons-icônes ont déjà un `aria-label` (composant `IconButton`).
- Non vérifiés en V4 : contraste mesuré, navigation complète au clavier, lecteur d’écran.

## 5. Responsive et impression

- Mobile (390 × 844) : pas de débordement horizontal (parcours J13).
- Rapport imprimé (PDF Chromium A4 portrait) : 6 pages. La section 07 « Données d’entrée, paramètres et limites » commence sur une nouvelle page.
- **Défaut mineur restant** : le pied de page (version du moteur) passe seul sur la page 6, car la page 5 est pleine. Sans impact sur le contenu.

## 6. Points restants

- La version affichée en bas du rail venait d’une chaîne figée (« v3.0 ») : elle affiche maintenant `ENGINE_VERSION` (4.0.0).
- Le « bourg », les « ponts RD » et les autres enjeux ont des noms fictifs. Ils sont signalés « Enjeu fictif » dans le rapport, mais seulement par le sous-titre de la carte « Enjeux exposés » dans l’écran Crues.
- La vue 3D, l’animation de crue, les outils de mesure et la palette de commandes n’ont pas été exercés par les parcours automatisés V4.
