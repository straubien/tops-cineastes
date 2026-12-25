# TOPS / CINÉASTES

Index collaboratif de « tops cinéastes » — des classements de films par réalisateur, proposés par des cinéphiles.

**En ligne :** <https://topscineastes.com/>

---

## En deux mots, comment ça marche

Le site est **statique** : GitHub Pages sert des fichiers, sans serveur applicatif. Tout le contenu est assemblé dans le navigateur du visiteur, à partir de trois sources :

1. **Supabase** — la base de données (cinéastes, cinéphiles, tops soumis, commentaires, courants, parties du jeu du photogramme).
2. **`muzard.json` et `cnudde.json`** — deux collections de tops importées à la main, servies comme fichiers.
3. **`portraits/`, `themes/`, `flags/`** — les images conservées dans le dépôt, surtout utiles quand TMDB n'a pas de photo (voir « Les portraits » plus bas).

Il n'y a **ni compilation, ni assemblage** : les fichiers du dépôt sont exactement ceux que reçoit le navigateur. Publier = pousser sur `main`. Seule exception : les pages destinées aux moteurs de recherche, écrites au moment de la publication (voir « Le référencement »).

---

## Les fichiers

### Les pages

| Fichier | Rôle |
|---|---|
| `index.html` + `index.js` | Le site public : index des cinéastes et recherche avancée, fiches, profils, actualités et hommages, statistiques, tops thématiques, « mes tops », comparateur |
| `submit.html` + `submit.js` | L'espace contributeur : profil, avatar, films et cinéastes favoris, présentation, confidentialité |
| `admin.html` + `admin.js` | Le back-office : modération des soumissions, propositions, édition des fiches, courants et associations, statistiques, mur d'accueil, réglages |
| `photogramme.html` + `photogramme.js` | Le jeu du photogramme : préparer une partie, y jouer en direct, voir les résultats |
| `hommages.html` + `hommages.js` | L'adresse à partager pour la section Hommages : elle y conduit aussitôt le visiteur (voir « Quelques choix de conception ») |
| `confidentialite.html`, `mentions-legales.html` | Les deux pages légales. L'adresse de contact et les dates de révision qu'elles affichent se changent dans `_config.yml`, nulle part ailleurs |

### Les fichiers partagés

| Fichier | Rôle | Chargé par |
|---|---|---|
| `config.js` | Adresse et clé publique Supabase, fabrique du client ; clé TMDB du jeu | index, submit, admin, photogramme |
| `utils.js` | Fonctions communes : analyseurs de listes, noms, portraits, erreurs, accessibilité | index, submit, admin, photogramme |
| `shared.js` | Mode sombre (avant le premier affichage), menu du compte, bannières, erreurs globales, détection hors-ligne | toutes les pages, sauf `hommages.html` |
| `accueil.js` | Prépare l'écran d'accueil avant le premier affichage : mur de portraits, retour direct sur une section | index |
| `i18n.js` | Traductions français/anglais et fonction `t()` | index, submit, photogramme |
| `flagsdata.js` | Drapeaux et libellés de pays | index + admin |
| `tops-export.js` | Téléchargement de ses propres tops en Word (`.docx`) ou en PDF, depuis son profil | index |
| `auth-shared.js` | Connexion Supabase mutualisée | submit, admin, photogramme |
| `anti-cadre.js` | Garde-fou contre l'affichage du site dans un cadre | submit, admin, photogramme |
| `contact.js` | Rend l'adresse de contact cliquable sans l'écrire en clair dans le code ; en-tête des pages légales | les 2 pages légales |
| `style.css` | Le style commun, thèmes clair et sombre | toutes les pages, sauf `hommages.html` |
| `pages.css` | Le style propre aux pages destinées aux moteurs de recherche, en plus de `style.css` | ces pages |
| `admin.css`, `photogramme.css` | Le style propre au back-office et au jeu, en plus de `style.css` | admin ; photogramme |
| `sw.js` | Service worker **de retrait** : il ne met plus rien en cache, il efface l'ancien et se désinstalle. Ne le supprimez pas tout de suite, son en-tête explique pourquoi | index |

### Les outils (non publiés)

Jekyll ne publie pas les dossiers commençant par un tiret bas. **Tout le reste est publié**, sauf ce que cite la liste `exclude` de `_config.yml` : un fichier de travail ajouté à la racine doit y être inscrit.

| Fichier | Rôle |
|---|---|
| `_outils/construire-pages.js` | Écrit une page par cinéaste et par courant, et le plan du site, à chaque publication (voir « Le référencement ») |
| `_outils/verifier-json.py` | Contrôle de `muzard.json` et `cnudde.json` |
| `_outils/verifier-i18n.js` | Contrôle des traductions : clé manquante, clé présente dans une seule langue, clé inutilisée |
| `_outils/og-image-capture.js` | Fabrique l'image de partage à partir du site en ligne, avec un titre agrandi. Son en-tête donne le mode d'emploi |
| `_outils/og-image.html` | L'ancien gabarit, qui a servi à fabriquer `og-image-2.png` |

L'image de partage actuelle est `og-image-3.png`, publiée en 2400×1260, sans réduction. Si vous la refaites, **changez son nom de fichier** (`og-image-4.png`…) et reportez-le dans `index.html`, `photogramme.html` et `hommages.html` : Facebook garde en cache ce qu'il a lu pour une adresse donnée, et réécrire un fichier sans le renommer laisse l'ancienne image s'afficher pendant des semaines.

### Les règles de rattachement aux courants

`CLAUDE.md` fixe les règles qui décident du rattachement d'un cinéaste à un courant ou à une catégorie. `JURISPRUDENCE.md` garde les cas et les mesures dont ces règles sont issues. Ni l'un ni l'autre ne sert au fonctionnement du site.

---

## Publier

Poussez sur `main`. L'action « Publier le site » (`publier-le-site.yml`) reconstruit et met en ligne en quelques minutes. Elle tourne aussi chaque nuit, pour que les nouveaux tops arrivent dans les pages destinées à Google. Si elle échoue, la version précédente du site reste en ligne.

Elle suppose un réglage, fait une fois pour toutes : **Settings > Pages > Source : GitHub Actions**.

**Vous n'avez aucun numéro de version à incrémenter.** Le `?v=…` des balises `<script>` et `<link>` est calculé automatiquement par Jekyll à partir de l'heure de construction (`_config.yml`). Chaque publication produit un numéro neuf, donc les visiteurs de retour reçoivent toujours les fichiers à jour.

> Plusieurs envois rapprochés ne se gênent pas : les mises en ligne passent l'une après l'autre.

---

## Le référencement

Google ignore ce qui suit le `#` d'une adresse : pour lui, le site n'avait qu'une page. À chaque publication, `_outils/construire-pages.js` lit donc la base et écrit de vraies pages : `cineastes/robert-bresson.html`, `courants/feks.html`, les listes alphabétiques, et un `sitemap.xml` complet. **Elles ne sont pas dans le dépôt** et ne se modifient pas à la main.

- Seuls les cinéastes qui ont au moins un top ont une page.
- Les pages ne nomment aucun cinéphile et ne montrent aucun contenu sensible.
- La base est lue une fois par jour. Pour y faire entrer un changement tout de suite : onglet **Actions**, **Publier le site**, **Run workflow**.
- L'adresse d'une page vient du nom : renommer un cinéaste ou un courant change son adresse.
- Le plan du site est annoncé dans `robots.txt` et déclaré dans Google Search Console.
- L'adresse du site (`https://topscineastes.com/`) est écrite dans `index.html`, `photogramme.html`, `hommages.html`, `robots.txt`, `sitemap.xml`, `_outils/construire-pages.js` et `_outils/og-image-capture.js`. Le domaine, lui, se règle dans **Settings > Pages > Custom domain** ; l'ancienne adresse `straubien.github.io/tops-cineastes/` y renvoie.

---

## Les portraits

Sur une fiche, la photo de TMDB passe en premier ; le site ne cherche dans `portraits/` que si elle manque. Certaines vignettes font l'inverse et préfèrent le portrait du dépôt.

**Nommez toujours un nouveau fichier avec le prénom : `portrait-Nom, Prénom.jpg`.** C'est la seule forme qui ne se trompe jamais de personne.

| Cas | Nom du fichier |
|---|---|
| Règle générale | `portrait-Mann, Michael.jpg` |
| Nom sans prénom (forme ancienne, encore la plus répandue) | `portrait-Akerman.jpg` |
| Nom à trait d'union : pas de majuscule après le trait | `portrait-Henning-jensen, Astrid.jpg` |
| « Jr. » et « Sr. » restent avec le nom de famille | `portrait-Parks Jr..jpg` |
| Second homonyme exact, `CLARK (II), Larry` | `portrait-Clark, Larry (II).jpg` |
| Duo | un fichier par membre ; avec le prénom s'ils portent le même nom |

**Quand plusieurs cinéastes portent le même nom de famille**, un fichier sans prénom, comme `portrait-Lynch.jpg`, conviendrait à tous. La table `TC_PORTRAITS_PARTAGES`, dans `utils.js`, dit donc à qui il appartient : David LYNCH l'obtient, Jennifer LYNCH non. Si vous ajoutez à l'index un cinéaste dont le nom est déjà pris par un fichier sans prénom, complétez cette table ou, mieux, renommez le fichier avec le prénom.

> ⚠️ **Avant de renommer ou de supprimer un portrait**, vérifiez que le mur d'accueil ne s'en sert pas. Il cite les fichiers par leur nom à deux endroits : le mur par défaut, dans `style.css` (cherchez `.splash-mur`), et la liste réglée dans le back-office, onglet **Mur d'accueil**.

---

## Les contrôles automatiques

Deux contrôles tournent à chaque envoi. **Aucun ne bloque la mise en ligne** : GitHub Pages publie en parallèle. Ils vous préviennent par courriel si quelque chose casse.

| Contrôle | Se déclenche sur | Ce qu'il vérifie |
|---|---|---|
| `verifier-les-json.yml` | `muzard.json`, `cnudde.json` | Structure des fichiers, chute du nombre de tops, numéro de version oublié |
| `verifier-le-js.yml` | les `.js`, les `.html`, les tests, les outils, `package.json` | Erreurs probables dans le code, les tests et les traductions |

### Les lancer chez vous

Une seule fois, pour installer les outils :

```bash
npm install
```

Ensuite, quand vous voulez :

```bash
npm run lint       # relit le code et signale les erreurs probables
npm test           # lance les tests
npm run i18n       # contrôle les traductions
npm run verifier   # les trois d'affilée
```

`node_modules/` est ignoré par Git : ces outils ne partent jamais en ligne.

### Ce que le linter vérifie — et ce qu'il ne vérifie pas

`eslint.config.mjs` n'active **que des règles de correction** : variable déclarée deux fois, code inaccessible, `=` écrit à la place de `==`, comparaison avec `NaN`…

Il n'y a **aucune règle de style** (indentation, guillemets, points-virgules), volontairement : elles produiraient un écart de plusieurs milliers de lignes sur le code existant, sans rien apporter. **N'en ajoutez pas.**

Le fichier déclare aussi la liste des fonctions partagées entre fichiers. **Si vous ajoutez une fonction dans `utils.js` et l'appelez depuis `index.js`, ajoutez son nom dans `globauxDuProjet`** — sinon le linter la signalera comme inconnue.

### Avertissements connus (8)

`npm run lint` affiche 8 avertissements `require-atomic-updates`, qui ne font pas échouer le contrôle. Ils signalent une variable modifiée après une attente réseau :

- `admin.js` : `_dashCacheTs`, `_dashRendering`, `contribId`, `parsedFilms`, `commentsAdminLoaded`, `_statsRepere`
- `index.js` : `_thParsedFilms`, `mtCourantSelectedCineaste`

Ils n'ont pas été examinés un par un. Les cas équivalents dans `submit.js` l'ont été, et corrigés (voir « conditions de course » plus bas).

### Les tests

`_tests/utils.test.js` couvre les fonctions les plus fragiles de `utils.js` : celles qui lisent du texte saisi par des humains, dans des formats imprévisibles.

- l'analyseur de listes (`parseTopsBrut`) : séparateurs, années, lignes non reconnues, bornes de dates ;
- la résolution des noms et des portraits ;
- la distinction entre panne réseau (à rejouer) et refus de droits (à ne jamais rejouer) ;
- la neutralisation du HTML dans les présentations.

**Prenez l'habitude** : chaque fois qu'un contributeur vous signale une liste mal analysée, ajoutez-en un cas dans ce fichier. La suite se construira toute seule, à partir de vrais problèmes.

`_tests/duos.test.js` couvre les duos de cinéastes, et surtout l'**aller-retour** entre les deux fonctions inverses de `utils.js` : `tcComposerDuo`, qui écrit le nom d'un duo à partir des deux membres saisis dans « Proposer un cinéaste », et `tcDuoMembres`, qui le relit sur les fiches. Si l'une écrivait ce que l'autre ne sait pas relire, la fiche s'afficherait avec un seul portrait et des dates fausses — **sans la moindre erreur à l'écran**. D'où des tests qui vérifient le cycle complet plutôt que chaque fonction à part. Le fichier contrôle aussi que les noms à minuscule (`McCAREY`, `DeMILLE`, `St. CLAIR`) ne sont jamais pris pour des duos.

`_tests/homonymes.test.js` couvre les **homonymes** — deux cinéastes du même nom. La colonne `nom` est unique et sert de clef partout (tops, commentaires, favoris, JSON, portraits) : le second homonyme porte donc un suffixe d'unicité, `CLARK (II), Larry`. Ce suffixe est un **jeton technique** : `tcNomNu` le retire de tout affichage et de tout tri, et c'est ce que les tests vérifient — y compris qu'il ne mange jamais une parenthèse qui fait partie du nom, comme celle de `MEDVEDKINE (Groupes)`.

> **Si vous ajoutez un homonyme** : donnez-lui le suffixe suivant, `(II)` puis `(III)`, accolé au nom de famille — `CLARK (II), Larry`. L'année de naissance est admise aussi, `CLARK (1948), Larry`. Le site s'occupe du reste : il masque le suffixe, range les homonymes côte à côte, et ajoute l'année de naissance là où le nom paraît seul. Pour sa photo, voir « Les portraits ».

`_tests/construire-pages.test.js` couvre les pages destinées aux moteurs de recherche : adresses sans doublon, titres de films rapprochés, aucun nom de cinéphile ni contenu sensible.

Trois fichiers plus courts complètent la suite :

- `_tests/favoris-noms.test.js` : le nom court d'un duo, tel que les cinéphiles l'écrivent dans leurs favoris ;
- `_tests/rattachements-courants.test.js` : l'ordre chronologique des courants d'un cinéaste, sans limite de nombre, et le masquage des contenus sensibles ;
- `_tests/i18n-dates.test.js` : des dates qui suivent la langue choisie, sans jamais être ambiguës en anglais.

`_tests/_charger.js` charge un fichier du site dans un bac à sable, avec juste assez de faux navigateur pour qu'il s'exécute. **Aucun changement n'est demandé au code du site.**

> **Pas encore couverts** : `parseFilmStr` et `tcResoudreCineaste` vivent dans `index.js`, qui exécute beaucoup de code de navigateur au chargement et ne peut pas être chargé tel quel dans un test. Les déplacer dans `utils.js` les rendrait testables — c'est une bonne idée pour plus tard.

---

## Les identifiants Supabase

Ils sont dans `config.js`, en clair, et **c'est normal** : la clé `anon` est publique par conception. Ce qui protège les données, ce sont les règles d'accès (RLS) définies côté Supabase, pas le secret de cette clé.

Le contrôle des droits d'administration se fait à **deux** endroits, et le second seul compte vraiment :

1. côté site, la fonction `onLogin` de `admin.js` (`if(!res.data.is_admin)`) — pour l'affichage ;
2. côté Supabase, dans les règles RLS — **c'est la vraie barrière**.

---

## Ce qu'il ne faut pas toucher

| Élément | Pourquoi |
|---|---|
| `alt=""` sur les portraits | C'est correct : le nom du cinéaste est juste à côté en texte. Un texte alternatif le ferait lire deux fois par un lecteur d'écran. |
| `shared.js` et `accueil.js` chargés **sans** `defer` | Volontaire : ils agissent avant le premier affichage. Le premier applique le mode sombre, pour éviter un éclair blanc ; le second évite que le mur d'accueil s'installe sous les yeux du visiteur. |
| Aucun script écrit directement dans une page | La règle de sécurité des pages (`script-src 'self'`) le refuse, sans message pour le visiteur. Tout script va dans un fichier `.js`. |
| Les tris `localeCompare(…, 'fr')` | L'index est un index de noms propres : changer l'ordre alphabétique avec la langue désorienterait plus qu'autre chose. |
| Les dates de `admin.js` en `fr-FR` | Le back-office est en français et le restera : les deux administrateurs sont francophones. |
| `font-weight: normal` sur `.logo` et `.list-letter` | Ces éléments sont des `<h1>` et `<h2>`, gras par défaut. Sans ces deux lignes, la police d'affichage serait faussement graissée. |
| Les règles de style dans le linter | Voir plus haut. |

---

## Quelques choix de conception

**Les films « vus mais non classés ».** Un top peut comporter une partie sans numérotation : des films vus, que le cinéphile n'a pas voulu classer. Un top entier peut être de cette nature, ou seulement une section placée après la partie numérotée. Ces films vivent dans le **même tableau `films`** que les autres, marqués d'un drapeau `nc: true` et privés de `rang` :

```json
{ "rang": 1, "titre": "L'Intendant Sansho", "annee": 1954 }
{ "titre": "La Rue de la honte", "annee": 1956, "nc": true }
```

Ce choix n'est pas anodin : **toutes les statistiques du site parcourent `films` ou lisent `films.length`**. Un second tableau aurait obligé à reprendre une quarantaine de calculs, un par un ; le drapeau les laisse tous justes sans y toucher, et les tops existants, qui n'ont pas de `nc`, ne changent pas d'un iota. C'est la même logique que la numérotation : elle vient de compteurs CSS, jamais du champ `rang`, donc une classe `tc-nc` sur la ligne suffit à la faire disparaître.

Côté saisie, une case à cocher dévoile une seconde zone de texte. Les deux zones sont réunies en un seul texte par une **ligne-repère** (`--- vus mais non classés ---`), que `parseTopsBrut` sait relire : les éditeurs à une seule zone (modification d'une soumission, back-office) font ainsi l'aller-retour sans rien perdre. Cette ligne-repère est volontairement exigeante sur les mots — un simple `---` décoratif collé au milieu d'une liste ne doit pas basculer la moitié d'un top en « non classé » à l'insu de la personne.

**Les associations de catégories et de courants.** Dans le back-office, l'onglet **Associations** range sous une catégorie les courants, ou les autres catégories, qu'elle contient. Ces liens dessinent la vue « Par catégorie » de la chronologie, dans les Statistiques. Ils sont enregistrés sur la ligne de la catégorie (colonne `associes` de la table `courants`) et **ne rattachent aucun cinéaste** : les rattachements vivent à part, dans la table `cineaste_courant`. Le back-office refuse les boucles (A dans B, et B dans A), et une catégorie sans association n'apparaît pas dans cette vue.

**Une page à part pour partager « Hommages ».** Dans le site, la section a pour adresse `#hommages`. Mais Facebook ignore ce qui suit le `#` : partager cette adresse-là afficherait l'aperçu de la page d'accueil. **Le lien à partager est donc <https://topscineastes.com/hommages.html>**, qui porte son propre aperçu et conduit aussitôt à la section.

**Le jeu ne connaît pas les réponses.** Pendant une partie, les titres attendus ne sont pas envoyés au navigateur des joueurs : c'est la base qui compare chaque proposition (`jeu_repondre`), et c'est son horloge qui fait foi pour tout le monde.

**Conditions de course dans les enregistrements.** Les formulaires de `submit.js` figent l'identifiant du contributeur *avant* l'attente réseau et vérifient qu'il y a toujours un profil en mémoire *après*. Sans ça, une déconnexion pendant un enregistrement — particulièrement pendant l'envoi d'un avatar, qui peut durer 40 s — provoquait une erreur.

**Panne ≠ résultat vide.** `supabase-js` ne rejette jamais ses promesses : une requête en échec résout normalement, avec `{ data: null, error }`. Un code qui ne lit que `data` confond donc « le serveur est en panne » et « il n'y a rien à afficher ». `tcSbError` (dans `utils.js`) transforme l'erreur en exception, pour qu'elle ne puisse pas être ignorée.

**Ajout non rejoué, modification rejouée.** Dans `submit.js` et « mes tops », un `INSERT` n'est jamais relancé automatiquement (il créerait un doublon si la réponse s'est perdue), alors qu'un `UPDATE`, idempotent, l'est.

**Requêtes en parallèle.** Supabase plafonne chaque réponse à 1 000 lignes. Les quelque 12 000 tops et 4 000 cinéastes (décembre 2026) demandent donc plusieurs requêtes : elles sont lancées **toutes en même temps** après un comptage préalable, au lieu de s'attendre. Si le comptage échoue, le code retombe sur l'ancien enchaînement, plus lent mais correct.

**Ne télécharger que le nécessaire.** Au démarrage, le site lit seulement qui a fait un top sur qui et combien de films il contient (vue `tops_couverture`) ; les listes de films n'arrivent qu'à l'ouverture d'une fiche ou d'un profil. Avant de relire une grande liste, il demande aussi à la base si elle a changé (fonction `tc_reperes`) et garde sa copie si ce n'est pas le cas. Si ce repère manque, il relit tout, comme avant.

---

## Audit

Un audit technique a été mené en septembre 2026. Les commentaires du code renvoient à ses numéros de constat (`B-01`, `B-29`…) et d'action (`A-002`, `A-057`…).
