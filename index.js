(function(){
  var btnLang=document.getElementById('btn-lang');
  if(btnLang) btnLang.addEventListener('click', toggleLang);
})();

// L'enregistrement est CONSERVE a dessein : c'est lui qui fait telecharger
// la nouvelle version de sw.js, celle qui se desinstalle. Sans lui, les
// anciens service workers resteraient actifs sur les appareils pour
// toujours. A retirer dans quelques mois (voir sw.js).
if('serviceWorker' in navigator){
  // Jekyll ne traite pas les fichiers .js : impossible d'y écrire
  // {{ site.assets_version }}. On réutilise donc automatiquement la version
  // d'asset que Jekyll a injectée dans la balise <script src="index.js?v=...">,
  // pour que le service worker suive lui aussi _config.yml (plus de numéro figé).
  var _swVer='';
  try{
    var _idxScript=document.querySelector('script[src*="index.js?v="]');
    var _swMatch=_idxScript&&_idxScript.getAttribute('src').match(/[?&]v=([^&]+)/);
    if(_swMatch)_swVer='?v='+_swMatch[1];
  }catch(e){}
  navigator.serviceWorker.register('sw.js'+_swVer, { updateViaCache: 'none' }).then(function(reg){
    // « return » indispensable : sans lui, l'echec de update() devient un rejet
    // non gere, et la banniere d'erreur rouge s'affiche au visiteur. Or ce
    // rejet est ici NORMAL : sw.js se desinstalle, donc l'enregistrement
    // disparait pendant que update() travaille dessus.
    if(reg && reg.update){ return reg.update(); }
  }).catch(function(){ /* desinstallation en cours : rien a signaler */ });
}

var CONTRIB_DATA=[];
var FAVORIS={};
var AVATAR_URLS={};
var SUPABASE_TOPS={}; // json_name → { cineaste_nom → [{titre,annee}] }
var IMPORTED_COUNTS={}; // json_name → {tops:N, films:N}

// ── LES FILMS ARRIVENT A LA DEMANDE (actions A-142 / A-143) ──────
//
// Avant : chaque visiteur telechargeait les 12 000 lignes de la table
// `tops` AVEC leurs listes de films — 1 495 ko compresses, mesures sur la
// vraie base. Or la page d'accueil, la page des cinephiles et les
// statistiques n'ont besoin que de DEUX choses : qui a fait un top sur qui,
// et combien de films il contient.
//
// Maintenant : au demarrage on ne lit plus que la vue `tops_couverture`,
// environ 200 ko. Les listes de films sont demandees quand on en a vraiment
// besoin : 2 ko pour une fiche de cineaste, 62 ko pour le plus gros profil.
//
// SUPABASE_TOPS[nom][cineaste] vaut alors l'un des trois :
//   • un tableau de films   -> charge, utilisable ;
//   • TC_FILMS_ABSENTS      -> le top existe, ses films ne sont pas encore la ;
//   • undefined             -> il n'y a pas de top.
// Le marqueur est un tableau vide PARTAGE : il reste « vrai » pour tous les
// tests d'existence du site (« ce cinephile a-t-il deja un top ? »), qui
// continuent donc de fonctionner sans modification.
var TC_FILMS_ABSENTS=[];
var TC_NB_FILMS={};   // json_name → { cineaste_nom → nombre de films }
// La vue existe-t-elle ? Mise a false si la base la refuse : le site
// retombe alors sur l'ancienne lecture complete.
var _tcVueCouverture=true;

function tcFilmsCharges(films){ return !!films && films!==TC_FILMS_ABSENTS; }

// Toutes les listes de films d'un cinephile sont-elles la ?
function tcFilmsCinephileCharges(jsonName){
  var tops=SUPABASE_TOPS[jsonName];
  if(!tops)return true;                 // rien a charger
  return Object.keys(tops).every(function(k){ return tcFilmsCharges(tops[k]); });
}

// Nombre de films d'un top, qu'il soit charge ou non.
function tcNbFilms(jsonName,cinNom){
  var f=SUPABASE_TOPS[jsonName]&&SUPABASE_TOPS[jsonName][cinNom];
  if(tcFilmsCharges(f))return f.length;
  return (TC_NB_FILMS[jsonName]&&TC_NB_FILMS[jsonName][cinNom])||0;
}

// Correspondance identifiant ↔ json_name. Meme regle qu'au chargement :
// json_name d'abord, display_name en majuscules seulement faute de mieux.
// Un seul accent suffit a desolidariser les deux (cf. le commentaire du
// chargement des soumissions).
var _tcMapsCinephiles=null;
function tcMapsCinephiles(){
  if(_tcMapsCinephiles&&_tcMapsCinephiles.n===CONTRIB_DATA.length)return _tcMapsCinephiles;
  var parId={},parNom={};
  CONTRIB_DATA.forEach(function(c){
    if(!c.id)return;
    var nom=c.json_name||(c.display_name?c.display_name.toUpperCase():null);
    if(!nom)return;
    parId[c.id]=nom;
    parNom[nom]=c.id;
  });
  _tcMapsCinephiles={parId:parId,parNom:parNom,n:CONTRIB_DATA.length};
  return _tcMapsCinephiles;
}

// ── LA MENTION ENTRE PARENTHESES APRES UN TITRE ───────────────────
//
// C'est le champ `note` des films de muzard.json et de cnudde.json : « co-real.
// Revaz Chkheidze », « segment », « version de 1952 ». Elle s'ecrit A LA SUITE
// du titre, dans le meme span (cf. tcFilmTitreHtml / tcFilmTitreEl) : elle
// coule alors avec le texte et se replie d'elle-meme quand la place manque,
// sans deranger ni la colonne de l'annee ni le repli des titres longs.
//
// Au-dela de ce seuil, elle reprend une ligne a elle : « real. Yves Hanchar,
// Pierre Charles Rochette, Francois Vanderveken & Isabelle Willems » (84
// caracteres, chez Akerman) noierait le titre a cote duquel elle se poserait.
// Le seuil porte sur la mention seule, et non sur le couple titre + mention :
// c'est la longueur de la mention qui decide, comme la demande le dit.
var TC_NOTE_LONGUE=55;

function tcNoteClasse(note){
  return String(note).length>TC_NOTE_LONGUE?'film-note film-note-bloc':'film-note';
}

// Le titre d'un film, mention comprise, en HTML puis en DOM : les deux listes
// de films du site se construisent l'une en chaine, l'autre en elements, et
// doivent rendre exactement la meme chose.
function tcFilmTitre(f){
  if(typeof f==='string')return f;
  return (f&&f.titre)?String(f.titre):'';
}
function tcFilmTitreHtml(f){
  var titre=tcFilmTitre(f);
  var note=(f&&f.note)
    ?'<span class="'+tcNoteClasse(f.note)+'">('+escapeHtml(String(f.note))+')</span>'
    :'';
  return '<span class="fiche-muzard-film">'+escapeHtml(titre)+note+'</span>';
}
function tcFilmTitreEl(f){
  var s1=document.createElement('span');
  s1.className='fiche-muzard-film';
  s1.appendChild(document.createTextNode(tcFilmTitre(f)));
  if(f&&f.note){
    var sn=document.createElement('span');
    sn.className=tcNoteClasse(f.note);
    sn.textContent='('+f.note+')';
    s1.appendChild(sn);
  }
  return s1;
}

// ── LES LIGNES AJOUTEES AU DERNIER ENVOI ──────────────────────────
//
// Un top qui vient d'etre poste ou retouche montre en gras LES LIGNES QUE CET
// ENVOI A AJOUTEES. Deux provenances, un seul affichage :
//
//   • les tops envoyes depuis le site portent le drapeau `nouv` sur les films
//     ajoutes, pose a la soumission (cf. mtSubmitTops) et refait a chaque
//     retouche. Meme principe que le drapeau `nc` des films « vus mais non
//     classes » : rien a charger de plus, rien a recalculer a l'affichage ;
//   • muzard.json et cnudde.json n'ont pas de drapeau a porter — personne ne
//     les saisit ligne a ligne. C'est le site qui compare deux versions, et
//     range le resultat en base (cf. tcChargerNouveautesJson).
//
// LA CLEF D'UN FILM EST SON TITRE ET SON ANNEE, ET RIEN D'AUTRE. Ni le rang,
// ni la mention, ni le drapeau `nc` : un film qui monte de la 12e a la 3e
// place n'est pas une ligne ajoutee, et une mention corrigee non plus.
function tcFilmCle(f){
  if(!f)return '';
  var titre=(typeof f==='string')?f:(f.titre||'');
  var annee=(typeof f==='string')?'':(f.annee||'');
  return normStr(String(titre))+'\u0001'+String(annee||'');
}

// Les nouveautes des deux collections importees : source → { cineaste → clefs }.
// Vide tant que la lecture en base n'a pas repondu, ou si elle echoue : aucune
// ligne n'est alors mise en gras, ce qui est exactement l'etat d'avant.
var TC_JSON_NOUVEAUTES={};
// Les cinephiles qui ont decoche « montrer mes lignes ajoutees en gras »
// (Mon profil > Confidentialite). Le reglage est public : il decide de ce que
// LES AUTRES voient, donc il se lit comme presence_publique.
var TC_SANS_GRAS={};

// Cette ligne-la vient-elle d'etre ajoutee ?
function tcLigneNouvelle(jsonName,cinNom,f){
  if(!f||!jsonName||TC_SANS_GRAS[jsonName])return false;
  if(jsonName==='MATHIEU MUZARD'||jsonName==='KARINE CNUDDE'){
    var src=TC_JSON_NOUVEAUTES[jsonName==='MATHIEU MUZARD'?'muzard':'cnudde'];
    var cles=src&&src[cinNom];
    return !!cles&&cles.indexOf(tcFilmCle(f))!==-1;
  }
  return f.nouv===true;
}

// La classe d'un <li> de film : partie non classee, ligne ajoutee, ou les deux.
function tcClasseLigneFilm(jsonName,cinNom,f){
  var cls=[];
  if(f&&f.nc)cls.push('tc-nc');
  if(tcLigneNouvelle(jsonName,cinNom,f))cls.push('tc-nouv');
  return cls.join(' ');
}

// Une promesse par lot deja demande : on ne telecharge jamais deux fois la
// meme chose, et deux clics rapides ne declenchent qu'une requete.
var _tcLotsFilms={};

function _tcRangerFilms(jsonName,cinNom,films){
  if(!jsonName||!cinNom)return;
  if(!SUPABASE_TOPS[jsonName])SUPABASE_TOPS[jsonName]={};
  // Ne jamais ecraser un top deja complet (venu des soumissions) par celui
  // de la table `tops` : c'est la regle qu'appliquait deja le chargement.
  if(tcFilmsCharges(SUPABASE_TOPS[jsonName][cinNom]))return;
  SUPABASE_TOPS[jsonName][cinNom]=films||[];
}

// La base ne renvoie JAMAIS plus de 1000 lignes d'un coup, quelle que soit
// la question posee, et sans prevenir : la reponse est simplement tronquee.
// Un cinephile peut avoir plus de 1500 tops ; il faut donc redemander page
// par page jusqu'a en recevoir une incomplete.
var TC_PAGE_TOPS=1000;
function _tcChargerParPages(construire, traiter, debut){
  debut=debut||0;
  return tcWithRetryTimeout(function(){
    return construire().range(debut, debut+TC_PAGE_TOPS-1);
  }).then(function(res){
    if(res&&res.error)throw res.error;
    var lignes=res.data||[];
    lignes.forEach(traiter);
    if(lignes.length===TC_PAGE_TOPS)return _tcChargerParPages(construire, traiter, debut+TC_PAGE_TOPS);
  });
}

// Tous les films d'UN cinephile (profil, panneau des tops importes).
function tcChargerFilmsDuCinephile(jsonName){
  if(!jsonName||typeof TC_SB==='undefined'||!TC_SB)return Promise.resolve();
  var cle='cinephile:'+jsonName;
  if(_tcLotsFilms[cle])return _tcLotsFilms[cle];
  var id=tcMapsCinephiles().parNom[jsonName];
  if(!id)return Promise.resolve();
  _tcLotsFilms[cle]=_tcChargerParPages(function(){
    return TC_SB.from('tops').select('cineaste_nom, films').eq('contributor_id',id).order('id',{ascending:true});
  }, function(r){
    _tcRangerFilms(jsonName,r.cineaste_nom,r.films);
  }).catch(function(err){
    // On oublie la promesse ratee : une prochaine ouverture reessaiera,
    // au lieu de rester bloquee sur un echec passager.
    delete _tcLotsFilms[cle];
    throw err;
  });
  return _tcLotsFilms[cle];
}

// Tous les films d'UN cineaste, tous cinephiles confondus (fiche cineaste).
function tcChargerFilmsDuCineaste(cinNom){
  if(!cinNom||typeof TC_SB==='undefined'||!TC_SB)return Promise.resolve();
  var cle='cineaste:'+cinNom;
  if(_tcLotsFilms[cle])return _tcLotsFilms[cle];
  var parId=tcMapsCinephiles().parId;
  _tcLotsFilms[cle]=_tcChargerParPages(function(){
    return TC_SB.from('tops').select('contributor_id, films').eq('cineaste_nom',cinNom).order('id',{ascending:true});
  }, function(r){
    _tcRangerFilms(parId[r.contributor_id],cinNom,r.films);
  }).catch(function(err){
    delete _tcLotsFilms[cle];
    throw err;
  });
  return _tcLotsFilms[cle];
}
var activeFilter=null; // null | 'sans-tops' | 'non-couvert'
var currentUserJsonName=null;
var currentUserContribId=null; // id (contributors.id) du cinéphile connecté
var currentUserIsAdmin=false;

// ══════════════════════════════════════════════════════════════
// LA RECHERCHE AVANCÉE DE L'INDEX
// ══════════════════════════════════════════════════════════════
// Un panneau de filtres sous le champ de recherche. Tant qu'aucun critère
// n'est posé, l'Index fonctionne exactement comme avant : une lettre, une
// liste. Dès qu'il y en a un, tcRavRendre prend la main sur l'affichage de la
// liste (cf. les renvois en tête de selectLetter, filterList et applyFilter),
// et le champ de recherche, la barre des lettres et les deux boutons « sans
// top » RESTREIGNENT la sélection au lieu de la remplacer.
//
// Tout se calcule sur DATA, déjà en mémoire : aucune requête, sauf pour le
// critère « film », qui a besoin des listes de films (cf. tcRavLireFilms).
//
// CE BLOC DOIT RESTER AVANT loadData() : avec un cache local, la première
// liste est dessinée dès cet appel, et elle consulte RAV.
var RAV_VIDE={
  pays:[],paysTous:false,   // codes pays ; « Tous » : chacun d'eux, et non l'un d'eux
  cour:[],courTous:false,   // id du catalogue, « type:ecole », ou « sans »
  par:[],parTous:false,     // json_name des cinéphiles qui l'ont classé
  sauf:[],                  // json_name de ceux qui ne l'ont pas classé
  fav:[],favTous:false,     // json_name de ceux qui le comptent dans leurs favoris
  nMin:null,nMax:null,      // naissance
  dMin:null,dMax:null,      // décès
  aMin:null,aMax:null,      // âge, à ce jour ou au décès
  tMin:null,tMax:null,      // nombre de tops
  etat:'',                  // '' | 'vivant' | 'disparu'
  forme:'',                 // '' | 'seul' | 'duo'
  miens:'',                 // '' | 'oui' | 'non' : dans les tops du cinéphile connecté
  film:'',
  lettre:'',                // une lettre choisie dans la barre, à l'intérieur de la sélection
  tri:'nom',inverse:false,
  vue:'liste',              // 'liste' | 'portraits'
  ouvert:false              // le panneau est-il déplié ?
};
var RAV_MULTIS=['pays','cour','par','sauf','fav'];
var RAV_BORNES=['nMin','nMax','dMin','dMax','aMin','aMax','tMin','tMax'];
var RAV=(function(){
  var o=JSON.parse(JSON.stringify(RAV_VIDE));
  try{
    var lu=JSON.parse(sessionStorage.getItem('tc-recherche')||'null');
    // Seules les valeurs de la forme attendue sont reprises.
    if(lu)Object.keys(o).forEach(function(k){
      if(RAV_BORNES.indexOf(k)!==-1){ if(typeof lu[k]==='number')o[k]=lu[k]; }
      else if(Array.isArray(o[k])===Array.isArray(lu[k])&&typeof lu[k]===typeof o[k])o[k]=lu[k];
    });
  }catch(e){}
  return o;
})();
function tcRavMemoriser(){ try{ sessionStorage.setItem('tc-recherche',JSON.stringify(RAV)); }catch(e){} }

function tcRavNbCriteres(){
  var n=0;
  RAV_MULTIS.forEach(function(k){ n+=RAV[k].length; });
  [['nMin','nMax'],['dMin','dMax'],['aMin','aMax'],['tMin','tMax']].forEach(function(p){
    if(RAV[p[0]]!==null||RAV[p[1]]!==null)n++;
  });
  ['etat','forme','film'].forEach(function(k){ if(RAV[k])n++; });
  if(RAV.miens&&currentUserJsonName)n++;
  return n;
}
// Un tri qui n'est pas celui de l'Index suffit à ouvrir une sélection : c'est
// alors l'index entier, rangé autrement.
function tcRavActif(){ return tcRavNbCriteres()>0||RAV.tri!=='nom'||RAV.inverse; }
function tcRavOutilsVisibles(){ return RAV.ouvert||tcRavActif(); }

// ── Les personnes : un duo en compte deux ───────────────────────
// Les critères de dates se jugent personne par personne. Un duo est retenu dès
// que L'UN de ses membres les remplit TOUS : « disparu, né avant 1900 » ne
// doit pas prendre la naissance de l'un et le décès de l'autre.
function tcRavPersonnes(c){
  function champ(v,i){ return Array.isArray(v)?v[i]:v; }
  return (c.duo&&Array.isArray(c.naissance)?[0,1]:[0]).map(function(i){
    var n=tcAnneeNombre(champ(c.naissance,i)),deces=champ(c.deces,i),d=tcAnneeNombre(deces);
    // Un décès renseigné l'emporte, même sans année (« ? », « après 1986 »).
    var mort=!!deces||champ(c.vivant,i)===false,vivant=!mort&&champ(c.vivant,i)===true;
    return {n:n,d:d,mort:mort,vivant:vivant,
      age:n===null?null:(d!==null?d-n:(vivant?new Date().getFullYear()-n:null))};
  });
}
function tcRavEntre(v,min,max){
  if(min===null&&max===null)return true;
  if(v===null)return false;
  // Bornes saisies à l'envers : on les remet dans l'ordre.
  if(min!==null&&max!==null&&min>max){ var x=min;min=max;max=x; }
  return (min===null||v>=min)&&(max===null||v<=max);
}

// ── Les favoris déclarés, ramenés aux noms de l'index ───────────
var _tcRavFavoris=null;
function tcRavFavorisDe(nom){
  var etat=(DATA?DATA.cineastes.length:0)+'|'+CONTRIB_DATA.length;
  if(!_tcRavFavoris||_tcRavFavoris.etat!==etat)_tcRavFavoris={etat:etat,par:{}};
  if(!_tcRavFavoris.par[nom]){
    var noms=new Set(),c=CONTRIB_DATA.find(function(x){return x.json_name===nom;});
    if(c)(c.cineaste_coeur||[]).concat(c.cineaste_autres||[]).forEach(function(brut){
      var trouve=typeof brut==='string'?tcResoudreCineaste(brut):null;
      if(trouve)noms.add(trouve);
    });
    _tcRavFavoris.par[nom]=noms;
  }
  return _tcRavFavoris.par[nom];
}

// ── Les films ───────────────────────────────────────────────────
// Le site ne lit au départ que le NOMBRE de films de chaque top. Les titres ne
// sont donc demandés à la base que si quelqu'un cherche un film, une seule
// fois par visite. Les deux collections JSON, déjà en mémoire, répondent en
// attendant.
var _tcRavFilms=null;          // nom → [{cle,titre,annee}]
var _tcRavFilmsLecture=false;  // une lecture est en cours
var _tcRavFilmsEchec=false;
var _tcRavFilmsLus={};         // json_name déjà demandés
function tcRavCleTitre(s){
  return normStr(String(s||'')).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
function tcRavIndexFilms(){
  if(_tcRavFilms)return _tcRavFilms;
  var idx=new Map();
  function ajouter(tops){
    if(tops)Object.keys(tops).forEach(function(nom){
      if(!tcFilmsCharges(tops[nom])||!tops[nom].length)return;
      if(!idx.has(nom))idx.set(nom,new Map());
      var titres=idx.get(nom);
      tops[nom].forEach(function(f){
        var cle=f&&tcRavCleTitre(f.titre);
        if(!cle)return;
        var deja=titres.get(cle);
        if(!deja)titres.set(cle,{titre:f.titre,annee:f.annee||null});
        else if(!deja.annee&&f.annee)deja.annee=f.annee;
      });
    });
  }
  ajouter(MUZARD_DATA);ajouter(CNUDDE_DATA);
  Object.keys(SUPABASE_TOPS).forEach(function(n){ ajouter(SUPABASE_TOPS[n]); });
  _tcRavFilms=idx;
  return idx;
}
function tcRavLireFilms(){
  if(_tcRavFilmsLecture||_tcRavFilmsEchec)return;
  var file=Object.keys(SUPABASE_TOPS).filter(function(n){ return !_tcRavFilmsLus[n]&&!tcFilmsCinephileCharges(n); });
  if(!file.length)return;
  _tcRavFilmsLecture=true;
  function suivant(){
    var n=file.shift();
    if(!n)return Promise.resolve();
    return tcChargerFilmsDuCinephile(n).then(function(){ _tcRavFilmsLus[n]=true; },function(){ _tcRavFilmsEchec=true; }).then(suivant);
  }
  Promise.all([suivant(),suivant(),suivant(),suivant()]).then(function(){
    _tcRavFilmsLecture=false;_tcRavFilms=null;
    if(RAV.film&&document.getElementById('page-index').classList.contains('visible'))tcRavRendre();
  });
}
// Le film d'un cinéaste qui répond à la saisie, ou null. En dessous de trois
// caractères, seul un titre identique convient (« M », « If… ») ; au-delà, le
// texte cherché doit commencer un mot du titre.
function tcRavFilmTrouve(c,cle){
  var titres=tcRavIndexFilms().get(c.nom);
  if(!titres||!cle)return null;
  if(titres.has(cle))return titres.get(cle);
  if(cle.length<3)return null;
  var trouve=null;
  titres.forEach(function(f,k){ if(!trouve&&(' '+k).indexOf(' '+cle)!==-1)trouve=f; });
  return trouve;
}

// ── Les critères ────────────────────────────────────────────────
// Les valeurs qu'un cinéaste porte pour chaque critère à choix multiple.
function tcRavValeurs(champ,c){
  if(champ==='pays')return [c.pays,c.pays2,c.pays3].filter(Boolean);
  if(champ==='cour'){
    var ids=tcCourantIds(c);
    // Une fiche dont le seul rattachement est masqué (contenu sensible) n'est
    // pas « sans courant » : elle ne sort alors sous aucune valeur.
    if(!ids.length)return (c.courants||[]).some(Boolean)?[]:['sans'];
    var vals=ids.map(String);
    ids.forEach(function(id){
      var v='type:'+tcCourantTypeCle(id);
      if(vals.indexOf(v)===-1)vals.push(v);
    });
    return vals;
  }
  if(champ==='fav')return CONTRIB_DATA.filter(function(x){ return x.json_name&&tcRavFavorisDe(x.json_name).has(c.nom); })
    .map(function(x){ return x.json_name; });
  return c.tops_contributeurs||[];
}
function tcRavMultiOk(champ,c){
  var choix=RAV[champ];
  if(!choix.length)return true;
  if(champ==='fav'){
    var f=function(n){ return tcRavFavorisDe(n).has(c.nom); };
    return RAV.favTous?choix.every(f):choix.some(f);
  }
  var vals=tcRavValeurs(champ,c),a=function(v){ return vals.indexOf(v)!==-1; };
  if(champ==='sauf')return !choix.some(a);
  return RAV[champ+'Tous']?choix.every(a):choix.some(a);
}
// La sélection. « sauf » : le critère à ignorer, pour compter ce que chacune
// de ses valeurs donnerait. La lettre n'est pas appliquée ici.
function tcRavFiltrer(sauf){
  if(!DATA)return [];
  var q=normStr(document.getElementById('search-input').value.trim());
  var film=tcRavCleTitre(RAV.film);
  var couverts=activeFilter==='non-couvert'?getCoveredCineastes():null;
  var dates=RAV.etat||['nMin','nMax','dMin','dMax','aMin','aMax'].some(function(k){ return RAV[k]!==null; });
  return DATA.cineastes.filter(function(c){
    var tops=c.tops_contributeurs||[];
    if(q&&normStr(c.nom).indexOf(q)===-1)return false;
    if(activeFilter==='sans-tops'&&tops.length)return false;
    if(couverts&&couverts.has(c.nom))return false;
    if(RAV.forme&&(RAV.forme==='duo')!==!!c.duo)return false;
    if(!tcRavEntre(tops.length,RAV.tMin,RAV.tMax))return false;
    if(RAV.miens&&currentUserJsonName&&(RAV.miens==='oui')!==(tops.indexOf(currentUserJsonName)!==-1))return false;
    if(dates&&!tcRavPersonnes(c).some(function(p){
      return (!RAV.etat||(RAV.etat==='vivant'?p.vivant:p.mort))
        &&tcRavEntre(p.n,RAV.nMin,RAV.nMax)&&tcRavEntre(p.d,RAV.dMin,RAV.dMax)&&tcRavEntre(p.age,RAV.aMin,RAV.aMax);
    }))return false;
    for(var i=0;i<RAV_MULTIS.length;i++)if(RAV_MULTIS[i]!==sauf&&!tcRavMultiOk(RAV_MULTIS[i],c))return false;
    return !film||!!tcRavFilmTrouve(c,film);
  });
}
function tcRavTrier(items){
  var sens=RAV.inverse?-1:1;
  if(RAV.tri==='nom'){
    var q=normStr(document.getElementById('search-input').value.trim());
    if(q&&!RAV.inverse)return tcTrierParRecherche(items,q);
    return items.sort(function(a,b){ return sens*tcComparerNoms(a.nom,b.nom); });
  }
  var cle=function(c){
    if(RAV.tri==='tops')return (c.tops_contributeurs||[]).length;
    var ans=tcRavPersonnes(c).map(function(p){ return RAV.tri==='naissance'?p.n:p.d; }).filter(function(v){ return v!==null; });
    return ans.length?ans[0]:null;
  };
  // Naissance : du plus ancien au plus récent. Décès et tops : l'inverse.
  if(RAV.tri!=='naissance')sens=-sens;
  return items.map(function(c){ return {c:c,v:cle(c)}; }).sort(function(a,b){
    if(a.v!==b.v){
      if(a.v===null)return 1;   // sans date : toujours à la fin
      if(b.v===null)return -1;
      return sens*(a.v-b.v);
    }
    return tcComparerNoms(a.c.nom,b.c.nom);
  }).map(function(x){ return x.c; });
}

// ── L'affichage de la sélection ─────────────────────────────────
function tcRavRendre(){
  if(!DATA)return;
  if(RAV.film)tcRavLireFilms();
  var items=tcRavFiltrer(),initiales={};
  items.forEach(function(c){ initiales[c.nom.charAt(0).toUpperCase()]=true; });
  if(RAV.lettre&&!initiales[RAV.lettre])RAV.lettre='';
  if(RAV.lettre)items=items.filter(function(c){ return c.nom.charAt(0).toUpperCase()===RAV.lettre; });
  document.querySelectorAll('#alpha-bar .alpha-col').forEach(function(col){
    var l=col.querySelector('.alpha-char').textContent;
    col.classList.toggle('active',l===RAV.lettre);
    col.classList.toggle('rav-sans',!initiales[l]);
  });
  renderList(tcRavTrier(items));
  tcRavMajInterface(items.length);
  tcRavMemoriser();
}
// Un critère vient de changer. Le dernier retiré, on revient à la lettre où
// l'on était, ou à la recherche en cours.
function tcRavAppliquer(){
  if(tcRavActif()){ tcRavRendre(); return; }
  RAV.lettre='';
  document.querySelectorAll('#alpha-bar .rav-sans').forEach(function(col){ col.classList.remove('rav-sans'); });
  if(DATA)filterList();
  tcRavMajInterface();
  tcRavMemoriser();
}
function tcRavChoisirLettre(l){
  if(!tcRavActif()){ selectLetter(l); return; }
  RAV.lettre=RAV.lettre===l?'':l;
  tcRavRendre();
}
function tcRavEffacer(){
  var garder={ouvert:RAV.ouvert,vue:RAV.vue};
  RAV=JSON.parse(JSON.stringify(RAV_VIDE));
  RAV.ouvert=garder.ouvert;RAV.vue=garder.vue;
  activeFilter=null;updateFilterBtns();
  document.getElementById('search-input').value='';
  tcRavAppliquer();
}

// ── Les libellés ────────────────────────────────────────────────
var _tcRavPaysEn=null;
function tcRavPaysLabel(code){
  if(tcLocale()==='fr-FR')return tcCountryLabel(code);
  var anciens={cs:'Czechoslovakia',dd:'East Germany',dr:'Third Reich',su:'USSR',yu:'Yugoslavia'};
  if(anciens[code])return anciens[code];
  try{
    if(!_tcRavPaysEn)_tcRavPaysEn=new Intl.DisplayNames(['en'],{type:'region'});
    return _tcRavPaysEn.of(code.toUpperCase());
  }catch(e){ return tcCountryLabel(code); }
}
function tcRavPersonne(nom){
  var p=nom.trim().split(' ');
  return p.length===1?p[0]:p.slice(0,-1).map(toTitleCase).join(' ')+' '+p[p.length-1];
}
function tcRavLabel(champ,v){
  if(champ==='pays')return tcRavPaysLabel(v);
  if(champ==='cour'){
    if(v==='sans')return t('rav_sans_courant');
    if(v.indexOf('type:')===0)return t('rav_type',tcCourantTypeLabel(v.slice(5)));
    return tcCourantLabel(v)||'?';
  }
  return tcRavPersonne(v);
}
function tcRavIntervalle(min,max){
  if(min!==null&&max!==null)return min===max?String(min):Math.min(min,max)+'–'+Math.max(min,max);
  return min!==null?t('rav_des',min):t('rav_jusqua',max);
}
// Les critères en cours, en étiquettes : { texte, retirer }.
function tcRavEtiquettes(){
  var l=[];
  RAV_MULTIS.forEach(function(champ){
    RAV[champ].forEach(function(v){
      var nom=tcRavLabel(champ,v);
      if(champ==='par')nom=t('rav_e_par',nom);
      else if(champ==='sauf')nom=t('rav_e_sauf',nom);
      else if(champ==='fav')nom=t('rav_e_fav',nom);
      l.push({texte:nom,
        retirer:function(){ tcRavBasculer(champ,v); }});
    });
  });
  [['n','rav_naissance'],['d','rav_deces'],['a','rav_age'],['t','rav_nb_tops']].forEach(function(p){
    var min=RAV[p[0]+'Min'],max=RAV[p[0]+'Max'];
    if(min!==null||max!==null)l.push({texte:t('rav_deux_points',[t(p[1]),tcRavIntervalle(min,max)]),
      retirer:function(){ RAV[p[0]+'Min']=RAV[p[0]+'Max']=null;tcRavAppliquer(); }});
  });
  [['etat','vivant','rav_vivant'],['etat','disparu','rav_disparu'],['forme','seul','rav_seul'],['forme','duo','rav_duo'],
   ['miens','oui','rav_miens_oui'],['miens','non','rav_miens_non']].forEach(function(p){
    if(RAV[p[0]]===p[1]&&(p[0]!=='miens'||currentUserJsonName))l.push({texte:t(p[2]),
      retirer:function(){ RAV[p[0]]='';tcRavAppliquer(); }});
  });
  if(RAV.film)l.push({texte:t('rav_e_film',RAV.film),retirer:function(){ RAV.film='';tcRavAppliquer(); }});
  return l;
}
function tcRavBoutonEtiquette(e){
  var b=document.createElement('button');
  b.type='button';b.className='rav-etiquette';
  b.setAttribute('aria-label',t('rav_retirer',e.texte));
  b.appendChild(document.createTextNode(e.texte));
  b.addEventListener('click',e.retirer);
  return b;
}
// Une rangée d'étiquettes redessinée perd le bouton qu'on vient d'actionner :
// le clavier passe alors à celui qui a pris sa place.
function tcRavRemplirEtiquettes(boite,liste,repli){
  var rang=Array.prototype.indexOf.call(boite.children,document.activeElement);
  boite.innerHTML='';
  liste.forEach(function(e){ boite.appendChild(tcRavBoutonEtiquette(e)); });
  if(rang===-1)return;
  var suivant=boite.children[Math.min(rang,boite.children.length-1)]||repli;
  if(suivant)suivant.focus({preventScroll:true});
}

// Remet le panneau, les étiquettes et les outils d'accord avec RAV.
// « nb » : le nombre de cinéastes retenus, quand une sélection est affichée.
function tcRavMajInterface(nb){
  var panneau=document.getElementById('rav-panneau'),bascule=document.getElementById('rav-bascule');
  if(!panneau||!bascule)return;
  var n=tcRavNbCriteres(),actif=tcRavActif(),en=document.activeElement;
  panneau.hidden=!RAV.ouvert;
  bascule.setAttribute('aria-expanded',String(RAV.ouvert));
  bascule.classList.toggle('active',RAV.ouvert||n>0);
  document.getElementById('rav-bascule-nb').textContent=n?' ('+n+')':'';

  RAV_BORNES.forEach(function(k){
    var el=document.getElementById('rav-'+k);
    if(el!==en)el.value=RAV[k]===null?'':RAV[k];
  });
  var film=document.getElementById('rav-film');
  if(film!==en)film.value=RAV.film;
  document.getElementById('rav-film-etat').textContent=
    !RAV.film?'':(_tcRavFilmsLecture?t('rav_film_lecture'):(_tcRavFilmsEchec?t('rav_film_echec'):''));
  panneau.querySelectorAll('[data-rav-choix]').forEach(function(b){
    b.setAttribute('aria-pressed',String(RAV[b.getAttribute('data-rav-choix')]===b.getAttribute('data-valeur')));
  });
  document.getElementById('rav-champ-miens').hidden=!currentUserJsonName;
  RAV_MULTIS.forEach(function(champ){
    var boite=panneau.querySelector('[data-rav-multi="'+champ+'"]');
    tcRavRemplirEtiquettes(boite.querySelector('.rav-jetons'),RAV[champ].map(function(v){
      return {texte:tcRavLabel(champ,v),retirer:function(){ tcRavBasculer(champ,v); }};
    }),boite.querySelector('input'));
    var mode=boite.querySelector('.rav-mode');
    if(mode){
      mode.hidden=RAV[champ].length<2;
      mode.querySelectorAll('button').forEach(function(b){
        b.setAttribute('aria-pressed',String(RAV[champ+'Tous']===(b.getAttribute('data-tous')==='1')));
      });
    }
  });

  // Panneau replié : les critères restent lisibles, et retirables, au-dessus de la liste.
  var resume=document.getElementById('rav-resume');
  resume.hidden=RAV.ouvert||!n;
  tcRavRemplirEtiquettes(document.getElementById('rav-resume-liste'),resume.hidden?[]:tcRavEtiquettes(),bascule);
  document.getElementById('rav-effacer').hidden=!actif;
  var voir=document.getElementById('rav-voir');
  voir.hidden=!actif||!nb;
  if(nb)voir.textContent=t('rav_voir',nb);

  var outils=document.getElementById('rav-outils');
  outils.hidden=!tcRavOutilsVisibles();
  outils.querySelectorAll('[data-rav-tri]').forEach(function(b){
    var choisi=b.getAttribute('data-rav-tri')===RAV.tri;
    b.setAttribute('aria-pressed',String(choisi));
    b.classList.toggle('rav-inverse',choisi&&RAV.inverse);
  });
  outils.querySelectorAll('[data-rav-vue]').forEach(function(b){
    b.setAttribute('aria-pressed',String(b.getAttribute('data-rav-vue')===RAV.vue));
  });
}

// ── Les champs à choix multiple ─────────────────────────────────
function tcRavBasculer(champ,v){
  var i=RAV[champ].indexOf(v);
  if(i===-1)RAV[champ].push(v);else RAV[champ].splice(i,1);
  tcRavAppliquer();
}
// Les valeurs proposées, chacune avec le nombre de cinéastes qu'elle donnerait
// compte tenu des AUTRES critères. Une valeur qui ne mènerait à rien n'est pas
// proposée.
function tcRavOptions(champ){
  var base=tcRavFiltrer(champ),nb={};
  if(RAV[champ+'Tous'])base=base.filter(function(c){ return tcRavMultiOk(champ,c); });
  if(champ==='sauf'||champ==='par'||champ==='fav'){
    CONTRIB_DATA.forEach(function(x){ if(x.json_name)nb[x.json_name]=0; });
  }
  if(champ==='fav')Object.keys(nb).forEach(function(n){
    var favs=tcRavFavorisDe(n);
    nb[n]=base.filter(function(c){ return favs.has(c.nom); }).length;
  });
  else base.forEach(function(c){ tcRavValeurs(champ,c).forEach(function(v){ nb[v]=(nb[v]||0)+1; }); });
  if(champ==='sauf')Object.keys(nb).forEach(function(n){ nb[n]=base.length-nb[n]; });
  var opts=Object.keys(nb).filter(function(v){ return nb[v]>0||RAV[champ].indexOf(v)!==-1; }).map(function(v){
    return {v:v,nb:nb[v],label:tcRavLabel(champ,v)};
  });
  opts.sort(function(a,b){ return a.label.localeCompare(b.label,tcLocale()); });
  if(champ!=='cour')return opts;
  // Le catalogue se range par type : l'intitulé du type, lui-même cochable,
  // puis ses entrées.
  var sortie=[];
  tcCourantTypesListe().forEach(function(type){
    var tete=opts.find(function(o){ return o.v==='type:'+type.cle; });
    if(!tete)return;
    tete.groupe=true;
    sortie.push(tete);
    opts.forEach(function(o){ if(/^\d+$/.test(o.v)&&tcCourantTypeCle(Number(o.v))===type.cle)sortie.push(o); });
  });
  return opts.filter(function(o){ return o.v==='sans'; }).concat(sortie);
}
function tcRavBrancherMulti(boite){
  var champ=boite.getAttribute('data-rav-multi');
  var saisie=boite.querySelector('input'),liste=boite.querySelector('.rav-options');
  var actif=-1,ouverte=false;
  function lignes(){ return liste.querySelectorAll('.rav-option'); }
  function marquer(i){
    var l=lignes();
    actif=l.length?Math.max(0,Math.min(i,l.length-1)):-1;
    l.forEach(function(el,k){ el.classList.toggle('selected',k===actif); });
    if(actif===-1){ saisie.removeAttribute('aria-activedescendant');return; }
    saisie.setAttribute('aria-activedescendant',l[actif].id);
    l[actif].scrollIntoView({block:'nearest'});
  }
  function fermer(){
    ouverte=false;actif=-1;
    liste.classList.remove('visible');liste.innerHTML='';
    saisie.setAttribute('aria-expanded','false');saisie.removeAttribute('aria-activedescendant');
  }
  function ouvrir(){
    if(!DATA)return;
    var q=normStr(saisie.value.trim()),haut=liste.scrollTop;
    var opts=tcRavOptions(champ).filter(function(o){ return !q||normStr(o.label).indexOf(q)!==-1; });
    liste.innerHTML='';
    opts.forEach(function(o,i){
      var el=document.createElement('div'),coche=RAV[champ].indexOf(o.v)!==-1;
      el.className='rav-option'+(o.groupe?' rav-option-type':'');
      el.id=liste.id+'-'+i;
      el.setAttribute('role','option');el.setAttribute('aria-selected',String(coche));
      el.innerHTML='<span class="rav-case"></span>'+(champ==='pays'?tcFlagHtml(o.v,'rav-drapeau'):'')
        +'<span class="rav-option-nom">'+escapeHtml(o.label)+'</span><span class="rav-option-nb">'+o.nb+'</span>';
      // « mousedown » empêché : le champ garde le clavier, la liste reste ouverte.
      el.addEventListener('mousedown',function(e){ e.preventDefault(); });
      el.addEventListener('click',function(){ choisir(o.v,i); });
      liste.appendChild(el);
    });
    if(!opts.length)liste.innerHTML='<div class="rav-option-vide">'+escapeHtml(t('aucun_resultat'))+'</div>';
    ouverte=true;
    liste.classList.add('visible');liste.scrollTop=haut;
    saisie.setAttribute('aria-expanded','true');
  }
  function choisir(v,i){
    var cherchait=!!saisie.value;
    saisie.value='';
    tcRavBasculer(champ,v);
    ouvrir();
    // La liste vient de changer : on retrouve la valeur choisie où qu'elle soit.
    if(cherchait)i=tcRavOptions(champ).findIndex(function(o){ return o.v===v; });
    marquer(i);
  }
  saisie.addEventListener('focus',ouvrir);
  saisie.addEventListener('click',function(){ if(!ouverte)ouvrir(); });
  saisie.addEventListener('input',function(){ ouvrir();marquer(saisie.value?0:-1); });
  saisie.addEventListener('blur',function(){ saisie.value='';fermer(); });
  saisie.addEventListener('keydown',function(e){
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      if(!ouverte)ouvrir();
      marquer(actif+(e.key==='ArrowDown'?1:-1));
    }else if(e.key==='Enter'){
      e.preventDefault();
      if(ouverte&&actif!==-1)lignes()[actif].click();
    }else if(e.key==='Escape'&&ouverte){
      e.stopPropagation();fermer();
    }
  });
  boite.querySelectorAll('.rav-mode button').forEach(function(b){
    b.addEventListener('click',function(){ RAV[champ+'Tous']=b.getAttribute('data-tous')==='1';tcRavAppliquer(); });
  });
}

// ── Le portrait d'une sélection affichée en mur ─────────────────
function tcRavVignette(c){
  var b=document.createElement('button');
  b.type='button';b.className='mt-vignette';
  var nb=(c.tops_contributeurs||[]).length,film=RAV.film?tcRavFilmTrouve(c,tcRavCleTitre(RAV.film)):null;
  b.innerHTML='<span class="mt-portrait" data-initiale="'+escapeHtml(c.nom.charAt(0).toUpperCase())+'">'
      +buildPhotoHtml(c.photo_tmdb,'mt-photo',185,c.nom)+'</span>'
    +'<span class="mt-vignette-nom">'+formatNom(c.nom)+'</span>'
    +'<span class="mt-vignette-meta"><span>'+escapeHtml(formatDates(c))+'</span><span>'+escapeHtml(t('rav_n_tops',nb))+'</span>'
      +(film?'<i>'+escapeHtml(film.titre)+'</i>':'')+'</span>';
  wirePortraitFallbacks(b);
  // Une photo TMDB qui ne répond pas laisse voir l'initiale.
  b.querySelectorAll('img.mt-photo:not(.photo-portrait-fallback)').forEach(function(img){
    img.addEventListener('error',function(){
      var vide=document.createElement('span');
      vide.className='mt-photo mt-photo-empty';
      img.replaceWith(vide);
    });
  });
  b.addEventListener('click',function(){ openFiche(c); });
  return b;
}

function tcRavBrancher(){
  var panneau=document.getElementById('rav-panneau');
  if(!panneau)return;
  function basculer(ouvert){ RAV.ouvert=ouvert;tcRavAppliquer(); }
  document.getElementById('rav-bascule').addEventListener('click',function(){ basculer(!RAV.ouvert); });
  document.getElementById('rav-voir').addEventListener('click',function(){
    basculer(false);
    document.getElementById('rav-bascule').focus({preventScroll:true});
    document.getElementById('rav-resume').scrollIntoView({block:'start'});
  });
  document.querySelectorAll('[data-rav-effacer]').forEach(function(b){ b.addEventListener('click',tcRavEffacer); });
  RAV_MULTIS.forEach(function(champ){ tcRavBrancherMulti(panneau.querySelector('[data-rav-multi="'+champ+'"]')); });
  panneau.querySelectorAll('[data-rav-choix]').forEach(function(b){
    b.addEventListener('click',function(){ RAV[b.getAttribute('data-rav-choix')]=b.getAttribute('data-valeur');tcRavAppliquer(); });
  });
  RAV_BORNES.forEach(function(k){
    var el=document.getElementById('rav-'+k),annee=k.charAt(0)==='n'||k.charAt(0)==='d',minuteur;
    function lire(){
      clearTimeout(minuteur);
      var s=el.value.trim(),v=/^\d+$/.test(s)?Number(s):null;
      // Une année à moitié tapée (« 19 ») ne filtre pas encore.
      if(annee&&s.length<4)v=null;
      if(v!==RAV[k]){ RAV[k]=v;tcRavAppliquer(); }
    }
    el.addEventListener('input',function(){
      var net=el.value.replace(/\D/g,'');
      if(net!==el.value)el.value=net;
      clearTimeout(minuteur);minuteur=setTimeout(lire,250);
    });
    el.addEventListener('change',lire);
  });
  var film=document.getElementById('rav-film'),attente;
  function lireFilm(){
    clearTimeout(attente);
    // Une ponctuation seule n'est pas un titre : elle ne trouverait rien.
    var v=tcRavCleTitre(film.value)?film.value.trim():'';
    if(v!==RAV.film){ RAV.film=v;_tcRavFilmsEchec=false;tcRavAppliquer(); }
  }
  film.addEventListener('input',function(){ clearTimeout(attente);attente=setTimeout(lireFilm,450); });
  film.addEventListener('change',lireFilm);
  document.querySelectorAll('[data-rav-tri]').forEach(function(b){
    b.addEventListener('click',function(){
      var tri=b.getAttribute('data-rav-tri');
      RAV.inverse=RAV.tri===tri?!RAV.inverse:false;
      RAV.tri=tri;
      tcRavAppliquer();
    });
  });
  document.querySelectorAll('[data-rav-vue]').forEach(function(b){
    b.addEventListener('click',function(){ RAV.vue=b.getAttribute('data-rav-vue');tcRavAppliquer(); });
  });
  tcRavMajInterface();
}

function themePhotoPath(nom){
  if(!nom) return null;
  return 'themes/theme-' + nom + '.jpg';
}
var THEMATIC_DATA = []; // tops thematiques approuves
var _thematiquesRenderToken = 0; // garde anti-réentrance pour renderThematiques (navigation/recherche rapide)
var _tcPortraitToken = 0; // meme garde, pour le portrait statistique du profil

var DATA=null,currentLetter='A';
var _dataReadyResolve;
var DATA_READY=new Promise(function(res){_dataReadyResolve=res;}); // résolue une fois DATA.cineastes chargé (la pagination Supabase peut prendre plus d'un aller-retour)
var PHOTOS_TMDB={}; // nom cinéaste → profile_path TMDB (ou [path1,path2] pour les duos)
// localPortraitPath() est désormais mutualisée dans utils.js (tcLocalPortraitPath).
// Fallback portrait local quand TMDB n'a pas de photo. L'image pointe vers /portraits ;
// si le fichier n'existe pas non plus, wirePortraitFallbacks() la remplace par le div vide.
// Une moitie de portrait : la cascade de candidats locaux, ou une case vide.
function tcPortraitLocalHtml(candidates,cls){
  var emptyDiv='<div class="'+cls+' '+cls+'-empty"></div>';
  if(!candidates||!candidates.length) return emptyDiv;
  return '<img class="'+cls+' photo-portrait-fallback" src="'+escapeHtml(candidates[0])+'" alt="" loading="lazy"'
    +' data-candidates="'+escapeHtml(candidates.slice(1).join('|'))+'"'
    +' data-empty-class="'+escapeHtml(cls+' '+cls+'-empty')+'">';
}
function portraitFallbackHtml(nom,cls){
  var duoCandidates=tcLocalPortraitDuoCandidates(nom);
  if(duoCandidates) return '<div class="'+cls+'-duo">'
    +tcPortraitLocalHtml(duoCandidates[0],cls)+tcPortraitLocalHtml(duoCandidates[1],cls)+'</div>';
  return tcPortraitLocalHtml(tcLocalPortraitCandidates(nom),cls);
}
// Attache la cascade de candidats (puis le remplacement par le div vide si aucun
// n'existe) sur les portraits locaux. (Les handlers inline sont interdits par la
// CSP, on câble donc après insertion.)
function wirePortraitFallbacks(root){
  if(!root) return;
  var imgs=root.querySelectorAll('img.photo-portrait-fallback');
  for(var i=0;i<imgs.length;i++){
    (function(img){
      img.addEventListener('error',function(){
        var remaining=(img.getAttribute('data-candidates')||'').split('|').filter(Boolean);
        if(remaining.length){
          img.setAttribute('data-candidates',remaining.slice(1).join('|'));
          img.src=remaining[0];
          return;
        }
        var d=document.createElement('div');
        d.className=img.getAttribute('data-empty-class')||'';
        img.replaceWith(d);
      });
    })(imgs[i]);
  }
}
function buildPhotoHtml(photoVal,cls,size,nom){
  var imgTmdb=function(chemin){
    return '<img class="'+cls+'" src="https://image.tmdb.org/t/p/w'+size+escapeHtml(chemin)+'" alt="" loading="lazy">';
  };
  // Un duo se traite MOITIE PAR MOITIE, sans se demander combien de photos
  // TMDB sont disponibles. Chaque membre a sa propre cascade : sa photo TMDB
  // si elle existe, sinon son portrait dans le depot, sinon une case vide.
  //
  // L'ancienne version court-circuitait des qu'une seule photo TMDB etait
  // connue : elle affichait cette photo SEULE, et le second membre n'etait
  // jamais cherche dans /portraits. C'est ce qui faisait disparaitre Naumov
  // derriere la photo TMDB d'Alov.
  var duoCandidates=tcLocalPortraitDuoCandidates(nom);
  if(duoCandidates){
    // « ALOV & NAUMOV » est stocke avec une simple chaine au lieu d'un couple :
    // on la rattache au premier membre, faute de pouvoir deviner mieux.
    var paths=Array.isArray(photoVal)?photoVal:[photoVal,null];
    var moitie=function(i){
      return paths[i]?imgTmdb(paths[i]):tcPortraitLocalHtml(duoCandidates[i],cls);
    };
    return '<div class="'+cls+'-duo">'+moitie(0)+moitie(1)+'</div>';
  }
  if(Array.isArray(photoVal)) photoVal=photoVal[0]||photoVal[1]||null;
  if(photoVal) return imgTmdb(photoVal);
  return portraitFallbackHtml(nom,cls);
}
var MUZARD_DATA=null; // index par nom de cinéaste
var CNUDDE_DATA=null;  // index Karine Cnudde
var MUZARD_TOPS=null; // liste brute des tops importés Muzard
var CNUDDE_TOPS=null; // liste brute des tops importés Cnudde
var _impPanelItems=[];
var _impPanelSortMode='alpha';
var _impPanelOwnerName=null;
var _impPanelLetter=null;

var TC_SB=tcCreateClient({auth:{flowType:'implicit',detectSessionInUrl:false}});

// ── PRÉSENCE EN LIGNE ───────────────────────────────────────────
var TC_ONLINE_IDS=new Set();
// contributor_id -> timestamp (ms) de la dernière fois où on l'a vu en ligne
// pendant CETTE visite (complète contributors.last_seen_at, chargé au départ).
var TC_LAST_SEEN_LOCAL={};
var tcPresenceChannel=null;
function tcInitPresence(){
  if(tcPresenceChannel)return;
  tcPresenceChannel=TC_SB.channel('tc-online-presence');
  tcPresenceChannel.on('presence',{event:'sync'},function(){
    var state=tcPresenceChannel.presenceState();
    var ids=new Set();
    Object.keys(state).forEach(function(k){
      state[k].forEach(function(p){if(p.contributor_id)ids.add(String(p.contributor_id));});
    });
    // Mémorise l'instant de la dernière observation en ligne : un cinéphile
    // qui ferme son onglet reste ainsi affiché comme « vu récemment » sans
    // attendre le prochain rechargement de contributors.last_seen_at.
    var nowTs=Date.now();
    ids.forEach(function(id){TC_LAST_SEEN_LOCAL[id]=nowTs;});
    TC_ONLINE_IDS=ids;
    tcRefreshOnlineBadges();
  });
  tcPresenceChannel.subscribe(function(status){
    if(status==='SUBSCRIBED'&&currentUserContribId)tcPresenceTrackSelf();
  });
}
// ── REFUS DE L'AFFICHAGE DE LA PRESENCE (RGPD) ───────────────
// Montrer qui est en ligne publie une donnee personnelle. Pour un index
// public ou chacun s'inscrit en sachant que son nom et ses tops seront
// visibles, cet affichage releve de l'interet legitime : il reste donc actif
// par defaut, et chacun peut le refuser d'une case a cocher dans son profil
// (action A-125, version allegee).
//
// La colonne vaut `true` par defaut. Seul un `false` explicite masque la
// personne — partout : « En ligne », « Vus recemment » et pastille verte.
//
// Cette lecture est VOLONTAIREMENT isolee des autres requetes. Si la commande
// SQL n'a pas encore ete executee, la colonne n'existe pas et PostgREST
// refuse la requete : seule CELLE-CI echoue, et le site continue exactement
// comme avant. Rien ne depend de l'ordre dans lequel vous faites les choses.
var TC_CONSENTEMENT_ACTIF = false;   // la colonne existe-t-elle dans la base ?
var TC_CONSENT_PRESENCE = {};        // identifiant du cinephile -> true / false

function tcChargerConsentements(){
  if(typeof TC_SB === 'undefined' || !TC_SB) return;
  TC_SB.from('contributors').select('id,presence_publique').then(function(res){
    if(res && res.error){
      // On affiche le message exact de la base : « colonne absente » et « droit
      // de lecture manquant » ne se corrigent pas de la meme facon, et ce
      // message est la seule facon de les distinguer.
      console.warn('[consentement] reglage inactif, la presence s\'affiche comme '
        + 'avant. Reponse de la base : ' + (res.error.message || res.error));
      return;
    }
    ((res && res.data) || []).forEach(function(r){
      TC_CONSENT_PRESENCE[String(r.id)] = r.presence_publique;
    });
    TC_CONSENTEMENT_ACTIF = true;
    // Quelqu'un qui a refuse ne doit pas rester annonce : on se retire.
    if(currentUserContribId && !tcPresenceAutorisee(currentUserContribId)) tcPresenceUntrackSelf();
    tcRefreshOnlineBadges();
  }).catch(function(){ /* panne reseau : on garde le comportement actuel */ });
}

// Seul un refus explicite masque quelqu'un. Avant l'execution du SQL, la
// colonne n'existe pas et le site se comporte exactement de meme.
function tcPresenceAutorisee(id){
  if(!TC_CONSENTEMENT_ACTIF) return true;
  return TC_CONSENT_PRESENCE[String(id)] !== false;
}

function tcPresenceTrackSelf(){
  if(!tcPresenceChannel||!currentUserContribId)return;
  // Refus explicite : on ne s'annonce pas du tout (A-129).
  if(!tcPresenceAutorisee(currentUserContribId))return;
  tcPresenceChannel.track({contributor_id:currentUserContribId});
}
function tcPresenceUntrackSelf(){
  if(tcPresenceChannel)tcPresenceChannel.untrack();
}
function tcRefreshOnlineBadges(){
  document.querySelectorAll('.contrib-bubble').forEach(function(div){
    var nm=div.getAttribute('data-name');
    var c=CONTRIB_DATA.find(function(x){return x.display_name===nm;});
    var dot=div.querySelector('.online-dot');
    if(dot)dot.style.display=(c&&TC_ONLINE_IDS.has(String(c.id))&&tcPresenceAutorisee(c.id))?'':'none';
  });
  var profilDot=document.getElementById('profil-online-dot');
  if(profilDot)profilDot.style.display=(_currentContribData&&_currentContribData.id&&TC_ONLINE_IDS.has(String(_currentContribData.id))&&tcPresenceAutorisee(_currentContribData.id))?'':'none';
  tcRenderIndexPresence();
}
tcInitPresence();
tcChargerConsentements();

// ── LES DEUX REGLAGES PUBLICS DE « MON PROFIL > CONFIDENTIALITE » ──
//
// Ils decident de ce que LES AUTRES voient, et doivent donc se lire sans etre
// connecte : ils vivent dans `contributors`, en lecture publique, comme
// presence_publique — et non dans `contributor_preferences`, qui ne laisse
// chacun lire que sa propre ligne.
//
//   export_autorise      decoche par defaut : personne ne telecharge les tops
//                        de quelqu'un d'autre tant qu'il ne l'a pas permis ;
//   nouveautes_en_gras   cochee par defaut : les lignes ajoutees au dernier
//                        envoi paraissent en gras jusqu'a la retouche suivante.
//
// Lecture VOLONTAIREMENT isolee, comme celle du consentement de presence : tant
// que le fichier SQL n'est pas passe, les colonnes n'existent pas, PostgREST
// refuse CETTE requete seule, et le site se comporte exactement comme avant —
// aucun bouton de telechargement chez les autres, aucune ligne en gras.
var TC_EXPORT_AUTORISE={};   // json_name -> true / false
function tcChargerReglagesPublics(){
  if(typeof TC_SB === 'undefined' || !TC_SB) return;
  TC_SB.from('contributors').select('json_name,display_name,export_autorise,nouveautes_en_gras').then(function(res){
    if(res && res.error){
      console.warn('[confidentialite] reglages publics inactifs. Reponse de la base : '
        + (res.error.message || res.error));
      return;
    }
    ((res && res.data) || []).forEach(function(r){
      var nom=r.json_name||(r.display_name?r.display_name.toUpperCase():null);
      if(!nom)return;
      TC_EXPORT_AUTORISE[nom]=r.export_autorise===true;
      // Seul un refus EXPLICITE retire le gras : une colonne encore vide sur
      // une fiche ancienne vaut « oui », comme le defaut de la colonne.
      if(r.nouveautes_en_gras===false)TC_SANS_GRAS[nom]=true;
      else delete TC_SANS_GRAS[nom];
    });
    // Le profil a pu s'afficher avant cette reponse : ses boutons de
    // telechargement se reposent, et lui seul — rien d'autre n'est refait.
    if(typeof tcRafraichirBoutonsExport==='function')tcRafraichirBoutonsExport();
  }).catch(function(){ /* panne reseau : on garde le comportement actuel */ });
}
tcChargerReglagesPublics();

// ── DERNIÈRE CONNEXION (« vus récemment ») ──────────────────────
// La présence Realtime ci-dessus est volatile : elle disparaît dès que
// l'onglet est fermé. On la complète par contributors.last_seen_at, écrit
// périodiquement par le cinéphile connecté (« heartbeat »), pour pouvoir
// afficher sur la page Index qui s'est connecté au cours des 24 dernières
// heures. Nécessite la colonne :
//   alter table public.contributors add column last_seen_at timestamptz;
// Les policies RLS existantes suffisent (lecture publique, écriture par soi).
var TC_RECENT_WINDOW_MS=24*60*60*1000; // fenêtre « vu récemment » : 24 h
var TC_LAST_SEEN_INTERVAL_MS=5*60*1000; // écriture du heartbeat : 5 min
var TC_PRESENCE_TICK_MS=60*1000; // rafraîchit les « il y a X min » affichés
var TC_LAST_SEEN_RELOAD_MS=10*60*1000; // relecture des last_seen_at : 10 min
var tcLastSeenTimer=null;
var tcLastSeenReloadAt=0;

// Écrit l'horodatage courant pour le cinéphile connecté. Sans session
// authentifiée, la RLS ne met à jour aucune ligne : échec silencieux voulu.
function tcTouchLastSeen(){
  // On s'appuie sur la session d'authentification (auth_id), et non sur
  // currentUserContribId : celui-ci dépend de localStorage ET du chargement
  // de CONTRIB_DATA, et vaut encore null au premier rendu d'une page froide.
  // auth_id est aussi exactement ce que teste la policy RLS d'écriture.
  TC_SB.auth.getSession().then(function(r){
    var user=r&&r.data&&r.data.session&&r.data.session.user;
    if(!user)return; // visiteur non connecté : rien à écrire
    var iso=new Date().toISOString();
    TC_SB.from('contributors').update({last_seen_at:iso}).eq('auth_id',user.id).select('id')
      .then(function(res){
        // data vide = aucune ligne touchée (RLS, ou contributeur sans auth_id)
        if(!res||res.error||!res.data||!res.data.length)return;
        var id=res.data[0].id;
        TC_LAST_SEEN_LOCAL[String(id)]=Date.now();
        var me=CONTRIB_DATA.find(function(c){return String(c.id)===String(id);});
        if(me)me.last_seen_at=iso;
        tcRenderIndexPresence(); // reflète sa propre présence sans rechargement
      },function(){}); // erreur réseau : le prochain tick réessaiera
  },function(){});
}
function tcStartLastSeenHeartbeat(){
  tcTouchLastSeen();
  // Une visite de plus au journal des connexions (cf. utils.js). Ici et pas
  // dans le battement de cinq minutes : c'est une CONNEXION qu'on compte,
  // pas un temps de presence. La base se charge de ne pas compter deux fois
  // la meme.
  tcJournalConnexion(TC_SB);
  if(tcLastSeenTimer)return;
  tcLastSeenTimer=setInterval(function(){
    if(document.visibilityState==='hidden')return; // onglet en arrière-plan
    tcTouchLastSeen();
  },TC_LAST_SEEN_INTERVAL_MS);
}
function tcStopLastSeenHeartbeat(){
  if(tcLastSeenTimer){clearInterval(tcLastSeenTimer);tcLastSeenTimer=null;}
}

// Relit les last_seen_at (colonne seule, 2 champs) pour rester juste après
// une longue mise en veille de l'onglet.
function tcReloadLastSeen(){
  tcLastSeenReloadAt=Date.now();
  TC_SB.from('contributors').select('id,last_seen_at')
    .then(function(res){
      if(!res||res.error||!res.data)return;
      var byId={};
      res.data.forEach(function(r){byId[String(r.id)]=r.last_seen_at;});
      CONTRIB_DATA.forEach(function(c){
        if(c.id&&byId[String(c.id)]!==undefined)c.last_seen_at=byId[String(c.id)];
      });
      tcRenderIndexPresence();
    },function(){});
}

// Horodatage le plus récent connu pour un cinéphile : base de données ou
// observation faite pendant cette visite, selon ce qui est le plus frais.
function tcLastSeenMs(c){
  var db=c.last_seen_at?Date.parse(c.last_seen_at):NaN;
  var local=TC_LAST_SEEN_LOCAL[String(c.id)];
  if(isNaN(db))return local||0;
  return local&&local>db?local:db;
}

function tcFormatLastSeen(ms){
  var mins=Math.floor(ms/60000);
  if(mins<1)return t('presence_ago_now');
  if(mins<60)return t('presence_ago_min',mins);
  var hours=Math.floor(mins/60);
  if(hours<24)return t('presence_ago_hour',hours);
  return t('presence_ago_day',Math.floor(hours/24));
}

function tcPresencePersonHtml(c,agoLabel){
  var jsonName=c.json_name;
  var url=AVATAR_URLS[jsonName]||c.avatar_url;
  var avatarHtml=url
    ?'<img class="index-presence-avatar" src="'+escapeHtml(url)+'" alt="" loading="lazy">'
    :'<span class="index-presence-avatar index-presence-avatar-ph">'+escapeHtml(getInitiales(jsonName))+'</span>';
  return '<button type="button" class="index-presence-person'+(agoLabel?' is-recent':'')+'"'
    +' data-presence-name="'+escapeHtml(jsonName)+'">'
    +'<span class="index-presence-avatar-wrap">'+avatarHtml
      +(agoLabel?'':'<span class="online-dot"></span>')+'</span>'
    +'<span class="index-presence-person-text">'
      +'<span class="index-presence-name">'+formatContribNamePlain(jsonName)+'</span>'
      +(agoLabel?'<span class="index-presence-ago">'+escapeHtml(agoLabel)+'</span>':'')
    +'</span>'
  +'</button>';
}

// Bloc en haut de la page Index : qui est connecté en ce moment (présence
// Realtime) et qui s'est connecté au cours des 24 dernières heures.
function tcRenderIndexPresence(){
  var box=document.getElementById('index-presence');
  if(!box)return;
  var now=Date.now();
  var online=[],recent=[];
  CONTRIB_DATA.forEach(function(c){
    if(!c.id||!c.json_name)return;
    // Sans accord, la personne n'apparait ni en ligne ni vue recemment (A-130).
    if(!tcPresenceAutorisee(c.id))return;
    if(TC_ONLINE_IDS.has(String(c.id))){online.push(c);return;}
    var ts=tcLastSeenMs(c);
    if(ts&&now-ts<TC_RECENT_WINDOW_MS)recent.push({c:c,ts:ts});
  });
  if(!online.length&&!recent.length){box.style.display='none';box.innerHTML='';return;}
  online.sort(function(a,b){
    return formatContribNamePlain(a.json_name).localeCompare(formatContribNamePlain(b.json_name),'fr');
  });
  recent.sort(function(a,b){return b.ts-a.ts;}); // du plus récent au plus ancien
  var html='';
  if(online.length){
    html+='<div class="index-presence-group">'
      +'<span class="index-presence-label">'+escapeHtml(t('index_presence_online'))+'</span>'
      +'<span class="index-presence-people">'
      +online.map(function(c){return tcPresencePersonHtml(c,null);}).join('')
      +'</span></div>';
  }
  if(recent.length){
    html+='<div class="index-presence-group">'
      +'<span class="index-presence-label">'+escapeHtml(t('index_presence_recent'))+'</span>'
      +'<span class="index-presence-people">'
      +recent.map(function(r){return tcPresencePersonHtml(r.c,tcFormatLastSeen(now-r.ts));}).join('')
      +'</span></div>';
  }
  box.innerHTML=html;
  box.style.display='';
}

// Tick local : fait vieillir les « il y a X min » sans requête réseau, et
// relit les last_seen_at toutes les 10 min quand l'onglet est au premier plan.
setInterval(function(){
  if(document.visibilityState==='hidden')return;
  var page=document.getElementById('page-index');
  if(!page||!page.classList.contains('visible'))return;
  tcRenderIndexPresence();
  tcRenderJeuBandeau();
  if(CONTRIB_DATA.length&&Date.now()-tcLastSeenReloadAt>TC_LAST_SEEN_RELOAD_MS)tcReloadLastSeen();
},TC_PRESENCE_TICK_MS);

// ── BANDEAU « UNE PARTIE EST À VENIR » (JEU DU PHOTOGRAMME) ─────
// Une partie programmée mais pas encore commencée ne se voyait nulle part
// depuis l'Index : seule l'icône « clap de cinéma » de la barre de navigation
// menait au jeu, sans rien annoncer. On lit donc la prochaine partie publiée
// — une requête, quatre colonnes, au chargement de la page — et on l'annonce
// en haut de l'Index.
//
// Lecture VOLONTAIREMENT isolée du chargement des données, comme celle du
// lien Facebook d'une fiche : si la table du jeu est inaccessible, le bandeau
// reste simplement caché et l'Index est exactement celui d'avant.
var TC_JEU_A_VENIR=null;

// Le clap de la barre de navigation, repris à l'identique : le bandeau doit
// montrer le pictogramme sur lequel il demande de cliquer.
function tcClapIconSvg(){
  return '<svg class="jeu-bandeau-clap" width="22" height="22" viewBox="0 0 18 18" fill="currentColor" fill-rule="evenodd" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">'
    +'<path d="M1.3 4.6 16.3 2.3 16.7 6.4 1.7 8.7Z M5.6 4.0 3.5 7.6 5.9 7.25 8.0 3.65Z M11.3 3.1 9.2 6.7 11.6 6.35 13.7 2.75Z"/>'
    +'<path d="M1.7 9.4h15v6h-15z"/></svg>';
}

function tcRenderJeuBandeau(){
  var box=document.getElementById('index-jeu-bandeau');
  if(!box)return;
  if(!TC_JEU_A_VENIR){box.style.display='none';box.innerHTML='';return;}
  var p=TC_JEU_A_VENIR;
  // La partie a pu commencer depuis la lecture : le bandeau passe alors de
  // lui-même de « à venir » à « en cours » au tick suivant. On peut encore la
  // rejoindre, et c'est même le moment où l'annonce sert le plus.
  var enCours=Date.parse(p.debut_at)<=Date.now();
  box.href=enCours?'photogramme.html#partie/'+encodeURIComponent(p.code):'photogramme.html';
  var aria=enCours?'jeu_bandeau_aria_cours':'jeu_bandeau_aria';
  box.setAttribute('data-i18n-aria',aria);
  box.setAttribute('aria-label',t(aria));
  box.innerHTML='<span class="jeu-bandeau-icone">'+tcClapIconSvg()+'</span>'
    +'<span class="jeu-bandeau-texte">'
      +'<span class="jeu-bandeau-titre">'+escapeHtml(t(enCours?'jeu_bandeau_titre_cours':'jeu_bandeau_titre'))+'</span>'
      +'<span class="jeu-bandeau-detail">'+escapeHtml(enCours?t('jeu_bandeau_detail_cours',p.titre||''):t('jeu_bandeau_detail',[p.titre||'',tcDateHeure(p.debut_at)]))+'</span>'
      +'<span class="jeu-bandeau-appel">'+escapeHtml(t(enCours?'jeu_bandeau_appel_cours':'jeu_bandeau_appel'))+'</span>'
    +'</span>';
  box.style.display='';
}

// `annulee` peut valoir false ou null selon les parties : on écarte donc les
// parties annulées par « not.is.true » plutôt que par une égalité à false,
// qui laisserait de côté celles dont la colonne est vide.
//
// Une partie est finie à `cloture_at` si elle a été close, à `fin_at` sinon.
// La base trie par départ : la partie en cours vient donc avant la suivante.
function tcChargerJeuAVenir(){
  if(typeof TC_SB==='undefined'||!TC_SB)return;
  Promise.resolve(
    TC_SB.from('jeu_sessions').select('id,code,titre,debut_at,cloture_at')
      .eq('publiee',true).not('annulee','is',true)
      .gt('fin_at',new Date().toISOString())
      .order('debut_at',{ascending:true}).limit(20)
  ).then(function(res){
    if(!res||res.error||!res.data)return;
    TC_JEU_A_VENIR=res.data.filter(function(p){
      return !p.cloture_at||Date.parse(p.cloture_at)>Date.now();
    })[0]||null;
    tcRenderJeuBandeau();
  }).catch(function(){ /* sans bandeau, l'Index reste celui d'avant */ });
}
tcChargerJeuAVenir();
// Relue toutes les deux minutes : une partie close doit quitter l'Index, une
// partie publiée entre-temps doit y entrer.
setInterval(function(){
  if(document.visibilityState==='visible')tcChargerJeuAVenir();
},120000);

function loadAllCineastes(offset,pageSize){
  return tcLoadAllCineastes(TC_SB,offset,pageSize);
}

// Charge TOUTES les soumissions approuvées en paginant (PostgREST plafonne à
// db.max_rows ~1000 lignes/requête, quel que soit le volume). Sans cette
// pagination, le fil d'actualités et la fusion des tops seraient tronqués
// silencieusement au-delà de ~1000 soumissions approuvées. Cf. audit 1.8.
// Retourne { data: [...toutes les lignes], error: null|err }.
function tcLoadAllApprovedSubmissions(selectStr, offset, pageSize){
  offset = offset || 0;
  pageSize = pageSize || 1000;
  return tcWithRetryTimeout(function(){
    return TC_SB.from('submissions').select(selectStr)
      .eq('status', 'approved')
      .order('submitted_at', { ascending: true })
      .range(offset, offset + pageSize - 1);
  }).then(function(res){
    if(res && res.error) return { data: [], error: res.error };
    var rows = (res && res.data) || [];
    if(rows.length === pageSize){
      return tcLoadAllApprovedSubmissions(selectStr, offset + pageSize, pageSize).then(function(more){
        return { data: rows.concat(more.data || []), error: more.error };
      });
    }
    return { data: rows, error: null };
  });
}

// ── LISTES GARDÉES TANT QUE LEUR REPÈRE NE BOUGE PAS ─────────────────────
// Le fil d'actualités relisait à chaque ouverture les soumissions approuvées
// et les clés de tous les tops, que la page avait déjà reçues au chargement.
// Chaque lecture est donc conservée avec le repère lu AVANT elle : si une
// écriture survient entre les deux, le repère suivant diffère et on relit.
// Repère inconnu (null) = on relit toujours, comme avant.
var TC_REPERES_DEPART=Promise.resolve(null); // repères lus au chargement de la page
var _tcListesGardees={};                     // nom -> { repere, promesse }

function tcListeGardee(nom,repere,lire){
  var g=_tcListesGardees[nom];
  if(g&&repere&&g.repere===repere)return g.promesse;
  var promesse=lire();
  var entree={repere:repere,promesse:promesse};
  _tcListesGardees[nom]=entree;
  // Un échec ne se garde pas : la prochaine ouverture doit réessayer.
  function oublier(){ if(_tcListesGardees[nom]===entree)delete _tcListesGardees[nom]; }
  promesse.then(function(r){ if(r&&r.error)oublier(); },oublier);
  return promesse;
}

function tcSoumissionsApprouvees(reperes){
  return tcListeGardee('soumissions',reperes&&reperes.soumissions,function(){
    return tcLoadAllApprovedSubmissions('id,contributor_id,status,submitted_at,reviewed_at,parsed_json,contributors(display_name)');
  });
}

// Affiche (ou complète) l'avertissement de chargement partiel des données sur la
// page Index. Réutilisé pour muzard/cnudde ET pour la table « tops » importés.
function tcShowDataWarning(msg){
  var warnEl=document.getElementById('data-load-warning');
  if(!warnEl||!msg) return;
  var existing = (warnEl.style.display==='block' && warnEl.textContent) ? warnEl.textContent+' ' : '';
  if(existing.indexOf(msg)!==-1) return; // évite le doublon si déjà affiché
  warnEl.textContent = existing + msg;
  warnEl.style.display='block';
}

// ── CACHE LOCAL DES DONNÉES (stale-while-revalidate) ──────────────────
// La table "cineastes" (Supabase, cache:'no-store') est rechargée en entier
// à chaque visite : sur une connexion lente ou un cold-start Supabase, la
// page reste sur "Chargement…" jusqu'à la fin de la requête, ce qui donne
// l'impression qu'il faut rafraîchir pour voir les données. On garde donc en
// localStorage la dernière réponse connue (cineastes+courants) pour l'afficher
// immédiatement au chargement suivant, pendant qu'une requête réseau à jour
// tourne en tâche de fond et corrige l'affichage dès qu'elle répond.
// Le cache est ecrit sous forme COLONNAIRE : une liste de champs, puis une
// ligne de valeurs par cineaste, au lieu d'un objet complet par cineaste.
// Les 3 288 fiches repetaient sinon les memes 13 noms de champs, soit 437 Ko
// de pur remplissage sur 1 062 Ko mesures. La forme colonnaire descend a
// 625 Ko SANS PERDRE AUCUNE DONNEE. Cf. audit A-22.
//
// La liste des champs est deduite des donnees, pas ecrite en dur : si une
// colonne est ajoutee un jour a la requete, le cache la suit tout seul.
var TC_DATA_CACHE_KEY='tc-data-cache-v2';
var TC_DATA_CACHE_ANCIENNES=['tc-data-cache-v1'];

function tcCacheEncoder(cineastes){
  var champs=[], vus={};
  cineastes.forEach(function(c){
    for(var k in c){
      if(Object.prototype.hasOwnProperty.call(c,k) && !vus[k]){ vus[k]=1; champs.push(k); }
    }
  });
  var lignes=cineastes.map(function(c){
    return champs.map(function(k){ var v=c[k]; return v===undefined ? null : v; });
  });
  return { champs:champs, lignes:lignes };
}

function tcCacheDecoder(paquet){
  if(!paquet || !Array.isArray(paquet.champs) || !Array.isArray(paquet.lignes)) return null;
  var champs=paquet.champs;
  return paquet.lignes.map(function(vals){
    var o={};
    for(var i=0;i<champs.length;i++) o[champs[i]]=vals[i];
    return o;
  });
}
var _tcDataInitialized=false; // vrai dès que init() a été appelé une première fois (cache ou réseau)
var _tcQuotaSignale=false;    // le dépassement de quota localStorage n'est signalé qu'une fois
function tcReadDataCache(){
  try{
    var raw=localStorage.getItem(TC_DATA_CACHE_KEY);
    if(!raw)return null;
    var obj=JSON.parse(raw);
    if(!obj)return null;
    var cineastes=tcCacheDecoder(obj.cineastes);
    if(!cineastes||!cineastes.length)return null;
    return { cineastes:cineastes, courants:obj.courants, repere:obj.repere||null };
  }catch(e){return null;}
}
// Repère sous lequel une liste de cinéastes est rangée dans le cache local. Les
// colonnes en font partie : le jour où le site en lit une de plus, une copie
// ancienne ne doit pas passer pour complète. Null si la lecture s'est faite
// en mode de repli, donc sans toutes ses colonnes.
function tcRepereCineastes(reperes){
  if(!reperes||_TC_SANS_LIAISON||_TC_SANS_PAYS3)return null;
  return TC_CINEASTES_COLONNES+'|'+reperes.cineastes;
}

// Les cinéastes de la copie locale, relus à neuf et sans leurs cinéphiles :
// ceux-ci sont reconstitués à chaque chargement à partir des tops.
function tcCineastesDuCache(){
  var copie=tcReadDataCache();
  if(!copie)return null;
  copie.cineastes.forEach(function(c){ delete c.tops_contributeurs; });
  return copie.cineastes;
}

function tcWriteDataCache(cineastes,courants,repere){
  // Ne JAMAIS mettre un résultat vide en cache : une panne écraserait alors la
  // dernière copie valide, et le visiteur perdrait aussi l'affichage instantané
  // au chargement suivant.
  if(!cineastes || !cineastes.length) return;
  // Les anciennes cles occupent le meme quota : on les purge avant d'ecrire,
  // sans quoi l'allegement ne servirait a rien pour un visiteur de retour.
  try{
    for(var _a=0;_a<TC_DATA_CACHE_ANCIENNES.length;_a++) localStorage.removeItem(TC_DATA_CACHE_ANCIENNES[_a]);
  }catch(_p){}
  try{ localStorage.setItem(TC_DATA_CACHE_KEY, JSON.stringify({cineastes:tcCacheEncoder(cineastes),courants:courants,repere:repere||null})); }
  catch(e){
    // Quota dépassé : l'affichage instantané cesse de fonctionner, et rien ne
    // le disait. On purge la clé (inutilisable) et on le journalise une fois.
    if(e && (e.name==='QuotaExceededError' || e.code===22)){
      try{ localStorage.removeItem(TC_DATA_CACHE_KEY); }catch(_e){}
      if(!_tcQuotaSignale){
        _tcQuotaSignale=true;
        if(typeof tcReportErrorToSupabase==='function'){
          tcReportErrorToSupabase('tcWriteDataCache : quota localStorage dépassé ('+cineastes.length+' cinéastes)','');
        }
      }
    }
  }
}

// ── PANNE DE CHARGEMENT (≠ résultat vide) ────────────────────────────────
// Un échec Supabase doit être DIT : à l'utilisateur, par une bannière ; au
// mainteneur, par error_logs. Et il ne doit rien détruire de ce qui est
// affiché ni du cache local.
function tcMessagePanne(err){
  var m=(err&&err.message)||'';
  if(/JWT|session|expired|invalid.*token/i.test(m)) return tcTexte('data_session_expiree','Votre session a expiré. Reconnectez-vous, puis rechargez la page.');
  if(/permission|RLS|policy|row-level security/i.test(m)) return tcTexte('data_non_accessibles','Ces données ne sont pas accessibles pour le moment.');
  if(/Failed to fetch|NetworkError|network|timeout|délai/i.test(m)) return tcTexte('data_serveur_injoignable','Connexion au serveur impossible. Les informations affichées peuvent être incomplètes.');
  return tcTexte('data_partielle','Une partie des données n\'a pas pu être chargée. Rechargez la page.');
}
// Panne du chargement des profils contributeurs. Sans eux, un utilisateur
// pourtant connecté est traité comme un visiteur anonyme : badge admin absent,
// avatars retombés sur les initiales, page Cinéphiles vide, favoris perdus,
// commentaires impossibles. Cf. audit A-06.
function tcSignalerPanneProfils(err){
  tcShowDataWarning(tcTexte('data_profils_ko','Les profils des cinéphiles n\'ont pas pu être chargés. Avatars, favoris et commentaires peuvent être incomplets — rechargez la page.'));
  if(typeof tcReportErrorToSupabase==='function'){
    tcReportErrorToSupabase('contributors — '+((err&&err.message)||'panne inconnue'), (err&&err.stack)||'');
  }
}
function tcSignalerPanneDonnees(err){
  tcShowDataWarning(tcMessagePanne(err));
  if(typeof tcReportErrorToSupabase==='function'){
    tcReportErrorToSupabase('loadData — '+((err&&err.message)||'panne inconnue'), (err&&err.stack)||'');
  }
  // Si rien n'est encore affiché (pas de cache local), on propose de réessayer
  // au lieu de laisser croire que l'index est vide.
  var listEl=document.getElementById('cineaste-list');
  if(!_tcDataInitialized && listEl){
    listEl.innerHTML='<div class="empty-msg">'+escapeHtml(tcTexte('data_indispo','Données indisponibles.'))+' <button class="btn-secondary" style="font-size:12px;padding:4px 12px;margin-left:8px" data-action="retry-load">'+escapeHtml(tcTexte('btn_reessayer','Réessayer'))+'</button></div>';
  }
}

// Construit DATA/les index Muzard-Cnudde/le catalogue des courants à partir
// d'un jeu de données (cache local ou réponse réseau fraîche), puis affiche
// (premier appel) ou rafraîchit (appels suivants, sans perdre la lettre
// sélectionnée) la liste des cinéastes.
// isFresh distingue la réponse réseau définitive (celle que DATA_READY doit
// signaler) du simple affichage instantané depuis le cache local : sans cette
// distinction, DATA_READY se résoudrait dès le rendu du cache et la fusion
// différée des tops Supabase (plus bas dans ce fichier, gardée par
// DATA_READY.then(...)) s'exécuterait sur ce tableau provisoire — qui est
// ensuite remplacé par le tableau frais sans jamais recevoir la fusion.
function tcApplyLoadedData(cineastes,courants,muzard,cnudde,isFresh){
  DATA={cineastes:cineastes, courants:courants};
  if(isFresh)_dataReadyResolve();
  DATA.cineastes.forEach(function(c){ if(!Array.isArray(c.tops_contributeurs)) c.tops_contributeurs=[]; });

  // Construire un index nom cinéaste → liste de films à partir d'un objet tops
  function buildTopIndex(data){
    var idx={};
    if(!data||!data.tops)return idx;
    data.tops.forEach(function(top){
      var _key=top&&top.cineaste;
      if(typeof _key!=='string')return;
      var _normKey=_key.replace(/[\u2018\u2019\u02BC]/g,"'");
      idx[_key]=top.films;
      if(_normKey!==_key)idx[_normKey]=top.films;
      var a=top.cineaste.split('&');
      if(a.length>1){
        var k=a.map(function(p){return p.trim().split(',')[0].trim()}).join(' & ');
        if(!idx[k])idx[k]=top.films;
      }
    });
    return idx;
  }

  if(muzard&&muzard.tops){
    MUZARD_DATA=buildTopIndex(muzard);
    MUZARD_TOPS=muzard.tops;
    IMPORTED_COUNTS['MATHIEU MUZARD']={tops:muzard.tops.length,films:muzard.tops.reduce(function(s,t){return s+(t.films?t.films.length:0);},0)};
  }
  if(cnudde&&cnudde.tops){
    CNUDDE_DATA=buildTopIndex(cnudde);
    CNUDDE_TOPS=cnudde.tops;
    IMPORTED_COUNTS['KARINE CNUDDE']={tops:cnudde.tops.length,films:cnudde.tops.reduce(function(s,t){return s+(t.films?t.films.length:0);},0)};
  }

  // Cnudde et Muzard sont chargés depuis leurs JSON (pas depuis les tables
  // submissions/tops), donc ils ne sont pas ré-injectés dans tops_contributeurs
  // par le chargement des tops Supabase. On les ajoute ici à partir des index
  // JSON pour qu'ils apparaissent dans les fiches, l'Index et les Statistiques.
  DATA.cineastes.forEach(function(c){
    if(MUZARD_DATA&&MUZARD_DATA[c.nom]&&c.tops_contributeurs.indexOf('MATHIEU MUZARD')===-1)c.tops_contributeurs.push('MATHIEU MUZARD');
    if(CNUDDE_DATA&&CNUDDE_DATA[c.nom]&&c.tops_contributeurs.indexOf('KARINE CNUDDE')===-1)c.tops_contributeurs.push('KARINE CNUDDE');
  });

  if(courants&&courants.length){
    var courantsMap={};
    courants.forEach(function(row){ courantsMap[row.id]=row; });
    _TC_COURANTS_CACHE=courantsMap;
  }

  if(_tcDataInitialized){
    buildAlpha();selectLetter(currentLetter);
    // Après un chargement réseau frais (isFresh), la page actuellement
    // affichée (Actualités, Contributeurs, Statistiques, etc.) doit aussi
    // être rafraîchie : buildAlpha/selectLetter ne mettent à jour que la
    // page Index, donc un catalogue de courants obsolète venu du cache
    // resterait figé sur Actualités jusqu'à une navigation manuelle.
    if(isFresh&&typeof window.tcAfterLangChange==='function')window.tcAfterLangChange();
  } else {
    _tcDataInitialized=true;
    init();
  }
  // Les donnees viennent d'arriver : si l'adresse designait une fiche, c'est
  // le moment de l'ouvrir. La fonction ne fait rien si ce n'est pas le cas.
  tcRestaurerFicheDepuisAdresse();
}

// Le fichier est bien arrive, mais son contenu n'est pas du JSON valide
// (copie interrompue, caractere parasite, encodage). Le visiteur voyait deja
// la banniere ; le mainteneur, lui, n'en etait jamais informe.
// Un echec purement reseau n'appelle pas ce signalement : il est frequent,
// legitime hors connexion, et ne dit rien sur le fichier publie.
function tcSignalerJsonIllisible(nomFichier, err){
  console.error(nomFichier + ' : contenu illisible', err);
  if(typeof tcReportErrorToSupabase === 'function'){
    tcReportErrorToSupabase(nomFichier + ' illisible — ' + ((err && err.message) || 'JSON invalide'), '');
  }
}

// Verifie qu'un JSON de tops est reellement exploitable, et non seulement
// bien forme. Un fichier peut arriver intact du point de vue du reseau et
// etre pourtant inutilisable : liste « tops » vide ou absente, entrees sans
// nom de cineaste, fichier tronque a la copie. Jusqu'ici le site appliquait
// ce fichier tel quel et faisait simplement disparaitre les tops du
// contributeur, sans un mot — ni pour le visiteur, ni pour le mainteneur.
// On traite desormais ce cas exactement comme une panne de chargement.
// Un JSON absent (null) n'est pas signale ici : l'echec reseau l'a deja ete.
// Cf. audit A-15, vague 2 etape 2.3.
function tcJsonTopsUtilisable(data, nomFichier){
  if(data === null || data === undefined) return false;
  var motif = '';
  if(typeof data !== 'object' || Array.isArray(data)){
    motif = 'le fichier ne contient pas un objet';
  }else if(!Array.isArray(data.tops)){
    motif = 'la liste « tops » est absente ou n\'est pas une liste';
  }else if(!data.tops.length){
    motif = 'la liste « tops » est vide';
  }else if(!data.tops.some(function(t){
    return t && typeof t.cineaste === 'string' && t.cineaste.trim()
        && Array.isArray(t.films) && t.films.length;
  })){
    motif = 'aucune entree exploitable dans « tops »';
  }
  if(!motif) return true;
  console.error(nomFichier + ' : ' + motif);
  if(typeof tcReportErrorToSupabase === 'function'){
    tcReportErrorToSupabase(nomFichier + ' inexploitable — ' + motif, '');
  }
  return false;
}

function loadData(){
  var listEl=document.getElementById('cineaste-list');
  var cached=tcReadDataCache();
  if(cached){
    tcApplyLoadedData(cached.cineastes,cached.courants,null,null);
  } else if(listEl){
    listEl.innerHTML='<div class="empty-msg">'+escapeHtml(tcTexte('chargement','Chargement…'))+'</div>';
  }
  TC_REPERES_DEPART=tcLireReperes(TC_SB);
  function lireCineastes(){
    return tcWithRetryTimeout(function(){ return loadAllCineastes(0,1000); });
  }
  // Une copie locale datée d'un repère : on ne la retélécharge que si la base
  // a changé depuis. Sinon, la lecture part tout de suite, comme avant.
  var lectureCineastes=(cached&&cached.repere)
    ? TC_REPERES_DEPART.then(function(r){
        var copie=(r&&tcRepereCineastes(r)===cached.repere)?tcCineastesDuCache():null;
        return copie||lireCineastes();
      })
    : lireCineastes();
  Promise.all([
    // La panne des cinéastes est capturée ici pour être TRAITÉE plus bas, et
    // non confondue avec un chargement réussi qui n'aurait rien retourné.
    lectureCineastes.catch(function(err){ return {tcEchec:err||new Error('cineastes')}; }),
    tcFetchWithTimeout('muzard.json').then(function(r){
      return Promise.resolve(r.json()).catch(function(err){
        tcSignalerJsonIllisible('muzard.json', err); return null;
      });
    }).catch(function(){return null;}),
    tcFetchWithTimeout('cnudde.json').then(function(r){
      return Promise.resolve(r.json()).catch(function(err){
        tcSignalerJsonIllisible('cnudde.json', err); return null;
      });
    }).catch(function(){return null;}),
    tcWithRetryTimeout(function(){ return tcLoadCourants(TC_SB); }).catch(function(){return null;}),
    // Le catalogue des TYPES de courants (courant, catégorie, école, studio…).
    // Huit lignes, lues une fois : on ne les met pas en cache local, et un
    // échec n'arrête rien — tcCourantTypeFamille retombe alors sur les deux
    // types d'origine, exactement comme avant l'existence de cette table.
    tcWithRetryTimeout(function(){ return tcLoadCourantTypes(TC_SB); }).catch(function(){return null;}),
    // Les CONTENUS SENSIBLES, lus avant le premier rendu. Ce n'est pas une
    // donnée du site mais un réglage de la personne : il décide de ce que
    // tcCourantIds laisse passer, et il doit donc être posé avant que quoi que
    // ce soit s'affiche. Un échec ne retourne rien à traiter ici — la fonction
    // a déjà remis l'autorisation à « non », qui est le défaut.
    tcLirePreferenceSensible(TC_SB),
  ]).then(function(results){
  // PANNE : on prévient, on journalise, on garde ce qui est affiché — et
  // surtout on ne réécrit pas le cache local. Cf. audit A-02.
  if(results[0] && results[0].tcEchec){
    tcSignalerPanneDonnees(results[0].tcEchec);
    return;
  }
  var cineastes=results[0]||[];
  var muzard=results[1];
  var cnudde=results[2];
  // Un JSON bien forme mais inexploitable est traite comme une panne :
  // banniere affichee, incident journalise, donnees precedentes conservees.
  muzard = tcJsonTopsUtilisable(muzard, 'muzard.json') ? muzard : null;
  cnudde = tcJsonTopsUtilisable(cnudde, 'cnudde.json') ? cnudde : null;
  // results[3] vaut null si le fetch des courants a échoué (après retries) :
  // dans ce cas on conserve l'ancien catalogue (DATA courant ou cache local)
  // plutôt que d'écraser DATA.courants/le cache avec un tableau vide (cf.
  // tcCourantLabelFromName, dont le garde-fou ne détecte pas [] comme absent).
  var courants=results[3]||((DATA&&DATA.courants)||(cached&&cached.courants)||[]);

  if(!muzard||!cnudde){
    var warnEl=document.getElementById('data-load-warning');
    if(warnEl){
      var _fichiersKo = (!muzard?'muzard.json':'') + (!muzard&&!cnudde?', ':'') + (!cnudde?'cnudde.json':'');
      warnEl.textContent = tcTexte('data_tops_ko',
        'Certains tops n\'ont pas pu être chargés (' + _fichiersKo + '). Rechargez la page.', _fichiersKo);
      warnEl.style.display='block';
    }
  }

  tcApplyLoadedData(cineastes,courants,muzard,cnudde,true);
  TC_REPERES_DEPART.then(function(r){
    tcWriteDataCache(cineastes,courants,tcRepereCineastes(r));
    // Point de départ des relectures. Courants non reçus : on ne le pose pas,
    // pour que la première relecture aille les rechercher.
    if(results[3]&&_tcRevisiteRepere===null)_tcRevisiteRepere=tcRepereRevisite(r);
  });
  // Détection des mises à jour JSON pour Actualités : tâche de fond purement
  // accessoire, donc placée APRÈS le rendu des données, pour qu'un incident
  // ici ne puisse jamais empêcher l'affichage du site.
  tcCheckJsonUpdate('muzard',muzard&&muzard.version,muzard);
  // Les lignes que cette version a ajoutees, pour les afficher en gras. Lecture
  // a part de la detection ci-dessus : l'une annonce, l'autre affiche, et un
  // incident de l'une ne doit pas emporter l'autre.
  tcChargerNouveautesJson('muzard',muzard&&muzard.version,muzard);
  // cnudde.json est maintenu par le mainteneur du site, et non par la
  // personne dont il porte le nom. L'annonce « ... a mis a jour ses tops »
  // serait donc inexacte : la detection n'est jamais declenchee pour ce
  // fichier, quelle que soit la valeur de son champ « version ».
  // (La ligne deja presente en base porte volontairement announce = false.)
  }).catch(function(){
    if(_tcDataInitialized)return; // une version (cache local) est déjà affichée, on ne casse pas l'UI
    var listEl=document.getElementById('cineaste-list');
    if(listEl)listEl.innerHTML='<div class="empty-msg">'+escapeHtml(tcTexte('err_chargement','Erreur de chargement.'))+' <button class="btn-secondary" style="font-size:12px;padding:4px 12px;margin-left:8px" data-action="retry-load">'+escapeHtml(tcTexte('btn_reessayer','Réessayer'))+'</button></div>';
  });
}
loadData();

// ══════════════════════════════════════════════════════════════
// LES NOUVEAUTÉS VALIDÉES SANS RECHARGER LA PAGE
// ══════════════════════════════════════════════════════════════
// Un cinéaste validé, un rattachement accepté : il fallait recharger la page
// pour les voir. Les données étaient lues une fois, au chargement, et plus
// jamais ensuite.
//
// Elles sont donc RELUES : au retour sur l'onglet, puis toutes les
// TC_REVISITE_MS tant qu'il reste au premier plan — là où le back-office se
// rafraîchit déjà de la même façon (cf. startDashboardAutoRefresh dans
// admin.js). Et immédiatement quand le back-office, ouvert dans le même
// navigateur, annonce une validation (cf. admPrevenirLeSite).
//
// TROIS PRÉCAUTIONS, et elles font tout l'intérêt du procédé :
//   1. On ne rend RIEN si rien n'a changé. Une empreinte des colonnes
//      visibles est comparée à la précédente ; l'immense majorité des
//      relectures s'arrêtent là, sans un pixel modifié.
//   2. On FUSIONNE au lieu de remplacer. Les objets de DATA.cineastes portent
//      des informations ajoutées APRÈS le chargement — tops_contributeurs,
//      alimenté par les tops Supabase et les JSON : remplacer le tableau les
//      ferait disparaître du site jusqu'au prochain rechargement complet.
//   3. Une relecture qui échoue ne dit rien et n'écrit pas le cache local :
//      l'affichage en place est conservé, et on réessaiera au passage suivant.
// La fiche ouverte à l'écran n'est pas redessinée sous les yeux du visiteur :
// elle relira les données à sa prochaine ouverture.
var TC_REVISITE_MS = 60000;
var _tcRevisiteEnCours = false;
var _tcRevisiteEmpreinte = null;
var _tcRevisiteRepere = null;

// Ce que la relecture surveille : les cinéastes, leurs rattachements et le
// catalogue des courants. Null = inconnu, donc relire.
function tcRepereRevisite(reperes){
  return reperes ? reperes.cineastes + '|' + reperes.courants : null;
}

// Empreinte des colonnes chargées — TC_CINEASTES_COLONNES, donc exactement ce
// que le site affiche : la liste est lue à la source pour que l'ajout d'une
// colonne demain n'échappe pas à la comparaison. Un simple condensé numérique
// (djb2), pour ne pas garder en mémoire une chaîne de plusieurs centaines de
// kilo-octets à chaque passage.
function tcEmpreinteCineastes(rows){
  var cols = TC_CINEASTES_COLONNES.split(',');
  var h = 5381;
  for(var i = 0; i < rows.length; i++){
    for(var k = 0; k < cols.length; k++){
      var v = rows[i][cols[k]];
      var txt = (v === null || v === undefined ? '' : String(v)) + '\u0001';
      for(var j = 0; j < txt.length; j++) h = ((h * 33) ^ txt.charCodeAt(j)) >>> 0;
    }
  }
  return rows.length + ':' + h;
}

// Un cinéaste qui vient d'entrer dans l'index peut déjà figurer dans des tops
// déjà chargés : on lui rend ses cinéphiles, comme le fait le chargement
// initial, sinon il apparaîtrait sans aucun top jusqu'au rechargement.
function tcRendreTopsConnus(c){
  if(!Array.isArray(c.tops_contributeurs)) c.tops_contributeurs = [];
  if(MUZARD_DATA && MUZARD_DATA[c.nom] && c.tops_contributeurs.indexOf('MATHIEU MUZARD') === -1) c.tops_contributeurs.push('MATHIEU MUZARD');
  if(CNUDDE_DATA && CNUDDE_DATA[c.nom] && c.tops_contributeurs.indexOf('KARINE CNUDDE') === -1) c.tops_contributeurs.push('KARINE CNUDDE');
  Object.keys(SUPABASE_TOPS || {}).forEach(function(jsonName){
    var tops = SUPABASE_TOPS[jsonName];
    if(tops && tops[c.nom] && c.tops_contributeurs.indexOf(jsonName) === -1) c.tops_contributeurs.push(jsonName);
  });
}

// Le nom fait l'identité d'une fiche ici : les colonnes chargées n'incluent
// pas l'identifiant de la table (cf. TC_CINEASTES_COLONNES), et c'est déjà par
// le nom que les tops et les fiches se rejoignent partout ailleurs.
function tcFusionnerCineastes(frais){
  var parNom = {};
  DATA.cineastes.forEach(function(c){ if(c.nom) parNom[c.nom] = c; });
  DATA.cineastes = frais.map(function(row){
    var connu = parNom[row.nom];
    if(!connu){ tcRendreTopsConnus(row); return row; }
    // Même objet, colonnes rafraîchies : tout ce qui pointait vers cette
    // fiche continue de la désigner.
    Object.keys(row).forEach(function(k){
      if(k !== 'tops_contributeurs') connu[k] = row[k];
    });
    return connu;
  });
}

function tcRevisiterDonnees(){
  if(_tcRevisiteEnCours || !_tcDataInitialized || !DATA || !DATA.cineastes) return;
  if(document.visibilityState === 'hidden') return;
  _tcRevisiteEnCours = true;
  // L'état de départ est pris ici, et non au chargement : à la première
  // relecture, DATA porte déjà la réponse réseau définitive.
  if(_tcRevisiteEmpreinte === null) _tcRevisiteEmpreinte = tcEmpreinteCineastes(DATA.cineastes);
  // On demande d'abord si quelque chose a changé (cf. tcLireReperes) : dans
  // l'immense majorité des cas la réponse est non, et rien n'est téléchargé.
  var reperes = null;
  tcLireReperes(TC_SB).then(function(r){
    reperes = r;
    if(r && tcRepereRevisite(r) === _tcRevisiteRepere) return null;
    return Promise.all([
      tcWithRetryTimeout(function(){ return loadAllCineastes(0,1000); }).catch(function(){ return null; }),
      tcWithRetryTimeout(function(){ return tcLoadCourants(TC_SB); }).catch(function(){ return null; })
    ]);
  }).then(function(res){
    if(!res) return;
    var frais = res[0], courants = res[1];
    if(!frais || !frais.length) return;
    // Repère retenu seulement si les DEUX lectures ont abouti.
    if(courants) _tcRevisiteRepere = tcRepereRevisite(reperes);
    if(courants && courants.length){
      DATA.courants = courants;
      var map = {};
      courants.forEach(function(row){ map[row.id] = row; });
      _TC_COURANTS_CACHE = map;
    }
    var empreinte = tcEmpreinteCineastes(frais);
    if(empreinte === _tcRevisiteEmpreinte){
      // Rien de visible n'a changé, mais le repère, lui, a bougé : la copie
      // locale prend le nouveau, sinon la prochaine visite la croirait périmée.
      if(reperes) tcWriteDataCache(DATA.cineastes, DATA.courants, tcRepereCineastes(reperes));
      return;
    }
    _tcRevisiteEmpreinte = empreinte;
    tcFusionnerCineastes(frais);
    tcWriteDataCache(DATA.cineastes, DATA.courants, tcRepereCineastes(reperes));
    tcMarquerListePerimee();
    buildAlpha();
    // La page affichée se redessine avec les nouvelles données. Pour l'Index,
    // tcRafraichirIndexSiBesoin préserve la lettre, la recherche et le filtre
    // en cours, là où tcAfterLangChange les ignorerait.
    var page = sessionStorage.getItem('tc-page') || 'index';
    if(page === 'index') tcRafraichirIndexSiBesoin();
    else if(typeof window.tcAfterLangChange === 'function') window.tcAfterLangChange();
  }).catch(function(){}).then(function(){ _tcRevisiteEnCours = false; });
}

setInterval(tcRevisiterDonnees, TC_REVISITE_MS);
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'visible') tcRevisiterDonnees();
});
// Le back-office valide dans un autre onglet du même navigateur : inutile
// d'attendre la relecture suivante. Un navigateur sans BroadcastChannel ne
// perd que cette immédiateté — la relecture périodique, elle, reste.
try{
  var _tcCanalDonnees = new window.BroadcastChannel('tc-donnees');
  _tcCanalDonnees.addEventListener('message', function(ev){
    if(ev && ev.data === 'cineastes-modifies') tcRevisiterDonnees();
    // « Mon profil > Confidentialité » est une AUTRE PAGE : sans ce signal, le
    // réglage ne s'appliquerait à l'index que lors d'un rechargement. Rien
    // n'est relu en base — la valeur voyage avec le message — mais tout est
    // réaffiché, puisqu'elle change ce que chaque fiche montre.
    if(ev && ev.data && ev.data.type === 'contenus-sensibles'){
      tcSensibleAutoriser(ev.data.valeur === true);
      // `true` en dernier : sans lui, seule la page Index se reconstruirait, et
      // la frise des Statistiques ou la fiche ouverte garderaient l'ancien
      // réglage. Les deux `null` ne perdent aucun top — les index JSON déjà
      // construits ne sont écrasés que par un fichier réellement relu.
      if(DATA && DATA.cineastes) tcApplyLoadedData(DATA.cineastes, DATA.courants, null, null, true);
    }
  });
}catch(e){}

// ── Détection des mises à jour de muzard.json/cnudde.json pour Actualités ──
// Repose sur le champ "version" de chaque JSON. Une contrainte unique
// (source, version) en base garantit qu'une version donnée ne peut déclencher
// qu'un seul événement dans Actualités, même si plusieurs visiteurs la
// détectent en même temps ou si un aléa de cache la fait détecter plusieurs
// fois : l'insertion en doublon échoue simplement, sans rien afficher de plus.
function tcCheckJsonUpdate(source,version,donnees){
  if(!version)return;
  try{
    // Le builder Supabase est un « thenable » et n'expose pas .catch() : on
    // l'enveloppe dans une vraie promesse pour absorber l'échec attendu
    // (version déjà connue → violation de la contrainte unique) sans bruit.
    // upsert + ignoreDuplicates plutot que insert : traduit en
    // « ON CONFLICT DO NOTHING » cote PostgreSQL. Le comportement est
    // identique - l'annonce ne sort qu'une fois - mais la base n'a plus a
    // LEVER une erreur a chaque chargement de page. Ces erreurs 23505
    // remplissaient le journal Postgres et noyaient les vraies pannes.
    Promise.resolve(
      TC_SB.from('json_updates').upsert(
        {source:source, version:String(version)},
        {onConflict:'source,version', ignoreDuplicates:true}
      ).select('id')
    ).then(function(res){
      // « ON CONFLICT DO NOTHING » ne rend aucune ligne quand la version
      // etait deja connue : .select('id') ne rapporte donc quelque chose
      // qu'au tout premier chargement de page qui decouvre cette version.
      // C'est le seul moment ou l'empreinte merite d'etre enregistree —
      // sans ce test, elle repartirait a chaque chargement pour rien.
      if(res&&!res.error&&res.data&&res.data.length)tcEnregistrerEmpreinte(source,version,donnees);
    }).catch(function(){});
  }catch(e){}
}

// ── EMPREINTE D'UNE VERSION DE TOPS (Actualités → « ce qui a changé ») ──
// Le fichier de tops ne dit pas ce qui a bougé d'une version à l'autre, et
// le site n'en garde aucune copie. On enregistre donc, à chaque nouvelle
// version annoncée, un condensé : un cinéaste, une signature de son top.
// Comparer deux condensés suffit alors à dire qui a été ajouté et quels
// tops ont été retouchés, sans jamais stocker les tops eux-mêmes.
// ATTENTION : modifier ce qui entre dans la signature rend INCOMPARABLES
// toutes les empreintes déjà enregistrées, calculées avec l'ancienne formule :
// plus une seule ne correspondra. C'est arrivé le 11 novembre 2026 avec
// l'ajout de « nc » — la mise à jour suivante a annoncé le fichier ENTIER
// comme modifié. Si vous y touchez, recalculez les empreintes de la table
// json_empreintes, ou videz-la : le fil retombe alors sur l'annonce groupée,
// sans rien casser. (tcMajComparaisonCredible sert de dernier rempart.)
function tcSignatureFilms(films){
  var txt=(films||[]).map(function(f){
    // f.nc : le passage d'un film du classement à la partie « vus mais non
    // classés » est une retouche du top, et doit donc changer la signature.
    return [f&&f.rang,f&&f.titre,f&&f.annee,f&&f.note,f&&f.nc?1:0].join('\u0001');
  }).join('\u0002');
  // FNV-1a sur 32 bits : court, stable d'une version à l'autre, et sans
  // aucune bibliothèque à charger.
  var h=0x811c9dc5;
  for(var i=0;i<txt.length;i++){
    h^=txt.charCodeAt(i);
    h=(h+((h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24)))>>>0;
  }
  return h.toString(36);
}
function tcEmpreinteTops(donnees){
  var emp={};
  ((donnees&&donnees.tops)||[]).forEach(function(top){
    if(top&&typeof top.cineaste==='string')emp[top.cineaste]=tcSignatureFilms(top.films);
  });
  return emp;
}
// Tâche accessoire, comme l'annonce elle-même : son échec ne doit rien
// empêcher. Tant que la table json_empreintes n'existe pas, l'écriture
// échoue en silence et l'actualité s'affiche simplement sans détail.
function tcEnregistrerEmpreinte(source,version,donnees){
  if(!donnees||!donnees.tops)return;
  try{
    // Les clefs film par film sont lues AVANT l'ecriture : il faut la version
    // precedente pour dire quelles lignes celle-ci ajoute (cf. le bloc
    // « LES LIGNES AJOUTEES » plus bas).
    Promise.resolve(tcLireClefsPrecedentes(source,version)).then(function(precedentes){
      var clefs=tcClefsFilmsJson(donnees);
      var ligne={source:source, version:String(version), empreinte:tcEmpreinteTops(donnees)};
      var complete=Object.assign({}, ligne, {
        films_clefs:clefs,
        films_nouveaux:tcNouveautesJson(clefs,precedentes)
      });
      function ecrire(valeurs){
        return Promise.resolve(
          TC_SB.from('json_empreintes').upsert(
            valeurs, {onConflict:'source,version', ignoreDuplicates:true}
          )
        );
      }
      // UNE SEULE ECRITURE, ET UN REPLI. Tant que le fichier SQL n'est pas
      // passe, les deux colonnes neuves n'existent pas et la base refuse la
      // ligne entiere : on la rejoue alors sans elles, pour que l'empreinte —
      // dont depend « ce qui a change » dans Actualites — soit ecrite quand
      // meme. Deux ecritures separees auraient demande un droit de mise a
      // jour sur la table, que l'insertion seule ne reclame pas.
      return ecrire(complete).then(function(res){
        if(res&&res.error)return ecrire(ligne);
      });
    }).catch(function(){});
  }catch(e){}
}

// ── LES LIGNES AJOUTEES PAR UNE VERSION DE muzard.json ─────────────
//
// Les tops envoyes depuis le site portent leur drapeau `nouv` : leur auteur
// est la pour le poser. Les deux collections importees a la main, non — elles
// arrivent par un fichier, d'un bloc. C'est donc le site qui compare, et il ne
// peut comparer que ce qu'il a garde : une CLEF PAR FILM, rangee a cote de
// l'empreinte, dans la meme ligne de `json_empreintes`.
//
// Le calcul se fait UNE FOIS par version, chez le premier visiteur connecte
// qui la decouvre — exactement la ou l'empreinte se calculait deja. Tous les
// autres ne lisent que `films_nouveaux`, qui ne pese que les lignes ajoutees.
//
// Consequence a tenir : les marques n'apparaissent qu'a partir de la PREMIERE
// VERSION PUBLIEE APRES l'installation du fichier SQL. La version en ligne ce
// jour-la sert de point de comparaison, et ses propres lignes ne sont donc
// jamais mises en gras — il n'y a rien avant elle a quoi les comparer.
function tcClefsFilmsJson(donnees){
  var m={};
  ((donnees&&donnees.tops)||[]).forEach(function(top){
    if(top&&typeof top.cineaste==='string'){
      m[top.cineaste]=(top.films||[]).map(tcFilmCle);
    }
  });
  return m;
}

// Les lignes que cette version ajoute. Un cineaste ABSENT de la version
// precedente est un top entierement nouveau : aucune de ses lignes ne passe en
// gras, le gras disant l'evolution d'un top et non son arrivee.
function tcNouveautesJson(clefs,precedentes){
  var n={};
  if(!precedentes)return n;
  Object.keys(clefs).forEach(function(cin){
    var avant=precedentes[cin];
    if(!Array.isArray(avant))return;
    var vues={};
    avant.forEach(function(k){ vues[k]=1; });
    var ajouts=clefs[cin].filter(function(k){ return !vues[k]; });
    if(ajouts.length)n[cin]=ajouts;
  });
  return n;
}

// Les clefs de la version precedente : la derniere ligne enregistree pour
// cette source, celle que l'on vient de decouvrir mise a part. Une lecture en
// echec (colonnes absentes, panne) rend `null` : la version s'enregistre alors
// sans nouveautes, ce qui ne met rien en gras et ne casse rien.
function tcLireClefsPrecedentes(source,version){
  return Promise.resolve(
    TC_SB.from('json_empreintes').select('films_clefs')
      .eq('source',source).neq('version',String(version))
      .order('created_at',{ascending:false}).limit(1)
  ).then(function(res){
    if(!res||res.error||!res.data||!res.data.length)return null;
    var c=res.data[0].films_clefs;
    return (c&&typeof c==='object')?c:null;
  }).catch(function(){ return null; });
}

// Lecture, a chaque chargement, des lignes ajoutees par la version en ligne.
// Deux cas de figure dans la meme reponse :
//
//   • la ligne porte `films_nouveaux` -> on sait quoi mettre en gras, et c'est
//     tout ce que la grande majorite des visiteurs lira jamais ;
//   • elle ne le porte pas -> on le calcule et on complete la ligne. C'est ce
//     qui AMORCE le mecanisme sur la version deja en ligne le jour ou le
//     fichier SQL passe : elle devient le point de comparaison, ses propres
//     lignes restent sans gras, et la version suivante aura de quoi se
//     comparer. Le meme chemin rattrape une version qu'un navigateur au code
//     plus ancien aurait enregistree sans ses clefs.
//
// L'ecriture ne part qu'une fois : des que la colonne est posee — fut-ce un
// objet vide — la condition cesse d'etre vraie. Un visiteur non connecte n'en
// a de toute facon pas le droit, et sa tentative se solde par zero ligne
// modifiee, sans erreur ni consequence.
function tcChargerNouveautesJson(source,version,donnees){
  if(!version||typeof TC_SB==='undefined'||!TC_SB)return;
  try{
    Promise.resolve(
      TC_SB.from('json_empreintes').select('films_clefs,films_nouveaux')
        .eq('source',source).eq('version',String(version)).maybeSingle()
    ).then(function(res){
      if(!res||res.error||!res.data)return;
      var nouv=res.data.films_nouveaux;
      if(nouv&&typeof nouv==='object'){ TC_JSON_NOUVEAUTES[source]=nouv; return; }
      if(!donnees||!donnees.tops)return;
      return Promise.resolve(tcLireClefsPrecedentes(source,version)).then(function(precedentes){
        var clefs=tcClefsFilmsJson(donnees);
        var calcul=tcNouveautesJson(clefs,precedentes);
        TC_JSON_NOUVEAUTES[source]=calcul;
        return Promise.resolve(
          TC_SB.from('json_empreintes')
            .update({films_clefs:clefs, films_nouveaux:calcul})
            .eq('source',source).eq('version',String(version))
        );
      });
    }).catch(function(){});
  }catch(e){}
}

// ═══════════════════════════════════════════════════════════════
// MUR D'ACCUEIL — les visages du splash
// ═══════════════════════════════════════════════════════════════
// Le mur affiche par defaut les trente-six portraits ecrits dans style.css.
// Le back-office (onglet « Mur d'accueil ») peut lui substituer sa propre
// liste, rangee dans app_settings sous la cle « splash_mur ».
//
// Le splash est peint AVANT le moindre appel reseau : tous les scripts de
// cette page sont en « defer ». Une liste lue sur Supabase arriverait donc
// toujours trop tard, et le visiteur verrait le mur changer sous ses yeux.
// D'ou les trois couches, de la plus rapide a la plus fraiche :
//
//   1. style.css   — les trente-six visages par defaut, instantanes, et qui
//                     tiennent meme si Supabase ne repond pas.
//   2. localStorage — la derniere liste connue de CE navigateur, appliquee
//                     avant la premiere image a l'ecran.
//   3. Supabase     — la liste a jour, mise de cote pour la prochaine visite.
//
// Une toute premiere visite voit donc le mur par defaut ; des la suivante,
// c'est celui du back-office, sans aucun delai.

// Cle unique, cote base comme cote navigateur.
var TC_MUR_CLE = 'splash_mur';
// Ces trois valeurs DOIVENT rester egales a l'animation ecrite dans style.css
// (section ① SPLASH) : « splash-mur-a 32s » et
// « calc(var(--i) * 0.6s - 10.2s) ». C'est ce qui permet de savoir, a tout
// instant et sans rien mesurer, laquelle des deux couches d'une tuile est
// cachee — donc laquelle peut changer de visage sans que personne ne le voie.
// Si vous modifiez le decalage la-bas, modifiez-le ici : un ecart entre les
// deux ferait changer un visage pendant qu'il est a l'ecran.
var TC_MUR_CYCLE = 32000;
var TC_MUR_DECALAGE = 600;
var TC_MUR_AVANCE = 10200;
// Memoire des visages deja montres, le temps d'une session de navigation.
var TC_MUR_VUS = 'tc-mur-vus';
var TC_MUR_MEMOIRE_MAX = 30;
// Une liste appliquee le reste : on ne remplace pas un mur deja a l'ecran.
var _murApplique = false;

function tcMurTuiles(){
  return document.querySelectorAll('.splash-mur > i');
}

// Le contenu d'app_settings n'est ecrit que par un administrateur, mais il
// entre ici comme une URL d'image : on verifie sa forme plutot que de faire
// confiance. Seuls les portraits du site et ceux de TMDB sont acceptes — les
// deux seules sources que la politique de securite de la page autorise — et
// un guillemet ou une parenthese fermante, qui briseraient le url(…) du CSS,
// suffisent a ecarter une entree.
function tcMurUrlValide(u){
  if(typeof u !== 'string' || !u || u.length > 300) return false;
  if(u.indexOf('"') !== -1 || u.indexOf(')') !== -1 || u.indexOf('\\') !== -1) return false;
  return u.indexOf('portraits/portrait-') === 0
      || u.indexOf('https://image.tmdb.org/t/p/') === 0;
}

// Rend la liste des visages, ou rien si elle est inutilisable : un mur
// incomplet vaut moins que le mur par defaut, qui lui est sur.
//
// Deux formats sont admis. Le format courant est une simple liste. Le premier
// format separait « le mur de depart » de « la suite » ; il n'existe plus
// depuis que les visages sont tires au hasard, mais une liste enregistree
// avant ce changement doit continuer a fonctionner : on recolle simplement
// les deux moities.
function tcMurListe(conf, nbTuiles){
  if(!conf || typeof conf !== 'object') return null;
  var brut = Array.isArray(conf.visages) ? conf.visages
           : (Array.isArray(conf.mur) ? conf.mur.concat(Array.isArray(conf.suite) ? conf.suite : []) : null);
  if(!brut || brut.length < nbTuiles) return null;
  var liste = [];
  for(var i = 0; i < brut.length; i++){
    var e = brut[i];
    if(e && tcMurUrlValide(e.u)) liste.push({ n: (typeof e.n === 'string' ? e.n : ''), u: e.u });
  }
  return liste.length >= nbTuiles ? liste : null;
}

// ── L'alternance ────────────────────────────────────────────────
// Reprise de celle du Top 1000 (app.js, initMosaicBanner) : une seule
// reserve, melangee a chaque chargement, d'ou l'on tire les visages au fil
// d'un curseur partage — mais les visages deja montres dans cette session
// passent en fin de file. On ne revoit donc pas les memes d'une visite a
// l'autre tant que la reserve n'a pas ete parcourue.
function tcMurVus(){
  try {
    var v = JSON.parse(sessionStorage.getItem(TC_MUR_VUS) || '[]');
    return Array.isArray(v) ? v : [];
  } catch(e){ return []; }
}

// Le Top 1000 retient trente visages sur une reserve de cent. Garder trente
// sur une reserve de quarante rendrait presque tout « deja vu », et le tri
// ci-dessous ne trierait plus rien. Le plafond laisse donc toujours de quoi
// remplir un mur entier de visages jamais vus.
function tcMurNoterVu(url, taillePool, nbTuiles){
  try {
    var v = tcMurVus();
    if(v.indexOf(url) !== -1) return;
    v.push(url);
    var plafond = Math.min(TC_MUR_MEMOIRE_MAX, Math.max(0, taillePool - nbTuiles));
    if(v.length > plafond) v = v.slice(v.length - plafond);
    sessionStorage.setItem(TC_MUR_VUS, JSON.stringify(v));
  } catch(e){}
}

function tcMurOrdonner(liste){
  var pool = liste.slice();
  // Melange de Fisher-Yates.
  for(var j = pool.length - 1; j > 0; j--){
    var r = Math.floor(Math.random() * (j + 1));
    var t = pool[j]; pool[j] = pool[r]; pool[r] = t;
  }
  var vus = tcMurVus();
  var jamais = [], deja = [];
  for(var m = 0; m < pool.length; m++){
    if(vus.indexOf(pool[m].u) === -1) jamais.push(pool[m]); else deja.push(pool[m]);
  }
  return jamais.concat(deja);
}

// Pose un visage sur une couche et le note comme vu.
function tcMurPoser(tuile, cle, entree, taillePool, nbTuiles){
  tuile.style.setProperty(cle, 'url("' + entree.u + '")');
  tcMurNoterVu(entree.u, taillePool, nbTuiles);
}

function tcMurAppliquer(conf){
  var tuiles = tcMurTuiles();
  if(!tuiles.length) return false;
  var liste = tcMurListe(conf, tuiles.length);
  if(!liste) return false;
  var ordre = tcMurOrdonner(liste);
  var grille = tuiles[0].parentNode;
  var curseur = { i: 0 };
  var i, entree;
  // Les dix-huit visages du premier ecran : les premiers de la file, donc
  // ceux que cette session n'a pas encore vus. On les POSE maintenant mais on
  // ne les note qu'a la fin — voir plus bas.
  var premierEcran = [];
  for(i = 0; i < tuiles.length; i++){
    entree = ordre[curseur.i % ordre.length];
    curseur.i++;
    tuiles[i].style.setProperty('--a', 'url(\"' + entree.u + '\")');
    premierEcran.push(entree);
  }
  var noterPremierEcran = function(){
    premierEcran.forEach(function(e){ tcMurNoterVu(e.u, ordre.length, tuiles.length); });
  };
  // Juste de quoi remplir le mur : la seconde couche n'aurait rien d'autre a
  // montrer que ce qui est deja a l'ecran. On fige plutot que de clignoter.
  if(ordre.length <= tuiles.length){
    grille.classList.add('fige');
    // La seconde couche ne servira jamais : on l'efface explicitement, sinon
    // le garde-fou du script d'en-tête lui rendrait son portrait par défaut au
    // bout de trois secondes — dix-huit images téléchargées pour une couche
    // que « fige » garde invisible.
    for(i = 0; i < tuiles.length; i++) tuiles[i].style.setProperty('--b', 'none');
    noterPremierEcran();
    _murApplique = true;
    return true;
  }
  grille.classList.remove('fige');
  for(i = 0; i < tuiles.length; i++){
    tcMurPoser(tuiles[i], '--b', ordre[curseur.i % ordre.length], ordre.length, tuiles.length);
    curseur.i++;
  }
  // L'ORDRE DANS LEQUEL ON NOTE COMPTE, des que la reserve est juste.
  // Une seule visite consomme trente-six visages, alors que la memoire n'en
  // retient qu'au plus « reserve moins dix-huit » — il faut bien laisser de
  // quoi remplir un mur neuf. Quand les deux chiffres se croisent, les
  // premiers notes sont oublies. On note donc la seconde couche d'abord et le
  // premier ecran en dernier : ce sont les visages que le visiteur a vraiment
  // regardes en arrivant, et ce sont eux qu'il ne doit pas revoir en arrivant
  // la fois suivante.
  noterPremierEcran();
  tcMurRotation(tuiles, ordre, curseur);
  _murApplique = true;
  return true;
}

// Fait defiler la reserve a travers les dix-huit tuiles, indefiniment et avec
// deux couches seulement. L'astuce tient en une phrase : on ne change JAMAIS
// l'image visible, uniquement celle qui est cachee derriere, qui a ensuite
// quatorze secondes devant elle avant d'apparaitre.
function tcMurRotation(tuiles, ordre, curseur){
  if(ordre.length < 2) return;
  var depart = (window.performance && performance.now) ? performance.now() : Date.now();
  var maintenant = function(){
    return ((window.performance && performance.now) ? performance.now() : Date.now()) - depart;
  };
  var demi = TC_MUR_CYCLE / 2;
  // Le decalage d'une tuile ne se deduit PAS de sa place dans la grille : les
  // valeurs de « --i » sont volontairement melangees dans index.html, pour
  // que les dix-huit visages ne changent jamais ensemble. Il faut donc lire
  // celui que porte chaque tuile, sinon on croirait cachee une couche qui est
  // en réalité a l'ecran — et le visage changerait sous les yeux du visiteur.
  var decalage = [];
  // Premier demi-cycle de chaque tuile : on le laisse passer. Sans cela, la
  // seconde couche serait remplacee avant meme d'avoir ete montree une fois.
  // Zero pour toutes les tuiles, parce que le decalage ecrit dans style.css
  // est POSITIF : a l'arrivee, aucune tuile n'a encore commence son cycle,
  // toutes affichent leur couche A, et leur couche B attend le premier fondu.
  var vu = [];
  for(var k = 0; k < tuiles.length; k++){
    var i_css = parseFloat(getComputedStyle(tuiles[k]).getPropertyValue('--i'));
    decalage.push((isNaN(i_css) ? k : i_css) * TC_MUR_DECALAGE - TC_MUR_AVANCE);
    vu.push(0);
  }
  setInterval(function(){
    var t = maintenant();
    for(var i = 0; i < tuiles.length; i++){
      // Position absolue de cette tuile dans son animation. Recalculee a
      // chaque passage plutot qu'accumulee : un onglet mis en arriere-plan
      // ralentit les minuteries, mais ne peut pas dephaser le calcul.
      // ON RETIRE le decalage, on ne l'ajoute pas : celui de style.css est
      // positif, donc l'animation d'une tuile commence APRES l'arrivee. Tant
      // que « pos » est negatif, aucun creneau ne s'ouvre et la tuile garde
      // sagement son premier visage.
      var pos = t - decalage[i];
      var tour = Math.floor(pos / demi);
      if(tour <= vu[i]) continue;
      var phase = pos % TC_MUR_CYCLE;
      // Tour pair : --a est a l'ecran, --b est cachee, et l'inverse au tour
      // impair. On ne touche la couche cachee qu'en plein milieu de son
      // absence, loin des deux fondus.
      var bEstCachee = (tour % 2 === 0);
      var creneau = bEstCachee ? (phase > 2000 && phase < 12000)
                               : (phase > 18000 && phase < 28000);
      if(!creneau) continue;
      vu[i] = tour;
      tcMurRemplacer(tuiles[i], bEstCachee ? '--b' : '--a',
                     bEstCachee ? '--a' : '--b', ordre, curseur, tuiles.length);
    }
  }, 1000);
}

// Choisit le prochain visage de la file pour une couche cachee, apres s'etre
// assure que son image repond vraiment. Un portrait disparu ne laisse donc
// pas un trou noir dans le mur : on passe simplement au suivant, exactement
// comme le « onerror » du Top 1000.
function tcMurRemplacer(tuile, cleCachee, cleVisible, ordre, curseur, nbTuiles){
  var essais = 0;
  var visible = tuile.style.getPropertyValue(cleVisible);
  (function prochain(){
    if(essais >= 5) return;   // on renonce : la tuile garde le visage qu'elle a
    essais++;
    var choix = ordre[curseur.i % ordre.length];
    curseur.i++;
    // Deux fois le meme visage sur une tuile donnerait un battement a chaque
    // fondu : on avance d'un cran plutot que de l'accepter.
    if(visible && visible.indexOf(choix.u) !== -1){ prochain(); return; }
    var img = new Image();
    img.onload = function(){ tcMurPoser(tuile, cleCachee, choix, ordre.length, nbTuiles); };
    img.onerror = prochain;
    img.src = choix.u;
  })();
}

// ── LE DEVOILEMENT ──────────────────────────────────────────────
// Le mur reste masque (classe « tc-mur-attente », posee par le script
// d'en-tete d'index.html) jusqu'a ce que ses dix-huit premieres images
// repondent. Sans cette attente, les tuiles s'allumaient une par une sur fond
// noir, chacune au rythme de son telechargement.
//
// Plafond de securite : passe ce delai on devoile de toute facon. Un mur
// incomplet vaut mieux qu'un ecran noir, et le script d'en-tete tient de son
// cote un garde-fou de trois secondes au cas ou ce fichier ne tournerait pas.
var TC_MUR_ATTENTE_MAX = 1200;
var _murDevoile = false;
var _murDevoileJeton = 0;
var _murDevoileMinuteur = null;

function tcMurDevoiler(){
  if(_murDevoile) return;
  _murDevoile = true;
  clearTimeout(_murDevoileMinuteur);
  document.documentElement.classList.add('tc-mur-pret');
}

// L'adresse du visage effectivement pose sur une couche : la variable CSS, que
// la tuile tienne de style.css ou d'une liste du back-office.
function tcMurUrlCouche(tuile, cle){
  var brut = getComputedStyle(tuile).getPropertyValue(cle) || '';
  var m = /url\(\s*["']?([^"')]+)/.exec(brut);
  return m ? m[1] : '';
}

// Attend les visages du premier ecran, puis devoile. Rappelable : un second
// appel annule l'attente en cours (cas de la liste arrivee du reseau juste
// avant le devoilement).
function tcMurPreparerDevoilement(){
  if(_murDevoile) return;
  var jeton = ++_murDevoileJeton;
  clearTimeout(_murDevoileMinuteur);
  _murDevoileMinuteur = setTimeout(tcMurDevoiler, TC_MUR_ATTENTE_MAX);
  var tuiles = tcMurTuiles();
  var reste = 0;
  var unDeMoins = function(){
    if(jeton !== _murDevoileJeton) return;   // une autre attente a pris la main
    reste--;
    if(reste <= 0) tcMurDevoiler();
  };
  for(var i = 0; i < tuiles.length; i++){
    var url = tcMurUrlCouche(tuiles[i], '--a');
    if(!url) continue;
    reste++;
    var img = new Image();
    // Une image manquante ne doit pas retenir le mur : « onerror » compte
    // comme « onload ». C'est le mur, pas la tuile, que l'on attend.
    img.onload = unDeMoins;
    img.onerror = unDeMoins;
    img.src = url;
  }
  // Aucune image a attendre (pas de tuile, ou que des couches vides) :
  // le mur n'a aucune raison de rester cache.
  if(!reste) tcMurDevoiler();
}

// Le splash sera-t-il saute ? C'est le cas quand on revient sur le site dans
// le meme onglet : enterSite() est alors appele directement, tout en bas de ce
// fichier, et il n'y a ni mur a composer, ni image a demander.
//
// ON NE TESTE PAS L'ADRESSE ICI, ET IL Y A UNE RAISON. Le bas de ce fichier
// saute aussi le splash quand l'adresse designe deja une page, et c'est
// tcPageDeLAdresse() qui le dit — mais cette fonction lit TC_PAGES_VALIDES, un
// « var » affecte plus bas : appelee d'ici, elle leve une erreur, qui
// interrompait tout le reste du fichier. Le manque est sans consequence :
// dans ce cas-la, le splash est de toute facon masque tres vite, et les
// dix-huit images demandees pour rien sont celles que le navigateur reclamait
// deja pour la mosaique encore a l'ecran.
function tcMurSplashIgnore(){
  try { return !!sessionStorage.getItem('tc-entered'); } catch(e){ return false; }
}

// Attente de la liste du back-office quand ce navigateur n'en a aucune en
// cache (voir la couche 2). 1 500 ms d'attente, plus au plus 1 200 ms pour
// les images (TC_MUR_ATTENTE_MAX) : on reste sous les 3 s du garde-fou.
var TC_MUR_ATTENTE_RESEAU = 1500;
var _murAttenteReseau = null;

// Fin de cette attente, quelle qu'en soit l'issue : on devoile ce qui est en
// place. Sans effet si l'on n'attendait pas, ou si l'on a deja cesse.
function tcMurFinAttenteReseau(){
  if(_murAttenteReseau === null) return;
  clearTimeout(_murAttenteReseau);
  _murAttenteReseau = null;
  tcMurPreparerDevoilement();
}

// — Couche 2 : ce que ce navigateur a deja vu, applique tout de suite.
(function(){
  if(tcMurSplashIgnore()){ tcMurDevoiler(); return; }
  var brut = null;
  try { brut = localStorage.getItem('tc-' + TC_MUR_CLE); } catch(e){ brut = null; }
  if(brut){
    try { tcMurAppliquer(JSON.parse(brut)); } catch(e){}
  }
  // La liste en cache s'est revelee inutilisable (format ancien, trop courte,
  // adresses refusees) : on rend aux tuiles les trente-six portraits de
  // style.css, que le script d'en-tete avait neutralises par anticipation.
  // Rien n'a encore ete montre, donc rien ne « change » a l'ecran.
  if(!_murApplique) document.documentElement.classList.remove('tc-mur-perso');
  // PAS DE CACHE UTILISABLE : on laisse a la base une courte chance. Un
  // navigateur qui ne garde rien d'une visite a l'autre — stockage bloque, ou
  // donnees du site effacees a chaque fermeture, comme sur bien des postes de
  // bureau — en etait reduit a la « toute premiere visite » a vie, donc au mur
  // par defaut de style.css, quelle que soit la liste du back-office. On
  // attend donc la reponse de la couche 3 au plus TC_MUR_ATTENTE_RESEAU ms ;
  // passe ce delai, ou si elle echoue, on devoile le mur par defaut comme
  // avant. Le total reste sous le garde-fou de trois secondes d'index.html.
  if(!_murApplique && typeof TC_SB !== 'undefined' && TC_SB){
    _murAttenteReseau = setTimeout(tcMurFinAttenteReseau, TC_MUR_ATTENTE_RESEAU);
    return;
  }
  tcMurPreparerDevoilement();
})();

// — Couche 3 : la liste a jour. Elle sert a la visite SUIVANTE, et seulement
// a celle-ci quand rien n'etait encore en cache : remplacer un mur deja
// installe sous les yeux du visiteur serait pire que de le laisser vieillir
// d'une visite. Tout echec est sans consequence — le mur par defaut reste.
(function(){
  if(typeof TC_SB === 'undefined' || !TC_SB) return;
  tcWithRetryTimeout(function(){
    return TC_SB.from('app_settings').select('value').eq('key', TC_MUR_CLE).maybeSingle();
  }).then(function(res){
    if(!res || res.error) return;
    var valeur = res.data && res.data.value;
    // Plus de ligne : le back-office est revenu au mur par defaut. On oublie
    // le cache, sinon ce navigateur garderait l'ancienne liste pour toujours.
    if(!valeur){
      try { localStorage.removeItem('tc-' + TC_MUR_CLE); } catch(e){}
      return;
    }
    var conf;
    try { conf = JSON.parse(valeur); } catch(e){ return; }
    if(!tcMurListe(conf, tcMurTuiles().length)) return;
    try { localStorage.setItem('tc-' + TC_MUR_CLE, valeur); } catch(e){}
    // ET SEULEMENT SI LE MUR N'EST PAS ENCORE A L'ECRAN. Cette condition est
    // nouvelle, et c'est elle qui supprime le dernier cas ou le mur se
    // refaisait sous les yeux du visiteur : premiere visite, le mur par defaut
    // deja peint, et la liste du back-office qui arrivait du reseau par-dessus.
    // Quand la base repond en quelques centaines de millisecondes, le mur est
    // encore masque et c'est bien le mur du back-office qui apparait ; quand
    // elle est plus lente, la liste est simplement mise de cote pour la visite
    // suivante, comme le disait deja le commentaire en tete de section.
    if(!_murApplique && !_murDevoile){
      if(tcMurAppliquer(conf)){
        // L'attente de la couche 2 a porte ses fruits : on la clot ici sans
        // devoiler, puisque l'appel qui suit s'en charge avec les bons visages.
        if(_murAttenteReseau !== null){ clearTimeout(_murAttenteReseau); _murAttenteReseau = null; }
        tcMurPreparerDevoilement();
      }
    }
  }).catch(function(){}).then(function(){
    // Toute autre issue (erreur, pas de liste, liste inutilisable) : on
    // devoile le mur par defaut sans attendre la fin du delai.
    tcMurFinAttenteReseau();
  });
})();

// enFondu = true quand le visiteur vient de cliquer sur « Explorer l'index » :
// l'accueil s'efface alors AU-DESSUS de l'index, deja en place dessous. Dans
// tous les autres cas il n'a jamais ete a l'ecran, il n'y a rien a effacer.
function enterSite(enFondu){
  var splash = document.getElementById('splash');
  if(enFondu){
    splash.classList.add('splash-part');
    setTimeout(function(){
      splash.classList.add('hidden');
      splash.classList.remove('splash-part');
    }, 560);
  } else {
    splash.classList.add('hidden');
  }
  document.getElementById('main-wrapper').classList.add('visible');
  // Reserve la place de la barre de defilement (cf. « tc-entre », style.css).
  document.documentElement.classList.add('tc-entre');
  sessionStorage.setItem('tc-entered','1');
  // L'adresse prime sur la derniere page visitee : ouvrir un lien
  // « #statistiques » dans un onglet neuf doit mener aux Statistiques (A-107).
  var depuisAdresse = tcPageDeLAdresse();
  if(depuisAdresse === 'profil'){
    var _h = (location.hash||'').replace(/^#/,'');
    if(_h.indexOf('profil/') === 0) sessionStorage.setItem('tc-profil', decodeURIComponent(_h.slice(7)));
  }
  if(!depuisAdresse) history.replaceState({entered:true},'');
  var cible = depuisAdresse || sessionStorage.getItem('tc-page') || 'index';
  setTimeout(function(){
    navigate(cible, !!depuisAdresse);
    document.documentElement.classList.remove('tc-attente-page');
    if(depuisAdresse === 'profil' && DATA){
      var n = sessionStorage.getItem('tc-profil');
      if(n) renderProfil(n);
    }
    tcRestaurerFicheDepuisAdresse();
  },0);
}

function init(){
  // La lettre ou l'on etait, si l'on recharge la page ou si l'on revient du jeu.
  var _lettre=null;
  try{ _lettre=sessionStorage.getItem('tc-lettre'); }catch(e){}
  if(_lettre&&getLetterData(_lettre).length)currentLetter=_lettre;
  buildAlpha();selectLetter(currentLetter);
  var _savedPage=sessionStorage.getItem('tc-page');
  if(_savedPage==='statistiques'){renderStatistiques();}
  // Arrive par un lien « #hommages » avant les donnees : la section affichait
  // « Chargement… », c'est maintenant qu'elle peut montrer ses portraits.
  if(_savedPage==='actualites'&&ACTU_TAB_SELECTED==='hommages'){renderHommages();}
  // renderProfil is called after CONTRIB_DATA loads in the sbAuth block
}

// toTitleCase, escapeHtml, formatContribNamePlain, getAvatarFilename,
// getInitiales, formatContribName → définis dans utils.js

function formatNom(nom,noBold){
  // Le suffixe d'unicité d'un homonyme (« CLARK (II), Larry ») ne veut rien
  // dire pour un lecteur : il n'existe que pour garder la colonne « nom »
  // unique en base. Il disparaît ici, donc de TOUS les affichages du site
  // d'un coup. Ce qui distingue vraiment deux homonymes — l'année de
  // naissance — est ajouté par formatNomQualifie, là où les dates ne sont
  // pas déjà affichées à côté.
  nom=tcNomNu(nom);
  if(nom.includes(' & ')){
    var parts=nom.split(' & ');
    var hasComma=parts.some(function(p){return p.includes(',');});
    return parts.map(function(p){
      if(p.includes(',')){var i=p.indexOf(',');return noBold?escapeHtml(p):'<b>'+escapeHtml(p.slice(0,i))+'</b>'+escapeHtml(p.slice(i));}
      if(hasComma) return escapeHtml(p);
      return noBold?escapeHtml(p):'<b>'+escapeHtml(p)+'</b>';
    }).join(' & ');
  }
  if(nom.includes(',')){var i=nom.indexOf(',');return noBold?escapeHtml(nom):'<b>'+escapeHtml(nom.slice(0,i))+'</b>'+escapeHtml(nom.slice(i));}
  return noBold?escapeHtml(nom):'<b>'+escapeHtml(nom)+'</b>';
}

// ── HOMONYMES : CE QUI LES DISTINGUE À L'ÉCRAN ────────────────────────────
// Le suffixe d'unicité retiré, deux homonymes s'afficheraient à l'identique.
// Là où le nom paraît SEUL — le fil d'actualités, le classement, la liste de
// ses propositions —, on lui accole donc l'année de naissance, qui est déjà
// dans les données et qui, elle, dit quelque chose : « Larry CLARK 1943 » et
// « Larry CLARK 1948 ». Ailleurs — l'index, la fiche, les hommages — les
// dates figurent déjà à côté du nom : rien à ajouter.
//
// Le qualifiant n'apparaît QUE s'il y a vraiment homonymie. Sur les 3 728
// fiches de l'index, un seul nom est aujourd'hui porté deux fois.
var _TC_IDX_HOMONYMES = null;
function tcIndexHomonymes(){
  if(_TC_IDX_HOMONYMES) return _TC_IDX_HOMONYMES;
  if(!DATA || !DATA.cineastes) return null;
  var par = {};
  DATA.cineastes.forEach(function(c){
    var cle = normStr(tcNomNu(c.nom));
    if(!par[cle]) par[cle] = [];
    par[cle].push(c);
  });
  _TC_IDX_HOMONYMES = par;
  return par;
}

// L'année qui distingue ce cinéaste de son homonyme, ou '' s'il n'en a pas.
// `nom` est le nom COMPLET tel qu'il est en base, suffixe compris.
function tcQualifiantHomonyme(nom){
  var par = tcIndexHomonymes();
  if(!par || typeof nom !== 'string') return '';
  var liste = par[normStr(tcNomNu(nom))];
  if(!liste || liste.length < 2) return '';
  var c = null;
  for(var i=0;i<liste.length;i++){ if(liste[i].nom === nom){ c = liste[i]; break; } }
  if(!c) return '';
  // Un duo range ses naissances dans un tableau : on prend celle du premier
  // membre, comme partout ailleurs. Une naissance notée « ? » ne qualifie
  // personne — « CLARK (?), Larry » ne distinguerait pas deux fiches : on la
  // traite donc comme une absence, et le suffixe prend le relais ci-dessous.
  var n = tcAnneeNombre(Array.isArray(c.naissance) ? c.naissance[0] : c.naissance);
  if(n) return String(n);
  // Sans année renseignée, on retombe sur le suffixe lui-même : deux fiches
  // ne doivent JAMAIS être impossibles à distinguer à l'écran.
  return tcSuffixeHomonyme(nom);
}

// formatNom, plus le qualifiant quand il y a homonymie.
function formatNomQualifie(nom,noBold){
  var html = formatNom(nom,noBold);
  var q = tcQualifiantHomonyme(nom);
  return q ? (html + '<span class="c-homonyme">' + escapeHtml(q) + '</span>') : html;
}

// Infobulle d'un lien construit à partir d'un nom écrit en TEXTE LIBRE (un
// favori, une liste importée), quand ce nom est porté par deux cinéastes.
// Le lien mène à la fiche enregistrée sous ce nom EXACT — règle stable, et
// c'est déjà ce que faisait tcResoudreCineaste — mais le lecteur est averti
// que l'autre existe, au lieu d'ignorer qu'un choix a été fait pour lui.
// Rend '' dès qu'il n'y a pas d'homonymie, c'est-à-dire presque toujours.
function tcTitreHomonyme(cible){
  var par = tcIndexHomonymes();
  if(!par || typeof cible !== 'string') return '';
  var liste = par[normStr(tcNomNu(cible))];
  if(!liste || liste.length < 2) return '';
  return t('homonyme_avertissement', String(liste.length));
}
// ── Décès sans date connue : « après 1986 » ───────────────────────
// La colonne « deces » de la table cineastes est un jsonb : elle accepte donc,
// à la place d'une année, un texte — pour un cinéaste dont on sait seulement
// qu'il vivait encore à telle date. Les graphies « après 1986 »,
// « apres 1986 », « after 1986 » et « >1986 » sont reconnues — ce qu'on
// écrit en base reste lisible par un humain — et l'affichage suit ensuite la
// langue du site. Pour un duo, « deces » est un tableau : chaque membre est
// traité séparément, exactement comme pour les années.
// Deux conséquences, voulues : ces cinéastes ne remontent jamais dans les
// Hommages (la page retient « deces === année choisie », qu'un texte
// ne peut pas satisfaire), et le comptage « en activité / disparus »
// continue de ne lire que « vivant » — c'est donc cette colonne, et elle
// seule, qui dit où ranger le cinéaste.
function tcDecesApres(d){
  if(typeof d!=='string')return null;
  var m=d.trim().match(/^(?:apr[eè]s|after|>)\s*(\d{3,4})$/i);
  return m?m[1]:null;
}
// Valeur de décès prête à être insérée dans la page. Un texte venu de la base
// est échappé : c'est la seule de ces trois valeurs qui soit libre, les
// années restant des nombres.
function tcFormatDeces(d){
  var apres=tcDecesApres(d);
  if(apres)return escapeHtml(t('date_deces_apres',apres));
  return (typeof d==='string')?escapeHtml(d):String(d);
}
// ── « ? » : UNE ANNÉE QUI S'AFFICHE MAIS NE SE CALCULE PAS ───────────────
// Le back-office peut écrire « ? » dans l'année de naissance ou de décès
// d'une fiche, pour dire que la date est introuvable et non qu'elle n'a pas
// été cherchée (cf. ficheAdmAnnee, admin.js). Les colonnes `naissance` et
// `deces` étant du jsonb, la valeur arrive ici telle quelle, en chaîne.
//
// À L'AFFICHAGE, ELLE N'A BESOIN DE RIEN : formatDateSimple la recopie comme
// elle recopierait un nombre, et donne « ?–1983 » ou « 1913–? ». Mais partout
// où une année sert à CALCULER — trier du plus vieux au plus jeune, départager
// deux homonymes —, « ? » n'est pas un nombre et ne doit pas s'y glisser :
// un tri le comparerait à des entiers, un Math.min rendrait NaN, et le
// qualifiant d'homonyme afficherait « CLARK (?), Larry ». Cette fonction est
// le passage obligé de ces usages-là : une année, ou rien.
function tcAnneeNombre(v){
  return (typeof v === 'number' && isFinite(v)) ? v : null;
}
function formatDateSimple(n,d,v){
  if(!n)return '';if(d)return n+'\u2013'+tcFormatDeces(d);if(v)return String(n);return String(n);
}
function formatDates(c){
  if(c.duo&&Array.isArray(c.naissance)){
    var d1=formatDateSimple(c.naissance[0],Array.isArray(c.deces)?c.deces[0]:null,Array.isArray(c.vivant)?c.vivant[0]:null);
    var d2=formatDateSimple(c.naissance[1],Array.isArray(c.deces)?c.deces[1]:null,Array.isArray(c.vivant)?c.vivant[1]:null);
    if(d1||d2)return(d1||'?')+'\u2002/\u2002'+(d2||'?');return '';
  }
  return formatDateSimple(c.naissance,c.deces,c.vivant);
}

function navigateProfil(name){
  sessionStorage.setItem('tc-profil',name);
  history.pushState({page:'profil',profil:name},'','#profil/'+encodeURIComponent(name));
  navigate('profil',true);
  renderProfil(name);
}

var _profilCineasteAll=false,_profilFilmsAll=false,_currentContribData=null,_currentProfilName=null;

function parseFilmStr(s){
  // Cas plage d'années : TITRE (REAL, AAAA-AA) ou (REAL, AAAA-AAAA)
  var m2=s.match(/^(.*?)\s*\(([^,()]+),\s*(\d{4})[\-\u2013](\d{2,4})\)\s*$/);
  if(m2){
    var debut=m2[3];var fin=m2[4];
    if(fin.length===2)fin=debut.slice(0,2)+fin;
    return{titre:m2[1].trim(),realisateur:m2[2].trim(),annee:debut+'\u2013'+fin};
  }
  // Cas sans virgule avant année avec plage: TITRE (REAL AAAA-AA)
  var m3=s.match(/^(.*?)\s*\(([^()]+?)\s+(\d{4})[\-\u2013](\d{2,4})\)\s*$/);
  if(m3){
    debut=m3[3];fin=m3[4];
    if(fin.length===2)fin=debut.slice(0,2)+fin;
    return{titre:m3[1].trim(),realisateur:m3[2].trim(),annee:debut+'\u2013'+fin};
  }
  // Cas avec parenthèses dans le titre : HISTOIRE(S) DU CINEMA (GODARD, 1988-98)
  var m5=s.match(/^(.*\))\s*\(([^,()]+),\s*(\d{4})[\-\u2013](\d{2,4})\)\s*$/);
  if(m5){
    debut=m5[3];fin=m5[4];
    if(fin.length===2)fin=debut.slice(0,2)+fin;
    return{titre:m5[1].trim(),realisateur:m5[2].trim(),annee:debut+'\u2013'+fin};
  }
  var m6=s.match(/^(.*\))\s*\(([^,()]+),\s*(\d{4})\)\s*$/);
  if(m6)return{titre:m6[1].trim(),realisateur:m6[2].trim(),annee:m6[3]};
  // Cas standard : TITRE (REALISATEUR, ANNEE)
  var m=s.match(/^(.*?)\s*\(([^,()]+),\s*(\d{4})\)\s*$/);
  if(m)return{titre:m[1].trim(),realisateur:m[2].trim(),annee:m[3]};
  // Cas sans année : TITRE (REALISATEUR)
  var m4=s.match(/^(.*?)\s*\(([^,()\\.\\d]+)\)\s*$/);
  if(m4)return{titre:m4[1].trim(),realisateur:m4[2].trim(),annee:''};
  return{titre:s,realisateur:'',annee:''};
}

function formatFavName(f){
  // "Mizoguchi, Kenji" → "Kenji Mizoguchi"
  if(f.indexOf(',')!==-1){
    var p=f.split(',');
    return p.slice(1).join(',').trim()+' '+p[0].trim();
  }
  return f;
}

function buildPortraitSrc(f){
  var particles=['De','Van','von','Von','Du','du','Di','di','Da','da','Le','La','del','Del','Della','lo','Lo'];
  // Un cinephile ecrit ses favoris librement : « Straub/Huillet »,
  // « Reis & Cordeiro », « Gianikian & Ricci Lucchi »... Cette vignette
  // n'affiche qu'un seul portrait : on retient le premier des deux noms,
  // quel que soit le separateur. C'est ce que faisaient les trois exceptions
  // ecrites en dur ici — elles ne servaient qu'a cela.
  var normalized=f.split(/\s*[\/&]\s*/)[0].trim() || f;
  var prenom='';
  if(f.indexOf(',')!==-1){
    var p=f.split(',');normalized=p[0].trim();prenom=p.slice(1).join(',').trim();
  }
  var parts=normalized.split(' ');
  var last=parts[parts.length-1];
  var secondLast=parts.length>1?parts[parts.length-2]:'';
  var lastName=particles.indexOf(secondLast)!==-1?secondLast+' '+last:last;
  if(!prenom&&f.indexOf(',')===-1){
    // FAVORIS est au format "Prénom Nom" (pas "Nom, Prénom") : le prénom est
    // tout ce qui précède le nom de famille détecté ci-dessus.
    var beforeLast=parts.slice(0,parts.length-(lastName===last?1:2));
    prenom=beforeLast.join(' ').trim();
  }
  var candidates=['portraits/portrait-'+lastName+'.jpg'];
  if(prenom) candidates.push('portraits/portrait-'+lastName+', '+prenom+'.jpg');
  return{candidates:candidates,initials:lastName.charAt(0)};
}

// Photo TMDB d'un cinéaste de l'index, prête à être posée dans un <img>
// (ou null s'il n'en a pas). Sert de DERNIER recours aux vignettes qui ne
// cherchaient jusqu'ici que dans /portraits : le portrait local garde la
// priorite, rien ne change pour les cineastes qui en ont un.
// Un duo porte deux chemins : on retient le premier disponible, une
// vignette ronde n'affichant de toute facon qu'un seul visage.
function tcPhotoTmdbUrl(nomIndex,size){
  if(!nomIndex||!DATA||!DATA.cineastes)return null;
  var c=DATA.cineastes.find(function(x){return x.nom===nomIndex;});
  var p=c&&c.photo_tmdb;
  if(Array.isArray(p))p=p[0]||p[1]||null;
  return p?'https://image.tmdb.org/t/p/w'+size+p:null;
}

// ── RÉSOLUTION D'UN NOM DE CINÉASTE (profil cinéphile) ─────────────
var _TC_IDX_NOMS = null;
function tcJetonsNom(nom){
  if(!nom) return [];
  var mots = normStr(String(nom)).replace(/[^a-z0-9]+/g, ' ').split(' ');
  var vus = {}, out = [];
  for(var i=0;i<mots.length;i++){
    var m = mots[i];
    if(m.length > 1 && !vus[m]){ vus[m] = 1; out.push(m); }
  }
  return out.sort();
}
function tcIndexNoms(){
  if(_TC_IDX_NOMS) return _TC_IDX_NOMS;
  if(!DATA || !DATA.cineastes) return null;
  var parSig = {};
  DATA.cineastes.forEach(function(c){
    var cle = tcJetonsNom(c.nom).join('|');
    if(!cle) return;
    if(!parSig[cle]) parSig[cle] = [];
    if(parSig[cle].indexOf(c.nom) === -1) parSig[cle].push(c.nom);
  });
  _TC_IDX_NOMS = { parSig: parSig, cles: Object.keys(parSig) };
  return _TC_IDX_NOMS;
}
// Duos connus dont le nom en base ("NOM & NOM") ne porte que les patronymes :
// la correspondance generique ne peut pas les retrouver a partir d'un favori
// ecrit "Jean-Marie STRAUB & Daniele HUILLET", qui apporte en plus les prenoms.
//
// Ces paires etaient des expressions regulieres appliquees a la chaine brute.
// C'etait dangereux : /reis/ reconnait aussi REISZ, REISNER, BREISTEIN et
// STREISAND, tous presents dans votre base. On compare desormais des JETONS
// entiers, produits par tcJetonsNom (accents et ponctuation deja normalises) :
// "reisz" n'est plus "reis". Cf. audit A-18.
var TC_DUOS_CONNUS = [['straub','huillet'], ['reis','cordeiro'], ['powell','pressburger']];

// exigerLesDeux = true  : les deux patronymes doivent figurer dans la saisie.
// exigerLesDeux = false : un seul suffit. Ce second mode n'est utilise qu'en
// DERNIER RECOURS, apres l'echec de la resolution generique, pour ne jamais
// detourner un cineaste solo vers la fiche du duo.
function tcResoudreCineasteDuo(saisie, exigerLesDeux){
  if(!DATA || !DATA.cineastes) return null;
  var jetons = tcJetonsNom(saisie);
  if(!jetons.length) return null;
  for(var d=0; d<TC_DUOS_CONNUS.length; d++){
    var n1 = TC_DUOS_CONNUS[d][0], n2 = TC_DUOS_CONNUS[d][1];
    var a = jetons.indexOf(n1) !== -1, b = jetons.indexOf(n2) !== -1;
    if(exigerLesDeux ? (a && b) : (a || b)){
      // On ne retient la fiche du duo que si elle est unique. Deux fiches
      // correspondantes = ambiguite, et on s'abstient, comme partout ailleurs.
      var trouves = DATA.cineastes.filter(function(c){
        var jc = tcJetonsNom(c.nom);
        return jc.indexOf(n1) !== -1 && jc.indexOf(n2) !== -1;
      });
      if(trouves.length === 1) return trouves[0].nom;
    }
  }
  return null;
}
function tcResoudreCineaste(saisie){
  // 1. Le duo cite en entier : prioritaire, car la resolution generique
  //    echoue sur "Jean-Marie STRAUB & Daniele HUILLET" (prenoms en trop).
  var duo = tcResoudreCineasteDuo(saisie, true);
  if(duo) return duo;
  // Tout autre duo « NOM1 & NOM2 », cité avec ses prénoms et dans un ordre ou
  // dans l'autre.
  var court = tcDuoCourt(saisie);
  if(court){
    var envers = court.split(' & ').reverse().join(' & ');
    var fiche = tcFicheParNom(court) || tcFicheParNom(envers);
    if(fiche) return fiche.nom;
  }
  var idx = tcIndexNoms();
  if(!idx) return null;
  var jetons = tcJetonsNom(saisie);
  if(!jetons.length) return null;
  var cle = jetons.join('|');
  if(idx.parSig[cle] && idx.parSig[cle].length === 1) return idx.parSig[cle][0];
  var candidats = [], k, i;
  for(i=0;i<idx.cles.length;i++){
    k = idx.cles[i];
    var sig = k.split('|'), tous = true;
    for(var j=0;j<jetons.length;j++){
      if(sig.indexOf(jetons[j]) === -1){ tous = false; break; }
    }
    if(tous){
      var l = idx.parSig[k];
      for(var n=0;n<l.length;n++){
        if(candidats.indexOf(l[n]) === -1) candidats.push(l[n]);
      }
      if(candidats.length > 1) return null;
    }
  }
  if(candidats.length === 1) return candidats[0];
  // 3. Dernier recours : un seul membre d'un duo connu. On n'arrive ici que
  //    si AUCUN cineaste de la base ne correspond a la saisie, donc sans
  //    risque de detourner un solo. "Jean-Marie Straub" mene desormais a la
  //    fiche STRAUB & HUILLET au lieu de n'etre pas cliquable. Cf. A-18.
  return tcResoudreCineasteDuo(saisie, false);
}
function tcOuvrirFicheParNom(nom){
  if(!DATA || !nom) return;
  var c = DATA.cineastes.find(function(x){ return x.nom === nom; });
  if(c) openFiche(c);
}

// ── UN PORTRAIT, LE MÊME PARTOUT ──────────────────────────────────
// Rectangle 4/5 en noir et blanc, l'initiale gravée dessous : elle ne se voit
// que si aucune photo n'est disponible. C'est le portrait de « Mes tops ».
var _tcFichesParNom=null,_tcFichesSource=null;
function tcFicheParNom(nom){
  if(!nom||!DATA||!DATA.cineastes)return null;
  if(_tcFichesSource!==DATA.cineastes){
    _tcFichesSource=DATA.cineastes;_tcFichesParNom=new Map();
    DATA.cineastes.forEach(function(c){_tcFichesParNom.set(c.nom,c);});
  }
  return _tcFichesParNom.get(nom)||null;
}
function tcPortraitMurHtml(nom,taille){
  var c=tcFicheParNom(nom);
  return '<span class="mt-portrait" data-initiale="'+escapeHtml(String(nom).charAt(0).toUpperCase())+'">'
    +buildPhotoHtml(c&&c.photo_tmdb,'mt-photo',taille||185,nom)+'</span>';
}
// Le portrait d'un favori. Un duo n'y montre qu'UNE photo, la même que dans
// « Mon profil » (cf. makeLocalAvatar, submit.js) : le portrait du dépôt du
// premier membre, sinon du second, sinon la première photo TMDB.
function tcPortraitFavoriHtml(saisie,cible,taille){
  // Deux noms cités ensemble mais sans fiche commune : la photo du premier
  // reconnu, comme dans « Mon profil ».
  if(!cible){
    var membres=saisie.split(/\s*[&\/]\s*/);
    if(membres.length===2)cible=tcResoudreCineaste(membres[0])||tcResoudreCineaste(membres[1]);
  }
  if(!cible)return '<span class="mt-portrait" data-initiale="'+escapeHtml(tcInitialeSaisie(saisie))+'"></span>';
  var duo=tcLocalPortraitDuoCandidates(cible);
  if(!duo)return tcPortraitMurHtml(cible,taille);
  var tmdb=tcPhotoTmdbUrl(cible,taille);
  return '<span class="mt-portrait" data-initiale="'+escapeHtml(cible.charAt(0).toUpperCase())+'">'
    +tcPortraitLocalHtml(duo[0].concat(duo[1],tmdb?[tmdb]:[]),'mt-photo')+'</span>';
}
// La saisie d'un cinéphile est libre : on montre la fiche reconnue, et à
// défaut le nom tel qu'il l'a écrit, sans lien.
function tcVignetteSaisieHtml(saisie,affiche,taille,meta){
  var cible=tcResoudreCineaste(saisie);
  var dedans=tcPortraitFavoriHtml(saisie,cible,taille)
    +'<span class="mt-vignette-nom">'+escapeHtml(affiche)+'</span>'
    +(meta?'<span class="mt-vignette-meta">'+meta+'</span>':'');
  if(!cible)return '<span class="mt-vignette is-sans-fiche">'+dedans+'</span>';
  var hom=tcTitreHomonyme(cible);
  return '<button type="button" class="mt-vignette" data-action="portrait-fiche" data-cineaste="'+escapeHtml(cible)+'"'
    +(hom?' title="'+escapeHtml(hom)+'"':'')+'>'+dedans+'</button>';
}
function tcInitialeSaisie(s){ return buildPortraitSrc(s).initials.toUpperCase(); }
function tcCablerPortraits(racine){
  wirePortraitFallbacks(racine);
  racine.querySelectorAll('img.mt-photo:not(.photo-portrait-fallback)').forEach(function(img){
    img.addEventListener('error',function(){
      var vide=document.createElement('div');vide.className='mt-photo mt-photo-empty';img.replaceWith(vide);
    });
  });
}

// ── LES ONGLETS DU PROFIL PUBLIC ──────────────────────────────────
// Un onglet sans contenu n'est pas proposé.
var PF_PANNEAUX={
  cineastes:null,
  films:['profil-films-coeur-block','profil-films-autres-block'],
  presentation:['profil-presentation-block'],
  portrait:['profil-portrait-block']
};
function tcOuvrirOngletProfilPublic(nom){
  document.querySelectorAll('[data-pf-onglet]').forEach(function(b){
    var actif=b.getAttribute('data-pf-onglet')===nom;
    b.classList.toggle('active',actif);
    b.setAttribute('aria-selected',actif?'true':'false');
  });
  document.querySelectorAll('[data-pf-panneau]').forEach(function(p){
    p.classList.toggle('active',p.getAttribute('data-pf-panneau')===nom);
  });
}
function tcMajOngletsProfilPublic(){
  Object.keys(PF_PANNEAUX).forEach(function(nom){
    var ids=PF_PANNEAUX[nom];
    var plein=!ids||ids.some(function(id){
      var el=document.getElementById(id);return el&&el.style.display!=='none';
    });
    var btn=document.querySelector('[data-pf-onglet="'+nom+'"]');
    btn.hidden=!plein;
    if(!plein&&btn.classList.contains('active'))tcOuvrirOngletProfilPublic('cineastes');
  });
}

function renderProfilFavs(favs){
  var grid=document.getElementById('profil-favs-grid');grid.innerHTML='';
  if(!favs.length){grid.innerHTML='<div class="empty-msg">'+escapeHtml(tcTexte('profil_aucun_fav','Aucun cinéaste favori renseigné'))+'</div>';return}
  grid.innerHTML=favs.map(function(f){return tcVignetteSaisieHtml(f,formatFavName(f),300);}).join('');
  tcCablerPortraits(grid);
}

function normalizeAutreNom(n){
  var court=tcDuoCourt(n);
  if(!court)return n;
  // Les deux noms dans l'ordre de la fiche, quand elle existe.
  var cible=tcResoudreCineaste(n);
  return cible&&cible.indexOf(' & ')!==-1&&cible.indexOf(',')===-1?cible:court;
}
function formatAutreNom(n){
  n=normalizeAutreNom(n);
  // Convertir "NOM, Prénom" → "Prénom NOM"
  var idx=n.indexOf(',');
  if(idx!==-1){
    var last=n.slice(0,idx).trim();
    var first=n.slice(idx+1).trim();
    return first?first+' '+last:last;
  }
  return n;
}
var PF_AUTRES_MAX=24;
function renderAutresCineaste(list,showAll){
  var el=document.getElementById('profil-autres-cineaste');
  var btn=document.getElementById('profil-autres-cineaste-btn');
  var shown=showAll?list:list.slice(0,PF_AUTRES_MAX);
  el.innerHTML=shown.map(function(n){return tcVignetteSaisieHtml(n,formatAutreNom(n),185);}).join('');
  tcCablerPortraits(el);
  if(list.length<=PF_AUTRES_MAX){btn.style.display='none';}
  else{btn.style.display='inline-flex';btn.textContent=showAll?t('voir_moins_btn'):t('voir_plus_btn',list.length-PF_AUTRES_MAX);}
}

function renderFilmsBlock(elId,list,showAll,limit,btnId){
  var el=document.getElementById(elId);
  var btn=document.getElementById(btnId);
  var shown=showAll?list:list.slice(0,limit);
  el.innerHTML=shown.map(function(s){
    var f=parseFilmStr(s);
    var info=escapeHtml(f.realisateur)+(f.annee?', '+escapeHtml(f.annee):'');
    return'<div class="profil-film-item"><div class="profil-film-titre">'+escapeHtml(f.titre)+'</div>'+(info?'<div class="profil-film-info">'+info+'</div>':'')+'</div>';
  }).join('');
  if(list.length<=limit){btn.style.display='none';}
  else{btn.style.display='inline-flex';btn.textContent=showAll?t('voir_moins_btn'):t('voir_plus_btn',list.length-limit);}
}

function toggleVoirPlus(type){
  if(type==='cineaste'){
    _profilCineasteAll=!_profilCineasteAll;
    renderAutresCineaste(_currentContribData.cineaste_autres,_profilCineasteAll);
  } else {
    _profilFilmsAll=!_profilFilmsAll;
    renderFilmsBlock('profil-films-autres',_currentContribData.film_autres,_profilFilmsAll,6,'profil-films-autres-btn');
  }
}

// ── LES BOUTONS SOUS « LISTE DES TOPS » ───────────────────────────
//
// Le telechargement Word/PDF n'etait propose qu'au cinephile lui-meme. Il l'est
// desormais aussi aux autres, sur le profil de qui a coche « autoriser le
// telechargement de mes tops » dans Mon profil > Confidentialite. La decision
// se prend dans tcExportTopsPossible (tops-export.js), qui lit ce reglage.
//
// Les reglages publics arrivent par une requete a part, qui peut repondre APRES
// l'affichage d'un profil : tcRafraichirBoutonsExport rejoue alors cette seule
// ligne de boutons, sans rien reconstruire d'autre.
function tcBoutonsListeTopsHtml(name){
  var exportHtml=(typeof tcExportTopsPossible==='function'&&tcExportTopsPossible(name))
    ? '<button class="profil-liste-tops-btn" data-exp-format="docx" data-i18n="exp_word">'+t('exp_word')+'</button>'
      +'<button class="profil-liste-tops-btn" data-exp-format="pdf" data-i18n="exp_pdf">'+t('exp_pdf')+'</button>'
    : '';
  return '<button class="profil-liste-tops-btn" data-imp-name="'+escapeHtml(name)+'">'+t('liste_des_tops')+'</button>'+exportHtml;
}
function tcRafraichirBoutonsExport(){
  var wrap=document.getElementById('profil-liste-tops-wrap');
  if(!wrap||wrap.style.display==='none'||!_currentProfilName)return;
  wrap.innerHTML=tcBoutonsListeTopsHtml(_currentProfilName);
}

function renderProfil(name){
  _currentProfilName=name;
  // Reset avatarToken to cancel any in-flight image loads from a previous profile
  var _av=document.getElementById('profil-avatar');
  if(_av)_av.dataset.avatarToken='';
  var cin=DATA.cineastes.filter(function(c){return c.tops_contributeurs&&c.tops_contributeurs.indexOf(name)!==-1});
  var nameEl=document.getElementById('profil-name');
  nameEl.innerHTML=formatContribName(name);
  nameEl.style.fontSize='';
  for(var fs=40;fs>=18;fs--){nameEl.style.fontSize=fs+'px';if(nameEl.scrollWidth<=nameEl.offsetWidth)break;}
  var imp=IMPORTED_COUNTS[name]||{tops:0,films:0};
  var statHtml='<span>'+t('tops_postes',imp.tops)+'</span>'
    +'<span style="opacity:.5"> &nbsp;·&nbsp; </span>'
    +'<span>'+t('films_dans_tops',imp.films)+'</span>';
  document.getElementById('profil-stat').innerHTML=statHtml;
  var listeTopsWrap=document.getElementById('profil-liste-tops-wrap');
  if(imp.tops>0){
    listeTopsWrap.style.display='';
    listeTopsWrap.innerHTML=tcBoutonsListeTopsHtml(name);
  } else {
    listeTopsWrap.style.display='none';
    listeTopsWrap.innerHTML='';
  }
  _profilCineasteAll=false;_profilFilmsAll=false;

  var contrib=null;
  for(var i=0;i<CONTRIB_DATA.length;i++){if(CONTRIB_DATA[i].json_name===name){contrib=CONTRIB_DATA[i];break}}
  _currentContribData=contrib||{cineaste_coeur:[],cineaste_autres:[],film_coeur:[],film_autres:[],presentation:null};

  var adminBadge=document.getElementById('profil-admin-badge');
  if(adminBadge)adminBadge.style.display=(contrib&&contrib.is_admin)?'inline-block':'none';

  var avatarEl=document.getElementById('profil-avatar');
  if(avatarEl){
    avatarEl.innerHTML='';avatarEl.textContent=getInitiales(name);
    var avatarUrl=_currentContribData.avatar_url||AVATAR_URLS[name];
    if(avatarUrl){
      // Estampiller le chargement pour ignorer les réponses tardives d'un profil précédent
      var loadToken=Date.now();
      avatarEl.dataset.avatarToken=loadToken;
      var img=new Image();
      img.onload=function(){
        var el=document.getElementById('profil-avatar');
        if(el&&String(el.dataset.avatarToken)===String(loadToken)){
          var imgEl=document.createElement('img');imgEl.src=avatarUrl;imgEl.alt=escapeHtml(name);
          el.innerHTML='';el.appendChild(imgEl);
        }
      };
      img.src=avatarUrl;
    }
  }

  renderProfilFavs(FAVORIS[name]||[]);

  var autresBlock=document.getElementById('profil-autres-cineaste-block');
  if(_currentContribData.cineaste_autres&&_currentContribData.cineaste_autres.length){
    autresBlock.style.display='';
    var titreAutres=autresBlock.querySelector('.profil-section-title');
    if(titreAutres){titreAutres.textContent=t('profil_autres_cin');}
    renderAutresCineaste(_currentContribData.cineaste_autres,false);
  } else {autresBlock.style.display='none';}

  var filmsCoeurBlock=document.getElementById('profil-films-coeur-block');
  if(_currentContribData.film_coeur&&_currentContribData.film_coeur.length){
    filmsCoeurBlock.style.display='';
    var elFC=document.getElementById('profil-films-coeur');
    elFC.innerHTML=_currentContribData.film_coeur.map(function(s){
      var f=parseFilmStr(s);var info=escapeHtml(f.realisateur)+(f.annee?', '+escapeHtml(f.annee):'');
      return'<div class="profil-film-item"><div class="profil-film-titre">'+escapeHtml(f.titre)+'</div>'+(info?'<div class="profil-film-info">'+info+'</div>':'')+'</div>';
    }).join('');
  } else {filmsCoeurBlock.style.display='none';}

  var filmsAutresBlock=document.getElementById('profil-films-autres-block');
  if(_currentContribData.film_autres&&_currentContribData.film_autres.length){
    filmsAutresBlock.style.display='';
    renderFilmsBlock('profil-films-autres',_currentContribData.film_autres,false,6,'profil-films-autres-btn');
  } else {filmsAutresBlock.style.display='none';}

  var presBlock=document.getElementById('profil-presentation-block');
  if(_currentContribData.presentation){
    presBlock.style.display='';
    document.getElementById('profil-presentation-text').innerHTML=formatPresentation(_currentContribData.presentation);
  } else {presBlock.style.display='none';}

  tcOuvrirOngletProfilPublic('cineastes');
  tcMajOngletsProfilPublic();

  // Le portrait statistique depouille les films un par un : il attend donc
  // que les listes soient arrivees. Tout le reste du profil est deja affiche.
  if(tcFilmsCinephileCharges(name)){
    renderProfilPortrait(name,cin);
  } else {
    var _blocPortrait=document.getElementById('profil-portrait-block');
    if(_blocPortrait)_blocPortrait.style.display='none';
    var _jetonPortrait=++_tcPortraitToken;
    tcChargerFilmsDuCinephile(name).then(function(){
      // Un autre profil a pu etre ouvert entre-temps : ne rien ecraser.
      if(_jetonPortrait===_tcPortraitToken)renderProfilPortrait(name,cin);
    }).catch(function(){
      if(_jetonPortrait===_tcPortraitToken)renderProfilPortrait(name,cin);
    });
  }

  tcRefreshOnlineBadges();
}

// ── PORTRAIT CINÉPHILE (section statistique du profil) ─────────
// Récupère la liste { cineaste, films:[{titre,annee}] } des tops d'un cinéphile,
// en réutilisant les mêmes sources que le panneau des tops importés.
function tcContribItems(name){
  var rawTops=name==='MATHIEU MUZARD'?MUZARD_TOPS:(name==='KARINE CNUDDE'?CNUDDE_TOPS:null);
  if(rawTops){
    return rawTops.map(function(top){return{cineaste:top.cineaste,films:top.films||[]};});
  }
  if(SUPABASE_TOPS[name]){
    return Object.keys(SUPABASE_TOPS[name]).map(function(cinNom){
      return{cineaste:cinNom,films:SUPABASE_TOPS[name][cinNom]||[]};
    });
  }
  return [];
}

// Normalise une année de film en entier plausible (ou null).
function tcFilmYear(f){
  var y=parseInt(f&&f.annee,10);
  if(isNaN(y)||y<1870||y>2035)return null;
  return y;
}

// ── LES CHIFFRES DU PORTRAIT, CALCULÉS À PART ────────────────────────────
// Ce calcul vivait au début de renderProfilPortrait, mêlé à l'affichage. Il
// en a été sorti pour une raison précise : le comparateur de cinéphiles
// (« Cinéphiles → Comparer ») montre les mêmes grandeurs côte à côte, et deux
// calculs séparés finiraient par ne plus dire la même chose — un seuil
// retouché ici, oublié là, et le profil et la comparaison annonceraient deux
// époques phares différentes pour la même personne.
//
// Ne rend que des nombres : aucun HTML, aucun accès au document.
function tcPortraitAgreger(name,cin){
  cin=cin||((DATA&&DATA.cineastes)||[]).filter(function(c){
    return c.tops_contributeurs&&c.tops_contributeurs.indexOf(name)!==-1;
  });
  var items=tcContribItems(name);
  var imp=IMPORTED_COUNTS[name]||{tops:0,films:0};
  var nbCin=imp.tops;
  var nbFilms=imp.films;
  var moyFilms=nbCin?(nbFilms/nbCin):0;

  // Balayage des films : années (période couverte) et décennies
  var decennies={},filmsBalayes=0,anneesDatees=0,minY=null,maxY=null;
  items.forEach(function(it){
    (it.films||[]).forEach(function(f){
      filmsBalayes++;
      var y=tcFilmYear(f);
      if(y===null)return;
      anneesDatees++;
      var dec=Math.floor(y/10)*10;
      decennies[dec]=(decennies[dec]||0)+1;
      if(minY===null||y<minY)minY=y;
      if(maxY===null||y>maxY)maxY=y;
    });
  });
  // Détection robuste des cinéphiles qui n'inscrivent pas systématiquement les
  // années : on n'affiche les stats fondées sur l'année (répartition par
  // décennies, période couverte, époque phare) que si une large majorité des
  // films sont datés. Seuil : au moins 70 % de films avec une année valide.
  var anneesFiables=(filmsBalayes>0)&&((anneesDatees/filmsBalayes)>=0.7);

  // Nationalités et courants (depuis les fiches cinéastes réellement indexées)
  var paysCount={},courantCount={},courantFilmCount={},enActivite=0,disparus=0;
  cin.forEach(function(c){
    // Un duo stocke « vivant » sous forme de tableau [statutA, statutB]. Un duo
    // ne doit compter que pour UN seul cinéaste (et non un par membre) : on
    // réduit le tableau à un statut unique — « en activité » dès qu'au moins un
    // membre l'est, « disparu » si tous les membres connus le sont, statut
    // inconnu si aucun membre n'a de statut renseigné.
    var statuts=Array.isArray(c.vivant)?c.vivant:[c.vivant];
    if(statuts.indexOf(true)!==-1)enActivite++;
    else if(statuts.indexOf(false)!==-1)disparus++;
    [c.pays,c.pays2,c.pays3].forEach(function(code){
      if(code){paysCount[code]=(paysCount[code]||0)+1;}
    });
    // DEUX COMPTES POUR UNE MÊME ÉTIQUETTE. Le premier dit combien de
    // cinéastes rattachés à cette entrée le cinéphile a topés ; le second,
    // combien de films ces tops contiennent. Un cinéphile peut citer dix
    // cinéastes d'un courant à trois films chacun, et trois d'un autre à
    // cinquante : les deux lectures ne classent pas dans le même ordre, et
    // c'est justement ce que la bascule de la carte donne à voir.
    // tcNbFilmsDuTop connaît le nombre de films même quand la liste n'est pas
    // encore chargée (vue tops_couverture) : rien de plus n'est demandé à la
    // base pour ce second compte.
    var nbFilmsDuTop=tcNbFilmsDuTop(name,c.nom);
    tcCourantIds(c).forEach(function(id){
      courantCount[id]=(courantCount[id]||0)+1;
      courantFilmCount[id]=(courantFilmCount[id]||0)+nbFilmsDuTop;
    });
  });

  return {
    cin:cin, items:items,
    nbCin:nbCin, nbFilms:nbFilms, moyFilms:moyFilms,
    decennies:decennies, anneesDatees:anneesDatees, anneesFiables:anneesFiables,
    minY:minY, maxY:maxY,
    paysCount:paysCount, courantCount:courantCount, courantFilmCount:courantFilmCount,
    enActivite:enActivite, disparus:disparus, statutConnu:enActivite+disparus
  };
}

// Le seuil de la carte « Catégories / Courants cinématographiques » du portrait
// cinéphile : une entrée paraît à partir de ce nombre de cinéastes cités qui y
// sont rattachés. En dessous, elle décrit le hasard de l'index plus que le goût
// du cinéphile.
var PP_MENTIONS_SEUIL=10;

// ── CE QUE COMPTE LA CARTE : DES CINÉASTES, OU DES FILMS ─────────────────
// Le nombre porté par chaque étiquette disait jusqu'ici une seule chose : le
// nombre de cinéastes topés qui sont rattachés à cette catégorie ou à ce
// courant. C'est une mesure d'étendue, et elle est aveugle à l'épaisseur des
// tops : dix cinéastes vus à trois films pèsent plus lourd que trois cinéastes
// vus à cinquante, alors que le cinéphile a passé bien plus de temps sur les
// seconds. La bascule donne la seconde lecture — le nombre de films inscrits
// dans ces tops — et reclasse les étiquettes en conséquence.
//
// LE JEU D'ÉTIQUETTES NE CHANGE PAS D'UN MODE À L'AUTRE, et c'est voulu : le
// seuil PP_MENTIONS_SEUIL reste évalué sur les cinéastes, en « films » comme
// en « cinéastes ». Les deux lectures portent ainsi sur les mêmes entrées,
// ce qui est la condition pour qu'on puisse les comparer d'un coup d'œil ;
// un seuil recalculé ferait entrer et sortir des étiquettes à chaque clic, et
// la bascule ne montrerait plus un reclassement mais deux listes différentes.
//
// Le choix tient pour la session (comme le fil d'actualités) et vaut pour
// tous les profils visités : on compare alors deux cinéphiles sur la même
// mesure, sans avoir à rebasculer sur chaque fiche.
var PP_MENTIONS_MODE='cineastes';   // 'cineastes' | 'films'

function tcPpMentionsMode(mode){
  PP_MENTIONS_MODE=(mode==='films')?'films':'cineastes';
  var nom=_tcPortraitNom;
  if(nom)renderProfilPortrait(nom,_tcPortraitCin);
}

// Le profil en cours d'affichage : la bascule doit pouvoir refaire la carte
// sans que la page ait à relire quoi que ce soit.
var _tcPortraitNom=null,_tcPortraitCin=null;

function renderProfilPortrait(name,cin){
  var block=document.getElementById('profil-portrait-block');
  var host=document.getElementById('profil-portrait-content');
  if(!block||!host)return;
  cin=cin||[];
  var _p=tcPortraitAgreger(name,cin);
  // Mémorisé pour la bascule « cinéastes / films » de la carte des courants :
  // elle refait la carte à partir de ces deux-là, sans relire la base.
  _tcPortraitNom=name;_tcPortraitCin=cin;
  var items=_p.items;
  var nbCin=_p.nbCin,nbFilms=_p.nbFilms;
  if(!nbCin&&!items.length){block.style.display='none';host.innerHTML='';tcMajOngletsProfilPublic();return;}
  var moyFilms=_p.moyFilms;
  var decennies=_p.decennies,anneesDatees=_p.anneesDatees,anneesFiables=_p.anneesFiables;
  var minY=_p.minY,maxY=_p.maxY;
  var paysCount=_p.paysCount,courantCount=_p.courantCount,courantFilmCount=_p.courantFilmCount||{};
  var enActivite=_p.enActivite,disparus=_p.disparus,statutConnu=_p.statutConnu;

  var html='';

  // 1) Bandeau chiffres-clés
  var periode=(anneesFiables&&minY!==null&&maxY!==null)?(minY===maxY?String(minY):(minY+'<span class="pp-tile-sep">–</span>'+maxY)):'—';
  html+='<div class="pp-tiles">'
    +'<div class="pp-tile"><div class="pp-tile-num">'+nbCin+'</div><div class="pp-tile-lab">'+t('pp_cineastes_cites')+'</div></div>'
    +'<div class="pp-tile"><div class="pp-tile-num">'+nbFilms+'</div><div class="pp-tile-lab">'+t('pp_films_total')+'</div></div>'
    +'<div class="pp-tile"><div class="pp-tile-num">'+(moyFilms?moyFilms.toFixed(2).replace('.',','):'—')+'</div><div class="pp-tile-lab">'+t('pp_films_par_cin')+'</div></div>'
    +'<div class="pp-tile"><div class="pp-tile-num">'+periode+'</div><div class="pp-tile-lab">'+t('pp_periode')+'</div></div>'
    +'</div>';

  // 2) Répartition par décennies (uniquement si les années sont fiables)
  var decKeys=Object.keys(decennies).map(Number).sort(function(a,b){return a-b;});
  var topDecade=null;
  if(anneesFiables&&decKeys.length){
    var maxDecCount=0;
    decKeys.forEach(function(d){if(decennies[d]>maxDecCount){maxDecCount=decennies[d];topDecade=d;}});
    var barsHtml=decKeys.map(function(d){
      var v=decennies[d];
      var pct=Math.round(v/maxDecCount*100);
      return '<div class="pp-hbar-row"><div class="pp-hbar-label">'+d+'s</div>'
        +'<div class="pp-hbar-track"><div class="pp-hbar-fill" style="width:'+pct+'%"></div></div>'
        +'<div class="pp-hbar-val">'+v+'</div></div>';
    }).join('');
    html+='<div class="pp-card"><div class="pp-card-head">'+t('pp_epoque')+'</div>'
      +'<div class="pp-hbars">'+barsHtml+'</div>'
      +'<div class="pp-note">'+t('pp_epoque_note',anneesDatees)+'</div></div>';
  }

  // 3) Cinémas de prédilection (nationalités)
  var paysKeys=Object.keys(paysCount).sort(function(a,b){return paysCount[b]-paysCount[a];});
  var topPays=paysKeys.length?paysKeys[0]:null;
  if(paysKeys.length){
    var maxPays=paysCount[paysKeys[0]];
    var paysRows=paysKeys.slice(0,6).map(function(code){
      var v=paysCount[code];
      var pct=Math.round(v/maxPays*100);
      var flag=tcFlagHtml(code,'pp-flag',t('flag_pays_carriere'));
      var label=tcCountryLabel(code)||code;
      return '<div class="pp-hbar-row"><div class="pp-hbar-label pp-nat">'+(flag||'')+'<span>'+escapeHtml(label)+'</span></div>'
        +'<div class="pp-hbar-track"><div class="pp-hbar-fill pp-alt" style="width:'+pct+'%"></div></div>'
        +'<div class="pp-hbar-val">'+v+'</div></div>';
    }).join('');
    html+='<div class="pp-card"><div class="pp-card-head">'+t('pp_cinemas')+'</div>'
      +'<div class="pp-hbars">'+paysRows+'</div>'
      +'<div class="pp-note">'+t('pp_cinemas_note')+'</div></div>';
  }

  // 4) Catégories & courants (comptés séparément selon le type du catalogue)
  //
  // LE SEUIL, ET NON PLUS UN TOP 15. La carte retenait les quinze premières
  // entrées, quel que soit leur poids : un cinéphile qui cite trois cents
  // cinéastes y voyait donc une catégorie rattachée deux fois, à côté d'une
  // autre rattachée quatre-vingts. Le bas de la liste décrivait le hasard des
  // fiches plutôt qu'un goût. Une entrée paraît désormais à partir de
  // PP_MENTIONS_SEUIL rattachements, et le plafond a disparu avec le top :
  // le garder écarterait une entrée à douze rattachements pendant qu'une
  // autre, à dix, resterait affichée — exactement ce que le seuil corrige.
  var courKeys=Object.keys(courantCount).filter(function(k){return tcCourantType(Number(k))!=='categorie';}).sort(function(a,b){return courantCount[b]-courantCount[a];});
  var catKeys=Object.keys(courantCount).filter(function(k){return tcCourantType(Number(k))==='categorie';}).sort(function(a,b){return courantCount[b]-courantCount[a];});
  if(courKeys.length||catKeys.length){
    // Le SEUIL porte sur les cinéastes dans les deux modes (cf. le
    // commentaire de PP_MENTIONS_MODE) : seul le nombre affiché et l'ordre
    // des étiquettes changent d'un mode à l'autre.
    var ppFilms=(PP_MENTIONS_MODE==='films');
    var ppValeur=function(k){ return ppFilms?(courantFilmCount[k]||0):courantCount[k]; };
    var allKeys=catKeys.concat(courKeys)
      .filter(function(k){return courantCount[k]>=PP_MENTIONS_SEUIL;})
      .sort(function(a,b){
        var d=ppValeur(b)-ppValeur(a);
        // À égalité de films, le nombre de cinéastes départage : deux entrées
        // au même total de films ne sont pas au même rang si l'une le doit à
        // deux cinéastes et l'autre à quinze.
        return d!==0?d:(courantCount[b]-courantCount[a]);
      });
    var allHtml=allKeys.map(function(k){
      var isCat=tcCourantType(Number(k))==='categorie';
      // Même puce, mêmes classes, même compteur : elle mène désormais à la
      // fiche du courant (cf. tcActiverEtiquettesCourant).
      return '<span class="pp-mention'+(isCat?' pp-mention-categorie':'')+'" data-courant-id="'+escapeHtml(String(k))+'" style="cursor:pointer"><span class="pp-mention-lab">'+escapeHtml(tcCourantLabel(Number(k)))+'</span><b>'+ppValeur(k)+'</b></span>';
    }).join('');
    if(allKeys.length){
      // La bascule reprend l'habillage des onglets de classement des
      // Statistiques (.ranking-toggle) : même geste, même aspect, aucune
      // règle de style à inventer.
      var bascule='<div class="ranking-toggle pp-mentions-toggle">'
        +'<button type="button" class="ranking-toggle-btn'+(ppFilms?'':' active')+'" data-action="pp-mentions-mode" data-mode="cineastes">'+escapeHtml(t('pp_mentions_mode_cineastes'))+'</button>'
        +'<button type="button" class="ranking-toggle-btn'+(ppFilms?' active':'')+'" data-action="pp-mentions-mode" data-mode="films">'+escapeHtml(t('pp_mentions_mode_films'))+'</button>'
        +'</div>';
      html+='<div class="pp-card"><div class="pp-card-head">'+t('pp_courants_categories')+'</div>'
        +bascule
        +'<div class="pp-mentions">'+allHtml+'</div>'
        +'<div class="pp-note">'+t(ppFilms?'pp_courants_categories_note_films':'pp_courants_categories_note')+'</div></div>';
    }
  }

  // 5) En activité / disparus
  var pctActif=null;
  if(statutConnu>0){
    pctActif=Math.round(enActivite/statutConnu*100);
    var pctDisp=100-pctActif;
    html+='<div class="pp-card"><div class="pp-card-head">'+t('pp_vivants')+'</div>'
      +'<div class="pp-split">'
      +(pctActif>0?'<div class="pp-split-live" style="width:'+pctActif+'%">'+(pctActif>=8?pctActif+'%':'')+'</div>':'')
      +(pctDisp>0?'<div class="pp-split-dead" style="width:'+pctDisp+'%">'+(pctDisp>=8?pctDisp+'%':'')+'</div>':'')
      +'</div>'
      +'<div class="pp-split-leg"><span><i class="pp-dot pp-live"></i>'+t('pp_en_activite')+' · '+enActivite+'</span>'
      +'<span><i class="pp-dot pp-dead"></i>'+t('pp_disparus')+' · '+disparus+'</span></div>'
      +'<div class="pp-note">'+t('pp_vivants_note',statutConnu)+'</div></div>';
  }

  host.innerHTML=html;
  tcActiverEtiquettesCourant(host);
  block.style.display='';
  tcMajOngletsProfilPublic();
}

function showImportedPanel(name){
  var items=[];
  var rawTops=name==='MATHIEU MUZARD'?MUZARD_TOPS:(name==='KARINE CNUDDE'?CNUDDE_TOPS:null);
  if(rawTops){
    items=rawTops.map(function(top){return{cineaste:top.cineaste,count:top.films?top.films.length:0,films:top.films||[]};});
  } else if(SUPABASE_TOPS[name]){
    // Le nombre de films est connu meme quand la liste ne l'est pas : le
    // panneau s'ouvre donc complet, et les listes se posent juste apres.
    items=Object.keys(SUPABASE_TOPS[name]).map(function(cinNom){
      var films=SUPABASE_TOPS[name][cinNom]||[];
      return{cineaste:cinNom,count:tcNbFilmsDuTop(name,cinNom),films:tcFilmsCharges(films)?films:[]};
    });
  }
  if(!items.length)return;
  _impPanelItems=items;
  _impPanelSortMode='alpha';
  _impPanelOwnerName=name;
  _impPanelLetter=null;
  var html='<div class="fiche-header">'
    +'<button class="imp-panel-back" data-action="close-fiche" title="'+escapeHtml(tcTexte('retour_titre','Retour'))+'">&#8592;</button>'
    +'<div class="fiche-name"><b>'+formatContribName(name)+'</b></div>'
    +'</div>'
    +'<div class="alpha-bar" id="imp-panel-alpha" role="group" data-i18n-aria="alpha_barre" aria-label="'+escapeHtml(t('alpha_barre'))+'"></div>'
    +'<div class="imp-panel-content">'
    +'<div class="imp-panel-controls">'
    +'<span class="imp-panel-meta"></span>'
    +'<button id="imp-sort-btn" class="btn-secondary" style="font-size:13px;padding:6px 16px;color:#000;border-color:#000" data-action="imp-toggle-sort">↓ Films</button>'
    +'</div>'
    +'<div id="imp-panel-body"></div>'
    +'</div>';
  document.getElementById('fiche-content').innerHTML=html;
  tcOuvrirOverlay(formatContribNamePlain(name), null, {t:'tops', c:name});
  _renderImpPanel();
  // Les listes de films arrivent ensuite : on remplace les tableaux vides et
  // on redessine, sans toucher au tri ni a la lettre choisie.
  if(!tcFilmsCinephileCharges(name)){
    tcChargerFilmsDuCinephile(name).then(function(){
      if(_impPanelOwnerName!==name)return;   // un autre panneau a ete ouvert
      _impPanelItems.forEach(function(it){
        var f=SUPABASE_TOPS[name]&&SUPABASE_TOPS[name][it.cineaste];
        if(tcFilmsCharges(f)){ it.films=f; it.count=f.length; }
      });
      _renderImpPanel();
    }).catch(function(){ /* les noms et les nombres restent affiches */ });
  }
  var _tcLang='fr';
  try{ _tcLang=localStorage.getItem('tc-lang')||'fr'; }catch(e){}
  applyLang(_tcLang);
}
function _buildImpAlpha(){
  var bar=document.getElementById('imp-panel-alpha');
  if(!bar)return;
  bar.innerHTML='';
  var letters={};
  _impPanelItems.forEach(function(it){letters[it.cineaste.charAt(0).toUpperCase()]=true;});
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function(l){
    if(!letters[l])return;
    var col=document.createElement('div');
    col.className='alpha-col has-data'+(l===_impPanelLetter?' active':'');
    col.innerHTML='<div class="alpha-char">'+l+'</div>';
    tcRendreActivable(col, function(){
      _impPanelLetter=(_impPanelLetter===l?null:l);
      _renderImpPanel();
    }, t('alpha_lettre', l));
    bar.appendChild(col);
  });
  tcBarreRoving(bar);
  tcBarreRovingMaj(bar, bar.querySelector('.alpha-col.active'));
  tcAlphabetBords(bar);
}
function _renderImpPanel(){
  _buildImpAlpha();
  var sorted=_impPanelItems.slice().filter(function(it){
    return !_impPanelLetter||it.cineaste.charAt(0).toUpperCase()===_impPanelLetter;
  }).sort(function(a,b){
    if(_impPanelSortMode==='alpha')return a.cineaste.localeCompare(b.cineaste,'fr');
    var dir=_impPanelSortMode==='desc'?-1:1;
    return dir*(b.count-a.count);
  });
  var rows=sorted.map(function(it,i){
    var hasFilms=it.films&&it.films.length>0;
    var blockId='imp-b-'+i;
    var toggleHtml=hasFilms?'<span class="imp-panel-toggle">&#9660;</span>':'';
    var editHtml=(_impPanelOwnerName===currentUserJsonName)?('<button class="btn-secondary imp-panel-edit-btn" data-action="tc-edit-top" data-cineaste="'+escapeHtml(it.cineaste)+'">'+window.t('mt_fiche_btn_edit')+'</button>'):'';
    var rowHtml='<div class="imp-panel-row"><span class="imp-panel-cin">'+escapeHtml(it.cineaste)+'</span>'+editHtml+'<span class="imp-panel-count">'+it.count+' film'+(it.count!==1?'s':'')+'</span>'+toggleHtml+'</div>';
    var filmsHtml='';
    if(hasFilms){
      filmsHtml='<ol class="fiche-contrib-films">'+it.films.map(function(f,iF){
        var s1=tcFilmTitreHtml(f);
        var s2='<span class="fiche-muzard-annee">'+escapeHtml(f.annee||'')+'</span>';
        // Les films « vus mais non classés » ne portent pas de numéro, et un
        // intertitre ouvre leur partie ; les lignes du dernier envoi passent
        // en gras.
        var cls=tcClasseLigneFilm(_impPanelOwnerName,it.cineaste,f);
        return tcIntertitreNCHtml(it.films,iF)+'<li'+(cls?' class="'+cls+'"':'')+'>'+s1+s2+'</li>';
      }).join('')+'</ol>';
    }
    return'<div class="imp-panel-block'+(hasFilms?' has-films':'')+'" id="'+blockId+'"'+(hasFilms?' data-action="toggle-accordeon" data-block-id="'+blockId+'"':'')+'>'+rowHtml+filmsHtml+'</div>';
  }).join('');
  var bodyEl=document.getElementById('imp-panel-body');
  var metaEl=document.querySelector('.imp-panel-meta');
  var sortBtn=document.getElementById('imp-sort-btn');
  if(bodyEl)bodyEl.innerHTML=rows;
  if(metaEl)metaEl.textContent=sorted.length+' cinéaste'+(sorted.length!==1?'s':'');
  if(sortBtn)sortBtn.textContent=_impPanelSortMode==='desc'?'↓ Films':(_impPanelSortMode==='asc'?'↑ Films':'A→Z');
}
function impPanelToggleSort(){
  _impPanelSortMode=_impPanelSortMode==='alpha'?'desc':(_impPanelSortMode==='desc'?'asc':'alpha');
  _renderImpPanel();
}

function navigate(page,skipHash){
  var _prevPage=sessionStorage.getItem('tc-page');
  if(_prevPage==='index'&&page!=='index'){
    var _si=document.getElementById('search-input');
    if(_si&&_si.value)selectLetter(currentLetter);
  }
  sessionStorage.setItem('tc-page',page);
  // On suit une adresse : c'est elle qui dit quel onglet d'Actualites ouvrir.
  if(skipHash&&page==='actualites')ACTU_TAB_SELECTED=(location.hash==='#hommages')?'hommages':'fil';
  if(!skipHash){
    var hash=page==='actualites'?tcAdresseActualites():'#'+page;
    history.pushState({page:page},'',hash);
  }
  document.querySelectorAll('.page').forEach(function(p){p.classList.remove('visible');p.classList.remove('page-active');});
  var el=document.getElementById('page-'+page);
  if(!el)return;
  el.classList.add('page-active');
  void el.offsetWidth;
  el.classList.add('visible');
  document.querySelectorAll('.nav a').forEach(function(a){a.classList.remove('active');a.removeAttribute('aria-current');});
  // Un profil et le comparateur s'ouvrent depuis « Cinephiles » : c'est cette
  // entree qui reste allumee. Aucune ne l'etait, on ne savait plus ou l'on etait.
  var navEl=document.getElementById('nav-'+(page==='profil'||page==='comparaison'?'contributeurs':page));
  if(navEl){navEl.classList.add('active');navEl.setAttribute('aria-current','page');}
  // Si les tops sont arrives pendant l'ecran d'accueil, c'est ici qu'on
  // redessine la liste avec les bons comptes.
  if(page==='index'){ tcRafraichirIndexSiBesoin(); tcRestaurerFicheDepuisAdresse(); }
  // Le titre de l'onglet suit la page : utile quand plusieurs onglets du
  // site sont ouverts, et c'est lui qui sert de nom au favori (A-109).
  tcTitre(tcLibellePage(page));
  if(page==='actualites'){renderActualites();applyActuTabSelection();}
  if(page==='contributeurs')renderContributeurs();
  if(page==='statistiques')renderStatistiques();
  if(page==='profil'&&DATA&&!_currentProfilName){var _sp=sessionStorage.getItem('tc-profil');if(_sp)renderProfil(_sp);}
  if(page==='mes-tops'&&typeof window.mtOnNavigate==='function')window.mtOnNavigate();
  if(page==='thematiques')renderThematiques();
  if(page==='comparaison')renderComparaisonResult();
  var bottomNav=document.getElementById('bottom-nav');
  if(bottomNav)bottomNav.style.display=(page==='profil'?'flex':'none');
  // REMONTER SANS ANIMATION. La feuille de style pose « scroll-behavior:
  // smooth » sur <html>, pour le bouton « haut de page » et les ancres : ce
  // scrollTo-ci en héritait, et l'écran remontait donc en douceur PENDANT que
  // la nouvelle page faisait son fondu. On voyait la page arriver, puis le
  // défilement la rattraper — d'autant plus long qu'on venait de plus bas
  // dans l'index.
  //
  // Ici il n'y a rien à suivre des yeux : le contenu a entièrement changé, et
  // le haut de la nouvelle page est le seul point de départ qui ait du sens.
  // Le try/catch couvre les navigateurs d'avant « behavior: instant », qui
  // retombent alors exactement sur le comportement précédent.
  try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }
  catch(e){ window.scrollTo(0,0); }
}

window.addEventListener('popstate',function(e){
  // L'etape sur laquelle on vient d'atterrir retenait-elle une fiche ?
  // Si oui on la rouvre : c'est ce qui ramene de la fiche Cineaste a la
  // fiche Courant d'ou elle avait ete ouverte.
  var _d = e && e.state && e.state.fiche;
  if(_d && typeof _d === 'object'){
    _tcRetourInterne = false;
    if(tcRestituerFiche(_d)) return;
  }
  // Ce retour, c'est nous qui venons de le demander dans closeFiche : la
  // fiche est deja fermee et la page n'a pas change, il n'y a rien a refaire.
  if(_tcRetourInterne){ _tcRetourInterne=false; if(tcFicheOuverte()) tcFermerOverlay(); return; }
  // Une fiche est ouverte : le Retour la referme, sans quitter la page (A-105).
  if(tcFicheOuverte()){ _tcFicheEtape=false; tcFermerOverlay(); return; }
  var hash=location.hash;
  if(hash.startsWith('#profil/')){
    var name=decodeURIComponent(hash.slice(8));
    sessionStorage.setItem('tc-profil',name);
    navigate('profil',true);
    if(DATA)renderProfil(name);
  } else if(hash.indexOf('#cineaste/')===0){
    // Retour ou Suivant sur une adresse de fiche : on la rouvre.
    navigate('index',true);
    _tcFicheAdresseFaite=false;
    tcRestaurerFicheDepuisAdresse();
  } else if(hash==='#hommages'){
    navigate('actualites',true);
  } else if(hash==='#actualites'||hash==='#contributeurs'||hash==='#statistiques'||hash==='#mes-tops'||hash==='#thematiques'||hash==='#comparaison'){
    navigate(hash.slice(1),true);
  } else {
    navigate('index',true);
  }
});

function getLetterData(l){return DATA?DATA.cineastes.filter(function(c){return c.nom.charAt(0).toUpperCase()===l}):[]}

// Sur téléphone, l'alphabet déborde et se fait glisser : ses lettres
// s'estompent du côté où il en reste, pour qu'on sache qu'il continue.
function tcAlphabetBords(bar){
  function maj(){
    bar.classList.toggle('suite-gauche',bar.scrollLeft>4);
    bar.classList.toggle('suite-droite',bar.scrollLeft+bar.clientWidth<bar.scrollWidth-4);
  }
  if(!bar._tcBords){
    bar._tcBords=true;
    bar.addEventListener('scroll',maj,{passive:true});
    // La barre peut être construite avant d'être visible : sa largeur vient après.
    if(typeof window.ResizeObserver==='function')new window.ResizeObserver(maj).observe(bar);
    else window.addEventListener('resize',maj);
  }
  maj();
}
function buildAlpha(){
  var bar=document.getElementById('alpha-bar');bar.innerHTML='';
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function(l){
    var items=getLetterData(l);
    if(!items.length)return;
    var col=document.createElement('div');
    col.className='alpha-col has-data'+(l===currentLetter?' active':'');
    col.innerHTML='<div class="alpha-char">'+l+'</div>';
    tcRendreActivable(col, function(){ tcRavChoisirLettre(l); }, t('alpha_lettre', l));
    bar.appendChild(col);
  });
  // La barre ne compte que pour UN arret de tabulation ; on circule entre
  // les lettres avec les fleches (motif standard des barres de boutons).
  tcBarreRoving(bar);
  tcBarreRovingMaj(bar, bar.querySelector('.alpha-col.active'));
  tcAlphabetBords(bar);
}

function selectLetter(l){
  if(tcRavActif()){ tcRavRendre(); return; }   // une sélection est affichée : elle le reste
  // Une autre lettre : la liste entre en fondu. La meme (rafraichissement des
  // comptes, recherche effacee) : rien ne bouge.
  if(l!==currentLetter){
    var _liste=document.getElementById('cineaste-list');
    _liste.classList.remove('liste-entre');void _liste.offsetWidth;_liste.classList.add('liste-entre');
  }
  try{ sessionStorage.setItem('tc-lettre',l); }catch(e){}
  currentLetter=l;document.getElementById('search-input').value='';
  if(activeFilter!=='non-couvert'){activeFilter=null;updateFilterBtns();}
  document.querySelectorAll('.alpha-col').forEach(function(col){
    var char=col.querySelector('.alpha-char');
    col.classList.toggle('active',char&&char.textContent===l);
  });
  var _bar=document.getElementById('alpha-bar');
  if(_bar) tcBarreRovingMaj(_bar, _bar.querySelector('.alpha-col.active'));
  // Tri sur le nom NU : sans cela « CLARK (II), Larry » passait avant
  // « CLARK, Bob », qui venait s'intercaler entre les deux Larry Clark.
  var items=getLetterData(l);items.sort(function(a,b){return tcComparerNoms(a.nom,b.nom)});
  if(activeFilter==='non-couvert'){var covered=getCoveredCineastes();items=items.filter(function(c){return!covered.has(c.nom);});}
  renderList(items);
}

// ── AFFICHAGE DE LA LISTE, PAR TRANCHES ─────────────────
// Taper une lettre dans la recherche pouvait fabriquer 2 600 lignes d'un
// seul coup : une demi-seconde de page figee sur un telephone modeste.
//
// Deux changements (actions A-110 et A-111) :
//   1. les lignes sont assemblees hors de la page, puis inserees en une fois ;
//   2. on ne pose que les 60 premieres. Les suivantes arrivent quand le
//      visiteur approche du bas de la liste.
//
// Le compteur affiche toujours le total reel : seul l'affichage est etale.
var TC_TRANCHE = 60;
var _tcListeReste = [];        // les cineastes pas encore poses
var _tcListeObs = null;        // surveille la sentinelle de fin de liste

function tcConstruireLigne(c){
  if(tcRavOutilsVisibles()&&RAV.vue==='portraits')return tcRavVignette(c);
  var film=RAV.film?tcRavFilmTrouve(c,tcRavCleTitre(RAV.film)):null;
  var nb=(c.tops_contributeurs||[]).length;
  var row=document.createElement('div');row.className='cineaste-row'+(nb>=9?' gold-row':'');
  var dates=formatDates(c);
  var datesHtml=dates?'<span class="c-dates">'+dates+'</span>':'';
  var photoHtml=buildPhotoHtml(c.photo_tmdb,'c-photo',92,c.nom);
  row.innerHTML='<div class="c-bar"></div>'
    +photoHtml
    +'<div class="c-info"><span class="c-name">'+formatNom(c.nom,false)+'</span>'+datesHtml
      +(film?'<span class="c-film">'+escapeHtml(film.titre+(film.annee?' ('+film.annee+')':''))+'</span>':'')+'</div>'
    +'<div class="c-badge">'+nb+'</div>';
  wirePortraitFallbacks(row);
  // Clavier : sans role/tabindex/keydown, aucune de ces lignes n'etait
  // atteignable autrement qu'a la souris. Cf. audit B-01, action A-002.
  tcRendreActivable(row, function(){ openFiche(c); }, c.nom);
  return row;
}

function tcArreterObservation(){
  if(_tcListeObs){ _tcListeObs.disconnect(); _tcListeObs=null; }
  var s=document.getElementById('tc-liste-sentinelle');
  if(s && s.parentNode) s.parentNode.removeChild(s);
}

function tcPoserTranche(){
  var list=document.getElementById('cineaste-list');
  if(!list) return;
  var n=Math.min(TC_TRANCHE, _tcListeReste.length);
  if(!n){ tcArreterObservation(); return; }
  // Un fragment n'appartient pas encore a la page : le navigateur ne
  // recalcule la mise en page qu'une seule fois, a l'insertion (A-110).
  var frag=document.createDocumentFragment();
  for(var i=0;i<n;i++) frag.appendChild(tcConstruireLigne(_tcListeReste[i]));
  _tcListeReste=_tcListeReste.slice(n);
  var s=document.getElementById('tc-liste-sentinelle');
  if(s) list.insertBefore(frag, s); else list.appendChild(frag);
  if(!_tcListeReste.length) tcArreterObservation();
}

// Les pastilles de comptage dependent des tops, qui arrivent APRES le premier
// affichage de la liste. Un rafraichissement existait deja, mais il ne se
// declenchait que si le visiteur avait DEJA passe l'ecran d'accueil au moment
// ou les donnees arrivaient. Sinon la liste restait figee avec des comptes
// faux — souvent zero — jusqu'a ce qu'on change de lettre.
//
// On marque donc la liste comme perimee des que les tops changent, et on la
// redessine a la premiere occasion.
var _tcListePerimee = false;

function tcMarquerListePerimee(){ _tcListePerimee = true; }

// Un lien « #cineaste/NOM » doit rouvrir la fiche correspondante. Les donnees
// arrivent apres coup : on reessaie a chaque occasion jusqu'a les avoir.
var _tcFicheAdresseFaite = false;
function tcRestaurerFicheDepuisAdresse(){
  if(_tcFicheAdresseFaite) return;
  var h = location.hash || '';
  if(h.indexOf('#cineaste/') !== 0){ _tcFicheAdresseFaite = true; return; }
  if(!DATA || !DATA.cineastes || !DATA.cineastes.length) return;  // pas encore pretes
  _tcFicheAdresseFaite = true;
  var nom = '';
  try{ nom = decodeURIComponent(h.slice(10)); }catch(e){ return; }
  for(var i=0;i<DATA.cineastes.length;i++){
    if(DATA.cineastes[i].nom === nom){ openFiche(DATA.cineastes[i]); return; }
  }
  // Nom inconnu (cineaste renomme ou supprime) : on reste sur l'Index plutot
  // que de laisser une adresse qui ne mene nulle part.
  try{ history.replaceState({page:'index'}, '', '#index'); }catch(e){}
}

function tcRafraichirIndexSiBesoin(){
  if(!_tcListePerimee || !DATA) return;
  _tcListePerimee = false;
  var si = document.getElementById('search-input');
  if(si && si.value.trim()) filterList();
  else if(activeFilter) applyFilter();
  else selectLetter(currentLetter);
}

function renderList(items){
  var list=document.getElementById('cineaste-list'),count=document.getElementById('list-count');
  tcArreterObservation();
  _tcListeReste=[];
  list.innerHTML='';
  list.classList.toggle('rav-mur',tcRavOutilsVisibles()&&RAV.vue==='portraits'&&items.length>0);
  if(!items.length){
    list.innerHTML='<div class="empty-msg">'+t('aucun_resultat')+'</div>';
    count.textContent='';
    tcAnnoncer(t('aucun_resultat'));
    return;
  }
  count.textContent=t('cin_count',items.length);
  // Sans cette annonce, un lecteur d'ecran ne signalait RIEN quand la liste
  // changeait : on tapait dans la recherche sans savoir si elle avait abouti.
  tcAnnoncer(count.textContent);
  _tcListeReste=items.slice();

  // Sans IntersectionObserver (navigateur ancien), on pose tout d'un coup :
  // c'est l'ancien comportement, jamais une liste tronquee.
  if(typeof IntersectionObserver !== 'function'){
    var frag=document.createDocumentFragment();
    for(var i=0;i<_tcListeReste.length;i++) frag.appendChild(tcConstruireLigne(_tcListeReste[i]));
    _tcListeReste=[];
    list.appendChild(frag);
    return;
  }

  if(items.length > TC_TRANCHE){
    var s=document.createElement('div');
    s.id='tc-liste-sentinelle';
    s.setAttribute('aria-hidden','true');
    s.style.cssText='height:1px;flex:0 0 1px';
    list.appendChild(s);
    // 600 px d'avance : la tranche suivante est posee avant que le visiteur
    // n'atteigne le bas, il ne voit donc jamais la liste s'arreter.
    _tcListeObs=new IntersectionObserver(function(entrees){
      for(var j=0;j<entrees.length;j++) if(entrees[j].isIntersecting){ tcPoserTranche(); break; }
    }, { rootMargin: '600px 0px' });
    _tcListeObs.observe(s);
  }
  tcPoserTranche();
}

function tcTrierParRecherche(r,q){
  // Tri par nom de famille : les cinéastes dont le NOM (partie avant la virgule)
  // correspond au terme recherché passent en premier — une correspondance qui
  // débute le nom prime sur une correspondance ailleurs dans le nom, laquelle
  // prime sur une correspondance uniquement dans le prénom. Ex. « ray » → « RAY »
  // avant « BERNARD, Raymond ». Tri alphabétique à l'intérieur de chaque groupe.
  function tcLastName(nom){var base=nom.split('&')[0];var i=base.indexOf(',');return normStr((i!==-1?base.slice(0,i):base).trim());}
  function tcRank(nom){var ln=tcLastName(nom);var p=ln.indexOf(q);return p===0?0:(p!==-1?1:2);}
  return r.sort(function(a,b){var ra=tcRank(a.nom),rb=tcRank(b.nom);if(ra!==rb)return ra-rb;return tcComparerNoms(a.nom,b.nom);});
}

function filterList(){
  if(tcRavActif()){ tcRavRendre(); return; }
  var q=normStr(document.getElementById('search-input').value.trim());
  if(!q){if(activeFilter)applyFilter();else selectLetter(currentLetter);return}
  activeFilter=null;updateFilterBtns();
  var r=DATA.cineastes.filter(function(c){return normStr(c.nom).indexOf(q)!==-1;});
  tcTrierParRecherche(r,q);
  document.querySelectorAll('.alpha-col').forEach(function(col){col.classList.remove('active')});
  renderList(r);
}

function updateFilterBtns(){
  document.querySelectorAll('.filter-btn').forEach(function(b){
    b.classList.toggle('active',b.id==='filter-'+activeFilter);
  });
}

function getCoveredCineastes(){
  if(!currentUserJsonName)return new Set();
  if(currentUserJsonName==='MATHIEU MUZARD'&&MUZARD_DATA)return new Set(Object.keys(MUZARD_DATA));
  if(currentUserJsonName==='KARINE CNUDDE'&&CNUDDE_DATA)return new Set(Object.keys(CNUDDE_DATA));
  if(SUPABASE_TOPS[currentUserJsonName])return new Set(Object.keys(SUPABASE_TOPS[currentUserJsonName]));
  return new Set();
}

function applyFilter(){
  if(!DATA)return;
  if(tcRavActif()){ tcRavRendre(); return; }
  var items;
  if(activeFilter==='sans-tops'){
    items=DATA.cineastes.filter(function(c){return(c.tops_contributeurs||[]).length===0;});
  } else if(activeFilter==='non-couvert'){
    var covered=getCoveredCineastes();
    items=DATA.cineastes.filter(function(c){return!covered.has(c.nom);});
  } else {selectLetter(currentLetter);return;}
  items.sort(function(a,b){return tcComparerNoms(a.nom,b.nom);});
  document.querySelectorAll('.alpha-col').forEach(function(col){col.classList.remove('active');});
  document.getElementById('search-input').value='';
  renderList(items);
}

function toggleFilter(type){
  activeFilter=(activeFilter===type?null:type);
  updateFilterBtns();
  if(activeFilter)applyFilter();else selectLetter(currentLetter);
}

function updateCurrentUser(){
  var dn=null;
  try{ dn=localStorage.getItem('tc-display-name'); }catch(e){}
  if(!dn||!CONTRIB_DATA.length)return;
  var found=CONTRIB_DATA.find(function(c){return c.display_name===dn;});
  if(found){
    currentUserJsonName=found.json_name;
    currentUserContribId=found.id;
    currentUserIsAdmin=!!found.is_admin;
    document.getElementById('nav-admin').hidden=!currentUserIsAdmin;
    var f2=document.getElementById('filter-non-couvert');if(f2)f2.style.display='';
    if(RAV.miens&&tcRavActif())tcMarquerListePerimee();
    tcRavMajInterface();
    if(typeof tcInitNotifications==='function')tcInitNotifications();
  }
}

// Le lien Facebook d'un cineaste ne sert qu'ici. Le transporter pour les
// 3 288 fiches a chaque visite coutait un tiers de l'egress Supabase du site.
// On le demande desormais a l'ouverture de la fiche, pour ce seul cineaste, et
// on le retient sur l'objet pour la duree de la session : environ 200 octets
// une fois, au lieu de 67 Ko a chaque chargement de page.
function tcChargerLienFacebook(c, emplacement){
  if(!emplacement || !c) return;
  function afficher(url){
    if(!url || !/^https:/.test(url)) return;
    var a=document.createElement('a');
    a.className='fiche-fb-link';
    a.href=url;
    a.target='_blank';
    a.rel='noopener noreferrer';
    a.textContent=tcTexte('fb_voir_fiche','Voir la fiche sur Facebook \u2197');
    emplacement.appendChild(a);
  }
  if(c.url_facebook !== undefined){ afficher(c.url_facebook); return; }
  Promise.resolve(
    TC_SB.from('cineastes').select('url_facebook').eq('nom', c.nom).maybeSingle()
  ).then(function(r){
    // Echec silencieux assume : l'absence de ce lien ne merite ni banniere ni
    // journalisation. La fiche reste entierement utilisable sans lui.
    c.url_facebook = (r && r.data && r.data.url_facebook) || null;
    afficher(c.url_facebook);
  }).catch(function(){ c.url_facebook = null; });
}

// ── BLOCS DES CONTRIBUTEURS D'UNE FICHE CINEASTE ───────────────
// Films d'un top, quelle que soit sa provenance. Peut renvoyer le marqueur
// TC_FILMS_ABSENTS : le top existe, sa liste n'est pas encore chargee.
function tcFilmsDuTop(nomCinephile,cinNom){
  if(MUZARD_DATA&&nomCinephile==='MATHIEU MUZARD')return MUZARD_DATA[cinNom]||null;
  if(CNUDDE_DATA&&nomCinephile==='KARINE CNUDDE')return CNUDDE_DATA[cinNom]||null;
  if(SUPABASE_TOPS[nomCinephile])return SUPABASE_TOPS[nomCinephile][cinNom]||null;
  return null;
}

// Nombre de films du top, connu meme quand la liste ne l'est pas : c'est lui
// qui permet d'afficher la fiche immediatement, sans attendre la base.
function tcNbFilmsDuTop(nomCinephile,cinNom){
  var f=tcFilmsDuTop(nomCinephile,cinNom);
  if(tcFilmsCharges(f))return f.length;
  return tcNbFilms(nomCinephile,cinNom);
}

// Les listes de films de tous les contributeurs de ce cineaste sont-elles
// deja la ? (Les tops des JSON statiques le sont toujours.)
function tcTousFilmsCharges(c){
  return (c.tops_contributeurs||[]).every(function(t){
    return tcFilmsCharges(tcFilmsDuTop(t,c.nom));
  });
}

function tcRemplirBlocsContributeurs(c,contribsDiv){
  // Quels blocs etaient deplies ? Une reconstruction ne doit pas les refermer.
  var ouverts={};
  contribsDiv.querySelectorAll('.fiche-contrib-block.open').forEach(function(b){ ouverts[b.id]=true; });
  // Ni faire perdre sa place à qui se déplace au clavier.
  var ici=document.activeElement&&contribsDiv.contains(document.activeElement)&&document.activeElement.closest('.fiche-contrib-block');
  var iciId=ici?ici.id:null;
  contribsDiv.innerHTML='';
  (c.tops_contributeurs||[]).slice().sort(function(a,b){
    return tcNbFilmsDuTop(b,c.nom)-tcNbFilmsDuTop(a,c.nom);
  }).forEach(function(t){
    var films=tcFilmsDuTop(t,c.nom);
    var contribNom=formatContribNamePlain(t);
    var nbF=tcNbFilmsDuTop(t,c.nom);
    var hasFilms=nbF>0;
    var blockId='cb-'+t.replace(/[^a-zA-Z0-9]/g,'');
    var block=document.createElement('div');
    block.className='fiche-contrib-block'+(hasFilms?' has-films':'')+(ouverts[blockId]?' open':'');
    block.id=blockId;
    var header=document.createElement('div');
    header.className='fiche-contrib-header';
    var nameEl=document.createElement('div');
    nameEl.className='fiche-contrib-name';
    nameEl.innerHTML=contribNom+(hasFilms?' <span class="fiche-contrib-count">('+nbF+')</span>':'');
    header.appendChild(nameEl);
    if(hasFilms){
      var tog=document.createElement('span');
      tog.className='fiche-contrib-toggle';
      tog.innerHTML='&#9660;';
      header.appendChild(tog);
      block.setAttribute('data-block-id',blockId);
      tcRendreActivable(header,function(e){ if(e)e.stopPropagation();toggleAccordeon(blockId); });
      header.setAttribute('aria-expanded',String(!!ouverts[blockId]));
    } else {
      block.setAttribute('data-contrib-name',t);
      tcRendreActivable(header,function(e){ if(e)e.stopPropagation();openContribDetail(t); });
    }
    block.appendChild(header);
    // La liste n'est posee que si les films sont la. Sinon le bloc reste
    // replie avec son nombre, et se remplira des l'arrivee des donnees.
    if(hasFilms&&tcFilmsCharges(films)){
      var ol=document.createElement('ol');
      ol.className='fiche-contrib-films';
      films.forEach(function(f,iF){
        // Intertitre devant le premier film « vu mais non classé ».
        tcPoserIntertitreNC(ol,films,iF);
        var li=document.createElement('li');
        var cls=tcClasseLigneFilm(t,c.nom,f);
        if(cls)li.className=cls;
        li.appendChild(tcFilmTitreEl(f));
        var s2=document.createElement('span');s2.className='fiche-muzard-annee';s2.textContent=f.annee||'';
        li.appendChild(s2);ol.appendChild(li);
      });
      block.appendChild(ol);
    }
    var ownerId=tcContribIdByName(t);
    if(ownerId&&hasFilms){
      // Pictogramme « commentaires » juste après le nombre de films : la fiche
      // dit désormais OÙ un message a été posté, sans avoir à déplier le top.
      tcPoserIndicCm(nameEl,tcNbCommentaires(ownerId,c.nom));
      block.setAttribute('data-cm-owner',String(ownerId));
      block.setAttribute('data-cm-uid',blockId+'-cm');
      var cmWrap=document.createElement('div');
      cmWrap.className='tc-comments-wrap';
      cmWrap.innerHTML=tcCommentsToggleHtml(blockId+'-cm',ownerId,c.nom);
      block.appendChild(cmWrap);
    }
    contribsDiv.appendChild(block);
    if(blockId===iciId)header.focus({preventScroll:true});
  });
}

function openFiche(c){
  var nb=(c.tops_contributeurs||[]).length;
  // Emplacement vide : le lien Facebook arrive juste apres, une fois recu.
  var fbHtml='<span id="fiche-fb-slot"></span>';

  // Les blocs des contributeurs sont construits a part : ils doivent pouvoir
  // etre reconstruits sans rouvrir la fiche, quand les listes de films
  // arrivent de la base (A-143).
  var contribsDiv=document.createElement('div');
  contribsDiv.id='fiche-contribs-blocs';
  if(nb>0) tcRemplirBlocsContributeurs(c, contribsDiv);

  var fichePhotoPath=c.photo_tmdb;
  var fichePhotoHtml=buildPhotoHtml(fichePhotoPath,'fiche-photo',185,c.nom);

  // Drapeau(x) du PAYS DE CARRIÈRE — le cinéma dans lequel l'œuvre s'est
  // faite, et non la nationalité de la personne (cf. flagsdata.js). Jusqu'à
  // TROIS, pour autant de carrières distinctes, affichés côte à côte sous le
  // nom et au-dessus des dates, DANS L'ORDRE CHRONOLOGIQUE : le premier
  // drapeau est celui du cinéma où la carrière a commencé, et cet ordre ne se
  // réordonne jamais pour remonter un pays jugé plus significatif.
  // L'infobulle l'écrit en toutes lettres : le drapeau seul se lirait comme un
  // passeport. tcFlagHtml renvoie '' pour un code vide ou inconnu, donc le
  // bloc gère naturellement de zéro à trois drapeaux.
  var ficheFlagTitre=t('flag_pays_carriere');
  var ficheFlagsInner=[c.pays,c.pays2,c.pays3].map(function(_code){
    return _code?tcFlagHtml(_code,'fiche-flag',ficheFlagTitre):'';
  }).join('');
  var ficheFlagsHtml=ficheFlagsInner?('<div class="fiche-flags">'+ficheFlagsInner+'</div>'):'';

  var ficheCourantHtml='';
  var ficheCourantIds=tcCourantIds(c);
  if(ficheCourantIds.length){
    var badgesHtml=ficheCourantIds.map(function(id){
      var badgeCls=tcCourantType(id)==='categorie'?'fiche-mention-badge fiche-mention-badge-categorie':'fiche-mention-badge';
      // L'étiquette mène à la fiche du courant (cf. tcActiverEtiquettesCourant,
      // appelée plus bas). Elle reste le MÊME <span>, avec les mêmes classes :
      // seul le curseur dit qu'elle mène quelque part.
      return '<span class="'+badgeCls+'" data-courant-id="'+escapeHtml(String(id))+'" style="cursor:pointer">'+escapeHtml(tcCourantLabel(id))+'</span>';
    }).join('');
    ficheCourantHtml='<div class="fiche-courant">'+badgesHtml+'</div>';
  }

  document.getElementById('fiche-content').innerHTML=
    '<div class="fiche-header">'
      +'<button class="profil-header-back" data-action="close-fiche" title="'+t('retour_contributeurs_title')+'">&#8592;</button>'
      +'<div class="fiche-header-top">'
        +fichePhotoHtml
        +'<div class="fiche-header-text">'
          +'<div class="fiche-name">'+formatNom(c.nom)+'</div>'
          +ficheFlagsHtml
          +ficheCourantHtml
          +'<div class="fiche-dates">'+formatDates(c)+'</div>'
        +'</div>'
      +'</div>'
    +'</div>'
    +'<div class="fiche-body">'
      +'<div class="fiche-stat-block">'
        +'<div class="fiche-stat-number">'+nb+'</div>'
        +'<div class="fiche-stat-bar"></div>'
        +'<div class="fiche-stat-label">'+t('fiche_stat_label')+'</div>'
      +'</div>'
      +'<div class="fiche-contribs"><div class="fiche-section">'+t('tops_postes_par')+'</div>'
        +'<div class="contrib-blocks" id="contribs-inner"></div>'
      +'</div>'
      +(currentUserJsonName?('<button class="btn-primary fiche-submit-top-btn" data-action="tc-submit-top" data-cineaste="'+escapeHtml(c.nom)+'">'+t('mt_fiche_btn_submit')+'</button>'):'')
    +'</div>'
    +fbHtml;

  wirePortraitFallbacks(document.getElementById('fiche-content'));
  tcActiverEtiquettesCourant(document.getElementById('fiche-content'));
  tcChargerLienFacebook(c, document.getElementById('fiche-fb-slot'));

  var inner=document.getElementById('contribs-inner');
  if(nb>0){
    inner.appendChild(contribsDiv);
    // Combien de commentaires sous chacun de ces tops ? Les deux pictogrammes
    // se posent dès que la réponse arrive.
    tcChargerNbCommentaires(c, contribsDiv);
    // La fiche s'ouvre immediatement : les noms et le nombre de films de
    // chacun sont deja connus. Les listes elles-memes, qui sont repliees,
    // arrivent juste apres et le bloc se reconstruit alors tout seul.
    if(!tcTousFilmsCharges(c)){
      tcChargerFilmsDuCineaste(c.nom).then(function(){
        // La fiche a pu etre fermee ou remplacee entre-temps : on ne touche
        // qu'au bloc que l'on a soi-meme pose.
        if(document.getElementById('fiche-contribs-blocs')===contribsDiv){
          tcRemplirBlocsContributeurs(c, contribsDiv);
        }
      }).catch(function(){
        // Echec assume : la fiche reste lisible, avec les noms et les nombres.
      });
    }
  } else {
    inner.innerHTML='<div class="empty-msg">'+t('aucun_top_poste_cin')+'</div>';
  }
  tcOuvrirOverlay(c.nom, '#cineaste/' + encodeURIComponent(c.nom), {t:'cin', c:c.nom});
}

function toggleAccordeon(id){
  var block=document.getElementById(id);
  if(!block)return;
  var ouvert=block.classList.toggle('open');
  var entete=block.querySelector('.fiche-contrib-header');
  if(entete)entete.setAttribute('aria-expanded',String(ouvert));
}

// ── OUVERTURE / FERMETURE ACCESSIBLES DE LA FICHE ──────────────────────
// Trois manques corriges ici (cf. audit B-05, actions A-014 a A-021) :
//  1. la fiche se declarait role="dialog" sans nom : un lecteur d'ecran
//     annoncait « dialogue » sans dire de quoi il s'agissait ;
//  2. rien ne retenait le focus : des la premiere tabulation on repartait
//     dans le menu et la liste situes DERRIERE la fiche, invisibles ;
//  3. l'arriere-plan restait lisible par les lecteurs d'ecran.

// Retient le focus a l'interieur de la fiche : arrive au dernier element,
// Tab revient au premier ; Maj+Tab fait l'inverse.
function tcPiegerFocus(e){
  if(e.key !== 'Tab') return;
  var ov = document.getElementById('fiche-overlay');
  if(!ov) return;
  var f = ov.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])');
  if(!f.length) return;
  var premier = f[0], dernier = f[f.length - 1];
  if(e.shiftKey && document.activeElement === premier){ e.preventDefault(); dernier.focus(); }
  else if(!e.shiftKey && document.activeElement === dernier){ e.preventDefault(); premier.focus(); }
}

// Ouvre la fiche. Remplace les 5 blocs qui faisaient ces memes gestes a la
// main, en y ajoutant le nom accessible, le piege de focus et la mise en
// sommeil de l'arriere-plan.
// ── ADRESSES ET BOUTON RETOUR ───────────────────────
// Une fiche ouverte ne laissait aucune trace : le bouton Retour du navigateur
// quittait le site au lieu de refermer la fiche. Chaque ouverture ajoute donc
// une etape d'historique, que la fermeture consomme (actions A-104 a A-106).
var TC_TITRE_BASE = 'TOPS / CIN\u00c9ASTES';
var _tcFicheEtape = false;     // une etape d'historique nous appartient-elle ?
var _tcRetourInterne = false;  // ce retour en arriere, est-ce nous qui l'avons demande ?
var _tcRestitution = false;    // sommes-nous en train de rouvrir une fiche ?

// ── OU EN ETAIT LE DEFILEMENT DE LA FICHE QUITTEE ───────────────────────
// Ouvrir un cineaste depuis la liste d'une fiche courant, puis revenir en
// arriere, ramenait EN HAUT de la liste : la liste etait bien reconstruite a
// l'identique, mais le defilement etait perdu. Deux raisons, toutes deux
// traitees ici :
//   1. c'est #fiche-overlay qui defile (overflow-y:auto), et le masquer
//      (display:none) remet son scrollTop a zero — la valeur doit donc etre
//      relevee AVANT la fermeture ;
//   2. tcOuvrirOverlay pose le focus sur le premier element de la fiche, tout
//      en haut : d'ou le preventScroll qui l'accompagne desormais.
//
// La position est rangee DANS L'ETAPE D'HISTORIQUE qui retient la fiche, et
// non dans une variable : c'est l'etape qui sait quelle fiche on rouvre, et
// deux niveaux d'enchainement (Statistiques → courant → cineaste) gardent
// ainsi chacun le sien.
function tcMemoriserDefilementFiche(){
  var ov = document.getElementById('fiche-overlay');
  if(!ov) return;
  var etat = history.state;
  var d = etat && etat.fiche;
  // `fiche` peut valoir « true » : une fiche qu'on ne sait pas rouvrir n'a
  // rien a retenir.
  if(!d || typeof d !== 'object') return;
  var copie = {};
  Object.keys(d).forEach(function(k){ copie[k] = d[k]; });
  copie.y = ov.scrollTop;
  // Une fiche courant retient aussi son affichage et son classement : sans
  // eux, le defilement releve ne correspondrait plus a la meme liste.
  if(d.t === 'cour'){ copie.vue = COURANT_DETAIL_VUE; copie.tri = COURANT_DETAIL_SORT; }
  try{ history.replaceState({fiche: copie}, '', location.href); }catch(e){}
}

// Repose la position relevee au depart. TROIS FOIS, et chacune a sa raison :
//   1. tout de suite : le contenu de la fiche est deja en place quand
//      tcOuvrirOverlay rend l'overlay visible, et poser la position avant que
//      le navigateur ne peigne evite de montrer le haut de la liste ;
//   2. une microtache plus tard : la notice d'un courant (courants.description)
//      est posee par une promesse deja resolue, donc juste apres nous et
//      AU-DESSUS de la liste. Tant qu'elle manque, la fiche est plus courte et
//      le navigateur borne le defilement a son maximum du moment : la position
//      demandee serait perdue. Ce second passage la repose une fois la fiche
//      a sa vraie hauteur — et toujours avant la premiere image, donc sans
//      rien faire sauter a l'ecran ;
//   3. a l'image suivante, filet pour une mise en page qui se termine plus
//      tard encore.
// Reposer une position deja atteinte ne fait rien : les trois passages sont
// sans effet des que la fiche a retrouve sa hauteur.
function tcRestaurerDefilementFiche(y){
  if(!y) return;
  var ov = document.getElementById('fiche-overlay');
  if(!ov) return;
  var poser = function(){
    if(ov.classList.contains('visible') && ov.scrollTop !== y) ov.scrollTop = y;
  };
  poser();
  if(typeof Promise === 'function') Promise.resolve().then(poser);
  if(typeof requestAnimationFrame === 'function') requestAnimationFrame(poser);
}

// Chaque etape d'historique retient CE QUI etait ouvert. C'est ce qui permet
// au bouton Retour de rouvrir la fiche precedente au lieu de tout fermer :
// depuis les Statistiques, une fiche Courant puis une fiche Cineaste font
// deux etapes, et le Retour redescend d'une marche a la fois.
function tcRestituerFiche(d){
  if(!d || !d.t) return false;
  _tcRestitution = true;
  try{
    if(d.t === 'cin'){
      var c = null;
      if(DATA && DATA.cineastes){
        for(var i=0;i<DATA.cineastes.length;i++){
          if(DATA.cineastes[i].nom === d.c){ c = DATA.cineastes[i]; break; }
        }
      }
      if(!c) return false;
      openFiche(c);
    }
    else if(d.t === 'tops')  showImportedPanel(d.c);
    else if(d.t === 'phile') openContribDetail(d.c);
    else if(d.t === 'cour')  openCourantDetail(d.c, d.vue, d.tri);
    else if(d.t === 'theme') openFicheThematique(d.c);
    else return false;
  } catch(err){
    // Une fiche qu'on ne sait plus rouvrir (donnees parties, element disparu)
    // ne doit pas bloquer la navigation : on referme et on laisse la page.
    console.error('[retour] fiche non restituable', d, err);
    tcFermerOverlay();
    return false;
  } finally { _tcRestitution = false; }
  // La fiche est rouverte a l'identique : on y repose le defilement releve au
  // moment ou on l'avait quittee, pour retrouver la liste a l'endroit exact
  // ou on l'avait laissee.
  tcRestaurerDefilementFiche(d.y);
  return true;
}

// Les pages du site, et rien d'autre : une adresse inconnue retombe sur
// l'Index plutot que d'essayer d'afficher n'importe quoi (A-107).
var TC_PAGES_VALIDES = ['index','actualites','contributeurs','statistiques',
                        'mes-tops','thematiques','comparaison','profil'];

function tcTitre(sujet){
  document.title = sujet ? (sujet + ' \u2014 ' + TC_TITRE_BASE) : TC_TITRE_BASE;
}

function tcLibellePage(page){
  if(page === 'actualites' && ACTU_TAB_SELECTED === 'hommages') return t('actu_tab_hommages');
  if(page === 'profil'){
    var n = sessionStorage.getItem('tc-profil');
    return n ? formatContribNamePlain(n) : t('nav_mon_profil');
  }
  var cles = { 'index':'nav_index', 'actualites':'nav_actualites',
    'contributeurs':'nav_contributeurs', 'statistiques':'nav_statistiques',
    'mes-tops':'nav_mes_tops', 'thematiques':'page_thematiques_h',
    'comparaison':'page_comparaison_h' };
  return cles[page] ? t(cles[page]) : '';
}

// Deux adresses designent-elles la meme chose ? On compare les versions
// decodees : le navigateur laisse « , » tel quel dans la barre d'adresse la
// ou encodeURIComponent ecrit « %2C ». Sans cela, un lien partage puis
// recopie a la main empilerait une etape d'historique en trop.
function tcMemeAdresse(a, b){
  try{
    return decodeURIComponent(String(a||'').replace(/^#/,''))
        === decodeURIComponent(String(b||'').replace(/^#/,''));
  }catch(e){ return a === b; }
}

function tcFicheOuverte(){
  var ov = document.getElementById('fiche-overlay');
  return !!(ov && ov.classList.contains('visible'));
}

// Quelle page l'adresse designe-t-elle ? null si elle n'en designe aucune.
function tcPageDeLAdresse(){
  var h = (location.hash || '').replace(/^#/, '');
  if(h.indexOf('profil/') === 0) return 'profil';
  if(h.indexOf('cineaste/') === 0) return 'index';
  if(h === 'hommages') return 'actualites';   // un onglet, avec sa propre adresse
  return TC_PAGES_VALIDES.indexOf(h) !== -1 ? h : null;
}

// Le deuxieme argument est l'adresse a inscrire dans la barre du navigateur.
// Seules les fiches cineaste en ont une : ce sont les seules que le site sait
// rouvrir a partir de l'adresse. Les autres fiches ajoutent bien une etape
// d'historique (le bouton Retour les referme) mais gardent l'adresse en cours,
// pour ne pas promettre un lien qui ne marcherait pas.
function tcOuvrirOverlay(titre, adresse, etat){
  var ov = document.getElementById('fiche-overlay');
  if(!ov) return;
  _lastFocused = document.activeElement;
  ov.setAttribute('aria-label', titre || 'Fiche');
  // Une fiche s'efface encore : on finit tout de suite. La relecture de
  // offsetWidth fait passer l'element par display:none, sans quoi il garderait
  // son defilement et ne rejouerait pas son entree.
  if(ov.classList.contains('part')){ tcFinirDepart(ov); void ov.offsetWidth; }
  ov.classList.add('visible');
  if(titre) tcTitre(titre);
  if(_tcRestitution){
    // On rouvre cette fiche parce que le visiteur est revenu sur son etape :
    // l'etape existe deja, il ne faut surtout pas en empiler une autre.
    _tcFicheEtape = true;
  } else {
    var cible = adresse || location.hash || location.pathname;
    // Lien partage : l'adresse est deja la bonne, et aucune etape ne nous
    // appartient — il n'y aura donc rien a rendre a la fermeture.
    var lienDirect = !!adresse && tcMemeAdresse(location.hash, adresse);
    try{
      if(lienDirect){
        history.replaceState({fiche:etat||true}, '', cible);
        _tcFicheEtape = false;
      } else {
        history.pushState({fiche:etat||true}, '', cible);
        _tcFicheEtape = true;
      }
    }catch(e){ _tcFicheEtape = false; }
  }
  // Masquer le defilement de la page retire sa barre : sans compensation, tout
  // l'arriere-plan glissait de 15 px derriere le voile. On mesure la largeur
  // reelle avant et apres, plutot que de la supposer. Rien a refaire si une
  // fiche etait deja ouverte (retour d'une fiche a la precedente).
  if(document.body.style.overflow !== 'hidden'){
    var _racine = document.documentElement;
    var _avant = document.body.getBoundingClientRect().width;
    _racine.classList.add('tc-fiche-ouverte');
    document.body.style.overflow = 'hidden';
    var _gagne = document.body.getBoundingClientRect().width - _avant;
    if(_gagne > 0) document.body.style.paddingRight = _gagne + 'px';
  }
  // Met l'arriere-plan en sommeil : ni cliquable, ni tabulable, ni lu par
  // les lecteurs d'ecran — sauf la fiche elle-meme, qui est un frere.
  tcFondInerte(true);
  ov.addEventListener('keydown', tcPiegerFocus);
  setTimeout(function(){
    var f = ov.querySelector('[tabindex="0"],button,a');
    // preventScroll : le premier element d'une fiche est son bouton Retour,
    // tout en haut. Lui donner le focus ferait remonter une fiche rouverte a
    // l'endroit ou on l'avait quittee (cf. tcRestaurerDefilementFiche).
    if(f){ try{ f.focus({preventScroll:true}); }catch(e){ f.focus(); } }
  }, 50);
}

// ── LE DEPART D'UNE FICHE ─────────────────────────────────────
// La fiche s'efface en 0,18 s au lieu de disparaitre d'un coup. Pour le reste
// du site elle est fermee DES LE DEBUT (« visible » est retiree tout de suite) :
// la page dessous est rendue, cliquable, et « part » n'est qu'une image.
//
// PAS DE DEPART QUAND ON ENCHAINE sur une autre fiche : les deux se
// superposeraient, et l'on retomberait sur le clignotement que decrit
// closeFiche.
var _tcDepartTimer = null;
function tcFinirDepart(ov){
  clearTimeout(_tcDepartTimer);
  ov.classList.remove('part');
  ov.style.right = '';
}

// Referme la fiche sans toucher a l'historique.
function tcFermerOverlay(enchainement){
  var ov = document.getElementById('fiche-overlay');
  if(ov){
    if(!enchainement && ov.classList.contains('visible')){
      // La barre de defilement de la page revient : le voile la recouvre
      // encore, sinon la fiche glisserait de quelques pixels en partant.
      if(document.body.style.paddingRight) ov.style.right = '-' + document.body.style.paddingRight;
      ov.classList.add('part');
      clearTimeout(_tcDepartTimer);
      _tcDepartTimer = setTimeout(function(){ tcFinirDepart(ov); }, 180);
    }
    ov.classList.remove('visible');
    ov.removeEventListener('keydown', tcPiegerFocus);
    ov.removeAttribute('aria-label');
  }
  document.body.style.overflow = '';
  document.body.style.paddingRight = '';
  document.documentElement.classList.remove('tc-fiche-ouverte');
  tcFondInerte(false);
  tcTitre(tcLibellePage(sessionStorage.getItem('tc-page') || 'index'));
  if(_lastFocused && _lastFocused.focus){ try{ _lastFocused.focus(); }catch(e){} }
}

// enchainement = true : on ferme pour ouvrir autre chose dans la foulee.
// On ne rend PAS l'etape d'historique : history.back() est asynchrone, il
// arriverait apres l'ouverture suivante et annulerait son adresse.
function closeFiche(enchainement){
  var ouverte = tcFicheOuverte();
  // AVANT la fermeture, et non apres : masquer l'overlay remet son defilement
  // a zero, la position ne serait plus lisible.
  if(ouverte) tcMemoriserDefilementFiche();
  // ── POURQUOI L'OVERLAY N'EST PAS TOUJOURS MASQUE ICI ──────────────────
  // Rendre l'etape d'historique peut ramener a une fiche PRECEDENTE — la
  // fiche Courant d'ou un cineaste a ete ouvert. Masquer l'overlay
  // maintenant pour le rouvrir au « popstate », c'est-a-dire une image plus
  // tard, donnait un clignotement en deux temps : la page apparaissait le
  // temps d'une image derriere le voile sombre, puis la fiche rejouait son
  // animation d'ouverture — elle repart a chaque fois que l'element repasse
  // de display:none a display:flex — et toute la liste remontait en fondu.
  // Invisible tant que la fiche se rouvrait en haut, sur son bandeau noir ;
  // flagrant des lors qu'elle se rouvre au milieu de la liste.
  // On laisse donc l'overlay en place, et c'est le gestionnaire de
  // « popstate » qui referme, s'il n'a aucune fiche a rouvrir.
  var rendreEtape = ouverte && !enchainement && _tcFicheEtape;
  if(!rendreEtape) tcFermerOverlay(enchainement);
  if(!ouverte) return;
  // On ferme pour ouvrir autre chose : l'etape de CETTE fiche reste en
  // place, et la suivante empilera la sienne. Le Retour rouvrira donc
  // celle-ci. On ne touche pas a l'historique ici : history.back() est
  // asynchrone et arriverait apres l'ouverture suivante.
  if(enchainement) return;
  if(rendreEtape){
    // On consomme l'etape ajoutee a l'ouverture, pour qu'un Retour ulterieur
    // ramene bien a la page precedente et non a la fiche (A-106).
    _tcFicheEtape = false;
    _tcRetourInterne = true;
    history.back();
  } else if((location.hash || '').indexOf('#cineaste/') === 0){
    // Arrive par un lien partage : rien a consommer, on remet l'adresse de
    // l'Index pour que la barre d'adresse reste coherente.
    try{ history.replaceState({page:'index'}, '', '#index'); }catch(e){}
  }
}

// ── COMMENTAIRES SOUS LES TOPS ─────────────────────────────────
var TC_COMMENTS={}; // uid → { ownerId, cineasteNom, loaded, rows, replyTo:{id,author,snippet}|null, editingId }
var TC_EMOJIS=['😀','😂','😍','😉','👍','👏','🎬','🍿','❤️','😮','😢','😡','🤔','🙌','🔥','✨','🤣','😎','😱','👀'];

function tcContribIdByName(name){
  var c=CONTRIB_DATA.find(function(x){return x.json_name===name;});
  return c?c.id:null;
}
function tcContribById(id){
  return CONTRIB_DATA.find(function(x){return x.id===id;})||null;
}
function tcAuthorLabel(id){
  var c=tcContribById(id);
  if(!c)return 'Cinéphile';
  return c.display_name||c.json_name||'Cinéphile';
}
function tcAuthorAvatarHtml(id){
  var c=tcContribById(id);
  var jsonName=c?c.json_name:null;
  var url=jsonName?AVATAR_URLS[jsonName]:null;
  var initials=getInitiales(tcAuthorLabel(id));
  if(url)return '<span class="tc-cm-avatar"><img src="'+escapeHtml(url)+'" alt="" loading="lazy"></span>';
  return '<span class="tc-cm-avatar">'+escapeHtml(initials)+'</span>';
}
function tcActuAvatarHtml(id,fallbackName){
  var c=tcContribById(id);
  var jsonName=c?c.json_name:null;
  var url=jsonName?AVATAR_URLS[jsonName]:null;
  var initials=getInitiales(c?tcAuthorLabel(id):(fallbackName||'?'));
  if(url)return '<span class="actu-avatar"><img src="'+escapeHtml(url)+'" alt="" loading="lazy"></span>';
  return '<span class="actu-avatar">'+escapeHtml(initials)+'</span>';
}
// ── UNE ACTUALITÉ : SA VIGNETTE D'UN CÔTÉ, SA PHRASE DE L'AUTRE ──
// La phrase est enfermée dans son propre bloc, séparé de l'icône ou de
// l'avatar qui la précède. Sans cela, une phrase trop longue — typiquement
// un cinéaste rattaché à plusieurs catégories ou courants — repassait à la
// ligne sous la vignette, décalée de quelques pixels par rapport à sa
// première ligne. Avec deux blocs côte à côte (cf. .actu-text, en flex),
// le retour à la ligne se fait au même fer que le début du texte.
function tcActuLigneHtml(vignette,phrase){
  return vignette+'<span class="actu-label">'+phrase+'</span>';
}

// ── UN NOM DE CINÉASTE NE SE COUPE PAS EN DEUX ──────────────────
// « PORTER, Edwin S. » laissait son prénom seul sur la ligne suivante dès
// que la phrase arrivait en bout de ligne. Les espaces du nom deviennent
// donc insécables : le nom entier passe à la ligne d'un bloc plutôt que de
// se faire couper. Seuls les espaces du TEXTE sont touchés, jamais ceux des
// balises que formatNom et formatNomQualifie posent autour (<b>, le
// qualifiant d'homonyme) — d'où la lecture segment par segment, chacun
// commençant après un « > » ou au début de la chaîne. Le texte est déjà
// échappé à ce stade, donc dépourvu de « < » et de « > » parasites.
// Dernier recours, sur un écran trop étroit pour le nom le plus long :
// `overflow-wrap` sur .actu-label autorise la coupure plutôt que de laisser
// la page déborder sur le côté.
function tcActuNomInsecable(html){
  return String(html).replace(/(^|>)([^<]+)/g,function(_,avant,texte){
    return avant+texte.replace(/ /g,' ');
  });
}
function tcFormatDate(iso){
  // Format et liaison « a »/« at » suivent la langue choisie (A-077).
  return tcDateHeure(iso);
}
function tcRenderCommentBody(raw){
  return formatPresentation(raw);
}

function tcBubbleIconSvg(){
  return '<svg class="tc-cm-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3.2" y="4.5" width="17.6" height="11.5" rx="2"/><path d="M8.5 16l-1.8 3.6 4.6-3.6" stroke-linejoin="round"/></svg>';
}

// ── COMBIEN DE COMMENTAIRES SOUS CHAQUE TOP ? ──────────────────
// Le bouton « Commentaires » sous un top n'affichait son compteur qu'une fois
// les commentaires chargés, c'est-à-dire APRÈS un clic : rien n'indiquait donc
// qu'un message y attendait. Le nombre de commentaires de chaque top d'un
// cinéaste est désormais lu à l'ouverture de sa fiche — une requête, une
// colonne — et alimente deux pictogrammes : celui de l'en-tête du top (juste
// après son nombre de films) et celui du bouton sous le top.
var TC_CM_COUNTS={};      // nom du cinéaste → { identifiant du cinéphile: nombre }
var TC_CM_COUNTS_LUS={};  // cinéastes dont le décompte a déjà été lu

function tcNbCommentaires(ownerId,cineasteNom){
  var parTop=TC_CM_COUNTS[cineasteNom];
  return (parTop&&parTop[String(ownerId)])||0;
}

// Le petit nombre accolé au pictogramme, dans le bouton comme dans l'en-tête.
function tcCmCompteurHtml(n){
  return n>0?('<span class="tc-cm-count">'+n+'</span>'):'';
}

function tcCmIndicHtml(n){
  var label=t('tc_cm_nb',n);
  return '<span class="fiche-contrib-cm" title="'+escapeHtml(label)+'">'+tcBubbleIconSvg()
    +'<span class="fiche-contrib-cm-nb" aria-hidden="true">'+n+'</span>'
    +'<span class="sr-only">'+escapeHtml(label)+'</span></span>';
}

// Pose, remplace ou retire le pictogramme de l'en-tête d'un top.
function tcPoserIndicCm(nameEl,n){
  if(!nameEl)return;
  var ancien=nameEl.querySelector('.fiche-contrib-cm');
  if(ancien)ancien.parentNode.removeChild(ancien);
  if(n>0)nameEl.insertAdjacentHTML('beforeend',tcCmIndicHtml(n));
}

// Met les deux pictogrammes à jour sans reconstruire les blocs : un panneau de
// commentaires déjà déplié reste déplié.
function tcMajIndicCommentaires(c,contribsDiv){
  if(!c||!contribsDiv||document.getElementById('fiche-contribs-blocs')!==contribsDiv)return;
  contribsDiv.querySelectorAll('[data-cm-owner]').forEach(function(block){
    var uid=block.getAttribute('data-cm-uid');
    var n=tcNbCommentaires(block.getAttribute('data-cm-owner'),c.nom);
    tcPoserIndicCm(block.querySelector('.fiche-contrib-name'),n);
    var btn=document.getElementById(uid+'-btn');
    var corps=document.getElementById(uid);
    // Un panneau déjà déplié affiche le décompte qu'il a lui-même lu : on ne
    // l'écrase pas avec celui, plus ancien, de cette requête.
    if(btn&&(!corps||corps.getAttribute('data-loaded')!=='1')){
      btn.innerHTML=tcBubbleIconSvg()+tcCmCompteurHtml(n);
    }
  });
}

// Recale le décompte d'un top après une publication ou une suppression.
function tcMajNbCommentaires(ownerId,cineasteNom,n){
  if(!ownerId||!cineasteNom)return;
  if(!TC_CM_COUNTS[cineasteNom])TC_CM_COUNTS[cineasteNom]={};
  TC_CM_COUNTS[cineasteNom][String(ownerId)]=n;
  var blocs=document.getElementById('fiche-contribs-blocs');
  if(!blocs)return;
  blocs.querySelectorAll('[data-cm-owner]').forEach(function(block){
    if(block.getAttribute('data-cm-owner')!==String(ownerId))return;
    tcPoserIndicCm(block.querySelector('.fiche-contrib-name'),n);
  });
}

// Les décomptes des tops de CE cinéaste, en une requête. Échec silencieux
// assumé : sans décompte, la fiche reste exactement celle d'avant.
function tcChargerNbCommentaires(c,contribsDiv){
  if(!c)return;
  if(TC_CM_COUNTS_LUS[c.nom]){tcMajIndicCommentaires(c,contribsDiv);return;}
  Promise.resolve(
    TC_SB.from('comments').select('top_contributor_id').eq('cineaste_nom',c.nom)
  ).then(function(res){
    if(!res||res.error||!res.data)return;
    var parTop={};
    res.data.forEach(function(r){
      if(!r.top_contributor_id)return;
      var k=String(r.top_contributor_id);
      parTop[k]=(parTop[k]||0)+1;
    });
    // Remplacement, et non addition : une seconde lecture ne doit pas doubler
    // les nombres affichés.
    TC_CM_COUNTS[c.nom]=parTop;
    TC_CM_COUNTS_LUS[c.nom]=true;
    tcMajIndicCommentaires(c,contribsDiv);
  }).catch(function(){ /* la fiche reste lisible sans ses décomptes */ });
}

function tcCommentsToggleHtml(uid,ownerId,cineasteNom){
  return '<button type="button" class="tc-cm-toggle-btn" title="'+t('tc_cm_voir')+'" aria-label="'+t('tc_cm_voir')+'" data-action="tc-toggle-comments" data-uid="'+uid+'" data-owner-id="'+ownerId+'" data-cineaste="'+escapeHtml(cineasteNom)+'" id="'+uid+'-btn">'+tcBubbleIconSvg()+tcCmCompteurHtml(tcNbCommentaires(ownerId,cineasteNom))+'</button>'
    +'<div class="tc-cm-body" id="'+uid+'" data-loaded="0"></div>';
}

function tcToggleComments(uid,ownerId,cineasteNom){
  var body=document.getElementById(uid);
  if(!body)return;
  var open=body.classList.toggle('open');
  if(open&&body.getAttribute('data-loaded')!=='1'){
    tcLoadComments(uid,ownerId,cineasteNom);
  }
}

function tcLoadComments(uid,ownerId,cineasteNom){
  var body=document.getElementById(uid);
  if(!body)return;
  body.innerHTML='<div class="tc-cm-loading">'+t('tc_cm_chargement')+'</div>';
  tcWithRetryTimeout(function(){
    return TC_SB.from('comments').select('*')
      .eq('top_contributor_id',ownerId).eq('cineaste_nom',cineasteNom)
      .order('created_at',{ascending:true});
  })
    .then(function(res){
      var rows=res.data||[];
      TC_COMMENTS[uid]={ownerId:ownerId,cineasteNom:cineasteNom,loaded:true,rows:rows,replyTo:null,editingId:null};
      body.setAttribute('data-loaded','1');
      tcRenderComments(uid);
    },function(){
      body.innerHTML='<div class="tc-cm-error">'+t('tc_cm_erreur_chargement')+'</div>';
    });
}

function tcRenderComments(uid){
  var st=TC_COMMENTS[uid];
  var body=document.getElementById(uid);
  if(!st||!body)return;
  var btn=document.getElementById(uid+'-btn');
  if(btn)btn.innerHTML=tcBubbleIconSvg()+tcCmCompteurHtml(st.rows.length);
  tcMajNbCommentaires(st.ownerId,st.cineasteNom,st.rows.length);
  var topLevel=st.rows.filter(function(r){return !r.parent_comment_id;});
  var byParent={};
  st.rows.forEach(function(r){
    if(r.parent_comment_id){
      if(!byParent[r.parent_comment_id])byParent[r.parent_comment_id]=[];
      byParent[r.parent_comment_id].push(r);
    }
  });
  var html='<div class="tc-cm-list">';
  if(!topLevel.length){
    html+='<div class="tc-cm-empty">'+t('tc_cm_aucun')+'</div>';
  }
  topLevel.forEach(function(cm){
    html+=tcCommentRowHtml(uid,cm,false,null);
    (byParent[cm.id]||[]).forEach(function(reply){
      html+=tcCommentRowHtml(uid,reply,true,cm);
    });
  });
  html+='</div>';
  html+=tcComposerHtml(uid);
  body.innerHTML=html;
  tcFocusComposerIfNeeded(uid);
}

function tcCommentRowHtml(uid,cm,isReply,parentCm){
  var isOwn=currentUserContribId&&cm.author_contributor_id===currentUserContribId;
  var canDelete=isOwn||currentUserIsAdmin;
  var st=TC_COMMENTS[uid];
  if(st&&st.editingId===cm.id){
    return '<div class="tc-cm-row'+(isReply?' tc-cm-reply':'')+'" id="tc-cm-row-'+cm.id+'">'+tcEditFormHtml(uid,cm)+'</div>';
  }
  var quoteHtml='';
  if(isReply&&parentCm){
    var snippet=parentCm.body.length>100?parentCm.body.slice(0,100)+'…':parentCm.body;
    quoteHtml='<div class="tc-cm-quote"><span class="tc-cm-quote-author">'+escapeHtml(tcAuthorLabel(parentCm.author_contributor_id))+'</span><span class="tc-cm-quote-text">'+escapeHtml(snippet)+'</span></div>';
  }
  var editedHtml=cm.updated_at?(' <span class="tc-cm-edited">('+t('tc_cm_modifie')+')</span>'):'';
  var actions='';
  if(currentUserContribId&&!isReply){
    actions+='<button type="button" class="tc-cm-action" data-action="tc-start-reply" data-uid="'+uid+'" data-comment-id="'+cm.id+'">'+t('tc_cm_repondre')+'</button>';
  }
  if(isOwn){
    actions+='<button type="button" class="tc-cm-action" data-action="tc-start-edit" data-uid="'+uid+'" data-comment-id="'+cm.id+'">'+t('tc_cm_modifier')+'</button>';
  }
  if(canDelete){
    actions+='<button type="button" class="tc-cm-action tc-cm-action-danger" data-action="tc-delete-comment" data-uid="'+uid+'" data-comment-id="'+cm.id+'">'+t('tc_cm_supprimer')+'</button>';
  }
  return '<div class="tc-cm-row'+(isReply?' tc-cm-reply':'')+'" id="tc-cm-row-'+cm.id+'">'
    +tcAuthorAvatarHtml(cm.author_contributor_id)
    +'<div class="tc-cm-main">'
      +'<div class="tc-cm-meta"><span class="tc-cm-author">'+escapeHtml(tcAuthorLabel(cm.author_contributor_id))+'</span><span class="tc-cm-date">'+tcFormatDate(cm.created_at)+'</span>'+editedHtml+'</div>'
      +quoteHtml
      +'<div class="tc-cm-text">'+tcRenderCommentBody(cm.body)+'</div>'
      +(actions?'<div class="tc-cm-actions">'+actions+'</div>':'')
    +'</div>'
  +'</div>';
}

function tcToolbarHtml(taId,uid){
  return '<div class="tc-cm-toolbar">'
    +'<button type="button" title="'+t('tc_cm_gras')+'" data-action="tc-insert-fmt" data-ta-id="'+taId+'" data-before="**" data-after="**"><b>G</b></button>'
    +'<button type="button" title="'+t('tc_cm_italique')+'" data-action="tc-insert-fmt" data-ta-id="'+taId+'" data-before="*" data-after="*"><i>I</i></button>'
    +'<button type="button" title="'+t('tc_cm_souligne')+'" data-action="tc-insert-fmt" data-ta-id="'+taId+'" data-before="__" data-after="__"><u>S</u></button>'
    +'<button type="button" title="'+t('tc_cm_emoji')+'" data-action="tc-toggle-emoji" data-uid="'+uid+'">🙂</button>'
    +'</div>'
    +'<div class="tc-cm-emoji-panel" id="'+uid+'-emoji" style="display:none">'
      +TC_EMOJIS.map(function(em){return '<button type="button" data-action="tc-insert-emoji" data-ta-id="'+taId+'" data-emoji="'+em+'">'+em+'</button>';}).join('')
    +'</div>';
}

function tcComposerHtml(uid){
  var st=TC_COMMENTS[uid];
  if(!currentUserContribId){
    return '<div class="tc-cm-login-msg">'+t('tc_cm_connexion_requise')+' <a href="submit.html?v=2">'+t('tc_cm_se_connecter')+'</a></div>';
  }
  var taId=uid+'-ta';
  var quoteHtml='';
  if(st&&st.replyTo){
    quoteHtml='<div class="tc-cm-replying-to"><span>'+t('tc_cm_en_reponse_a')+' <b>'+escapeHtml(st.replyTo.author)+'</b> : « '+escapeHtml(st.replyTo.snippet)+' »</span><button type="button" data-action="tc-cancel-reply" data-uid="'+uid+'">✕</button></div>';
  }
  return '<div class="tc-cm-composer">'
    +quoteHtml
    +tcToolbarHtml(taId,uid)
    +'<textarea id="'+taId+'" class="tc-cm-textarea" rows="2" placeholder="'+t('tc_cm_placeholder')+'" maxlength="4000"></textarea>'
    +'<div class="tc-cm-composer-actions"><button type="button" class="btn-primary" style="padding:8px 18px;font-size:13px" data-action="tc-submit-comment" data-uid="'+uid+'">'+t('tc_cm_publier')+'</button></div>'
  +'</div>';
}

function tcEditFormHtml(uid,cm){
  var taId=uid+'-edit-'+cm.id;
  return '<div class="tc-cm-main tc-cm-edit-form">'
    +tcToolbarHtml(taId,uid+'-edit-'+cm.id)
    +'<textarea id="'+taId+'" class="tc-cm-textarea" rows="2" maxlength="4000">'+escapeHtml(cm.body)+'</textarea>'
    +'<div class="tc-cm-composer-actions">'
      +'<button type="button" class="btn-secondary" style="padding:6px 14px;font-size:13px" data-action="tc-cancel-edit" data-uid="'+uid+'">'+t('tc_cm_annuler')+'</button>'
      +'<button type="button" class="btn-primary" style="padding:6px 14px;font-size:13px" data-action="tc-save-edit" data-uid="'+uid+'" data-comment-id="'+cm.id+'">'+t('tc_cm_enregistrer')+'</button>'
    +'</div>'
  +'</div>';
}

function tcInsertFmt(taId,before,after){
  var ta=document.getElementById(taId);
  if(!ta)return;
  var s=ta.selectionStart,e=ta.selectionEnd;
  var v=ta.value;
  ta.value=v.slice(0,s)+before+v.slice(s,e)+after+v.slice(e);
  ta.focus();
  ta.setSelectionRange(s+before.length,e+before.length);
}
function tcInsertEmoji(taId,emoji){
  var ta=document.getElementById(taId);
  if(!ta)return;
  var s=ta.selectionStart,e=ta.selectionEnd;
  var v=ta.value;
  ta.value=v.slice(0,s)+emoji+v.slice(e);
  var pos=s+emoji.length;
  ta.focus();
  ta.setSelectionRange(pos,pos);
}
function tcToggleEmojiPanel(uid){
  var panel=document.getElementById(uid+'-emoji');
  if(panel)panel.style.display=(panel.style.display==='none'?'flex':'none');
}

function tcFocusComposerIfNeeded(uid){
  var st=TC_COMMENTS[uid];
  if(st&&st.replyTo){
    var ta=document.getElementById(uid+'-ta');
    if(ta)ta.focus();
  }
}

function tcStartReply(uid,parentId){
  var st=TC_COMMENTS[uid];
  if(!st)return;
  var parent=st.rows.find(function(r){return r.id===parentId;});
  if(!parent)return;
  var snippet=parent.body.length>100?parent.body.slice(0,100)+'…':parent.body;
  st.replyTo={id:parentId,author:tcAuthorLabel(parent.author_contributor_id),snippet:snippet};
  tcRenderComments(uid);
}
function tcCancelReply(uid){
  var st=TC_COMMENTS[uid];
  if(!st)return;
  st.replyTo=null;
  tcRenderComments(uid);
}

function tcSubmitComment(uid){
  var st=TC_COMMENTS[uid];
  if(!st||!currentUserContribId)return;
  var ta=document.getElementById(uid+'-ta');
  if(!ta)return;
  var body=ta.value.trim();
  if(!body)return;
  var payload={
    top_contributor_id:st.ownerId,
    cineaste_nom:st.cineasteNom,
    author_contributor_id:currentUserContribId,
    parent_comment_id:st.replyTo?st.replyTo.id:null,
    body:body
  };
  ta.disabled=true;
  // INSERT non-idempotent : timeout sans relance auto (évite un doublon de commentaire).
  tcWithRetryTimeout(function(){ return TC_SB.from('comments').insert(payload).select('*').single(); }, { retries: 0 }).then(function(res){
    ta.disabled=false;
    if(res.error){if(tcIsAuthError(res.error)) tcNotifyAuthExpired();alert(t('tc_cm_erreur_envoi'));return;}
    st.rows.push(res.data);
    // Notifier le(s) destinataire(s) concerné(s) par ce commentaire/réponse.
    tcNotifyOnComment(res.data, st);
    st.replyTo=null;
    tcRenderComments(uid);
    // Confirmation visible du succès (cf. audit 7.1) : aucune action ne doit
    // rester sans retour explicite. Bannière verte éphémère, cohérente avec
    // les notices du back-office.
    if(typeof tcShowBanner==='function'){
      tcShowBanner('tc-cm-ok', t('tc_cm_published'), '#1a6b3a');
      setTimeout(function(){ if(typeof tcHideBanner==='function') tcHideBanner('tc-cm-ok'); }, 2500);
    }
  },function(err){if(tcIsAuthError(err)) tcNotifyAuthExpired();ta.disabled=false;alert(t('tc_cm_erreur_envoi'));});
}

function tcStartEdit(uid,commentId){
  var st=TC_COMMENTS[uid];
  if(!st)return;
  st.editingId=commentId;
  tcRenderComments(uid);
}
function tcCancelEdit(uid){
  var st=TC_COMMENTS[uid];
  if(!st)return;
  st.editingId=null;
  tcRenderComments(uid);
}
function tcSaveEdit(uid,commentId){
  var st=TC_COMMENTS[uid];
  if(!st)return;
  var taId=uid+'-edit-'+commentId;
  var ta=document.getElementById(taId);
  if(!ta)return;
  var body=ta.value.trim();
  if(!body)return;
  tcWithRetryTimeout(function(){ return TC_SB.from('comments').update({body:body,updated_at:new Date().toISOString()}).eq('id',commentId).select('*').single(); }).then(function(res){
    if(res.error){alert(t('tc_cm_erreur_envoi'));return;}
    var idx=st.rows.findIndex(function(r){return r.id===commentId;});
    if(idx!==-1)st.rows[idx]=res.data;
    st.editingId=null;
    tcRenderComments(uid);
  },function(){alert(t('tc_cm_erreur_envoi'));});
}

function tcDeleteComment(uid,commentId){
  var st=TC_COMMENTS[uid];
  if(!st)return;
  if(!confirm(t('tc_cm_confirmer_suppression')))return;
  tcWithRetryTimeout(function(){ return TC_SB.from('comments').delete().eq('id',commentId).select('id'); }).then(function(res){
    if(res.error){alert(t('tc_cm_erreur_envoi'));return;}
    if(!res.data||!res.data.length){alert(t('tc_cm_erreur_envoi'));return;}
    st.rows=st.rows.filter(function(r){return r.id!==commentId&&r.parent_comment_id!==commentId;});
    tcRenderComments(uid);
  },function(){alert(t('tc_cm_erreur_envoi'));});
}

// ── MESSAGERIE CINÉPHILE — notifications in-app ───────────────
// Un cinéphile est prévenu (cloche + panneau dans la barre de navigation)
// lorsqu'il reçoit un commentaire/réponse sous un de ses tops, ou lorsqu'une
// de ses propositions (cinéaste, courant) ou un de ses tops soumis est validé.
// Les insertions sont « best-effort » : si la table Supabase `notifications`
// n'existe pas encore, les erreurs sont ignorées silencieusement, pour ne
// jamais bloquer l'action principale (commenter, valider…).
var TC_NOTIF={ list:[], loaded:false, open:false, wired:false };

function tcCreateNotification(payload){
  if(!payload||!payload.recipient_contributor_id)return;
  // Pas d'auto-notification (on ne se notifie pas soi-même).
  if(payload.actor_contributor_id&&payload.recipient_contributor_id===payload.actor_contributor_id)return;
  try{
    tcWithRetryTimeout(function(){ return TC_SB.from('notifications').insert(payload); }, { retries: 0 })
      .then(function(){},function(){});
  }catch(e){}
}

// Destinataires lors de l'ajout d'un commentaire ou d'une réponse.
function tcNotifyOnComment(comment, st){
  if(!comment||!st)return;
  var base={ actor_contributor_id:currentUserContribId, cineaste_nom:st.cineasteNom };
  if(comment.parent_comment_id){
    // Réponse : prévenir l'auteur du commentaire parent.
    var parent=(st.rows||[]).find(function(r){return r.id===comment.parent_comment_id;});
    var parentAuthor=parent?parent.author_contributor_id:null;
    if(parentAuthor){
      tcCreateNotification(Object.assign({}, base, {
        recipient_contributor_id:parentAuthor, type:'comment_reply',
        data:{ comment_id:comment.id, top_contributor_id:st.ownerId }
      }));
    }
    // Prévenir aussi le propriétaire du top s'il est distinct de l'auteur parent.
    if(st.ownerId&&st.ownerId!==parentAuthor){
      tcCreateNotification(Object.assign({}, base, {
        recipient_contributor_id:st.ownerId, type:'comment_top',
        data:{ comment_id:comment.id, top_contributor_id:st.ownerId }
      }));
    }
  } else if(st.ownerId){
    // Commentaire de premier niveau : prévenir le propriétaire du top.
    tcCreateNotification(Object.assign({}, base, {
      recipient_contributor_id:st.ownerId, type:'comment_top',
      data:{ comment_id:comment.id, top_contributor_id:st.ownerId }
    }));
  }
}

function tcNotifText(n){
  var actor=n.actor_contributor_id?tcAuthorLabel(n.actor_contributor_id):'';
  var cine=n.cineaste_nom||(n.data&&n.data.cineaste_nom)||'';
  switch(n.type){
    case 'comment_top': return t('notif_comment_top',[actor,cine]);
    case 'comment_reply': return t('notif_comment_reply',[actor,cine]);
    case 'proposal_cineaste_approved': return t('notif_prop_cineaste',(n.data&&n.data.nom)||cine);
    case 'proposal_courant_approved':
      var courNom=(n.data&&n.data.courant)||'';
      return t(tcCourantTypeFromName(courNom)==='categorie'?'notif_prop_categorie':'notif_prop_courant',[cine,courNom]);
    case 'top_approved': return t('notif_top_approved',cine);
    default: return t('notif_generic');
  }
}

// Cinéaste à ouvrir au clic sur une notification (selon son type).
function tcNotifTarget(n){
  if(n.type==='proposal_cineaste_approved') return (n.data&&n.data.nom)||n.cineaste_nom||null;
  return n.cineaste_nom||(n.data&&n.data.cineaste_nom)||null;
}

function tcRenderNotifBadge(){
  var bell=document.getElementById('nav-notif');
  if(bell&&currentUserContribId)bell.style.display='';
  var badge=document.getElementById('nav-notif-badge');
  if(!badge)return;
  var unread=TC_NOTIF.list.filter(function(n){return !n.is_read;}).length;
  tcMemoVisite('tc-notif-nb',unread>99?'99+':unread?String(unread):'');
  if(unread>0){ badge.textContent=unread>99?'99+':String(unread); badge.style.display=''; }
  else{ badge.style.display='none'; }
}

function tcRenderNotifPanel(){
  var listEl=document.getElementById('tc-notif-list');
  if(!listEl)return;
  if(!TC_NOTIF.list.length){
    listEl.innerHTML='<div class="tc-notif-empty">'+escapeHtml(t('notif_empty'))+'</div>';
    return;
  }
  listEl.innerHTML=TC_NOTIF.list.map(function(n){
    return '<button type="button" class="tc-notif-item'+(n.is_read?'':' unread')+'" data-notif-id="'+escapeHtml(String(n.id))+'">'
      +'<span class="tc-notif-dot" aria-hidden="true"></span>'
      +'<span class="tc-notif-body">'
      +'<span class="tc-notif-text">'+escapeHtml(tcNotifText(n))+'</span>'
      +'<span class="tc-notif-date">'+escapeHtml(tcFormatDate(n.created_at))+'</span>'
      +'</span></button>';
  }).join('');
}

function tcOpenNotifPanel(){
  var panel=document.getElementById('tc-notif-panel');
  if(!panel)return;
  TC_NOTIF.open=true;
  tcRenderNotifPanel();
  panel.style.display='';
  document.addEventListener('click',tcNotifOutsideClick,true);
}
function tcCloseNotifPanel(){
  var panel=document.getElementById('tc-notif-panel');
  if(!panel)return;
  TC_NOTIF.open=false;
  panel.style.display='none';
  document.removeEventListener('click',tcNotifOutsideClick,true);
}
function tcToggleNotifPanel(){ if(TC_NOTIF.open)tcCloseNotifPanel(); else tcOpenNotifPanel(); }
function tcNotifOutsideClick(e){
  var panel=document.getElementById('tc-notif-panel');
  var bell=document.getElementById('nav-notif');
  if(!panel)return;
  if((panel&&panel.contains(e.target))||(bell&&bell.contains(e.target)))return;
  tcCloseNotifPanel();
}

function tcMarkNotifRead(n){
  if(!n||n.is_read)return;
  n.is_read=true;
  tcRenderNotifBadge();
  try{
    tcWithRetryTimeout(function(){ return TC_SB.from('notifications').update({is_read:true}).eq('id',n.id); })
      .then(function(){},function(){});
  }catch(e){}
}
function tcMarkAllNotifRead(){
  var unread=TC_NOTIF.list.filter(function(n){return !n.is_read;});
  if(!unread.length)return;
  unread.forEach(function(n){n.is_read=true;});
  tcRenderNotifBadge();
  if(TC_NOTIF.open)tcRenderNotifPanel();
  try{
    tcWithRetryTimeout(function(){ return TC_SB.from('notifications').update({is_read:true}).eq('recipient_contributor_id',currentUserContribId).eq('is_read',false); })
      .then(function(){},function(){});
  }catch(e){}
}

function tcOnNotifItemClick(id){
  var n=TC_NOTIF.list.find(function(x){return String(x.id)===String(id);});
  if(!n)return;
  tcMarkNotifRead(n);
  tcCloseNotifPanel();
  var cine=tcNotifTarget(n);
  if(cine&&typeof tcActuOpenCineaste==='function'){
    var cur=null; try{ cur=sessionStorage.getItem('tc-page'); }catch(e){}
    if(cur!=='index')navigate('index');
    setTimeout(function(){ tcActuOpenCineaste(cine); },60);
  }
}

function tcWireNotifUI(){
  if(TC_NOTIF.wired)return;
  var bell=document.getElementById('nav-notif');
  if(bell){
    bell.addEventListener('click',function(e){ e.preventDefault(); e.stopPropagation(); tcToggleNotifPanel(); });
    bell.addEventListener('keydown',function(e){ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); tcToggleNotifPanel(); } });
  }
  var markall=document.getElementById('tc-notif-markall');
  if(markall)markall.addEventListener('click',function(e){ e.preventDefault(); e.stopPropagation(); tcMarkAllNotifRead(); });
  var listEl=document.getElementById('tc-notif-list');
  if(listEl)listEl.addEventListener('click',function(e){
    var item=e.target&&e.target.closest?e.target.closest('.tc-notif-item'):null;
    if(item){ e.preventDefault(); tcOnNotifItemClick(item.getAttribute('data-notif-id')); }
  });
  TC_NOTIF.wired=true;
}

function tcInitNotifications(){
  if(!currentUserContribId)return;
  tcWireNotifUI();
  var bell=document.getElementById('nav-notif');
  if(bell)bell.style.display='';
  try{
    tcWithRetryTimeout(function(){ return TC_SB.from('notifications').select('*').eq('recipient_contributor_id',currentUserContribId).order('created_at',{ascending:false}).limit(50); })
      .then(function(res){
        if(!res||res.error)return;
        TC_NOTIF.list=res.data||[];
        TC_NOTIF.loaded=true;
        tcRenderNotifBadge();
        // On arrive d'une autre page en ayant touché sa cloche.
        if(tcMemoVisite('tc-ouvrir-notif')){ tcMemoVisite('tc-ouvrir-notif','');tcOpenNotifPanel(); }
        else if(TC_NOTIF.open)tcRenderNotifPanel();
      },function(){});
  }catch(e){}
}

function tcResetNotifications(){
  TC_NOTIF.list=[]; TC_NOTIF.loaded=false;
  tcCloseNotifPanel();
  var bell=document.getElementById('nav-notif');
  if(bell)bell.style.display='none';
  var badge=document.getElementById('nav-notif-badge');
  if(badge)badge.style.display='none';
}

function _tcGoToMesTops(cineaste,cb){
  closeFiche(true);
  navigate('mes-tops');
  var tabBtn=document.querySelector('.mt-tab-btn[data-mt-tab="tops"]');
  if(tabBtn&&!tabBtn.classList.contains('active'))tabBtn.click();
  var ready=(typeof window.mtOnNavigate==='function')?window.mtOnNavigate():Promise.resolve();
  Promise.resolve(ready).then(function(){cb(cineaste);});
}
function tcSubmitTopFor(cineaste){
  var hasExisting=currentUserJsonName&&(
    (SUPABASE_TOPS[currentUserJsonName]&&SUPABASE_TOPS[currentUserJsonName][cineaste])||
    (currentUserJsonName==='MATHIEU MUZARD'&&MUZARD_DATA&&MUZARD_DATA[cineaste])||
    (currentUserJsonName==='KARINE CNUDDE'&&CNUDDE_DATA&&CNUDDE_DATA[cineaste])
  );
  if(hasExisting){
    _tcGoToMesTops(cineaste,function(c){if(window.mtGoEditTop)window.mtGoEditTop(c);});
  } else {
    _tcGoToMesTops(cineaste,function(c){if(window.mtSetCineaste)window.mtSetCineaste(c);});
  }
}
function tcEditTop(cineaste){_tcGoToMesTops(cineaste,function(c){if(window.mtGoEditTop)window.mtGoEditTop(c);});}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeFiche()});
// Raccourci "/" : focus la recherche (sauf si un champ texte est déjà actif)
document.addEventListener('keydown',function(e){
  if(e.key!=='/') return;
  var tag=document.activeElement&&document.activeElement.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA') return;
  var fiche=document.getElementById('fiche-overlay');
  if(fiche&&fiche.classList.contains('visible')) return;
  var si=document.getElementById('search-input');
  if(si){ e.preventDefault(); si.focus(); }
});

var _contribs=[];
var _lastFocused=null;

// ── ACTUALITÉS ──────────────────────────────────────────────
function tcActuFormatDate(iso){
  if(!iso)return'';
  return tcDateCourte(iso);  // A-078
}

function tcActuTopKey(contributorId,cineaste){return contributorId+'|'+cineaste;}

function tcActuLoadLegacyTopsKeys(offset,pageSize){
  return TC_SB.from('tops').select('contributor_id, cineaste_nom')
    .order('id',{ascending:true})
    .range(offset,offset+pageSize-1)
    .then(function(res){
      // Une liste incomplète ne doit pas être gardée pour entière.
      if(res&&res.error)throw res.error;
      var rows=res.data||[];
      var keys=rows.filter(function(r){return r.contributor_id&&r.cineaste_nom;})
        .map(function(r){return tcActuTopKey(r.contributor_id,r.cineaste_nom);});
      if(rows.length===pageSize){
        return tcActuLoadLegacyTopsKeys(offset+pageSize,pageSize).then(function(more){return keys.concat(more);});
      }
      return keys;
    });
}

// ── APOSTROPHES : RAPPROCHER DEUX ÉCRITURES DU MÊME NOM ────────────
// Les noms venus des fichiers de tops (empreintes json_empreintes) et ceux
// de l'index ne s'ecrivent pas toujours avec la meme apostrophe : « MARC’O »
// avec l'apostrophe typographique (U+2019) d'un cote, « MARC'O » avec
// l'apostrophe droite (U+0027) de l'autre. Compares caractere par
// caractere, ces deux noms ne se reconnaissaient pas : l'actualite
// « a poste un nouveau top pour Marc'O » restait alors inerte, faute de
// trouver la fiche correspondante. Cinq autres cineastes etaient dans ce
// cas : AGATA Antoine d’, D’AMATO, L’HERBIER, O’LEARY et O’NEILL.
// On ramene donc toutes les variantes d'apostrophe a la meme avant de
// comparer. Rendre une chaine vide pour une entree qui n'est pas un nom
// evite au passage qu'elle en reconnaisse une autre par defaut.
function tcCleNomCineaste(nom){
  if(typeof nom!=='string')return '';
  return nom.replace(/[\u2018\u2019\u02BC\u00B4`]/g,"'").toLowerCase();
}

function tcActuOpenCineaste(nom){
  if(!DATA||typeof nom!=='string')return;
  var cle=tcCleNomCineaste(nom);
  if(!cle)return;
  var c=DATA.cineastes.find(function(x){return tcCleNomCineaste(x.nom)===cle;});
  if(c)openFiche(c);
}

// Résout le nom (FR, tel que stocké dans courant_proposals.courant) d'un
// courant cinématographique vers son libellé dans la langue courante, via
// le catalogue bilingue DATA.courants (id, nom_fr, nom_en).
function tcCourantLabelFromName(nomFr){
  if(!nomFr)return '';
  var lang='fr';
  try{ lang=localStorage.getItem('tc-lang')||'fr'; }catch(e){}
  if(lang!=='en'||!DATA||!DATA.courants)return nomFr;
  var row=DATA.courants.find(function(r){return typeof r.nom_fr==='string'&&r.nom_fr.toLowerCase()===nomFr.toLowerCase();});
  return (row&&row.nom_en)?row.nom_en:nomFr;
}

// Résout le même nom vers son type ('courant' ou 'categorie') dans le
// catalogue DATA.courants, pour distinguer les deux dans les textes de
// notification et d'actualités (cf. courant_proposals.courant, stocké en FR).
function tcCourantTypeFromName(nomFr){
  if(!nomFr||!DATA||!DATA.courants)return 'courant';
  var row=DATA.courants.find(function(r){return typeof r.nom_fr==='string'&&r.nom_fr.toLowerCase()===nomFr.toLowerCase();});
  // `row.type` n'est plus forcément 'courant' ou 'categorie' : il peut valoir
  // 'ecole', 'studio'… On passe donc par la famille (utils.js), qui range
  // chaque type dans l'un des deux camps.
  return row?tcCourantTypeFamille(row.type):'courant';
}

// Résout le même nom vers l'identifiant du courant dans le catalogue. C'est
// par cet identifiant que les fiches rangent leurs rattachements (table de
// liaison cineaste_courant), là où courant_proposals les nomme en toutes
// lettres.
function tcCourantIdFromName(nomFr){
  if(!nomFr||!DATA||!DATA.courants)return null;
  var row=DATA.courants.find(function(r){return typeof r.nom_fr==='string'&&r.nom_fr.toLowerCase()===nomFr.toLowerCase();});
  return row?Number(row.id):null;
}

// Items du fil Actualités mis en cache après chargement réseau, pour que les
// clics sur les filtres (Tout/Tops/Courants/Cinéastes) se contentent de
// refiltrer/réafficher sans re-solliciter Supabase.
var _actuItemsCache=null;

// ── Lecture du fil : abrégé par défaut, intégral sur demande ─────────────
// PostgREST plafonne CHAQUE réponse à db.max_rows (~1000 lignes, cf. la note
// de tcLoadAllApprovedSubmissions) : le `.limit(2000)` qui régnait ici ne
// ramenait donc jamais 2000 lignes, il coupait en silence. Le fil était
// tronqué sans que personne le sache.
// On lit maintenant page par page quand le visiteur réclame l'intégralité —
// plus rien ne se perd — et seulement les ACTU_LOT dernières lignes de
// chaque source le reste du temps, pour que l'ouverture de la page reste
// courte. Le bouton « tout afficher » fait passer de l'un à l'autre.
var ACTU_LOT=200;         // lignes lues par source tant que l'intégralité n'est pas demandée
var ACTU_AFFICHES=50;     // actualités déposées d'emblée dans le document
var ACTU_COMPLET=false;   // le visiteur a-t-il réclamé l'intégralité ?
var _actuTronque=false;   // une source a-t-elle été coupée faute de place ?

// Lit une source en entier, page par page, jusqu'à la dernière ligne.
function tcActuLireTout(construire,offset,pageSize){
  offset=offset||0;
  pageSize=pageSize||1000;
  return tcWithRetryTimeout(function(){
    return construire().range(offset,offset+pageSize-1);
  }).then(function(res){
    if(res&&res.error)throw res.error;
    var rows=(res&&res.data)||[];
    if(rows.length<pageSize)return rows;
    return tcActuLireTout(construire,offset+pageSize,pageSize).then(function(suite){
      return rows.concat(suite);
    });
  });
}

// `construire` rend la requête SANS plafond ni plage : on la rappelle à
// chaque tentative (un constructeur Supabase ne se consomme qu'une fois) et
// c'est ici qu'on décide de la lire en entier ou par lot.
function tcActuLire(construire){
  if(ACTU_COMPLET)return tcActuLireTout(construire,0,1000).catch(function(){return[];});
  return tcWithRetryTimeout(function(){
    return construire().limit(ACTU_LOT);
  }).then(function(res){
    if(res&&res.error)throw res.error;
    var rows=(res&&res.data)||[];
    // Le lot revient plein : il reste presque surement des lignes derrière.
    if(rows.length>=ACTU_LOT)_actuTronque=true;
    return rows;
  }).catch(function(){return[];});
}

// ── LES RATTACHEMENTS VALIDÉS, ET LE LOT QUI LES SÉPARAIT ────────────────
// « Un cinéaste, une ligne » (cf. le regroupement dans renderActualites) ne
// peut rassembler que ce qu'il a sous la main. Or le fil ne lit que les
// ACTU_LOT dernières lignes de chaque source : un cinéaste rattaché une
// première fois il y a longtemps, puis une seconde fois aujourd'hui, n'avait
// dans le lot que sa ligne récente. Le groupeur n'y voyait donc qu'un seul
// rattachement et fabriquait une actualité NEUVE, datée du jour, à côté de
// l'ancienne — exactement ce que le regroupement existe pour éviter.
// (Cas observé : COHL, Emile — « Cinéma d'animation » validé le 10 décembre,
// puis « Cinéma muet français » le 14 ; 1 159 validations séparaient les deux,
// pour un lot de 200.)
//
// LE LOT EST CONSERVÉ, et c'est lui qui décide QUELS cinéastes paraissent au
// fil : on ne va pas chercher plus de monde. Une seconde lecture, ciblée par
// nom, ramène ensuite TOUS les rattachements validés de ces cinéastes-là, et
// d'eux seuls — ce qu'il faut pour que la ligne soit complète, et pas une
// ligne de plus. Le fil retrouve ainsi la date du premier rattachement, donc
// sa place d'origine, comme le veut la règle « elle reste où elle est ».
//
// Par paquets de noms : une seule requête citant deux cents noms de cinéastes
// ferait une adresse de plusieurs kilo-octets, que la base peut refuser.
// Chaque paquet qui échoue est simplement ignoré — le fil retombe alors sur le
// comportement d'avant pour les cinéastes concernés, et rien ne casse.
var ACTU_NOMS_PAR_REQUETE=60;

function tcActuLireCourants(){
  var construire=function(){
    return TC_SB.from('courant_proposals').select('*, contributors(display_name)')
      .eq('status','approved').order('reviewed_at',{ascending:false});
  };
  return tcActuLire(construire).then(function(rows){
    // Fil entier demandé : tout est déjà là, le complément ferait double emploi.
    if(ACTU_COMPLET||!rows.length)return rows;
    var noms=[],vus={};
    rows.forEach(function(r){
      var n=r&&r.cineaste_nom;
      if(!n||vus[n])return;
      vus[n]=true;noms.push(n);
    });
    if(!noms.length)return rows;
    var paquets=[];
    for(var i=0;i<noms.length;i+=ACTU_NOMS_PAR_REQUETE)paquets.push(noms.slice(i,i+ACTU_NOMS_PAR_REQUETE));
    return Promise.all(paquets.map(function(lot){
      return tcWithRetryTimeout(function(){
        return TC_SB.from('courant_proposals').select('*, contributors(display_name)')
          .eq('status','approved').in('cineaste_nom',lot);
      }).then(function(res){ return (res&&!res.error&&res.data)||[]; }).catch(function(){return[];});
    })).then(function(listes){
      var connus={};
      rows.forEach(function(r){ connus[String(r.id)]=true; });
      listes.forEach(function(liste){
        liste.forEach(function(r){
          if(!r||connus[String(r.id)])return;
          connus[String(r.id)]=true;
          rows.push(r);
        });
      });
      return rows;
    });
  });
}

// Le bouton ne s'affiche que là où il sert : sur l'onglet Fil, tant que
// l'intégralité n'a pas été demandée, et seulement si une source a bel et
// bien été coupée. Sur un fil déjà entier, il ne ferait rien.
function tcActuMajBouton(){
  var wrap=document.getElementById('actu-plus-wrap');
  if(!wrap)return;
  wrap.style.display=(ACTU_TAB_SELECTED==='fil'&&!ACTU_COMPLET&&_actuTronque)?'':'none';
}

// Le visiteur réclame tout : on relit les sources sans plafond et on déplie
// le fil en entier. Le choix tient jusqu'au rechargement de la page.
function tcActuToutAfficher(){
  if(ACTU_COMPLET)return;
  ACTU_COMPLET=true;
  renderActualites();
}

function renderActualites(){
  var feed=document.getElementById('actu-feed');
  feed.innerHTML='<div class="empty-msg">'+t('actu_chargement')+'</div>';
  _actuTronque=false;
  tcActuMajBouton();
  var reperes=tcLireReperes(TC_SB);
  Promise.all([
    tcActuLire(function(){ return TC_SB.from('cineaste_proposals').select('*').in('status',['pending','approved']).order('submitted_at',{ascending:false}); }),
    reperes.then(tcSoumissionsApprouvees).then(function(r){return r.data||[];}).catch(function(){return[];}),
    tcActuLire(function(){ return TC_SB.from('comments').select('*').is('parent_comment_id',null).order('created_at',{ascending:false}); }),
    reperes.then(function(r){
      return tcListeGardee('clesTops',r&&r.tops,function(){ return tcActuLoadLegacyTopsKeys(0,1000); });
    }).catch(function(){return[];}),
    tcActuLireCourants(),
    tcActuLire(function(){ return TC_SB.from('json_updates').select('*').eq('announce',true).order('created_at',{ascending:false}); }),
    // Les empreintes connues, de la plus récente à la plus ancienne. On ne
    // lit ici que (source, version) : le condensé lui-même, bien plus lourd,
    // n'est chargé que si le visiteur ouvre le détail d'une mise à jour.
    // Lecture directe plutôt que tcActuLire : cette source n'alimente pas le
    // fil, et n'a donc pas à déclencher le bouton « tout afficher ».
    // Table absente (script d'évolution de la base pas encore passé) : la
    // lecture rend une liste vide et le fil s'affiche comme avant.
    tcWithRetryTimeout(function(){
      return TC_SB.from('json_empreintes').select('source,version').order('created_at',{ascending:false}).limit(200);
    }).then(function(res){ return (res&&!res.error&&res.data)||[]; }).catch(function(){return[];})
  ]).then(function(results){
    var props=results[0],subs=results[1],coms=results[2],legacyKeys=new Set(results[3]),courantProps=results[4],jsonUpdates=results[5],empreintes=results[6];
    var items=[];
    props.forEach(function(p){
      var nomComplet=((p.prenom?p.prenom+' ':'')+p.nom).trim();
      var approved=p.status==='approved';
      var nomHtml=tcActuNomInsecable(escapeHtml(nomComplet));
      var label=approved?t('actu_proposition_validee',nomHtml):t('actu_proposition',nomHtml);
      var icon=approved?'✅':'🎬';
      var item={date:p.reviewed_at||p.submitted_at,html:tcActuLigneHtml('<span class="actu-icon">'+icon+'</span>',label),type:'cineastes'};
      // Une proposition validée devient un cinéaste dans l'index : on renseigne
      // sa clé (format "NOM, Prénom") pour rendre la mention cliquable → fiche.
      if(approved){
        var prenom=(p.prenom||'').trim();
        item.cineaste=prenom?(p.nom+', '+prenom):p.nom;
      }
      items.push(item);
    });
    // Détection nouveau/modification : la 1ère soumission approuvée pour un
    // couple (contributeur, cinéaste) est un "nouveau top", les suivantes
    // (ou toute soumission dont la clé existe déjà dans la table tops
    // historique) sont des "modifications".
    var seenKeys=new Set();
    subs.forEach(function(s){
      var dn=(s.contributors&&s.contributors.display_name)||(s.contributor_name||'?');
      var cin=(s.parsed_json&&s.parsed_json.cineaste)||'';
      var key=s.contributor_id&&cin?tcActuTopKey(s.contributor_id,cin):null;
      var isModif=(s.parsed_json&&(s.parsed_json.isModification||s.parsed_json.approvalCount>1))||(key&&(legacyKeys.has(key)||seenKeys.has(key)));
      if(key)seenKeys.add(key);
      var nomHtml=tcActuNomInsecable(formatNomQualifie(cin));
      var label=isModif?t('actu_top_modifie',[escapeHtml(dn),nomHtml]):t('actu_top_nouveau',[escapeHtml(dn),nomHtml]);
      items.push({date:s.reviewed_at||s.submitted_at,html:tcActuLigneHtml(tcActuAvatarHtml(s.contributor_id,dn),label),cineaste:cin,type:'tops'});
    });
    coms.forEach(function(c){
      var dn=tcAuthorLabel(c.author_contributor_id);
      items.push({date:c.created_at,html:tcActuLigneHtml('<span class="actu-icon">💬</span>',t('actu_commentaire',[escapeHtml(dn),tcActuNomInsecable(formatNomQualifie(c.cineaste_nom||''))])),cineaste:c.cineaste_nom,type:'comments'});
    });
    // UN CINÉASTE, UNE LIGNE. Le formulaire « Proposer un courant » accepte
    // quatre rattachements d'un coup et en écrit quatre lignes distinctes —
    // c'est ce qu'attendent la base, la modération, les notifications et
    // « Mes propositions soumises ». Ici seulement, ces lignes se racontent
    // ensemble, et pas seulement celles d'un même envoi : TOUS les
    // rattachements validés d'un même cinéaste tiennent sur une seule
    // actualité. Un rattachement de plus ne crée donc pas une ligne de plus,
    // il complète celle qui existe déjà — c'est pourquoi la clé de
    // regroupement est le seul nom du cinéaste, sans le cinéphile ni
    // l'instant de soumission.
    //
    // ET ELLE RESTE OÙ ELLE EST. La ligne porte la date du PREMIER
    // rattachement validé, pas du dernier : complétée, elle se met à jour
    // sur place au lieu de remonter en tête du fil. Le fil raconte ainsi
    // « ce cinéaste a reçu ses rattachements à cette date-là », et les
    // actualités déjà lues ne se bousculent plus à chaque validation.
    //
    // Le lot de lecture ne tronque plus ce regroupement : les cinéastes
    // présents dans le lot arrivent ici avec TOUS leurs rattachements
    // validés, les plus anciens compris (cf. tcActuLireCourants).
    var courantGroupes=[],courantParCle={};
    courantProps.forEach(function(p){
      var cle=tcCleNomCineaste(p.cineaste_nom||'')||('#'+String(p.id));
      var g=courantParCle[cle];
      if(!g){g=courantParCle[cle]={rows:[]};courantGroupes.push(g);}
      g.rows.push(p);
    });
    // Index nom → fiche, construit une seule fois. La boucle qui suit a
    // besoin des emplacements de courants de chaque cinéaste ; relire les
    // 3 600 fiches à chaque groupe coûterait bien plus cher que cette table.
    var fichesParNom={};
    ((DATA&&DATA.cineastes)||[]).forEach(function(c){
      var k=tcCleNomCineaste(c.nom);
      if(k&&!fichesParNom[k])fichesParNom[k]=c;
    });
    courantGroupes.forEach(function(g){
      // Les rattachements du plus ancien au plus récent : l'id est une
      // séquence. Cet ordre ne sert qu'à départager — le dédoublonnage
      // garde ainsi la plus ancienne saisie, et les courants absents de la
      // fiche gardent entre eux leur ordre d'arrivée.
      var rows=g.rows.slice().sort(function(a,b){return a.id<b.id?-1:(a.id>b.id?1:0);});
      // Un même courant validé deux fois (deux cinéphiles l'ont proposé) ne
      // se dit qu'une fois : on garde la première occurrence, donc la plus
      // ancienne saisie.
      var vus={};
      rows=rows.filter(function(r){
        var k=String(r.courant||'').trim().toLowerCase();
        if(!k||vus[k])return false;
        vus[k]=true;return true;
      });
      if(!rows.length)return;
      // Nom du cinéaste et cinéphile : lus sur le rattachement le plus
      // ancien, avant que la phrase ne soit remise dans l'ordre de la fiche.
      var dn=(rows[0].contributors&&rows[0].contributors.display_name)||'?';
      var cin=rows[0].cineaste_nom||'';
      // L'ORDRE CITÉ EST CELUI DES RANGS DE LA FICHE — rang 1, rang 2, et
      // ainsi de suite, autant qu'il y en a — et non celui des validations.
      // Ces rangs suivent le déroulé de la carrière du cinéaste ; une
      // phrase qui les citerait dans l'ordre où la modération les a
      // acceptés raconterait autre chose. La ligne suit donc la fiche, et
      // se remet d'elle-même dans l'ordre si la fiche est réordonnée.
      // Un courant qui ne figure dans aucun emplacement — fiche absente de
      // l'index, rattachement retiré depuis — passe en fin de phrase.
      var fiche=fichesParNom[tcCleNomCineaste(cin)];
      var rangs={};
      if(fiche)tcCourantIds(fiche).forEach(function(id,i){rangs[String(id)]=i;});
      var rangDe=function(r){
        var rang=rangs[String(tcCourantIdFromName(r.courant||''))];
        return rang===undefined?99:rang;
      };
      rows.sort(function(a,b){
        var ra=rangDe(a),rb=rangDe(b);
        if(ra!==rb)return ra-rb;
        return a.id<b.id?-1:(a.id>b.id?1:0);
      });
      // La ligne porte la date du PREMIER rattachement validé : elle garde
      // ainsi sa place dans le fil quand un rattachement s'y ajoute.
      var date=g.rows.reduce(function(d,r){var x=r.reviewed_at||r.submitted_at;return(!d||new Date(x)<new Date(d))?x:d;},null);
      var noms=rows.map(function(r){return '<span class="actu-courant-name">'+escapeHtml(tcCourantLabelFromName(r.courant||''))+'</span>';});
      var familles=rows.map(function(r){return tcCourantTypeFromName(r.courant||'');});
      var toutesCategories=familles.every(function(f){return f==='categorie';});
      var tousCourants=familles.every(function(f){return f!=='categorie';});
      var nomHtml=tcActuNomInsecable(formatNomQualifie(cin));
      var actuKey,arg;
      if(rows.length===1){
        actuKey=toutesCategories?'actu_categorie_valide':'actu_courant_valide';
        arg=[escapeHtml(dn),nomHtml,noms[0]];
      }else{
        // Un cinéaste peut mêler les deux familles : la phrase le dit alors.
        actuKey=toutesCategories?'actu_categories_valides':(tousCourants?'actu_courants_valides':'actu_courants_categories_valides');
        arg=[escapeHtml(dn),nomHtml,noms];
      }
      items.push({date:date,html:tcActuLigneHtml('<span class="actu-icon">🏷️</span>',t(actuKey,arg)),cineaste:cin,type:'courants'});
    });
    // Versions dont on possède une empreinte, par source, de la plus
    // récente à la plus ancienne : une mise à jour ne peut se raconter top
    // par top que si SA version est là et qu'une version antérieure l'est
    // aussi, faute de quoi il n'y a rien à comparer.
    var empreintesParSource={};
    (empreintes||[]).forEach(function(e){
      if(!e||!e.source)return;
      (empreintesParSource[e.source]=empreintesParSource[e.source]||[]).push(String(e.version));
    });
    // Chaque mise à jour annoncée, accompagnée de la version qui la précède
    // quand il y en a une. L'ordre est celui du fil : la plus récente d'abord.
    var majPaires=jsonUpdates.map(function(u){
      var versions=empreintesParSource[u.source]||[];
      var rang=versions.indexOf(String(u.version));
      return {source:u.source, version:String(u.version),
              precedente:(rang!==-1&&versions[rang+1])||null, date:u.created_at};
    });
    // Une actualité par top ajouté ou modifié : cela demande de comparer deux
    // empreintes, donc d'attendre leur lecture (cf. tcMajChargerChangements).
    // Cette lecture n'échoue jamais — au pire elle ne rend rien, et l'annonce
    // reste groupée comme autrefois.
    return tcMajChargerChangements(majPaires).then(function(changements){
      majPaires.forEach(function(p){
        tcMajItemsActualite(p,changements).forEach(function(it){ items.push(it); });
      });
      items.sort(function(a,b){return new Date(b.date)-new Date(a.date);});
      _actuItemsCache=items;
      applyActuFilterSelection();
    });
  }).catch(function(){
    _actuItemsCache=null;
    _actuTronque=false;
    tcActuMajBouton();
    feed.innerHTML='<div class="empty-msg">'+t('actu_erreur')+'</div>';
  });
}

// ── DÉTAIL D'UNE MISE À JOUR DE TOPS PAR FICHIER EXTERNE ────────────
// « Mathieu Muzard a mis à jour ses tops » ne disait pas lesquels. Cliquer
// sur l'actualité ouvre désormais la liste de ce qui a changé : les
// cinéastes dont le top vient d'entrer dans le fichier, et ceux dont le top
// a été retouché. La comparaison se fait entre l'empreinte de la version
// annoncée et celle de la version précédente (cf. tcEmpreinteTops).
// Les deux empreintes ne sont lues qu'ICI, à l'ouverture du détail : le fil
// d'actualités n'a pas à les télécharger pour rien.

// Le cinéphile derrière un fichier de tops : son profil quand il en a un,
// son nom écrit sinon.
function tcMajAuteur(source){
  var jsonName=source==='muzard'?'MATHIEU MUZARD':'KARINE CNUDDE';
  var cid=tcContribIdByName(jsonName);
  return {id:cid, nom:cid?tcAuthorLabel(cid):(source==='muzard'?'Mathieu Muzard':'Karine Cnudde')};
}

function tcLireEmpreinte(source,version){
  return tcWithRetryTimeout(function(){
    return TC_SB.from('json_empreintes').select('empreinte').eq('source',source).eq('version',version).maybeSingle();
  }).then(function(res){
    if(res&&res.error)throw res.error;
    return (res&&res.data&&res.data.empreinte)||null;
  });
}

// Ajouté = cinéaste absent de la version précédente. Modifié = cinéaste
// déjà présent dont la signature du top a changé. Un top retiré du fichier
// n'est pas listé : l'actualité annonce une mise à jour, pas un ménage.
function tcMajCalculerChangements(avant,apres){
  var ajouts=[],modifies=[];
  Object.keys(apres||{}).forEach(function(nom){
    if(!avant||!Object.prototype.hasOwnProperty.call(avant,nom))ajouts.push(nom);
    else if(avant[nom]!==apres[nom])modifies.push(nom);
  });
  ajouts.sort(function(a,b){return a.localeCompare(b,'fr');});
  modifies.sort(function(a,b){return a.localeCompare(b,'fr');});
  return {ajouts:ajouts,modifies:modifies};
}

// ── UNE ACTUALITÉ PAR TOP AJOUTÉ OU MODIFIÉ ────────────────────
// Une mise à jour du fichier de tops ne se résume plus à une ligne « a mis à
// jour ses tops » : le fil annonce chaque top, un par un, avec la même phrase
// qu'un top envoyé par le formulaire — « a posté un nouveau top pour X »
// pour un top qui entre dans le fichier, « a modifié son top pour X » pour un
// top retouché. Il faut pour cela comparer deux empreintes (cf.
// tcEmpreinteTops), et une empreinte pèse une trentaine de kilo-octets — d'où
// les deux précautions qui suivent.
//
//   1. Le résultat d'une comparaison ne changera JAMAIS : une version
//      publiée ne se réécrit pas. On le garde donc dans le navigateur, et
//      une version déjà racontée ne retélécharge plus rien.
//   2. On ne compare que les ACTU_MAJ_LOT mises à jour les plus récentes
//      encore inconnues du navigateur. Au-delà, l'annonce reste groupée et
//      son détail s'ouvre d'un clic, comme avant : ouvrir Actualités n'a pas
//      à télécharger des années d'archives pour des lignes que personne ne
//      fait défiler jusque-là.
var ACTU_MAJ_LOT=12;
// Le nom de la clé porte un numéro, qui change dès que ce qui a été mis en
// cache ne peut plus être cru sur parole : les navigateurs repartent alors
// d'un cache vide, sans que personne ait à vider quoi que ce soit à la main.
// Numéro 2 : le 11 novembre 2026, une empreinte d'un autre âge avait fait
// passer la totalité du fichier pour modifiée. Numéro 3, le même jour :
// l'empreinte de la 7.8 a été retouchée en base pour taire deux annonces que
// la réparation d'une erreur de ce fichier avait fait naître — une écriture
// en base ne touche pas ce tiroir-ci, d'où le numéro suivant.
var TC_MAJ_CACHE_CLE='tc-maj-changements-3';
var TC_MAJ_CACHE_ANCIENNES=['tc-maj-changements','tc-maj-changements-2'];

// Une paire (version annoncée, version précédente) — ce qui identifie une
// comparaison, et donc une entrée du cache.
function tcMajCle(p){ return p.source+'|'+p.version+'|'+p.precedente; }

function tcMajCacheLire(){
  try{
    var obj=JSON.parse(localStorage.getItem(TC_MAJ_CACHE_CLE)||'{}');
    return (obj&&typeof obj==='object')?obj:{};
  }catch(e){ return {}; }
}
// On réécrit le cache avec les seules comparaisons dont le fil vient de se
// servir : les autres ne sont plus d'aucune utilité et la clé ne grossit donc
// pas indéfiniment. Accessoire comme l'annonce elle-même : un quota dépassé
// ou un navigateur sans stockage ne doit rien empêcher.
function tcMajCacheEcrire(obj){
  try{
    // Les anciennes clés occupent le même quota : on les purge avant d'écrire.
    for(var i=0;i<TC_MAJ_CACHE_ANCIENNES.length;i++) localStorage.removeItem(TC_MAJ_CACHE_ANCIENNES[i]);
    localStorage.setItem(TC_MAJ_CACHE_CLE,JSON.stringify(obj));
  }catch(e){}
}

// ── GARDE-FOU : UNE COMPARAISON QUI N'A PAS DE SENS ──────────────
// Deux empreintes ne se comparent que si la même formule les a calculées
// (cf. tcSignatureFilms). Le 11 novembre 2026, celle de la 7.8 datait d'avant
// l'ajout du drapeau « nc » : aucune des 1285 signatures ne correspondait
// plus, et le fil a annoncé 1285 tops modifiés au lieu de douze. Si cela se
// reproduit, l'annonce groupée vaut mieux qu'un fil noyé sous des lignes
// fausses. Une grosse mise à jour sincère n'est pas gênée : il faut À LA FOIS
// plus de TC_MAJ_MODIFS_MAX lignes ET la moitié du fichier pour qu'on renonce.
var TC_MAJ_MODIFS_MAX=100;    // en deçà, aucun risque d'inonder le fil
var TC_MAJ_MODIFS_PART=0.5;   // part des tops communs au-delà de laquelle on renonce
function tcMajComparaisonCredible(apres,ch){
  if(ch.modifies.length<=TC_MAJ_MODIFS_MAX)return true;
  var communs=Object.keys(apres||{}).length-ch.ajouts.length;
  return communs<=0||ch.modifies.length<communs*TC_MAJ_MODIFS_PART;
}

// Rend une promesse — qui n'échoue jamais — portant les changements connus,
// rangés par clé de paire : { a:[noms ajoutés], m:[noms modifiés] }. Une paire
// absente du résultat n'a pas pu être comparée (première version annoncée,
// empreinte manquante, lecture en panne, ou archive au-delà du lot) :
// l'appelant retombe alors sur l'annonce groupée.
function tcMajChargerChangements(paires){
  var cache=tcMajCacheLire(), resultat={}, aLire={}, aComparer=[];
  paires.forEach(function(p){
    if(!p.precedente)return;                      // rien à quoi comparer
    var cle=tcMajCle(p);
    if(cache[cle]){ resultat[cle]=cache[cle]; return; }
    if(aComparer.length>=ACTU_MAJ_LOT)return;     // archives : annonce groupée
    aComparer.push(p);
    aLire[p.source+'|'+p.version]=true;
    aLire[p.source+'|'+p.precedente]=true;        // une empreinte sert à deux paires
  });
  if(!aComparer.length){ tcMajCacheEcrire(resultat); return Promise.resolve(resultat); }
  var cles=Object.keys(aLire);
  return Promise.all(cles.map(function(k){
    var i=k.indexOf('|');
    // Une empreinte illisible n'est pas une panne : la mise à jour garde son
    // annonce groupée, et le reste du fil s'affiche normalement.
    try{ return tcLireEmpreinte(k.slice(0,i),k.slice(i+1)).catch(function(){ return null; }); }
    catch(e){ return null; }
  })).then(function(lus){
    var empreintes={};
    cles.forEach(function(k,i){ empreintes[k]=lus[i]; });
    aComparer.forEach(function(p){
      var apres=empreintes[p.source+'|'+p.version];
      var avant=empreintes[p.source+'|'+p.precedente];
      if(!apres||!avant)return;                   // empreinte illisible
      var ch=tcMajCalculerChangements(avant,apres);
      if(!tcMajComparaisonCredible(apres,ch))return;   // empreintes incomparables
      resultat[tcMajCle(p)]={a:ch.ajouts, m:ch.modifies};
    });
    tcMajCacheEcrire(resultat);
    return resultat;
  }).catch(function(){ return resultat; });
}

// Les actualités d'une mise à jour : une ligne par top ajouté, une par top
// retouché, cliquables vers la fiche du cinéaste comme n'importe quel top du
// fil. Comparaison impossible — ou version qui n'a finalement rien changé —
// l'annonce groupée d'autrefois, dont le détail s'ouvre d'un clic dès qu'il y
// a deux empreintes à comparer.
function tcMajItemsActualite(p,changements){
  var aut=tcMajAuteur(p.source);
  var avatar=tcActuAvatarHtml(aut.id,aut.nom);
  var ch=changements&&changements[tcMajCle(p)];
  if(ch&&(ch.a.length||ch.m.length)){
    return ch.a.map(function(nom){
      return {date:p.date, html:tcActuLigneHtml(avatar,t('actu_top_nouveau',[escapeHtml(aut.nom),tcActuNomInsecable(formatNomQualifie(nom))])),
              cineaste:nom, type:'tops'};
    }).concat(ch.m.map(function(nom){
      return {date:p.date, html:tcActuLigneHtml(avatar,t('actu_top_modifie',[escapeHtml(aut.nom),tcActuNomInsecable(formatNomQualifie(nom))])),
              cineaste:nom, type:'tops'};
    }));
  }
  var item={date:p.date, html:tcActuLigneHtml(avatar,t('actu_top_json_update',escapeHtml(aut.nom))), type:'tops'};
  if(p.precedente)item.maj={source:p.source, version:p.version, precedente:p.precedente};
  return [item];
}

function tcMajListeCineastes(noms){
  var listDiv=document.createElement('div');
  listDiv.className='cineaste-list';
  listDiv.style.marginTop='0.6rem';
  noms.forEach(function(nom){
    var cleNom=tcCleNomCineaste(nom);
    var c=(cleNom&&DATA&&DATA.cineastes)?DATA.cineastes.find(function(x){
      return tcCleNomCineaste(x.nom)===cleNom;
    }):null;
    var dates=c?formatDates(c):'';
    var row=document.createElement('div');
    row.className='cineaste-row';
    row.innerHTML='<div class="c-bar"></div>'
      +'<div class="c-info"><span class="c-name">'+formatNom(nom)+'</span>'
      +(dates?'<span class="c-dates">'+dates+'</span>':'')+'</div>';
    // Le nom vient du fichier de tops : il n'a pas toujours de fiche en face
    // (cinéaste renommé depuis, ou pas encore créé dans l'index). Sans fiche,
    // la ligne reste affichée — simplement, elle ne mène nulle part.
    if(c)tcRendreActivable(row,function(){closeFiche(true);openFiche(c);},nom);
    listDiv.appendChild(row);
  });
  return listDiv;
}

function tcMajRendreSection(corps,cle,noms){
  var titre=document.createElement('div');
  titre.className='fiche-section';
  titre.style.margin='1.2rem 0 0';
  titre.textContent=t(cle,noms.length);
  corps.appendChild(titre);
  corps.appendChild(tcMajListeCineastes(noms));
}

function tcOuvrirMajDetail(source,version,precedente){
  if(!source||!version||!precedente)return;
  var aut=tcMajAuteur(source);
  document.getElementById('fiche-content').innerHTML=
    '<div class="fiche-header courant-fiche-header">'
      +'<button class="profil-header-back" data-action="close-fiche" title="'+escapeHtml(tcTexte('retour_titre','Retour'))+'">&#8592;</button>'
      +'<div class="fiche-name" style="font-size:30px">'+escapeHtml(t('actu_maj_titre'))+'</div>'
      +'<div class="fiche-dates">'+escapeHtml(t('actu_maj_soustitre',[aut.nom,version]))+'</div>'
    +'</div>'
    +'<div id="maj-detail-corps" style="margin:1.2rem 1.8rem 1.8rem">'
      +'<div class="empty-msg">'+escapeHtml(t('actu_chargement'))+'</div>'
    +'</div>';
  tcOuvrirOverlay(t('actu_maj_titre'), null, {t:'maj', c:source+'/'+version});

  Promise.all([tcLireEmpreinte(source,precedente),tcLireEmpreinte(source,version)]).then(function(emp){
    var corps=document.getElementById('maj-detail-corps');
    if(!corps)return;   // le visiteur a refermé entre-temps
    var ch=tcMajCalculerChangements(emp[0],emp[1]);
    corps.innerHTML='';
    if(!ch.ajouts.length&&!ch.modifies.length){
      corps.innerHTML='<div class="empty-msg">'+escapeHtml(t('actu_maj_aucun'))+'</div>';
      return;
    }
    if(ch.ajouts.length)tcMajRendreSection(corps,'actu_maj_ajoutes',ch.ajouts);
    if(ch.modifies.length)tcMajRendreSection(corps,'actu_maj_modifies',ch.modifies);
  }).catch(function(){
    var corps=document.getElementById('maj-detail-corps');
    if(corps)corps.innerHTML='<div class="empty-msg">'+escapeHtml(t('actu_maj_erreur'))+'</div>';
  });
}

// ── Onglets de la page Actualités (Fil / Hommages) ───────────
// Hommages a sa propre adresse, « #hommages », pour qu'un lien puisse y mener.
// Pour les reseaux sociaux, c'est hommages.html qu'il faut partager : ils
// ignorent ce qui suit le « # » et montreraient l'apercu de l'accueil.
var ACTU_TAB_SELECTED='fil';
function tcAdresseActualites(){
  return ACTU_TAB_SELECTED==='hommages'?'#hommages':'#actualites';
}
function applyActuTabSelection(){
  var tabs=document.getElementById('actu-tabs');
  if(tabs){
    tabs.querySelectorAll('.actu-tab-btn').forEach(function(btn){
      btn.classList.toggle('active',btn.getAttribute('data-actu-tab')===ACTU_TAB_SELECTED);
    });
  }
  var feed=document.getElementById('actu-feed');
  var diapo=document.getElementById('hommages-diapo');
  var filters=document.getElementById('actu-filters');
  if(feed)feed.style.display=(ACTU_TAB_SELECTED==='fil')?'':'none';
  if(diapo)diapo.style.display=(ACTU_TAB_SELECTED==='hommages')?'':'none';
  if(filters)filters.style.display=(ACTU_TAB_SELECTED==='fil')?'':'none';
  tcActuMajBouton();
  if(ACTU_TAB_SELECTED==='hommages')renderHommages();
}

// ── Filtres du fil Actualités (Tout / Tops / Courants / Cinéastes) ──
var ACTU_FILTER_SELECTED='all';
// ── Rattachements aux courants dans « Tout » : masqués par défaut ──
// Nombreux, ils noyaient le reste du fil. Sous « Tout », ils n'apparaissent
// que si le visiteur coche le bouton ; le filtre « Courants » les montre
// toujours. Le choix est retenu par ce navigateur (simple confort : s'il ne
// peut pas l'être, on revient au défaut, masqué).
var ACTU_RATTACHEMENTS=false;
try{ ACTU_RATTACHEMENTS=localStorage.getItem('tc-actu-rattachements')==='1'; }catch(e){}
function tcActuBasculerRattachements(){
  ACTU_RATTACHEMENTS=!ACTU_RATTACHEMENTS;
  try{ localStorage.setItem('tc-actu-rattachements',ACTU_RATTACHEMENTS?'1':'0'); }catch(e){}
  applyActuFilterSelection();
}
function applyActuFilterSelection(){
  var bar=document.getElementById('actu-filters');
  if(bar){
    bar.querySelectorAll('.actu-filter-btn').forEach(function(btn){
      btn.classList.toggle('active',btn.getAttribute('data-actu-filter')===ACTU_FILTER_SELECTED);
    });
  }
  // Le bouton n'a de sens que sous « Tout ».
  var bascule=document.getElementById('actu-rattachements-btn');
  if(bascule){
    bascule.style.display=(ACTU_FILTER_SELECTED==='all')?'':'none';
    bascule.setAttribute('aria-pressed',ACTU_RATTACHEMENTS?'true':'false');
  }
  var feed=document.getElementById('actu-feed');
  if(!feed||!_actuItemsCache)return;
  var items=(ACTU_FILTER_SELECTED==='all')
    ?(ACTU_RATTACHEMENTS?_actuItemsCache:_actuItemsCache.filter(function(it){return it.type!=='courants';}))
    :_actuItemsCache.filter(function(it){return it.type===ACTU_FILTER_SELECTED;});
  if(!items.length){feed.innerHTML='<div class="empty-msg">'+t('actu_vide')+'</div>';tcActuMajBouton();return;}
  // Déposer des milliers de lignes d'un coup dans le document rendait
  // l'arrivée sur la page interminable : on n'en met que les premières, et
  // le bouton déplie le reste quand on le lui demande.
  var montres=ACTU_COMPLET?items:items.slice(0,ACTU_AFFICHES);
  feed.innerHTML=montres.map(function(it){
    var cleActu=tcCleNomCineaste(it.cineaste);
    var clickable=!!cleActu&&getLetterData(it.cineaste.charAt(0).toUpperCase()).some(function(c){return tcCleNomCineaste(c.nom)===cleActu;});
    var cls=clickable?' actu-item-clickable':'';
    var attr=clickable?' data-action="tc-actu-open" data-cineaste="'+escapeHtml(it.cineaste)+'"':'';
    // Une mise à jour de tops par fichier externe n'ouvre pas une fiche de
    // cinéaste mais son propre détail : la liste de ce qui a changé.
    if(it.maj){
      cls=' actu-item-clickable';
      attr=' data-action="tc-maj-open" data-source="'+escapeHtml(it.maj.source)+'" data-version="'+escapeHtml(it.maj.version)+'" data-precedente="'+escapeHtml(it.maj.precedente)+'"';
    }
    return'<div class="actu-item'+cls+'"'+attr+'><div class="actu-text">'+it.html+'</div><div class="actu-date">'+tcActuFormatDate(it.date)+'</div></div>';
  }).join('');
  tcActuMajBouton();
}

// ── Hommages — les cinéastes disparus dans l'année choisie ───────────────
// Tous les portraits de l'année sont là ensemble, et on les parcourt en
// descendant la page. Ni flèche, ni compteur, ni défilement automatique :
// c'est un lieu de recueillement, rien n'y presse le visiteur.
//
// Un cinéaste est retenu si sa colonne "deces" vaut l'année choisie et
// "vivant" vaut false. D'un duo, seule paraît la personne disparue cette
// année-là, avec son nom, ses dates et sa photo ; son clic ouvre la fiche du
// duo, puisqu'il n'y en a qu'une.
var HOMMAGES_ANNEES=11;      // l'année en cours et les dix précédentes
var HOMMAGES_YEAR=null;      // null : le visiteur n'a pas encore choisi
var HOMMAGES_LISTE=[];
// Un duo saisi « NOM1 & NOM2 » n'a pas de prénoms en base. On les écrit ici
// pour que chacun soit nommé en entier. Un duo de cette forme à ajouter :
// son nom exact dans la base, puis les deux personnes dans le même ordre.
var HOMMAGES_NOMS_COMPLETS={
  'ABRAHAMS & ZUCKER':['ABRAHAMS, Jim',null],
  'ALOV & NAUMOV':[null,'NAUMOV, Vladimir'],
  'GIANIKIAN & RICCI LUCCHI':['GIANIKIAN, Yervant','RICCI LUCCHI, Angela'],
  'HUMBERT & PENZEL':[null,'PENZEL, Werner'],
  'STRAUB & HUILLET':['STRAUB, Jean-Marie',null]
};
function tcHommagesDeLAnnee(year){
  var liste=[];
  if(!DATA)return liste;
  DATA.cineastes.forEach(function(c){
    var membres=c.duo&&Array.isArray(c.naissance)&&Array.isArray(c.deces)?tcDuoMembres(c.nom):null;
    if(!membres){
      if(c.deces===year&&c.vivant===false)
        liste.push({fiche:c,nom:c.nom,dates:formatDates(c),photo:buildPhotoHtml(c.photo_tmdb,'hommage-photo',300,c.nom)});
      return;
    }
    for(var i=0;i<2;i++){
      // « vivant » est un couple, ou une seule valeur qui vaut pour les deux.
      if(c.deces[i]!==year||(Array.isArray(c.vivant)?c.vivant[i]:c.vivant)!==false)continue;
      // Une seule photo TMDB pour le duo : on ne sait pas qui elle montre
      // (cf. buildPhotoHtml, qui la rattache au premier membre).
      var chemin=Array.isArray(c.photo_tmdb)?c.photo_tmdb[i]:(i===0?c.photo_tmdb:null);
      liste.push({
        fiche:c,
        nom:(HOMMAGES_NOMS_COMPLETS[c.nom]||[])[i]||membres[i],
        dates:formatDateSimple(c.naissance[i],c.deces[i],false),
        photo:chemin
          ?buildPhotoHtml(chemin,'hommage-photo',300,membres[i])
          :tcPortraitLocalHtml(tcLocalPortraitDuoCandidates(c.nom)[i],'hommage-photo')
      });
    }
  });
  liste.sort(function(a,b){return tcComparerNoms(a.nom,b.nom);});
  return liste;
}
// Sans choix du visiteur : l'année la plus récente qui a un hommage. Sans
// cela, la section s'ouvrirait sur une page vide chaque mois de janvier.
function tcHommagesAnneeParDefaut(){
  var courante=new Date().getFullYear();
  for(var y=courante;y>courante-HOMMAGES_ANNEES;y--){
    if(tcHommagesDeLAnnee(y).length)return y;
  }
  return courante;
}
function tcHommagesOuvrir(i){
  if(HOMMAGES_LISTE[i])openFiche(HOMMAGES_LISTE[i].fiche);
}
function tcHommagesChoisirAnnee(annee){
  HOMMAGES_YEAR=annee;
  renderHommages();
  // La rangée vient d'être refaite : on rend le clavier à l'année choisie.
  var actif=document.querySelector('.hommages-annee[aria-pressed="true"]');
  if(actif)actif.focus({preventScroll:true});
}
// Les portraits se découvrent lentement, à mesure qu'on descend vers eux.
function tcHommagesDecouvrir(container){
  var items=container.querySelectorAll('.hommage');
  var immobile=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(immobile||typeof window.IntersectionObserver!=='function')return;
  var guetteur=new window.IntersectionObserver(function(entrees){
    entrees.forEach(function(e){
      if(!e.isIntersecting)return;
      e.target.classList.remove('hommage-attente');
      guetteur.unobserve(e.target);
    });
  },{rootMargin:'0px 0px -6% 0px'});
  items.forEach(function(el){
    el.classList.add('hommage-attente');
    guetteur.observe(el);
  });
}
// Le prénom, puis le nom au-dessous, sans virgule. Un nom d'une seule pièce
// (« MARC'O ») tient sur une ligne.
function tcHommageNomHtml(nom){
  nom=tcNomNu(nom);
  var i=nom.indexOf(','),prenom=i===-1?'':nom.slice(i+1).trim();
  return (prenom?'<span class="hommage-prenom">'+escapeHtml(prenom)+'</span> ':'')
    +'<b>'+escapeHtml(i===-1?nom:nom.slice(0,i).trim())+'</b>';
}
function renderHommages(){
  var container=document.getElementById('hommages-diapo');
  if(!container)return;
  if(!DATA){container.innerHTML='<div class="empty-msg">'+t('hommages_chargement')+'</div>';return;}
  var annee=HOMMAGES_YEAR||tcHommagesAnneeParDefaut();
  HOMMAGES_LISTE=tcHommagesDeLAnnee(annee);
  var courante=new Date().getFullYear(),annees='';
  for(var y=courante;y>courante-HOMMAGES_ANNEES;y--){
    annees+='<button type="button" class="hommages-annee" data-action="hommages-annee" data-annee="'+y+'" aria-pressed="'+(y===annee)+'">'+y+'</button>';
  }
  var portraits=HOMMAGES_LISTE.map(function(h,i){
    return '<button type="button" class="hommage" data-action="hommages-open" data-index="'+i+'">'
      // L'initiale est gravée sous la photo : elle ne se voit que s'il n'y en a pas.
      +'<span class="hommage-cadre" data-initiale="'+escapeHtml(h.nom.charAt(0).toUpperCase())+'">'
        +h.photo
      +'</span>'
      +'<span class="hommage-nom">'+tcHommageNomHtml(h.nom)+'</span>'
      +'<span class="hommage-dates">'+escapeHtml(h.dates)+'</span>'
    +'</button>';
  }).join('');
  container.innerHTML='<div class="hommages-salle">'
    +'<div class="hommages-titre">'+annee+'</div>'
    +'<div class="hommages-annees" role="group" aria-label="'+escapeHtml(t('hommages_year_label'))+'">'+annees+'</div>'
    +(portraits?'<div class="hommages-mur">'+portraits+'</div>'
               :'<div class="hommages-vide">'+t('hommages_vide')+'</div>')
    +'</div>';
  wirePortraitFallbacks(container);
  // Une photo TMDB qui ne répond pas laisse voir l'initiale, pas une icône cassée.
  container.querySelectorAll('img.hommage-photo:not(.photo-portrait-fallback)').forEach(function(img){
    img.addEventListener('error',function(){
      var vide=document.createElement('div');
      vide.className='hommage-photo hommage-photo-empty';
      img.replaceWith(vide);
    });
  });
  tcHommagesDecouvrir(container);
}

// La page Cinéphiles était reconstruite de fond en comble à chaque visite :
// les 24 bulles effacées puis refabriquées, et une image d'avatar relancée
// pour chacune. 46 ms de page figée sur un appareil modeste, pour aboutir
// exactement au même affichage qu'avant.
//
// On note donc de quoi dépend ce qui est affiché — qui, combien de tops,
// quel avatar, quelle langue — et si rien n'a bougé on ne touche à rien.
// Les pastilles « en ligne », elles, continuent d'être rafraîchies : c'est
// la seule chose qui change d'une minute à l'autre.
var _tcContribSignature=null;

function renderContributeurs(){
  if(!DATA)return;
  var list=document.getElementById('contrib-list');
  _contribs=CONTRIB_DATA
    .filter(function(c){return c.json_name;})
    .map(function(c){
      var dn=c.json_name;
      var nb=(IMPORTED_COUNTS[dn]||{tops:0}).tops;
      return{name:dn,tops:nb,is_admin:!!c.is_admin};
    });
  _contribs.sort(function(a,b){return b.tops-a.tops});
  var maxTops=_contribs.length>0?_contribs[0].tops:1;

  var signature=(document.documentElement.getAttribute('lang')||'fr')+'|'
    +_contribs.map(function(c){
      var imp=IMPORTED_COUNTS[c.name]||{tops:0,films:0};
      return c.name+':'+imp.tops+':'+imp.films+':'+(c.is_admin?1:0)+':'+(AVATAR_URLS[c.name]||'');
    }).join('|');
  if(signature===_tcContribSignature&&list.querySelectorAll('.contrib-bubble').length===_contribs.length){
    tcRefreshOnlineBadges();
    return;
  }
  _tcContribSignature=signature;

  // Deux groupes, chacun dans l'ordre des tops : d'abord ceux qui ont mis un
  // avatar, en grand ; puis les autres, en tuiles plus compactes.
  list.innerHTML='';
  var groupes=[true,false].map(function(avecAvatar){
    var g=document.createElement('div');
    g.className='contrib-groupe'+(avecAvatar?' is-avatars':'');
    return g;
  });
  _contribs.forEach(function(c){
    var ratio=c.tops/maxTops;
    var tier=ratio>0.75?4:ratio>0.5?3:ratio>0.25?2:1;
    var div=document.createElement('div');
    div.className='contrib-bubble';
    div.setAttribute('data-tops-tier',tier);
    div.setAttribute('data-name',c.name);
    var initiales=getInitiales(c.name);
    var avatarFilename=getAvatarFilename(c.name);
    var avId='av-'+c.name.replace(/[^a-zA-Z0-9]/g,'_');
    var avatarHtml='<div class="contrib-avatar-wrap"><div class="contrib-avatar-placeholder" id="'+avId+'">'+initiales+'</div><span class="online-dot" style="display:none"></span></div>';
    var imp=IMPORTED_COUNTS[c.name]||{tops:0,films:0};
    div.innerHTML='<div class="contrib-bubble-band"></div>'
      +avatarHtml
      +'<div class="contrib-card-texte">'
      +'<div class="contrib-card-name">'+formatContribName(c.name)+'</div>'
      +'<div class="contrib-card-stat">'
      +'<span class="contrib-card-stat-num">'+imp.tops+'</span> '
      +'<span class="contrib-card-stat-label">'+t('card_tops',imp.tops)+'</span>'
      +'</div>'
      +(c.is_admin?'<div class="contrib-admin-badge">Admin</div>':'')
      +'</div>';

    tcRendreActivable(div, function(){
      navigateProfil(div.getAttribute('data-name'));
    }, formatContribNamePlain(c.name));
    groupes[AVATAR_URLS[c.name]?0:1].appendChild(div);
    // Charger la photo depuis Supabase si disponible
    if(AVATAR_URLS[c.name]){
      (function(id,url,name){
        var img=new Image();
        img.onload=function(){
          var el=document.getElementById(id);
          if(el){
            var imgEl=document.createElement('img');
            imgEl.className='contrib-avatar';
            imgEl.src=url;
            imgEl.alt=name;
            imgEl.loading='lazy';
            el.parentNode.replaceChild(imgEl,el);
          }
        };
        img.src=url;
      })(avId,AVATAR_URLS[c.name],c.name);
    }
  });
  groupes.forEach(function(g){ if(g.children.length)list.appendChild(g); });
  tcRefreshOnlineBadges();
}
function openContribDetail(name){
  var cin=DATA.cineastes.filter(function(c){return c.tops_contributeurs&&c.tops_contributeurs.indexOf(name)!==-1});
  cin.sort(function(a,b){return a.nom.localeCompare(b.nom,'fr')});
  var favs=FAVORIS[name]||[];
  var favsHtml=favs.length
    ?'<div class="fiche-section" style="margin:1.2rem 1.8rem 0.5rem">'+t('profil_cin_favoris')+'</div>'
     +'<div class="contrib-grid" style="padding:0 1.8rem">'+favs.map(function(f){return '<span class="contrib-tag" style="cursor:default">&#10084; '+escapeHtml(f)+'</span>'}).join('')+'</div>'
    :'';
  var listDiv=document.createElement('div');
  listDiv.className='cineaste-list';
  listDiv.style.marginTop='1rem';
  cin.forEach(function(c){
    var dates=formatDates(c);var dh=dates?'<span class="c-dates">'+dates+'</span>':'';
    var row=document.createElement('div');
    row.className='cineaste-row';
    row.innerHTML='<div class="c-bar"></div>'
      +'<div class="c-info"><span class="c-name">'+formatNom(c.nom)+'</span>'+dh+'</div>';
    row.setAttribute('data-nom',c.nom);
    tcRendreActivable(row, function(){
      var nom=row.getAttribute('data-nom');
      closeFiche(true);
      var found=DATA.cineastes.find(function(x){return x.nom===nom;});
      if(found)openFiche(found);
    }, c.nom);
    listDiv.appendChild(row);
  });
    var sqW=Math.max(20,Math.min(80,Math.round(20+(cin.length/24)*60)))+'px';
  document.getElementById('fiche-content').innerHTML=
    '<div class="fiche-back" data-action="close-fiche">'+escapeHtml(tcTexte('retour_fleche','\u2190 Retour'))+'</div>'
    +'<div class="fiche-header" style="--sq:'+sqW+'">' 
      +'<div class="fiche-name" style="font-size:30px">'+formatContribNamePlain(name)+'</div>'
      +'<div class="fiche-dates">'+t('tops_postes',cin.length)+'</div>'
    +'</div>'
    +favsHtml
    +'<div class="fiche-section" style="margin:1.2rem 1.8rem 0.5rem">'+t('cin_classes')+'</div>'
    +'<div id="contrib-detail-list"></div>';

  document.getElementById('contrib-detail-list').appendChild(listDiv);
  tcOuvrirOverlay(formatContribNamePlain(name), null, {t:'phile', c:name});
}

// Année de naissance utilisée pour le tri « plus vieux → plus jeune » de la
// fiche courant/catégorie : pour un duo (naissance = tableau), on retient la
// naissance la plus ancienne connue des deux membres.
// Une naissance notée « ? » ne se range nulle part sur cet axe : elle sort du
// tri comme une naissance absente, et la fiche se retrouve en fin de liste
// avec les autres sans date.
function tcCourantDetailBirthYear(c){
  if(c.duo&&Array.isArray(c.naissance)){
    var vals=c.naissance.map(tcAnneeNombre).filter(function(n){return n;});
    return vals.length?Math.min.apply(null,vals):null;
  }
  return tcAnneeNombre(c.naissance);
}
// Sélecteur de tri de la fiche courant/catégorie : 'age' (par défaut, du
// plus vieux au plus jeune) ou 'alpha' (ordre alphabétique).
var COURANT_DETAIL_SORT='age';
// Affichage des cinéastes : 'liste' (par défaut) ou 'portraits'.
var COURANT_DETAIL_VUE='liste';
var _courantDetailCineastes=null;
function tcSortCourantDetailList(list){
  var sorted=list.slice();
  if(COURANT_DETAIL_SORT==='alpha'){
    sorted.sort(function(a,b){return tcComparerNoms(a.nom,b.nom);});
  } else {
    sorted.sort(function(a,b){
      var ya=tcCourantDetailBirthYear(a),yb=tcCourantDetailBirthYear(b);
      if(ya==null&&yb==null)return tcComparerNoms(a.nom,b.nom);
      if(ya==null)return 1;
      if(yb==null)return -1;
      if(ya!==yb)return ya-yb;
      return tcComparerNoms(a.nom,b.nom);
    });
  }
  return sorted;
}
// ── LE NOM SUR UNE LIGNE, LE PRÉNOM SUR LA SUIVANTE ─────────────────────
// Pour l'affichage « Portraits » ; la liste garde « NOM, Prénom » (formatNom).
// Trois formes existent en base : « NOM, Prénom » (et « NOM, Prénom & Prénom »
// pour une fratrie), un nom seul, et « NOM & NOM » pour un duo — chacun des
// deux noms prend alors sa propre ligne.
function tcNomDeuxLignesHtml(nom){
  nom=tcNomNu(nom);
  var i=nom.indexOf(',');
  var familles=(i===-1?nom:nom.slice(0,i)).split(' & ');
  var prenom=i===-1?'':nom.slice(i+1).trim();
  return familles.map(function(f,k){
    return '<b class="nom-famille">'+escapeHtml(f.trim())+(k<familles.length-1?'\u00a0&amp;':'')+'</b>';
  }).join(' ')+(prenom?' <span class="nom-prenom">'+escapeHtml(prenom)+'</span>':'');
}
// La largeur qu'il faut à un nom de famille : celle du nom entier s'il est
// simple ; s'il est composé, celle de la plus longue de ses deux lignes, à la
// meilleure coupure possible (une espace, ou après un trait d'union).
function tcLargeurNomFamille(texte,mesurer){
  var largeur=mesurer(texte);
  var re=/[ -]/g,m;
  while((m=re.exec(texte))){
    var debut=texte.slice(0,m.index+(m[0]==='-'?1:0)),fin=texte.slice(m.index+1);
    if(debut&&fin)largeur=Math.min(largeur,Math.max(mesurer(debut),mesurer(fin)));
  }
  return largeur;
}
// Réduit la police des seuls noms de famille qui débordent, et juste assez
// pour qu'ils tiennent. Sans effet tant que la fiche n'est pas visible.
var _tcMesureNoms=null;
function tcAjusterNomsFamille(racine){
  var noms=racine?Array.prototype.slice.call(racine.querySelectorAll('.nom-famille')):[];
  if(!noms.length||!racine.clientWidth)return;
  noms.forEach(function(el){ if(el.style.fontSize)el.style.fontSize=''; });
  if(!_tcMesureNoms)_tcMesureNoms=document.createElement('canvas').getContext('2d');
  if(!_tcMesureNoms)return;
  var style=getComputedStyle(noms[0]),corps=parseFloat(style.fontSize);
  _tcMesureNoms.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
  var mesurer=function(s){ return _tcMesureNoms.measureText(s).width; };
  // Toutes les lectures d'abord, les écritures ensuite : une seule mise en page.
  var corpsVoulus=noms.map(function(el){
    // Une vignette hors de l'écran n'est pas mise en page (content-visibility) :
    // on lit donc la largeur de la vignette, que le nom occupe en entier.
    var dispo=el.closest('.mt-vignette').clientWidth-1;
    var voulu=tcLargeurNomFamille(el.textContent,mesurer);
    return dispo>0&&voulu>dispo?Math.floor(corps*dispo/voulu*10)/10:0;
  });
  noms.forEach(function(el,k){ if(corpsVoulus[k])el.style.fontSize=corpsVoulus[k]+'px'; });
}
// Refait l'ajustement quand la largeur de la fiche change, et quand la police
// du site finit d'arriver.
var _tcSuiviNoms=null;
function tcSuivreNomsFamille(container){
  if(_tcSuiviNoms){ _tcSuiviNoms.disconnect(); _tcSuiviNoms=null; }
  if(typeof window.ResizeObserver==='function'){
    var largeur=container.clientWidth;
    _tcSuiviNoms=new window.ResizeObserver(function(){
      if(container.clientWidth===largeur)return;
      largeur=container.clientWidth;
      tcAjusterNomsFamille(container);
    });
    _tcSuiviNoms.observe(container);
  }
  if(document.fonts&&document.fonts.status!=='loaded'){
    document.fonts.ready.then(function(){ if(container.isConnected)tcAjusterNomsFamille(container); });
  }
}
function renderCourantDetailList(){
  var container=document.getElementById('contrib-detail-list');
  if(!container||!_courantDetailCineastes)return;
  var toggle=document.getElementById('courant-detail-sort-toggle');
  if(toggle){
    toggle.querySelectorAll('.ranking-toggle-btn').forEach(function(btn){
      btn.classList.toggle('active',btn.getAttribute('data-mode')===COURANT_DETAIL_SORT);
    });
  }
  var vues=document.getElementById('courant-detail-vue-toggle');
  if(vues){
    vues.querySelectorAll('.ranking-toggle-btn').forEach(function(btn){
      btn.classList.toggle('active',btn.getAttribute('data-mode')===COURANT_DETAIL_VUE);
    });
  }
  if(COURANT_DETAIL_VUE==='liste'){
    container.className='cineaste-list courant-liste';
    container.innerHTML='';
    tcSortCourantDetailList(_courantDetailCineastes).forEach(function(c){
      var dates=formatDates(c);
      var row=document.createElement('div');
      row.className='cineaste-row';
      row.innerHTML='<div class="c-bar"></div>'
        +'<div class="c-info"><span class="c-name">'+formatNom(c.nom)+'</span>'
        +(dates?'<span class="c-dates">'+dates+'</span>':'')+'</div>';
      tcRendreActivable(row,function(){
        closeFiche(true);
        openFiche(c);
      });
      container.appendChild(row);
    });
    return;
  }
  container.className='courant-mur';
  container.innerHTML=tcSortCourantDetailList(_courantDetailCineastes).map(function(c){
    var dates=formatDates(c);
    return '<button type="button" class="mt-vignette" data-action="portrait-fiche" data-cineaste="'+escapeHtml(c.nom)+'">'
      +tcPortraitMurHtml(c.nom,185)
      +'<span class="mt-vignette-nom">'+tcNomDeuxLignesHtml(c.nom)+'</span>'
      +(dates?'<span class="mt-vignette-meta">'+dates+'</span>':'')
    +'</button>';
  }).join('');
  tcCablerPortraits(container);
  tcAjusterNomsFamille(container);
}

// ── LES ETIQUETTES DE COURANT MENENT A LA FICHE DU COURANT ──────────────
// Le nom d'un courant s'affichait sans mener nulle part sur la fiche cineaste
// comme dans le portrait de cinephile, alors que la frise des Statistiques,
// elle, ouvrait deja la fiche du courant : le meme libelle etait cliquable ici
// et mort la. Toute etiquette portant un « data-courant-id » ouvre desormais
// cette fiche.
//
// AUCUN CHANGEMENT D'APPARENCE : ce sont les memes <span>, avec les memes
// classes. On n'y ajoute que ce qui rend un element utilisable sans souris —
// role="button", tabindex, Entree et Espace — par tcRendreActivable, comme
// partout ailleurs sur le site.
//
// Pas d'aria-label : le texte de l'etiquette est deja le nom du courant (et,
// dans le portrait, son nombre d'occurrences), et un libelle impose le
// masquerait au lecteur d'ecran.
function tcActiverEtiquettesCourant(racine){
  if(!racine) return;
  racine.querySelectorAll('[data-courant-id]').forEach(function(el){
    var id=Number(el.getAttribute('data-courant-id'));
    if(!id) return;
    tcRendreActivable(el, function(){
      // Depuis une fiche deja ouverte, on enchaine (l'etape d'historique de
      // la fiche quittee reste en place, et le Retour y ramenera) ; depuis une
      // page, il n'y a rien a refermer.
      if(tcFicheOuverte()) closeFiche(true);
      openCourantDetail(id);
    });
  });
}

// `vue` et `tri` ne sont fournis qu'au Retour, pour rouvrir la fiche telle
// qu'on l'avait laissée (cf. tcRestituerFiche).
function openCourantDetail(courantId,vue,tri){
  var courant=tcCourantLabel(courantId);
  var cin=DATA.cineastes.filter(function(c){
    return tcCourantIds(c).indexOf(courantId)!==-1;
  });
  COURANT_DETAIL_SORT=tri||'age';
  COURANT_DETAIL_VUE=vue||'liste';
  _courantDetailCineastes=cin;
  var courFlagInner=tcCourantFlagHtml(courantId,'fiche-flag');
  var courFlagsHtml=courFlagInner?('<div class="fiche-flags">'+courFlagInner+'</div>'):'';
  var courYears=tcCourantYears(courantId);
  var courYearsHtml=courYears?'<div class="fiche-dates">'+courYears+'</div>':'';
  document.getElementById('fiche-content').innerHTML=
    '<div class="fiche-header courant-fiche-header">'
      +'<button class="profil-header-back" data-action="close-fiche" title="'+escapeHtml(tcTexte('retour_titre','Retour'))+'">&#8592;</button>'
      +'<div class="fiche-name" style="font-size:30px">'+escapeHtml(courant)+'</div>'
      +courFlagsHtml
      +courYearsHtml
      +'<div class="fiche-dates">'+cin.length+' '+t('occurrences_in_ranking')+'</div>'
    +'</div>'
    // LE TEXTE DE PRESENTATION EST HORS DU HEADER, ET C'EST VOULU.
    // Il y a d'abord ete pose, sur le noir : une notice longue en creme clair
    // sur fond noir se lit mal, le contraste inverse fatiguant sur cette
    // longueur. Elle est donc
    // rendue juste en dessous, sur le creme de la fiche, ou elle se lit
    // comme du texte courant. Elle arrive apres coup (voir
    // tcRemplirPresentationCourant) : la fiche ne l'attend pas pour
    // s'ouvrir, et le bloc reste absent tant qu'il n'y a rien a y mettre.
    // Jamais de cadre vide.
    //
    // C'EST UN <div> ET NON UN <p> : les notices font plusieurs paragraphes,
    // et un <p> ne peut pas en contenir d'autres. Les alineas sont poses par
    // tcPosePresentation, qui cree un <p> par paragraphe.
    +'<div class="fiche-presentation" id="courant-presentation" data-courant="'+escapeHtml(String(courantId))+'" hidden></div>'
    +'<div class="fiche-section" style="margin:1.2rem 1.8rem 0.5rem">'+t('cin_classes')+'</div>'
    +'<div class="courant-commandes">'
    +'<div id="courant-detail-vue-toggle" class="ranking-toggle">'
      +'<button type="button" class="ranking-toggle-btn" data-action="courant-detail-vue" data-mode="liste" data-i18n="courant_vue_liste">'+t('courant_vue_liste')+'</button>'
      +'<button type="button" class="ranking-toggle-btn" data-action="courant-detail-vue" data-mode="portraits" data-i18n="courant_vue_portraits">'+t('courant_vue_portraits')+'</button>'
    +'</div>'
    +'<div id="courant-detail-sort-toggle" class="ranking-toggle">'
      +'<button type="button" class="ranking-toggle-btn" data-action="courant-detail-sort" data-mode="age" data-i18n="courant_sort_age">'+t('courant_sort_age')+'</button>'
      +'<button type="button" class="ranking-toggle-btn" data-action="courant-detail-sort" data-mode="alpha" data-i18n="courant_sort_alpha">'+t('courant_sort_alpha')+'</button>'
    +'</div>'
    +'</div>'
    +'<div id="contrib-detail-list"></div>';

  renderCourantDetailList();
  tcRemplirPresentationCourant(courantId);
  tcOuvrirOverlay(courant, null, {t:'cour', c:courantId});
  // La fiche est visible : les noms ont enfin une largeur à mesurer.
  var noms=document.getElementById('contrib-detail-list');
  tcAjusterNomsFamille(noms);
  tcSuivreNomsFamille(noms);
}

// LE TEXTE DE PRESENTATION DU COURANT, sous le header de sa fiche.
// Il s'adresse a un public cinephile, suppose avoir une formation
// universitaire : on y attend de la precision, un appui sur l'historiographie
// et des oeuvres nommees et datees, pas un resume d'encyclopedie generale.
// AUCUN PLAN N'EST IMPOSE : chaque courant commande le sien, ce qui compte
// pour Dogme 95 n'etant pas ce qui compte pour Hollywood classique.
//
// Le texte vit dans la base (courants.description_fr / description_en) et se
// modifie depuis « Admin > Gestion des courants ». Il est lu a l'ouverture de
// la fiche, pas au chargement du site : cf. tcPresentationCourant (utils.js).
function tcRemplirPresentationCourant(courantId){
  if(typeof tcPresentationCourant!=='function')return;
  tcPresentationCourant(TC_SB,courantId).then(function(texte){
    var el=document.getElementById('courant-presentation');
    // La fiche a pu etre refermee, ou une AUTRE fiche de courant ouverte
    // entre-temps : on ne remplit que le bloc de la fiche qu'on a demandee.
    if(!el||!texte)return;
    if(el.getAttribute('data-courant')!==String(courantId))return;
    tcPosePresentation(el,texte);
    el.hidden=false;
  });
}

// LES ALINEAS DE LA NOTICE.
// Les paragraphes sont separes, dans la base, par une ligne vide. Un
// « textContent » unique les aurait colles bout a bout, les sauts de ligne ne
// s'affichant pas en HTML : on pose donc un <p> par paragraphe.
//
// CHAQUE PARAGRAPHE PASSE PAR « textContent », JAMAIS PAR « innerHTML ».
// C'est du texte saisi en Admin : il ne doit pouvoir injecter aucune balise.
//
// Un texte sans ligne vide donne un seul paragraphe, donc exactement l'ancien
// affichage : les notices deja en base n'ont pas a etre retouchees.
function tcPosePresentation(el,texte){
  el.textContent='';
  String(texte).split(/\n\s*\n/).forEach(function(bloc){
    // Les retours a la ligne isoles DANS un paragraphe sont des accidents de
    // saisie, pas des alineas : on les ramene a des espaces.
    bloc=bloc.replace(/\s+/g,' ').trim();
    if(!bloc)return;
    var p=document.createElement('p');
    tcPoseAlinea(p,bloc);
    el.appendChild(p);
  });
}

// LES TITRES D'OEUVRES, EN GRAS ITALIQUE.
// La base stocke un titre entre asterisques : *Le Cuirasse Potemkine*. On n'y
// met pas de HTML, et pour la meme raison que plus haut : ce texte vient d'un
// champ d'Admin, il ne doit pouvoir injecter aucune balise. On decoupe donc la
// chaine soi-meme et on fabrique un <span> par titre, dont le contenu passe
// par « textContent » comme tout le reste.
//
// UNE ASTERISQUE NON APPARIEE EST DU TEXTE ORDINAIRE : une coquille de saisie
// n'avale pas la fin du paragraphe, elle s'affiche telle quelle.
function tcPoseAlinea(p,bloc){
  var reste=bloc;
  for(;;){
    var i=reste.indexOf('*');
    if(i===-1)break;
    var triple=reste.substr(i,3)==='***';
    var marque=triple?'***':'*';
    var j=reste.indexOf(marque,i+marque.length);
    if(j===-1)break;
    if(i>0)p.appendChild(document.createTextNode(reste.slice(0,i)));
    var t=document.createElement('span');
    t.className=triple?'titre-film':'titre-italique';
    t.textContent=reste.slice(i+marque.length,j);
    p.appendChild(t);
    reste=reste.slice(j+marque.length);
  }
  if(reste)p.appendChild(document.createTextNode(reste));
}

// Frise chronologique du classement unique "Courants & Catégories" :
// tri par année de début, année affichée une seule fois par groupe d'années identiques.
// La famille de chaque entrée se lit à la couleur du point — l'or des étiquettes
// de courant sur les fiches, le rouge pour une catégorie — doublée d'un libellé
// réservé aux lecteurs d'écran : l'information ne repose pas sur la seule couleur.
// LA COULEUR NE SUIT PAS LE CÔTÉ : les catégories ont changé de bord, pas de
// teinte. Le point rouge reste celui de la catégorie, l'or celui du courant.
//
// FRISE EN MIROIR : l'axe passe au milieu, les catégories se rangent à sa
// gauche et les courants à sa droite (classe « is-droite »), chaque côté
// portant sa propre colonne d'années. Le tri reste celui du classement unique — une seule
// chronologie commune, lue de haut en bas — et c'est la feuille de style qui
// place les deux côtés ; sous 760 px, elle revient à une colonne unique.
// « Une seule fois par groupe d'années identiques » se compte désormais PAR
// CÔTÉ : deux colonnes voisines ne se masquent pas leurs années l'une l'autre,
// sans quoi une entrée de droite se retrouverait sans date parce qu'une entrée
// de gauche, dans une autre colonne, portait déjà la même.
// ── LA FRISE DES COURANTS ─────────────────────────────────────────────────
// C'etait, de loin, le poste le plus cher du site : 119 lignes, et pour
// chacune un « innerHTML » puis un « appendChild » dans la page VIVANTE.
// Mesure sur un appareil six fois plus lent qu'un ordinateur de bureau :
// 72 ms a chaque passage sur la page Statistiques, pendant lesquelles rien
// ne bouge a l'ecran.
//
// Deux changements, aucun sur ce qui s'affiche :
//   1. toutes les lignes sont assemblees en UNE chaine, posee en une fois.
//      Le navigateur analyse un seul morceau de HTML au lieu de 119, et ne
//      recalcule la mise en page qu'une fois. Mesure : 72 ms -> 42 ms.
//      (Un « DocumentFragment » a ete essaye d'abord : 76 ms, aucun gain —
//      le cout n'etait pas dans les insertions mais dans les 119 analyses.)
//   2. le clic passe par un seul ecouteur pose sur le conteneur, au lieu de
//      119. Et surtout : si rien n'a change depuis le dernier passage, on ne
//      refait rien du tout. Mesure : 42 ms -> 2 ms.
var _tcFriseSignature=null;
var _tcFriseKeys=null;      // les courants a afficher, en attendant qu'on les demande

function renderCourantTimeline(el,keys){
  if(!el)return;
  // La signature dit tout ce dont depend l'affichage : quels courants, dans
  // quel ordre, et dans quelle langue. Si elle n'a pas bouge et que la frise
  // est toujours en place, il n'y a rien a refaire.
  var langue=document.documentElement.getAttribute('lang')||'fr';
  var signature=langue+'|'+keys.join(',');
  if(signature===_tcFriseSignature&&el.children.length===keys.length)return;
  _tcFriseSignature=signature;

  el.className='courants-timeline is-miroir';
  var prevDebut={courant:null,categorie:null};
  var html='';
  keys.forEach(function(k){
    var estCategorie=tcCourantType(Number(k))==='categorie';
    var cote=estCategorie?'categorie':'courant';
    var flag=tcCourantFlagHtml(Number(k),'ranking-flag');
    var years=tcCourantYears(Number(k));
    var yearsHtml=years?'<span class="courant-tl-period">'+years+'</span>':'';
    var debut=(_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[k]&&_TC_COURANTS_CACHE[k].annee_debut)||'';
    var debutHtml=(debut!==''&&debut===prevDebut[cote])?'':debut;
    prevDebut[cote]=debut;
    var famille=escapeHtml(t(estCategorie?'ranking_famille_categorie':'ranking_famille_courant'));
    html+='<div class="courant-tl-item'+(estCategorie?'':' is-droite')+'" data-courant="'+escapeHtml(String(k))+'">'
      +'<div class="courant-tl-year">'+debutHtml+'</div>'
      +'<div class="courant-tl-dot'+(estCategorie?'':' is-courant')+'" title="'+famille+'"></div>'
      +'<div class="courant-tl-content">'
        +'<div class="courant-tl-name">'+escapeHtml(tcCourantLabel(Number(k)))+flag+'<span class="sr-only">'+famille+'</span></div>'
        +yearsHtml
      +'</div>'
    +'</div>';
  });
  el.innerHTML=html;

  // Un seul ecouteur, pose une fois pour toutes : il survit aux
  // reconstructions de la frise puisqu'il est sur le conteneur.
  if(!el.getAttribute('data-clic-pose')){
    el.setAttribute('data-clic-pose','1');
    el.addEventListener('click',function(ev){
      var ligne=ev.target&&ev.target.closest?ev.target.closest('.courant-tl-item'):null;
      if(!ligne||!el.contains(ligne))return;
      openCourantDetail(Number(ligne.getAttribute('data-courant')));
    });
  }
}

// ── L'AUTRE LECTURE DE LA FRISE : LES DURÉES ──────────────────────────
// La frise ci-dessus reste telle quelle et s'affiche en premier. Un bouton
// permet de passer à celle-ci, dans son propre conteneur (#ranking-durees).
// Chaque entrée est une barre posée sur une même échelle de temps : sa
// longueur est sa durée. Une entrée sans année de fin court jusqu'à aujourd'hui.
var FRISE_FAMILLE='tout';   // 'tout' | 'courant' | 'categorie'
function tcFriseEchelle(keys){
  var fin=new Date().getFullYear(),debut=fin;
  keys.forEach(function(k){
    var r=_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[k];
    if(r&&r.annee_debut)debut=Math.min(debut,r.annee_debut);
  });
  debut=Math.floor(debut/10)*10;
  return {debut:debut,fin:fin,pos:function(y){return Math.max(0,Math.min(100,(y-debut)/(fin-debut)*100));}};
}
// L'échelle reste visible en descendant, juste sous l'en-tête du site.
function tcFriseMesurerEntete(){
  var el=document.getElementById('ranking-durees'),h=document.querySelector('.header');
  if(el&&h)el.parentNode.style.setProperty('--frise-haut',h.offsetHeight+'px');
}
// L'en-tête change de hauteur (police chargée, passage sur deux lignes) : on suit.
window.addEventListener('resize',tcFriseMesurerEntete,{passive:true});
if(window.ResizeObserver&&document.querySelector('.header'))new window.ResizeObserver(tcFriseMesurerEntete).observe(document.querySelector('.header'));
// Une entrée : son nom, sa barre, ses dates. Commune aux deux frises en barres.
function tcFriseLigneHtml(k,ech){
  var r=(_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[k])||{};
  var estCategorie=tcCourantType(Number(k))==='categorie';
  var famille=escapeHtml(t(estCategorie?'ranking_famille_categorie':'ranking_famille_courant'));
  var barre='',annees='';
  if(r.annee_debut){
    // La dernière année compte en entier : 1959–1963 dure cinq ans.
    var x1=ech.pos(r.annee_debut),x2=r.annee_fin?ech.pos(r.annee_fin+1):100;
    annees=r.annee_fin?tcCourantYears(Number(k)):t('frise_depuis',r.annee_debut);
    // Les dates se posent après la barre ; à défaut avant ; à défaut dedans.
    var cote=x2<78?'apres':(x1>22?'avant':'dedans');
    barre='<span class="frise-barre'+(r.annee_fin?'':' is-ouverte')+'" style="left:'+x1.toFixed(2)+'%;width:'+(x2-x1).toFixed(2)+'%"></span>'
      +'<span class="frise-dates is-'+cote+'" style="'+(cote==='avant'?'right:'+(100-x1).toFixed(2)+'%':'left:'+(cote==='apres'?x2:x1).toFixed(2)+'%')+'">'+annees+'</span>';
  }
  return '<button type="button" class="frise-ligne'+(estCategorie?' is-categorie':'')+'" data-courant="'+escapeHtml(String(k))+'">'
    +'<span class="frise-nom">'+tcCourantFlagHtml(Number(k),'frise-flag')+'<span>'+escapeHtml(tcCourantLabel(Number(k)))+'</span><span class="sr-only"> ('+famille+')</span></span>'
    +'<span class="frise-annees">'+annees+'</span>'
    +'<span class="frise-piste">'+barre+'</span>'
  +'</button>';
}
// L'axe des années, la grille et les lignes, avec un seul écouteur de clic.
function tcFrisePoser(el,ech,html){
  var reperes='',grille='';
  for(var y=ech.debut;y<ech.fin;y+=10){
    var p=ech.pos(y).toFixed(2);
    reperes+='<span class="frise-an'+(y%20?' is-impair':'')+'" style="left:'+p+'%">'+y+'</span>';
    grille+='<i style="left:'+p+'%"></i>';
  }
  el.className='frise';
  tcFriseMesurerEntete();
  el.innerHTML='<div class="frise-axe" aria-hidden="true"><div class="frise-reperes">'+reperes+'</div></div>'
    +'<div class="frise-corps"><div class="frise-grille" aria-hidden="true">'+grille+'</div>'+html+'</div>';
  if(!el.getAttribute('data-clic-pose')){
    el.setAttribute('data-clic-pose','1');
    el.addEventListener('click',function(ev){
      var ligne=ev.target.closest('.frise-ligne');
      if(ligne)openCourantDetail(Number(ligne.getAttribute('data-courant')));
    });
  }
}

function renderCourantDurees(el,keys){
  if(!el)return;
  var langue=document.documentElement.getAttribute('lang')||'fr';
  var signature=langue+'|'+FRISE_FAMILLE+'|'+keys.join(',');
  document.querySelectorAll('#frise-toggle [data-mode]').forEach(function(b){
    var actif=b.getAttribute('data-mode')===FRISE_FAMILLE;
    b.classList.toggle('active',actif);b.setAttribute('aria-pressed',actif?'true':'false');
  });
  if(signature===_tcDureesSignature&&el.children.length)return;
  _tcDureesSignature=signature;
  var ech=tcFriseEchelle(keys);
  tcFrisePoser(el,ech,keys.filter(function(k){
    return FRISE_FAMILLE==='tout'||(tcCourantType(Number(k))==='categorie')===(FRISE_FAMILLE==='categorie');
  }).map(function(k){
    return tcFriseLigneHtml(k,ech);
  }).join(''));
}

// ── LA TROISIÈME LECTURE : LES ASSOCIATIONS ───────────────────────────
// Chaque catégorie, puis ce que l'administration lui a associé (colonne
// courants.associes, onglet « Associations » du back-office), sur la même
// échelle de temps que la chronologie. Le voile rouge derrière un groupe est
// la durée de la catégorie : on lit d'un coup d'œil ce qui tient dedans et ce
// qui la déborde.
//
// Une catégorie peut en contenir une autre. Celle-ci paraît alors DANS le
// groupe de la première, avec ses propres courants, et non une seconde fois
// à part. Les courants viennent avant les sous-catégories : placés après, ils
// sembleraient appartenir à la dernière.
//
// `keys` est la liste déjà filtrée des entrées visibles : une entrée sensible,
// sans cinéaste ou supprimée du catalogue ne paraît donc pas ici non plus.
// Une catégorie sans association n'est pas montrée.
function tcFriseAssociations(keys){
  var estCategorie=function(k){return tcCourantType(Number(k))==='categorie';};
  var contenu={},placee={},montree={};
  keys.filter(estCategorie).forEach(function(k){
    var r=(_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[k])||{},lies={};
    (r.associes||[]).forEach(function(id){lies[Number(id)]=true;});
    // On parcourt `keys` et non `associes` : l'ordre reste le chronologique.
    contenu[k]=keys.filter(function(c){return lies[Number(c)]&&Number(c)!==Number(k);});
    contenu[k].forEach(function(c){placee[c]=true;});
  });
  // `chemin` : les catégories déjà ouvertes au-dessus. L'administration refuse
  // les boucles ; si la base en contenait une, elle s'arrêterait ici.
  var groupe=function(k,chemin){
    montree[k]=true;
    chemin=chemin.concat(k);
    return {categorie:k,
      courants:contenu[k].filter(function(c){return !estCategorie(c);}),
      groupes:contenu[k].filter(function(c){return estCategorie(c)&&chemin.indexOf(c)===-1;})
        .map(function(c){return groupe(c,chemin);})};
  };
  var pleines=keys.filter(function(k){return contenu[k]&&contenu[k].length;});
  var racines=pleines.filter(function(k){return !placee[k];}).map(function(k){return groupe(k,[]);});
  pleines.forEach(function(k){if(!montree[k])racines.push(groupe(k,[]));});
  return racines;
}
function tcFriseGroupeHtml(g,ech){
  var r=(_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[g.categorie])||{},voile='';
  if(!g.courants.length&&!g.groupes.length)return tcFriseLigneHtml(g.categorie,ech);
  if(r.annee_debut){
    var x1=ech.pos(r.annee_debut),x2=r.annee_fin?ech.pos(r.annee_fin+1):100;
    voile='<div class="frise-voile" aria-hidden="true"><i style="left:'+x1.toFixed(2)+'%;width:'+(x2-x1).toFixed(2)+'%"></i></div>';
  }
  return '<div class="frise-groupe" role="group" aria-label="'+escapeHtml(tcCourantLabel(Number(g.categorie)))+'">'+voile
    +tcFriseLigneHtml(g.categorie,ech)
    +g.courants.map(function(k){return tcFriseLigneHtml(k,ech);}).join('')
    +g.groupes.map(function(s){return tcFriseGroupeHtml(s,ech);}).join('')
  +'</div>';
}
var _tcAssociationsSignature=null;
function renderCourantAssociations(el,groupes,keys){
  if(!el)return;
  var langue=document.documentElement.getAttribute('lang')||'fr';
  var signature=langue+'|'+keys.join(',')+'|'+JSON.stringify(groupes);
  if(signature===_tcAssociationsSignature&&el.children.length)return;
  _tcAssociationsSignature=signature;
  var ech=tcFriseEchelle(keys);
  tcFrisePoser(el,ech,groupes.map(function(g){return tcFriseGroupeHtml(g,ech);}).join(''));
}

var _tcDureesSignature=null;
var FRISE_VUE='frise';   // 'frise' (en miroir) | 'durees' (barres) | 'associations'
function tcFriseAfficher(){
  var frise=document.getElementById('ranking-courants'),durees=document.getElementById('ranking-durees');
  var associations=document.getElementById('ranking-associations'),groupes=tcFriseAssociations(_tcFriseKeys);
  // Le bouton n'existe que s'il y a quelque chose à montrer derrière.
  var bouton=document.querySelector('#frise-vue [data-mode="associations"]');
  if(bouton)bouton.hidden=!groupes.length;
  if(FRISE_VUE==='associations'&&!groupes.length)FRISE_VUE='frise';
  var enDurees=FRISE_VUE==='durees',enAssociations=FRISE_VUE==='associations',filtre=document.getElementById('frise-toggle');
  document.querySelectorAll('#frise-vue [data-mode]').forEach(function(b){
    var actif=b.getAttribute('data-mode')===FRISE_VUE;
    b.classList.toggle('active',actif);b.setAttribute('aria-pressed',actif?'true':'false');
  });
  if(frise)frise.hidden=enDurees||enAssociations;
  if(associations)associations.hidden=!enAssociations;
  if(durees)durees.hidden=!enDurees;
  if(filtre)filtre.hidden=!enDurees;
  if(enDurees)renderCourantDurees(durees,_tcFriseKeys);
  else if(enAssociations)renderCourantAssociations(associations,groupes,_tcFriseKeys);
  else renderCourantTimeline(frise,_tcFriseKeys);
}

function renderStatistiques(){
  if(!DATA)return;
  var totalC=DATA.cineastes.length;
  var totalContribs=CONTRIB_DATA.filter(function(c){return c.json_name;}).length;
  var totalFilms=Object.keys(IMPORTED_COUNTS).reduce(function(s,k){return s+IMPORTED_COUNTS[k].films;},0);

  // UN SEUL parcours des 3 600 cinéastes, au lieu de trois.
  // Les trois boucles qui se suivaient ici lisaient exactement la même
  // liste : une pour les vivants et les tops, une pour les courants, une
  // pour le compte par cinéaste. Chacune coûtait le même prix. Les voici
  // réunies — mêmes calculs, mêmes résultats, un tiers du temps.
  //
  // Courants cinématographiques : un cinéaste peut en cumuler autant qu'il en
  // a (table de liaison cineaste_courant, une ligne par rattachement, et plus
  // aucun plafond), chacun compte pour une occurrence.
  var enA=0,dec=0,st=0,tt=0;
  var courantCount={};
  var cinTopCount={};
  var avecTops=[];
  // Combien de FICHES portent au moins un rattachement, catégories et courants
  // confondus. C'est un compte de cinéastes, et non d'affectations : une fiche
  // qui remplit ses quatre emplacements compte pour une, comme celle qui n'en
  // remplit qu'un.
  var cinRattaches=0;
  DATA.cineastes.forEach(function(c){
    var nb=(c.tops_contributeurs||[]).length;
    tt+=nb;
    if(c.vivant===true)enA++;
    if(c.vivant===false)dec++;
    if(nb===0)st++; else avecTops.push(c);
    cinTopCount[c.nom]=nb;
    var ids=tcCourantIds(c);
    if(ids.length)cinRattaches++;
    ids.forEach(function(id){
      courantCount[id]=(courantCount[id]||0)+1;
    });
  });
  var courKeys=Object.keys(courantCount).filter(function(k){return tcCourantType(Number(k))!=='categorie';});
  var catKeys=Object.keys(courantCount).filter(function(k){return tcCourantType(Number(k))==='categorie';});
  // Classement unique « Courants & Catégories » : les deux familles sont
  // classées ensemble par année de début. Les deux listes ci-dessus ne servent
  // plus qu'à compter chaque famille dans le bandeau de synthèse.
  var courCatKeys=courKeys.concat(catKeys).sort(function(a,b){
    var ra=_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[a],rb=_TC_COURANTS_CACHE&&_TC_COURANTS_CACHE[b];
    var ya=(ra&&ra.annee_debut)||Infinity;
    var yb=(rb&&rb.annee_debut)||Infinity;
    if(ya!==yb)return ya-yb;
    // À année de début égale, une entrée sans année de fin — une catégorie
    // intemporelle, un courant « depuis 1958 » — passe devant les périodes
    // refermées de la même année.
    var fa=(ra&&ra.annee_fin)?1:0;
    var fb=(rb&&rb.annee_fin)?1:0;
    if(fa!==fb)return fa-fb;
    // Puis, entre deux périodes refermées, la plus courte passe en premier.
    var da=(ra&&ra.annee_debut&&ra.annee_fin)?(ra.annee_fin-ra.annee_debut):Infinity;
    var db=(rb&&rb.annee_debut&&rb.annee_fin)?(rb.annee_fin-rb.annee_debut):Infinity;
    return da-db;
  });
  var totalCourants=courKeys.length;
  var totalCategories=catKeys.length;

  document.getElementById('stats-hero').innerHTML=
    mkHero(totalC,t('stat_cin'),t('stat_en_activite',enA))
    +mkHero(tt,t('stat_tops_postes'),t('stat_moy',Math.round(tt/Math.max(totalContribs,1))))
    +mkHero(totalContribs,t('stat_contrib'),t('stat_deces',dec))
    +mkHero(st,t('stat_cin_sans_tops'),t('stat_sans_tops',st))
    +mkHero(totalFilms,t('stat_films'),t('stat_films_sub'))
    +mkHeroDouble(totalCategories,t('stat_categories'),totalCourants,t('stat_courants'),
      statPctRattaches(cinRattaches,totalC),t('stat_rattaches'));

  var topsParCinephile=Object.keys(IMPORTED_COUNTS).map(function(k){return IMPORTED_COUNTS[k].tops;}).filter(function(n){return n>0;});
  var moyTops=0,medTops=0;
  if(topsParCinephile.length){
    moyTops=topsParCinephile.reduce(function(s,n){return s+n;},0)/topsParCinephile.length;
    var sortedTops=topsParCinephile.slice().sort(function(a,b){return a-b;});
    var mid=Math.floor(sortedTops.length/2);
    medTops=sortedTops.length%2!==0?sortedTops[mid]:(sortedTops[mid-1]+sortedTops[mid])/2;
  }
  document.getElementById('stats-secondary').innerHTML=
    mkSecondary(tcUneDecimale(moyTops),t('stat_tops_moyenne'))
    +mkSecondary(tcUneDecimale(medTops),t('stat_tops_mediane'));

  // Le brassage sert à départager au hasard les cinéastes à égalité de tops :
  // le classement change donc d'un passage à l'autre, et c'est voulu. Mais on
  // brassait les 3 600 cinéastes pour n'en garder que sept, alors que ceux
  // qui n'ont aucun top sont écartés juste après. On ne brasse plus que les
  // 1 500 qui ont au moins un top — même hasard, deux fois moins de travail.
  var shuffled=avecTops.slice();
  for(var si=shuffled.length-1;si>0;si--){
    var sj=Math.floor(Math.random()*(si+1));
    var stmp=shuffled[si];shuffled[si]=shuffled[sj];shuffled[sj]=stmp;
  }
  var ranked=shuffled
    .sort(function(a,b){return(cinTopCount[b.nom]||0)-(cinTopCount[a.nom]||0)})
    .slice(0,7);

  var rankEl=document.getElementById('ranking-cineastes');
  rankEl.innerHTML='';
  ranked.forEach(function(c,i){
    var nb=cinTopCount[c.nom]||0;
    var rankClass=i<2?'ranking-rank top3':'ranking-rank';
    var row=document.createElement('div');
    row.className='ranking-row clickable';
    row.innerHTML='<div class="'+rankClass+'">'+(i+1)+'</div>'
      +'<div class="ranking-name">'+formatNomQualifie(c.nom)+'</div>'
      +'<div class="ranking-value">'+nb+' '+t('tops_in_ranking')+'</div>';
    row.setAttribute('role','button');
    row.setAttribute('tabindex','0');
    row.addEventListener('click',function(){openFiche(c);});
    row.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();openFiche(c);}});
    rankEl.appendChild(row);
  });

  // La frise n'est PLUS fabriquée ici. Les trois classements de cette page
  // sont des onglets : un seul est affiché, et c'est « Cinéastes » au
  // départ. On construisait donc 119 lignes à chaque passage pour les poser
  // dans un bloc en « display: none », que la plupart des visiteurs
  // n'ouvrent jamais. On garde la liste sous le coude, et c'est
  // applyRankingSelection() qui la fabrique le jour où l'onglet s'ouvre.
  //
  // LES CONTENUS SENSIBLES NE SONT PLUS ÉCARTÉS ICI SEULEMENT. Une entrée
  // cochée « Sensible » en back-office disparaît désormais de TOUT le site
  // public — étiquettes des fiches, profils, filtres, classements — tant que
  // le cinéphile n'a pas coché « Contenus sensibles » dans « Mon profil >
  // Confidentialité ». Ce filtrage-là se fait dans tcCourantIds, donc en
  // amont de tout ce qui lit les rattachements d'une fiche.
  //
  // La frise garde quand même son filtre, bien que courantCount soit déjà
  // construit sur tcCourantIds et n'en contienne donc plus aucune : c'est le
  // seul endroit du site où le catalogue se déplie tout seul, sous les yeux de
  // quelqu'un qui n'a rien demandé, et il mérite sa ceinture après ses
  // bretelles. Si un jour la frise repart du catalogue plutôt que des fiches,
  // elle ne laissera rien passer pour autant.
  //
  // tcCourantVisible et non !tcCourantAdulte : la question n'est plus « cette
  // entrée est-elle sensible ? » mais « cette personne a-t-elle demandé à la
  // voir ? », et les deux ne se confondent que par défaut.
  //
  // Les compteurs du bandeau, eux, continuent de tout compter : ils donnent un
  // nombre, jamais un nom, et n'exposent donc rien.
  _tcFriseKeys=courCatKeys.filter(function(k){return tcCourantVisible(Number(k));});

  renderFilmsRanking();
  applyRankingSelection();
}
// Sélecteur de classement (onglets) : un seul classement visible à la fois.
var RANKING_SELECTED='cineastes';
function applyRankingSelection(){
  var tabs=document.getElementById('ranking-tabs');
  if(tabs){
    tabs.querySelectorAll('.ranking-tab-btn').forEach(function(btn){
      btn.classList.toggle('active',btn.getAttribute('data-ranking')===RANKING_SELECTED);
    });
  }
  ['cineastes','films','courants'].forEach(function(name){
    var panel=document.getElementById('ranking-panel-'+name);
    if(panel)panel.classList.toggle('active',name===RANKING_SELECTED);
  });
  // L'onglet des courants vient de s'ouvrir : c'est maintenant, et
  // seulement maintenant, qu'on a besoin de la frise.
  if(RANKING_SELECTED==='courants'&&_tcFriseKeys){
    tcFriseAfficher();
  }
}
// Classement « Films dans les tops » : deux modes sélectionnables.
//  - 'films' : liste complète triée par nombre de films (comportement d'origine).
//  - 'ratio' : uniquement les 11 cinéphiles ayant le plus de tops, triés par ratio films/tops.
var FILMS_RANK_MODE='films';
function renderFilmsRanking(){
  var filmsRankEl=document.getElementById('ranking-films-contrib');
  if(!filmsRankEl)return;
  var toggle=document.getElementById('ranking-films-toggle');
  if(toggle){
    toggle.querySelectorAll('.ranking-toggle-btn').forEach(function(btn){
      btn.classList.toggle('active',btn.getAttribute('data-mode')===FILMS_RANK_MODE);
    });
  }
  var filmsRanking=[];
  Object.keys(IMPORTED_COUNTS).forEach(function(name){
    var imp=IMPORTED_COUNTS[name];
    if(imp.films>0)filmsRanking.push({name:name,films:imp.films,tops:imp.tops,ratio:imp.tops>0?imp.films/imp.tops:0});
  });
  if(FILMS_RANK_MODE==='ratio'){
    // On ne classe QUE les 11 cinéphiles ayant posté le plus de tops,
    // réordonnés par ratio films/tops décroissant.
    filmsRanking.sort(function(a,b){return b.tops-a.tops;});
    filmsRanking=filmsRanking.slice(0,11).sort(function(a,b){return b.ratio-a.ratio;});
  } else {
    filmsRanking.sort(function(a,b){return b.films-a.films;});
    filmsRanking=filmsRanking.slice(0,23);
  }
  filmsRankEl.innerHTML='';
  if(!filmsRanking.length){
    filmsRankEl.innerHTML='<div class="empty-msg">'+t('aucun_import')+'</div>';
    return;
  }
  // En mode ratio, n'afficher une 3ème décimale que pour les cinéphiles
  // ex-aequo à 2 décimales (pour les départager visuellement), sinon 2 suffisent.
  var ratio2Counts={};
  if(FILMS_RANK_MODE==='ratio'){
    filmsRanking.forEach(function(c){
      var r2=c.ratio.toFixed(2);
      ratio2Counts[r2]=(ratio2Counts[r2]||0)+1;
    });
  }
  filmsRanking.forEach(function(c,i){
    var rankClass=i<10?'ranking-rank top3':'ranking-rank';
    var valHtml=FILMS_RANK_MODE==='ratio'
      ? c.ratio.toFixed(ratio2Counts[c.ratio.toFixed(2)]>1?3:2)+' '+t('ratio_in_ranking')
      : c.films+' '+t('films_in_ranking');
    var row=document.createElement('div');
    row.className='ranking-row clickable';
    row.innerHTML='<div class="'+rankClass+'">'+(i+1)+'</div>'
      +'<div class="ranking-name">'+formatContribNamePlain(c.name)+'</div>'
      +'<div class="ranking-value">'+valHtml+'</div>';
    row.setAttribute('role','button');
    row.setAttribute('tabindex','0');
    var nomContrib=c.name;
    row.addEventListener('click',function(){navigateProfil(nomContrib);});
    row.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();navigateProfil(nomContrib);}});
    filmsRankEl.appendChild(row);
  });
}
// La part de l'index effectivement rattachée à une catégorie ou à un courant.
// Elle a sa place dans le bloc des compteurs : ces deux-là disent ce que le
// catalogue contient, le pourcentage dit jusqu'où il a été appliqué.
//
// UNE DÉCIMALE, comme au back-office. Le chiffre sert à suivre l'avancement du
// rattachement, et il avance par fiches : arrondi à l'unité, il resterait
// affiché à « 20 % » pendant une trentaine de fiches d'affilée, c'est-à-dire
// pendant des semaines de travail.
//
// maximumFractionDigits SANS minimumFractionDigits, là encore comme l'admin :
// un compte rond s'écrit « 20 % », et non « 20,0 % ».
//
// La virgule décimale et l'espace insécable avant le signe sont français ;
// l'anglais écrit « 19.8% », point et signe collé. toLocaleString s'occupe du
// séparateur, la langue de la page du reste — et le bandeau est refait à chaque
// changement de langue (cf. tcAfterLangChange), donc les deux écritures
// paraissent chacune à leur tour.
// « 158,0 » en français, « 158.0 » en anglais.
function tcUneDecimale(n){
  var anglais=(document.documentElement.getAttribute('lang')||'fr')==='en';
  return n.toLocaleString(anglais?'en-US':'fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1});
}
function statPctRattaches(part,total){
  var anglais=(document.documentElement.getAttribute('lang')||'fr')==='en';
  // Un index vide n'arrive qu'avant l'arrivée des données : le bandeau affiche
  // alors zéro, dans l'écriture de la langue courante comme le reste.
  var n=total?(part/total*100).toLocaleString(anglais?'en-US':'fr-FR',{maximumFractionDigits:1}):'0';
  return anglais?(n+'%'):(n+'\u00a0%');
}
function mkHero(v,l,sub){
  return '<div class="stat-hero-item"><span class="stat-hero-value">'+v+'</span><span class="stat-hero-label">'+l+'</span>'+(sub?'<span class="stat-hero-sublabel">'+sub+'</span>':'')+'</div>';
}
// Un bloc, deux compteurs — et un TROISIÈME, facultatif, pour le pourcentage
// de cinéastes rattachés : il se lit avec les deux autres, pas ailleurs. Les
// appels à deux valeurs restent inchangés.
//
// Le troisième volet n'ajoute PAS de filet vertical : à trois, les volets
// passent à la ligne sur un écran étroit, et un filet en tête de ligne ne
// sépare plus rien. La classe stat-hero-triple efface donc les deux filets et
// laisse l'espacement faire le partage (cf. style.css).
function mkHeroDouble(v1,l1,v2,l2,v3,l3){
  return '<div class="stat-hero-item stat-hero-double'+(v3?' stat-hero-triple':'')+'">'
    +'<div class="stat-hero-double-part"><span class="stat-hero-value">'+v1+'</span><span class="stat-hero-label">'+l1+'</span></div>'
    +'<div class="stat-hero-double-sep"></div>'
    +'<div class="stat-hero-double-part"><span class="stat-hero-value">'+v2+'</span><span class="stat-hero-label">'+l2+'</span></div>'
    +(v3?'<div class="stat-hero-double-part"><span class="stat-hero-value">'+v3+'</span><span class="stat-hero-label">'+l3+'</span></div>':'')
    +'</div>';
}
function mkSecondary(v,l){
  return '<div class="stat-secondary-item"><span class="stat-secondary-value">'+v+'</span><span class="stat-secondary-label">'+l+'</span></div>';
}
// ── SCROLL TO TOP ─────────────────────────────────────────────
window.addEventListener('scroll',function(){
  var btn=document.getElementById('scroll-top');
  if(btn)btn.classList.toggle('visible',window.scrollY>400);
},{passive:true});
// ── Re-render dynamique après changement de langue ───────────
window.tcAfterLangChange = function(){
  if(typeof window.mtSuiteLangue === 'function') window.mtSuiteLangue();
  tcRavMajInterface();
  var p=sessionStorage.getItem('tc-page')||'index';
  if(p==='index'){tcRenderIndexPresence();tcRenderJeuBandeau();if(document.getElementById('search-input').value.trim()){filterList();}else{selectLetter(currentLetter);}}
  else if(p==='contributeurs'){renderContributeurs();}
  else if(p==='statistiques'){renderStatistiques();}
  else if(p==='actualites'){renderActualites();applyActuTabSelection();}
  else if(p==='profil'&&_currentProfilName){renderProfil(_currentProfilName);}
  else if(p==='thematiques'){renderThematiques();}
  else if(p==='comparaison'){renderComparaisonResult();}
};

// ── Wiring événements statiques — zéro onclick inline ────────
document.getElementById('btn-splash-enter').addEventListener('click',function(){enterSite(true);});
document.getElementById('logo-home').addEventListener('click',function(){navigate('index');});
document.getElementById('nav-index').addEventListener('click',function(e){e.preventDefault();navigate('index');});
document.getElementById('nav-actualites').addEventListener('click',function(e){e.preventDefault();navigate('actualites');});
document.getElementById('nav-contributeurs').addEventListener('click',function(e){e.preventDefault();navigate('contributeurs');});
document.getElementById('nav-statistiques').addEventListener('click',function(e){e.preventDefault();navigate('statistiques');});
document.getElementById('nav-mes-tops').addEventListener('click',function(e){e.preventDefault();navigate('mes-tops');});
document.getElementById('nav-thematiques').addEventListener('click',function(e){e.preventDefault();navigate('thematiques');});
document.getElementById('contrib-compare-btn').addEventListener('click',function(){navigate('comparaison');});
document.getElementById('index-presence').addEventListener('click',function(e){
  var btn=e.target.closest('[data-presence-name]');
  if(btn)navigateProfil(btn.getAttribute('data-presence-name'));
});
document.getElementById('mt-page-back').addEventListener('click',function(){navigate('index');});
document.getElementById('nav-dark').addEventListener('click',function(){toggleDark();});
document.getElementById('nav-dark').addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleDark();}});
document.getElementById('profil-autres-cineaste-btn').addEventListener('click',function(){toggleVoirPlus('cineaste');});
document.getElementById('pf-onglets').addEventListener('click',function(e){
  var btn=e.target.closest('[data-pf-onglet]');
  if(btn)tcOuvrirOngletProfilPublic(btn.getAttribute('data-pf-onglet'));
});
document.getElementById('profil-films-autres-btn').addEventListener('click',function(){toggleVoirPlus('films');});
document.getElementById('fiche-overlay').addEventListener('click',function(e){if(e.target===this)closeFiche();});
document.getElementById('profil-liste-tops-wrap').addEventListener('click',function(e){
  var btn=e.target.closest('.profil-liste-tops-btn');
  if(!btn)return;
  var expFormat=btn.getAttribute('data-exp-format');
  if(!expFormat){showImportedPanel(btn.getAttribute('data-imp-name'));return;}
  // Les deux boutons restent inertes le temps de fabriquer le fichier.
  var expBtns=this.querySelectorAll('[data-exp-format]');
  expBtns.forEach(function(b){b.disabled=true;});
  tcExportTops(_currentProfilName,expFormat).then(function(){
    expBtns.forEach(function(b){b.disabled=false;});
  });
});
// ═══════════════════════════════════════════════════════════════
// COMPARAISON DE CINÉPHILES — points communs entre profils, à partir
// des cinéastes favoris/autres et films favoris/autres de chacun
// (jamais des tops : uniquement cineaste_coeur/autres et film_coeur/autres).
// ═══════════════════════════════════════════════════════════════
var _compareA=null,_compareB=null; // json_name des deux cinéphiles sélectionnés

// Méthode de calcul du % d'affinité, réglable depuis l'admin (onglet
// "Réglages" → table Supabase app_settings, clé "compare_affinity_formula").
// 'min' par défaut tant que le réglage n'a pas été chargé/configuré.
var _compareAffinityFormula='avg';
(function loadCompareAffinityFormula(){
  tcWithRetryTimeout(function(){ return TC_SB.from('app_settings').select('value').eq('key','compare_affinity_formula').maybeSingle(); })
    .then(function(res){
      if(res && res.data && res.data.value) _compareAffinityFormula=res.data.value;
      if(sessionStorage.getItem('tc-page')==='comparaison'&&_compareA&&_compareB) renderComparaisonResult();
    })
    .catch(function(){}); // best-effort : à défaut, on garde la méthode par défaut 'min'
})();

// Poids des points communs (score brut), réglables depuis l'admin (onglet
// "Réglages" → table Supabase app_settings, clés "compare_weight_favfav",
// "compare_weight_otherother", "compare_weight_favother"). Valeurs par
// défaut ci-dessous tant que le réglage n'a pas été chargé/configuré.
(function loadCompareWeights(){
  tcWithRetryTimeout(function(){ return TC_SB.from('app_settings').select('key,value').in('key',['compare_weight_favfav','compare_weight_otherother','compare_weight_favother']); })
    .then(function(res){
      if(!res || !res.data) return;
      res.data.forEach(function(row){
        var num=parseFloat(row.value);
        if(isNaN(num))return;
        if(row.key==='compare_weight_favfav')COMPARE_FAVFAV_WEIGHT=num;
        else if(row.key==='compare_weight_otherother')COMPARE_OTHEROTHER_WEIGHT=num;
        else if(row.key==='compare_weight_favother')COMPARE_FAVOTHER_WEIGHT=num;
      });
      if(sessionStorage.getItem('tc-page')==='comparaison'&&_compareA&&_compareB) renderComparaisonResult();
    })
    .catch(function(){}); // best-effort : à défaut, on garde les poids par défaut ci-dessus
})();

// Clé de rapprochement d'un nom de cinéaste, indépendante du format de saisie
// ("Prénom NOM" côté favoris, "NOM, Prénom" côté autres cinéastes).
function compareCineasteKey(raw){
  return normStr(formatFavName(normalizeAutreNom(raw)));
}

// Dictionnaire de correspondance titre français ↔ titre anglais, pour que la
// comparaison rapproche "Sueurs froides" et "Vertigo" (même film, deux titres
// selon la langue de saisie de chacun). Les films favoris/autres sont du texte
// libre (pas de catalogue de référence comme pour les cinéastes) : sans ceci,
// deux cinéphiles ayant le même film en tête mais l'ayant saisi dans deux
// langues différentes n'apparaîtraient jamais comme un point commun.
// Chargé depuis la table Supabase "film_title_aliases" (gérable depuis
// l'onglet Admin "Traductions de films"), plutôt que codé en dur : clé =
// titre FR normalisé, valeur = titre EN normalisé (clé canonique).
var TC_FILM_TITLE_ALIASES={};
(function loadFilmTitleAliases(){
  tcWithRetryTimeout(function(){ return TC_SB.from('film_title_aliases').select('titre_fr,titre_en'); })
    .then(function(res){
      if(!res || !res.data) return;
      res.data.forEach(function(row){
        if(row.titre_fr && row.titre_en) TC_FILM_TITLE_ALIASES[normStr(row.titre_fr)]=normStr(row.titre_en);
      });
      // Si l'onglet Affinités est déjà ouvert avec une comparaison affichée,
      // on la recalcule pour tenir compte des alias fraîchement chargés.
      if(sessionStorage.getItem('tc-page')==='comparaison'&&_compareA&&_compareB) renderComparaisonResult();
    })
    .catch(function(){}); // best-effort : sans alias, le matching se limite à la normalisation simple
})();
// Clé de rapprochement d'un titre de film : normalisation simple, puis
// résolution via le dictionnaire FR↔EN ci-dessus s'il s'agit d'un titre connu.
function compareFilmKey(titre){
  var k=normStr(titre);
  return TC_FILM_TITLE_ALIASES[k]||k;
}

function compareContribList(){
  return (CONTRIB_DATA||[]).filter(function(c){return c.json_name;}).map(function(c){return c.json_name;});
}

function getContribByJsonName(name){
  var found=null;
  (CONTRIB_DATA||[]).some(function(c){if(c.json_name===name){found=c;return true;}return false;});
  return found;
}

// Index cinéaste/film → { display, fav } pour un contributeur, en fusionnant
// favoris et autres (un même cinéaste/film cité dans les deux listes reste "fav").
function buildCompareIndex(contrib){
  var cin={},film={};
  (contrib.cineaste_coeur||[]).forEach(function(raw){
    var k=compareCineasteKey(raw);
    if(k) cin[k]={display:formatFavName(normalizeAutreNom(raw)),fav:true};
  });
  (contrib.cineaste_autres||[]).forEach(function(raw){
    var k=compareCineasteKey(raw);
    if(k && !cin[k]) cin[k]={display:formatAutreNom(raw),fav:false};
  });
  (contrib.film_coeur||[]).forEach(function(raw){
    var titre=parseFilmStr(raw).titre;
    var k=compareFilmKey(titre);
    if(k) film[k]={display:titre,fav:true};
  });
  (contrib.film_autres||[]).forEach(function(raw){
    var titre=parseFilmStr(raw).titre;
    var k=compareFilmKey(titre);
    if(k && !film[k]) film[k]={display:titre,fav:false};
  });
  return {cin:cin,film:film};
}

// Barème du score de comparaison (appliqué identiquement aux cinéastes et
// aux films) :
//  - Favori↔Favori (★★) : un top favori commun est un signal fort et RARE
//    (peu de chances qu'un même nom précis figure dans un "top 3" des deux
//    côtés) — chaque favori↔favori commun compte pour le même poids fort,
//    sans palier dégressif : 2 favoris communs comptent déjà deux fois plus
//    qu'un seul.
//  - Autre↔Autre (•) : un cinéaste/film apprécié des deux côtés (sans être
//    un top favori) reflète une vraie proximité de goût — poids renforcé
//    pour qu'il pèse fortement sur le résultat, surtout en cumul.
//  - Favori↔Autre (★, un seul côté) : palier intermédiaire.
// Valeurs par défaut ci-dessous, réglables depuis l'admin (onglet "Réglages")
// — voir loadCompareWeights() plus haut, qui les écrase une fois chargées.
var COMPARE_FAVFAV_WEIGHT=12;       // par favori↔favori commun
var COMPARE_OTHEROTHER_WEIGHT=5;    // par autre↔autre commun
var COMPARE_FAVOTHER_WEIGHT=3;      // par favori↔autre (un seul côté) commun

// Poids "propre" d'un élément (indépendant de l'autre profil) : un favori
// pèse plus qu'un "autre" — sert de base à la formule Jaccard (recouvrement
// symétrique), où chaque élément non commun compte pour son propre poids.
function compareOwnWeight(fav){ return fav?3:1; }
function sumIndexOwnWeight(idx){
  var s=0;
  Object.keys(idx).forEach(function(k){ s+=compareOwnWeight(idx[k].fav); });
  return s;
}

// Rend les points communs, ET ce qui n'appartient qu'a l'un des deux : les
// trois listes du filtre de la page (« en commun », « chez l'un », « chez
// l'autre »). Le score, lui, ne se calcule que sur les points communs — il
// n'a pas change.
function compareTwoIndexes(idxA,idxB){
  var commons=[],nFavFav=0,nFavOther=0,nOtherOther=0,commonOwnWeightA=0,commonOwnWeightB=0;
  var seulA=[],seulB=[];
  Object.keys(idxA).forEach(function(k){
    var b=idxB[k];
    if(!b)return;
    var a=idxA[k];
    var tier=(a.fav&&b.fav)?'favfav':((a.fav||b.fav)?'favother':'otherother');
    if(tier==='favfav')nFavFav++; else if(tier==='favother')nFavOther++; else nOtherOther++;
    commonOwnWeightA+=compareOwnWeight(a.fav);
    commonOwnWeightB+=compareOwnWeight(b.fav);
    commons.push({display:a.display,favA:a.fav,favB:b.fav,tier:tier});
  });
  var score=nFavFav*COMPARE_FAVFAV_WEIGHT
    +nOtherOther*COMPARE_OTHEROTHER_WEIGHT
    +nFavOther*COMPARE_FAVOTHER_WEIGHT;
  var tierRank={favfav:0,otherother:1,favother:2};
  commons.sort(function(x,y){
    if(tierRank[x.tier]!==tierRank[y.tier])return tierRank[x.tier]-tierRank[y.tier];
    return x.display.localeCompare(y.display,'fr');
  });
  // Les favoris d'abord, puis l'ordre alphabetique : une liste de cent
  // « autres cineastes » ne doit pas noyer les trois coups de coeur.
  var triSeul=function(x,y){
    if(x.fav!==y.fav)return x.fav?-1:1;
    return x.display.localeCompare(y.display,'fr');
  };
  Object.keys(idxA).forEach(function(k){
    if(!idxB[k])seulA.push({display:idxA[k].display,fav:idxA[k].fav});
  });
  Object.keys(idxB).forEach(function(k){
    if(!idxA[k])seulB.push({display:idxB[k].display,fav:idxB[k].fav});
  });
  seulA.sort(triSeul);
  seulB.sort(triSeul);
  return {commons:commons,seulA:seulA,seulB:seulB,score:score,commonOwnWeightA:commonOwnWeightA,commonOwnWeightB:commonOwnWeightB};
}

// Calcule le % d'affinité affiché, selon la méthode choisie dans l'admin
// (onglet "Réglages" → table Supabase app_settings, clé
// "compare_affinity_formula"). Le score commun (numérateur) est toujours le
// même ; seule la façon de le ramener à un pourcentage change :
//  - 'min'     : rapporté à la taille du profil le MOINS fourni des deux
//  - 'max'     : rapporté à la taille du profil le PLUS fourni des deux
//  - 'avg'     : rapporté à la moyenne des tailles des deux profils
//  - 'jaccard' : recouvrement symétrique (score commun / (score commun +
//                tout ce qui n'est pas partagé chez l'un ou l'autre))
function computeAffinityPct(formula,totalScore,totalA,totalB,totalOwnWeightA,totalOwnWeightB,commonOwnWeightA,commonOwnWeightB){
  var denom;
  if(formula==='max'){
    denom=Math.max(1,totalA,totalB)*3;
  } else if(formula==='avg'){ // (par défaut)
    denom=Math.max(1,Math.round((totalA+totalB)/2))*3;
  } else if(formula==='jaccard'){
    var nonCommonWeightA=totalOwnWeightA-commonOwnWeightA;
    var nonCommonWeightB=totalOwnWeightB-commonOwnWeightB;
    denom=totalScore+nonCommonWeightA+nonCommonWeightB;
  } else if(formula==='dice'){
    // Sørensen-Dice = 2·|X∩Y| / (|X|+|Y|). Construit à partir des MÊMES
    // quantités que Jaccard ci-dessus (I=totalScore, U=I+nonCommunA+
    // nonCommunB), via l'identité D = 2I/(I+U), plutôt qu'en comparant
    // totalScore à totalOwnWeightA/B qui vivent sur une autre échelle de
    // poids (12/5/3 contre 3/1) — un mélange qui saturait le résultat
    // à 100 % dès un faible recouvrement. Vérifié contre l'identité
    // D = 2J/(1+J) sur plusieurs cas.
    var dNonCommunA=totalOwnWeightA-commonOwnWeightA;
    var dNonCommunB=totalOwnWeightB-commonOwnWeightB;
    denom=totalScore+(dNonCommunA+dNonCommunB)/2;
  } else { // 'min'
    denom=Math.max(1,Math.min(totalA,totalB))*3;
  }
  if(!denom)return 4;
  return Math.max(4,Math.min(100,Math.round(totalScore/denom*100)));
}

function compareAvatarId(name){return 'cmp-av-'+name.replace(/[^a-zA-Z0-9]/g,'_');}
function compareAvatarPlaceholderHtml(name){
  return '<div class="compare-avatar compare-avatar-placeholder" id="'+compareAvatarId(name)+'">'+escapeHtml(getInitiales(name))+'</div>';
}
function loadCompareAvatar(name){
  if(!AVATAR_URLS[name])return;
  var id=compareAvatarId(name);
  var img=new Image();
  img.onload=function(){
    var cur=document.getElementById(id);
    if(cur&&cur.parentNode){
      var imgEl=document.createElement('img');
      imgEl.className='compare-avatar';imgEl.id=id;imgEl.src=AVATAR_URLS[name];imgEl.alt='';imgEl.loading='lazy';
      cur.parentNode.replaceChild(imgEl,cur);
    }
  };
  img.src=AVATAR_URLS[name];
}

// ═══════════════════════════════════════════════════════════════
// L'AFFICHAGE DE LA COMPARAISON
// ═══════════════════════════════════════════════════════════════
// La page montrait deux listes de points communs et un pourcentage. Elle
// reprend maintenant TOUS les éléments du profil, et de la seule façon qui
// réponde à la question « qu'est-ce qui les rapproche, qu'est-ce qui les
// sépare » : en les mettant face à face.
//
// ── POURQUOI UN PAPILLON, ET PAS DEUX BARRES CÔTE À CÔTE ─────────────────
// Chaque rangée a une aile à gauche pour le premier cinéphile, une aile à
// droite pour le second, le libellé entre les deux, et la MÊME échelle des
// deux côtés. On n'a donc rien à lire pour comprendre : deux ailes de même
// longueur, ils sont d'accord ; une aile seule, l'un cite ce que l'autre
// ignore. C'est la forme qu'on emploie depuis toujours pour comparer deux
// populations, et elle se passe de légende, de mode d'emploi et de bouton.
//
// ── DEUX FAMILLES DE DONNÉES, QU'IL NE FAUT PAS MÉLANGER ─────────────────
//   1. CE QU'ILS DÉCLARENT AIMER — cinéastes et films favoris/appréciés,
//      saisis à la main dans le profil. C'est de là, et de là seulement, que
//      vient le pourcentage d'affinité : son barème et sa formule restent
//      réglables depuis l'admin, et ce bloc-ci n'y touche pas.
//   2. CE QUE DISENT LEURS TOPS — les décennies, les pays de carrière, les
//      courants, le statut des cinéastes cités. Ce ne sont pas des listes de
//      tops mais les mêmes agrégats que le « portrait cinéphile » du profil,
//      calculés par la MÊME fonction (tcPortraitAgreger), pour que les deux
//      pages ne puissent pas annoncer deux chiffres différents.
//
// ── POURQUOI DES PARTS, ET JAMAIS DES NOMBRES BRUTS ──────────────────────
// Un cinéphile dont le millier de tops a été importé de Facebook écraserait
// toujours celui qui en a vingt : toutes ses ailes seraient plus longues, sur
// toutes les rangées, et la comparaison ne dirait plus rien d'autre que
// « l'un en a plus que l'autre ». Ce qui se compare ici est donc la FORME de
// chaque goût — quelle part de ses films tombe dans les années 1960 — et le
// nombre brut reste écrit dans l'infobulle de chaque rangée.
//
// ── CE QUI EST ÉCRIT EN TOUTES LETTRES ───────────────────────────────────
// Chaque carte s'ouvre sur une phrase, pas sur un indicateur : « ils placent
// 62 % de leurs films dans les mêmes décennies ». Le nombre est le même qu'un
// taux de recouvrement (la somme des parts communes, 100 % pour deux
// répartitions identiques), mais personne n'a à connaître ce mot pour lire la
// phrase. Et chaque carte se referme sur ce qui les rapproche le plus et ce
// qui les éloigne le plus, nommément.
//
// ── LES COULEURS ─────────────────────────────────────────────────────────
// Le rouge et le noir du site, ceux-là mêmes qu'emploient déjà les graphiques
// du portrait cinéphile (.pp-hbar-fill et .pp-hbar-fill.pp-alt). Elles ne
// portent jamais l'identité à elles seules : chaque aile est d'un côté fixe
// de l'axe, et le nom de son cinéphile est écrit en tête de colonne.

// L'état de l'interface. Il vit en dehors du rendu : changer un filtre ne doit
// ni recalculer les index, ni faire sauter la page.
var _cmpFiltre='communs';      // 'communs' | 'a' | 'b'
var _cmpRecherche='';
var _cmpCalc=null;             // dernier calcul (points communs, portraits)
var _cmpPortraitJeton=0;

// ── CE QUE COMPTE LA CARTE DES COURANTS : DES CINÉASTES, OU DES FILMS ─────
// La même bascule que sur la carte du portrait cinéphile (PP_MENTIONS_MODE),
// et pour la même raison : la part portée par chaque étiquette ne disait
// qu'une chose — la place des cinéastes rattachés à ce courant parmi ceux que
// le cinéphile cite. C'est une mesure d'étendue, aveugle à l'épaisseur des
// tops : dix cinéastes vus à trois films y pèsent plus lourd que trois
// cinéastes vus à cinquante, alors que le cinéphile a passé bien plus de
// temps sur les seconds. En « films », la part se lit sur le nombre de films
// inscrits dans ces tops, et les rangées se reclassent en conséquence.
//
// LES DEUX COMPTES SONT DÉJÀ LÀ : tcPortraitAgreger rend courantCount et
// courantFilmCount côte à côte, et le comparateur reçoit le même objet que le
// portrait. La bascule ne demande donc rien de plus à la base — elle refait
// seulement le papillon à partir de l'autre colonne.
//
// LE CHOIX EST PROPRE À CETTE PAGE, et ne touche pas celui des profils : on
// peut vouloir lire une fiche en cinéastes et la comparaison en films. Il
// tient en revanche pour la session, comme tous les autres réglages d'ici :
// changer les deux cinéphiles comparés ne le remet pas à « cinéastes ».
var CMP_MENTIONS_MODE='cineastes';   // 'cineastes' | 'films'

function compareTagHtml(favA,favB){
  if(favA&&favB)return '<span class="compare-tag compare-tag-strong" title="'+escapeHtml(t('compare_tag_strong'))+'">★★</span>';
  if(favA||favB)return '<span class="compare-tag compare-tag-medium" title="'+escapeHtml(t('compare_tag_medium'))+'">★</span>';
  return '<span class="compare-tag compare-tag-weak" title="'+escapeHtml(t('compare_tag_weak'))+'"></span>';
}

// Une entrée propre à un seul des deux profils : l'étoile dit si c'est un
// coup de cœur ou un simple « apprécié », la pastille de couleur dit chez qui.
function cmpTagSeulHtml(fav,cote){
  var cls=cote==='a'?'cmp-dot-a':'cmp-dot-b';
  var titre=cote==='a'?t('cmp_chez_a'):t('cmp_chez_b');
  return '<span class="cmp-dot '+cls+'" title="'+escapeHtml(titre)+'"></span>'
    +'<span class="compare-tag '+(fav?'compare-tag-strong':'compare-tag-weak')+'">'+(fav?'★':'')+'</span>';
}

// ── LES DEUX LISTES DE GOÛTS DÉCLARÉS ────────────────────────────────────
// Le filtre et la recherche ne retouchent que ces deux conteneurs.
function cmpListeItems(res){
  if(_cmpFiltre==='a')return res.seulA.map(function(it){return{display:it.display,fav:it.fav,cote:'a'};});
  if(_cmpFiltre==='b')return res.seulB.map(function(it){return{display:it.display,fav:it.fav,cote:'b'};});
  return res.commons.map(function(it){return{display:it.display,favA:it.favA,favB:it.favB,cote:null};});
}

// `vide` est le texte déjà traduit, et non le nom de sa clef : même raison que
// pour les phrases des cartes ci-dessous — une clef cachée dans une variable
// échappe au contrôle du dictionnaire.
function renderCompareList(elId,res,vide){
  var el=document.getElementById(elId);
  if(!el)return;
  var items=cmpListeItems(res);
  var q=normStr(_cmpRecherche.trim());
  if(q)items=items.filter(function(it){return normStr(it.display).indexOf(q)!==-1;});
  if(!items.length){
    el.innerHTML='<div class="empty-msg">'+(q?escapeHtml(t('cmp_aucun_resultat')):vide)+'</div>';
    return;
  }
  if(elId==='compare-cin-list'){
    el.innerHTML=items.map(function(it){return tcVignetteSaisieHtml(it.display,it.display,185,cmpMentionHtml(it));}).join('');
    tcCablerPortraits(el);
    return;
  }
  el.innerHTML=items.map(function(it){
    return '<div class="cmp-film"><span class="cmp-film-titre">'+escapeHtml(it.display)+'</span>'+cmpMentionHtml(it)+'</div>';
  }).join('');
}
// Ce que valent les étoiles, écrit en toutes lettres sous chaque entrée.
function cmpMentionHtml(it){
  var etoiles,texte;
  if(it.cote){ etoiles=it.fav?'★':'';texte=it.fav?t('cmp_mention_favori'):t('cmp_mention_apprecie'); }
  else if(it.favA&&it.favB){ etoiles='★★';texte=t('compare_tag_strong'); }
  else if(it.favA||it.favB){ etoiles='★';texte=t('cmp_mention_favori_de',it.favA?_cmpCalc.nomA:_cmpCalc.nomB); }
  else { etoiles='';texte=t('compare_tag_weak'); }
  return '<span class="cmp-mention">'+(etoiles?'<i aria-hidden="true">'+etoiles+'</i> ':'')+escapeHtml(texte)+'</span>';
}

function cmpRendreListes(){
  if(!_cmpCalc)return;
  renderCompareList('compare-cin-list',_cmpCalc.resCin,t('compare_no_cin'));
  renderCompareList('compare-film-list',_cmpCalc.resFilm,t('compare_no_film'));
  document.querySelectorAll('.cmp-filtre-btn').forEach(function(b){
    b.classList.toggle('active',b.getAttribute('data-cmp-filtre')===_cmpFiltre);
  });
}

// ── LE PAPILLON ──────────────────────────────────────────────────────────
function cmpPart(n,total){ return total?(n/total*100):0; }
function cmpPct(v){ return (Math.round(v*10)/10).toString().replace('.',','); }

// Une rangée : la part du premier à gauche, le libellé au milieu, la part du
// second à droite. La MÊME échelle des deux côtés — c'est toute la lisibilité
// de la figure, et « max » est donc calculé sur les deux ailes à la fois.
function cmpAileHtml(r,pa,pb,max,k){
  var la=max?Math.min(100,pa/max*100):0;
  var lb=max?Math.min(100,pb/max*100):0;
  var titre=_cmpCalc.nomA+' : '+r.nA+' ('+cmpPct(pa)+' %) — '+_cmpCalc.nomB+' : '+r.nB+' ('+cmpPct(pb)+' %)';
  return '<div class="cmp-aile-row" style="--k:'+Math.min(k,20)+'" title="'+escapeHtml(titre)+'">'
    +'<div class="cmp-aile-val">'+cmpPct(pa)+'&nbsp;%</div>'
    +'<div class="cmp-aile cmp-aile-a"><div class="cmp-aile-barre" style="width:'+la+'%"></div></div>'
    +'<div class="cmp-aile-lab">'+r.labelHtml+'</div>'
    +'<div class="cmp-aile cmp-aile-b"><div class="cmp-aile-barre" style="width:'+lb+'%"></div></div>'
    +'<div class="cmp-aile-val">'+cmpPct(pb)+'&nbsp;%</div>'
  +'</div>';
}

// Une carte : un titre, le papillon, et rien d'autre que ce que la figure ne
// dit pas déjà.
//
// CE QUI A ÉTÉ RETIRÉ, ET POURQUOI. La carte s'ouvrait sur une phrase
// (« 60 % de leurs cinéastes viennent des mêmes pays ») et se fermait sur un
// résumé (« ils se rejoignent surtout sur : États-Unis »). Les deux
// paraphrasaient la figure : dans un papillon, la rangée la plus partagée est
// celle du haut, et une aile seule d'un côté saute aux yeux. Du commentaire
// sur une image qui se lisait déjà seule.
//
// `chrono` garde l'ordre naturel des rangées — les décennies se lisent dans le
// temps ; partout ailleurs, les plus présentes d'abord.
//
// `bascule` est le HTML d'un sélecteur à poser dans le titre, à droite — une
// seule carte en a un aujourd'hui (les courants), et les autres l'omettent :
// le titre garde alors exactement la forme qu'il avait.
function cmpCarteHtml(titre, rangs, totalA, totalB, note, limite, chrono, bascule){
  if(!rangs.length)return '';
  var parts=rangs.map(function(r){
    return { r:r, pa:cmpPart(r.nA,totalA), pb:cmpPart(r.nB,totalB) };
  });

  var affichees=parts.slice();
  if(!chrono){
    affichees.sort(function(x,y){ return (y.pa+y.pb)-(x.pa+x.pb); });
  }
  if(limite)affichees=affichees.slice(0,limite);

  var max=0;
  affichees.forEach(function(x){ max=Math.max(max,x.pa,x.pb); });

  var lignes=affichees.map(function(x,k){ return cmpAileHtml(x.r,x.pa,x.pb,max,k); }).join('');

  return '<div class="cmp-card">'
    +(bascule
      ? '<div class="cmp-card-bandeau"><div class="cmp-card-head">'+escapeHtml(titre)+'</div>'+bascule+'</div>'
      : '<div class="cmp-card-head">'+escapeHtml(titre)+'</div>')
    +'<div class="cmp-papillon">'
      +'<div class="cmp-tete">'
        +'<span class="cmp-tete-a">'+escapeHtml(_cmpCalc.nomA)+'</span>'
        +'<span class="cmp-tete-lab"></span>'
        +'<span class="cmp-tete-b">'+escapeHtml(_cmpCalc.nomB)+'</span>'
      +'</div>'
      +lignes
    +'</div>'
    +(note?'<div class="cmp-note">'+note+'</div>':'')
  +'</div>';
}

// Les rangées d'un dictionnaire { clef: nombre } côté A et côté B : union des
// clefs, ordonnée par part totale décroissante.
function cmpRangs(countA,countB,totalA,totalB,libelle){
  var clefs={};
  Object.keys(countA).forEach(function(k){ clefs[k]=true; });
  Object.keys(countB).forEach(function(k){ clefs[k]=true; });
  return Object.keys(clefs).map(function(k){
    var l=libelle(k);
    return { cle:k, labelHtml:l.html, labelTexte:l.texte,
             nA:countA[k]||0, nB:countB[k]||0 };
  }).sort(function(x,y){
    var sx=cmpPart(x.nA,totalA)+cmpPart(x.nB,totalB);
    var sy=cmpPart(y.nA,totalA)+cmpPart(y.nB,totalB);
    if(sy!==sx)return sy-sx;
    return x.labelTexte.localeCompare(y.labelTexte,'fr');
  });
}

function cmpSomme(obj){
  var s=0;
  Object.keys(obj).forEach(function(k){ s+=obj[k]; });
  return s;
}

// Un chiffre clé, les deux valeurs de part et d'autre.
function cmpChiffreHtml(label,valA,valB,k){
  return '<div class="cmp-tile" style="--k:'+k+'">'
    +'<div class="cmp-tile-lab">'+escapeHtml(label)+'</div>'
    +'<div class="cmp-tile-vals">'
      +'<span class="cmp-tile-a">'+valA+'</span>'
      +'<span class="cmp-tile-sep">·</span>'
      +'<span class="cmp-tile-b">'+valB+'</span>'
    +'</div>'
  +'</div>';
}

function cmpPeriode(p){
  if(!p.anneesFiables||p.minY===null||p.maxY===null)return '—';
  return p.minY===p.maxY?String(p.minY):(p.minY+'–'+p.maxY);
}

// ── LE BLOC « CE QUE DISENT LEURS TOPS » ─────────────────────────────────
function cmpRendrePortrait(){
  var host=document.getElementById('cmp-portrait');
  if(!host||!_cmpCalc)return;
  var pa=_cmpCalc.portraitA,pb=_cmpCalc.portraitB;
  if(!pa||!pb){ host.innerHTML='<div class="empty-msg">'+escapeHtml(t('cmp_portrait_chargement'))+'</div>'; return; }
  if(!pa.nbCin&&!pb.nbCin){ host.innerHTML='<div class="empty-msg">'+escapeHtml(t('cmp_portrait_vide'))+'</div>'; return; }

  var html='';

  // 1) Les chiffres clés, de part et d'autre
  var moy=function(p){ return p.moyFilms?(p.moyFilms.toFixed(2).replace('.',',')):'—'; };
  html+='<div class="cmp-tiles">'
    +cmpChiffreHtml(t('pp_cineastes_cites'),pa.nbCin,pb.nbCin,0)
    +cmpChiffreHtml(t('pp_films_total'),pa.nbFilms,pb.nbFilms,1)
    +cmpChiffreHtml(t('pp_films_par_cin'),moy(pa),moy(pb),2)
    +cmpChiffreHtml(t('pp_periode'),escapeHtml(cmpPeriode(pa)),escapeHtml(cmpPeriode(pb)),3)
    +'</div>';

  // 2) Les décennies — seulement si LES DEUX inscrivent leurs années. Le
  // profil applique déjà cette réserve pour une personne ; comparer une
  // répartition fiable à une répartition trouée serait pire que de se taire.
  if(pa.anneesFiables&&pb.anneesFiables){
    var totDecA=cmpSomme(pa.decennies),totDecB=cmpSomme(pb.decennies);
    var rangsDec=cmpRangs(pa.decennies,pb.decennies,totDecA,totDecB,function(k){
      return { html:escapeHtml(k+'s'), texte:k+'s' };
    }).sort(function(x,y){ return Number(x.cle)-Number(y.cle); });
    html+=cmpCarteHtml(t('pp_epoque'),rangsDec,totDecA,totDecB,
      escapeHtml(t('cmp_part_note_films')),0,true);
  }

  // 3) Les cinémas (pays de carrière)
  var totPaysA=cmpSomme(pa.paysCount),totPaysB=cmpSomme(pb.paysCount);
  var rangsPays=cmpRangs(pa.paysCount,pb.paysCount,totPaysA,totPaysB,function(code){
    var label=tcCountryLabel(code)||code;
    var flag=tcFlagHtml(code,'cmp-flag',t('flag_pays_carriere'));
    return { html:(flag||'')+'<span>'+escapeHtml(label)+'</span>', texte:label };
  });
  // Pas de note : le titre dit déjà « pays de carrière », et la fiche
  // publique comme le profil expliquent ce que cela recouvre.
  html+=cmpCarteHtml(t('pp_cinemas'),rangsPays,totPaysA,totPaysB,
    '',10,false);

  // 4) Les courants et catégories
  //
  // LES DEUX MODES PARTENT DES MÊMES ÉTIQUETTES : courantFilmCount porte
  // exactement les mêmes entrées que courantCount (cf. tcPortraitAgreger, où
  // les deux compteurs se remplissent dans la même boucle). Ce qui change,
  // c'est leur poids — donc leur rang, et donc lesquelles entrent dans les
  // douze affichées. Une étiquette portée par beaucoup de cinéastes vus à
  // deux films peut ainsi quitter la figure au profit d'une autre, portée par
  // trois cinéastes vus à cinquante : c'est précisément ce que la bascule est
  // là pour montrer.
  var cmpFilms=(CMP_MENTIONS_MODE==='films');
  var courA=cmpFilms?(pa.courantFilmCount||{}):pa.courantCount;
  var courB=cmpFilms?(pb.courantFilmCount||{}):pb.courantCount;
  var totCourA=cmpSomme(courA),totCourB=cmpSomme(courB);
  var rangsCour=cmpRangs(courA,courB,totCourA,totCourB,function(id){
    // Courants et catégories s'écrivent pareil : ici ils se comparent sur le
    // même pied, et une mise en forme distincte laisserait croire à une
    // différence de nature entre deux rangées de la même figure.
    var label=tcCourantLabel(Number(id))||('#'+id);
    return { html:'<span>'+escapeHtml(label)+'</span>', texte:label };
  });
  // La bascule reprend l'habillage de celle du portrait cinéphile
  // (.ranking-toggle, emprunté aux Statistiques) : même geste, même aspect,
  // aucune règle de style à inventer. Elle se pose dans le titre de la carte,
  // à droite, et ne déplace donc pas le papillon d'un pixel.
  var cmpBascule='<div class="ranking-toggle cmp-mentions-toggle">'
    +'<button type="button" class="ranking-toggle-btn'+(cmpFilms?'':' active')+'" data-action="cmp-mentions-mode" data-mode="cineastes">'+escapeHtml(t('pp_mentions_mode_cineastes'))+'</button>'
    +'<button type="button" class="ranking-toggle-btn'+(cmpFilms?' active':'')+'" data-action="cmp-mentions-mode" data-mode="films">'+escapeHtml(t('pp_mentions_mode_films'))+'</button>'
    +'</div>';
  html+=cmpCarteHtml(t('pp_courants_categories'),rangsCour,totCourA,totCourB,
    '',12,false,cmpBascule);

  // 5) En activité / disparus — deux rangées, même figure que le reste
  if(pa.statutConnu||pb.statutConnu){
    var rangsStat=[
      { cle:'actif', labelHtml:escapeHtml(t('pp_en_activite')), labelTexte:t('pp_en_activite'),
        nA:pa.enActivite, nB:pb.enActivite },
      { cle:'disparu', labelHtml:escapeHtml(t('pp_disparus')), labelTexte:t('pp_disparus'),
        nA:pa.disparus, nB:pb.disparus }
    ];
    // Celle-ci reste : elle dit sur COMBIEN de cinéastes le partage est
    // calculé, ce que la figure ne peut pas montrer.
    html+=cmpCarteHtml(t('pp_vivants'),rangsStat,pa.statutConnu,pb.statutConnu,
      escapeHtml(t('pp_vivants_note',Math.min(pa.statutConnu,pb.statutConnu))),0,true);
  }

  host.innerHTML=html;
}

var _cmpOnglet='gouts';
function cmpOuvrirOnglet(nom){
  _cmpOnglet=nom;
  document.querySelectorAll('[data-cmp-onglet]').forEach(function(b){
    var actif=b.getAttribute('data-cmp-onglet')===nom;
    b.classList.toggle('active',actif);b.setAttribute('aria-selected',actif?'true':'false');
  });
  document.querySelectorAll('[data-cmp-panneau]').forEach(function(p){
    p.hidden=p.getAttribute('data-cmp-panneau')!==nom;
  });
}

// ── LE RENDU D'ENSEMBLE ──────────────────────────────────────────────────
function renderComparaisonResult(){
  var wrap=document.getElementById('compare-result');
  if(!wrap)return;
  if(!_compareA||!_compareB){
    _cmpCalc=null;
    wrap.innerHTML='<div class="empty-msg">'+t('compare_choose_two')+'</div>';
    return;
  }
  if(_compareA===_compareB){
    _cmpCalc=null;
    wrap.innerHTML='<div class="empty-msg">'+t('compare_same_person')+'</div>';
    return;
  }
  var ca=getContribByJsonName(_compareA),cb=getContribByJsonName(_compareB);
  if(!ca||!cb){
    _cmpCalc=null;
    wrap.innerHTML='<div class="empty-msg">'+t('compare_choose_two')+'</div>';
    return;
  }
  var idxA=buildCompareIndex(ca),idxB=buildCompareIndex(cb);
  var resCin=compareTwoIndexes(idxA.cin,idxB.cin);
  var resFilm=compareTwoIndexes(idxA.film,idxB.film);
  var totalScore=resCin.score+resFilm.score;
  var totalA=Object.keys(idxA.cin).length+Object.keys(idxA.film).length;
  var totalB=Object.keys(idxB.cin).length+Object.keys(idxB.film).length;
  var totalOwnWeightA=sumIndexOwnWeight(idxA.cin)+sumIndexOwnWeight(idxA.film);
  var totalOwnWeightB=sumIndexOwnWeight(idxB.cin)+sumIndexOwnWeight(idxB.film);
  var commonOwnWeightA=resCin.commonOwnWeightA+resFilm.commonOwnWeightA;
  var commonOwnWeightB=resCin.commonOwnWeightB+resFilm.commonOwnWeightB;
  // Indicateur visuel d'affinité (pas une statistique exacte : les
  // pondérations dépassent 1 par élément commun), borné à [4,100].
  // Méthode de calcul choisie depuis l'admin (onglet "Réglages") :
  // voir computeAffinityPct().
  var pct=computeAffinityPct(_compareAffinityFormula,totalScore,totalA,totalB,totalOwnWeightA,totalOwnWeightB,commonOwnWeightA,commonOwnWeightB);
  // Les deux mêmes calculs, dimension par dimension : la même fonction, les
  // mêmes réglages, appliqués aux seuls cinéastes puis aux seuls films. Un
  // 80 % d'affinité fait de films partagés et de cinéastes étrangers ne dit
  // pas la même chose que l'inverse.
  var pctCin=computeAffinityPct(_compareAffinityFormula,resCin.score,
    Object.keys(idxA.cin).length,Object.keys(idxB.cin).length,
    sumIndexOwnWeight(idxA.cin),sumIndexOwnWeight(idxB.cin),
    resCin.commonOwnWeightA,resCin.commonOwnWeightB);
  var pctFilm=computeAffinityPct(_compareAffinityFormula,resFilm.score,
    Object.keys(idxA.film).length,Object.keys(idxB.film).length,
    sumIndexOwnWeight(idxA.film),sumIndexOwnWeight(idxB.film),
    resFilm.commonOwnWeightA,resFilm.commonOwnWeightB);

  _cmpCalc={ resCin:resCin, resFilm:resFilm, portraitA:null, portraitB:null,
             nomA:formatContribNamePlain(_compareA), nomB:formatContribNamePlain(_compareB) };

  var nCin={c:resCin.commons.length,a:resCin.seulA.length,b:resCin.seulB.length};
  var nFilm={c:resFilm.commons.length,a:resFilm.seulA.length,b:resFilm.seulB.length};
  var btnFiltre=function(cle,libelle,n){
    return '<button type="button" class="cmp-filtre-btn'+(cle===_cmpFiltre?' active':'')+'" data-cmp-filtre="'+cle+'">'
      +escapeHtml(libelle)+' <span class="cmp-filtre-n">'+n+'</span></button>';
  };

  wrap.innerHTML=
    '<div class="compare-header">'
      +'<div class="compare-person compare-person-a">'+compareAvatarPlaceholderHtml(_compareA)+'<div class="compare-person-name">'+formatContribName(_compareA)+'</div></div>'
      +'<div class="compare-score-wrap">'
        +'<div class="compare-score-ring" style="--pct:'+pct+'"><span>'+pct+'%</span></div>'
        +'<div class="compare-score-label">'+escapeHtml(t('compare_affinite'))+'</div>'
        +'<div class="cmp-sous-scores">'
          +'<span>'+escapeHtml(t('cmp_dim_cineastes'))+' <b>'+pctCin+'%</b></span>'
          +'<span>'+escapeHtml(t('cmp_dim_films'))+' <b>'+pctFilm+'%</b></span>'
        +'</div>'
      +'</div>'
      +'<div class="compare-person compare-person-b">'+compareAvatarPlaceholderHtml(_compareB)+'<div class="compare-person-name">'+formatContribName(_compareB)+'</div></div>'
    +'</div>'

    // ── Bloc 1 : les goûts déclarés ──
    +'<div class="mt-tabs cmp-onglets" role="tablist">'
      +'<button type="button" class="mt-tab-btn" role="tab" data-cmp-onglet="gouts">'+escapeHtml(t('cmp_gouts_titre'))+'</button>'
      +'<button type="button" class="mt-tab-btn" role="tab" data-cmp-onglet="tops">'+escapeHtml(t('cmp_tops_titre'))+'</button>'
    +'</div>'
    +'<div class="cmp-section" data-cmp-panneau="gouts">'
      +'<div class="cmp-section-head">'
        +'<div class="cmp-controls">'
          +'<div class="cmp-filtres" role="group" aria-label="'+escapeHtml(t('cmp_filtres_aria'))+'">'
            +btnFiltre('communs',t('cmp_filtre_communs'),nCin.c+nFilm.c)
            +btnFiltre('a',t('cmp_filtre_chez',_cmpCalc.nomA),nCin.a+nFilm.a)
            +btnFiltre('b',t('cmp_filtre_chez',_cmpCalc.nomB),nCin.b+nFilm.b)
          +'</div>'
          +'<input type="search" class="cmp-search" id="cmp-search" placeholder="'+escapeHtml(t('cmp_recherche_ph'))+'" aria-label="'+escapeHtml(t('cmp_recherche_ph'))+'" value="'+escapeHtml(_cmpRecherche)+'">'
        +'</div>'
      +'</div>'
      +'<div class="cmp-two-col">'
        +'<div class="cmp-col">'
          +'<div class="profil-section-title">'+escapeHtml(t('compare_cin_communs'))+'</div>'
          +'<div class="compare-list" id="compare-cin-list"></div>'
        +'</div>'
        +'<div class="cmp-col">'
          +'<div class="profil-section-title">'+escapeHtml(t('compare_films_communs'))+'</div>'
          +'<div class="compare-list" id="compare-film-list"></div>'
        +'</div>'
      +'</div>'
    +'</div>'

    // ── Bloc 2 : ce que disent leurs tops ──
    +'<div class="cmp-section" data-cmp-panneau="tops">'
      +'<div class="cmp-note cmp-note-haut">'+escapeHtml(t('cmp_tops_note'))+'</div>'
      +'<div id="cmp-portrait"></div>'
    +'</div>';

  cmpOuvrirOnglet(_cmpOnglet);
  wrap.querySelectorAll('[data-cmp-onglet]').forEach(function(b){
    b.addEventListener('click',function(){ cmpOuvrirOnglet(b.getAttribute('data-cmp-onglet')); });
  });
  cmpRendreListes();
  loadCompareAvatar(_compareA);
  loadCompareAvatar(_compareB);

  // Les commandes : posées sur les éléments qui viennent d'être écrits, et
  // qui ne redessinent que la partie concernée — un filtre ne doit pas
  // refaire les papillons, ni un changement d'ordre vider la recherche.
  wrap.querySelectorAll('.cmp-filtre-btn').forEach(function(b){
    b.addEventListener('click',function(){
      _cmpFiltre=b.getAttribute('data-cmp-filtre');
      cmpRendreListes();
    });
  });
  var rech=document.getElementById('cmp-search');
  if(rech){
    rech.addEventListener('input',(function(){
      var minuteur;
      return function(){
        clearTimeout(minuteur);
        minuteur=setTimeout(function(){ _cmpRecherche=rech.value; cmpRendreListes(); },150);
      };
    })());
  }
  // Les agrégats des tops demandent la liste des films, qui n'est chargée
  // qu'à la demande (SUPABASE_TOPS n'en porte d'abord que les noms et les
  // nombres). Le reste de la page est déjà à l'écran : on ne la fait pas
  // attendre pour ça.
  var jeton=++_cmpPortraitJeton;
  var finir=function(){
    if(jeton!==_cmpPortraitJeton)return;    // une autre comparaison a pris la main
    _cmpCalc.portraitA=tcPortraitAgreger(_compareA,null);
    _cmpCalc.portraitB=tcPortraitAgreger(_compareB,null);
    cmpRendrePortrait();
  };
  if(tcFilmsCinephileCharges(_compareA)&&tcFilmsCinephileCharges(_compareB)){
    finir();
  } else {
    cmpRendrePortrait();   // affiche « Lecture de leurs tops… »
    Promise.all([
      tcChargerFilmsDuCinephile(_compareA),
      tcChargerFilmsDuCinephile(_compareB)
    ]).then(finir).catch(finir);   // même en cas d'échec partiel : on montre ce qu'on a
  }
}

createAutocomplete({
  inputId:'compare-input-a',dropdownId:'compare-dropdown-a',
  getItems:compareContribList,
  onSelect:function(name){_compareA=name;renderComparaisonResult();}
});
createAutocomplete({
  inputId:'compare-input-b',dropdownId:'compare-dropdown-b',
  getItems:compareContribList,
  onSelect:function(name){_compareB=name;renderComparaisonResult();}
});
document.getElementById('compare-input-a').addEventListener('input',function(){_compareA=null;renderComparaisonResult();});
document.getElementById('compare-input-b').addEventListener('input',function(){_compareB=null;renderComparaisonResult();});
document.getElementById('compare-swap-btn').addEventListener('click',function(){
  var tmp=_compareA;_compareA=_compareB;_compareB=tmp;
  var ia=document.getElementById('compare-input-a'),ib=document.getElementById('compare-input-b');
  var tv=ia.value;ia.value=ib.value;ib.value=tv;
  renderComparaisonResult();
});

document.getElementById('btn-back-contrib').addEventListener('click',function(){navigate('contributeurs');});
document.getElementById('scroll-top').addEventListener('click',function(){window.scrollTo({top:0,behavior:'smooth'});});
document.getElementById('search-input').addEventListener('input',(function(){
  var t;return function(){clearTimeout(t);t=setTimeout(function(){filterList();},150);};
})());
document.getElementById('thematique-search-input').addEventListener('input',(function(){
  var t;return function(){clearTimeout(t);t=setTimeout(function(){if(sessionStorage.getItem('tc-page')==='thematiques')renderThematiques();},150);};
})());
document.getElementById('profil-header-back').addEventListener('click',function(){navigate('contributeurs');});
tcRavBrancher();
document.getElementById('filter-sans-tops').addEventListener('click',function(){toggleFilter('sans-tops');});
document.getElementById('filter-non-couvert').addEventListener('click',function(){toggleFilter('non-couvert');});

// ── Délégation des actions générées dynamiquement (data-action) ──
// Remplace les anciens onclick="..." injectés via innerHTML : un seul
// listener ici gère tous les boutons/blocks recréés à chaque rendu.
document.addEventListener('click',function(e){
  var el=e.target.closest('[data-action]');
  if(!el)return;
  var action=el.getAttribute('data-action');
  switch(action){
    case 'retry-load':
      loadData();
      break;
    case 'close-fiche':
      closeFiche();
      break;
    case 'imp-toggle-sort':
      impPanelToggleSort();
      break;
    case 'tc-edit-top':
      e.stopPropagation();
      tcEditTop(el.getAttribute('data-cineaste'));
      break;
    case 'toggle-accordeon':
      toggleAccordeon(el.getAttribute('data-block-id'));
      break;
    case 'tc-submit-top':
      tcSubmitTopFor(el.getAttribute('data-cineaste'));
      break;
    case 'tc-toggle-comments':
      e.stopPropagation();
      tcToggleComments(el.getAttribute('data-uid'),el.getAttribute('data-owner-id'),el.getAttribute('data-cineaste'));
      break;
    case 'tc-start-reply':
      tcStartReply(el.getAttribute('data-uid'),Number(el.getAttribute('data-comment-id')));
      break;
    case 'tc-start-edit':
      tcStartEdit(el.getAttribute('data-uid'),Number(el.getAttribute('data-comment-id')));
      break;
    case 'tc-delete-comment':
      tcDeleteComment(el.getAttribute('data-uid'),Number(el.getAttribute('data-comment-id')));
      break;
    case 'tc-insert-fmt':
      tcInsertFmt(el.getAttribute('data-ta-id'),el.getAttribute('data-before'),el.getAttribute('data-after'));
      break;
    case 'tc-toggle-emoji':
      tcToggleEmojiPanel(el.getAttribute('data-uid'));
      break;
    case 'tc-insert-emoji':
      tcInsertEmoji(el.getAttribute('data-ta-id'),el.getAttribute('data-emoji'));
      break;
    case 'tc-cancel-reply':
      tcCancelReply(el.getAttribute('data-uid'));
      break;
    case 'tc-submit-comment':
      tcSubmitComment(el.getAttribute('data-uid'));
      break;
    case 'tc-cancel-edit':
      tcCancelEdit(el.getAttribute('data-uid'));
      break;
    case 'tc-save-edit':
      tcSaveEdit(el.getAttribute('data-uid'),Number(el.getAttribute('data-comment-id')));
      break;
    case 'tc-actu-open':
      tcActuOpenCineaste(el.getAttribute('data-cineaste'));
      break;
    case 'tc-maj-open':
      tcOuvrirMajDetail(el.getAttribute('data-source'),el.getAttribute('data-version'),el.getAttribute('data-precedente'));
      break;
    case 'portrait-fiche':
      if(tcFicheOuverte())closeFiche(true);
      tcOuvrirFicheParNom(el.getAttribute('data-cineaste'));
      break;
    case 'films-rank-mode':
      FILMS_RANK_MODE=el.getAttribute('data-mode')||'films';
      renderFilmsRanking();
      break;
    case 'pp-mentions-mode':
      tcPpMentionsMode(el.getAttribute('data-mode'));
      break;
    // La même bascule, côté comparateur. Elle refait le seul bloc concerné :
    // les deux portraits sont déjà en mémoire dans _cmpCalc, et rien n'est
    // redemandé à la base.
    case 'cmp-mentions-mode':
      CMP_MENTIONS_MODE=(el.getAttribute('data-mode')==='films')?'films':'cineastes';
      cmpRendrePortrait();
      break;
    case 'courant-detail-sort':
      COURANT_DETAIL_SORT=el.getAttribute('data-mode')||'age';
      renderCourantDetailList();
      break;
    case 'courant-detail-vue':
      COURANT_DETAIL_VUE=el.getAttribute('data-mode')||'liste';
      renderCourantDetailList();
      break;
    case 'frise-vue':
      FRISE_VUE=el.getAttribute('data-mode')||'frise';
      applyRankingSelection();
      break;
    case 'frise-famille':
      FRISE_FAMILLE=el.getAttribute('data-mode')||'tout';
      applyRankingSelection();
      break;
    case 'ranking-select':
      RANKING_SELECTED=el.getAttribute('data-ranking')||'cineastes';
      applyRankingSelection();
      break;
    case 'actu-tab-select':
      ACTU_TAB_SELECTED=el.getAttribute('data-actu-tab')||'fil';
      // Remplacee, non empilee : le Retour quitte la page, comme avant.
      try{ history.replaceState({page:'actualites'},'',tcAdresseActualites()); }catch(e){}
      tcTitre(tcLibellePage('actualites'));
      applyActuTabSelection();
      break;
    case 'actu-filter-select':
      ACTU_FILTER_SELECTED=el.getAttribute('data-actu-filter')||'all';
      applyActuFilterSelection();
      break;
    case 'actu-tout-afficher':
      tcActuToutAfficher();
      break;
    case 'actu-rattachements-toggle':
      tcActuBasculerRattachements();
      break;
    case 'hommages-open':
      tcHommagesOuvrir(Number(el.getAttribute('data-index')));
      break;
    case 'hommages-annee':
      tcHommagesChoisirAnnee(Number(el.getAttribute('data-annee')));
      break;
  }
});

// ── Auto-enter si l'utilisateur a déjà passé le splash ───────
// On saute l'ecran d'accueil quand le visiteur arrive par un lien precis :
// le faire cliquer pour atteindre ce qu'il a deja demande n'a pas de sens (A-108).
if(sessionStorage.getItem('tc-entered') || tcPageDeLAdresse()){ enterSite(); }

// ── AUTH SUPABASE — indicateur de session ─────────────────────
(function(){
  var sbAuth = TC_SB;

  // Charger les profils contributeurs depuis Supabase
  sbAuth.from('contributors').select('id,json_name,display_name,cineaste_coeur,cineaste_autres,film_coeur,film_autres,presentation,avatar_url,is_admin').then(function(res){
    // res.error n'était jamais lu : une panne (RLS, réseau, jeton expiré)
    // sautait tout le bloc en silence — CONTRIB_DATA restait vide et le site
    // s'affichait comme s'il n'existait aucun contributeur. Cf. audit A-06.
    if(res && res.error) throw tcSbError(res.error, 'contributors');
    if(res.data && res.data.length){
      CONTRIB_DATA = res.data;
      // Construire FAVORIS à partir de cineaste_coeur
      res.data.forEach(function(c){
        if(c.cineaste_coeur && Array.isArray(c.cineaste_coeur) && c.cineaste_coeur.length && c.json_name){
          // Écrits comme le cinéphile les a saisis : « Pier Paolo PASOLINI »,
          // la même casse que dans « Mon profil » et les autres cinéastes.
          FAVORIS[c.json_name] = c.cineaste_coeur;
        }
        if(c.avatar_url && c.json_name) AVATAR_URLS[c.json_name] = c.avatar_url;
      });
      // Mettre à jour les avatars déjà rendus si la page contributeurs est visible
      res.data.forEach(function(c){
        if(!c.avatar_url || !c.json_name) return;
        var avId='av-'+c.json_name.replace(/[^a-zA-Z0-9]/g,'_');
        var el=document.getElementById(avId);
        if(el){
          var img=new Image();
          img.onload=function(){
            var cur=document.getElementById(avId);
            if(cur){var imgEl=document.createElement('img');imgEl.className='contrib-avatar';imgEl.src=c.avatar_url;imgEl.alt=c.json_name;imgEl.loading='lazy';cur.parentNode.replaceChild(imgEl,cur);}
          };
          img.src=c.avatar_url;
        }
      });
      // Identifier l'utilisateur courant pour les filtres
      updateCurrentUser();
      updateNavAvatar();
      // CONTRIB_DATA est prêt : on peut afficher « en ligne / vus récemment »
      // et, si un cinéphile est connecté, commencer à écrire son last_seen_at
      // (setNavConnecte a pu s'exécuter avant ce chargement). Les dernières
      // connexions sont lues à part : si la colonne last_seen_at n'existe pas
      // encore, seul ce bloc est dégradé, jamais le chargement des profils.
      // setNavConnecte a pu s'exécuter avant ce chargement, quand l'identifiant
      // du cinéphile n'était pas encore connu : on (re)déclenche ici le suivi
      // de présence et le heartbeat, sinon on ne s'affiche pas soi-même tant
      // que la page n'est pas rechargée.
      if(currentUserContribId){tcPresenceTrackSelf();tcStartLastSeenHeartbeat();}
      tcRenderIndexPresence();
      tcReloadLastSeen();
      // Charger les tops approuvés maintenant que CONTRIB_DATA est disponible
      var idToName={};
      // Index nom de cineaste -> cineaste, construit paresseusement a la
      // premiere ligne traitee (DATA.cineastes peut ne pas etre encore pret
      // au moment ou l'on arrive ici). Cf. audit B-29, action A-035.
      var _subCinParNom = null;
      res.data.forEach(function(c){if(c.id){
        if(c.json_name) idToName[c.id]=c.json_name;
        else if(c.display_name) idToName[c.id]=c.display_name.toUpperCase();
      }});
      TC_REPERES_DEPART.then(tcSoumissionsApprouvees).then(function(res2){
        // Attendre que DATA.cineastes soit chargé avant de fusionner les tops soumis
        // via l'interface : la pagination Supabase peut être plus lente que cette requête,
        // et sans cette attente la fusion ci-dessous serait silencieusement ignorée.
        return DATA_READY.then(function(){
        if(!res2.data||!res2.data.length)return;
        res2.data.forEach(function(s){
          // La clé doit être le `json_name` du cinéphile : c'est lui que lisent
          // IMPORTED_COUNTS et SUPABASE_TOPS partout ailleurs (page contributeurs,
          // profil, fiches), et c'est lui qu'emploie le chargement de la table
          // `tops` ci-dessous, via idToName. `display_name` mis en majuscules n'y
          // est PAS équivalent : un seul accent suffit à le désolidariser
          // (« Grégory LESCARD » → « GRÉGORY LESCARD », quand json_name vaut
          // « GREGORY LESCARD »). Les tops soumis via l'interface atterrissaient
          // alors dans un compteur parallèle que rien n'affiche, et le profil
          // annonçait 678 tops au lieu de 706. On interroge donc idToName EN
          // PREMIER : il privilégie json_name et ne retombe sur display_name que
          // faute de mieux.
          var jsonName=(s.contributor_id&&idToName[s.contributor_id]?idToName[s.contributor_id]:null)||(s.contributor_name?s.contributor_name.toUpperCase():null)||(s.contributors&&s.contributors.display_name?s.contributors.display_name.toUpperCase():null);
          if(!jsonName||!s.parsed_json)return;
          var cinNom=s.parsed_json.cineaste;
          var films=s.parsed_json.films||[];
          if(!cinNom)return;
          if(!SUPABASE_TOPS[jsonName])SUPABASE_TOPS[jsonName]={};
          SUPABASE_TOPS[jsonName][cinNom]=films;
          if(!IMPORTED_COUNTS[jsonName])IMPORTED_COUNTS[jsonName]={tops:0,films:0};
          IMPORTED_COUNTS[jsonName].tops++;
          IMPORTED_COUNTS[jsonName].films+=films.length;
          if(DATA){
            // Index construit une fois plutot qu'un parcours complet par ligne.
            // Cf. audit B-29, action A-035.
            if(!_subCinParNom){
              _subCinParNom = {};
              for(var _j=0; _j<DATA.cineastes.length; _j++){
                _subCinParNom[DATA.cineastes[_j].nom] = DATA.cineastes[_j];
              }
            }
            var cin=_subCinParNom[cinNom];
            if(cin){
              if(!cin.tops_contributeurs)cin.tops_contributeurs=[];
              if(cin.tops_contributeurs.indexOf(jsonName)===-1)cin.tops_contributeurs.push(jsonName);
            }
          }
        });
        tcMarquerListePerimee();
        var _cp2=sessionStorage.getItem('tc-page');
        if(_cp2==='index'){tcRafraichirIndexSiBesoin();}
        else if(_cp2==='contributeurs'&&document.getElementById('page-contributeurs').classList.contains('visible')){renderContributeurs();}
        else if(_cp2==='statistiques'){renderStatistiques();}
        // Charger aussi les tops importés manuellement (table tops, submission_id = NULL)
        // Note : Supabase/PostgREST plafonne le nombre de lignes renvoyées par requête
        // (db.max_rows, souvent 1000) quel que soit le .limit() demandé côté client.
        // On pagine donc avec .range().
        //
        // Ces pages etaient enchainees : chacune attendait la precedente, soit
        // 13 allers-retours en file d'attente et ~7 s d'attente pure. Elles sont
        // desormais lancees EN PARALLELE, apres un comptage prealable.
        // Cf. audit B-02, actions A-034 a A-037.
        //
        // Les lignes ne sont traitees QU'APRES reception de toutes les pages,
        // et dans l'ordre des pages : le dedoublonnage ci-dessous (« ne pas
        // ecraser un top deja charge ») garde donc exactement le meme resultat
        // qu'avec l'ancien enchainement.

        // Index nom -> cineaste, construit UNE fois. Auparavant, chacune des
        // 12 000 lignes declenchait un parcours complet des 3 300 cineastes,
        // soit ~20 millions de comparaisons de texte. Cf. audit B-29, A-034.
        var _cinParNom = {};
        if(DATA && DATA.cineastes){
          for(var _i=0; _i<DATA.cineastes.length; _i++){
            _cinParNom[DATA.cineastes[_i].nom] = DATA.cineastes[_i];
          }
        }

        // Coeur commun aux deux lectures possibles : la vue allegee (films
        // absents, nombre connu) et l'ancienne lecture complete.
        function enregistrerTop(jsonName,cinNom,films,nbFilms){
          if(!jsonName||!cinNom)return;
          // Ne pas ecraser un top deja charge via submissions
          if(SUPABASE_TOPS[jsonName]&&SUPABASE_TOPS[jsonName][cinNom])return;
          if(!SUPABASE_TOPS[jsonName])SUPABASE_TOPS[jsonName]={};
          SUPABASE_TOPS[jsonName][cinNom]=films;
          if(!TC_NB_FILMS[jsonName])TC_NB_FILMS[jsonName]={};
          TC_NB_FILMS[jsonName][cinNom]=nbFilms;
          if(!IMPORTED_COUNTS[jsonName])IMPORTED_COUNTS[jsonName]={tops:0,films:0};
          IMPORTED_COUNTS[jsonName].tops++;
          IMPORTED_COUNTS[jsonName].films+=nbFilms;
          var cin=_cinParNom[cinNom];   // acces direct, au lieu d'un .find()
          if(cin){
            if(!cin.tops_contributeurs)cin.tops_contributeurs=[];
            if(cin.tops_contributeurs.indexOf(jsonName)===-1)cin.tops_contributeurs.push(jsonName);
          }
        }

        // Les cles des tops, retenues au passage : le fil d'actualites en a
        // besoin et n'a plus a les retelecharger (cf. tcListeGardee).
        var _clesTops=[];

        // Lecture allegee : la vue ne renvoie que le nombre de films.
        function traiterLignesCouverture(rows){
          rows.forEach(function(r){
            if(r.contributor_id&&r.cineaste_nom)_clesTops.push(tcActuTopKey(r.contributor_id,r.cineaste_nom));
            enregistrerTop(idToName[r.contributor_id],r.cineaste_nom,TC_FILMS_ABSENTS,r.nb_films||0);
          });
        }

        // Ancienne lecture, conservee comme repli tant que la vue n'existe pas.
        function traiterLignesTops(rows){
          rows.forEach(function(top){
            var films=top.films||[];
            enregistrerTop(idToName[top.contributor_id],top.cineaste_nom,films,films.length);
          });
        }

        // Une page de la table `tops`. Enveloppee dans tcWithRetryTimeout
        // (comme les autres chargements) : un echec reseau n'est pas
        // silencieux, il est propage au .catch() qui affiche un avertissement.
        // Une page de la vue allegee : les cles et le nombre de films.
        function chargerPageCouverture(debut, taille){
          return tcWithRetryTimeout(function(){
            return TC_SB.from('tops_couverture').select('contributor_id, cineaste_nom, nb_films')
              .order('id', { ascending: true })
              .range(debut, debut + taille - 1);
          }).then(function(res3){
            if(res3 && res3.error) throw res3.error;
            return res3.data || [];
          });
        }

        // Une page de l'ancienne lecture, films compris.
        function chargerPageTops(debut, taille){
          return tcWithRetryTimeout(function(){
            return TC_SB.from('tops').select('contributor_id, cineaste_nom, films')
              .order('id', { ascending: true })
              .range(debut, debut + taille - 1);
          }).then(function(res3){
            if(res3 && res3.error) throw res3.error;
            return res3.data || [];
          });
        }

        // Repli sequentiel, si le comptage prealable echoue (droits, panne).
        function chargerToutSequentiel(debut, taille, charger, traiter){
          return charger(debut, taille).then(function(rows){
            traiter(rows);
            if(rows.length === taille) return chargerToutSequentiel(debut + taille, taille, charger, traiter);
          });
        }

        // Pages demandees en parallele quand on connait le total.
        function chargerTout(offset, pageSize, charger, traiter){
          return tcWithRetryTimeout(function(){
            return TC_SB.from(_tcVueCouverture ? 'tops_couverture' : 'tops')
              .select('contributor_id', { count: 'exact', head: true });
          }).then(function(r){
            return (r && !r.error && typeof r.count === 'number') ? r.count : null;
          }, function(){ return null; })
            .then(function(total){
              if(total === null) return chargerToutSequentiel(offset, pageSize, charger, traiter);
              var pages = [];
              for(var debut = offset; debut < total; debut += pageSize){
                pages.push(charger(debut, pageSize));
              }
              if(!pages.length) return;
              return Promise.all(pages).then(function(morceaux){
                // dans l'ordre des pages, donc dans l'ordre des id
                for(var i=0; i<morceaux.length; i++) traiter(morceaux[i]);
              });
            });
        }

        function loadAllTops(offset, pageSize){
          // On tente d'abord la vue allegee. Tant que la commande SQL n'a pas
          // ete passee, elle n'existe pas : on retombe alors sur l'ancienne
          // lecture complete, et le site se comporte exactement comme avant —
          // simplement en telechargeant 4,9 Mo au lieu de 390 ko. Rien ne
          // depend de l'ordre dans lequel vous faites les choses.
          return chargerPageCouverture(offset, pageSize).then(function(premiere){
            traiterLignesCouverture(premiere);
            if(premiere.length < pageSize) return;   // tout tenait dans une page
            return chargerTout(offset + pageSize, pageSize, chargerPageCouverture, traiterLignesCouverture);
          }, function(err){
            _tcVueCouverture = false;
            console.warn('[tops] vue tops_couverture indisponible : lecture complete, '
              + 'comme avant. Reponse de la base : ' + ((err && err.message) || err));
            return chargerTout(offset, pageSize, chargerPageTops, traiterLignesTops);
          });
        }
        loadAllTops(0, 1000).then(function(){
          if(_tcVueCouverture){
            TC_REPERES_DEPART.then(function(r){
              if(r)tcListeGardee('clesTops',r.tops,function(){ return Promise.resolve(_clesTops); });
            });
          }
          tcMarquerListePerimee();
          var _cp3=sessionStorage.getItem('tc-page');
          if(_cp3==='index'){tcRafraichirIndexSiBesoin();}
          else if(_cp3==='contributeurs'&&document.getElementById('page-contributeurs').classList.contains('visible')){renderContributeurs();}
          else if(_cp3==='statistiques'){renderStatistiques();}
        }).catch(function(err){
          console.error('Erreur de chargement des tops importés :', err);
          tcShowDataWarning(t('data_tops_partial'));
        });
        });
      }).catch(function(err){
        console.error('Erreur de chargement des soumissions approuvées :', err);
      });
      // Re-rendre la page courante si elle attendait les données Supabase
      var _curPage=sessionStorage.getItem('tc-page');
      if(_curPage==='contributeurs'&&document.getElementById('page-contributeurs').classList.contains('visible')){
        renderContributeurs();
      }
      if(_curPage==='profil'&&_currentProfilName){
        renderProfil(_currentProfilName);
      }
      // Mettre à jour l'avatar de la page profil si elle est visible
      if(_currentProfilName){
        var profilContrib=res.data.find(function(c){return c.json_name===_currentProfilName;});
        if(profilContrib&&profilContrib.avatar_url){
          var profilAv=document.getElementById('profil-avatar');
          if(profilAv&&!profilAv.querySelector('img')){
            var pToken=Date.now();
            profilAv.dataset.avatarToken=pToken;
            var pImg=new Image();
            pImg.onload=function(){
              var el=document.getElementById('profil-avatar');
              if(el&&String(el.dataset.avatarToken)===String(pToken)){
                var imgEl=document.createElement('img');imgEl.src=profilContrib.avatar_url;imgEl.alt=escapeHtml(_currentProfilName);
                el.innerHTML='';el.appendChild(imgEl);
              }
            };
            pImg.src=profilContrib.avatar_url;
          }
        }
      }
    }
  }).catch(function(err){
    console.error('Erreur de chargement des contributeurs Supabase :', err);
    // La console ne suffit pas : ni l'utilisateur ni le mainteneur ne la lisent.
    tcSignalerPanneProfils(err);
  });

  function formatPrenomNav(displayName){
    if(!displayName) return '';
    var prenom = displayName.split(' ')[0];
    return prenom.charAt(0).toUpperCase() + prenom.slice(1).toLowerCase();
  }

  function buildNavAvatarHtml(jsonName, displayName){
    var url = jsonName ? AVATAR_URLS[jsonName] : null;
    var initials = displayName ? getInitiales(displayName) : '?';
    if(url) return '<span class="nav-user-avatar"><img src="'+escapeHtml(url)+'" alt=""></span>';
    return '<span class="nav-user-avatar">'+escapeHtml(initials)+'</span>';
  }

  function setNavConnecte(displayName){
    updateCurrentUser();
    var link = document.getElementById('nav-submit');
    var prenom = formatPrenomNav(displayName);
    link.innerHTML = buildNavAvatarHtml(currentUserJsonName, displayName) + (prenom || 'Mon espace');
    link.removeAttribute('href');
    link.setAttribute('role','button');
    link.setAttribute('tabindex','0');
    updateNavAvatar();
    document.getElementById('nav-user-wrap').classList.add('connected');
    document.getElementById('nav-soumettre').style.display = '';
    document.getElementById('nav-mes-tops').style.display = '';
    tcPresenceTrackSelf();
    tcStartLastSeenHeartbeat();
  }

  function updateNavAvatar(){
    if(!currentUserJsonName) return;
    var url = AVATAR_URLS[currentUserJsonName];
    tcMemoVisite('tc-nav-avatar', url||'');
    if(!url) return;
    var avatarEl = document.querySelector('#nav-submit .nav-user-avatar');
    if(!avatarEl) return;
    avatarEl.innerHTML = '<img src="'+escapeHtml(url)+'" alt="">';
  }

  function setNavDeconnecte(){
    var link = document.getElementById('nav-submit');
    link.textContent = t('nav_se_connecter');
    link.setAttribute('href', 'submit.html?v=2');
    link.removeAttribute('role');
    link.removeAttribute('tabindex');
    document.getElementById('nav-admin').hidden = true;
    tcOublierMembre();
    document.getElementById('nav-user-wrap').classList.remove('connected');
    document.getElementById('nav-soumettre').style.display = 'none';
    document.getElementById('nav-mes-tops').style.display = 'none';
    if(typeof tcResetNotifications==='function')tcResetNotifications();
    tcPresenceUntrackSelf();
    tcStopLastSeenHeartbeat();
  }

  sbAuth.auth.onAuthStateChange(function(event, session){
    // UN INVITÉ DU JEU DU PHOTOGRAMME N'EST PAS CONNECTÉ ICI. Sa session
    // anonyme est rangée par Supabase au même endroit que les autres : sans
    // cette ligne, l'Index lui montrerait « Soumettre » et « Mes tops »,
    // c'est-à-dire des pages qui n'ont rien à lui offrir et où la base lui
    // refuserait tout. Cf. tcEstInvite dans utils.js.
    if(tcEstInvite(session)){ setNavDeconnecte(); return; }
    if(event === 'INITIAL_SESSION'){
      if(session){
        var displayName=null;
        try{ displayName = localStorage.getItem('tc-display-name'); }catch(e){}
        setNavConnecte(displayName);
      }
      return;
    }
    if(event === 'SIGNED_IN' && session){
      displayName=null;
      try{ displayName = localStorage.getItem('tc-display-name'); }catch(e){}
      setNavConnecte(displayName);
    } else if(event === 'SIGNED_OUT'){
      currentUserContribId=null;
      currentUserIsAdmin=false;
      setNavDeconnecte();
    }
  });

  document.getElementById('nav-logout-tip').addEventListener('click', function(){
    try{ localStorage.removeItem('tc-display-name'); }catch(e){}
    sbAuth.auth.signOut();
  });

  tcMenuCompte(document.getElementById('nav-user-wrap'), document.getElementById('nav-menu'));
})();

// ── TOPS THÉMATIQUES (rendu public + fiche) ──────────────────
async function renderThematiques(){
  var listEl = document.getElementById('thematique-list');
  var countEl = document.getElementById('thematique-list-count');
  if(!listEl) return;
  var _token = ++_thematiquesRenderToken;
  listEl.innerHTML = '<div class="empty-msg">' + t('thematique_chargement') + '</div>';
  if(countEl) countEl.textContent = '';

  var res;
  try {
    res = await tcWithRetryTimeout(function(){
      return TC_SB.from('thematic_tops')
        .select('theme_nom, contributor_id, films, contributors(display_name)')
        .eq('status', 'approved')
        .order('theme_nom', { ascending: true });
    });
  } catch(err){
    if(_token !== _thematiquesRenderToken) return;
    listEl.innerHTML = '<div class="empty-msg">' + t('thematique_erreur') + '</div>';
    return;
  }
  // Un rendu plus récent (navigation/recherche rapide) a pris le relais : on
  // abandonne pour ne pas écraser ses résultats avec des données périmées.
  if(_token !== _thematiquesRenderToken) return;
  if(res.error){
    listEl.innerHTML = '<div class="empty-msg">' + t('thematique_erreur') + '</div>';
    return;
  }

  THEMATIC_DATA = res.data || [];

  var byTheme = {};
  THEMATIC_DATA.forEach(function(row){
    var nom = row.theme_nom;
    if(!byTheme[nom]) byTheme[nom] = [];
    byTheme[nom].push(row);
  });

  var themes = Object.keys(byTheme).sort(function(a,b){ return a.localeCompare(b,'fr'); });

  var searchEl = document.getElementById('thematique-search-input');
  var query = searchEl ? normStr(searchEl.value.trim()) : '';
  if(query){
    themes = themes.filter(function(nom){ return normStr(nom).indexOf(query) !== -1; });
  }

  if(!themes.length){
    listEl.innerHTML = '<div class="empty-msg">' + t('thematique_vide') + '</div>';
    if(countEl) countEl.textContent = '';
    return;
  }

  if(countEl) countEl.textContent = t('thematique_count', themes.length);
  listEl.innerHTML = '';

  themes.forEach(function(nom){
    var rows = byTheme[nom];
    var nbContribs = rows.filter(function(r){ return Array.isArray(r.films) && r.films.length > 0; }).length;

    var row = document.createElement('div');
    row.className = 'cineaste-row';

    var photoEl = document.createElement('img');
    photoEl.className = 'c-photo photo-theme-fallback';
    photoEl.src = themePhotoPath(nom);
    photoEl.alt = '';
    photoEl.loading = 'lazy';
    photoEl.addEventListener('error', function(){
      var d = document.createElement('div');
      d.className = 'c-photo c-photo-empty';
      photoEl.replaceWith(d);
    });

    var bar = document.createElement('div'); bar.className = 'c-bar';
    var info = document.createElement('div'); info.className = 'c-info';
    info.innerHTML = '<span class="c-name"><b>' + escapeHtml(nom) + '</b></span>';
    var badge = document.createElement('div'); badge.className = 'c-badge'; badge.textContent = nbContribs;
    row.appendChild(bar);
    row.appendChild(photoEl);
    row.appendChild(info);
    row.appendChild(badge);

    tcRendreActivable(row, function(){ openFicheThematique(nom); }, nom);
    listEl.appendChild(row);
  });
}

function openFicheThematique(themeNom){
  var overlay = document.getElementById('fiche-overlay');
  var content = document.getElementById('fiche-content');
  if(!overlay || !content) return;

  var rows = THEMATIC_DATA.filter(function(r){ return r.theme_nom === themeNom && Array.isArray(r.films) && r.films.length > 0; });
  var nb = rows.length;

  var fichePhotoEl = document.createElement('img');
  fichePhotoEl.className = 'fiche-photo';
  fichePhotoEl.src = themePhotoPath(themeNom);
  fichePhotoEl.alt = '';
  fichePhotoEl.loading = 'lazy';
  fichePhotoEl.addEventListener('error', function(){
    var d = document.createElement('div');
    d.className = 'fiche-photo fiche-photo-empty';
    fichePhotoEl.replaceWith(d);
  });

  // Construire la liste des contributeurs avec leurs films (accordéons identiques à la fiche cinéaste)
  var contribsDiv = document.createElement('div');
  rows.slice().sort(function(a,b){
    var fa = Array.isArray(a.films) ? a.films.length : 0;
    var fb = Array.isArray(b.films) ? b.films.length : 0;
    return fb - fa;
  }).forEach(function(row, idx){
    var name = row.contributors && row.contributors.display_name ? row.contributors.display_name : '?';
    var films = Array.isArray(row.films) ? row.films : [];
    var hasFilms = films.length > 0;
    var blockId = 'tcb-' + idx;

    var block = document.createElement('div');
    block.className = 'fiche-contrib-block' + (hasFilms ? ' has-films' : '');
    block.id = blockId;

    var header = document.createElement('div');
    header.className = 'fiche-contrib-header';
    var nameEl = document.createElement('div');
    nameEl.className = 'fiche-contrib-name';
    nameEl.innerHTML = escapeHtml(name) + (hasFilms ? ' <span class="fiche-contrib-count">(' + films.length + ')</span>' : '');
    header.appendChild(nameEl);
    if(hasFilms){
      var tog = document.createElement('span');
      tog.className = 'fiche-contrib-toggle';
      tog.innerHTML = '&#9660;';
      header.appendChild(tog);
      block.setAttribute('data-block-id', blockId);
      tcRendreActivable(header, function(e){ if(e)e.stopPropagation(); toggleAccordeon(blockId); });
      header.setAttribute('aria-expanded', 'false');
    }
    block.appendChild(header);
    if(hasFilms){
      var ol = document.createElement('ol');
      ol.className = 'fiche-contrib-films';
      films.forEach(function(f, iF){
        tcPoserIntertitreNC(ol, films, iF);
        var li = document.createElement('li');
        if(f && f.nc) li.className = 'tc-nc';
        li.appendChild(tcFilmTitreEl(f));
        var s2 = document.createElement('span'); s2.className = 'fiche-muzard-annee'; s2.textContent = (f && f.annee) ? f.annee : '';
        li.appendChild(s2); ol.appendChild(li);
      });
      block.appendChild(ol);
    }
    contribsDiv.appendChild(block);
  });

  content.innerHTML =
    '<div class="fiche-header">'
      +'<button class="profil-header-back" data-action="close-fiche" title="'+t('retour_contributeurs_title')+'">&#8592;</button>'
      +'<div class="fiche-header-top" id="fiche-header-top-theme">'
        +'<div class="fiche-header-text">'
          +'<div class="fiche-name"><b>'+escapeHtml(themeNom)+'</b></div>'
        +'</div>'
      +'</div>'
    +'</div>'
    +'<div class="fiche-body">'
      +'<div class="fiche-stat-block">'
        +'<div class="fiche-stat-number">'+nb+'</div>'
        +'<div class="fiche-stat-bar"></div>'
        +'<div class="fiche-stat-label">'+t('fiche_stat_label')+'</div>'
      +'</div>'
      +'<div class="fiche-contribs"><div class="fiche-section">'+t('tops_postes_par')+'</div>'
        +'<div class="contrib-blocks" id="contribs-inner"></div>'
      +'</div>'
    +'</div>';

  var headerTop = document.getElementById('fiche-header-top-theme');
  if(headerTop) headerTop.insertBefore(fichePhotoEl, headerTop.firstChild);

  var inner = document.getElementById('contribs-inner');
  if(nb>0){ inner.appendChild(contribsDiv); } else { inner.innerHTML = '<div class="empty-msg">'+t('thematique_vide')+'</div>'; }

  tcOuvrirOverlay(themeNom, null, {t:'theme', c:themeNom});
}

// ── MES TOPS ─────────────────────────────────────────────────
(function(){
  var sbMT = TC_SB;

  var mtCurrentUser = null;
  var mtCurrentContributor = null;
  var mtSelectedCineaste = null;
  var mtParsedFilms = null;
  var mtAcSelectedIdx = -1;
  var mtLoaded = false;
  var mtLastSubmissions = [];
  var mtEditBypassCineaste = null;

  // Exposed for navigate()
  var mtLoadPromise = Promise.resolve();
  window.mtOnNavigate = function(){
    if(!mtLoaded && mtCurrentContributor){
      mtLoaded = true;
      mtLoadPromise = mtLoadPrevSubmissions();
    }
    return mtLoadPromise;
  };

  // Init contributor when auth is confirmed
  sbMT.auth.onAuthStateChange(function(event, session){
    // « Mes tops » n'existe pas pour un invité du Jeu du photogramme : il n'a
    // pas de fiche de cinéphile à remplir. Cf. tcEstInvite dans utils.js.
    if(tcEstInvite(session)){
      mtCurrentUser = null;
      mtCurrentContributor = null;
      mtLoaded = false;
      return;
    }
    if((event === 'INITIAL_SESSION' || event === 'SIGNED_IN') && session){
      mtCurrentUser = session.user;
      // Timeout/retry + gestion d'échec : une coupure réseau au login ne doit
      // pas casser « Mes tops »/notifications pour toute la session, ni laisser
      // un rejet non géré (qui déclencherait la bannière d'erreur globale).
      tcWithRetryTimeout(function(){ return sbMT.from('contributors').select(TC_CONTRIB_COLONNES).eq('auth_id', mtCurrentUser.id).single(); }).then(function(r){
        // .single() renvoie une erreur dès qu'il n'y a pas exactement une ligne.
        // PGRST116 = aucune ligne : cas légitime (compte sans fiche contributeur),
        // on continue sans rien signaler. Toute AUTRE erreur est une panne, et
        // sans ce test elle passait inaperçue : « Mes tops » ne se chargeait
        // jamais, en silence. Cf. audit A-06.
        if(r && r.error && r.error.code !== 'PGRST116') throw tcSbError(r.error, 'contributors/mes-tops');
        if(r && r.data){
          mtCurrentContributor = r.data;
          // If already on the page, load now
          if(document.getElementById('page-mes-tops').classList.contains('visible')){
            mtLoaded = true;
            mtLoadPrevSubmissions();
          }
        }
      }).catch(function(err){
        console.error('mes-tops: chargement du profil contributeur échoué', err);
        tcSignalerPanneProfils(err);
      });
    } else if(event === 'SIGNED_OUT'){
      mtCurrentUser = null;
      mtCurrentContributor = null;
      mtLoaded = false;
    }
  });

  // ── ZONE « VUS MAIS NON CLASSÉS » ────────────────────
  // Les deux onglets (top cinéaste, top thématique) ont la même case à cocher et
  // la même seconde zone de saisie. Leurs identifiants ne diffèrent que par un
  // préfixe : 'mt-nc' et 'mt-theme-nc'.

  // Montre ou cache la zone. Ce qui y a été tapé n'est pas effacé : décocher la
  // case suffit à l'écarter de l'analyse, et la recocher le retrouve.
  function mtBasculerZoneNC(prefixe, ouvrir){
    var box = document.getElementById(prefixe + '-toggle');
    var zone = document.getElementById(prefixe + '-zone');
    if(box) box.checked = !!ouvrir;
    if(zone) zone.style.display = ouvrir ? 'block' : 'none';
  }

  // Le texte de la zone, ou rien si la case n'est pas cochée.
  function mtTexteNC(prefixe){
    var box = document.getElementById(prefixe + '-toggle');
    var ta = document.getElementById(prefixe + '-textarea');
    if(!box || !box.checked || !ta) return '';
    return ta.value.trim();
  }

  // Remet la zone à son état de départ : vide et repliée.
  function mtViderZoneNC(prefixe){
    var ta = document.getElementById(prefixe + '-textarea');
    if(ta) ta.value = '';
    mtBasculerZoneNC(prefixe, false);
  }

  function mtBrancherCaseNC(prefixe){
    var box = document.getElementById(prefixe + '-toggle');
    if(!box) return;
    box.addEventListener('change', function(){ mtBasculerZoneNC(prefixe, box.checked); });
  }
  mtBrancherCaseNC('mt-nc');
  mtBrancherCaseNC('mt-theme-nc');

  // Redispose un top déjà enregistré dans les DEUX zones : les films numérotés
  // dans la zone principale, la partie non classée dans la sienne, case cochée.
  // C'est l'opération inverse de la réunion faite à l'analyse.
  function mtPoserFilmsDansFormulaire(films, idTexte, prefixeNC){
    var classes = [], nonClasses = [];
    (films || []).forEach(function(f){
      if(!f || !f.titre) return;
      var ligne = f.titre + (f.annee ? ' (' + f.annee + ')' : '');
      if(f.nc) nonClasses.push(ligne); else classes.push(ligne);
    });
    var ta = document.getElementById(idTexte);
    if(ta) ta.value = classes.map(function(l, i){ return (i + 1) + '. ' + l; }).join('\n');
    var taNC = document.getElementById(prefixeNC + '-textarea');
    if(taNC) taNC.value = nonClasses.join('\n');
    mtBasculerZoneNC(prefixeNC, nonClasses.length > 0);
  }

  // ── STEPPER VISUEL ───────────────────────────────────────────
  function mtUpdateStepper(step){
    [1, 2, 3].forEach(function(n){
      var el = document.getElementById('mt-stepper-' + n);
      if(!el) return;
      el.classList.remove('active', 'done');
      if(n < step) el.classList.add('done');
      else if(n === step) el.classList.add('active');
    });
    mtMajPortraitChoisi('mt-cineaste-input', 'mt-cineaste-portrait');
  }

  // ── AUTOCOMPLETE ─────────────────────────────────────────────
  var _mtAc = createAutocomplete({
    inputId: 'mt-cineaste-input',
    dropdownId: 'mt-cineaste-dropdown',
    getItems: function(){ return DATA && DATA.cineastes ? DATA.cineastes.map(function(c){ return c.nom; }) : []; },
    onSelect: function(nom){ mtSelectedCineaste = nom; mtUpdateStepper(2); mtPrefillTopExistant(nom); }
  });
  document.getElementById('mt-cineaste-input').addEventListener('input', function(){
    mtUpdateStepper(this.value.trim() ? 2 : 1);
  });
  // Nom tapé à la main (sans passer par la liste déroulante) : le top existant
  // est reposé une fois la saisie terminée.
  document.getElementById('mt-cineaste-input').addEventListener('change', function(){
    var nom = this.value.trim();
    if(nom) mtPrefillTopExistant(nom);
  });

  // Une soumission est-elle DÉJÀ EN ATTENTE pour ce cinéaste ?
  // (on ne veut pas en créer une seconde — on renverra vers son édition)
  function mtHasPendingSubmission(cineaste){
    return mtLastSubmissions.some(function(s){
      return s.status === 'pending' && s.parsed_json && s.parsed_json.cineaste && normStr(s.parsed_json.cineaste) === normStr(cineaste);
    });
  }
  // Un top est-il DÉJÀ PUBLIÉ pour ce cinéaste ? (table "tops" via SUPABASE_TOPS)
  // Dans ce cas, une nouvelle soumission est autorisée : c'est une MODIFICATION.
  function mtHasPublishedTop(cineaste){
    return !!(mtCurrentContributor && SUPABASE_TOPS[mtCurrentContributor.json_name] && SUPABASE_TOPS[mtCurrentContributor.json_name][cineaste]);
  }

  // ── PRÉ-REMPLISSAGE DU FORMULAIRE ────────────────────────
  // Choisir un cinéaste pour lequel on a déjà un top ne doit pas laisser une page
  // blanche : la liste déjà enregistrée revient dans le formulaire (partie classée
  // et partie non classée), il n'y a plus qu'à la retoucher. Une saisie déjà
  // commencée n'est JAMAIS écrasée.

  // La soumission déjà faite pour ce cinéaste, quel que soit son statut.
  function mtSoumissionPour(cineaste){
    return mtLastSubmissions.find(function(s){
      return s.parsed_json && s.parsed_json.cineaste && normStr(s.parsed_json.cineaste) === normStr(cineaste);
    }) || null;
  }

  // Le nom du cinéaste tel qu'il est écrit dans les données : la table « tops »
  // est indexée dessus, et la personne a pu taper le nom sans majuscule ni accent.
  function mtNomCineasteExact(saisie){
    if(!saisie || !(DATA && DATA.cineastes)) return null;
    var cible = normStr(saisie);
    var trouve = DATA.cineastes.find(function(c){ return c.nom && normStr(c.nom) === cible; });
    return trouve ? trouve.nom : null;
  }

  // Le formulaire est-il encore vierge ? (les deux zones de saisie)
  function mtFormulaireVierge(){
    var ta = document.getElementById('mt-tops-textarea');
    var taNC = document.getElementById('mt-nc-textarea');
    return !(ta && ta.value.trim()) && !(taNC && taNC.value.trim());
  }

  // Le champ « Cinéaste » reprend l'orthographe enregistrée.
  function mtFixerNomCineaste(nom){
    if(!nom) return;
    var inp = document.getElementById('mt-cineaste-input');
    if(inp) inp.value = nom;
    mtSelectedCineaste = nom;
  }

  function mtAnnoncerPrefill(){
    var dupMsg = document.getElementById('mt-duplicate-msg');
    if(!dupMsg) return;
    dupMsg.textContent = t('mt_prefill_info');
    dupMsg.style.display = 'block';
  }

  function mtPrefillTopExistant(cineaste){
    if(!cineaste || !mtCurrentContributor || !mtFormulaireVierge()) return;

    // 1) Une soumission existe déjà : c'est elle qui fait foi. La renvoyer la
    //    met à jour (mtSubmitTops dédoublonne), d'où le passe-droit : on n'a pas
    //    à renvoyer vers l'édition en ligne, le formulaire montre déjà la liste.
    var sub = mtSoumissionPour(cineaste);
    var filmsSub = sub && sub.parsed_json && sub.parsed_json.films;
    if(filmsSub && filmsSub.length){
      // On rétablit l'orthographe exacte du nom : c'est sur elle que
      // mtSubmitTops retrouve la soumission à mettre à jour (pas de doublon).
      mtFixerNomCineaste(sub.parsed_json.cineaste);
      mtPoserFilmsDansFormulaire(filmsSub, 'mt-tops-textarea', 'mt-nc');
      mtEditBypassCineaste = sub.parsed_json.cineaste;
      mtAnnoncerPrefill();
      mtUpdateStepper(2);
      return;
    }

    // 2) Sinon, le top publié dans la table « tops ».
    var nomCinephile = mtCurrentContributor.json_name;
    var nomExact = mtNomCineasteExact(cineaste);
    if(!nomCinephile || !nomExact) return;
    var tops = SUPABASE_TOPS[nomCinephile];
    if(!tops || !tops[nomExact]) return;   // aucun top publié : rien à reposer

    var ta = document.getElementById('mt-tops-textarea');
    function poser(){
      var films = SUPABASE_TOPS[nomCinephile] && SUPABASE_TOPS[nomCinephile][nomExact];
      if(!tcFilmsCharges(films) || !films.length) return;
      mtFixerNomCineaste(nomExact);
      mtPoserFilmsDansFormulaire(films, 'mt-tops-textarea', 'mt-nc');
      mtAnnoncerPrefill();
      mtUpdateStepper(2);
    }

    if(tcFilmsCharges(tops[nomExact])){ poser(); return; }

    // Les films ne sont pas encore chargés : on les attend plutôt que de laisser
    // croire à un top vide (même précaution que mtGoEditTop).
    if(ta) ta.disabled = true;
    tcChargerFilmsDuCinephile(nomCinephile).then(function(){
      if(ta) ta.disabled = false;
      // Entre-temps, la personne a pu changer de cinéaste ou commencer à écrire.
      var inp = document.getElementById('mt-cineaste-input');
      if(!inp || normStr(inp.value.trim()) !== normStr(cineaste)) return;
      if(!mtFormulaireVierge()) return;
      poser();
    }).catch(function(){
      if(ta) ta.disabled = false;
    });
  }

  function mtParseTops(){
    var cineaste = mtSelectedCineaste || document.getElementById('mt-cineaste-input').value.trim();
    // Les deux zones ne font qu'un texte : la ligne-repère les sépare, et
    // parseTopsBrut sait la relire. La zone « sans classement » peut donc être
    // seule remplie — le top est alors entièrement non classé.
    var texte = tcTexteAvecNC(document.getElementById('mt-tops-textarea').value.trim(), mtTexteNC('mt-nc'));
    if(!cineaste){ alert(t('mt_no_cin_alert')); return; }
    if(!texte){ alert(t('mt_no_texte_alert')); return; }

    var dupMsg = document.getElementById('mt-duplicate-msg');
    var isBypass = mtEditBypassCineaste && normStr(mtEditBypassCineaste) === normStr(cineaste);

    // Cas 1 : une soumission est déjà EN ATTENTE pour ce cinéaste. On n'en crée
    // pas une seconde ; on propose de modifier celle en attente (lien cliquable).
    if(!isBypass && mtHasPendingSubmission(cineaste)){
      if(dupMsg){
        dupMsg.textContent = t('mt_dup_pending') + ' ';
        var editLink = document.createElement('button');
        editLink.type = 'button';
        editLink.textContent = t('mt_dup_edit_pending');
        editLink.style.cssText = 'background:none;border:none;padding:0;margin-left:4px;color:var(--rouge-texte,#A33025);text-decoration:underline;cursor:pointer;font:inherit;';
        editLink.addEventListener('click', function(){ if(window.mtGoEditTop) window.mtGoEditTop(cineaste); });
        dupMsg.appendChild(editLink);
        dupMsg.style.display = 'block';
      }
      return;
    }

    // Cas 2 : un top est déjà PUBLIÉ pour ce cinéaste. On NE bloque PLUS : la
    // nouvelle liste saisie est acceptée comme MODIFICATION (le back-office gère
    // la détection « Modification » et la suppression de l'ancien doublon).
    if(!isBypass && mtHasPublishedTop(cineaste)){
      mtEditBypassCineaste = cineaste; // débloque la soumission-modification
      if(dupMsg){ dupMsg.textContent = t('mt_dup_will_replace'); dupMsg.style.display = 'block'; }
    } else if(dupMsg && !isBypass){
      dupMsg.style.display = 'none';
    }

    var btn = document.getElementById('mt-btn-parse');
    btn.disabled = true; btn.textContent = t('mt_analyse_loading');
    document.getElementById('mt-loading-bar').classList.add('visible');
    document.getElementById('mt-result-wrap').classList.remove('visible');
    document.getElementById('mt-success-msg').classList.remove('visible');

    var films = parseTopsBrut(texte);
    btn.disabled = false; btn.textContent = t('mt_analyser');
    document.getElementById('mt-loading-bar').classList.remove('visible');

    if(!films.length){ alert(t('mt_no_films_alert')); return; }

    mtParsedFilms = films;
    mtRenderResult(cineaste, films);
  }

  function mtRenderResult(cineaste, films){
    var parts = cineaste.trim().split(' ');
    var nom = parts[parts.length - 1].toUpperCase();
    var prenom = parts.slice(0, -1).join(' ');
    var resultEl = document.getElementById('mt-result-cineaste');
    resultEl.textContent = prenom ? prenom + ' ' : '';
    var strongEl = document.createElement('strong');
    strongEl.textContent = nom;
    resultEl.appendChild(strongEl);

    var list = document.getElementById('mt-films-list');
    list.innerHTML = '';
    films.forEach(function(f, iF){
      tcPoserIntertitreNC(list, films, iF);
      var li = document.createElement('li');
      if(f && f.nc) li.className = 'tc-nc';
      var titreEl = document.createElement('span'); titreEl.className = 'film-titre'; titreEl.textContent = f.titre;
      li.appendChild(titreEl);
      if(f.annee){ var anneeEl = document.createElement('span'); anneeEl.className = 'film-annee'; anneeEl.textContent = f.annee; li.appendChild(anneeEl); }
      list.appendChild(li);
    });

    // Deux avertissements possibles, cumulables : les lignes que l'analyseur
    // n'a pas su lire (A-15) et les films sans annee. Les afficher ensemble
    // evite qu'un seul des deux masque l'autre.
    var messages = [];
    var ignorees = tcMessageLignesIgnorees(films);
    if(ignorees) messages.push(ignorees);
    var sansAnnee = films.filter(function(f){ return !f.annee; }).length;
    if(sansAnnee > 0) messages.push(t('mt_sans_annee', sansAnnee));
    var warn = document.getElementById('mt-parse-warning');
    if(messages.length){ warn.textContent = messages.join(' \u2014 '); warn.style.display = 'block'; }
    else { warn.style.display = 'none'; }

    document.getElementById('mt-result-wrap').classList.add('visible');
    mtUpdateStepper(3);
  }

  // ── LES LIGNES QUE CET ENVOI AJOUTE ───────────────────────────
  //
  // Elles partent en base avec un drapeau `nouv`, et les fiches les montrent
  // en gras : un cinephile de passage voit ce qui a bouge sans comparer deux
  // listes de memoire. Meme facon de faire que le drapeau `nc` des films « vus
  // mais non classes » — un drapeau dans le tableau `films`, rien de plus.
  //
  // LA REFERENCE EST LE TOP PUBLIE, pas la soumission precedente. Quelqu'un
  // qui renvoie deux fois de suite avant validation compare donc toujours a ce
  // que le site montre, et non a son propre brouillon.
  //
  // DEUX SILENCES VOLONTAIRES :
  //   • aucun top publie pour ce cineaste -> aucune ligne en gras. Le gras dit
  //     l'evolution d'un top ; un top entierement neuf n'en a pas, et Actualites
  //     l'annonce deja ;
  //   • liste publiee illisible (panne) -> aucune ligne en gras non plus. Mieux
  //     vaut ne rien signaler que graisser un top entier a tort.
  async function mtMarquerLignesAjoutees(cineaste, films){
    // Les marques de l'envoi precedent ne survivent pas a celui-ci : chaque
    // envoi redit ce que LUI ajoute, et rien d'autre.
    var propre = (films || []).map(function(f){
      var o = Object.assign({}, f);
      delete o.nouv;
      return o;
    });
    var nomCinephile = mtCurrentContributor && mtCurrentContributor.json_name;
    if(!nomCinephile || !cineaste) return propre;
    var avant = SUPABASE_TOPS[nomCinephile] && SUPABASE_TOPS[nomCinephile][cineaste];
    if(avant && !tcFilmsCharges(avant)){
      // Le top existe, sa liste n'est pas encore descendue : on l'attend.
      try { await tcChargerFilmsDuCinephile(nomCinephile); }
      catch(e){ return propre; }
      avant = SUPABASE_TOPS[nomCinephile] && SUPABASE_TOPS[nomCinephile][cineaste];
    }
    if(!tcFilmsCharges(avant)) return propre;
    var vues = {};
    avant.forEach(function(f){ vues[tcFilmCle(f)] = 1; });
    propre.forEach(function(f){ if(!vues[tcFilmCle(f)]) f.nouv = true; });
    return propre;
  }

  // ── SOUMISSION ────────────────────────────────────────────────
  async function mtSubmitTops(){
    if(!mtParsedFilms || !mtCurrentContributor) return;
    var cineaste = document.getElementById('mt-cineaste-input').value.trim();
    var rawText = tcTexteAvecNC(document.getElementById('mt-tops-textarea').value.trim(), mtTexteNC('mt-nc'));
    var btn = document.getElementById('mt-btn-submit');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>'+t('mt_envoi');

    // Les lignes ajoutees par rapport au top publie, marquees avant l'envoi.
    var mtFilmsMarques = await mtMarquerLignesAjoutees(cineaste, mtParsedFilms);

    // DÉDOUBLONNAGE : un seul top par (contributeur, cinéaste). Si une soumission
    // existe déjà pour ce cinéaste (quel que soit son statut), on met à jour cette
    // ligne et on la repasse "pending" au lieu de créer un doublon. Le filtre sur
    // parsed_json->>'cineaste' n'étant pas exploitable via l'API REST, on récupère
    // les soumissions du contributeur et on filtre côté client (normStr).
    // Lecture en échec = non bloquante : on retombe sur un INSERT classique.
    var mtExisting = null;
    try {
      var mtDup = await tcWithRetryTimeout(function(){
        return sbMT.from('submissions').select('id, parsed_json, status')
          .eq('contributor_id', mtCurrentContributor.id)
          .filter('parsed_json->>cineaste', 'eq', cineaste)
      });
      if(mtDup && !mtDup.error && mtDup.data){
        mtExisting = mtDup.data.find(function(row){
          return row.parsed_json && row.parsed_json.cineaste
            && normStr(row.parsed_json.cineaste) === normStr(cineaste);
        }) || null;
      }
    } catch(dupErr){
      console.warn('mtSubmitTops: vérification doublon impossible, on poursuit', dupErr);
    }

    // INSERT non-idempotent : timeout sans relance auto (évite une double soumission).
    // UPDATE idempotent (valeurs fixes) : relance sûre.
    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        if(mtExisting){
          var mergedJson = Object.assign({}, mtExisting.parsed_json, { cineaste: cineaste, films: mtFilmsMarques });
          if(mtExisting.status === 'approved') mergedJson.isModification = true;
          return sbMT.from('submissions')
            .update({ raw_text: rawText, parsed_json: mergedJson, status: 'pending', seen_at: null, submitted_at: new Date().toISOString() })
            .eq('id', mtExisting.id)
            .select('id');
        }
        return sbMT.from('submissions').insert({
          contributor_id: mtCurrentContributor.id,
          raw_text: rawText,
          parsed_json: { cineaste: cineaste, films: mtFilmsMarques },
          status: 'pending'
        }).select('id');
      }, mtExisting ? {} : { retries: 0 });
    } catch(err){
      if(tcIsAuthError(err)) tcNotifyAuthExpired();
      alert(t('mt_err_submit') + friendlyError(err)); btn.disabled = false; btn.textContent = t('mt_soumettre'); return;
    }

    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('mt_err_submit') + friendlyError(res.error)); btn.disabled = false; btn.textContent = t('mt_soumettre'); return; }
    if(!res.data || !res.data.length){ alert(t('mt_err_submit') + tcTexte('droits_insuffisants','Droits insuffisants.')); btn.disabled = false; btn.textContent = t('mt_soumettre'); return; }

    // Message de succès : distinct si l'on a mis à jour un top déjà existant.
    var mtOkH3 = document.querySelector('#mt-success-msg h3');
    var mtOkP = document.querySelector('#mt-success-msg p');
    if(mtExisting){
      if(mtOkH3) mtOkH3.textContent = t('mt_maj_h3');
      if(mtOkP) mtOkP.textContent = t('mt_maj_p');
    } else {
      if(mtOkH3) mtOkH3.textContent = t('mt_success_h3');
      if(mtOkP) mtOkP.textContent = t('mt_success_p');
    }

    document.getElementById('mt-result-wrap').classList.remove('visible');
    document.getElementById('mt-success-msg').classList.add('visible');
    btn.disabled = false; btn.textContent = t('mt_soumettre');
    mtLoadPrevSubmissions();
    mtResetForm();
    mtUpdateStepper(1);
  }

  // ── PORTRAITS DE « MES TOPS » ─────────────────────────────────
  // L'initiale est gravée sous la photo : elle ne se voit que s'il n'y en a pas.
  function mtPhotoHtml(nom){
    var c = DATA && DATA.cineastes ? DATA.cineastes.find(function(x){ return x.nom === nom; }) : null;
    return buildPhotoHtml(c && c.photo_tmdb, 'mt-photo', 185, nom);
  }
  function mtPortraitHtml(nom){
    return '<span class="mt-portrait" data-initiale="' + escapeHtml(nom.charAt(0).toUpperCase()) + '">' + mtPhotoHtml(nom) + '</span>';
  }
  // Le portrait posé sous le champ « Cinéaste », dès que le nom saisi est
  // celui d'une fiche de l'index.
  function mtMajPortraitChoisi(idChamp, idPortrait){
    var cadre = document.getElementById(idPortrait), champ = document.getElementById(idChamp);
    if(!cadre || !champ) return;
    var nom = mtNomCineasteExact(champ.value.trim());
    cadre.hidden = !nom;
    if(!nom){ cadre.innerHTML = ''; cadre.removeAttribute('data-nom'); return; }
    if(cadre.getAttribute('data-nom') === nom) return;
    cadre.setAttribute('data-nom', nom);
    cadre.setAttribute('data-initiale', nom.charAt(0).toUpperCase());
    cadre.innerHTML = mtPhotoHtml(nom);
    wirePortraitFallbacks(cadre);
  }

  // Ouvre ou ferme la zone de modification d'un top. Une seule à la fois ; ce
  // qui a été tapé dans celle qui se ferme y reste.
  function mtOuvrirEdition(item, ouvrir){
    document.querySelectorAll('#mt-prev-list .prev-item').forEach(function(el){
      var ouvert = ouvrir && el === item;
      el.querySelector('.prev-edit-zone').classList.toggle('visible', ouvert);
      el.querySelector('.mt-vignette').setAttribute('aria-expanded', String(ouvert));
    });
  }

  // ── SOUMISSIONS PRÉCÉDENTES ───────────────────────────────────
  // Les tops soumis arrivent par tranches, des plus récents aux plus anciens :
  // chaque ligne porte sa liste de films, on ne lit la suite qu'à la demande.
  var MT_TRANCHE = 50;
  var mtSoumisTotal = 0;      // combien il y en a en tout, d'après la base
  var mtSoumisLecture = 0;    // numéro de la dernière lecture lancée
  function mtLireSoumissions(debut){
    return tcWithRetryTimeout(function(){
      return sbMT.from('submissions').select('id, parsed_json, status, submitted_at', { count: 'exact' })
        .eq('contributor_id', mtCurrentContributor.id)
        .order('submitted_at', { ascending: false }).order('id', { ascending: true })
        .range(debut, debut + MT_TRANCHE - 1);
    });
  }
  function mtMajSuite(){
    var reste = Math.max(0, mtSoumisTotal - mtLastSubmissions.length);
    var btn = document.getElementById('mt-prev-suite');
    btn.hidden = !reste;
    btn.disabled = false;
    btn.textContent = t('mt_prev_suite', reste);
    document.getElementById('mt-prev-section').style.display = mtLastSubmissions.length ? 'block' : 'none';
  }
  async function mtLoadPrevSubmissions(){
    if(!mtCurrentContributor) return;
    var lecture = ++mtSoumisLecture, res;
    try {
      res = await mtLireSoumissions(0);
    } catch(err){
      // Erreur réseau : on NE masque PAS silencieusement la section (on conserve
      // l'affichage précédent). Nouvel essai à la prochaine ouverture de l'onglet.
      console.error('mtLoadPrevSubmissions: échec réseau', err);
      if(lecture === mtSoumisLecture) mtMajSuite();
      return;
    }
    if(lecture !== mtSoumisLecture) return;  // une lecture plus récente est en route
    // Distingue une erreur (on garde l'état actuel) d'un vrai vide (on masque).
    if(res && res.error){ console.error('mtLoadPrevSubmissions:', res.error.message); mtMajSuite(); return; }
    mtLastSubmissions = res.data || [];
    mtSoumisTotal = res.count || mtLastSubmissions.length;
    var list = document.getElementById('mt-prev-list');
    list.innerHTML = '';
    mtLastSubmissions.forEach(function(s){ list.appendChild(mtSoumissionEl(s)); });
    mtMajSuite();
  }
  // La tranche suivante s'ajoute à la fin : ce qui est ouvert ou en cours de
  // saisie au-dessus n'est pas touché.
  async function mtLoadSuite(){
    var btn = document.getElementById('mt-prev-suite');
    if(!mtCurrentContributor || btn.disabled) return;
    btn.disabled = true; btn.textContent = t('prop_loading');
    var lecture = ++mtSoumisLecture, res;
    try { res = await mtLireSoumissions(mtLastSubmissions.length); } catch(err){ res = { error: err }; }
    if(lecture !== mtSoumisLecture) return;
    if(res.error){
      console.error('mtLoadSuite:', res.error);
      btn.disabled = false; btn.textContent = t('mt_prev_suite_echec');
      return;
    }
    // Un top soumis entre-temps décale les tranches : on écarte les doublons.
    var connus = new Set(mtLastSubmissions.map(function(s){ return s.id; }));
    var nouveaux = (res.data || []).filter(function(s){ return !connus.has(s.id); });
    var list = document.getElementById('mt-prev-list'), premier = null;
    nouveaux.forEach(function(s){
      var el = mtSoumissionEl(s);
      list.appendChild(el); premier = premier || el;
    });
    mtLastSubmissions = mtLastSubmissions.concat(nouveaux);
    // Rien de neuf reçu : il n'y a plus de suite, quoi que dise le total.
    mtSoumisTotal = nouveaux.length ? (res.count || mtLastSubmissions.length) : mtLastSubmissions.length;
    mtMajSuite();
    if(premier) premier.querySelector('.mt-vignette').focus({ preventScroll: true });
  }
  document.getElementById('mt-prev-suite').addEventListener('click', mtLoadSuite);
  window.mtSuiteLangue = function(){ if(mtLastSubmissions.length) mtMajSuite(); };

  // Un top soumis : son portrait, et la zone où le modifier.
  function mtSoumissionEl(s){
    var cineaste = s.parsed_json && s.parsed_json.cineaste ? s.parsed_json.cineaste : '—';
    var films = (s.parsed_json && s.parsed_json.films) || [];
    var nbFilms = films.length;
    var date = tcDateCourte(s.submitted_at);  // A-079
    var statusLabel = {pending: t('mt_status_pending'), approved: t('mt_status_approved'), rejected: t('mt_status_rejected')}[s.status] || s.status;

    var item = document.createElement('div'); item.className = 'prev-item'; item.setAttribute('data-sub-id', s.id);

    // Le portrait EST le bouton : il ouvre la zone de modification du top.
    var vignette = document.createElement('button'); vignette.type = 'button'; vignette.className = 'mt-vignette';
    vignette.title = t('mt_modifier');
    vignette.setAttribute('aria-expanded', 'false');
    vignette.innerHTML = mtPortraitHtml(cineaste)
      + '<span class="mt-vignette-nom">' + formatNom(cineaste) + '</span>'
      + '<span class="mt-vignette-meta"><span>' + nbFilms + ' film' + (nbFilms > 1 ? 's' : '') + '</span><span>' + escapeHtml(date) + '</span></span>'
      + '<span class="prev-status ' + escapeHtml(s.status) + '">' + escapeHtml(statusLabel) + '</span>';
    wirePortraitFallbacks(vignette);

    var editZone = document.createElement('div'); editZone.className = 'prev-edit-zone';
    editZone.id = 'mt-edit-' + s.id; vignette.setAttribute('aria-controls', editZone.id);
    var titre = document.createElement('div'); titre.className = 'prev-edit-titre'; titre.innerHTML = formatNom(cineaste);
    // Le texte comporte la ligne-repère « vus mais non classés » quand le top a
    // une partie non classée : la relecture la reconnaît, rien n'est perdu.
    var filmsText = tcFilmsVersTexte(films);
    var ta = document.createElement('textarea'); ta.value = filmsText; ta.setAttribute('aria-label', t('mt_top_label'));
    var editActions = document.createElement('div'); editActions.className = 'prev-edit-actions';
    var saveBtn = document.createElement('button'); saveBtn.className = 'btn-primary'; saveBtn.textContent = t('mt_sauvegarder');
    var cancelBtn = document.createElement('button'); cancelBtn.className = 'btn-secondary'; cancelBtn.textContent = t('mt_annuler');
    var delBtn = document.createElement('button'); delBtn.className = 'prev-btn delete'; delBtn.textContent = t('mt_supprimer');
    var note = document.createElement('div'); note.className = 'prev-edit-note'; note.textContent = t('mt_edit_note');
    editActions.appendChild(saveBtn); editActions.appendChild(cancelBtn); editActions.appendChild(delBtn);
    editZone.appendChild(titre); editZone.appendChild(ta); editZone.appendChild(note); editZone.appendChild(editActions);
    item.appendChild(vignette); item.appendChild(editZone);

    vignette.addEventListener('click', function(){ mtOuvrirEdition(item, vignette.getAttribute('aria-expanded') !== 'true'); });
    cancelBtn.addEventListener('click', function(){ ta.value = filmsText; mtOuvrirEdition(item, false); vignette.focus({ preventScroll: true }); });
    saveBtn.addEventListener('click', async function(){
      saveBtn.disabled = true; saveBtn.textContent = t('mt_enregistrement');
      var newFilms = await mtMarquerLignesAjoutees(cineaste, tcRelireTexteEdite(ta.value));
      var newParsedJson = Object.assign({}, s.parsed_json, { films: newFilms });
      if(s.status === 'approved') newParsedJson.isModification = true;
      var soumisLe = new Date().toISOString();
      var r;
      try {
        // UPDATE idempotent : timeout + relance sûrs.
        r = await tcWithRetryTimeout(function(){ return sbMT.from('submissions').update({ parsed_json: newParsedJson, status: 'pending', seen_at: null, submitted_at: soumisLe }).eq('id', s.id).select('id'); });
      } catch(err){ alert(t('mt_err_submit') + friendlyError(err)); saveBtn.disabled = false; saveBtn.textContent = t('mt_sauvegarder'); return; }
      if(r.error){ alert(t('mt_err_submit') + friendlyError(r.error)); saveBtn.disabled = false; saveBtn.textContent = t('mt_sauvegarder'); return; }
      if(!r.data || !r.data.length){ alert(t('mt_err_submit') + tcTexte('droits_insuffisants','Droits insuffisants.')); saveBtn.disabled = false; saveBtn.textContent = t('mt_sauvegarder'); return; }
      // Le top repasse en tête, en attente : on le dit sans tout relire.
      mtSoumisLecture++;
      var aJour = Object.assign({}, s, { parsed_json: newParsedJson, status: 'pending', submitted_at: soumisLe });
      mtLastSubmissions = [aJour].concat(mtLastSubmissions.filter(function(x){ return x.id !== s.id; }));
      item.remove();
      var el = mtSoumissionEl(aJour);
      document.getElementById('mt-prev-list').prepend(el);
      mtMajSuite();
      el.querySelector('.mt-vignette').focus();
    });
    delBtn.addEventListener('click', async function(){
      // « approved » = le top est publie dans la table `tops`, que cette
      // suppression ne touche pas. Le message d'avertissement doit donc
      // etre different : voir mt_confirm_del_publie dans i18n.js.
      if(!confirm(t(s.status === 'approved' ? 'mt_confirm_del_publie' : 'mt_confirm_del', cineaste))) return;
      delBtn.disabled = true;
      var r;
      try {
        // DELETE idempotent (par id) : timeout + relance sûrs.
        r = await tcWithRetryTimeout(function(){ return sbMT.from('submissions').delete().eq('id', s.id).select('id'); });
      } catch(err){ alert('Erreur : ' + friendlyError(err)); delBtn.disabled = false; return; }
      if(r.error){ alert('Erreur : ' + friendlyError(r.error)); delBtn.disabled = false; return; }
      if(!r.data || !r.data.length){ alert('Erreur : droits insuffisants.'); delBtn.disabled = false; return; }
      mtSoumisLecture++;
      mtLastSubmissions = mtLastSubmissions.filter(function(x){ return x.id !== s.id; });
      mtSoumisTotal--;
      item.remove();
      mtMajSuite();
    });
    return item;
  }

  // ── RESET ─────────────────────────────────────────────────────
  function mtResetForm(){
    document.getElementById('mt-cineaste-input').value = '';
    document.getElementById('mt-tops-textarea').value = '';
    mtViderZoneNC('mt-nc');
    document.getElementById('mt-result-wrap').classList.remove('visible');
    document.getElementById('mt-cineaste-dropdown').classList.remove('visible');
    var dupMsg = document.getElementById('mt-duplicate-msg');
    if(dupMsg) dupMsg.style.display = 'none';
    mtSelectedCineaste = null;
    mtParsedFilms = null;
    mtEditBypassCineaste = null;
    mtUpdateStepper(1);
  }

  // ── Pré-remplissage depuis une fiche cinéaste ──────────────────
  window.mtSetCineaste = function(cineaste){
    mtResetForm();
    mtSelectedCineaste = cineaste;
    var inp = document.getElementById('mt-cineaste-input');
    if(inp) inp.value = cineaste;
    mtUpdateStepper(2);
    mtPrefillTopExistant(cineaste);
  };

  window.mtGoEditTop = function(cineaste){
    mtResetForm();
    var existing = mtLastSubmissions.find(function(s){
      return s.parsed_json && s.parsed_json.cineaste && normStr(s.parsed_json.cineaste) === normStr(cineaste);
    });
    if(existing){
      var item = document.querySelector('.prev-item[data-sub-id="' + existing.id + '"]');
      if(item){
        mtOuvrirEdition(item, true);
        item.querySelector('.prev-edit-zone').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    // Top issu de l'ancienne table "tops" : reconstruire le texte brut pour permettre une nouvelle soumission
    mtEditBypassCineaste = cineaste;
    mtSelectedCineaste = cineaste;
    var inp = document.getElementById('mt-cineaste-input');
    if(inp) inp.value = cineaste;
    var ta = document.getElementById('mt-tops-textarea');
    var nomCinephile = mtCurrentContributor && mtCurrentContributor.json_name;

    function poserLeTexte(){
      var films = (nomCinephile && SUPABASE_TOPS[nomCinephile] && SUPABASE_TOPS[nomCinephile][cineaste]) || [];
      if(!tcFilmsCharges(films)) films = [];
      // Le top revient dans les deux zones, la partie non classée dans la
      // sienne : on retrouve le formulaire tel qu'il avait été rempli.
      mtPoserFilmsDansFormulaire(films, 'mt-tops-textarea', 'mt-nc');
      mtUpdateStepper(2);
    }

    // Ici, pas question d'afficher un formulaire vide : on presenterait a la
    // personne un top efface, qu'un envoi suffirait a valider. Si la liste
    // n'est pas encore chargee, on l'attend.
    var dejaLa = tcFilmsCharges(nomCinephile && SUPABASE_TOPS[nomCinephile] && SUPABASE_TOPS[nomCinephile][cineaste]);
    if(dejaLa){
      poserLeTexte();
    } else {
      if(ta){ ta.value = ''; ta.disabled = true; }
      tcChargerFilmsDuCinephile(nomCinephile).then(function(){
        if(ta) ta.disabled = false;
        poserLeTexte();
      }).catch(function(){
        if(ta) ta.disabled = false;
        alert(tcTexte('mt_films_indispo',
          'La liste de ce top n\u2019a pas pu \u00eatre charg\u00e9e. Rechargez la page avant de le modifier, '
          + 'pour ne pas risquer de l\u2019\u00e9craser par une liste vide.'));
        mtUpdateStepper(2);
      });
    }
  };

  document.getElementById('mt-btn-parse').addEventListener('click', mtParseTops);
  document.getElementById('mt-btn-reset').addEventListener('click', function(){ mtResetForm(); document.getElementById('mt-success-msg').classList.remove('visible'); });
  document.getElementById('mt-btn-submit').addEventListener('click', mtSubmitTops);

  // ── TABS MES TOPS ─────────────────────────────────────────────
  var mtActiveTab = 'tops';
  document.querySelectorAll('.mt-tab-btn[data-mt-tab]').forEach(function(btn){
    btn.addEventListener('click', function(){
      mtActiveTab = btn.getAttribute('data-mt-tab');
      document.querySelectorAll('.mt-tab-btn[data-mt-tab]').forEach(function(b){ b.classList.remove('active'); });
      document.querySelectorAll('.mt-tab-panel').forEach(function(p){ p.classList.remove('active'); });
      btn.classList.add('active');
      document.getElementById('mt-panel-' + mtActiveTab).classList.add('active');
      // Les trois menus « pays » et le menu « courant » rangent les entrées les
      // plus utilisées en tête, d'après l'index : on les refait à l'ouverture
      // de l'onglet, quand l'index est arrivé (voir mtRemplirPaysSelects).
      if(mtActiveTab === 'propositions'){ mtRemplirPaysSelects(); mtLoadProposals(); }
      if(mtActiveTab === 'thematique'){ mtInitThematiqueAutocomplete(); mtLoadMyThematicTops(); }
      if(mtActiveTab === 'courant'){ mtInitCourantTab(); mtLoadMyCourantProposals(); }
    });
  });

  // ── PROPOSITIONS ──────────────────────────────────────────────
  async function mtLoadProposals(){
    var listEl = document.getElementById('prop-list');
    listEl.innerHTML = '<div class="prop-empty">' + t('prop_loading') + '</div>';

    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        return sbMT.from('cineaste_proposals')
          .select('*')
          .eq('status', 'pending')
          .order('submitted_at', { ascending: false });
      });
    } catch(err){ listEl.innerHTML = '<div class="prop-empty">' + t('prop_err_loading') + '</div>'; return; }

    if(res.error){ listEl.innerHTML = '<div class="prop-empty">' + t('prop_err_loading') + '</div>'; return; }
    if(!res.data || !res.data.length){ listEl.innerHTML = '<div class="prop-empty">' + t('prop_empty') + '</div>'; return; }

    listEl.innerHTML = '';
    res.data.forEach(function(p){
      var nomComplet = (p.prenom ? p.prenom + ' ' : '') + p.nom;
      var annees = [];
      if(p.duo){
        // Un duo porte deux jeux de dates : on les lit membre par membre,
        // séparés par une barre oblique, comme sur la fiche publique.
        var m1 = propAnnees(p.annee_naissance, p.annee_deces);
        var m2 = propAnnees(p.annee_naissance2, p.annee_deces2);
        if(m1 || m2) annees.push((m1 || '?') + ' / ' + (m2 || '?'));
      } else {
        if(p.annee_naissance) annees.push(t('prop_ne_en', p.annee_naissance));
        if(p.annee_deces) annees.push(t('prop_decede_en', p.annee_deces));
      }
      // Les pays de carrière — jusqu'à trois —, dans l'ordre chronologique.
      if(typeof tcCountryLabel === 'function'){
        [p.pays, p.pays2, p.pays3].forEach(function(_code){
          if(!_code) return;
          var _pl = tcCountryLabel(_code);
          if(_pl) annees.push(_pl);
        });
      }

      var card = document.createElement('div');
      card.className = 'prop-card';

      var headerEl = document.createElement('div'); headerEl.className = 'prop-card-header';

      var photoImg = tcProposalPhotoImg(p.nom, p.prenom, p.photo_tmdb, 'prop-photo');
      if(photoImg) headerEl.appendChild(photoImg);

      var infoEl = document.createElement('div'); infoEl.className = 'prop-card-info';

      var nameEl = document.createElement('div'); nameEl.className = 'prop-card-name'; nameEl.textContent = nomComplet;
      if(p.duo){
        var duoBadge = document.createElement('span');
        duoBadge.className = 'prop-duo-badge';
        duoBadge.textContent = t('prop_duo_badge');
        nameEl.appendChild(document.createTextNode(' '));
        nameEl.appendChild(duoBadge);
      }
      infoEl.appendChild(nameEl);

      if(typeof tcFlagHtml === 'function'){
        var flagHtml = [p.pays, p.pays2, p.pays3].map(function(_code){
          return _code ? tcFlagHtml(_code, 'prop-flag', t('flag_pays_carriere')) : '';
        }).join('');
        if(flagHtml){
          var flagWrap = document.createElement('div'); flagWrap.className = 'prop-flag-wrap'; flagWrap.innerHTML = flagHtml;
          infoEl.appendChild(flagWrap);
        }
      }

      var metaEl = document.createElement('div'); metaEl.className = 'prop-card-meta'; metaEl.textContent = annees.length ? annees.join(', ') : t('prop_annees_non_renseignees');
      infoEl.appendChild(metaEl);


      var byEl = document.createElement('span'); byEl.className = 'prop-by';
      byEl.textContent = t('prop_by', p.contributor_name || '?');

      infoEl.appendChild(byEl);
      headerEl.appendChild(infoEl);
      card.appendChild(headerEl);
      listEl.appendChild(card);
    });
  }

  // ── LES PLUS UTILISÉS, EN TÊTE DE LISTE ──────────────────────────────
  // Deux cent soixante-dix pays — et, plus bas, cent cinquante courants —
  // dans un menu déroulant, c'est un annuaire : le cinéphile y cherche
  // presque toujours l'un des quinze mêmes. Un groupe « Les plus utilisés »
  // s'ouvre donc au-dessus des groupes alphabétiques, qui restent intacts :
  // ceux qui cherchent le Honduras le trouvent toujours à sa place.
  //
  // LE CLASSEMENT SE LIT SUR L'INDEX LUI-MÊME, à chaque ouverture : rien
  // n'est codé en dur, rien n'est demandé au réseau de plus, et le haut de
  // la liste suit l'index quand il grandit.
  var MT_FREQUENTS_MAX = 12;

  // Combien de fiches portent chaque code pays. Les TROIS colonnes comptent :
  // un deuxième ou un troisième pays de carrière est un pays de carrière.
  function mtComptePays(){
    var n = {};
    ((DATA && DATA.cineastes) || []).forEach(function(c){
      [c.pays, c.pays2, c.pays3].forEach(function(code){
        if(code) n[code] = (n[code] || 0) + 1;
      });
    });
    return n;
  }

  // Les clefs les plus fréquentes, du plus utilisé au moins utilisé, à égalité
  // dans l'ordre alphabétique de leur libellé — sans quoi deux pays à égalité
  // changeraient de place d'une ouverture à l'autre.
  function mtPlusUtilises(compte, libelles, max){
    return Object.keys(compte)
      .filter(function(k){ return !!libelles[k]; })
      .sort(function(a, b){
        if(compte[b] !== compte[a]) return compte[b] - compte[a];
        return libelles[a].localeCompare(libelles[b], 'fr');
      })
      .slice(0, max);
  }

  // Le contenu des deux menus « pays de carrière » : mêmes pays que l'onglet
  // Drapeaux de l'admin, précédés des plus utilisés.
  function mtPaysOptionsHtml(){
    var groups = tcCountrySelectOptions();
    var libelles = {};
    groups.iso.concat(groups.historic).forEach(function(o){ libelles[o.code] = o.label; });
    var opt = function(code, label){
      return '<option value="' + escapeHtml(code) + '">' + escapeHtml(label) + '</option>';
    };
    var frequents = mtPlusUtilises(mtComptePays(), libelles, MT_FREQUENTS_MAX);
    var html = '<option value="">' + t('prop_pays_default') + '</option>';
    // Le dernier pays choisi dans ce navigateur, tout en haut. Un code que
    // flagsdata.js ne connaît plus — ou que l'on n'a jamais connu — n'ouvre
    // pas de groupe vide : il est simplement ignoré.
    var dernier = tcDernierChoix('pays');
    if(dernier && libelles[dernier]){
      html += '<optgroup label="' + escapeHtml(t('mt_dernier_selectionne')) + '">'
        + opt(dernier, libelles[dernier])
        + '</optgroup>';
    }
    if(frequents.length){
      html += '<optgroup label="' + escapeHtml(t('prop_pays_frequents')) + '">'
        + frequents.map(function(code){ return opt(code, libelles[code]); }).join('')
        + '</optgroup>';
    }
    html += '<optgroup label="' + escapeHtml(t('adm_flags_countries')) + '">'
      + groups.iso.map(function(o){ return opt(o.code, o.label); }).join('')
      + '</optgroup><optgroup label="' + escapeHtml(t('adm_flags_historic')) + '">'
      + groups.historic.map(function(o){ return opt(o.code, o.label); }).join('')
      + '</optgroup>';
    return html;
  }

  // Remplissage des deux menus déroulants « Pays de carrière ».
  //
  // APPELÉ DEUX FOIS, ET C'EST VOULU : une fois au chargement, pour qu'aucun
  // champ ne soit jamais vide, puis à chaque ouverture de l'onglet, quand
  // l'index est arrivé et que les compteurs veulent dire quelque chose. La
  // valeur déjà choisie est reposée après coup — plutôt que par un attribut
  // « selected », qui figurerait deux fois pour un pays présent dans le
  // groupe des plus utilisés comme dans son groupe alphabétique.
  function mtRemplirPaysSelects(){
    if(typeof tcCountrySelectOptions !== 'function') return;
    var html = null;
    ['prop-pays', 'prop-pays2', 'prop-pays3'].forEach(function(id){
      var sel = document.getElementById(id);
      if(!sel) return;
      if(html === null) html = mtPaysOptionsHtml();
      var avant = sel.value;
      sel.innerHTML = html;
      if(avant) sel.value = avant;
      // Le choix est retenu pour la prochaine ouverture. L'écouteur se pose
      // une fois par élément, et non à chaque remplissage : ce sont les
      // <option> qui sont remplacées ici, pas le <select> lui-même.
      tcSuivreChoix(sel, 'pays');
    });
  }
  mtRemplirPaysSelects();

  // Case « Aucune photo disponible » : désactive/vide le ou les champs photo
  // TMDB et rend leur renseignement facultatif (la cellule reste NULL en
  // base). Elle vaut pour les deux membres d'un duo : une photo de l'un sans
  // l'autre se renseigne en laissant la case décochée et un champ vide.
  (function initPropNoPhotoCheckbox(){
    var chk = document.getElementById('prop-no-photo');
    var photoInput = document.getElementById('prop-photo-tmdb');
    if(!chk || !photoInput) return;
    chk.addEventListener('change', function(){
      [photoInput, document.getElementById('prop-photo-tmdb2')].forEach(function(el){
        if(!el) return;
        el.disabled = chk.checked;
        if(chk.checked) el.value = '';
      });
    });
  })();

  // Case « C'est un duo » : déplie le volet du second cinéaste, et fait
  // apparaître l'intertitre « Premier cinéaste » au-dessus du premier volet —
  // il n'a aucun sens tant qu'il n'y en a qu'un.
  (function initPropDuoCheckbox(){
    var chk = document.getElementById('prop-duo');
    var bloc = document.getElementById('prop-duo-bloc');
    var titre1 = document.getElementById('prop-membre1-titre');
    if(!chk || !bloc) return;
    chk.addEventListener('change', function(){
      bloc.style.display = chk.checked ? 'block' : 'none';
      if(titre1) titre1.style.display = chk.checked ? 'block' : 'none';
    });
  })();

  // ── LE NOM S'ÉCRIT EN CAPITALES, SAUF QUAND ON LE DIT ────────────────────
  // L'index écrit les noms de famille en capitales : il fallait donc les
  // taper ainsi, verrou des majuscules compris, et une saisie en bas de casse
  // arrivait telle quelle en modération.
  //
  // Les capitales sont donc posées À LA FRAPPE, sur les deux champs « Nom »
  // (le cinéaste, et le second membre d'un duo). Mais elles ne peuvent pas
  // être forcées sans retour possible : trente-sept fiches de l'index portent
  // une minuscule dans leur nom de famille — McCAREY, DeMILLE, LaBRUCE,
  // MacDOUGALL, St. CLAIR, DAVIES Jr. —, et un « McPERSHON » est impossible à
  // taper dans un champ qui remonte tout en capitales.
  //
  // D'où une case à cocher — mais dans ce sens-ci, et pas l'autre : LES
  // CAPITALES SONT LA RÈGLE DU CHAMP, et la case signale l'exception. Elle est
  // donc DÉCOCHÉE PAR DÉFAUT, et on la coche pour ces noms-là ; la casse
  // saisie est alors respectée au caractère près. La décocher de nouveau remet
  // le champ en capitales, pour qui l'a cochée par erreur.
  //
  // Une case cochée par défaut aurait dit le contraire de la règle : elle
  // aurait présenté les capitales comme un réglage qu'on active, alors qu'elles
  // valent pour la quasi-totalité des fiches de l'index, et que l'exception en
  // concerne trente-sept.
  //
  // AUCUNE DEVINETTE SUR LES PRÉFIXES, et c'est voulu : un automatisme qui
  // reconnaîtrait « Mc » ou « De » se tromperait sur DECAE, MCBRIDE ou DEMY,
  // tous en capitales dans l'index.
  (function initPropNomCapitales(){
    var caseMinuscule = document.getElementById('prop-nom-minuscule');
    var champs = ['prop-nom', 'prop-nom2'].map(function(id){ return document.getElementById(id); })
      .filter(function(el){ return !!el; });
    if(!champs.length) return;

    // La position du curseur est relue puis reposée : sans cela, une
    // correction au milieu du nom renverrait le curseur à la fin à chaque
    // caractère. La longueur ne change pas — une capitale occupe une place
    // comme une minuscule —, la position reste donc valable telle quelle.
    function enCapitales(el){
      if(caseMinuscule && caseMinuscule.checked) return;
      var haut = el.value.toUpperCase();
      if(haut === el.value) return;
      var debut = null, fin = null;
      try { debut = el.selectionStart; fin = el.selectionEnd; } catch(e){ /* champ sans sélection */ }
      el.value = haut;
      if(debut !== null){ try { el.setSelectionRange(debut, fin); } catch(e){ /* idem */ } }
    }

    champs.forEach(function(el){
      el.addEventListener('input', function(){ enCapitales(el); });
    });
    if(caseMinuscule){
      caseMinuscule.addEventListener('change', function(){
        // Décocher = revenir à la règle : ce qui a été saisi en bas de casse
        // remonte en capitales sur-le-champ, sans qu'il faille retaper le nom.
        if(!caseMinuscule.checked) champs.forEach(enCapitales);
      });
    }
  })();

  // Les dates d'un membre : « 1944–2024 », « 1944 », « ?–1983 », ou '' si
  // rien n'est renseigné. Sert à lire un duo membre par membre.
  function propAnnees(naissance, deces){
    if(!naissance && !deces) return '';
    if(naissance && deces) return naissance + '\u2013' + deces;
    return deces ? ('?\u2013' + deces) : String(naissance);
  }

  document.getElementById('prop-btn-submit').addEventListener('click', async function(){
    if(!mtCurrentContributor){ alert(t('prop_alert_login_submit')); return; }
    var estDuo = document.getElementById('prop-duo').checked;
    var prenomSaisi = document.getElementById('prop-prenom').value.trim();
    // PLUS DE .toUpperCase() ICI, ni de text-transform sur le champ : l'index
    // écrit McCAREY, DeMILLE, LaBRUCE, MacDOUGALL, St. CLAIR, DAVIES Jr. —
    // trente-sept fiches portent une minuscule dans leur nom de famille, et
    // les capitales forcées les rendaient impossibles à proposer. Les
    // capitales sont posées À LA FRAPPE, sauf si la case « Ce nom contient
    // une minuscule » est cochée (cf. initPropNomCapitales) : le nom arrive
    // donc ici tel qu'il s'affiche, et il part tel quel.
    var nomSaisi = document.getElementById('prop-nom').value.trim();
    var paysVal = document.getElementById('prop-pays').value || null;
    var _pays2El = document.getElementById('prop-pays2');
    var pays2Val = (_pays2El && _pays2El.value) || null;
    var _pays3El = document.getElementById('prop-pays3');
    var pays3Val = (_pays3El && _pays3El.value) || null;
    var naissanceVal = document.getElementById('prop-naissance').value;
    var decesVal = document.getElementById('prop-deces').value;
    var naissance = naissanceVal ? parseInt(naissanceVal) : null;
    var deces = decesVal ? parseInt(decesVal) : null;
    var noPhoto = document.getElementById('prop-no-photo').checked;
    var photoTmdb = noPhoto ? null : (document.getElementById('prop-photo-tmdb').value.trim() || null);

    if(!nomSaisi){ alert(t('prop_alert_nom_required')); return; }
    if(!noPhoto && (!photoTmdb || !/^\/[A-Za-z0-9]+\.jpg$/.test(photoTmdb))){ alert(t('prop_alert_photo_format')); return; }
    // Les deuxième et troisième pays sont facultatifs, mais ils n'ont de sens
    // qu'à la suite du précédent et différents de lui : deux fois le même code
    // afficherait deux fois le même drapeau sur la fiche.
    //
    // PAS DE TROU DANS LA SUITE, puisque l'ordre est chronologique : un
    // troisième pays sans deuxième ne voudrait rien dire — il DEVIENDRAIT le
    // deuxième. Le contrôle le dit, plutôt que de décaler les champs en
    // silence et de changer ce que la personne a saisi.
    if(pays2Val && !paysVal){ alert(t('prop_alert_pays2_sans_pays')); return; }
    if(pays2Val && pays2Val === paysVal){ alert(t('prop_alert_pays2_identique')); return; }
    if(pays3Val && !pays2Val){ alert(t('prop_alert_pays3_sans_pays2')); return; }
    if(pays3Val && (pays3Val === paysVal || pays3Val === pays2Val)){ alert(t('prop_alert_pays3_identique')); return; }

    // Second membre d'un duo. Son nom est le seul champ exigé : la photo d'un
    // duo n'existe souvent que pour l'un des deux, et les années suivent la
    // même règle que celles du premier membre.
    var nom, prenom;
    var naissance2 = null, deces2 = null, photoTmdb2 = null;
    if(estDuo){
      var nom2 = document.getElementById('prop-nom2').value.trim();
      var prenom2 = document.getElementById('prop-prenom2').value.trim();
      if(!nom2){ alert(t('prop_alert_duo_nom2')); return; }
      var naissance2Val = document.getElementById('prop-naissance2').value;
      var deces2Val = document.getElementById('prop-deces2').value;
      naissance2 = naissance2Val ? parseInt(naissance2Val) : null;
      deces2 = deces2Val ? parseInt(deces2Val) : null;
      photoTmdb2 = noPhoto ? null : (document.getElementById('prop-photo-tmdb2').value.trim() || null);
      if(photoTmdb2 && !/^\/[A-Za-z0-9]+\.jpg$/.test(photoTmdb2)){ alert(t('prop_alert_photo_format')); return; }
      // tcComposerDuo (utils.js) écrit le nom dans l'une des deux formes que
      // tcDuoMembres sait relire : le cinéphile n'a pas à les connaître.
      var compose = tcComposerDuo(nomSaisi, prenomSaisi, nom2, prenom2);
      nom = compose.nom; prenom = compose.prenom;
    } else {
      nom = nomSaisi; prenom = prenomSaisi;
    }

    // Nom au format "NOM, Prénom" utilisé dans la table cineastes (cf. cineasteNomFromProposal
    // dans admin.js). Comparer aussi au format "Prénom NOM" par sécurité (duos, saisies atypiques).
    var nomComplet = (prenom ? prenom + ' ' : '') + nom;
    var nomIndex = nom + (prenom ? ', ' + prenom : '');
    var dejaListe = DATA && DATA.cineastes ? DATA.cineastes.some(function(c){
      return normStr(c.nom) === normStr(nomIndex) || normStr(c.nom) === normStr(nomComplet);
    }) : false;
    if(dejaListe){ alert(t('prop_alert_already_listed')); return; }

    // Risque de doublon : un cinéaste du même nom de famille existe déjà dans l'index
    // (prénom différent, absent, ou variante d'écriture non détectée ci-dessus). On ne
    // bloque pas — ça peut être un homonyme distinct — mais on prévient et on laisse le
    // cinéphile confirmer son envoi en connaissance de cause.
    var normNom = normStr(nom);
    var similaires = DATA && DATA.cineastes ? DATA.cineastes.filter(function(c){
      var famille = (c.nom || '').split(',')[0].trim();
      return normStr(famille) === normNom;
    }).map(function(c){ return c.nom; }) : [];
    if(similaires.length && !confirm(t('prop_confirm_similar', similaires.join(', ')))){
      return;
    }

    var btn = this;
    btn.disabled = true; btn.textContent = t('prop_envoi');

    // DOUBLON = MÊME NOM **ET** MÊME PRÉNOM. Le nom de famille seul ne suffit
    // pas : deux homonymes de prénoms différents sont deux cinéastes, et une
    // proposition pour SMITH, Alice en attente interdisait jusqu'ici d'en
    // envoyer une pour SMITH, John. Le `ilike` sur le nom reste un simple
    // filtre de lecture (il ramène les homonymes) ; c'est la comparaison
    // ci-dessous, sur le couple complet, qui décide.
    var dupRes;
    try {
      dupRes = await tcWithRetryTimeout(function(){ return sbMT.from('cineaste_proposals').select('id, nom, prenom').eq('status', 'pending').ilike('nom', nom); });
    } catch(err){ btn.disabled = false; btn.textContent = t('prop_btn_submit'); alert(t('prop_err_err') + friendlyError(err)); return; }
    if(!dupRes.error && dupRes.data && dupRes.data.some(function(p){
      return normStr(p.nom || '') === normStr(nom)
          && normStr((p.prenom || '').trim()) === normStr((prenom || '').trim());
    })){
      btn.disabled = false; btn.textContent = t('prop_btn_submit');
      alert(t('prop_alert_already_pending'));
      return;
    }

    // INSERT non-idempotent : timeout sans relance auto (évite une double suggestion).
    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        return sbMT.from('cineaste_proposals').insert({
          contributor_id: mtCurrentContributor.id,
          contributor_name: mtCurrentContributor.display_name || mtCurrentContributor.json_name,
          nom: nom,
          prenom: prenom,
          pays: paysVal,
          pays2: pays2Val,
          pays3: pays3Val,
          annee_naissance: naissance,
          annee_deces: deces,
          photo_tmdb: photoTmdb,
          // Colonnes du second membre d'un duo (cf. le fichier SQL de mise à
          // jour). Elles restent à leur valeur par défaut pour un solo.
          duo: estDuo,
          annee_naissance2: naissance2,
          annee_deces2: deces2,
          photo_tmdb2: photoTmdb2,
          status: 'pending'
        }).select('id');
      }, { retries: 0 });
    } catch(err){ if(tcIsAuthError(err)) tcNotifyAuthExpired(); btn.disabled = false; btn.textContent = t('prop_btn_submit'); alert(t('prop_err_err') + friendlyError(err)); return; }

    btn.disabled = false; btn.textContent = t('prop_btn_submit');

    if(res.error){
      if(tcIsAuthError(res.error)) tcNotifyAuthExpired();
      // Filet pour une mise en ligne faite AVANT le passage du fichier
      // A-FAIRE-DANS-SUPABASE-10.sql : les quatre colonnes du duo manquent
      // encore. Plutôt qu'une erreur Postgres brute (« column
      // annee_naissance2 does not exist »), on dit ce qui se passe.
      if(estDuo && /annee_naissance2|annee_deces2|photo_tmdb2|\bduo\b/.test(String(res.error.message || ''))){
        alert(t('prop_err_duo_indispo'));
        return;
      }
      // Même filet pour le second pays de carrière : si la mise en ligne a
      // précédé l'exécution de A-FAIRE-DANS-SUPABASE-11.sql, la colonne
      // « pays2 » manque encore à la table des propositions. On le dit, plutôt
      // que de laisser remonter « column pays2 does not exist ».
      if(pays2Val && /\bpays2\b/.test(String(res.error.message || ''))){
        alert(t('prop_err_pays2_indispo'));
        return;
      }
      // Et le même, à nouveau, pour le troisième : il vient du fichier
      // A-FAIRE-DANS-SUPABASE-17. Le message est le même — la colonne manque,
      // le réglage attend le script —, seul le champ change.
      if(pays3Val && /\bpays3\b/.test(String(res.error.message || ''))){
        alert(t('prop_err_pays2_indispo'));
        return;
      }
      alert(t('prop_err_err') + friendlyError(res.error));
      return;
    }
    if(!res.data || !res.data.length){ alert(t('prop_err_err') + tcTexte('droits_insuffisants','Droits insuffisants.')); return; }

    ['prop-prenom', 'prop-nom', 'prop-pays', 'prop-pays2', 'prop-pays3', 'prop-naissance', 'prop-deces', 'prop-photo-tmdb',
     'prop-prenom2', 'prop-nom2', 'prop-naissance2', 'prop-deces2', 'prop-photo-tmdb2'
    ].forEach(function(id){
      var el = document.getElementById(id);
      if(el){ el.value = ''; el.disabled = false; }
    });
    document.getElementById('prop-no-photo').checked = false;
    // Les capitales automatiques reviennent à leur état par défaut : la case
    // cochée pour un « McPERSHON » ne vaut que pour la proposition en cours.
    var _propCaps = document.getElementById('prop-nom-minuscule');
    if(_propCaps) _propCaps.checked = false;
    // Le volet du duo se referme avec le formulaire.
    document.getElementById('prop-duo').checked = false;
    document.getElementById('prop-duo-bloc').style.display = 'none';
    var _propTitre1 = document.getElementById('prop-membre1-titre');
    if(_propTitre1) _propTitre1.style.display = 'none';
    var successEl = document.getElementById('prop-success');
    successEl.style.display = 'block';
    setTimeout(function(){ successEl.style.display = 'none'; }, 3000);
    mtLoadProposals();
  });

  // ── TOPS THÉMATIQUES (soumission cinéphile) ──────────────────
  var _thAutoInitDone = false;
  var _thParsedFilms = null;

  function mtInitThematiqueAutocomplete(){
    if(_thAutoInitDone) return;
    _thAutoInitDone = true;
    tcWithRetryTimeout(function(){
      return sbMT.from('thematic_tops').select('theme_nom').eq('status', 'approved');
    }).then(function(res){
      if(!res || res.error) return;
      var existingThemes = [];
      (res.data || []).forEach(function(r){
        if(r.theme_nom && existingThemes.indexOf(r.theme_nom) === -1) existingThemes.push(r.theme_nom);
      });
      existingThemes.sort(function(a,b){ return a.localeCompare(b,'fr'); });
      createAutocomplete({
        inputId: 'mt-theme-input',
        dropdownId: 'mt-theme-dropdown',
        getItems: function(){ return existingThemes; },
        onSelect: function(){}
      });
    }).catch(function(){});
  }

  function mtParseTopsThematique(){
    var themeNom = document.getElementById('mt-theme-input').value.trim();
    var texte = tcTexteAvecNC(document.getElementById('mt-theme-textarea').value.trim(), mtTexteNC('mt-theme-nc'));
    var resultWrap = document.getElementById('mt-theme-result-wrap');
    var filmsList = document.getElementById('mt-theme-films-list');
    var titleEl = document.getElementById('mt-theme-result-title');
    var warningEl = document.getElementById('mt-theme-parse-warning');

    if(!themeNom){ alert(t('thematique_alert_no_theme')); return; }
    if(!texte){ alert(t('mt_no_texte_alert')); return; }

    var films = parseTopsBrut(texte);
    if(!films.length){ alert(t('mt_no_films_alert')); return; }

    if(titleEl) titleEl.textContent = themeNom;
    filmsList.innerHTML = '';
    films.forEach(function(f, iF){
      tcPoserIntertitreNC(filmsList, films, iF);
      var li = document.createElement('li');
      if(f && f.nc) li.className = 'tc-nc';
      li.textContent = f.titre + (f.annee ? ' (' + f.annee + ')' : '');
      filmsList.appendChild(li);
    });

    var messagesTh = [];
    var ignoreesTh = tcMessageLignesIgnorees(films);
    if(ignoreesTh) messagesTh.push(ignoreesTh);
    var sansAnnee = films.filter(function(f){ return !f.annee; }).length;
    if(sansAnnee > 0) messagesTh.push(t('mt_sans_annee', sansAnnee));
    if(warningEl){
      if(messagesTh.length){ warningEl.textContent = messagesTh.join(' \u2014 '); warningEl.style.display = 'block'; }
      else { warningEl.style.display = 'none'; }
    }

    if(resultWrap) resultWrap.classList.add('visible');
    _thParsedFilms = films;
  }

  async function mtSubmitThematique(){
    if(!mtCurrentContributor){ alert(t('mt_alert_login')); return; }
    var themeNom = document.getElementById('mt-theme-input').value.trim();
    if(!themeNom){ alert(t('thematique_alert_no_theme')); return; }
    if(!_thParsedFilms || !_thParsedFilms.length){ alert(t('mt_no_films_alert')); return; }

    var btn = document.getElementById('mt-theme-btn-submit');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>' + t('mt_envoi');

    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        return sbMT.from('thematic_tops').insert({
          theme_nom: themeNom,
          contributor_id: mtCurrentContributor.id,
          films: _thParsedFilms,
          status: 'pending'
        }).select('id');
      }, { retries: 0 });
    } catch(err){
      if(tcIsAuthError(err)) tcNotifyAuthExpired();
      alert(t('mt_err_submit') + friendlyError(err));
      btn.disabled = false; btn.textContent = t('thematique_btn_submit');
      return;
    }

    btn.disabled = false; btn.textContent = t('thematique_btn_submit');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('mt_err_submit') + friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('mt_err_submit') + tcTexte('droits_insuffisants','Droits insuffisants.')); return; }

    document.getElementById('mt-theme-input').value = '';
    document.getElementById('mt-theme-textarea').value = '';
    mtViderZoneNC('mt-theme-nc');
    var rw = document.getElementById('mt-theme-result-wrap');
    if(rw) rw.classList.remove('visible');
    var sm = document.getElementById('mt-theme-success-msg');
    if(sm){ sm.classList.add('visible'); }
    _thParsedFilms = null;
    mtLoadMyThematicTops();
  }

  async function mtLoadMyThematicTops(){
    if(!mtCurrentContributor) return;
    var prevSection = document.getElementById('mt-theme-prev-section');
    var listEl = document.getElementById('mt-theme-prev-list');
    if(!listEl) return;

    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        return sbMT.from('thematic_tops')
          .select('id, theme_nom, films, status, submitted_at')
          .eq('contributor_id', mtCurrentContributor.id)
          .order('submitted_at', { ascending: false });
      });
    } catch(e){ return; }

    if(res.error || !res.data || !res.data.length){
      if(prevSection) prevSection.style.display = 'none';
      return;
    }

    if(prevSection) prevSection.style.display = 'block';
    listEl.innerHTML = '';
    res.data.forEach(function(top){
      var card = document.createElement('div');
      card.className = 'mt-prev-card';
      var statusCls = top.status === 'approved' ? 'approved' : (top.status === 'rejected' ? 'rejected' : 'pending');
      var statusLabel = top.status === 'approved' ? t('mt_status_approved') : (top.status === 'rejected' ? t('mt_status_rejected') : t('mt_status_pending'));
      var films = Array.isArray(top.films) ? top.films : [];
      card.innerHTML = '<div class="mt-prev-card-head">'
        + '<span class="mt-prev-card-cin">' + escapeHtml(top.theme_nom) + '</span>'
        + '<span class="mt-prev-status ' + statusCls + '">' + statusLabel + '</span>'
        + '</div>'
        + '<ol class="mt-prev-films" style="padding-left:1.5rem;margin:0.4rem 0">'
        + films.slice(0, 5).map(function(f, iF){
            var titre = typeof f === 'string' ? f : (f.titre || '');
            return tcIntertitreNCHtml(films, iF)
              + '<li' + (f && f.nc ? ' class="tc-nc"' : '') + '>' + escapeHtml(titre) + '</li>';
          }).join('')
        + (films.length > 5 ? '<li style="list-style:none;color:var(--brun-pale);font-style:italic">+ ' + (films.length - 5) + '</li>' : '')
        + '</ol>';
      listEl.appendChild(card);
    });
  }

  document.getElementById('mt-theme-btn-parse').addEventListener('click', mtParseTopsThematique);
  document.getElementById('mt-theme-btn-reset').addEventListener('click', function(){
    document.getElementById('mt-theme-input').value = '';
    document.getElementById('mt-theme-textarea').value = '';
    mtViderZoneNC('mt-theme-nc');
    var rw = document.getElementById('mt-theme-result-wrap');
    if(rw) rw.classList.remove('visible');
    var sm = document.getElementById('mt-theme-success-msg');
    if(sm) sm.classList.remove('visible');
    _thParsedFilms = null;
  });
  document.getElementById('mt-theme-btn-submit').addEventListener('click', mtSubmitThematique);

  // ── PROPOSER UN COURANT (soumission cinéphile) ────────────────
  var _courantTabInitDone = false;
  var mtCourantSelectedCineaste = null;

  // ── CE À QUOI LE CINÉASTE EST DÉJÀ RATTACHÉ ───────────────
  // Le formulaire laissait reproposer un rattachement déjà en place : rien
  // n'indiquait ce que la fiche portait, et la modération recevait deux fois
  // la même ligne. Trois sources répondent désormais à la question, et trois
  // seulement :
  //   — les rattachements de la fiche, c'est-à-dire ceux EN VIGUEUR ;
  //   — les propositions déjà validées, que tout le monde peut lire ;
  //   — les propositions encore EN ATTENTE que la politique de lecture de
  //     courant_proposals laisse voir, c'est-à-dire les siennes.
  // Une proposition en attente d'un AUTRE cinéphile reste donc invisible ici :
  // ce doublon-là se tranche à la modération, comme avant. Une proposition
  // REFUSÉE ne compte pas davantage — un refus n'interdit pas de reproposer
  // plus tard, sur une autre source.
  // L'ordre affiché est celui de la fiche — chronologique, il suit la carrière
  // et ne traduit aucune hiérarchie — et n'est jamais réordonné ; un courant
  // validé qui ne figure dans aucun emplacement ferme la liste, faute de place
  // où le situer.
  var mtCourantDeja = { nom: '', enVigueur: [], enAttente: [] };
  // Chaque lecture porte un numéro : la réponse d'un nom abandonné entre-temps
  // ne doit pas venir écraser l'affichage du nom courant.
  var _mtCourantDejaJeton = 0;

  function mtCourantCle(nom){ return String(nom || '').trim().toLowerCase(); }
  function mtCourantDansListe(liste, nom){
    var k = mtCourantCle(nom);
    return liste.some(function(n){ return mtCourantCle(n) === k; });
  }

  // La fiche de l'index que désigne le nom saisi, ou null tant qu'il n'en
  // désigne aucune (même test que celui qui garde la soumission).
  function mtCourantFiche(nom){
    if(!nom || !DATA || !DATA.cineastes) return null;
    var cible = normStr(nom);
    for(var i = 0; i < DATA.cineastes.length; i++){
      if(normStr(DATA.cineastes[i].nom) === cible) return DATA.cineastes[i];
    }
    return null;
  }

  // Les noms FRANÇAIS des rattachements d'une fiche, dans l'ordre des
  // emplacements. C'est le nom français qui sert de clé ici : c'est lui que
  // portent la valeur des menus et la colonne courant_proposals.courant, là
  // où la fiche range des identifiants.
  function mtCourantNomsDeFiche(fiche){
    if(!fiche) return [];
    var catalogue = (DATA && DATA.courants) || [];
    return tcCourantIds(fiche).map(function(id){
      for(var i = 0; i < catalogue.length; i++){
        if(Number(catalogue[i].id) === Number(id)) return catalogue[i].nom_fr;
      }
      return null;
    }).filter(function(v){ return !!v; });
  }

  // '' (libre), 'deja' (en vigueur) ou 'attente' (proposé, non traité).
  function mtCourantEtat(nomFr){
    if(!mtCourantDeja.nom || !nomFr) return '';
    if(mtCourantDansListe(mtCourantDeja.enVigueur, nomFr)) return 'deja';
    if(mtCourantDansListe(mtCourantDeja.enAttente, nomFr)) return 'attente';
    return '';
  }

  // Les propositions déjà enregistrées pour ce cinéaste, refusées exclues.
  // Une lecture qui échoue ne bloque rien : le formulaire se contente alors
  // des rattachements de la fiche, exactement comme avant.
  function mtCourantLireProposees(nom){
    return tcWithRetryTimeout(function(){
      return sbMT.from('courant_proposals').select('courant, status')
        .eq('cineaste_nom', nom).neq('status', 'rejected');
    }).then(function(res){
      return (res && !res.error && res.data) ? res.data : [];
    }).catch(function(){ return []; });
  }

  function mtCourantRendreDeja(){
    var box = document.getElementById('mt-courant-deja');
    if(!box) return;
    if(!mtCourantDeja.nom){ box.style.display = 'none'; box.innerHTML = ''; return; }
    var liste = function(noms){
      return '<ul class="mt-courant-deja-liste">' + noms.map(function(n){
        var famille = t(tcCourantTypeFromName(n) === 'categorie' ? 'mt_courant_famille_categorie' : 'mt_courant_famille_courant');
        return '<li><span class="mt-courant-deja-nom">' + escapeHtml(tcCourantLabelFromName(n)) + '</span>'
          + ' <span class="mt-courant-deja-famille">(' + escapeHtml(famille) + ')</span></li>';
      }).join('') + '</ul>';
    };
    var html = '';
    if(mtCourantDeja.enVigueur.length){
      html += '<div class="mt-courant-deja-titre">' + escapeHtml(t('mt_courant_deja_titre')) + '</div>'
        + liste(mtCourantDeja.enVigueur)
        + '<div class="mt-courant-deja-note">' + escapeHtml(t('mt_courant_deja_ordre')) + '</div>';
    } else {
      html += '<div class="mt-courant-deja-note">' + escapeHtml(t('mt_courant_deja_aucun')) + '</div>';
    }
    if(mtCourantDeja.enAttente.length){
      html += '<div class="mt-courant-deja-attente">'
        + '<div class="mt-courant-deja-titre">' + escapeHtml(t('mt_courant_deja_attente')) + '</div>'
        + liste(mtCourantDeja.enAttente) + '</div>';
    }
    box.innerHTML = html;
    box.style.display = '';
  }

  // Appelé à chaque frappe et à chaque choix dans la liste. Tant que le nom
  // saisi ne désigne aucune fiche, l'encart reste vide et les menus intacts.
  // Les rattachements de la fiche s'affichent aussitôt, les propositions
  // lorsque la base répond.
  function mtCourantMajDeja(){
    var input = document.getElementById('mt-courant-cineaste-input');
    if(!input) return;
    mtMajPortraitChoisi('mt-courant-cineaste-input', 'mt-courant-portrait');
    var fiche = mtCourantFiche(mtCourantSelectedCineaste || input.value.trim());
    if(!fiche){
      if(!mtCourantDeja.nom) return;
      _mtCourantDejaJeton++;
      mtCourantDeja = { nom: '', enVigueur: [], enAttente: [] };
      mtCourantRendreDeja();
      mtRemplirCourantSelect();
      return;
    }
    if(mtCourantDeja.nom === fiche.nom) return;
    var jeton = ++_mtCourantDejaJeton;
    mtCourantDeja = { nom: fiche.nom, enVigueur: mtCourantNomsDeFiche(fiche), enAttente: [] };
    mtCourantRendreDeja();
    mtRemplirCourantSelect();
    mtCourantLireProposees(fiche.nom).then(function(rows){
      if(jeton !== _mtCourantDejaJeton) return;
      var enVigueur = mtCourantDeja.enVigueur.slice(), enAttente = [];
      rows.forEach(function(r){
        var nom = r && r.courant;
        if(!nom) return;
        if(r.status === 'approved'){
          if(!mtCourantDansListe(enVigueur, nom)) enVigueur.push(nom);
        } else if(!mtCourantDansListe(enVigueur, nom) && !mtCourantDansListe(enAttente, nom)){
          enAttente.push(nom);
        }
      });
      mtCourantDeja.enVigueur = enVigueur;
      mtCourantDeja.enAttente = enAttente;
      mtCourantRendreDeja();
      mtRemplirCourantSelect();
    });
  }

  // Liste des courants du catalogue de référence (table "courants", chargée
  // indépendamment des fiches cinéastes) — aucune saisie libre n'est proposée,
  // il est donc impossible de créer un nouveau courant depuis ce formulaire
  // (ça se fait côté admin, onglet "Gérer les courants").
  function mtGetExistingCourants(){
    var lang = 'fr';
    try{ lang = localStorage.getItem('tc-lang') || 'fr'; }catch(e){}
    var out = (DATA && DATA.courants ? DATA.courants : [])
      // UNE ENTRÉE MASQUÉE NE SE PROPOSE PAS. Elle n'apparaît nulle part sur
      // le site pour cette personne : la laisser dans ce menu l'y ferait
      // revenir par la bande, et ferait proposer un rattachement dont elle ne
      // verrait jamais le résultat.
      .filter(function(row){ return tcCourantVisible(Number(row.id)); })
      .map(function(row){
      // `type` porte ici la FAMILLE ('courant' ou 'categorie') : c'est elle
      // qui range l'entrée dans l'un des deux groupes de la liste déroulante.
      // Une « école » ou un « studio » se rangent donc avec les courants.
      return { value: row.nom_fr, label: (lang === 'en' && row.nom_en) ? row.nom_en : row.nom_fr, type: tcCourantTypeFamille(row.type), id: Number(row.id) };
    });
    out.sort(function(a,b){ return a.label.localeCompare(b.label,'fr'); });
    return out;
  }

  // Combien de fiches sont rattachées à chaque courant du catalogue. Tous les
  // rattachements d'une fiche comptent, quel qu'en soit le nombre, exactement
  // comme le portrait cinéphile les compte.
  function mtCompteCourants(){
    var n = {};
    ((DATA && DATA.cineastes) || []).forEach(function(c){
      tcCourantIds(c).forEach(function(id){
        n[id] = (n[id] || 0) + 1;
      });
    });
    return n;
  }

  // Les quatre emplacements du formulaire, dans l'ordre de saisie. Ils
  // partagent un seul menu : seule l'invitation du premier choix diffère (le
  // premier invite à choisir, les suivants à ajouter). L'ordre de saisie ne
  // vaut toujours pas hiérarchie ; ce qui la dit, c'est la PLACE demandée en
  // regard de chaque courant (MT_COURANT_PLACES ci-dessous).
  var MT_COURANT_SELECTS = ['mt-courant-select', 'mt-courant-select-2', 'mt-courant-select-3', 'mt-courant-select-4'];

  // ── LA PLACE DEMANDÉE POUR CHAQUE COURANT PROPOSÉ ─────────────────────
  // Un rattachement n'arrive pas forcément au bout d'une carrière : on peut
  // très bien découvrir après coup le PREMIER courant d'un cinéaste. Jusqu'ici
  // la validation ajoutait au premier emplacement libre, c'est-à-dire toujours
  // à la fin, et il fallait ensuite aller réordonner la fiche à la main.
  //
  // Le menu de place dit où le courant s'insère dans la chronologie, par
  // rapport à ceux qui sont déjà là. Il n'écrit rien : il remplit
  // courant_proposals.rang_souhaite, que la carte de modération affiche
  // préremplie et que l'admin peut corriger.
  //
  // IL NE PARAÎT QUE QUAND LA QUESTION SE POSE : il faut un courant choisi
  // (sans quoi il n'y a rien à placer) et au moins un rattachement déjà en
  // vigueur (sans quoi il n'y a qu'une place). Une fiche vierge ne montre donc
  // aucun menu de place, et le formulaire reste ce qu'il était.
  var MT_COURANT_PLACES = ['mt-courant-place-1', 'mt-courant-place-2', 'mt-courant-place-3', 'mt-courant-place-4'];

  // Les options d'un menu de place, construites sur les rattachements EN
  // VIGUEUR du cinéaste (pas sur ceux en attente : eux non plus n'ont pas
  // encore de rang). « À la fin » vaut '' et non N+1, pour que le défaut reste
  // juste si un rattachement est validé entre-temps.
  function mtCourantPlaceOptionsHtml(){
    var noms = mtCourantDeja.enVigueur || [];
    var html = '<option value="">' + escapeHtml(t('mt_courant_place_fin')) + '</option>';
    for(var i = 0; i < noms.length; i++){
      html += '<option value="' + (i + 1) + '">'
        + escapeHtml(t('mt_courant_place_avant', { n: i + 1, nom: tcCourantLabelFromName(noms[i]) }))
        + '</option>';
    }
    return html;
  }

  // Montre ou cache le menu de place de chaque emplacement, et le remplit.
  // Rejoué à chaque changement de cinéaste et à chaque choix de courant : les
  // deux conditions d'affichage peuvent bouger à tout moment.
  function mtMajCourantPlaces(){
    var noms = mtCourantDeja.enVigueur || [];
    var opts = noms.length ? mtCourantPlaceOptionsHtml() : '';
    MT_COURANT_PLACES.forEach(function(id, i){
      var sel = document.getElementById(id);
      var wrap = document.getElementById('mt-courant-place-wrap-' + (i + 1));
      var courant = document.getElementById(MT_COURANT_SELECTS[i]);
      if(!sel || !wrap) return;
      var visible = !!(courant && courant.value) && noms.length > 0;
      // Le choix est RELU puis reposé : la liste des rattachements a pu
      // s'allonger entre-temps, et une place qui n'existe plus revient au
      // défaut plutôt que de rester affichée sans correspondre à rien.
      var avant = sel.value;
      if(opts && sel.innerHTML !== opts){
        sel.innerHTML = opts;
        sel.value = avant;
        if(sel.value !== avant) sel.value = '';
      }
      wrap.hidden = !visible;
      // Caché ne suffit pas : un menu masqué qui garde sa valeur enverrait une
      // place pour un emplacement vidé entre-temps.
      if(!visible) sel.value = '';
    });
  }

  // Le menu « Courant », catégories et courants les plus utilisés en tête, et
  // au-dessus d'eux le dernier choix de ce navigateur.
  //
  // REFAIT À CHAQUE OUVERTURE DE L'ONGLET, et non une fois pour toutes : le
  // classement se lit sur l'index, qui n'est pas encore arrivé quand la page
  // s'ouvre. Cent cinquante entrées à retrier, c'est gratuit ; les reconstruire
  // une fois de trop ne coûte rien, les afficher dans le mauvais ordre si.
  function mtRemplirCourantSelect(){
    var sels = MT_COURANT_SELECTS.map(function(id){ return document.getElementById(id); })
      .filter(function(el){ return !!el; });
    if(!sels.length) return;
    var existants = mtGetExistingCourants();
    var courantsList = existants.filter(function(c){ return c.type !== 'categorie'; });
    var categoriesList = existants.filter(function(c){ return c.type === 'categorie'; });
    // Un rattachement déjà en place ou déjà proposé reste visible dans le
    // menu — il renseigne — mais grisé et dit pourquoi : le proposer une
    // seconde fois n'a pas de sens (cf. mtCourantEtat).
    var optionHtml = function(c){
      var etat = mtCourantEtat(c.value);
      var libelle = c.label + (etat === 'deja' ? ' — ' + t('mt_courant_opt_deja')
        : (etat === 'attente' ? ' — ' + t('mt_courant_opt_attente') : ''));
      return '<option value="' + escapeHtml(c.value) + '"' + (etat ? ' disabled' : '') + '>' + escapeHtml(libelle) + '</option>';
    };

    // Les plus utilisés, courants et catégories mêlés : ce qui compte ici est
    // la fréquence, pas la famille, et le groupe reste court.
    var compte = mtCompteCourants();
    var libelles = {};
    existants.forEach(function(c){ if(c.id) libelles[c.id] = c.label; });
    var parId = {};
    existants.forEach(function(c){ if(c.id) parId[c.id] = c; });
    var frequents = mtPlusUtilises(compte, libelles, MT_FREQUENTS_MAX)
      .map(function(id){ return parId[id]; })
      .filter(function(c){ return !!c; });

    // Les trois derniers courants choisis dans ce navigateur, tout en haut, du
    // plus récent au plus ancien. Une entrée retirée du catalogue entre-temps
    // n'ouvre pas de groupe vide : faute de libellé, elle est simplement
    // ignorée.
    //
    // C'EST L'IDENTIFIANT QUI EST MÉMORISÉ, PAS LA VALEUR DU MENU. Ici le
    // <option> porte le nom français (c'est lui que la proposition écrit en
    // base), alors que les quatre emplacements du back-office portent l'id.
    // Mémoriser la valeur telle quelle ferait deux mémoires incompatibles
    // sous une seule clef : le nom d'un côté, le nombre de l'autre, et un
    // groupe vide dès qu'on passe d'un écran à l'autre.
    var derniers = tcDerniersChoix('courant').map(function(id){ return parId[id] || null; })
      .filter(function(c){ return !!c; });
    // L'intitulé suit le nombre : « Dernier sélectionné » tant qu'il n'y en a
    // qu'un, au pluriel dès qu'il y en a deux.
    var derniersLabel = t(derniers.length > 1 ? 'mt_derniers_selectionnes' : 'mt_dernier_selectionne');

    var groupes = (derniers.length ? '<optgroup label="' + escapeHtml(derniersLabel) + '">' + derniers.map(optionHtml).join('') + '</optgroup>' : '')
      + (frequents.length ? '<optgroup label="' + escapeHtml(t('mt_courant_optgroup_frequents')) + '">' + frequents.map(optionHtml).join('') + '</optgroup>' : '')
      + (categoriesList.length ? '<optgroup label="' + escapeHtml(t('mt_courant_optgroup_categories')) + '">' + categoriesList.map(optionHtml).join('') + '</optgroup>' : '')
      + (courantsList.length ? '<optgroup label="' + escapeHtml(t('mt_courant_optgroup_courants')) + '">' + courantsList.map(optionHtml).join('') + '</optgroup>' : '');

    sels.forEach(function(sel, rang){
      var avant = sel.value;
      sel.innerHTML = '<option value="">' + t(rang === 0 ? 'mt_courant_select_default' : 'mt_courant_select_default_autre') + '</option>' + groupes;
      // Le choix précédent est rendu — sauf si le changement de cinéaste vient
      // de le griser : l'emplacement revient alors à vide, plutôt que d'afficher
      // un rattachement que la soumission refuserait.
      if(avant){
        sel.value = avant;
        var opt = sel.options[sel.selectedIndex];
        if(sel.value !== avant || !opt || opt.disabled) sel.value = '';
      }

      // D'où la traduction en sens inverse au moment d'enregistrer le choix :
      // du nom affiché vers l'id du catalogue. Le dernier choix mémorisé est
      // celui du dernier emplacement touché, quel qu'il soit.
      if(!sel._tcSuiviCourant){
        sel._tcSuiviCourant = true;
        sel.addEventListener('change', function(){
          var choisi = mtGetExistingCourants().find(function(c){ return c.value === sel.value; });
          tcMemoriserChoix('courant', choisi && choisi.id ? choisi.id : '');
          // Choisir un courant fait paraître son menu de place ; le reposer à
          // vide le fait disparaître, avec la place qu'il portait.
          mtMajCourantPlaces();
        });
      }
    });

    // Les places suivent les menus : elles se recalculent dans la foulée, car
    // ce même appel sert au changement de cinéaste (mtCourantMajDeja), et la
    // liste des rattachements en vigueur vient d'être relue.
    mtMajCourantPlaces();
  }

  function mtInitCourantTab(){
    mtRemplirCourantSelect();
    if(_courantTabInitDone) return;
    _courantTabInitDone = true;

    createAutocomplete({
      inputId: 'mt-courant-cineaste-input',
      dropdownId: 'mt-courant-cineaste-dropdown',
      getItems: function(){ return DATA && DATA.cineastes ? DATA.cineastes.map(function(c){ return c.nom; }) : []; },
      onSelect: function(nom){ mtCourantSelectedCineaste = nom; mtCourantMajDeja(); }
    });
    document.getElementById('mt-courant-cineaste-input').addEventListener('input', function(){
      mtCourantSelectedCineaste = null;
      // Le nom se valide aussi à la frappe, sans passer par la liste : dès
      // qu'il désigne une fiche, ses rattachements s'affichent.
      mtCourantMajDeja();
    });
  }

  async function mtSubmitCourant(){
    if(!mtCurrentContributor){ alert(t('mt_alert_login')); return; }
    var cineasteInput = document.getElementById('mt-courant-cineaste-input').value.trim();
    var cineaste = mtCourantSelectedCineaste || cineasteInput;
    // Les quatre emplacements ne forment qu'un envoi : on retient ceux qui
    // sont renseignés, dans l'ordre de saisie et sans doublon (proposer deux
    // fois le même courant n'ajouterait qu'une ligne à modérer pour rien).
    // Chaque entrée retenue garde la PLACE demandée en regard de son menu :
    // c'est un couple, et le dédoublonnage ne doit pas les désapparier.
    var courants = [], places = [];
    MT_COURANT_SELECTS.forEach(function(id, i){
      var el = document.getElementById(id);
      var v = el ? el.value : '';
      if(v && courants.indexOf(v) === -1){
        courants.push(v);
        var pl = document.getElementById(MT_COURANT_PLACES[i]);
        var n = pl ? parseInt(pl.value, 10) : NaN;
        places.push(isNaN(n) || n < 1 ? null : n);
      }
    });

    if(!cineaste){ alert(t('mt_no_cin_alert')); return; }
    var existeVraiment = DATA && DATA.cineastes ? DATA.cineastes.some(function(c){ return normStr(c.nom) === normStr(cineaste); }) : false;
    if(!existeVraiment){ alert(t('mt_no_cin_alert')); return; }
    if(!courants.length){ alert(t('mt_courant_alert_no_courant')); return; }

    var btn = document.getElementById('mt-courant-btn-submit');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>' + t('mt_envoi');

    // PAS DEUX FOIS LE MÊME RATTACHEMENT POUR LE MÊME CINÉASTE. Les menus
    // grisent déjà ce qui est en place ou en attente ; ce contrôle-ci est le
    // dernier mot, relu juste avant l'envoi — une validation ou une autre
    // proposition a pu arriver depuis que le nom a été saisi.
    var ficheCin = mtCourantFiche(cineaste);
    var dejaPris = mtCourantNomsDeFiche(ficheCin);
    (await mtCourantLireProposees(ficheCin ? ficheCin.nom : cineaste)).forEach(function(r){
      if(r && r.courant) dejaPris.push(r.courant);
    });
    var doublons = courants.filter(function(v){ return mtCourantDansListe(dejaPris, v); });
    if(doublons.length){
      alert(t('mt_courant_alert_doublon', doublons.map(function(v){ return tcCourantLabelFromName(v); }).join(', ')));
      btn.disabled = false; btn.textContent = t('mt_courant_btn_submit');
      // L'encart et les menus retrouvent l'état réel du cinéaste : la raison
      // du refus reste sous les yeux au lieu de disparaître avec l'alerte.
      mtCourantDeja.nom = '';
      mtCourantMajDeja();
      return;
    }

    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        // UNE LIGNE PAR RATTACHEMENT, et un seul insert : la base, la
        // modération, les notifications et « Mes propositions soumises »
        // continuent de les traiter un par un. Les lignes d'un même envoi
        // partagent leur submitted_at (now() est le même pour tout l'insert),
        // ce qui permet au fil Actualités de les réunir sur une seule ligne.
        return sbMT.from('courant_proposals').insert(courants.map(function(courant, i){
          var ligne = {
            contributor_id: mtCurrentContributor.id,
            cineaste_nom: cineaste,
            courant: courant,
            status: 'pending'
          };
          // ABSENTE PLUTÔT QUE NULLE quand aucune place n'est demandée : la
          // colonne a son propre défaut en base, et une proposition venue d'un
          // navigateur qui n'a pas encore rechargé le site n'en porte aucune.
          if(places[i]) ligne.rang_souhaite = places[i];
          return ligne;
        })).select('id');
      }, { retries: 0 });
    } catch(err){
      if(tcIsAuthError(err)) tcNotifyAuthExpired();
      alert(t('mt_err_submit') + friendlyError(err));
      btn.disabled = false; btn.textContent = t('mt_courant_btn_submit');
      return;
    }

    btn.disabled = false; btn.textContent = t('mt_courant_btn_submit');
    if(res.error){ if(tcIsAuthError(res.error)) tcNotifyAuthExpired(); alert(t('mt_err_submit') + friendlyError(res.error)); return; }
    if(!res.data || !res.data.length){ alert(t('mt_err_submit') + tcTexte('droits_insuffisants','Droits insuffisants.')); return; }

    document.getElementById('mt-courant-cineaste-input').value = '';
    MT_COURANT_SELECTS.concat(MT_COURANT_PLACES).forEach(function(id){
      var el = document.getElementById(id);
      if(el) el.value = '';
    });
    mtCourantSelectedCineaste = null;
    // Le champ vient d'être vidé : l'encart se vide avec lui, et les menus
    // rendent les options qu'ils grisaient pour ce cinéaste.
    mtCourantMajDeja();
    var sm = document.getElementById('mt-courant-success-msg');
    if(sm){ sm.classList.add('visible'); setTimeout(function(){ sm.classList.remove('visible'); }, 4000); }
    mtLoadMyCourantProposals();
  }

  async function mtLoadMyCourantProposals(){
    if(!mtCurrentContributor) return;
    var prevSection = document.getElementById('mt-courant-prev-section');
    var listEl = document.getElementById('mt-courant-prev-list');
    if(!listEl) return;

    var res;
    try {
      res = await tcWithRetryTimeout(function(){
        return sbMT.from('courant_proposals')
          .select('id, cineaste_nom, courant, status, submitted_at')
          .eq('contributor_id', mtCurrentContributor.id)
          .order('submitted_at', { ascending: false });
      });
    } catch(e){ return; }

    if(res.error || !res.data || !res.data.length){
      if(prevSection) prevSection.style.display = 'none';
      return;
    }

    if(prevSection) prevSection.style.display = 'block';
    listEl.innerHTML = '';
    res.data.forEach(function(p){
      var card = document.createElement('div');
      card.className = 'mt-prev-card';
      var statusCls = p.status === 'approved' ? 'approved' : (p.status === 'rejected' ? 'rejected' : 'pending');
      var statusLabel = p.status === 'approved' ? t('mt_status_approved') : (p.status === 'rejected' ? t('mt_status_rejected') : t('mt_status_pending'));
      card.innerHTML = '<div class="mt-prev-card-head">'
        + '<span class="mt-prev-card-cin">' + formatNomQualifie(p.cineaste_nom) + ' — ' + escapeHtml(p.courant) + '</span>'
        + '<span class="mt-prev-status ' + statusCls + '">' + statusLabel + '</span>'
        + '</div>';
      listEl.appendChild(card);
    });
  }

  document.getElementById('mt-courant-btn-submit').addEventListener('click', mtSubmitCourant);
})();

// Indicateur de scroll (fondu) en bas de la fiche : n'affiche le fondu que
// si le contenu déborde réellement de la fenêtre visible, pour tous les
// endroits qui ouvrent #fiche-overlay (fiche cinéaste, fiche courant, etc.)
(function(){
  var ficheOverlay, ficheContent;
  function updateFicheOverflow(){
    if(!ficheOverlay || !ficheContent || !ficheOverlay.classList.contains('visible'))return;
    var scrollable = ficheOverlay.scrollHeight > ficheOverlay.clientHeight + 1;
    ficheContent.classList.toggle('fiche-scrollable', scrollable);
  }
  function init(){
    ficheOverlay = document.getElementById('fiche-overlay');
    ficheContent = document.getElementById('fiche-content');
    if(!ficheOverlay || !ficheContent)return;
    if(window.MutationObserver){
      new MutationObserver(updateFicheOverflow).observe(ficheContent, {childList:true, subtree:true});
      new MutationObserver(updateFicheOverflow).observe(ficheOverlay, {attributes:true, attributeFilter:['class']});
    }
    window.addEventListener('resize', updateFicheOverflow);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded', init);
  else init();
})();
