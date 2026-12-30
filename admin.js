// ═══════════════════════════════════════════════════════════════
// CONFIG SUPABASE
// ═══════════════════════════════════════════════════════════════
var sb = tcCreateClient();

var currentUser = null;
var currentContributor = null;
var DATA = null;
var cineastesIndex = [];
var selectedCineaste = null;
var parsedFilms = null;

// ═══════════════════════════════════════════════════════════════
// NOTIFICATIONS (confirmation de chaque action / erreurs visibles)
// Réutilise la bannière fixe partagée définie dans shared.js
// (tcShowBanner / tcHideBanner) pour ne dépendre d'aucun conteneur HTML.
// Objectif : aucune action Supabase ne doit rester sans retour visible.
// ═══════════════════════════════════════════════════════════════
var _adminNoticeTimer = null;
function showAdminNotice(msg, ok){
  tcShowBanner('tc-admin-notice', msg, ok ? '#1a6b3a' : '#b3261e');
  clearTimeout(_adminNoticeTimer);
  _adminNoticeTimer = setTimeout(function(){ tcHideBanner('tc-admin-notice'); }, ok ? 4000 : 7000);
}

// ── ERREURS DU BACK-OFFICE ──────────────────────────
// Un message brut de la base ne dit rien d'utile :
//   « new row violates row-level security policy for table "tops" »
// Le detail technique part dans la console du navigateur, ou il reste
// consultable pour le diagnostic ; l'ecran ne recoit qu'une phrase claire,
// produite par friendlyError (action A-101).
//
// « cible » vaut soit un element de la page, soit rien : dans ce cas le
// message passe par le bandeau d'alerte du back-office.
function admErreur(cible, err, contexte){
  var brut = (err && err.message) ? err.message : String(err == null ? '' : err);
  console.error('[admin] ' + (contexte || 'erreur') + ' : ' + brut, err);
  var phrase = friendlyError(err);
  if(cible && cible.style){
    cible.textContent = phrase;
    cible.style.display = 'block';
  } else {
    showAdminNotice(phrase, false);
  }
  return phrase;
}

// Une fonction SQL appelée alors qu'elle n'est pas (ou pas encore) en base :
// c'est le seul échec qui mérite un message à lui, parce qu'il dit quoi faire.
// « Fonction introuvable » prend trois formes selon le chemin emprunté — le
// nom dans le message de PostgREST, son cache de schéma, ou le « does not
// exist » de PostgreSQL —, d'où les trois reconnaissances.
// Le reste des erreurs repart par friendlyError, comme partout ailleurs.
function messageRpcAbsent(err, nomFonction, fichierSql){
  var brut = (err && err.message) ? err.message : String(err == null ? '' : err);
  if(brut.indexOf(nomFonction) !== -1 || /schema cache/i.test(brut) || /does not exist/i.test(brut)){
    return 'La fonction SQL « ' + nomFonction + ' » est introuvable — exécutez d\'abord '
      + fichierSql + ' dans l\'éditeur SQL Supabase.';
  }
  return friendlyError(err);
}

// Une ligne de récapitulatif chiffrée, dans les fenêtres de confirmation des
// suppressions : « · 1 notification supprimée » plutôt que « · 1
// notification(s) supprimée(s) ». Un décompte qu'on relit à voix haute avant
// d'appuyer sur un bouton irréversible mérite d'être écrit en français.
function admLigneCompte(n, singulier, pluriel){
  return '· ' + n + ' ' + (n === 1 ? singulier : pluriel);
}

// ── MESSAGERIE CINÉPHILE ──────────────────────────────────────
// Crée une notification pour un cinéphile lorsqu'une de ses propositions
// (cinéaste, courant) ou un de ses tops soumis est validé côté back-office.
// Best-effort : si la table `notifications` n'existe pas encore, on ignore
// l'erreur pour ne jamais bloquer la validation.
function admCreateNotification(payload){
  if(!payload || !payload.recipient_contributor_id) return;
  try {
    tcWithRetryTimeout(function(){ return sb.from('notifications').insert(payload); }, { retries: 0 })
      .then(function(){}, function(){});
  } catch(e){}
}

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
var _adminAuthResolved = false;
function hideAdminLoading(){
  if(_adminAuthResolved) return;
  _adminAuthResolved = true;
  var el = document.getElementById('section-loading');
  if(el) el.style.display = 'none';
}

// CORRECTIF BUG A : le bandeau "Vérification de la session..." est caché par défaut
// (display:none dans le HTML). On ne l'affiche que si la vérification dépasse 500ms,
// pour éviter le flash à chaque ouverture avec une session déjà valide.
var _showLoadingTimer = setTimeout(function(){
  if(!_adminAuthResolved){
    var el = document.getElementById('section-loading');
    if(el) el.style.display = '';
  }
}, 500);

// Filet de sécurité : si getSession() ne se résout pas en 10s (token JWT bloqué),
// on affiche le formulaire de connexion plutôt que de rester bloqué indéfiniment.
var _loadingSafety = setTimeout(function(){
  if(_adminAuthResolved) return;
  console.error('admin: timeout de sécurité (10s) sur getSession()');
  hideAdminLoading();
  document.getElementById('section-login').style.display = 'block';
}, 10000);
(async function(){
  var session = (await sb.auth.getSession()).data.session;
  // Un invité du Jeu du photogramme a une session anonyme, rangée au même
  // endroit que les autres. Le back-office n'est pas pour lui : la base lui
  // refuserait tout, mais autant ne pas lui montrer le tableau de bord en
  // train d'échouer. Cf. tcEstInvite dans utils.js.
  if(tcEstInvite(session)) session = null;
  clearTimeout(_loadingSafety);
  clearTimeout(_showLoadingTimer); // CORRECTIF BUG A : annule l'affichage tardif si auth rapide
  if(session){ hideAdminLoading(); await onLogin(session.user); }
  else { hideAdminLoading(); document.getElementById('section-login').style.display = 'block'; }
  sb.auth.onAuthStateChange(async function(ev, sess){
    if(tcEstInvite(sess)) return;   // invité du jeu : voir juste au-dessus
    if(ev === 'SIGNED_IN' && sess){
      // Évite un rechargement complet (et le flash associé) si l'admin déjà
      // connecté reçoit un SIGNED_IN redondant (retour d'onglet, refresh…).
      if(currentContributor && currentUser && sess.user && currentUser.id === sess.user.id){
        hideAdminLoading();
        return;
      }
      hideAdminLoading();
      await onLogin(sess.user);
    }
    if(ev === 'SIGNED_OUT'){ hideAdminLoading(); onLogout(); }
    if(ev === 'TOKEN_REFRESHED' && sess && currentUser){ currentUser = sess.user; }
  });
})();

// ── LE BACK-OFFICE VOIT TOUT ──────────────────────────────────────────────
// Les contenus sensibles — la catégorie « cinéma pornographique », le drapeau
// du Troisième Reich — sont masqués PAR DÉFAUT sur le site public, et rendus
// visibles compte par compte (« Mon profil > Confidentialité »). Ici, jamais :
// modérer suppose de voir ce que l'on modère, et un éditeur de rattachements qui
// masquerait un rattachement le SUPPRIMERAIT au prochain enregistrement, en
// réécrivant la liste sans lui. L'autorisation est donc posée une fois pour
// toutes, avant la moindre lecture.
tcSensibleAutoriser(true);

function loadAllCineastesAdmin(offset, pageSize){
  return tcLoadAllCineastes(sb, offset, pageSize);
}

tcWithRetryTimeout(function(){ return loadAllCineastesAdmin(0, 1000); }).then(function(rows){
  rows = rows || [];
  DATA = { cineastes: rows };
  cineastesIndex = rows.map(function(c){ return c&&c.nom; }).filter(function(n){ return typeof n==='string'; });
  if(currentUser){
    renderDashboard();
    populateContribSelect();
    // Les places proposées se lisent sur la fiche : les cartes dessinées avant
    // l'arrivée de l'index sont refaites, sans rien relire.
    if(_courantRows && _courantFilter === 'pending') renderCourantProposals(_courantRows);
  }
});

// Catalogue des courants (id -> libellés FR/EN), nécessaire pour afficher les
// courants déjà affectés à un cinéaste dans l'onglet "Gérer les courants".
tcWithRetryTimeout(function(){ return tcLoadCourants(sb); }).catch(function(){ return []; });

// Catalogue des TYPES d'entrée (clé -> libellés + famille). Huit lignes,
// lues au démarrage : les statistiques et les sélecteurs de rattachement s'en
// servent sans attendre l'ouverture de l'onglet « Gestion des courants ».
// Un échec est sans conséquence : utils.js retombe sur les deux types d'origine.
tcWithRetryTimeout(function(){ return tcLoadCourantTypes(sb); }).catch(function(){ return []; });

// ═══════════════════════════════════════════════════════════════
// AUTH
// ═══════════════════════════════════════════════════════════════
document.getElementById('btn-login').addEventListener('click', login);
document.getElementById('btn-logout').addEventListener('click', function(){ sb.auth.signOut(); });
document.getElementById('btn-dark').addEventListener('click', toggleDark);

['login-email','login-password'].forEach(function(id){
  document.getElementById(id).addEventListener('keydown', function(e){
    if(e.key === 'Enter') login();
  });
});

// La logique partagée (validation, appel Supabase, affichage erreur)
// vit dans auth-shared.js (tcLogin / showError) pour éviter la
// duplication avec submit.html.
function login(){
  return tcLogin(sb, {
    noFields: 'Veuillez remplir les deux champs.',
    connecting: 'Connexion…',
    loginBtn: 'Se connecter',
    loginError: 'Email ou mot de passe incorrect.'
  });
}

async function onLogin(user){
  currentUser = user;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){ return sb.from('contributors').select(TC_CONTRIB_COLONNES).eq('auth_id', user.id).single(); });
  } catch(err){
    // Échec réseau/timeout pendant le chargement du profil : on ne laisse
    // jamais l'écran bloqué. On réaffiche le login avec un message explicite.
    console.error('onLogin: échec du chargement du profil contributeur:', err);
    currentUser = null;
    hideAdminLoading();
    document.getElementById('section-login').style.display = 'block';
    showError('Connexion établie, mais le profil n\'a pas pu être chargé (problème réseau). Rechargez la page et réessayez.');
    return;
  }
  if(res.error || !res.data){
    // .single() renvoie une erreur si aucun profil : distinguer réseau vs. absence.
    if(res.error && tcIsTransientNetworkError(res.error)){
      currentUser = null;
      hideAdminLoading();
      document.getElementById('section-login').style.display = 'block';
      showError('Le profil n\'a pas pu être chargé (problème réseau). Rechargez la page et réessayez.');
      return;
    }
    showError('Compte non lié à un profil contributeur.');
    await sb.auth.signOut();
    return;
  }
  if(!res.data.is_admin){
    showError('Accès refusé : droits d\'administration requis.');
    await sb.auth.signOut();
    return;
  }
  currentContributor = res.data;

  document.getElementById('section-login').style.display = 'none';
  document.getElementById('section-admin').style.display = 'block';
  document.getElementById('header-user').style.display = 'block';
  document.getElementById('btn-logout').style.display = 'block';
  var ongletDemande = location.hash.slice(1);
  document.getElementById('header-name').textContent = res.data.display_name;

  // Blocage temporaire des validations : la section de réglage n'apparaît pas
  // à celui que le blocage vise, et le rappel en tête de page n'apparaît qu'à
  // celui qui l'a posé, tant qu'il court.
  initReglagesVerrou();
  loadReglagesVerrou();

  renderDashboard();
  populateContribSelect();
  loadSubmissions();
  loadProposals();
  startDashboardAutoRefresh();
  startStatsAutoRefresh();
  if(!admOuvrirOnglet(ongletDemande)) admOuvrirOnglet('dashboard');
}

// Rafraîchit automatiquement le dashboard pour refléter les changements Supabase
var dashboardRefreshInterval = null;
var isDashboardTabActive = true;
function startDashboardAutoRefresh(){
  if(dashboardRefreshInterval) clearInterval(dashboardRefreshInterval);
  dashboardRefreshInterval = setInterval(function(){
    if(currentUser && isDashboardTabActive && !document.hidden) renderDashboard();
  }, 30000);
}

// Rafraîchit automatiquement l'onglet Statistiques (pas de flux temps réel
// Supabase Realtime : on recalcule périodiquement pendant que l'onglet est
// affiché, plus immédiatement après toute action admin qui change un
// rattachement courant/catégorie — voir refreshStatsIfActive()).
var statsRefreshInterval = null;
var isStatsTabActive = false;
function startStatsAutoRefresh(){
  if(statsRefreshInterval) clearInterval(statsRefreshInterval);
  statsRefreshInterval = setInterval(function(){
    if(currentUser && isStatsTabActive && !document.hidden) renderStats();
  }, 20000);
}

document.addEventListener('visibilitychange', function(){
  if(!document.hidden && currentUser && isDashboardTabActive) renderDashboard();
  if(!document.hidden && currentUser && isStatsTabActive) renderStats();
});

function onLogout(){
  currentUser = null;
  currentContributor = null;
  if(dashboardRefreshInterval){ clearInterval(dashboardRefreshInterval); dashboardRefreshInterval = null; }
  if(statsRefreshInterval){ clearInterval(statsRefreshInterval); statsRefreshInterval = null; }
  document.getElementById('section-login').style.display = 'block';
  document.getElementById('section-admin').style.display = 'none';
  document.getElementById('header-user').style.display = 'none';
  document.getElementById('btn-logout').style.display = 'none';
  if(location.hash !== '#connexion') history.pushState(null, '', '#connexion');
}

tcSyncAuthHashOnPopstate('#dashboard', function(){ return !!currentContributor; });

// ═══════════════════════════════════════════════════════════════
// TABS
// ═══════════════════════════════════════════════════════════════
// Chaque section a son adresse (admin.html#submissions) : un rechargement
// revient où l'on était, et le bouton Retour du navigateur passe d'une section
// à la précédente au lieu de quitter l'administration.
var _admDepuisHistorique = false;
function admBoutonOnglet(clef){
  return /^[a-z-]+$/.test(clef || '') ? document.querySelector('.tab[data-tab="' + clef + '"]') : null;
}
function admOuvrirOnglet(clef){
  var b = admBoutonOnglet(clef);
  if(b) b.click();
  return !!b;
}
function admOngletOuvert(tab){
  var adresse = '#' + tab.getAttribute('data-tab');
  if(!_admDepuisHistorique && location.hash !== adresse) history.pushState(null, '', adresse);
  document.querySelectorAll('.tab').forEach(function(t){
    if(t === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  document.getElementById('adm-menu-titre').textContent = tab.firstElementChild.textContent;
  admMenu(false);
  window.scrollTo(0, 0);
}
function admMenu(ouvert){
  document.getElementById('adm-nav').classList.toggle('ouvert', ouvert);
  document.getElementById('adm-menu-btn').setAttribute('aria-expanded', ouvert ? 'true' : 'false');
}
document.getElementById('adm-menu-btn').addEventListener('click', function(){
  admMenu(this.getAttribute('aria-expanded') !== 'true');
});
window.addEventListener('popstate', function(){
  if(!currentContributor) return;
  _admDepuisHistorique = true;
  admOuvrirOnglet(location.hash.slice(1));
  _admDepuisHistorique = false;
});

// Les compteurs de la navigation : ceux que le tableau de bord vient de lire.
function admCompteurs(parOnglet){
  var total = 0;
  document.querySelectorAll('[data-compteur]').forEach(function(el){
    var n = parOnglet[el.getAttribute('data-compteur')] || 0;
    total += n;
    el.textContent = n;
    el.hidden = !n;
  });
  var t = document.getElementById('adm-menu-n');
  t.textContent = total + ' à traiter';
  t.hidden = !total;
}

// ── CE QUE PARTAGENT LES FILES DE MODÉRATION ──────────────────────────────
// Une carte traitée quitte la liste, et la liste reste où elle est : rien
// n'est relu, le défilement et les autres cartes ouvertes ne bougent pas. Le
// focus passe au bouton « Valider » de la carte suivante.
function admRetirerCarte(card, messageVide){
  if(!card || !card.parentNode) return;
  var liste = card.parentNode;
  var suivante = card.nextElementSibling || card.previousElementSibling;
  card.remove();
  if(!liste.children.length){
    liste.innerHTML = '<div class="empty-state">' + messageVide + '</div>';
    return;
  }
  var b = suivante && suivante.querySelector('.btn-approve, .prop-btn-approve');
  if(b) b.focus({ preventScroll: true });
}
// Les boutons d'une carte en attente se tiennent dans son en-tête, à la place
// de la pastille « En attente » que le filtre dit déjà : toujours au même
// endroit, quelle que soit la longueur du top.
function admActionsEnTete(header, actions){
  var pastille = header.querySelector('.submission-status');
  if(pastille) pastille.remove();
  actions.classList.add('en-tete');
  actions.addEventListener('click', function(e){ e.stopPropagation(); });
  header.appendChild(actions);
}
// Une recherche dans l'historique : le nom est d'abord retrouvé dans l'index
// déjà en mémoire (donc sans souci d'accents), et seules les lignes de ces
// cinéastes-là sont demandées à la base.
var ADM_HISTORIQUE = 50;
function admNomsCherches(texte){
  var q = normStr(texte.trim());
  if(q.length < 2) return null;
  return cineastesIndex.filter(function(n){
    if(normStr(n).indexOf(q) !== -1) return true;
    var p = n.split(', ');
    return p.length === 2 && normStr(p[1] + ' ' + p[0]).indexOf(q) !== -1;
  }).slice(0, 40);
}
function admBrancherRecherche(id, charger){
  var el = document.getElementById(id), attente;
  el.addEventListener('input', function(){
    clearTimeout(attente);
    attente = setTimeout(charger, 350);
  });
}
function admRecherche(id){ return document.getElementById(id).value; }
function admMontrerRecherche(id, visible){ document.getElementById(id).hidden = !visible; }
function admNoteHistorique(container, nb, texte){
  if(nb < ADM_HISTORIQUE) return;
  var p = document.createElement('p');
  p.className = 'adm-note-liste';
  p.textContent = 'Les ' + ADM_HISTORIQUE + (texte ? ' premiers résultats. Précisez le nom pour réduire la liste.'
    : ' plus récents. Pour retrouver un élément plus ancien, cherchez le cinéaste.');
  container.appendChild(p);
}

// Une saisie non enregistrée retient la page : fermer l'onglet du navigateur
// ou recharger demande confirmation.
window.addEventListener('beforeunload', function(e){
  if(!currentContributor) return;
  if(document.querySelector('#section-admin .a-modifs') || ficheSlotsModifies()){ e.preventDefault(); e.returnValue = ''; }
});

document.querySelectorAll('.tab').forEach(function(tab){
  tab.addEventListener('click', function(){
    document.querySelectorAll('.tab').forEach(function(t){ t.classList.remove('active'); });
    document.querySelectorAll('.tab-panel').forEach(function(p){ p.classList.remove('visible'); });
    tab.classList.add('active');
    document.getElementById('panel-' + tab.getAttribute('data-tab')).classList.add('visible');
    admOngletOuvert(tab);
    isDashboardTabActive = tab.getAttribute('data-tab') === 'dashboard';
    isStatsTabActive = tab.getAttribute('data-tab') === 'statistiques';
    if(isDashboardTabActive) renderDashboard();
    if(tab.getAttribute('data-tab') === 'comments') loadCommentsAdmin();
    if(tab.getAttribute('data-tab') === 'fiche') initFicheAdmin();
    if(tab.getAttribute('data-tab') === 'thematiques') loadThematicTops();
    if(tab.getAttribute('data-tab') === 'courants') loadCourantProposals();
    // Les TYPES d'abord : le catalogue des courants s'en sert pour remplir
    // ses sélecteurs. Les deux lectures partent en parallèle, et chacune
    // redessine ce qui la concerne quand elle revient.
    if(tab.getAttribute('data-tab') === 'courants-gestion'){ loadCourantTypes();
      loadCourantCatalogue(); }
    if(tab.getAttribute('data-tab') === 'courants-associations') loadCourantAssociations();
    // Onglet « Types d'entrée » : il ne lit que sa propre table.
    if(tab.getAttribute('data-tab') === 'courants-types') loadCourantTypes();
    // Vrai = ouverture de l'onglet : les filtres et les paliers repartent à
    // zéro. Les rafraîchissements automatiques, eux, les conservent.
    if(isStatsTabActive) renderStats(true);
    // L'activite des cinephiles : une seule lecture, gardee deux minutes.
    // Pas de rafraichissement periodique — ces chiffres se comptent en mois,
    // pas en secondes.
    if(tab.getAttribute('data-tab') === 'activite') renderActivite(false);
    if(tab.getAttribute('data-tab') === 'reglages'){ loadReglagesVerrou(); loadReglagesAffiniteFormule(); loadReglagesAffinitePoids(); }
    if(tab.getAttribute('data-tab') === 'mur') loadMurAccueil();
  });
});

// ═══════════════════════════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════════════════════════
// Une soumission arrivée pendant que la page est ouverte : le tableau de bord
// la comptait, la liste ne la montrait pas. La file n'est relue que si le
// compte a changé, et jamais pendant qu'une correction est en cours.
var _admDernierCompte = {};
function admSuivreFiles(n){
  [['submissions', 'submissions-list', allSubmissions, loadSubmissions, _subsPretes],
   ['propositions', 'propositions-list', allProposals, loadProposals, _propsPretes]].forEach(function(f){
    if(!f[4]) return;
    var ici = f[2].filter(function(x){ return x.status === 'pending'; }).length;
    if(n[f[0]] === ici || _admDernierCompte[f[0]] === n[f[0]]) return;
    if(document.querySelector('#' + f[1] + ' .a-modifs')) return;
    _admDernierCompte[f[0]] = n[f[0]];
    f[3]();
  });
}

// ── Files d'attente de modération affichées sur le tableau de bord ──
var DASH_QUEUES = [
  { table: 'submissions',        label: 'Soumissions de tops',  tab: 'submissions' },
  { table: 'cineaste_proposals', label: 'Propositions de cinéastes', tab: 'propositions' },
  { table: 'thematic_tops',      label: 'Tops thématiques',  tab: 'thematiques' },
  { table: 'courant_proposals',  label: 'Propositions de courants',     tab: 'courants' }
];

var DASH_CACHE_TTL = 25000;
var _dashCacheTs = 0;
// Verrou de ré-entrance : renderDashboard() est déclenché par de nombreuses
// sources (login, chargement des cinéastes, auto-refresh 30s, retour d'onglet,
// clics d'onglets, après chaque validation…). Étant asynchrone avec plusieurs
// requêtes réseau, deux exécutions simultanées s'entrelaçaient et pouvaient
// vider puis ré-empiler le tableau → lignes dupliquées / affichage incohérent.
// On sérialise : une seule exécution à la fois ; toute demande arrivée pendant
// le rendu est rejouée une fois terminé.
var _dashRendering = false;
var _dashRerender = false;

// Le nombre de cinéastes par cinéphile, compté par la base (tc_totaux_tops,
// quelques centaines d'octets) au lieu d'être recompté ici sur deux listes
// téléchargées en entier. Rend null si la fonction est indisponible — script
// economie-donnees.sql pas encore passé, panne — et le tableau de bord refait
// alors le compte lui-même, comme avant.
async function dashTotauxTops(){
  try {
    var res = await tcWithRetryTimeout(function(){ return sb.rpc('tc_totaux_tops'); });
    return (res && !res.error && Array.isArray(res.data)) ? res.data : null;
  } catch(err){ return null; }
}

async function renderDashboard(force){
  if(!DATA) return;
  // Avant le délai de cache : ce calcul ne lit que la mémoire de la page, et
  // une fiche qu'on vient de compléter doit quitter la liste aussitôt.
  renderACompleter();
  if(!force && _dashCacheTs && (Date.now() - _dashCacheTs) < DASH_CACHE_TTL) return;
  if(_dashRendering){ _dashRerender = true; return; }
  _dashRendering = true;
  try {

  var _totalCineastes = DATA.cineastes.length;
  document.getElementById('dash-total-cineastes').textContent = _totalCineastes.toLocaleString('fr-FR');

  var dashCountError = false;

  // Tops importes par contributeur — reproduit exactement la logique
  // d'index.html (IMPORTED_COUNTS) : pour Mathieu Muzard et Karine Cnudde,
  // comptage depuis leurs JSON dédiés ; pour les autres, comptage des
  // cinéastes distincts couverts par (a) les soumissions approuvées
  // (quel que soit leur "type", dès lors qu'un cinéaste est renseigné)
  // et (b) la table "tops" (imports manuels), sans double-compter un même
  // cinéaste s'il apparaît dans les deux sources.
  var importedCounts = {};
  var importedCineastes = {}; // jsonName -> { cineasteNom: true }
  var jsonWarnings = [];
  var warnElReset = document.getElementById('dash-json-warning');
  if(warnElReset) warnElReset.textContent = '';

  try {
    var muz = await tcFetchWithTimeout('muzard.json').then(function(r){ return r.json(); });
    importedCounts['MATHIEU MUZARD'] = Array.isArray(muz.tops) ? muz.tops.length : Object.keys(muz.tops||{}).length;
  } catch(e) { importedCounts['MATHIEU MUZARD'] = 0; jsonWarnings.push('muzard.json'); }

  try {
    var cnd = await tcFetchWithTimeout('cnudde.json').then(function(r){ return r.json(); });
    importedCounts['KARINE CNUDDE'] = Array.isArray(cnd.tops) ? cnd.tops.length : Object.keys(cnd.tops||{}).length;
  } catch(e) { importedCounts['KARINE CNUDDE'] = 0; jsonWarnings.push('cnudde.json'); }

  var totaux = await dashTotauxTops();
  if(totaux){
    totaux.forEach(function(r){
      if(r.nom === 'MATHIEU MUZARD' || r.nom === 'KARINE CNUDDE') return;
      importedCounts[r.nom] = Number(r.nb) || 0;
    });
  } else {
    var contribIdToName = {};
    var contribListRes = await tcWithRetryTimeout(function(){ return sb.from('contributors').select('id, json_name, display_name'); });
    if(contribListRes && contribListRes.error) dashCountError = true;
    if(contribListRes.data){
      contribListRes.data.forEach(function(c){
        if(c.id) contribIdToName[c.id] = c.json_name || (c.display_name ? c.display_name.toUpperCase() : null);
      });
    }

    // Soumissions approuvées — paginées (PostgREST plafonne à db.max_rows, ~1000
    // lignes/requête, quel que soit le volume). Sans pagination, les compteurs du
    // dashboard seraient silencieusement tronqués au-delà de ~1000 soumissions.
    async function loadAllApprovedSubs(offset, pageSize){
      var res = await tcWithRetryTimeout(function(){
        return sb.from('submissions').select('*, contributors(display_name)')
          .eq('status', 'approved')
          .order('submitted_at', { ascending: true })
          .range(offset, offset + pageSize - 1);
      });
      if(res && res.error){ dashCountError = true; return; }
      var rows = res.data || [];
      rows.forEach(function(s){
        // contribIdToName d'abord : il privilégie `json_name`, la seule clé
        // commune avec le chargement de la table `tops` ci-dessous. Passer par
        // `display_name` en majuscules dédoublait le décompte des cinéphiles dont
        // le nom porte un accent (« GRÉGORY LESCARD » d'un côté, « GREGORY
        // LESCARD » de l'autre). Cf. la même correction dans index.js.
        var name = (s.contributor_id && contribIdToName[s.contributor_id])
          || (s.contributor_name ? s.contributor_name.toUpperCase() : null)
          || (s.contributors && s.contributors.display_name ? s.contributors.display_name.toUpperCase() : null) || null;
        var cinNom = s.parsed_json && s.parsed_json.cineaste;
        if(!name || !cinNom || name === 'MATHIEU MUZARD' || name === 'KARINE CNUDDE') return;
        if(!importedCineastes[name]) importedCineastes[name] = {};
        importedCineastes[name][cinNom] = true;
      });
      if(rows.length === pageSize) await loadAllApprovedSubs(offset + pageSize, pageSize);
    }
    await loadAllApprovedSubs(0, 1000);

    // Imports manuels (table "tops") — paginés car PostgREST plafonne le
    // nombre de lignes renvoyées par requête (db.max_rows).
    function loadAllTopsAdmin(offset, pageSize){
      return sb.from('tops').select('contributor_id, cineaste_nom')
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1)
        .then(function(res3){
          if(res3 && res3.error){ dashCountError = true; return; }
          var rows = res3.data || [];
          rows.forEach(function(top){
            var name = contribIdToName[top.contributor_id];
            var cinNom = top.cineaste_nom;
            if(!name || !cinNom || name === 'MATHIEU MUZARD' || name === 'KARINE CNUDDE') return;
            if(!importedCineastes[name]) importedCineastes[name] = {};
            importedCineastes[name][cinNom] = true;
          });
          if(rows.length === pageSize) return loadAllTopsAdmin(offset + pageSize, pageSize);
        });
    }
    await loadAllTopsAdmin(0, 1000);
  }

  Object.keys(importedCineastes).forEach(function(name){
    importedCounts[name] = Object.keys(importedCineastes[name]).length;
  });

  var _totalTops = Object.keys(importedCounts).reduce(function(s, k){ return s + (importedCounts[k] || 0); }, 0);
  document.getElementById('dash-total-tops').textContent = _totalTops.toLocaleString('fr-FR');

  // Files d'attente de modération — un compteur "pending" par table, avec
  // accès direct à l'onglet correspondant au clic.
  var queueCounts = await Promise.all(DASH_QUEUES.map(function(q){
    return tcWithRetryTimeout(function(){ return sb.from(q.table).select('id', { count: 'exact', head: true }).eq('status', 'pending'); });
  }));
  var queueGrid = document.getElementById('dash-queue-grid');
  queueGrid.innerHTML = '';
  var parOnglet = {};
  DASH_QUEUES.forEach(function(q, i){
    var res = queueCounts[i];
    if(res && res.error) dashCountError = true;
    var n = (res && res.count) || 0;
    parOnglet[q.tab] = n;
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'dash-queue-card' + (n > 0 ? ' has-pending' : '');
    card.innerHTML = '<span class="dash-queue-count">' + n + '</span><span class="dash-queue-label">' + q.label + '</span>';
    card.addEventListener('click', function(){
      var tabBtn = document.querySelector('.tab[data-tab="' + q.tab + '"]');
      if(tabBtn) tabBtn.click();
    });
    queueGrid.appendChild(card);
  });

  admCompteurs(parOnglet);
  if(!dashCountError) admSuivreFiles(parOnglet);

  var warnMsgs = [];
  if(jsonWarnings.length) warnMsgs.push('⚠ Fichier(s) JSON inaccessible(s) : ' + jsonWarnings.join(', ') + ' — comptages partiels.');
  // Échec silencieux corrigé : si une requête Supabase de comptage a échoué,
  // on le signale au lieu d'afficher des totaux faussement complets.
  if(dashCountError) warnMsgs.push('⚠ Une requête Supabase a échoué : les totaux peuvent être partiels. Rechargez la page.');
  var warnEl = document.getElementById('dash-json-warning');
  if(warnEl) warnEl.textContent = warnMsgs.join('  ');

  _dashCacheTs = Date.now();
  } finally {
    _dashRendering = false;
    // Une demande de rendu est arrivée pendant l'exécution : on la rejoue une
    // seule fois, de façon sérialisée, pour refléter le dernier état.
    if(_dashRerender){ _dashRerender = false; renderDashboard(true); }
  }
}

// ── FICHES À COMPLÉTER : SANS RATTACHEMENT, SANS PHOTO ────────────────────
// Deux compteurs du tableau de bord, calculés sur DATA.cineastes : aucune
// lecture supplémentaire de la base. Un clic déplie les noms, un clic sur un
// nom ouvre sa fiche.
var A_COMPLETER = [
  { cle: 'courants', label: 'Cinéastes sans aucun rattachement', manque: admSansRattachement,
    note: 'Ni courant, ni catégorie. Cliquez sur un nom pour ouvrir sa fiche.' },
  { cle: 'photo', label: 'Cinéastes sans photo', manque: admSansPhoto,
    note: 'Ni photo TMDB, ni fichier dans /portraits. Un duo ne figure ici que si aucun de ses deux membres n\'a de photo. '
      + 'Un portrait ajouté au dépôt est pris en compte une fois le site republié et cette page rechargée.' }
];
var _aCompleterOuvert = null;    // clé de la liste dépliée, ou null
var _aCompleterEmpreinte = null; // ce qui est affiché, pour ne pas redessiner à l'identique
var _portraitsDepot;             // chemins de /portraits, lus une seule fois

// Les fichiers de /portraits, écrits par Jekyll dans admin.html. Rend null si
// la liste manque : le compteur affiche alors « — », jamais un chiffre faux.
function admPortraitsDepot(){
  if(_portraitsDepot !== undefined) return _portraitsDepot;
  _portraitsDepot = null;
  try {
    var noms = JSON.parse(document.getElementById('portraits-depot').textContent).filter(Boolean);
    if(noms.length) _portraitsDepot = new Set(noms.map(function(n){ return 'portraits/' + n; }));
  } catch(e){ console.warn('[admin] liste des portraits illisible', e); }
  return _portraitsDepot;
}

function admSansRattachement(c){ return !tcCourantIds(c).length; }

// Mêmes chemins candidats que le site public : les deux ne peuvent pas diverger.
function admSansPhoto(c){
  if([].concat(c.photo_tmdb).some(Boolean)) return false;
  var depot = admPortraitsDepot();
  var candidats = tcLocalPortraitDuoCandidates(c.nom) || [tcLocalPortraitCandidates(c.nom)];
  return !candidats.some(function(liste){
    return liste.some(function(chemin){ return depot.has(chemin); });
  });
}

function renderACompleter(){
  var grille = document.getElementById('dash-acompleter-grid');
  var hote = document.getElementById('dash-acompleter-liste');
  if(!grille || !hote || !DATA) return;

  var listes = A_COMPLETER.map(function(d){
    if(d.cle === 'photo' && !admPortraitsDepot()) return null;
    return DATA.cineastes.filter(function(c){ return c && c.nom && d.manque(c); })
      .map(function(c){ return c.nom; }).sort(tcComparerNoms);
  });
  var empreinte = JSON.stringify([_aCompleterOuvert, listes]);
  if(empreinte === _aCompleterEmpreinte) return;
  _aCompleterEmpreinte = empreinte;

  // Redessiner ne doit faire perdre ni le focus, ni la position dans la liste.
  var actif = document.activeElement && document.activeElement.getAttribute('data-acompleter');
  var ancienne = hote.querySelector('.dash-acompleter-noms');
  var memeListe = hote.getAttribute('data-liste') === _aCompleterOuvert;
  var defilement = ancienne && memeListe ? ancienne.scrollTop : 0;

  grille.innerHTML = '';
  hote.innerHTML = '';
  hote.hidden = true;
  A_COMPLETER.forEach(function(d, i){
    var noms = listes[i];
    var ouvert = !!(noms && noms.length) && _aCompleterOuvert === d.cle;
    var carte = document.createElement('button');
    carte.type = 'button';
    carte.className = 'dash-queue-card' + (noms && noms.length ? ' has-pending' : '');
    carte.setAttribute('data-acompleter', d.cle);
    carte.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
    carte.setAttribute('aria-controls', 'dash-acompleter-liste');
    if(!noms) carte.title = 'La liste des portraits du dépôt est absente de cette page : republiez le site.';
    carte.innerHTML = '<span class="dash-queue-count">' + (noms ? noms.length.toLocaleString('fr-FR') : '—')
      + '</span><span class="dash-queue-label">' + d.label + '</span>';
    carte.addEventListener('click', function(){
      _aCompleterOuvert = _aCompleterOuvert === d.cle ? null : d.cle;
      renderACompleter();
    });
    grille.appendChild(carte);
    if(actif === d.cle) carte.focus();
    if(!ouvert) return;

    var note = document.createElement('p');
    note.className = 'dash-acompleter-note';
    note.textContent = d.note;
    var conteneur = document.createElement('div');
    conteneur.className = 'dash-acompleter-noms';
    noms.forEach(function(nom){
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'dash-acompleter-nom';
      b.textContent = nom;
      b.addEventListener('click', function(){ admOuvrirFicheDe(nom); });
      conteneur.appendChild(b);
    });
    hote.appendChild(note);
    hote.appendChild(conteneur);
    hote.setAttribute('data-liste', d.cle);
    hote.hidden = false;
    conteneur.scrollTop = defilement;
  });
}

// Ouvre l'onglet « Fiche cinéaste » sur un nom, comme si on l'avait cherché.
// Une saisie non enregistrée sur la fiche précédente n'est jamais perdue sans
// qu'on le demande.
function admOuvrirFicheDe(nom){
  function ouvrir(){
    admOuvrirOnglet('fiche');
    document.getElementById('fiche-adm-result').classList.remove('a-modifs');
    document.getElementById('courant-fiche-cineaste-input').value = nom;
    _courantFicheSelected = nom;
    ficheAdmSelectionner(nom);
  }
  if(_ficheAdmNom && (document.getElementById('fiche-adm-result').classList.contains('a-modifs') || ficheSlotsModifies())){
    showConfirmModal('Abandonner les modifications de « ' + _ficheAdmNom + ' » ?\n\nElles ne sont pas enregistrées.',
      ouvrir, { oui: 'Abandonner', danger: true });
    return;
  }
  ouvrir();
}

// ═══════════════════════════════════════════════════════════════
// IMPORT MANUEL
// ═══════════════════════════════════════════════════════════════
function populateContribSelect(){
  var sel = document.getElementById('import-contrib');
  if(!sel) return;
  // `.not('json_name','is',null)` écarte les fiches sans nom de fichier JSON.
  // Aujourd'hui elles ne sont rien d'autre que les INVITÉS du Jeu du
  // photogramme, qui n'ont pas de tops à importer et n'ont donc rien à faire
  // dans cette liste. Les vingt-quatre cinéphiles inscrits ont tous un
  // `json_name` : pour eux, cette liste ne change pas d'un iota.
  tcWithRetryTimeout(function(){ return sb.from('contributors').select('json_name, display_name').not('json_name', 'is', null).order('json_name', { ascending: true }); }).then(function(res){
    if(!res || res.error || !res.data) return;
    res.data.forEach(function(c){
      var n = c.json_name || (c.display_name ? c.display_name.toUpperCase() : null);
      if(!n) return;
      var opt = document.createElement('option');
      opt.value = n;
      opt.textContent = n;
      sel.appendChild(opt);
    });
  });
}

// Autocomplete cineaste
createAutocomplete({
  inputId: 'import-cineaste',
  dropdownId: 'import-dropdown',
  getItems: function(){ return cineastesIndex; },
  onSelect: function(nom){ selectedCineaste = nom; }
});
document.getElementById('import-cineaste').addEventListener('input', function(){ selectedCineaste = null; });

// ── ZONE « VUS MAIS NON CLASSÉS » DE L'IMPORT MANUEL ──────────────
// Même principe que côté cinéphile : une case à cocher dévoile une seconde zone,
// dont le contenu est réuni au texte principal par la ligne-repère avant
// l'analyse. Les films y sont comptés comme les autres, mais sans numéro.
function importBasculerZoneNC(ouvrir){
  var box = document.getElementById('import-nc-toggle');
  var zone = document.getElementById('import-nc-zone');
  if(box) box.checked = !!ouvrir;
  if(zone) zone.style.display = ouvrir ? 'block' : 'none';
}
// Le texte de la zone, ou rien si la case n'est pas cochée.
function importTexteNC(){
  var box = document.getElementById('import-nc-toggle');
  var ta = document.getElementById('import-nc-textarea');
  if(!box || !box.checked || !ta) return '';
  return ta.value.trim();
}
(function(){
  var box = document.getElementById('import-nc-toggle');
  if(box) box.addEventListener('change', function(){ importBasculerZoneNC(box.checked); });
})();

// Parsing
function showImportError(msg){
  var el=document.getElementById('import-error');
  if(el){el.textContent=msg;el.style.display=msg?'block':'none';}
}

document.getElementById('btn-parse').addEventListener('click', function(){
  var contrib = document.getElementById('import-contrib').value;
  var cineaste = selectedCineaste || document.getElementById('import-cineaste').value.trim();
  // Les deux zones ne font qu'un texte, séparées par la ligne-repère que
  // parseTopsBrut sait relire. La zone « sans classement » peut être seule
  // remplie : le top est alors entièrement non classé.
  var texte = tcTexteAvecNC(document.getElementById('import-textarea').value.trim(), importTexteNC());

  if(!contrib){ showImportError('Sélectionnez un contributeur.'); return; }
  if(!cineaste){ showImportError('Sélectionnez un cinéaste.'); return; }
  if(!texte){ showImportError('Collez le commentaire.'); return; }
  showImportError('');

  parsedFilms = parseTopsBrut(texte);
  if(!parsedFilms.length){
    showImportError('Aucun film détecté. Vérifiez le format (lignes numérotées), '
      + 'ou utilisez la case « sans classement » pour une liste sans numéros.');
    return;
  }

  // Afficher resultat
  var parts = cineaste.split(',');
  var nom = parts[0].trim();
  var prenom = parts.length > 1 ? parts[1].trim() : '';
  document.getElementById('import-result-cineaste').innerHTML =
    (prenom ? escapeHtml(prenom) + ' ' : '') + '<strong>' + escapeHtml(nom) + '</strong>' +
    ' — <span style="font-size:18px;color:var(--brun-pale)">' + escapeHtml(contrib) + '</span>';

  var list = document.getElementById('import-films-list');
  list.innerHTML = parsedFilms.map(function(f, iF){
    // Pas de numéro sur les films non classés, et un intertitre devant le premier.
    return tcIntertitreNCHtml(parsedFilms, iF)
      + '<li' + (f && f.nc ? ' class="tc-nc"' : '') + '><span class="film-titre">' + escapeHtml(f.titre) + '</span>'
      + (f.annee ? '<span class="film-annee">' + escapeHtml(f.annee) + '</span>' : '')
      + '</li>';
  }).join('');

  var messages = [];
  var ignorees = tcMessageLignesIgnorees(parsedFilms);
  if(ignorees) messages.push(ignorees);
  var sansAnnee = parsedFilms.filter(function(f){ return !f.annee; }).length;
  if(sansAnnee > 0) messages.push(sansAnnee + ' film' + (sansAnnee > 1 ? 's' : '') + ' sans année.');
  var warn = document.getElementById('import-warning');
  if(messages.length){
    warn.textContent = messages.join(' \u2014 ');
    warn.style.display = 'block';
  } else {
    warn.style.display = 'none';
  }

  document.getElementById('import-result').classList.add('visible');
  document.getElementById('import-success').classList.remove('visible');
});

// Enregistrer
document.getElementById('btn-submit-import').addEventListener('click', async function(){
  if(!parsedFilms) return;
  // L'import manuel écrit un top directement en « approved » : c'est une
  // validation, et le blocage le vise comme les autres.
  if(await tcValidationBloquee()) return;
  var contrib = document.getElementById('import-contrib').value;
  var cineaste = selectedCineaste || document.getElementById('import-cineaste').value.trim();
  var rawText = tcTexteAvecNC(document.getElementById('import-textarea').value.trim(), importTexteNC());
  var btn = document.getElementById('btn-submit-import');

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>' + 'Enregistrement…';
  showImportError('');

  try{
    // Résoudre le contributor_id depuis la table contributors (lectures :
    // enveloppées dans un timeout/retry pour ne pas rester bloqué sur réseau lent).
    var contribId = null;
    var contribRes = await tcWithRetryTimeout(function(){ return sb.from('contributors').select('id').ilike('json_name', contrib).maybeSingle(); });
    if(contribRes.data) contribId = contribRes.data.id;
    if(!contribId){
      contribRes = await tcWithRetryTimeout(function(){ return sb.from('contributors').select('id').ilike('display_name', contrib).maybeSingle(); });
      if(contribRes.data) contribId = contribRes.data.id;
    }

    if(!contribId){
      btn.disabled = false;
      btn.textContent = 'Enregistrer dans Supabase';
      showImportError('Contributeur "' + contrib + '" introuvable dans la table contributors.');
      return;
    }

    // GARDE-FOU DOUBLON : avant d'insérer un top "approved", on vérifie qu'il
    // n'existe pas déjà une submission approuvée pour ce couple
    // (contributor_id, cineaste). Le filtre sur parsed_json->>'cineaste' n'étant
    // pas exploitable via l'API REST anon, on récupère les submissions approuvées
    // du contributeur (limite raisonnable) et on filtre côté client.
    // Une lecture en échec (réseau/timeout) n'est pas bloquante : on laisse
    // l'INSERT se faire pour ne pas empêcher un import légitime sur un aléa réseau.
    try{
      var dupRes = await tcWithRetryTimeout(function(){
        return sb.from('submissions').select('parsed_json')
          .eq('contributor_id', contribId)
          .eq('status', 'approved')
          .filter('parsed_json->>cineaste', 'eq', cineaste)
          .limit(1);
      });
      if(dupRes && !dupRes.error && dupRes.data){
        var dejaApprouve = dupRes.data.some(function(row){
          return row.parsed_json && row.parsed_json.cineaste === cineaste;
        });
        if(dejaApprouve){
          btn.disabled = false;
          btn.textContent = 'Enregistrer dans Supabase';
          showImportError('Un top approuvé existe déjà pour ' + cineaste + ' chez ce contributeur — import bloqué pour éviter un doublon.');
          return;
        }
      }
    }catch(dupErr){
      console.warn('Vérification doublon impossible, poursuite de l\'import:', dupErr);
    }

    // INSERT : timeout mais SANS relance automatique (retries:0). Un INSERT
    // n'est pas idempotent : le rejouer après un timeout risquerait de créer
    // un doublon. En cas de coupure, on informe et on laisse l'admin réessayer.
    var res = await tcWithRetryTimeout(function(){
      return sb.from('submissions').insert({
        contributor_id: contribId,
        raw_text: rawText,
        parsed_json: { cineaste: cineaste, films: parsedFilms },
        status: 'approved',
        reviewed_at: new Date().toISOString() // date de validation (import = validé maintenant)
      }).select('id');
    }, { retries: 0, timeoutMs: 15000 });

    btn.disabled = false;
    btn.textContent = 'Enregistrer dans Supabase';

    if(res.error){
      showImportError('Erreur : ' + friendlyError(res.error));
      return;
    }
    if(!res.data || !res.data.length){
      showImportError('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table submissions.');
      return;
    }

    // Succès : on neutralise parsedFilms pour empêcher toute double-insertion
    // (un nouveau clic ne fera rien tant qu'une nouvelle analyse n'a pas eu lieu).
    parsedFilms = null;
    document.getElementById('import-result').classList.remove('visible');
    document.getElementById('import-success').classList.add('visible');
    showAdminNotice('✓ Import enregistré et pris en compte.', true);
    loadSubmissions();
    renderDashboard(true);
  }catch(err){
    console.error('Erreur lors de l\'enregistrement:', err);
    btn.disabled = false;
    btn.textContent = 'Enregistrer dans Supabase';
    showImportError('Erreur inattendue : ' + friendlyError(err));
  }
});

// Reset
document.getElementById('btn-reset-import').addEventListener('click', function(){
  document.getElementById('import-contrib').value = '';
  document.getElementById('import-cineaste').value = '';
  document.getElementById('import-textarea').value = '';
  var taNC = document.getElementById('import-nc-textarea');
  if(taNC) taNC.value = '';
  importBasculerZoneNC(false);
  document.getElementById('import-result').classList.remove('visible');
  document.getElementById('import-success').classList.remove('visible');
  selectedCineaste = null;
  parsedFilms = null;
});

// ═══════════════════════════════════════════════════════════════
// FENETRE DE CONFIRMATION GENERIQUE
// ═══════════════════════════════════════════════════════════════
// `opts` : { oui: le verbe du bouton, danger: true pour un geste qui supprime }.
// Un geste ordinaire donne le focus au bouton d'action : Entrée confirme. Un
// geste qui supprime le donne à « Annuler », et son bouton est rouge. Échap
// ferme dans les deux cas.
function showConfirmModal(message, onConfirm, opts){
  opts = opts || {};
  var avant = document.activeElement;
  var overlay = document.createElement('div');
  overlay.className = 'confirm-overlay';
  var box = document.createElement('div');
  box.className = 'confirm-box' + (opts.danger ? ' danger' : '');
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  // La question en tête, le détail dessous : le premier paragraphe est ce
  // qu'on doit lire, le reste ce qu'on vérifie.
  var coupe = message.indexOf('\n\n');
  var titre = document.createElement('p');
  titre.className = 'confirm-titre';
  titre.textContent = coupe === -1 ? message : message.slice(0, coupe);
  box.setAttribute('aria-label', titre.textContent);
  box.appendChild(titre);
  if(coupe !== -1){
    var msg = document.createElement('p');
    msg.className = 'confirm-message';
    msg.textContent = message.slice(coupe + 2);
    box.appendChild(msg);
  }
  var actions = document.createElement('div');
  actions.className = 'confirm-actions';
  var noBtn = document.createElement('button');
  noBtn.className = 'confirm-btn-no';
  noBtn.textContent = 'Annuler';
  var yesBtn = document.createElement('button');
  yesBtn.className = 'confirm-btn-yes';
  yesBtn.textContent = opts.oui || 'Confirmer';
  function close(){
    document.removeEventListener('keydown', touche, true);
    if(overlay.parentNode) document.body.removeChild(overlay);
    if(avant && avant.isConnected && avant.focus) avant.focus({ preventScroll: true });
  }
  function touche(e){
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    // Le focus reste entre les deux boutons tant que la fenêtre est ouverte.
    if(e.key === 'Tab'){ e.preventDefault(); (document.activeElement === noBtn ? yesBtn : noBtn).focus(); }
  }
  noBtn.addEventListener('click', close);
  overlay.addEventListener('click', function(e){ if(e.target === overlay) close(); });
  yesBtn.addEventListener('click', function(){ close(); onConfirm(); });
  document.addEventListener('keydown', touche, true);
  actions.appendChild(noBtn);
  actions.appendChild(yesBtn);
  box.appendChild(actions);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  (opts.danger ? noBtn : yesBtn).focus();
}

// ═══════════════════════════════════════════════════════════════
// BLOCAGE TEMPORAIRE DES VALIDATIONS
// ═══════════════════════════════════════════════════════════════
// À QUOI CELA SERT. Pendant qu'un rattachement est en cours, une validation
// faite d'une autre main déplace le sol sous les pieds : une fiche change, un
// courant s'ajoute, un décompte est à refaire. D'où cet interrupteur, posé
// dans l'onglet « Réglages » : il suspend, le temps du travail, les gestes de
// modération du second administrateur, et lui dit pourquoi.
//
// CE QU'IL N'EST PAS. Ce n'est pas une mesure de sécurité : le contrôle a lieu
// dans le navigateur, et la table `app_settings` reste ouverte en écriture à
// tout administrateur (politique app_settings_admin_write). C'est une
// courtoisie entre deux administrateurs qui se font confiance — l'équivalent
// d'un écriteau sur une porte, pas d'un verrou.
//
// CE QUI EST LU, ET QUAND. L'état est relu EN DIRECT à chaque tentative, et
// jamais gardé depuis la connexion : le blocage prend donc effet sur une page
// déjà ouverte, et se lève de la même façon, sans rien recharger. Si la
// lecture échoue (réseau), ON NE BLOQUE PAS — un aléa de réseau ne doit pas
// paralyser la modération.
var TC_VERROU_CLE = 'validation_lock';
// Le destinataire du blocage, et le seul : son identifiant dans `contributors`,
// doublé du nom au cas où cet identifiant changerait un jour.
var TC_VERROU_CIBLE_ID = '292f077b-0e7a-466f-b5d0-84561e8c0871';
var TC_VERROU_CIBLE_NOM = 'THORACENTESE RUBIS';
// Le même nom tel qu'il s'écrit dans les phrases de l'interface.
var TC_VERROU_CIBLE_NOM_LISIBLE = 'Thoracentèse RUBIS';
var TC_VERROU_MESSAGE = 'Cher Sébastien, je suis actuellement en train d\'effectuer des '
  + 'rattachements sur le site. En conséquence, il n\'est pas possible de valider des '
  + 'propositions de cinéastes ou des tops pour le moment. Je te remercie pour ta '
  + 'compréhension.';

// Vrai si l'administrateur connecté est celui que le blocage vise.
function tcVerrouMeConcerne(){
  if(!currentContributor) return false;
  return currentContributor.id === TC_VERROU_CIBLE_ID
    || (currentContributor.name || '').toUpperCase() === TC_VERROU_CIBLE_NOM;
}

// La fenêtre de refus : la même boîte que les confirmations, avec un seul
// bouton — il n'y a rien à confirmer, seulement à lire.
function showVerrouModal(message){
  var overlay = document.createElement('div');
  overlay.className = 'confirm-overlay';
  var box = document.createElement('div');
  box.className = 'confirm-box';
  var msg = document.createElement('p');
  msg.className = 'confirm-message';
  msg.textContent = message;
  var actions = document.createElement('div');
  actions.className = 'confirm-actions';
  var okBtn = document.createElement('button');
  okBtn.className = 'confirm-btn-no';
  okBtn.textContent = 'J\'ai compris';
  function close(){ if(overlay.parentNode) document.body.removeChild(overlay); }
  okBtn.addEventListener('click', close);
  overlay.addEventListener('click', function(e){ if(e.target === overlay) close(); });
  actions.appendChild(okBtn);
  box.appendChild(msg);
  box.appendChild(actions);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
}

// Lit l'état du blocage dans `app_settings`. Renvoie false si la lecture
// échoue, pour la raison dite plus haut.
async function tcVerrouActif(){
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').select('value').eq('key', TC_VERROU_CLE).maybeSingle();
    });
  } catch(err){
    console.warn('[admin] blocage des validations : lecture impossible, on laisse passer.', err);
    return false;
  }
  if(res.error){
    console.warn('[admin] blocage des validations : lecture en erreur, on laisse passer.', res.error);
    return false;
  }
  return !!(res.data && res.data.value === '1');
}

// LA GARDE, posée en tête de chaque geste de modération. Elle renvoie true
// quand l'action doit s'arrêter — et c'est elle qui affiche le message. Pour
// tout administrateur autre que le destinataire, elle ne lit rien et ne coûte
// rien. Elle est appelée AVANT la fenêtre de confirmation : on ne fait pas
// confirmer un geste qui sera refusé juste après.
async function tcValidationBloquee(){
  if(!tcVerrouMeConcerne()) return false;
  if(!(await tcVerrouActif())) return false;
  showVerrouModal(TC_VERROU_MESSAGE);
  return true;
}

// ═══════════════════════════════════════════════════════════════
// SOUMISSIONS
// ═══════════════════════════════════════════════════════════════
// CORRECTIF BUG 3 : getTypeLabel() est une fonction appelée à la volée,
// ce qui garantit que les libellés reflètent la langue active au moment du rendu.
function getTypeLabel(type){
  var labels = {
    top: 'Top', favoris: 'Cinéastes ❤',
    autres_cineastes: 'Autres cinéastes',
    films_favoris: 'Films ❤', autres_films: 'Autres films',
    presentation: 'Présentation'
  };
  return labels[type] || type;
}

var currentFilter = 'pending';
var allSubmissions = [];

// Detection "Nouveau" / "Modification" pour les soumissions de type "top" :
// on regarde si le couple (contributeur, cinéaste) existe déjà dans la table
// "tops" (legacy) ou dans une autre soumission déjà approuvée.
var legacyTopsKeys = null; // Set de "contributor_id|cineaste_nom"
var approvedTopSubsByKey = {}; // "contributor_id|cineaste" -> [submission ids]

function topKey(contributorId, cineaste){ return contributorId + '|' + cineaste; }

// SEULS LES TOPS AFFICHÉS SONT CHERCHÉS. La détection téléchargeait les douze
// mille lignes de « tops » (un mégaoctet) à la connexion, puis de nouveau après
// chaque validation, pour situer trois ou quatre soumissions. Elle demande
// maintenant les lignes de ces cinéphiles-là, pour ces cinéastes-là.
async function loadModificationDetectionData(rows){
  if(!legacyTopsKeys) legacyTopsKeys = new Set();
  var ids = {}, noms = {};
  rows.forEach(function(s){
    var cin = s.parsed_json && s.parsed_json.cineaste;
    if(!s.contributor_id || !cin) return;
    ids[s.contributor_id] = true;
    noms[cin] = true;
  });
  ids = Object.keys(ids);
  noms = Object.keys(noms);
  // Utile mais NON critique : un incident réseau ici ne bloque jamais la liste.
  try {
    for(var i = 0; i < noms.length; i += 40){
      var lot = noms.slice(i, i + 40);
      var res = await Promise.all([
        tcWithRetryTimeout(function(){
          return sb.from('tops').select('contributor_id, cineaste_nom').in('contributor_id', ids).in('cineaste_nom', lot);
        }),
        tcWithRetryTimeout(function(){
          return sb.from('submissions').select('id, contributor_id, type:parsed_json->>type, cineaste:parsed_json->>cineaste')
            .eq('status', 'approved').in('contributor_id', ids).in('parsed_json->>cineaste', lot);
        })
      ]);
      (res[0].data || []).forEach(function(r){ legacyTopsKeys.add(topKey(r.contributor_id, r.cineaste_nom)); });
      (res[1].data || []).forEach(function(r){
        if((r.type || 'top') !== 'top' || !r.cineaste) return;
        var key = topKey(r.contributor_id, r.cineaste);
        var liste = approvedTopSubsByKey[key] || (approvedTopSubsByKey[key] = []);
        if(liste.indexOf(r.id) === -1) liste.push(r.id);
      });
    }
  } catch(err){
    console.error('loadModificationDetectionData: détection ignorée (erreur réseau):', err);
  }
}

function isTopModification(s){
  var cineaste = s.parsed_json && s.parsed_json.cineaste;
  if(!s.contributor_id || !cineaste) return false;
  if(s.parsed_json && s.parsed_json.isModification) return true;
  if(s.parsed_json && s.parsed_json.approvalCount > 1) return true;
  var key = topKey(s.contributor_id, cineaste);
  if(legacyTopsKeys && legacyTopsKeys.has(key)) return true;
  var approvedIds = approvedTopSubsByKey[key] || [];
  return approvedIds.some(function(id){ return id !== s.id; });
}

// Filtres
// Le sélecteur vise les SEULS filtres des soumissions. Il visait `.sub-filter`,
// classe que portent aussi ceux des propositions, des courants et des tops
// thématiques : un clic là-bas vidait la liste d'ici, qui affichait « Aucune
// soumission » alors que des tops attendaient.
document.querySelectorAll('[data-filter]').forEach(function(btn){
  btn.addEventListener('click', function(){
    document.querySelectorAll('[data-filter]').forEach(function(b){ b.classList.remove('active'); });
    btn.classList.add('active');
    currentFilter = btn.getAttribute('data-filter');
    admMontrerRecherche('submissions-recherche', currentFilter !== 'pending');
    if(currentFilter === 'pending') renderSubmissions(); else chargerSoumissionsTraitees();
  });
});
admBrancherRecherche('submissions-recherche', function(){ chargerSoumissionsTraitees(); });

function renderSubmissions(){
  var container = document.getElementById('submissions-list');
  var filtered = (currentFilter === 'pending' ? allSubmissions : _subsTraitees)
    .filter(function(s){ return s.status === currentFilter; });
  container.innerHTML = '';
  if(!filtered.length){
    container.innerHTML = '<div class="empty-state">' + admVideSoumissions() + '</div>';
    return;
  }
  filtered.forEach(function(s){ buildSubmissionCard(s, container); });
  if(currentFilter !== 'pending') admNoteHistorique(container, filtered.length, admRecherche('submissions-recherche').trim());
}
function admVideSoumissions(){
  return currentFilter === 'pending' ? 'Rien en attente. Tout est à jour.' : 'Aucune soumission';
}

// Les soumissions déjà traitées ne sont lues que si on les demande.
var _subsTraitees = [];
var _subsJeton = 0;
async function chargerSoumissionsTraitees(){
  var statut = currentFilter;
  if(statut === 'pending') return;
  var container = document.getElementById('submissions-list');
  var noms = admNomsCherches(admRecherche('submissions-recherche'));
  var jeton = ++_subsJeton;
  showSubmissionsError('');
  if(noms && !noms.length){ _subsTraitees = []; renderSubmissions(); return; }
  container.innerHTML = '<div class="empty-state">Chargement…</div>';
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      var r = sb.from('submissions').select('*, contributors(display_name)').eq('status', statut);
      if(noms) r = r.in('parsed_json->>cineaste', noms);
      return r.order('submitted_at', { ascending: false }).limit(ADM_HISTORIQUE);
    });
    if(res.error) throw res.error;
  } catch(err){
    if(jeton !== _subsJeton) return;
    showSubmissionsError('Erreur de chargement des soumissions : ' + friendlyError(err));
    container.innerHTML = '';
    return;
  }
  var rows = (res.data || []).map(admNommerSoumission);
  await loadModificationDetectionData(rows);
  if(jeton !== _subsJeton || currentFilter !== statut) return;
  _subsTraitees = rows;
  renderSubmissions();
}
function admNommerSoumission(s){
  s.contributor_name = (s.contributors && s.contributors.display_name) || s.contributor_name || '—';
  return s;
}

// Une soumission vient d'être validée ou rejetée : la page suit la base sans
// la relire. L'historique, lui, est relu quand on l'ouvre.
function admSoumissionTraitee(id, parsedJson){
  var s = allSubmissions.find(function(x){ return x.id === id; });
  allSubmissions = allSubmissions.filter(function(x){ return x.id !== id; });
  if(parsedJson && s && s.contributor_id && parsedJson.cineaste && (parsedJson.type || 'top') === 'top'){
    approvedTopSubsByKey[topKey(s.contributor_id, parsedJson.cineaste)] = [id];
  }
  if(currentFilter === 'pending'){
    var corps = document.getElementById('sub-' + id);
    admRetirerCarte(corps && corps.closest('.submission-card'), admVideSoumissions());
  }
}

function buildSubmissionCard(s, container){
  var type = (s.parsed_json && s.parsed_json.type) || 'top';
  var typeLabel = getTypeLabel(type); // CORRECTIF BUG 3 : appel dynamique
  var contribName = s.contributor_name || '—';
  var date = new Date(s.submitted_at).toLocaleDateString('fr-FR');
  var statusLabel = {pending: 'En attente', approved: 'Validé', rejected: 'Refusé'}[s.status] || s.status;
  var cardId = 'sub-' + s.id;

  // Sous-titre selon le type
  var subtitle = '';
  var nbFilms = 0;
  if(type === 'top'){
    var cineaste = s.parsed_json && s.parsed_json.cineaste ? s.parsed_json.cineaste : '—';
    nbFilms = s.parsed_json && s.parsed_json.films ? s.parsed_json.films.length : 0;
    subtitle = cineaste + ' · ' + nbFilms + ' film' + (nbFilms > 1 ? 's' : '');
  } else if(type === 'favoris' || type === 'autres_cineastes'){
    var nb = s.parsed_json && s.parsed_json.cineastes ? s.parsed_json.cineastes.length : 0;
    subtitle = nb + ' cinéaste' + (nb > 1 ? 's' : '');
  } else if(type === 'films_favoris' || type === 'autres_films'){
    nb = s.parsed_json && s.parsed_json.films ? s.parsed_json.films.length : 0;
    subtitle = nb + ' film' + (nb > 1 ? 's' : '');
  } else if(type === 'presentation'){
    var txt = s.parsed_json && s.parsed_json.texte ? s.parsed_json.texte : '';
    subtitle = txt.slice(0, 60) + (txt.length > 60 ? '…' : '');
  }

  var card = document.createElement('div');
  card.className = 'submission-card ' + s.status;

  var header = document.createElement('div');
  header.className = 'submission-header';
  var infoDiv = document.createElement('div');
  infoDiv.className = 'submission-info';

  var namesDiv = document.createElement('div');
  namesDiv.className = 'submission-names';
  var contribDiv = document.createElement('span');
  contribDiv.className = 'submission-contrib';
  contribDiv.textContent = contribName;
  namesDiv.appendChild(contribDiv);
  if(type === 'top'){
    var cineasteNomEl = document.createElement('span');
    cineasteNomEl.className = 'submission-cineaste-nom';
    var cineasteNomTxt = s.parsed_json && s.parsed_json.cineaste ? s.parsed_json.cineaste : '—';
    var arrowEl = document.createElement('span');
    arrowEl.className = 'submission-names-sep';
    arrowEl.textContent = '→';
    namesDiv.appendChild(arrowEl);
    cineasteNomEl.textContent = cineasteNomTxt;
    namesDiv.appendChild(cineasteNomEl);
  }
  var badge = document.createElement('span');
  badge.className = 'type-badge ' + type;
  badge.textContent = typeLabel;
  namesDiv.appendChild(badge);
  if(type === 'top'){
    var modifBadge = document.createElement('span');
    var isModif = isTopModification(s);
    modifBadge.className = 'modif-badge ' + (isModif ? 'modification' : 'nouveau');
    modifBadge.textContent = isModif ? 'Modification' : 'Nouveau';
    namesDiv.appendChild(modifBadge);
  }
  var cineasteDiv = document.createElement('div');
  cineasteDiv.className = 'submission-meta-line';
  cineasteDiv.textContent = (type === 'top' ? (nbFilms + ' film' + (nbFilms > 1 ? 's' : '')) : subtitle) + ' · ' + date;
  infoDiv.appendChild(namesDiv);
  infoDiv.appendChild(cineasteDiv);
  var statusSpan = document.createElement('span');
  statusSpan.className = 'submission-status ' + s.status;
  statusSpan.textContent = statusLabel;
  header.appendChild(infoDiv);
  header.appendChild(statusSpan);
  header.addEventListener('click', function(){
    document.getElementById(cardId).classList.toggle('visible');
  });

  var body = document.createElement('div');
  body.className = 'submission-body';
  body.id = cardId;

  // Contenu selon le type
  var contentEl = document.createElement('div');

  if(type === 'top'){
    var films = s.parsed_json && s.parsed_json.films ? s.parsed_json.films : [];
    var ol = document.createElement('ol');
    ol.className = 'submission-films';
    films.forEach(function(f, iF){
      // Intertitre devant le premier film « vu mais non classé ».
      tcPoserIntertitreNC(ol, films, iF);
      var li = document.createElement('li');
      if(f && f.nc) li.className = 'tc-nc';
      li.textContent = f.titre;
      if(f.annee){ var ys=document.createElement('span');ys.style.color='var(--brun-pale)';ys.style.fontSize='13px';ys.textContent=' ('+f.annee+')';li.appendChild(ys); }
      ol.appendChild(li);
    });
    contentEl.appendChild(ol);
  } else if(type === 'favoris' || type === 'autres_cineastes'){
    var cineastes = s.parsed_json && s.parsed_json.cineastes ? s.parsed_json.cineastes : [];
    var chipsDiv = document.createElement('div');
    chipsDiv.className = 'admin-chips';
    cineastes.forEach(function(c){
      var chip = document.createElement('div');
      chip.className = 'admin-chip';
      chip.textContent = c;
      chipsDiv.appendChild(chip);
    });
    contentEl.appendChild(chipsDiv);
  } else if(type === 'films_favoris' || type === 'autres_films'){
    films = s.parsed_json && s.parsed_json.films ? s.parsed_json.films : [];
    var ul = document.createElement('ul');
    ul.className = 'submission-films';
    films.forEach(function(f){
      var li = document.createElement('li');
      li.textContent = f.titre;
      if(f.annee){ var ys=document.createElement('span');ys.style.color='var(--brun-pale)';ys.style.fontSize='13px';ys.textContent=' ('+f.annee+')';li.appendChild(ys); }
      ul.appendChild(li);
    });
    contentEl.appendChild(ul);
  } else if(type === 'presentation'){
    var p = document.createElement('p');
    p.style.cssText = 'font-size:17px;line-height:1.7;padding:8px 0;font-style:italic;color:var(--brun)';
    p.textContent = s.parsed_json && s.parsed_json.texte ? s.parsed_json.texte : '';
    contentEl.appendChild(p);
  }

  body.appendChild(contentEl);

  // Zone edition
  if(s.status === 'pending'){
    // Bouton editer
    var editBtn = document.createElement('button');
    editBtn.className = 'btn-edit';
    editBtn.textContent = 'Modifier';
    var editZone = document.createElement('div');
    editZone.className = 'edit-zone';

    // Contenu editable selon le type
    var editTextarea = document.createElement('textarea');
    editTextarea.className = 'edit-textarea';

    if(type === 'top'){
      films = s.parsed_json && s.parsed_json.films ? s.parsed_json.films : [];
      // La ligne-repère « vus mais non classés » figure dans le texte quand le
      // top a une partie non classée : la relecture la reconnaît.
      editTextarea.value = tcFilmsVersTexte(films);
    } else if(type === 'favoris' || type === 'autres_cineastes'){
      cineastes = s.parsed_json && s.parsed_json.cineastes ? s.parsed_json.cineastes : [];
      editTextarea.value = cineastes.join('\n');
    } else if(type === 'films_favoris' || type === 'autres_films'){
      films = s.parsed_json && s.parsed_json.films ? s.parsed_json.films : [];
      editTextarea.value = films.map(function(f){
        return f.titre+(f.annee?' ('+f.annee+')':'');
      }).join('\n');
    } else if(type === 'presentation'){
      editTextarea.value = s.parsed_json && s.parsed_json.texte ? s.parsed_json.texte : '';
    }

    // UNE CORRECTION TAPÉE COMPTE, QUE L'ÉDITEUR SOIT RESTÉ OUVERT OU NON. Le
    // refermer avant de valider la perdait sans un mot, et c'est le top
    // d'origine qui partait en ligne.
    var texteOrigine = editTextarea.value;
    if(typeof s._brouillon === 'string') editTextarea.value = s._brouillon;
    var estCorrige = function(){ return editTextarea.value !== texteOrigine; };
    var suivreCorrection = function(){
      // La correction suit la soumission : changer de filtre ne la perd pas.
      s._brouillon = estCorrige() ? editTextarea.value : null;
      card.classList.toggle('a-modifs', estCorrige());
      approveBtn.textContent = estCorrige() ? 'Valider corrigé' : 'Valider';
    };
    editTextarea.addEventListener('input', suivreCorrection);
    editBtn.addEventListener('click', function(){
      var ouvert = editZone.classList.toggle('visible');
      if(ouvert){ body.classList.add('visible'); editTextarea.focus({ preventScroll: true }); }
      editBtn.textContent = ouvert ? 'Fermer' : 'Modifier';
    });

    editZone.appendChild(editTextarea);
    body.insertBefore(editZone, body.firstChild);

    // Actions valider/rejeter
    var actionsDiv = document.createElement('div');
    actionsDiv.className = 'submission-actions';

    var approveBtn = document.createElement('button');
    approveBtn.className = 'btn-approve';
    approveBtn.textContent = 'Valider';
    approveBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      var cineasteTxt = s.parsed_json && s.parsed_json.cineaste;
      var confirmMsg = (type === 'top' && cineasteTxt)
        ? 'Valider le top de ' + contribName + ' pour ' + cineasteTxt + ' ?'
        : 'Valider cette soumission de ' + contribName + ' ?';
      if(estCorrige()) confirmMsg += '\n\nLe texte publié sera celui que vous avez corrigé.';
      showConfirmModal(confirmMsg, async function(){
        approveBtn.disabled = true;
        approveBtn.textContent = 'Validation…';
        try{
          var ok = estCorrige()
            ? await updateSubmissionWithEdit(s.id, s, type, editTextarea.value)
            : await updateSubmission(s.id, 'approved', s);
          if(!ok){
            approveBtn.disabled = false;
            approveBtn.textContent = estCorrige() ? 'Valider corrigé' : 'Valider';
          }
        }catch(err){
          console.error('Erreur lors de la validation:', err);
          showSubmissionsError('Erreur inattendue lors de la validation : ' + friendlyError(err));
          approveBtn.disabled = false;
          approveBtn.textContent = 'Valider';
        }
      }, { oui: 'Valider' });
    });

    var rejectBtn = document.createElement('button');
    rejectBtn.className = 'btn-reject';
    rejectBtn.textContent = 'Rejeter';
    // CORRECTIF BUG 2 : confirmation avant rejet (comme pour la validation)
    rejectBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      showConfirmModal((type === 'top' && s.parsed_json && s.parsed_json.cineaste
        ? 'Rejeter le top de ' + contribName + ' pour ' + s.parsed_json.cineaste : 'Rejeter cette soumission de ' + contribName) + ' ?', async function(){
        approveBtn.disabled = true;
        rejectBtn.disabled = true;
        rejectBtn.textContent = 'Rejet…';
        try{
          var ok = await updateSubmission(s.id, 'rejected');
          if(!ok){
            approveBtn.disabled = false;
            rejectBtn.disabled = false;
            rejectBtn.textContent = 'Rejeter';
          }
        }catch(err){
          console.error('Erreur lors du rejet:', err);
          showSubmissionsError('Erreur lors de la mise à jour : ' + friendlyError(err));
          approveBtn.disabled = false;
          rejectBtn.disabled = false;
          rejectBtn.textContent = 'Rejeter';
        }
      }, { oui: 'Rejeter', danger: true });
    });

    actionsDiv.appendChild(editBtn);
    actionsDiv.appendChild(rejectBtn);
    actionsDiv.appendChild(approveBtn);
    admActionsEnTete(header, actionsDiv);
    if(estCorrige()) suivreCorrection();
    // Le contenu à juger est sous les yeux, sans clic.
    body.classList.add('visible');
  }

  // ── DÉVALIDER UN TOP DÉJÀ VALIDÉ ───────────────────────────────────────
  // Jusqu'ici une validation ne se défaisait pas : le top restait sur le
  // site, son entrée restait dans le fil d'actualités, la notification dans
  // la boîte du cinéphile. Ce bouton défait les trois d'un seul mouvement et
  // remet la soumission dans la file — où elle pourra être revalidée, ou
  // rejetée. C'est le geste déjà offert pour les courants et pour les
  // propositions de cinéastes, au même endroit de la carte, avec le même
  // décompte annoncé avant d'appliquer.
  //
  // SEULEMENT LES TOPS, et c'est délibéré. Valider des favoris, des films
  // favoris ou une présentation ÉCRASE le champ correspondant du profil, et
  // l'ancienne valeur n'est conservée nulle part : « Dévalider » n'y
  // rendrait rien, et le bouton promettrait ce qu'il ne peut pas tenir. La
  // fonction SQL applique le même refus de son côté.
  if(s.status === 'approved' && type === 'top'){
    var devActions = document.createElement('div');
    devActions.className = 'submission-actions';
    var devTopBtn = document.createElement('button');
    devTopBtn.className = 'btn-devalider';
    devTopBtn.textContent = 'Dévalider';
    devTopBtn.title = 'Retirer le top du site, supprimer la notification, et remettre la soumission en attente';
    devTopBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      devaliderTop(s, devTopBtn, card);
    });
    devActions.appendChild(devTopBtn);
    body.appendChild(devActions);

    var devNote = document.createElement('div');
    devNote.className = 'courant-rang-note';
    devNote.textContent = 'Retire le top du site, supprime l\'actualité et la notification, et remet '
      + 'la soumission en attente. Le décompte exact est affiché avant d\'appliquer.';
    body.appendChild(devNote);
  }

  // Texte brut (repliable)
  if(s.raw_text && type === 'top'){
    var rawDiv = document.createElement('div');
    rawDiv.className = 'submission-raw';
    rawDiv.textContent = s.raw_text;
    body.appendChild(rawDiv);
  }

  card.appendChild(header);
  card.appendChild(body);
  container.appendChild(card);
}

// LA FILE D'ATTENTE, ET ELLE SEULE. Toutes les soumissions en attente restent
// chargées, quelle que soit leur date ; les validées et les rejetées ne sont
// lues qu'à l'ouverture de leur filtre (chargerSoumissionsTraitees).
var _subsPretes = false;
async function loadSubmissions(){
  var container = document.getElementById('submissions-list');
  showSubmissionsError('');
  var rows = [];
  try {
    for(var offset = 0; ; offset += 1000){
      var r = await tcWithRetryTimeout(function(){
        return sb.from('submissions')
          .select('*, contributors(display_name)')
          .eq('status', 'pending')
          .order('submitted_at', { ascending: false })
          .range(offset, offset + 999);
      });
      if(r && r.error) throw r.error;
      rows = rows.concat(r.data || []);
      if((r.data || []).length < 1000) break;
    }
  } catch(err){
    // Une ERREUR ne doit pas s'afficher comme « rien en attente ».
    allSubmissions = [];
    var subErrMsg = 'Erreur de chargement des soumissions : ' + friendlyError(err);
    showSubmissionsError(subErrMsg);
    if(currentFilter === 'pending') container.innerHTML = '<div class="empty-state">' + escapeHtml(subErrMsg) + '</div>';
    return;
  }
  rows.forEach(admNommerSoumission);
  await loadModificationDetectionData(rows);
  allSubmissions.forEach(function(a){
    var b = typeof a._brouillon === 'string' && rows.find(function(x){ return x.id === a.id; });
    if(b) b._brouillon = a._brouillon;
  });
  allSubmissions = rows;
  _subsPretes = true;
  if(currentFilter === 'pending') renderSubmissions();
}

async function updateSubmissionWithEdit(id, s, type, editedText){
  // Parser texte edite et MAJ parsed_json
  var newParsedJson = Object.assign({}, s.parsed_json);

  if(type === 'top'){
    var films = tcRelireTexteEdite(editedText).filter(function(f){ return f.titre; });
    newParsedJson.films = films;
  } else if(type === 'favoris' || type === 'autres_cineastes'){
    newParsedJson.cineastes = editedText.split('\n').map(function(l){ return l.trim(); }).filter(Boolean);
  } else if(type === 'films_favoris' || type === 'autres_films'){
    var lines = editedText.split('\n').filter(function(l){ return l.trim(); });
    films = lines.map(function(line){
      var am = line.match(/\((\d{4})\)\s*$/);
      var annee = am ? parseInt(am[1]) : null;
      var titre = line.replace(/\(\d{4}\)\s*$/, '').trim();
      return { titre: titre, annee: annee };
    }).filter(function(f){ return f.titre; });
    newParsedJson.films = films;
  } else if(type === 'presentation'){
    newParsedJson.texte = editedText.trim();
  }

  newParsedJson.approvalCount = ((s.parsed_json && s.parsed_json.approvalCount) || 0) + 1;
  newParsedJson.isModification = newParsedJson.isModification || newParsedJson.approvalCount > 1 || await legacyTopExists(s, newParsedJson);
  showSubmissionsError('');
  // Filet anti-doublon : retirer toute autre submission déjà approuvée du couple
  // AVANT de valider celle-ci (sinon l'index unique en base refuserait l'écriture).
  await removeDuplicateApprovedSubmissions(s, newParsedJson, id);
  // UPDATE idempotent (valeurs fixes calculées avant l'appel) : timeout/retry sûr.
  var res = await tcWithRetryTimeout(function(){
    return sb.from('submissions')
      .update({ status: 'approved', parsed_json: newParsedJson, reviewed_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');
  });
  if(res.error){ console.error('Erreur approbation:', res.error.message); showSubmissionsError('Erreur lors de la validation : ' + friendlyError(res.error)); return false; }
  if(!res.data || !res.data.length){ showSubmissionsError('La validation n\'a pas abouti — vérifiez les droits de la table submissions.'); return false; }
  await applySubmissionToContributor(s, newParsedJson);
  await removeLegacyTopDuplicate(s, newParsedJson);
  // Le cinéphile est prévenu comme pour une validation sans retouche : ce
  // chemin-ci l'oubliait.
  admNotifierTopValide(s, newParsedJson);
  showAdminNotice('✓ Soumission validée avec vos corrections.', true);
  admSoumissionTraitee(id, newParsedJson);
  renderDashboard(true);
  return true;
}

async function legacyTopExists(submission, parsedJson){
  var type = (parsedJson && parsedJson.type) || 'top';
  var contributorId = submission && submission.contributor_id;
  var cineaste = parsedJson && parsedJson.cineaste;
  if(!contributorId || type !== 'top' || !cineaste) return false;
  var res = await tcWithRetryTimeout(function(){ return sb.from('tops').select('id').eq('contributor_id', contributorId).eq('cineaste_nom', cineaste).limit(1); });
  if(res.error){ console.error('Erreur vérification doublon table tops:', res.error.message); return false; }
  return !!(res.data && res.data.length);
}

async function removeLegacyTopDuplicate(submission, parsedJson){
  var type = (parsedJson && parsedJson.type) || 'top';
  var contributorId = submission && submission.contributor_id;
  var cineaste = parsedJson && parsedJson.cineaste;
  if(!contributorId || type !== 'top' || !cineaste) return;
  var existedBefore = await legacyTopExists(submission, parsedJson);
  if(!existedBefore) return;
  // DELETE idempotent (par clés contributor+cineaste) : timeout/retry sûr.
  var res = await tcWithRetryTimeout(function(){ return sb.from('tops').delete().eq('contributor_id', contributorId).eq('cineaste_nom', cineaste).select('id'); });
  if(res.error){
    console.error('Erreur suppression doublon table tops:', res.error.message);
    showSubmissionsError('Le top a été validé, mais la suppression de l\'ancien doublon dans la table "tops" a échoué : ' + friendlyError(res.error));
  } else if(!res.data || !res.data.length){
    console.error('Suppression doublon table tops : 0 ligne supprimée malgré une ligne existante (droits insuffisants ?)');
    showSubmissionsError('Le top a été validé, mais l\'ancien doublon dans la table "tops" n\'a pas pu être supprimé — vérifiez les droits sur cette table.');
  }
}

// Filet anti-doublon (table submissions) : supprime toute AUTRE submission déjà
// approuvée pour le même couple (contributeur, cinéaste). À appeler AVANT de
// valider la nouvelle, pour ne jamais avoir deux tops approuvés (et ne pas heurter
// l'index unique en base). Le filtre parsed_json->>'cineaste' n'étant pas
// exploitable via l'API REST, on récupère les submissions approuvées du
// contributeur et on filtre côté client (comparaison exacte, comme l'index).
// En pratique ne se déclenche que sur d'éventuelles données héritées.
async function removeDuplicateApprovedSubmissions(submission, parsedJson, keepId){
  var type = (parsedJson && parsedJson.type) || 'top';
  var contributorId = submission && submission.contributor_id;
  var cineaste = parsedJson && parsedJson.cineaste;
  if(!contributorId || type !== 'top' || !cineaste) return;
  var res = await tcWithRetryTimeout(function(){
    return sb.from('submissions').select('id, parsed_json')
      .eq('contributor_id', contributorId)
      .eq('status', 'approved')
      .filter('parsed_json->>cineaste', 'eq', cineaste)
      .limit(1000);
  });
  if(!res || res.error || !res.data) return;
  var dupIds = res.data.filter(function(row){
    return row.id !== keepId && row.parsed_json && row.parsed_json.cineaste === cineaste;
  }).map(function(row){ return row.id; });
  if(!dupIds.length) return;
  // DELETE idempotent (par ids) : timeout/retry sûr. Résultat vérifié et journalisé
  // (un échec de nettoyage n'est pas bloquant mais ne doit plus passer inaperçu).
  var delRes = await tcWithRetryTimeout(function(){ return sb.from('submissions').delete().in('id', dupIds).select('id'); });
  if(delRes && delRes.error){ console.error('Nettoyage doublons submissions échoué :', delRes.error.message); }
  else if(delRes && (!delRes.data || !delRes.data.length)){ console.error('Nettoyage doublons submissions : 0 ligne supprimée (droits insuffisants ?).'); }
}

async function applySubmissionToContributor(submission, parsedJson){
  var type = (parsedJson && parsedJson.type) || 'top';
  var contributorId = submission && submission.contributor_id;
  if(!contributorId || type === 'top') return;

  var update = {};
  if(type === 'favoris'){
    update.cineaste_coeur = parsedJson.cineastes || [];
  } else if(type === 'autres_cineastes'){
    update.cineaste_autres = parsedJson.cineastes || [];
  } else if(type === 'films_favoris'){
    update.film_coeur = (parsedJson.films || []).map(function(f){
      return f.titre + (f.annee ? ' (' + f.annee + ')' : '');
    });
  } else if(type === 'autres_films'){
    update.film_autres = (parsedJson.films || []).map(function(f){
      return f.titre + (f.annee ? ' (' + f.annee + ')' : '');
    });
  } else if(type === 'presentation'){
    update.presentation = parsedJson.texte || '';
  }

  if(Object.keys(update).length === 0) return;
  // UPDATE idempotent (valeurs fixes) : timeout/retry sûr.
  var res = await tcWithRetryTimeout(function(){ return sb.from('contributors').update(update).eq('id', contributorId).select('id'); });
  if(res.error){ console.error('Erreur mise à jour profil contributeur:', res.error.message); showSubmissionsError('Erreur mise à jour profil : ' + friendlyError(res.error)); }
  else if(!res.data || !res.data.length){ console.error('Mise à jour profil contributeur : 0 lignes affectées'); showSubmissionsError('La mise à jour du profil contributeur n\'a pas abouti — vérifiez les droits de la table contributors.'); }
}

// Notifier le cinéphile que son top soumis ou modifié a été validé.
function admNotifierTopValide(submission, parsedJson){
  if(!submission.contributor_id) return;
  var cineaste = (parsedJson && parsedJson.cineaste) || null;
  admCreateNotification({
    recipient_contributor_id: submission.contributor_id,
    type: 'top_approved',
    cineaste_nom: cineaste,
    data: { cineaste_nom: cineaste }
  });
}

async function updateSubmission(id, status, submission){
  showSubmissionsError('');
  var update = { status: status, reviewed_at: new Date().toISOString() }; // date de validation/revue
  if(status === 'approved' && submission){
    var prevCount = (submission.parsed_json && submission.parsed_json.approvalCount) || 0;
    var isModification = (submission.parsed_json && submission.parsed_json.isModification) || prevCount > 0 || await legacyTopExists(submission, submission.parsed_json);
    update.parsed_json = Object.assign({}, submission.parsed_json, { approvalCount: prevCount + 1, isModification: isModification });
    // Filet anti-doublon : retirer toute autre submission déjà approuvée du couple
    // AVANT de valider celle-ci (sinon l'index unique en base refuserait l'écriture).
    await removeDuplicateApprovedSubmissions(submission, update.parsed_json, id);
  }
  // UPDATE idempotent (valeurs fixes calculées avant l'appel) : timeout/retry sûr.
  var res = await tcWithRetryTimeout(function(){ return sb.from('submissions').update(update).eq('id', id).select('id'); });
  if(res.error){ console.error('Erreur mise à jour statut:', res.error.message); showSubmissionsError('Erreur lors de la mise à jour : ' + friendlyError(res.error)); return false; }
  if(!res.data || !res.data.length){ showSubmissionsError('La mise à jour n\'a pas abouti — vérifiez les droits de la table submissions.'); return false; }
  if(status === 'approved' && submission){
    await applySubmissionToContributor(submission, submission.parsed_json);
    await removeLegacyTopDuplicate(submission, submission.parsed_json);
    admNotifierTopValide(submission, submission.parsed_json);
  }
  showAdminNotice(status === 'approved' ? '✓ Soumission validée et prise en compte.' : '✓ Soumission rejetée et prise en compte.', true);
  admSoumissionTraitee(id, status === 'approved' ? update.parsed_json : null);
  renderDashboard(true);
  return true;
}

// ── DÉVALIDER UN TOP DÉJÀ VALIDÉ ──────────────────────────────────────────
// Deux appels, et le premier ne supprime rien : tc_admin_devalider_top
// appelée avec p_confirmer = false se contente de compter, et c'est ce
// compte-là qui s'écrit dans la fenêtre de confirmation. Annoncer « la
// notification » avant d'en supprimer une qui n'existait plus, ou taire les
// quatre notifications d'un top validé quatre fois, ce serait demander
// d'approuver à l'aveugle.
//
// POURQUOI UNE FONCTION SQL, ET NON TROIS ÉCRITURES D'ICI. Le back-office a
// bien le droit de modifier une soumission et de supprimer une notification,
// mais il n'a PAS celui de LIRE la table `notifications` : la seule politique
// de lecture ne montre à chacun que sa propre boîte. Un décompte fait depuis
// le navigateur annoncerait donc toujours « 0 notification », juste avant
// d'en supprimer une. C'est déjà la raison des deux autres dévalidations.
async function devaliderTop(s, btn, card){
  if(btn) btn.disabled = true;
  var res;
  try {
    // Lecture seule : rejouable sans dommage, donc les relances par défaut.
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_devalider_top', { p_submission_id: s.id, p_confirmer: false });
    });
  } catch(err){
    showAdminNotice(messageRpcAbsent(err, 'tc_admin_devalider_top',
      'A-FAIRE-DANS-SUPABASE-19-devalider-top.sql'), false);
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] décompte de la dévalidation : ' + (res.error.message || ''), res.error);
    showAdminNotice(messageRpcAbsent(res.error, 'tc_admin_devalider_top',
      'A-FAIRE-DANS-SUPABASE-19-devalider-top.sql'), false);
    return;
  }

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var qui = r.cinephile || s.contributor_name || '?';
  var quoi = r.cineaste || '?';
  var recap = [
    admLigneCompte(nb(r.films), 'film quitte le site', 'films quittent le site'),
    admLigneCompte(nb(r.notifications), 'notification de validation supprimée',
      'notifications de validation supprimées')
  ].join('\n');

  showConfirmModal(
    'Dévalider le top de ' + qui + ' pour ' + quoi + ' ?\n\n' + recap
      + (nb(r.validations) > 1 ? '\n\nCe top a déjà été validé ' + nb(r.validations)
          + ' fois : le compteur recule d\'un cran, et non à zéro.' : '')
      + '\n\nLa soumission repart en attente : elle réapparaîtra dans la file, et pourra être '
      + 'revalidée ou rejetée. Son texte et ses films sont conservés tels quels — rien de ce '
      + 'que le cinéphile a écrit n\'est perdu.'
      + '\nL\'actualité du top disparaît du fil, puisqu\'elle se lit sur le statut.',
    function(){ appliquerDevalidationTop(s, btn, card); },
    { oui: 'Dévalider', danger: true }
  );
}

async function appliquerDevalidationTop(s, btn, card){
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_devalider_top', { p_submission_id: s.id, p_confirmer: true });
    }, { retries: 0 });
  } catch(err){ admErreur(null, err, 'dévalidation d\'un top'); if(btn) btn.disabled = false; return; }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] dévalidation d\'un top : ' + (res.error.message || ''), res.error);
    showAdminNotice(friendlyError(res.error), false);
    return;
  }

  var r = res.data || {};
  showAdminNotice('Top de ' + (r.cinephile || s.contributor_name || '?') + ' pour '
    + (r.cineaste || '?') + ' dévalidé — la soumission est de nouveau en attente.', true);
  _subsTraitees = _subsTraitees.filter(function(x){ return x.id !== s.id; });
  if(currentFilter !== 'pending') admRetirerCarte(card, admVideSoumissions());
  loadSubmissions();   // la file d'attente seule : quelques lignes
  // La soumission repart en attente : le tableau de bord doit le montrer tout
  // de suite. `true` passe outre le cache de 25 s, sans quoi les compteurs
  // resteraient ceux d'avant la dévalidation.
  renderDashboard(true);
  refreshStatsIfActive();
  admPrevenirLeSite();
}

function showSubmissionsError(msg){
  var el = document.getElementById('submissions-error');
  if(!el) return;
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}

// ═══════════════════════════════════════════════════════════════
// PROPOSITIONS CINÉASTES
// ═══════════════════════════════════════════════════════════════
var currentPropFilter = 'pending';
var allProposals = [];

document.querySelectorAll('[data-prop-filter]').forEach(function(btn){
  btn.addEventListener('click', function(){
    var enCours = document.querySelector('#propositions-list .a-modifs');
    if(enCours){
      showConfirmModal('Abandonner les corrections en cours ?\n\nUne proposition a été modifiée sans être enregistrée.', function(){
        enCours.parentNode.innerHTML = '';
        btn.click();
      }, { oui: 'Abandonner', danger: true });
      return;
    }
    document.querySelectorAll('[data-prop-filter]').forEach(function(b){ b.classList.remove('active'); });
    btn.classList.add('active');
    currentPropFilter = btn.getAttribute('data-prop-filter');
    admMontrerRecherche('propositions-recherche', currentPropFilter !== 'pending');
    if(currentPropFilter === 'pending') renderProposals(); else chargerPropositionsValidees();
  });
});

admBrancherRecherche('propositions-recherche', function(){ chargerPropositionsValidees(); });

// La file d'attente seule. L'historique — plus de mille propositions — n'est lu
// qu'à l'ouverture de son filtre, cinquante à la fois, ou par la recherche : la
// liste s'arrêtait aux cinq cents plus récentes, et les autres ne pouvaient
// plus être dévalidées.
var _propsPretes = false;
async function loadProposals(){
  var container = document.getElementById('propositions-list');
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('cineaste_proposals').select('*').eq('status', 'pending')
        .order('submitted_at', { ascending: false }).limit(1000);
    });
    if(res.error) throw res.error;
  } catch(err){
    if(currentPropFilter === 'pending') container.innerHTML = '<div class="empty-state">Erreur : ' + escapeHtml(friendlyError(err)) + '</div>';
    return;
  }
  allProposals = res.data || [];
  _propsPretes = true;
  if(currentPropFilter === 'pending') renderProposals();
}

var _propsValidees = [];
var _propsJeton = 0;
async function chargerPropositionsValidees(){
  if(currentPropFilter === 'pending') return;
  var container = document.getElementById('propositions-list');
  var noms = admNomsCherches(admRecherche('propositions-recherche'));
  var jeton = ++_propsJeton;
  if(noms && !noms.length){ _propsValidees = []; renderProposals(); return; }
  container.innerHTML = '<div class="empty-state">Chargement…</div>';
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      var r = sb.from('cineaste_proposals').select('*').eq('status', 'approved');
      // La table sépare nom et prénom : on demande les noms de famille, et le
      // tri fin se fait ici.
      if(noms) r = r.in('nom', noms.map(function(n){ return n.split(', ')[0]; }));
      return r.order('submitted_at', { ascending: false }).limit(ADM_HISTORIQUE);
    });
    if(res.error) throw res.error;
  } catch(err){
    if(jeton === _propsJeton) container.innerHTML = '<div class="empty-state">Erreur : ' + escapeHtml(friendlyError(err)) + '</div>';
    return;
  }
  if(jeton !== _propsJeton || currentPropFilter === 'pending') return;
  _propsValidees = (res.data || []).filter(function(p){
    return !noms || noms.indexOf(cineasteNomFromProposal(p)) !== -1;
  });
  renderProposals();
}

// Une proposition approuvée ou dévalidée quitte la liste affichée.
function admPropositionTraitee(p, card){
  allProposals = allProposals.filter(function(x){ return x.id !== p.id; });
  _propsValidees = _propsValidees.filter(function(x){ return x.id !== p.id; });
  admRetirerCarte(card, admVidePropositions());
}
function admVidePropositions(){
  return currentPropFilter === 'pending' ? 'Rien en attente. Tout est à jour.' : 'Aucune proposition.';
}

function renderProposals(){
  var container = document.getElementById('propositions-list');
  var rows = currentPropFilter === 'pending' ? allProposals : _propsValidees;
  container.innerHTML = '';
  if(!rows.length){
    container.innerHTML = '<div class="empty-state">' + admVidePropositions() + '</div>';
    return;
  }
  rows.forEach(function(p){ buildProposalCard(p, container); });
  if(currentPropFilter !== 'pending') admNoteHistorique(container, rows.length, admRecherche('propositions-recherche').trim());
}

// Un champ de l'éditeur sous son intitulé : un texte d'aide grisé disparaît
// dès que le champ est rempli, et il ne reste que des nombres sans nom.
function admChamp(etiquette, champ){
  var w = document.createElement('label');
  w.className = 'adm-champ';
  var t = document.createElement('span');
  t.textContent = etiquette;
  w.appendChild(t);
  w.appendChild(champ);
  return w;
}

// Les dates d'un membre : « 1944–2024 », « 1944 », « ?–1983 », ou '' si rien
// n'est renseigné. Sert à lire un duo membre par membre.
function propAnneesAdmin(naissance, deces){
  if(!naissance && !deces) return '';
  if(naissance && deces) return naissance + '–' + deces;
  return deces ? ('?–' + deces) : String(naissance);
}

function buildProposalCard(p, container){
    var nomComplet = (p.prenom ? p.prenom + ' ' : '') + p.nom;
    var annees = [];
    if(p.duo){
      // Un duo porte deux jeux de dates, lus membre par membre.
      var _m1 = propAnneesAdmin(p.annee_naissance, p.annee_deces);
      var _m2 = propAnneesAdmin(p.annee_naissance2, p.annee_deces2);
      if(_m1 || _m2) annees.push((_m1 || '?') + ' / ' + (_m2 || '?'));
    } else {
      if(p.annee_naissance) annees.push('né(e) en ' + p.annee_naissance);
      if(p.annee_deces) annees.push('décédé en ' + p.annee_deces);
    }
    // Les pays de carrière — jusqu'à trois —, dans l'ordre chronologique.
    if(typeof tcCountryLabel === 'function'){
      [p.pays, p.pays2, p.pays3].forEach(function(_code){
        if(!_code) return;
        var _pl = tcCountryLabel(_code);
        if(_pl) annees.push(_pl);
      });
    }

    var card = document.createElement('div'); card.className = 'prop-card';

    var headerEl = document.createElement('div'); headerEl.className = 'prop-card-header';

    var photoImg = tcProposalPhotoImg(p.nom, p.prenom, p.photo_tmdb, 'prop-photo');
    if(photoImg) headerEl.appendChild(photoImg);

    var infoEl = document.createElement('div'); infoEl.className = 'prop-card-info';

    var nameEl = document.createElement('div'); nameEl.className = 'prop-card-name'; nameEl.textContent = nomComplet;
    if(p.duo){
      var duoBadge = document.createElement('span');
      duoBadge.className = 'prop-duo-badge';
      duoBadge.textContent = 'Duo';
      nameEl.appendChild(document.createTextNode(' '));
      nameEl.appendChild(duoBadge);
    }
    infoEl.appendChild(nameEl);

    if(typeof tcFlagHtml === 'function'){
      var flagHtml = [p.pays, p.pays2, p.pays3].map(function(_code){
        return _code ? tcFlagHtml(_code, 'prop-flag', 'Pays de carrière') : '';
      }).join('');
      if(flagHtml){
        var flagWrap = document.createElement('div'); flagWrap.className = 'prop-flag-wrap'; flagWrap.innerHTML = flagHtml;
        infoEl.appendChild(flagWrap);
      }
    }

    var metaEl = document.createElement('div'); metaEl.className = 'prop-card-meta'; metaEl.textContent = annees.length ? annees.join(', ') : 'Années non renseignées';
    infoEl.appendChild(metaEl);

    headerEl.appendChild(infoEl);

    var footer = document.createElement('div'); footer.className = 'prop-card-footer';

    var byEl = document.createElement('span'); byEl.className = 'prop-by';
    byEl.textContent = 'par ' + (p.contributor_name || '?');

    var actionsEl = document.createElement('div'); actionsEl.className = 'prop-actions';

    if(p.status === 'pending'){
      // Zone d'édition : mêmes informations que la proposition, modifiables
      // AVANT la validation ou SANS elle (comme pour les soumissions de tops).
      // Deux boutons s'en servent désormais — « Enregistrer », qui écrit les
      // corrections en laissant la proposition en attente, et « Approuver »,
      // qui les écrit et crée la fiche dans la foulée.
      var editBtn = document.createElement('button'); editBtn.className = 'btn-edit'; editBtn.textContent = 'Modifier';
      var editZone = document.createElement('div'); editZone.className = 'edit-zone';

      var prenomInput = document.createElement('input');
      prenomInput.type = 'text'; prenomInput.className = 'autocomplete-input';
      prenomInput.value = p.prenom || ''; prenomInput.placeholder = 'Prénom *';

      var nomInput = document.createElement('input');
      // PAS DE text-transform ICI : l'index écrit McCAREY, DeMILLE, LaBRUCE,
      // MacDOUGALL, St. CLAIR — les capitales forcées rendaient ces noms-là
      // impossibles à corriger avant validation.
      nomInput.type = 'text'; nomInput.className = 'autocomplete-input';
      nomInput.value = p.nom || '';
      nomInput.placeholder = p.duo ? 'Nom du duo *' : 'Nom *';

      // Les deux pays de carrière, par le même sélecteur que l'éditeur de
      // fiche : un modèle fabriqué une fois puis cloné, qui sait aussi
      // réintroduire un code retiré de flagsdata.js entre-temps plutôt que
      // de l'effacer en silence (voir flagsCountrySelect).
      var paysSelect = flagsCountrySelect(p.pays || '');
      var pays2Select = flagsCountrySelect(p.pays2 || '', 'flags-select-2');
      var pays3Select = flagsCountrySelect(p.pays3 || '', 'flags-select-3');

      var naissanceInput = document.createElement('input');
      naissanceInput.type = 'number'; naissanceInput.className = 'autocomplete-input';
      naissanceInput.value = p.annee_naissance || ''; naissanceInput.placeholder = 'Année de naissance *';

      var decesInput = document.createElement('input');
      decesInput.type = 'number'; decesInput.className = 'autocomplete-input';
      decesInput.value = p.annee_deces || ''; decesInput.placeholder = 'Année de décès';

      var photoInput = document.createElement('input');
      photoInput.type = 'text'; photoInput.className = 'autocomplete-input';
      photoInput.value = p.photo_tmdb || ''; photoInput.placeholder = '/abcXYZ123.jpg';

      var editRow1 = document.createElement('div'); editRow1.className = 'prop-edit-row';
      editRow1.appendChild(admChamp('Prénom', prenomInput)); editRow1.appendChild(admChamp('Nom', nomInput));
      var editRow2 = document.createElement('div'); editRow2.className = 'prop-edit-row';
      editRow2.appendChild(admChamp('Pays de carrière', paysSelect)); editRow2.appendChild(admChamp('Second pays', pays2Select)); editRow2.appendChild(admChamp('Troisième pays', pays3Select));
      var editRow2b = document.createElement('div'); editRow2b.className = 'prop-edit-row';
      editRow2b.appendChild(admChamp('Année de naissance', naissanceInput)); editRow2b.appendChild(admChamp('Année de décès', decesInput));
      var editRow3 = document.createElement('div'); editRow3.className = 'prop-edit-row';
      editRow3.appendChild(admChamp('Photo TMDB', photoInput));

      editZone.appendChild(editRow1); editZone.appendChild(editRow2); editZone.appendChild(editRow2b); editZone.appendChild(editRow3);

      // Duos : le nom et le prénom ci-dessus portent DÉJÀ les deux membres,
      // au format de l'index (« COEN, Joel & Ethan » ou « ALOV & NAUMOV ») ;
      // seules les dates et la photo du second membre vivent à part.
      var naissance2Input = null, deces2Input = null, photo2Input = null;
      if(p.duo){
        var sep = document.createElement('div');
        sep.className = 'prop-edit-duo-titre';
        sep.textContent = 'Second cinéaste du duo';
        editZone.appendChild(sep);

        naissance2Input = document.createElement('input');
        naissance2Input.type = 'number'; naissance2Input.className = 'autocomplete-input';
        naissance2Input.value = p.annee_naissance2 || ''; naissance2Input.placeholder = 'Année de naissance';

        deces2Input = document.createElement('input');
        deces2Input.type = 'number'; deces2Input.className = 'autocomplete-input';
        deces2Input.value = p.annee_deces2 || ''; deces2Input.placeholder = 'Année de décès';

        photo2Input = document.createElement('input');
        photo2Input.type = 'text'; photo2Input.className = 'autocomplete-input';
        photo2Input.value = p.photo_tmdb2 || ''; photo2Input.placeholder = '/abcXYZ123.jpg';

        var editRow4 = document.createElement('div'); editRow4.className = 'prop-edit-row';
        editRow4.appendChild(admChamp('Année de naissance', naissance2Input)); editRow4.appendChild(admChamp('Année de décès', deces2Input)); editRow4.appendChild(admChamp('Photo TMDB', photo2Input));
        editZone.appendChild(editRow4);
      }

      editBtn.addEventListener('click', function(){
        var ouvert = editZone.classList.toggle('visible');
        editBtn.textContent = ouvert ? 'Fermer' : 'Modifier';
        saveBtn.hidden = !ouvert && !modifiee;
      });
      // Comme pour les tops : une correction tapée compte, même si l'éditeur a
      // été refermé avant d'approuver.
      var modifiee = false;
      var noter = function(){ modifiee = true; card.classList.add('a-modifs'); };
      editZone.addEventListener('input', noter);
      editZone.addEventListener('change', noter);

      // ── LA LECTURE DE L'ÉDITEUR, UNE FOIS POUR LES DEUX BOUTONS ──────────
      // « Enregistrer » et « Approuver » écrivent exactement les mêmes colonnes :
      // les contrôles doivent donc être les mêmes, et au même endroit. Deux
      // copies de ces quinze lignes auraient divergé dès la première retouche.
      //
      // TROIS RÉPONSES, ET ELLES SE DISTINGUENT : un objet (les champs lus),
      // `false` (l'éditeur est fermé, il n'y a rien à écrire) et `null` (un
      // contrôle a refusé la saisie, le message est déjà à l'écran).
      var lireEditeur = function(){
        if(!modifiee) return false;
        // Le nom est pris TEL QUEL, sans .toUpperCase() : voir le
        // commentaire sur nomInput ci-dessus.
        var editedNom = nomInput.value.trim();
        if(!editedNom){ showAdminNotice('Le nom ne peut pas être vide.', false); return null; }
        // Deux fois le même code afficherait deux fois le même drapeau sur la
        // fiche : on refuse plutôt que de créer la fiche et de la corriger
        // ensuite.
        if(pays2Select.value && pays2Select.value === paysSelect.value){
          showAdminNotice('Les deux pays de carrière doivent être différents.', false);
          return null;
        }
        if(pays2Select.value && !paysSelect.value){
          showAdminNotice('Indiquez d\'abord le premier pays de carrière.', false);
          return null;
        }
        // PAS DE TROU DANS LA SUITE : l'ordre des trois est chronologique, et
        // un troisième pays sans deuxième serait en réalité le deuxième.
        if(pays3Select.value && !pays2Select.value){
          showAdminNotice('Indiquez d\'abord le second pays de carrière : l\'ordre des trois est chronologique.', false);
          return null;
        }
        if(pays3Select.value && (pays3Select.value === paysSelect.value || pays3Select.value === pays2Select.value)){
          showAdminNotice('Les trois pays de carrière doivent être différents.', false);
          return null;
        }
        var champsLus = {
          prenom: prenomInput.value.trim(),
          nom: editedNom,
          pays: paysSelect.value || null,
          pays2: pays2Select.value || null,
          pays3: pays3Select.value || null,
          annee_naissance: naissanceInput.value ? parseInt(naissanceInput.value, 10) : null,
          annee_deces: decesInput.value ? parseInt(decesInput.value, 10) : null,
          photo_tmdb: photoInput.value.trim() || null
        };
        if(p.duo){
          champsLus.annee_naissance2 = naissance2Input && naissance2Input.value ? parseInt(naissance2Input.value, 10) : null;
          champsLus.annee_deces2 = deces2Input && deces2Input.value ? parseInt(deces2Input.value, 10) : null;
          champsLus.photo_tmdb2 = photo2Input ? (photo2Input.value.trim() || null) : null;
        }
        return champsLus;
      };

      var approveBtn = document.createElement('button'); approveBtn.className = 'prop-btn-approve'; approveBtn.textContent = 'Approuver';

      // ── ENREGISTRER SANS VALIDER ───────────────────────────────
      // Une correction et une validation étaient le même geste : vérifier une
      // date de naissance, corriger un chemin de photo, puis laisser la
      // proposition en attente le temps de contrôler un drapeau était
      // impossible — fermer l'éditeur perdait la saisie. Ce bouton écrit les
      // corrections dans cineaste_proposals et NE TOUCHE PAS au statut : la
      // proposition reste en attente, et la fiche n'est pas créée.
      var saveBtn = document.createElement('button'); saveBtn.className = 'prop-btn-save'; saveBtn.textContent = 'Enregistrer sans approuver'; saveBtn.hidden = true;

      // PLUS DE BOUTON « REJETER », ET C'EST VOLONTAIRE. Aucune proposition n'a
      // jamais été rejetée : ce qui ne va pas dans une proposition se corrige
      // désormais dans l'éditeur ci-dessus, et une fiche créée par erreur se
      // supprime depuis l'onglet « Fiche cinéaste ». Le filtre « Rejetés »
      // reste en place : il donne accès aux refus déjà enregistrés.
      // CORRECTIF BUG D : confirmation avant approbation d'une proposition
      approveBtn.addEventListener('click', async function(){
        if(await tcValidationBloquee()) return;
        var lus = lireEditeur();
        if(lus === null) return;
        var editFields = lus || null;
        var confirmName = editFields
          ? ((editFields.prenom ? editFields.prenom + ' ' : '') + editFields.nom)
          : nomComplet;
        showConfirmModal('Approuver « ' + confirmName + ' » ?\n\nLa fiche est créée dans l\'index et le cinéphile est prévenu.'
          + (editFields ? '\nVos corrections seront prises en compte.' : ''), function(){
          updateProposal(p, 'approved', approveBtn, saveBtn, editFields, card);
        }, { oui: 'Approuver' });
      });

      // Pas de confirmation ici, à la différence de l'approbation : un
      // enregistrement ne crée rien, ne notifie personne et se refait autant de
      // fois qu'on veut — c'est la correction d'un brouillon.
      saveBtn.addEventListener('click', function(){
        var lus = lireEditeur();
        if(lus === null) return;
        if(!lus){
          showAdminNotice('Aucune correction à enregistrer.', false);
          return;
        }
        enregistrerProposition(p, lus, saveBtn, approveBtn, card);
      });

      actionsEl.appendChild(editBtn); actionsEl.appendChild(saveBtn); actionsEl.appendChild(approveBtn);

      footer.appendChild(byEl); footer.appendChild(actionsEl);
      card.appendChild(headerEl);
      card.appendChild(footer);
      card.appendChild(editZone);
      container.appendChild(card);
      return;
    } else {
      var badge = document.createElement('span');
      badge.className = 'prop-status-badge ' + p.status;
      badge.textContent = p.status === 'approved' ? 'Approuvé' : 'Rejeté';
      actionsEl.appendChild(badge);

      // ── DÉVALIDER UNE PROPOSITION DE CINÉASTE ──────────────────────────
      // Une validation créait la fiche de l'index, envoyait la notification et
      // ouvrait une actualité, et rien ne permettait de revenir dessus : il
      // fallait supprimer la fiche d'un côté (onglet « Fiche cinéaste ») et
      // laisser la proposition marquée validée de l'autre, avec sa
      // notification. Ce bouton défait l'ensemble, et remet la proposition en
      // attente.
      //
      // IL REFUSE DE DÉTRUIRE UN CLASSEMENT. Si des tops ou des soumissions
      // validées désignent encore la fiche, la fonction SQL s'arrête et le dit :
      // le choix d'un cinéphile ne disparaît pas parce que la modération
      // revient sur une validation.
      if(p.status === 'approved'){
        var devCinBtn = document.createElement('button');
        devCinBtn.className = 'prop-btn-devalider';
        devCinBtn.textContent = 'Dévalider';
        devCinBtn.title = 'Supprimer la fiche créée, retirer la notification, et remettre la proposition en attente';
        devCinBtn.addEventListener('click', async function(){
          if(await tcValidationBloquee()) return;
          devaliderCineaste(p, devCinBtn, card);
        });
        actionsEl.appendChild(devCinBtn);
      }
    }

    footer.appendChild(byEl); footer.appendChild(actionsEl);
    card.appendChild(headerEl); card.appendChild(footer);
    container.appendChild(card);
}

// Construit le "nom" au format de la table cineastes : "NOM, Prénom"
// (ou "NOM" seul si pas de prénom). Le nom est repris TEL QUEL : il n'est
// plus mis en capitales à la soumission, parce que l'index en contient
// trente-sept qui portent une minuscule (McCAREY, DeMILLE, St. CLAIR…).
// Pour un duo, p.nom et p.prenom portent déjà les deux membres, composés par
// le formulaire dans l'une des deux écritures que lit tcDuoMembres() :
// « COEN » + « Joel & Ethan », ou « ALOV & NAUMOV » + ''.
function cineasteNomFromProposal(p){
  var nom = (p.nom || '').trim();
  var prenom = (p.prenom || '').trim();
  return prenom ? (nom + ', ' + prenom) : nom;
}

// ── DÉVALIDER UNE PROPOSITION DE CINÉASTE ─────────────────────────────────
// Deux appels, et le premier ne supprime rien : tc_admin_devalider_cineaste
// avec p_confirmer = false compte ce qui va partir — la fiche, ses
// commentaires, ses rattachements, les propositions de courant qui la nomment,
// sa notification — et c'est ce compte-là qui s'écrit dans la fenêtre de
// confirmation.
//
// LES FAVORIS SONT COMPTÉS, JAMAIS TOUCHÉS. Un cinéaste mis en favori par
// quelqu'un est le choix de cette personne, pas une dépendance technique :
// la fenêtre le signale, la fonction n'y touche pas. C'est déjà la règle de
// tc_admin_supprimer_cineaste.
async function devaliderCineaste(p, btn, card){
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_devalider_cineaste', { p_proposal_id: p.id, p_confirmer: false });
    });
  } catch(err){
    showAdminNotice(messageRpcAbsent(err, 'tc_admin_devalider_cineaste',
      'A-FAIRE-DANS-SUPABASE-18-devalidation.sql'), false);
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] décompte de la dévalidation : ' + (res.error.message || ''), res.error);
    showAdminNotice(messageRpcAbsent(res.error, 'tc_admin_devalider_cineaste',
      'A-FAIRE-DANS-SUPABASE-18-devalidation.sql'), false);
    return;
  }

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };

  // Le refus est connu D'AVANCE : inutile d'ouvrir une fenêtre de confirmation
  // pour une action que la base refusera.
  if(nb(r.tops) || nb(r.soumissions)){
    showAdminNotice('Impossible : ' + nb(r.tops) + ' top(s) et ' + nb(r.soumissions)
      + ' soumission(s) validée(s) désignent encore « ' + r.cineaste + ' ». '
      + 'La fiche ne peut pas être supprimée tant qu\'un classement la cite.', false);
    return;
  }

  if(!r.fiche_presente){
    showConfirmModal('La fiche de « ' + r.cineaste + ' » n\'existe déjà plus.\n\n'
      + 'Remettre quand même la proposition en attente, et supprimer '
      + nb(r.notifications) + ' notification(s) ?',
      function(){ appliquerDevalidationCineaste(p, btn, card); }, { oui: 'Remettre en attente', danger: true });
    return;
  }

  var recap = [
    admLigneCompte(1, 'fiche supprimée de l\'index', 'fiches supprimées de l\'index'),
    admLigneCompte(nb(r.rattachements), 'rattachement à un courant perdu', 'rattachements à un courant perdus'),
    admLigneCompte(nb(r.commentaires), 'commentaire supprimé', 'commentaires supprimés'),
    admLigneCompte(nb(r.propositions_courants), 'proposition de courant supprimée', 'propositions de courant supprimées'),
    // LE COMPTE PORTE SUR TOUTES LES NOTIFICATIONS QUI NOMMENT LA FICHE, et
    // non sur la seule validation qu'on défait : commentaires, courants
    // validés, tops acceptés. Elles pointeraient sinon vers une fiche absente.
    // Le libellé le dit, sans quoi un chiffre à deux chiffres surprendrait.
    admLigneCompte(nb(r.notifications), 'notification du cinéphile supprimée',
      'notifications des cinéphiles supprimées (toutes celles qui nomment la fiche)')
  ].join('\n');

  showConfirmModal(
    'Dévalider la proposition « ' + r.cineaste + ' » ?\n\n' + recap
      + (nb(r.favoris) ? '\n\n' + nb(r.favoris) + ' cinéphile(s) l\'ont en favori : ces listes ne sont PAS modifiées.' : '')
      + '\n\nLa proposition repart en attente, avec ses champs tels qu\'ils sont aujourd\'hui : '
      + 'la revalider recréera la fiche. Cette action est irréversible.',
    function(){ appliquerDevalidationCineaste(p, btn, card); },
    { oui: 'Dévalider', danger: true }
  );
}

async function appliquerDevalidationCineaste(p, btn, card){
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_devalider_cineaste', { p_proposal_id: p.id, p_confirmer: true });
    }, { retries: 0 });
  } catch(err){ admErreur(null, err, 'dévalidation d\'un cinéaste'); if(btn) btn.disabled = false; return; }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] dévalidation d\'un cinéaste : ' + (res.error.message || ''), res.error);
    showAdminNotice(friendlyError(res.error), false);
    return;
  }

  var r = res.data || {};
  // La fiche quitte l'index gardé en mémoire, et le champ de recherche de
  // l'onglet « Fiche cinéaste » avec lui : sans cela elle resterait
  // sélectionnable, et son éditeur écrirait dans le vide.
  if(DATA && DATA.cineastes){
    DATA.cineastes = DATA.cineastes.filter(function(c){ return c.nom !== r.cineaste; });
    cineastesIndex = DATA.cineastes.map(function(c){ return c && c.nom; })
      .filter(function(n){ return typeof n === 'string'; });
  }
  showAdminNotice('Proposition « ' + r.cineaste + ' » dévalidée — la fiche est retirée de l\'index '
    + 'et la proposition est de nouveau en attente.', true);
  admPropositionTraitee(p, card);
  loadProposals();   // la file d'attente seule : quelques lignes
  // Le tableau de bord compte les fiches sur DATA.cineastes, qui vient de
  // perdre la sienne, et les propositions en attente sur la base, qui vient
  // d'en regagner une. `true` passe outre le cache de 25 s : sans lui, les
  // deux compteurs restent ceux d'avant la dévalidation.
  renderDashboard(true);
  refreshStatsIfActive();
  admPrevenirLeSite();
}

// Insère le cinéaste validé dans la table "cineastes".
// Retourne { inserted } | { skipped, nom } | { error, nom }.
async function insertCineasteFromProposal(p){
  var nom = cineasteNomFromProposal(p);
  if(!nom) return { error: { message: 'Nom vide.' }, nom: nom };

  // Anti-doublon : ne pas recréer un cinéaste déjà présent.
  var dup = await tcWithRetryTimeout(function(){ return sb.from('cineastes').select('id').eq('nom', nom).limit(1); });
  if(dup && dup.error) return { error: dup.error, nom: nom };
  if(dup && dup.data && dup.data.length) return { skipped: true, nom: nom };

  // UN DUO NE SE STOCKE PAS COMME UN SOLO. En base, les colonnes naissance,
  // deces, vivant et photo_tmdb sont du jsonb : un duo y range un TABLEAU de
  // deux valeurs, une par membre, et c'est ce que lisent formatDates(),
  // tcPhotoDuo() et le décompte « en activité / disparus » d'index.js.
  // Écrire ici « duo: false » et une seule année, comme avant, fabriquait une
  // fiche de duo cassée : un seul jeu de dates pour deux personnes, et aucun
  // des traitements prévus pour les duos ne se déclenchait.
  var row;
  if(p.duo){
    var n1 = p.annee_naissance || null, n2 = p.annee_naissance2 || null;
    var d1 = p.annee_deces || null,     d2 = p.annee_deces2 || null;
    var ph1 = p.photo_tmdb || null,     ph2 = p.photo_tmdb2 || null;
    row = {
      nom: nom,
      naissance: [n1, n2],
      deces: [d1, d2],
      vivant: [!d1, !d2],
      duo: true,
      pays: p.pays || null,
      pays2: p.pays2 || null,
      pays3: p.pays3 || null,
      // Deux chemins, ou rien du tout : un tableau [null, null] n'apporte
      // rien de plus qu'une cellule vide.
      photo_tmdb: (ph1 || ph2) ? [ph1, ph2] : null
    };
  } else {
    row = {
      nom: nom,
      naissance: p.annee_naissance || null,
      deces: p.annee_deces || null,
      vivant: p.annee_deces ? false : true,
      duo: false,
      pays: p.pays || null,
      pays2: p.pays2 || null,
      pays3: p.pays3 || null,
      photo_tmdb: p.photo_tmdb || null
    };
  }

  // INSERT non-idempotent : timeout sans relance auto (évite un doublon).
  var ins = await tcWithRetryTimeout(function(){ return sb.from('cineastes').insert(row).select('id'); }, { retries: 0 });
  if(ins && ins.error) return { error: ins.error, nom: nom };
  if(!ins || !ins.data || !ins.data.length) return { error: { message: 'droits insuffisants (policy INSERT sur cineastes ?)' }, nom: nom };
  // LA LIGNE ÉCRITE EST RENDUE À L'APPELANT. C'est elle qu'updateProposal
  // ajoute au catalogue gardé en mémoire : DATA.cineastes n'est lu qu'une
  // fois, au démarrage de la page, et une fiche créée ici n'y entrait jamais.
  return { inserted: true, nom: nom, row: row };
}

// ── ENREGISTRER UNE PROPOSITION SANS CHANGER SON STATUT ────────────────
// Les mêmes colonnes que l'approbation, et RIEN D'AUTRE : ni `status`, ni
// `reviewed_at` — la proposition reste exactement là où elle était, en attente,
// et aucune fiche n'est créée, aucune notification n'est envoyée. C'est une
// correction de brouillon, pas une décision.
//
// L'UPDATE est idempotent (les valeurs sont fixes) : le réessai automatique de
// tcWithRetryTimeout est donc sans danger, contrairement à l'INSERT d'une fiche.
async function enregistrerProposition(p, editFields, btn, autreBtn, card){
  var id = p.id;
  if(btn){ btn.disabled = true; btn.textContent = 'Enregistrement…'; }
  if(autreBtn) autreBtn.disabled = true;
  var rendre = function(){
    if(btn){ btn.disabled = false; btn.textContent = 'Enregistrer sans approuver'; }
    if(autreBtn) autreBtn.disabled = false;
  };
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('cineaste_proposals').update(editFields).eq('id', id).select('id');
    });
  } catch(err){
    showAdminNotice('Erreur inattendue : ' + friendlyError(err), false);
    rendre(); return;
  }
  if(res.error){ showAdminNotice('Erreur : ' + friendlyError(res.error), false); rendre(); return; }
  if(!res.data || !res.data.length){
    showAdminNotice('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table cineaste_proposals.', false);
    rendre(); return;
  }

  // La proposition en mémoire suit la base, puis la liste est redessinée :
  // l'entête de la carte (nom, drapeaux, dates) doit afficher ce qui vient
  // d'être enregistré, et non la saisie d'origine.
  Object.assign(p, editFields);
  showAdminNotice('✓ Modifications enregistrées. La proposition reste en attente.', true);
  var neuve = document.createElement('div');
  buildProposalCard(p, neuve);
  card.replaceWith(neuve.firstElementChild);
}

// `autreBtn` est le second bouton de la carte — « Enregistrer » depuis que le
// rejet a été retiré : il est désactivé le temps de l'écriture, pour qu'un
// double clic ne lance pas deux traitements sur la même proposition.
//
// Le statut 'rejected' n'est plus atteignable depuis l'interface (plus de
// bouton « Rejeter ») ; le traitement reste ci-dessous pour que la fonction
// demeure exacte, et parce qu'il garantit qu'un rejet ne créerait pas de fiche.
async function updateProposal(p, status, approveBtn, autreBtn, editFields, card){
  var id = p.id;
  approveBtn.disabled = true; if(autreBtn) autreBtn.disabled = true;
  var updatePayload = { status: status, reviewed_at: new Date().toISOString() };
  if(editFields) Object.assign(updatePayload, editFields);
  var res;
  try {
    // UPDATE idempotent (statut fixe) : timeout/retry sûr.
    res = await tcWithRetryTimeout(function(){ return sb.from('cineaste_proposals').update(updatePayload).eq('id', id).select('id'); });
  } catch(err){
    showAdminNotice('Erreur inattendue : ' + friendlyError(err), false);
    approveBtn.disabled = false; if(autreBtn) autreBtn.disabled = false; return;
  }
  if(res.error){ showAdminNotice('Erreur : ' + friendlyError(res.error), false); approveBtn.disabled = false; if(autreBtn) autreBtn.disabled = false; return; }
  if(!res.data || !res.data.length){ showAdminNotice('La mise à jour n\'a pas abouti — vérifiez les droits de la table cineaste_proposals.', false); approveBtn.disabled = false; if(autreBtn) autreBtn.disabled = false; return; }

  // Les champs corrigés par l'admin remplacent ceux de la proposition d'origine
  // pour la suite du traitement (notification, création du cinéaste).
  if(editFields) Object.assign(p, editFields);

  if(status === 'rejected'){
    showAdminNotice('✓ Proposition rejetée et prise en compte.', true);
    admPropositionTraitee(p, card);
    return;
  }

  // Notifier le cinéphile que sa proposition de cinéaste a été validée.
  if(p.contributor_id){
    admCreateNotification({
      recipient_contributor_id: p.contributor_id,
      type: 'proposal_cineaste_approved',
      cineaste_nom: cineasteNomFromProposal(p),
      data: { nom: cineasteNomFromProposal(p) }
    });
  }

  // Validation : on crée aussi le cinéaste dans l'index.
  var r;
  try {
    r = await insertCineasteFromProposal(p);
  } catch(err){
    showAdminNotice('Proposition approuvée, mais l\'ajout du cinéaste a échoué : ' + friendlyError(err), false);
    admPropositionTraitee(p, card);
    return;
  }
  if(r.skipped){
    showAdminNotice('✓ Proposition approuvée. Le cinéaste « ' + r.nom + ' » existait déjà dans l\'index.', true);
  } else if(r.error){
    showAdminNotice('Proposition approuvée, mais l\'ajout de « ' + r.nom + ' » a échoué : ' + friendlyError(r.error), false);
  } else {
    showAdminNotice('✓ Proposition approuvée et cinéaste « ' + r.nom + ' » ajouté à l\'index.', true);
  }
  // ── LE CATALOGUE EN MÉMOIRE SUIT LA BASE ────────────────────────────
  // Geste symétrique du filtre d'appliquerDevalidationCineaste : sans lui, la
  // fiche existait en base sans exister pour la page, et la tuile « Cinéastes
  // indexés » du tableau de bord restait fausse jusqu'au rechargement complet
  // — le rafraîchissement automatique de 30 s recomptait le même tableau.
  if(r.inserted && r.row && DATA && DATA.cineastes){
    var ficheNeuve = Object.assign({}, r.row);
    // Une fiche qui vient de naître ne porte encore aucun rattachement, et le
    // tableau est attendu tel quel par tcCourantIds() et par les statistiques.
    ficheNeuve.courants = [];
    DATA.cineastes.push(ficheNeuve);
    cineastesIndex = DATA.cineastes.map(function(c){ return c && c.nom; })
      .filter(function(n){ return typeof n === 'string'; });
  }
  // Un nom vient d'entrer dans l'index : l'onglet du site, s'il est ouvert à
  // côté, le montre sans attendre (cf. admPrevenirLeSite).
  admPrevenirLeSite();
  admPropositionTraitee(p, card);
  // LE `true` EST INDISPENSABLE : sans lui, le cache de 25 s du tableau de
  // bord (DASH_CACHE_TTL) renvoie les compteurs d'avant — la tuile des
  // cinéastes comme la carte « Propositions de cinéastes », qui vient de
  // perdre une ligne en attente.
  renderDashboard(true);
  refreshStatsIfActive();
}

// ═══════════════════════════════════════════════════════════════
// MODÉRATION DES COMMENTAIRES
// ═══════════════════════════════════════════════════════════════
// CORRECTIF BUG 5 : commentsAdminLoaded est désormais vérifié pour éviter
// les rechargements inutiles à chaque clic sur l'onglet.
// Passer force=true pour forcer le rechargement (ex: après suppression).
var commentsAdminLoaded = false;

async function loadCommentsAdmin(force){
  if(!force && commentsAdminLoaded) return; // CORRECTIF BUG 5 : guard anti-rechargement

  var container = document.getElementById('comments-list');
  var errEl = document.getElementById('comments-error');
  errEl.style.display = 'none';
  container.innerHTML = '<div class="empty-state">' + 'Chargement…' + '</div>';

  try {
    var contribRes = await tcWithRetryTimeout(function(){ return sb.from('contributors').select('id, json_name, display_name'); });
    var nameById = {};
    if(contribRes.error){
      var errMsg = 'Erreur de chargement des contributeurs : ' + friendlyError(contribRes.error);
      errEl.textContent = errMsg;
      errEl.style.display = 'block';
      // CORRECTIF BUG B : affichage de l'erreur dans le container également
      container.innerHTML = '<div class="empty-state">' + escapeHtml(errMsg) + '</div>';
      return;
    }
    (contribRes.data || []).forEach(function(c){ nameById[c.id] = c.display_name || c.json_name || ('#' + c.id); });

    var res = await tcWithRetryTimeout(function(){ return sb.from('comments').select('*').order('created_at', { ascending: false }).limit(200); });
    if(res.error){
      var errMsg2 = 'Erreur de chargement : ' + friendlyError(res.error);
      errEl.textContent = errMsg2;
      errEl.style.display = 'block';
      // CORRECTIF BUG B : affichage de l'erreur dans le container également
      container.innerHTML = '<div class="empty-state">' + escapeHtml(errMsg2) + '</div>';
      return;
    }
    commentsAdminLoaded = true;
    renderCommentsAdmin(res.data || [], nameById);
  } catch(err) {
    var errMsg3 = 'Erreur de chargement : ' + friendlyError(err);
    errEl.textContent = errMsg3;
    errEl.style.display = 'block';
    // CORRECTIF BUG B : affichage de l'erreur dans le container également
    container.innerHTML = '<div class="empty-state">' + escapeHtml(errMsg3) + '</div>';
  }
}

function renderCommentsAdmin(rows, nameById){
  var container = document.getElementById('comments-list');
  container.innerHTML = '';
  if(!rows.length){ container.innerHTML = '<div class="empty-state">Aucun commentaire.</div>'; return; }
  rows.forEach(function(cm){
    var card = document.createElement('div'); card.className = 'cm-card' + (cm.parent_comment_id ? ' reponse' : '');
    card.setAttribute('data-id', cm.id);
    if(cm.parent_comment_id) card.setAttribute('data-parent', cm.parent_comment_id);
    var meta = document.createElement('div'); meta.className = 'cm-card-meta';
    meta.innerHTML = '<b>' + escapeHtml(nameById[cm.author_contributor_id] || '?') + '</b>'
      + ' — top de <b>' + escapeHtml(nameById[cm.top_contributor_id] || '?') + '</b> sur <b>' + escapeHtml(cm.cineaste_nom) + '</b>'
      + (cm.parent_comment_id ? ' (réponse)' : '')
      + ' — ' + new Date(cm.created_at).toLocaleString('fr-FR');
    var body = document.createElement('div'); body.className = 'cm-card-body'; body.textContent = cm.body;
    var footer = document.createElement('div'); footer.className = 'cm-card-footer';
    var delBtn = document.createElement('button'); delBtn.className = 'cm-btn-delete'; delBtn.textContent = 'Supprimer';
    delBtn.addEventListener('click', function(){ deleteCommentAdmin(cm, nameById[cm.author_contributor_id] || '?', delBtn); });
    footer.appendChild(delBtn);
    card.appendChild(meta); card.appendChild(body); card.appendChild(footer);
    container.appendChild(card);
  });
}

function deleteCommentAdmin(cm, auteur, delBtn){
  var id = cm.id;
  var extrait = String(cm.body || '').trim();
  if(extrait.length > 160) extrait = extrait.slice(0, 160) + '…';
  // Confirmation via la modale cohérente du site (au lieu de confirm() natif).
  showConfirmModal('Supprimer ce commentaire de ' + auteur + ' ?\n\n« ' + extrait + ' »\n\nSes éventuelles réponses partent avec lui. Cette action est irréversible.', async function(){
    delBtn.disabled = true;
    var res;
    try {
      // DELETE idempotent (par id) : timeout/retry sûr.
      res = await tcWithRetryTimeout(function(){ return sb.from('comments').delete().eq('id', id).select('id'); });
    } catch(err){
      showAdminNotice('Erreur inattendue : ' + friendlyError(err), false);
      delBtn.disabled = false; return;
    }
    if(res.error){ showAdminNotice('Erreur : ' + friendlyError(res.error), false); delBtn.disabled = false; return; }
    if(!res.data || !res.data.length){ showAdminNotice('Erreur : droits insuffisants.', false); delBtn.disabled = false; return; }
    showAdminNotice('✓ Commentaire supprimé.', true);
    // La carte et ses réponses quittent la liste, sans relire les autres.
    var liste = document.getElementById('comments-list');
    var partis = [String(id)];
    for(var i = 0; i < partis.length; i++){
      Array.prototype.forEach.call(liste.children, function(el){
        if(el.getAttribute('data-parent') === partis[i]) partis.push(el.getAttribute('data-id'));
      });
    }
    Array.prototype.slice.call(liste.children).forEach(function(el){
      if(partis.indexOf(el.getAttribute('data-id')) !== -1) el.remove();
    });
    if(!liste.children.length) liste.innerHTML = '<div class="empty-state">Aucun commentaire.</div>';
  }, { oui: 'Supprimer', danger: true });
}

// ═══════════════════════════════════════════════════════════════
// FICHE CINÉASTE — TOUTES LES DONNÉES D'UNE LIGNE
// ═══════════════════════════════════════════════════════════════
// Cet onglet remplace l'ancien onglet « Drapeaux » et a repris le champ
// cinéaste qui ouvrait « Gestion des courants ». Les deux écrivaient dans la
// MÊME ligne de la table « cineastes », chacun n'en montrant qu'un morceau :
// les deux drapeaux d'un côté, les quatre courants de l'autre, et les dates,
// le statut, la photo, le lien Facebook nulle part.
//
// CE QU'IL ÉCRIT, ET PAR QUEL CHEMIN — trois chemins, et ce n'est pas un
// hasard :
//
//   • les colonnes propres à la fiche (dates, statut, pays, photo, Facebook)
//     par un simple UPDATE, idempotent, donc rejouable sans dommage si la
//     réponse se perd ;
//   • les rattachements à un courant par la fonction SQL
//     tc_admin_set_courants, la seule qui sache propager un changement aux
//     propositions validées et aux notifications dans la même transaction.
//     Cet éditeur-là n'a pas été réécrit : il est repris tel quel, plus bas
//     dans ce fichier (renderCourantFicheResult et la suite), et seulement
//     affiché ici ;
//   • le NOM par la fonction SQL tc_admin_renommer_cineaste, qui le propage
//     aux huit endroits qui le portent en clair — voir juste en dessous.
//
// LE NOM SE MODIFIE, MAIS PAR UN TROISIÈME CHEMIN. Il est la clef unique qui
// relie une fiche à ses tops, ses commentaires, les favoris des cinéphiles et
// les propositions : un UPDATE de plus dans celui du haut écrirait un nom neuf
// dans la table et laisserait tout le reste pointer vers l'ancien — sans la
// moindre erreur à l'écran. Le renommage passe donc par la fonction SQL
// tc_admin_renommer_cineaste (cf. ficheAdmPreparerRenommage, plus bas), seule
// à pouvoir écrire dans « tops », « comments », « notifications » et
// « contributors », et à le faire dans une seule transaction.
//
// POURQUOI LA LIGNE EST RELUE EN BASE À CHAQUE OUVERTURE. Le catalogue chargé
// au démarrage ne porte pas « url_facebook » ni « fbid » : ces deux colonnes
// en ont été retirées parce qu'elles représentaient un tiers des données
// transférées à chaque visite du site (cf. TC_CINEASTES_COLONNES dans
// utils.js). Les éditer suppose donc de les demander, et une fiche à la fois
// est exactement le bon grain.

// ── LE SÉLECTEUR DE PAYS, FABRIQUÉ UNE FOIS PUIS CLONÉ ────────────────────
// Cent quatre-vingts <option> par sélecteur : cloner un sous-arbre déjà
// analysé coûte une fraction de ce que coûte le même HTML redonné à
// innerHTML. Le modèle sert maintenant à quatre endroits — les deux pays de
// cette fiche, et les deux pays de l'éditeur de propositions.
//
// SEULS LES DEUX GROUPES ALPHABÉTIQUES SONT CLONÉS. Les deux groupes de tête
// — le dernier choix, puis les plus utilisés — changent, eux, d'un appel au
// suivant : le premier à chaque saisie, le second quand le catalogue grandit.
// Ils sont donc fabriqués à part et posés DEVANT le clone, qui garde tout son
// intérêt puisque c'est lui qui porte les cent quatre-vingts options.
var _flagsSelectModele = null;

// Combien de fiches portent chaque code pays. Les TROIS colonnes comptent : un
// deuxième ou un troisième pays de carrière est un pays de carrière. Même règle
// que le site public (mtComptePays dans index.js).
function flagsComptePays(){
  var n = {};
  ((DATA && DATA.cineastes) || []).forEach(function(c){
    [c.pays, c.pays2, c.pays3].forEach(function(code){
      if(code) n[code] = (n[code] || 0) + 1;
    });
  });
  return n;
}

// Les douze pays les plus portés, du plus utilisé au moins utilisé. À égalité,
// l'ordre alphabétique du libellé : sans quoi deux pays à égalité changeraient
// de place d'un rendu à l'autre.
var FLAGS_FREQUENTS_MAX = 12;

function flagsPaysFrequents(libelles){
  var compte = flagsComptePays();
  return Object.keys(compte)
    .filter(function(code){ return !!libelles[code]; })
    .sort(function(a, b){
      if(compte[b] !== compte[a]) return compte[b] - compte[a];
      return libelles[a].localeCompare(libelles[b], 'fr');
    })
    .slice(0, FLAGS_FREQUENTS_MAX);
}

function flagsCountrySelect(currentCode, cssClass){
  if(!_flagsSelectModele){
    var groups = tcCountrySelectOptions();
    var html = '<option value="">—</option>';
    html += '<optgroup label="' + 'Pays actuels (ISO)' + '">';
    groups.iso.forEach(function(o){
      html += '<option value="' + o.code + '">' + escapeHtml(o.label) + '</option>';
    });
    html += '</optgroup><optgroup label="' + 'Pays / entités historiques' + '">';
    groups.historic.forEach(function(o){
      html += '<option value="' + o.code + '">' + escapeHtml(o.label) + '</option>';
    });
    html += '</optgroup>';
    _flagsSelectModele = document.createElement('select');
    _flagsSelectModele.className = 'contrib-select';
    _flagsSelectModele.innerHTML = html;
  }
  var sel = _flagsSelectModele.cloneNode(true);
  if(cssClass) sel.className += ' ' + cssClass;

  // ── LES DEUX GROUPES DE TÊTE ──
  // Deux cent soixante-dix pays dans un menu, c'est un annuaire, alors que la
  // saisie revient presque toujours aux mêmes quinze. Les deux groupes
  // s'ouvrent donc au-dessus des groupes alphabétiques, qui restent intacts :
  // le Honduras est toujours à sa place pour qui le cherche.
  //
  // LE CLASSEMENT SE LIT SUR L'INDEX À CHAQUE APPEL : rien n'est codé en dur,
  // rien n'est demandé de plus à la base. Le catalogue arrive après la page ;
  // un sélecteur fabriqué avant son arrivée n'a pas de groupe de tête, et le
  // suivant l'aura.
  var libellesPays = {};
  var tousPays = tcCountrySelectOptions();
  tousPays.iso.concat(tousPays.historic).forEach(function(o){ libellesPays[o.code] = o.label; });

  var tete = document.createDocumentFragment();
  var groupeTete = function(titre, codes){
    if(!codes.length) return;
    var g = document.createElement('optgroup');
    g.label = titre;
    codes.forEach(function(code){
      var o = document.createElement('option');
      o.value = code;
      o.textContent = libellesPays[code];
      g.appendChild(o);
    });
    tete.appendChild(g);
  };

  // Un code inconnu de flagsdata.js — retiré depuis, ou jamais connu — est
  // écarté plutôt que d'ouvrir un groupe sans libellé.
  var dernier = tcDernierChoix('pays');
  groupeTete('Dernier sélectionné', (dernier && libellesPays[dernier]) ? [dernier] : []);
  groupeTete('Les plus utilisés', flagsPaysFrequents(libellesPays));
  // Devant la première option, donc avant « — » : les groupes de tête se
  // lisent d'abord, et « — » reste la valeur par défaut d'un champ vide.
  if(tete.childNodes.length) sel.insertBefore(tete, sel.firstChild);

  // Le choix est retenu pour le prochain sélecteur fabriqué. Posé ici, et non
  // par les quatre appelants : c'est la même mémoire pour les quatre champs.
  tcSuivreChoix(sel, 'pays');

  // Posé APRÈS les groupes de tête : un pays qui figure à la fois en tête et
  // dans son groupe alphabétique serait sinon décoché par leur insertion.
  // C'est la première option portant le code qui est retenue — celle du
  // groupe de tête, donc, et le menu affiche bien le bon pays.
  sel.value = currentCode || '';
  // Un code retiré de flagsdata.js entre-temps ne figure plus dans la liste :
  // le sélecteur retomberait sur « — » et l'enregistrement effacerait
  // silencieusement le pays. On réintroduit donc la valeur telle quelle.
  if(currentCode && sel.value !== currentCode){
    var orphelin = document.createElement('option');
    orphelin.value = currentCode;
    orphelin.textContent = currentCode + ' (code inconnu)';
    sel.insertBefore(orphelin, sel.firstChild);
    sel.value = currentCode;
  }
  return sel;
}

// ── ÉTAT DE L'ONGLET ──────────────────────────────────────────────────────
// La ligne relue en base, telle qu'elle est arrivée : c'est elle qui sert de
// référence pour savoir ce qui a changé, et pour le bouton « Annuler ».
var _ficheAdmRow = null;
var _ficheAdmNom = null;
// Jeton d'ouverture : deux fiches ouvertes coup sur coup, la réponse de la
// première ne doit pas remplacer l'affichage de la seconde.
var _ficheAdmJeton = 0;

function ficheAdmErreur(message){
  var el = document.getElementById('fiche-adm-error');
  if(!el) return;
  if(!message){ el.style.display = 'none'; el.textContent = ''; return; }
  el.textContent = message;
  el.style.display = 'block';
}

// L'encadré de suppression ne paraît QUE sur une fiche réellement relue en
// base : un bouton « Supprimer ce cinéaste » offert pendant la lecture, ou
// après une lecture qui a échoué, désignerait un cinéaste que la page n'a pas.
// Le refus d'une suppression précédente part avec l'encadré : il parlait d'une
// autre fiche.
function ficheAdmAfficherDanger(visible){
  var wrap = document.getElementById('fiche-adm-danger-wrap');
  if(wrap) wrap.style.display = visible ? 'block' : 'none';
  ficheAdmDeleteErreur(null);
}

// Le refus d'une suppression s'affiche DANS l'encadré, sous le bouton qui l'a
// demandée. Le bandeau du haut de l'onglet (ficheAdmErreur) est à deux écrans
// de là, et le bandeau flottant du back-office s'effacerait au bout de sept
// secondes : trop court pour « retirez d'abord ces tops », qui est une
// consigne à suivre, pas une nouvelle à lire.
function ficheAdmDeleteErreur(message){
  var el = document.getElementById('fiche-adm-delete-error');
  if(!el) return;
  if(!message){ el.style.display = 'none'; el.textContent = ''; return; }
  el.textContent = message;
  el.style.display = 'block';
}

// La valeur d'un membre dans une colonne qui peut être scalaire (solo) ou
// tableau de deux (duo).
//
// UN STATUT SCALAIRE SUR UN DUO VAUT POUR LES DEUX MEMBRES : la base en
// contient (« COOPER & SCHOEDSACK » porte vivant = false avec deux dates de
// naissance), et le site public le lit déjà comme ça. Sans cette règle,
// ouvrir puis enregistrer une telle fiche ferait disparaître le statut du
// second membre sans que personne ne l'ait demandé.
function ficheAdmMembre(valeur, i, scalairePourTous){
  if(Array.isArray(valeur)) return valeur.length > i ? valeur[i] : null;
  if(valeur === undefined || valeur === null) return null;
  return (i === 0 || scalairePourTous) ? valeur : null;
}

// Un entier d'année, « ? », ou null. Refuse ce qui n'est pas une année
// plausible plutôt que d'écrire 19 ou 20250 dans la base.
//
// ── « ? » : L'ANNÉE INCONNUE, DISTINGUÉE DE L'ANNÉE NON RENSEIGNÉE ────────
// Un champ vide dit « on n'a pas renseigné » ; il ne dit pas si quelqu'un a
// cherché. Pour les cinéastes dont la date de naissance ou de mort est
// réellement introuvable — et il y en a —, le point d'interrogation écrit ce
// que le vide tait : la recherche a eu lieu, elle n'a rien donné. Le site
// l'affiche tel quel (« ?–1983 », « 1913–? »), là où un champ vide le laisse
// muet.
//
// RIEN À MIGRER EN BASE : les colonnes `naissance` et `deces` de la table
// cineastes sont du jsonb — elles le sont pour les duos, qui y rangent un
// tableau de deux valeurs — et acceptent donc une chaîne sans rien changer.
// Les colonnes de cineaste_proposals, elles, sont des entiers : le « ? » ne
// se saisit pas dans le formulaire public ni dans l'éditeur de proposition,
// seulement ici, à la curation de la fiche.
var FICHE_ADM_ANNEE_INCONNUE = '?';

// ficheAdmAnnee rend quatre choses : un nombre, « ? », null (champ vide) ou
// NaN (saisie refusée). Ce test isole la quatrième — et il ne peut PAS
// s'écrire isNaN(v) : isNaN('?') vaut true, parce que isNaN convertit son
// argument avant de le juger. Le refus et l'inconnu se confondraient, et
// « ? » serait rejeté comme une faute de frappe.
function ficheAdmAnneeRefusee(v){
  return typeof v === 'number' && isNaN(v);
}

function ficheAdmAnnee(brut){
  var txt = (brut === null || brut === undefined) ? '' : String(brut).trim();
  if(txt === '') return null;
  // On accepte les points d'interrogation pleine chasse et doubles, parce
  // qu'un clavier les produit sans qu'on l'ait voulu, et qu'un refus sec
  // ici n'apprendrait rien à personne.
  if(/^[?？]+$/.test(txt)) return FICHE_ADM_ANNEE_INCONNUE;
  var n = parseInt(txt, 10);
  if(isNaN(n) || !/^\d{1,4}$/.test(txt) || n < 1800 || n > 2100) return NaN;   // NaN = saisie refusée
  return n;
}

// ── OUVERTURE D'UNE FICHE ─────────────────────────────────────────────────
async function ficheAdmOuvrir(nom){
  var resEl = document.getElementById('fiche-adm-result');
  if(!resEl) return;
  ficheAdmErreur(null);
  ficheAdmAfficherDanger(false);
  _ficheAdmNom = nom;
  _ficheAdmRow = null;
  var jeton = ++_ficheAdmJeton;
  resEl.innerHTML = '<div class="empty-state">Lecture de la fiche…</div>';

  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('cineastes').select('*').eq('nom', nom).maybeSingle();
    });
  } catch(err){
    if(jeton !== _ficheAdmJeton) return;
    resEl.innerHTML = '';
    ficheAdmErreur('Lecture impossible : ' + friendlyError(err));
    return;
  }
  if(jeton !== _ficheAdmJeton) return;
  if(res.error){
    resEl.innerHTML = '';
    ficheAdmErreur('Lecture impossible : ' + friendlyError(res.error));
    return;
  }
  if(!res.data){
    resEl.innerHTML = '';
    ficheAdmErreur('Aucune fiche ne porte le nom « ' + nom +' ».');
    return;
  }
  _ficheAdmRow = res.data;
  renderFicheAdm();
}

// ── RENDU DU FORMULAIRE ───────────────────────────────────────────────────
// Reconstruit depuis _ficheAdmRow, donc depuis la base : c'est aussi ce que
// fait le bouton « Annuler les modifications ». Rejoué tel quel quand la case
// « duo » change, pour que le second volet apparaisse ou disparaisse.
//
// Les champs sont fabriqués par l'API du document et non par innerHTML :
// un nom de cinéaste, une adresse Facebook ou un chemin de photo sont du
// texte venu de la base, et textContent/value n'ont pas à être échappés.
var _ficheAdmDuoEdite = null;   // état de la case « duo » en cours d'édition

function renderFicheAdm(){
  var host = document.getElementById('fiche-adm-result');
  if(!host) return;
  host.classList.toggle('a-modifs', _ficheAdmDuoEdite !== null);
  var row = _ficheAdmRow;
  if(!row){ host.innerHTML = ''; return; }
  host.innerHTML = '';

  var estDuo = (_ficheAdmDuoEdite === null) ? !!row.duo : _ficheAdmDuoEdite;

  var bloc = document.createElement('div');
  bloc.className = 'fiche-adm-bloc';

  // — En-tête : le nom, et l'identifiant de la ligne —
  var tete = document.createElement('div');
  tete.className = 'fiche-adm-tete';
  var nomEl = document.createElement('div');
  nomEl.className = 'fiche-adm-nom';
  nomEl.textContent = row.nom;
  var idEl = document.createElement('div');
  idEl.className = 'fiche-adm-id';
  idEl.textContent = 'id ' + row.id;
  tete.appendChild(nomEl);
  tete.appendChild(idEl);
  bloc.appendChild(tete);

  // — LE RENOMMAGE, DANS SA PROPRE LIGNE ET REPLIÉ —
  // Il n'est PAS dans la grille des autres colonnes, et son bouton n'est pas
  // « Enregistrer la fiche » : les dates, le statut ou le pays ne touchent que
  // la ligne affichée, alors que le nom est porté en clair par les tops, les
  // commentaires, les favoris des cinéphiles et les propositions. Deux portées
  // si différentes ne partagent pas un bouton.
  //
  // IL EST REPLIÉ À L'OUVERTURE DE LA FICHE, et c'est le point principal :
  // deux champs de texte se suivaient à l'écran — celui qui CHERCHE une fiche,
  // en haut de l'onglet, et celui qui la RENOMME, juste en dessous —, tous
  // deux préremplis du même nom. Taper dans le second en croyant chercher y
  // prépare un renommage. Or un renommage est rare, et lourd : il réécrit huit
  // tables. Il s'ouvre donc par un geste exprès, et le reste du temps ne
  // montre qu'une ligne.
  var renZone = document.createElement('div');
  renZone.className = 'fiche-adm-renommer-zone';
  renZone.style.display = 'none';

  var renOuvrir = document.createElement('button');
  renOuvrir.type = 'button';
  renOuvrir.className = 'fiche-adm-renommer-toggle';
  renOuvrir.textContent = FICHE_ADM_RENOMMER_OUVRIR;
  renOuvrir.setAttribute('aria-expanded', 'false');
  bloc.appendChild(renOuvrir);
  bloc.appendChild(renZone);

  var renWrap = document.createElement('div');
  renWrap.className = 'fiche-adm-renommer';

  var renChamp = document.createElement('div');
  renChamp.className = 'field-wrap';
  var renLab = document.createElement('div');
  renLab.className = 'field-label';
  // « Nouveau nom », et non « Nom du cinéaste » : l'étiquette dit ce que le
  // champ va faire, là où l'ancienne nommait seulement ce qu'il contient —
  // exactement comme le champ de recherche du haut.
  renLab.textContent = 'Nouveau nom du cinéaste';
  var renInput = document.createElement('input');
  renInput.type = 'text';
  renInput.className = 'autocomplete-input';
  renInput.value = row.nom;
  renInput.setAttribute('aria-label', 'Nouveau nom du cinéaste');
  renChamp.appendChild(renLab);
  renChamp.appendChild(renInput);

  var renBtn = document.createElement('button');
  renBtn.className = 'btn-secondary';
  renBtn.textContent = FICHE_ADM_RENOMMER_LABEL;

  renWrap.appendChild(renChamp);
  renWrap.appendChild(renBtn);
  renZone.appendChild(renWrap);

  var renNote = document.createElement('div');
  renNote.className = 'fiche-adm-note';
  renNote.textContent = 'La forme attendue est « NOM, Prénom ». Le renommage est à part du reste de '
    + 'la fiche : il réécrit aussi les tops, les commentaires, les favoris des cinéphiles, les '
    + 'propositions et le mur d\'accueil, d\'un seul mouvement. Le décompte exact est affiché '
    + 'avant confirmation.';
  renZone.appendChild(renNote);

  // Le repli rend aussi le champ inerte tant qu'il est caché : la tabulation
  // ne passe pas dedans, et rien ne peut y être tapé par mégarde.
  renInput.disabled = true;
  renOuvrir.addEventListener('click', function(){
    var ouvert = renZone.style.display === 'none';
    renZone.style.display = ouvert ? '' : 'none';
    renInput.disabled = !ouvert;
    renOuvrir.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
    renOuvrir.textContent = ouvert ? FICHE_ADM_RENOMMER_FERMER : FICHE_ADM_RENOMMER_OUVRIR;
    // Déplié, le bouton prend l'état « actif » des filtres du back-office :
    // il dit alors qu'une zone est ouverte en dessous, et pas seulement
    // qu'elle peut l'être.
    renOuvrir.classList.toggle('is-ouvert', ouvert);
    // Refermé, le champ oublie ce qui y a été tapé : il repart du nom en base,
    // pour qu'une réouverture ne propose jamais une saisie abandonnée.
    if(ouvert) renInput.focus();
    else renInput.value = row.nom;
  });

  renBtn.addEventListener('click', function(){
    ficheAdmPreparerRenommage(renInput.value, renBtn);
  });
  // La touche Entrée dans le champ vaut le bouton — mais n'enregistre jamais
  // la fiche : ce champ-là n'appartient pas au même formulaire.
  renInput.addEventListener('keydown', function(ev){
    if(ev.key !== 'Enter') return;
    ev.preventDefault();
    ficheAdmPreparerRenommage(renInput.value, renBtn);
  });

  // — La case « duo » —
  var duoLigne = document.createElement('div');
  duoLigne.className = 'fiche-adm-duo-ligne';
  var duoChk = document.createElement('input');
  duoChk.type = 'checkbox';
  duoChk.id = 'fiche-adm-duo';
  duoChk.checked = estDuo;
  var duoLab = document.createElement('label');
  duoLab.setAttribute('for', 'fiche-adm-duo');
  duoLab.textContent = 'Cette fiche est un duo (deux jeux de dates, deux photos)';
  duoLigne.appendChild(duoChk);
  duoLigne.appendChild(duoLab);
  bloc.appendChild(duoLigne);

  // — Les champs, membre par membre —
  var champs = {};   // mémorise les éléments pour la lecture au moment d'enregistrer

  function volet(i, titre){
    var wrap = document.createElement('div');
    wrap.className = 'fiche-adm-volet';
    if(titre){
      var t = document.createElement('div');
      t.className = 'fiche-adm-volet-titre';
      t.textContent = titre;
      wrap.appendChild(t);
    }
    var grille = document.createElement('div');
    grille.className = 'fiche-adm-grille';

    // CES DEUX CHAMPS SONT TEXTUELS, ET NON NUMÉRIQUES. Un `type="number"`
    // refuse le point d'interrogation au clavier : il n'y a pas moyen d'y
    // écrire « ? », ni même de coller la valeur. Le contrôle de saisie ne
    // disparaît pas pour autant — il passe de l'attribut à ficheAdmAnnee,
    // qui n'accepte toujours qu'une année de 1800 à 2100, ou « ? ».
    var naissance = document.createElement('input');
    naissance.type = 'text'; naissance.className = 'autocomplete-input';
    naissance.inputMode = 'numeric'; naissance.maxLength = 4;
    naissance.placeholder = 'ex. 1940 — ou ? si inconnue';
    naissance.title = 'Une année, ou « ? » quand elle est introuvable.';
    var vN = ficheAdmMembre(row.naissance, i, false);
    naissance.value = (vN === null || vN === undefined) ? '' : vN;

    var deces = document.createElement('input');
    deces.type = 'text'; deces.className = 'autocomplete-input';
    deces.inputMode = 'numeric'; deces.maxLength = 4;
    deces.placeholder = 'si applicable — ou ? si inconnue';
    deces.title = 'Une année, ou « ? » quand le cinéaste est mort à une date introuvable.';
    var vD = ficheAdmMembre(row.deces, i, false);
    deces.value = (vD === null || vD === undefined) ? '' : vD;

    var statut = document.createElement('select');
    statut.className = 'contrib-select';
    statut.innerHTML = '<option value="">Non renseigné</option>'
      + '<option value="1">En activité</option>'
      + '<option value="0">Disparu</option>';
    var vV = ficheAdmMembre(row.vivant, i, true);
    statut.value = (vV === true) ? '1' : ((vV === false) ? '0' : '');

    var photo = document.createElement('input');
    photo.type = 'text'; photo.className = 'autocomplete-input';
    photo.placeholder = '/abcXYZ123.jpg';
    var vP = ficheAdmMembre(row.photo_tmdb, i, false);
    photo.value = (vP === null || vP === undefined) ? '' : vP;

    // UNE ANNÉE DE DÉCÈS DÉCIDE DU STATUT. Les deux colonnes se contrediraient
    // sinon — une fiche « en activité » avec une date de mort — et c'est le
    // genre d'incohérence qu'une interface ne doit pas rendre possible.
    // UN « ? » DÉCIDE AUSSI, et c'est voulu : il dit que le cinéaste est mort
    // à une date qu'on n'a pas trouvée, pas qu'on ignore s'il est mort. Pour
    // ce dernier cas, le champ reste vide et le statut « Non renseigné ».
    var accorderStatut = function(){
      if(deces.value){
        statut.value = '0';
        statut.disabled = true;
        statut.title = 'Une année de décès est renseignée : le statut suit.';
      } else {
        statut.disabled = false;
        statut.title = '';
      }
    };
    deces.addEventListener('input', accorderStatut);
    accorderStatut();

    [['Année de naissance', naissance],
     ['Année de décès', deces],
     ['Statut', statut],
     ['Photo TMDB', photo]].forEach(function(paire){
      var f = document.createElement('div');
      f.className = 'field-wrap';
      var lab = document.createElement('div');
      lab.className = 'field-label';
      lab.textContent = paire[0];
      f.appendChild(lab);
      f.appendChild(paire[1]);
      grille.appendChild(f);
    });

    wrap.appendChild(grille);
    champs['naissance' + i] = naissance;
    champs['deces' + i] = deces;
    champs['statut' + i] = statut;
    champs['photo' + i] = photo;
    return wrap;
  }

  bloc.appendChild(volet(0, estDuo ? 'Premier cinéaste' : null));
  if(estDuo) bloc.appendChild(volet(1, 'Second cinéaste'));

  // — Les pays de carrière, jusqu'à trois, DANS L'ORDRE CHRONOLOGIQUE —
  // Le premier est celui où la carrière a commencé, et non le plus important.
  // Cet ordre ne se réordonne jamais pour remonter un pays jugé plus
  // significatif : sa position ne dit rien d'autre que l'antériorité.
  var paysWrap = document.createElement('div');
  paysWrap.className = 'fiche-adm-grille';
  var paysSel = flagsCountrySelect(row.pays || '');
  var pays2Sel = flagsCountrySelect(row.pays2 || '', 'flags-select-2');
  var pays3Sel = flagsCountrySelect(row.pays3 || '', 'flags-select-3');
  [['Pays de carrière', paysSel], ['Second pays de carrière', pays2Sel],
   ['Troisième pays de carrière', pays3Sel]].forEach(function(paire){
    var f = document.createElement('div');
    f.className = 'field-wrap';
    var lab = document.createElement('div');
    lab.className = 'field-label';
    lab.textContent = paire[0];
    f.appendChild(lab);
    f.appendChild(paire[1]);
    paysWrap.appendChild(f);
  });
  bloc.appendChild(paysWrap);

  // — Facebook : l'adresse de la publication d'origine, et son identifiant —
  var fbWrap = document.createElement('div');
  fbWrap.className = 'fiche-adm-grille';
  var urlFb = document.createElement('input');
  urlFb.type = 'text'; urlFb.className = 'autocomplete-input';
  urlFb.placeholder = 'https://www.facebook.com/…';
  urlFb.value = row.url_facebook || '';
  var fbid = document.createElement('input');
  fbid.type = 'text'; fbid.className = 'autocomplete-input';
  fbid.placeholder = 'ex. 248330679741467';
  fbid.value = row.fbid || '';
  [['Lien Facebook', urlFb], ['Identifiant Facebook (fbid)', fbid]].forEach(function(paire){
    var f = document.createElement('div');
    f.className = 'field-wrap';
    var lab = document.createElement('div');
    lab.className = 'field-label';
    lab.textContent = paire[0];
    f.appendChild(lab);
    f.appendChild(paire[1]);
    fbWrap.appendChild(f);
  });
  bloc.appendChild(fbWrap);

  var note = document.createElement('div');
  note.className = 'fiche-adm-note';
  note.textContent = 'Le lien Facebook ne s\'affiche que sur la fiche publique du cinéaste, '
    + 'et n\'est lu qu\'à son ouverture : il ne pèse pas sur le chargement du site.';
  bloc.appendChild(note);

  // — Les boutons —
  var actions = document.createElement('div');
  actions.className = 'courant-slot-actions';
  var saveBtn = document.createElement('button');
  saveBtn.className = 'btn-primary';
  saveBtn.textContent = 'Enregistrer la fiche';
  var resetBtn = document.createElement('button');
  resetBtn.className = 'btn-reject';
  resetBtn.textContent = 'Annuler les modifications';
  resetBtn.addEventListener('click', function(){
    _ficheAdmDuoEdite = null;
    ficheAdmErreur(null);
    renderFicheAdm();
  });
  actions.appendChild(saveBtn);
  actions.appendChild(resetBtn);
  bloc.appendChild(actions);

  host.appendChild(bloc);

  // La case « duo » rejoue le rendu : le second volet apparaît ou disparaît.
  duoChk.addEventListener('change', function(){
    _ficheAdmDuoEdite = duoChk.checked;
    renderFicheAdm();
  });

  saveBtn.addEventListener('click', function(){
    ficheAdmPreparerEnregistrement(estDuo, champs, paysSel, pays2Sel, pays3Sel, urlFb, fbid, saveBtn);
  });

  // La fiche est là, relue en base : l'encadré de suppression peut paraître.
  ficheAdmAfficherDanger(true);
  if(_ficheAdmDeleteBtn){
    _ficheAdmDeleteBtn.disabled = false;
    _ficheAdmDeleteBtn.textContent = FICHE_ADM_DELETE_LABEL;
  }
}

// ── CONTRÔLES, PUIS CONFIRMATION DÉTAILLÉE ────────────────────────────────
// Les contrôles d'ici n'évitent qu'un aller-retour inutile : la base reste la
// seule barrière qui compte (règles RLS). La confirmation, en revanche, est
// là pour une autre raison — elle écrit noir sur blanc ce qui va changer,
// colonne par colonne. Un back-office qui modifie une fiche en silence est un
// back-office dans lequel on ne peut rien vérifier.
function ficheAdmPreparerEnregistrement(estDuo, champs, paysSel, pays2Sel, pays3Sel, urlFb, fbid, btn){
  ficheAdmErreur(null);
  var row = _ficheAdmRow;
  if(!row) return;

  var membres = estDuo ? [0, 1] : [0];
  var naissances = [], deces = [], statuts = [], photos = [];
  for(var k = 0; k < membres.length; k++){
    var i = membres[k];
    var n = ficheAdmAnnee(champs['naissance' + i].value);
    var d = ficheAdmAnnee(champs['deces' + i].value);
    if(ficheAdmAnneeRefusee(n) || ficheAdmAnneeRefusee(d)){
      showAdminNotice('Les années doivent être comprises entre 1800 et 2100, ou s\'écrire « ? » si elles sont introuvables.', false);
      return;
    }
    // Deux années ne se comparent que si ce sont deux années : un « ? » n'a
    // pas de place sur l'axe du temps, et la cohérence qu'on vérifie ici ne
    // peut rien dire de lui.
    if(typeof n === 'number' && typeof d === 'number' && d < n){
      showAdminNotice('Une année de décès ne peut pas précéder l\'année de naissance.', false);
      return;
    }
    var st = champs['statut' + i].value;
    var photo = champs['photo' + i].value.trim();
    // Même format que partout ailleurs sur le site : un chemin TMDB, ou rien.
    if(photo && !/^\/[A-Za-z0-9_-]+\.jpg$/.test(photo)){
      showAdminNotice('La photo TMDB doit s\'écrire « /abcXYZ123.jpg ».', false);
      return;
    }
    naissances.push(n);
    deces.push(d);
    statuts.push(d ? false : (st === '1' ? true : (st === '0' ? false : null)));
    photos.push(photo || null);
  }

  var pays = paysSel.value || null;
  var pays2 = pays2Sel.value || null;
  var pays3 = pays3Sel ? (pays3Sel.value || null) : null;
  if(pays2 && !pays){
    showAdminNotice('Indiquez d\'abord le premier pays de carrière.', false);
    return;
  }
  if(pays2 && pays2 === pays){
    showAdminNotice('Les deux pays de carrière doivent être différents.', false);
    return;
  }
  // PAS DE TROU DANS LA SUITE : l'ordre des trois est chronologique, et un
  // troisième pays sans deuxième serait en réalité le deuxième.
  if(pays3 && !pays2){
    showAdminNotice('Indiquez d\'abord le second pays de carrière : l\'ordre des trois est chronologique.', false);
    return;
  }
  if(pays3 && (pays3 === pays || pays3 === pays2)){
    showAdminNotice('Les trois pays de carrière doivent être différents.', false);
    return;
  }

  var lien = urlFb.value.trim();
  if(lien && !/^https:\/\//i.test(lien)){
    showAdminNotice('Le lien Facebook doit commencer par « https:// ».', false);
    return;
  }
  var idFb = fbid.value.trim();
  if(idFb && !/^[0-9]+$/.test(idFb)){
    showAdminNotice('L\'identifiant Facebook ne contient que des chiffres.', false);
    return;
  }

  // UN DUO RANGE UN TABLEAU DE DEUX, UN SOLO UNE VALEUR SEULE. C'est la forme
  // que lisent formatDates(), tcPhotoDuo() et le décompte « en activité /
  // disparus » du site public : écrire une seule année pour deux personnes
  // fabriquerait une fiche de duo cassée, sans erreur visible.
  var maj;
  if(estDuo){
    maj = {
      duo: true,
      naissance: [naissances[0], naissances[1]],
      deces: [deces[0], deces[1]],
      vivant: [statuts[0], statuts[1]],
      // Deux chemins, ou rien du tout : un tableau [null, null] n'apprend
      // rien de plus qu'une cellule vide.
      photo_tmdb: (photos[0] || photos[1]) ? [photos[0], photos[1]] : null
    };
  } else {
    maj = {
      duo: false,
      naissance: naissances[0],
      deces: deces[0],
      vivant: statuts[0],
      photo_tmdb: photos[0]
    };
  }
  maj.pays = pays;
  maj.pays2 = pays2;
  maj.pays3 = pays3;
  maj.url_facebook = lien || null;
  maj.fbid = idFb || null;

  // Ce qui change, colonne par colonne, dans la confirmation.
  var lisible = function(v){
    if(v === null || v === undefined) return '(vide)';
    if(Array.isArray(v)) return '[' + v.map(function(x){ return (x === null || x === undefined) ? '—' : x; }).join(', ') + ']';
    if(v === true) return 'en activité';
    if(v === false) return 'disparu';
    return String(v);
  };
  var memeChose = function(a, b){ return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); };
  var changements = Object.keys(maj).filter(function(col){ return !memeChose(row[col], maj[col]); });
  if(!changements.length){
    showAdminNotice('Aucun changement à enregistrer.', false);
    return;
  }
  var recap = changements.map(function(col){
    return '· ' + col + ' : ' + lisible(row[col]) + ' → ' + lisible(maj[col]);
  }).join('\n');

  showConfirmModal(
    'Enregistrer la fiche de ' + row.nom + ' ?\n\n' + recap,
    function(){ ficheAdmEnregistrer(maj, btn); }
  );
}

// ── ÉCRITURE ──────────────────────────────────────────────────────────────
// UPDATE idempotent (on réécrit des valeurs fixes, jamais un incrément) :
// le rejouer après un délai réseau ne peut pas produire de doublon ni
// d'effet de bord. D'où tcWithRetryTimeout avec ses relances par défaut,
// contrairement aux INSERT de ce fichier.
async function ficheAdmEnregistrer(maj, btn){
  var nom = _ficheAdmNom;
  if(btn){ btn.disabled = true; btn.textContent = 'Enregistrement…'; }
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('cineastes').update(maj).eq('nom', nom).select('nom');
    });
  } catch(err){
    if(btn){ btn.disabled = false; btn.textContent = 'Enregistrer la fiche'; }
    ficheAdmErreur('Enregistrement impossible : ' + friendlyError(err));
    return;
  }
  if(btn){ btn.disabled = false; btn.textContent = 'Enregistrer la fiche'; }
  if(res.error){
    ficheAdmErreur('Enregistrement impossible : ' + friendlyError(res.error));
    return;
  }
  if(!res.data || !res.data.length){
    ficheAdmErreur('La mise à jour n\'a pas abouti pour « ' + nom + ' » (droits insuffisants ?).');
    return;
  }

  // La ligne de référence, et le catalogue gardé en mémoire par la page, sont
  // remis d'accord avec la base : sans cela l'onglet « Statistiques », la
  // recherche et le compte des cinéastes sans pays continueraient d'afficher
  // l'état d'avant.
  Object.keys(maj).forEach(function(col){ _ficheAdmRow[col] = maj[col]; });
  var cache = (DATA && DATA.cineastes || []).find(function(c){ return c.nom === nom; });
  if(cache) Object.keys(maj).forEach(function(col){ cache[col] = maj[col]; });

  _ficheAdmDuoEdite = null;
  showAdminNotice('✓ Fiche de « ' + nom + ' » enregistrée.', true);
  renderFicheAdm();
  refreshStatsIfActive();
}

// ── RENOMMER UN CINÉASTE ──────────────────────────────────────────────────
// Une coquille de saisie, une graphie à corriger, un prénom oublié : le nom
// d'une fiche n'était modifiable que dans l'éditeur SQL de Supabase, et à la
// main dans huit tables — ou pas du tout, ce qui laissait la fiche avec sa
// faute.
//
// POURQUOI UN SEUL APPEL, ET PAS HUIT. « cineastes.nom » est en UNIQUE mais
// aucune clef étrangère ne le référence : rien, dans la base, ne tient
// ensemble les 11 913 lignes de « tops », les commentaires, les favoris des
// cinéphiles et les propositions qui le portent en clair. Renommer la seule
// ligne de « cineastes » depuis cette page les laisserait tous pointer vers un
// nom disparu — sans la moindre erreur à l'écran, la fiche s'afficherait
// simplement sans ses tops.
//
// ET LA PAGE N'EN A PAS LE DROIT. Les règles RLS ne donnent au back-office
// aucune politique UPDATE sur « tops », ni d'UPDATE administrateur sur
// « comments », « notifications » ou « contributors ». Huit requêtes d'ici
// échoueraient sur six d'entre elles. D'où tc_admin_renommer_cineaste, en
// SECURITY DEFINER, qui fait tout dans UNE transaction : si un seul des dix
// UPDATE échoue, aucun n'est conservé.
//
// DEUX TEMPS, COMME LA SUPPRESSION : un appel qui ne fait que compter
// (p_confirmer = false), le récapitulatif chiffré, puis l'écriture. Un
// back-office qui renomme en silence est un back-office dans lequel on ne peut
// rien vérifier.
//
// CE QUE LA BASE NE PEUT PAS ATTEINDRE, et qui a été écarté sciemment :
// muzard.json, cnudde.json et les fichiers de /portraits ne sont pas en base.
// Décision prise explicitement : sans incidence pour le site, donc aucun
// contrôle ici — ni blocage, ni avertissement.
var FICHE_ADM_RENOMMER_LABEL = 'Renommer';
// Les deux états du dépliant qui ouvre le champ de renommage. Il est replié
// à l'ouverture de chaque fiche (cf. renderFicheAdm).
var FICHE_ADM_RENOMMER_OUVRIR = 'Modifier le nom du cinéaste';
var FICHE_ADM_RENOMMER_FERMER = 'Annuler la modification du nom';

async function ficheAdmPreparerRenommage(saisie, btn){
  var ancien = _ficheAdmNom;
  if(!ancien || !_ficheAdmRow){
    showAdminNotice('Choisissez d\'abord un cinéaste.', false);
    return;
  }
  ficheAdmErreur(null);

  var nouveau = String(saisie == null ? '' : saisie).trim();
  if(!nouveau){
    ficheAdmErreur('Le nouveau nom est vide.');
    return;
  }
  if(nouveau === ancien){
    ficheAdmErreur('Le nom est inchangé.');
    return;
  }
  // Le doublon est refusé par la base (contrainte UNIQUE) et par la fonction
  // SQL ; ce contrôle-ci n'évite qu'un aller-retour, et surtout il nomme la
  // vraie raison : un renommage ne fusionne pas deux fiches.
  var existe = (DATA && DATA.cineastes || []).some(function(c){ return c && c.nom === nouveau; });
  if(existe){
    ficheAdmErreur('Une autre fiche porte déjà le nom « ' + nouveau
      + ' ». Un renommage ne fusionne pas deux fiches : supprimez ou corrigez d\'abord l\'autre.');
    return;
  }

  if(btn){ btn.disabled = true; btn.textContent = 'Vérification…'; }

  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_renommer_cineaste',
        { p_ancien: ancien, p_nouveau: nouveau, p_confirmer: false });
    });
  } catch(err){
    if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_RENOMMER_LABEL; }
    ficheAdmErreur(messageRpcAbsent(err, 'tc_admin_renommer_cineaste', 'A-FAIRE-DANS-SUPABASE-13.sql'));
    return;
  }
  if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_RENOMMER_LABEL; }
  if(res.error){
    console.error('[admin] décompte avant renommage : ' + (res.error.message || ''), res.error);
    ficheAdmErreur(messageRpcAbsent(res.error, 'tc_admin_renommer_cineaste', 'A-FAIRE-DANS-SUPABASE-13.sql'));
    return;
  }

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var lignes = [
    admLigneCompte(nb(r.tops), 'top', 'tops'),
    admLigneCompte(nb(r.soumissions), 'soumission', 'soumissions'),
    admLigneCompte(nb(r.commentaires), 'commentaire', 'commentaires'),
    admLigneCompte(nb(r.propositions_cineaste), 'proposition de cinéaste', 'propositions de cinéaste'),
    admLigneCompte(nb(r.propositions_courants), 'proposition de courant', 'propositions de courants'),
    admLigneCompte(nb(r.notifications), 'notification', 'notifications'),
    admLigneCompte(nb(r.favoris), 'liste de favoris', 'listes de favoris'),
    admLigneCompte(nb(r.mur_accueil), 'entrée du mur d\'accueil', 'entrées du mur d\'accueil')
  ].join('\n');

  showConfirmModal(
    'Renommer « ' + ancien +' » en « ' + nouveau + ' » ?\n\n'
      + 'Le nouveau nom sera écrit dans la fiche et dans :\n' + lignes
      + '\n\nLe tout dans une seule transaction : en cas d\'échec, rien n\'est modifié.',
    function(){ ficheAdmRenommer(ancien, nouveau, btn); }
  );
}

// Écriture effective. AUCUNE RELANCE, pour la même raison que la suppression :
// la rejouer après un délai réseau échouerait sur « Cinéaste introuvable » —
// puisque la première tentative a abouti — et annoncerait un échec pour un
// renommage réussi.
async function ficheAdmRenommer(ancien, nouveau, btn){
  if(btn){ btn.disabled = true; btn.textContent = 'Renommage…'; }
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_renommer_cineaste',
        { p_ancien: ancien, p_nouveau: nouveau, p_confirmer: true });
    }, { retries: 0 });
  } catch(err){
    if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_RENOMMER_LABEL; }
    ficheAdmErreur(messageRpcAbsent(err, 'tc_admin_renommer_cineaste', 'A-FAIRE-DANS-SUPABASE-13.sql'));
    return;
  }
  if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_RENOMMER_LABEL; }
  if(res.error){
    console.error('[admin] renommage d\'un cinéaste : ' + (res.error.message || ''), res.error);
    ficheAdmErreur(messageRpcAbsent(res.error, 'tc_admin_renommer_cineaste', 'A-FAIRE-DANS-SUPABASE-13.sql'));
    return;
  }

  // Le catalogue et l'index des noms gardés en mémoire par la page suivent la
  // base : sans cela l'autocomplétion continuerait de proposer l'ancien nom,
  // et les statistiques afficheraient l'état d'avant.
  var cache = (DATA && DATA.cineastes || []).find(function(c){ return c && c.nom === ancien; });
  if(cache) cache.nom = nouveau;
  var j = cineastesIndex.indexOf(ancien);
  if(j !== -1) cineastesIndex[j] = nouveau;

  // L'onglet entier désigne maintenant le nouveau nom : la fiche relue, le
  // champ de recherche, et l'éditeur des rattachements — qui est repéré
  // par le nom, et non par l'identifiant de la ligne.
  _ficheAdmNom = nouveau;
  _ficheAdmRow.nom = nouveau;
  _courantFicheSelected = nouveau;
  var input = document.getElementById('courant-fiche-cineaste-input');
  if(input) input.value = nouveau;

  _ficheAdmDuoEdite = null;
  showAdminNotice('✓ « ' + ancien + ' » renommé en « ' + nouveau + ' ».', true);
  renderFicheAdm();
  renderCourantFicheResult(nouveau);
  refreshStatsIfActive();
}

// ── SUPPRIMER UN CINÉASTE DE LA BASE ──────────────────────────────────────
// Une proposition validée par erreur, un doublon, un homonyme créé deux fois :
// la ligne n'était retirable que depuis l'éditeur SQL de Supabase, et avec
// elle il fallait penser à la proposition de cinéaste — celle qui alimente les
// actualités « a proposé X » puis « proposition de X validée » — et aux
// notifications envoyées aux cinéphiles.
//
// POURQUOI UNE FONCTION SQL ET PAS UN DELETE. La table « cineastes » n'a
// aucune règle de suppression, et « cineaste_proposals » non plus : un DELETE
// envoyé d'ici n'enlèverait aucune ligne, sans erreur à l'écran — le pire des
// comportements possibles pour une suppression. tc_admin_supprimer_cineaste
// (A-FAIRE-DANS-SUPABASE-12.sql) fait tout dans une seule transaction, et
// vérifie les droits de son côté.
//
// TROIS SOURCES DE TOPS, ET LA BASE N'EN VOIT QUE DEUX. La fonction SQL compte
// la table « tops » et les soumissions validées, puis refuse s'il en reste.
// Les tops de MATHIEU MUZARD et de KARINE CNUDDE, eux, ne sont pas en base :
// ils vivent dans muzard.json et cnudde.json, deux fichiers du site. Un
// cinéaste peut donc n'avoir aucune ligne dans « tops » ni dans
// « submissions » et porter malgré tout un top — c'est même le cas le plus
// fréquent, l'index étant né de ces deux collections. C'est donc ici, et
// seulement ici, que ces deux fichiers sont consultés.
//
// ILS NE SONT LUS QU'AU CLIC, ET UNE SEULE FOIS. Un mégaoctet et deux cents
// kilo-octets : le back-office n'a aucune autre raison de les télécharger, et
// certainement pas à chaque ouverture.
var _ficheAdmTopsJson = null;      // { 'muzard.json': {clef: true} | null, … }

// Mêmes variantes d'apostrophe que tcCleNomCineaste (index.js) : « MARC’O »
// écrit avec l'apostrophe typographique et « MARC'O » avec l'apostrophe droite
// désignent la même personne, et six cinéastes de l'index sont dans ce cas.
// Comparés caractère par caractère, ces deux noms ne se reconnaîtraient pas —
// et un top passerait inaperçu, ce qui est exactement ce qu'il ne faut pas ici.
function ficheAdmCleNom(nom){
  if(typeof nom !== 'string') return '';
  return nom.replace(/[\u2018\u2019\u02BC\u00B4`]/g, "'").toLowerCase();
}

// Les noms de cinéastes présents dans les deux fichiers de tops, par fichier.
// Un fichier illisible vaut null — et non un ensemble vide : « je ne sais pas »
// et « il n'y est pas » ne conduisent pas à la même décision.
async function ficheAdmChargerTopsJson(){
  if(_ficheAdmTopsJson) return _ficheAdmTopsJson;
  var fichiers = ['muzard.json', 'cnudde.json'];
  var resultat = {};
  for(var i = 0; i < fichiers.length; i++){
    var fichier = fichiers[i];
    try {
      var rep = await tcFetchWithTimeout(fichier, { timeoutMs: 20000 });
      if(!rep.ok) throw new Error('HTTP ' + rep.status);
      var data = await rep.json();
      if(!data || !Array.isArray(data.tops)) throw new Error('Format inattendu.');
      var noms = {};
      data.tops.forEach(function(top){
        var cle = ficheAdmCleNom(top && top.cineaste);
        if(cle) noms[cle] = true;
      });
      resultat[fichier] = noms;
    } catch(err){
      console.error('[admin] lecture de ' + fichier + ' : ' + ((err && err.message) || err), err);
      resultat[fichier] = null;
    }
  }
  _ficheAdmTopsJson = resultat;
  return resultat;
}

// Contrôles, puis confirmation détaillée. Comme pour l'enregistrement de la
// fiche, les contrôles d'ici n'évitent qu'un aller-retour inutile — la
// fonction SQL refuse de son côté — mais la confirmation, elle, est le cœur
// du dispositif : elle écrit noir sur blanc, ligne par ligne, ce qui va
// disparaître. Un back-office qui supprime en silence est un back-office dans
// lequel on ne peut rien vérifier.
var FICHE_ADM_DELETE_LABEL = 'Supprimer ce cinéaste de la base';

async function ficheAdmPreparerSuppression(btn){
  var nom = _ficheAdmNom;
  if(!nom || !_ficheAdmRow){
    showAdminNotice('Choisissez d\'abord un cinéaste.', false);
    return;
  }
  ficheAdmDeleteErreur(null);
  if(btn){ btn.disabled = true; btn.textContent = 'Vérification…'; }

  // 1. Les deux fichiers de tops du site.
  var jsonTops = await ficheAdmChargerTopsJson();
  var cle = ficheAdmCleNom(nom);
  var dansJson = [], illisibles = [];
  Object.keys(jsonTops).forEach(function(fichier){
    if(jsonTops[fichier] === null){ illisibles.push(fichier); return; }
    if(jsonTops[fichier][cle]) dansJson.push(fichier);
  });
  if(dansJson.length){
    if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_DELETE_LABEL; }
    ficheAdmDeleteErreur('Impossible : « ' + nom + ' » porte un top dans ' + dansJson.join(' et ')
      + '. Retirez-le d\'abord de ce fichier, sinon le top resterait dans le fichier sans fiche à laquelle se rattacher.');
    return;
  }

  // 2. Le décompte en base, sans rien supprimer (p_confirmer = false).
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_supprimer_cineaste', { p_nom: nom, p_confirmer: false });
    });
  } catch(err){
    if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_DELETE_LABEL; }
    ficheAdmDeleteErreur(messageRpcAbsent(err, 'tc_admin_supprimer_cineaste', 'A-FAIRE-DANS-SUPABASE-12.sql'));
    return;
  }
  if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_DELETE_LABEL; }
  if(res.error){
    console.error('[admin] décompte avant suppression : ' + (res.error.message || ''), res.error);
    ficheAdmDeleteErreur(messageRpcAbsent(res.error, 'tc_admin_supprimer_cineaste', 'A-FAIRE-DANS-SUPABASE-12.sql'));
    return;
  }

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var tops = nb(r.tops), soumissions = nb(r.soumissions);
  if(tops || soumissions){
    ficheAdmDeleteErreur('Impossible : ' + tops + ' top(s) dans la table historique et '
      + soumissions + ' soumission(s) validée(s) désignent encore « ' + nom
      + ' ». Supprimez d\'abord ces tops — sans la fiche, ils ne pointeraient plus vers personne.');
    return;
  }

  var recap = [
    admLigneCompte(nb(r.propositions_cineaste), 'proposition de cinéaste (et son actualité)', 'propositions de cinéaste (et leurs actualités)'),
    admLigneCompte(nb(r.propositions_courants), 'proposition de courant (et son actualité)', 'propositions de courants (et leurs actualités)'),
    admLigneCompte(nb(r.notifications), 'notification', 'notifications'),
    admLigneCompte(nb(r.commentaires), 'commentaire', 'commentaires')
  ].join('\n');

  var reserves = [];
  if(nb(r.favoris)){
    reserves.push('Ce nom figure dans les favoris de ' + nb(r.favoris)
      + ' cinéphile(s) : ces listes ne sont pas modifiées, le nom y restera écrit.');
  }
  if(illisibles.length){
    reserves.push('Attention : ' + illisibles.join(' et ')
      + ' n\'a pas pu être lu — un top de Mathieu Muzard ou de Karine Cnudde pourrait avoir échappé au contrôle.');
  }

  showConfirmModal(
    'Supprimer définitivement « ' + nom + ' » de la base ?\n\nSeront supprimés avec la fiche :\n' + recap
      + (reserves.length ? '\n\n' + reserves.join('\n') : '')
      + '\n\nCette action est irréversible.',
    function(){ ficheAdmSupprimer(nom, btn); }, { oui: 'Supprimer', danger: true });
}

// Écriture effective. AUCUNE RELANCE : la fonction est idempotente, mais la
// rejouer après un délai réseau échouerait sur « Cinéaste introuvable » —
// puisque la première tentative a abouti — et annoncerait un échec pour une
// suppression réussie.
async function ficheAdmSupprimer(nom, btn){
  if(btn){ btn.disabled = true; btn.textContent = 'Suppression…'; }
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_supprimer_cineaste', { p_nom: nom, p_confirmer: true });
    }, { retries: 0 });
  } catch(err){
    if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_DELETE_LABEL; }
    ficheAdmDeleteErreur(messageRpcAbsent(err, 'tc_admin_supprimer_cineaste', 'A-FAIRE-DANS-SUPABASE-12.sql'));
    return;
  }
  if(btn){ btn.disabled = false; btn.textContent = FICHE_ADM_DELETE_LABEL; }
  if(res.error){
    console.error('[admin] suppression d\'un cinéaste : ' + (res.error.message || ''), res.error);
    ficheAdmDeleteErreur(messageRpcAbsent(res.error, 'tc_admin_supprimer_cineaste', 'A-FAIRE-DANS-SUPABASE-12.sql'));
    return;
  }

  // Le catalogue et l'index des noms gardés en mémoire par la page suivent la
  // base : sans cela l'autocomplétion continuerait de proposer un cinéaste
  // supprimé, et les statistiques comme le compte des fiches sans pays
  // afficheraient l'état d'avant.
  if(DATA && DATA.cineastes){
    var i = DATA.cineastes.findIndex(function(c){ return c && c.nom === nom; });
    if(i !== -1) DATA.cineastes.splice(i, 1);
  }
  var j = cineastesIndex.indexOf(nom);
  if(j !== -1) cineastesIndex.splice(j, 1);

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var detail = [];
  if(nb(r.propositions_cineaste) || nb(r.propositions_courants)){
    detail.push(nb(r.propositions_cineaste) + ' proposition(s) de cinéaste et '
      + nb(r.propositions_courants) + ' de courant supprimées');
  }
  if(nb(r.notifications)) detail.push(nb(r.notifications) + ' notification(s) supprimées');
  if(nb(r.commentaires)) detail.push(nb(r.commentaires) + ' commentaire(s) supprimés');

  // Le champ de recherche et les deux blocs se referment : laisser à l'écran
  // le formulaire d'une fiche qui n'existe plus inviterait à l'enregistrer.
  var input = document.getElementById('courant-fiche-cineaste-input');
  if(input) input.value = '';
  _courantFicheSelected = null;
  _courantFicheSlots = [null, null, null, null];
  var resCourants = document.getElementById('courant-fiche-result');
  if(resCourants) resCourants.innerHTML = '';
  ficheAdmVider();

  showAdminNotice('✓ « ' + nom + ' » supprimé de la base'
    + (detail.length ? ' — ' + detail.join(', ') + '.' : '.'), true);
  // Une fiche de moins dans DATA.cineastes, donc une de moins dans la tuile
  // « Cinéastes indexés » : c'est l'autre chemin par lequel le compte des
  // fiches change, et il appelle le même rafraîchissement forcé.
  renderDashboard(true);
  refreshStatsIfActive();
}

var _ficheAdmDeleteBtn = document.getElementById('fiche-adm-delete-btn');
if(_ficheAdmDeleteBtn) _ficheAdmDeleteBtn.addEventListener('click', function(){
  ficheAdmPreparerSuppression(_ficheAdmDeleteBtn);
});

// ── LE POINT D'ENTRÉE DE L'ONGLET ─────────────────────────────────────────
// Un cinéaste choisi ouvre les DEUX blocs : les colonnes de la fiche, et les
// rattachements à un courant (ce second éditeur vit plus bas dans ce
// fichier et n'a pas été touché).
function ficheAdmSelectionner(nom){
  _ficheAdmDuoEdite = null;
  ficheAdmOuvrir(nom);
  var wrap = document.getElementById('fiche-adm-courants-wrap');
  if(wrap) wrap.style.display = 'block';
  renderCourantFicheResult(nom);
}

function ficheAdmVider(){
  _ficheAdmJeton++;            // annule une lecture encore en vol
  _ficheAdmRow = null;
  _ficheAdmNom = null;
  _ficheAdmDuoEdite = null;
  ficheAdmErreur(null);
  var host = document.getElementById('fiche-adm-result');
  if(host){ host.innerHTML = ''; host.classList.remove('a-modifs'); }
  var wrap = document.getElementById('fiche-adm-courants-wrap');
  if(wrap) wrap.style.display = 'none';
  ficheAdmAfficherDanger(false);
}

// Les rattachements affichés diffèrent-ils de ceux de la fiche ?
function ficheSlotsModifies(){
  if(!_courantFicheSelected || !DATA) return false;
  var c = DATA.cineastes.find(function(x){ return x.nom === _courantFicheSelected; });
  if(!c) return false;
  return _courantFicheSlots.filter(Boolean).map(Number).join() !== tcCourantIds(c).filter(Boolean).map(Number).join();
}
(function(){
  var host = document.getElementById('fiche-adm-result');
  var noter = function(){ host.classList.add('a-modifs'); };
  host.addEventListener('input', noter);
  host.addEventListener('change', noter);
  // Reprendre la recherche referme la fiche ouverte. S'il y reste une saisie
  // non enregistrée, on le demande d'abord.
  var champ = document.getElementById('courant-fiche-cineaste-input');
  champ.addEventListener('focus', function(){
    if(!_ficheAdmNom || !(host.classList.contains('a-modifs') || ficheSlotsModifies())) return;
    champ.blur();
    showConfirmModal('Abandonner les modifications de « ' + _ficheAdmNom + ' » ?\n\nElles ne sont pas enregistrées.', function(){
      champ.value = '';
      _courantFicheSelected = null;
      _courantFicheSlots = [];
      document.getElementById('courant-fiche-result').innerHTML = '';
      ficheAdmVider();
      champ.focus();
    }, { oui: 'Abandonner', danger: true });
  });
})();

function initFicheAdmin(){
  initCourantFicheSearch();
}


// ═══════════════════════════════════════════════════════════════
// TOPS THÉMATIQUES — Modération admin
// ═══════════════════════════════════════════════════════════════

var _thematicFilter = 'pending'; // filtre actif

// Filtres
document.querySelectorAll('[data-thematic-filter]').forEach(function(btn){
  btn.addEventListener('click', function(){
    _thematicFilter = btn.getAttribute('data-thematic-filter');
    document.querySelectorAll('[data-thematic-filter]').forEach(function(b){ b.classList.remove('active'); });
    btn.classList.add('active');
    loadThematicTops();
  });
});

async function loadThematicTops(){
  var listEl = document.getElementById('thematiques-list');
  var errEl = document.getElementById('thematiques-error');
  if(!listEl) return;
  listEl.innerHTML = '<div class="empty-state">Chargement…</div>';
  if(errEl) errEl.style.display = 'none';

  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('thematic_tops')
        .select('*, contributors(display_name)')
        .eq('status', _thematicFilter)
        .order('submitted_at', { ascending: false });
    });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    listEl.innerHTML = '';
    return;
  }

  if(res.error){
    admErreur(errEl, res.error);
    listEl.innerHTML = '';
    return;
  }

  renderThematicTops(res.data || []);
}

function renderThematicTops(rows){
  var listEl = document.getElementById('thematiques-list');
  listEl.innerHTML = '';
  if(!rows.length){
    listEl.innerHTML = '<div class="empty-state">Aucune soumission.</div>';
    return;
  }
  rows.forEach(function(row){
    listEl.appendChild(buildThematicCard(row));
  });
}

function buildThematicCard(row){
  var card = document.createElement('div');
  card.className = 'submission-card ' + (row.status || 'pending');

  var contribName = row.contributors && row.contributors.display_name ? row.contributors.display_name : '?';
  var films = Array.isArray(row.films) ? row.films : [];
  var date = row.submitted_at ? new Date(row.submitted_at).toLocaleDateString('fr-FR') : '?';

  var statusLabels = { pending: 'En attente', approved: 'Validé', rejected: 'Refusé' };
  var statusLabel = statusLabels[row.status] || row.status;

  var header = document.createElement('div');
  header.className = 'submission-header';
  header.innerHTML = '<div class="submission-info">'
    + '<div class="submission-names">'
    + '<span class="submission-contrib">' + escapeHtml(contribName) + '</span>'
    + '<span class="submission-names-sep">→</span>'
    + '<span class="submission-cineaste-nom">' + escapeHtml(row.theme_nom) + '</span>'
    + '</div>'
    + '<div class="submission-meta">' + date + '</div>'
    + '</div>'
    + '<span class="submission-status ' + (row.status||'pending') + '">' + statusLabel + '</span>';

  var body = document.createElement('div');
  body.className = 'submission-body';
  var filmsHtml = '<ul class="submission-films">'
    + films.map(function(f, iF){
        var titre = typeof f === 'string' ? f : (f.titre || '');
        var annee = f.annee ? ' (' + f.annee + ')' : '';
        return tcIntertitreNCHtml(films, iF)
          + '<li' + (f && f.nc ? ' class="tc-nc"' : '') + '>' + escapeHtml(titre + annee) + '</li>';
      }).join('')
    + '</ul>';

  var actionsHtml = '';
  if(row.status === 'pending'){
    actionsHtml = '<div class="submission-actions">'
      + '<button class="btn-reject" data-id="' + row.id + '">Rejeter</button>'
      + '<button class="btn-approve" data-id="' + row.id + '">Valider</button>'
      + '</div>';
  }

  body.innerHTML = filmsHtml + actionsHtml;

  header.addEventListener('click', function(){
    body.classList.toggle('visible');
  });

  if(row.status === 'pending'){
    var apprBtn = body.querySelector('.btn-approve');
    var rejBtn = body.querySelector('.btn-reject');
    apprBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      showConfirmModal('Valider le top thématique « ' + row.theme_nom + ' » de ' + contribName + ' ?', function(){
        approveThematic(row.id, apprBtn, rejBtn, card);
      }, { oui: 'Valider' });
    });
    rejBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      showConfirmModal('Rejeter le top thématique « ' + row.theme_nom + ' » de ' + contribName + ' ?', function(){
        rejectThematic(row.id, apprBtn, rejBtn, card);
      }, { oui: 'Rejeter', danger: true });
    });
  }

  if(row.status === 'pending'){
    var enTete = body.querySelector('.submission-actions');
    if(enTete) admActionsEnTete(header, enTete);
    body.classList.add('visible');
  }

  card.appendChild(header);
  card.appendChild(body);
  return card;
}

async function approveThematic(id, apprBtn, rejBtn, card){
  if(apprBtn) apprBtn.disabled = true;
  if(rejBtn) rejBtn.disabled = true;
  function reenable(){ if(apprBtn) apprBtn.disabled = false; if(rejBtn) rejBtn.disabled = false; }
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('thematic_tops').update({ status: 'approved', reviewed_at: new Date().toISOString() }).eq('id', id).select('id');
    });
  } catch(err){ admErreur(null, err); reenable(); return; }
  if(res.error){ admErreur(null, res.error); reenable(); return; }
  // Vérification anti-échec silencieux (blocage RLS renvoyant data vide sans erreur).
  if(!res.data || !res.data.length){ showAdminNotice('La validation n\'a pas abouti — vérifiez les droits de la table thematic_tops.', false); reenable(); return; }
  showAdminNotice('✓ Top thématique validé.', true);
  admRetirerCarte(card, 'Rien en attente. Tout est à jour.');
  // Une ligne de moins en attente : la carte « Tops thématiques » du tableau
  // de bord doit le montrer tout de suite. `true` passe outre le cache de
  // 25 s (DASH_CACHE_TTL), qui renverrait sinon le compteur d'avant.
  renderDashboard(true);
}

async function rejectThematic(id, apprBtn, rejBtn, card){
  if(apprBtn) apprBtn.disabled = true;
  if(rejBtn) rejBtn.disabled = true;
  function reenable(){ if(apprBtn) apprBtn.disabled = false; if(rejBtn) rejBtn.disabled = false; }
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('thematic_tops').update({ status: 'rejected', reviewed_at: new Date().toISOString() }).eq('id', id).select('id');
    });
  } catch(err){ admErreur(null, err); reenable(); return; }
  if(res.error){ admErreur(null, res.error); reenable(); return; }
  if(!res.data || !res.data.length){ showAdminNotice('Le rejet n\'a pas abouti — vérifiez les droits de la table thematic_tops.', false); reenable(); return; }
  showAdminNotice('✓ Top thématique rejeté.', true);
  admRetirerCarte(card, 'Rien en attente. Tout est à jour.');
  // Un rejet sort la ligne de la file d'attente exactement comme une
  // validation : même compteur, même rafraîchissement forcé.
  renderDashboard(true);
}

document.getElementById('btn-create-thematic').addEventListener('click', function(){ createThematic(); });
document.getElementById('new-thematic-nom').addEventListener('keydown', function(e){ if(e.key === 'Enter') createThematic(); });

async function createThematic(){
  var input = document.getElementById('new-thematic-nom');
  var errEl = document.getElementById('thematiques-create-error');
  var nom = input.value.trim();
  if(errEl) errEl.style.display = 'none';
  if(!nom){
    if(errEl){ errEl.textContent = 'Le nom du thème est requis.'; errEl.style.display = 'block'; }
    input.focus();
    return;
  }
  if(!currentContributor || !currentContributor.id){
    if(errEl){ errEl.textContent = 'Profil admin introuvable. Rechargez la page.'; errEl.style.display = 'block'; }
    return;
  }
  var btn = document.getElementById('btn-create-thematic');
  btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('thematic_tops').insert({
        theme_nom: nom,
        contributor_id: currentContributor.id,
        films: [],
        status: 'approved',
        submitted_at: new Date().toISOString(),
        reviewed_at: new Date().toISOString()
      }).select('id');
    });
  } catch(err){
    admErreur(errEl, err);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if(res.error){
    admErreur(errEl, res.error);
    return;
  }
  // Vérification anti-échec silencieux (blocage RLS renvoyant data vide sans erreur).
  if(!res.data || !res.data.length){
    if(errEl){ errEl.textContent = 'La création n\'a pas abouti — vérifiez les droits de la table thematic_tops.'; errEl.style.display = 'block'; }
    return;
  }
  input.value = '';
  showAdminNotice('Thème « ' + nom + ' » créé.', true);
  // Basculer sur le filtre "Validés" pour voir le nouveau thème
  var approvedBtn = document.querySelector('[data-thematic-filter="approved"]');
  if(approvedBtn) approvedBtn.click();
}

// ═══════════════════════════════════════════════════════════════
// PROPOSITIONS DE COURANTS — Modération admin
// ═══════════════════════════════════════════════════════════════

var _courantFilter = 'pending'; // filtre actif
var _courantRows = null;
admBrancherRecherche('courants-recherche', function(){ loadCourantProposals(); });

document.querySelectorAll('[data-courant-filter]').forEach(function(btn){
  btn.addEventListener('click', function(){
    _courantFilter = btn.getAttribute('data-courant-filter');
    document.querySelectorAll('[data-courant-filter]').forEach(function(b){ b.classList.remove('active'); });
    btn.classList.add('active');
    admMontrerRecherche('courants-recherche', _courantFilter !== 'pending');
    loadCourantProposals();
  });
});

var _courantJeton = 0;
async function loadCourantProposals(){
  var listEl = document.getElementById('courants-list');
  var errEl = document.getElementById('courants-error');
  if(!listEl) return;
  listEl.innerHTML = '<div class="empty-state">Chargement…</div>';
  if(errEl) errEl.style.display = 'none';

  // LES VALIDÉES VONT DE LA PLUS RÉCENTE À LA PLUS ANCIENNE. Elles étaient
  // demandées dans l'ordre inverse, et la base s'arrête à mille lignes : sur
  // plus de trois mille, seules les plus vieilles s'affichaient, et la
  // validation de la veille ne pouvait pas être défaite.
  var statut = _courantFilter;
  var attente = statut === 'pending';
  var noms = attente ? null : admNomsCherches(admRecherche('courants-recherche'));
  if(noms && !noms.length){ _courantJeton++; renderCourantProposals([]); return; }
  var jeton = ++_courantJeton;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      var r = sb.from('courant_proposals').select('*, contributors(display_name)').eq('status', statut);
      if(noms) r = r.in('cineaste_nom', noms);
      r = r.order('submitted_at', { ascending: attente });
      return attente ? r : r.limit(ADM_HISTORIQUE);
    });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    listEl.innerHTML = '';
    return;
  }

  if(res.error){
    admErreur(errEl, res.error);
    listEl.innerHTML = '';
    return;
  }

  if(jeton !== _courantJeton) return;
  _courantRows = res.data || [];
  renderCourantProposals(_courantRows);
}

function admVideCourants(){
  return _courantFilter === 'pending' ? 'Rien en attente. Tout est à jour.' : 'Aucune proposition.';
}
function admCourantTraite(row, card){
  _courantRows = (_courantRows || []).filter(function(x){ return x.id !== row.id; });
  admRetirerCarte(card, admVideCourants());
}
function renderCourantProposals(rows){
  var listEl = document.getElementById('courants-list');
  listEl.innerHTML = '';
  if(!rows.length){
    listEl.innerHTML = '<div class="empty-state">' + admVideCourants() + '</div>';
    return;
  }
  rows.forEach(function(row){
    listEl.appendChild(buildCourantCard(row));
  });
  if(_courantFilter !== 'pending') admNoteHistorique(listEl, rows.length, admRecherche('courants-recherche').trim());
}

function buildCourantCard(row){
  var card = document.createElement('div');
  card.className = 'submission-card ' + (row.status || 'pending');

  var contribName = row.contributors && row.contributors.display_name ? row.contributors.display_name : '?';
  var date = row.submitted_at ? new Date(row.submitted_at).toLocaleDateString('fr-FR') : '?';

  var statusLabels = { pending: 'En attente', approved: 'Validé', rejected: 'Refusé' };
  var statusLabel = statusLabels[row.status] || row.status;

  var header = document.createElement('div');
  header.className = 'submission-header';
  header.innerHTML = '<div class="submission-info">'
    + '<div class="submission-names">'
    + '<span class="submission-contrib">' + escapeHtml(contribName) + '</span>'
    + '<span class="submission-names-sep">→</span>'
    + '<span class="submission-cineaste-nom">' + escapeHtml(row.cineaste_nom) + ' — ' + escapeHtml(row.courant) + '</span>'
    + '</div>'
    + '<div class="submission-meta">' + date + '</div>'
    + '</div>'
    + '<span class="submission-status ' + (row.status||'pending') + '">' + statusLabel + '</span>';

  var body = document.createElement('div');
  body.className = 'submission-body';

  // Un admin peut se voir retirer, individuellement, le droit de valider les
  // courants (colonne contributors.can_validate_courants) tant que le créateur
  // du site ne le lui a pas accordé. Absence de la colonne / valeur non false
  // = comportement inchangé (autorisé), pour ne rien casser tant qu'elle n'existe
  // pas encore côté base.
  var canValidateCourants = !currentContributor || currentContributor.can_validate_courants !== false;

  var actionsHtml = '';
  if(row.status === 'pending'){
    if(canValidateCourants){
      actionsHtml = courantRangChoixHtml(row)
        + '<div class="submission-actions">'
        + '<button class="btn-reject" data-id="' + row.id + '">Rejeter</button>'
        + '<button class="btn-approve" data-id="' + row.id + '">Valider</button>'
        + '</div>';
    } else {
      actionsHtml = '<div class="submission-actions">'
        + '<button class="btn-approve" data-id="' + row.id + '" disabled title="Validation non autorisée pour le moment">Valider</button>'
        + '<button class="btn-reject" data-id="' + row.id + '" disabled title="Validation non autorisée pour le moment">Rejeter</button>'
        + '</div>'
        + '<div class="courant-validation-locked" style="margin-top:8px;font-size:13px;color:var(--rouge-texte, #b3261e);">'
        + 'Validation des courants non autorisée pour votre compte pour le moment.'
        + '</div>';
    }
  }

  // ── DÉVALIDER UNE PROPOSITION DÉJÀ VALIDÉE ─────────────────────────────
  // Jusqu'ici une validation ne se défaisait pas : le rattachement restait sur
  // la fiche, l'actualité dans le fil, la notification dans la boîte du
  // cinéphile. Ce bouton défait les trois d'un seul mouvement et remet la
  // proposition dans la file — où elle pourra être revalidée, ou refusée.
  if(row.status === 'approved' && canValidateCourants){
    actionsHtml += '<div class="submission-actions">'
      + '<button class="btn-devalider" data-id="' + row.id + '">Dévalider</button>'
      + '</div>'
      + '<div class="courant-rang-note">Retire le rattachement de la fiche, supprime l\'actualité et la '
      + 'notification, et remet la proposition en attente. Le décompte exact est affiché avant d\'appliquer.</div>';
  }

  body.innerHTML = actionsHtml;

  header.addEventListener('click', function(){
    body.classList.toggle('visible');
  });

  if(row.status === 'approved' && canValidateCourants){
    var devBtn = body.querySelector('.btn-devalider');
    if(devBtn) devBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      devaliderCourant(row, devBtn, card);
    });
  }

  if(row.status === 'pending' && canValidateCourants){
    var apprBtn = body.querySelector('.btn-approve');
    var rejBtn = body.querySelector('.btn-reject');
    var rangSel = body.querySelector('.courant-rang-select');
    apprBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      // La place est relue AU MOMENT DU CLIC, et non à la construction de la
      // carte : l'admin a pu la corriger entre les deux, et c'est bien le but.
      var rang = (rangSel && rangSel.value) ? parseInt(rangSel.value, 10) : null;
      showConfirmModal('Valider le courant « ' + row.courant + ' » pour ' + row.cineaste_nom + ' ?'
        + '\n\nPlace dans la chronologie : ' + courantRangLibelle(row.cineaste_nom, rang)
        + '\nCet ordre suit la carrière : il ne classe pas par importance.', function(){
        approveCourant(row, apprBtn, rejBtn, rang, card);
      }, { oui: 'Valider' });
    });
    rejBtn.addEventListener('click', async function(e){
      e.stopPropagation();
      if(await tcValidationBloquee()) return;
      showConfirmModal('Rejeter « ' + row.courant + ' » pour ' + row.cineaste_nom + ', proposé par ' + contribName + ' ?', function(){
        rejectCourant(row, apprBtn, rejBtn, card);
      }, { oui: 'Rejeter', danger: true });
    });
  }

  if(row.status === 'pending'){
    var enTete = body.querySelector('.submission-actions');
    if(enTete) admActionsEnTete(header, enTete);
    body.classList.add('visible');
  }

  card.appendChild(header);
  card.appendChild(body);
  return card;
}

// ── VALIDER UNE PROPOSITION DE COURANT ────────────────────────────────────
// Tout tient maintenant dans UN appel : tc_admin_valider_courant résout le
// courant proposé vers son id, pose le rattachement au rang demandé en
// décalant les suivants, et marque la proposition comme validée — le tout dans
// une seule transaction.
//
// CE QUI A DISPARU AVEC LES QUATRE COLONNES. La fonction lisait le courant,
// puis la fiche, puis cherchait « le premier emplacement libre », puis
// écrivait la fiche, puis marquait la proposition : cinq allers-retours, dont
// n'importe lequel pouvait échouer en laissant le travail à moitié fait. Et le
// message « Ce cinéaste a déjà 4 courants renseignés — supprimez-en un avant
// de valider celui-ci » n'a plus d'objet, puisqu'il n'y a plus de plafond.
//
// LE RANG VIENT DE L'ADMIN, qui l'a vu prérempli avec le souhait du cinéphile
// (colonne rang_souhaite). null vaut « à la suite ».
async function approveCourant(row, apprBtn, rejBtn, rang, card){
  if(apprBtn) apprBtn.disabled = true;
  if(rejBtn) rejBtn.disabled = true;
  function reenable(){ if(apprBtn) apprBtn.disabled = false; if(rejBtn) rejBtn.disabled = false; }

  var res;
  try {
    // AUCUNE RELANCE : la fonction n'est pas rejouable à l'identique — une
    // seconde exécution trouverait la proposition déjà validée et lèverait une
    // erreur, ce qui ferait passer une validation réussie pour un échec.
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_valider_courant', {
        p_proposal_id: row.id,
        p_rang: (rang === null || rang === undefined) ? null : rang
      });
    }, { retries: 0 });
  } catch(err){
    showAdminNotice(messageRpcAbsent(err, 'tc_admin_valider_courant',
      'A-FAIRE-DANS-SUPABASE-16-rpc-rattachement-courants.sql'), false);
    reenable();
    return;
  }
  if(res.error){
    console.error('[admin] validation d\'un courant : ' + (res.error.message || ''), res.error);
    showAdminNotice(messageRpcAbsent(res.error, 'tc_admin_valider_courant',
      'A-FAIRE-DANS-SUPABASE-16-rpc-rattachement-courants.sql'), false);
    reenable();
    return;
  }

  var r = res.data || {};

  // Le catalogue gardé en mémoire suit la base sans attendre un rechargement :
  // l'éditeur de rattachements, les statistiques et le décompte « Les plus
  // utilisés » se lisent dessus.
  admRattacherEnMemoire(row.cineaste_nom, r.courant, r.rang);

  // Notifier le cinéphile que sa proposition de courant a été validée.
  if(row.contributor_id){
    admCreateNotification({
      recipient_contributor_id: row.contributor_id,
      type: 'proposal_courant_approved',
      cineaste_nom: row.cineaste_nom,
      data: { courant: row.courant, cineaste_nom: row.cineaste_nom }
    });
  }

  showAdminNotice('Courant « ' + row.courant + ' » validé pour ' + row.cineaste_nom
    + (r.deja_present ? ' (il y était déjà rattaché — seule la proposition a été validée).'
                      : ' au rang ' + r.rang + '.'), true);
  admCourantTraite(row, card);
  // Une autre proposition sur la même fiche : ses places ont changé.
  if(_courantFilter === 'pending' && _courantRows.some(function(x){ return x.cineaste_nom === row.cineaste_nom; })) renderCourantProposals(_courantRows);
  // La carte « Propositions de courants » du tableau de bord vient de perdre
  // une ligne en attente ; le cache de 25 s la montrerait encore.
  renderDashboard(true);
  refreshStatsIfActive();
  admPrevenirLeSite();
}

// ── DÉVALIDER UNE PROPOSITION DE COURANT ──────────────────────────────────
// Deux appels, et le premier ne supprime rien : tc_admin_devalider_courant
// appelée avec p_confirmer = false se contente de compter, et c'est ce
// compte-là qui s'écrit dans la fenêtre de confirmation. Annoncer « la
// notification » avant d'en supprimer une qui n'existait pas, ou taire un
// rattachement déjà retiré ailleurs, ce serait demander d'approuver à
// l'aveugle.
async function devaliderCourant(row, btn, card){
  if(btn) btn.disabled = true;
  var res;
  try {
    // Lecture seule : rejouable sans dommage, donc les relances par défaut.
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_devalider_courant', { p_proposal_id: row.id, p_confirmer: false });
    });
  } catch(err){
    showAdminNotice(messageRpcAbsent(err, 'tc_admin_devalider_courant',
      'A-FAIRE-DANS-SUPABASE-18-devalidation.sql'), false);
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] décompte de la dévalidation : ' + (res.error.message || ''), res.error);
    showAdminNotice(messageRpcAbsent(res.error, 'tc_admin_devalider_courant',
      'A-FAIRE-DANS-SUPABASE-18-devalidation.sql'), false);
    return;
  }

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var recap = [
    admLigneCompte(nb(r.rattachements), 'rattachement retiré de la fiche', 'rattachements retirés de la fiche'),
    admLigneCompte(nb(r.notifications), 'notification supprimée', 'notifications supprimées')
  ].join('\n');

  showConfirmModal(
    'Dévalider « ' + row.courant + ' » pour ' + row.cineaste_nom + ' ?\n\n' + recap
      + '\n\nLa proposition repart en attente : elle réapparaîtra dans la file, et pourra être '
      + 'revalidée ou refusée.'
      + (nb(r.rattachements) === 0 ? '\nAucun rattachement à retirer : il a déjà été défait ailleurs.' : '')
      + '\nL\'actualité du rattachement disparaît du fil, puisqu\'elle se lit sur le statut.',
    function(){ appliquerDevalidationCourant(row, btn, card); },
    { oui: 'Dévalider', danger: true }
  );
}

async function appliquerDevalidationCourant(row, btn, card){
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_devalider_courant', { p_proposal_id: row.id, p_confirmer: true });
    }, { retries: 0 });
  } catch(err){ admErreur(null, err, 'dévalidation d\'un courant'); if(btn) btn.disabled = false; return; }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] dévalidation d\'un courant : ' + (res.error.message || ''), res.error);
    showAdminNotice(friendlyError(res.error), false);
    return;
  }

  var r = res.data || {};
  admDetacherEnMemoire(row.cineaste_nom, r.courant);
  showAdminNotice('« ' + row.courant + ' » dévalidé pour ' + row.cineaste_nom
    + ' — la proposition est de nouveau en attente.', true);
  admCourantTraite(row, card);
  // La proposition repart en attente : la carte « Propositions de courants »
  // doit le montrer tout de suite, sans attendre l'expiration du cache.
  renderDashboard(true);
  refreshStatsIfActive();
  admPrevenirLeSite();
}

// ── LE CATALOGUE EN MÉMOIRE, APRÈS UNE VALIDATION OU UNE DÉVALIDATION ─────
// DATA.cineastes est relu par l'éditeur de rattachements, par les statistiques
// et par le décompte « Les plus utilisés ». Sans ces deux fonctions, il
// faudrait recharger les quatre mille fiches pour voir changer un seul
// rattachement. Elles ne devinent rien : elles appliquent ce que la fonction
// SQL vient de rapporter.
function admRattacherEnMemoire(cineasteNom, courantNomFr, rang){
  var c = ((DATA && DATA.cineastes) || []).find(function(x){ return x.nom === cineasteNom; });
  var id = admCourantIdParNom(courantNomFr);
  if(!c || !id) return;
  var ids = tcCourantIds(c).map(Number);
  if(ids.indexOf(Number(id)) !== -1) return;
  var pos = (typeof rang === 'number' && rang >= 1) ? Math.min(rang - 1, ids.length) : ids.length;
  ids.splice(pos, 0, Number(id));
  c.courants = ids;
}

function admDetacherEnMemoire(cineasteNom, courantNomFr){
  var c = ((DATA && DATA.cineastes) || []).find(function(x){ return x.nom === cineasteNom; });
  var id = admCourantIdParNom(courantNomFr);
  if(!c || !id) return;
  c.courants = tcCourantIds(c).map(Number).filter(function(v){ return v !== Number(id); });
}

// Le nom français est la clef entre courant_proposals et le catalogue : c'est
// la même règle que celle de la fonction SQL, insensible à la casse et aux
// espaces de bord.
function admCourantIdParNom(nomFr){
  if(!nomFr) return null;
  var cible = String(nomFr).trim().toLowerCase();
  var row = courantCatalogueRows().find(function(r){
    return String(r.nom_fr || '').trim().toLowerCase() === cible;
  });
  return row ? Number(row.id) : null;
}

// ── LA PLACE DEMANDÉE, PUIS CELLE QUE L'ADMIN RETIENT ─────────────────────
// Le cinéphile dit où, dans la carrière, il situe le rattachement qu'il
// propose (colonne rang_souhaite). Ce n'est qu'un souhait : la carte le montre
// prérempli, et l'admin le corrige d'un menu avant de valider.
//
// LES OPTIONS SE LISENT SUR LA FICHE ELLE-MÊME, à l'instant où la carte est
// construite : « avant X », « entre X et Y », « à la suite ». Une place ne se
// choisit pas dans le vide.
function courantRangChoixHtml(row){
  var ids = admRattachementsDe(row.cineaste_nom);
  var souhaite = (typeof row.rang_souhaite === 'number') ? row.rang_souhaite : null;
  var opts = '';
  for(var r = 1; r <= ids.length + 1; r++){
    var sel = (souhaite === r || (souhaite === null && r === ids.length + 1)) ? ' selected' : '';
    opts += '<option value="' + r + '"' + sel + '>' + escapeHtml(courantRangLibelle(row.cineaste_nom, r)) + '</option>';
  }
  var dit = (souhaite === null)
    ? 'Le cinéphile n\'a pas précisé de place : à la suite.'
    : 'Place demandée par le cinéphile : ' + courantRangLibelle(row.cineaste_nom, souhaite) + '.';
  return '<div class="courant-rang-bloc">'
    + '<div class="courant-rang-dit">' + escapeHtml(dit) + '</div>'
    + '<label class="courant-rang-label">Place retenue'
    + ' <select class="courant-rang-select contrib-select">' + opts + '</select></label>'
    + '<div class="courant-rang-note">L\'ordre est chronologique — il suit la carrière et ne classe pas '
    + 'par importance. Les rattachements suivants sont décalés d\'un rang.</div>'
    + '</div>';
}

// Les rattachements d'une fiche, lus dans le catalogue en mémoire. Une fiche
// absente (index pas encore chargé) rend une liste vide : le menu propose
// alors la seule place possible, « en premier ».
function admRattachementsDe(cineasteNom){
  var c = ((DATA && DATA.cineastes) || []).find(function(x){ return x.nom === cineasteNom; });
  return c ? tcCourantIds(c) : [];
}

function courantRangLibelle(cineasteNom, rang){
  var ids = admRattachementsDe(cineasteNom);
  if(!rang || rang > ids.length) return ids.length ? ('à la suite (rang ' + (ids.length + 1) + ')') : 'rang 1';
  var apres = courantNomFr(ids[rang - 1]);
  return 'rang ' + rang + ' — avant ' + apres;
}

async function rejectCourant(row, apprBtn, rejBtn, card){
  var id = row.id;
  if(apprBtn) apprBtn.disabled = true;
  if(rejBtn) rejBtn.disabled = true;
  function reenable(){ if(apprBtn) apprBtn.disabled = false; if(rejBtn) rejBtn.disabled = false; }
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courant_proposals').update({ status: 'rejected', reviewed_at: new Date().toISOString() }).eq('id', id).select('id');
    });
  } catch(err){ admErreur(null, err); reenable(); return; }
  if(res.error){ admErreur(null, res.error); reenable(); return; }
  if(!res.data || !res.data.length){ showAdminNotice('Le rejet n\'a pas abouti — vérifiez les droits de la table courant_proposals.', false); reenable(); return; }
  showAdminNotice('✓ Proposition de courant rejetée.', true);
  admCourantTraite(row, card);
  renderDashboard(true);
}

// ═══════════════════════════════════════════════════════════════
// GESTION DU CATALOGUE DES COURANTS (table de référence bilingue)
// ═══════════════════════════════════════════════════════════════

// Remplit le sélecteur de drapeau (mêmes pays que pour les cinéastes).
(function initCourantPaysSelect(){
  var sel = document.getElementById('courant-gestion-pays');
  if(!sel || typeof tcCountrySelectOptions !== 'function') return;
  var groups = tcCountrySelectOptions();
  var html = '<option value="">Aucun drapeau</option>';
  html += '<optgroup label="Pays">';
  groups.iso.forEach(function(o){ html += '<option value="' + o.code + '">' + escapeHtml(o.label) + '</option>'; });
  html += '</optgroup><optgroup label="Entités historiques">';
  groups.historic.forEach(function(o){ html += '<option value="' + o.code + '">' + escapeHtml(o.label) + '</option>'; });
  html += '</optgroup>';
  sel.innerHTML = html;
})();

// Dernières lignes lues du catalogue : elles alimentent aussi les sélecteurs
// de rattachement de la section « Catégories et courants d'un cinéaste ».
var _courantCatalogueRows = [];


// ══ LE CATALOGUE DES TYPES D'ENTRÉE ════════════════════════════════════════
// « Courant » et « Catégorie » étaient deux valeurs écrites dans une
// contrainte de la base : ajouter « École », « Studio »… imposait d'y
// toucher. Ce sont désormais des lignes, modifiables depuis cet onglet.
//
// Chaque type appartient à une FAMILLE ('courant' ou 'categorie'), et c'est
// elle seule que lit le reste du site — d'où l'absence totale de changement
// visible sur les fiches publiques tant qu'on n'affecte aucun nouveau type.

// Les deux types de base : renommables, mais ni supprimables ni déplaçables
// d'une famille à l'autre (la base le refuse aussi, cf. fichier SQL n° 7).
var COURANT_TYPES_DE_BASE = ['courant', 'categorie'];

function estTypeDeBase(cle){ return COURANT_TYPES_DE_BASE.indexOf(cle) !== -1; }

// Options d'un sélecteur de type, groupées par famille pour qu'on voie d'un
// coup d'œil de quel côté se rangera l'entrée créée.
function courantTypeOptionsHtml(selected){
  var liste = typeof tcCourantTypesListe === 'function' ? tcCourantTypesListe() : [];
  if(!liste.length) return '<option value="categorie">Catégorie</option><option value="courant">Courant</option>';
  var opt = function(ty){
    return '<option value="' + escapeHtml(ty.cle) + '"' + (ty.cle === selected ? ' selected' : '') + '>'
      + escapeHtml(ty.nom_fr) + '</option>';
  };
  var fCourant  = liste.filter(function(ty){ return ty.famille !== 'categorie'; });
  var fCategorie = liste.filter(function(ty){ return ty.famille === 'categorie'; });
  return (fCategorie.length ? '<optgroup label="Famille : catégorie">' + fCategorie.map(opt).join('') + '</optgroup>' : '')
       + (fCourant.length ? '<optgroup label="Famille : courant">' + fCourant.map(opt).join('') + '</optgroup>' : '');
}

// Recharge la table, puis redessine TOUT ce qui en dépend : la liste des
// types, le sélecteur du formulaire d'ajout de courant, et les lignes du
// catalogue (dont chaque sélecteur de type).
async function loadCourantTypes(){
  var listEl = document.getElementById('courant-type-list');
  var errEl = document.getElementById('courant-type-error');
  if(listEl) listEl.innerHTML = '<div class="empty-state">Chargement…</div>';
  if(errEl) errEl.style.display = 'none';

  try {
    await tcWithRetryTimeout(function(){ return tcLoadCourantTypes(sb); });
  } catch(err){
    // La table n'existe pas encore (fichier SQL n° 7 pas encore passé) :
    // utils.js retombe sur les deux types d'origine, et l'onglet continue de
    // fonctionner comme avant. On le dit, sans crier à la panne.
    if(errEl){
      errEl.textContent = 'Le catalogue des types n\'a pas pu être lu. Tant que le fichier '
        + 'A-FAIRE-DANS-SUPABASE-7.sql n\'est pas passé dans Supabase, seuls « Courant » et '
        + '« Catégorie » sont disponibles. (' + ((err && err.message) || '') + ')';
      errEl.style.display = 'block';
    }
    if(listEl) listEl.innerHTML = '';
    renderCourantTypeSelects();
    return;
  }
  renderCourantTypeCatalogue();
  renderCourantTypeSelects();
}

// Le sélecteur du formulaire « Ajouter au catalogue ». Les sélecteurs des
// lignes existantes sont redessinés par renderCourantCatalogue.
function renderCourantTypeSelects(){
  var sel = document.getElementById('courant-gestion-type');
  if(sel){
    // On repose la valeur choisie après avoir redessiné les options : sans
    // cela, redessiner la liste pendant une saisie remettrait « Courant ».
    var avant = sel.value;
    sel.innerHTML = courantTypeOptionsHtml(avant || 'courant');
    if(avant) sel.value = avant;
    if(!sel.value) sel.value = 'courant';
  }
  if(_courantCatalogueRows && _courantCatalogueRows.length) renderCourantCatalogue(_courantCatalogueRows);
}

function renderCourantTypeCatalogue(){
  var listEl = document.getElementById('courant-type-list');
  if(!listEl) return;
  listEl.innerHTML = '';
  var liste = typeof tcCourantTypesListe === 'function' ? tcCourantTypesListe() : [];
  if(!liste.length){
    listEl.innerHTML = '<div class="empty-state">Aucun type dans le catalogue.</div>';
    return;
  }

  liste.forEach(function(ty){
    var base = estTypeDeBase(ty.cle);
    var rowEl = document.createElement('div');
    rowEl.className = 'courant-row courant-row-type';

    var cleEl = document.createElement('span');
    cleEl.className = 'courant-type-cle';
    cleEl.textContent = ty.cle;

    var frInput = document.createElement('input');
    frInput.type = 'text';
    frInput.className = 'autocomplete-input';
    frInput.value = ty.nom_fr || '';
    frInput.placeholder = 'Nom français…';

    var enInput = document.createElement('input');
    enInput.type = 'text';
    enInput.className = 'autocomplete-input';
    enInput.value = ty.nom_en || '';
    enInput.placeholder = 'Nom anglais…';

    var famSel = document.createElement('select');
    famSel.className = 'contrib-select';
    famSel.innerHTML = '<option value="courant">Courant</option><option value="categorie">Catégorie</option>';
    famSel.value = ty.famille === 'categorie' ? 'categorie' : 'courant';
    // La famille des deux types de base commande tout le rangement du site :
    // la base refuse de la changer, autant ne pas laisser cliquer dans le vide.
    famSel.disabled = base;

    var ordreInput = document.createElement('input');
    ordreInput.type = 'number';
    ordreInput.className = 'autocomplete-input';
    ordreInput.value = (ty.ordre == null ? '' : ty.ordre);
    ordreInput.placeholder = 'Ordre';

    var actionsCell = document.createElement('div');
    actionsCell.className = 'courant-row-actions';
    var saveBtn = document.createElement('button');
    saveBtn.className = 'btn-primary';
    saveBtn.textContent = 'Enregistrer';
    saveBtn.addEventListener('click', function(){
      saveCourantTypeEdits(ty.cle, {
        nom_fr: frInput.value.trim(),
        nom_en: enInput.value.trim(),
        famille: famSel.value === 'categorie' ? 'categorie' : 'courant',
        ordre: ordreInput.value ? parseInt(ordreInput.value, 10) : 100
      }, saveBtn);
    });
    var delBtn = document.createElement('button');
    delBtn.className = 'btn-reject';
    delBtn.textContent = 'Supprimer';
    delBtn.disabled = base;
    delBtn.title = base ? 'Les deux types de base ne peuvent pas être supprimés.' : '';
    if(!base){
      delBtn.addEventListener('click', function(){
        showConfirmModal('Supprimer le type « ' + ty.nom_fr + ' » ? Les entrées du catalogue qui l\'utilisent encore '
          + 'empêcheront la suppression.', function(){
          deleteCourantType(ty.cle, ty.nom_fr, delBtn);
        }, { oui: 'Supprimer', danger: true });
      });
    }
    actionsCell.appendChild(saveBtn);
    actionsCell.appendChild(delBtn);

    // Même repli mobile que les lignes de courant : un en-tête cliquable.
    var mobileHeader = document.createElement('div');
    mobileHeader.className = 'courant-row-mobile-header';
    var mobileType = document.createElement('span');
    mobileType.className = 'courant-row-mobile-type';
    mobileType.textContent = ty.famille === 'categorie' ? 'Catégorie' : 'Courant';
    var mobileNom = document.createElement('span');
    mobileNom.className = 'courant-row-nom-fr';
    mobileNom.textContent = ty.nom_fr;
    var mobileChevron = document.createElement('span');
    mobileChevron.className = 'courant-row-mobile-chevron';
    mobileChevron.textContent = '▾';
    mobileHeader.appendChild(mobileType);
    mobileHeader.appendChild(mobileNom);
    mobileHeader.appendChild(mobileChevron);
    mobileHeader.addEventListener('click', function(){ rowEl.classList.toggle('expanded'); });

    rowEl.appendChild(mobileHeader);
    rowEl.appendChild(cleEl);
    rowEl.appendChild(frInput);
    rowEl.appendChild(enInput);
    rowEl.appendChild(famSel);
    rowEl.appendChild(ordreInput);
    rowEl.appendChild(actionsCell);
    listEl.appendChild(rowEl);
  });
}

async function saveCourantTypeEdits(cle, champs, btn){
  if(!champs.nom_fr){ showAdminNotice('Le nom français est obligatoire.', false); return; }
  if(!champs.nom_en){ showAdminNotice('Le nom anglais est obligatoire.', false); return; }
  btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courant_types').update(champs).eq('cle', cle).select('cle');
    });
  } catch(err){
    admErreur(null, err);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if(res.error){ showAdminNotice('Erreur : ' + friendlyError(res.error), false); return; }
  if(!res.data || !res.data.length){
    showAdminNotice('Modification sans effet — vérifiez vos droits d\'administrateur.', false);
    return;
  }
  showAdminNotice('Type « ' + champs.nom_fr +' » mis à jour.', true);
  // Les libellés changent partout : on relit la table, puis on redessine le
  // catalogue des courants qui s'en sert.
  loadCourantTypes();
  refreshStatsIfActive();
}

async function deleteCourantType(cle, nom, btn){
  btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courant_types').delete().eq('cle', cle).select('cle');
    }, { retries: 0 });
  } catch(err){
    admErreur(null, err);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if(res.error){
    // La cause la plus fréquente : des courants portent encore ce type. La
    // base le dit en langage de clé étrangère ; on le traduit.
    var brut = res.error.message || '';
    var msg = /foreign key|violates/i.test(brut)
      ? 'Ce type est encore affecté à des entrées du catalogue. Changez leur type d\'abord.'
      : friendlyError(res.error);
    showAdminNotice('Erreur : ' + msg, false);
    return;
  }
  if(!res.data || !res.data.length){
    showAdminNotice('Suppression sans effet — vérifiez vos droits d\'administrateur.', false);
    return;
  }
  showAdminNotice('Type « ' + nom + ' » supprimé.', true);
  loadCourantTypes();
}

async function addCourantType(){
  var cleInput = document.getElementById('courant-type-cle');
  var frInput = document.getElementById('courant-type-fr');
  var enInput = document.getElementById('courant-type-en');
  var famSel = document.getElementById('courant-type-famille');
  var ordreInput = document.getElementById('courant-type-ordre');
  var btn = document.getElementById('courant-type-btn-add');
  if(!cleInput || !frInput || !enInput || !famSel || !btn) return;

  var nomFr = frInput.value.trim();
  var nomEn = enInput.value.trim();
  // La clé voyage dans des URL et des noms de classes : on la normalise au
  // lieu de refuser « Cinémathèque » à l'utilisateur.
  var cle = (cleInput.value.trim() || nomFr)
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 31);

  if(!nomFr){ showAdminNotice('Le nom français est obligatoire.', false); return; }
  if(!nomEn){ showAdminNotice('Le nom anglais est obligatoire.', false); return; }
  if(!/^[a-z][a-z0-9_]{1,30}$/.test(cle)){
    showAdminNotice('La clé technique doit commencer par une lettre et ne contenir que des lettres, des chiffres et des tirets bas.', false);
    return;
  }

  btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courant_types').insert({
        cle: cle, nom_fr: nomFr, nom_en: nomEn,
        famille: famSel.value === 'categorie' ? 'categorie' : 'courant',
        ordre: ordreInput && ordreInput.value ? parseInt(ordreInput.value, 10) : 100
      }).select('cle');
    }, { retries: 0 });
  } catch(err){
    admErreur(null, err);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if(res.error){
    var msg = /duplicate|unique|pkey/i.test(res.error.message || '')
      ? 'La clé « ' + cle + ' » est déjà prise.' : friendlyError(res.error);
    showAdminNotice('Erreur : ' + msg, false);
    return;
  }
  if(!res.data || !res.data.length){
    showAdminNotice('L\'ajout n\'a pas abouti — vérifiez vos droits d\'administrateur.', false);
    return;
  }
  cleInput.value = ''; frInput.value = ''; enInput.value = '';
  famSel.value = 'courant';
  if(ordreInput) ordreInput.value = '';
  showAdminNotice('Type « ' + nomFr + ' » ajouté.', true);
  loadCourantTypes();
}

var _courantTypeBtnAdd = document.getElementById('courant-type-btn-add');
if(_courantTypeBtnAdd) _courantTypeBtnAdd.addEventListener('click', addCourantType);

async function loadCourantCatalogue(){
  var listEl = document.getElementById('courant-gestion-list');
  var errEl = document.getElementById('courant-gestion-error');
  if(!listEl) return;
  if(!listEl.querySelector('.cat-ligne')) listEl.innerHTML = '<div class="empty-state">Chargement…</div>';
  if(errEl) errEl.style.display = 'none';

  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      // Les deux colonnes de présentation ne sont lues QUE par le
      // back-office : le site public les demande fiche par fiche, à
      // l'ouverture (cf. tcPresentationCourant, utils.js).
      return sb.from('courants')
        .select('id, nom_fr, nom_en, pays, annee_debut, annee_fin, type, adulte, description_fr, description_en')
        .order('nom_fr', { ascending: true });
    });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    listEl.innerHTML = '';
    return;
  }
  if(res.error){
    admErreur(errEl, res.error, 'chargement');
    listEl.innerHTML = '';
    return;
  }
  // Le catalogue fraîchement lu sert aussi de source aux sélecteurs
  // de rattachement et au cache partagé des libellés (_TC_COURANTS_CACHE), pour
  // qu'un renommage soit immédiatement visible partout dans la page.
  _courantCatalogueRows = res.data || [];
  var cacheMap = {};
  _courantCatalogueRows.forEach(function(row){ cacheMap[row.id] = row; });
  _TC_COURANTS_CACHE = cacheMap;
  renderCourantCatalogue(_courantCatalogueRows);
  if(_courantFicheSelected) renderCourantFicheResult(_courantFicheSelected);
}

// Une zone de saisie de présentation : son intitulé et sa valeur.
// Renvoie l'enveloppe à poser dans la ligne et le champ lui-même, pour que
// l'appelant puisse en relire la valeur au moment d'enregistrer.
//
// PAS DE TEXTE D'AIDE SOUS LE CHAMP, ET C'EST VOULU. Il y en a eu un ; il
// décrivait la forme attendue des notices, il a vieilli plus vite que les
// notices elles-mêmes, et une consigne fausse affichée sous un champ est
// pire que pas de consigne du tout.
function courantDescChamp(etiquette, valeur){
  var wrap = document.createElement('div');
  wrap.className = 'field-wrap courant-desc-wrap';
  var label = document.createElement('div');
  label.className = 'field-label';
  label.textContent = etiquette;
  var champ = document.createElement('textarea');
  champ.className = 'autocomplete-input courant-desc-champ';
  // Six lignes : ces textes font une centaine de mots, et une zone de trois
  // lignes obligeait à faire défiler pour relire ce qu'on venait d'écrire.
  champ.rows = 6;
  champ.value = valeur;
  champ.setAttribute('aria-label', etiquette);
  wrap.appendChild(label);
  wrap.appendChild(champ);
  return { wrap: wrap, champ: champ };
}

// ── LE CATALOGUE SE PREND PAR LA LETTRE ───────────────────────────
// Cent trente-neuf entrées listées d'un bloc, classées de A à Z : corriger une
// année sur « Nouvel Hollywood » demandait de faire défiler les trois quarts
// du catalogue, et d'y retrouver sa ligne parmi des dizaines d'autres,
// identiques de forme. La barre de lettres ci-dessous réduit la liste à une
// initiale : une à quinze lignes au lieu de cent trente-neuf.
//
// LA LETTRE EST CELLE DU NOM FRANÇAIS, accents mis à plat — c'est le nom par
// lequel le catalogue est classé, et celui qu'on cherche des yeux. Les entrées
// qui ne commencent pas par une lettre (un chiffre, une apostrophe) se rangent
// sous « # » plutôt que de n'être nulle part. Seules les initiales
// réellement présentes sont proposées : un « W » qui ne mène à rien n'apprend
// rien et se clique pour rien.
//
// Le filtre vit dans cette variable, et non dans le DOM : le catalogue est
// redessiné à chaque enregistrement de ligne et à chaque changement de type,
// et la lettre choisie doit survivre à ces rendus-là.
var _courantGestionLettre = '';

function courantGestionInitiale(nom){
  var net = String(nom || '').trim().toUpperCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  var c = net.charAt(0);
  return /[A-Z]/.test(c) ? c : '#';
}

// La barre de lettres, refaite à chaque rendu : une entrée ajoutée ou renommée
// peut ouvrir ou vider une initiale.
function renderCourantGestionLettres(rows){
  var host = document.getElementById('courant-gestion-lettres');
  if(!host) return;
  host.innerHTML = '';

  var parLettre = {};
  rows.forEach(function(r){
    var l = courantGestionInitiale(r.nom_fr);
    parLettre[l] = (parLettre[l] || 0) + 1;
  });
  // A → Z, puis « # » en fin de barre : il ne compte généralement qu'une ou
  // deux entrées, et l'ordre alphabétique brut le mettrait en tête.
  var lettres = Object.keys(parLettre).filter(function(l){ return l !== '#'; }).sort();
  if(parLettre['#']) lettres.push('#');

  // La lettre mémorisée a pu disparaître du catalogue (dernière entrée
  // supprimée ou renommée) : la liste repasse alors au catalogue entier,
  // plutôt que de rester vide sans qu'on sache pourquoi.
  if(_courantGestionLettre && !parLettre[_courantGestionLettre]) _courantGestionLettre = '';

  var bouton = function(valeur, texte, titre){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sub-filter courant-lettre' + (_courantGestionLettre === valeur ? ' active' : '');
    b.textContent = texte;
    if(titre) b.title = titre;
    b.addEventListener('click', function(){
      if(_courantGestionLettre === valeur) return;
      _courantGestionLettre = valeur;
      renderCourantCatalogue(_courantCatalogueRows);
    });
    return b;
  };

  host.appendChild(bouton('', 'Toutes (' + rows.length + ')', 'Afficher tout le catalogue'));
  lettres.forEach(function(l){
    host.appendChild(bouton(l, l, parLettre[l] + (parLettre[l] > 1 ? ' entrées' : ' entrée')));
  });
}

document.getElementById('courant-gestion-recherche').addEventListener('input', function(){
  renderCourantCatalogue(_courantCatalogueRows);
});

function renderCourantCatalogue(rows){
  var listEl = document.getElementById('courant-gestion-list');
  // Une ligne en cours de correction traverse les rendus telle quelle, en tête
  // de liste si le filtre ne la montre plus.
  var brouillons = Array.prototype.slice.call(listEl.querySelectorAll('.cat-ligne.a-modifs'));
  listEl.innerHTML = '';
  if(!rows.length){
    renderCourantGestionLettres(rows);
    listEl.innerHTML = '<div class="empty-state">Aucun courant dans le catalogue.</div>';
    return;
  }
  // La barre d'abord : c'est elle qui corrige au besoin la lettre mémorisée,
  // et le filtre ci-dessous la lit.
  renderCourantGestionLettres(rows);
  // La recherche porte sur tout le catalogue, dans les deux langues, et passe
  // devant la lettre choisie.
  var q = normStr(admRecherche('courant-gestion-recherche').trim());
  document.getElementById('courant-gestion-lettres').hidden = !!q;
  var visibles = q
    ? rows.filter(function(r){ return normStr((r.nom_fr || '') + ' ' + (r.nom_en || '')).indexOf(q) !== -1; })
    : _courantGestionLettre
      ? rows.filter(function(r){ return courantGestionInitiale(r.nom_fr) === _courantGestionLettre; })
      : rows;
  brouillons.forEach(function(el){ listEl.appendChild(el); });
  var gardees = brouillons.map(function(el){ return el.getAttribute('data-id'); });
  visibles = visibles.filter(function(r){ return gardees.indexOf(String(r.id)) === -1; });
  if(!visibles.length && !brouillons.length){ listEl.innerHTML = '<div class="empty-state">Aucun courant ne correspond.</div>'; return; }
  var usages = compteCourantsParFiche();
  var paysGroups = typeof tcCountrySelectOptions === 'function' ? tcCountrySelectOptions() : { iso: [], historic: [] };
  visibles.forEach(function(row){
    var rowEl = document.createElement('div');
    rowEl.className = 'cat-ligne';
    rowEl.setAttribute('data-id', row.id);

    // UNE LIGNE QUI SE LIT, PUIS UN FORMULAIRE. Les cent soixante-six entrées
    // affichaient chacune leurs neuf champs et leurs quatre boutons : trente
    // mille pixels de page, et « Supprimer » à portée d'un clic distrait. La
    // ligne dit l'essentiel ; ses champs ne sont fabriqués qu'à l'ouverture.
    var tete = document.createElement('button');
    tete.type = 'button';
    tete.className = 'cat-tete';
    tete.setAttribute('aria-expanded', 'false');
    var dessinerTete = function(){
      var n = usages[Number(row.id)] || 0;
      tete.innerHTML = '<span class="cat-drapeau">' + (typeof tcFlagHtml === 'function' ? tcFlagHtml(row.pays, 'courant-row-flag') : '') + '</span>'
        + '<span class="cat-noms"><span class="cat-fr">' + escapeHtml(row.nom_fr || '') + '</span>'
        + (row.nom_en && row.nom_en !== row.nom_fr ? '<span class="cat-en">' + escapeHtml(row.nom_en) + '</span>' : '') + '</span>'
        + '<span class="cat-type">' + escapeHtml(tcCourantTypeLabel(row.type))
        + (row.adulte ? '<em>Sensible</em>' : '')
        + (!(row.description_fr || '').trim() || !(row.description_en || '').trim() ? '<em>Présentation à compléter</em>' : '') + '</span>'
        + '<span class="cat-dates">' + escapeHtml(courantAssocDates(row)) + '</span>'
        + '<span class="cat-n">' + n.toLocaleString('fr-FR') + (n > 1 ? ' fiches' : ' fiche') + '</span>'
        + '<span class="cat-chevron" aria-hidden="true">▾</span>';
    };
    dessinerTete();
    rowEl.appendChild(tete);
    var fabrique = false;
    tete.addEventListener('click', function(){
      if(!fabrique){ fabrique = true; fabriquer(); }
      var ouvert = rowEl.classList.toggle('ouverte');
      tete.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
    });
    listEl.appendChild(rowEl);

    function fabriquer(){
    var typeSel = document.createElement('select');
    typeSel.className = 'contrib-select';
    // La liste des types vient de la table « courant_types » : elle contient
    // « Courant » et « Catégorie », et tout ce que l'admin y a ajouté.
    typeSel.innerHTML = courantTypeOptionsHtml(row.type || 'courant');
    if(row.type) typeSel.value = row.type;
    // Un type retiré du catalogue entre-temps ne figure plus dans la liste :
    // le sélecteur serait vide et l'enregistrement écraserait silencieusement
    // le type de la ligne. On réintroduit donc la valeur telle quelle.
    if(!typeSel.value && row.type){
      var orphelin = document.createElement('option');
      orphelin.value = row.type;
      orphelin.textContent = row.type + ' (type inconnu)';
      typeSel.insertBefore(orphelin, typeSel.firstChild);
      typeSel.value = row.type;
    }

    var frInput = document.createElement('input');
    frInput.type = 'text';
    frInput.className = 'autocomplete-input';
    frInput.value = row.nom_fr || '';
    frInput.placeholder = 'Nom français…';

    var enInput = document.createElement('input');
    enInput.type = 'text';
    enInput.className = 'autocomplete-input';
    enInput.value = row.nom_en || '';
    enInput.placeholder = 'Nom anglais…';

    var paysSel = document.createElement('select');
    paysSel.className = 'contrib-select';
    var paysHtml = '<option value="">Aucun drapeau</option><optgroup label="Pays">';
    paysGroups.iso.forEach(function(o){ paysHtml += '<option value="' + o.code + '"' + (o.code === row.pays ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>'; });
    paysHtml += '</optgroup><optgroup label="Entités historiques">';
    paysGroups.historic.forEach(function(o){ paysHtml += '<option value="' + o.code + '"' + (o.code === row.pays ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>'; });
    paysHtml += '</optgroup>';
    paysSel.innerHTML = paysHtml;

    var debutInput = document.createElement('input');
    debutInput.type = 'number';
    debutInput.className = 'autocomplete-input';
    debutInput.value = row.annee_debut || '';
    debutInput.placeholder = 'Début';

    var finInput = document.createElement('input');
    finInput.type = 'number';
    finInput.className = 'autocomplete-input';
    finInput.value = row.annee_fin || '';
    finInput.placeholder = 'Fin';

    // Les deux textes de présentation, sur toute la largeur.
    var descCell = document.createElement('div');
    descCell.className = 'cat-presentations';
    var descFr = courantDescChamp('Présentation (français)', row.description_fr || '');
    var descEn = courantDescChamp('Présentation (anglais)', row.description_en || '');
    descCell.appendChild(descFr.wrap);
    descCell.appendChild(descEn.wrap);

    // ── LE CLASSEMENT « CONTENU SENSIBLE » ───────────────────────────
    // Une case, et non un bouton : elle se règle avec le reste de la ligne et
    // s'écrit avec « Enregistrer », comme le pays ou les années.
    //
    // CE QU'ELLE FAIT A CHANGÉ. Elle ne retirait l'entrée que de la frise des
    // Statistiques ; elle la retire maintenant de TOUT le site public —
    // étiquettes des fiches de cinéastes, profils de cinéphiles, frise,
    // sélecteurs, décomptes, liste des cinéastes rattachés. Les cinéphiles qui
    // veulent la voir cochent « Contenus sensibles » dans leur profil ; les
    // autres, et les visiteurs non connectés, ne la voient pas. Le
    // rattachement, lui, n'est pas défait, et ce back-office continue de tout
    // montrer.
    var adulteWrap = document.createElement('label');
    adulteWrap.className = 'courant-row-adulte';
    adulteWrap.title = 'Masque cette entrée sur tout le site public : étiquettes des fiches, profils, '
      + 'frise des Statistiques, sélecteurs et décomptes. Les cinéphiles qui ont coché « Contenus sensibles » '
      + 'dans leur profil continuent de la voir. Le rattachement lui-même n\'est pas supprimé.';
    var adulteChk = document.createElement('input');
    adulteChk.type = 'checkbox';
    adulteChk.checked = !!row.adulte;
    var adulteTxt = document.createElement('span');
    adulteTxt.textContent = 'Contenu sensible, masqué par défaut sur le site public';
    adulteWrap.appendChild(adulteChk);
    adulteWrap.appendChild(adulteTxt);

    var actionsCell = document.createElement('div');
    actionsCell.className = 'courant-row-actions';
    var saveBtn = document.createElement('button');
    saveBtn.className = 'btn-primary';
    saveBtn.textContent = 'Enregistrer';
    saveBtn.addEventListener('click', function(){
      var descriptionFr = descFr.champ.value.trim() || null;
      var descriptionEn = descEn.champ.value.trim() || null;
      saveCourantEdits(row.id, {
        type: typeSel.value,
        nomFr: frInput.value.trim(),
        nomFrAvant: row.nom_fr,
        nomEn: enInput.value.trim(),
        pays: paysSel.value || null,
        anneeDebut: debutInput.value ? parseInt(debutInput.value, 10) : null,
        anneeFin: finInput.value ? parseInt(finInput.value, 10) : null,
        adulte: adulteChk.checked,
        // Une zone vidée doit pouvoir EFFACER le texte : on envoie null, pas
        // la chaîne vide, pour que la colonne redevienne réellement vide.
        descriptionFr: descriptionFr,
        descriptionEn: descriptionEn
      }, saveBtn).then(function(ok){
        // La ligne ne change que si la base a dit oui.
        if(!ok) return;
        rowEl.classList.remove('a-modifs');
        saveBtn.disabled = true;
        row.type = typeSel.value;
        row.nom_fr = frInput.value.trim();
        row.nom_en = enInput.value.trim();
        row.pays = paysSel.value || null;
        row.annee_debut = debutInput.value ? parseInt(debutInput.value, 10) : null;
        row.annee_fin = finInput.value ? parseInt(finInput.value, 10) : null;
        row.description_fr = descriptionFr;
        row.description_en = descriptionEn;
        // La ligne gardée en mémoire suit la base : sans cela, un second
        // « Enregistrer » sans rien retoucher renverrait l'ancienne valeur.
        row.adulte = adulteChk.checked;
        dessinerTete();
      });
    });

    // Retire l'entrée de TOUTES les fiches, avec les propositions et les
    // notifications qui la mentionnent, mais la laisse au catalogue. C'est le
    // geste qui manquait : le « Supprimer » ci-dessous refuse tant qu'une
    // seule fiche la porte, et rien ne permettait de les libérer en bloc.
    // Pas de showConfirmModal ici : c'est purgerCourantPartout qui l'ouvre,
    // une fois les lignes concernées comptées en base.
    var detachBtn = document.createElement('button');
    detachBtn.className = 'btn-reject courant-row-detach-btn';
    detachBtn.type = 'button';
    detachBtn.textContent = 'Détacher partout';
    detachBtn.title = 'Retirer cette entrée de toutes les fiches cinéaste, avec les propositions et les notifications qui la mentionnent. Le catalogue n\'est pas modifié.';
    detachBtn.addEventListener('click', function(){ purgerCourantPartout(row, detachBtn); });

    var delBtn = document.createElement('button');
    delBtn.className = 'btn-reject';
    delBtn.textContent = 'Supprimer';
    delBtn.addEventListener('click', function(){
      showConfirmModal('Supprimer le courant « ' + row.nom_fr + ' » du catalogue ?\n\nCette action est irréversible.', function(){
        deleteCourantFromCatalogue(row.id, row.nom_fr, delBtn);
      }, { oui: 'Supprimer', danger: true });
    });
    // Les deux gestes lourds à gauche, l'enregistrement à droite : jamais
    // côte à côte.
    detachBtn.className = 'cat-btn-danger';
    delBtn.className = 'cat-btn-danger';
    actionsCell.className = 'cat-actions';
    actionsCell.appendChild(detachBtn);
    actionsCell.appendChild(delBtn);
    actionsCell.appendChild(saveBtn);
    saveBtn.disabled = true;

    var grille = document.createElement('div');
    grille.className = 'cat-grille';
    grille.appendChild(admChamp('Nom français', frInput));
    grille.appendChild(admChamp('Nom anglais', enInput));
    grille.appendChild(admChamp('Type', typeSel));
    grille.appendChild(admChamp('Drapeau', paysSel));
    grille.appendChild(admChamp('Début', debutInput));
    grille.appendChild(admChamp('Fin', finInput));

    var editeur = document.createElement('div');
    editeur.className = 'cat-editeur';
    editeur.appendChild(grille);
    editeur.appendChild(descCell);
    editeur.appendChild(adulteWrap);
    editeur.appendChild(actionsCell);
    // « Enregistrer » ne s'allume que s'il y a quelque chose à enregistrer.
    var noter = function(){ rowEl.classList.add('a-modifs'); saveBtn.disabled = false; };
    editeur.addEventListener('input', noter);
    editeur.addEventListener('change', noter);
    rowEl.appendChild(editeur);
    }
  });
}

// Le nom français est la clé recopiée dans courant_proposals.courant et dans
// notifications.data->>'courant'. Son renommage est propagé à ces deux tables,
// côté base, par le trigger tc_courants_rename_cascade (tc-courants-cascade.sql) :
// la cascade est donc garantie quelle que soit l'origine de la modification.
// Elle répond `true` si la base a bien pris la modification : l'appelant
// s'en sert pour remettre à jour la ligne qu'il a sous la main (l'intitulé
// du bouton « Présentation », notamment) sans avoir à tout recharger.
async function saveCourantEdits(id, edits, btn){
  if(!edits.nomFr){ showAdminNotice('Le nom français ne peut pas être vide.', false); return false; }
  if(!edits.nomEn){ showAdminNotice('Le nom anglais ne peut pas être vide.', false); return false; }
  if(edits.anneeFin && edits.anneeDebut && edits.anneeFin < edits.anneeDebut){ showAdminNotice('L\'année de fin ne peut pas précéder l\'année de début.', false); return false; }
  var renomme = edits.nomFr !== edits.nomFrAvant;
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courants').update({
        type: edits.type,
        nom_fr: edits.nomFr,
        nom_en: edits.nomEn,
        description_fr: edits.descriptionFr,
        description_en: edits.descriptionEn,
        pays: edits.pays,
        annee_debut: edits.anneeDebut,
        annee_fin: edits.anneeFin,
        adulte: !!edits.adulte
      }).eq('id', id).select('id');
    });
  } catch(err){ admErreur(null, err); if(btn) btn.disabled = false; return false; }
  if(res.error){
    console.error('[admin] enregistrement du courant : ' + (res.error.message || ''), res.error);
    showAdminNotice(/duplicate|unique/i.test(res.error.message || '')
      ? 'Un autre courant porte déjà ce nom français.'
      : friendlyError(res.error), false);
    if(btn) btn.disabled = false;
    return false;
  }
  if(!res.data || !res.data.length){ showAdminNotice('La mise à jour n\'a pas abouti — vérifiez les droits de la table courants.', false); if(btn) btn.disabled = false; return false; }
  if(btn) btn.disabled = false;
  if(renomme){
    showAdminNotice('Renommé en « ' + edits.nomFr + ' » — propositions et notifications mises à jour en cascade.', true);
    loadCourantCatalogue();
  } else {
    showAdminNotice('Courant mis à jour.', true);
  }
  refreshStatsIfActive();
  return true;
}

// Suppression bloquée si le courant est encore rattaché à au moins une fiche
// cinéaste — il faut d'abord l'en retirer.
//
// UNE SEULE LIGNE À COMPTER, DÉSORMAIS. Le décompte interrogeait les quatre
// colonnes par un « ou » à quatre branches, qu'aucun index ne pouvait servir :
// il lisait les quatre mille fiches. La table de liaison répond par son index
// sur courant_id, et la question s'écrit comme elle se pose.
async function deleteCourantFromCatalogue(id, nomFr, btn){
  if(btn) btn.disabled = true;

  var usageRes;
  try {
    usageRes = await tcWithRetryTimeout(function(){
      return sb.from('cineaste_courant').select('cineaste_id', { count: 'exact', head: true })
        .eq('courant_id', id);
    });
  } catch(err){ admErreur(null, err); if(btn) btn.disabled = false; return; }
  if(usageRes.error){ admErreur(null, usageRes.error); if(btn) btn.disabled = false; return; }
  if(usageRes.count){
    showAdminNotice('Impossible : « ' + nomFr + ' » est encore affecté à ' + usageRes.count + ' fiche(s) cinéaste. Retirez-le de ces fiches avant de le supprimer du catalogue.', false);
    if(btn) btn.disabled = false;
    return;
  }

  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courants').delete().eq('id', id).select('id');
    }, { retries: 0 });
  } catch(err){ admErreur(null, err); if(btn) btn.disabled = false; return; }
  if(res.error){ admErreur(null, res.error); if(btn) btn.disabled = false; return; }
  if(!res.data || !res.data.length){ showAdminNotice('La suppression n\'a pas abouti — vérifiez les droits de la table courants.', false); if(btn) btn.disabled = false; return; }

  showAdminNotice('Courant « ' + nomFr + ' » supprimé du catalogue.', true);
  loadCourantCatalogue();
  refreshStatsIfActive();
}

// ── RETIRER UN COURANT DE TOUTES LES FICHES À LA FOIS ─────────────────────
// Le bouton « Supprimer » juste au-dessus refuse — à juste titre — tant que
// l'entrée est rattachée à une seule fiche. Mais il n'existait aucun
// moyen de les libérer autrement qu'en ouvrant les fiches une par une, et
// retirer un rattachement ne suffit pas : la proposition validée qui a produit
// l'actualité « X a rattaché Y à Z » et la notification envoyée au cinéphile
// survivent au rattachement qu'elles racontent.
//
// TOUT PASSE PAR LA BASE, EN UNE TRANSACTION. tc_admin_purger_courant écrit
// les quatre colonnes de toutes les fiches concernées et supprime les
// propositions et les notifications correspondantes d'un seul mouvement
// (A-FAIRE-DANS-SUPABASE-12.sql) : une purge interrompue au milieu laisserait
// des fiches détachées dont les notifications parleraient encore d'un
// rattachement disparu.
//
// DEUX APPELS, ET LE PREMIER NE SUPPRIME RIEN. La fonction appelée avec
// p_confirmer = false se contente de compter ; c'est ce compte-là qui s'écrit
// dans la fenêtre de confirmation. Annoncer « quelques propositions » avant
// d'en supprimer cent quarante-quatre, ce serait demander d'approuver à
// l'aveugle.
//
// L'ENTRÉE N'EST PAS SUPPRIMÉE DU CATALOGUE : vider et supprimer sont deux
// décisions, elles gardent deux gestes. Celui-ci débloque seulement l'autre.
//
// LES PROPOSITIONS REJETÉES RESTENT. Les validées ont produit une actualité et
// une notification, les en attente recréeraient le rattachement d'un clic sur
// « Valider » : les unes et les autres partent. Un refus, lui, n'est ni un
// rattachement ni une actualité — l'effacer rendrait la proposition
// reproposable comme si rien ne s'était passé.
async function purgerCourantPartout(row, btn){
  if(btn) btn.disabled = true;
  var res;
  try {
    // Lecture seule : rejouable sans dommage, donc les relances par défaut.
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_purger_courant', { p_courant_id: row.id, p_confirmer: false });
    });
  } catch(err){
    showAdminNotice(messageRpcAbsent(err, 'tc_admin_purger_courant', 'A-FAIRE-DANS-SUPABASE-12.sql'), false);
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] décompte de la purge : ' + (res.error.message || ''), res.error);
    showAdminNotice(messageRpcAbsent(res.error, 'tc_admin_purger_courant', 'A-FAIRE-DANS-SUPABASE-12.sql'), false);
    return;
  }

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var fiches = nb(r.fiches), props = nb(r.propositions), notifs = nb(r.notifications);
  if(!fiches && !props && !notifs){
    showAdminNotice('« ' + row.nom_fr + ' » n\'est rattaché à aucune fiche, et ne laisse aucune proposition ni notification derrière lui — il n\'y a rien à détacher.', false);
    return;
  }

  var recap = [
    admLigneCompte(fiches, 'fiche cinéaste détachée', 'fiches cinéaste détachées'),
    admLigneCompte(props, 'proposition validée ou en attente supprimée (et son actualité)', 'propositions validées ou en attente supprimées (et leurs actualités)'),
    admLigneCompte(notifs, 'notification supprimée', 'notifications supprimées')
  ].join('\n');

  showConfirmModal(
    'Retirer « ' + row.nom_fr + ' » de toutes les fiches cinéaste ?\n\n' + recap
      + '\n\nLes propositions rejetées sont conservées : elles gardent la trace d\'un refus.'
      + '\nL\'entrée reste au catalogue, libre de tout rattachement. Cette action est irréversible.',
    function(){ appliquerPurgeCourant(row, btn); }, { oui: 'Détacher partout', danger: true });
}

// Écriture effective : un seul appel RPC, donc une seule transaction, et
// AUCUNE relance (contrairement au décompte ci-dessus). La fonction est
// pourtant idempotente — la rejouer ne trouverait plus rien à supprimer —
// mais une relance après un délai réseau afficherait « 0 fiche détachée »
// pour une purge qui a réussi, et ferait croire à un échec.
async function appliquerPurgeCourant(row, btn){
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.rpc('tc_admin_purger_courant', { p_courant_id: row.id, p_confirmer: true });
    }, { retries: 0 });
  } catch(err){
    admErreur(null, err, 'purge d\'un courant');
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){
    console.error('[admin] purge d\'un courant : ' + (res.error.message || ''), res.error);
    showAdminNotice(messageRpcAbsent(res.error, 'tc_admin_purger_courant', 'A-FAIRE-DANS-SUPABASE-12.sql'), false);
    return;
  }

  // Le catalogue gardé en mémoire par la page suit la base : sans cela
  // l'onglet « Statistiques », les rattachements d'une fiche ouverte et
  // le contrôle d'usage du bouton « Supprimer » continueraient de compter des
  // rattachements qui n'existent plus.
  var id = Number(row.id);
  (DATA && DATA.cineastes ? DATA.cineastes : []).forEach(function(c){
    if(!Array.isArray(c.courants)) return;
    c.courants = c.courants.filter(function(v){ return Number(v) !== id; });
  });

  var r = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  showAdminNotice('« ' + (r.courant || row.nom_fr) + ' » retiré de ' + nb(r.fiches) + ' fiche(s) — '
    + nb(r.propositions) + ' proposition(s) et ' + nb(r.notifications) + ' notification(s) supprimées. '
    + 'L\'entrée reste au catalogue.', true);

  // Une fiche ouverte dans l'onglet « Fiche cinéaste » affichait peut-être
  // l'entrée que l'on vient de détacher : ses rattachements sont
  // relus depuis le catalogue remis à jour juste au-dessus.
  if(_courantFicheSelected) renderCourantFicheResult(_courantFicheSelected);
  refreshStatsIfActive();
}

async function addCourantToCatalogue(){
  var typeSel = document.getElementById('courant-gestion-type');
  var frInput = document.getElementById('courant-gestion-fr');
  var enInput = document.getElementById('courant-gestion-en');
  var paysSel = document.getElementById('courant-gestion-pays');
  var debutInput = document.getElementById('courant-gestion-debut');
  var finInput = document.getElementById('courant-gestion-fin');
  var errEl = document.getElementById('courant-gestion-error');
  var btn = document.getElementById('courant-gestion-btn-add');
  // Le type est désormais une clé libre de la table « courant_types » :
  // on ne le réduit plus à « courant » ou « categorie ». La base refuse
  // une clé inconnue (clé étrangère), et l'erreur remonte plus bas.
  var type = (typeSel && typeSel.value) || 'courant';
  var nomFr = frInput.value.trim();
  var nomEn = enInput.value.trim();
  var pays = paysSel ? (paysSel.value || null) : null;
  var anneeDebut = debutInput && debutInput.value ? parseInt(debutInput.value, 10) : null;
  var anneeFin = finInput && finInput.value ? parseInt(finInput.value, 10) : null;
  if(errEl) errEl.style.display = 'none';

  if(!nomFr){ showAdminNotice('Le nom français est obligatoire.', false); return; }
  if(!nomEn){ showAdminNotice('Le nom anglais est obligatoire.', false); return; }
  if(anneeFin && anneeDebut && anneeFin < anneeDebut){ showAdminNotice('L\'année de fin ne peut pas précéder l\'année de début.', false); return; }

  btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courants').insert({ type: type, nom_fr: nomFr, nom_en: nomEn, pays: pays, annee_debut: anneeDebut, annee_fin: anneeFin }).select('id');
    }, { retries: 0 });
  } catch(err){
    admErreur(null, err);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if(res.error){
    console.error('[admin] ajout au catalogue : ' + (res.error.message || ''), res.error);
    var msg = /duplicate|unique/i.test(res.error.message || '') ? 'Ce courant existe déjà dans le catalogue.' : friendlyError(res.error);
    showAdminNotice('Erreur : ' + msg, false);
    return;
  }
  if(!res.data || !res.data.length){ showAdminNotice('L\'ajout n\'a pas abouti — vérifiez les droits de la table courants.', false); return; }

  frInput.value = '';
  enInput.value = '';
  if(typeSel) typeSel.value = 'courant';   // le type de base, toujours présent
  if(paysSel) paysSel.value = '';
  if(debutInput) debutInput.value = '';
  if(finInput) finInput.value = '';
  showAdminNotice('Courant « ' + nomFr + ' » ajouté au catalogue.', true);
  // La liste se place sur l'initiale de l'entrée qui vient d'être ajoutée :
  // filtrée sur une autre lettre, elle ne l'aurait pas montrée, et l'ajout
  // aurait paru sans effet (cf. renderCourantGestionLettres).
  _courantGestionLettre = courantGestionInitiale(nomFr);
  loadCourantCatalogue();
  refreshStatsIfActive();
}

var _courantGestionBtnAdd = document.getElementById('courant-gestion-btn-add');
if(_courantGestionBtnAdd) _courantGestionBtnAdd.addEventListener('click', addCourantToCatalogue);

// ── ASSOCIATIONS : CE QUE CONTIENT UNE CATÉGORIE ──────────────────────────
// Chaque catégorie du catalogue peut contenir des courants et d'autres
// catégories. Le lien vit sur la ligne de la catégorie (courants.associes, une
// liste d'identifiants) : il suit donc les droits d'écriture du catalogue, et
// le site public le reçoit avec le catalogue, sans lecture de plus. C'est lui
// que dessine la troisième frise des Statistiques.
//
// CE N'EST PAS UN RATTACHEMENT : aucune fiche de cinéaste n'est touchée, dans
// un sens ni dans l'autre.
var _assocRows = [];

async function loadCourantAssociations(){
  var listEl = document.getElementById('courant-assoc-list');
  var errEl = document.getElementById('courant-assoc-error');
  if(!listEl) return;
  // Des modifications en cours ne sont jamais écrasées par un simple
  // aller-retour entre deux onglets du back-office.
  if(listEl.querySelector('.is-modifiee')) return;
  listEl.innerHTML = '<div class="empty-state">Chargement…</div>';
  if(errEl) errEl.style.display = 'none';
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('courants')
        .select('id, nom_fr, pays, annee_debut, annee_fin, type, associes')
        .order('nom_fr', { ascending: true });
    });
  } catch(err){ res = { error: err }; }
  if(res.error){
    listEl.innerHTML = '';
    if(res.error.code === '42703' && errEl){
      errEl.textContent = 'La base ne connaît pas encore les associations : exécutez d\'abord le script associations.sql dans Supabase.';
      errEl.style.display = 'block';
    } else {
      admErreur(errEl, res.error, 'chargement');
    }
    return;
  }
  _assocRows = res.data || [];
  listEl.innerHTML = '';
  _assocLignes = {};
  _assocRows.filter(courantAssocEstCategorie).forEach(function(r){ _assocLignes[Number(r.id)] = courantAssocLigne(r); });
  courantAssocRanger();
  if(!listEl.children.length) listEl.innerHTML = '<div class="empty-state">Aucune catégorie dans le catalogue.</div>';
}

function courantAssocDates(row){
  if(!row.annee_debut) return '';
  return row.annee_fin ? row.annee_debut + '–' + row.annee_fin : 'depuis ' + row.annee_debut;
}

function courantAssocPlat(s){
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

function courantAssocEstCategorie(row){ return tcCourantTypeFamille(row.type) === 'categorie'; }

// Vrai si la catégorie `depuis` contient `cible`, directement ou par une autre
// catégorie. Placer `depuis` sous `cible` fermerait alors une boucle.
function courantAssocContient(depuis, cible, vus){
  vus = vus || {};
  if(vus[depuis]) return false;
  vus[depuis] = true;
  var row = _assocRows.find(function(r){ return Number(r.id) === depuis; });
  return !!row && courantAssocEstCategorie(row) && (row.associes || []).map(Number).some(function(id){
    return id === cible || courantAssocContient(id, cible, vus);
  });
}

// ── UNE CATÉGORIE PLACÉE DANS UNE AUTRE QUITTE LA LISTE ───────────────────
// Elle n'est plus visible que dans celle qui la contient, où un clic sur son
// étiquette ouvre ses propres associations. Retirée, elle reprend sa place.
//
// Chaque catégorie n'a qu'UN bloc d'édition, créé une fois et DÉPLACÉ de la
// liste à l'étiquette : une catégorie placée à deux endroits ne peut donc pas
// porter deux saisies contradictoires.
//
// C'est l'état ENREGISTRÉ qui compte, jamais la saisie en cours : la liste ne
// bouge qu'une fois la base d'accord.
var _assocLignes = {};   // id de catégorie -> { el, ouvrir(id), actualiser() }

// Les catégories qui restent dans la liste : celles qu'aucune autre ne
// contient. Si la base portait une boucle, ses catégories se cacheraient l'une
// l'autre : celles qu'aucun chemin n'atteint restent donc dans la liste.
function courantAssocEnListe(){
  var cats = _assocRows.filter(courantAssocEstCategorie), parId = {}, placee = {}, atteinte = {};
  cats.forEach(function(r){ parId[Number(r.id)] = r; });
  var contenu = function(r){
    return (r.associes || []).map(Number).filter(function(id){ return parId[id] && id !== Number(r.id); });
  };
  cats.forEach(function(r){ contenu(r).forEach(function(id){ placee[id] = true; }); });
  var visiter = function(r){
    if(atteinte[Number(r.id)]) return;
    atteinte[Number(r.id)] = true;
    contenu(r).forEach(function(id){ visiter(parId[id]); });
  };
  var enListe = cats.filter(function(r){ return !placee[Number(r.id)]; });
  enListe.forEach(visiter);
  cats.forEach(function(r){ if(!atteinte[Number(r.id)]){ enListe.push(r); visiter(r); } });
  return cats.filter(function(r){ return enListe.indexOf(r) !== -1; });
}

function courantAssocRanger(){
  var listEl = document.getElementById('courant-assoc-list');
  var enListe = courantAssocEnListe();
  _assocRows.filter(courantAssocEstCategorie).forEach(function(r){
    var el = _assocLignes[Number(r.id)].el;
    if(enListe.indexOf(r) !== -1) return;
    var parent = el.parentNode && el.parentNode.closest('.courant-assoc-row');
    var contient = function(p){ return (p.associes || []).map(Number).indexOf(Number(r.id)) !== -1; };
    if(parent && contient(_assocRows.find(function(p){ return String(p.id) === parent.getAttribute('data-id'); }))) return;
    el.remove();
    // Une saisie en cours ne disparaît pas avec la ligne : elle s'ouvre
    // aussitôt dans la catégorie qui vient de l'accueillir.
    var hote = el.classList.contains('is-modifiee') && _assocRows.find(function(p){ return courantAssocEstCategorie(p) && contient(p); });
    if(hote) _assocLignes[Number(hote.id)].ouvrir(Number(r.id));
  });
  // Seules les lignes mal placées bougent : redéposer toute la liste ferait
  // perdre le champ où l'on écrit.
  enListe.forEach(function(r, i){
    var el = _assocLignes[Number(r.id)].el;
    if(listEl.children[i] !== el) listEl.insertBefore(el, listEl.children[i] || null);
  });
  Object.keys(_assocLignes).forEach(function(id){ _assocLignes[id].actualiser(); });
}

function courantAssocLigne(row){
  // Les courants d'abord, puis les catégories, chacun dans l'ordre des dates.
  var entrees = _assocRows.filter(function(r){ return Number(r.id) !== Number(row.id); })
    .sort(function(a, b){
      return (courantAssocEstCategorie(a) - courantAssocEstCategorie(b))
        || (a.annee_debut || 9999) - (b.annee_debut || 9999);
    });
  // Une entrée supprimée du catalogue n'est plus proposée : elle disparaît
  // aussi de la liste au prochain enregistrement.
  var garder = function(ids){
    var voulus = (ids || []).map(Number);
    return entrees.map(function(c){ return Number(c.id); }).filter(function(id){ return voulus.indexOf(id) !== -1; });
  };
  var enBase = garder(row.associes), choix = enBase.slice();

  var ligne = document.createElement('div');
  ligne.className = 'courant-assoc-row';
  ligne.setAttribute('data-id', row.id);
  var tete = document.createElement('div');
  tete.className = 'courant-assoc-tete';
  tete.innerHTML = '<div class="courant-row-nom-fr">' + escapeHtml(row.nom_fr) + '</div>'
    + '<div class="courant-assoc-dates">' + courantAssocDates(row) + '</div>';

  var corps = document.createElement('div');
  corps.className = 'courant-assoc-corps';
  var puces = document.createElement('div');
  puces.className = 'courant-assoc-puces';
  var champWrap = document.createElement('div');
  champWrap.className = 'autocomplete-wrap';
  var champ = document.createElement('input');
  champ.type = 'text';
  champ.className = 'autocomplete-input';
  champ.placeholder = 'Ajouter un courant ou une catégorie…';
  champ.autocomplete = 'off';
  champ.setAttribute('aria-label', 'Ajouter un courant ou une catégorie à ' + row.nom_fr);
  var menu = document.createElement('div');
  menu.className = 'autocomplete-dropdown';
  champWrap.appendChild(champ);
  champWrap.appendChild(menu);
  // Les catégories contenues dont on a ouvert les associations.
  var dedans = document.createElement('div');
  dedans.className = 'courant-assoc-dedans';
  corps.appendChild(puces);
  corps.appendChild(dedans);
  corps.appendChild(champWrap);

  var bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'btn-primary';
  bouton.textContent = 'Enregistrer';

  var deplier = function(id){
    var fille = _assocLignes[id].el;
    if(fille.contains(ligne)) return;   // boucle en base : rien à déplier
    var ancien = fille.parentNode && fille.parentNode.closest('.courant-assoc-row');
    dedans.appendChild(fille);
    _assocLignes[id].actualiser();
    // Le bloc était peut-être ouvert dans une autre catégorie : son étiquette
    // y redevient « Modifier ».
    if(ancien) _assocLignes[Number(ancien.getAttribute('data-id'))].actualiser();
    dessiner();
  };
  var replier = function(id){
    var fille = _assocLignes[id].el;
    if(fille.classList.contains('is-modifiee') || fille.querySelector('.is-modifiee')){
      showAdminNotice('Enregistrez d\'abord les modifications de cette catégorie.', false);
      return;
    }
    fille.remove();
    dessiner();
  };

  var dessiner = function(){
    puces.innerHTML = '';
    entrees.filter(function(c){ return choix.indexOf(Number(c.id)) !== -1; }).forEach(function(c){
      var puce = document.createElement('span');
      puce.className = 'courant-assoc-puce' + (courantAssocEstCategorie(c) ? ' is-categorie' : '');
      puce.innerHTML = tcFlagHtml(c.pays, 'courant-assoc-flag') + '<span>' + escapeHtml(c.nom_fr) + '</span>';
      // Une catégorie enregistrée ici n'est plus dans la liste : son étiquette
      // donne accès à ses propres associations.
      if(courantAssocEstCategorie(c) && enBase.indexOf(Number(c.id)) !== -1){
        var ouverte = _assocLignes[Number(c.id)] && _assocLignes[Number(c.id)].el.parentNode === dedans;
        var voir = document.createElement('button');
        voir.type = 'button';
        voir.className = 'courant-assoc-voir';
        voir.setAttribute('aria-expanded', ouverte ? 'true' : 'false');
        voir.setAttribute('aria-label', (ouverte ? 'Fermer' : 'Modifier') + ' les associations de ' + c.nom_fr);
        voir.textContent = ouverte ? 'Fermer ▴' : 'Modifier (' + (c.associes || []).length + ') ▾';
        voir.addEventListener('click', function(){
          (ouverte ? replier : deplier)(Number(c.id));
          var b = puces.querySelector('[data-voir="' + Number(c.id) + '"]');
          if(b) b.focus({ preventScroll: true });
        });
        voir.setAttribute('data-voir', Number(c.id));
        puce.appendChild(voir);
      }
      var x = document.createElement('button');
      x.type = 'button';
      x.textContent = '✕';
      x.setAttribute('aria-label', 'Retirer ' + c.nom_fr);
      x.addEventListener('click', function(){
        choix = choix.filter(function(id){ return id !== Number(c.id); });
        dessiner();
        champ.focus({ preventScroll: true });
        fermer();
      });
      puce.appendChild(x);
      puces.appendChild(puce);
    });
    if(!choix.length) puces.innerHTML = '<span class="courant-slot-vide">Aucune association</span>';
    var modifiee = choix.slice().sort().join() !== enBase.slice().sort().join();
    // Deux champs l'un sous l'autre : chacun dit alors à qui il ajoute.
    champ.placeholder = dedans.children.length || (ligne.parentNode && ligne.parentNode.closest('.courant-assoc-row'))
      ? 'Ajouter à ' + row.nom_fr + '…' : 'Ajouter un courant ou une catégorie…';
    ligne.classList.toggle('is-modifiee', modifiee);
    ligne.classList.toggle('a-modifs', modifiee);
    bouton.disabled = !modifiee;
  };

  var actif = -1;
  var fermer = function(){ menu.classList.remove('visible'); actif = -1; };
  var ouvrir = function(){
    var mots = courantAssocPlat(champ.value).split(/\s+/).filter(Boolean);
    var trouves = entrees.filter(function(c){
      var nom = courantAssocPlat(c.nom_fr);
      return choix.indexOf(Number(c.id)) === -1 && mots.every(function(m){ return nom.indexOf(m) !== -1; });
    });
    var titre = null;
    menu.innerHTML = trouves.length
      ? trouves.map(function(c){
          var categorie = courantAssocEstCategorie(c), html = '';
          if(titre !== categorie) html = '<div class="courant-assoc-titre">' + (categorie ? 'Catégories' : 'Courants') + '</div>';
          titre = categorie;
          var texte = tcFlagHtml(c.pays, 'courant-assoc-flag') + ' ' + escapeHtml(c.nom_fr);
          // Montrée mais inerte, avec la raison : absente, on la croirait oubliée.
          return html + (categorie && courantAssocContient(Number(c.id), Number(row.id))
            ? '<div class="courant-assoc-rien">' + texte + ' — contient déjà cette catégorie</div>'
            : '<div class="autocomplete-item" data-id="' + Number(c.id) + '">' + texte
              + ' <em>' + courantAssocDates(c) + '</em></div>');
        }).join('')
      : '<div class="courant-assoc-rien">Aucune entrée ne correspond.</div>';
    actif = -1;
    menu.scrollTop = 0;
    menu.classList.add('visible');
  };
  var ajouter = function(item){
    choix.push(Number(item.getAttribute('data-id')));
    champ.value = '';
    dessiner();
    ouvrir();
  };
  champ.addEventListener('focus', ouvrir);
  champ.addEventListener('click', ouvrir);
  champ.addEventListener('input', ouvrir);
  champ.addEventListener('blur', fermer);
  // mousedown retenu : sans cela, le champ perd le focus et le menu se ferme
  // avant que le clic n'arrive.
  menu.addEventListener('mousedown', function(ev){ ev.preventDefault(); });
  menu.addEventListener('click', function(ev){
    var item = ev.target.closest('.autocomplete-item');
    if(item) ajouter(item);
  });
  champ.addEventListener('keydown', function(ev){
    var items = menu.querySelectorAll('.autocomplete-item');
    if(ev.key === 'Escape'){ fermer(); return; }
    if(ev.key === 'Enter'){
      ev.preventDefault();
      var cible = items[actif] || (items.length === 1 ? items[0] : null);
      if(cible && menu.classList.contains('visible')) ajouter(cible);
      return;
    }
    if((ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') || !items.length) return;
    ev.preventDefault();
    if(items[actif]) items[actif].classList.remove('selected');
    actif = (actif + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[actif].classList.add('selected');
    items[actif].scrollIntoView({ block: 'nearest' });
  });

  bouton.addEventListener('click', async function(){
    var envoi = garder(choix);
    // Le menu écarte déjà les boucles, mais une autre ligne a pu être
    // enregistrée depuis que celle-ci est en cours de modification.
    var boucle = entrees.find(function(c){
      return envoi.indexOf(Number(c.id)) !== -1 && courantAssocContient(Number(c.id), Number(row.id));
    });
    if(boucle){
      showAdminNotice('Impossible : « ' + boucle.nom_fr + ' » contient déjà « ' + row.nom_fr + ' ». Retirez l\'une des deux associations.', false);
      return;
    }
    bouton.disabled = true;
    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        return sb.from('courants').update({ associes: envoi }).eq('id', row.id).select('id');
      });
    } catch(err){ res = { error: err }; }
    if(res.error || !res.data || !res.data.length){
      if(res.error) admErreur(null, res.error);
      else showAdminNotice('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table courants.', false);
      dessiner();
      return;
    }
    var avant = courantAssocEnListe();
    enBase = envoi;
    row.associes = envoi;
    courantAssocRanger();
    var apres = courantAssocEnListe();
    var noms = function(liste, autre){
      return liste.filter(function(r){ return autre.indexOf(r) === -1; }).map(function(r){ return '« ' + r.nom_fr + ' »'; }).join(', ');
    };
    var parties = noms(avant, apres), revenues = noms(apres, avant);
    showAdminNotice('« ' + row.nom_fr + ' » : ' + (envoi.length
      ? envoi.length + (envoi.length > 1 ? ' associations enregistrées.' : ' association enregistrée.')
      : 'plus aucune association.')
      + (parties ? ' Désormais à l\'intérieur : ' + parties + '.' : '')
      + (revenues ? ' De retour dans la liste : ' + revenues + '.' : ''), true);
  });

  ligne.appendChild(tete);
  ligne.appendChild(corps);
  ligne.appendChild(bouton);
  dessiner();
  return { el: ligne, ouvrir: deplier, actualiser: dessiner };
}

// ── Catégories et courants d'une fiche cinéaste ───────────────────────────
// Une ligne par rattachement, AUTANT QU'IL EN FAUT. Les quatre emplacements
// fixes (colonnes courant / courant2 / courant3 / courant4) ont laissé la
// place à la table de liaison « cineaste_courant », où chaque rattachement est
// une ligne portant son rang. Il n'y a donc plus de plafond : un cinquième
// rattachement s'ajoute comme le deuxième, sans toucher au schéma.
//
// L'ADMIN PEUT y changer le courant d'un rang, retirer un rang, en ajouter un,
// ou échanger deux rangs pour déplacer un courant dans la chronologie sans
// toucher à son contenu. Tout est appliqué en une fois par la fonction SQL
// tc_admin_set_courants, qui écrit les rattachements ET propage le changement
// à courant_proposals et notifications dans la même transaction
// (voir _sql/A-FAIRE-DANS-SUPABASE-16-rpc-rattachement-courants.sql).
//
// LE RANG EST CHRONOLOGIQUE, JAMAIS HIÉRARCHIQUE. Le rang 1 est le premier
// courant auquel le cinéaste a appartenu, pas son courant principal ; les
// flèches servent à corriger une chronologie, pas à « remonter » un courant
// jugé plus significatif (cf. CLAUDE.md). L'intitulé au-dessus de la liste le
// rappelle à chaque ouverture de fiche : c'est le genre de règle qu'on
// n'applique que si on la relit.
//
// CET ÉDITEUR S'AFFICHE DANS L'ONGLET « FICHE CINÉASTE », avec les autres
// colonnes de la même ligne, et non en tête de « Gestion des courants », qui
// ne s'occupe que du catalogue. C'est ficheAdmSelectionner() qui l'appelle.
var _courantFicheSearchInitDone = false;
var _courantFicheSelected = null;
// État d'édition local : les id de courant dans l'ordre des rangs. Une entrée
// à null est une ligne ouverte mais pas encore remplie ; elle est écartée à
// l'enregistrement.
var _courantFicheSlots = [];

function initCourantFicheSearch(){
  if(_courantFicheSearchInitDone) return;
  _courantFicheSearchInitDone = true;

  createAutocomplete({
    inputId: 'courant-fiche-cineaste-input',
    dropdownId: 'courant-fiche-cineaste-dropdown',
    getItems: function(){ return cineastesIndex; },
    // Un nom choisi ouvre les DEUX blocs de l'onglet : les colonnes de la
    // fiche, et ses rattachements à un courant ci-dessous.
    onSelect: function(nom){ _courantFicheSelected = nom; ficheAdmSelectionner(nom); }
  });
  document.getElementById('courant-fiche-cineaste-input').addEventListener('input', function(){
    _courantFicheSelected = null;
    _courantFicheSlots = [null, null, null, null];
    document.getElementById('courant-fiche-result').innerHTML = '';
    // Un nom repris en cours de frappe ne désigne plus personne : on referme
    // l'éditeur plutôt que de laisser à l'écran la fiche de quelqu'un d'autre.
    ficheAdmVider();
  });
}

// Un id de courant normalisé en nombre (ou null) : les colonnes sont en int8,
// que le client peut renvoyer en nombre comme en chaîne selon le contexte.
function courantSlotId(v){
  return v ? Number(v) : null;
}

// Catalogue de référence pour les sélecteurs : les lignes fraîchement lues par
// l'onglet si elles existent, sinon le cache chargé au démarrage de la page.
function courantCatalogueRows(){
  if(_courantCatalogueRows && _courantCatalogueRows.length) return _courantCatalogueRows;
  var cache = _TC_COURANTS_CACHE || {};
  return Object.keys(cache).map(function(k){ return cache[k]; });
}

function courantNomFr(id){
  if(!id) return '';
  var row = courantCatalogueRows().find(function(r){ return Number(r.id) === Number(id); });
  return row ? row.nom_fr : ('#' + id);
}

// ── LES PLUS UTILISÉS, EN TÊTE DU SÉLECTEUR ────────────────────────────
// Cent cinquante entrées dans une liste déroulante, c'est un annuaire : on y
// repose presque toujours l'une des mêmes quinze. Un groupe « Les plus
// utilisés » s'ouvre donc au-dessus des deux groupes de famille, qui restent
// intacts — exactement comme dans « Mes tops » côté public (cf. index.js,
// mtRemplirCourantSelect) : le même geste, fait au même endroit, trouve ici
// la même aide.
//
// LE CLASSEMENT SE LIT SUR L'INDEX LUI-MÊME, à chaque rendu d'un sélecteur :
// rien n'est codé en dur, rien n'est demandé de plus à la base, et le haut de
// la liste suit le catalogue quand il bouge.
var COURANT_SLOT_FREQUENTS_MAX = 12;

// Combien de fiches cinéaste portent chaque entrée du catalogue. TOUS les
// rattachements comptent, quel que soit leur rang : le cinquième est un
// rattachement comme le premier, et c'est déjà ainsi que l'onglet « Cinéastes
// rattachés » les compte.
function compteCourantsParFiche(){
  var n = {};
  ((DATA && DATA.cineastes) || []).forEach(function(c){
    tcCourantIds(c).forEach(function(id){
      if(id) n[Number(id)] = (n[Number(id)] || 0) + 1;
    });
  });
  return n;
}

// Options d'un sélecteur de rang : tout le catalogue, catégories et
// courants séparés, libellés en français (la référence stockée en base),
// précédés des plus utilisés et, au-dessus d'eux, du dernier choix fait dans
// ce navigateur.
function courantSlotOptionsHtml(selectedId){
  var rows = courantCatalogueRows().slice().sort(function(a, b){
    return String(a.nom_fr || '').localeCompare(String(b.nom_fr || ''), 'fr');
  });
  var opt = function(r){
    return '<option value="' + r.id + '"' + (Number(r.id) === Number(selectedId) ? ' selected' : '') + '>'
      + escapeHtml(r.nom_fr) + '</option>';
  };
  // Le groupe des plus utilisés n'écrit JAMAIS « selected », alors que les
  // groupes de famille le font : une entrée figurant dans les deux porterait
  // sinon deux fois l'attribut, et c'est la dernière option marquée que le
  // navigateur retient — le sélecteur afficherait le bon nom, mais pris dans
  // l'autre groupe. Le rang coché reste donc celui de son groupe
  // alphabétique, où on le cherche des yeux.
  var optFrequent = function(r){
    return '<option value="' + r.id + '">' + escapeHtml(r.nom_fr) + '</option>';
  };
  // À nombre de fiches égal, l'ordre alphabétique : sans quoi deux entrées à
  // égalité changeraient de place d'un rendu à l'autre.
  var compte = compteCourantsParFiche();
  var frequents = rows.filter(function(r){ return !!compte[Number(r.id)]; })
    .sort(function(a, b){
      var ca = compte[Number(a.id)], cb = compte[Number(b.id)];
      if(ca !== cb) return cb - ca;
      return String(a.nom_fr || '').localeCompare(String(b.nom_fr || ''), 'fr');
    })
    .slice(0, COURANT_SLOT_FREQUENTS_MAX);
  // Les trois derniers rattachements renseignés dans ce navigateur, au-dessus
  // même des plus utilisés et du plus récent au plus ancien. Même règle que
  // pour « Les plus utilisés » : jamais de « selected », pour que la coche
  // reste dans le groupe de famille.
  //
  // Une entrée retirée du catalogue entre-temps n'ouvre pas de groupe vide :
  // faute de ligne à son id, elle est simplement ignorée.
  var derniers = tcDerniersChoix('courant').map(function(id){
    return rows.find(function(r){ return String(r.id) === String(id); }) || null;
  }).filter(function(r){ return !!r; });

  // Groupés par FAMILLE : une « école » ou un « studio » se rangent avec les
  // courants, comme ils s'afficheront sur la fiche publique.
  var courants = rows.filter(function(r){ return tcCourantTypeFamille(r.type) !== 'categorie'; });
  var categories = rows.filter(function(r){ return tcCourantTypeFamille(r.type) === 'categorie'; });
  return '<option value=""' + (selectedId ? '' : ' selected') + '>— choisir un courant —</option>'
    + (derniers.length ? '<optgroup label="' + (derniers.length > 1 ? 'Derniers sélectionnés' : 'Dernier sélectionné') + '">'
        + derniers.map(optFrequent).join('') + '</optgroup>' : '')
    + (frequents.length ? '<optgroup label="Les plus utilisés">' + frequents.map(optFrequent).join('') + '</optgroup>' : '')
    + (categories.length ? '<optgroup label="Catégories">' + categories.map(opt).join('') + '</optgroup>' : '')
    + (courants.length ? '<optgroup label="Courants">' + courants.map(opt).join('') + '</optgroup>' : '');
}

// Repart de l'état enregistré en base : sert à l'ouverture d'une fiche comme au
// bouton « Annuler les modifications ».
//
// tcCourantIds rend les rattachements DANS L'ORDRE DES RANGS, et le
// back-office les voit tous — y compris ceux qu'un réglage « contenus
// sensibles » masque sur le site public (cf. tcSensibleAutoriser en tête de
// fichier).
function renderCourantFicheResult(nom){
  var resEl = document.getElementById('courant-fiche-result');
  if(!resEl) return;
  var c = (DATA.cineastes || []).find(function(x){ return x.nom === nom; });
  if(!c){ resEl.innerHTML = ''; return; }
  _courantFicheSlots = tcCourantIds(c).map(courantSlotId);
  renderCourantFicheSlots(c);
}

// Rendu des rangs depuis l'état local, rejoué après chaque échange, chaque
// retrait et chaque ajout, pour que l'ordre affiché soit toujours celui qui
// sera enregistré.
function renderCourantFicheSlots(c){
  var resEl = document.getElementById('courant-fiche-result');
  if(!resEl) return;
  resEl.innerHTML = '';

  var note = document.createElement('div');
  note.className = 'courant-slot-note';
  note.textContent = 'Ordre chronologique : le rang 1 est le premier courant de la carrière, '
    + 'et non le plus important. Les flèches corrigent une chronologie, elles ne classent pas.';
  resEl.appendChild(note);

  if(!_courantFicheSlots.length){
    var vide = document.createElement('div');
    vide.className = 'courant-slot-vide';
    vide.textContent = 'Aucun rattachement pour cette fiche.';
    resEl.appendChild(vide);
  }

  _courantFicheSlots.forEach(function(id, i){
    var rowEl = document.createElement('div');
    rowEl.className = 'courant-slot-row';

    var label = document.createElement('div');
    label.className = 'courant-slot-label';
    label.textContent = 'Rang ' + (i + 1);

    var sel = document.createElement('select');
    sel.className = 'contrib-select';
    sel.innerHTML = courantSlotOptionsHtml(id);
    sel.addEventListener('change', function(){
      _courantFicheSlots[i] = sel.value ? Number(sel.value) : null;
      // Retenu pour le prochain menu ouvert, ici comme sur le site public :
      // la saisie se fait par séries, et le rang 2 veut presque toujours ce
      // qu'on vient de poser au rang 1. Le groupe n'apparaîtra qu'au rendu
      // suivant, et c'est voulu : déplacer une option sous le curseur au
      // moment où l'on vient de cliquer ferait sauter la liste.
      tcMemoriserChoix('courant', sel.value);
    });

    var move = document.createElement('div');
    move.className = 'courant-slot-move';
    var upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.textContent = '↑';
    upBtn.title = 'Échanger avec le rang précédent';
    upBtn.disabled = i === 0;
    upBtn.addEventListener('click', function(){ swapCourantFicheSlots(c, i, i - 1); });
    var downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.textContent = '↓';
    downBtn.title = 'Échanger avec le rang suivant';
    downBtn.disabled = i === _courantFicheSlots.length - 1;
    downBtn.addEventListener('click', function(){ swapCourantFicheSlots(c, i, i + 1); });
    // RETIRER LA LIGNE, et non la vider : vider laissait un rang en moins et
    // une ligne en plus, qu'il fallait ensuite se rappeler de ne pas remplir.
    // Rien n'est écrit en base avant « Enregistrer ».
    var delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'courant-slot-del';
    delBtn.textContent = '✕';
    delBtn.title = 'Retirer ce rattachement';
    delBtn.addEventListener('click', function(){ retirerCourantFicheSlot(c, i); });
    move.appendChild(upBtn);
    move.appendChild(downBtn);
    move.appendChild(delBtn);

    rowEl.appendChild(label);
    rowEl.appendChild(sel);
    rowEl.appendChild(move);
    resEl.appendChild(rowEl);
  });

  var actions = document.createElement('div');
  actions.className = 'courant-slot-actions';
  var addBtn = document.createElement('button');
  addBtn.className = 'btn-secondary courant-slot-add';
  addBtn.type = 'button';
  addBtn.textContent = '+ Ajouter un rattachement';
  addBtn.addEventListener('click', function(){ ajouterCourantFicheSlot(c); });
  var saveBtn = document.createElement('button');
  saveBtn.className = 'btn-primary';
  saveBtn.textContent = 'Enregistrer les rattachements';
  saveBtn.addEventListener('click', function(){ saveCourantFicheSlots(c, saveBtn); });
  var resetBtn = document.createElement('button');
  resetBtn.className = 'btn-reject';
  resetBtn.textContent = 'Annuler les modifications';
  resetBtn.addEventListener('click', function(){ renderCourantFicheResult(c.nom); });
  actions.appendChild(addBtn);
  actions.appendChild(saveBtn);
  actions.appendChild(resetBtn);
  resEl.appendChild(actions);
}

// Échange deux rangs : seule façon de changer la place d'un courant sans
// toucher au courant lui-même.
function swapCourantFicheSlots(c, i, j){
  var tmp = _courantFicheSlots[i];
  _courantFicheSlots[i] = _courantFicheSlots[j];
  _courantFicheSlots[j] = tmp;
  renderCourantFicheSlots(c);
}

function retirerCourantFicheSlot(c, i){
  _courantFicheSlots.splice(i, 1);
  renderCourantFicheSlots(c);
}

// Une ligne de plus, vide, à la suite. Le rang s'affiche aussitôt : on voit où
// le rattachement va tomber avant même de l'avoir choisi.
function ajouterCourantFicheSlot(c){
  _courantFicheSlots.push(null);
  renderCourantFicheSlots(c);
}

// Contrôles côté navigateur (doublon, absence de changement) puis confirmation
// détaillant ce qui va être écrit. La fonction SQL revérifie de son côté : elle
// est le seul garde-fou qui compte, ceci n'évite qu'un aller-retour inutile.
function saveCourantFicheSlots(c, btn){
  // Les lignes ouvertes et jamais remplies ne comptent pas : elles ne sont ni
  // un rattachement, ni un retrait.
  var slots = _courantFicheSlots.filter(function(v){ return !!v; });
  var doublon = slots.some(function(v, idx){ return slots.indexOf(v) !== idx; });
  if(doublon){
    showAdminNotice('Un même courant ne peut pas occuper deux rangs.', false);
    return;
  }

  var avant = tcCourantIds(c).map(courantSlotId);
  var inchange = slots.length === avant.length && slots.every(function(v, idx){ return v === avant[idx]; });
  if(inchange){
    showAdminNotice('Aucun changement à enregistrer.', false);
    return;
  }

  // Le récapitulatif met les deux listes côte à côte, rang par rang : c'est la
  // seule façon de voir d'un coup d'œil un DÉPLACEMENT, qui n'est ni un ajout
  // ni un retrait et que la cascade traite à part.
  var ligne = function(v){ return v ? courantNomFr(v) : '(vide)'; };
  var hauteur = Math.max(slots.length, avant.length);
  var recap = [];
  for(var i = 0; i < hauteur; i++){
    var a = avant[i] || null, b = slots[i] || null;
    recap.push((i + 1) + '. ' + ligne(a) + (b === a ? '' : ' → ' + ligne(b)));
  }

  showConfirmModal(
    'Enregistrer les rattachements de ' + c.nom + ' ?\n\n' + recap.join('\n')
      + '\n\nLes propositions validées et les notifications liées seront mises à jour en conséquence.'
      + ' Chaque courant ajouté sans proposition préalable recevra son actualité.',
    function(){ applyCourantFicheSlots(c, slots, btn); }
  );
}

// Écriture effective : un seul appel RPC, donc une seule transaction côté base
// pour les rattachements et pour la cascade.
async function applyCourantFicheSlots(c, slots, btn){
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      // UN TABLEAU, ET PLUS QUATRE PARAMÈTRES : l'ordre du tableau devient
      // l'ordre des rangs, et sa longueur n'est plus plafonnée.
      return sb.rpc('tc_admin_set_courants', {
        p_cineaste_nom: c.nom,
        p_courant_ids: slots
      });
    }, { retries: 0 });
  } catch(err){ admErreur(null, err); if(btn) btn.disabled = false; return; }
  if(btn) btn.disabled = false;
  if(res.error){
    var brut = res.error.message || '';
    console.error('[admin] rattachements de courants : ' + brut, res.error);
    // Ce cas-la merite son message exact : il vous dit quoi faire.
    var msg = (/tc_admin_set_courants/.test(brut) || /schema cache/i.test(brut))
      ? 'La fonction SQL « tc_admin_set_courants » n\'accepte pas encore une liste de rattachements — exécutez d\'abord _sql/A-FAIRE-DANS-SUPABASE-16-rpc-rattachement-courants.sql dans l\'éditeur SQL Supabase.'
      : friendlyError(res.error);
    showAdminNotice(msg, false);
    return;
  }

  // Le catalogue gardé en mémoire suit la base : c'est lui que relisent
  // l'onglet « Statistiques », le décompte « Les plus utilisés » et le contrôle
  // d'usage du bouton « Supprimer ».
  c.courants = slots.slice();

  // Compte rendu de la cascade renvoyé par la fonction SQL, affiché tel quel :
  // une cascade silencieuse serait impossible à vérifier depuis le back-office.
  var rapport = res.data || {};
  var nb = function(v){ return typeof v === 'number' ? v : 0; };
  var detail = [];
  if(nb(rapport.propositions_maj) || nb(rapport.notifications_maj)){
    detail.push(nb(rapport.propositions_maj) + ' proposition(s) et ' + nb(rapport.notifications_maj) + ' notification(s) reportées');
  }
  if(nb(rapport.propositions_supprimees) || nb(rapport.notifications_supprimees)){
    detail.push(nb(rapport.propositions_supprimees) + ' proposition(s) et ' + nb(rapport.notifications_supprimees) + ' notification(s) supprimées');
  }
  // Rattachement ajouté ici sans proposition préalable : la fonction SQL crée
  // désormais l'entrée validée qui l'annonce dans les Actualités.
  if(nb(rapport.propositions_creees)){
    detail.push(nb(rapport.propositions_creees) + ' actualité(s) de rattachement créée(s)');
  }
  showAdminNotice('Rattachements de « ' + c.nom + ' » enregistrés'
    + (detail.length ? ' — ' + detail.join(', ') + '.' : '.'), true);
  renderCourantFicheResult(c.nom);
  refreshStatsIfActive();
}

// ═══════════════════════════════════════════════════════════════
// STATISTIQUES — cinéastes rattachés à chaque courant / catégorie
// ═══════════════════════════════════════════════════════════════

// Relance le recalcul seulement si l'onglet Statistiques est actuellement
// affiché ; appelé après toute action admin qui change un rattachement
// courant/catégorie (validation, retrait, édition ou suppression du
// catalogue), pour rester à jour sans attendre le prochain tick périodique.
function refreshStatsIfActive(){
  if(isStatsTabActive) renderStats();
  admPrevenirLeSite();
}

// ── PRÉVENIR LE SITE, OUVERT DANS UN AUTRE ONGLET ───────────
// Le site relit les cinéastes de lui-même (cf. tcRevisiterDonnees dans
// index.js), mais au retour sur l'onglet ou à la minute suivante. Quand on
// valide ici, l'onglet du site est souvent ouvert à côté, dans le même
// navigateur : un mot suffit alors à lui faire relire tout de suite, sans
// rechargement et sans requête supplémentaire pour les autres visiteurs.
// C'est un confort, jamais le mécanisme principal : un navigateur sans
// BroadcastChannel, ou un onglet fermé, retombe simplement sur la relecture
// périodique.
var _admCanalSite = null;
function admPrevenirLeSite(){
  try{
    if(!_admCanalSite) _admCanalSite = new window.BroadcastChannel('tc-donnees');
    _admCanalSite.postMessage('cineastes-modifies');
  }catch(e){}
}

// ═══════════════════════════════════════════════════════════════
// ACTIVITÉ DES CINÉPHILES (onglet « Activité »)
// ═══════════════════════════════════════════════════════════════
// Tout vient d'UNE fonction de la base — `tc_activite_cinephiles`, livrée avec
// le fichier SQL n° 7 : une ligne par cinéphile, tous les compteurs déjà
// faits. C'est voulu. Compter ici aurait voulu dire relire page par page les
// 12 000 tops et les 500 soumissions, puisque PostgREST plafonne chaque
// réponse à un millier de lignes — une douzaine de requêtes pour un tableau
// de vingt-quatre lignes.
//
// La base vérifie elle-même que l'appelant est administrateur, et refuse la
// requête sinon : l'affichage n'est pas la barrière, il ne l'est jamais.
//
// ── CE QUE L'ONGLET MONTRE, ET DANS QUEL ORDRE ───────────────────────────
//   1. un bandeau de présence : combien de cinéphiles sont venus récemment ;
//   2. QUI VIENT, ET QUAND : une frise de six mois par cinéphile, semaine par
//      semaine, triée par dernière visite ;
//   3. CE QU'ILS FONT : le classement en barres empilées — la LONGUEUR dit le
//      volume, les SEGMENTS disent de quoi cette activité est faite ;
//   4. le détail chiffre par chiffre, triable.
//
// ⚠ LE NOMBRE DE TOPS N'ENTRE PLUS DANS LE SCORE, ET C'EST VOLONTAIRE.
// Il le dominait entièrement : à dix points le top, un contributeur dont le
// millier de tops a été importé depuis Facebook arrivait deuxième du
// « classement d'activité » sans s'être jamais connecté une seule fois. Ce
// que cet onglet doit mesurer, c'est la présence et l'activité SUR LE SITE ;
// le volume de tops mesure un import, pas une vie. Les trois colonnes de
// tops restent au tableau de détail, à part et en retrait, pour mémoire.

// Le poids de chaque geste dans le score d'activité. Ils sont ici, en clair et
// à un seul endroit, parce qu'il n'existe pas de bonne réponse : ce sont des
// choix, et la page les annonce au lecteur plutôt que de classer les gens
// selon une formule cachée.
var ACT_POIDS = {
  nb_connexions:        1,
  prop_cineastes:       4,
  prop_courants:        2,
  commentaires:         3,
  jeu_parties_creees:  25,
  jeu_parties_jouees:   8,
  jeu_bonnes_reponses:  1
};

// Les compteurs de tops : lus et affichés, jamais comptés. Ils sont tenus
// à part de ACT_POIDS pour qu'aucune addition ne puisse les reprendre par
// inadvertance — c'est la liste elle-même qui fait la règle.
var ACT_TOPS_NON_COMPTES = ['tops_publies', 'tops_proposes', 'tops_thematiques'];

// ── LES TROIS FAMILLES DE GESTES ──────────────────────────────────────────
// Elles étaient quatre ; « Tops » est partie avec le score. Les trois qui
// restent sont celles qui se passent réellement sur le site.
//
// ⚠ L'ORDRE DE CETTE LISTE EST L'ORDRE DE LA PILE, ET IL N'EST PAS LIBRE.
// Dans une barre empilée, seuls les segments VOISINS se touchent : ce sont
// donc les paires voisines qui doivent rester distinguables. Le bleu reste
// glissé entre l'or et le sarcelle : chaque paire voisine passe alors les
// contrôles de daltonisme, dans les deux modes.
var ACT_FAMILLES = [
  { clef: 'jeu',   nom: 'Jeu du photogramme',
    compte: ['jeu_parties_creees', 'jeu_parties_jouees', 'jeu_bonnes_reponses'] },
  { clef: 'props', nom: 'Propositions',
    compte: ['prop_cineastes', 'prop_courants'] },
  { clef: 'ech',   nom: 'Échanges & présence',
    compte: ['commentaires', 'nb_connexions'] }
];

// ── LES ÉTATS DE PRÉSENCE ─────────────────────────────────────────────────
// Quatre groupes, lisibles d'un coup d'œil, plutôt qu'une date brute à
// comparer de tête ligne après ligne. Les seuils sont ceux qu'on emploie
// partout : la semaine, puis le mois.
var ACT_ETATS = [
  { clef: 'actif',   nom: 'Actif',       aide: 'Vu dans les 7 derniers jours.' },
  { clef: 'present', nom: 'Présent',     aide: 'Vu dans les 30 derniers jours.' },
  { clef: 'dormant', nom: 'Endormi',     aide: 'Plus d’un mois sans venir.' },
  { clef: 'jamais',  nom: 'Jamais venu', aide: 'Aucune visite enregistrée depuis l’inscription.' }
];

// ── LES COLONNES DU TABLEAU DE DÉTAIL ─────────────────────────────────────
// Elles suivent les familles ci-dessus, dans le même ordre : l'en-tête porte
// une bande de la couleur de la famille, et le lecteur retrouve dans le
// tableau ce qu'il vient de voir dans les barres. Les trois colonnes de tops
// ferment la marche, sous une bande qui dit en toutes lettres qu'elles ne
// sont pas comptées.
//   clef    la donnée rendue par la base, ou `score`, calculé ici
//   fam     la famille d'appartenance (pour la bande de couleur de l'en-tête)
//   texte   colonne de texte : alignée à gauche, triée alphabétiquement
//   date    colonne de date : affichée en français, triée chronologiquement
//   horsScore  colonne tenue à l'écart du score : affichée en retrait
//   aide    l'infobulle de l'en-tête, quand le titre court ne suffit pas
var ACT_COLONNES = [
  { clef: 'display_name', titre: 'Cinéphile', texte: true },
  { clef: 'score', titre: 'Activité', fort: true,
    aide: 'Somme pondérée des gestes faits sur le site, selon les poids annoncés sous le classement. Les tops n’y entrent pas.' },
  { clef: 'jours_de_visite', titre: 'Jours', fam: 'presence',
    aide: 'Nombre de journées différentes où le cinéphile est venu, depuis l’installation du journal des connexions.' },
  { clef: 'nb_connexions', titre: 'Visites', fam: 'presence',
    aide: 'Visites enregistrées depuis l’installation du journal des connexions (fichier SQL n° 7). Avant lui, rien n’était conservé.' },
  { clef: 'jeu_parties_creees', titre: 'Montées', fam: 'jeu',
    aide: 'Parties du Jeu du photogramme préparées et publiées.' },
  { clef: 'jeu_parties_jouees', titre: 'Jouées', fam: 'jeu',
    aide: 'Parties auxquelles le cinéphile a répondu au moins une fois.' },
  { clef: 'jeu_bonnes_reponses', titre: 'Trouvés', fam: 'jeu',
    aide: 'Photogrammes trouvés, toutes parties confondues.' },
  { clef: 'prop_cineastes', titre: 'Cinéastes', fam: 'props',
    aide: 'Propositions de fiches cinéaste.' },
  { clef: 'prop_courants', titre: 'Courants', fam: 'props',
    aide: 'Propositions de courants et de catégories.' },
  { clef: 'commentaires', titre: 'Comm.', fam: 'ech',
    aide: 'Commentaires écrits sous les tops.' },
  // Titres courts et dates à deux chiffres : à quatorze colonnes, « Membre
  // depuis » et « 02/06/2026 » poussaient les deux dernières hors de
  // l'écran. L'infobulle de l'en-tête dit ce que la colonne compte.
  { clef: 'inscrit_le', titre: 'Inscrit', date: true,
    aide: 'Date d’inscription du cinéphile.' },
  { clef: 'derniere_visite', titre: 'Vu le', date: true,
    aide: 'contributors.last_seen_at : la dernière visite connue, écrasée à chaque passage.' },
  { clef: 'tops_publies', titre: 'Publiés', fam: 'tops', horsScore: true,
    aide: 'Tops en ligne, un par cinéaste (table « tops »). NON COMPTÉ dans le score.' },
  { clef: 'tops_proposes', titre: 'Envoyés', fam: 'tops', horsScore: true,
    aide: 'Tops envoyés depuis l’espace contributeur, en attente ou validés. Une soumission modifiée est mise à jour sur place par le site : elle compte pour une, pas pour deux. NON COMPTÉ dans le score.' },
  { clef: 'tops_thematiques', titre: 'Thémat.', fam: 'tops', horsScore: true,
    aide: 'Tops thématiques proposés. NON COMPTÉ dans le score.' }
];

// L'état de l'onglet. Un objet, et non des variables nues : le linter du
// projet signale une variable réaffectée après une attente réseau, et il a
// raison de le faire — la propriété d'un objet dit la même chose sans
// ajouter un avertissement de plus.
// `semaines` tient le journal jour par jour, replié en semaines : il vient
// de la table « connexions », que seuls les administrateurs peuvent lire.
var ACT_ETAT = { ts: 0, enVol: false, lignes: null, semaines: null, tri: 'score', descendant: true };

var ACT_JOUR = 24 * 3600 * 1000;
var ACT_TRENTE_JOURS = 30 * ACT_JOUR;
var ACT_SEPT_JOURS = 7 * ACT_JOUR;
// Six mois de frise : c'est toute la durée de vie du journal des connexions,
// et vingt-six cases tiennent dans la largeur d'une ligne sans se réduire à
// des traits.
var ACT_NB_SEMAINES = 26;

// ── LES CINÉPHILES QUE CET ONGLET NE COMPTE PLUS ──────────────────────────
//
// Karine Cnudde est décédée. Son compte, ses 553 tops de cnudde.json, sa fiche
// de cinéphile et ses commentaires restent en place, intacts : le site garde
// ce qu'elle a écrit. Mais cet onglet-ci mesure QUI VIENT ET CE QU'IL FAIT —
// « vue cette semaine », « endormie », « jamais venue », une frise de six mois
// à remplir. Ces questions-là ne se posent plus. L'y laisser, c'est faire
// glisser son nom de semaine en semaine vers « endormi » puis vers rien.
//
// Le retrait se fait ICI, à l'entrée des données, et non à l'affichage : les
// quatre vues de l'onglet — bandeau, frise, classement, tableau — lisent toutes
// ACT_ETAT.lignes, donc une seule ligne de filtre les sert toutes, et le
// « sur N inscrits » du bandeau tombe juste du même coup.
//
// Le nom est comparé sans casse ni accents : display_name est saisi par la
// personne, et rien ne garantit la graphie.
var ACT_RETIRES = ['karine cnudde'];

function actRetire(nomAffiche){
  var n = normStr(String(nomAffiche || '')).trim();
  return ACT_RETIRES.indexOf(n) !== -1;
}

// Les compteurs bruts de la base, plus ce qui se calcule ici : le total de
// chaque famille, sa part pondérée dans le score, et le score lui-même.
function activiteNormaliser(brut){
  return (brut || []).filter(function(r){
    return !actRetire(r && r.display_name);
  }).map(function(r){
    var o = {
      contributor_id:  r.contributor_id,
      display_name:    r.display_name || '—',
      inscrit_le:      r.inscrit_le || null,
      derniere_visite: r.derniere_visite || null,
      jours_de_visite: Number(r.jours_de_visite) || 0,
      familles:        {}
    };
    Object.keys(ACT_POIDS).forEach(function(k){ o[k] = Number(r[k]) || 0; });
    // Les tops sont recopiés comme les autres compteurs, mais depuis leur
    // propre liste : ils s'affichent, ils ne s'additionnent pas.
    ACT_TOPS_NON_COMPTES.forEach(function(k){ o[k] = Number(r[k]) || 0; });
    o.score = 0;
    ACT_FAMILLES.forEach(function(f){
      // Deux grandeurs par famille, et elles ne servent pas à la même chose :
      // `gestes` est le nombre de gestes (ce que l'infobulle annonce), `poids`
      // leur contribution au score (ce que le segment mesure). Mélanger les
      // deux donnerait une barre dont la longueur ne serait plus le score.
      var gestes = 0, poids = 0;
      f.compte.forEach(function(k){
        gestes += o[k];
        poids  += o[k] * ACT_POIDS[k];
      });
      o.familles[f.clef] = { gestes: gestes, poids: poids };
      o.score += poids;
    });
    o.etat = actEtatDe(o);
    return o;
  });
}

// L'état de présence d'un cinéphile, d'après sa dernière visite connue.
function actEtatDe(r){
  if(!r.derniere_visite) return 'jamais';
  var ecart = Date.now() - Date.parse(r.derniere_visite);
  if(ecart <= ACT_SEPT_JOURS) return 'actif';
  if(ecart <= ACT_TRENTE_JOURS) return 'present';
  return 'dormant';
}

function actEtatDef(clef){
  for(var i = 0; i < ACT_ETATS.length; i++){
    if(ACT_ETATS[i].clef === clef) return ACT_ETATS[i];
  }
  return ACT_ETATS[ACT_ETATS.length - 1];
}

// « 02/06/26 » plutôt que « 02/06/2026 » : deux colonnes de dates sur
// quatorze, c'est là qu'on gagne la largeur qui manquait. Le back-office est
// en français et le restera (cf. README).
function actDateCourte(iso){
  return new Date(iso).toLocaleDateString('fr-FR',
    { day: '2-digit', month: '2-digit', year: '2-digit' });
}

// « il y a 3 jours », « hier », « aujourd'hui » : une date brute oblige le
// lecteur à compter de tête, alors que la question qu'il se pose est
// toujours « ça fait combien de temps ? ».
function actDepuis(iso){
  if(!iso) return 'jamais venu';
  var jours = Math.floor((Date.now() - Date.parse(iso)) / ACT_JOUR);
  if(jours <= 0) return 'aujourd’hui';
  if(jours === 1) return 'hier';
  if(jours < 31) return 'il y a ' + jours + ' jours';
  var mois = Math.round(jours / 30.44);
  if(mois < 12) return 'il y a ' + mois + ' mois';
  var ans = Math.floor(jours / 365.25);
  return 'il y a ' + ans + (ans > 1 ? ' ans' : ' an');
}

function actColonne(clef){
  for(var i = 0; i < ACT_COLONNES.length; i++){
    if(ACT_COLONNES[i].clef === clef) return ACT_COLONNES[i];
  }
  return ACT_COLONNES[1];   // à défaut, le score
}

// La valeur sur laquelle une colonne se trie. Une date absente vaut -1 et non
// zéro : « jamais venu » doit finir derrière « venu en 1970 », pas devant.
function actClefDeTri(r, col){
  if(col.date)  return r[col.clef] ? Date.parse(r[col.clef]) : -1;
  if(col.texte) return String(r[col.clef] || '');
  return Number(r[col.clef]) || 0;
}

function actTriees(clef, descendant){
  var col = actColonne(clef);
  return (ACT_ETAT.lignes || []).slice().sort(function(a, b){
    var x = actClefDeTri(a, col), y = actClefDeTri(b, col);
    var c = (typeof x === 'string') ? x.localeCompare(y, 'fr') : (x - y);
    if(c !== 0) return descendant ? -c : c;
    // À égalité, l'ordre alphabétique — toujours dans le même sens, pour que
    // deux affichages de suite ne se contredisent pas.
    return String(a.display_name).localeCompare(String(b.display_name), 'fr');
  });
}

// ── LE CHARGEMENT ─────────────────────────────────────────────────────────

function renderActivite(forcer){
  var hote = document.getElementById('activite-vue');
  if(!hote) return;
  // Les chiffres ne bougent pratiquement pas d'une minute à l'autre : on ne
  // redemande pas la base chaque fois qu'on revient sur l'onglet. Le tri, lui,
  // se refait sans rien redemander du tout.
  if(!forcer && ACT_ETAT.lignes && Date.now() - ACT_ETAT.ts < 120000){
    rendreActivite();
    return;
  }
  if(ACT_ETAT.enVol) return;
  ACT_ETAT.enVol = true;
  var errEl = document.getElementById('activite-error');
  if(errEl) errEl.style.display = 'none';
  if(!ACT_ETAT.lignes) hote.innerHTML = '<div class="empty-state">Chargement…</div>';

  // Deux lectures, en parallèle : les compteurs déjà faits par la base, et le
  // journal jour par jour qui alimente la frise de présence. La seconde peut
  // échouer sans emporter la première — l'onglet s'affiche alors sans frise.
  var compteurs = tcWithRetryTimeout(function(){ return sb.rpc('tc_activite_cinephiles'); });
  var journal = tcWithRetryTimeout(function(){
    return sb.from('connexions').select('contributor_id, jour, visites');
  }).catch(function(){ return null; });

  Promise.all([compteurs, journal]).then(function(res){
    ACT_ETAT.enVol = false;
    if(res[0] && res[0].error) throw tcSbError(res[0].error, 'tc_activite_cinephiles');
    ACT_ETAT.lignes = activiteNormaliser(res[0] && res[0].data);
    ACT_ETAT.semaines = actReplierSemaines(res[1] && !res[1].error ? res[1].data : null);
    ACT_ETAT.ts = Date.now();
    rendreActivite();
  }).catch(function(err){
    ACT_ETAT.enVol = false;
    // La fonction n'existe pas encore : le fichier SQL n° 7 n'a pas été
    // exécuté. On le dit en clair plutôt que de laisser s'afficher un message
    // de base de données que personne n'a à déchiffrer. Le reste du
    // back-office n'en souffre pas : cette lecture est isolée.
    var brut = (err && err.message) ? err.message : String(err);
    if(/tc_activite_cinephiles|PGRST202|schema cache|does not exist|n'existe pas/i.test(brut)){
      hote.innerHTML = '<div class="empty-state">Cet onglet attend le fichier SQL n°&nbsp;7. '
        + 'Collez-le dans Supabase → SQL Editor, puis rechargez cette page.</div>';
      return;
    }
    hote.innerHTML = '';
    admErreur(errEl, err, 'activité des cinéphiles');
  });
}

// ── LA FRISE : DU JOURNAL AUX SEMAINES ────────────────────────────────────
// La table « connexions » tient une ligne par cinéphile ET PAR JOUR. Vingt-six
// cases par ligne, c'est une semaine par case : on replie donc le journal en
// semaines, de la plus ancienne à la plus récente, la dernière étant celle
// d'aujourd'hui.
//
// Le repère est le LUNDI : sans lui, la dernière case couvrirait un nombre de
// jours variable selon l'heure d'ouverture de la page, et deux consultations
// du même onglet ne donneraient pas la même frise.
function actLundiDeLaSemaine(d){
  var j = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // getDay() : 0 = dimanche. On ramène tout au lundi précédent.
  var decalage = (j.getDay() + 6) % 7;
  j.setDate(j.getDate() - decalage);
  return j;
}

function actReplierSemaines(rows){
  if(!rows || !rows.length) return null;
  var lundiCourant = actLundiDeLaSemaine(new Date());
  var premierLundi = new Date(lundiCourant.getTime());
  premierLundi.setDate(premierLundi.getDate() - 7 * (ACT_NB_SEMAINES - 1));
  var debut = premierLundi.getTime();

  var parCinephile = {};
  rows.forEach(function(r){
    if(!r || !r.contributor_id || !r.jour) return;
    // « 2026-06-02 » est lu comme une date locale, et non UTC : en UTC, un
    // fuseau à l'est ferait basculer la journée dans la semaine précédente.
    var bouts = String(r.jour).slice(0, 10).split('-');
    var jour = new Date(Number(bouts[0]), Number(bouts[1]) - 1, Number(bouts[2]));
    var index = Math.floor((actLundiDeLaSemaine(jour).getTime() - debut) / (7 * ACT_JOUR));
    if(index < 0 || index >= ACT_NB_SEMAINES) return;   // hors de la fenêtre affichée
    var serie = parCinephile[r.contributor_id];
    if(!serie){
      serie = parCinephile[r.contributor_id] = new Array(ACT_NB_SEMAINES);
      for(var i = 0; i < ACT_NB_SEMAINES; i++) serie[i] = 0;
    }
    serie[index] += Number(r.visites) || 0;
  });
  return { debut: debut, par: parCinephile };
}

// Quatre paliers, et pas un de plus : au-delà, l'œil ne sépare plus les
// nuances, et le chiffre exact est de toute façon dans l'infobulle.
function actPalier(visites){
  if(!visites) return 0;
  if(visites <= 2) return 1;
  if(visites <= 5) return 2;
  return 3;
}

// Le libellé d'une case : « semaine du 6 octobre — 4 visites ».
function actLibelleSemaine(debut, index, visites){
  var d = new Date(debut + index * 7 * ACT_JOUR);
  var quand = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  if(!visites) return 'Semaine du ' + quand + ' — aucune visite';
  return 'Semaine du ' + quand + ' — ' + visites + (visites > 1 ? ' visites' : ' visite');
}

// ── LE RENDU ──────────────────────────────────────────────────────────────

function rendreActivite(){
  var hote = document.getElementById('activite-vue');
  if(!hote) return;
  hote.innerHTML = '';
  if(!(ACT_ETAT.lignes || []).length){
    hote.innerHTML = '<div class="empty-state">Aucun cinéphile inscrit.</div>';
    return;
  }
  hote.appendChild(actBandeau());
  hote.appendChild(actPresence());
  hote.appendChild(actClassement());
  hote.appendChild(actTableau());
}

function actEl(balise, classe, texte){
  var e = document.createElement(balise);
  if(classe) e.className = classe;
  // textContent, jamais innerHTML : un nom d'affichage est saisi par le
  // cinéphile lui-même.
  if(texte !== undefined && texte !== null) e.textContent = texte;
  return e;
}

// ── 1. LE BANDEAU DE PRÉSENCE ─────────────────────────────────────────────
// Le chiffre de tête n'est plus « le plus actif » : un palmarès individuel ne
// disait rien de la santé du site, et celui qu'il désignait devait sa place à
// un import de tops. La question qu'on se pose en ouvrant l'onglet, c'est
// « est-ce que les gens viennent ? ».
function actBandeau(){
  var lignes = ACT_ETAT.lignes;
  var compterEtat = function(clef){
    return lignes.filter(function(r){ return r.etat === clef; }).length;
  };
  var somme = function(clef){
    return lignes.reduce(function(s, r){ return s + (r[clef] || 0); }, 0);
  };
  var vus30 = compterEtat('actif') + compterEtat('present');

  var carte = actEl('div', 'act-bandeau');

  var gauche = actEl('div', 'act-tete');
  gauche.appendChild(actEl('span', 'act-tete-sur', 'Venus ces 30 jours'));
  var chiffre = actEl('span', 'act-tete-valeur', statsFmtNb(vus30));
  chiffre.appendChild(actEl('span', 'act-tete-unite',
    'sur ' + statsFmtNb(lignes.length) + ' inscrits'));
  gauche.appendChild(chiffre);
  gauche.appendChild(actEl('span', 'act-tete-sous',
    lignes.length ? statsFmtPct(vus30 / lignes.length) + ' des cinéphiles inscrits' : '—'));
  carte.appendChild(gauche);

  var kpis = actEl('div', 'act-kpis');
  // Quatre compteurs de cadrage, pas cinq : au-delà, la grille du bandeau
  // repasse à la ligne et le cinquième chiffre se retrouve seul, énorme et
  // centré, à faire croire qu'il est le plus important.
  [ { v: compterEtat('actif'),   l: 'Vus cette semaine' },
    { v: compterEtat('dormant'), l: 'Endormis' },
    { v: compterEtat('jamais'),  l: 'Jamais venus' },
    { v: somme('nb_connexions'), l: 'Visites enregistrées' }
  ].forEach(function(k){
    var c = actEl('div', 'act-kpi');
    c.appendChild(actEl('span', 'act-kpi-valeur', statsFmtNb(k.v)));
    c.appendChild(actEl('span', 'act-kpi-label', k.l));
    kpis.appendChild(c);
  });
  carte.appendChild(kpis);
  return carte;
}

// ── 2. QUI VIENT, ET QUAND ────────────────────────────────────────────────
// Une ligne par cinéphile, rangée de la visite la plus récente à la plus
// ancienne, avec six mois de présence semaine par semaine. C'est la vue que
// l'onglet n'avait pas : elle répond d'un coup d'œil à « qui est encore là ».
function actPresence(){
  var bloc = actEl('div', 'act-bloc');
  var tete = actEl('div', 'act-bloc-tete');
  tete.appendChild(actEl('h3', 'act-bloc-titre', 'Qui vient, et quand'));
  tete.appendChild(actEl('span', 'act-bloc-aide',
    'Une case par semaine, sur les six derniers mois ; la plus à droite est la semaine en cours.'));

  // L'échelle de la frise, toujours affichée : une couleur seule ne dit rien
  // si l'on n'annonce pas ce qu'elle mesure.
  var echelle = actEl('div', 'act-echelle');
  echelle.appendChild(actEl('span', 'act-echelle-bout', 'aucune visite'));
  [0, 1, 2, 3].forEach(function(n){
    var c = actEl('span', 'act-case act-case-' + n);
    c.setAttribute('aria-hidden', 'true');
    echelle.appendChild(c);
  });
  echelle.appendChild(actEl('span', 'act-echelle-bout', '6 et plus'));
  tete.appendChild(echelle);
  bloc.appendChild(tete);

  // Tri par récence : la date de dernière visite, les jamais venus en dernier.
  var lignes = (ACT_ETAT.lignes || []).slice().sort(function(a, b){
    var x = a.derniere_visite ? Date.parse(a.derniere_visite) : -1;
    var y = b.derniere_visite ? Date.parse(b.derniere_visite) : -1;
    if(x !== y) return y - x;
    return String(a.display_name).localeCompare(String(b.display_name), 'fr');
  });

  // L'en-tête des colonnes, dans le cadre de la carte et aligné sur les
  // lignes : cinq chiffres côte à côte sans libellé ne se devinent pas.
  var enTete = actEl('div', 'act-presence-ligne act-presence-tete');
  [['Cinéphile', ''], ['Les six derniers mois', ''],
   ['Jours', 'Journées différentes où ce cinéphile est venu.'],
   ['Visites', 'Visites enregistrées.'],
   ['Dernière visite', '']].forEach(function(col){
    var cell = actEl('span', null, col[0]);
    if(col[1]) cell.title = col[1];
    enTete.appendChild(cell);
  });

  var liste = actEl('div', 'act-presences');
  liste.appendChild(enTete);
  lignes.forEach(function(r){ liste.appendChild(actLignePresence(r)); });
  bloc.appendChild(liste);

  if(!ACT_ETAT.semaines){
    bloc.appendChild(actEl('p', 'act-note',
      'La frise reste vide : le journal des connexions (table « connexions ») n’a pas pu '
      + 'être lu. Les colonnes « Jours » et « Visites » du tableau de détail, elles, '
      + 'viennent de la fonction de la base et restent justes.'));
  }
  return bloc;
}

function actLignePresence(r){
  var ligne = actEl('div', 'act-presence-ligne');
  var etat = actEtatDef(r.etat);

  var nom = actEl('div', 'act-presence-nom');
  nom.appendChild(actEl('span', 'act-nom', r.display_name));
  var badge = actEl('span', 'act-badge act-badge-' + etat.clef, etat.nom);
  badge.title = etat.aide;
  nom.appendChild(badge);
  ligne.appendChild(nom);

  var serie = (ACT_ETAT.semaines && ACT_ETAT.semaines.par[r.contributor_id]) || null;
  var frise = actEl('div', 'act-frise');
  frise.setAttribute('role', 'img');
  frise.setAttribute('aria-label', r.display_name + ' : ' + r.jours_de_visite
    + (r.jours_de_visite > 1 ? ' jours de visite, ' : ' jour de visite, ')
    + statsFmtNb(r.nb_connexions) + (r.nb_connexions > 1 ? ' visites. ' : ' visite. ')
    + 'Dernière visite ' + actDepuis(r.derniere_visite) + '.');
  for(var i = 0; i < ACT_NB_SEMAINES; i++){
    var n = serie ? serie[i] : 0;
    var c = actEl('span', 'act-case act-case-' + actPalier(n));
    if(ACT_ETAT.semaines) c.title = actLibelleSemaine(ACT_ETAT.semaines.debut, i, n);
    frise.appendChild(c);
  }
  ligne.appendChild(frise);

  var jours = actEl('span', 'act-presence-jours', r.jours_de_visite ? statsFmtNb(r.jours_de_visite) : '·');
  if(!r.jours_de_visite) jours.classList.add('act-zero');
  ligne.appendChild(jours);

  var visites = actEl('span', 'act-presence-visites', r.nb_connexions ? statsFmtNb(r.nb_connexions) : '·');
  if(!r.nb_connexions) visites.classList.add('act-zero');
  ligne.appendChild(visites);

  ligne.appendChild(actEl('span', 'act-presence-depuis', actDepuis(r.derniere_visite)));
  return ligne;
}

// ── 3. LE CLASSEMENT EN BARRES EMPILÉES ───────────────────────────────────
function actClassement(){
  var bloc = actEl('div', 'act-bloc');
  var tete = actEl('div', 'act-bloc-tete');
  tete.appendChild(actEl('h3', 'act-bloc-titre', 'Ce qu’ils font sur le site'));

  // La légende est TOUJOURS là. C'est le canal d'identité fiable : jamais la
  // couleur seule, qui laisserait de côté un lecteur daltonien sur douze.
  var legende = actEl('div', 'act-legende');
  legende.setAttribute('role', 'list');
  ACT_FAMILLES.forEach(function(f){
    var item = actEl('span', 'act-legende-item');
    item.setAttribute('role', 'listitem');
    var puce = actEl('span', 'act-cle act-cle-' + f.clef);
    puce.setAttribute('aria-hidden', 'true');
    item.appendChild(puce);
    item.appendChild(actEl('span', null, f.nom));
    legende.appendChild(item);
  });
  tete.appendChild(legende);
  bloc.appendChild(tete);

  var lignes = actTriees('score', true);
  var echelle = actEchelle(lignes);

  var liste = actEl('div', 'act-barres');
  lignes.forEach(function(r, i){
    liste.appendChild(actBarre(r, i + 1, echelle));
  });
  bloc.appendChild(liste);

  var note = actEl('p', 'act-note');
  note.appendChild(document.createTextNode(
    'La longueur dit le volume d’activité, les segments disent de quoi elle est faite. '
    + 'Le score pèse chaque geste selon ce qu’il demande d’engagement : '));
  // Les poids affichés sont LUS dans ACT_POIDS, jamais recopiés à la main :
  // une modification du barème ne peut donc pas laisser derrière elle une
  // légende qui raconte autre chose.
  note.appendChild(actEl('strong', null,
    'une partie montée ' + ACT_POIDS.jeu_parties_creees
    + ', une partie jouée ' + ACT_POIDS.jeu_parties_jouees
    + ', une proposition de cinéaste ' + ACT_POIDS.prop_cineastes
    + ', un commentaire ' + ACT_POIDS.commentaires
    + ', une proposition de courant ' + ACT_POIDS.prop_courants
    + ', un photogramme trouvé ' + ACT_POIDS.jeu_bonnes_reponses
    + ', une connexion ' + ACT_POIDS.nb_connexions + '.'));
  note.appendChild(document.createTextNode(
    ' Le nombre de tops n’entre PAS dans ce score : il mesurerait un import, pas une '
    + 'activité sur le site — les trois colonnes de tops du tableau ci-dessous sont là '
    + 'pour mémoire, à part et en retrait. Ces poids sont des choix, pas une vérité : '
    + 'ils se changent en un seul endroit (ACT_POIDS, dans admin.js).'));
  // La note ne parle de la cassure que lorsqu'il y en a une : une échelle
  // qu'on explique alors qu'elle est normale ne fait qu'inquiéter.
  if(echelle.cassee){
    note.appendChild(document.createTextNode(' '));
    note.appendChild(actEl('strong', null,
      'Le graphique est calé sur le deuxième score (' + statsFmtNb(echelle.haut) + ' points)'));
    note.appendChild(document.createTextNode(
      ' : le premier le dépasse de trop loin pour que les autres restent comparables sur '
      + 'la même échelle. Sa barre est donc coupée et porte la marque ⟩ ; son chiffre '
      + 'exact reste écrit au bout de sa ligne.'));
  }
  bloc.appendChild(note);
  return bloc;
}

// ── LE HAUT DE L'ÉCHELLE, ET POURQUOI CE N'EST PAS TOUJOURS LE MAXIMUM ───
// Caler le graphique sur le plus grand score marche tant qu'il n'y a pas
// d'écart démesuré. Ici il y en a un : l'administrateur du site, qui a saisi
// à lui seul le catalogue des courants, totalise une trentaine de fois le
// score du deuxième. Sur une échelle calée sur lui, les vingt-trois autres
// barres deviennent un trait de deux pixels — exactement le défaut que les
// tops produisaient avant d'être sortis du score.
//
// On cale donc l'échelle sur le DEUXIÈME score dès que le premier en vaut
// plus du triple. La barre du premier est alors coupée net et porte une
// marque de cassure : le lecteur voit qu'elle sort du cadre, le chiffre
// exact reste écrit au bout de sa ligne, et les vingt-trois autres
// redeviennent comparables entre elles.
function actEchelle(lignes){
  var scores = lignes.map(function(r){ return r.score; }).sort(function(a, b){ return b - a; });
  var premier = scores[0] || 0;
  var second = scores[1] || 0;
  if(second > 0 && premier > 3 * second) return { haut: second, cassee: true };
  return { haut: premier || 1, cassee: false };
}

function actBarre(r, rang, echelle){
  var ligne = actEl('div', 'act-barre-ligne');

  ligne.appendChild(actEl('span', 'act-rang', rang));
  ligne.appendChild(actEl('span', 'act-nom', r.display_name));

  var piste = actEl('div', 'act-piste');
  // La barre entière est le point d'arrêt clavier, et non chacun de ses
  // trois segments : avec vingt-quatre cinéphiles, segmenter la tabulation
  // ferait soixante-douze arrêts pour lire un classement. Au survol
  // comme au clavier, l'infobulle donne les trois familles d'un coup.
  piste.tabIndex = 0;
  piste.setAttribute('role', 'img');
  piste.setAttribute('aria-label', actResume(r));

  var barre = actEl('div', 'act-barre');
  // La barre se rapporte au haut de l'échelle, qui n'est pas forcément le
  // plus grand score : voir actEchelle. Au-delà, elle est coupée et porte la
  // marque de cassure ; le chiffre exact reste au bout de la ligne.
  var part = echelle.haut > 0 ? (r.score / echelle.haut) * 100 : 0;
  barre.style.width = (r.score > 0 ? Math.min(100, Math.max(1.2, part)) : 0) + '%';
  if(r.score > echelle.haut){
    barre.classList.add('est-cassee');
    piste.classList.add('est-cassee');
    piste.title = r.display_name + ' sort de l’échelle : ' + statsFmtNb(r.score)
      + ' points, soit ' + Math.round(r.score / echelle.haut) + ' fois le haut du graphique.';
  }

  ACT_FAMILLES.forEach(function(f){
    var part = r.familles[f.clef];
    if(!part || part.poids <= 0) return;
    var seg = actEl('span', 'act-seg act-seg-' + f.clef);
    seg.style.flexGrow = String(part.poids);
    seg.setAttribute('aria-hidden', 'true');
    barre.appendChild(seg);
  });
  piste.appendChild(barre);
  ligne.appendChild(piste);

  var val = actEl('span', 'act-valeur', r.score > 0 ? statsFmtNb(r.score) : '·');
  if(!r.score) val.classList.add('act-zero');
  ligne.appendChild(val);

  // L'infobulle : au survol ET au focus clavier, les mêmes détails.
  var montrer = function(ev){ actBulleMontrer(r, piste, ev); };
  piste.addEventListener('pointerenter', montrer);
  piste.addEventListener('pointermove', montrer);
  piste.addEventListener('focus', montrer);
  piste.addEventListener('pointerleave', actBulleCacher);
  piste.addEventListener('blur', actBulleCacher);
  return ligne;
}

// Le résumé lu par un lecteur d'écran, et le repli si l'infobulle ne s'ouvre
// pas : rien de ce qu'elle montre n'est accessible QUE par elle.
function actResume(r){
  var bouts = [r.display_name + ' : ' + r.score + ' points'];
  ACT_FAMILLES.forEach(function(f){
    var p = r.familles[f.clef];
    if(p && p.gestes > 0) bouts.push(f.nom + ' ' + p.gestes);
  });
  return bouts.join(', ') + '.';
}

// ── L'INFOBULLE ───────────────────────────────────────────────────────────
// Posée sur <body> et non dans la carte : à l'intérieur, le défilement de la
// liste la couperait. Une seule existe, réutilisée par toutes les lignes.
function actBulle(){
  var el = document.getElementById('act-bulle');
  if(el) return el;
  el = actEl('div', 'act-bulle');
  el.id = 'act-bulle';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  return el;
}

function actBulleMontrer(r, piste, ev){
  var b = actBulle();
  b.innerHTML = '';
  b.appendChild(actEl('div', 'act-bulle-nom', r.display_name));
  ACT_FAMILLES.forEach(function(f){
    var p = r.familles[f.clef] || { gestes: 0, poids: 0 };
    var l = actEl('div', 'act-bulle-ligne' + (p.gestes ? '' : ' act-bulle-vide'));
    var cle = actEl('span', 'act-cle act-cle-' + f.clef);
    cle.setAttribute('aria-hidden', 'true');
    l.appendChild(cle);
    l.appendChild(actEl('span', 'act-bulle-fam', f.nom));
    // La valeur est l'élément fort : le lecteur a déjà la famille sous les
    // yeux, c'est le chiffre qu'il vient chercher.
    l.appendChild(actEl('span', 'act-bulle-val', statsFmtNb(p.gestes)));
    b.appendChild(l);
  });
  var total = actEl('div', 'act-bulle-total');
  total.appendChild(actEl('span', 'act-bulle-fam', 'Score'));
  total.appendChild(actEl('span', 'act-bulle-val', statsFmtNb(r.score)));
  b.appendChild(total);

  b.classList.add('est-visible');
  // On place la bulle après l'avoir remplie : sa taille dépend de son contenu.
  var r2 = b.getBoundingClientRect();
  var cible = (ev && ev.clientX !== undefined && ev.type !== 'focus')
    ? { x: ev.clientX + 14, y: ev.clientY + 14 }
    : (function(){
        var pr = piste.getBoundingClientRect();
        return { x: pr.left + 20, y: pr.bottom + 8 };
      })();
  // Jamais hors de l'écran : on rabat du côté où il reste de la place.
  var maxX = (window.innerWidth || 1024) - r2.width - 8;
  var maxY = (window.innerHeight || 768) - r2.height - 8;
  b.style.left = Math.max(8, Math.min(cible.x, maxX)) + 'px';
  b.style.top  = Math.max(8, Math.min(cible.y, maxY)) + 'px';
}

function actBulleCacher(){
  var el = document.getElementById('act-bulle');
  if(el) el.classList.remove('est-visible');
}

// ── 4. LE DÉTAIL, CHIFFRE PAR CHIFFRE ─────────────────────────────────────
// Quinze colonnes qui portent toutes du sens : au-delà de sept classes, c'est
// un tableau qu'il faut, pas des couleurs en plus. Il sert aussi de repli
// accessible au classement : aucune valeur n'est visible au seul survol.
// Remplace le tableau sur place, puis rend le focus à l'en-tête sur lequel
// on vient de cliquer : sans cela, trier au clavier renvoie le focus au
// début de la page à chaque clic, et la colonne suivante est hors d'atteinte.
function actRemplacerTableau(clefFocus){
  var vieux = document.getElementById('act-detail');
  if(!vieux || !vieux.parentNode){ rendreActivite(); return; }
  var neuf = actTableau();
  vieux.parentNode.replaceChild(neuf, vieux);
  var cible = neuf.querySelector('[data-col="' + clefFocus + '"]');
  if(cible) cible.focus();
}

// Le titre de la bande qui coiffe un groupe de colonnes. « Présence » et
// « Tops » ne sont pas des familles de gestes : la première n'a pas de
// segment dans les barres, la seconde n'entre dans aucun score.
function actBandeTitre(fam){
  if(fam === 'presence') return 'Présence';
  if(fam === 'tops') return 'Tops — non comptés dans le score';
  var f = ACT_FAMILLES.filter(function(x){ return x.clef === fam; })[0];
  return f ? f.nom : '';
}

function actTableau(){
  var bloc = actEl('div', 'act-bloc');
  bloc.id = 'act-detail';
  var tete = actEl('div', 'act-bloc-tete');
  tete.appendChild(actEl('h3', 'act-bloc-titre', 'Le détail, chiffre par chiffre'));
  tete.appendChild(actEl('span', 'act-bloc-aide',
    'Cliquez sur un en-tête pour trier. Survolez un en-tête pour savoir ce qu’il compte.'));
  bloc.appendChild(tete);

  var enveloppe = actEl('div', 'act-defilement');
  var table = actEl('table', 'act-table');

  // Deux lignes d'en-tête : la première regroupe les colonnes par famille et
  // porte sa couleur, la seconde nomme et trie. C'est elle qui relie le
  // tableau aux barres du dessus.
  var thead = actEl('thead');
  var bande = actEl('tr', 'act-bande');
  var i = 0;
  while(i < ACT_COLONNES.length){
    var fam = ACT_COLONNES[i].fam || null;
    var largeur = 1;
    while(i + largeur < ACT_COLONNES.length && (ACT_COLONNES[i + largeur].fam || null) === fam) largeur++;
    var th = actEl('th', 'act-bande-cell' + (fam ? ' act-bande-' + fam : ''));
    th.colSpan = largeur;
    th.setAttribute('scope', 'colgroup');
    if(fam) th.textContent = actBandeTitre(fam);
    bande.appendChild(th);
    i += largeur;
  }
  thead.appendChild(bande);

  var trh = actEl('tr');
  ACT_COLONNES.forEach(function(c){
    var th = actEl('th', (c.texte ? 'act-gauche' : '')
      + (c.horsScore ? ' act-hors-score' : '')
      + (c.clef === ACT_TOPS_NON_COMPTES[0] ? ' act-hors-score-debut' : ''));
    th.setAttribute('scope', 'col');
    var actif = c.clef === ACT_ETAT.tri;
    if(actif) th.setAttribute('aria-sort', ACT_ETAT.descendant ? 'descending' : 'ascending');
    var b = actEl('button', 'act-tri' + (actif ? ' act-tri-actif' : ''));
    b.type = 'button';
    b.appendChild(actEl('span', null, c.titre));
    var fleche = actEl('span', 'act-fleche', actif ? (ACT_ETAT.descendant ? '↓' : '↑') : '');
    fleche.setAttribute('aria-hidden', 'true');
    b.appendChild(fleche);
    b.setAttribute('data-col', c.clef);
    b.title = (c.aide ? c.aide + ' — ' : '') + 'Trier par « ' + c.titre + ' »';
    b.setAttribute('aria-label', 'Trier par ' + c.titre);
    b.addEventListener('click', function(){
      if(ACT_ETAT.tri === c.clef){
        ACT_ETAT.descendant = !ACT_ETAT.descendant;
      } else {
        ACT_ETAT.tri = c.clef;
        // Un nom se lit de A à Z, un compteur et une date du plus grand au
        // plus petit : c'est ce qu'on cherche dans chaque cas.
        ACT_ETAT.descendant = !c.texte;
      }
      // On ne refait QUE le tableau. Tout redessiner rejouerait l'animation
      // des barres à chaque clic, et le classement, lui, reste toujours
      // ordonné par score : ce n'est pas lui qu'on trie.
      actRemplacerTableau(c.clef);
    });
    th.appendChild(b);
    trh.appendChild(th);
  });
  thead.appendChild(trh);
  table.appendChild(thead);

  var tbody = actEl('tbody');
  actTriees(ACT_ETAT.tri, ACT_ETAT.descendant).forEach(function(r){
    var tr = actEl('tr');
    ACT_COLONNES.forEach(function(c){
      var td = actEl('td');
      if(c.texte){
        td.classList.add('act-gauche');
        td.textContent = r[c.clef];
      } else if(c.date){
        td.textContent = r[c.clef] ? actDateCourte(r[c.clef]) : '—';
      } else {
        var n = Number(r[c.clef]) || 0;
        td.textContent = n ? statsFmtNb(n) : '·';
        // Un zéro s'écrit « · » et s'efface : ce qui doit sauter aux yeux,
        // c'est ce que les gens ONT fait.
        if(!n) td.classList.add('act-zero');
      }
      if(c.fort) td.classList.add('act-score');
      if(c.horsScore) td.classList.add('act-hors-score');
      // Le filet tireté qui sépare ce qui compte de ce qui ne compte pas
      // tombe sur la première colonne de tops, en-tête comme cellules.
      if(c.clef === ACT_TOPS_NON_COMPTES[0]) td.classList.add('act-hors-score-debut');
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  enveloppe.appendChild(table);
  bloc.appendChild(enveloppe);
  return bloc;
}

// `reinitialiser` : vrai seulement quand on OUVRE l'onglet. L'onglet se
// redessine aussi tout seul toutes les vingt secondes, et après chaque action
// admin qui change un rattachement — ces rendus-là conservent le filtre, le
// tri et les paliers dépliés (cf. renderStatsChart).
// Repère des données affichées par l'onglet Statistiques : son rafraîchissement
// automatique (20 s) ne retélécharge rien tant que rien n'a changé.
var _statsRepere = null;

async function renderStats(reinitialiser){
  var errEl = document.getElementById('stats-error');
  var chartEl = document.getElementById('stats-chart');
  if(!chartEl) return;
  if(errEl) errEl.style.display = 'none';

  var reperes = await tcLireReperes(sb);
  var repere = reperes ? reperes.cineastes + '|' + reperes.courants : null;
  if(!reinitialiser && repere && repere === _statsRepere) return;

  var cineastesRes, courantsRows;
  try {
    cineastesRes = await tcWithRetryTimeout(function(){ return loadAllCineastesAdmin(0, 1000); });
    courantsRows = await tcWithRetryTimeout(function(){ return tcLoadCourants(sb); });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    return;
  }

  var cineastes = cineastesRes || [];
  var rows = courantsRows || [];

  // Type de chaque entrée du catalogue : courants et catégories sont classés
  // dans le même graphique, le type ne sert plus qu'à la couleur de la barre
  // et au décompte ventilé du bandeau de synthèse.
  var typeById = {};
  // On indexe la FAMILLE, pas la clé : c'est elle qui ventile le bandeau de
  // synthèse et colore les barres. `typeCleById` garde la clé exacte, pour
  // pouvoir nommer « École » plutôt que « Courant » sur chaque ligne.
  var typeCleById = {};
  rows.forEach(function(row){
    typeById[row.id] = tcCourantTypeFamille(row.type);
    typeCleById[row.id] = row.type || 'courant';
  });

  // Une fiche pouvant porter autant d'entrées que la base en compte, on
  // distingue les cinéastes DISTINCTS rattachés (total mis en avant, plus sa
  // ventilation par famille) du nombre d'affectations, c'est-à-dire de
  // rattachements effectivement posés.
  var countById = {};
  var totals = { fiches: 0, fichesCourant: 0, fichesCategorie: 0, affectations: 0 };
  cineastes.forEach(function(c){
    var vu = { courant: false, categorie: false };
    tcCourantIds(c).forEach(function(id){
      if(!id) return;
      countById[id] = (countById[id] || 0) + 1;
      var type = typeById[id];
      if(!type) return; // affectation orpheline : entrée retirée du catalogue
      totals.affectations++;
      vu[type] = true;
    });
    if(vu.courant) totals.fichesCourant++;
    if(vu.categorie) totals.fichesCategorie++;
    if(vu.courant || vu.categorie) totals.fiches++;
  });

  var items = rows.map(function(row){
    return {
      nom: row.nom_fr,
      pays: row.pays,
      debut: row.annee_debut,
      fin: row.annee_fin,
      estCategorie: typeById[row.id] === 'categorie',
      typeLabel: tcCourantTypeLabel(typeCleById[row.id]),
      count: countById[row.id] || 0
    };
  });

  renderStatsChart(chartEl, items, totals, cineastes.length, reinitialiser === true);
  _statsRepere = repere;
}

// ── LA LECTURE PAR PALIERS ────────────────────────────────────────────────
// Le catalogue compte cent trente-neuf entrées, dont la mieux représentée
// porte plus de deux cents fiches quand la médiane en porte sept. Toute
// présentation à ÉCHELLE UNIQUE y est donc illisible par construction : la
// première barre fixe l'échelle, les cent vingt suivantes se réduisent à un
// trait de deux pixels, et les entrées jamais rattachées se perdent au
// milieu. C'était le défaut de la version précédente — un classement en
// douze barres, puis un tableau de cent trente-neuf lignes : deux échelles
// différentes pour le même chiffre, et rien qui se compare vraiment.
//
// L'onglet se lit désormais en PALIERS D'ORDRE DE GRANDEUR, chacun avec SA
// PROPRE ÉCHELLE :
//
//   1. LE BANDEAU DE SYNTHÈSE, inchangé — les totaux, d'un coup d'œil ;
//   2. « PILIERS DE L'INDEX » (50 fiches et plus) et « BIEN REPRÉSENTÉS »
//      (15 à 49) : en barres. Le nom tient sur sa ligne et l'effectif lui
//      fait face ; la barre occupe toute la largeur en dessous, au lieu
//      d'être coincée dans une colonne. La barre d'un palier se rapporte au
//      maximum DE CE PALIER : on compare enfin des entrées comparables ;
//   3. « PRÉSENTS » (1 à 14) : une grille compacte, nom et effectif. À ce
//      niveau une barre n'apprend plus rien, elle encombre ;
//   4. « JAMAIS RATTACHÉS » (aucune fiche) : replié, en pastilles. C'est une
//      liste de travail — ce qui reste à affecter — et non du bruit à
//      traverser au milieu des autres.
//
// La recherche et les filtres famille / type s'appliquent à tous les paliers
// à la fois ; le tri bascule entre effectif et ordre alphabétique. Un palier
// vide ne s'affiche pas.

// Les quatre paliers, du plus fourni au plus vide. `max: Infinity` pour le
// premier, `min: 0, max: 0` pour le dernier.
var STATS_PALIERS = [
  { cle: 'piliers',  min: 50, max: Infinity, titre: 'Piliers de l’index',
    aide: '50 fiches et plus', barres: true },
  { cle: 'solides',  min: 15, max: 49,       titre: 'Bien représentés',
    aide: 'de 15 à 49 fiches', barres: true },
  { cle: 'presents', min: 1,  max: 14,       titre: 'Présents',
    aide: 'de 1 à 14 fiches',  barres: false },
  { cle: 'absents',  min: 0,  max: 0,        titre: 'Jamais rattachés',
    aide: 'aucune fiche cinéaste', barres: false, replie: true }
];

// Tout ce dont les paliers ont besoin pour se redessiner sans relire la
// base : les lignes, le total de fiches, l'état des filtres, celui du tri et
// celui des paliers dépliés. Un objet, et non des variables nues, pour la
// même raison que ACT_ETAT.
var STATS_ETAT = {
  items: [], totalFiches: 0,
  q: '', famille: '', type: '',
  tri: 'count',
  // Paliers dépliés. Mémorisés, pour qu'un filtre saisi ne referme pas le
  // palier que l'on venait d'ouvrir.
  ouverts: {},
  // Faux tant que l'onglet n'a jamais été dessiné.
  initialise: false
};

// Rendu de l'onglet : le bandeau de synthèse, la barre de filtres, puis les
// paliers.
//
// `reinitialiser` ne vaut vrai qu'à l'OUVERTURE de l'onglet. C'est important :
// l'onglet se redessine tout seul toutes les vingt secondes, et autrefois
// chacun de ces rendus remettait les filtres à zéro sous les doigts de qui
// lisait. Avec les paliers, ç'aurait été pire encore — la liste des entrées
// jamais rattachées, qu'on ouvre justement pour y travailler, se serait
// refermée seule toutes les vingt secondes. Le filtre, le tri et les paliers
// dépliés survivent donc à un rafraîchissement, et le curseur revient dans la
// barre de recherche si c'est là qu'il était.
function renderStatsChart(containerEl, items, totals, totalFiches, reinitialiser){
  var champFocus = document.activeElement;
  var avaitLeFocus = !!(champFocus && champFocus.id === 'stats-filtre-q');
  var curseur = null;
  if(avaitLeFocus){ try { curseur = champFocus.selectionStart; } catch(e){ curseur = null; } }

  containerEl.innerHTML = '';
  if(!items.length){
    containerEl.innerHTML = '<div class="empty-state">Aucune entrée dans le catalogue.</div>';
    return;
  }
  items.sort(function(a, b){ return b.count - a.count || a.nom.localeCompare(b.nom, 'fr'); });

  STATS_ETAT.items = items;
  STATS_ETAT.totalFiches = totalFiches;
  if(reinitialiser || !STATS_ETAT.initialise){
    // L'onglet se rouvre sur le catalogue entier, jamais sur un filtre
    // oublié la fois d'avant.
    STATS_ETAT.q = ''; STATS_ETAT.famille = ''; STATS_ETAT.type = '';
    STATS_ETAT.tri = 'count';
    STATS_ETAT.ouverts = {};
    STATS_PALIERS.forEach(function(p){ STATS_ETAT.ouverts[p.cle] = !p.replie; });
    STATS_ETAT.initialise = true;
  }

  containerEl.appendChild(buildStatsSummary(totals, totalFiches));
  containerEl.appendChild(buildStatsFiltres(items));

  var hote = statsEl('div', 'stats-paliers');
  hote.id = 'stats-paliers';
  containerEl.appendChild(hote);

  containerEl.appendChild(buildStatsLegend(totalFiches, items));
  statsRemplirPaliers();

  if(avaitLeFocus){
    var champ = document.getElementById('stats-filtre-q');
    if(champ){
      champ.focus();
      if(curseur !== null){ try { champ.setSelectionRange(curseur, curseur); } catch(e){ /* champ sans sélection */ } }
    }
  }
}

function statsFmtNb(n){ return (n || 0).toLocaleString('fr-FR'); }

// Pourcentage à une décimale, espace insécable avant le signe (usage français).
function statsFmtPct(ratio){
  if(!isFinite(ratio)) return '—';
  return (ratio * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %';
}

// "1958–1964", "depuis 1958", ou '' si aucune année renseignée au catalogue.
function statsAnnees(it){
  if(!it.debut) return '';
  return it.fin ? it.debut + '–' + it.fin : 'depuis ' + it.debut;
}

// Le libellé exact du type, avec repli sur la famille si le catalogue des
// types n'a pas pu être lu.
function statsTypeLabel(it){
  return it.typeLabel || (it.estCategorie ? 'Catégorie' : 'Courant');
}

// Petite fabrique locale, sur le modèle d'actEl : un élément, sa classe, son
// texte. textContent et jamais innerHTML — les noms viennent de la base.
function statsEl(balise, classe, texte){
  var e = document.createElement(balise);
  if(classe) e.className = classe;
  if(texte !== undefined && texte !== null) e.textContent = texte;
  return e;
}

// Bandeau supérieur : le total demandé (cinéastes rattachés à au moins une
// entrée du catalogue, courants et catégories confondus) mis en avant, puis sa
// ventilation par famille et le nombre d'affectations.
function buildStatsSummary(totals, totalFiches){
  var bloc = statsEl('div', 'stats-bloc');
  var wrap = statsEl('div', 'stats-summary');

  var main = statsEl('div', 'stats-summary-main');
  main.appendChild(statsEl('span', 'stats-summary-value', statsFmtNb(totals.fiches)));
  main.appendChild(statsEl('span', 'stats-summary-label',
    (totals.fiches > 1 ? 'cinéastes rattachés' : 'cinéaste rattaché')
    + ' à au moins un courant ou une catégorie'));
  wrap.appendChild(main);

  var kpis = statsEl('div', 'stats-summary-kpis');
  [
    ['', totalFiches ? statsFmtPct(totals.fiches / totalFiches) : '—', 'des ' + statsFmtNb(totalFiches) + ' fiches'],
    ['is-categorie', statsFmtNb(totals.fichesCategorie), 'dont au moins une catégorie'],
    ['is-courant', statsFmtNb(totals.fichesCourant), 'dont au moins un courant'],
    ['', statsFmtNb(totals.affectations), 'affectations au total']
  ].forEach(function(kpiDef){
    var kpi = statsEl('div', 'stats-summary-kpi' + (kpiDef[0] ? ' ' + kpiDef[0] : ''));
    kpi.appendChild(statsEl('span', 'stats-summary-kpi-value', kpiDef[1]));
    kpi.appendChild(statsEl('span', 'stats-summary-kpi-label', kpiDef[2]));
    kpis.appendChild(kpi);
  });
  wrap.appendChild(kpis);

  bloc.appendChild(wrap);
  return bloc;
}

// ── LA BARRE DE FILTRES ───────────────────────────────────────────────────
// Recherche, famille, type, tri, remise à zéro. Tout agit immédiatement,
// rien ne relit la base. Le filtre « rattachement » d'autrefois a disparu :
// les paliers disent la même chose, et mieux.
function buildStatsFiltres(items){
  var bloc = statsEl('div', 'stats-bloc');

  var tete = statsEl('div', 'stats-bloc-tete');
  tete.appendChild(statsEl('h3', 'stats-bloc-titre', 'Le catalogue, palier par palier'));
  var compteur = statsEl('span', 'stats-bloc-aide');
  compteur.id = 'stats-compteur';
  tete.appendChild(compteur);

  // La légende est TOUJOURS là : la famille ne se lit jamais à la seule
  // couleur de la barre, elle est aussi écrite sous chaque nom.
  var keys = statsEl('div', 'stats-legend-keys');
  [['is-categorie', 'Catégorie'], ['is-courant', 'Courant cinématographique']].forEach(function(keyDef){
    var key = statsEl('span', 'stats-legend-key ' + keyDef[0]);
    key.appendChild(document.createElement('i'));
    key.appendChild(document.createTextNode(keyDef[1]));
    keys.appendChild(key);
  });
  tete.appendChild(keys);
  bloc.appendChild(tete);

  var filtres = statsEl('div', 'stats-filtres');

  var recherche = document.createElement('input');
  recherche.type = 'search';
  recherche.className = 'autocomplete-input stats-filtre-q';
  recherche.id = 'stats-filtre-q';
  recherche.placeholder = 'Chercher une entrée…';
  recherche.setAttribute('aria-label', 'Chercher une entrée du catalogue');
  // La barre est refaite à chaque rendu : elle repart de l'état mémorisé,
  // sans quoi un rafraîchissement automatique viderait le champ sans vider
  // le filtre, et l'onglet montrerait un résultat que plus rien n'explique.
  recherche.value = STATS_ETAT.q || '';
  recherche.addEventListener('input', function(){
    STATS_ETAT.q = recherche.value;
    statsRemplirPaliers();
  });
  filtres.appendChild(recherche);

  // Les types proposés sont ceux RÉELLEMENT présents dans le catalogue : une
  // liste déroulante qui offre « Studio » quand aucune entrée n'en est un ne
  // sert qu'à fabriquer des paliers vides.
  var typesPresents = [];
  items.forEach(function(it){
    var lib = statsTypeLabel(it);
    if(typesPresents.indexOf(lib) === -1) typesPresents.push(lib);
  });
  typesPresents.sort(function(a, b){ return a.localeCompare(b, 'fr'); });

  filtres.appendChild(statsFiltreSelect('stats-filtre-famille', 'Famille',
    [['', 'Toutes les familles'], ['categorie', 'Catégories seulement'], ['courant', 'Courants seulement']],
    STATS_ETAT.famille,
    function(v){ STATS_ETAT.famille = v; }));

  filtres.appendChild(statsFiltreSelect('stats-filtre-type', 'Type',
    [['', 'Tous les types']].concat(typesPresents.map(function(lib){ return [lib, lib]; })),
    STATS_ETAT.type,
    function(v){ STATS_ETAT.type = v; }));

  // Le tri s'applique À L'INTÉRIEUR de chaque palier : l'appartenance au
  // palier, elle, ne dépend que de l'effectif et ne bouge jamais.
  var tri = statsEl('div', 'stats-tri-groupe');
  tri.setAttribute('role', 'group');
  tri.setAttribute('aria-label', 'Tri à l’intérieur de chaque palier');
  [['count', 'Par effectif'], ['nom', 'A → Z']].forEach(function(def){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'stats-tri-btn' + (STATS_ETAT.tri === def[0] ? ' actif' : '');
    b.textContent = def[1];
    b.setAttribute('data-tri', def[0]);
    b.setAttribute('aria-pressed', STATS_ETAT.tri === def[0] ? 'true' : 'false');
    b.addEventListener('click', function(){
      STATS_ETAT.tri = def[0];
      statsMajBoutonsTri();
      statsRemplirPaliers();
    });
    tri.appendChild(b);
  });
  filtres.appendChild(tri);

  var reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn-reject stats-filtre-reset';
  reset.textContent = 'Tout afficher';
  reset.addEventListener('click', function(){
    STATS_ETAT.q = ''; STATS_ETAT.famille = ''; STATS_ETAT.type = '';
    STATS_ETAT.tri = 'count';
    recherche.value = '';
    ['stats-filtre-famille', 'stats-filtre-type'].forEach(function(id){
      var sel = document.getElementById(id);
      if(sel) sel.value = '';
    });
    statsMajBoutonsTri();
    statsRemplirPaliers();
  });
  filtres.appendChild(reset);

  bloc.appendChild(filtres);
  return bloc;
}

// Remet les deux boutons de tri d'accord avec STATS_ETAT.tri.
function statsMajBoutonsTri(){
  document.querySelectorAll('.stats-tri-btn[data-tri]').forEach(function(x){
    var actif = x.getAttribute('data-tri') === STATS_ETAT.tri;
    x.classList.toggle('actif', actif);
    x.setAttribute('aria-pressed', actif ? 'true' : 'false');
  });
}

// Une liste déroulante de filtre. `options` est une liste de [valeur, libellé].
// `valeurCourante` est le choix à rétablir : la barre étant refaite à chaque
// rendu, un rafraîchissement la remettrait sinon sur « Toutes les familles »
// en laissant le filtre actif.
function statsFiltreSelect(id, etiquette, options, valeurCourante, onChange){
  var sel = document.createElement('select');
  sel.className = 'contrib-select stats-filtre-select';
  sel.id = id;
  sel.setAttribute('aria-label', etiquette);
  options.forEach(function(o){
    var opt = document.createElement('option');
    opt.value = o[0];
    opt.textContent = o[1];
    sel.appendChild(opt);
  });
  sel.value = valeurCourante || '';
  // Un type disparu du catalogue entre deux rendus ne figure plus dans la
  // liste : le filtre resterait actif sans que rien ne le montre. On le
  // relâche plutôt que de mentir à l'écran.
  if(valeurCourante && sel.value !== valeurCourante){ sel.value = ''; onChange(''); }
  sel.addEventListener('change', function(){
    onChange(sel.value);
    statsRemplirPaliers();
  });
  return sel;
}

// Les lignes retenues par les filtres. Le RANG affiché est celui du filtre en
// cours, et non celui du catalogue entier : demander les seules écoles
// renumérote de 1 à n plutôt que de laisser des trous.
function statsFiltrees(){
  var q = normStr(STATS_ETAT.q || '').trim();
  var lignes = STATS_ETAT.items.filter(function(it){
    if(STATS_ETAT.famille === 'courant' && it.estCategorie) return false;
    if(STATS_ETAT.famille === 'categorie' && !it.estCategorie) return false;
    if(STATS_ETAT.type && statsTypeLabel(it) !== STATS_ETAT.type) return false;
    if(q && normStr(it.nom).indexOf(q) === -1) return false;
    return true;
  });

  lignes.sort(function(a, b){
    return (b.count || 0) - (a.count || 0) || a.nom.localeCompare(b.nom, 'fr');
  });
  lignes.forEach(function(it, i){ it.rang = i + 1; });

  // Le tri alphabétique réordonne l'affichage, mais le rang reste celui de
  // l'effectif : c'est lui qui dit où l'entrée se situe.
  if(STATS_ETAT.tri === 'nom'){
    lignes.sort(function(a, b){ return a.nom.localeCompare(b.nom, 'fr'); });
  }
  return lignes;
}

// Redessine les paliers sur place, sans jamais relire la base.
function statsRemplirPaliers(){
  var hote = document.getElementById('stats-paliers');
  if(!hote) return;
  var lignes = statsFiltrees();

  var compteur = document.getElementById('stats-compteur');
  if(compteur){
    var total = STATS_ETAT.items.length;
    compteur.textContent = lignes.length === total
      ? statsFmtNb(total) + (total > 1 ? ' entrées' : ' entrée')
      : statsFmtNb(lignes.length) + ' entrée' + (lignes.length > 1 ? 's' : '')
        + ' sur ' + statsFmtNb(total);
  }

  hote.innerHTML = '';
  if(!lignes.length){
    hote.appendChild(statsEl('div', 'empty-state', 'Aucune entrée ne répond à ces filtres.'));
    return;
  }

  STATS_PALIERS.forEach(function(palier){
    var duPalier = lignes.filter(function(it){
      var n = it.count || 0;
      return n >= palier.min && n <= palier.max;
    });
    if(!duPalier.length) return; // un palier vide ne s'affiche pas
    hote.appendChild(buildStatsPalier(palier, duPalier));
  });
}

// Un palier : un <details> pour qu'il se replie sans une ligne de JavaScript
// d'état, son en-tête portant le titre, la tranche d'effectifs, le nombre
// d'entrées et le cumul des affectations.
function buildStatsPalier(palier, lignes){
  var bloc = document.createElement('details');
  bloc.className = 'stats-bloc stats-palier is-' + palier.cle;
  bloc.open = STATS_ETAT.ouverts[palier.cle] !== false;
  bloc.addEventListener('toggle', function(){
    STATS_ETAT.ouverts[palier.cle] = bloc.open;
  });

  var tete = document.createElement('summary');
  tete.className = 'stats-bloc-tete stats-palier-tete';
  tete.appendChild(statsEl('h3', 'stats-bloc-titre', palier.titre));
  tete.appendChild(statsEl('span', 'stats-bloc-aide', palier.aide));

  var cumul = lignes.reduce(function(s, it){ return s + (it.count || 0); }, 0);
  var chiffres = statsEl('span', 'stats-palier-chiffres');
  chiffres.appendChild(statsEl('strong', null, statsFmtNb(lignes.length)));
  chiffres.appendChild(document.createTextNode(lignes.length > 1 ? ' entrées' : ' entrée'));
  if(cumul){
    chiffres.appendChild(document.createTextNode(' · '));
    chiffres.appendChild(statsEl('strong', null, statsFmtNb(cumul)));
    chiffres.appendChild(document.createTextNode(cumul > 1 ? ' affectations' : ' affectation'));
  }
  tete.appendChild(chiffres);
  bloc.appendChild(tete);

  if(palier.max === 0)      bloc.appendChild(buildStatsPastilles(lignes));
  else if(palier.barres)    bloc.appendChild(buildStatsBarres(lignes));
  else                      bloc.appendChild(buildStatsGrille(lignes));

  return bloc;
}

// ── 1 et 2. LES PALIERS EN BARRES ─────────────────────────────────────────
// L'échelle est celle DU PALIER, pas celle du catalogue : c'est tout l'objet
// du découpage.
function buildStatsBarres(lignes){
  var max = lignes.reduce(function(m, it){ return Math.max(m, it.count || 0); }, 0) || 1;
  var wrap = statsEl('div', 'stats-bars');
  lignes.forEach(function(it){ wrap.appendChild(buildStatsBar(it, max)); });
  return wrap;
}

// Une ligne : rang, drapeau, nom et effectif sur la première ligne ; la
// famille et la période sur la deuxième ; la barre, pleine largeur, sur la
// troisième. Le nom n'est plus comprimé dans une colonne de 130 px où
// « Nouvelle Vague tchécoslovaque » passait sur trois lignes.
function buildStatsBar(it, maxPalier){
  var item = statsEl('div', 'stats-bar-item ' + (it.estCategorie ? 'is-categorie' : 'is-courant'));
  item.title = it.nom + ' — ' + statsFmtNb(it.count)
    + (it.count > 1 ? ' fiches cinéaste' : ' fiche cinéaste');

  var haut = statsEl('div', 'stats-bar-haut');
  haut.appendChild(statsEl('span', 'stats-bar-rank', String(it.rang)));

  var flagCell = statsEl('span', 'stats-bar-flagcell');
  // Ici le drapeau est celui du courant lui-même (colonne courants.pays), et
  // non le pays de carrière d'un cinéaste : pas de préfixe d'infobulle.
  flagCell.innerHTML = typeof tcFlagHtml === 'function' ? tcFlagHtml(it.pays, 'stats-bar-flag') : '';
  haut.appendChild(flagCell);

  haut.appendChild(statsEl('span', 'stats-bar-label', it.nom));

  var count = statsEl('span', 'stats-bar-count');
  count.appendChild(statsEl('strong', 'stats-bar-count-n', statsFmtNb(it.count)));
  count.appendChild(statsEl('span', 'stats-bar-count-pct',
    STATS_ETAT.totalFiches ? statsFmtPct(it.count / STATS_ETAT.totalFiches) : '—'));
  haut.appendChild(count);
  item.appendChild(haut);

  var meta = statsEl('div', 'stats-bar-meta');
  meta.appendChild(statsEl('span', 'stats-bar-type', statsTypeLabel(it)));
  var annees = statsAnnees(it);
  if(annees) meta.appendChild(statsEl('span', 'stats-bar-years', annees));
  item.appendChild(meta);

  var track = statsEl('div', 'stats-bar-track');
  var fill = statsEl('div', 'stats-bar-fill');
  fill.style.width = (it.count / maxPalier * 100).toFixed(2) + '%';
  track.appendChild(fill);
  item.appendChild(track);

  return item;
}

// ── 3. LE PALIER « PRÉSENTS » ─────────────────────────────────────────────
// Une à quatorze fiches : une barre n'y distingue plus rien. Une grille de
// lignes « drapeau — nom — effectif », en autant de colonnes que la largeur
// en autorise.
function buildStatsGrille(lignes){
  var grille = statsEl('div', 'stats-grille');
  lignes.forEach(function(it){
    var el = statsEl('div', 'stats-grille-item ' + (it.estCategorie ? 'is-categorie' : 'is-courant'));
    var annees = statsAnnees(it);
    el.title = it.nom + ' — ' + statsTypeLabel(it) + (annees ? ' · ' + annees : '')
      + ' — ' + statsFmtNb(it.count) + (it.count > 1 ? ' fiches cinéaste' : ' fiche cinéaste');

    var flagCell = statsEl('span', 'stats-grille-flagcell');
    flagCell.innerHTML = typeof tcFlagHtml === 'function' ? tcFlagHtml(it.pays, 'stats-grille-flag') : '';
    el.appendChild(flagCell);

    el.appendChild(statsEl('span', 'stats-grille-nom', it.nom));
    el.appendChild(statsEl('span', 'stats-grille-n', statsFmtNb(it.count)));
    grille.appendChild(el);
  });
  return grille;
}

// ── 4. LE PALIER « JAMAIS RATTACHÉS » ─────────────────────────────────────
// Replié par défaut. Ce ne sont pas des données à comparer, c'est une liste
// de travail : aucun chiffre à afficher, tous valent zéro.
function buildStatsPastilles(lignes){
  var wrap = statsEl('div', 'stats-pastilles');
  wrap.appendChild(statsEl('p', 'stats-pastilles-note',
    'Ces entrées du catalogue ne sont affectées à aucune fiche cinéaste. '
    + 'C’est la liste de travail : les rattacher, les fusionner avec une '
    + 'entrée voisine, ou les retirer du catalogue.'));

  var liste = statsEl('div', 'stats-pastilles-liste');
  lignes.forEach(function(it){
    var pastille = statsEl('span', 'stats-pastille ' + (it.estCategorie ? 'is-categorie' : 'is-courant'));
    var annees = statsAnnees(it);
    pastille.title = statsTypeLabel(it) + (annees ? ' · ' + annees : '');

    var flagCell = statsEl('span', 'stats-pastille-flagcell');
    flagCell.innerHTML = typeof tcFlagHtml === 'function' ? tcFlagHtml(it.pays, 'stats-pastille-flag') : '';
    pastille.appendChild(flagCell);

    pastille.appendChild(statsEl('span', null, it.nom));
    liste.appendChild(pastille);
  });
  wrap.appendChild(liste);
  return wrap;
}

// Note de lecture, sous les paliers.
function buildStatsLegend(totalFiches, items){
  var legend = statsEl('div', 'stats-legend');
  var utilises = items.filter(function(it){ return it.count > 0; }).length;
  legend.appendChild(statsEl('span', 'stats-legend-note',
    'Chaque palier a SA PROPRE ÉCHELLE : une barre se rapporte à l’entrée la mieux '
    + 'représentée de son palier, jamais à celle du catalogue entier — c’est ce qui '
    + 'rend la comparaison lisible quand la première entrée porte plus de deux cents '
    + 'fiches et la médiane sept. Le pourcentage, lui, reste la part des '
    + statsFmtNb(totalFiches) + ' fiches cinéaste de l’index portant l’entrée. '
    + statsFmtNb(utilises) + ' des ' + statsFmtNb(items.length)
    + (items.length > 1 ? ' entrées du catalogue sont rattachées' : ' entrée du catalogue est rattachée')
    + ' à au moins une fiche.'));
  return legend;
}

// ═══════════════════════════════════════════════════════════════
// RÉGLAGES — blocage temporaire des validations
// Clé « validation_lock » de la table app_settings. La garde qui s'en sert,
// et la note qui dit ce que ce blocage est et n'est pas, sont plus haut dans
// ce fichier (tcValidationBloquee).
// ═══════════════════════════════════════════════════════════════
// LA SECTION N'EXISTE PAS POUR TOUT LE MONDE : elle est retirée de la page
// pour l'administrateur que le blocage vise — il n'a pas à décocher
// l'écriteau posé à son intention.
function initReglagesVerrou(){
  var wrap = document.getElementById('reglages-verrou-wrap');
  if(!wrap) return;
  wrap.style.display = tcVerrouMeConcerne() ? 'none' : 'block';
}

// Le rappel en tête du back-office : tant que le blocage est actif, il reste
// sous les yeux de celui qui l'a posé. Un blocage oublié bloque pour rien.
function majRappelVerrou(actif){
  var el = document.getElementById('verrou-rappel');
  if(!el) return;
  el.style.display = (actif && !tcVerrouMeConcerne()) ? 'block' : 'none';
}

// La ligne d'état sous la case : dit si le blocage court, et depuis quand.
function majEtatVerrou(actif, depuis){
  var el = document.getElementById('reglages-verrou-etat');
  if(!el) return;
  if(!actif){
    el.textContent = 'Les validations sont ouvertes : ' + TC_VERROU_CIBLE_NOM_LISIBLE
      + ' peut valider normalement.';
    return;
  }
  var quand = '';
  if(depuis){
    var d = new Date(depuis);
    if(!isNaN(d.getTime())){
      quand = d.toLocaleDateString('fr-FR') + ' à '
        + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
  }
  el.textContent = 'Blocage en cours' + (quand ? ', posé le ' + quand : '') + ' : '
    + TC_VERROU_CIBLE_NOM_LISIBLE + ' ne peut plus rien valider, et lit le message à chaque tentative.';
}

async function loadReglagesVerrou(){
  // Pour le destinataire du blocage, il n'y a ni section ni rappel : aucune
  // lecture à faire.
  if(tcVerrouMeConcerne()) return;
  var cb = document.getElementById('reglages-verrou-case');
  var errEl = document.getElementById('reglages-verrou-error');
  if(!cb) return;
  if(errEl) errEl.style.display = 'none';
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').select('value,updated_at').eq('key', TC_VERROU_CLE).maybeSingle();
    });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    return;
  }
  if(res.error){
    admErreur(errEl, res.error, 'chargement');
    return;
  }
  var actif = !!(res.data && res.data.value === '1');
  cb.checked = actif;
  majEtatVerrou(actif, res.data && res.data.updated_at);
  majRappelVerrou(actif);
}

async function saveReglagesVerrou(){
  var cb = document.getElementById('reglages-verrou-case');
  var btn = document.getElementById('reglages-verrou-btn-save');
  var errEl = document.getElementById('reglages-verrou-error');
  if(!cb) return;
  if(errEl) errEl.style.display = 'none';
  var actif = !!cb.checked;
  var maintenant = new Date().toISOString();
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings')
        .upsert({ key: TC_VERROU_CLE, value: actif ? '1' : '0', updated_at: maintenant }, { onConflict: 'key' })
        .select('key');
    }, { retries: 0 });
  } catch(err){
    admErreur(errEl, err);
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){ admErreur(errEl, res.error); return; }
  if(!res.data || !res.data.length){
    showAdminNotice('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table app_settings.', false);
    return;
  }
  majEtatVerrou(actif, maintenant);
  majRappelVerrou(actif);
  showAdminNotice(actif
    ? '✓ Validations bloquées : ' + TC_VERROU_CIBLE_NOM_LISIBLE + ' ne peut plus rien valider.'
    : '✓ Blocage levé : les validations sont rouvertes.', true);
}

var _reglagesVerrouBtnSave = document.getElementById('reglages-verrou-btn-save');
if(_reglagesVerrouBtnSave) _reglagesVerrouBtnSave.addEventListener('click', saveReglagesVerrou);

// ═══════════════════════════════════════════════════════════════
// RÉGLAGES — méthode de calcul du % d'affinité (onglet public "Affinités")
// Stocké dans la table Supabase "app_settings" (clé "compare_affinity_formula"),
// lue par index.js pour choisir la formule à appliquer.
// ═══════════════════════════════════════════════════════════════
var REGLAGES_AFFINITE_DESCRIPTIONS = {
  min: 'Le score est rapporté à la taille du profil le MOINS fourni des deux. Plus généreux quand les deux profils ont des tailles très différentes.',
  max: 'Le score est rapporté à la taille du profil le PLUS fourni des deux. Pénalise structurellement les cinéphiles au profil très complet (ex. un administrateur) dans toutes leurs comparaisons.',
  avg: 'Le score est rapporté à la moyenne des tailles des deux profils. Compromis entre les deux options ci-dessus.',
  jaccard: 'Recouvrement symétrique classique : score commun rapporté au score commun + tout ce qui n\'est PAS partagé chez l\'un ou l\'autre. Ne dépend pas de qui a le plus gros profil.',
  dice: 'Indice de Sørensen-Dice : comme Jaccard mais le score commun compte double au numérateur. Ne dépend pas non plus de qui a le plus gros profil, et donne un pourcentage plus généreux que Jaccard à recouvrement égal.'
};

function updateReglagesAffiniteDesc(){
  var sel = document.getElementById('reglages-affinite-formule');
  var desc = document.getElementById('reglages-affinite-desc');
  if(!sel || !desc) return;
  desc.textContent = REGLAGES_AFFINITE_DESCRIPTIONS[sel.value] || '';
}

async function loadReglagesAffiniteFormule(){
  var sel = document.getElementById('reglages-affinite-formule');
  var errEl = document.getElementById('reglages-error');
  if(!sel) return;
  if(errEl) errEl.style.display = 'none';
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').select('value').eq('key', 'compare_affinity_formula').maybeSingle();
    });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    return;
  }
  if(res.error){
    admErreur(errEl, res.error, 'chargement');
    return;
  }
  sel.value = (res.data && res.data.value) || 'avg';
  updateReglagesAffiniteDesc();
}

async function saveReglagesAffiniteFormule(){
  var sel = document.getElementById('reglages-affinite-formule');
  var btn = document.getElementById('reglages-affinite-btn-save');
  if(!sel) return;
  btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').upsert({ key: 'compare_affinity_formula', value: sel.value, updated_at: new Date().toISOString() }, { onConflict: 'key' }).select('key');
    }, { retries: 0 });
  } catch(err){
    admErreur(null, err);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  if(res.error){ admErreur(null, res.error); return; }
  if(!res.data || !res.data.length){ showAdminNotice('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table app_settings.', false); return; }
  showAdminNotice('Méthode de calcul enregistrée.', true);
}

var _reglagesAffiniteSel = document.getElementById('reglages-affinite-formule');
if(_reglagesAffiniteSel) _reglagesAffiniteSel.addEventListener('change', updateReglagesAffiniteDesc);
var _reglagesAffiniteBtnSave = document.getElementById('reglages-affinite-btn-save');
if(_reglagesAffiniteBtnSave) _reglagesAffiniteBtnSave.addEventListener('click', saveReglagesAffiniteFormule);

// ═══════════════════════════════════════════════════════════════
// RÉGLAGES — poids des points communs (score brut, avant passage en %)
// Stockés dans la table Supabase "app_settings" (clés "compare_weight_favfav",
// "compare_weight_otherother", "compare_weight_favother"), lus par index.js.
// ═══════════════════════════════════════════════════════════════
var REGLAGES_AFFINITE_POIDS_DEFAULTS = { compare_weight_favfav: 12, compare_weight_otherother: 5, compare_weight_favother: 3 };
var REGLAGES_AFFINITE_POIDS_FIELDS = [
  { key: 'compare_weight_favfav', id: 'reglages-affinite-w-favfav' },
  { key: 'compare_weight_otherother', id: 'reglages-affinite-w-otherother' },
  { key: 'compare_weight_favother', id: 'reglages-affinite-w-favother' }
];

async function loadReglagesAffinitePoids(){
  var errEl = document.getElementById('reglages-poids-error');
  if(errEl) errEl.style.display = 'none';
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').select('key,value').in('key', REGLAGES_AFFINITE_POIDS_FIELDS.map(function(f){ return f.key; }));
    });
  } catch(err){
    admErreur(errEl, err, 'chargement');
    return;
  }
  if(res.error){
    admErreur(errEl, res.error, 'chargement');
    return;
  }
  var byKey = {};
  (res.data || []).forEach(function(row){ byKey[row.key] = row.value; });
  REGLAGES_AFFINITE_POIDS_FIELDS.forEach(function(f){
    var input = document.getElementById(f.id);
    if(!input) return;
    var v = byKey[f.key];
    input.value = (v !== undefined && v !== null && v !== '') ? v : REGLAGES_AFFINITE_POIDS_DEFAULTS[f.key];
  });
}

async function saveReglagesAffinitePoids(){
  var btn = document.getElementById('reglages-affinite-poids-btn-save');
  var errEl = document.getElementById('reglages-poids-error');
  if(errEl) errEl.style.display = 'none';
  var rows = [];
  for(var i=0;i<REGLAGES_AFFINITE_POIDS_FIELDS.length;i++){
    var f = REGLAGES_AFFINITE_POIDS_FIELDS[i];
    var input = document.getElementById(f.id);
    if(!input) continue;
    var num = parseFloat(input.value);
    if(isNaN(num) || num < 0){
      if(errEl){ errEl.textContent = 'Valeur invalide pour "' + f.id + '" — un nombre positif est attendu.'; errEl.style.display = 'block'; }
      return;
    }
    rows.push({ key: f.key, value: String(num), updated_at: new Date().toISOString() });
  }
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').upsert(rows, { onConflict: 'key' }).select('key');
    }, { retries: 0 });
  } catch(err){
    admErreur(null, err);
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){ admErreur(null, res.error); return; }
  if(!res.data || res.data.length < rows.length){ showAdminNotice('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table app_settings.', false); return; }
  showAdminNotice('Poids enregistrés.', true);
}

var _reglagesAffinitePoidsBtnSave = document.getElementById('reglages-affinite-poids-btn-save');
if(_reglagesAffinitePoidsBtnSave) _reglagesAffinitePoidsBtnSave.addEventListener('click', saveReglagesAffinitePoids);

// ═══════════════════════════════════════════════════════════════
// MUR D'ACCUEIL — qui figure sur la page d'accueil
// ═══════════════════════════════════════════════════════════════
// La page d'accueil montre dix-huit portraits a la fois, et chaque tuile fait
// alterner deux visages en fondu. Tant que cette table ne dit rien, le site
// affiche les trente-six portraits ecrits dans style.css.
//
// Ce qu'on enregistre ici tient dans une seule ligne d'app_settings :
//
//   { "v":2, "visages":[ {"n":"ANTONIONI, Michelangelo","u":"portraits/…"}, … ] }
//
// Une seule liste, sans notion d'ordre : le site la melange a chaque visite
// et fait passer en fin de file les visages deja vus dans la session, comme
// la mosaique du Top 1000. L'ordre affiche ici ne sert donc qu'a s'y
// retrouver. L'URL, elle, est resolue et VERIFIEE au moment de l'ajout, une
// fois pour toutes : le site public n'a plus qu'a la poser.
var MUR_CLE = 'splash_mur';
// Dix-huit tuiles a l'ecran : en dessous, un visage apparaitrait deux fois
// en meme temps.
var MUR_MINIMUM = 18;

// Les trente-six portraits inscrits dans style.css. Sert au bouton « Partir
// du mur actuel », pour que l'on parte de ce qui est en ligne plutot que
// d'une grille vide.
var MUR_DEFAUT = [
  'Antonioni', 'Duras', 'Ozu', 'Godard', 'Deren', 'Mizoguchi',
  'Bresson', 'Landeta', 'Kubrick', 'Hitchcock', 'Weerasethakul', 'Pasolini, Pier Paolo',
  'Lang', 'Rothman', 'Ray, Satyajit', 'Murnau', 'Roussopoulos', 'Tarkovsky',
  'Lynch', 'Netzer', 'Hasebe', 'Fassbinder', 'Rohmer', 'Wang',
  'Straub', 'Yuan', 'Leone', 'Eastwood', 'Chang, Yi', 'Oliveira',
  'Dreyer', 'Minnelli', 'Sharma', 'Brakhage', 'Isou', 'Mekas'
];

var murEtat = { visages: [] };
var _murPrise = null;
var _murNomsParFichier = null;

function murVider(){ murEtat = { visages: [] }; }

function murMessage(texte){
  var el = document.getElementById('mur-message');
  if(!el) return;
  el.textContent = texte || '';
  el.style.display = texte ? 'block' : 'none';
}

// Les portraits de /portraits sont nommes d'apres le seul nom de famille.
// Pour afficher « ANTONIONI, Michelangelo » plutot que « Antonioni », on
// retourne la correspondance : pour chaque cineaste connu, les chemins de
// portrait qu'il produirait. C'est la fonction du site public qui les calcule,
// donc les deux ne peuvent pas diverger.
function murNomsParFichier(){
  if(_murNomsParFichier) return _murNomsParFichier;
  var m = {};
  ((DATA && DATA.cineastes) || []).forEach(function(c){
    if(!c || !c.nom) return;
    (tcLocalPortraitCandidates(c.nom) || []).forEach(function(u){ if(!m[u]) m[u] = c.nom; });
  });
  _murNomsParFichier = m;
  return m;
}

// Toutes les photos possibles pour un cineaste, dans l'ordre ou on les veut :
// LE DEPOT D'ABORD, TMDB ensuite.
//
// Les portraits de /portraits sont plus petits que ceux de TMDB (240 px
// contre 342), mais ils ont ete choisis un par un, ils sont servis par le
// site lui-meme — aucune requete vers un tiers, rien a attendre d'un service
// exterieur — et ce sont deja eux qu'on voit partout ailleurs sur le site.
// TMDB ne sert donc plus que de recours, pour les milliers de cineastes qui
// n'ont pas de portrait dans le depot.
//
// Un duo peut porter deux chemins TMDB ; le mur n'affiche qu'un visage par
// tuile, on garde donc le premier venu.
function murCandidats(nom){
  var urls = (tcLocalPortraitCandidates(nom) || []).slice();
  var ligne = ((DATA && DATA.cineastes) || []).filter(function(c){ return c && c.nom === nom; })[0];
  var photo = ligne && ligne.photo_tmdb;
  var ajouteTmdb = function(chemin){
    if(typeof chemin === 'string' && chemin) urls.push('https://image.tmdb.org/t/p/w342' + chemin);
  };
  if(Array.isArray(photo)) photo.forEach(ajouteTmdb); else ajouteTmdb(photo);
  return urls;
}

// On ne se fie pas a ce que la base laisse entendre : on charge vraiment les
// images, dans l'ordre, et on garde la premiere qui arrive. Le navigateur fait
// ici office d'arbitre — c'est le seul moyen sur de savoir si
// « portraits/portrait-Machin.jpg » existe, et ca evite de publier un trou.
function murPremiereImage(urls){
  return new Promise(function(resolve){
    var i = 0;
    (function suivante(){
      if(i >= urls.length){ resolve(null); return; }
      var u = urls[i++];
      var img = new Image();
      img.onload = function(){ resolve(u); };
      img.onerror = suivante;
      img.src = u;
    })();
  });
}

function murContient(nom){
  return murEtat.visages.some(function(e){ return e && e.n === nom; });
}

function murCase(item, index){
  var el = document.createElement('div');
  el.className = 'mur-case' + (item ? '' : ' vide');
  el.setAttribute('data-index', String(index));
  if(!item) return el;
  el.style.backgroundImage = 'url("' + item.u + '")';
  el.setAttribute('draggable', 'true');
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', item.n + '. Fleches gauche et droite pour deplacer dans la liste.');
  var nom = document.createElement('span');
  nom.className = 'mur-case-nom';
  nom.textContent = item.n;
  var croix = document.createElement('button');
  croix.type = 'button';
  croix.className = 'mur-case-x';
  croix.setAttribute('data-retirer', '1');
  croix.setAttribute('aria-label', 'Retirer ' + item.n);
  croix.textContent = '×';
  el.appendChild(nom);
  el.appendChild(croix);
  return el;
}

function murRender(){
  var liste = document.getElementById('mur-liste');
  if(!liste) return;
  liste.innerHTML = '';
  murEtat.visages.forEach(function(item, i){ liste.appendChild(murCase(item, i)); });
  // Case d'arrivee toujours libre au bout : sans elle, on ne pourrait jamais
  // deposer quelqu'un en derniere position.
  liste.appendChild(murCase(null, murEtat.visages.length));

  var n = murEtat.visages.length;
  var el = document.getElementById('mur-total');
  if(!el) return;
  if(n < MUR_MINIMUM){
    el.textContent = n + ' visage(s) — il en faut au moins ' + MUR_MINIMUM;
  } else if(n < MUR_MINIMUM * 2){
    el.textContent = n + ' visages — le mur en montre 18 à la fois ; à partir de 36, aucun ne se répète à l\'écran';
  } else {
    el.textContent = n + ' visages — le mur en montre 18 à la fois, tirés au hasard';
  }
}

// Deplacement dans la liste. L'ordre n'a aucun effet sur le site : cela ne
// sert qu'a ranger.
//
// La vignette deplacee vient prendre la PLACE de celle qu'on vise, et les
// autres se decalent. On retire donc, puis on reinsere a l'index vise tel
// quel, sans le reculer d'un cran : reculer la cible aurait annule tout
// deplacement d'un seul cran — une fleche droite depuis la position 3 aurait
// vise la 4, puis serait revenue en 3. C'est aussi ce qu'on attend d'une
// grille : la vignette atterrit la ou on l'a lachee, pas juste avant.
function murDeplacer(src, dst){
  if(src === null || dst === null || src === dst) return;
  var deplace = murEtat.visages.splice(src, 1)[0];
  if(!deplace) return;
  murEtat.visages.splice(Math.min(dst, murEtat.visages.length), 0, deplace);
  murRender();
}

function murRetirer(index){
  murEtat.visages.splice(index, 1);
  murRender();
}

// Deplacement au clavier, d'un cran a gauche ou a droite. Le glisser-deposer
// ne repond ni au clavier ni au doigt ; ceci repond aux deux.
function murDecaler(index, sens){
  var cible = index + sens;
  if(cible < 0 || cible >= murEtat.visages.length) return null;
  murDeplacer(index, cible);
  return cible;
}

async function murAjouter(nom){
  if(!nom) return;
  if(murContient(nom)){ murMessage('« ' + nom + ' » figure déjà sur le mur.'); return; }
  var urls = murCandidats(nom);
  if(!urls.length){ murMessage('Aucune photo connue pour « ' + nom + ' ».'); return; }
  murMessage('Recherche de la photo de « ' + nom + ' »…');
  var trouvee = await murPremiereImage(urls);
  if(!trouvee){
    murMessage('Aucune photo accessible pour « ' + nom + ' » : ni dans /portraits, ni sur TMDB. '
      + 'Ce cinéaste ne peut pas figurer sur le mur.');
    return;
  }
  murMessage('');
  murEtat.visages.push({ n: nom, u: trouvee });
  murRender();
}

function murPrefill(){
  var noms = murNomsParFichier();
  murEtat.visages = MUR_DEFAUT.map(function(fichier){
    var u = 'portraits/portrait-' + fichier + '.jpg';
    return { n: noms[u] || fichier, u: u };
  });
  murMessage('Mur actuel chargé. Rien n\'est publié tant que vous n\'avez pas cliqué sur Enregistrer.');
  murRender();
}

// Re-cherche la photo de chaque cineaste de la liste, avec les regles en
// vigueur, et remplace celles qui ne correspondent plus.
//
// POURQUOI CE BOUTON EXISTE
// L'URL d'une photo est resolue UNE FOIS, au moment ou l'on ajoute le
// cineaste, puis enregistree telle quelle : c'est ce qui permet au site
// public de ne rien avoir a chercher. Mais si la priorite entre /portraits
// et TMDB change ensuite, une liste composee avant le changement garde ses
// anciennes URL, indefiniment. Les retirer et les rajouter un par un serait
// absurde ; ce bouton fait le tour en un clic.
//
// Il ne touche ni aux noms, ni a l'ordre, ni a ce qui est publie : il faut
// toujours cliquer sur Enregistrer ensuite. Et un cineaste dont plus aucune
// photo ne repond garde son URL actuelle plutot que de trouer le mur.
async function murRechercherPhotos(){
  var btn = document.getElementById('mur-rechercher');
  var entrees = murEtat.visages.filter(Boolean);
  if(!entrees.length){ murMessage('La liste est vide : il n\'y a rien à re-chercher.'); return; }
  if(btn) btn.disabled = true;
  murMessage('Recherche des photos de ' + entrees.length + ' cinéastes…');
  var changees = 0;
  var introuvables = [];
  await Promise.all(entrees.map(function(e){
    return murPremiereImage(murCandidats(e.n)).then(function(trouvee){
      if(!trouvee){ introuvables.push(e.n); return; }
      if(trouvee !== e.u){ e.u = trouvee; changees++; }
    });
  }));
  if(btn) btn.disabled = false;
  murRender();
  var texte = changees
    ? changees + ' photo(s) remplacée(s) sur ' + entrees.length
      + '. Rien n\'est publié tant que vous n\'avez pas cliqué sur Enregistrer.'
    : 'Aucun changement : les ' + entrees.length
      + ' photos sont déjà celles que les règles actuelles retiennent.';
  if(introuvables.length){
    texte += ' Sans photo accessible, laissé(s) tel(s) quel(s) : ' + introuvables.join(', ') + '.';
  }
  murMessage(texte);
}

async function loadMurAccueil(){
  var err = document.getElementById('mur-error');
  if(err) err.style.display = 'none';
  murMessage('');
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').select('value').eq('key', MUR_CLE).maybeSingle();
    });
  } catch(e){
    admErreur(err, e, 'chargement du mur');
    murRender();
    return;
  }
  if(res.error){ admErreur(err, res.error, 'chargement du mur'); murRender(); return; }
  murVider();
  var valeur = res.data && res.data.value;
  if(!valeur){
    murMessage('Aucune liste enregistrée : le site affiche les trente-six portraits de style.css. '
      + '« Partir du mur actuel » les charge ici pour que vous puissiez les retoucher.');
    murRender();
    return;
  }
  var conf = null;
  try { conf = JSON.parse(valeur); } catch(e){ conf = null; }
  // Deux formats : la liste simple d'aujourd'hui, et celui d'avant le tirage
  // au hasard, qui separait « le mur de depart » de « la suite ». Les deux
  // moities se recollent sans rien perdre.
  var brut = conf && (Array.isArray(conf.visages) ? conf.visages
    : (Array.isArray(conf.mur) ? conf.mur.concat(Array.isArray(conf.suite) ? conf.suite : []) : null));
  if(!brut){
    murMessage('La liste enregistrée est illisible. Recomposez-la, ou rétablissez le mur par défaut.');
    murRender();
    return;
  }
  murEtat.visages = brut
    .filter(function(x){ return x && x.u; })
    .map(function(x){ return { n: x.n || '?', u: x.u }; });
  if(conf && !Array.isArray(conf.visages)){
    murMessage('Liste reprise de l\'ancien format (mur de départ + suite), fusionnée en une seule. '
      + 'Enregistrez pour la convertir définitivement.');
  }
  murRender();
}

async function murSave(){
  var err = document.getElementById('mur-error');
  var btn = document.getElementById('mur-save');
  if(err) err.style.display = 'none';
  if(murEtat.visages.length < MUR_MINIMUM){
    if(err){
      err.textContent = 'Il faut au moins ' + MUR_MINIMUM + ' visages, un par tuile du mur — il y en a '
        + murEtat.visages.length + '. Rien n\'a été modifié en ligne.';
      err.style.display = 'block';
    }
    return;
  }
  var charge = JSON.stringify({ v: 2, visages: murEtat.visages });
  if(btn) btn.disabled = true;
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings')
        .upsert({ key: MUR_CLE, value: charge, updated_at: new Date().toISOString() }, { onConflict: 'key' })
        .select('key');
    }, { retries: 0 });
  } catch(e){
    admErreur(err, e, 'enregistrement du mur');
    if(btn) btn.disabled = false;
    return;
  }
  if(btn) btn.disabled = false;
  if(res.error){ admErreur(err, res.error, 'enregistrement du mur'); return; }
  if(!res.data || !res.data.length){
    showAdminNotice('L\'enregistrement n\'a pas abouti — vérifiez les droits de la table app_settings.', false);
    return;
  }
  showAdminNotice('Mur d\'accueil enregistré. Les visiteurs le verront à leur prochaine visite.', true);
}

async function murReset(){
  var err = document.getElementById('mur-error');
  if(err) err.style.display = 'none';
  showConfirmModal('Rétablir le mur par défaut ?\n\nLa liste enregistrée sera supprimée et le site '
    + 'reviendra aux trente-six portraits inscrits dans style.css.', murAppliquerReset,
    { oui: 'Rétablir', danger: true });
}
async function murAppliquerReset(){
  var err = document.getElementById('mur-error');
  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return sb.from('app_settings').delete().eq('key', MUR_CLE).select('key');
    }, { retries: 0 });
  } catch(e){ admErreur(err, e, 'suppression du mur'); return; }
  if(res.error){ admErreur(err, res.error, 'suppression du mur'); return; }
  murVider();
  murRender();
  murMessage('Mur par défaut rétabli.');
  showAdminNotice('Mur par défaut rétabli.', true);
}

// ── Branchements ────────────────────────────────────────────────
createAutocomplete({
  inputId: 'mur-recherche',
  dropdownId: 'mur-dropdown',
  getItems: function(){ return cineastesIndex; },
  onSelect: function(nom){
    var champ = document.getElementById('mur-recherche');
    if(champ) champ.value = '';
    murAjouter(nom);
  }
});

(function(){
  var zone = document.getElementById('mur-liste');
  if(!zone) return;

  zone.addEventListener('click', function(ev){
    var croix = ev.target.closest('[data-retirer]');
    if(!croix) return;
    murRetirer(Number(croix.parentNode.getAttribute('data-index')));
  });

  zone.addEventListener('dragstart', function(ev){
    var c = ev.target.closest('.mur-case');
    if(!c || c.classList.contains('vide')) return;
    _murPrise = Number(c.getAttribute('data-index'));
    c.classList.add('prise');
    // Firefox n'amorce pas un glisser sans donnee transportee, meme inutilisee.
    if(ev.dataTransfer){ ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', ''); }
  });

  zone.addEventListener('dragend', function(){
    _murPrise = null;
    document.querySelectorAll('.mur-case.prise, .mur-case.survol').forEach(function(c){
      c.classList.remove('prise');
      c.classList.remove('survol');
    });
  });

  zone.addEventListener('dragover', function(ev){
    if(_murPrise === null) return;
    var c = ev.target.closest('.mur-case');
    if(!c) return;
    ev.preventDefault();
    if(ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
    c.classList.add('survol');
  });

  zone.addEventListener('dragleave', function(ev){
    var c = ev.target.closest('.mur-case');
    if(c) c.classList.remove('survol');
  });

  zone.addEventListener('drop', function(ev){
    if(_murPrise === null) return;
    var c = ev.target.closest('.mur-case');
    if(!c) return;
    ev.preventDefault();
    murDeplacer(_murPrise, Number(c.getAttribute('data-index')));
    _murPrise = null;
  });

  zone.addEventListener('keydown', function(ev){
    if(ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    var c = ev.target.closest('.mur-case');
    if(!c || c.classList.contains('vide')) return;
    ev.preventDefault();
    var arrivee = murDecaler(Number(c.getAttribute('data-index')), ev.key === 'ArrowRight' ? 1 : -1);
    if(arrivee === null) return;
    // Le rendu a recree les cases : on rend le focus a la vignette deplacee.
    var neuve = document.querySelector('.mur-case[data-index="' + arrivee + '"]');
    if(neuve) neuve.focus();
  });
})();

var _murBtnSave = document.getElementById('mur-save');
if(_murBtnSave) _murBtnSave.addEventListener('click', murSave);
var _murBtnRechercher = document.getElementById('mur-rechercher');
if(_murBtnRechercher) _murBtnRechercher.addEventListener('click', murRechercherPhotos);
var _murBtnPrefill = document.getElementById('mur-prefill');
if(_murBtnPrefill) _murBtnPrefill.addEventListener('click', murPrefill);
var _murBtnReset = document.getElementById('mur-reset');
if(_murBtnReset) _murBtnReset.addEventListener('click', murReset);
