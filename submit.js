// ── CONFIG SUPABASE ──────────────────────────────────────────
const sb = tcCreateClient({
  auth: {
    flowType: 'implicit',
    detectSessionInUrl: true
  }
});

var currentUser = null;
var currentContributor = null;

(function(){
  var btnDark = document.getElementById('btn-dark');
  if(btnDark) btnDark.addEventListener('click', toggleDark);
  var btnLang = document.getElementById('btn-lang');
  if(btnLang) btnLang.addEventListener('click', toggleLang);
  var btnLogin = document.getElementById('btn-login');
  if(btnLogin) btnLogin.addEventListener('click', login);
  var btnForgot = document.getElementById('btn-forgot');
  if(btnForgot) btnForgot.addEventListener('click', sendPasswordReset);
  var spBack = document.getElementById('sp-profil-back');
  if(spBack) spBack.addEventListener('click', function(){ sessionStorage.setItem('tc-page', 'index'); });
})();

// ── L'EN-TETE, CONNECTE OU NON ──────────────────────────────────
// Les memes entrees que sur l'index : « Mes tops » et « Mon profil » pour un
// cinephile connecte, « Se connecter » pour un visiteur.
tcMenuCompte(document.getElementById('nav-user-wrap'), document.getElementById('nav-menu'));
// Avant meme la reponse du serveur : le nom retenu a la visite precedente dit
// deja quel en-tete montrer. Sans cela, il changerait sous les yeux.
(function(){
  var nom = null;
  try{ nom = localStorage.getItem('tc-display-name'); }catch(e){}
  if(nom) tcEnteteMembre({ nom: nom });
})();

// ── PHOTOS TMDB (cinéastes) ─────────────────────────────────────
var PHOTOS_TMDB = {};
var PHOTOS_TMDB_NORM = {};

function cinNomPrenomVariant(raw){
  // Convertit "Prénom NOM" en "NOM, Prénom" pour matcher le format des noms de la
  // table `cineastes` (colonne photo_tmdb). Note : les photos TMDB ne proviennent
  // plus d'un fichier photos-tmdb.json (supprimé) mais de Supabase.
  if(raw.indexOf(',') !== -1) return null;
  var words = raw.split(' ');
  var upperWords = [], lowerWords = [];
  words.forEach(function(w){
    // « J. » est une initiale, pas un nom de famille.
    if(/\p{L}{2}/u.test(w) && w === w.toUpperCase()) upperWords.push(w); else lowerWords.push(w);
  });
  if(!upperWords.length || !lowerWords.length) return null;
  return upperWords.join(' ') + ', ' + lowerWords.join(' ');
}
function firstDuoName(raw){
  // "NOM1 & NOM2" ou "NOM, Prenom1 & Prenom2" → nom du premier cinéaste du duo
  var sep = raw.indexOf('&') !== -1 ? '&' : (raw.indexOf('/') !== -1 ? '/' : null);
  if(!sep) return null;
  var idx = raw.indexOf(',');
  if(idx !== -1){
    var lastName = raw.slice(0, idx).trim();
    var firstNames = raw.slice(idx + 1).split(sep)[0].trim();
    return lastName + ', ' + firstNames;
  }
  return raw.split(sep)[0].trim();
}
function lookupPhoto(nom){
  // Un duo cité avec ses prénoms, dans un ordre ou dans l'autre.
  var duo = tcDuoCourt(nom);
  if(duo){
    var photoDuo = PHOTOS_TMDB_NORM[normStr(duo)] || PHOTOS_TMDB_NORM[normStr(duo.split(' & ').reverse().join(' & '))];
    if(photoDuo) return photoDuo;
  }
  var variant = cinNomPrenomVariant(nom);
  var direct = PHOTOS_TMDB[nom] || PHOTOS_TMDB_NORM[normStr(nom)]
    || (variant && (PHOTOS_TMDB[variant] || PHOTOS_TMDB_NORM[normStr(variant)]));
  if(direct) return direct;
  var first = firstDuoName(nom);
  return first ? lookupPhoto(first) : undefined;
}
// Portrait local (dossier /portraits) : fonction mutualisée dans utils.js
// (tcLocalPortraitPath). Elle est prioritaire sur les photos TMDB.
// Sans portrait : l'initiale du nom de famille, comme dans les Hommages.
function makeEmptyAvatar(initiale){
  var span = document.createElement('span');
  span.className = 'sp-view-avatar sp-view-avatar-empty';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = initiale || '';
  return span;
}
function makeTmdbAvatar(photoVal, initiale, taille){
  var path = Array.isArray(photoVal) ? (photoVal[0] || photoVal[1]) : photoVal;
  if(!path) return makeEmptyAvatar(initiale);
  var img = document.createElement('img');
  img.className = 'sp-view-avatar sp-view-avatar-tmdb';
  img.alt = '';
  img.loading = 'lazy';
  img.src = 'https://image.tmdb.org/t/p/' + taille + path;
  img.onerror = function(){ img.replaceWith(makeEmptyAvatar(initiale)); };
  return img;
}
// Les candidats de portrait d'un nom, DUOS COMPRIS. Sans ce detour, un duo
// ecrit « STRAUB & HUILLET » produisait l'unique chemin
// « portrait-Straub Huillet.jpg » — les deux patronymes colles en un seul
// nom de fichier, qui n'existe evidemment pas. Resultat : aucune photo pour
// les 55 duos du catalogue dans « Mon profil », alors que
// « portrait-Straub.jpg » est bien dans le depot.
// On essaie donc le premier membre, puis le second (un duo n'a souvent qu'un
// seul portrait disponible), et enfin la forme generique en dernier recours.
function tcCandidatsPortraitNom(n){
  var duo = tcLocalPortraitDuoCandidates(n);
  if(!duo) return tcLocalPortraitCandidates(n);
  return duo[0].concat(duo[1]);
}

function makeLocalAvatar(n, initiale, taille){
  function repli(){
    return makeTmdbAvatar(lookupPhoto(n) || lookupPhoto(n.replace(/,.*$/, '').trim()), initiale, taille);
  }
  var candidates = tcCandidatsPortraitNom(n);
  if(!candidates.length) return repli();
  var img = document.createElement('img');
  img.className = 'sp-view-avatar';
  img.alt = '';
  img.loading = 'lazy';
  img.src = candidates.shift();
  img.onerror = function(){
    if(candidates.length){ img.src = candidates.shift(); return; }
    img.replaceWith(repli());
  };
  return img;
}

// ── INIT ─────────────────────────────────────────────────────
(function(){
  // Détecter un token d'invitation ou de récupération dans l'URL (hash ou query string)
  var hash = window.location.hash;
  var search = window.location.search;
  var isInvite = hash.includes('type=invite') || hash.includes('type=recovery')
    || search.includes('type=invite') || search.includes('type=recovery')
    || hash.includes('type=signup') || search.includes('type=signup');
  var lienInscription = hash.includes('type=signup') || search.includes('type=signup');
  // Lien reçu par courriel expiré ou déjà utilisé : on le dit, au lieu de
  // montrer un écran de connexion muet.
  if(hash.includes('error_code=otp_expired') || search.includes('error_code=otp_expired')){
    showError(t('ins_err_lien'));
  }

  // Personnaliser le message de chargement si on connaît déjà le nom
  var knownName = null;
  try{ knownName = localStorage.getItem('tc-display-name'); }catch(e){}
  if(knownName){
    var prenom = knownName.split(' ')[0];
    prenom = prenom.charAt(0).toUpperCase() + prenom.slice(1).toLowerCase();
    document.getElementById('loading-auth-msg').textContent = t('sp_reconnect', prenom);
  }

  // Timeout de sécurité : si aucune session après 30s, afficher le login
  var authResolved = false;
  var loadingTimeout = setTimeout(function(){
    if(!authResolved){
      authResolved = true;
      document.getElementById('section-loading').style.display = 'none';
      document.getElementById('section-login').style.display = 'block';
    }
  }, 5000);

  function hideLoading(){
    if(authResolved) return;
    authResolved = true;
    clearTimeout(loadingTimeout);
    document.getElementById('section-loading').style.display = 'none';
  }

  sb.auth.onAuthStateChange(function(event, session){
    // UN INVITÉ DU JEU DU PHOTOGRAMME N'A RIEN À FAIRE ICI, et il n'y arrive
    // que par accident : sa session anonyme est rangée par Supabase au même
    // endroit que les autres, si bien que cette page le prendrait pour un
    // cinéphile connecté et lui ouvrirait un profil que la base lui refuse.
    // On l'oublie purement et simplement, et l'écran de connexion s'affiche
    // comme pour n'importe quel visiteur.
    //
    // (À ne pas confondre avec la variable `isInvite` de cette page, qui
    // désigne tout autre chose : quelqu'un qui arrive par un lien d'invitation
    // envoyé par courriel, et à qui l'on demande de choisir un mot de passe.)
    if(tcEstInvite(session)) session = null;
    // Inscrit depuis le site, et de retour par le lien de confirmation : son
    // mot de passe est déjà choisi, on ne le lui redemande pas.
    if(session && lienInscription && estInscritSurLeSite(session.user)) isInvite = false;
    // Session initiale
    if(event === 'INITIAL_SESSION'){
      if(session && isInvite){
        hideLoading();
        document.getElementById('section-setpwd').style.display = 'block';
        isInvite = false;
      } else if(session){
        hideLoading();
        var u = session.user;
        setTimeout(function(){ onLogin(u); }, 0);
      } else {
        hideLoading();
        document.getElementById('section-login').style.display = 'block';
      }
      return;
    }
    if((event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && session && isInvite){
      hideLoading();
      document.getElementById('section-setpwd').style.display = 'block';
      document.getElementById('section-login').style.display = 'none';
      isInvite = false;
    } else if(event === 'SIGNED_IN' && session && !isInvite){
      hideLoading();
      u = session.user;
      setTimeout(function(){ onLogin(u); }, 0);
    } else if(event === 'USER_UPDATED' && session){
      // Mot de passe défini avec succès
      document.getElementById('section-setpwd').style.display = 'none';
      u = session.user;
      setTimeout(function(){ onLogin(u); }, 0);
    } else if(event === 'TOKEN_REFRESHED' && session){
      hideLoading();
      if(!currentUser){
        u = session.user;
        setTimeout(function(){ onLogin(u); }, 0);
      }
    } else if(event === 'SIGNED_OUT'){
      hideLoading();
      onLogout();
    }
  });
})();

// ── LOGIN ────────────────────────────────────────────────────
// La logique partagée (validation, appel Supabase, affichage erreur)
// vit dans auth-shared.js (tcLogin / showError) pour éviter la
// duplication avec admin.html.
function login(){
  return tcLogin(sb, {
    noFields: t('sp_err_no_fields'),
    connecting: t('login_btn') + '…',
    loginBtn: t('login_btn'),
    loginError: t('sp_err_login')
  });
}

async function sendPasswordReset(){
  var email = document.getElementById('login-email').value.trim();
  var msgEl = document.getElementById('forgot-msg');
  if(!email){ showError(t('sp_err_no_email')); return; }
  msgEl.style.display = 'none';
  var btn = document.getElementById('btn-forgot');
  btn.disabled = true;
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + window.location.pathname
  });
  btn.disabled = false;
  if(error){
    showError('Erreur : ' + friendlyError(error));
  } else {
    msgEl.textContent = t('sp_forgot_sent') + email + '.';
    msgEl.style.display = 'block';
  }
}

// ── INSCRIPTION ──────────────────────────────────────────────
// 1. le formulaire crée le compte Supabase, qui envoie un lien de confirmation ;
// 2. au retour par ce lien, onLogin ne trouve pas de fiche et appelle
//    creerFiche : la base (fonction tc_inscription_creer) crée la fiche, sans
//    aucun droit d'administration ;
// 3. si le nom a été pris entre-temps, on en redemande un.
// Le nom voyage dans les métadonnées du compte (tc_nom), où il marque aussi
// les comptes nés sur le site, à distinguer des invitations.
function estInscritSurLeSite(user){
  return !!(user && user.user_metadata && user.user_metadata.tc_nom);
}

function nettoyerNom(nom){
  return String(nom || '').normalize('NFC').replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
}

// Mêmes règles que la base, pour les annoncer avant l'envoi du courriel.
function nomValide(nom){
  return nom.length >= 2 && nom.length <= 32
    && /^[\p{L}\p{N} '.-]+$/u.test(nom) && /[a-z]/i.test(nom.normalize('NFD'));
}

function messageDans(id, texte){
  var el = document.getElementById(id);
  el.textContent = texte;
  el.style.display = texte ? 'block' : 'none';
}

function erreurFiche(error){
  if(error.code === '23505') return t('ins_err_nom_pris');
  if(error.code === '22023') return t('ins_err_nom');
  return friendlyError(error);
}

function erreurInscription(error){
  var code = error.code || '';
  if(code === 'user_already_exists' || code === 'email_exists') return t('ins_err_existe');
  if(code === 'weak_password') return t('ins_err_pwd_faible');
  if(code === 'email_address_invalid' || code === 'validation_failed') return t('ins_err_email');
  if(error.status === 429) return t('ins_err_trop');
  // Réglage d'envoi des courriels côté Supabase, ou inscriptions fermées.
  if(code === 'email_address_not_authorized' || code === 'signup_disabled' || error.status === 500) return t('ins_err_envoi');
  return friendlyError(error);
}

function montrerInscription(oui){
  document.getElementById('section-login').style.display = oui ? 'none' : 'block';
  document.getElementById('section-inscription').style.display = oui ? 'block' : 'none';
  if(oui){
    document.getElementById('ins-form').style.display = '';
    messageDans('ins-error', '');
    messageDans('ins-msg', '');
    document.getElementById('ins-nom').focus();
  }
}

async function inscrire(){
  var nom = nettoyerNom(document.getElementById('ins-nom').value);
  var champEmail = document.getElementById('ins-email');
  var email = champEmail.value.trim();
  var pwd = document.getElementById('ins-password').value;
  var btn = document.getElementById('btn-inscription');
  var refus = '';
  if(!nom || !email || !pwd) refus = t('ins_err_champs');
  else if(!nomValide(nom)) refus = t('ins_err_nom');
  else if(!champEmail.checkValidity()) refus = t('ins_err_email');
  else if(pwd.length < 8) refus = t('sp_pwd_min');
  else if(pwd !== document.getElementById('ins-confirm').value) refus = t('sp_pwd_match');
  messageDans('ins-error', refus);
  if(refus || btn.disabled) return;

  btn.disabled = true;
  btn.textContent = t('ins_en_cours');
  try{
    var libre = await tcWithRetryTimeout(function(){ return sb.rpc('jeu_pseudo_libre', { p_pseudo: nom }); });
    if(libre.error){ messageDans('ins-error', friendlyError(libre.error)); return; }
    if(libre.data === false){ messageDans('ins-error', t('ins_err_nom_pris')); return; }

    var res = await sb.auth.signUp({
      email: email,
      password: pwd,
      options: {
        data: { tc_nom: nom },
        emailRedirectTo: window.location.origin + window.location.pathname
      }
    });
    if(res.error){ messageDans('ins-error', erreurInscription(res.error)); return; }
    // Email déjà inscrit : Supabase répond sans erreur, mais sans identité.
    var u = res.data && res.data.user;
    if(u && u.identities && !u.identities.length){ messageDans('ins-error', t('ins_err_existe')); return; }

    document.getElementById('ins-password').value = '';
    document.getElementById('ins-confirm').value = '';
    document.getElementById('ins-form').style.display = 'none';
    messageDans('ins-msg', t('ins_envoye', email));
  }catch(err){
    messageDans('ins-error', friendlyError(err));
  }finally{
    btn.disabled = false;
    btn.textContent = t('ins_btn');
  }
}

// Un seul appel à la fois : Supabase signale parfois deux fois la même connexion.
var ficheEnCours = false;
async function creerFiche(user, nom){
  if(ficheEnCours) return;
  ficheEnCours = true;
  var btn = document.getElementById('btn-nom');
  btn.disabled = true;
  var error = null;
  try{
    var res = await tcWithRetryTimeout(function(){ return sb.rpc('tc_inscription_creer', { p_nom: nettoyerNom(nom) }); });
    error = res.error;
  }catch(err){ error = err; }
  btn.disabled = false;
  ficheEnCours = false;
  if(!error){ await onLogin(user); return; }
  document.getElementById('section-login').style.display = 'none';
  document.getElementById('section-nom').style.display = 'block';
  document.getElementById('nom-choisi').value = nom;
  messageDans('nom-error', erreurFiche(error));
}

document.getElementById('btn-vers-inscription').addEventListener('click', function(){ montrerInscription(true); });
document.getElementById('btn-vers-connexion').addEventListener('click', function(){ montrerInscription(false); });
document.getElementById('ins-form').addEventListener('submit', function(e){ e.preventDefault(); inscrire(); });
document.getElementById('nom-form').addEventListener('submit', function(e){
  e.preventDefault();
  var nom = nettoyerNom(document.getElementById('nom-choisi').value);
  if(!nomValide(nom)){ messageDans('nom-error', t('ins_err_nom')); return; }
  messageDans('nom-error', '');
  if(currentUser) creerFiche(currentUser, nom);
});

function formatPrenom(displayName){
  if(!displayName) return '';
  var prenom = displayName.split(' ')[0];
  return prenom.charAt(0).toUpperCase() + prenom.slice(1).toLowerCase();
}

async function onLogin(user){
  currentUser = user;
  // Récupérer le contributeur lié
  const { data, error } = await tcWithRetryTimeout(function(){
    return sb.from('contributors')
      .select(TC_CONTRIB_COLONNES)
      .eq('auth_id', user.id)
      .single();
  });

  if(error || !data){
    // Inscrit depuis le site : son email est confirmé, sa fiche reste à créer.
    // PGRST116 = « aucune ligne » ; toute autre erreur est une panne, pas une
    // absence de fiche.
    if(estInscritSurLeSite(user) && (!error || error.code === 'PGRST116')){
      await creerFiche(user, user.user_metadata.tc_nom);
      return;
    }
    // Vérifier si c'est un compte invité récent (email confirmé très récemment = premier login)
    var confirmedAt = user.email_confirmed_at ? new Date(user.email_confirmed_at).getTime() : 0;
    var now = Date.now();
    if(confirmedAt && (now - confirmedAt < 900000)){ // moins de 15 minutes
      // Probablement un nouvel invité qui n'a pas encore défini son mot de passe
      document.getElementById('section-login').style.display = 'none';
      document.getElementById('section-setpwd').style.display = 'block';
      return;
    }
    showError(t('sp_err_no_profil'));
    await sb.auth.signOut();
    return;
  }

  currentContributor = data;
  // Une visite de plus au journal des connexions (cf. utils.js).
  tcJournalConnexion(sb);
  try{ localStorage.setItem('tc-display-name', data.display_name); }catch(e){}

  // Afficher l'interface
  document.getElementById('section-login').style.display = 'none';
  document.getElementById('section-inscription').style.display = 'none';
  document.getElementById('section-nom').style.display = 'none';
  document.getElementById('section-submit').style.display = 'block';
  tcEnteteMembre({ nom: data.display_name, avatar: data.avatar_url || null, admin: data.is_admin });
  if(location.hash !== '#mon-profil') history.pushState(null, '', '#mon-profil');
  var titleEl = document.getElementById('submit-title');
  titleEl.textContent = t('nav_mon_profil') + ' — ';
  var nameSpan = document.createElement('span');
  nameSpan.style.color = 'var(--rouge)';
  nameSpan.textContent = formatPrenom(data.display_name);
  titleEl.appendChild(nameSpan);

  initProfil();
}

function onLogout(){
  currentUser = null;
  currentContributor = null;
  try{ localStorage.removeItem('tc-display-name'); }catch(e){}
  document.getElementById('section-loading').style.display = 'none';
  document.getElementById('section-login').style.display = 'block';
  document.getElementById('section-inscription').style.display = 'none';
  document.getElementById('section-nom').style.display = 'none';
  document.getElementById('section-submit').style.display = 'none';
  tcEnteteMembre(null);
  tcOublierMembre();
  if(location.hash !== '#connexion') history.pushState(null, '', '#connexion');
}

async function logout(){
  await sb.auth.signOut();
}
document.getElementById('btn-deconnexion').addEventListener('click', logout);

tcSyncAuthHashOnPopstate('#mon-profil', function(){ return !!currentContributor; });

// ── INDEX CINÉASTES (alimente l'autocomplétion des cinéastes favoris) ─────────
var cineastesIndex = [];

function loadAllCineastesSubmit(offset, pageSize){
  return tcLoadAllCineastes(sb, offset, pageSize);
}

tcWithRetryTimeout(function(){ return loadAllCineastesSubmit(0, 1000); }).then(function(rows){
  cineastesIndex = (rows||[]).map(function(c){ return c&&c.nom; }).filter(function(n){ return typeof n==='string'; });
  PHOTOS_TMDB = {};
  PHOTOS_TMDB_NORM = {};
  (rows||[]).forEach(function(c){
    if(!c || !c.nom || !c.photo_tmdb) return;
    PHOTOS_TMDB[c.nom] = c.photo_tmdb;
    PHOTOS_TMDB_NORM[normStr(c.nom)] = c.photo_tmdb;
  });
  refreshProfilViews();
}).catch(function(){ /* silencieux si hors site */ });

// ── SET PASSWORD ─────────────────────────────────────────────
async function setPassword(){
  var pwd = document.getElementById('setpwd-password').value;
  var confirm = document.getElementById('setpwd-confirm').value;
  var btn = document.getElementById('btn-setpwd');
  var errEl = document.getElementById('setpwd-error');

  errEl.style.display = 'none';
  if(!pwd || pwd.length < 8){
    errEl.textContent = t('sp_pwd_min');
    errEl.style.display = 'block';
    return;
  }
  if(pwd !== confirm){
    errEl.textContent = t('sp_pwd_match');
    errEl.style.display = 'block';
    return;
  }
  btn.disabled = true;
  btn.textContent = t('sp_pwd_validating');

  const { error } = await sb.auth.updateUser({ password: pwd });
  if(error){
    btn.disabled = false;
    btn.textContent = t('setpwd_btn');
    errEl.textContent = 'Erreur : ' + friendlyError(error);
    errEl.style.display = 'block';
  }
  // onAuthStateChange gère la suite (USER_UPDATED)
}

document.getElementById('btn-setpwd').addEventListener('click', setPassword);
['setpwd-password','setpwd-confirm'].forEach(function(id){
  document.getElementById(id).addEventListener('keydown', function(e){
    if(e.key==='Enter') setPassword();
  });
});

// ── ENTER sur les champs login ────────────────────────────────
document.addEventListener('DOMContentLoaded', function(){
  ['login-email','login-password'].forEach(function(id){
    var el = document.getElementById(id);
    if(el) el.addEventListener('keydown', function(e){ if(e.key==='Enter') login(); });
  });
});

// ── ONGLETS ───────────────────────────────────────────────────
function tcOuvrirOngletProfil(nom){
  var btn = document.querySelector('[data-sp-onglet="'+nom+'"]');
  if(!btn) return;
  document.querySelectorAll('[data-sp-onglet]').forEach(function(b){
    b.classList.toggle('active', b === btn);
    b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
  });
  document.querySelectorAll('.sp-panneau').forEach(function(p){
    p.classList.toggle('active', p.id === 'sp-panneau-'+nom);
  });
  try{ sessionStorage.setItem('tc-profil-onglet', nom); }catch(e){}
}
document.querySelectorAll('[data-sp-onglet]').forEach(function(btn){
  btn.addEventListener('click', function(){ tcOuvrirOngletProfil(btn.getAttribute('data-sp-onglet')); });
});
// Recharger la page ramène à l'onglet où l'on était.
(function(){
  var nom = null;
  try{ nom = sessionStorage.getItem('tc-profil-onglet'); }catch(e){}
  if(/^(films|presentation|confidentialite)$/.test(nom || '')) tcOuvrirOngletProfil(nom);
})();

// Le champ prend la hauteur de son texte : dix films se lisent d'un coup.
function tcAjusterHauteur(ta){
  ta.style.height = 'auto';
  ta.style.height = (ta.scrollHeight + 2) + 'px';
}
document.querySelectorAll('.sp-edit .tops-textarea').forEach(function(ta){
  ta.addEventListener('input', function(){ if(ta.offsetParent) tcAjusterHauteur(ta); });
});

// ── PROFIL : TOGGLE ÉDITION ────────────────────────────────────
function toggleEdit(section){
  var viewEl = document.getElementById('sp-'+section+'-view');
  var editEl = document.getElementById('sp-'+section+'-edit');
  var btnEl = document.getElementById('sp-edit-'+section);
  if(editEl.style.display === 'none'){
    editEl.style.display = 'block';
    viewEl.style.display = 'none';
    btnEl.textContent = t('sp_fermer');
    editEl.querySelectorAll('.tops-textarea').forEach(tcAjusterHauteur);
  } else {
    editEl.style.display = 'none';
    viewEl.style.display = 'block';
    btnEl.textContent = t('sp_modifier');
    // Masquer les success
    var succ = editEl.querySelector('.profil-success');
    if(succ) succ.classList.remove('visible');
  }
}
// Remet dans le formulaire ce qui est enregistré. Sert à l'ouverture de la
// page, et à « Annuler » : sans cela, la saisie abandonnée réapparaissait à la
// réouverture, et le prochain « Sauvegarder » l'enregistrait.
function tcRemplirChamp(section){
  if(!currentContributor) return;
  var c = currentContributor;
  if(section === 'favoris') favorisSelect.setSelected(c.cineaste_coeur || []);
  else if(section === 'autres') autresSelect.setSelected(c.cineaste_autres || []);
  else if(section === 'films') document.getElementById('films-fav-textarea').value = (c.film_coeur || []).join('\n');
  else if(section === 'autresfilms') document.getElementById('autres-films-textarea').value = (c.film_autres || []).join('\n');
  else if(section === 'presentation'){
    var ta = document.getElementById('presentation-textarea');
    ta.value = c.presentation || '';
    ta.dispatchEvent(new Event('input'));       // le compteur de caractères
  }
  // Un nom commencé dans la recherche est abandonné lui aussi.
  var recherche = document.getElementById(section+'-input');
  if(recherche) recherche.value = '';
}
function closeEdit(section){
  document.getElementById('sp-'+section+'-edit').style.display = 'none';
  document.getElementById('sp-'+section+'-view').style.display = 'block';
  document.getElementById('sp-edit-'+section).textContent = t('sp_modifier');
}

// ── PROFIL : RENDU VUE LECTURE ─────────────────────────────────
// Un portrait et son nom : la même vignette en lecture et en modification.
function creerVignette(n, favoris){
  var clean=n.replace(/,.*$/,'');
  var parts=clean.split(' ').filter(function(w){return /\p{L}{2}/u.test(w)&&w===w.toUpperCase();});
  // Un duo garde ses deux noms ; le frère ou la sœur d'un même nom, ses prénoms.
  var duo=tcDuoCourt(n);
  if(duo){
    // Les deux noms dans l'ordre de la fiche, quand elle existe.
    var envers=duo.split(' & ').reverse().join(' & ');
    if(cineastesIndex.indexOf(envers)!==-1) duo=envers;
  }
  var nom=/[&\/]/.test(n)?(duo||formatChipCineaste(n)):(parts.length?parts.join(' '):clean.trim());
  var item = document.createElement('div');
  item.className = 'sp-view-item';
  item.title = formatChipCineaste(n);
  var cadre = document.createElement('span');
  cadre.className = 'sp-portrait';
  cadre.appendChild(makeLocalAvatar(n, nom.charAt(0).toUpperCase(), favoris ? 'w300' : 'w185'));
  item.appendChild(cadre);
  var legende = document.createElement('span');
  legende.className = 'sp-view-nom';
  legende.textContent = favoris ? formatChipCineaste(n) : nom;
  item.appendChild(legende);
  return item;
}
function renderViewList(containerId, items, favoris){
  var el = document.getElementById(containerId);
  el.innerHTML = '';
  if(!items || !items.length){ el.innerHTML = '<span class="sp-empty">'+t('sp_empty_item')+'</span>'; return; }
  var wrap = document.createElement('div');
  wrap.className = 'sp-view-list' + (favoris ? ' sp-view-list-favoris' : '');
  items.forEach(function(n){ wrap.appendChild(creerVignette(n, favoris)); });
  el.appendChild(wrap);
}
function renderViewFilms(containerId, films, vide){
  var el = document.getElementById(containerId);
  if(!films || !films.length){ el.innerHTML = '<span class="sp-empty">'+t(vide)+'</span>'; return; }
  el.innerHTML = films.map(function(f){
    // « Titre (RÉALISATEUR, année) » : la parenthèse finale passe en retrait.
    var m = f.match(/^(.*\S)\s*(\([^()]*\))\s*$/);
    return '<div class="sp-film">'+(m
      ? escapeHtml(m[1])+' <span class="sp-film-ref">'+escapeHtml(m[2])+'</span>'
      : escapeHtml(f))+'</div>';
  }).join('');
}
function renderViewPresentation(text){
  var el = document.getElementById('sp-presentation-view');
  if(!text){ el.innerHTML = '<span class="sp-empty">'+t('sub_presentation_empty')+'</span>'; return; }
  el.innerHTML = '<div class="sp-presentation-text">'+formatPresentation(text)+'</div>';
}
function refreshProfilViews(){
  if(!currentContributor) return;
  // Les photos TMDB arrivent avec l'index : les vignettes en cours de
  // modification sont refaites, dans leur ordre du moment.
  if(favorisSelect) favorisSelect.rafraichir();
  if(autresSelect) autresSelect.rafraichir();
  renderViewList('sp-favoris-view', currentContributor.cineaste_coeur, true);
  renderViewList('sp-autres-view', currentContributor.cineaste_autres, false);
  renderViewFilms('sp-films-view', currentContributor.film_coeur, 'sub_films_empty');
  renderViewFilms('sp-autresfilms-view', currentContributor.film_autres, 'sub_autresfilms_empty');
  renderViewPresentation(currentContributor.presentation);
}

// ── PRÉSENTATION : TOOLBAR MISE EN FORME ──────────────────────
document.querySelectorAll('.fmt-btn').forEach(function(btn){
  btn.addEventListener('click', function(){
    var ta=document.getElementById('presentation-textarea');
    var start=ta.selectionStart, end=ta.selectionEnd;
    var sel=ta.value.substring(start,end);
    var wrap={'bold':['**','**'],'italic':['*','*'],'underline':['__','__']}[btn.getAttribute('data-fmt')];
    if(!wrap) return;
    ta.setRangeText(wrap[0]+sel+wrap[1], start, end, 'select');
    ta.focus();
  });
});

// ── PRÉSENTATION : COMPTEUR DE CARACTÈRES ──────────────────────
(function(){
  var ta = document.getElementById('presentation-textarea');
  var counter = document.getElementById('presentation-charcount');
  if(!ta || !counter) return;
  function update(){ counter.textContent = ta.value.length + ' / ' + ta.maxLength; }
  ta.addEventListener('input', update);
  update();
})();

// ── PROFIL : BOUTONS MODIFIER / ANNULER ────────────────────────
['favoris','autres','films','autresfilms','presentation'].forEach(function(s){
  document.getElementById('sp-edit-'+s).addEventListener('click', function(){ toggleEdit(s); });
  var cancelBtn = document.getElementById('sp-cancel-'+s);
  if(cancelBtn) cancelBtn.addEventListener('click', function(){ tcRemplirChamp(s); closeEdit(s); });
});

// ── PROFIL : AVATAR ────────────────────────────────────────────
document.getElementById('btn-change-avatar').addEventListener('click', function(){
  document.getElementById('avatar-input').click();
});

// ── MULTI-SELECT GÉNÉRIQUE ────────────────────────────────────
function formatChipCineaste(n){
  // "KUBRICK, Stanley" → "Stanley KUBRICK"
  var idx = n.indexOf(',');
  if(idx === -1) return n;
  var last = n.slice(0, idx).trim();
  var first = n.slice(idx + 1).trim();
  return first ? first + ' ' + last : last;
}

function createMultiSelect(opts){
  // opts: { inputId, dropdownId, chipsId, maxId, max, favoris }
  var selected = [];
  var acIdx = -1;

  var input = document.getElementById(opts.inputId);
  var dropdown = document.getElementById(opts.dropdownId);
  var chipsEl = document.getElementById(opts.chipsId);
  var maxEl = opts.maxId ? document.getElementById(opts.maxId) : null;

  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');
  input.setAttribute('aria-haspopup','listbox');
  input.setAttribute('aria-controls',opts.dropdownId);
  dropdown.setAttribute('role','listbox');

  // Une vignette par nom, gardée d'un rendu à l'autre : les photos ne
  // clignotent pas quand on en déplace ou qu'on en retire une.
  var vignettes = {};

  function creerChip(nom){
    var chip = creerVignette(nom, opts.favoris);
    chip.classList.add('chip');
    chip.setAttribute('data-nom', nom);
    chip.tabIndex = 0;
    var croix = document.createElement('button');
    croix.type = 'button';
    croix.className = 'chip-remove';
    croix.innerHTML = '&times;';
    croix.setAttribute('aria-label', t('sp_retirer') + ' ' + formatChipCineaste(nom));
    croix.addEventListener('click', function(e){ e.stopPropagation(); remove(nom); });
    chip.appendChild(croix);
    chip.addEventListener('pointerdown', function(e){ preparerGlisser(chip, e); });
    chip.addEventListener('contextmenu', function(e){ e.preventDefault(); });
    chip.addEventListener('dragstart', function(e){ e.preventDefault(); });
    // Au clavier : les flèches déplacent la photo choisie.
    chip.addEventListener('keydown', function(e){
      if(e.target !== chip) return;
      var pas = (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1
        : (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : 0;
      if(!pas) return;
      e.preventDefault();
      var i = selected.indexOf(nom), j = i + pas;
      if(j < 0 || j >= selected.length) return;
      selected.splice(i, 1);
      selected.splice(j, 0, nom);
      render();
      chip.focus();
    });
    return chip;
  }

  // La photo suit le curseur, les autres s'écartent en douceur.
  //
  // À la souris, on la prend dès qu'on la tire. AU DOIGT, IL FAUT APPUYER UN
  // INSTANT : les photos remplissent l'écran d'un téléphone, et sans ce délai
  // on ne pourrait plus faire défiler la page sans en déplacer une.
  function preparerGlisser(chipEl, e){
    if(e.button || e.target.closest('.chip-remove')) return;
    var tactile = e.pointerType !== 'mouse', id = e.pointerId;
    var x0 = e.clientX, y0 = e.clientY, x = x0, y = y0;
    var clone = null, decalX = 0, decalY = 0, attente = null, image = null;
    if(tactile) attente = setTimeout(prendre, 260);

    function prendre(){
      var rect = chipEl.getBoundingClientRect();
      decalX = x0 - rect.left;
      decalY = y0 - rect.top;
      clone = chipEl.cloneNode(true);
      clone.classList.add('chip-clone');
      clone.style.width = rect.width + 'px';
      // Le clone vit à côté des autres pour garder leur dessin.
      document.body.appendChild(clone);
      chipEl.classList.add('chip-prise');
      placer();
      image = requestAnimationFrame(defiler);
    }
    function placer(){
      clone.style.left = (x - decalX) + 'px';
      clone.style.top = (y - decalY) + 'px';
      var dessous = document.elementFromPoint(x, y);
      var cible = dessous && dessous.closest ? dessous.closest('#'+opts.chipsId+' .chip') : null;
      if(!cible || cible === chipEl) return;
      var chips = Array.from(chipsEl.querySelectorAll('.chip'));
      // Une photo encore en mouvement n'est pas une cible : elle ferait
      // osciller les deux places.
      if(cible.getAnimations && cible.getAnimations().length) return;
      var avant = chips.map(function(c){ return c.getBoundingClientRect(); });
      var versLaFin = chips.indexOf(cible) > chips.indexOf(chipEl);
      chipsEl.insertBefore(chipEl, versLaFin ? cible.nextSibling : cible);
      chips.forEach(function(c, i){
        if(c === chipEl) return;
        var r = c.getBoundingClientRect();
        var dx = avant[i].left - r.left, dy = avant[i].top - r.top;
        if((dx || dy) && c.animate)
          c.animate([{ transform: 'translate('+dx+'px,'+dy+'px)' }, { transform: 'none' }], { duration: 180, easing: 'ease' });
      });
    }
    // Près du haut ou du bas de l'écran, la page suit.
    function defiler(){
      if(!clone) return;
      var pas = y > window.innerHeight - 70 ? 9 : (y < 150 ? -9 : 0);
      if(pas){ window.scrollBy(0, pas); placer(); }
      image = requestAnimationFrame(defiler);
    }
    function bouger(ev){
      if(ev.pointerId !== id) return;
      x = ev.clientX; y = ev.clientY;
      if(clone){ placer(); return; }
      if(Math.hypot(x - x0, y - y0) <= 6) return;
      if(tactile) finir(); else prendre();     // au doigt : c'est un défilement
    }
    function retenir(ev){ if(clone && ev.cancelable) ev.preventDefault(); }
    function finir(ev){
      if(ev && ev.pointerId !== undefined && ev.pointerId !== id) return;
      clearTimeout(attente);
      window.cancelAnimationFrame(image);
      document.removeEventListener('pointermove', bouger);
      document.removeEventListener('pointerup', finir);
      document.removeEventListener('pointercancel', finir);
      document.removeEventListener('touchmove', retenir);
      if(!clone) return;
      clone.remove();
      clone = null;
      chipEl.classList.remove('chip-prise');
      selected = Array.from(chipsEl.querySelectorAll('.chip')).map(function(c){ return c.getAttribute('data-nom'); });
    }
    document.addEventListener('pointermove', bouger);
    document.addEventListener('pointerup', finir);
    document.addEventListener('pointercancel', finir);
    document.addEventListener('touchmove', retenir, { passive: false });
  }

  function render(){
    chipsEl.innerHTML = '';
    selected.forEach(function(nom){
      if(!vignettes[nom]) vignettes[nom] = creerChip(nom);
      chipsEl.appendChild(vignettes[nom]);
    });
    if(maxEl){
      maxEl.style.display = (opts.max && selected.length >= opts.max) ? 'block' : 'none';
    }
    if(opts.max && selected.length >= opts.max){
      input.style.display = 'none';
    } else {
      input.style.display = '';
    }
  }

  function add(nom){
    if(selected.indexOf(nom) !== -1) return;
    if(opts.max && selected.length >= opts.max) return;
    selected.push(nom);
    input.value = '';
    dropdown.classList.remove('visible');
    input.setAttribute('aria-expanded','false');
    acIdx = -1;
    render();
  }

  function remove(nom){
    selected = selected.filter(function(n){ return n !== nom; });
    render();
  }

  input.addEventListener('input', function(){
    var q = normStr(input.value.trim());
    acIdx = -1;
    if(q.length < 2){ dropdown.classList.remove('visible'); input.setAttribute('aria-expanded','false'); return; }
    var results = cineastesIndex.filter(function(nom){
      return normStr(nom).indexOf(q) !== -1 && selected.indexOf(nom) === -1;
    }).slice(0, TC_AUTOCOMPLETE_MAX);
    if(!results.length){ dropdown.classList.remove('visible'); input.setAttribute('aria-expanded','false'); return; }
    dropdown.innerHTML = '';
    results.forEach(function(nom, i){
      var normNom = normStr(nom);
      var idx = normNom.indexOf(q);
      var div = document.createElement('div');
      div.className = 'autocomplete-item';
      div.setAttribute('role','option');
      div.setAttribute('aria-selected','false');
      div.setAttribute('data-nom', nom);
      div.appendChild(document.createTextNode(nom.slice(0, idx)));
      var bold = document.createElement('b');
      bold.textContent = nom.slice(idx, idx + q.length);
      div.appendChild(bold);
      div.appendChild(document.createTextNode(nom.slice(idx + q.length)));
      div.addEventListener('mousedown', function(e){ e.preventDefault(); add(this.getAttribute('data-nom')); });
      dropdown.appendChild(div);
    });
    dropdown.classList.add('visible'); input.setAttribute('aria-expanded','true');
  });

  input.addEventListener('keydown', function(e){
    var items = dropdown.querySelectorAll('.autocomplete-item');
    if(!items.length) return;
    if(e.key==='ArrowDown'){ e.preventDefault(); acIdx=Math.min(acIdx+1,items.length-1); }
    else if(e.key==='ArrowUp'){ e.preventDefault(); acIdx=Math.max(acIdx-1,0); }
    else if(e.key==='Enter' && acIdx>=0){ e.preventDefault(); add(items[acIdx].getAttribute('data-nom')); return; }
    else if(e.key==='Escape'){ dropdown.classList.remove('visible'); return; }
    items.forEach(function(el,i){ el.classList.toggle('selected', i===acIdx); });
    if(acIdx>=0&&items[acIdx])items[acIdx].scrollIntoView({block:'nearest'});
  });

  var outsideClickHandler = function(e){
    if(!e.target.closest('#'+opts.inputId) && !e.target.closest('#'+opts.dropdownId)){
      dropdown.classList.remove('visible');
    }
  };
  document.addEventListener('click', outsideClickHandler);

  return {
    getSelected: function(){ return selected.slice(); },
    setSelected: function(arr){ selected = arr.slice(); render(); },
    rafraichir: function(){ vignettes = {}; render(); },
    destroy: function(){ document.removeEventListener('click', outsideClickHandler); }
  };
}

// ── INSTANCES MULTI-SELECT ────────────────────────────────────
var favorisSelect, autresSelect;
function initMultiSelects(){
  if(favorisSelect) favorisSelect.destroy();
  if(autresSelect) autresSelect.destroy();
  favorisSelect = createMultiSelect({
    inputId: 'favoris-input',
    dropdownId: 'favoris-dropdown',
    chipsId: 'favoris-chips',
    maxId: 'favoris-max',
    max: 3,
    favoris: true
  });
  autresSelect = createMultiSelect({
    inputId: 'autres-input',
    dropdownId: 'autres-dropdown',
    chipsId: 'autres-chips',
    maxId: null,
    max: null,
    favoris: false
  });
}

// ── PARSEUR FILMS LIBRES (sans numérotation obligatoire) ──────
function parseFilmsLibre(texte, maxFilms){
  var films = [];
  var lines = texte.split('\n');
  lines.forEach(function(line){
    line = line.trim();
    if(!line) return;
    // Retirer numérotation si présente
    line = line.replace(/^\d+[.\-\)\s]+/, '').trim();
    // Retirer emoji
    line = line.replace(/[❤😍🎬🎥]+/g,'').trim();
    if(!line) return;
    // Extraire année
    var am = line.match(/\((\d{4})\)\s*$/);
    var annee = am ? parseInt(am[1]) : null;
    var titre = line.replace(/\(\d{4}\)\s*$/, '').replace(/[-–]\s*$/, '').trim();
    if(titre) films.push({ titre: titre, annee: annee });
  });
  if(maxFilms && films.length > maxFilms) films = films.slice(0, maxFilms);
  return films;
}

function renderFilmsLibre(films, listId, countId, warnId, maxFilms){
  var listEl = document.getElementById(listId);
  var countEl = document.getElementById(countId);
  var warnEl = document.getElementById(warnId);
  listEl.innerHTML = films.map(function(f){
    return '<li><span class="film-titre">'+escapeHtml(f.titre)+'</span>'
      +(f.annee?'<span class="film-annee">'+escapeHtml(f.annee)+'</span>':'')+'</li>';
  }).join('');
  countEl.textContent = films.length+' film'+(films.length>1?'s':'');
  if(maxFilms && films.length >= maxFilms) countEl.className = 'films-count warn';
  else countEl.className = 'films-count';
  var sansAnnee = films.filter(function(f){ return !f.annee; }).length;
  if(sansAnnee > 0){
    warnEl.textContent = sansAnnee+' film'+(sansAnnee>1?'s':'')+' sans année détectée.';
    warnEl.style.display = 'block';
  } else { warnEl.style.display = 'none'; }
}

// ── LES SIX SAUVEGARDES DU PROFIL DEMANDENT `.select('id')`, PAS `.select()`
//
// `.select()` sans argument vaut `select=*` : Postgres renvoie TOUTES les
// colonnes de contributors, dont `email`, sur laquelle le role `authenticated`
// n'a deliberement aucun droit de lecture (les adresses des cinephiles ne
// sortent pas de la base). L'UPDATE est alors refuse en bloc avec le code
// 42501, que friendlyError traduit par « Action non autorisee. » — alors que
// l'enregistrement lui-meme etait parfaitement autorise.
//
// `.select('id')` ne lit que la colonne `id` : la verification « la ligne a
// bien ete ecrite » (res.data.length) fonctionne a l'identique, sans toucher
// aux colonnes protegees. Ne jamais remettre `.select()` ici.

// ── FILMS FAVORIS ─────────────────────────────────────────────
document.getElementById('btn-save-films-fav').addEventListener('click', async function(){
  if(!currentContributor) return;
  var texte = document.getElementById('films-fav-textarea').value.trim();
  var films = texte ? texte.split('\n').map(function(l){return l.trim();}).filter(function(l){return l;}) : [];
  var btn = this;
  btn.disabled = true; btn.textContent = t('sp_enregistrement');
  try {
    // L'identifiant est fige AVANT l'attente reseau : si le cinephile se
    // deconnecte pendant l'enregistrement, currentContributor passe a null
    // (onLogout) et une relance lirait `null.id`. Cf. audit B-30, A-057.
    var contribId = currentContributor.id;
    var res = await tcWithRetryTimeout(function(){ return sb.from('contributors').update({
      film_coeur: films
    }).eq('id', contribId).select('id'); });
    btn.disabled = false; btn.textContent = t('sp_sauvegarder');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('sp_err_save')+friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('sp_err_rights')); return; }
    // Deconnecte pendant l'enregistrement : la donnee est bien ecrite en
    // base, mais il n'y a plus de profil en memoire a mettre a jour.
    if(!currentContributor) return;
    currentContributor.film_coeur = films;
    document.getElementById('success-films-fav').classList.add('visible');
    refreshProfilViews();
    setTimeout(function(){ closeEdit('films'); }, 1500);
  } catch(e){ btn.disabled = false; btn.textContent = t('sp_sauvegarder'); alert(t('sp_err_unexpected')+e.message); }
});

// ── AUTRES FILMS ──────────────────────────────────────────────
document.getElementById('btn-save-autres-films').addEventListener('click', async function(){
  if(!currentContributor) return;
  var texte = document.getElementById('autres-films-textarea').value.trim();
  var films = texte ? texte.split('\n').map(function(l){return l.trim();}).filter(function(l){return l;}) : [];
  var btn = this;
  btn.disabled = true; btn.textContent = t('sp_enregistrement');
  try {
    // L'identifiant est fige AVANT l'attente reseau : si le cinephile se
    // deconnecte pendant l'enregistrement, currentContributor passe a null
    // (onLogout) et une relance lirait `null.id`. Cf. audit B-30, A-057.
    var contribId = currentContributor.id;
    var res = await tcWithRetryTimeout(function(){ return sb.from('contributors').update({
      film_autres: films
    }).eq('id', contribId).select('id'); });
    btn.disabled = false; btn.textContent = t('sp_sauvegarder');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('sp_err_save')+friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('sp_err_rights')); return; }
    // Deconnecte pendant l'enregistrement : la donnee est bien ecrite en
    // base, mais il n'y a plus de profil en memoire a mettre a jour.
    if(!currentContributor) return;
    currentContributor.film_autres = films;
    document.getElementById('success-autres-films').classList.add('visible');
    refreshProfilViews();
    setTimeout(function(){ closeEdit('autresfilms'); }, 1500);
  } catch(e){ btn.disabled = false; btn.textContent = t('sp_sauvegarder'); alert(t('sp_err_unexpected')+e.message); }
});

// ── CINÉASTES FAVORIS ─────────────────────────────────────────
document.getElementById('btn-submit-favoris').addEventListener('click', async function(){
  if(!currentContributor) return;
  var cineastes = favorisSelect.getSelected();
  if(!cineastes.length){ alert(t('sp_min_cin')); return; }
  var btn = this;
  btn.disabled = true; btn.textContent = t('sp_enregistrement');
  try {
    // L'identifiant est fige AVANT l'attente reseau : si le cinephile se
    // deconnecte pendant l'enregistrement, currentContributor passe a null
    // (onLogout) et une relance lirait `null.id`. Cf. audit B-30, A-057.
    var contribId = currentContributor.id;
    var res = await tcWithRetryTimeout(function(){ return sb.from('contributors').update({
      cineaste_coeur: cineastes
    }).eq('id', contribId).select('id'); });
    btn.disabled = false; btn.textContent = t('sp_sauvegarder');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('sp_err_save')+friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('sp_err_rights')); return; }
    // Deconnecte pendant l'enregistrement : la donnee est bien ecrite en
    // base, mais il n'y a plus de profil en memoire a mettre a jour.
    if(!currentContributor) return;
    currentContributor.cineaste_coeur = cineastes;
    document.getElementById('success-favoris').classList.add('visible');
    refreshProfilViews();
    setTimeout(function(){ closeEdit('favoris'); }, 1500);
  } catch(e){ btn.disabled = false; btn.textContent = t('sp_sauvegarder'); alert(t('sp_err_unexpected')+e.message); }
});

// ── AUTRES CINÉASTES ──────────────────────────────────────────
document.getElementById('btn-submit-autres').addEventListener('click', async function(){
  if(!currentContributor) return;
  var cineastes = autresSelect.getSelected();
  if(!cineastes.length){ alert(t('sp_min_cin')); return; }
  var btn = this;
  btn.disabled = true; btn.textContent = t('sp_enregistrement');
  try {
    // L'identifiant est fige AVANT l'attente reseau : si le cinephile se
    // deconnecte pendant l'enregistrement, currentContributor passe a null
    // (onLogout) et une relance lirait `null.id`. Cf. audit B-30, A-057.
    var contribId = currentContributor.id;
    var res = await tcWithRetryTimeout(function(){ return sb.from('contributors').update({
      cineaste_autres: cineastes
    }).eq('id', contribId).select('id'); });
    btn.disabled = false; btn.textContent = t('sp_sauvegarder');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('sp_err_save')+friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('sp_err_rights')); return; }
    // Deconnecte pendant l'enregistrement : la donnee est bien ecrite en
    // base, mais il n'y a plus de profil en memoire a mettre a jour.
    if(!currentContributor) return;
    currentContributor.cineaste_autres = cineastes;
    document.getElementById('success-autres').classList.add('visible');
    refreshProfilViews();
    setTimeout(function(){ closeEdit('autres'); }, 1500);
  } catch(e){ btn.disabled = false; btn.textContent = t('sp_sauvegarder'); alert(t('sp_err_unexpected')+e.message); }
});

// ── PRÉSENTATION ──────────────────────────────────────────────
// ── CONSENTEMENT A L'AFFICHAGE DE LA PRESENCE (A-128) ──────────
// Lecture et ecriture isolees des autres requetes : si la commande SQL n'a
// pas encore ete executee, la colonne n'existe pas et seule cette partie
// est indisponible. Le reste de la page de profil fonctionne normalement.
function tcChargerMonConsentement(){
  var cb = document.getElementById('presence-publique');
  if(!cb || !currentContributor) return;
  var monId = currentContributor.id;
  // Reglage indisponible : la presence s'affiche bel et bien, donc la case doit
  // rester cochee. Une case decochee ferait croire a la personne qu'elle est
  // masquee alors que c'est le contraire.
  function indisponible(){
    cb.checked = true;
    cb.disabled = true;
    var ind = document.getElementById('presence-indispo');
    if(ind) ind.style.display = '';
  }
  sb.from('contributors').select('presence_publique').eq('id', monId).single().then(function(res){
    if(res && res.error){
      indisponible();
      console.warn('[consentement] reglage indisponible. Reponse de la base : '
        + (res.error.message || res.error));
      return;
    }
    // Seul un refus explicite decoche la case (version allegee).
    cb.checked = !(res && res.data && res.data.presence_publique === false);
  }).catch(function(){ indisponible(); });
}

function tcEnregistrerMonConsentement(){
  var cb = document.getElementById('presence-publique');
  if(!cb || !currentContributor) return;
  var monId = currentContributor.id;       // lu AVANT l'attente
  var valeur = cb.checked;
  cb.disabled = true;
  tcWithRetryTimeout(function(){
    return sb.from('contributors').update({ presence_publique: valeur }).eq('id', monId).select('id');
  }).then(function(res){
    cb.disabled = false;
    if(res && res.error){
      cb.checked = !valeur;                // on remet la case dans son etat reel
      if(typeof tcIsAuthError === 'function' && tcIsAuthError(res.error)) tcNotifyAuthExpired();
      alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ') + friendlyError(res.error));
      return;
    }
    if(!res || !res.data || !res.data.length){
      cb.checked = !valeur;
      alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ')
            + tcTexte('droits_insuffisants', 'Droits insuffisants.'));
      return;
    }
    if(currentContributor) currentContributor.presence_publique = valeur;
    var ok = document.getElementById('presence-saved');
    if(ok){ ok.style.display = 'block'; setTimeout(function(){ ok.style.display = 'none'; }, 2500); }
  }).catch(function(err){
    cb.disabled = false;
    cb.checked = !valeur;
    alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ') + friendlyError(err));
  });
}

(function(){
  var cb = document.getElementById('presence-publique');
  if(cb) cb.addEventListener('change', tcEnregistrerMonConsentement);
})();

// ── CONTENUS SENSIBLES (Mon profil > Confidentialité) ─────────────────────
// Le réglage vit dans sa propre table, `contributor_preferences`, et non dans
// une colonne de `contributors` : celle-ci est en LECTURE PUBLIQUE, et une
// colonne de plus y serait lisible par n'importe quel visiteur. Ce que
// quelqu'un accepte de voir ne regarde que lui — d'où une table dont les
// politiques ne laissent lire et écrire que sa propre ligne.
//
// LE DÉFAUT EST « MASQUÉ », Y COMPRIS QUAND LA LECTURE ÉCHOUE. La ligne
// n'existe pas tant que la case n'a pas été cochée une première fois : une
// réponse vide n'est donc pas une panne, c'est le cas ordinaire, et elle
// laisse la case décochée. Une vraie panne la laisse décochée aussi, et le dit.
function tcChargerMesContenusSensibles(){
  var cb = document.getElementById('contenus-sensibles');
  if(!cb || !currentContributor) return;
  var monId = currentContributor.id;
  function indisponible(){
    // L'INVERSE DE LA PRÉSENCE EN LIGNE : là-bas une case décochée mentirait,
    // puisque la présence s'affiche quand même. Ici le site masque bel et bien
    // ces contenus tant que le réglage n'a pas été lu, donc la case décochée
    // dit vrai. Elle est seulement désactivée, pour ne pas laisser croire
    // qu'un clic changera quelque chose.
    cb.checked = false;
    cb.disabled = true;
    var ind = document.getElementById('sensible-indispo');
    if(ind) ind.style.display = '';
  }
  sb.from('contributor_preferences').select('contenus_sensibles')
    .eq('contributor_id', monId).maybeSingle().then(function(res){
    if(res && res.error){
      indisponible();
      console.warn('[contenus sensibles] reglage indisponible. Reponse de la base : '
        + (res.error.message || res.error));
      return;
    }
    cb.checked = !!(res && res.data && res.data.contenus_sensibles === true);
    // Posé ici aussi, et pas seulement à l'enregistrement : cette page
    // n'affiche aujourd'hui ni drapeau ni courant, mais le jour où elle en
    // affichera un, il n'y aura rien à penser à brancher.
    if(typeof tcSensibleAutoriser === 'function') tcSensibleAutoriser(cb.checked);
  }).catch(function(){ indisponible(); });
}

function tcEnregistrerMesContenusSensibles(){
  var cb = document.getElementById('contenus-sensibles');
  if(!cb || !currentContributor) return;
  var monId = currentContributor.id;       // lu AVANT l'attente
  var valeur = cb.checked;
  cb.disabled = true;
  tcWithRetryTimeout(function(){
    // UPSERT et non UPDATE : la ligne n'existe pas avant le premier clic, et
    // `contributor_id` est la clef primaire de la table.
    return sb.from('contributor_preferences')
      .upsert({ contributor_id: monId, contenus_sensibles: valeur, maj_le: new Date().toISOString() },
              { onConflict: 'contributor_id' })
      .select('contributor_id');
  }).then(function(res){
    cb.disabled = false;
    if(res && res.error){
      cb.checked = !valeur;
      if(typeof tcIsAuthError === 'function' && tcIsAuthError(res.error)) tcNotifyAuthExpired();
      alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ') + friendlyError(res.error));
      return;
    }
    if(!res || !res.data || !res.data.length){
      cb.checked = !valeur;
      alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ')
            + tcTexte('droits_insuffisants', 'Droits insuffisants.'));
      return;
    }
    // Les onglets déjà ouverts suivent : le réglage change ce qui s'affiche
    // partout, et non une donnée de cette page. Sans ce signal, il faudrait
    // recharger l'index à la main pour voir le changement.
    if(typeof tcSensibleAutoriser === 'function') tcSensibleAutoriser(valeur);
    try {
      if(typeof window.BroadcastChannel === 'function'){
        var ca = new window.BroadcastChannel('tc-donnees');
        ca.postMessage({ type: 'contenus-sensibles', valeur: valeur });
        ca.close();
      }
    } catch(e){ /* navigateur sans BroadcastChannel : le prochain chargement suffira */ }
    var ok = document.getElementById('sensible-saved');
    if(ok){ ok.style.display = 'block'; setTimeout(function(){ ok.style.display = 'none'; }, 2500); }
  }).catch(function(err){
    cb.disabled = false;
    cb.checked = !valeur;
    alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ') + friendlyError(err));
  });
}

(function(){
  var cb = document.getElementById('contenus-sensibles');
  if(cb) cb.addEventListener('change', tcEnregistrerMesContenusSensibles);
})();

// ── LES DEUX RÉGLAGES PUBLICS (Mon profil > Confidentialité) ───────────────
//
// Ils vivent dans `contributors`, en LECTURE PUBLIQUE, et c'est voulu — à
// l'inverse des contenus sensibles juste au-dessus. Ce que quelqu'un accepte
// de VOIR ne regarde que lui ; ce que quelqu'un permet aux AUTRES DE FAIRE
// doit pouvoir se lire par ces autres, sans être connecté :
//
//   export_autorise      le site public décide s'il pose les boutons Word/PDF
//                        sur ce profil (cf. tops-export.js) ;
//   nouveautes_en_gras   les fiches décident si les lignes du dernier envoi
//                        paraissent en gras (cf. index.js).
//
// Même précaution que pour la présence : chaque lecture est ISOLÉE. Tant que
// le fichier SQL n'est pas passé, la colonne n'existe pas, la base refuse
// CETTE requête seule, et le reste de la page fonctionne normalement.
//
// Le DÉFAUT N'EST PAS LE MÊME DES DEUX CÔTÉS, et chacun se lit dans le sens où
// une panne ne ment pas :
//   · le téléchargement est FERMÉ par défaut — case décochée, et décochée
//     aussi quand la lecture échoue, puisque le site ne l'ouvre alors à
//     personne ;
//   · le gras est ACTIF par défaut — case cochée, et cochée aussi quand la
//     lecture échoue, puisque le site l'applique tant qu'on ne l'a pas refusé.
// Dans les deux cas la case est en plus DÉSACTIVÉE, pour ne pas laisser croire
// qu'un clic changera quelque chose.
//
// `champ` est écrit en clair, jamais construit : il part dans une requête.
function _tcReglagePublic(champ, idCase, idIndispo, idOk, defautSiPanne){
  return {
    charger: function(){
      var cb = document.getElementById(idCase);
      if(!cb || !currentContributor) return;
      var monId = currentContributor.id;
      function indisponible(){
        cb.checked = defautSiPanne;
        cb.disabled = true;
        var ind = document.getElementById(idIndispo);
        if(ind) ind.style.display = '';
      }
      sb.from('contributors').select(champ).eq('id', monId).single().then(function(res){
        if(res && res.error){
          indisponible();
          console.warn('[' + champ + '] reglage indisponible. Reponse de la base : '
            + (res.error.message || res.error));
          return;
        }
        var v = res && res.data ? res.data[champ] : undefined;
        // Seul un refus explicite décoche le gras ; seul un oui explicite
        // coche le téléchargement. D'où la lecture par le défaut, et non par
        // la valeur : une colonne vide vaut ce que la colonne vaut par défaut.
        cb.checked = (v === undefined || v === null) ? defautSiPanne : (v === true);
      }).catch(function(){ indisponible(); });
    },
    enregistrer: function(){
      var cb = document.getElementById(idCase);
      if(!cb || !currentContributor) return;
      var monId = currentContributor.id;      // lu AVANT l'attente réseau
      var valeur = cb.checked;
      var maj = {};
      maj[champ] = valeur;
      cb.disabled = true;
      tcWithRetryTimeout(function(){
        return sb.from('contributors').update(maj).eq('id', monId).select('id');
      }).then(function(res){
        cb.disabled = false;
        if(res && res.error){
          cb.checked = !valeur;               // on remet la case dans son état réel
          if(typeof tcIsAuthError === 'function' && tcIsAuthError(res.error)) tcNotifyAuthExpired();
          alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ') + friendlyError(res.error));
          return;
        }
        if(!res || !res.data || !res.data.length){
          cb.checked = !valeur;
          alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ')
                + tcTexte('droits_insuffisants', 'Droits insuffisants.'));
          return;
        }
        if(currentContributor) currentContributor[champ] = valeur;
        var ok = document.getElementById(idOk);
        if(ok){ ok.style.display = 'block'; setTimeout(function(){ ok.style.display = 'none'; }, 2500); }
      }).catch(function(err){
        cb.disabled = false;
        cb.checked = !valeur;
        alert(tcTexte('sp_presence_err', 'Le choix n\'a pas pu être enregistré : ') + friendlyError(err));
      });
    }
  };
}

var TC_REGLAGE_EXPORT = _tcReglagePublic('export_autorise', 'export-autorise', 'export-indispo', 'export-saved', false);
var TC_REGLAGE_GRAS   = _tcReglagePublic('nouveautes_en_gras', 'nouveautes-gras', 'gras-indispo', 'gras-saved', true);

function tcChargerMesReglagesPublics(){
  TC_REGLAGE_EXPORT.charger();
  TC_REGLAGE_GRAS.charger();
}

(function(){
  var cbExp = document.getElementById('export-autorise');
  if(cbExp) cbExp.addEventListener('change', function(){ TC_REGLAGE_EXPORT.enregistrer(); });
  var cbGras = document.getElementById('nouveautes-gras');
  if(cbGras) cbGras.addEventListener('change', function(){ TC_REGLAGE_GRAS.enregistrer(); });
})();

document.getElementById('btn-submit-presentation').addEventListener('click', async function(){
  if(!currentContributor) return;
  var texte = document.getElementById('presentation-textarea').value.trim();
  var btn = this;
  btn.disabled = true; btn.textContent = t('sp_enregistrement');
  try {
    // L'identifiant est fige AVANT l'attente reseau : si le cinephile se
    // deconnecte pendant l'enregistrement, currentContributor passe a null
    // (onLogout) et une relance lirait `null.id`. Cf. audit B-30, A-057.
    var contribId = currentContributor.id;
    var res = await tcWithRetryTimeout(function(){ return sb.from('contributors').update({
      presentation: texte || null
    }).eq('id', contribId).select('id'); });
    btn.disabled = false; btn.textContent = t('sp_sauvegarder');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('sp_err_save')+friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('sp_err_rights')); return; }
    // Deconnecte pendant l'enregistrement : la donnee est bien ecrite en
    // base, mais il n'y a plus de profil en memoire a mettre a jour.
    if(!currentContributor) return;
    currentContributor.presentation = texte || null;
    document.getElementById('success-presentation').classList.add('visible');
    refreshProfilViews();
    setTimeout(function(){ closeEdit('presentation'); }, 1500);
  } catch(e){ btn.disabled = false; btn.textContent = t('sp_sauvegarder'); alert(t('sp_err_unexpected')+e.message); }
});

// ── AVATAR ────────────────────────────────────────────────────

document.getElementById('avatar-input').addEventListener('change', function(){
  var file = this.files[0];
  var inputEl = this;
  if(!file) return;
  var allowed = ['image/jpeg','image/png','image/webp'];
  if(!allowed.includes(file.type)){
    alert(t('sp_err_upload_fmt'));
    inputEl.value = '';
    return;
  }
  if(file.size > TC_AVATAR_MAX_SIZE){
    alert(t('sp_err_upload_size'));
    inputEl.value = '';
    return;
  }
  // Validate magic bytes to prevent MIME-type spoofing
  var sliceReader = new FileReader();
  sliceReader.onload = function(ev){
    var bytes = new Uint8Array(ev.target.result);
    var valid = (
      (bytes[0]===0xFF&&bytes[1]===0xD8&&bytes[2]===0xFF) || // JPEG
      (bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4E&&bytes[3]===0x47) || // PNG
      (bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46) // WebP (RIFF)
    );
    if(!valid){ alert(t('sp_err_upload_fmt')); inputEl.value=''; return; }
    var reader = new FileReader();
    reader.onload = function(e){
      document.getElementById('sp-avatar').innerHTML = '<img src="'+e.target.result+'" alt="aperçu">';
    };
    reader.readAsDataURL(file);
    document.getElementById('btn-upload-avatar').style.display = 'inline-block';
    document.getElementById('avatar-success').style.display = 'none';
  };
  sliceReader.readAsArrayBuffer(file.slice(0,4));
});

document.getElementById('btn-upload-avatar').addEventListener('click', async function(){
  var file = document.getElementById('avatar-input').files[0];
  if(!file || !currentContributor) return;
  var btn = this;
  btn.disabled = true; btn.textContent = t('sp_upload_loading');
  try {
    // Préfixe par l'id du contributeur : garantit l'unicité du nom de fichier
    // (deux cinéphiles homonymes ne se superposent plus l'avatar) et évite les
    // collisions. Cf. audit 2.1. L'avatar_url stocké reste une URL absolue,
    // donc les avatars déjà en place ne sont pas affectés.
    // Cas le plus expose des six : l'envoi du fichier peut durer 40 s.
    // Cf. audit B-30, action A-057.
    var contribId = currentContributor.id;
    var filename = contribId + '-' + getAvatarFilename(currentContributor.display_name);
    var ext = file.name.split('.').pop().toLowerCase();
    if(ext !== 'jpg' && ext !== 'jpeg') filename = filename.replace('.jpg', '.'+ext);
    // Timeout porté à 40s : un avatar de 2 Mo sur mobile/3G peut dépasser les 15s
    // par défaut (upsert:true → l'opération reste idempotente en cas de relance).
    var res = await tcWithRetryTimeout(function(){ return sb.storage.from('avatars').upload(filename, file, {
      upsert: true,
      contentType: file.type
    }); }, { timeoutMs: 40000 });
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); btn.disabled = false; btn.textContent = t('sp_avatar_publish'); alert(t('sp_err_save')+friendlyError(res.error)); return; }
    var publicUrl = sb.storage.from('avatars').getPublicUrl(filename).data.publicUrl;
    var upd = await tcWithRetryTimeout(function(){ return sb.from('contributors').update({
      avatar_url: publicUrl
    }).eq('id', contribId).select('id'); });
    if(upd.error){ btn.disabled = false; btn.textContent = t('sp_avatar_publish'); alert('Erreur enregistrement URL : '+friendlyError(upd.error)); return; }
    if(!upd.data || !upd.data.length){ btn.disabled = false; btn.textContent = t('sp_avatar_publish'); alert('La mise à jour de la photo de profil n\'a pas abouti — vérifiez les droits de la table contributors.'); return; }
    // Deconnecte pendant l'enregistrement : la donnee est bien ecrite en
    // base, mais il n'y a plus de profil en memoire a mettre a jour.
    if(!currentContributor) return;
    currentContributor.avatar_url = publicUrl;
    tcEnteteMembre({ nom: currentContributor.display_name, avatar: publicUrl, admin: currentContributor.is_admin });
    btn.disabled = false; btn.textContent = t('sp_avatar_publish');
    document.getElementById('avatar-success').style.display = 'block';
  } catch(e){ btn.disabled = false; btn.textContent = 'Publier'; alert('Erreur inattendue : '+e.message); }
});

// ── TOGGLE VISIBILITÉ MOT DE PASSE ──────────────────────────
document.querySelectorAll('.pwd-toggle').forEach(function(btn){
  btn.addEventListener('click', function(){
    var input = document.getElementById(this.getAttribute('data-for'));
    if(!input) return;
    var isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    this.style.color = isPassword ? 'var(--rouge)' : '';
  });
});

// ── TRADUCTION DYNAMIQUE (changement de langue) ──────────────
window.tcAfterLangChange = function(){
  if(currentContributor){
    var titleEl = document.getElementById('submit-title');
    if(titleEl){
      titleEl.textContent = t('nav_mon_profil') + ' — ';
      var nameSpan = document.createElement('span');
      nameSpan.style.color = 'var(--rouge)';
      nameSpan.textContent = formatPrenom(currentContributor.display_name);
      titleEl.appendChild(nameSpan);
    }
    refreshProfilViews();
  }
};

// ── INIT PROFIL (appelé après login) ─────────────────────────
function initProfil(){
  if(!currentContributor) return;
  // Initiales avatar
  var prenom = formatPrenom(currentContributor.display_name);
  var parts = (currentContributor.display_name||'').split(' ');
  var nom = parts[parts.length-1];
  var initiales = (prenom.charAt(0)+(nom?nom.charAt(0):'')).toUpperCase();
  var initialesEl = document.getElementById('avatar-initiales');
  if(initialesEl) initialesEl.textContent = initiales;

  // Avatar existant
  if(currentContributor.avatar_url){
    var spAvatar = document.getElementById('sp-avatar');
    spAvatar.innerHTML = '';
    var img = document.createElement('img');
    img.alt = 'avatar';
    img.src = currentContributor.avatar_url;
    spAvatar.appendChild(img);
  }

  initMultiSelects();

  // Pré-remplir les formulaires d'édition
  ['favoris','autres','films','autresfilms','presentation'].forEach(tcRemplirChamp);

  tcChargerMonConsentement();
  tcChargerMesContenusSensibles();
  tcChargerMesReglagesPublics();

  // Rendre les vues lecture
  refreshProfilViews();
}
