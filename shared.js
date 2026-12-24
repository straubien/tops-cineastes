// ── MODE SOMBRE (anti-flash + bascule) ──────────────────────────
// Doit s'exécuter avant le premier rendu pour éviter un flash de
// couleurs claires sur les pages en mode sombre.
(function(){
  var stored=null;
  try{ stored=localStorage.getItem('tc-dark'); }catch(e){}
  var dark=stored==='1'||(stored===null&&window.matchMedia('(prefers-color-scheme:dark)').matches);
  document.documentElement.classList.toggle('dark',dark);
})();

function toggleDark(){
  var on=document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark',!on);
  try{ localStorage.setItem('tc-dark',on?'0':'1'); }catch(e){}
}

// ── BANNIÈRE D'ÉTAT (erreurs / hors-ligne) ──────────────────────
// Bannière discrète mais visible, injectée en JS pur (pas de dépendance CSS
// externe) pour ne pas avoir à modifier style.css.
function tcShowBanner(id,text,bg){
  var el=document.getElementById(id);
  if(!el){
    el=document.createElement('div');
    el.id=id;
    el.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:99999;padding:8px 16px;'
      +'font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#fff;'
      +'text-align:center;box-shadow:0 -1px 6px rgba(0,0,0,.2)';
    document.body.appendChild(el);
  }
  el.style.background=bg;
  el.textContent=text;
  el.style.display='block';
  // Une banniere d'erreur ou de perte de reseau n'etait vue que par les
  // voyants : rien ne l'annoncait. tcAnnoncer() vient de utils.js, charge
  // apres ce fichier — d'ou le test de presence. Cf. audit B-07, A-033.
  if(typeof tcAnnoncer === 'function') tcAnnoncer(text);
}
function tcHideBanner(id){
  var el=document.getElementById(id);
  if(el) el.style.display='none';
}

// ── GESTIONNAIRE D'ERREURS GLOBAL ───────────────────────────────
var _tcErrorBannerTimer=null;
function tcHandleGlobalError(message,stack){
  console.error(message,stack||'');
  var _msgErr = 'Une erreur est survenue, rechargez la page si le problème persiste.';
  tcShowBanner('tc-error-banner',
    (typeof tcTexte === 'function') ? tcTexte('tc_err_globale', _msgErr) : _msgErr, '#b3261e');
  clearTimeout(_tcErrorBannerTimer);
  _tcErrorBannerTimer=setTimeout(function(){ tcHideBanner('tc-error-banner'); },8000);
  if(typeof tcReportErrorToSupabase==='function') tcReportErrorToSupabase(message,stack);
}
window.addEventListener('error',function(e){
  tcHandleGlobalError(e.message||'Erreur inconnue',e.error&&e.error.stack);
});
window.addEventListener('unhandledrejection',function(e){
  var reason=e.reason;
  var msg=(reason&&reason.message)||String(reason);
  tcHandleGlobalError(msg,reason&&reason.stack);
});

// ── DÉTECTION HORS-LIGNE / EN LIGNE ──────────────────────────────
function tcUpdateOnlineBanner(){
  if(navigator.onLine===false){
    var _msgOff = 'Vous êtes hors ligne.';
    tcShowBanner('tc-offline-banner',(typeof tcTexte === 'function') ? tcTexte('tc_hors_ligne', _msgOff) : _msgOff,'#5a5a5a');
  }else{
    tcHideBanner('tc-offline-banner');
  }
}
window.addEventListener('offline',tcUpdateOnlineBanner);
window.addEventListener('online',tcUpdateOnlineBanner);
if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',tcUpdateOnlineBanner);
}else{
  tcUpdateOnlineBanner();
}

// ── LE COMPTE DANS L'EN-TÊTE ─────────────────────────────────────
// Le même dessin sur toutes les pages pour un cinéphile connecté : l'avatar et
// le prénom, qui ouvrent « Se déconnecter », puis la cloche. L'index remplit
// les siens lui-même (setNavConnecte, index.js) ; les autres pages passent par
// tcEnteteMembre.

// Le menu s'ouvre au survol, au doigt et au clavier. Le délai laisse le temps
// de descendre jusqu'à lui sans qu'il disparaisse.
function tcMenuCompte(wrap,menu){
  if(!wrap||!menu) return;
  var attente;
  function ouvrir(){
    if(!wrap.classList.contains('connected')) return;
    clearTimeout(attente);
    menu.classList.add('ouvert');
  }
  function fermer(){
    clearTimeout(attente);
    attente=setTimeout(function(){ menu.classList.remove('ouvert'); },200);
  }
  wrap.addEventListener('mouseenter',ouvrir);
  wrap.addEventListener('mouseleave',fermer);
  wrap.addEventListener('focusin',ouvrir);
  wrap.addEventListener('focusout',fermer);
  wrap.addEventListener('click',ouvrir);
  wrap.addEventListener('keydown',function(e){
    if(e.key==='Escape'){ clearTimeout(attente);menu.classList.remove('ouvert'); }
  });
}

// L'avatar et le nombre de notifications que l'index vient d'afficher. Gardés
// le temps de la visite seulement : les autres pages montrent ainsi le même
// en-tête d'emblée, sans rien redemander à la base.
function tcMemoVisite(cle,valeur){
  try{
    if(valeur===undefined) return sessionStorage.getItem(cle);
    if(valeur) sessionStorage.setItem(cle,valeur); else sessionStorage.removeItem(cle);
  }catch(e){}
  return null;
}

// À la déconnexion, le suivant ne doit rien voir du précédent.
function tcOublierMembre(){ tcMemoVisite('tc-nav-avatar','');tcMemoVisite('tc-notif-nb',''); }

// membre : { nom, avatar, admin }, ou null pour un visiteur. « avatar » absent :
// on reprend celui de l'index. null : ce cinéphile n'en a pas.
function tcEnteteMembre(membre){
  var el=function(id){ return document.getElementById(id); };
  var wrap=el('nav-user-wrap'),compte=el('nav-compte'),cloche=el('nav-notif'),admin=el('nav-admin');
  if(!wrap||!compte) return;
  el('nav-mes-tops').hidden=el('nav-soumettre').hidden=wrap.hidden=cloche.hidden=!membre;
  el('nav-submit').hidden=!!membre;
  wrap.classList.toggle('connected',!!membre);
  if(admin) admin.hidden=!(membre&&membre.admin);
  if(!membre) return;
  if(membre.avatar!==undefined) tcMemoVisite('tc-nav-avatar',membre.avatar||'');
  var mots=String(membre.nom||'').trim().split(/\s+/),prenom=mots[0]||'';
  var pastille=document.createElement('span');
  pastille.className='nav-user-avatar';
  // Les pages légales ne contactent aucun serveur : elles gardent les initiales.
  var photo=wrap.hasAttribute('data-sans-photo')?null:tcMemoVisite('tc-nav-avatar');
  if(photo){
    var img=document.createElement('img');img.src=photo;img.alt='';pastille.appendChild(img);
  }else{
    pastille.textContent=(mots.length>1?mots[0].charAt(0)+mots[mots.length-1].charAt(0):prenom.slice(0,2)).toUpperCase();
  }
  compte.textContent='';
  compte.appendChild(pastille);
  compte.appendChild(document.createTextNode(prenom.charAt(0).toUpperCase()+prenom.slice(1).toLowerCase()));
  var nb=tcMemoVisite('tc-notif-nb'),badge=el('nav-notif-badge');
  badge.hidden=!nb;badge.textContent=nb||'';
}

// La cloche des autres pages mène à l'index, qui ouvre alors ses notifications.
document.addEventListener('click',function(e){
  if(e.target.closest&&e.target.closest('a.nav-notif[href]')) tcMemoVisite('tc-ouvrir-notif','1');
});
