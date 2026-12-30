# Guide — Publication sur GitHub Pages et nom de domaine

HydroR est un site statique : la page de présentation et l'application ne sont que des fichiers (HTML, JavaScript, CSS,
images). GitHub Pages les sert tels quels. Aucun serveur ne calcule rien et aucune donnée d'utilisateur n'est envoyée à
GitHub : les calculs, les MNT importés et le cache des débits restent dans le navigateur de chaque visiteur.

## Organisation du site

| Adresse | Contenu | Source |
|---|---|---|
| `/` | Page de présentation | `index.html`, `presentation/` (feuille de style, captures) |
| `/app/` | Application | `app/index.html`, `src/` |

En local, `npm run dev` sert la présentation sur http://localhost:3000/ et l'application sur http://localhost:3000/app/.

Le build utilise des **chemins relatifs** (`base: './'` dans `vite.config.ts`). Le même dossier `dist/` fonctionne donc :

- dans un sous-dossier : `https://nouhailler.github.io/hydror/` ;
- à la racine d'un domaine : `https://hydror.exemple.fr/`.

## Publication automatique

Le workflow `.github/workflows/pages.yml` :

- à chaque **pull request** : `npm ci`, `npm run lint`, `npm test`, `npm run build`, sans publier ;
- à chaque **fusion sur `main`** (ou lancement manuel depuis l'onglet *Actions*) : les mêmes vérifications, puis la
  publication de `dist/`. Si une vérification échoue, rien n'est publié.

### Activer GitHub Pages (une seule fois)

1. Sur GitHub, ouvrir le dépôt, puis *Settings → Pages*.
2. Dans *Build and deployment*, choisir la source **« GitHub Actions »**.
3. Relancer le workflow (*Actions → Vérification et publication → Run workflow*) ou fusionner une PR sur `main`.

Le site est ensuite à l'adresse `https://nouhailler.github.io/hydror/`. Sans l'étape 2, le travail « Publier sur GitHub
Pages » échoue ; la vérification, elle, passe.

### Coût et limites

- **Gratuit** tant que le dépôt est public : GitHub Pages est inclus dans l'offre gratuite pour les dépôts publics, et
  les machines standard de GitHub Actions sont gratuites et illimitées pour un dépôt public. Un dépôt privé demanderait un
  abonnement payant pour Pages.
- Limites de GitHub Pages : site publié de 1 Go au plus, environ 100 Go de trafic par mois (limite souple), publication
  de 10 minutes au plus. Le build d'HydroR pèse quelques mégaoctets.
- Le site est **public**, comme le code. L'avertissement « Ce que HydroR n'est pas » figure sur la page de présentation et
  dans l'application.

## Nom de domaine personnalisé

Le domaine s'achète chez un registraire ; GitHub ne facture rien pour l'utiliser. Le HTTPS est fourni gratuitement
(certificat Let's Encrypt).

1. **Vérifier le domaine** sur le compte GitHub (*Settings du profil → Pages → Add a domain*) : un enregistrement TXT
   à créer chez le registraire. Cela empêche un tiers d'utiliser le domaine pour son propre site.
2. **Créer les enregistrements DNS** chez le registraire :
   - sous-domaine (par exemple `hydror.exemple.fr`) : un enregistrement **CNAME** vers `nouhailler.github.io` ;
   - domaine nu (par exemple `exemple.fr`) : quatre enregistrements **A** vers `185.199.108.153`, `185.199.109.153`,
     `185.199.110.153` et `185.199.111.153`.
   Supprimer les enregistrements par défaut du registraire qui entreraient en conflit, et ne pas créer
   d'enregistrement générique (`*.exemple.fr`).
3. **Déclarer le domaine** dans *Settings → Pages → Custom domain* du dépôt. Avec une publication par GitHub Actions,
   aucun fichier `CNAME` n'est nécessaire dans le dépôt.
4. Cocher **« Enforce HTTPS »** quand l'option devient disponible (jusqu'à 24 heures).

Aucune modification du code n'est nécessaire : les chemins relatifs fonctionnent aussi à la racine du domaine.

## Vérifié après la première publication (30 décembre 2026)

- Pages activé, publication réussie à la fusion de la PR nouhailler/hydror#14.
- Dans un navigateur (Chromium), sur https://nouhailler.github.io/hydror/ : présentation, lien vers l'application,
  simulation GR4J sur le forçage synthétique, sans erreur de console ni ressource manquante.
- Depuis la page publiée, les API de débits répondent au navigateur : Hub'Eau (référentiel des stations) et USGS
  (OGC API, `monitoring-locations`), statut 200 toutes les deux. Le site ne contacte aucun autre hôte.

## Stockage partagé

- Sur `nouhailler.github.io`, toutes les pages de projet du compte partagent le même stockage local du navigateur
  (localStorage, IndexedDB, cache du service worker). Les clés d'HydroR sont préfixées `hydrosphere` et ses caches
  `hydror-app-` ; un domaine personnalisé sépare complètement ce stockage.

## Application installable

Le build écrit aussi `app/sw.js` (service worker) ; `app/manifest.webmanifest` et `app/icons/` viennent de
`public/app/`. GitHub Pages sert le site en HTTPS, condition de l'installation et du hors-ligne. Fonctionnement et
limites : [Installer HydroSphere](INSTALLATION.md).
- Sur `nouhailler.github.io`, toutes les pages de projet du compte partagent le même stockage local du navigateur
  (localStorage, IndexedDB). Les clés d'HydroR sont préfixées `hydrosphere` ; un domaine personnalisé sépare complètement ce stockage.

Documentation de GitHub :
[limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits),
[domaine personnalisé](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site),
[vérification du domaine](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages),
[HTTPS](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https).
