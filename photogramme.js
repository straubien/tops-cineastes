// ===========================================================================
//  JEU DU PHOTOGRAMME — TOPS / CINEASTES
// ===========================================================================
//
//  Une partie : quelqu'un depose des images de films, fixe une heure de
//  debut et de fin, et les autres ecrivent les titres le plus vite possible.
//
//  CE QUI GOUVERNE CE FICHIER, D'UN BOUT A L'AUTRE : LA FLUIDITE.
//  Dans ce jeu, une demi-seconde d'attente se paie au classement. D'ou :
//
//   * AUCUNE INTERROGATION EN BOUCLE. Le classement, les reponses a arbitrer
//     et les indices arrivent par Realtime (postgres_changes). Les smileys et
//     les presences passent par Broadcast, qui ne touche meme pas la base.
//
//   * L'HORLOGE EST CELLE DU SERVEUR. On mesure une fois l'ecart avec la
//     montre de l'appareil (jpSynchroniser) et on s'en sert partout. Sans
//     cela, un navigateur en avance de trois minutes afficherait un faux
//     compte a rebours — et surtout, deux joueurs ne verraient pas la meme
//     partie commencer au meme moment.
//
//   * LES IMAGES SONT PRECHARGEES. Des que les chemins sont lisibles (quinze
//     secondes avant le depart, par defaut), les dix images sont telechargees
//     et decodees en parallele. Passer d'un photogramme a l'autre ne fait
//     ensuite que changer la source d'une balise <img> deja en cache.
//
//   * L'AFFICHAGE EST OPTIMISTE. La reponse apparait a l'instant ou on appuie
//     sur Entree, puis se confirme. On ne regarde jamais un sablier.
//
//  CE QUE CE FICHIER NE SAIT PAS, ET NE DOIT PAS SAVOIR :
//  les titres attendus. Ils ne descendent jamais jusqu'ici. La verification
//  se fait dans Postgres (`jeu_repondre`), qui ne renvoie qu'un verdict.
//  Voir photogramme.sql pour le detail du dispositif.
// ===========================================================================


// ── 1. ÉTAT ────────────────────────────────────────────────────────────────

var JP_SB = tcCreateClient({ auth: { flowType: 'implicit', detectSessionInUrl: false } });

var JP_USER      = null;   // la session d'authentification
var JP_MOI       = null;   // la ligne `contributors` correspondante
var JP_DECALAGE  = 0;      // ecart entre l'horloge du serveur et celle d'ici (ms)
var JP_VUE       = '';     // vue affichee
var JP_FILTRE    = 'en_cours';
var JP_FILTRE_CHOISI = false;  // le visiteur a-t-il lui-meme touche un onglet ?
var JP_PARTIES   = [];     // les parties chargees pour la liste

var JP_PARTIE    = null;   // la partie ouverte
var JP_PHOTOS    = [];     // ses photogrammes, dans l'ordre
var JP_URLS      = {};     // photogramme_id -> adresse de l'image
var JP_MES       = {};     // photogramme_id -> { statut, texte, points }
var JP_INDICES   = {};     // photogramme_id -> [ { rang, texte } ]
var JP_SECRETS   = {};     // photogramme_id -> titre attendu (CRÉATEUR SEUL)
var JP_SCORES    = [];     // le classement
var JP_GENS      = {};     // contributor_id -> { display_name, avatar_url }
var JP_IDX       = 0;      // le photogramme regarde
var JP_CANAL     = null;   // le canal Realtime de la partie
var JP_HORLOGE   = null;   // le minuteur d'affichage du chrono
var JP_ETAT      = '';     // etat de la partie tel qu'affiche
var JP_PRECHARGE = false;
// Le plateau de jeu est-il deja monte pour cette partie ? Ce drapeau dit a
// jpPreparerJeu si elle travaille pour une ARRIVEE (placer le joueur sur un
// photogramme, lui donner le clavier) ou pour une simple remise a jour.
var JP_PLATEAU_PRET = false;
var JP_JETON     = 0;      // invalide les chargements d'une partie quittee
var JP_BROUILLON = null;   // la partie en cours de preparation dans le studio

// LE STUDIO N'EST PAS TOUJOURS CELUI DE QUELQU'UN QUI PREPARE. Un
// administrateur peut ouvrir la partie d'un autre pour la relire : images,
// titres attendus, variantes, indices, reglages. Il voit tout, il ne touche a
// rien. La base dit deja la meme chose — ses regles de securite laissent un
// administrateur LIRE la partie d'un autre, pas l'ecrire — et ce drapeau
// evite de lui montrer des boutons qui n'ecriraient rien.
var JP_STUDIO_LECTURE = false;

// ── CE QUE LA BASE SAIT FAIRE, OU NE SAIT PAS ENCORE ──────────────────────
// Le fichier SQL n° 8 apporte quatre choses : le titre anglais d'un
// photogramme, l'annulation d'un photogramme, la liste des propositions
// refusées et deux colonnes de plus dans « jeu_trouves ». Tant qu'il n'est
// pas passé dans Supabase, le jeu doit se comporter EXACTEMENT comme avant :
// on regarde donc une fois, au démarrage, ce qui existe, et chaque
// fonctionnalité nouvelle se tait d'elle-même si sa colonne manque.
var JP_SANS_TITRE_EN   = false;   // jeu_photogrammes_secret.titre_en
var JP_SANS_ANNULATION = false;   // jeu_photogrammes.annule_at
var JP_SANS_REFUS      = false;   // fonction jeu_refus()
var JP_SANS_INVITE     = false;   // contributors.invite (fichier SQL n° 9)

var JP_REFUS      = {};   // photogramme_id -> [ { nom, texte } ]  (point 4)
var JP_SOLUTIONS  = [];   // les solutions de la partie terminée (point 3)
var JP_STATS      = {};   // ses statistiques, par photogramme

var JP_SMILEYS = ['🙂', '😮', '😂', '🤯',
                  '❤️', '👏', '🔥', '😭'];

// Un seul <img> pour toute la partie : on ne fait que changer sa source.
// Creer une nouvelle balise a chaque photogramme provoquerait un recalcul de
// mise en page, donc un clignotement, a chaque fleche.
var JP_IMG = null;


// ── 2. L'HORLOGE DU SERVEUR ────────────────────────────────────────────────

// On demande l'heure au serveur et on retranche la moitie de l'aller-retour.
// L'approximation vaut quelques dizaines de millisecondes : sans commune
// mesure avec la derive d'une horloge d'appareil, qui se compte en minutes.
function jpSynchroniser(){
  var t0 = Date.now();
  return JP_SB.rpc('jeu_maintenant').then(function(res){
    if(!res || res.error || !res.data) return;
    var t1 = Date.now();
    var serveur = Date.parse(res.data);
    if(isNaN(serveur)) return;
    JP_DECALAGE = serveur + (t1 - t0) / 2 - t1;
  }, function(){ /* panne reseau : on garde l'horloge locale */ });
}

function jpMaintenant(){ return Date.now() + JP_DECALAGE; }

// L'onglet a dormi : son horloge a pu deriver pendant la mise en veille.
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'visible') jpSynchroniser();
});


// ── 3. PETITS OUTILS ───────────────────────────────────────────────────────

function jpEl(id){ return document.getElementById(id); }

function jpVider(el){ while(el && el.firstChild) el.removeChild(el.firstChild); }

// ── DONNER LE CLAVIER SANS FAIRE GLISSER LA PAGE ───────────────────────────
// Le navigateur amene de lui-meme dans la vue l'element qui prend le focus.
// Le champ de reponse etant SOUS l'image, chaque changement de photogramme
// faisait descendre la page d'un cran : on defilait la pellicule, et c'est
// toute la page qui glissait. « preventScroll » le lui interdit ; les rares
// navigateurs qui ignorent l'option retombent sur l'ancien comportement.
function jpFocus(el){
  if(!el) return;
  try{ el.focus({ preventScroll: true }); }
  catch(e){ el.focus(); }
}

// ── TACTILE OU NON ? ───────────────────────────────────────────────────────
// « pointer: coarse » est la question exacte : l'appareil designe-t-il avec
// quelque chose d'imprecis — un doigt — plutot qu'avec une souris ? C'est la
// meme question que posent deja deux blocs de photogramme.css, et c'est elle
// qui distingue une tablette d'un portable a ecran tactile : sur celui-ci, le
// pointeur principal reste la souris, donc « fine ».
//
// Interrogee a chaque appel, et non retenue une fois pour toutes : une
// tablette branchee sur un ecran peut changer d'avis en cours de partie.
function jpTactile(){
  try{
    return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }catch(e){ return false; }
}

// ── LE CLAVIER NE SE LEVE PLUS TOUT SEUL ───────────────────────────────────
// Sur tablette, le clavier virtuel occupe la moitie de l'ecran : le lever a
// l'ouverture de la partie et de nouveau a CHAQUE photogramme recouvrait
// justement l'image qu'il faut reconnaitre. Sur un appareil tactile, on
// attend donc que le joueur touche le champ lui-meme.
//
// Rien ne change a la souris : le champ prend le clavier comme avant, et
// c'est ce qui permet de taper un titre des l'arrivee sans viser.
function jpFocusReponse(){
  if(jpTactile()) return;
  jpFocus(jpEl('jp-reponse'));
}

// ── REJOUER UNE ANIMATION SUR UN ELEMENT QUI EXISTE DEJA ───────────────────
// Une animation CSS ne se rejoue pas si sa classe est deja posee : le chrono
// qui a battu a la seconde precedente ne rebattrait plus jamais. On la
// retire, on force le navigateur a en prendre acte, on la repose.
//
// `offsetWidth` est lu pour cela, et pour cela seulement : c'est la lecture
// qui oblige le navigateur a vider sa file de styles en attente. Elle coute
// un recalcul sur UN element — jamais plus d'une fois par seconde, et sur un
// element qui ne contient que du texte.
//
// Rien n'est teste ici sur « prefers-reduced-motion » : les classes posees
// portent aussi des teintes et des etats, et c'est la feuille de style qui
// decide, dans son bloc dedie, de retirer le seul mouvement.
function jpRejouer(el, classe){
  if(!el) return;
  el.classList.remove(classe);
  void el.offsetWidth;
  el.classList.add(classe);
}

// Ecrit du texte dans la zone lue par les lecteurs d'ecran. Tout ce qui se
// voit dans ce jeu doit aussi s'entendre : le verdict, le chrono qui
// s'epuise, un indice qui tombe.
function jpAnnoncer(msg){
  var el = jpEl('jp-annonce');
  if(el) el.textContent = msg;
}

// « 04:32 », « 1 h 12 », « 3 j 4 h » selon l'ordre de grandeur.
function jpDuree(ms){
  if(ms < 0) ms = 0;
  var s = Math.floor(ms / 1000);
  var j = Math.floor(s / 86400);
  var h = Math.floor((s % 86400) / 3600);
  var m = Math.floor((s % 3600) / 60);
  var r = s % 60;
  if(j > 0) return j + ' ' + t('jp_u_jour') + ' ' + h + ' ' + t('jp_u_heure');
  if(h > 0) return h + ' ' + t('jp_u_heure') + ' ' + (m < 10 ? '0' : '') + m;
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

// « 42 s », « 3 min 07 » — le temps mis pour trouver.
function jpChrono(ms){
  var s = Math.round(ms / 1000);
  if(s < 60) return s + ' ' + t('jp_u_sec');
  var m = Math.floor(s / 60);
  var r = s % 60;
  return m + ' ' + t('jp_u_min') + ' ' + (r < 10 ? '0' : '') + r;
}

// ── LA LANGUE DU VISITEUR, ET LE TITRE QU'ELLE APPELLE ────────────────────
// Un cinéphile qui lit le site en anglais n'a rien à faire du titre français
// d'un film qu'il connaît sous son titre anglais. Dès que la fiche porte un
// titre anglais — rempli à la main dans le studio, ou par TMDB — c'est
// celui-là qui s'affiche, partout : la bande sous l'image, l'agrandissement,
// le journal des films trouvés et les solutions de fin de partie.
//
// En français, et partout où la fiche n'a pas de titre anglais, rien ne
// change : c'est le titre attendu qui s'affiche, comme avant.
function jpLangue(){
  try{ return localStorage.getItem('tc-lang') === 'en' ? 'en' : 'fr'; }
  catch(e){ return 'fr'; }
}

function jpTitre(fr, en){
  var a = (fr || '').trim();
  var b = (en || '').trim();
  return (jpLangue() === 'en' && b) ? b : a;
}

function jpAlerte(id, msg, genre){
  var el = jpEl(id);
  if(!el) return;
  el.textContent = msg || '';
  el.className = 'jp-alerte' + (genre ? ' jp-alerte-' + genre : '') + (msg ? '' : ' jp-alerte-cache');
}

// Message d'erreur lisible. `friendlyError` (utils.js) traduit deja les
// pannes reseau ; on garde le message de la base pour le reste, parce que
// « La partie est terminee » en dit plus que « une erreur est survenue ».
function jpErreur(err){
  if(!err) return t('jp_err_inconnue');
  if(tcIsAuthError && tcIsAuthError(err)){ tcNotifyAuthExpired(); return t('jp_err_session'); }
  var msg = err.message || String(err);
  if(tcIsTransientNetworkError(err)) return friendlyError(err);
  return msg;
}

// Etat d'une partie, calcule ICI a partir de l'horloge du serveur. La base
// applique exactement la meme regle (fonction `jeu_etat`) : les deux ne
// peuvent donc pas diverger.
function jpEtat(p){
  if(!p) return '';
  if(p.annulee) return 'annulee';
  if(!p.publiee) return 'brouillon';
  var n = jpMaintenant();
  var fin = Date.parse(p.cloture_at || p.fin_at);
  var debut = Date.parse(p.debut_at);
  if(n >= fin) return 'terminee';
  if(n >= debut) return 'en_cours';
  if(n >= debut - (p.preroll_secondes || 0) * 1000) return 'preroll';
  return 'a_venir';
}

function jpPastille(gens, grande){
  var d = document.createElement('div');
  d.className = 'jp-pastille';
  var nom = (gens && gens.display_name) || '?';
  if(gens && gens.avatar_url){
    var img = document.createElement('img');
    img.src = gens.avatar_url;
    img.alt = '';
    img.loading = 'lazy';
    d.appendChild(img);
  } else {
    d.textContent = getInitiales(nom);
  }
  if(grande) d.style.width = d.style.height = grande + 'px';
  return d;
}

// Identifiant aleatoire pour un nom de fichier. C'est lui qui rend l'adresse
// d'une image indevinable : le reste du chemin (cinephile, partie) est connu.
function jpAlea(){
  try{
    var a = new Uint8Array(16);
    crypto.getRandomValues(a);
    var s = '';
    for(var i = 0; i < a.length; i++) s += (a[i] + 0x100).toString(16).slice(1);
    return s;
  }catch(e){
    return String(Date.now()) + Math.random().toString(36).slice(2, 14);
  }
}

// Une date ISO vers la valeur attendue par <input type="datetime-local">,
// dans le fuseau de l'appareil.
function jpVersChamp(iso){
  var d = iso ? new Date(iso) : new Date();
  if(isNaN(d.getTime())) d = new Date();
  function p(n){ return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
       + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function jpDepuisChamp(v){
  if(!v) return null;
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}


// ── 4. AUTHENTIFICATION ────────────────────────────────────────────────────

function jpConnecte(){ return !!(JP_USER && JP_MOI); }

// ── QUI EST UN INVITE, ET POURQUOI LE RESTE DU FICHIER L'IGNORE ───────────
//
// Un invite, c'est une session anonyme de Supabase doublee d'une fiche
// `contributors` marquee `invite` — celle que cree `jeu_invite_creer`.
// Autrement dit : JP_USER et JP_MOI sont tous les deux la, exactement comme
// pour un cinephile inscrit.
//
// C'EST VOULU, ET C'EST TOUT LE DISPOSITIF. `jpConnecte()` repond vrai pour
// un invite, si bien que la partie, le classement, le direct, le compteur du
// bandeau, les pastilles de la pellicule et l'arbitrage du createur
// fonctionnent pour lui SANS QU'UNE SEULE LIGNE DU JEU AIT ETE TOUCHEE.
//
// Trois choses seulement le distinguent, et elles sont toutes les trois
// verrouillees dans la base, pas ici :
//   * il ne cree pas de partie (politique d'ecriture de `jeu_sessions`) ;
//   * sa fiche est gelee, il ne peut donc pas se renommer ni se promouvoir ;
//   * sans `json_name`, il n'apparait nulle part ailleurs sur le site.
function jpInvite(){ return !!(JP_USER && JP_USER.is_anonymous); }

// Un compte en bonne et due forme. C'est ce que le studio exige, et lui seul.
function jpInscrit(){ return jpConnecte() && !jpInvite(); }

// Administrateur du site (colonne `is_admin` de `contributors`, deja chargee
// avec la fiche). C'est exactement la notion dont la base se sert, sous le
// nom de `tc_est_admin()`, pour ouvrir la lecture des parties des autres.
function jpSuisAdmin(){ return !!(JP_MOI && JP_MOI.is_admin); }

function jpMajEntete(){
  // Les entrees du site suivent le COMPTE, pas la partie : un invite joue sous
  // un pseudo, mais n'a ni tops ni profil. Un inscrit a le meme en-tete que
  // partout ailleurs ; un invite voit « Vous jouez en tant que » et « Quitter ».
  tcEnteteMembre(jpInscrit() ? { nom: JP_MOI.display_name, avatar: JP_MOI.avatar_url || null, admin: JP_MOI.is_admin } : null);
  var invite = jpConnecte() && jpInvite(), hu = jpEl('header-user');
  if(invite) jpEl('header-name').textContent = formatContribNamePlain(JP_MOI.display_name);
  hu.style.display = jpEl('btn-logout').style.display = invite ? '' : 'none';
  hu.classList.toggle('connected', !!invite);
  // ATTENTION AU NOM : « jp-invite-connexion », c'est l'INVITATION a se
  // connecter affichee en haut de la liste des parties. Rien a voir avec les
  // invites du jeu — sinon qu'elle doit maintenant les mentionner.
  var inv = jpEl('jp-invite-connexion');
  if(inv){
    inv.style.display = jpConnecte() ? 'none' : '';
    var cleInv = JP_SANS_INVITE ? 'jp_invite_connexion' : 'jp_invite_connexion_ouvert';
    inv.setAttribute('data-i18n', cleInv);
    inv.textContent = t(cleInv);
  }
  var om = jpEl('jp-onglet-miennes');
  if(om) om.style.display = jpInscrit() ? '' : 'none';
  // Preparer une partie demande un compte : le bouton disparait pour un
  // invite plutot que de le mener a un refus.
  var cr = jpEl('jp-btn-creer');
  if(cr) cr.style.display = jpInvite() ? 'none' : '';
}

// Charge la fiche `contributors` du compte connecte. Un compte sans fiche
// (PGRST116) est un cas legitime : on laisse la page en lecture seule plutot
// que d'afficher une panne.
function jpChargerMoi(){
  if(!JP_USER) { JP_MOI = null; return Promise.resolve(); }
  return tcWithRetryTimeout(function(){
    return JP_SB.from('contributors').select(TC_CONTRIB_COLONNES).eq('auth_id', JP_USER.id).single();
  }).then(function(r){
    if(r && r.error && r.error.code !== 'PGRST116') throw tcSbError(r.error, 'contributors/photogramme');
    JP_MOI = (r && r.data) || null;
    if(JP_MOI) JP_GENS[String(JP_MOI.id)] = JP_MOI;
    // Une visite de plus au journal des connexions (cf. utils.js) : sans cet
    // appel, un cinephile qui ne vient que pour jouer n'apparaitrait nulle
    // part dans le palmares d'activite du back-office.
    //
    // Un invite n'y entre pas : ce journal compte les connexions des
    // cinephiles inscrits, et une centaine de passages anonymes y noieraient
    // ce qu'il sert a lire.
    if(JP_MOI && !jpInvite()) tcJournalConnexion(JP_SB);
  }).catch(function(e){
    console.error('photogramme : profil illisible', e);
    JP_MOI = null;
  });
}

// Realtime applique la RLS a partir du jeton porte par la connexion : sans
// ce rappel, un createur ne recevrait pas en direct les reponses a arbitrer,
// que seule sa session a le droit de lire.
function jpAuthRealtime(session){
  try{
    if(JP_SB.realtime && typeof JP_SB.realtime.setAuth === 'function'){
      JP_SB.realtime.setAuth(session ? session.access_token : null);
    }
  }catch(e){ /* version de la bibliotheque sans cette methode */ }
}


// ── 4 bis. JOUER EN INVITE ─────────────────────────────────────────────────
//
//  CE QUE CECI RESOUT : quelqu'un a qui l'on envoie le lien d'une partie, et
//  qui n'a pas de compte sur le site, se heurtait a un ecran de connexion
//  pendant que les autres jouaient. Il peut desormais choisir un pseudo et
//  entrer, en deux gestes.
//
//  L'ENCHAINEMENT, ET POURQUOI IL EST DANS CET ORDRE :
//
//    1. `signInAnonymously()` — Supabase ouvre une session anonyme. Le
//       visiteur devient quelqu'un, mais encore personne : il a un identifiant
//       d'authentification, pas de fiche.
//    2. `jeu_invite_creer(pseudo)` — la base cree sa fiche `contributors`,
//       marquee « invite » et sans `json_name`. C'est elle, et elle seule,
//       qui verifie le pseudo : ce qui est controle ici ne sert qu'a repondre
//       tout de suite, sans aller-retour.
//    3. `jpChargerMoi()` — la page relit la fiche, et a partir de cet
//       instant l'invite est un joueur comme un autre.
//
//  SI LA DEUXIEME ETAPE ECHOUE (pseudo deja pris, fichier SQL n° 9 pas
//  encore passe), ON REFERME LA PREMIERE. Laisser trainer une session
//  anonyme sans fiche donnerait un visiteur a demi connecte, que l'entete
//  afficherait sans nom et que le jeu refuserait sans le dire.

// Vrai le temps que les trois etapes s'enchainent. Entre la premiere et la
// troisieme, Supabase emet « SIGNED_IN » : sans ce drapeau, le gestionnaire
// d'en bas conclurait que ce visiteur n'a pas de fiche et le renverrait a la
// liste des parties au milieu de son inscription.
var JP_INVITE_EN_COURS = false;

// Les memes regles que `jeu_invite_creer`, cote page : repondre sans attendre
// le reseau. LA BASE RESTE L'ARBITRE — ceci ne fait que devancer sa reponse.
// Le nettoyage du pseudo, identique a celui de `jeu_invite_creer` : espaces
// multiples ramenes a un seul, et APOSTROPHE TYPOGRAPHIQUE (’) ramenee a
// l'apostrophe droite. Ce dernier point n'est pas un detail : c'est celle
// que posent les telephones et les correcteurs automatiques, et « O’Hara »
// se serait fait refuser sans que personne comprenne pourquoi.
function jpNettoyerPseudo(p){
  return String(p || '').replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
}

function jpPseudoErreur(pseudo){
  if(pseudo.length < 2)  return t('jp_invite_err_court');
  if(pseudo.length > 32) return t('jp_invite_err_long');
  if(!/^[0-9A-Za-zÀ-ÖØ-öø-ÿ '\-.]+$/.test(pseudo)) return t('jp_invite_err_signes');
  if(!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(pseudo))            return t('jp_invite_err_lettre');
  return '';
}

function jpInviteEtat(msg){
  var el = jpEl('jp-invite-erreur');
  if(!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? '' : 'none';
  if(msg) jpAnnoncer(msg);
}

// Le message de la base est deja en clair et deja juste (« Ce pseudo est
// deja pris. ») : on le montre tel quel. On ne traduit que les deux pannes
// qu'elle ne peut pas nommer, parce qu'elles sont en amont d'elle.
function jpInviteErreurLisible(e){
  var m = (e && (e.message || e.error_description || e.msg)) || '';
  var code = (e && e.code) || '';
  if(code === 'PGRST202' || /Could not find the function/i.test(m)){
    console.warn('photogramme : la fonction « jeu_invite_creer » est absente de la base. '
      + 'Passez le fichier A-FAIRE-DANS-SUPABASE-9.sql dans Supabase pour que les '
      + 'invites puissent jouer. Message de la base : ' + m);
    return t('jp_invite_err_base');
  }
  if(/anonymous/i.test(m) && /disabled|not enabled/i.test(m)){
    console.warn('photogramme : les connexions anonymes sont desactivees dans Supabase. '
      + 'Tableau de bord > Authentication > Sign In / Providers > Anonymous sign-ins. '
      + 'Message de la base : ' + m);
    return t('jp_invite_err_anonyme');
  }
  return m || t('jp_invite_err_inconnue');
}

function jpInviterJouer(){
  if(JP_INVITE_EN_COURS) return;
  var champ  = jpEl('jp-invite-pseudo');
  var bouton = jpEl('jp-invite-btn');
  if(!champ) return;

  // Le meme nettoyage que la base, et pour la meme raison : sans lui,
  // « Jean   Luc » passerait le controle d'ici et se verrait refuser par
  // celui de la-bas, pour un motif invisible a l'oeil.
  var pseudo = jpNettoyerPseudo(champ.value);
  var erreur = jpPseudoErreur(pseudo);
  if(erreur){ jpInviteEtat(erreur); champ.focus(); return; }

  JP_INVITE_EN_COURS = true;
  jpInviteEtat('');
  if(bouton){ bouton.disabled = true; bouton.textContent = t('jp_invite_entree'); }
  champ.disabled = true;

  function rendreLaMain(msg){
    JP_INVITE_EN_COURS = false;
    if(bouton){ bouton.disabled = false; bouton.textContent = t('jp_invite_btn'); }
    champ.disabled = false;
    jpInviteEtat(msg);
    champ.focus();
  }

  // On referme la session anonyme avant de rendre la main : voir plus haut.
  function renoncer(e){
    var msg = jpInviteErreurLisible(e);
    JP_INVITE_EN_COURS = false;   // avant signOut, pour que SIGNED_OUT soit entendu
    JP_SB.auth.signOut().then(function(){ rendreLaMain(msg); },
                              function(){ rendreLaMain(msg); });
  }

  JP_SB.auth.signInAnonymously().then(function(r){
    if(r && r.error) throw r.error;
    JP_USER = (r && r.data && r.data.user) || JP_USER;
    jpAuthRealtime(r && r.data && r.data.session);
    return tcWithRetryTimeout(function(){
      return JP_SB.rpc('jeu_invite_creer', { p_pseudo: pseudo });
    }, { retries: 0, timeoutMs: 12000 });
  }).then(function(r){
    if(r && r.error) throw r.error;
    return jpChargerMoi();
  }).then(function(){
    if(!JP_MOI) throw new Error(t('jp_invite_err_inconnue'));
    // Le pseudo est garde pour la prochaine visite. La session anonyme est
    // elle aussi conservee par Supabase : ce memento ne sert donc qu'au cas
    // ou elle aurait expire, pour n'avoir pas a le retaper.
    //
    // ON N'ECRIT PAS « tc-display-name », ET C'EST VOULU : cette clef-la est
    // le memo du site entier, celui dont l'entete de l'Index tire le nom du
    // cinephile connecte. Un invite n'est connecte a rien hors du jeu.
    try{ localStorage.setItem('tc-jp-pseudo', JP_MOI.display_name); }catch(e){}

    JP_INVITE_EN_COURS = false;
    if(bouton){ bouton.disabled = false; bouton.textContent = t('jp_invite_btn'); }
    champ.disabled = false;
    champ.value = '';
    jpInviteEtat('');

    jpMajEntete();
    // Le canal du direct a pu etre ouvert avant qu'on sache qui regarde.
    jpRebrancherDirect();

    // Retour la ou l'invite voulait aller — la partie dont il a suivi le
    // lien, le plus souvent. `jpRouter` la rouvre alors avec son identite,
    // et non plus en simple spectateur.
    var vers = JP_RETOUR || '#parties';
    JP_RETOUR = '';
    jpAller(vers);
  }).catch(function(e){
    renoncer(e);
  });
}

// L'ecran de connexion ne dit pas la meme chose selon qui l'atteint, et il a
// desormais deux moities. On regle les deux ici, en un seul endroit.
function jpMajVueConnexion(){
  var bloc = jpEl('jp-invite-bloc');
  // Pas de bloc « invite » si la base ne sait pas encore les accueillir, ni
  // pour quelqu'un qui est deja entre d'une facon ou d'une autre.
  if(bloc) bloc.style.display = (JP_SANS_INVITE || jpConnecte()) ? 'none' : '';

  // Un invite arrive ici pour une seule raison : il a voulu preparer une
  // partie. On le lui dit, plutot que de lui montrer un formulaire de
  // connexion sans explication.
  var note = jpEl('jp-connexion-studio');
  if(note) note.style.display = jpInvite() ? '' : 'none';

  var sous = jpEl('jp-connexion-sous');
  if(sous){
    var cle = jpInvite() ? 'jp_connexion_sub_invite'
            : (JP_SANS_INVITE ? 'jp_connexion_sub' : 'jp_connexion_sub_ouvert');
    sous.setAttribute('data-i18n', cle);
    sous.textContent = t(cle);
  }

  // Le pseudo de la derniere fois, s'il y en a eu une.
  var champ = jpEl('jp-invite-pseudo');
  if(champ && !champ.value){
    try{ champ.value = localStorage.getItem('tc-jp-pseudo') || ''; }catch(e){}
  }
  jpInviteEtat('');
}


// ── 5. ROUTAGE ─────────────────────────────────────────────────────────────

var JP_VUES = ['parties', 'connexion', 'studio', 'jeu', 'resultats'];

// Libelle de chaque etat. Table explicite plutot que 'jp_etat_' + etat :
// une cle construite par concatenation echappe au controle de traduction,
// qui ne verrait passer qu'un prefixe. Ici, chaque cle est ecrite en clair.
var JP_LIBELLE_ETAT = {
  brouillon: 'jp_etat_brouillon',
  a_venir:   'jp_etat_a_venir',
  preroll:   'jp_etat_preroll',
  en_cours:  'jp_etat_en_cours',
  terminee:  'jp_etat_terminee',
  annulee:   'jp_etat_annulee'
};

function jpAfficher(vue){
  JP_VUE = vue;
  JP_VUES.forEach(function(v){
    var el = jpEl('jp-vue-' + v);
    if(el) el.classList.toggle('jp-visible', v === vue);
  });
  var ch = jpEl('jp-chargement');
  if(ch) ch.style.display = 'none';
  jpMajMode();
  window.scrollTo(0, 0);
}

// ── LE TELEPHONE PENDANT LA PARTIE ─────────────────────────────────────────
// Deux classes sur <body>, et tout le reste est dans photogramme.css :
//
//   * « jp-partie »  : la partie tourne. Sur un petit ecran, l'en-tete du site
//     s'efface et l'image prend sa place.
//   * « jp-clavier » : le joueur ecrit. Le clavier d'un iPhone RECOUVRE la page
//     sans la redimensionner : l'image passait dessous. Le plateau se cale donc
//     exactement sur la partie encore visible de l'ecran, que le navigateur
//     donne par « visualViewport ».
function jpPetitEcran(){
  try{
    return window.matchMedia('(max-width: 680px), (pointer: coarse) and (max-height: 500px)').matches;
  }catch(e){ return false; }
}

var JP_VUE_MIN = 0;   // la plus petite hauteur vue depuis que le champ est ouvert

function jpMajMode(){
  var joue = JP_VUE === 'jeu' && JP_ETAT === 'en_cours';
  var ecrit = joue && !!window.visualViewport && jpTactile() && jpPetitEcran()
    && document.activeElement === jpEl('jp-reponse') && !jpEl('jp-reponse').disabled;
  document.body.classList.toggle('jp-partie', joue);
  document.body.classList.toggle('jp-clavier', ecrit);
  if(!ecrit){ JP_VUE_MIN = 0; return; }
  var vv = window.visualViewport;
  // Android peut refermer le clavier sans quitter le champ : la hauteur est
  // revenue, on rend alors la page entiere avec sa pellicule.
  JP_VUE_MIN = Math.min(JP_VUE_MIN || vv.height, vv.height);
  if(vv.height - JP_VUE_MIN > 150){ JP_VUE_MIN = 0; jpEl('jp-reponse').blur(); return; }
  document.body.style.setProperty('--jp-vue-haut', Math.round(vv.offsetTop) + 'px');
  document.body.style.setProperty('--jp-vue-hauteur', Math.round(vv.height) + 'px');
}

function jpClavierOuvert(){ return document.body.classList.contains('jp-clavier'); }

function jpAller(ancre){
  if(location.hash === ancre) jpRouter();
  else location.hash = ancre;
}

function jpRouter(){
  var h = location.hash.replace(/^#/, '');

  // On quitte une partie : on coupe le canal et le minuteur, sinon ils
  // continueraient a tourner dans le vide.
  if(h.indexOf('partie/') !== 0) jpQuitterPartie();

  if(h === '' || h === 'parties'){ jpAfficher('parties'); jpChargerParties(); return; }
  if(h === 'connexion'){ jpAfficher('connexion'); jpMajVueConnexion(); return; }
  if(h === 'creer'){ jpOuvrirStudio(null); return; }
  if(h.indexOf('studio/') === 0){ jpOuvrirStudio(h.slice(7)); return; }
  if(h.indexOf('partie/') === 0){ jpOuvrirPartie(h.slice(7)); return; }
  jpAller('#parties');
}

window.addEventListener('hashchange', jpRouter);

// Garde l'adresse en cas de connexion necessaire, pour y revenir apres.
var JP_RETOUR = '';

// ── DEUX PORTES, ET NON PLUS UNE ──────────────────────────────────────────
//
// `jpExigeConnexion` gardait tout : jouer comme preparer. Elle ne garde plus
// que ce qui demande un VRAI COMPTE — le studio, et lui seul : deposer des
// images et ecrire les titres attendus, c'est produire du contenu sur le
// site. Un invite qui l'atteindrait est renvoye a l'ecran de connexion, ou
// un mot lui dit pourquoi.
function jpExigeConnexion(){
  if(jpInscrit()) return true;
  JP_RETOUR = location.hash || '#parties';
  jpAller('#connexion');
  return false;
}

// Et celle-ci garde le JEU : un pseudo suffit. Elle est la porte de
// `jpRepondre` et de `jpDire`.
function jpExigeJoueur(){
  if(jpConnecte()) return true;
  JP_RETOUR = location.hash || '#parties';
  jpAller('#connexion');
  return false;
}


// ── 6. LA LISTE DES PARTIES ────────────────────────────────────────────────

var JP_COLONNES_PARTIE =
  'id,code,titre,description,createur_id,debut_at,fin_at,cloture_at,publiee,annulee,'
  + 'essais_max,preroll_secondes,classement_live,points_base,bonus_vitesse_max,tolerance_fautes,'
  + 'cloture_manuelle,indice_demi,created_at';

// La colonne « cloture_manuelle » arrive avec le fichier SQL n° 6. Si les
// fichiers du site sont poses AVANT que ce fichier soit passe dans Supabase,
// chaque lecture de partie echouerait sur « column does not exist » et la
// page resterait desesperement vide. On regarde donc une fois, au demarrage,
// si la colonne est la ; sinon on s'en passe, la cloture a la main est
// simplement indisponible, et la console dit pourquoi.
var JP_SANS_CLOTURE_MANUELLE = false;
// Meme precaution pour « indice_demi », qui arrive avec le fichier SQL n° 7.
var JP_SANS_INDICE_DEMI = false;

// Les colonnes lues sur une fiche de photogramme. « titre_en » arrive avec
// le fichier SQL n° 8 : on la retire de la liste si la base ne l'a pas,
// faute de quoi CHAQUE lecture de fiche echouerait.
var JP_COLONNES_SECRET =
  'photogramme_id,titre_attendu,titre_original,titre_en,realisateur,variantes,indices';
// Pendant la partie, l'animateur n'a besoin que de ceci : le titre attendu
// pour arbitrer, le titre anglais pour la bande, les indices pour ses
// boutons. On ne descend pas les variantes, qui ne servent qu'au studio.
var JP_COLONNES_SECRET_JEU = 'photogramme_id,titre_attendu,titre_en,realisateur,indices';

function jpVerifierColonnes(){
  return Promise.all([
    JP_SB.from('jeu_sessions').select('cloture_manuelle').limit(1).then(function(r){
      if(!r || !r.error) return;
      JP_SANS_CLOTURE_MANUELLE = true;
      JP_COLONNES_PARTIE = JP_COLONNES_PARTIE.replace('cloture_manuelle,', '');
      var ligne = jpEl('jp-f-manuelle');
      if(ligne && ligne.parentNode) ligne.parentNode.style.display = 'none';
      console.warn('photogramme : la colonne « cloture_manuelle » est absente de la base. '
        + 'Passez le fichier A-FAIRE-DANS-SUPABASE-6.sql dans Supabase pour activer la '
        + 'cloture a la main. Message de la base : ' + (r.error.message || ''));
    }, function(){}),
    JP_SB.from('jeu_sessions').select('indice_demi').limit(1).then(function(r){
      if(!r || !r.error) return;
      JP_SANS_INDICE_DEMI = true;
      JP_COLONNES_PARTIE = JP_COLONNES_PARTIE.replace('indice_demi,', '');
      var ligne = jpEl('jp-ligne-indice-demi');
      if(ligne) ligne.style.display = 'none';
      var aide = ligne && ligne.nextElementSibling;
      if(aide && aide.className === 'jp-aide') aide.style.display = 'none';
      console.warn('photogramme : la colonne « indice_demi » est absente de la base. '
        + 'Passez le fichier A-FAIRE-DANS-SUPABASE-7.sql dans Supabase pour activer le '
        + 'demi-point apres un indice. Message de la base : ' + (r.error.message || ''));
    }, function(){}),
    JP_SB.from('jeu_photogrammes_secret').select('titre_en').limit(1).then(function(r){
      if(!r || !r.error) return;
      JP_SANS_TITRE_EN = true;
      JP_COLONNES_SECRET     = JP_COLONNES_SECRET.replace('titre_en,', '');
      JP_COLONNES_SECRET_JEU = JP_COLONNES_SECRET_JEU.replace('titre_en,', '');
      console.warn('photogramme : la colonne « titre_en » est absente de la base. '
        + 'Passez le fichier A-FAIRE-DANS-SUPABASE-8.sql dans Supabase pour que les '
        + 'titres s\'affichent en anglais sur la version anglaise du site. '
        + 'Message de la base : ' + (r.error.message || ''));
    }, function(){}),
    // La colonne « invite » arrive avec le fichier SQL n° 9. Tant qu'elle
    // n'est pas la, la fonction « jeu_invite_creer » n'existe pas non plus :
    // on cache la moitie « invite » de l'ecran de connexion plutot que
    // d'offrir un bouton qui ne pourrait qu'echouer. Le jeu reste, pour
    // tout le reste, exactement ce qu'il etait.
    JP_SB.from('contributors').select('invite').limit(1).then(function(r){
      if(!r || !r.error) return;
      JP_SANS_INVITE = true;
      console.warn('photogramme : la colonne « invite » est absente de la base. '
        + 'Passez le fichier A-FAIRE-DANS-SUPABASE-9.sql dans Supabase (et activez '
        + '« Anonymous sign-ins » dans Authentication > Sign In / Providers) pour que '
        + 'les cinephiles sans compte puissent jouer. Message de la base : '
        + (r.error.message || ''));
    }, function(){}),
    JP_SB.from('jeu_photogrammes').select('annule_at').limit(1).then(function(r){
      if(!r || !r.error) return;
      JP_SANS_ANNULATION = true;
      console.warn('photogramme : la colonne « annule_at » est absente de la base. '
        + 'Passez le fichier A-FAIRE-DANS-SUPABASE-8.sql dans Supabase pour pouvoir '
        + 'annuler un photogramme validé par erreur. Message de la base : '
        + (r.error.message || ''));
    }, function(){})
  ]);
}

function jpChargerParties(){
  var liste = jpEl('jp-liste');
  if(!liste) return Promise.resolve();
  if(!JP_PARTIES.length) liste.innerHTML = '<p class="jp-attente">' + escapeHtml(t('jp_chargement')) + '</p>';

  return tcWithRetryTimeout(function(){
    return JP_SB.from('jeu_sessions').select(JP_COLONNES_PARTIE)
             .order('debut_at', { ascending: false }).limit(120);
  }).then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_sessions');
    JP_PARTIES = (r && r.data) || [];
    var ids = [];
    JP_PARTIES.forEach(function(p){ if(ids.indexOf(p.createur_id) === -1) ids.push(p.createur_id); });
    return Promise.all([jpChargerGens(ids), jpChargerCouvertures()]);
  }).then(function(){
    jpRendreParties();
  }).catch(function(e){
    liste.innerHTML = '<p class="jp-vide">' + escapeHtml(jpErreur(e)) + '</p>';
  });
}

// L'image des parties jouees : leur premier photogramme, en une seule requete.
// Seulement les parties TERMINEES — avant, une image en dirait trop —, et
// seulement celles qu'on ne connait pas encore : la liste se relit toutes les
// trente secondes. Sans image, la carte garde son texte.
var JP_COUVERTURES = {};
function jpChargerCouvertures(){
  var ids = JP_PARTIES.filter(function(p){
    return jpEtat(p) === 'terminee' && JP_COUVERTURES[String(p.id)] === undefined;
  }).map(function(p){ return p.id; });
  if(!ids.length) return Promise.resolve();
  return JP_SB.from('jeu_photogrammes').select('session_id,image_path')
           .in('session_id', ids).eq('position', 1).then(function(r){
    if(!r || r.error) return;
    ids.forEach(function(id){ JP_COUVERTURES[String(id)] = ''; });
    (r.data || []).forEach(function(ph){ JP_COUVERTURES[String(ph.session_id)] = jpUrlImage(ph.image_path); });
  }, function(){});
}

// Les noms et avatars, en une seule requete pour toute la page.
function jpChargerGens(ids){
  var manquants = ids.filter(function(id){ return id && !JP_GENS[String(id)]; });
  if(!manquants.length) return Promise.resolve();
  return JP_SB.from('contributors').select('id,display_name,avatar_url,json_name')
           .in('id', manquants).then(function(r){
    ((r && r.data) || []).forEach(function(c){ JP_GENS[String(c.id)] = c; });
  }, function(){ /* sans nom, on affichera les initiales */ });
}

function jpRendreParties(){
  var liste = jpEl('jp-liste');
  var vide  = jpEl('jp-liste-vide');
  if(!liste) return;

  var paquets = { en_cours: [], a_venir: [], terminee: [], miennes: [] };
  JP_PARTIES.forEach(function(p){
    var e = jpEtat(p);
    if(JP_MOI && String(p.createur_id) === String(JP_MOI.id)) paquets.miennes.push(p);
    if(e === 'en_cours' || e === 'preroll') paquets.en_cours.push(p);
    else if(e === 'a_venir') paquets.a_venir.push(p);
    else if(e === 'terminee') paquets.terminee.push(p);
  });
  // Les parties a venir se lisent de la plus proche a la plus lointaine.
  paquets.a_venir.sort(function(a, b){ return Date.parse(a.debut_at) - Date.parse(b.debut_at); });

  // ON OUVRE SUR UN ONGLET QUI A QUELQUE CHOSE A MONTRER. Entre deux parties,
  // « En cours » est vide : on arrivait devant une page blanche pendant que les
  // parties jouees attendaient dans l'onglet d'a cote. Des que le visiteur
  // choisit un onglet lui-meme, on n'y touche plus.
  if(!JP_FILTRE_CHOISI){
    JP_FILTRE = ['en_cours', 'a_venir', 'terminee'].filter(function(k){ return paquets[k].length; })[0] || 'en_cours';
  }

  ['en_cours', 'a_venir', 'terminee', 'miennes'].forEach(function(k){
    var c = jpEl('jp-compte-' + k);
    if(c) c.textContent = paquets[k].length || '';
    var o = jpEl('jp-onglet-' + k);
    if(o) o.setAttribute('aria-selected', k === JP_FILTRE ? 'true' : 'false');
  });

  var lot = paquets[JP_FILTRE] || [];
  jpVider(liste);
  lot.forEach(function(p){ liste.appendChild(jpCarte(p)); });
  if(vide) vide.style.display = lot.length ? 'none' : '';
}

function jpCarte(p){
  var etat = jpEtat(p);
  // Un <div> activable, et non un <button> : la carte accueille maintenant
  // un vrai bouton « Gerer », et un bouton dans un bouton n'est pas du HTML
  // valide (les navigateurs le reparent n'importe comment). tcRendreActivable
  // (utils.js) lui rend le clavier, exactement comme aux lignes de l'index.
  var el = document.createElement('div');
  el.className = 'jp-carte jp-carte-' + etat;

  if(etat === 'terminee' && JP_COUVERTURES[String(p.id)]){
    var couv = document.createElement('img');
    couv.className = 'jp-carte-image';
    couv.alt = '';
    couv.loading = 'lazy';
    couv.decoding = 'async';
    couv.addEventListener('error', function(){ this.remove(); });
    couv.src = JP_COUVERTURES[String(p.id)];
    el.appendChild(couv);
  }

  var h = document.createElement('h3');
  h.className = 'jp-carte-titre';
  h.textContent = p.titre;
  el.appendChild(h);

  var meta = document.createElement('p');
  meta.className = 'jp-carte-meta';
  if((etat === 'en_cours' || etat === 'preroll') && p.cloture_manuelle && !p.cloture_at){
    // Pas d'heure de fin annoncee : on ne peut pas dire « finit dans ».
    meta.innerHTML = '<strong>' + escapeHtml(t('jp_sans_fin')) + '</strong>';
  } else if(etat === 'en_cours' || etat === 'preroll'){
    meta.innerHTML = '<strong>' + escapeHtml(t('jp_fin_dans')) + ' '
      + escapeHtml(jpDuree(Date.parse(p.cloture_at || p.fin_at) - jpMaintenant())) + '</strong>';
  } else if(etat === 'a_venir'){
    meta.innerHTML = escapeHtml(t('jp_depart')) + ' <strong>' + escapeHtml(tcDateHeure(p.debut_at)) + '</strong>';
  } else if(etat === 'terminee'){
    meta.textContent = t('jp_jouee_le') + ' ' + tcDateHeure(p.debut_at);
  } else {
    meta.textContent = t('jp_depart') + ' ' + tcDateHeure(p.debut_at);
  }
  el.appendChild(meta);

  if(p.description){
    var d = document.createElement('p');
    d.className = 'jp-carte-meta jp-carte-desc';
    d.textContent = p.description.length > 130 ? p.description.slice(0, 130) + '…' : p.description;
    el.appendChild(d);
  }

  var pied = document.createElement('div');
  pied.className = 'jp-carte-pied';
  var aut = document.createElement('div');
  aut.className = 'jp-carte-auteur';
  var gens = JP_GENS[String(p.createur_id)];
  aut.appendChild(jpPastille(gens));
  var nom = document.createElement('span');
  nom.textContent = gens ? formatContribNamePlain(gens.display_name) : '…';
  aut.appendChild(nom);
  pied.appendChild(aut);

  var badge = document.createElement('span');
  badge.className = 'jp-etat jp-etat-' + etat;
  badge.textContent = t(JP_LIBELLE_ETAT[etat] || 'jp_etat_a_venir');
  pied.appendChild(badge);
  el.appendChild(pied);

  // Le createur retrouve sa partie, quel que soit son etat : c'est le seul
  // chemin vers le studio une fois la partie publiee. Un administrateur qui
  // n'en est pas le createur emprunte le meme chemin, mais pour regarder : le
  // libelle le dit avant le clic, et le studio s'ouvre en lecture seule.
  var mienne = !!(JP_MOI && String(p.createur_id) === String(JP_MOI.id));
  if((mienne || jpSuisAdmin()) && etat !== 'brouillon'){
    var ger = document.createElement('button');
    ger.type = 'button';
    ger.className = 'jp-btn jp-btn-petit';
    ger.textContent = t(mienne ? 'jp_gerer' : 'jp_consulter');
    // On arrete la propagation : sans cela, le clic (ou Entree) remonterait
    // jusqu'a la carte, qui ouvrirait la partie par-dessus le studio.
    ger.addEventListener('click', function(ev){ ev.stopPropagation(); jpAller('#studio/' + p.id); });
    ger.addEventListener('keydown', function(ev){ ev.stopPropagation(); });
    pied.appendChild(ger);
  }

  tcRendreActivable(el, function(){
    if(etat === 'brouillon') jpAller('#studio/' + p.id);
    else jpAller('#partie/' + p.code);
  }, p.titre);
  return el;
}


// ── 7. LE STUDIO ───────────────────────────────────────────────────────────

// Les champs de reglage, en un seul endroit : trois fonctions les grisaient
// chacune avec sa propre liste, et la case du demi-point en aurait fait une
// quatrieme a tenir a jour.
var JP_CHAMPS_REGLAGES = ['jp-f-debut', 'jp-f-fin', 'jp-f-essais', 'jp-f-tolerance',
  'jp-f-preroll', 'jp-f-base', 'jp-f-bonus', 'jp-f-live', 'jp-f-manuelle', 'jp-f-indice-demi'];

function jpOuvrirStudio(id){
  if(!jpExigeConnexion()) return;
  jpAfficher('studio');
  jpAlerte('jp-studio-msg', '');
  jpStudioGarderEveille(true);

  if(!id){
    JP_BROUILLON = null;
    JP_STUDIO_LECTURE = false;
    JP_PHOTOS = [];
    JP_SECRETS = {};
    jpEl('jp-f-titre').value = '';
    jpEl('jp-f-desc').value  = '';
    // Sortir de la partie d'un autre laissait ces deux champs desactives :
    // on les rouvre ici, comme les champs de reglage un peu plus bas.
    jpEl('jp-f-titre').disabled = false;
    jpEl('jp-f-desc').disabled  = false;
    // Par defaut : ce soir a 20 h, pendant une demi-heure. Ces valeurs ne
    // sont plus qu'un point de depart : on ne les regle qu'a la toute fin,
    // une fois les photogrammes en place (cf. l'ordre des sections).
    var d = new Date(jpMaintenant());
    d.setHours(20, 0, 0, 0);
    if(d.getTime() <= jpMaintenant()) d.setDate(d.getDate() + 1);
    jpEl('jp-f-debut').value = jpVersChamp(d.toISOString());
    jpEl('jp-f-fin').value   = jpVersChamp(new Date(d.getTime() + 30 * 60000).toISOString());
    jpEl('jp-f-essais').value    = '0';
    jpEl('jp-f-tolerance').value = '0';
    jpEl('jp-f-preroll').value   = '0';
    jpEl('jp-f-base').value      = '1';
    jpEl('jp-f-bonus').value     = '0';
    jpEl('jp-f-live').checked    = true;
    jpEl('jp-f-manuelle').checked = false;
    jpEl('jp-f-indice-demi').checked = true;
    // Venir d'une partie deja commencee laissait les champs grises : ils y
    // sont desactives, et rien ne les rouvrait pour la partie suivante.
    JP_CHAMPS_REGLAGES.forEach(function(k){ if(jpEl(k)) jpEl(k).disabled = false; });
    jpEl('jp-depot').style.display = '';
    jpEl('jp-btn-supprimer').style.display = 'none';
    jpAlerte('jp-studio-etape', '');
    jpMajManuelle();
    jpEl('jp-studio-etat').textContent = '';
    jpEl('jp-titre-studio').textContent = t('jp_studio_titre');
    jpEl('jp-studio-sous').style.display = '';
    jpEl('jp-btn-publier').textContent = t('jp_creer_la_partie');
    jpRendreFiches();
    jpMajVisibilitePhotos();
    jpEl('jp-f-titre').focus();
    return;
  }

  tcWithRetryTimeout(function(){
    return JP_SB.from('jeu_sessions').select(JP_COLONNES_PARTIE).eq('id', id).single();
  }).then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_sessions/studio');
    // QUI ENTRE, ET POUR QUOI FAIRE. Le createur, chez lui, comme avant. Un
    // administrateur, chez un autre : en lecture seule. N'importe qui
    // d'autre : nulle part — les reglages et les titres attendus d'une partie
    // ne le regardent pas, et la base refuserait de toute facon ses
    // ecritures ; autant ne pas lui ouvrir un formulaire pour rien.
    var sienne = !!(JP_MOI && String(r.data.createur_id) === String(JP_MOI.id));
    if(!sienne && !jpSuisAdmin()){ jpAller('#parties'); return; }
    JP_STUDIO_LECTURE = !sienne;
    JP_BROUILLON = r.data;
    jpRemplirStudio(JP_BROUILLON);
    return jpChargerPhotosStudio(JP_BROUILLON.id);
  }).catch(function(e){
    jpAlerte('jp-studio-msg', jpErreur(e));
  });
}

// ── LA SECTION « PHOTOGRAMMES » S'OUVRE DES QUE LE TITRE EXISTE ────────────
// Le brouillon, lui, n'est cree qu'au premier depot d'image : taper un titre
// puis changer d'avis ne doit pas consommer l'une des cinq parties
// autorisees par jour.
function jpMajVisibilitePhotos(){
  var bloc = jpEl('jp-studio-photos');
  if(!bloc) return;
  var pret = !!JP_BROUILLON || (jpEl('jp-f-titre').value || '').trim().length >= 3;
  bloc.style.display = pret ? '' : 'none';
}

// Le brouillon existe-t-il ? Sinon on le cree, avec le titre deja saisi et
// les horaires par defaut — qui seront remplaces par les vrais a la fin.
// C'est ce qui permet de deposer des images AVANT d'avoir rien regle.
function jpAssurerBrouillon(){
  if(JP_BROUILLON) return Promise.resolve(JP_BROUILLON);
  var titre = (jpEl('jp-f-titre').value || '').trim();
  if(titre.length < 3) return Promise.reject(new Error(t('jp_err_titre')));
  var f = jpLireFormulaire();
  if(f.erreur) return Promise.reject(new Error(f.erreur));
  f.createur_id = JP_MOI.id;
  // Une creation n'est JAMAIS rejouee automatiquement : une reponse perdue
  // creerait une partie en double. Meme regle que dans submit.js.
  return JP_SB.from('jeu_sessions').insert(f).select(JP_COLONNES_PARTIE).single().then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_sessions/creation');
    JP_BROUILLON = r.data;
    history.replaceState(null, '', '#studio/' + JP_BROUILLON.id);
    JP_PHOTOS = [];
    jpRendreFiches();
    jpMajVisibilitePhotos();
    jpEl('jp-btn-supprimer').style.display = '';
    return JP_BROUILLON;
  });
}

// ── GARDER LA SESSION VIVANTE PENDANT LA PREPARATION ──────────────────────
// Monter trente photogrammes prend une heure ; le jeton d'acces, lui, dure
// une heure. Deux mesures, et deux seulement :
//
//  1. UN BATTEMENT. Toutes les quatre minutes, on demande sa session a la
//     bibliotheque, ce qui la renouvelle si elle approche de l'expiration.
//     C'est la meme chose que fait le renouvellement automatique, mais sans
//     dependre d'un minuteur qu'un onglet en arriere-plan peut suspendre.
//
//  2. UNE VERIFICATION AVANT CHAQUE ECRITURE (jpSessionFraiche). On ne
//     decouvre plus l'expiration en perdant un envoi d'image.
var JP_BATTEMENT = null;

function jpStudioGarderEveille(oui){
  if(JP_BATTEMENT){ clearInterval(JP_BATTEMENT); JP_BATTEMENT = null; }
  if(!oui) return;
  JP_BATTEMENT = setInterval(function(){
    if(JP_VUE !== 'studio'){ clearInterval(JP_BATTEMENT); JP_BATTEMENT = null; return; }
    try{ JP_SB.auth.getSession(); }catch(e){}
  }, 4 * 60 * 1000);
}

// getSession() renouvelle le jeton de lui-meme s'il est expire ou sur le
// point de l'etre. On l'attend avant d'ecrire : quelques millisecondes
// contre un envoi perdu, le marche est vite fait.
function jpSessionFraiche(){
  try{
    var p = JP_SB.auth.getSession();
    return (p && typeof p.then === 'function') ? p.catch(function(){ return null; }) : Promise.resolve(null);
  }catch(e){ return Promise.resolve(null); }
}

function jpRemplirStudio(p){
  // La partie d'un autre administrateur : elle se lit en entier, et c'est
  // tout. Chaque ligne marquee « lecture » ci-dessous retire une prise.
  var lecture = JP_STUDIO_LECTURE;
  jpEl('jp-f-titre').value     = p.titre || '';
  jpEl('jp-f-desc').value      = p.description || '';
  jpEl('jp-f-debut').value     = jpVersChamp(p.debut_at);
  jpEl('jp-f-fin').value       = jpVersChamp(p.fin_at);
  jpEl('jp-f-essais').value    = String(p.essais_max);
  jpEl('jp-f-tolerance').value = String(p.tolerance_fautes);
  jpEl('jp-f-preroll').value   = String(p.preroll_secondes);
  jpEl('jp-f-base').value      = String(p.points_base);
  jpEl('jp-f-bonus').value     = String(p.bonus_vitesse_max);
  jpEl('jp-f-live').checked    = !!p.classement_live;
  jpEl('jp-f-manuelle').checked = !!p.cloture_manuelle;
  // Par defaut a vrai : c'est aussi ce que dit la base pour les parties
  // creees avant l'existence de cette colonne.
  jpEl('jp-f-indice-demi').checked = (p.indice_demi === undefined || p.indice_demi === null) ? true : !!p.indice_demi;
  jpEl('jp-studio-photos').style.display = '';
  jpEl('jp-btn-supprimer').style.display = lecture ? 'none' : '';
  // Le bouton ne disparait plus une fois la partie publiee : il reste le
  // seul moyen d'enregistrer une correction de titre. Seul son libelle
  // change — publier d'abord, enregistrer ensuite.
  jpEl('jp-btn-publier').style.display = lecture ? 'none' : '';
  jpEl('jp-btn-publier').textContent = p.publiee ? t('jp_enregistrer_modifs') : t('jp_creer_la_partie');
  jpEl('jp-studio-etat').textContent = lecture ? ''
    : (p.publiee ? t('jp_deja_publiee') : t('jp_brouillon_enregistre'));

  // Le titre et la presentation sont les deux seuls champs hors de
  // JP_CHAMPS_REGLAGES : ils restent modifiables jusqu'au bout — par le
  // createur, et par lui seul.
  jpEl('jp-f-titre').disabled = lecture;
  jpEl('jp-f-desc').disabled  = lecture;

  // Une partie publiee et commencee ne se remanie plus : la base le refuse,
  // autant le dire ici plutot que de laisser cliquer dans le vide.
  var etatPartie = jpEtat(p);
  var fige = lecture || (p.publiee && etatPartie !== 'a_venir');
  JP_CHAMPS_REGLAGES.forEach(function(k){ if(jpEl(k)) jpEl(k).disabled = fige; });
  jpMajManuelle();
  jpEl('jp-depot').style.display = fige ? 'none' : '';

  // On annonce franchement ce qui reste modifiable. Un createur qui revient
  // sur une partie deja jouee doit comprendre tout de suite pourquoi la
  // moitie des champs est grisee, plutot que de cliquer dans le vide en se
  // demandant si quelque chose est casse.
  if(lecture){
    jpAlerte('jp-studio-etape', t('jp_etape_lecture'), 'info');
  } else if(etatPartie === 'terminee' || etatPartie === 'annulee'){
    jpAlerte('jp-studio-etape', t('jp_etape_terminee'), 'info');
  } else if(fige){
    jpAlerte('jp-studio-etape', t('jp_etape_commencee'), 'info');
  } else if(p.publiee){
    jpAlerte('jp-studio-etape', t('jp_etape_publiee'), 'info');
  } else {
    jpAlerte('jp-studio-etape', '');
  }

  // Une partie deja publiee ne se « prepare » plus et ne se publie plus :
  // les intitules suivent, sinon le studio raconte autre chose que ce qu'il
  // propose.
  jpEl('jp-titre-studio').textContent = lecture ? t('jp_studio_titre_consulter')
    : (p.publiee ? t('jp_studio_titre_modif') : t('jp_studio_titre'));
  jpEl('jp-studio-sous').style.display = (lecture || p.publiee) ? 'none' : '';
  // « Gerer » n'a plus de sens quand on ne fait que lire : la section
  // retrouve alors son intitule d'origine, qui decrit ce qu'elle montre.
  jpEl('jp-studio-s3').textContent     = (p.publiee && !lecture) ? t('jp_studio_s3_gerer') : t('jp_studio_s3');
  jpEl('jp-aide-publier').style.display = (lecture || p.publiee) ? 'none' : '';
  var aidePhotos = jpEl('jp-aide-photos');
  if(aidePhotos) aidePhotos.style.display = fige ? 'none' : '';
}

// Le filet de securite d'une partie close a la main : sept jours. La base
// exige une heure de fin ; on en met une assez lointaine pour qu'elle ne
// tombe jamais pendant la soiree, et assez proche pour qu'une partie oubliee
// finisse par se refermer toute seule.
var JP_FILET_MANUEL_MS = 7 * 24 * 3600 * 1000;

function jpLireFormulaire(){
  var debut    = jpDepuisChamp(jpEl('jp-f-debut').value);
  var manuelle = jpEl('jp-f-manuelle').checked;
  var fin      = manuelle
    ? (debut ? new Date(Date.parse(debut) + JP_FILET_MANUEL_MS).toISOString() : null)
    : jpDepuisChamp(jpEl('jp-f-fin').value);
  var titre = jpEl('jp-f-titre').value.trim();
  if(titre.length < 3) return { erreur: t('jp_err_titre') };
  if(!debut)           return { erreur: t('jp_err_dates') };
  if(!manuelle){
    if(!fin) return { erreur: t('jp_err_dates') };
    if(Date.parse(fin) <= Date.parse(debut)) return { erreur: t('jp_err_ordre') };
  }
  function n(id, min, max, def){
    var v = parseInt(jpEl(id).value, 10);
    if(isNaN(v)) v = def;
    return Math.max(min, Math.min(max, v));
  }
  var charge = {
    titre: titre,
    description: jpEl('jp-f-desc').value.trim() || null,
    debut_at: debut,
    fin_at: fin,
    essais_max:        n('jp-f-essais', 0, 50, 5),
    tolerance_fautes:  n('jp-f-tolerance', 0, 4, 2),
    preroll_secondes:  n('jp-f-preroll', 0, 300, 15),
    points_base:       n('jp-f-base', 1, 1000, 100),
    // Sans heure de fin, la rapidite n'a rien a quoi se comparer : le serveur
    // calculerait un bonus presque entier pour tout le monde, puisque chacun
    // repondrait au tout debut d'une partie longue de sept jours. On le met
    // donc a zero, et le studio l'annonce.
    bonus_vitesse_max: manuelle ? 0 : n('jp-f-bonus', 0, 1000, 100),
    classement_live:   jpEl('jp-f-live').checked
  };
  // Tant que la colonne n'existe pas dans la base, on ne l'envoie pas : la
  // case est masquee de toute facon.
  if(!JP_SANS_CLOTURE_MANUELLE) charge.cloture_manuelle = manuelle;
  if(!JP_SANS_INDICE_DEMI)      charge.indice_demi = jpEl('jp-f-indice-demi').checked;
  return charge;
}

// La case « je clôture moi-même » commande le champ « Fin » : il n'a plus de
// sens quand elle est cochee.
function jpMajManuelle(){
  var manuelle = jpEl('jp-f-manuelle').checked;
  var fin  = jpEl('jp-f-fin');
  var aide = jpEl('jp-aide-manuelle');
  var bonus = jpEl('jp-f-bonus');
  if(fin){
    fin.disabled = manuelle || jpEl('jp-f-manuelle').disabled;
    fin.closest('.jp-champ').style.opacity = manuelle ? '0.45' : '';
  }
  if(bonus) bonus.disabled = manuelle || jpEl('jp-f-manuelle').disabled;
  if(aide) aide.style.display = manuelle ? '' : 'none';
  // « La partie s'ouvre et se ferme toute seule » devient faux : on retire
  // la phrase plutot que de laisser deux explications se contredire.
  var horaires = jpEl('jp-aide-horaires');
  if(horaires) horaires.style.display = manuelle ? 'none' : '';
}

// Enregistre les REGLAGES de la partie (titre, horaires, bareme). Appelee
// par l'action unique ci-dessous, plus jamais par un bouton a elle.
function jpEnregistrerReglages(){
  var f = jpLireFormulaire();
  if(f.erreur) return Promise.reject(new Error(f.erreur));
  if(!JP_BROUILLON) return jpAssurerBrouillon();

  // Une fois la partie commencee, la base refuse tout changement d'horaire
  // ou de regle. On n'envoie donc QUE ce qui reste permis : renvoyer les
  // champs grises, meme inchanges, suffirait a faire echouer la correction
  // d'un simple titre (le champ datetime-local perd les secondes, et la
  // valeur relue ne serait plus tout a fait l'ancienne).
  var charge = f;
  if(JP_BROUILLON.publiee && jpEtat(JP_BROUILLON) !== 'a_venir'){
    charge = { titre: f.titre, description: f.description };
  }
  // Une modification est idempotente : on peut la rejouer sans risque.
  return tcWithRetryTimeout(function(){
    return JP_SB.from('jeu_sessions').update(charge).eq('id', JP_BROUILLON.id).select(JP_COLONNES_PARTIE).single();
  }).then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_sessions/enregistrer');
    // On FUSIONNE au lieu de remplacer. La reponse d'un UPDATE ne contient
    // que les colonnes demandees : si l'une venait a manquer, remplacer
    // l'objet entier ferait oublier au studio que la partie est publiee —
    // et il reproposerait alors les boutons d'une partie en brouillon.
    JP_BROUILLON = Object.assign({}, JP_BROUILLON || {}, r.data);
    return JP_BROUILLON;
  });
}

function jpChargerPhotosStudio(sid){
  return Promise.all([
    JP_SB.from('jeu_photogrammes').select('id,session_id,position,image_path').eq('session_id', sid).order('position'),
    JP_SB.from('jeu_photogrammes_secret').select(JP_COLONNES_SECRET).eq('session_id', sid)
  ]).then(function(res){
    if(res[0] && res[0].error) throw tcSbError(res[0].error, 'jeu_photogrammes');
    JP_PHOTOS = (res[0] && res[0].data) || [];
    JP_SECRETS = {};
    ((res[1] && res[1].data) || []).forEach(function(s){ JP_SECRETS[String(s.photogramme_id)] = s; });
    JP_PHOTOS.forEach(function(p){ JP_URLS[String(p.id)] = jpUrlImage(p.image_path); });
    jpRendreFiches();
  });
}

function jpUrlImage(chemin){
  try{ return JP_SB.storage.from('photogrammes').getPublicUrl(chemin).data.publicUrl; }
  catch(e){ return ''; }
}


// ── 8. LES FICHES DE PHOTOGRAMME (studio) ──────────────────────────────────

function jpRendreFiches(){
  var hote = jpEl('jp-fiches');
  if(!hote) return;
  jpVider(hote);
  // On repart de zero AVANT tout : sans cela, passer d'une partie a une autre
  // laisserait le bouton unique enregistrer les fiches de la precedente.
  JP_FICHES = [];
  jpMajBarreOrdre();
  if(!JP_PHOTOS.length){
    var v = document.createElement('p');
    v.className = 'jp-vide';
    v.textContent = t('jp_aucun_photogramme');
    hote.appendChild(v);
    jpMajBarreTmdb();
    return;
  }

  // LES BOUTONS « ENREGISTRER » ONT DISPARU — tous. Chaque fiche se garde
  // d'elle-meme des qu'on la quitte, et le bouton unique du bas de page
  // ramasse de toute facon ce qui resterait en attente avant de publier.
  // C'etait le vrai cout du studio : trente clics, et autant d'occasions
  // d'en oublier un.
  JP_FICHES = JP_PHOTOS.map(function(p, i){
    var f = jpFiche(p, i);
    hote.appendChild(f);
    return f;
  });
  jpMajBarreTmdb();
}

// Les fiches actuellement a l'ecran. Le bouton unique s'en sert pour
// enregistrer d'un coup tout ce qui n'a pas encore ete sauve.
var JP_FICHES = [];

// Enregistre toutes les fiches, l'une apres l'autre : trente requetes
// simultanees se genent, et la premiere erreur rendrait les suivantes
// illisibles. Rend { faits, echecs, vides }.
function jpEnregistrerToutesLesFiches(surAvancement){
  var aFaire = JP_FICHES.filter(function(f){ return typeof f.jpEnregistrer === 'function'; });
  var bilan = { faits: 0, echecs: 0, vides: 0, total: aFaire.length };
  if(!aFaire.length) return Promise.resolve(bilan);
  var suite = Promise.resolve();
  aFaire.forEach(function(f){
    suite = suite.then(function(){
      return f.jpEnregistrer().then(function(r){
        if(!r.rempli) bilan.vides++;
        else if(r.ok) bilan.faits++;
        else bilan.echecs++;
        if(surAvancement) surAvancement(bilan.faits + bilan.echecs + bilan.vides, bilan.total);
      });
    });
  });
  return suite.then(function(){ return bilan; });
}

// ── 8 bis. L'APPOINT TMDB : LE TITRE ORIGINAL ET LE TITRE ANGLAIS ──────
//
// CE QUE CELA CHANGE. Le créateur ne saisit plus que ce qu'il connait : le
// titre français et le réalisateur. Le titre original et le titre anglais
// — les deux formes sous lesquelles un cinéphile répond le plus souvent quand
// le titre français ne lui vient pas — sont demandés à TMDB et ajoutés à la
// fiche. Sur une partie de trente photogrammes, c'est soixante saisies en
// moins, et autant d'arbitrages évités pendant la partie.
//
// CE QUE CELA NE CHANGE PAS. On n'écrase JAMAIS rien. Un titre original déjà
// saisi est laissé tel quel, une variante déjà présente n'est jamais retirée,
// et le titre attendu du créateur n'est pas touché. TMDB complète, il ne
// corrige pas : le créateur reste maitre de sa fiche.
//
// LE RÉALISATEUR SERT D'ARBITRE. « Solaris » désigne deux films (Tarkovski
// 1972, Soderbergh 2002), et TMDB cherche large : une recherche sur le seul
// titre français ramènerait parfois le mauvais film. Or un mauvais titre
// original est PIRE que pas de titre du tout, puisqu'il vaut réponse exacte :
// il ferait gagner un point à qui nomme un autre film. On ne retient donc un
// film que si TMDB le crédite au réalisateur saisi. Sinon on ne devine pas :
// la fiche dit ce qu'elle a trouvé, et attend une saisie à la main.
//
// SANS CLÉ API (TC_TMDB_KEY vide dans config.js), tout ce qui suit dort :
// aucun appel réseau, aucun bouton, et le studio se comporte comme avant.

var JP_TMDB_URL = 'https://api.themoviedb.org/3';

// Les réponses déjà obtenues, par couple « titre|réalisateur » normalisé. Le
// bouton « compléter les titres » repasse sur des fiches déjà faites : sans ce
// cache, il redemanderait à TMDB ce que l'on sait déjà.
var JP_TMDB_CACHE = {};

function jpTmdbActif(){
  return typeof TC_TMDB_KEY === 'string' && TC_TMDB_KEY.trim() !== '';
}

function jpTmdbAppel(chemin, params){
  var url = JP_TMDB_URL + chemin + '?api_key=' + encodeURIComponent(TC_TMDB_KEY.trim());
  Object.keys(params).forEach(function(k){
    url += '&' + k + '=' + encodeURIComponent(params[k]);
  });
  // Huit secondes et un seul réessai : c'est un agrément, le studio ne doit
  // jamais rester suspendu dessus. tcFetchWithTimeout (utils.js) fait le
  // reste — c'est lui qui distingue une panne réseau d'un refus.
  return tcFetchWithTimeout(url, { timeoutMs: 8000, retries: 1 }).then(function(res){
    if(!res.ok) throw new Error('TMDB ' + res.status);
    return res.json();
  });
}

// Normalisation de comparaison : sans accent, sans casse, sans ponctuation.
// « À bout de souffle » et « A bout de souffle. » sont le même titre.
function jpTmdbNorm(s){
  return normStr(s || '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// Distance de Levenshtein, plafonnée : au-delà du plafond on s'arrête, la
// valeur exacte ne sert à rien. Elle sert à reconnaitre un nom translittéré
// autrement (Tarkovski / Tarkovsky) — la base fait la même chose de son
// côté, avec sa fonction « jeu_distance ». Les seuils, eux, sont dans
// jpTmdbTolerance juste en dessous, et ils sont serrés.
function jpTmdbDistance(a, b, plafond){
  if(a === b) return 0;
  if(Math.abs(a.length - b.length) > plafond) return plafond + 1;
  var prec = [], cour = [], i, j;
  for(j = 0; j <= b.length; j++) prec[j] = j;
  for(i = 1; i <= a.length; i++){
    cour[0] = i;
    var mini = cour[0];
    for(j = 1; j <= b.length; j++){
      cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1,
                         prec[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      if(cour[j] < mini) mini = cour[j];
    }
    // Toute la ligne dépasse déjà le plafond : la suite ne redescendra pas.
    if(mini > plafond) return plafond + 1;
    for(j = 0; j <= b.length; j++) prec[j] = cour[j];
  }
  return prec[b.length];
}

// Combien de fautes on tolère sur un nom, selon sa longueur.
//
// CES SEUILS SONT VOLONTAIREMENT AVARES, et ils l'ont été rendus après essai :
// une tolérance d'une faute à partir de cinq lettres rapprochait « Bresson »
// de « Besson ». Deux cinéastes bien réels, une lettre d'écart, et un titre
// original faux écrit dans la fiche — c'est-à-dire un point donné à qui
// nomme un autre film.
//
// Les deux erreurs ne coûtent pas la même chose. Refuser un accord juste ne
// coûte qu'une saisie à la main, et la fiche dit alors quel film et quel
// réalisateur TMDB a trouvés : le créateur voit sa coquille en un coup d'oeil.
// Accepter un accord faux, lui, falsifie la partie en silence. On tranche
// donc toujours du côté du refus.
//
// Ce qui passe encore : « Tarkovski » pour « Tarkovsky », « Mizoguchi »,
// « Eisenstein ». Ce qui ne passe plus : « Dovjenko » pour « Dovzhenko »
// (deux fautes sur huit lettres) — la fiche nommera le film et son auteur,
// et il n'y aura qu'à recopier.
function jpTmdbTolerance(mot){
  if(mot.length <= 7)  return 0;
  if(mot.length <= 11) return 1;
  return 2;
}

// TMDB crédite-t-il ce film au réalisateur saisi ?
//
// On ne compare que le DERNIER mot du nom saisi — le nom de famille dans
// l'usage français comme dans celui de TMDB. Comparer tous les mots
// rapprocherait « Jean Renoir » de « Jean-Luc Godard » par leur prénom, et
// c'est exactement le genre de faux rapprochement qui mettrait un mauvais
// titre dans une fiche.
function jpTmdbRealCorrespond(saisi, credites){
  var mots = jpTmdbNorm(saisi).split(' ').filter(function(m){ return m.length >= 3; });
  if(!mots.length || !credites || !credites.length) return false;
  var nom = mots[mots.length - 1];
  var tol = jpTmdbTolerance(nom);
  return credites.some(function(c){
    return jpTmdbNorm(c).split(' ').some(function(mt){
      return mt.length >= 3 && jpTmdbDistance(nom, mt, tol) <= tol;
    });
  });
}

// La fiche complète d'un candidat. « language=en-US » n'est pas un détail :
// c'est ainsi que « title » rend le titre ANGLAIS, tandis que
// « original_title » ne dépend d'aucune langue.
function jpTmdbDetails(lot){
  return Promise.all(lot.map(function(r){
    return jpTmdbAppel('/movie/' + r.id, { language: 'en-US', append_to_response: 'credits' })
      .then(function(d){
        if(!d || !d.id) return null;
        var equipe = (d.credits && d.credits.crew) || [];
        return {
          titre_en:       d.title || '',
          titre_original: d.original_title || '',
          annee:          (d.release_date || '').slice(0, 4),
          realisateurs:   equipe.filter(function(m){ return m && m.job === 'Director'; })
                                .map(function(m){ return m.name || ''; })
        };
      });
  }));
}

// Cherche le film. Rend une promesse de { etat, film } :
//   'ok'              — un film, et un seul, crédité au réalisateur saisi
//   'real_different'  — un film porte bien ce titre, mais d'un autre auteur
//   'ambigu'          — plusieurs films possibles, on ne tranche pas
//   'introuvable'     — TMDB ne connait pas ce titre
// Elle rejette en cas de panne : l'appelant distingue « rien trouvé » de
// « TMDB injoignable », qui ne se corrigent pas de la même façon.
function jpTmdbChercher(titre, real){
  var clef = jpTmdbNorm(titre) + '|' + jpTmdbNorm(real);
  if(JP_TMDB_CACHE[clef]) return JP_TMDB_CACHE[clef];

  var p = jpTmdbAppel('/search/movie', {
    query: titre, language: 'fr-FR', include_adult: 'false'
  }).then(function(rep){
    var res = (rep && rep.results) || [];
    if(!res.length) return { etat: 'introuvable' };
    var n = jpTmdbNorm(titre);
    // TMDB cherche large : « Solaris » ramène aussi « Solaris Rising ». On
    // retient d'abord les titres qui correspondent vraiment — français ou
    // original. À défaut, les cinq premiers, et c'est alors le réalisateur
    // seul qui pourra conclure.
    var exacts = res.filter(function(r){
      return jpTmdbNorm(r.title) === n || jpTmdbNorm(r.original_title) === n;
    });
    var lot = (exacts.length ? exacts : res).slice(0, 5);
    return jpTmdbDetails(lot).then(function(films){
      var trouves = films.filter(function(f){ return !!f; });
      var bons = trouves.filter(function(f){ return jpTmdbRealCorrespond(real, f.realisateurs); });
      if(bons.length === 1) return { etat: 'ok', film: bons[0] };
      if(bons.length > 1){
        // Plusieurs fiches TMDB pour le même film du même auteur, cela
        // arrive (doublons du catalogue). Si elles portent les mêmes titres,
        // le choix est sans conséquence : on prend la première. Sinon, ce
        // sont deux films différents et on ne tranche pas à sa place.
        var memes = bons.every(function(f){
          return jpTmdbNorm(f.titre_original) === jpTmdbNorm(bons[0].titre_original)
              && jpTmdbNorm(f.titre_en)       === jpTmdbNorm(bons[0].titre_en);
        });
        return memes ? { etat: 'ok', film: bons[0] } : { etat: 'ambigu' };
      }
      // Aucun réalisateur ne correspond. S'il n'y avait qu'un seul titre
      // exact, on le NOMME sans rien remplir : neuf fois sur dix c'est une
      // coquille dans le nom du réalisateur, et le créateur la voit d'un
      // coup d'oeil. Mais c'est lui qui tranche, pas nous.
      if(exacts.length === 1 && trouves.length === 1){
        return { etat: 'real_different', film: trouves[0] };
      }
      return { etat: exacts.length ? 'ambigu' : 'introuvable' };
    });
  });

  JP_TMDB_CACHE[clef] = p;
  // Une panne ne se met pas en cache : la fiche suivante doit pouvoir
  // retenter sa chance.
  p.catch(function(){ delete JP_TMDB_CACHE[clef]; });
  return p;
}

// Le bouton d'appoint n'a de sens qu'avec une clé ET au moins une fiche.
function jpMajBarreTmdb(){
  var barre = jpEl('jp-tmdb-barre');
  if(!barre) return;
  barre.style.display = (jpTmdbActif() && JP_FICHES.length && !JP_STUDIO_LECTURE) ? '' : 'none';
}

// « Compléter les titres via TMDB » : toutes les fiches d'un coup. C'est la
// réponse au vrai coût du studio — trente fiches à compléter une par une.
//
// Les fiches sont traitées L'UNE APRÈS L'AUTRE, et non ensemble : TMDB
// limite son débit, et trente recherches lancées en bloc reviendraient en
// partie en erreur. L'attente est annoncée, fiche par fiche.
function jpTmdbToutCompleter(){
  var btn = jpEl('jp-btn-tmdb');
  var bilan = jpEl('jp-tmdb-bilan');
  var lot = JP_FICHES.filter(function(f){ return typeof f.jpTmdb === 'function'; });
  if(!lot.length) return Promise.resolve();
  if(btn) btn.disabled = true;
  var faits = 0, verifier = 0, rang = 0;
  var suite = Promise.resolve();
  lot.forEach(function(f){
    suite = suite.then(function(){
      rang++;
      if(bilan) bilan.textContent = t('jp_tmdb_en_cours', [rang, lot.length]);
      return f.jpTmdb(true).then(function(code){
        if(code === 'ok') faits++;
        else if(code !== 'rien' && code !== 'inactif') verifier++;
      });
    });
  });
  return suite.then(function(){
    if(btn) btn.disabled = false;
    var txt = t('jp_tmdb_bilan', [faits, verifier]);
    if(bilan) bilan.textContent = txt;
    jpAnnoncer(txt);
  });
}


function jpFiche(p, i){
  var sec = JP_SECRETS[String(p.id)] || { titre_attendu: '', realisateur: '', variantes: [], indices: [] };
  // Deux raisons distinctes de ne plus pouvoir remanier la fiche, et elles ne
  // disent pas la meme chose : « lecture », c'est la fiche d'un autre, et rien
  // n'y est modifiable ; « fige », c'est une partie commencee, ou l'ordre et
  // les images ne bougent plus mais ou le createur corrige encore ses titres.
  var lecture = JP_STUDIO_LECTURE;
  var fige = lecture || (JP_BROUILLON && JP_BROUILLON.publiee && jpEtat(JP_BROUILLON) !== 'a_venir');

  var f = document.createElement('div');
  f.className = 'jp-fiche';

  // Colonne image
  var gauche = document.createElement('div');
  gauche.className = 'jp-fiche-img-wrap';
  var img = document.createElement('img');
  img.className = 'jp-fiche-img';
  img.src = JP_URLS[String(p.id)] || '';
  img.alt = t('jp_photogramme_n', p.position);
  img.loading = 'lazy';
  gauche.appendChild(img);
  var pos = document.createElement('span');
  pos.className = 'jp-fiche-pos';
  pos.textContent = p.position;
  gauche.appendChild(pos);

  var etatImg = document.createElement('div');
  etatImg.className = 'jp-fiche-etat';

  if(!fige){
    var outils = document.createElement('div');
    outils.className = 'jp-fiche-outils';
    outils.appendChild(jpBoutonNu('↑', t('jp_monter'), function(){ jpDeplacer(i, -1); }, i === 0));
    outils.appendChild(jpBoutonNu('↓', t('jp_descendre'), function(){ jpDeplacer(i, 1); }, i === JP_PHOTOS.length - 1));
    outils.appendChild(jpBoutonNu('✕', t('jp_retirer'), function(){ jpRetirerPhoto(p); }));
    gauche.appendChild(outils);

    // Remplacer l'image SANS perdre la place du photogramme dans l'ordre.
    // Supprimer puis redeposer marchait deja, mais renvoyait l'image en fin
    // de liste : sur une partie de dix photogrammes montee avec soin, c'est
    // tout l'ordre a refaire pour une seule image a changer.
    var champImg = document.createElement('input');
    champImg.type = 'file';
    champImg.accept = 'image/jpeg,image/png,image/webp,image/bmp';
    champImg.style.display = 'none';
    champImg.setAttribute('aria-label', t('jp_remplacer_image'));
    var bRemp = document.createElement('button');
    bRemp.type = 'button';
    bRemp.className = 'jp-btn jp-btn-petit';
    bRemp.style.marginTop = '6px';
    bRemp.textContent = t('jp_remplacer_image');
    bRemp.addEventListener('click', function(){ champImg.click(); });
    champImg.addEventListener('change', function(){
      if(this.files && this.files[0]) jpRemplacerImage(p, this.files[0], img, etatImg, bRemp);
      this.value = '';
    });
    gauche.appendChild(bRemp);
    gauche.appendChild(champImg);
  } else if(!lecture){
    // Apres le depart, l'image est figee : la remplacer falsifierait ce que
    // les joueurs ont vu, et le classement etabli dessus. En lecture seule on
    // ne dit rien : personne n'attendait de pouvoir la changer.
    etatImg.textContent = t('jp_image_figee');
  }
  gauche.appendChild(etatImg);
  f.appendChild(gauche);

  // Colonne saisie
  var droite = document.createElement('div');
  droite.className = 'jp-fiche-corps';

  var ligne = document.createElement('div');
  ligne.className = 'jp-fiche-ligne';
  var cTitre = jpChamp('text', t('jp_ph_attendu'), sec.titre_attendu || '', 200);
  var cReal  = jpChamp('text', t('jp_ph_real'), sec.realisateur || '', 120);
  ligne.appendChild(cTitre); ligne.appendChild(cReal);
  droite.appendChild(ligne);

  // LE TITRE ORIGINAL. Il vaut reponse exacte, exactement comme le titre
  // attendu, et il sert de seconde clef dans les tables d'equivalences du
  // site : une fiche « Val Abraham » dont la VO est « Vale Abraao »
  // reconnait les deux sans arbitrage. Facultatif — pour un film francais,
  // il ne change rien. Mais c'est la ligne qui epargne un arbitrage aux
  // cinephiles qui ne connaissent pas le titre francais.
  var lblVO = document.createElement('div');
  lblVO.className = 'jp-label';
  lblVO.textContent = t('jp_l_vo');
  // Les deux titres facultatifs partagent une ligne : la fiche s'en trouve
  // plus courte, et l'on voit davantage de photogrammes a la fois.
  var duo = document.createElement('div');
  duo.className = 'jp-duo-serre';
  droite.appendChild(duo);
  var colVO = document.createElement('div');
  duo.appendChild(colVO);
  colVO.appendChild(lblVO);
  var cVO = jpChamp('text', t('jp_ph_vo'), sec.titre_original || '', 200);
  colVO.appendChild(cVO);

  // LE TITRE ANGLAIS. Il ne sert pas à RECONNAÎTRE une réponse — les
  // variantes le font déjà, et bien mieux — mais à AFFICHER : un cinéphile
  // qui lit le site en anglais voit ce titre-là sous l'image, dans le
  // journal des films trouvés et dans les solutions, au lieu d'un titre
  // français qui ne lui dit rien. TMDB le remplit tout seul dès qu'il
  // reconnaît le film ; on peut le corriger à la main, ou le laisser vide,
  // et c'est alors le titre attendu qui s'affiche, comme avant.
  var cEN = null;
  if(!JP_SANS_TITRE_EN){
    var lblEN = document.createElement('div');
    lblEN.className = 'jp-label';
    lblEN.textContent = t('jp_l_titre_en');
    var colEN = document.createElement('div');
    duo.appendChild(colEN);
    colEN.appendChild(lblEN);
    cEN = jpChamp('text', t('jp_ph_titre_en'), sec.titre_en || '', 200);
    colEN.appendChild(cEN);
  }

  // Ce que TMDB a trouve, ou pourquoi il n'a rien rempli. La ligne vit sous
  // les champs de titres, parce que ce sont eux qu'il remplit. Vide, elle ne
  // prend aucune place : la marge du bas est celle que portait le champ
  // avant.
  var etatTmdb = document.createElement('div');
  etatTmdb.className = 'jp-aide';
  etatTmdb.style.margin = '0 0 12px';
  droite.appendChild(etatTmdb);
  function direTmdb(txt){
    etatTmdb.textContent = txt || '';
    etatTmdb.style.paddingTop = txt ? '5px' : '0';
  }

  // Variantes acceptees
  var lblV = document.createElement('div');
  lblV.className = 'jp-label';
  lblV.textContent = t('jp_l_variantes');
  droite.appendChild(lblV);
  var puces = document.createElement('div');
  puces.className = 'jp-puces';
  droite.appendChild(puces);

  var vars = (sec.variantes || []).slice();

  // Le champ d'ajout vit EN DEHORS du redessin des puces. Le recreer a chaque
  // fois faisait perdre le focus apres chaque Entree, et surtout le supprimer
  // au moment meme ou le focus le quitte pouvait empecher l'enregistrement
  // automatique de la fiche de partir.
  var ajout = jpChamp('text', t('jp_ph_variante'), '', 200);
  ajout.style.maxWidth = '330px';

  function dessinerPuces(){
    var vieilles = puces.querySelectorAll('.jp-puce');
    for(var n = 0; n < vieilles.length; n++) puces.removeChild(vieilles[n]);
    vars.forEach(function(v, k){
      var pc = document.createElement('span');
      pc.className = 'jp-puce';
      pc.appendChild(document.createTextNode(v));
      var x = document.createElement('button');
      x.type = 'button';
      x.textContent = '✕';
      x.setAttribute('aria-label', t('jp_retirer_variante', v));
      x.addEventListener('click', function(){ vars.splice(k, 1); dessinerPuces(); });
      pc.appendChild(x);
      puces.insertBefore(pc, ajout);
    });
  }

  // CE QUI RESTE DANS LE CHAMP VAUT VARIANTE. Entrée n'est plus la seule
  // facon de valider : quitter le champ, quitter la fiche ou enregistrer
  // absorbent aussi le texte en cours. Avant, taper « Gun Crazy » puis
  // cliquer ailleurs le perdait sans un mot, et la bonne reponse d'un joueur
  // partait en arbitrage alors que le createur l'avait bel et bien prevue.
  function absorberVariante(){
    var v = (ajout.value || '').trim();
    if(!v) return;
    // Au plafond, on garde le texte sous les yeux plutot que de l'effacer :
    // une variante perdue en silence est precisement ce qu'on corrige ici.
    if(vars.indexOf(v) === -1){
      if(vars.length >= 20) return;
      vars.push(v);
      dessinerPuces();
    }
    ajout.value = '';
  }

  ajout.addEventListener('keydown', function(ev){
    if(ev.key !== 'Enter') return;
    ev.preventDefault();
    absorberVariante();
  });
  ajout.addEventListener('blur', absorberVariante);

  puces.appendChild(ajout);
  dessinerPuces();

  // Indices
  var lblI = document.createElement('div');
  lblI.className = 'jp-label';
  lblI.style.marginTop = '12px';
  lblI.textContent = t('jp_l_indices');
  droite.appendChild(lblI);
  var zoneI = document.createElement('div');
  droite.appendChild(zoneI);

  var inds = (sec.indices || []).slice();
  function dessinerIndices(){
    jpVider(zoneI);
    inds.forEach(function(ind, k){
      var l = document.createElement('div');
      l.className = 'jp-indice-ligne';
      var ct = jpChamp('text', t('jp_ph_indice'), ind.texte || '', 240);
      var cs = jpChamp('number', t('jp_ph_apres'), ind.apres == null ? '' : String(ind.apres), 4);
      cs.min = '0'; cs.max = '86400';
      ct.addEventListener('input', function(){ inds[k].texte = ct.value; });
      cs.addEventListener('input', function(){ inds[k].apres = parseInt(cs.value, 10) || 0; });
      l.appendChild(ct); l.appendChild(cs);
      l.appendChild(jpBoutonNu('✕', t('jp_retirer'), function(){ inds.splice(k, 1); dessinerIndices(); }));
      zoneI.appendChild(l);
    });
    if(inds.length < 5){
      var plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'jp-btn jp-btn-petit';
      plus.textContent = t('jp_ajouter_indice');
      plus.addEventListener('click', function(){ inds.push({ texte: '', apres: 0 }); dessinerIndices(); });
      zoneI.appendChild(plus);
    }
  }
  dessinerIndices();

  var aide = document.createElement('p');
  aide.className = 'jp-aide';
  aide.textContent = t('jp_aide_indice');
  droite.appendChild(aide);

  // ── L'ÉTAT DE LA FICHE, SANS BOUTON ─────────────────────────────────────
  // Le bouton « Enregistrer » de chaque fiche a disparu : il ne reste que la
  // ligne d'etat, qui dit ce qui s'est passe. La fiche se garde toute seule
  // des qu'on la quitte (voir plus bas) — c'est aussi le filet de securite
  // d'une preparation qui dure : rien n'attend la fin pour etre ecrit.
  var barre = document.createElement('div');
  barre.className = 'jp-actions';
  barre.style.margin = '12px 0 0';
  var etat = document.createElement('span');
  etat.className = 'jp-fiche-etat';
  etat.textContent = sec.titre_attendu ? t('jp_fiche_prete') : t('jp_fiche_sans_titre');
  if(sec.titre_attendu) etat.classList.add('jp-fiche-etat-ok');

  // Signature de ce qui est ECRIT EN BASE : elle evite de renvoyer trente
  // fois la meme fiche a chaque sortie de champ.
  function signature(){
    return JSON.stringify([
      cTitre.value.trim(), cVO.value.trim(), cEN ? cEN.value.trim() : '', cReal.value.trim(),
      vars,
      inds.filter(function(x){ return x.texte && x.texte.trim(); })
          .map(function(x){ return [x.texte.trim(), Math.max(0, x.apres || 0)]; })
    ]);
  }
  var dernierEnvoi = sec.titre_attendu ? signature() : null;

  // Enregistrer cette fiche. Rendue sur l'element lui-meme (f.jpEnregistrer)
  // pour que le bouton unique de bas de page puisse la rappeler sans
  // dupliquer une ligne de cette logique. Renvoie une promesse : « rempli »
  // dit si la fiche avait un titre, « ok » si l'enregistrement a abouti.
  // L'envoi en vol, s'il y en a un. On ne lance jamais deux ecritures de la
  // meme fiche en parallele : on attend la premiere, puis on recommence avec
  // le contenu le plus recent. Sans cela, un enregistrement automatique
  // declenche par le clic sur « Créer la partie » et celui du bouton
  // lui-meme se croiseraient, et c'est le plus ancien qui pourrait gagner.
  var enVol = null;
  function enregistrer(){
    // Un clic direct sur « Enregistrer » ou « Créer la partie » ne doit pas
    // laisser filer la variante encore en cours de frappe.
    absorberVariante();
    var titre = cTitre.value.trim();
    if(!titre){
      etat.textContent = t('jp_err_attendu');
      etat.classList.remove('jp-fiche-etat-ok');
      return Promise.resolve({ rempli: false, ok: false });
    }
    if(enVol) return enVol.then(function(){ return enregistrer(); });
    etat.textContent = t('jp_enregistrement');
    etat.classList.remove('jp-fiche-etat-ok');
    var charge = {
      photogramme_id: p.id,
      session_id: p.session_id,
      titre_attendu: titre,
      titre_original: cVO.value.trim() || null,
      realisateur: cReal.value.trim() || null,
      variantes: vars,
      indices: inds.filter(function(x){ return x.texte && x.texte.trim(); })
                   .map(function(x){ return { texte: x.texte.trim(), apres: Math.max(0, x.apres || 0) }; })
    };
    // La colonne n'existe qu'apres le fichier SQL n° 8 : on ne l'envoie que
    // si elle est la, faute de quoi CHAQUE enregistrement de fiche
    // echouerait sur une base qui ne l'a pas encore recu.
    if(cEN) charge.titre_en = cEN.value.trim() || null;
    var envoye = signature();
    // Le jeton d'abord : une preparation qui dure une heure se heurtait a
    // son expiration, et l'envoi partait pour rien.
    enVol = jpSessionFraiche().then(function(){
      return tcWithRetryTimeout(function(){
        return JP_SB.from('jeu_photogrammes_secret').upsert(charge, { onConflict: 'photogramme_id' }).select().single();
      });
    }).then(function(r){
      enVol = null;
      if(r && r.error) throw tcSbError(r.error, 'jeu_photogrammes_secret');
      JP_SECRETS[String(p.id)] = r.data;
      dernierEnvoi = envoye;
      etat.textContent = t('jp_fiche_prete');
      etat.classList.add('jp-fiche-etat-ok');
      return { rempli: true, ok: true };
    }).catch(function(e){
      enVol = null;
      // Session expiree : on le dit franchement, et SURTOUT on ne vide rien.
      // Le texte saisi reste a l'ecran ; se reconnecter dans un autre onglet
      // puis quitter de nouveau le champ suffit a le sauver.
      if(tcIsAuthError(e)){ tcNotifyAuthExpired(); etat.textContent = t('jp_fiche_session'); }
      else etat.textContent = jpErreur(e);
      etat.classList.remove('jp-fiche-etat-ok');
      return { rempli: true, ok: false };
    });
    return enVol;
  }
  // Pas d'enregistrement du tout quand on ne fait que lire : le bouton unique
  // du bas de page ramasse les fiches par cette propriete, et une fiche qui ne
  // la porte pas est hors de sa portee.
  if(!lecture) f.jpEnregistrer = enregistrer;

  // ── L'APPOINT TMDB, FICHE PAR FICHE ───────────────────────────
  // Rend une promesse de code, que le bouton du haut compte :
  //   'ok'      quelque chose a été ajouté, et la fiche enregistrée
  //   'rien'    il n'y avait rien à ajouter, ou rien à redemander
  //   'inactif' pas de clé API dans config.js
  //   le reste  à vérifier à la main (cf. jpTmdbChercher)
  //
  // On ne redemande pas deux fois la même chose : « dernierTmdb » retient le
  // couple (titre, réalisateur) déjà soumis. Le bouton du haut, lui, force —
  // c'est tout son intérêt quand le créateur vient de corriger un nom.
  var dernierTmdb = '';
  var tmdbEnVol = null;

  function completerViaTmdb(forcer){
    if(!jpTmdbActif()) return Promise.resolve('inactif');
    var titre = cTitre.value.trim();
    var real  = cReal.value.trim();
    if(!titre) return Promise.resolve('rien');
    // Rien à compléter : le titre original est là ET il y a déjà des
    // variantes. Inutile de déranger TMDB.
    if(cVO.value.trim() && vars.length && (!cEN || cEN.value.trim())) return Promise.resolve('rien');
    if(!real){ direTmdb(t('jp_tmdb_sans_real')); return Promise.resolve('sans_real'); }
    var clef = jpTmdbNorm(titre) + '|' + jpTmdbNorm(real);
    if(!forcer && clef === dernierTmdb) return Promise.resolve('rien');
    if(tmdbEnVol) return tmdbEnVol;
    dernierTmdb = clef;
    direTmdb(t('jp_tmdb_cherche'));

    tmdbEnVol = jpTmdbChercher(titre, real).then(function(r){
      tmdbEnVol = null;
      var film = r && r.film;
      var nom  = film ? (film.titre_en || film.titre_original || titre) : '';
      if(!r || r.etat === 'introuvable'){ direTmdb(t('jp_tmdb_introuvable')); return 'introuvable'; }
      if(r.etat === 'ambigu'){ direTmdb(t('jp_tmdb_ambigu')); return 'ambigu'; }
      if(r.etat === 'real_different'){
        direTmdb(t('jp_tmdb_real_different', [nom, (film.realisateurs || []).join(', ')]));
        return 'real_different';
      }

      // ON AJOUTE, ON NE REMPLACE PAS. Un titre original déjà saisi reste
      // tel quel, une variante déjà présente n'est pas doublée, et un titre
      // qui répète le titre attendu n'apporte rien : pour un film français,
      // TMDB ne remplit donc souvent rien, et c'est normal.
      var nTitre = jpTmdbNorm(titre);
      var vo = (film.titre_original || '').trim();
      var en = (film.titre_en || '').trim();
      var ajouts = 0;
      if(vo && !cVO.value.trim() && jpTmdbNorm(vo) !== nTitre){ cVO.value = vo; ajouts++; }
      var nVO = jpTmdbNorm(cVO.value);
      var dejaConnu = function(x){
        var nx = jpTmdbNorm(x);
        if(!nx || nx === nTitre || nx === nVO) return true;
        return vars.some(function(v){ return jpTmdbNorm(v) === nx; });
      };
      // Le titre anglais va a DEUX endroits, et ce n'est pas un doublon :
      // dans son champ, ou il sert a AFFICHER (version anglaise du site), et
      // dans les variantes, ou il sert a RECONNAITRE une reponse ecrite en
      // anglais. L'un ne remplace pas l'autre.
      if(en && cEN && !cEN.value.trim()){ cEN.value = en; ajouts++; }
      if(en && !dejaConnu(en) && vars.length < 20){ vars.push(en); dessinerPuces(); ajouts++; }

      if(!ajouts){ direTmdb(t('jp_tmdb_rien_a_ajouter', nom)); return 'rien'; }
      direTmdb(t('jp_tmdb_ok', [nom, film.annee || '']));
      return enregistrer().then(function(x){ return (x && x.ok) ? 'ok' : 'erreur'; });
    }, function(e){
      tmdbEnVol = null;
      // Une panne ne condamne pas la fiche : on le dit, et on oublie le
      // couple pour que la tentative suivante reparte vraiment.
      dernierTmdb = '';
      direTmdb(t('jp_tmdb_erreur'));
      console.warn('photogramme : TMDB injoignable', e);
      return 'erreur';
    });
    return tmdbEnVol;
  }
  if(!lecture) f.jpTmdb = completerViaTmdb;

  // L'ENREGISTREMENT AUTOMATIQUE. A la sortie de la fiche, et non a la
  // frappe : ecrire a chaque touche ferait trente requetes par titre, et un
  // demi-titre dans la base entre deux. On ne renvoie que si quelque chose a
  // change depuis le dernier envoi reussi.
  //
  // Une fiche de partie commencee reste concernee : son image est figee,
  // mais son titre attendu se corrige jusqu'a la fin — c'est meme la seule
  // chose qu'on puisse encore y faire.
  droite.addEventListener('focusout', function(ev){
    // On consulte la fiche d'un autre : il n'y a rien a absorber, rien a
    // comparer et surtout rien a envoyer.
    if(lecture) return;
    // D'abord absorber la variante en cours, AVANT de comparer la signature :
    // selon le navigateur, ce focusout peut preceder le blur du champ d'ajout,
    // et la variante manquerait alors l'envoi qui part juste en dessous.
    absorberVariante();
    // Un deplacement DANS la meme fiche ne vaut pas sortie.
    if(ev.relatedTarget && droite.contains(ev.relatedTarget)) return;
    if(!cTitre.value.trim()) return;      // une fiche vide n'est pas une erreur
    // L'appoint TMDB est DEMANDE ici, mais on ne l'attend pas : un service
    // exterieur ne doit jamais retarder l'enregistrement, qui est le filet
    // de securite de toute la preparation. Quand TMDB repond et remplit
    // quelque chose, il enregistre lui-meme.
    completerViaTmdb(false);
    if(signature() === dernierEnvoi) return;
    enregistrer();
  });

  barre.appendChild(etat);
  droite.appendChild(barre);
  // LECTURE SEULE : on neutralise la colonne de saisie d'un seul geste, plutot
  // que champ par champ. Un champ oublie dans une liste ecrite a la main, et la
  // fiche d'un autre redeviendrait modifiable a l'ecran.
  if(lecture){
    var inertes = droite.querySelectorAll('input, button');
    for(var q = 0; q < inertes.length; q++) inertes[q].disabled = true;
  }
  f.appendChild(droite);
  return f;
}

function jpChamp(type, placeholder, valeur, max){
  var i = document.createElement('input');
  i.type = type;
  i.className = 'jp-saisie-simple';
  i.placeholder = placeholder;
  i.setAttribute('aria-label', placeholder);
  i.value = valeur;
  if(max) i.maxLength = max;
  return i;
}

function jpBoutonNu(texte, libelle, action, desactive){
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'jp-btn-nu';
  b.textContent = texte;
  b.title = libelle;
  b.setAttribute('aria-label', libelle);
  b.disabled = !!desactive;
  b.addEventListener('click', action);
  return b;
}

// Echanger deux positions demande un detour : la contrainte d'unicite
// (session, position) refuse le passage par un etat ou deux lignes portent
// le meme numero. On gare donc la premiere sur une position libre.
var JP_DEPLACE = false;   // un deplacement est en route

function jpDeplacer(i, sens){
  var j = i + sens;
  if(JP_DEPLACE || j < 0 || j >= JP_PHOTOS.length) return;
  var a = JP_PHOTOS[i], b = JP_PHOTOS[j];
  var garage = 900 + i;
  // Une seule permutation a la fois, et chaque reponse est verifiee : la base
  // rend ses refus sans lever d'erreur, et deux appuis rapproches se croisaient.
  function placer(photo, position){
    return JP_SB.from('jeu_photogrammes').update({ position: position }).eq('id', photo.id).then(function(r){
      if(r && r.error) throw tcSbError(r.error, 'jeu_photogrammes/deplacer');
    });
  }
  JP_DEPLACE = true;
  placer(a, garage)
    .then(function(){ return placer(b, a.position); })
    .then(function(){ return placer(a, b.position); })
    .then(function(){
      JP_DEPLACE = false;
      var tmp = a.position; a.position = b.position; b.position = tmp;
      JP_PHOTOS.sort(function(x, y){ return x.position - y.position; });
      jpRendreFiches();
    }, function(e){
      JP_DEPLACE = false;
      jpAlerte('jp-studio-msg', jpErreur(e));
      if(JP_BROUILLON) jpChargerPhotosStudio(JP_BROUILLON.id).catch(function(){});
    });
}

// Le bouton « Melanger l'ordre » ne se montre qu'a bon escient : il faut au
// moins deux photogrammes a permuter, un studio ou l'on ecrit (donc pas la
// partie d'un autre), et une partie qui n'a pas commence — apres le depart,
// la base refuse de changer une position, et l'ordre est de toute facon celui
// que les joueurs ont deja sous les yeux.
function jpMajBarreOrdre(){
  var barre = jpEl('jp-barre-ordre');
  if(!barre) return;
  var fige = JP_BROUILLON && JP_BROUILLON.publiee && jpEtat(JP_BROUILLON) !== 'a_venir';
  barre.style.display = (JP_PHOTOS.length > 1 && !JP_STUDIO_LECTURE && !fige) ? '' : 'none';
}

// ── MELANGER L'ORDRE DES PHOTOGRAMMES ─────────────────────────────────────
// Les fleches de chaque fiche deplacent d'un cran. Sur une partie de trente
// photogrammes deposes dans l'ordre du dossier, obtenir un ordre quelconque
// demandait a peu pres autant de clics que de fiches ; ce bouton-ci rebat les
// cartes d'un coup.
//
// POINT DELICAT, LE MEME QUE DANS jpDeplacer : deux photogrammes d'une meme
// partie ne peuvent pas porter le meme numero, et un melange croise presque
// toujours plusieurs numeros a la fois. On procede donc en deux temps. Tout
// ce qui bouge part d'abord au garage — a partir de 900, hors de la plage
// reellement utilisee (1 a 100) mais dans celle qu'autorise le CHECK (1 a
// 999) —, puis redescend a sa place definitive. Un photogramme qui ne bouge
// pas garde son numero du debut a la fin : personne d'autre ne le vise.
function jpMelanger(){
  if(JP_STUDIO_LECTURE) return Promise.resolve();
  if(JP_PHOTOS.length < 2) return Promise.resolve();
  if(!confirm(t('jp_confirme_melange'))) return Promise.resolve();

  // Fisher-Yates, sur une copie. On retire quand le sort rend exactement
  // l'ordre de depart : sur deux photogrammes cela arrive une fois sur deux,
  // et un bouton qui ne fait rien a tout l'air d'un bouton casse.
  var ordre = JP_PHOTOS.slice();
  for(var essai = 0; essai < 8; essai++){
    for(var i = ordre.length - 1; i > 0; i--){
      var j = Math.floor(Math.random() * (i + 1));
      var g = ordre[i]; ordre[i] = ordre[j]; ordre[j] = g;
    }
    var change = false;
    for(var k = 0; k < ordre.length; k++){
      if(ordre[k].position !== k + 1){ change = true; break; }
    }
    if(change) break;
  }

  var mouvements = [];
  ordre.forEach(function(ph, rang){
    if(ph.position !== rang + 1) mouvements.push({ photo: ph, vise: rang + 1 });
  });
  if(!mouvements.length) return Promise.resolve();

  var btn = jpEl('jp-btn-melanger');
  if(btn) btn.disabled = true;
  jpAlerte('jp-studio-msg', t('jp_melange_en_cours'), 'info');

  function placer(photo, position){
    return JP_SB.from('jeu_photogrammes').update({ position: position }).eq('id', photo.id).then(function(r){
      if(r && r.error) throw tcSbError(r.error, 'jeu_photogrammes/melange');
    });
  }

  // Une ecriture apres l'autre, comme pour la renumerotation : cent requetes
  // lancees ensemble se genent, et c'est l'ordre des deux temps — tout au
  // garage, puis tout a sa place — qui evite la collision de numeros.
  var suite = Promise.resolve();
  mouvements.forEach(function(m, rang){
    suite = suite.then(function(){ return placer(m.photo, 900 + rang); });
  });
  mouvements.forEach(function(m){
    suite = suite.then(function(){
      return placer(m.photo, m.vise).then(function(){ m.photo.position = m.vise; });
    });
  });

  return suite.then(function(){
    if(btn) btn.disabled = false;
    JP_PHOTOS.sort(function(x, y){ return x.position - y.position; });
    jpRendreFiches();
    jpAlerte('jp-studio-msg', t('jp_melange_fait'), 'ok');
    jpAnnoncer(t('jp_melange_fait'));
  }, function(e){
    if(btn) btn.disabled = false;
    // Arrete a mi-chemin, la base porte un ordre que l'ecran ne connait pas,
    // et peut-etre encore des numeros de garage. On relit ce qu'elle contient
    // reellement plutot que de laisser croire a un ordre qui n'existe pas.
    jpAlerte('jp-studio-msg', jpErreur(e));
    if(JP_BROUILLON) jpChargerPhotosStudio(JP_BROUILLON.id).catch(function(){});
  });
}

function jpRetirerPhoto(p){
  if(!confirm(t('jp_confirme_retrait'))) return;
  JP_SB.from('jeu_photogrammes').delete().eq('id', p.id).then(function(r){
    if(r && r.error){ jpAlerte('jp-studio-msg', jpErreur(r.error)); return; }
    // Le fichier aussi : sans cela, le seau se remplit d'images orphelines.
    JP_SB.storage.from('photogrammes').remove([p.image_path]).then(function(){}, function(){});
    JP_PHOTOS = JP_PHOTOS.filter(function(x){ return x.id !== p.id; });
    delete JP_SECRETS[String(p.id)];
    jpRendreFiches();
    // Retirer le 3 d'une serie de cinq laissait 1, 2, 4, 5. On renumerote.
    jpRenumeroter();
  }, function(e){ jpAlerte('jp-studio-msg', jpErreur(e)); });
}

// Redonne aux photogrammes les numeros 1, 2, 3… sans trou.
//
// POINT DELICAT : deux photogrammes d'une meme partie ne peuvent pas porter
// le meme numero. On les traite donc du plus petit au plus grand : chaque
// numero vise vient d'etre libere par celui d'avant, ou l'etait deja. Dans ce
// sens-la, et dans celui-la seulement, aucune collision n'est possible — on
// n'a pas besoin des positions de garage de « jpDeplacer », qui, lui, echange
// deux numeros tous les deux occupes.
function jpRenumeroter(){
  var aFaire = [];
  JP_PHOTOS.forEach(function(x, i){
    if(x.position !== i + 1) aFaire.push({ photo: x, vise: i + 1 });
  });
  if(!aFaire.length) return Promise.resolve();

  var suite = Promise.resolve();
  aFaire.forEach(function(w){
    suite = suite.then(function(){
      return JP_SB.from('jeu_photogrammes').update({ position: w.vise }).eq('id', w.photo.id)
        .then(function(r){
          if(r && r.error) throw tcSbError(r.error, 'jeu_photogrammes/renumerotation');
          w.photo.position = w.vise;
        });
    });
  });
  return suite.then(function(){
    jpRendreFiches();
  }, function(e){
    // La renumerotation a echoue a mi-chemin : on le dit, et on redessine
    // ce que la base contient reellement plutot que de laisser croire a un
    // ordre qui n'existe pas.
    jpAlerte('jp-studio-msg', jpErreur(e));
    if(JP_BROUILLON) jpChargerPhotosStudio(JP_BROUILLON.id).catch(function(){});
  });
}


// Remplace l'image d'un photogramme en gardant sa position.
//
// POINT DELICAT : on envoie le fichier sous un chemin NEUF, jamais par-dessus
// l'ancien. Le seau est public, donc servi par un cache de diffusion :
// reecrire a la meme adresse laisserait reapparaitre l'ancienne image, chez
// les uns ou les autres, parfois pendant des heures. Une adresse neuve n'a
// pas ce probleme. L'ancien fichier, lui, est retire juste apres.
function jpRemplacerImage(p, fichier, imgEl, etatEl, btn){
  var cheminNeuf = null;
  var ancien = p.image_path;
  btn.disabled = true;
  etatEl.classList.remove('jp-fiche-etat-ok');
  etatEl.textContent = t('jp_prepare');

  jpVraieImage(fichier).then(function(ok){
    if(!ok) throw new Error(t('jp_err_format'));
    return jpReduire(fichier);
  }).then(function(red){
    var ext = red.type === 'image/webp' ? 'webp' : 'jpg';
    cheminNeuf = JP_MOI.id + '/' + p.session_id + '/' + jpAlea() + '.' + ext;
    return tcWithRetryTimeout(function(){
      return JP_SB.storage.from('photogrammes').upload(cheminNeuf, red.blob, { contentType: red.type, upsert: false });
    }, { timeoutMs: 45000 }).then(function(r){
      if(r && r.error) throw tcSbError(r.error, 'storage/remplacement');
      return tcWithRetryTimeout(function(){
        return JP_SB.from('jeu_photogrammes')
          .update({ image_path: cheminNeuf, largeur: red.largeur, hauteur: red.hauteur })
          .eq('id', p.id).select().single();
      });
    });
  }).then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_photogrammes/remplacement');
    // L'ancienne image ne sert plus a rien : on la retire du seau.
    if(ancien) JP_SB.storage.from('photogrammes').remove([ancien]).then(function(){}, function(){});
    p.image_path = cheminNeuf;
    if(r.data){ p.largeur = r.data.largeur; p.hauteur = r.data.hauteur; }
    JP_URLS[String(p.id)] = jpUrlImage(cheminNeuf);
    imgEl.src = JP_URLS[String(p.id)];
    btn.disabled = false;
    etatEl.textContent = t('jp_image_remplacee');
    etatEl.classList.add('jp-fiche-etat-ok');
  }).catch(function(e){
    // L'envoi a reussi mais l'enregistrement a echoue : on ne laisse pas de
    // fichier orphelin derriere nous.
    if(cheminNeuf) JP_SB.storage.from('photogrammes').remove([cheminNeuf]).then(function(){}, function(){});
    btn.disabled = false;
    etatEl.textContent = jpErreur(e);
  });
}


// ── 9. L'ENVOI DES IMAGES ──────────────────────────────────────────────────

// Un photogramme sorti d'un lecteur vidéo pèse souvent 3 à 6 Mo. Tel quel,
// il coûte dix secondes d'envoi au créateur, et surtout une attente au
// joueur, au moment précis où elle se paie. On le réduit donc ICI, dans le
// navigateur, avant même de partir : 1600 px de large au plus, en WebP.
// Un fichier de 5 Mo descend ainsi autour de 250 Ko sans perte visible à
// l'écran.
var JP_IMG_MAX = 1600;
var JP_IMG_QUALITE = 0.82;

function jpWebpDispo(){
  try{
    var c = document.createElement('canvas');
    c.width = c.height = 1;
    return c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
  }catch(e){ return false; }
}

function jpReduire(fichier){
  return new Promise(function(resolve, reject){
    var url = URL.createObjectURL(fichier);
    var im = new Image();
    im.onload = function(){
      try{
        var ech = Math.min(1, JP_IMG_MAX / Math.max(im.naturalWidth, im.naturalHeight));
        var l = Math.max(1, Math.round(im.naturalWidth * ech));
        var h = Math.max(1, Math.round(im.naturalHeight * ech));
        var c = document.createElement('canvas');
        c.width = l; c.height = h;
        var ctx = c.getContext('2d');
        ctx.drawImage(im, 0, 0, l, h);
        var type = jpWebpDispo() ? 'image/webp' : 'image/jpeg';
        c.toBlob(function(blob){
          URL.revokeObjectURL(url);
          if(!blob){ reject(new Error(t('jp_err_image'))); return; }
          resolve({ blob: blob, type: type, largeur: l, hauteur: h });
        }, type, JP_IMG_QUALITE);
      }catch(e){
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    im.onerror = function(){ URL.revokeObjectURL(url); reject(new Error(t('jp_err_image'))); };
    im.src = url;
  });
}

// On verifie les premiers octets, pas l'extension : un fichier renomme en
// .jpg n'est pas une image. Meme garde-fou que pour les avatars (submit.js).
//
// Le BMP est accepte depuis l'ajout du format : il entre tel quel, mais il
// ne RESTE pas en BMP. Comme les autres, il passe par le canevas de
// jpReduire() qui le redessine en WebP (ou en JPEG) : un BMP de 12 Mo repart
// a quelques centaines de ko. Rien d'autre a changer dans la chaine.
function jpVraieImage(fichier){
  return new Promise(function(resolve){
    var fr = new FileReader();
    fr.onload = function(ev){
      var o = new Uint8Array(ev.target.result);
      resolve(
        (o[0] === 0xFF && o[1] === 0xD8 && o[2] === 0xFF) ||            // JPEG
        (o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4E && o[3] === 0x47) || // PNG
        (o[0] === 0x52 && o[1] === 0x49 && o[2] === 0x46 && o[3] === 0x46) || // RIFF (WebP)
        (o[0] === 0x42 && o[1] === 0x4D)                                 // BMP (« BM »)
      );
    };
    fr.onerror = function(){ resolve(false); };
    fr.readAsArrayBuffer(fichier.slice(0, 4));
  });
}

// Le depot d'images cree le brouillon s'il n'existe pas encore : c'est le
// premier geste reellement engageant du studio, et il n'y a plus de bouton
// « Enregistrer » pour le faire a sa place. Taper un titre puis renoncer ne
// consomme donc aucune des cinq parties autorisees par jour.
function jpDeposerFichiers(fichiers){
  // UNE COPIE, TOUT DE SUITE. Le champ de fichiers est vide juste apres cet
  // appel, et sa liste se vide avec lui. Au premier depot, le brouillon se
  // cree d'abord : la liste revenait vide, et le studio repondait « 100
  // photogrammes au maximum » a quelqu'un qui n'en avait depose aucun.
  fichiers = Array.prototype.slice.call(fichiers || []);
  if(!jpExigeConnexion()) return;
  if(JP_BROUILLON) return jpEnvoyerFichiers(fichiers);
  jpAlerte('jp-studio-msg', '');
  jpAssurerBrouillon().then(function(){
    jpEnvoyerFichiers(fichiers);
  }, function(e){
    jpAlerte('jp-studio-msg', jpErreur(e));
    if(tcIsAuthError(e)) tcNotifyAuthExpired();
  });
}

// Nombre maximum de photogrammes dans une partie.
//
// Ce plafond est DOUBLE : ici pour l'interface (le lot depose est tronque a
// cette valeur) et en base dans jeu_plafonne_photogrammes(), qui seule
// protege vraiment la table. Changer l'un sans l'autre ne sert a rien :
// relever le nombre ici ferait echouer les insertions au-dela du plafond de
// la base, l'abaisser ici ne fermerait rien du tout.
//
// Les deux textes affiches (jp_depot_petit et jp_err_trop_images, dans
// i18n.js, et le repli en dur dans photogramme.html) citent ce nombre.
//
// Maximum tenable : 100. Voir le commentaire de jpDeplacer() plus haut.
var JP_MAX_PHOTOGRAMMES = 100;

function jpEnvoyerFichiers(fichiers){
  if(!JP_BROUILLON){ jpAlerte('jp-studio-msg', t('jp_err_enregistrer_dabord')); return; }
  var reste = JP_MAX_PHOTOGRAMMES - JP_PHOTOS.length;
  var lot = Array.prototype.slice.call(fichiers, 0, Math.max(0, reste));
  if(!lot.length){ jpAlerte('jp-studio-msg', t('jp_err_trop_images')); return; }

  var zone = jpEl('jp-envois');
  // Les envois s'enchainent un par un : dix requetes simultanees sur un
  // telephone en 4G se gelent les unes les autres, et on perd la barre de
  // progression. L'un apres l'autre est plus lent sur le papier, plus sur
  // dans la vraie vie.
  var suite = Promise.resolve();
  lot.forEach(function(f){
    var ligne = document.createElement('div');
    ligne.className = 'jp-aide';
    ligne.textContent = f.name + ' — ' + t('jp_prepare');
    var jauge = document.createElement('div');
    jauge.className = 'jp-jauge';
    var barre = document.createElement('div');
    barre.className = 'jp-jauge-barre';
    jauge.appendChild(barre);
    ligne.appendChild(jauge);
    zone.appendChild(ligne);

    suite = suite.then(function(){
      barre.style.width = '15%';
      // Le jeton avant chaque image, et non une seule fois pour tout le lot :
      // trente envois peuvent couvrir plus d'une heure, et c'est au milieu du
      // lot que l'expiration frappait.
      return jpSessionFraiche().then(function(){ return jpVraieImage(f); }).then(function(ok){
        if(!ok) throw new Error(t('jp_err_format'));
        barre.style.width = '35%';
        return jpReduire(f);
      }).then(function(red){
        barre.style.width = '55%';
        var ext = red.type === 'image/webp' ? 'webp' : 'jpg';
        var chemin = JP_MOI.id + '/' + JP_BROUILLON.id + '/' + jpAlea() + '.' + ext;
        return tcWithRetryTimeout(function(){
          return JP_SB.storage.from('photogrammes').upload(chemin, red.blob, { contentType: red.type, upsert: false });
        }, { timeoutMs: 45000 }).then(function(r){
          if(r && r.error) throw tcSbError(r.error, 'storage/photogrammes');
          barre.style.width = '80%';
          var pos = JP_PHOTOS.length ? Math.max.apply(null, JP_PHOTOS.map(function(x){ return x.position; })) + 1 : 1;
          return JP_SB.from('jeu_photogrammes').insert({
            session_id: JP_BROUILLON.id, position: pos,
            image_path: chemin, largeur: red.largeur, hauteur: red.hauteur
          }).select().single();
        });
      }).then(function(r){
        if(r && r.error) throw tcSbError(r.error, 'jeu_photogrammes/insert');
        barre.style.width = '100%';
        JP_PHOTOS.push(r.data);
        JP_URLS[String(r.data.id)] = jpUrlImage(r.data.image_path);
        ligne.parentNode.removeChild(ligne);
        jpRendreFiches();
      }).catch(function(e){
        // Session expiree au milieu d'un lot : on le dit une bonne fois, au
        // lieu de laisser trente lignes rouges sans explication.
        if(tcIsAuthError(e)) tcNotifyAuthExpired();
        ligne.textContent = f.name + ' — ' + jpErreur(e);
        barre.style.background = 'var(--rouge)';
      });
    });
  });
  return suite;
}


// ── 10. PUBLIER, SUPPRIMER ─────────────────────────────────────────────────

// ── LE BOUTON UNIQUE ───────────────────────────────────────────────────────
// « Enregistrer » puis « Publier » étaient deux gestes, et le premier
// s'oubliait. Il n'en reste qu'un, qui fait les trois choses dans l'ordre :
//
//   1. les reglages de la partie (titre, horaires, bareme) ;
//   2. toutes les fiches qui ne sont pas deja enregistrees ;
//   3. la publication.
//
// Sur une partie deja publiee, l'etape 3 saute : le bouton s'appelle alors
// « Enregistrer les modifications », et c'est le seul moyen d'en corriger
// le titre.
function jpCreerLaPartie(){
  if(!jpExigeConnexion()) return;
  // Le bouton est masque quand on consulte la partie d'un autre ; ce verrou-ci
  // est la pour le raccourci clavier et pour le jour ou l'on deplacera le
  // bouton sans y penser.
  if(JP_STUDIO_LECTURE) return;
  var btn = jpEl('jp-btn-publier');
  var etatEl = jpEl('jp-studio-etat');
  var dejaPubliee = !!(JP_BROUILLON && JP_BROUILLON.publiee);

  // On valide AVANT de rien ecrire : rien de pire qu'une partie a moitie
  // publiee parce qu'une date etait a l'envers.
  var f = jpLireFormulaire();
  if(f.erreur){ jpAlerte('jp-studio-msg', f.erreur); return; }
  if(!dejaPubliee && !JP_PHOTOS.length){ jpAlerte('jp-studio-msg', t('jp_err_sans_photo')); return; }
  if(!dejaPubliee && !confirm(t('jp_confirme_publier'))) return;

  btn.disabled = true;
  jpAlerte('jp-studio-msg', '');
  function dire(txt){ if(etatEl) etatEl.textContent = txt; }

  dire(t('jp_etape_reglages'));
  jpSessionFraiche()
    .then(jpEnregistrerReglages)
    .then(function(){
      dire(t('jp_etape_fiches'));
      return jpEnregistrerToutesLesFiches(function(fait, total){
        dire(t('jp_tout_en_cours', [fait, total]));
      });
    })
    .then(function(bilan){
      // Une fiche sans titre attendu empeche la publication — c'est la base
      // qui le dit aussi, mais autant le dire avant de l'appeler pour rien.
      if(bilan.echecs) throw new Error(t('jp_err_fiches_echec', bilan.echecs));
      if(!dejaPubliee){
        var sans = JP_PHOTOS.filter(function(p){
          var s = JP_SECRETS[String(p.id)];
          return !s || !s.titre_attendu;
        });
        if(sans.length) throw new Error(t('jp_err_sans_titre', sans.length));
      }
      if(dejaPubliee) return JP_BROUILLON;
      dire(t('jp_etape_publication'));
      return tcWithRetryTimeout(function(){
        return JP_SB.from('jeu_sessions').update({ publiee: true }).eq('id', JP_BROUILLON.id).select(JP_COLONNES_PARTIE).single();
      }).then(function(r){
        if(r && r.error) throw tcSbError(r.error, 'jeu_sessions/publier');
        JP_BROUILLON = Object.assign({}, JP_BROUILLON, r.data);
        JP_PARTIES = [];
        return JP_BROUILLON;
      });
    })
    .then(function(){
      btn.disabled = false;
      jpRemplirStudio(JP_BROUILLON);
      jpAlerte('jp-studio-msg', dejaPubliee ? t('jp_enregistree') : t('jp_publiee', JP_BROUILLON.code), 'ok');
    })
    .catch(function(e){
      btn.disabled = false;
      dire('');
      if(tcIsAuthError(e)) tcNotifyAuthExpired();
      jpAlerte('jp-studio-msg', jpErreur(e));
    });
}

function jpSupprimerPartie(){
  if(!JP_BROUILLON || JP_STUDIO_LECTURE) return;
  // Une partie jamais publiee ne coute rien a personne. Une partie jouee
  // emporte avec elle les reponses et LE CLASSEMENT PUBLIC : on ne demande
  // pas la meme chose dans les deux cas.
  var etat = jpEtat(JP_BROUILLON);
  var question = (etat === 'brouillon' || etat === 'a_venir')
    ? t('jp_confirme_suppression')
    : t('jp_confirme_suppression_jouee');
  if(!confirm(question)) return;
  var chemins = JP_PHOTOS.map(function(p){ return p.image_path; });
  JP_SB.from('jeu_sessions').delete().eq('id', JP_BROUILLON.id).then(function(r){
    if(r && r.error){ jpAlerte('jp-studio-msg', jpErreur(r.error)); return; }
    if(chemins.length) JP_SB.storage.from('photogrammes').remove(chemins).then(function(){}, function(){});
    JP_BROUILLON = null;
    JP_PARTIES = [];
    jpAller('#parties');
  }, function(e){ jpAlerte('jp-studio-msg', jpErreur(e)); });
}


// ── 11. OUVRIR UNE PARTIE ──────────────────────────────────────────────────

function jpQuitterPartie(){
  jpChatVers(null);
  JP_MESSAGES = [];
  JP_CHAT_CHARGE = false;
  JP_REVELE = {};
  JP_REFUS = {};
  JP_SOLUTIONS = [];
  JP_STATS = {};
  JP_TROUVES_EN_VOL = false;
  JP_TROUVES_A_REFAIRE = false;
  JP_JETON++;
  ['jp-gerer-avant', 'jp-gerer-resultats'].forEach(function(id){
    var b = jpEl(id);
    if(b) b.style.display = 'none';
  });
  if(JP_CANAL){ try{ JP_SB.removeChannel(JP_CANAL); }catch(e){} JP_CANAL = null; }
  if(JP_HORLOGE){ clearInterval(JP_HORLOGE); JP_HORLOGE = null; }
  JP_PARTIE = null;
  JP_PHOTOS = [];
  JP_MES = {};
  JP_INDICES = {};
  JP_SCORES = [];
  JP_SECRETS = {};
  JP_PRECHARGE = false;
  JP_PLATEAU_PRET = false;
  JP_ETAT = '';
  jpFermerPleinSansFocus();
  jpMajMode();

  // ── CE QUE LES ANIMATIONS SE RAPPELLENT ──────────────────────────────────
  // Toutes les animations de cette page reposent sur une seule question :
  // « est-ce que cela vient d'arriver ? » Elles tiennent donc des registres
  // de ce qu'elles ont deja vu, et ces registres appartiennent a UNE partie.
  // Sans cette remise a zero, ouvrir une seconde partie n'aurait annonce
  // aucune trouvaille (tout aurait semble deja vu) et le classement aurait
  // cru que chacun venait de changer de place.
  JP_INDICES_VUS = {};
  JP_INDICES_CONNUS = {};
  JP_INDICES_AMORCE = false;
  JP_TROUVES_AMORCE = false;
  JP_PRESENTS_VUS = {};
  JP_RANGS_PRECEDENTS = {};
  JP_RES_ANIME = false;
  JP_FILET_N = -1;
  JP_FILET_PLEIN = -1;
  // Un bandeau fugitif de l'ancienne partie n'a rien a dire dans la nouvelle.
  if(JP_FLASH_MINUTEUR){ clearTimeout(JP_FLASH_MINUTEUR); JP_FLASH_MINUTEUR = null; }
  var zf = jpEl('jp-flash');
  if(zf){ zf.hidden = true; zf.className = 'jp-flash'; jpVider(zf); }
}

function jpOuvrirPartie(code){
  // Changer de partie sans fermer la precedente laissait son canal Realtime
  // ouvert, et `jpAbonner` renoncait a s'abonner a la nouvelle : on recevait
  // le direct d'une partie qu'on ne regardait plus.
  if(JP_PARTIE && JP_PARTIE.code !== code) jpQuitterPartie();
  var jeton = ++JP_JETON;
  jpAfficher('jeu');
  jpEl('jp-avant').style.display = '';
  jpEl('jp-pendant').style.display = 'none';
  jpEl('jp-avant-chrono').textContent = '…';
  jpEl('jp-avant-titre').textContent = '';

  tcWithRetryTimeout(function(){
    return JP_SB.from('jeu_sessions').select(JP_COLONNES_PARTIE).eq('code', code).single();
  }).then(function(r){
    if(jeton !== JP_JETON) return;
    if(r && r.error) throw tcSbError(r.error, 'jeu_sessions/ouvrir');
    JP_PARTIE = r.data;
    return jpChargerGens([JP_PARTIE.createur_id]).then(function(){
      if(jeton !== JP_JETON) return;
      jpDemarrerPartie(jeton);
    });
  }).catch(function(e){
    if(jeton !== JP_JETON) return;
    jpEl('jp-avant-titre').textContent = t('jp_partie_introuvable');
    jpEl('jp-avant-chrono').textContent = '';
    jpEl('jp-avant-note').textContent = jpErreur(e);
  });
}

// La partie en cours n'a-t-elle pas d'heure de fin annoncee ?
function jpSansFin(){
  return !!(JP_PARTIE && JP_PARTIE.cloture_manuelle && !JP_PARTIE.cloture_at);
}

function jpSuisCreateur(){
  return !!(JP_MOI && JP_PARTIE && String(JP_PARTIE.createur_id) === String(JP_MOI.id));
}

function jpDemarrerPartie(jeton){
  var etat = jpEtat(JP_PARTIE);
  jpEl('jp-avant-titre').textContent = JP_PARTIE.titre;
  jpEl('jp-jeu-titre').textContent = JP_PARTIE.titre;
  jpEl('jp-res-titre').textContent = JP_PARTIE.titre;

  jpAbonner();
  jpChargerChat();
  jpBoucleHorloge(jeton);

  if(etat === 'terminee' || etat === 'annulee'){ jpMontrerResultats(jeton); return; }
  if(etat === 'brouillon'){ jpAller('#studio/' + JP_PARTIE.id); return; }

  jpBasculerEtat(jeton, etat);
}

// Le passage « à venir → préchargement → en cours → terminée » se fait ici,
// à la seconde près, sans rien demander au serveur : chaque navigateur
// connaît l'heure du serveur et les horaires de la partie. Tout le monde
// bascule donc au même instant.
function jpBasculerEtat(jeton, etat){
  if(jeton !== JP_JETON || JP_ETAT === etat) return;
  JP_ETAT = etat;

  if(etat === 'a_venir'){
    jpEl('jp-avant').style.display = '';
    jpEl('jp-pendant').style.display = 'none';
    jpEl('jp-avant-note').textContent = t('jp_avant_note', JP_PARTIE.titre);
    jpEl('jp-gerer-avant').style.display = jpSuisCreateur() ? '' : 'none';
    return;
  }

  if(etat === 'preroll' || etat === 'en_cours'){
    if(!JP_PRECHARGE){ JP_PRECHARGE = true; jpChargerJeu(jeton); }
    if(etat === 'preroll'){
      jpEl('jp-avant-note').textContent = t('jp_preroll_note');
      return;
    }
    jpEl('jp-avant').style.display = 'none';
    jpEl('jp-pendant').style.display = '';
    jpChatVers(null);          // la discussion reprend sa place dans la colonne
    jpPreparerJeu();
    // A4 · LE LEVER DE RIDEAU. Le decompte disparaissait et le plateau
    // apparaissait d'un coup : rien ne disait que la partie venait de
    // commencer. 350 ms, et le depart se voit. Pose APRES jpPreparerJeu,
    // pour que le plateau monte une fois rempli et non pendant.
    jpRejouer(jpEl('jp-pendant'), 'jp-rideau');
    jpMajMode();
    return;
  }

  if(etat === 'terminee'){ jpMontrerResultats(jeton); }
}

function jpBoucleHorloge(jeton){
  if(JP_HORLOGE) clearInterval(JP_HORLOGE);
  function battre(){
    if(jeton !== JP_JETON || !JP_PARTIE){ clearInterval(JP_HORLOGE); JP_HORLOGE = null; return; }
    var etat = jpEtat(JP_PARTIE);
    if(etat !== JP_ETAT) jpBasculerEtat(jeton, etat);

    var n = jpMaintenant();
    if(etat === 'a_venir' || etat === 'preroll'){
      var av = jpEl('jp-avant-chrono');
      // LE DECOMPTE NE S'ECRIT QUE QUAND IL CHANGE. Il etait reecrit quatre
      // fois par seconde avec la meme valeur : c'est ce qui l'empechait de
      // battre — une animation ne se rejoue pas sur une classe deja posee —
      // et c'etaient trois ecritures sur quatre pour rien.
      if(av){
        var attente = jpDuree(Date.parse(JP_PARTIE.debut_at) - n);
        if(av.textContent !== attente){
          av.textContent = attente;
          // Les dix dernieres secondes : le nombre passe au rouge et bat
          // plus fort. C'est le seul moment ou l'attente devient un depart.
          av.classList.toggle('jp-avant-chrono-urgent',
                              Date.parse(JP_PARTIE.debut_at) - n < 10500);
          jpRejouer(av, 'jp-avant-bat');
        }
      }
    } else if(etat === 'en_cours'){
      var ch = jpEl('jp-chrono');
      if(!ch) return;
      // Cloture a la main : il n'y a pas de compte a rebours a montrer. On
      // affiche le temps ECOULE, qui est ce dont l'animateur a besoin pour
      // decider du moment d'arreter.
      if(jpSansFin()){
        var depuis = jpDuree(n - Date.parse(JP_PARTIE.debut_at));
        if(ch.textContent !== depuis){
          ch.textContent = depuis;
          ch.classList.remove('jp-chrono-urgent');
        }
        return;
      }
      var fin = Date.parse(JP_PARTIE.cloture_at || JP_PARTIE.fin_at);
      var reste = fin - n;
      // LE FILET DU TEMPS, en haut du bandeau. Repose a chaque battement
      // plutot qu'a chaque seconde : c'est ce qui le rend continu, et cela ne
      // coute qu'un `transform` — aucune ligne de la page n'est recalculee.
      jpMajFiletTemps(reste, fin - Date.parse(JP_PARTIE.debut_at));
      var txt = jpDuree(reste);
      if(ch.textContent !== txt){
        ch.textContent = txt;
        ch.classList.toggle('jp-chrono-urgent', reste < 60000);
        // Les dernieres minutes sont annoncees, pas seulement affichees.
        var s = Math.round(reste / 1000);
        if(s === 60 || s === 30 || s === 10){
          jpAnnoncer(t('jp_reste', txt));
          // Les trois memes seuils se voient desormais aussi : un battement
          // plus ample, une fois, sur le chrono.
          jpRejouer(ch, 'jp-chrono-seuil');
        }
      }
    }
  }
  battre();
  // 250 ms : assez serre pour que la bascule tombe a la bonne seconde, assez
  // large pour ne rien couter. Chaque battement recalcule tout a partir de
  // l'horloge du serveur : aucune derive ne s'accumule.
  JP_HORLOGE = setInterval(battre, 250);
}


// ── 12. CHARGER LE JEU ─────────────────────────────────────────────────────

// ── MES RÉPONSES À MOI ────────────────────────────────────────────────────
// `JP_MES` dit, photogramme par photogramme, où j'en suis. C'est de là que
// sortent la coche verte des pastilles de la pellicule, le verdict sous la
// saisie, et le compteur du bandeau noir.
//
// POURQUOI CETTE LECTURE EST MAINTENANT UNE FONCTION À PART. Elle vivait
// dans jpChargerJeu, qui ne tourne QU'UNE SEULE FOIS par partie (le drapeau
// JP_PRECHARGE l'interdit ensuite). Elle n'était donc rattrapable par rien.
function jpChargerMesReponses(){
  if(!JP_PARTIE || !jpConnecte()) return Promise.resolve();
  var jeton = JP_JETON;
  return JP_SB.from('jeu_reponses')
    .select('id,photogramme_id,texte,statut,points,elapsed_ms,submitted_at')
    .eq('session_id', JP_PARTIE.id).eq('contributor_id', JP_MOI.id)
    .then(function(r){
      if(jeton !== JP_JETON || !r || r.error) return;
      jpNoterMesReponses(r.data || []);
    }, function(){ /* le filet repassera */ });
}

function jpNoterMesReponses(lignes){
  JP_MES = {};
  (lignes || []).forEach(function(r){
    var k = String(r.photogramme_id);
    // On garde l'etat le plus avance : accepte > en attente > refuse.
    var a = JP_MES[k];
    if(!a || r.statut === 'accepte' || (a.statut === 'refuse' && r.statut === 'en_attente')){
      JP_MES[k] = { statut: r.statut, texte: r.texte, points: r.points, elapsed_ms: r.elapsed_ms };
    }
  });
  JP_PHOTOS.forEach(function(p){ jpMajVignette(p.id); });
  jpMajScoreBandeau();
  var p = JP_PHOTOS[JP_IDX];
  if(p){ jpRendreVerdictCourant(p); jpMajSaisie(p, false); }
}

// Les titres attendus de l'animateur, relus à part pour la même raison que
// mes réponses : si sa fiche de cinéphile arrive après jpChargerJeu, il
// arbitrerait toute la partie sans voir un seul titre attendu.
function jpChargerSecretsJeu(){
  if(!JP_PARTIE || !jpSuisCreateur()) return Promise.resolve();
  var jeton = JP_JETON;
  return JP_SB.from('jeu_photogrammes_secret').select(JP_COLONNES_SECRET_JEU)
    .eq('session_id', JP_PARTIE.id)
    .then(function(r){
      if(jeton !== JP_JETON || !r || r.error) return;
      JP_SECRETS = {};
      (r.data || []).forEach(function(s){ JP_SECRETS[String(s.photogramme_id)] = s; });
      var p = JP_PHOTOS[JP_IDX];
      if(p) jpRendreTrouve(p);
      // Le plateau d'arbitrage était déjà dessiné, mais sans les titres
      // attendus : on le refait.
      jpChargerArbitrage();
    }, function(){});
}

function jpChargerJeu(jeton){
  // ON FIGE LES DEUX DRAPEAUX ICI, ET ON NE LES REDEMANDE PLUS.
  //
  // C'ÉTAIT LE DÉFAUT DU COMPTEUR. Les requêtes sont empilées maintenant ;
  // leurs réponses sont lues APRÈS un aller-retour réseau. Or la fiche du
  // cinéphile (JP_MOI) arrive par une requête parallèle, et rien ne garantit
  // qu'elle soit là avant. Si elle arrivait ENTRE les deux, `jpConnecte()`
  // répondait faux au moment d'empiler et vrai au moment de lire : le
  // tableau des réponses était lu AVEC UN CRAN DE DÉCALAGE. `JP_MES` restait
  // vide pour toute la partie, le bandeau noir affichait « 0/30 » sans jamais
  // bouger, et les pastilles de la pellicule n'avaient pas de coche.
  var connecte = jpConnecte();
  var createur = jpSuisCreateur();
  var requetes = [
    JP_SB.from('jeu_photogrammes').select('id,session_id,position,image_path,largeur,hauteur')
      .eq('session_id', JP_PARTIE.id).order('position'),
    JP_SB.rpc('jeu_indices', { p_session_id: JP_PARTIE.id })
  ];
  if(connecte){
    requetes.push(JP_SB.from('jeu_reponses')
      .select('id,photogramme_id,texte,statut,points,elapsed_ms,submitted_at')
      .eq('session_id', JP_PARTIE.id).eq('contributor_id', JP_MOI.id));
  }
  if(createur){
    requetes.push(JP_SB.from('jeu_photogrammes_secret')
      .select(JP_COLONNES_SECRET_JEU)
      .eq('session_id', JP_PARTIE.id));
  }

  return Promise.all(requetes).then(function(res){
    if(jeton !== JP_JETON) return;
    if(res[0] && res[0].error) throw tcSbError(res[0].error, 'jeu_photogrammes/jeu');
    JP_PHOTOS = (res[0] && res[0].data) || [];
    // AUCUNE IMAGE : LA BASE NE LES DONNE PAS ENCORE. Sans prechargement (le
    // reglage par defaut), on les demande a l'instant du depart ; si l'horloge
    // d'ici avance d'une fraction de seconde sur celle du serveur, la reponse
    // est vide. On restait alors sur « Les images arrivent » jusqu'au
    // rechargement de la page. On redemande donc, aussitot.
    if(!JP_PHOTOS.length){ jpRetenterJeu(jeton, 600); return; }
    JP_PHOTOS.forEach(function(p){ JP_URLS[String(p.id)] = jpUrlImage(p.image_path); });

    JP_INDICES = {};
    ((res[1] && res[1].data) || []).forEach(function(i){
      var k = String(i.photogramme_id);
      (JP_INDICES[k] = JP_INDICES[k] || []).push(i);
    });

    var i = 2;
    if(connecte){
      jpNoterMesReponses((res[i] && res[i].data) || []);
      i++;
    }
    if(createur){
      JP_SECRETS = {};
      ((res[i] && res[i].data) || []).forEach(function(s){ JP_SECRETS[String(s.photogramme_id)] = s; });
    }

    // La fiche du cinéphile est-elle arrivée pendant ce temps ? Alors la
    // requête de mes réponses n'a pas été envoyée : on la rattrape ici, au
    // lieu de jouer toute la partie avec un bandeau à zéro.
    if(!connecte && jpConnecte()) jpChargerMesReponses();
    if(!createur && jpSuisCreateur()) jpChargerSecretsJeu();

    jpPrecharger();
    jpChargerScores();
    jpChargerRefus();
    if(jpSuisCreateur()) jpChargerArbitrage();
    if(JP_ETAT === 'en_cours') jpPreparerJeu();
    // Ce qui est deja tombe, pour qui arrive en cours de partie ou recharge
    // la page : sans cela, il chercherait des photogrammes finis. Une fois
    // la liste connue, on le place sur le premier photogramme encore en jeu.
    jpChargerTrouves().then(function(){
      if(jeton === JP_JETON && JP_ETAT === 'en_cours') jpAllerPhoto(jpPremierNonTrouve());
    });
  }).catch(function(e){
    if(jeton !== JP_JETON) return;
    var at = jpEl('jp-scene-attente');
    if(at) at.textContent = jpErreur(e);
    // Un reseau qui hoquette au depart ne doit pas couter la partie entiere.
    jpRetenterJeu(jeton, 2500);
  });
}

function jpRetenterJeu(jeton, delai){
  setTimeout(function(){
    if(jeton === JP_JETON && JP_PARTIE && (JP_ETAT === 'en_cours' || JP_ETAT === 'preroll')) jpChargerJeu(jeton);
  }, delai);
}

// ── LA PARTIE ELLE-MEME, RELUE DE TEMPS EN TEMPS ───────────────────────────
// La cloture n'avait que le direct pour voie. Un telephone verrouille au
// mauvais moment la manquait, et son joueur restait devant un plateau mort.
function jpRelirePartie(){
  if(!JP_PARTIE) return Promise.resolve();
  var jeton = JP_JETON;
  return JP_SB.from('jeu_sessions').select(JP_COLONNES_PARTIE).eq('id', JP_PARTIE.id).single()
    .then(function(r){
      if(jeton !== JP_JETON || !r || r.error || !r.data) return;
      JP_PARTIE = Object.assign({}, JP_PARTIE, r.data);
    }, function(){});
}

// Le préchargement. Les dix images partent en même temps, et `decode()`
// garantit qu'elles sont non seulement reçues mais DÉCODÉES avant d'être
// affichées : sans lui, la première image saccade au moment du départ,
// pendant que le navigateur la déplie.
function jpPrecharger(){
  JP_PHOTOS.forEach(function(p){
    var url = JP_URLS[String(p.id)];
    if(!url) return;
    var im = new Image();
    im.decoding = 'async';
    im.src = url;
    if(typeof im.decode === 'function') im.decode().catch(function(){});
  });
}


// ── 13. LE JEU ─────────────────────────────────────────────────────────────

function jpPreparerJeu(){
  if(!JP_PHOTOS.length) return;
  JP_IMG = jpEl('jp-image');
  jpEl('jp-scene-attente').style.display = 'none';
  JP_IMG.style.display = '';

  jpRendrePellicule();
  jpRendreEmojis();

  // ── ON NE REPLACE LE JOUEUR QU'A SON ARRIVEE ─────────────────────────────
  // Cette fonction n'est pas appelee qu'au depart de la partie. La fiche du
  // cinephile arrive par une requete parallele et la rappelle des qu'elle est
  // la — et la bibliotheque d'authentification redonne cette fiche a CHAQUE
  // retour sur l'onglet, puisqu'elle en profite pour verifier son jeton.
  //
  // C'ETAIT LE DEFAUT SIGNALE : changer de fenetre, puis revenir, et le jeu
  // vous replacait sur le premier photogramme encore en jeu. On perdait celui
  // qu'on etait en train de chercher pour avoir simplement regarde ailleurs.
  //
  // Le plateau se refait donc entierement — il doit suivre le role et l'etat
  // de la partie —, mais le photogramme regarde, lui, ne bouge pas.
  var arrivee = !JP_PLATEAU_PRET;
  JP_PLATEAU_PRET = true;
  jpAllerPhoto(arrivee ? jpPremierNonTrouve() : JP_IDX, !arrivee);

  var createur = jpSuisCreateur();

  // Les deux etiquettes du bandeau dependent de la partie et du role. On
  // change l'attribut « data-i18n » plutot que le seul texte : sans cela,
  // passer en anglais pendant la partie les remettrait a leur valeur d'origine.
  var etiqT = jpEl('jp-trouves-etiq');
  if(etiqT){
    etiqT.setAttribute('data-i18n', createur ? 'jp_trouves_table' : 'jp_trouves');
    etiqT.textContent = t(createur ? 'jp_trouves_table' : 'jp_trouves');
  }
  var etiqR = jpEl('jp-restant-etiq');
  if(etiqR){
    etiqR.setAttribute('data-i18n', jpSansFin() ? 'jp_depuis' : 'jp_restant');
    etiqR.textContent = t(jpSansFin() ? 'jp_depuis' : 'jp_restant');
  }
  // AVANT le compteur : jpMajScoreBandeau met le filet de progression a jour,
  // et il faut donc qu'il ait ete remis a zero pour cette partie-ci.
  jpInitFilets();
  jpMajScoreBandeau();
  jpEl('jp-panneau-arbitrage').style.display = createur ? '' : 'none';
  jpEl('jp-panneau-createur').style.display  = createur ? '' : 'none';
  jpEl('jp-gerer-avant').style.display = 'none';
  jpEl('jp-reponse').disabled = createur || !jpConnecte();
  JP_SAISIE_OUVERTE = !(createur || !jpConnecte());
  jpEl('jp-btn-valider').disabled = !JP_SAISIE_OUVERTE;
  if(createur){
    jpEl('jp-verdict-txt').textContent = t('jp_vous_animez');
    jpRendreCommandesCreateur();
  } else if(!jpConnecte()){
    jpEl('jp-verdict-txt').textContent =
      t(JP_SANS_INVITE ? 'jp_connectez_vous_pour_jouer' : 'jp_entrez_pour_jouer');
  } else if(arrivee){
    // A L'ARRIVEE SEULEMENT. Reprendre le clavier a chaque retour sur
    // l'onglet arrachait le curseur au titre que le joueur etait en train
    // d'ecrire. Sans faire glisser la page (cf. jpFocus), et sans lever le
    // clavier virtuel d'une tablette (cf. jpFocusReponse).
    jpFocusReponse();
  }

  var masque = !JP_PARTIE.classement_live && !createur;
  jpEl('jp-panneau-classement').style.display = '';
  jpEl('jp-rangs').style.display = masque ? 'none' : '';
  jpEl('jp-classement-masque').style.display = masque ? '' : 'none';
}

function jpPremierNonTrouve(){
  for(var i = 0; i < JP_PHOTOS.length; i++){
    var m = JP_MES[String(JP_PHOTOS[i].id)];
    // Ni trouve par moi, ni tombe par un autre : c'est la qu'il faut aller.
    if((!m || m.statut !== 'accepte') && !JP_REVELE[JP_PHOTOS[i].position]) return i;
  }
  // Tout est tombe : on reste ou l'on est plutot que de sauter au premier.
  return JP_IDX;
}

// Ou aller APRES une trouvaille. Cette fonction-la ne repart pas du debut de
// la pellicule : c'etait le defaut signale — trouver le photogramme n°7
// renvoyait au n°1 tant que celui-ci n'etait pas tombe, et le joueur perdait
// le fil. On avance donc vers la droite depuis le photogramme courant, et
// l'on ne revient au premier qu'apres avoir passe le dernier : la
// progression suit la pellicule et aucun photogramme n'est oublie.
//
// jpPremierNonTrouve reste en place pour l'ARRIVEE dans la partie (ouverture
// de la page, reprise en cours de jeu), ou commencer au premier photogramme
// encore en jeu est le bon comportement.
function jpProchainNonTrouve(){
  var n = JP_PHOTOS.length;
  for(var k = 1; k <= n; k++){
    var i = (JP_IDX + k) % n;
    var m = JP_MES[String(JP_PHOTOS[i].id)];
    // Ni trouve par moi, ni tombe par un autre : c'est la qu'il faut aller.
    if((!m || m.statut !== 'accepte') && !JP_REVELE[JP_PHOTOS[i].position]) return i;
  }
  // Plus rien a jouer : on reste sur place plutot que de sauter au hasard.
  return JP_IDX;
}

function jpRendrePellicule(){
  var pel = jpEl('jp-pellicule');
  jpVider(pel);
  JP_PHOTOS.forEach(function(p, i){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'jp-vignette';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', t('jp_photogramme_n', p.position));
    b.setAttribute('data-ph', p.id);
    var url = JP_URLS[String(p.id)];
    if(url) b.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
    var num = document.createElement('span');
    num.className = 'jp-vignette-num';
    num.textContent = p.position;
    b.appendChild(num);
    var et = document.createElement('span');
    et.className = 'jp-vignette-etat';
    b.appendChild(et);
    b.addEventListener('click', function(){ jpAllerPhoto(i); });
    pel.appendChild(b);
    jpMajVignette(p.id);
  });
}

function jpMajVignette(phId){
  var b = document.querySelector('.jp-vignette[data-ph="' + phId + '"]');
  if(!b) return;
  var m = JP_MES[String(phId)];
  b.classList.remove('jp-vignette-ok', 'jp-vignette-attente', 'jp-vignette-non');
  var et = b.querySelector('.jp-vignette-etat');
  if(!m){ if(et) et.textContent = ''; return; }
  if(m.statut === 'accepte'){ b.classList.add('jp-vignette-ok'); if(et) et.textContent = '✓'; }
  else if(m.statut === 'en_attente'){ b.classList.add('jp-vignette-attente'); if(et) et.textContent = '?'; }
  else { b.classList.add('jp-vignette-non'); if(et) et.textContent = '✕'; }
}

// ── LA PELLICULE DEFILE, LA PAGE NE BOUGE PAS ──────────────────────────────
// `scrollIntoView` ne se contente pas de faire defiler la pellicule : il
// remonte TOUS ses parents jusqu'au document. La bande de vignettes etant
// sous l'image et sous le champ de reponse, la page descendait d'un cran a
// chaque fleche pour l'amener dans la vue — ce qui etait tres genant.
//
// On deplace donc nous-memes l'ascenseur HORIZONTAL de la seule pellicule.
// Aucun autre defilement n'est touche, et celui de la page encore moins.
function jpCentrerPellicule(){
  var pel = jpEl('jp-pellicule');
  if(!pel) return;
  var active = pel.querySelector('.jp-vignette[aria-current="true"]');
  if(!active) return;
  var max = pel.scrollWidth - pel.clientWidth;
  if(max <= 0) return;                 // tout tient dans la largeur : rien a faire
  // Les rectangles plutot que `offsetLeft` : la vignette est positionnee en
  // relatif, son `offsetParent` n'est donc pas forcement la pellicule.
  var rp = pel.getBoundingClientRect();
  var rv = active.getBoundingClientRect();
  var dans = (rv.left - rp.left) + pel.scrollLeft;   // sa place dans le contenu
  var vise = dans - (pel.clientWidth - rv.width) / 2; // ... amenee au milieu
  pel.scrollLeft = Math.max(0, Math.min(max, vise));
}

// `garderLaSaisie` : redessiner le plateau SANS vider le champ de reponse ni
// y replacer le curseur. On ne s'en sert que quand le photogramme ne change
// pas (cf. jpPreparerJeu, appelee de nouveau quand la fiche du cinephile
// arrive) : sinon, un titre a moitie ecrit disparaissait sous les doigts.
function jpAllerPhoto(i, garderLaSaisie){
  if(i < 0) i = JP_PHOTOS.length - 1;
  if(i >= JP_PHOTOS.length) i = 0;
  JP_IDX = i;
  var p = JP_PHOTOS[i];
  if(!p) return;

  // On ne touche qu'a la source : l'image est deja en cache, l'echange est
  // immediat et ne redessine rien d'autre.
  //
  // AUCUN FONDU. L'image neuve remplace l'ancienne, un point c'est tout : le
  // changement de photogramme est sec, et c'est ce qui est demande.
  if(JP_IMG){
    JP_IMG.src = JP_URLS[String(p.id)] || '';
    JP_IMG.alt = t('jp_photogramme_n', p.position);
  }
  var num = jpEl('jp-scene-num');
  if(num){
    var change2 = num.textContent !== String(p.position);
    num.textContent = p.position;
    if(change2) jpRejouer(num, 'jp-scene-num-tourne');
  }

  document.querySelectorAll('.jp-vignette').forEach(function(b){
    b.setAttribute('aria-current', b.getAttribute('data-ph') === String(p.id) ? 'true' : 'false');
  });
  jpCentrerPellicule();

  jpRendreIndices(p);
  jpRendreVerdictCourant(p);
  jpRendreRefus(p);
  jpRendreTrouve(p);
  jpMajPlein();

  jpMajSaisie(p, !garderLaSaisie);
  // Le champ « un indice, tout de suite » vise le photogramme affiché : son
  // libellé doit suivre la flèche, sinon on écrit pour le précédent. Le
  // bouton d'annulation vise le même, et pour la même raison.
  jpMajLibelleIndiceVif();
  jpMajBoutonAnnuler();
  jpAnnoncer(t('jp_photogramme_n', p.position));
}

// ── LE PLEIN ECRAN ─────────────────────────────────────────────────────────
// Un simple voile par-dessus la page, pas l'API « fullscreen » du navigateur :
// celle-ci demande un geste, peut etre refusee, et sort de la page — ici on
// veut un aller-retour instantane, qui laisse le jeu tourner derriere.
var JP_PLEIN = false;

function jpOuvrirPlein(){
  var p = JP_PHOTOS[JP_IDX];
  var voile = jpEl('jp-plein');
  var img = jpEl('jp-plein-img');
  if(!p || !voile || !img) return;
  img.src = JP_URLS[String(p.id)] || '';
  img.alt = t('jp_photogramme_n', p.position);
  voile.hidden = false;
  JP_PLEIN = true;
  jpRendrePleinBande(p);
  var fermer = jpEl('jp-plein-fermer');
  jpFocus(fermer);
  jpAnnoncer(t('jp_agrandi', p.position));
}

function jpFermerPlein(){
  var voile = jpEl('jp-plein');
  if(!voile) return;
  voile.hidden = true;
  JP_PLEIN = false;
  var loupe = jpEl('jp-loupe');
  jpFocus(loupe);
}

// L'agrandissement ne survit pas a la partie : reste ouvert, il recouvrait
// d'emblee la suivante.
function jpFermerPleinSansFocus(){
  var voile = jpEl('jp-plein');
  if(voile) voile.hidden = true;
  JP_PLEIN = false;
}

function jpBasculerPlein(){
  if(JP_PLEIN) jpFermerPlein(); else jpOuvrirPlein();
}

// Changer de photogramme pendant que l'agrandissement est ouvert : l'image
// suit, sans fermeture ni clignotement.
function jpMajPlein(){
  if(!JP_PLEIN) return;
  var p = JP_PHOTOS[JP_IDX];
  var img = jpEl('jp-plein-img');
  if(p && img){ img.src = JP_URLS[String(p.id)] || ''; img.alt = t('jp_photogramme_n', p.position); }
  jpRendrePleinBande(p);
}

// La meme bande qu'en petit : un photogramme trouve le dit aussi en grand.
function jpRendrePleinBande(p){
  var bande = jpEl('jp-plein-trouve');
  if(!bande) return;
  jpVider(bande);
  var r = p && JP_REVELE[p.position];
  var sec = p && JP_SECRETS[String(p.id)];
  var titre = r ? jpTitre(r.titre, r.titre_en)
                : (jpSuisCreateur() && sec ? jpTitre(sec.titre_attendu, sec.titre_en) : '');
  if(!titre){ bande.hidden = true; return; }
  bande.hidden = false;
  var t1 = document.createElement('span');
  t1.className = 'jp-trouve-titre';
  t1.textContent = titre;
  bande.appendChild(t1);
  var t2 = document.createElement('span');
  t2.className = 'jp-trouve-par';
  t2.textContent = r
    ? (r.annule ? t('jp_bande_annule')
                : (jpTrouveParMoi(p) ? t('jp_par_vous') : t('jp_par_nom', r.nom)))
    : t('jp_bande_attendu');
  bande.appendChild(t2);
}

// Le bandeau pose sur l'image (point 1). Des qu'un photogramme est trouve,
// il porte le TITRE ATTENDU et le NOM de celui qui l'a donne, et il y reste :
// c'est a cela que les autres voient, sans rien lire ailleurs, que ce
// photogramme est fini.
//
// Il ne recouvre pas l'image : une bande en bas, assez sombre pour que le
// texte se lise sur n'importe quel plan. On veut l'information ET le film.
function jpRendreTrouve(p){
  var bande = jpEl('jp-trouve');
  if(!bande) return;
  // B7 · La bande MONTE du bas de l'image, mais seulement quand elle
  // apparait : cette fonction est rappelee a chaque relecture (quinze
  // secondes au plus tard), et une bande deja a l'ecran ne doit pas se
  // remettre en mouvement toute seule. La scene est en `overflow: hidden` :
  // la bande part donc de sous le cadre, sans jamais depasser.
  var etaitCachee = bande.hidden;
  jpVider(bande);
  var r = p && JP_REVELE[p.position];
  var sec = p && JP_SECRETS[String(p.id)];

  // L'animateur voit le titre attendu des le debut : c'est lui qui arbitre.
  // Tant que personne n'a trouve, la bande le dit ainsi ; des qu'un joueur
  // trouve, elle devient la bande de tout le monde.
  var titre = r ? jpTitre(r.titre, r.titre_en)
                : (jpSuisCreateur() && sec ? jpTitre(sec.titre_attendu, sec.titre_en) : '');
  if(!titre){ bande.hidden = true; return; }

  bande.hidden = false;
  bande.className = 'jp-trouve' + (r ? '' : ' jp-trouve-attendu')
                  + (r && r.annule ? ' jp-trouve-annule' : '')
                  // Une trouvaille, pas un titre attendu que l'animateur a
                  // sous les yeux depuis le debut, et pas un photogramme
                  // annule : ceux-la ne sont pas des moments.
                  + (etaitCachee && r && !r.annule ? ' jp-trouve-entre' : '');
  var t1 = document.createElement('span');
  t1.className = 'jp-trouve-titre';
  t1.textContent = titre;
  bande.appendChild(t1);
  var t2 = document.createElement('span');
  t2.className = 'jp-trouve-par';
  // Un photogramme annulé n'a plus de vainqueur : la bande le dit, et le
  // titre reste affiché — il a été dévoilé, on ne peut plus le reprendre.
  t2.textContent = r
    ? (r.annule ? t('jp_bande_annule')
                : (jpTrouveParMoi(p) ? t('jp_par_vous') : t('jp_par_nom', r.nom)))
    : t('jp_bande_attendu');
  bande.appendChild(t2);
}

// ── C14 · L'INDICE VRAIMENT NOUVEAU ────────────────────────────────────────
//
// L'apparition etait ecrite dans `.jp-indice`, donc dans le style de TOUS les
// indices. Or cette fonction reconstruit la zone a CHAQUE changement de
// photogramme : un indice vieux de dix minutes rejouait son entree a chaque
// coup de fleche, et l'oeil croyait a un indice neuf. Elle a ete deplacee
// dans `.jp-indice-neuf`, qui ne se pose que sur celui qu'on n'a pas encore
// vu passer a l'ecran.
//
// Une cle plutot qu'un index : la liste est relue entiere toutes les vingt
// secondes, et un indice doit rester reconnaissable d'une relecture a
// l'autre. L'identifiant de la base s'il existe, le texte sinon.
var JP_INDICES_VUS = {};

function jpCleIndice(i){
  if(!i) return '';
  if(i.id !== undefined && i.id !== null) return 'id:' + i.id;
  return 'tx:' + String(i.photogramme_id) + '|' + String(i.texte || '');
}

function jpRendreIndices(p){
  var zone = jpEl('jp-indices');
  jpVider(zone);
  (JP_INDICES[String(p.id)] || []).forEach(function(i){
    var cle = jpCleIndice(i);
    var neuf = !!cle && !JP_INDICES_VUS[cle];
    if(cle) JP_INDICES_VUS[cle] = 1;
    var d = document.createElement('div');
    // Un indice divise les points par deux : celui qu'on decouvre prend un
    // halo ambre, le temps qu'on le lise. Les autres sont redessines a
    // l'identique, et doivent le rester.
    d.className = 'jp-indice' + (neuf ? ' jp-indice-neuf' : '');
    var puce = document.createElement('span');
    puce.className = 'jp-indice-puce';
    puce.textContent = '💡';
    d.appendChild(puce);
    var txt = document.createElement('span');
    txt.textContent = i.texte;
    d.appendChild(txt);
    zone.appendChild(d);
  });
}

// ── LES PROPOSITIONS REFUSÉES, DE TOUT LE MONDE (point 4) ─────────────────
// Un joueur ne voyait que SA dernière proposition refusée. Il cherchait donc
// souvent un titre que trois autres avaient déjà tenté, et ne voyait rien
// de la partie des autres tant que personne ne trouvait.
//
// POURQUOI UNE FONCTION DE LA BASE, ET PAS UNE LECTURE DE TABLE. La règle de
// sécurité de `jeu_reponses` ne laisse lire à un joueur que ses propres
// réponses — et c'est très bien ainsi : les réponses EN ATTENTE d'arbitrage
// peuvent être justes, et les voir serait voir la solution. `jeu_refus` ne
// rend donc que ce qui a été REFUSÉ : des titres faux, qui n'apprennent la
// solution à personne.
//
// Pas de direct non plus, pour la même raison : les refus des autres
// n'arrivent pas par Realtime, puisque la RLS les en écarte. On relit donc
// avec le filet des quinze secondes, ce qui est très suffisant pour une
// information qui n'est pas une course.
function jpChargerRefus(){
  if(!JP_PARTIE || JP_SANS_REFUS) return Promise.resolve();
  var jeton = JP_JETON;
  return JP_SB.rpc('jeu_refus', { p_session_id: JP_PARTIE.id }).then(function(r){
    if(r && r.error){
      // La fonction n'est pas encore passée dans Supabase : on cesse de la
      // demander, et le jeu se comporte comme avant.
      JP_SANS_REFUS = true;
      console.warn('photogramme : la fonction « jeu_refus » est absente de la base. '
        + 'Passez le fichier A-FAIRE-DANS-SUPABASE-8.sql dans Supabase pour afficher '
        + 'les propositions refusées de tous les joueurs. Message de la base : '
        + (r.error.message || ''));
      return;
    }
    if(jeton !== JP_JETON) return;
    JP_REFUS = {};
    (r.data || []).forEach(function(x){
      var k = String(x.photogramme_id);
      (JP_REFUS[k] = JP_REFUS[k] || []).push({
        nom: x.nom ? formatContribNamePlain(x.nom) : '',
        texte: x.texte || ''
      });
    });
    var p = JP_PHOTOS[JP_IDX];
    if(p) jpRendreRefus(p);
  }, function(){ /* le filet repassera */ });
}

function jpRendreRefus(p){
  var zone = jpEl('jp-refus');
  if(!zone) return;
  jpVider(zone);
  var lot = (p && JP_REFUS[String(p.id)]) || [];
  if(!lot.length){ zone.hidden = true; return; }
  zone.hidden = false;

  var titre = document.createElement('span');
  titre.className = 'jp-refus-etiq';
  titre.textContent = t('jp_refus_titre');
  zone.appendChild(titre);

  // Les plus récentes d'abord — c'est l'ordre dans lequel la base les rend.
  // On en montre vingt au plus : au-delà, la liste chasse l'image de l'écran.
  lot.slice(0, 20).forEach(function(x){
    var s = document.createElement('span');
    s.className = 'jp-refus-item';
    var txt = document.createElement('span');
    txt.className = 'jp-refus-texte';
    txt.textContent = x.texte;
    s.appendChild(txt);
    if(x.nom){
      var qui = document.createElement('span');
      qui.className = 'jp-refus-qui';
      qui.textContent = x.nom;
      s.appendChild(qui);
    }
    zone.appendChild(s);
  });
}

function jpRendreVerdictCourant(p){
  var m = JP_MES[String(p.id)];
  var txt = jpEl('jp-verdict-txt');
  var ess = jpEl('jp-essais');
  var v = jpEl('jp-verdict');
  v.className = 'jp-verdict';
  if(jpSuisCreateur()){
    // L'animateur a le titre attendu sous les yeux, mais sur la bande posee
    // au bas de l'image : inutile de le repeter ici.
    txt.textContent = t('jp_vous_animez');
    ess.textContent = '';
    return;
  }
  // Tombe par quelqu'un d'autre : la course est finie pour ce photogramme.
  // Le titre et le nom sont sur la bande, au bas de l'image ; ici on dit
  // seulement qu'il n'y a plus rien a chercher, et on ferme la saisie.
  var tombe = jpTombeParUnAutre(p);
  if(tombe){
    v.classList.add('jp-verdict-tombe');
    txt.textContent = t('jp_tombe', tombe.nom);
    ess.textContent = '';
    return;
  }
  if(!m){ txt.textContent = ''; ess.textContent = ''; return; }
  if(m.statut === 'accepte'){
    v.classList.add('jp-verdict-ok');
    txt.textContent = t('jp_trouve_en', [jpChrono(m.elapsed_ms || 0), jpPoints(m.points)]);
  } else if(m.statut === 'en_attente'){
    v.classList.add('jp-verdict-attente');
    txt.textContent = t('jp_en_arbitrage', [m.texte, jpChrono(m.elapsed_ms || 0)]);
  } else {
    v.classList.add('jp-verdict-non');
    txt.textContent = t('jp_refuse', m.texte);
  }
  ess.textContent = '';
}

// Envoi d'une réponse. Trois choses s'enchaînent sans se gêner :
// l'affichage change tout de suite, le champ se vide tout de suite, et la
// base tranche ensuite. Si elle contredit l'affichage, l'affichage se
// corrige — ce qui n'arrive qu'en cas de panne.
function jpRepondre(){
  if(!jpConnecte()){ jpExigeJoueur(); return; }
  var saisie = jpEl('jp-reponse');
  var texte = saisie.value.trim();
  if(!texte) return;
  var p = JP_PHOTOS[JP_IDX];
  if(!p) return;
  var k = String(p.id);
  if(JP_MES[k] && JP_MES[k].statut === 'accepte') return;

  saisie.value = '';
  var v = jpEl('jp-verdict');
  var txt = jpEl('jp-verdict-txt');
  v.className = 'jp-verdict';
  txt.textContent = t('jp_envoi', texte);

  // `jeu_repondre` est idempotente : renvoyer deux fois le meme titre rend
  // le verdict precedent sans consommer d'essai. On peut donc, ici et
  // seulement ici, rejouer un envoi perdu sans rien fausser.
  tcWithRetryTimeout(function(){
    return JP_SB.rpc('jeu_repondre', { p_photogramme_id: p.id, p_texte: texte });
  }, { timeoutMs: 12000 }).then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_repondre');
    var d = r.data || {};
    // « deja » : la base a deja une reponse acceptee de ma part sur ce
    // photogramme, et cette page ne le savait pas (un arbitrage dont
    // l'evenement s'est perdu, un envoi parti deux fois). On se remet
    // d'aplomb au lieu de rester sur « Envoi… » avec un compteur en retard.
    if(d.statut === 'deja'){
      if(!JP_MES[k] || JP_MES[k].statut !== 'accepte') jpChargerMesReponses();
      jpRendreVerdictCourant(p);
      return;
    }

    var ancien = JP_MES[k] || {};
    JP_MES[k] = {
      statut: d.statut, texte: texte,
      points: d.points || ancien.points || 0,
      elapsed_ms: d.elapsed_ms || ancien.elapsed_ms || 0
    };
    jpMajVignette(p.id);
    jpMajScoreBandeau();

    // LE JOUEUR A DEJA CHANGE D'IMAGE pendant l'aller-retour : le verdict
    // s'ecrivait sous un photogramme qui n'etait pas le sien. La pastille de
    // la pellicule vient de le dire, au bon endroit ; ici, on se tait.
    if(!JP_PHOTOS[JP_IDX] || String(JP_PHOTOS[JP_IDX].id) !== k){
      if(d.statut === 'accepte'){
        jpAnnoncer(t('jp_bravo', jpPoints(d.points)));
        jpAnnoncerTrouvaille(p.position);
      }
      return;
    }

    v.className = 'jp-verdict jp-verdict-anime';
    if(d.statut === 'accepte'){
      v.classList.add('jp-verdict-ok');
      txt.textContent = t('jp_bravo', jpPoints(d.points));
      jpAnnoncer(t('jp_bravo', jpPoints(d.points)));
      // B7 · LE TEMPS FORT DU JEU, et il etait muet. Un lisere vert sur la
      // scene, le temps de voir ce qu'on vient de trouver. La bande du titre,
      // elle, monte du bas de l'image (cf. jpRendreTrouve).
      jpRejouer(jpEl('jp-scene'), 'jp-scene-eclat');
      jpAnnoncerTrouvaille(p.position);
      // SUR TABLETTE, ON REND L'ECRAN. Le clavier virtuel est ouvert — c'est
      // le joueur qui l'a ouvert pour ecrire —, et le jeu va enchainer sur le
      // photogramme suivant dans 850 ms. Sans ce relachement, l'image neuve
      // arrivait sous le clavier. On ne le fait que sur une reponse ACCEPTEE :
      // apres un refus, le joueur veut retenter tout de suite, et lui fermer
      // le clavier au nez serait pire que le defaut corrige.
      // Sur telephone, le plateau tient au-dessus du clavier (cf. jpMajMode) :
      // l'image suivante est visible, on garde donc le clavier ouvert.
      if(jpTactile() && !jpClavierOuvert()) saisie.blur();
      // On enchaine : le joueur n'a pas a chercher lui-meme l'image
      // suivante. 850 ms, le temps de voir le vert.
      setTimeout(function(){
        if(JP_PHOTOS[JP_IDX] && String(JP_PHOTOS[JP_IDX].id) === k) jpAllerPhoto(jpProchainNonTrouve());
      }, 850);
    } else if(d.statut === 'en_attente'){
      v.classList.add('jp-verdict-attente');
      txt.textContent = d.repete ? t('jp_deja_propose') : t('jp_soumis_arbitrage', jpChrono(d.elapsed_ms || 0));
      jpAnnoncer(txt.textContent);
    } else {
      v.classList.add('jp-verdict-non');
      txt.textContent = t('jp_pas_ca');
      jpAnnoncer(txt.textContent);
      // B6 · LA SECOUSSE EST POSEE SUR LE CADRE, PAS SUR LE TEXTE. Les
      // essais sont le plus souvent illimites : une mauvaise reponse ne coute
      // rien d'autre que du temps, et le seul signal utile est « non,
      // recommence ». Il va donc la ou se trouve la main.
      jpRejouer(document.querySelector('.jp-saisie'), 'jp-saisie-secoue');
      // Ma proposition refusée rejoint tout de suite la liste commune : la
      // relecture suivante la confirmera, mais on ne l'attend pas.
      var kr = String(p.id);
      (JP_REFUS[kr] = JP_REFUS[kr] || []).unshift({
        nom: JP_MOI ? formatContribNamePlain(JP_MOI.display_name) : '',
        texte: texte
      });
      jpRendreRefus(p);
    }
    // B9 · Le chiffre devient des pastilles quand le createur a limite les
    // essais — et reste une case vide quand il ne les a pas limites, ce qui
    // est le cas ordinaire.
    jpRendreEssais(d.essais_restants);
    jpFocusReponse();
  }).catch(function(e){
    if(!JP_PHOTOS[JP_IDX] || String(JP_PHOTOS[JP_IDX].id) !== k){
      // Meme precaution : sans elle, le titre perdu revenait dans le champ
      // d'un autre photogramme.
      jpFlash(jpErreur(e), null);
      return;
    }
    v.className = 'jp-verdict jp-verdict-non';
    txt.textContent = jpErreur(e);
    // Le texte est rendu : la frappe d'un joueur ne se perd pas sur une
    // coupure reseau.
    if(!saisie.value) saisie.value = texte;
    jpFocusReponse();
  });
}

// Le compteur du bandeau.
//
// Pour un joueur : SES trouvailles. Pour l'animateur, qui ne joue pas, ce
// qui a ete trouve A LA TABLE — le nombre de photogrammes tombes, la seule
// chose qui l'interesse pendant la partie.
//
// UNE SEULE SOURCE, ET ELLE PEUT REDESCENDRE. Le compteur prenait jusqu'ici
// le plus grand de deux nombres : celui calcule sur mes reponses, et celui
// de ma ligne de `jeu_scores`. Deux defauts en un :
//
//   * un maximum ne redescend jamais. Des qu'un point etait retire — un
//     photogramme annule par l'animateur, une reponse re-arbitree — le
//     compteur gardait l'ancien chiffre jusqu'a la fin de la partie ;
//   * il masquait le vrai probleme au lieu de le corriger. Quand `JP_MES`
//     etait vide (cf. jpChargerJeu), le filet affichait quand meme le bon
//     nombre, mais les pastilles de la pellicule, elles, restaient sans
//     coche : le bandeau disait « 7 » et la pellicule n'en montrait aucun.
//
// `JP_MES` est desormais relu a la demande (jpChargerMesReponses), y compris
// par le filet des quinze secondes : il n'a plus besoin d'etre double.
function jpMajScoreBandeau(){
  var cible = jpEl('jp-score-trouves');
  if(!cible) return;
  // Le filet de progression dit la meme chose que ce compteur, sans qu'on
  // ait a le lire : il se met donc a jour au meme endroit, et pour les deux
  // roles — l'animateur comme les joueurs voient avancer la partie.
  jpMajFiletProgres();
  var total = jpEnJeu();

  if(jpSuisCreateur()){
    var tombes = 0;
    JP_PHOTOS.forEach(function(p){
      var r = JP_REVELE[p.position];
      if(r && !r.annule) tombes++;
    });
    cible.textContent = tombes + '/' + total;
    return;
  }

  var trouves = 0;
  JP_PHOTOS.forEach(function(p){
    var m = JP_MES[String(p.id)];
    var r = JP_REVELE[p.position];
    // Un photogramme annule ne compte plus pour personne : le point a ete
    // retire en base, le compteur doit le dire aussi.
    if(m && m.statut === 'accepte' && !(r && r.annule)) trouves++;
  });
  cible.textContent = trouves + '/' + total;
}


// ── A1 · LES DEUX FILETS DU BANDEAU ────────────────────────────────────────
//
// POURQUOI DEUX, ET POURQUOI CELUI-LA EST LE PRINCIPAL. Un createur coche le
// plus souvent « Je cloturerai la partie moi-meme » : il n'y a alors AUCUNE
// duree totale connue, donc rien a diviser, et une jauge de temps serait
// impossible. Ce qui rythme une telle partie, c'est le nombre de
// photogrammes encore debout — la partie se clot d'elle-meme quand il n'en
// reste plus (cf. jpVerifierToutTrouve).
//
// D'ou une barre graduee EN BAS du bandeau, toujours presente : une encoche
// par photogramme en jeu, qui s'allume quand il tombe. Elle avance par
// sauts, et c'est sa vertu — chaque saut est un evenement.
//
// Et, EN HAUT seulement si une heure de fin a ete saisie, un filet de 2 px
// qui se vide. Deux bords, deux metiers, aucune confusion possible.

var JP_FILET_N = -1;        // encoches actuellement dessinees
var JP_FILET_PLEIN = -1;    // encoches allumees au dernier passage

// Remet les deux filets a zero a l'ouverture d'une partie. Les elements, eux,
// vivent dans la page : ce sont leurs enfants et leurs classes qu'il faut
// reprendre, sans quoi une seconde partie heriterait des encoches de la
// premiere.
function jpInitFilets(){
  JP_FILET_N = -1;
  JP_FILET_PLEIN = -1;
  var zone = jpEl('jp-filet-temps');
  if(zone){
    zone.hidden = jpSansFin();
    zone.classList.remove('jp-filet-temps-tiede', 'jp-filet-temps-chaud');
  }
  var jauge = jpEl('jp-filet-temps-jauge');
  if(jauge) jauge.style.transform = 'scaleX(1)';
  jpMajFiletProgres();
}

function jpMajFiletProgres(){
  var zone = jpEl('jp-filet-progres');
  if(!zone) return;
  var total = jpEnJeu();
  var plein = 0;
  JP_PHOTOS.forEach(function(p){
    var r = JP_REVELE[p.position];
    if(r && !r.annule) plein++;
  });
  if(plein > total) plein = total;

  // LE NOMBRE D'ENCOCHES NE CHANGE QU'A L'ANNULATION D'UN PHOTOGRAMME. On ne
  // reconstruit donc le filet que dans ce cas-la : tout le reste du temps on
  // ne fait que basculer des classes, ce qui ne coute rien.
  if(total !== JP_FILET_N){
    jpVider(zone);
    // Au-dela d'une quarantaine, l'ecart entre les encoches mangerait les
    // encoches : on les colle, et le filet redevient une barre graduee.
    zone.classList.toggle('jp-filet-serre', total > 40);
    for(var i = 0; i < total; i++){
      var s = document.createElement('span');
      s.className = 'jp-segment';
      zone.appendChild(s);
    }
    JP_FILET_N = total;
    // -1, et non `plein` : on veut que le passage suivant allume les
    // encoches, mais SANS les faire sauter. Arriver en cours de partie n'est
    // pas un evenement.
    JP_FILET_PLEIN = -1;
  }

  var ancien = JP_FILET_PLEIN;
  if(plein === ancien) return;
  var cases = zone.children;
  for(var k = 0; k < cases.length; k++){
    var allume = k < plein;
    cases[k].classList.toggle('jp-segment-plein', allume);
    // Seules les encoches qui viennent REELLEMENT de s'allumer se detendent.
    if(allume && ancien >= 0 && k >= ancien) jpRejouer(cases[k], 'jp-segment-neuf');
    else cases[k].classList.remove('jp-segment-neuf');
  }
  JP_FILET_PLEIN = plein;
}

// Le filet du temps. La valeur est posee en ligne parce qu'elle est continue
// — il n'existe pas de classe pour « 37,2 % » —, mais c'est un `transform`
// sur un seul element : le navigateur le traite sur la carte graphique, et
// aucune ligne de la page n'est recalculee.
function jpMajFiletTemps(reste, duree){
  var zone = jpEl('jp-filet-temps');
  var jauge = jpEl('jp-filet-temps-jauge');
  if(!zone || !jauge || zone.hidden || !duree || duree <= 0) return;
  var part = reste / duree;
  if(part < 0) part = 0;
  if(part > 1) part = 1;
  jauge.style.transform = 'scaleX(' + part.toFixed(4) + ')';
  zone.classList.toggle('jp-filet-temps-tiede', part <= 0.25 && reste >= 60000);
  zone.classList.toggle('jp-filet-temps-chaud', reste < 60000);
}


// ── C11 · LE BANDEAU FUGITIF ───────────────────────────────────────────────
//
// Un joueur qui fixe son image n'apprenait qu'un autre avait trouve qu'en
// allant lire la colonne de droite, ou en naviguant jusqu'au photogramme
// concerne. Une ligne en haut de la scene, deux secondes et demie, et il le
// sait sans quitter son image des yeux.
//
// LES ANNONCES SE REMPLACENT, ELLES NE S'EMPILENT PAS. Trois trouvailles coup
// sur coup ne doivent pas faire trois bandeaux les uns sous les autres :
// c'est la derniere qui compte, et l'image doit rester visible. Un seul
// minuteur, remplace a chaque fois.
//
// Rien n'est annonce ici aux lecteurs d'ecran : tout ce qui passe par ce
// bandeau est deja ecrit dans la zone « jp-annonce » par jpAnnoncer(), et le
// dire deux fois ferait begayer.
var JP_FLASH_MINUTEUR = null;

function jpFlash(message, genre){
  var zone = jpEl('jp-flash');
  if(!zone || !message) return;
  jpVider(zone);
  zone.className = 'jp-flash' + (genre ? ' jp-flash-' + genre : '');
  var txt = document.createElement('span');
  txt.className = 'jp-flash-texte';
  txt.textContent = message;
  zone.appendChild(txt);
  zone.hidden = false;
  jpRejouer(zone, 'jp-flash-passe');
  if(JP_FLASH_MINUTEUR) clearTimeout(JP_FLASH_MINUTEUR);
  // 2 600 ms : la duree exacte de l'animation. Le bandeau est cache APRES
  // s'etre efface, et non pendant.
  JP_FLASH_MINUTEUR = setTimeout(function(){
    JP_FLASH_MINUTEUR = null;
    var z = jpEl('jp-flash');
    if(!z) return;
    z.hidden = true;
    z.classList.remove('jp-flash-passe');
    jpVider(z);
  }, 2600);
}


// ── B9 · LES ESSAIS RESTANTS ───────────────────────────────────────────────
//
// Les essais sont le plus souvent illimites : la base ne renvoie alors aucun
// nombre, et la case reste vide — exactement comme avant. Quand le createur
// les a VRAIMENT limites, le chiffre en 14 px a 0,75 d'opacite portait
// pourtant l'information la plus importante de l'ecran. Des pastilles qui
// s'eteignent une a une se lisent sans etre lues.
//
// Au-dela de huit essais, on en reste au chiffre : quinze pastilles ne se
// comptent pas d'un coup d'oeil, un nombre si.
function jpRendreEssais(restants){
  var ess = jpEl('jp-essais');
  if(!ess) return;
  jpVider(ess);
  ess.className = 'jp-essais';
  if(restants === null || restants === undefined) return;

  var max = (JP_PARTIE && JP_PARTIE.essais_max) || 0;
  var phrase = t('jp_essais_restants', restants);
  if(max < 1 || max > 8){ ess.textContent = phrase; return; }

  if(restants <= 1) ess.classList.add('jp-essais-dernier');
  else if(restants <= 2) ess.classList.add('jp-essais-bas');

  var rangee = document.createElement('span');
  rangee.className = 'jp-pastilles-essais';
  rangee.setAttribute('aria-hidden', 'true');
  for(var i = 0; i < max; i++){
    var pt = document.createElement('span');
    pt.className = 'jp-pastille-essai' + (i < restants ? '' : ' jp-pastille-essai-vide');
    // La pastille qui vient de s'eteindre est la premiere des vides : elle
    // le dit une fois, pour qu'on voie ce qu'on vient de depenser.
    if(i === restants) pt.classList.add('jp-essais-brule');
    rangee.appendChild(pt);
  }
  ess.appendChild(rangee);

  // La phrase reste, pour les lecteurs d'ecran : la couleur et le compte des
  // pastilles sont l'information, et ni l'une ni l'autre ne se lit a voix
  // haute.
  var lu = document.createElement('span');
  lu.className = 'jp-lu-seulement';
  lu.textContent = phrase;
  ess.appendChild(lu);
}


// ── 14. LES ÉMOJIS DE LA DISCUSSION ──────────────────────────
// Les emojis etaient une rangee sous la pellicule : on cliquait, une bulle
// montait a l'ecran de tout le monde, et il n'en restait rien. Ils sont
// desormais dans la discussion, ou ils servent : un clic les ecrit dans le
// message en cours, a l'endroit du curseur, et ils partent avec lui.

function jpRendreEmojis(){
  var zone = jpEl('jp-chat-emojis');
  if(!zone || zone.getAttribute('data-pret')) return;
  JP_SMILEYS.forEach(function(e){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'jp-emoji';
    b.textContent = e;
    b.setAttribute('aria-label', t('jp_emoji_ajouter', e));
    b.setAttribute('title', t('jp_emoji_ajouter', e));
    b.addEventListener('click', function(){ jpAjouterEmoji(e); });
    zone.appendChild(b);
  });
  zone.setAttribute('data-pret', '1');
}

function jpAjouterEmoji(emoji){
  var champ = jpEl('jp-chat-texte');
  if(!champ || champ.disabled) return;
  // A l'endroit du curseur, et le curseur reste juste apres : on peut en
  // poser trois de suite, ou en glisser un au milieu d'une phrase deja ecrite.
  var d = champ.selectionStart, f = champ.selectionEnd;
  if(typeof d === 'number' && typeof f === 'number'){
    champ.value = champ.value.slice(0, d) + emoji + champ.value.slice(f);
    var apres = d + emoji.length;
    try{ champ.setSelectionRange(apres, apres); }catch(e){}
  } else {
    champ.value += emoji;
  }
  champ.focus();
}


// ── LE CHAT DE LA PARTIE (point 10) ────────────────────────────────────────
// Les messages passent tous par la fonction « jeu_dire » de la base : c'est
// elle, et elle seule, qui a le droit d'ecrire dans la table. La raison est
// le filtre des titres — il ne peut pas vivre ici, puisque le navigateur
// d'un joueur n'a pas le droit de connaitre les titres attendus. S'il
// vivait ici, il suffirait d'ouvrir la console pour le contourner.
var JP_MESSAGES = [];
var JP_CHAT_CHARGE = false;

function jpChargerChat(){
  if(!JP_PARTIE) return Promise.resolve();
  // Le jeton, comme pour les scores et mes reponses : cette lecture est
  // desormais relancee toutes les vingt secondes, et une reponse qui revient
  // apres qu'on a quitte la partie ne doit pas repeupler la discussion.
  var jeton = JP_JETON;
  return JP_SB.from('jeu_messages')
    .select('id,session_id,contributor_id,texte,created_at')
    .eq('session_id', JP_PARTIE.id)
    .order('created_at', { ascending: false })
    .limit(100)
    .then(function(r){
      if(jeton !== JP_JETON || !r || r.error) return;
      JP_MESSAGES = (r.data || []).slice().reverse();
      JP_CHAT_CHARGE = true;
      var manquants = JP_MESSAGES.map(function(m){ return m.contributor_id; })
        .filter(function(id){ return id && !JP_GENS[String(id)]; });
      if(manquants.length) return jpChargerGens(manquants).then(jpRendreChat);
      jpRendreChat();
    }, function(){});
}

function jpAjouterMessage(m){
  if(!m || !m.id) return;
  for(var i = 0; i < JP_MESSAGES.length; i++){ if(String(JP_MESSAGES[i].id) === String(m.id)) return; }
  JP_MESSAGES.push(m);
  if(JP_MESSAGES.length > 200) JP_MESSAGES.shift();
  if(m.contributor_id && !JP_GENS[String(m.contributor_id)]){
    jpChargerGens([m.contributor_id]).then(jpRendreChat);
    return;
  }
  jpRendreChat();
}

function jpRetirerMessage(id){
  for(var i = 0; i < JP_MESSAGES.length; i++){
    if(String(JP_MESSAGES[i].id) === String(id)){ JP_MESSAGES.splice(i, 1); break; }
  }
  jpRendreChat();
}

// ── LA DISCUSSION SUIT LA PARTIE JUSQUE DANS SES RÉSULTATS ─────────────────
// Le panneau est DÉPLACÉ, pas recopié : il emporte ses messages, son champ de
// saisie, ses écouteurs et son abonnement en direct. Un second panneau aurait
// voulu dire deux listes à tenir d'accord, et deux fois les mêmes
// identifiants dans la page.
//
// Côté serveur, rien à faire : la fonction « jeu_dire » accepte déjà les
// messages après la fin (elle ne filtre les titres que pendant la partie,
// puisqu'ensuite ils sont tous publiés). Seule l'interface les cachait.
var JP_CHAT_PLACE = null;   // { parent, avant } — l'emplacement d'origine

function jpChatVers(hoteId){
  var panneau = jpEl('jp-panneau-chat');
  if(!panneau) return;
  if(!JP_CHAT_PLACE) JP_CHAT_PLACE = { parent: panneau.parentNode, avant: panneau.nextSibling };
  var hote = hoteId ? jpEl(hoteId) : null;
  if(hote){
    if(panneau.parentNode !== hote) hote.appendChild(panneau);
  } else if(JP_CHAT_PLACE.parent && panneau.parentNode !== JP_CHAT_PLACE.parent){
    JP_CHAT_PLACE.parent.insertBefore(panneau, JP_CHAT_PLACE.avant);
  }
  panneau.classList.toggle('jp-panneau-chat-large', !!hote);
}

// « 21:04 » — l'heure seule suffit : une discussion de partie tient dans
// une soirée, la date n'apprendrait rien.
function jpHeureCourte(iso){
  var d = new Date(iso);
  if(isNaN(d.getTime())) return '';
  return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
}

function jpRendreChat(){
  jpRendreEmojis();
  var ul = jpEl('jp-chat');
  var vide = jpEl('jp-chat-vide');
  if(!ul) return;
  // On ne redescend l'ascenseur que si l'on y etait deja : sinon on
  // arracherait des yeux un message qu'on etait en train de lire.
  var enBas = ul.scrollHeight - ul.scrollTop - ul.clientHeight < 40;
  jpVider(ul);
  if(vide) vide.style.display = JP_MESSAGES.length ? 'none' : '';
  var createur = jpSuisCreateur();
  var precedent = null;
  JP_MESSAGES.forEach(function(m){
    var g = JP_GENS[String(m.contributor_id)] || {};
    var moi = JP_MOI && String(m.contributor_id) === String(JP_MOI.id);
    // Deux messages d'affilée du même auteur, à moins de cinq minutes : on
    // ne réécrit ni son nom ni son avatar. Trois répliques de suite se
    // lisaient comme trois inconnus.
    var suite = precedent
      && String(precedent.contributor_id) === String(m.contributor_id)
      && Math.abs(Date.parse(m.created_at) - Date.parse(precedent.created_at)) < 5 * 60000;

    var li = document.createElement('li');
    li.className = 'jp-chat-ligne' + (moi ? ' jp-chat-moi' : '') + (suite ? ' jp-chat-suite' : '');

    if(!suite){
      var entete = document.createElement('div');
      entete.className = 'jp-chat-entete';
      entete.appendChild(jpPastille(g));
      var nom = document.createElement('span');
      nom.className = 'jp-chat-nom';
      nom.textContent = formatContribNamePlain(g.display_name || '…');
      entete.appendChild(nom);
      var heure = document.createElement('time');
      heure.className = 'jp-chat-heure';
      heure.dateTime = m.created_at || '';
      heure.textContent = jpHeureCourte(m.created_at);
      entete.appendChild(heure);
      li.appendChild(entete);
    }

    var txt = document.createElement('div');
    txt.className = 'jp-chat-txt';
    txt.textContent = m.texte;
    // Le nom reste lisible par les lecteurs d'écran sur les messages groupés,
    // qui n'affichent plus d'en-tête.
    if(suite) txt.setAttribute('aria-label', formatContribNamePlain(g.display_name || '…') + ' : ' + m.texte);
    li.appendChild(txt);

    if(createur){
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'jp-chat-retirer';
      x.textContent = '✕';
      x.setAttribute('aria-label', t('jp_chat_retirer'));
      x.addEventListener('click', function(){
        JP_SB.from('jeu_messages').delete().eq('id', m.id).then(function(){ jpRetirerMessage(m.id); }, function(){});
      });
      li.appendChild(x);
    }
    ul.appendChild(li);
    precedent = m;
  });
  if(enBas) ul.scrollTop = ul.scrollHeight;
}

function jpChatEtat(msg, duree){
  var el = jpEl('jp-chat-etat');
  if(!el) return;
  el.textContent = msg || '';
  if(msg) jpAnnoncer(msg);
  if(duree) setTimeout(function(){ if(el.textContent === msg) el.textContent = ''; }, duree);
}

function jpDire(){
  if(!jpConnecte()){ jpExigeJoueur(); return; }
  if(!JP_PARTIE) return;
  var champ = jpEl('jp-chat-texte');
  var bouton = jpEl('jp-chat-envoyer');
  var texte = (champ.value || '').trim();
  if(!texte) return;

  champ.disabled = true; if(bouton) bouton.disabled = true;
  jpChatEtat(t('jp_chat_envoi'));
  tcWithRetryTimeout(function(){
    return JP_SB.rpc('jeu_dire', { p_session_id: JP_PARTIE.id, p_texte: texte });
  }, { retries: 0, timeoutMs: 12000 }).then(function(r){
    champ.disabled = false; if(bouton) bouton.disabled = false;
    if(r && r.error) throw tcSbError(r.error, 'jeu_dire');
    var d = r.data || {};
    if(d.ok){
      champ.value = '';
      jpChatEtat('');
      champ.focus();
      return;
    }
    // Le message n'est pas parti : on le laisse dans le champ, il n'y a
    // qu'a le corriger.
    if(d.raison === 'titre')            jpChatEtat(t('jp_chat_err_titre'), 8000);
    else if(d.raison === 'trop_vite')   jpChatEtat(t('jp_chat_err_vite'), 4000);
    else if(d.raison === 'non_connecte')jpChatEtat(t('jp_chat_err_connexion'), 6000);
    else                                jpChatEtat(t('jp_chat_err'), 6000);
    champ.focus();
  }).catch(function(e){
    champ.disabled = false; if(bouton) bouton.disabled = false;
    jpChatEtat(jpErreur(e), 8000);
    champ.focus();
  });
}


// ── 15. LE DIRECT (Realtime) ───────────────────────────────────────────────

// Le canal a-t-il ete ouvert sans que l'on sache encore qui regarde ? Dans ce
// cas il ne porte pas le jeton du cinephile, et il faudra le rouvrir des que
// sa fiche arrivera (cf. jpRebrancherDirect).
var JP_CANAL_ANONYME = false;

function jpAbonner(){
  if(JP_CANAL || !JP_PARTIE) return;
  var sid = JP_PARTIE.id;
  var moi = JP_MOI ? String(JP_MOI.id) : 'visiteur-' + jpAlea().slice(0, 8);
  JP_CANAL_ANONYME = !jpConnecte();

  JP_CANAL = JP_SB.channel('jeu:' + sid, {
    config: { presence: { key: moi }, broadcast: { self: false } }
  });

  // Le classement : la seule table qui change souvent, et la plus legere.
  JP_CANAL.on('postgres_changes',
    { event: '*', schema: 'public', table: 'jeu_scores', filter: 'session_id=eq.' + sid },
    function(msg){ jpSurScore(msg.new || msg.old, msg.eventType); });

  // Les reponses : la RLS fait que seul le createur en recoit d'autres que
  // les siennes. C'est ce qui alimente son plateau d'arbitrage, en direct.
  JP_CANAL.on('postgres_changes',
    { event: '*', schema: 'public', table: 'jeu_reponses', filter: 'session_id=eq.' + sid },
    function(msg){ jpSurReponse(msg.new, msg.eventType); });

  JP_CANAL.on('postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'jeu_indices_reveles', filter: 'session_id=eq.' + sid },
    function(){ jpRafraichirIndices(); });

  // La partie elle-meme : une cloture anticipee arrive ainsi chez tout le
  // monde a la seconde, sans que personne ait rien a demander.
  JP_CANAL.on('postgres_changes',
    { event: 'UPDATE', schema: 'public', table: 'jeu_sessions', filter: 'id=eq.' + sid },
    function(msg){ if(msg.new) { JP_PARTIE = msg.new; } });

  // Un photogramme vient de tomber : on ne croit pas l'annonce sur parole,
  // elle sert seulement de signal. C'est la base qui dit QUOI et PAR QUI.
  JP_CANAL.on('broadcast', { event: 'trouvaille' }, function(msg){
    if((msg.payload || {}).p) jpChargerTrouves();
  });

  JP_CANAL.on('postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'jeu_messages', filter: 'session_id=eq.' + sid },
    function(msg){ if(msg.new) jpAjouterMessage(msg.new); });

  JP_CANAL.on('postgres_changes',
    { event: 'DELETE', schema: 'public', table: 'jeu_messages', filter: 'session_id=eq.' + sid },
    function(msg){ if(msg.old && msg.old.id) jpRetirerMessage(msg.old.id); });

  JP_CANAL.on('presence', { event: 'sync' }, jpRendrePresents);

  JP_CANAL.subscribe(function(statut){
    if(statut !== 'SUBSCRIBED') return;
    // On dessine le panneau tout de suite. L'evenement « sync » n'arrive que
    // lorsque la liste CHANGE : sans cet appel, un visiteur seul sur la page
    // (ou non connecte, qui ne s'annonce pas) resterait devant un panneau
    // vide, sans meme le « personne pour l'instant ».
    jpRendrePresents();
    jpSAnnoncer();
  });
}

// ── S'ANNONCER A LA TABLE ──────────────────────────────────────────────────
// Mise a part pour etre appelee de trois endroits : a la souscription, quand
// la fiche du cinephile arrive apres elle, et au retour sur l'onglet — un
// canal qui s'est reconnecte pendant la veille a pu perdre notre presence, et
// nous aurions disparu de la liste des autres sans le savoir.
function jpSAnnoncer(){
  if(!JP_CANAL || !jpConnecte()) return;
  try{
    JP_CANAL.track({
      id: String(JP_MOI.id),
      nom: formatContribNamePlain(JP_MOI.display_name),
      avatar: JP_MOI.avatar_url || null
    });
  }catch(e){}
}

// ── LE DIRECT OUVERT AVANT QUE L'ON SACHE QUI REGARDE ──────────────────────
// C'ETAIT LE DEFAUT DES MESSAGES ET DES PARTICIPANTS, qui n'apparaissaient
// qu'apres avoir actualise la page.
//
// L'adresse « #partie/… » ouvre la partie immediatement, tandis que la fiche
// du cinephile arrive par une requete parallele : rien ne garantit laquelle
// des deux gagne. Quand c'est l'ouverture qui gagne, le canal est souscrit en
// VISITEUR, et deux choses sont alors perdues pour toute la partie :
//
//   * on ne s'annonce pas a la table — `track` ne part que si l'on est
//     connecte, et la souscription ne passe qu'une fois ;
//   * le serveur applique la regle de securite au jeton porte par la
//     connexion : sans jeton, il cesse de pousser les lignes protegees, et
//     les nouveaux messages n'arrivaient jamais.
//
// Des que l'identite est connue, on rouvre donc le canal — une seule fois, et
// seulement s'il avait ete ouvert sans elle.
function jpRebrancherDirect(){
  if(!JP_PARTIE || !JP_CANAL || !JP_CANAL_ANONYME || !jpConnecte()) return;
  try{ JP_SB.removeChannel(JP_CANAL); }catch(e){}
  JP_CANAL = null;
  jpAbonner();
  // Ce qui a pu se dire pendant ce temps : on le relit, on ne l'attend pas.
  jpChargerChat();
}

// ── LES FILMS TROUVÉS (points 1, 3 et 7) ────────────────────────
// Dès qu'un photogramme tombe, trois choses doivent être vraies pour TOUT LE
// MONDE : le titre attendu s'affiche, le nom de qui l'a trouvé aussi, et le
// photogramme sort du jeu — c'est une course, le premier marque.
//
// D'où vient le titre. PAS du joueur qui a trouvé : il a pu écrire une
// variante (« Breathless » pour « À bout de souffle »), et celui qui arrive
// en retard ou qui recharge la page n'aurait rien entendu. Il vient de la
// base, par « jeu_trouves », qui ne rend que les photogrammes DÉJÀ tombes —
// les seuls dont le titre ne soit plus un secret.
//
// L'annonce sur le canal ne sert donc plus qu'à une chose : prévenir les
// autres tout de suite, sans attendre la relecture périodique.
var JP_REVELE = {};              // position -> { nom, titre }
var JP_TROUVES_EN_VOL = false;   // une relecture est deja en route
var JP_TROUVES_A_REFAIRE = false;// une annonce est arrivee pendant celle-ci

// La saisie m'est-elle ouverte dans cette partie ? (l'animateur ne joue pas,
// un visiteur non connecte non plus). Retenu pour ne pas rouvrir par
// megarde un champ que l'etat de la partie avait ferme.
var JP_SAISIE_OUVERTE = false;

function jpAnnoncerTrouvaille(position){
  if(JP_CANAL){
    try{
      JP_CANAL.send({ type: 'broadcast', event: 'trouvaille', payload: { p: position } });
    }catch(e){ /* l'annonce est un agrement : son echec ne gene pas la partie */ }
  }
  jpChargerTrouves();
}

// Relit la liste des photogrammes tombes. C'est la base qui fait foi.
//
// Deux annonces peuvent tomber coup sur coup. On n'en lance pas deux a la
// fois : la seconde se contente de demander une relecture de plus des que la
// premiere est revenue — sans quoi une trouvaille pouvait etre perdue.
function jpChargerTrouves(){
  if(!JP_PARTIE) return Promise.resolve();
  if(JP_TROUVES_EN_VOL){ JP_TROUVES_A_REFAIRE = true; return Promise.resolve(); }
  JP_TROUVES_EN_VOL = true;
  JP_TROUVES_A_REFAIRE = false;
  var jeton = JP_JETON;
  var fini = function(){
    JP_TROUVES_EN_VOL = false;
    if(JP_TROUVES_A_REFAIRE && jeton === JP_JETON){
      JP_TROUVES_A_REFAIRE = false;
      jpChargerTrouves();
    }
  };
  return JP_SB.rpc('jeu_trouves', { p_session_id: JP_PARTIE.id }).then(function(r){
    // ON RELÂCHE LE VERROU AVANT DE DESSINER, et non après.
    //
    // Dessiner, ici, c'est refaire le journal, les pastilles, la bande sous
    // l'image, le verdict, l'agrandissement et les annonces aux lecteurs
    // d'écran. Si l'une de ces lignes venait à échouer, `fini()` n'était
    // jamais appelé : le verrou restait levé POUR TOUJOURS, et plus une
    // seule relecture ne partait. Le compteur, le journal et les pastilles
    // se figeaient pour le reste de la partie — pendant que le classement,
    // qui passe par un autre chemin, continuait d'avancer.
    var lot = (r && !r.error) ? (r.data || []) : null;
    fini();
    if(jeton === JP_JETON && lot) jpNoterTrouves(lot);
  }, fini);
}

// Le premier passage ne fait rien voir : il remplit `JP_REVELE` avec tout ce
// qui etait deja tombe AVANT qu'on arrive. Annoncer cela reviendrait a
// saluer dix trouvailles a l'ouverture de la page.
var JP_TROUVES_AMORCE = false;

function jpNoterTrouves(lignes){
  var neuves = [];
  var annulees = [];
  (lignes || []).forEach(function(x){
    var pos = Number(x && x.pos);
    if(!pos) return;
    var avant = JP_REVELE[pos];
    if(!avant) neuves.push(pos);
    // Une annulation ne cree pas de ligne : elle en modifie une. Sans cette
    // comparaison, le seul geste de l'animateur qui RETIRE un point passait
    // inapercu de ceux qui regardaient un autre photogramme.
    else if(!avant.annule && !!x.annule) annulees.push(pos);
    JP_REVELE[pos] = {
      nom: x.nom ? formatContribNamePlain(x.nom) : '',
      titre: x.titre || '',
      // Le titre anglais et l'annulation arrivent avec le fichier SQL n° 8.
      // Sur une base qui ne l'a pas encore reçu, ils valent simplement vide
      // et faux : le jeu se comporte comme avant.
      titre_en: x.titre_en || '',
      annule: !!x.annule
    };
  });
  // C12 · Seule la ligne qui vient d'arriver glisse et s'eclaire : la liste
  // entiere est refaite a chaque relecture, et les autres doivent etre
  // redessinees a l'identique.
  jpRendreTrouves(JP_TROUVES_AMORCE ? neuves : null);
  jpMajVignettesRevelees();
  jpMajScoreBandeau();
  var courant = JP_PHOTOS[JP_IDX];
  if(courant){
    jpRendreVerdictCourant(courant);
    jpRendreTrouve(courant);
    jpMajSaisie(courant, false);
  }
  jpMajBoutonAnnuler();
  jpMajPlein();
  // Pour qui ne voit pas l'ecran : on annonce ce qui vient de tomber, sauf
  // ce que l'on vient de trouver soi-meme (deja annonce par le verdict).
  // LE DERNIER ARRIVE, pour le bandeau fugitif. Les bandeaux se remplacent :
  // trois trouvailles coup sur coup ne doivent pas faire trois lignes
  // empilees par-dessus l'image, c'est la derniere qui compte.
  var aAnnoncer = null;
  neuves.forEach(function(pos){
    var ph = jpPhotoPosition(pos);
    var r = JP_REVELE[pos];
    // C13 · LA VIGNETTE QUI VIENT DE TOMBER. On voyait qu'un photogramme
    // etait tombe, jamais LEQUEL venait de tomber.
    if(JP_TROUVES_AMORCE && ph){
      var vig = document.querySelector('.jp-vignette[data-ph="' + ph.id + '"]');
      if(vig) jpRejouer(vig, 'jp-vignette-chute');
    }
    if(r.annule){ jpAnnoncer(t('jp_annonce_annule', pos)); return; }
    if(ph && jpTrouveParMoi(ph)) return;
    var ti = jpTitre(r.titre, r.titre_en);
    jpAnnoncer(ti ? t('jp_journal_ligne_titre', [r.nom, pos, ti])
                  : t('jp_journal_ligne', [r.nom, pos]));
    // Ma propre trouvaille est deja dite par le verdict et par la bande sous
    // l'image : ce bandeau-ci ne sert qu'a apprendre ce que font LES AUTRES.
    if(JP_TROUVES_AMORCE) aAnnoncer = { nom: r.nom, pos: pos };
  });
  if(aAnnoncer) jpFlash(t('jp_flash_trouve', [aAnnoncer.nom, aAnnoncer.pos]), null);
  else if(JP_TROUVES_AMORCE && annulees.length){
    jpFlash(t('jp_flash_annule', annulees[annulees.length - 1]), 'annule');
  }
  // A partir d'ici, tout ce qui arrive est un evenement de la partie.
  JP_TROUVES_AMORCE = true;
  // Tout est-il tombe ? C'est le seul endroit qui le sache a coup sur : il
  // est appele par le direct ET par le filet de securite des quinze
  // secondes, donc meme un evenement perdu n'empeche pas la bascule.
  jpVerifierToutTrouve();
}
// ── LA CLÔTURE AUTOMATIQUE ───────────────────────────────────
// Le jeu est une course : un photogramme trouvé tombe pour tout le monde et
// sort du jeu. Quand ils sont tous tombés, il ne reste donc RIEN à jouer —
// et pourtant la partie continuait jusqu'à son heure de fin, ou jusqu'à ce
// que le créateur pense à cliquer sur « Clore ».
//
// C'EST LA BASE QUI CLÔT, PAS CETTE PAGE. La fonction `jeu_repondre` le fait
// au moment même où elle accepte la dernière réponse, et `jeu_arbitrer` de
// même quand c'est un arbitrage qui complète la série (cf. le fichier SQL
// livré avec cette version). Il faut qu'il en soit ainsi pour deux raisons :
// la RLS n'autorise que le créateur à modifier la partie, et il n'est pas
// forcément devant son écran ; et une clôture décidée par un navigateur
// dépendrait de qui a l'onglet ouvert à cet instant.
//
// Ici, on se contente donc de RELIRE la partie dès qu'on constate que tout
// est tombé. L'horloge (jpBoucleHorloge) voit alors « terminée » au
// battement suivant et affiche les résultats — pour chacun, sans
// rechargement. Si le fichier SQL n'a pas encore été exécuté, cette
// relecture ne trouve rien de neuf : le jeu se comporte exactement comme
// avant, à une requête près.
//
// L'état est tenu dans un objet, et non dans une variable nue : le linter du
// projet signale une variable réaffectée après une attente réseau, et il a
// raison de le faire — ici la propriété d'un objet dit la même chose sans
// ajouter un avertissement de plus.
var JP_CLOTURE = { relecture: false };

function jpVerifierToutTrouve(){
  if(!JP_PARTIE || JP_ETAT !== 'en_cours') return;
  if(!JP_PHOTOS.length || JP_PARTIE.cloture_at) return;
  if(JP_CLOTURE.relecture) return;
  var reste = JP_PHOTOS.some(function(p){ return !JP_REVELE[p.position]; });
  if(reste) return;
  JP_CLOTURE.relecture = true;
  var jeton = JP_JETON;
  JP_SB.from('jeu_sessions').select(JP_COLONNES_PARTIE).eq('id', JP_PARTIE.id).single()
    .then(function(r){
      JP_CLOTURE.relecture = false;
      if(jeton !== JP_JETON || !r || r.error || !r.data) return;
      // On FUSIONNE au lieu de remplacer, comme partout ailleurs : la
      // réponse ne porte que les colonnes demandées.
      JP_PARTIE = Object.assign({}, JP_PARTIE, r.data);
    }, function(){ JP_CLOTURE.relecture = false; });
}


function jpPhotoPosition(pos){
  for(var i = 0; i < JP_PHOTOS.length; i++){
    if(JP_PHOTOS[i].position === pos) return JP_PHOTOS[i];
  }
  return null;
}

function jpTrouveParMoi(p){
  var m = p && JP_MES[String(p.id)];
  return !!(m && m.statut === 'accepte');
}

// Un photogramme tombe se ferme pour tout le monde : sa vignette le montre,
// et on ne peut plus y repondre.
function jpMajVignettesRevelees(){
  JP_PHOTOS.forEach(function(p){
    if(!JP_REVELE[p.position]) return;
    var b = document.querySelector('.jp-vignette[data-ph="' + p.id + '"]');
    if(b) b.classList.add('jp-vignette-tombe');
  });
}

// Ouvre ou ferme le champ de reponse selon le photogramme affiche. Appelee
// au changement d'image, mais aussi quand un photogramme tombe pendant qu'on
// le regarde : sans cela, on continuait a taper une reponse sur un
// photogramme deja pris.
function jpMajSaisie(p, replacerLeCurseur){
  var saisie = jpEl('jp-reponse');
  var valider = jpEl('jp-btn-valider');
  if(!saisie) return;
  var ferme = !!jpTombeParUnAutre(p);
  // On ne reactive pas un champ que l'etat de la partie a desactive
  // (animateur, visiteur non connecte) : on n'ajoute que la fermeture
  // propre aux photogrammes tombes.
  if(ferme){
    saisie.disabled = true;
    if(valider) valider.disabled = true;
  } else if(JP_SAISIE_OUVERTE){
    saisie.disabled = false;
    if(valider) valider.disabled = false;
  }
  if(replacerLeCurseur && !saisie.disabled){ saisie.value = ''; jpFocusReponse(); }
  jpMajMode();   // un champ qui se ferme rend l'ecran
}

// Le photogramme affiche est-il hors jeu pour moi ? (tombe par un autre)
function jpTombeParUnAutre(p){
  var r = p && JP_REVELE[p.position];
  if(!r) return null;
  // Annulé : hors jeu pour TOUT LE MONDE, y compris celui dont la réponse
  // venait d'être acceptée — son titre a été dévoilé, il ne se rejoue pas.
  if(r.annule) return r;
  if(jpTrouveParMoi(p)) return null;   // c'est moi qui l'ai trouve
  return r;
}

// Combien de photogrammes sont encore en jeu dans cette partie ? Un
// photogramme annulé sort du compte : il n'est plus à trouver, et le laisser
// au dénominateur donnerait un « 29/30 » que personne ne peut compléter.
function jpEnJeu(){
  // Deux sources selon l'écran : « jeu_trouves » pendant la partie,
  // « jeu_solutions » sur les résultats. Les deux disent la même chose.
  var hors = {};
  JP_SOLUTIONS.forEach(function(s){ if(s && s.annule) hors[Number(s.pos)] = 1; });
  var n = 0;
  JP_PHOTOS.forEach(function(p){
    var r = JP_REVELE[p.position];
    if((r && r.annule) || hors[p.position]) return;
    n++;
  });
  return n;
}

// Le panneau de droite : les films trouves, dans l'ordre des photogrammes
// (et non dans l'ordre des decouvertes), avec le titre ATTENDU.
// `neuves` : les positions qui viennent d'arriver, et elles seules, prennent
// l'entree glissee. Le parametre est facultatif — un appel sans lui (un
// changement de langue, une relecture de filet) redessine la liste sans rien
// animer, ce qui est exactement ce qu'il faut.
function jpRendreTrouves(neuves){
  var ul = jpEl('jp-journal');
  var vide = jpEl('jp-journal-vide');
  if(!ul) return;
  var estNeuve = {};
  (neuves || []).forEach(function(pos){ estNeuve[pos] = 1; });
  jpVider(ul);
  var n = 0;
  JP_PHOTOS.forEach(function(p){
    var r = JP_REVELE[p.position];
    if(!r) return;
    n++;
    var li = document.createElement('li');
    li.className = 'jp-journal-ligne'
                 + (jpTrouveParMoi(p) && !r.annule ? ' jp-journal-moi' : '')
                 + (r.annule ? ' jp-journal-annule' : '')
                 + (estNeuve[p.position] ? ' jp-journal-neuf' : '');
    // La pastille porte le numero pour l'oeil ; elle ne dit rien a un lecteur
    // d'ecran, qui recevrait « 3 » sans savoir de quoi il s'agit. On la lui
    // cache, et on lui donne la phrase entiere dans un texte invisible.
    // (Un « aria-label » sur le <li> serait refuse : cet attribut n'est pas
    // permis sur un element sans role — le controle d'accessibilite le
    // signalait.)
    var num = document.createElement('span');
    num.className = 'jp-journal-num';
    num.setAttribute('aria-hidden', 'true');
    num.textContent = p.position;
    li.appendChild(num);

    var corps = document.createElement('span');
    corps.className = 'jp-journal-corps';
    corps.setAttribute('aria-hidden', 'true');
    var ti = document.createElement('span');
    ti.className = 'jp-journal-titre';
    var titreAff = jpTitre(r.titre, r.titre_en);
    ti.textContent = titreAff || t('jp_journal_sans_titre');
    corps.appendChild(ti);
    var par = document.createElement('span');
    par.className = 'jp-journal-par';
    par.textContent = r.annule
      ? t('jp_bande_annule')
      : (jpTrouveParMoi(p) ? t('jp_par_vous') : t('jp_par_nom', r.nom));
    corps.appendChild(par);
    li.appendChild(corps);

    var lu = document.createElement('span');
    lu.className = 'jp-lu-seulement';
    lu.textContent = r.annule
      ? t('jp_annonce_annule', p.position)
      : (titreAff ? t('jp_journal_ligne_titre', [r.nom, p.position, titreAff])
                  : t('jp_journal_ligne', [r.nom, p.position]));
    li.appendChild(lu);
    ul.appendChild(li);
  });
  if(vide) vide.style.display = n ? 'none' : '';
}

function jpRendrePresents(){
  var zone = jpEl('jp-presents');
  if(!zone || !JP_CANAL) return;
  var etat = {};
  try{ etat = JP_CANAL.presenceState() || {}; }catch(e){ return; }
  var vus = {}, gens = [];
  Object.keys(etat).forEach(function(k){
    (etat[k] || []).forEach(function(g){
      if(!g || !g.id || vus[g.id]) return;
      vus[g.id] = 1;
      gens.push(g);
    });
  });
  jpVider(zone);
  if(!gens.length){
    var v = document.createElement('span');
    v.className = 'jp-aide';
    v.textContent = t('jp_personne_ici');
    zone.appendChild(v);
    return;
  }
  gens.forEach(function(g){
    var s = document.createElement('span');
    // C15 · Meme precaution que partout ailleurs : cette liste est refaite a
    // chaque evenement de presence — et il en arrive a chaque onglet ouvert
    // ou ferme —, donc seul celui qu'on n'avait pas encore vu s'annonce.
    // Sans ce registre, toute la table clignotait chaque fois que quelqu'un
    // rafraichissait sa page.
    var cle = String(g.id);
    var neuf = !JP_PRESENTS_VUS[cle];
    JP_PRESENTS_VUS[cle] = 1;
    s.className = 'jp-present' + (neuf ? ' jp-present-neuf' : '');
    s.appendChild(jpPastille({ display_name: g.nom, avatar_url: g.avatar }));
    s.appendChild(document.createTextNode(g.nom || '?'));
    zone.appendChild(s);
  });
}

// Qui a deja ete vu a la table. Remis a zero en quittant la partie.
var JP_PRESENTS_VUS = {};

function jpSurScore(ligne, type){
  if(!ligne || !ligne.contributor_id) return;
  var id = String(ligne.contributor_id);
  var i = -1;
  for(var k = 0; k < JP_SCORES.length; k++){ if(String(JP_SCORES[k].contributor_id) === id){ i = k; break; } }
  if(type === 'DELETE'){ if(i >= 0) JP_SCORES.splice(i, 1); }
  else if(i >= 0) JP_SCORES[i] = ligne;
  else JP_SCORES.push(ligne);

  if(!JP_GENS[id]){
    jpChargerGens([ligne.contributor_id]).then(function(){
      jpRendreClassement('jp-rangs', id);
      jpMajScoreBandeau();
    });
    return;
  }
  jpRendreClassement('jp-rangs', id);
  jpMajScoreBandeau();
  // Quelqu'un vient de trouver : on le dit, sans dire QUOI.
  if(JP_MOI && id !== String(JP_MOI.id) && type !== 'DELETE'){
    var g = JP_GENS[id];
    if(g) jpAnnoncer(t('jp_a_trouve', formatContribNamePlain(g.display_name)));
  }
}

function jpSurReponse(ligne, type){
  if(!ligne) return;
  // Ma propre reponse arbitree par le createur : l'affichage suit.
  if(JP_MOI && String(ligne.contributor_id) === String(JP_MOI.id)){
    var k = String(ligne.photogramme_id);
    var avant = JP_MES[k];
    if(avant && avant.statut === 'accepte' && ligne.statut === 'refuse'){
      // MON POINT VIENT D'ÊTRE RETIRÉ : l'animateur a annulé le photogramme,
      // ou refait son arbitrage. Le garde-fou juste en dessous refuse les
      // retours en arrière — il protège contre deux événements arrivés dans
      // le mauvais ordre — et laisserait donc une coche verte et un point
      // fantôme à l'écran. Ici, on ne devine pas : on relit.
      jpChargerMesReponses();
      jpChargerTrouves();
    } else if(!avant || avant.statut !== 'accepte' || ligne.statut === 'accepte'){
      JP_MES[k] = { statut: ligne.statut, texte: ligne.texte, points: ligne.points, elapsed_ms: ligne.elapsed_ms };
      jpMajVignette(ligne.photogramme_id);
      jpMajScoreBandeau();
      var p = JP_PHOTOS[JP_IDX];
      if(p && String(p.id) === k) jpRendreVerdictCourant(p);
      if(ligne.statut === 'accepte' && avant && avant.statut === 'en_attente'){
        jpAnnoncer(t('jp_arbitre_accepte'));
        var ph = null;
        for(var z = 0; z < JP_PHOTOS.length; z++){ if(String(JP_PHOTOS[z].id) === k){ ph = JP_PHOTOS[z]; break; } }
        if(ph) jpAnnoncerTrouvaille(ph.position);
      }
    }
  }
  if(jpSuisCreateur() && type !== 'DELETE'){
    jpChargerArbitrage();
    // L'animateur recoit toutes les reponses en direct : un refus qu'il vient
    // de prononcer rejoint la liste commune sans attendre la relecture.
    if(ligne.statut === 'refuse') jpChargerRefus();
    // L'animateur voit passer toutes les reponses : si celle-ci est bonne,
    // un photogramme vient de tomber, et son compteur doit le dire tout de
    // suite plutot qu'a la relecture suivante.
    if(ligne.statut === 'accepte') jpChargerTrouves();
  }
}

// Les indices CONNUS, qui ne sont pas les indices VUS : un indice peut
// exister sur un photogramme qu'on ne regarde pas. C'est ce registre-ci qui
// permet d'annoncer son arrivee a toute la table, et le premier passage
// n'annonce rien — arriver dans une partie qui a deja trois indices n'est
// pas un evenement.
var JP_INDICES_CONNUS = {};
var JP_INDICES_AMORCE = false;

function jpRafraichirIndices(){
  if(!JP_PARTIE) return;
  JP_SB.rpc('jeu_indices', { p_session_id: JP_PARTIE.id }).then(function(r){
    if(!r || r.error) return;
    JP_INDICES = {};
    var neufs = [];
    (r.data || []).forEach(function(i){
      var k = String(i.photogramme_id);
      (JP_INDICES[k] = JP_INDICES[k] || []).push(i);
      var cle = jpCleIndice(i);
      if(cle && !JP_INDICES_CONNUS[cle]){
        JP_INDICES_CONNUS[cle] = 1;
        if(JP_INDICES_AMORCE) neufs.push(i);
      }
    });
    JP_INDICES_AMORCE = true;
    var p = JP_PHOTOS[JP_IDX];
    if(p) jpRendreIndices(p);
    if(jpSuisCreateur() && JP_PHOTOS.length) jpRendreCommandesCreateur();
    // C11 · Un indice vaut la moitie des points du photogramme : il doit se
    // voir, y compris par qui regarde ailleurs. On annonce le dernier arrive
    // — les bandeaux se remplacent, ils ne s'empilent pas.
    if(neufs.length){
      var dernier = neufs[neufs.length - 1];
      var ph = null;
      for(var j = 0; j < JP_PHOTOS.length; j++){
        if(String(JP_PHOTOS[j].id) === String(dernier.photogramme_id)){ ph = JP_PHOTOS[j]; break; }
      }
      if(ph) jpFlash(t('jp_flash_indice', ph.position), 'indice');
    }
  }, function(){});
}

// Les indices à retardement ne déclenchent aucun événement : personne ne
// les « publie », ils deviennent simplement dus. On rappelle donc la liste
// de temps en temps — c'est la seule interrogation périodique du jeu, et la
// plus légère : une poignée de lignes toutes les vingt secondes.
setInterval(function(){
  if(JP_PARTIE && JP_ETAT === 'en_cours' && document.visibilityState === 'visible') jpRafraichirIndices();
}, 20000);

// Meme filet pour les scores. Le direct reste la source normale — c'est lui
// qui donne la seconde pres. Mais un evenement peut toujours se perdre : une
// reconnexion, un passage en veille, un reseau qui hoquette. Relire la table
// toutes les quinze secondes garantit que le nombre de films trouves finit
// par etre juste, au lieu de rester fige jusqu'a la fin de la partie.
setInterval(function(){
  if(!JP_PARTIE || JP_ETAT !== 'en_cours' || document.visibilityState !== 'visible') return;
  jpChargerScores().then(function(){
    jpRendreClassement('jp-rangs');
    jpMajScoreBandeau();
  }, function(){});
  jpChargerTrouves();
  // Mes reponses font partie du filet, desormais : elles portent le compteur
  // du bandeau ET les pastilles de la pellicule, qu'aucune autre lecture ne
  // rattrapait.
  jpChargerMesReponses();
  jpChargerRefus();
  jpRelirePartie();
}, 15000);

// LE MEME FILET POUR LA DISCUSSION, qui n'en avait aucun. Un message n'a que
// le direct pour voie : un evenement perdu — onglet endormi, reseau qui
// hoquette, canal rouvert — et la conversation restait muette jusqu'au
// rechargement de la page. On la relit donc de temps en temps. Cent lignes au
// plus toutes les vingt secondes : le poids d'une seule vignette.
//
// Pas de condition sur l'etat : on parle aussi avant le depart et apres la
// fin, et le panneau suit la partie jusque dans ses resultats.
setInterval(function(){
  if(!JP_PARTIE || document.visibilityState !== 'visible') return;
  jpChargerChat();
}, 20000);

// LA LISTE DES PARTIES SUIT AUSSI. Restee ouverte, elle annoncait « a venir »
// une partie deja commencee.
setInterval(function(){
  if(JP_VUE === 'parties' && document.visibilityState === 'visible') jpChargerParties();
}, 30000);

// Le retour d'un onglet mis en veille : le navigateur a pu couper le direct
// pendant tout ce temps. On remet les compteurs d'aplomb sans attendre le
// prochain quart de minute.
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState !== 'visible') return;
  if(!JP_PARTIE) return;
  // La discussion et la table d'abord : elles vivent a tous les etats de la
  // partie, et ce sont elles qu'un onglet endormi manque le plus surement.
  jpChargerChat();
  jpSAnnoncer();
  jpRendrePresents();
  jpRelirePartie();
  if(JP_ETAT !== 'en_cours') return;
  jpRafraichirIndices();
  jpChargerScores().then(function(){
    jpRendreClassement('jp-rangs');
    jpMajScoreBandeau();
  }, function(){});
  jpChargerTrouves();
  jpChargerMesReponses();
  jpChargerRefus();
});


// ── 16. LE CLASSEMENT ──────────────────────────────────────────────────────

function jpChargerScores(){
  if(!JP_PARTIE) return Promise.resolve();
  return JP_SB.from('jeu_scores').select('session_id,contributor_id,trouves,points,temps_total_ms,dernier_at')
    .eq('session_id', JP_PARTIE.id).then(function(r){
      if(!r || r.error) return;
      JP_SCORES = r.data || [];
      return jpChargerGens(JP_SCORES.map(function(s){ return s.contributor_id; })).then(function(){
        jpRendreClassement('jp-rangs');
      });
    }, function(){});
}

function jpTrier(){
  // Les points sont devenus des nombres a virgule : selon le pilote, ils
  // arrivent en nombre ou en chaine (« 1.50 »). On compare des nombres, et
  // jamais des chaines — « 10 » est plus petit que « 9 » en texte.
  function pts(x){ var n = typeof x === 'number' ? x : parseFloat(x); return isFinite(n) ? n : 0; }
  return JP_SCORES.slice().sort(function(a, b){
    if(pts(b.points) !== pts(a.points)) return pts(b.points) - pts(a.points);
    if(a.temps_total_ms !== b.temps_total_ms) return a.temps_total_ms - b.temps_total_ms;
    return b.trouves - a.trouves;
  });
}

// Les points ne sont plus des entiers : un indice peut en couper un en deux.
// « 2 » reste « 2 », « 1.5 » devient « 1,5 » en français et « 1.5 » en anglais.
function jpPoints(v){
  var n = typeof v === 'number' ? v : parseFloat(v);
  if(!isFinite(n)) n = 0;
  var lang = 'fr';
  try{ lang = localStorage.getItem('tc-lang') || 'fr'; }catch(e){}
  return (Math.round(n * 100) / 100).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR',
    { maximumFractionDigits: 2 });
}

// ── LES EX ÆQUO (point 2) ───────────────────────────────────
// Deux cinéphiles à égalité de points PARTAGENT leur place : 1, 1, 3 — et
// non 1, 2, 3 départagés en coulisse par un chronomètre.
//
// POURQUOI LES POINTS SEULS FONT LE RANG. Le tri, lui, continue d'utiliser
// le temps total puis le nombre de trouvailles : il faut bien un ordre
// d'affichage, et il doit être stable. Mais ces deux critères ne créent plus
// de place. Sur la partie « Photogramme 17 Octobre », deux joueurs à 19
// points étaient séparés par leur temps total, et le second se voyait
// deuxième alors qu'il avait marqué exactement autant — avec, en plus, trois
// films trouvés de mieux.
function jpRangs(lot){
  function pts(x){ var n = typeof x === 'number' ? x : parseFloat(x); return isFinite(n) ? n : 0; }
  var rangs = [];
  for(var i = 0; i < lot.length; i++){
    rangs[i] = (i > 0 && pts(lot[i].points) === pts(lot[i - 1].points)) ? rangs[i - 1] : (i + 1);
  }
  return rangs;
}

// Cette place est-elle partagée avec quelqu'un d'autre ?
function jpRangPartage(rangs, i){
  for(var k = 0; k < rangs.length; k++){
    if(k !== i && rangs[k] === rangs[i]) return true;
  }
  return false;
}

// ── LE DOUBLON DU CLASSEMENT ───────────────────────────────────────────────
// Chaque ligne portait DEUX nombres côte à côte : les points, puis
// « trouvés / total ». Avec un point par bonne réponse et aucun bonus de
// vitesse — le réglage par défaut — ces deux nombres sont forcément le même :
// le classement se lisait deux fois.
//
// On ne garde alors que « trouvés / total », qui dit en plus combien il
// reste à trouver. Dès qu'un barème sépare les deux (bonus de vitesse, ou
// demi-point tombé après un indice), ce sont deux informations distinctes,
// et les deux colonnes reviennent d'elles-mêmes.
function jpClassementRedondant(lot){
  if(!JP_PARTIE) return false;
  if(Number(JP_PARTIE.points_base) !== 1 || Number(JP_PARTIE.bonus_vitesse_max) !== 0) return false;
  for(var i = 0; i < lot.length; i++){
    if(Number(lot[i].points) !== Number(lot[i].trouves)) return false;
  }
  return true;
}

// ── C10 · LE CLASSEMENT QUI BOUGE ──────────────────────────────────────────
//
// `.jp-rang` portait bien une transition sur `transform`, et cette fonction
// reconstruit la liste de zero a chaque evenement de score. Or une transition
// ne s'applique PAS a un element qui vient de naitre : autrement dit,
// personne n'avait jamais vu personne changer de place. Le classement
// sautait, et le seul signal qui restait etait l'eclair de `jp-rang-neuf`.
//
// La parade est un « FLIP » : on releve la position de chaque ligne AVANT de
// reconstruire la liste (First), on reconstruit (Last), on repose chaque
// ligne a son ancienne place par une translation (Invert), et on la relache a
// la frame suivante (Play). Le navigateur fait le reste sur la carte
// graphique : `transform` seulement, aucune ligne de la page recalculee.
//
// Les positions sont lues en une seule passe, avant la moindre ecriture :
// c'est ce qui evite de faire recalculer la mise en page vingt fois de suite.
//
// La translation est la SEULE valeur posee en ligne dans tout ce fichier.
// Elle ne peut pas etre une classe — il n'en existe pas pour « 37 pixels
// vers le haut » —, et elle est effacee des que le mouvement est fini.
var JP_RANGS_PRECEDENTS = {};

function jpRendreClassement(cible, idAnime){
  var ol = jpEl(cible);
  if(!ol) return;

  // Le classement final, lui, est dessine une fois : il n'a aucune ancienne
  // place a quitter, et rien ne bouge apres la fin de la partie.
  var vif = (cible === 'jp-rangs');
  var avant = {};
  if(vif){
    var vieilles = ol.children;
    for(var q = 0; q < vieilles.length; q++){
      var quiQ = vieilles[q].getAttribute && vieilles[q].getAttribute('data-qui');
      if(quiQ) avant[quiQ] = vieilles[q].offsetTop;
    }
  }

  var lot = jpTrier();
  jpVider(ol);
  if(!lot.length){
    if(cible === 'jp-res-rangs'){
      var vide = jpEl('jp-res-rangs-vide');
      if(vide) vide.style.display = '';
    }
    if(cible === 'jp-rangs'){
      var p = document.createElement('li');
      p.className = 'jp-aide';
      p.textContent = t('jp_classement_vide');
      ol.appendChild(p);
    }
    return;
  }
  var vide2 = jpEl('jp-res-rangs-vide');
  if(vide2 && cible === 'jp-res-rangs') vide2.style.display = 'none';

  var redondant = jpClassementRedondant(lot);
  var rangs = jpRangs(lot);
  var enJeu = jpEnJeu();

  lot.forEach(function(s, i){
    var g = JP_GENS[String(s.contributor_id)] || {};
    var li = document.createElement('li');
    li.className = 'jp-rang jp-rang-' + rangs[i];
    // C'est par cet attribut qu'on retrouve, d'un rendu a l'autre, la ligne
    // d'un meme joueur — et donc la place qu'elle vient de quitter.
    li.setAttribute('data-qui', String(s.contributor_id));
    if(JP_MOI && String(s.contributor_id) === String(JP_MOI.id)) li.classList.add('jp-rang-moi');
    if(idAnime && String(s.contributor_id) === idAnime) li.classList.add('jp-rang-neuf');

    var pos = document.createElement('span');
    pos.className = 'jp-rang-pos';
    pos.textContent = rangs[i];
    li.appendChild(pos);

    li.appendChild(jpPastille(g));

    // La case du nom porte deux choses : le nom, qui se coupe par des points
    // de suspension s'il est trop long, et la mention « ex æquo », qui ne
    // doit JAMAIS se faire couper — c'est elle qui explique le doublon. D'où
    // le nom dans son propre élément, et la case en « flex ».
    var nom = document.createElement('span');
    nom.className = 'jp-rang-nom';
    var nomTxt = document.createElement('span');
    nomTxt.className = 'jp-rang-nom-txt';
    nomTxt.textContent = formatContribNamePlain(g.display_name || '…');
    nom.appendChild(nomTxt);
    // À égalité de points, la place est partagée, et on l'écrit : deux lignes
    // qui portent le même « 1 » sans un mot ressembleraient à une erreur. La
    // mention va dans la case du nom : la ligne de classement est une grille
    // de quatre colonnes fixes, une cinquième case la déformerait.
    if(jpRangPartage(rangs, i)){
      var ex = document.createElement('span');
      ex.className = 'jp-rang-ex';
      ex.textContent = t('jp_ex_aequo');
      nom.appendChild(ex);
    }
    // CELUI QUI VIENT DE GAGNER UNE PLACE. Le mouvement dit qu'une ligne a
    // bouge ; ce signe-ci dit dans quel sens, et il reste le temps qu'on
    // revienne au classement. Dans la case du nom, qui est en « flex » et
    // accueille deja la mention « ex aequo » : la grille de la ligne garde
    // ses quatre colonnes, rien ne se deforme.
    //
    // Le dessin est masque aux lecteurs d'ecran et double d'un texte : un
    // « aria-label » sur un <span> sans role n'est pas permis, et un
    // triangle lu tel quel n'apprend rien a personne.
    var ancienRang = vif ? JP_RANGS_PRECEDENTS[String(s.contributor_id)] : undefined;
    if(ancienRang !== undefined && rangs[i] < ancienRang){
      var fleche = document.createElement('span');
      fleche.className = 'jp-rang-monte';
      fleche.setAttribute('aria-hidden', 'true');
      fleche.textContent = '▲';
      nom.appendChild(fleche);
      var luMonte = document.createElement('span');
      luMonte.className = 'jp-lu-seulement';
      luMonte.textContent = t('jp_rang_monte');
      nom.appendChild(luMonte);
    }
    li.appendChild(nom);

    var pts = document.createElement('span');
    pts.className = 'jp-rang-pts';
    if(redondant){
      // Un seul nombre : « 2 / 3 ». Les points le répétaient mot pour mot.
      pts.classList.add('jp-rang-pts-simple');
      pts.textContent = s.trouves + (enJeu ? '/' + enJeu : '');
    } else {
      pts.textContent = jpPoints(s.points);
      var det = document.createElement('span');
      det.className = 'jp-rang-detail';
      det.textContent = s.trouves + (enJeu ? '/' + enJeu : '');
      pts.appendChild(det);
    }
    li.appendChild(pts);

    ol.appendChild(li);
  });

  if(!vif) return;

  // ── « INVERT » PUIS « PLAY » ─────────────────────────────────────────────
  // Chaque ligne qui a change de hauteur est reposee a son ancienne place,
  // transition coupee, puis relachee a la frame suivante. Le relacher dans le
  // meme battement ne produirait aucun mouvement : le navigateur n'aurait
  // jamais vu la ligne ailleurs.
  var aBouger = [];
  var neuves2 = ol.children;
  for(var w = 0; w < neuves2.length; w++){
    var quiW = neuves2[w].getAttribute('data-qui');
    if(!quiW || avant[quiW] === undefined) continue;
    var ecart = avant[quiW] - neuves2[w].offsetTop;
    // Un pixel d'ecart n'est pas un changement de place : c'est un arrondi.
    if(ecart > 1 || ecart < -1){
      neuves2[w].classList.add('jp-rang-pose');
      neuves2[w].style.transform = 'translateY(' + ecart + 'px)';
      aBouger.push(neuves2[w]);
    }
  }
  if(aBouger.length){
    requestAnimationFrame(function(){
      aBouger.forEach(function(el){
        el.classList.remove('jp-rang-pose');
        el.classList.add('jp-rang-bouge');
        el.style.transform = '';
      });
    });
  }

  // La memoire des places, pour le ▲ du prochain rendu. Elle est refaite
  // entierement : un joueur qui disparait du classement ne doit pas laisser
  // une ancienne place derriere lui.
  JP_RANGS_PRECEDENTS = {};
  lot.forEach(function(s, i){ JP_RANGS_PRECEDENTS[String(s.contributor_id)] = rangs[i]; });
}


// ── 17. L'ARBITRAGE (créateur) ─────────────────────────────────────────────

function jpChargerArbitrage(){
  if(!JP_PARTIE || !jpSuisCreateur()) return;
  JP_SB.from('jeu_reponses')
    .select('id,photogramme_id,contributor_id,texte,submitted_at,elapsed_ms')
    .eq('session_id', JP_PARTIE.id).eq('statut', 'en_attente')
    .order('submitted_at', { ascending: true }).limit(60)
    .then(function(r){
      if(!r || r.error) return;
      var lot = r.data || [];
      return jpChargerGens(lot.map(function(x){ return x.contributor_id; })).then(function(){
        jpRendreArbitrage(lot);
      });
    }, function(){});
}

function jpRendreArbitrage(lot){
  var ul = jpEl('jp-arbitrage');
  var vide = jpEl('jp-arbitrage-vide');
  var cpt = jpEl('jp-arbitrage-compte');
  if(!ul) return;
  jpVider(ul);
  if(cpt) cpt.textContent = lot.length ? '(' + lot.length + ')' : '';
  if(vide) vide.style.display = lot.length ? 'none' : '';

  lot.forEach(function(r){
    var ph = null;
    for(var i = 0; i < JP_PHOTOS.length; i++){ if(String(JP_PHOTOS[i].id) === String(r.photogramme_id)) { ph = JP_PHOTOS[i]; break; } }
    var sec = JP_SECRETS[String(r.photogramme_id)];
    var g = JP_GENS[String(r.contributor_id)] || {};

    var li = document.createElement('li');
    li.className = 'jp-arb';

    var haut = document.createElement('div');
    haut.className = 'jp-arb-haut';
    var num = document.createElement('span');
    num.className = 'jp-arb-num';
    num.textContent = '#' + (ph ? ph.position : '?');
    haut.appendChild(num);
    haut.appendChild(document.createTextNode(formatContribNamePlain(g.display_name || '…')));
    haut.appendChild(document.createTextNode(' · ' + jpChrono(r.elapsed_ms || 0)));
    li.appendChild(haut);

    var prop = document.createElement('div');
    prop.className = 'jp-arb-propose';
    prop.textContent = '« ' + r.texte + ' »';
    li.appendChild(prop);

    if(sec){
      var att = document.createElement('div');
      att.className = 'jp-arb-attendu';
      att.appendChild(document.createTextNode(t('jp_attendu') + ' '));
      var b = document.createElement('b');
      b.textContent = sec.titre_attendu;
      att.appendChild(b);
      li.appendChild(att);
    }

    var btns = document.createElement('div');
    btns.className = 'jp-arb-boutons';
    btns.appendChild(jpBoutonArb(t('jp_accepter'), 'jp-btn-oui', function(){ jpArbitrer(r.id, true, false, li); }));
    btns.appendChild(jpBoutonArb(t('jp_accepter_toujours'), 'jp-btn-oui', function(){ jpArbitrer(r.id, true, true, li); }));
    btns.appendChild(jpBoutonArb(t('jp_refuser'), 'jp-btn-non', function(){ jpArbitrer(r.id, false, false, li); }));
    li.appendChild(btns);

    ul.appendChild(li);
  });
}

function jpBoutonArb(texte, classe, action){
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'jp-btn jp-btn-petit ' + classe;
  b.textContent = texte;
  b.addEventListener('click', action);
  return b;
}

function jpArbitrer(id, accepte, variante, li){
  li.style.opacity = '0.45';
  li.querySelectorAll('button').forEach(function(b){ b.disabled = true; });
  tcWithRetryTimeout(function(){
    return JP_SB.rpc('jeu_arbitrer', {
      p_reponse_id: id, p_accepte: accepte, p_ajouter_variante: !!variante
    });
  }).then(function(r){
    if(r && r.error) throw tcSbError(r.error, 'jeu_arbitrer');
    if(li.parentNode) li.parentNode.removeChild(li);
    jpChargerArbitrage();
    // Un arbitrage fait tomber un photogramme, et deplace le classement. On
    // ne s'en remet pas au seul echo du direct : c'est lui qui manquait
    // quand le compteur de l'animateur restait en arriere d'un cran — et
    // « Accepter et retenir » peut en faire tomber plusieurs d'un coup.
    jpChargerTrouves();
    jpChargerScores();
  }).catch(function(e){
    li.style.opacity = '';
    li.querySelectorAll('button').forEach(function(b){ b.disabled = false; });
    jpAnnoncer(jpErreur(e));
    alert(jpErreur(e));
  });
}

// ── UN INDICE ÉCRIT EN PLEINE PARTIE ───────────────────────────────────────
// Jusqu'ici, un indice qui n'avait pas été prévu à l'avance obligeait à
// quitter la partie pour « Modifier cette partie » — donc à abandonner le
// plateau d'arbitrage et le classement, au moment précis où ils servent.
//
// L'indice porte sur le PHOTOGRAMME AFFICHÉ. C'est le seul choix qui ne
// demande rien : l'animateur regarde l'image sur laquelle personne ne trouve,
// il écrit, il appuie sur Entrée.
function jpAjouterIndiceVif(){
  var champ = jpEl('jp-indice-vif-texte');
  var bouton = jpEl('jp-indice-vif-envoyer');
  if(!champ || !JP_PARTIE || !jpSuisCreateur()) return;
  var texte = (champ.value || '').trim();
  var p = JP_PHOTOS[JP_IDX];
  if(!texte || !p) return;

  champ.disabled = true; if(bouton) bouton.disabled = true;
  jpIndiceVifEtat(t('jp_indice_vif_envoi'));
  tcWithRetryTimeout(function(){
    return JP_SB.rpc('jeu_ajouter_indice', { p_photogramme_id: p.id, p_texte: texte });
  }, { retries: 0, timeoutMs: 12000 }).then(function(r){
    champ.disabled = false; if(bouton) bouton.disabled = false;
    if(r && r.error) throw tcSbError(r.error, 'jeu_ajouter_indice');
    champ.value = '';
    // On relit depuis la base plutot que d'inscrire l'indice de memoire :
    // c'est elle qui decide de ce qui est devoile, pour tout le monde.
    JP_SB.from('jeu_photogrammes_secret')
      .select(JP_COLONNES_SECRET_JEU)
      .eq('session_id', JP_PARTIE.id).then(function(res){
        if(res && res.data){
          JP_SECRETS = {};
          res.data.forEach(function(s){ JP_SECRETS[String(s.photogramme_id)] = s; });
        }
        jpRendreCommandesCreateur();
      }, function(){});
    jpRafraichirIndices();
    jpIndiceVifEtat(t('jp_indice_vif_ok', p.position), 5000);
    champ.focus();
  }).catch(function(e){
    champ.disabled = false; if(bouton) bouton.disabled = false;
    jpIndiceVifEtat(jpErreur(e), 9000);
    champ.focus();
  });
}

function jpIndiceVifEtat(msg, duree){
  var el = jpEl('jp-indice-vif-etat');
  if(!el) return;
  el.textContent = msg || '';
  if(msg) jpAnnoncer(msg);
  if(duree) setTimeout(function(){ if(el.textContent === msg) el.textContent = ''; }, duree);
}

// Le libellé rappelle sur QUEL photogramme l'indice va tomber : sans cela,
// on écrit dans le vide en croyant viser celui qu'on vient de quitter.
function jpMajLibelleIndiceVif(){
  var lab = jpEl('jp-indice-vif-label');
  if(!lab) return;
  var p = JP_PHOTOS[JP_IDX];
  lab.textContent = p ? t('jp_l_indice_vif_n', p.position) : t('jp_l_indice_vif');
}

function jpRendreCommandesCreateur(){
  jpMajLibelleIndiceVif();
  var zone = jpEl('jp-indices-commandes');
  if(!zone) return;
  jpVider(zone);
  var rien = true;
  JP_PHOTOS.forEach(function(p){
    var sec = JP_SECRETS[String(p.id)];
    if(!sec || !sec.indices || !sec.indices.length) return;
    // PAR RANG, ET NON PAR NOMBRE. Devoiler le deuxieme indice avant le
    // premier faisait disparaitre le bouton du premier, qu'on ne pouvait plus
    // donner.
    var deja = {};
    (JP_INDICES[String(p.id)] || []).forEach(function(x){ deja[Number(x.rang)] = 1; });
    sec.indices.forEach(function(ind, k){
      if(deja[k + 1]) return;          // deja devoile
      rien = false;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'jp-btn jp-btn-petit';
      b.style.margin = '0 5px 5px 0';
      b.textContent = t('jp_devoiler', [p.position, k + 1]);
      b.title = ind.texte;
      b.addEventListener('click', function(){
        b.disabled = true;
        JP_SB.rpc('jeu_reveler_indice', { p_photogramme_id: p.id, p_rang: k + 1 }).then(function(r){
          if(r && r.error){ b.disabled = false; alert(jpErreur(r.error)); return; }
          jpRafraichirIndices();       // redessine aussi ces boutons
        }, function(e){ b.disabled = false; alert(jpErreur(e)); });
      });
      zone.appendChild(b);
    });
  });
  if(rien){
    var p2 = document.createElement('p');
    p2.className = 'jp-aide';
    p2.textContent = t('jp_aucun_indice_restant');
    zone.appendChild(p2);
  }
}

// ── ANNULER UN PHOTOGRAMME (point 1) ────────────────────────────
// L'animateur arbitre d'un clic, et parfois d'un clic de trop : une réponse
// fausse acceptée par erreur donne un point qui ne se reprend pas, et
// dévoile le titre à toute la table.
//
// On ne peut pas effacer ce qui a été dit — le titre est sur la bande, sous
// l'image, chez tout le monde. On peut en revanche faire les deux seules
// choses qui réparent : RETIRER LE POINT, et SORTIR le photogramme du jeu,
// puisque sa solution est connue et qu'il n'y a plus rien à y chercher.
//
// C'est la base qui fait les deux, en une fois (`jeu_annuler_photogramme`) :
// les réponses de ce photogramme repassent en refusées — le déclencheur
// `jeu_maj_scores` recalcule alors le classement tout seul — et le
// photogramme reçoit sa date d'annulation, qui interdit toute réponse de
// plus. Rien de cela ne pourrait se faire ici : la règle de sécurité
// n'autorise pas ce navigateur à écrire dans les réponses des autres.
function jpAnnulerPhotogramme(photoId, position, apres){
  if(!photoId || JP_SANS_ANNULATION) return;
  if(!confirm(t('jp_confirme_annuler', position))) return;
  JP_SB.rpc('jeu_annuler_photogramme', { p_photogramme_id: photoId }).then(function(r){
    if(r && r.error){ alert(jpErreur(r.error)); return; }
    jpAnnoncer(t('jp_annonce_annule', position));
    // La même annonce que pour une trouvaille : elle ne dit rien d'autre que
    // « ce photogramme a changé, relisez », et c'est exactement ce qu'il faut
    // ici pour que les autres écrans se mettent à jour sans attendre le
    // filet des quinze secondes.
    jpAnnoncerTrouvaille(position);
    jpChargerScores();
    jpChargerArbitrage();
    if(typeof apres === 'function') apres();
  }, function(e){ alert(jpErreur(e)); });
}

// Le bouton porte sur le PHOTOGRAMME AFFICHÉ, comme l'indice à chaud :
// l'animateur regarde l'image dont il vient de valider une mauvaise réponse,
// et c'est celle-là qu'il annule. Le bouton ne s'allume que s'il y a
// quelque chose à annuler.
function jpMajBoutonAnnuler(){
  var b = jpEl('jp-btn-annuler-photo');
  if(!b) return;
  if(JP_SANS_ANNULATION){ b.style.display = 'none'; return; }
  var p = JP_PHOTOS[JP_IDX];
  var r = p && JP_REVELE[p.position];
  b.style.display = '';
  b.textContent = p ? t('jp_annuler_photo_n', p.position) : t('jp_annuler_photo');
  b.disabled = !(r && !r.annule);
  b.title = b.disabled ? t('jp_annuler_aide_rien') : t('jp_annuler_aide');
}

function jpClore(){
  if(!JP_PARTIE || !confirm(t('jp_confirme_clore'))) return;
  JP_SB.from('jeu_sessions').update({ cloture_at: new Date(jpMaintenant()).toISOString() })
    .eq('id', JP_PARTIE.id).select(JP_COLONNES_PARTIE).single().then(function(r){
      if(r && r.error){ alert(jpErreur(r.error)); return; }
      JP_PARTIE = r.data;
    }, function(e){ alert(jpErreur(e)); });
}


// ── 18. LES RÉSULTATS ──────────────────────────────────────────────────────

// La ligne sous le titre : « Une partie de X — 17 oct. 2026 à 20:00 ». Sortie
// de jpMontrerResultats pour pouvoir être réécrite à un changement de langue.
function jpRendreResSous(){
  var el = jpEl('jp-res-sous');
  if(!el || !JP_PARTIE) return;
  var g = JP_GENS[String(JP_PARTIE.createur_id)];
  el.textContent =
    t('jp_res_sous', [g ? formatContribNamePlain(g.display_name) : '…', tcDateHeure(JP_PARTIE.debut_at)]);
}

// TOUT CE QUI SE DESSINE SUR L'ÉCRAN DES RÉSULTATS, EN UN SEUL ENDROIT.
//
// C'était le défaut signalé sur la version anglaise : podium, classement et
// solutions étaient écrits à l'intérieur de la promesse de jpMontrerResultats,
// avec des données que plus personne ne tenait ensuite. Un changement de
// langue ne pouvait donc rien réécrire, et la moitié de l'écran — « Une
// partie de », « 3 trouvés sur 5 », « Trouvé par », « Vous : manqué » —
// restait en français jusqu'au prochain rechargement complet de la page.
// D16 et D17 · LA CEREMONIE N'A LIEU QU'UNE FOIS. Cette fonction est aussi
// rappelee a chaque changement de langue : sans ce drapeau, passer en anglais
// rejouerait le podium et rederoulerait les cent solutions.
var JP_RES_ANIME = false;

function jpRendreResultats(){
  jpRendreResSous();
  jpRendrePodium();
  jpRendreClassement('jp-res-rangs');
  jpRendreSolutions();
  JP_RES_ANIME = true;
}

function jpMontrerResultats(jeton){
  jpFermerPleinSansFocus();
  jpAfficher('resultats');
  // A4 · Le meme lever de rideau qu'au depart. La bascule etait un `display`
  // sec : le plateau disparaissait, les resultats etaient la. Trois cent
  // cinquante millisecondes, et la fin de partie devient un moment.
  jpRejouer(jpEl('jp-vue-resultats'), 'jp-rideau');
  // La discussion descend avec nous : c'est souvent apres coup qu'on a le
  // plus a se dire, et jusqu'ici le panneau disparaissait avec la partie.
  jpChatVers('jp-res-chat');
  jpEl('jp-gerer-resultats').style.display = jpSuisCreateur() ? '' : 'none';
  jpEl('jp-res-titre').textContent = JP_PARTIE.titre;
  jpRendreResSous();

  Promise.all([
    JP_SB.from('jeu_scores').select('session_id,contributor_id,trouves,points,temps_total_ms,dernier_at')
      .eq('session_id', JP_PARTIE.id),
    JP_SB.rpc('jeu_solutions', { p_session_id: JP_PARTIE.id }),
    JP_SB.rpc('jeu_statistiques', { p_session_id: JP_PARTIE.id }),
    JP_SB.from('jeu_photogrammes').select('id,position,image_path').eq('session_id', JP_PARTIE.id).order('position'),
    jpConnecte()
      ? JP_SB.from('jeu_reponses').select('photogramme_id,statut,points,elapsed_ms')
          .eq('session_id', JP_PARTIE.id).eq('contributor_id', JP_MOI.id)
      : Promise.resolve({ data: [] })
  ]).then(function(res){
    if(jeton !== JP_JETON) return;
    JP_SCORES = (res[0] && res[0].data) || [];
    JP_SOLUTIONS = (res[1] && res[1].data) || [];
    JP_STATS = {};
    ((res[2] && res[2].data) || []).forEach(function(s){ JP_STATS[String(s.photogramme_id)] = s; });
    JP_PHOTOS = (res[3] && res[3].data) || [];
    JP_PHOTOS.forEach(function(p){ JP_URLS[String(p.id)] = jpUrlImage(p.image_path); });
    JP_MES = {};
    ((res[4] && res[4].data) || []).forEach(function(r){
      var k = String(r.photogramme_id);
      if(!JP_MES[k] || r.statut === 'accepte') JP_MES[k] = r;
    });

    return jpChargerGens(JP_SCORES.map(function(s){ return s.contributor_id; })).then(function(){
      if(jeton !== JP_JETON) return;
      jpRendreResultats();
    });
  }).catch(function(e){
    if(jeton !== JP_JETON) return;
    jpEl('jp-res-sous').textContent = jpErreur(e);
  });
}

function jpRendrePodium(){
  var zone = jpEl('jp-podium');
  jpVider(zone);
  var tout = jpTrier();
  var tousRangs = jpRangs(tout);
  // MONTENT SUR LE PODIUM LES TROIS PREMIERS RANGS, et non les trois
  // premiers joueurs : deux vainqueurs à égalité font un podium de quatre
  // marches, et c'est bien ce qu'il faut voir. On s'arrête à six pour qu'une
  // partie où tout le monde fait le même score ne déroule pas la liste
  // entière ici — le classement juste en dessous la donne.
  var lot = [], rangs = [];
  for(var k = 0; k < tout.length && lot.length < 6; k++){
    if(tousRangs[k] > 3) break;
    lot.push(tout[k]);
    rangs.push(tousRangs[k]);
  }
  if(lot.length < 1){ zone.style.display = 'none'; return; }
  zone.style.display = '';
  // La grille du podium a trois colonnes. Deux vainqueurs à égalité en font
  // quatre marches : on le dit au CSS plutôt que de laisser la quatrième
  // tomber à la ligne toute seule.
  zone.classList.toggle('jp-podium-large', lot.length > 3);
  zone.style.setProperty('--jp-marches', String(lot.length));
  // D16 · Les marches montent 3e, 2e, puis 1re — les retards sont portes par
  // les classes de rang, qui existent deja : il n'y a rien a calculer ici.
  zone.classList.toggle('jp-podium-anime', !JP_RES_ANIME);
  // Ordre d'affichage : 2, 1, 3 — le vainqueur au milieu, surélevé, comme
  // un vrai podium. À deux, on s'en tient à l'ordre naturel : le vainqueur
  // à droite d'un second surprendrait plus qu'autre chose. Dès qu'une place
  // est partagée, même chose : deux premiers côte à côte se lisent tout
  // seuls, un vainqueur encadré par son égal ne se lirait pas.
  var trois = (rangs.length === 3 && rangs[0] === 1 && rangs[1] === 2 && rangs[2] === 3);
  var ordre = trois ? [1, 0, 2] : lot.map(function(x, i){ return i; });
  // Même doublon qu'au classement : « 2 pts » au-dessus de « 2 trouvés sur 3 »
  // ne dit qu'une seule chose. On ne garde alors que la seconde ligne.
  var redondant = jpClassementRedondant(tout);
  var enJeu = jpEnJeu();
  ordre.forEach(function(i){
    var s = lot[i];
    if(!s) return;
    var rang = rangs[i];
    var g = JP_GENS[String(s.contributor_id)] || {};
    var d = document.createElement('div');
    d.className = 'jp-marche jp-marche-' + rang;
    d.appendChild(jpCoupe(rang));
    var place = document.createElement('span');
    place.className = 'jp-lu-seulement';
    place.textContent = t('jp_place', rang);
    d.appendChild(place);
    d.appendChild(jpPastille(g, 54));
    var nom = document.createElement('div');
    nom.className = 'jp-marche-nom';
    nom.textContent = formatContribNamePlain(g.display_name || '…');
    d.appendChild(nom);
    if(jpRangPartage(rangs, i)){
      var ex = document.createElement('div');
      ex.className = 'jp-marche-ex';
      ex.textContent = t('jp_ex_aequo');
      d.appendChild(ex);
    }
    if(!redondant){
      var pts = document.createElement('div');
      pts.className = 'jp-marche-pts';
      pts.textContent = jpPoints(s.points) + ' ' + t('jp_u_pts');
      d.appendChild(pts);
    }
    var det = document.createElement('div');
    det.className = 'jp-marche-det' + (redondant ? ' jp-marche-det-seule' : '');
    det.textContent = t('jp_trouves_sur', [s.trouves, enJeu]);
    d.appendChild(det);
    zone.appendChild(d);
  });
}

// Les coupes du podium (point 5) : or, argent, bronze. Un dessin plutot
// qu'un emoji — un emoji garde la couleur que lui donne le systeme, et c'est
// justement la couleur qui porte le sens ici.
function jpCoupe(rang){
  var NS = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '30');
  svg.setAttribute('height', '30');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'jp-coupe jp-coupe-' + rang);
  ['M6 2.6h12V8a6 6 0 0 1-12 0V2.6Z',
   'M11 13.6h2v2.8h-2z',
   'M9.3 16.4h5.4l.9 3.1H8.4z',
   'M7.4 19.5h9.2v1.9H7.4z'].forEach(function(d){
    var pa = document.createElementNS(NS, 'path');
    pa.setAttribute('d', d);
    pa.setAttribute('fill', 'currentColor');
    svg.appendChild(pa);
  });
  var anses = document.createElementNS(NS, 'path');
  anses.setAttribute('d', 'M6 4.4H3.4v1.7A3.6 3.6 0 0 0 7 9.7M18 4.4h2.6v1.7A3.6 3.6 0 0 1 17 9.7');
  anses.setAttribute('fill', 'none');
  anses.setAttribute('stroke', 'currentColor');
  anses.setAttribute('stroke-width', '1.5');
  svg.appendChild(anses);
  return svg;
}

// « Anne », « Anne et Bruno », « Anne, Bruno et Claire ».
function jpListeNoms(noms){
  if(noms.length <= 1) return noms[0] || '';
  return noms.slice(0, -1).join(', ') + ' ' + t('jp_et') + ' ' + noms[noms.length - 1];
}

function jpRendreSolutions(){
  var zone = jpEl('jp-solutions');
  if(!zone) return;
  jpVider(zone);
  // D17 · La cascade, au premier rendu seulement (cf. JP_RES_ANIME).
  zone.classList.toggle('jp-solutions-anime', !JP_RES_ANIME);
  var joueurs = JP_SCORES.length;
  var stats = JP_STATS;
  var rang = 0;
  JP_SOLUTIONS.forEach(function(s){
    var k = String(s.photogramme_id);
    var titreAff = jpTitre(s.titre, s.titre_en);
    var d = document.createElement('div');
    d.className = 'jp-solution' + (s.annule ? ' jp-solution-annulee' : '');
    // LE RETARD EST PLAFONNE A DOUZE CARTES. Une partie de cent
    // photogrammes se devoilerait sinon pendant quatre secondes et demie, et
    // la page paraitrait bloquee. Au-dela, tout le bas de la grille arrive
    // ensemble — ce qui est de toute facon hors de l'ecran.
    if(!JP_RES_ANIME) d.style.setProperty('--jp-i', String(Math.min(rang, 12)));
    rang++;

    var img = document.createElement('img');
    img.className = 'jp-solution-img';
    img.src = JP_URLS[k] || '';
    img.alt = titreAff;
    img.loading = 'lazy';
    d.appendChild(img);

    var corps = document.createElement('div');
    corps.className = 'jp-solution-corps';
    var num = document.createElement('div');
    num.className = 'jp-solution-num';
    num.textContent = s.pos;
    corps.appendChild(num);
    var ti = document.createElement('div');
    ti.className = 'jp-solution-titre';
    ti.textContent = titreAff;
    corps.appendChild(ti);
    if(s.realisateur){
      var me = document.createElement('div');
      me.className = 'jp-solution-meta';
      me.textContent = s.realisateur;
      corps.appendChild(me);
    }
    var st = stats[k];
    if(st){
      var ligne = document.createElement('div');
      ligne.className = 'jp-solution-stat';
      var noms = (st.trouveurs || []).map(function(n){ return formatContribNamePlain(n); });
      if(!st.trouve_par){
        ligne.textContent = t('jp_personne_trouve');
      } else if(noms.length){
        ligne.textContent = t('jp_trouve_par', jpListeNoms(noms));
      } else {
        // La base compte des reponses acceptees mais ne rend aucun nom (une
        // fiche effacee, par exemple) : on s'en tient au nombre.
        ligne.textContent = t('jp_trouve_par_n', [st.trouve_par, joueurs]);
      }
      corps.appendChild(ligne);
    }
    var mien = JP_MES[k];
    if(mien && !s.annule){
      var b = document.createElement('span');
      b.className = 'jp-etat jp-solution-perso' + (mien.statut === 'accepte' ? '' : ' jp-solution-perso-rate');
      b.textContent = mien.statut === 'accepte'
        ? t('jp_vous_trouve', jpChrono(mien.elapsed_ms || 0))
        : t('jp_vous_rate');
      corps.appendChild(b);
    }
    // Un photogramme annulé le dit ici : c'est la seule page qui les montre
    // tous, et c'est donc là qu'on va voir ce qui a été annulé, et pourquoi
    // le classement ne compte pas ce film.
    if(s.annule){
      var an = document.createElement('span');
      an.className = 'jp-etat jp-solution-annule';
      an.textContent = t('jp_solution_annulee');
      corps.appendChild(an);
    } else if(jpSuisCreateur() && !JP_SANS_ANNULATION){
      // L'erreur d'arbitrage se voit souvent ici, en relisant les réponses :
      // le bouton est donc là aussi, et pas seulement pendant la partie.
      var ba = document.createElement('button');
      ba.type = 'button';
      ba.className = 'jp-btn jp-btn-petit jp-solution-annuler';
      ba.textContent = t('jp_annuler_photo');
      ba.addEventListener('click', function(){
        jpAnnulerPhotogramme(s.photogramme_id, s.pos, function(){
          // On relit les solutions et le classement : le point retiré change
          // les deux. Redemander la page entière plutôt que la rafistoler :
          // une annulation n'arrive pas deux fois par minute.
          jpMontrerResultats(JP_JETON);
        });
      });
      corps.appendChild(ba);
    }
    d.appendChild(corps);
    zone.appendChild(d);
  });
}


// ── 19. CLAVIER ────────────────────────────────────────────────────────────

// La saisie est le point le plus sensible du jeu : tout doit se faire au
// clavier, sans jamais quitter le champ. Les flèches ne changent de
// photogramme que si le champ est VIDE — sinon elles déplacent le curseur,
// comme partout ailleurs, et corriger une faute deviendrait un supplice.
function jpClavier(ev){
  if(JP_VUE !== 'jeu' || JP_ETAT !== 'en_cours') return;
  // Agrandissement ouvert : Echap le referme, les fleches changent d'image.
  if(JP_PLEIN){
    if(ev.key === 'Escape'){ ev.preventDefault(); jpFermerPlein(); return; }
    if(ev.key === 'ArrowLeft'){ ev.preventDefault(); jpAllerPhoto(JP_IDX - 1); return; }
    if(ev.key === 'ArrowRight'){ ev.preventDefault(); jpAllerPhoto(JP_IDX + 1); return; }
  }
  var saisie = jpEl('jp-reponse');
  var dansLaSaisie = document.activeElement === saisie;

  if(ev.key === 'Enter' && dansLaSaisie){ ev.preventDefault(); jpRepondre(); return; }
  if(ev.key === 'Escape' && dansLaSaisie){ saisie.value = ''; return; }

  var ailleurs = document.activeElement
    && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
    && !dansLaSaisie;
  if(ailleurs) return;
  if(dansLaSaisie && saisie.value !== '') return;

  if(ev.key === 'ArrowLeft'){ ev.preventDefault(); jpAllerPhoto(JP_IDX - 1); }
  else if(ev.key === 'ArrowRight'){ ev.preventDefault(); jpAllerPhoto(JP_IDX + 1); }
}


// ── LE GESTE, SUR UN ECRAN TACTILE ─────────────────────────────────────────
// Glisser le doigt sur l'image change de photogramme : c'est le geste qu'on
// attend d'une pellicule, et il remplace les fleches, trop petites et trop
// loin du pouce sur une tablette.
//
// TROIS PRECAUTIONS, ET ELLES COMPTENT TOUTES LES TROIS :
//
//  1. ON N'APPELLE JAMAIS `preventDefault` SUR LE TOUCHER, et on le declare
//     au navigateur (`{ passive: true }`). Le defilement vertical de la page
//     et le pincement pour zoomer restent donc intacts — or zoomer sur un
//     photogramme pour y chercher un detail est exactement ce qu'on vient
//     faire ici. Un ecouteur non passif aurait suffi a rendre le defilement
//     saccade sur toute la page.
//
//  2. UN GLISSEMENT N'EST UN GESTE QUE S'IL EST FRANC : au moins 45 px, et
//     deux fois plus long en largeur qu'en hauteur. En dessous, c'est une
//     tape ; au-dessus en hauteur, c'est un defilement de page. Deux doigts :
//     c'est un pincement, on s'en retire.
//
//  3. UN GESTE SE TERMINE PAR UN « CLICK » SYNTHETIQUE sur la plupart des
//     navigateurs tactiles. Sans le barrage pose plus bas, un glissement sur
//     l'image aurait ouvert l'agrandissement par-dessus le photogramme qu'il
//     venait d'amener — et, dans l'agrandissement, l'aurait referme.
var JP_GESTE = null;     // le toucher en cours : { x, y, t }
var JP_GESTE_FAIT = 0;   // quand le dernier glissement a ete reconnu

function jpGesteRecent(){ return Date.now() - JP_GESTE_FAIT < 600; }

function jpBrancherGeste(el){
  if(!el) return;

  el.addEventListener('touchstart', function(ev){
    if(!ev.touches || ev.touches.length !== 1){ JP_GESTE = null; return; }
    JP_GESTE = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: Date.now() };
  }, { passive: true });

  // Un deuxieme doigt en route : pincement, on abandonne le geste.
  el.addEventListener('touchmove', function(ev){
    if(ev.touches && ev.touches.length !== 1) JP_GESTE = null;
  }, { passive: true });

  el.addEventListener('touchend', function(ev){
    var d = JP_GESTE;
    JP_GESTE = null;
    if(!d || !ev.changedTouches || ev.changedTouches.length !== 1) return;
    if(JP_VUE !== 'jeu' || !JP_PHOTOS.length) return;
    var dx = ev.changedTouches[0].clientX - d.x;
    var dy = ev.changedTouches[0].clientY - d.y;
    if(Date.now() - d.t > 800) return;                  // un appui long n'est pas un geste
    if(Math.abs(dx) < 45) return;                       // trop court : c'est une tape
    if(Math.abs(dx) < Math.abs(dy) * 2) return;          // trop oblique : c'est un defilement
    JP_GESTE_FAIT = Date.now();
    // La pellicule suit le doigt : glisser vers la gauche amene la suivante.
    jpAllerPhoto(dx < 0 ? JP_IDX + 1 : JP_IDX - 1);
  }, { passive: true });

  el.addEventListener('touchcancel', function(){ JP_GESTE = null; }, { passive: true });

  // Le barrage du « click » synthetique (precaution 3). En phase de CAPTURE,
  // donc avant tout autre ecouteur de la zone, les siens comme ceux de ses
  // enfants : l'image, le voile, les fleches et la loupe sont couverts d'un
  // coup, et un vrai clic de souris n'est jamais concerne — il n'y a pas eu
  // de glissement.
  el.addEventListener('click', function(ev){
    if(!jpGesteRecent()) return;
    ev.stopPropagation();
    ev.preventDefault();
  }, true);
}


// ── 20. DÉMARRAGE ──────────────────────────────────────────────────────────

// ── LES IMAGES NE SE PRENNENT PAS (point 5) ──────────────────────
// Le geste que l'on veut empecher est precis : clic droit sur le
// photogramme, « Rechercher l'image avec Google », et la partie est finie.
// On coupe donc le menu contextuel, le glisser-deposer vers un autre onglet
// et la copie, sur la scene, sur l'agrandissement et sur la pellicule. Le
// CSS fait le reste (selection impossible, pas de menu au appui long).
//
// CE QUE CELA NE FAIT PAS, et il faut le savoir : une capture d'ecran marche
// toujours, et l'adresse de l'image reste lisible dans les outils de
// developpement du navigateur. Pour afficher une image, il faut bien la lui
// donner. Ceci arrete le geste facile, pas quelqu'un de determine.
//
// Le studio et la page de resultats ne sont PAS proteges : l'animateur doit
// pouvoir manipuler ses images, et apres la partie il n'y a plus rien a
// cacher.
function jpProtegerImages(){
  ['jp-scene', 'jp-plein', 'jp-pellicule'].forEach(function(id){
    var zone = jpEl(id);
    if(!zone) return;
    ['contextmenu', 'dragstart', 'copy', 'cut'].forEach(function(ev){
      zone.addEventListener(ev, function(e){ e.preventDefault(); });
    });
  });
}

function jpBrancher(){
  jpEl('btn-dark').addEventListener('click', toggleDark);
  jpEl('btn-lang').addEventListener('click', toggleLang);
  function quitter(){
    // QUITTER EN INVITE EST SANS RETOUR, ET IL FAUT LE DIRE. Une session
    // anonyme ne se rouvre pas : au prochain passage, ce sera un autre
    // visiteur, et le pseudo d'aujourd'hui restera attache a la fiche
    // d'aujourd'hui — donc indisponible. Mieux vaut un avertissement d'une
    // ligne qu'un « ce pseudo est deja pris » incomprehensible plus tard.
    if(jpInvite()){
      if(!confirm(t('jp_invite_confirme_quitter'))) return;
      try{ localStorage.removeItem('tc-jp-pseudo'); }catch(e){}
    }
    try{ localStorage.removeItem('tc-display-name'); }catch(e){}
    JP_SB.auth.signOut();
  }
  jpEl('btn-logout').addEventListener('click', quitter);
  jpEl('btn-deconnexion').addEventListener('click', quitter);
  tcMenuCompte(jpEl('nav-user-wrap'), jpEl('nav-menu'));

  jpEl('btn-login').addEventListener('click', jpSeConnecter);

  // L'autre moitie de l'ecran de connexion : le pseudo, et la touche Entree
  // qui vaut le bouton — on arrive ici pour jouer, pas pour viser une cible.
  var invBtn = jpEl('jp-invite-btn');
  if(invBtn) invBtn.addEventListener('click', jpInviterJouer);
  var invChamp = jpEl('jp-invite-pseudo');
  if(invChamp) invChamp.addEventListener('keydown', function(ev){
    if(ev.key === 'Enter'){ ev.preventDefault(); jpInviterJouer(); }
  });
  jpEl('login-password').addEventListener('keydown', function(ev){ if(ev.key === 'Enter') jpSeConnecter(); });
  jpEl('login-email').addEventListener('keydown', function(ev){ if(ev.key === 'Enter') jpSeConnecter(); });

  document.querySelectorAll('.pwd-toggle').forEach(function(b){
    b.addEventListener('click', function(){
      var i = jpEl(this.getAttribute('data-for'));
      if(!i) return;
      var cache = i.type === 'password';
      i.type = cache ? 'text' : 'password';
      this.style.color = cache ? 'var(--rouge)' : '';
    });
  });

  ['jp-retour-connexion', 'jp-retour-studio', 'jp-retour-avant', 'jp-retour-resultats'].forEach(function(id){
    var b = jpEl(id);
    if(b) b.addEventListener('click', function(){ jpAller('#parties'); });
  });

  jpEl('jp-btn-creer').addEventListener('click', function(){
    if(!jpExigeConnexion()) return;
    jpAller('#creer');
  });

  document.querySelectorAll('.jp-onglet').forEach(function(b){
    b.addEventListener('click', function(){
      JP_FILTRE_CHOISI = true;
      JP_FILTRE = this.getAttribute('data-filtre');
      jpRendreParties();
    });
  });

  jpEl('jp-f-manuelle').addEventListener('change', jpMajManuelle);
  // UN SEUL bouton : il enregistre les reglages, les fiches, puis publie.
  jpEl('jp-btn-publier').addEventListener('click', jpCreerLaPartie);
  jpEl('jp-btn-supprimer').addEventListener('click', jpSupprimerPartie);
  // L'appoint TMDB : un seul clic pour toutes les fiches de la partie.
  // Ce bouton-ci est branche SOUS CONDITION, a la difference des autres :
  // il arrive avec cette version, et les fichiers du site se remplacent un
  // par un. Pendant la minute ou photogramme.js serait en ligne sans son
  // photogramme.html, un branchement sec ferait tomber toute la page du jeu
  // sur un element absent.
  var btnTmdb = jpEl('jp-btn-tmdb');
  if(btnTmdb) btnTmdb.addEventListener('click', jpTmdbToutCompleter);
  // Le melange de l'ordre, branche sous condition pour la meme raison que le
  // bouton ci-dessus : il arrive avec cette version, et les fichiers du site
  // se remplacent un par un.
  var btnMelanger = jpEl('jp-btn-melanger');
  if(btnMelanger) btnMelanger.addEventListener('click', jpMelanger);
  // La section « photogrammes » s'ouvre des que le titre tient debout.
  jpEl('jp-f-titre').addEventListener('input', jpMajVisibilitePhotos);

  var depot = jpEl('jp-depot'), champFichiers = jpEl('jp-fichiers');
  tcRendreActivable(depot, function(){ champFichiers.click(); }, t('jp_depot_aria'));
  champFichiers.addEventListener('change', function(){
    if(this.files && this.files.length) jpDeposerFichiers(this.files);
    this.value = '';
  });
  ['dragenter', 'dragover'].forEach(function(e){
    depot.addEventListener(e, function(ev){ ev.preventDefault(); depot.classList.add('jp-survol'); });
  });
  ['dragleave', 'drop'].forEach(function(e){
    depot.addEventListener(e, function(ev){ ev.preventDefault(); depot.classList.remove('jp-survol'); });
  });
  depot.addEventListener('drop', function(ev){
    if(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) jpDeposerFichiers(ev.dataTransfer.files);
  });

  ['jp-gerer-avant', 'jp-gerer-resultats', 'jp-gerer-jeu'].forEach(function(id){
    var b = jpEl(id);
    if(b) b.addEventListener('click', function(){
      if(JP_PARTIE) jpAller('#studio/' + JP_PARTIE.id);
    });
  });

  jpEl('jp-btn-valider').addEventListener('click', jpRepondre);
  // Toucher « Valider » ne doit pas prendre le clavier au champ : il se
  // refermerait a chaque essai. Les deux fleches de l'image, de meme.
  ['jp-btn-valider', 'jp-prec', 'jp-suiv'].forEach(function(id){
    jpEl(id).addEventListener('mousedown', function(ev){ ev.preventDefault(); });
  });
  // Le plateau suit le clavier du telephone (cf. jpMajMode).
  jpEl('jp-reponse').addEventListener('focus', jpMajMode);
  jpEl('jp-reponse').addEventListener('blur', function(){ setTimeout(jpMajMode, 60); });
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize', jpMajMode);
    window.visualViewport.addEventListener('scroll', jpMajMode);
  }
  jpEl('jp-prec').addEventListener('click', function(){ jpAllerPhoto(JP_IDX - 1); });
  jpEl('jp-suiv').addEventListener('click', function(){ jpAllerPhoto(JP_IDX + 1); });

  // Agrandissement : la loupe, l'image elle-meme, et le voile pour refermer.
  jpEl('jp-chat-envoyer').addEventListener('click', jpDire);
  jpEl('jp-chat-texte').addEventListener('keydown', function(ev){
    if(ev.key === 'Enter'){ ev.preventDefault(); jpDire(); }
  });

  // Un indice ecrit en pleine partie, sans quitter le plateau.
  jpEl('jp-indice-vif-envoyer').addEventListener('click', jpAjouterIndiceVif);
  jpEl('jp-indice-vif-texte').addEventListener('keydown', function(ev){
    if(ev.key === 'Enter'){ ev.preventDefault(); jpAjouterIndiceVif(); }
  });

  jpEl('jp-loupe').addEventListener('click', jpBasculerPlein);
  jpEl('jp-image').addEventListener('click', jpOuvrirPlein);
  jpEl('jp-plein-fermer').addEventListener('click', jpFermerPlein);
  jpEl('jp-plein').addEventListener('click', function(ev){
    // Un clic n'importe ou sur le voile referme ; sauf sur les fleches, si
    // l'on en ajoutait un jour.
    if(ev.target === this || ev.target.id === 'jp-plein-img') jpFermerPlein();
  });
  jpEl('jp-btn-quitter').addEventListener('click', function(){ jpAller('#parties'); });
  jpEl('jp-btn-clore').addEventListener('click', jpClore);
  var bAnnuler = jpEl('jp-btn-annuler-photo');
  if(bAnnuler) bAnnuler.addEventListener('click', function(){
    var p = JP_PHOTOS[JP_IDX];
    if(p) jpAnnulerPhotogramme(p.id, p.position);
  });

  // Le glissement du doigt, sur l'image comme sur son agrandissement.
  jpBrancherGeste(jpEl('jp-scene'));
  jpBrancherGeste(jpEl('jp-plein'));

  jpProtegerImages();
  document.addEventListener('keydown', jpClavier);
}

function jpSeConnecter(){
  // Memes libelles que submit.html : un seul vocabulaire de connexion
  // pour tout le site.
  tcLogin(JP_SB, {
    noFields:   t('sp_err_no_fields'),
    connecting: t('login_btn') + '\u2026',
    loginBtn:   t('login_btn'),
    loginError: t('sp_err_login')
  });
}

// Le changement de langue redessine ce qui est deja a l'ecran : sans cela,
// la page resterait a moitie traduite jusqu'au prochain rechargement.
window.tcAfterLangChange = function(){
  // Le studio ecrit certains libelles a la main (titre, 3e section) : sans ce
  // rappel, ils resteraient dans l'ancienne langue.
  if(JP_VUE === 'studio' && JP_BROUILLON){ jpRemplirStudio(JP_BROUILLON); jpRendreFiches(); }
  if(JP_VUE === 'parties') jpRendreParties();
  else if(JP_VUE === 'jeu' && JP_PHOTOS.length){
    jpRendrePellicule();
    var p = JP_PHOTOS[JP_IDX];
    if(p){
      jpRendreIndices(p);
      jpRendreVerdictCourant(p);
      jpRendreRefus(p);
      // La bande sous l'image porte un titre, et ce titre a une version
      // anglaise : elle change de langue avec le reste.
      jpRendreTrouve(p);
      jpMajPlein();
    }
    jpRendreTrouves();
    jpMajBoutonAnnuler();
    jpRendreClassement('jp-rangs');
  }
  // L'écran d'une partie terminée : podium, classement final et solutions.
  else if(JP_VUE === 'resultats' && JP_PARTIE) jpRendreResultats();

  // L'ecran d'attente (« Départ dans ») n'ecrit sa phrase qu'au moment ou
  // l'etat de la partie change : `jpBasculerEtat` renonce des que l'etat est
  // deja le bon. Un simple changement de langue ne passant pas par la, la
  // phrase restait dans l'ancienne langue tant que le compte a rebours
  // tournait. On ne peut pas s'appuyer sur JP_PHOTOS : les images n'arrivent
  // qu'au prechargement, et l'attente les precede.
  if(JP_VUE === 'jeu' && JP_PARTIE){
    var note = jpEl('jp-avant-note');
    if(note){
      if(JP_ETAT === 'a_venir')      note.textContent = t('jp_avant_note', JP_PARTIE.titre);
      else if(JP_ETAT === 'preroll') note.textContent = t('jp_preroll_note');
    }
  }
};

JP_SB.auth.onAuthStateChange(function(evenement, session){
  // Le jeton d'acces est renouvele en silence toutes les heures. Le direct
  // garde celui qu'on lui a donne au depart : passe l'expiration, le serveur
  // cesse de lui envoyer les lignes que la regle de securite protege — donc
  // les scores des AUTRES joueurs. Le classement se figeait sans rien dire.
  if(evenement === 'TOKEN_REFRESHED'){
    JP_USER = session ? session.user : JP_USER;
    jpAuthRealtime(session);
    return;
  }
  // UN INVITE EST EN TRAIN DE NAITRE. Sa session anonyme vient d'etre
  // ouverte, mais sa fiche `contributors` n'existe pas encore : la suite de
  // ce gestionnaire la chercherait, ne la trouverait pas, et renverrait le
  // visiteur a la liste des parties au milieu de son inscription.
  // `jpInviterJouer` fait elle-meme, et dans le bon ordre, tout ce qui suit.
  if(JP_INVITE_EN_COURS){
    JP_USER = session ? session.user : JP_USER;
    jpAuthRealtime(session);
    return;
  }
  if(evenement === 'INITIAL_SESSION' || evenement === 'SIGNED_IN'){
    // ── LE MEME COMPTE QU'IL Y A UN INSTANT : IL N'Y A RIEN A REFAIRE ──────
    // La bibliotheque reemet « SIGNED_IN » a CHAQUE retour sur l'onglet : elle
    // en profite pour verifier son jeton. On rechargeait alors la fiche du
    // cinephile et, avec elle, tout le plateau de jeu — ce qui replacait le
    // joueur sur un autre photogramme et lui reprenait le clavier. Changer de
    // fenetre suffisait donc a perdre le photogramme qu'on regardait.
    //
    // Seul le jeton du direct a besoin d'etre rafraichi dans ce cas, et c'est
    // deja fait juste au-dessous.
    var avant = JP_USER ? String(JP_USER.id) : '';
    var apres = (session && session.user) ? String(session.user.id) : '';
    JP_USER = session ? session.user : null;
    jpAuthRealtime(session);
    if(apres && apres === avant && JP_MOI) return;
    jpChargerMoi().then(function(){
      jpMajEntete();
      // Le canal a-t-il ete souscrit avant que l'on sache qui regarde ? Alors
      // ni les messages ni les participants n'arrivaient : on le rouvre.
      jpRebrancherDirect();
      if(evenement === 'SIGNED_IN' && JP_VUE === 'connexion'){
        var vers = JP_RETOUR || '#parties';
        JP_RETOUR = '';
        jpAller(vers);
      } else if(JP_VUE === 'parties'){
        jpRendreParties();
      } else if(JP_VUE === 'jeu' && JP_PARTIE){
        // LA FICHE DU CINÉPHILE ARRIVE APRÈS L'OUVERTURE DE LA PARTIE.
        // Tout ce qui dépend de son identité — ses réponses, donc le compteur
        // du bandeau et les pastilles ; les titres attendus s'il anime ; le
        // champ de saisie lui-même — avait été lu sans elle, et rien ne
        // revenait jamais dessus : on jouait la partie entière en visiteur.
        jpChargerMesReponses();
        jpChargerSecretsJeu();
        if(JP_ETAT === 'en_cours') jpPreparerJeu();
      }
    });
  } else if(evenement === 'SIGNED_OUT'){
    JP_USER = null;
    JP_MOI = null;
    jpAuthRealtime(null);
    tcOublierMembre();
    jpMajEntete();
    // ON NE QUITTE PAS LE STUDIO. Une session qui expire au bout d'une heure
    // emportait jusqu'ici une heure de preparation : la page basculait sur la
    // liste des parties, et tout ce qui etait a l'ecran disparaissait. On
    // reste donc sur place, on le dit, et la saisie est conservee : il suffit
    // de se reconnecter dans un autre onglet pour reprendre ou on en etait.
    if(JP_VUE === 'studio'){
      jpAlerte('jp-studio-msg', t('jp_studio_deconnecte'));
      tcNotifyAuthExpired();
      return;
    }
    jpAller('#parties');
  }
});

// On synchronise l'horloge AVANT d'afficher quoi que ce soit : tous les
// etats de partie en dependent, et un premier affichage faux (« a venir »
// alors que la partie tourne) serait pire qu'un dixieme de seconde
// d'attente.
Promise.all([jpSynchroniser(), jpVerifierColonnes()]).then(function(){
  jpBrancher();
  jpRouter();
});
