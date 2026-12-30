// Tutoriel vidéo pour débutants (≈ 10 min) : découvrir HydroR sur un bassin de démonstration.
//
// Tout le parcours utilise le bassin synthétique « Démo B — vallée urbanisée », calculé dans
// le navigateur : aucune donnée réelle, aucun service externe, aucune action destructive.
// Non montrés (exigent un fichier ou le réseau) : import d'un MNT GeoTIFF réel, stations
// Hub'Eau / USGS, comparaison aux débits observés et calage.
import { defineScenario, type RuntimeStep } from '@nouhailler/video-studio'

export default defineScenario<RuntimeStep>({
  id: 'tutoriel-fr',
  video: {
    title: 'Découvrir HydroR : analyser un bassin versant dans le navigateur',
    description: 'Tutoriel pour débutants : carte, relief, sols, crue, modèle GR4J et rapport A4, sur un bassin de démonstration synthétique.',
    language: 'fr',
    voiceEnabled: true,
    voice: 'fr-siwis',
    resolution: { width: 1920, height: 1080 },
    fps: 30,
    clock: '2026-12-30T10:00:00+01:00',
    timezone: 'Europe/Paris',
    intro: {
      eyebrow: 'Tutoriel pour débutants',
      title: 'Découvrir HydroR',
      tagline: 'Analyser un bassin versant dans le navigateur',
      narration:
        'Bienvenue dans ce tutoriel consacré à HydroR, aussi appelé HydroSphere. En une dizaine de minutes, vous allez apprendre à explorer un bassin versant, à lire son relief et son réseau de cours d’eau, à estimer une crue, à lancer une simulation pluie–débit, puis à produire un rapport A4. Tout se passe dans le navigateur, sans compte et sans serveur. Les bassins utilisés ici sont des bassins de démonstration, entièrement synthétiques.',
      minDurationMs: 6000,
    },
    outro: {
      title: 'À vous de jouer',
      bullets: [
        'Explorer un bassin et son réseau de cours d’eau',
        'Lire le relief et tester l’imperméabilisation',
        'Estimer une crue et simuler les débits avec GR4J',
        'Produire un rapport A4 conservé localement',
      ],
      links: [
        { label: 'Code source et documentation', url: 'https://github.com/nouhailler/hydror' },
        { label: 'Application en ligne', url: 'https://nouhailler.github.io/hydror/' },
      ],
      narration:
        'Vous savez maintenant explorer un bassin versant avec HydroR, lire son relief et son réseau, tester un scénario d’urbanisation, estimer une crue, simuler les débits avec GR4J et produire un rapport. Pour aller plus loin, la documentation du dépôt GitHub explique l’import d’un vrai modèle numérique de terrain et la comparaison aux débits observés. Merci d’avoir suivi ce tutoriel.',
      minDurationMs: 8000,
    },
    firstChapter: 'Présentation d’HydroR',
  },
  scenario: {
    name: 'tutoriel-fr',
    label: 'Tutoriel HydroR',
    description: 'Parcours complet sur le bassin de démonstration B',
    steps: [
      // ── Présentation ──────────────────────────────────────────────────────
      {
        type: 'highlight',
        target: 'carte-principale',
        narrate:
          'Voici l’écran d’accueil. HydroR est un système d’information géographique consacré à l’hydrologie. À partir d’un modèle numérique de terrain, il délimite un bassin versant, extrait son réseau de cours d’eau et calcule ses principaux indicateurs.',
      },
      {
        type: 'narrate',
        text: 'Il s’adresse aux étudiants, aux enseignants et à toute personne qui découvre l’hydrologie et veut comprendre comment l’eau s’organise sur un territoire, de la ligne de crête jusqu’à l’exutoire.',
      },
      {
        type: 'highlight',
        target: 'telemetrie-simulee',
        narrate:
          'Un point important dès le départ : tout est calculé localement, dans votre navigateur. Les stations annoncées en haut de l’écran sont fictives, et leurs mesures sont simulées.',
      },
      {
        type: 'narrate',
        text: 'HydroR est un outil pédagogique. Il ne convient ni à une étude réglementaire, ni à l’alerte de crue, ni à une décision de sécurité. Gardez cette limite en tête pendant toute la vidéo.',
      },

      // ── Découverte de l'interface ─────────────────────────────────────────
      {
        type: 'highlight',
        target: 'nav-map',
        narrate:
          'À gauche, la barre de navigation donne accès aux six écrans : la carte, le relief, les sols, les crues, le modèle GR4J et les rapports.',
        video: { chapter: 'Découverte de l’interface', transition: 'fade' },
      },
      {
        type: 'click',
        target: 'selecteur-bassin',
        narrate: 'En haut, le sélecteur indique le bassin versant actif. Ouvrons-le.',
      },
      {
        type: 'highlight',
        target: 'bassin-basin-405',
        narrate:
          'Trois bassins de démonstration sont proposés, chacun avec son propre relief synthétique. On peut aussi importer un vrai modèle numérique de terrain au format GeoTIFF, mais nous ne le ferons pas dans cette vidéo. Choisissons le bassin B.',
      },
      // Clic sans narration : la liste se ferme, l'explication passe à la surbrillance suivante.
      { type: 'click', target: 'bassin-basin-405' },
      {
        type: 'highlight',
        target: 'carte-principale',
        narrate:
          'C’est une vallée urbanisée d’environ neuf cent quatre-vingts kilomètres carrés. Toute la chaîne d’analyse est aussitôt recalculée : contour, réseau de cours d’eau et indicateurs.',
      },
      {
        type: 'highlight',
        target: 'carte-synthese',
        narrate:
          'À droite, la synthèse résume le bassin : le débit de pointe estimé pour une crue centennale, le temps de concentration, l’intensité de la pluie de projet et le coefficient de ruissellement.',
      },
      {
        type: 'click',
        target: 'recherche-fonction',
        narrate: 'La barre de recherche, accessible aussi avec Contrôle K, ouvre une palette de commandes.',
      },
      {
        type: 'type',
        target: 'palette-saisie',
        text: '3D',
        narrate:
          'Tapez quelques lettres, par exemple 3D, et la palette propose les fonctions correspondantes. Choisissons la vue en trois dimensions.',
      },
      { type: 'click', target: 'commande-map-3d' },
      {
        type: 'highlight',
        target: 'carte-principale',
        narrate: 'Le relief apparaît en volume, avec le réseau hydrographique posé sur le terrain.',
        video: { readingPause: 1200 },
      },
      {
        type: 'click',
        target: 'carte-3d',
        narrate: 'Ce bouton ramène la carte en deux dimensions.',
      },

      // ── Fonctionnalités principales ───────────────────────────────────────
      {
        type: 'click',
        target: 'carte-couches',
        narrate: 'Passons aux analyses. Le bouton Couches ouvre le choix du fond de carte et des surcouches.',
        video: { chapter: 'Fonctionnalités principales', transition: 'fade' },
      },
      {
        type: 'click',
        target: 'fond-slope',
        narrate:
          'Le fond Pentes colore chaque maille selon sa déclivité. On repère d’un coup d’œil les versants raides et les fonds de vallée plus doux.',
        video: { readingPause: 800 },
      },
      {
        type: 'click',
        target: 'fond-relief',
        narrate: 'Revenons au relief ombré.',
      },
      {
        type: 'click',
        target: 'carte-couches',
        narrate: 'Et refermons le panneau des couches.',
      },
      {
        type: 'click',
        target: 'onglet-reseau',
        narrate:
          'L’onglet Réseau détaille l’extraction des cours d’eau à partir des directions d’écoulement. Le seuil d’initiation fixe la surface drainée à partir de laquelle un cours d’eau apparaît.',
      },
      {
        type: 'highlight',
        target: 'reseau-strahler',
        narrate:
          'Les tronçons sont classés selon l’ordre de Strahler : plus l’ordre est élevé, plus le cours d’eau draine une grande partie du bassin. Ici, l’ordre maximal est quatre.',
      },
      {
        type: 'click',
        target: 'onglet-stations',
        narrate:
          'L’onglet Stations présente le réseau de mesure. Sur un bassin de démonstration, ces trois stations sont fictives et leurs séries sont simulées.',
      },
      {
        type: 'navigate',
        target: 'nav-hypsometry',
        narrate: 'Ouvrons maintenant l’écran Relief.',
        video: { transition: 'fade' },
      },
      {
        type: 'highlight',
        target: 'hypso-courbe',
        narrate:
          'La courbe hypsométrique indique quelle part de la surface du bassin se trouve au-dessus de chaque altitude. Sa forme renseigne sur le stade d’évolution du relief.',
      },
      {
        type: 'highlight',
        target: 'hypso-histogramme',
        narrate:
          'L’histogramme répartit la surface par tranches d’altitude. C’est utile, par exemple, pour estimer la part du bassin située au-dessus d’une limite pluie–neige.',
      },
      {
        type: 'highlight',
        target: 'hypso-interpretation',
        narrate:
          'HydroR en tire une interprétation : ici, un relief mature, en équilibre entre l’incision des vallées et l’érosion des versants.',
      },
      {
        type: 'navigate',
        target: 'nav-landcover',
        narrate: 'Direction l’écran Sols.',
        video: { transition: 'fade' },
      },
      {
        type: 'highlight',
        target: 'sols-classes',
        narrate:
          'L’occupation du sol de ce bassin est procédurale : elle s’inspire des classes CORINE, mais ne provient pas d’un inventaire réel. Chaque classe porte un coefficient de ruissellement.',
      },
      {
        type: 'click',
        target: 'urbanisation-10',
        narrate:
          'Le simulateur d’imperméabilisation permet de tester un scénario. Ajoutons dix points de surface artificialisée.',
      },
      {
        type: 'highlight',
        target: 'sols-resultats',
        narrate:
          'Le coefficient de ruissellement augmente, et avec lui le débit de pointe calculé par la méthode rationnelle : environ onze pour cent de plus dans ce scénario.',
        video: { readingPause: 800 },
      },
      {
        type: 'click',
        target: 'urbanisation-0',
        narrate: 'Revenons à la situation actuelle avant de continuer.',
      },

      // ── Fonctionnalités avancées ──────────────────────────────────────────
      {
        type: 'navigate',
        target: 'nav-flood',
        narrate:
          'Passons à l’estimation de crue. Cet écran combine la méthode rationnelle, un hydrogramme synthétique et une carte des zones potentiellement inondables.',
        video: { chapter: 'Fonctionnalités avancées', transition: 'fade' },
      },
      {
        type: 'click',
        target: 'crue-t10',
        narrate:
          'Choisissons une période de retour de dix ans. Les indicateurs se mettent à jour : débit, surélévation de l’eau à l’exutoire et surface potentiellement inondable.',
        video: { readingPause: 600 },
      },
      {
        type: 'click',
        target: 'crue-t100',
        narrate: 'Puis revenons à la crue centennale, nettement plus forte.',
      },
      {
        type: 'click',
        target: 'crue-animer',
        narrate:
          'Le bouton Animer fait défiler l’hydrogramme au fil de l’épisode : la zone inondable évolue en même temps sur la carte.',
      },
      {
        type: 'highlight',
        target: 'crue-carte',
        narrate:
          'L’emprise est estimée par la méthode HAND, couplée à la formule de Manning. Ce sont des ordres de grandeur, pas une simulation hydraulique.',
      },
      {
        type: 'highlight',
        target: 'crue-enjeux',
        narrate:
          'La liste des enjeux, eux aussi fictifs, signale ceux qui se trouvent dans l’emprise estimée, ainsi que les ponts dont le tirant d’air serait dépassé.',
      },
      {
        type: 'navigate',
        target: 'nav-model',
        narrate: 'Voyons à présent le modèle pluie–débit GR4J, un modèle journalier à quatre paramètres.',
        video: { transition: 'fade' },
      },
      {
        type: 'type',
        target: 'gr4j-latitude',
        text: '45',
        narrate:
          'Pour utiliser le forçage de démonstration, indiquons d’abord une latitude, ici quarante-cinq degrés. Elle sert à calculer l’évapotranspiration par la formule d’Oudin.',
      },
      {
        type: 'click',
        target: 'gr4j-forcage-demo',
        narrate:
          'Chargeons ensuite le forçage synthétique de démonstration : six années de pluie journalière, clairement étiquetées comme synthétiques.',
      },
      {
        type: 'highlight',
        target: 'gr4j-neige',
        narrate:
          'Ce forçage contient aussi une température : le module neige CemaNeige devient donc activable. Nous le laissons désactivé dans cet exemple.',
      },
      {
        type: 'highlight',
        target: 'gr4j-parametres',
        narrate:
          'Les quatre paramètres, de X1 à X4, prennent par défaut des valeurs médianes. Sans calage sur des débits mesurés, ils ne représentent pas ce bassin.',
      },
      {
        type: 'click',
        target: 'gr4j-lancer',
        narrate: 'Lançons la simulation. Le calcul se fait localement, en quelques millisecondes.',
      },
      {
        type: 'highlight',
        target: 'gr4j-resultats',
        narrate:
          'Les résultats affichent le débit de pointe journalier, le volume écoulé et le débit moyen, ainsi que les chroniques de pluie et de débit simulé.',
        video: { readingPause: 800 },
      },
      {
        type: 'highlight',
        target: 'gr4j-bilan',
        narrate:
          'Le bilan hydrique contrôle le calcul : la pluie se répartit entre évapotranspiration, débit et variation des stocks, avec un résidu nul.',
      },
      {
        type: 'click',
        target: 'gr4j-sensibilite-analyser',
        narrate:
          'L’analyse de sensibilité fait varier un facteur à la fois, par exemple chaque paramètre de vingt pour cent.',
      },
      {
        type: 'highlight',
        target: 'gr4j-sensibilite-tableau',
        narrate:
          'Le tableau montre les facteurs qui influencent le plus le débit simulé. Attention : c’est une analyse de sensibilité, pas une mesure d’incertitude.',
        video: { readingPause: 600 },
      },
      {
        type: 'highlight',
        target: 'gr4j-comparaison',
        narrate:
          'La comparaison aux débits observés et le calage automatique demandent une vraie station hydrométrique : ils ne sont pas disponibles sur un bassin de démonstration.',
      },

      // ── Exemple pratique ──────────────────────────────────────────────────
      {
        type: 'type',
        target: 'scenario-nom',
        text: 'Référence médianes',
        narrate:
          'Mettons tout cela en pratique. Première étape : figer cette simulation sous la forme d’un scénario nommé, pour la retrouver plus tard.',
        video: { chapter: 'Exemple pratique', transition: 'fade' },
      },
      {
        type: 'click',
        target: 'scenario-enregistrer',
        narrate: 'Un clic sur Enregistrer, et le scénario est conservé dans ce navigateur.',
      },
      {
        type: 'highlight',
        target: 'scenario-liste',
        narrate:
          'Il apparaît dans la liste, avec ses paramètres et sa période. On peut le recharger, le dupliquer ou le comparer à d’autres scénarios.',
      },
      {
        type: 'navigate',
        target: 'nav-reports',
        narrate: 'Deuxième étape : produire un rapport. Ouvrons la bibliothèque de rapports.',
        video: { transition: 'fade' },
      },
      {
        type: 'click',
        target: 'rapport-nouveau',
        narrate: 'Le bouton Nouveau rapport ouvre l’assistant de mise en page.',
      },
      {
        type: 'type',
        target: 'rapport-titre',
        text: 'Diagnostic du bassin Démo B',
        narrate: 'Donnons-lui un titre explicite.',
      },
      {
        type: 'type',
        target: 'rapport-auteur',
        text: 'Atelier découverte (exemple)',
        narrate: 'Puis un auteur, fictif lui aussi.',
      },
      {
        type: 'highlight',
        target: 'rapport-chapitres',
        narrate:
          'On choisit ensuite les chapitres à inclure : réseau hydrographique, relief, occupation du sol, aléa inondation ou réseau de mesure. Puis on génère le rapport.',
      },
      { type: 'click', target: 'rapport-generer' },
      {
        type: 'highlight',
        target: 'rapport-avertissement',
        narrate:
          'Le rapport A4 s’affiche aussitôt. En tête, un avertissement rappelle que le bassin est synthétique et que ses valeurs ne peuvent fonder aucune décision.',
        video: { readingPause: 800 },
      },
      {
        type: 'highlight',
        target: 'rapport-synthese',
        narrate: 'Viennent ensuite la synthèse morphométrique, la carte du bassin, puis les chapitres choisis.',
      },
      {
        type: 'scroll',
        target: 'rapport-limites',
        narrate:
          'La dernière partie liste les données d’entrée, leur statut et les limites des méthodes employées. Revenons ensuite à la bibliothèque.',
        video: { readingPause: 800 },
      },
      { type: 'click', target: 'rapport-retour' },
      {
        type: 'highlight',
        target: 'rapports-liste',
        narrate:
          'Le rapport y est désormais rangé, conservé localement dans le navigateur. On peut le rouvrir, l’imprimer ou l’enregistrer en PDF.',
      },
    ],
  },
})
