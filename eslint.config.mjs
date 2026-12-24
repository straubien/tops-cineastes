// ─────────────────────────────────────────────────────────────────────────
//  Controle automatique du JavaScript — TOPS / CINEASTES
//
//  UNIQUEMENT des regles de CORRECTION : chacune signale du code qui a de
//  fortes chances d'etre un vrai defaut.
//
//  AUCUNE regle de style (indentation, guillemets, points-virgules) : elles
//  produiraient un ecart de plusieurs milliers de lignes sur le code
//  existant, sans rien apporter. Ne les activez pas.
//
//  Lancer :  npm run lint
//  Cf. audit B-30, actions A-053 a A-056.
// ─────────────────────────────────────────────────────────────────────────

// Les fichiers sont charges les uns apres les autres par les pages HTML :
// ils partagent une seule portee globale. On declare donc ici les noms
// definis dans un fichier et utilises dans un autre, sinon `no-undef`
// signalerait des centaines de faux positifs.
const globauxDuProjet = {
  // config.js
  TC_SUPABASE_URL: 'readonly', TC_SUPABASE_KEY: 'readonly', tcCreateClient: 'readonly',
  TC_AUTOCOMPLETE_MAX: 'readonly', TC_AVATAR_MAX_SIZE: 'readonly',
  TC_TMDB_KEY: 'readonly',
  // i18n.js
  TC_TRANSLATIONS: 'readonly', t: 'readonly', applyLang: 'readonly', toggleLang: 'readonly',
  tcLocale: 'readonly', tcDate: 'readonly', tcDateCourte: 'readonly', tcDateHeure: 'readonly',
  // shared.js
  toggleDark: 'readonly', tcShowBanner: 'readonly', tcHideBanner: 'readonly',
  tcTexte: 'readonly', tcMenuCompte: 'readonly', tcMemoVisite: 'readonly',
  tcEnteteMembre: 'readonly', tcOublierMembre: 'readonly',
  tcHandleGlobalError: 'readonly', tcUpdateOnlineBanner: 'readonly',
  // flagsdata.js
  TC_FLAGS: 'readonly', TC_FLAGS_HISTORIQUES: 'readonly', tcFlagHtml: 'readonly',
  tcCountryLabel: 'readonly', tcCountrySelectOptions: 'readonly',
  // auth-shared.js
  showError: 'readonly', tcLogin: 'readonly', tcSyncAuthHashOnPopstate: 'readonly',
  // utils.js
  escapeHtml: 'readonly', toTitleCase: 'readonly', getInitiales: 'readonly',
  formatContribName: 'readonly', formatContribNamePlain: 'readonly', getAvatarFilename: 'readonly',
  normStr: 'readonly', tcLocalPortraitPath: 'readonly', tcLocalPortraitCandidates: 'readonly',
  tcLocalPortraitDuoCandidates: 'readonly', tcDuoMembres: 'readonly', tcDuoCourt: 'readonly',
  tcComposerDuo: 'readonly',
  TC_RE_SUFFIXE_HOMONYME: 'readonly', tcNomNu: 'readonly',
  tcSuffixeHomonyme: 'readonly', tcComparerNoms: 'readonly',
  tcProposalPhotoImg: 'readonly', tcIsAuthError: 'readonly', tcNotifyAuthExpired: 'readonly',
  tcSbError: 'readonly', tcIsTransientNetworkError: 'readonly', tcLoadAllCineastes: 'readonly',
  tcChargerPageCineastes: 'readonly', tcLoadAllCineastesSequentiel: 'readonly',
  TC_CINEASTES_COLONNES: 'readonly', tcLoadCourants: 'readonly', tcCourantLabel: 'readonly',
  tcCourantLabelFromName: 'readonly', tcCourantFlagHtml: 'readonly', tcCourantYears: 'readonly',
  tcCourantIds: 'readonly', tcCourantType: 'readonly', tcCourantTypeFromName: 'readonly',
  tcCourantAdulte: 'readonly',
  _TC_COURANTS_CACHE: 'writable',
  // Lecture des rattachements cineaste -> courant par la table de liaison
  // « cineaste_courant » (une ligne par rattachement, avec son rang), et repli
  // sur les anciennes colonnes courant..courant4 tant qu'elles existent.
  TC_CINEASTES_SELECT: 'readonly', TC_CINEASTES_SELECT_HERITE: 'readonly',
  tcLiaisonCourantsAbsente: 'readonly', tcLiensEnIds: 'readonly',
  tcMettreEnFormeLiens: 'readonly', tcPageCineastesBrute: 'readonly',
  // Contenus sensibles : masques par defaut sur tout le site public, rendus
  // visibles par « Mon profil > Confidentialite ». flagsdata.js les interroge
  // pour remplacer un drapeau sensible par une pastille neutre, et admin.js
  // les autorise des son chargement (le back-office voit tout).
  tcSensibleAutoriser: 'readonly', tcSensibleAutorise: 'readonly',
  tcLirePreferenceSensible: 'readonly',
  TC_PAYS_SENSIBLES: 'readonly', tcPaysSensible: 'readonly',
  tcTitreDrapeauMasque: 'readonly', tcCourantVisible: 'readonly',
  // Texte de présentation d'une entrée du catalogue (colonnes
  // courants.description_fr / description_en), lu fiche par fiche.
  tcPresentationCourant: 'readonly', tcPresentationLangue: 'readonly',
  _TC_PRESENTATIONS: 'writable',
  // Catalogue des TYPES d'entrée (table « courant_types »), défini dans utils.js
  TC_TYPES_DE_BASE: 'readonly', tcLoadCourantTypes: 'readonly',
  tcCourantTypesListe: 'readonly', tcCourantTypeLabel: 'readonly',
  tcCourantTypeFamille: 'readonly', tcCourantTypeCle: 'readonly',
  _TC_TYPES_CACHE: 'writable',
  parseTopsBrut: 'readonly', parseFilmStr: 'readonly', tcMessageLignesIgnorees: 'readonly',
  // Partie « vus mais non classés » d'un top (films comptés, mais non numérotés)
  TC_MARQUEUR_NC: 'readonly', tcEstMarqueurNC: 'readonly', tcFilmNonClasse: 'readonly',
  tcDoitPoserIntertitreNC: 'readonly', tcLibelleNC: 'readonly',
  tcIntertitreNCHtml: 'readonly', tcPoserIntertitreNC: 'readonly',
  tcFilmsVersTexte: 'readonly', tcTexteAvecNC: 'readonly',
  tcRelireTexteEdite: 'readonly',
  formatPresentation: 'readonly', friendlyError: 'readonly', tcFetchWithTimeout: 'readonly',
  tcWithRetryTimeout: 'readonly', tcLireReperes: 'readonly', _TC_SANS_LIAISON: 'readonly', _TC_SANS_PAYS3: 'readonly', tcSafeUrl: 'readonly', TC_CONTRIB_COLONNES: 'readonly',
  tcReportErrorToSupabase: 'readonly', createAutocomplete: 'readonly',
  tcRendreActivable: 'readonly', tcAnnoncer: 'readonly', tcFondInerte: 'readonly',
  IntersectionObserver: 'readonly', DocumentFragment: 'readonly',
  tcBarreRoving: 'readonly', tcBarreRovingMaj: 'readonly',
  tcJournalConnexion: 'readonly',
  // Memoire des derniers choix d'un menu deroulant, partagee par le site public
  // et le back-office (cf. utils.js). tcDerniersChoix rend la pile (trois
  // entrees au plus), tcDernierChoix seulement la premiere.
  tcDernierChoix: 'readonly', tcDerniersChoix: 'readonly',
  tcMemoriserChoix: 'readonly', tcSuivreChoix: 'readonly',
  // Reconnait une session d'invite du Jeu du photogramme (cf. utils.js).
  tcEstInvite: 'readonly',
  // tops-export.js — telechargement de ses tops en Word (.docx) ou en PDF.
  // Seuls noms appeles depuis index.js : le reste du fichier lui est interne.
  tcExportTops: 'readonly', tcExportTopsPossible: 'readonly',
  // bibliotheque externe (jsDelivr)
  supabase: 'readonly'
};

export default [
  {
    files: ['*.js'],
    languageOptions: {
      // async/await est utilise dans index.js, admin.js et submit.js : il
      // faut donc au moins ES2017. On declare 2022, sans consequence.
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: Object.assign({
        window: 'readonly', document: 'readonly', console: 'readonly',
        localStorage: 'readonly', sessionStorage: 'readonly', navigator: 'readonly',
        location: 'readonly', history: 'readonly', performance: 'readonly',
        setTimeout: 'readonly', clearTimeout: 'readonly',
        setInterval: 'readonly', clearInterval: 'readonly',
        fetch: 'readonly', Promise: 'readonly', Set: 'readonly', Map: 'readonly',
        AbortController: 'readonly', Image: 'readonly', FileReader: 'readonly',
        MutationObserver: 'readonly', IntersectionObserver: 'readonly',
        caches: 'readonly', self: 'readonly', URL: 'readonly', Blob: 'readonly',
        Intl: 'readonly', alert: 'readonly', confirm: 'readonly', prompt: 'readonly',
        getComputedStyle: 'readonly', requestAnimationFrame: 'readonly',
        Event: 'readonly', CustomEvent: 'readonly', FormData: 'readonly',
        // photogramme.js tire de `crypto` le nom de fichier d'un
        // photogramme : c'est lui qui rend l'adresse de l'image
        // indevinable avant le depart de la partie.
        crypto: 'readonly'
      }, globauxDuProjet)
    },
    rules: {
      // builtinGlobals:false — sans cette option, une fonction declaree
      // ci-dessus comme globale du projet ET definie dans son fichier serait
      // signalee a tort. On ne veut que les VRAIES redeclarations locales.
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-undef': 'error',            // nom utilise mais jamais defini (faute de frappe)
      'no-dupe-keys': 'error',        // meme cle deux fois dans un objet
      'no-dupe-args': 'error',        // meme parametre deux fois
      'no-dupe-else-if': 'error',     // meme condition deux fois dans un if/else if
      'no-duplicate-case': 'error',   // meme cas deux fois dans un switch
      'no-unreachable': 'error',      // code place apres un return : jamais execute
      'no-cond-assign': 'error',      // « = » ecrit a la place de « == » dans un if
      'no-func-assign': 'error',      // fonction ecrasee par une valeur
      'no-self-assign': 'error',      // x = x
      'no-sparse-arrays': 'error',    // [1, , 2] : trou involontaire
      'use-isnan': 'error',           // comparaison avec NaN, qui est toujours fausse
      'valid-typeof': 'error',        // typeof mal orthographie
      'no-compare-neg-zero': 'error',
      'no-unsafe-negation': 'error',
      'no-unsafe-finally': 'error',
      'no-async-promise-executor': 'error',
      'no-constant-binary-expression': 'error',
      // allowProperties:true — sans cette option, la regle signale toute
      // ecriture de PROPRIETE apres une attente (par ex. listEl.innerHTML),
      // ce qui donne 14 faux positifs ici : un element du DOM recupere en
      // variable locale ne peut pas changer pendant l'attente. On ne garde
      // que les reaffectations de VARIABLES, ou le risque est reel.
      'require-atomic-updates': ['warn', { allowProperties: true }],
      'no-empty': ['warn', { allowEmptyCatch: true }]
    }
  },
  {
    // Le service worker s'execute dans un contexte different du site.
    files: ['sw.js'],
    languageOptions: { globals: { self: 'readonly', caches: 'readonly', fetch: 'readonly', URL: 'readonly', Promise: 'readonly' } }
  },
  {
    // Les tests tournent dans Node, pas dans un navigateur.
    files: ['_tests/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { require: 'readonly', module: 'readonly', __dirname: 'readonly', console: 'readonly', process: 'readonly' } }
  }
];
