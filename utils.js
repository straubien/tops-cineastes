// Utilitaires partagés entre index.html, submit.html et admin.html

function escapeHtml(s){
  if(!s) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function toTitleCase(s){
  var r=s.charAt(0).toUpperCase()+s.slice(1).toLowerCase();
  var acc={Thoracentese:'Thoracentèse',Frederic:'Frédéric',Clement:'Clément',Gregory:'Grégory'};
  return acc[r]||r;
}

function getInitiales(name){
  var parts=name.split(' ');
  if(parts.length>=2) return (parts[0].charAt(0)+parts[parts.length-1].charAt(0)).toUpperCase();
  return name.slice(0,2).toUpperCase();
}

function formatContribNamePlain(name){
  var p=name.trim().split(' ');
  if(p.length===1) return escapeHtml(p[0]);
  return escapeHtml(p.slice(0,-1).map(toTitleCase).join(' ')+' '+p[p.length-1]);
}

function formatContribName(name){
  var p=name.trim().split(' ');
  if(p.length===1) return '<span class="contrib-nom">'+escapeHtml(p[0])+'</span>';
  var prenom=escapeHtml(p.slice(0,-1).map(toTitleCase).join(' '));
  return '<span class="contrib-prenom">'+prenom+'</span> <span class="contrib-nom">'+escapeHtml(p[p.length-1])+'</span>';
}

function getAvatarFilename(name){
  if(!name) return 'avatar.jpg';
  return name.toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
    +'.jpg';
}

function normStr(s){
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
}

// Chemins candidats d'un portrait local (dossier /portraits) à partir du nom
// "NOM, Prénom", du plus spécifique au plus générique. Fonction mutualisée
// (utilisée par index.js et submit.js — auparavant dupliquée avec de légères
// variantes). Quand deux cinéastes partagent le même nom de famille (ex.
// Pasolini, Bergman), le fichier "Nom seul" appartient à l'un des deux : le
// second candidat "Nom, Prénom" désambiguïse automatiquement sans exception
// codée en dur, à condition que le fichier soit nommé ainsi sur le serveur.
// L'appelant essaie les candidats dans l'ordre (via l'événement onerror de
// l'<img>) et affiche un avatar vide si aucun n'existe.
//
// HOMONYMES : le suffixe d'unicité (« CLARK (II), Larry ») ne doit pas finir
// dans un nom de fichier tel quel — il produisait « portrait-Clark (ii).jpg »,
// que personne n'irait nommer ainsi. On essaie donc d'abord un fichier qui
// porte le suffixe PROPREMENT, à la fin (« portrait-Clark, Larry (II).jpg »),
// pour qu'une fiche d'homonyme puisse avoir son portrait à elle, puis on
// retombe sur les candidats du nom nu, partagés avec l'homonyme.
//
// ── « Jr. » APPARTIENT AU NOM DE FAMILLE, PAS AU PRÉNOM ───────────
// Le patronyme est reconstitué plus bas en ne gardant que les mots écrits TOUT
// EN CAPITALES : c'est ainsi qu'on sépare « DE SICA » de « Vittorio » sans
// avoir à savoir où l'un s'arrête et où l'autre commence. Mais « Jr. », écrit
// en minuscules, tombait avec le prénom — et « PARKS Jr., Gordon » rendait
// alors exactement les mêmes candidats que « PARKS, Gordon » : le père de 1912
// et le fils de 1934 se disputaient un seul fichier, et AUCUN nom de fichier
// ne pouvait les distinguer. On garde donc ce mot-là avec le patronyme :
// « portrait-Parks Jr..jpg » d'un côté, « portrait-Parks.jpg » de l'autre.
//
// SEULEMENT « Jr. » ET « Sr. », ET C'EST VOLONTAIRE. « St. CLAIR, Malcolm » et
// « ABBADIE d'ARRAST, Harry d' » portent aussi un mot en minuscules dans leur
// patronyme, mais ils n'ont pas d'homonyme à distinguer : les inclure ne
// réparerait rien et déplacerait des chemins qui n'ont rien demandé.
var TC_RE_SUFFIXE_FILIATION = /^(jr|sr)\.?$/i;

// ── LES PORTRAITS AU NOM DE FAMILLE PARTAGÉ ───────────────────────
// « portrait-Lynch.jpg » ne montre que David LYNCH, mais Jennifer LYNCH le
// trouvait aussi. Cette table dit de QUI est la photo : les autres porteurs du
// nom n'y ont plus droit et prennent leur propre « portrait-Nom, Prénom.jpg »,
// sinon leur photo TMDB.
//
// À COMPLÉTER quand un cinéaste ajouté à l'index porte le même nom de famille
// qu'un fichier de /portraits sans prénom. Ou mieux : nommer le fichier avec
// le prénom, et la table n'a rien à savoir.
var TC_PORTRAITS_PARTAGES = {
  'Allen': 'ALLEN, Woody',
  'Anderson': 'ANDERSON, Robin', // du duo CONNOLLY & ANDERSON
  'Argento': 'ARGENTO, Dario',
  'Audiard': 'AUDIARD, Michel',
  'Cassavetes': 'CASSAVETES, John',
  'Chopra': 'CHOPRA, Joyce',
  'Cronenberg': 'CRONENBERG, David',
  'Epstein': 'EPSTEIN, Jean',
  'Jordan': 'JORDAN, Larry',
  'Lang': 'LANG, Fritz',
  'Leone': 'LEONE, Sergio',
  'Lynch': 'LYNCH, David',
  'Mack': 'MACK, Max',
  'Mekas': 'MEKAS, Jonas',
  'Reis': 'REIS, António', // du duo REIS & CORDEIRO
  'Wan': 'WAN, Jen',
  'Wang': 'WANG, Bing',
  'Wolman': 'WOLMAN, Gil J.',
  'Wright': 'WRIGHT, Basil',
  'Zheng': 'ZHENG, Zhengqiu'
};

// Les mots d'un nom, sans accents, sans casse et sans ordre : « David LYNCH »
// et « LYNCH, David » sont la même personne.
function tcMotsDuNom(nom){
  return String(nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');
}

// Le fichier « portrait-{patronyme}.jpg » montre-t-il quelqu'un d'autre ?
// Un patronyme seul (le membre d'un duo) ne désigne personne en particulier :
// il garde le fichier, comme avant.
function tcPortraitDUnAutre(nom, patronyme){
  if(!Object.prototype.hasOwnProperty.call(TC_PORTRAITS_PARTAGES, patronyme)) return false;
  var mots = tcMotsDuNom(nom);
  if(mots === tcMotsDuNom(patronyme)) return false;
  return mots !== tcMotsDuNom(TC_PORTRAITS_PARTAGES[patronyme]);
}

function tcLocalPortraitCandidates(nom){
  if(!nom) return [];
  var suffixe = tcSuffixeHomonyme(nom);
  if(suffixe){
    var nus = tcLocalPortraitCandidates(tcNomNu(nom));
    return nus.map(function(chemin){
      return chemin.replace(/\.jpg$/, ' (' + suffixe + ').jpg');
    }).concat(nus);
  }
  // Une majuscule apres chaque espace, et RIEN apres un trait d'union : c'est
  // la convention des fichiers deja presents dans le depot
  // (portrait-Kragh-jacobsen.jpg, portrait-Moholy-nagy.jpg). Capitaliser
  // apres le trait d'union ferait echouer ces quatre portraits.
  var titleCase=function(s){return s.split(' ').map(function(w){return w?w.charAt(0)+w.slice(1).toLowerCase():w;}).join(' ');};
  // ... mais l'autre orthographe reste plausible pour un fichier ajoute plus
  // tard : on l'essaie en dernier recours (voir « variantes » plus bas).
  var titleCaseTirets=function(s){
    return s.toLowerCase().replace(/(^|[\s-])([^\s-])/g, function(_,sep,c){ return sep + c.toUpperCase(); });
  };
  var hasComma=nom.indexOf(',')!==-1;
  var clean=nom.replace(/,.*$/,'');
  // Les mots en capitales forment le patronyme — plus le « Jr. » / « Sr. » qui
  // s'y rattache, sans quoi un fils ne se distingue pas de son père (voir
  // TC_RE_SUFFIXE_FILIATION, au-dessus de cette fonction).
  var parts=clean.split(' ').filter(function(w){return (/\p{L}{2}/u.test(w)&&w===w.toUpperCase())||TC_RE_SUFFIXE_FILIATION.test(w);});
  var surnameUpper=parts.length?parts.join(' '):clean.trim().toUpperCase();
  if(!surnameUpper) return [];
  // Un favori s'écrit « Michael MANN », sans virgule : son prénom est alors
  // tout ce qui n'est pas le patronyme. Sans cela, « portrait-Mann, Michael.jpg »
  // n'était trouvé que depuis la fiche, jamais depuis « Mon profil ».
  var prenom=hasComma?nom.split(',').slice(1).join(',').trim()
    :(parts.length?clean.split(' ').filter(function(w){return w&&w.charAt(0)!=='('&&parts.indexOf(w)===-1;}).join(' '):'');
  var surnameTitled=titleCase(surnameUpper);
  var candidates=tcPortraitDUnAutre(nom,surnameTitled)?[]:['portraits/portrait-'+surnameTitled+'.jpg'];
  if(prenom) candidates.push('portraits/portrait-'+surnameTitled+', '+titleCase(prenom)+'.jpg');
  // Nom compose : on ajoute l'orthographe a majuscules (Castaing-Taylor) apres
  // celle du depot (Castaing-taylor). Un seul des deux fichiers existe ; le
  // navigateur essaie les candidats dans l'ordre et s'arrete au premier trouve.
  var surnameTirets=titleCaseTirets(surnameUpper);
  if(surnameTirets!==surnameTitled){
    candidates.push('portraits/portrait-'+surnameTirets+'.jpg');
    if(prenom) candidates.push('portraits/portrait-'+surnameTirets+', '+titleCase(prenom)+'.jpg');
  }
  return candidates;
}

// Compat : premier candidat uniquement (utilisé là où un seul chemin suffit).
function tcLocalPortraitPath(nom){
  var candidates=tcLocalPortraitCandidates(nom);
  return candidates.length?candidates[0]:null;
}

// ── HOMONYMES ────────────────────────────────────────────────────
// La colonne « nom » de la table cineastes est UNIQUE, et c'est elle qui sert
// de clef partout ailleurs : tops.cineaste_nom, les commentaires, les
// notifications, les propositions de courants, les favoris saisis en texte
// libre, muzard.json et cnudde.json, et les noms de fichiers de /portraits.
// Deux cineastes du meme nom ne peuvent donc pas coexister tels quels. Le
// second porte un suffixe d'unicite entre parentheses, accole au nom de
// famille : « CLARK (II), Larry » — le cineaste de L.A. Rebellion, ne en
// 1948, a cote de celui de Kids, ne en 1943.
//
// CE SUFFIXE EST UN JETON TECHNIQUE, PAS UN MORCEAU DU NOM. Il n'a aucun sens
// pour un lecteur, et il ne doit jamais s'afficher : tcNomNu le retire. Il
// fausse aussi le tri, puisque « ( » passe avant « , » — sans tcNomNu,
// « CLARK (II), Larry » se classait AVANT « CLARK, Bob », et Bob venait
// s'intercaler entre les deux Larry.
//
// DEUX ECRITURES sont reconnues : le chiffre romain, « (II) », et l'annee de
// naissance, « (1948) », plus parlante si vous renommez un jour. Et SEULEMENT
// celles-la : « MEDVEDKINE (Groupes) », seul autre nom a parentheses de
// l'index, garde les siennes — elles font partie du nom.
var TC_RE_SUFFIXE_HOMONYME = /\s*\((I{1,3}|IV|V|VI{1,3}|IX|X|XI{1,3}|\d{4})\)/i;

// Le nom debarrasse de son suffixe d'unicite. A utiliser pour TOUT affichage
// et pour TOUT tri ; jamais pour une lecture en base, ou le nom complet est
// la clef.
function tcNomNu(nom){
  if(typeof nom !== 'string') return '';
  return nom.replace(TC_RE_SUFFIXE_HOMONYME, '');
}

// Le suffixe d'unicite lui-meme (« II », « 1948 »), ou '' s'il n'y en a pas.
// Sert de dernier recours pour distinguer deux homonymes dont aucun ne porte
// d'annee de naissance : deux fiches ne doivent JAMAIS s'afficher a
// l'identique.
function tcSuffixeHomonyme(nom){
  if(typeof nom !== 'string') return '';
  var m = nom.match(TC_RE_SUFFIXE_HOMONYME);
  return m ? m[1] : '';
}

// Compare deux noms pour le tri : sur le nom NU d'abord, de sorte que deux
// homonymes se suivent au lieu d'etre separes par un troisieme nom.
function tcComparerNoms(a, b){
  var c = tcNomNu(a).localeCompare(tcNomNu(b), 'fr');
  if(c !== 0) return c;
  // Noms nus identiques : c'est une homonymie. La fiche SANS suffixe passe
  // la premiere — c'est elle qui porte le nom tout court —, puis les autres
  // dans l'ordre de leur suffixe. Trier sur le nom complet aurait mis
  // « CLARK (II), Larry » devant « CLARK, Larry », ce qui se lit a l'envers :
  // le deuxieme avant le premier.
  var sa = tcSuffixeHomonyme(a), sb = tcSuffixeHomonyme(b);
  if(!sa && sb) return -1;
  if(sa && !sb) return 1;
  // `numeric` pour que « (1943) » passe avant « (1948) », et « (II) » avant
  // « (III) » malgre la longueur.
  return sa.localeCompare(sb, 'fr', { numeric: true });
}

// ── DUOS DE CINEASTES ────────────────────────────────────────────
// En base, un duo porte TOUJOURS un « & » dans son nom, et seuls les duos en
// portent un : verifie sur les 3 356 cineastes de l'index — 54 duos, aucune
// exception dans un sens comme dans l'autre. Deux ecritures coexistent :
//
//   « NOM, Prenom1 & Prenom2 »  quand les deux partagent le nom de famille
//                               (COEN, Joel & Ethan — HEIN, Wilhelm & Birgit)
//   « NOM1 & NOM2 »             quand les noms de famille different
//                               (ALOV & NAUMOV — GIANIKIAN & RICCI LUCCHI)
//
// Cette fonction rend les deux membres sous la forme attendue par
// tcLocalPortraitCandidates. Elle remplace les exceptions qui etaient ecrites
// en dur pour Straub/Huillet, Reis/Cordeiro et Gianikian/Ricci Lucchi : ces
// trois-la n'etaient pas des cas particuliers, seulement des duos
// « NOM1 & NOM2 » dont un seul membre possede un portrait dans le depot.
function tcDuoMembres(nom){
  if(!nom || nom.indexOf(' & ') === -1) return null;
  var virgule = nom.indexOf(',');
  if(virgule !== -1){
    var surname = nom.slice(0, virgule).trim();
    var prenoms = nom.slice(virgule + 1).split(' & ');
    if(prenoms.length !== 2 || !surname) return null;
    return [surname + ', ' + prenoms[0].trim(), surname + ', ' + prenoms[1].trim()];
  }
  var noms = nom.split(' & ');
  if(noms.length !== 2 || !noms[0].trim() || !noms[1].trim()) return null;
  return [noms[0].trim(), noms[1].trim()];
}

// L'INVERSE de tcDuoMembres : à partir des deux membres saisis séparément,
// rend { nom, prenom } au format de la table « cineastes ». Sert au
// formulaire « Proposer un cinéaste » (index.js), pour qu'un cinéphile n'ait
// jamais à connaître la convention : il saisit deux personnes, c'est ici
// qu'elles deviennent « COEN » + « Joel & Ethan », ou « ALOV & NAUMOV » + ''.
//
// La règle est celle, et seulement celle, que tcDuoMembres sait relire :
// nom de famille commun ET deux prénoms renseignés → écriture « NOM, P1 & P2 » ;
// dans tous les autres cas → « NOM1 & NOM2 », les prénoms tombant, comme dans
// les trente-deux duos de l'index qui sont écrits ainsi.
function tcComposerDuo(nom1, prenom1, nom2, prenom2){
  nom1 = (nom1 || '').trim(); prenom1 = (prenom1 || '').trim();
  nom2 = (nom2 || '').trim(); prenom2 = (prenom2 || '').trim();
  if(nom1 && normStr(nom1) === normStr(nom2) && prenom1 && prenom2){
    return { nom: nom1, prenom: prenom1 + ' & ' + prenom2 };
  }
  return { nom: nom1 + ' & ' + nom2, prenom: '' };
}

// Un cinéphile écrit ses duos librement : « Jean-Marie STRAUB & Danièle
// HUILLET », « STRAUB/HUILLET ». Rend « STRAUB & HUILLET », la forme de
// l'index, ou null si l'on ne reconnaît pas deux noms de famille en capitales
// (« Joel & Ethan COEN » n'en a qu'un : il s'affiche tel quel).
function tcDuoCourt(saisie){
  var membres = String(saisie || '').split(/\s*[&\/]\s*/);
  if(membres.length !== 2) return null;
  var noms = membres.map(function(m){
    return m.replace(/,.*$/, '').split(/\s+/).filter(function(w){ return /\p{L}{2}/u.test(w) && w === w.toUpperCase(); }).join(' ');
  });
  return noms[0] && noms[1] ? noms[0] + ' & ' + noms[1] : null;
}

// Chemins candidats des portraits locaux des deux membres d'un duo : un
// tableau de deux listes (une par membre), ou null si ce n'est pas un duo.
function tcLocalPortraitDuoCandidates(nom){
  var membres = tcDuoMembres(nom);
  if(!membres) return null;
  var memeNom = nom.indexOf(',') !== -1;
  return membres.map(function(m){
    var c = tcLocalPortraitCandidates(m);
    // Quand les deux membres partagent le nom de famille, le fichier
    // « portrait-Nom.jpg » ne designe personne en particulier : s'en servir
    // afficherait DEUX FOIS la meme photo. On ne garde donc que le fichier
    // nomme « portrait-Nom, Prenom.jpg ».
    return (memeNom && c.length > 1) ? c.slice(1) : c;
  });
}

// Vignette d'une proposition de cineaste, pour la liste des demandes en
// attente. Jusqu'ici, cocher « Aucune photo disponible » voulait dire « pas de
// lien TMDB » et la demande s'affichait sans aucune image — alors que le
// portrait se trouvait peut-etre deja dans le depot. On le cherche donc,
// exactement comme le fait l'index une fois le cineaste accepte.
// Renvoie un <img> pret a inserer, ou null s'il n'y a rien a montrer.
function tcProposalPhotoImg(nomFamille, prenom, cheminTmdb, cls){
  var img = document.createElement('img');
  img.className = cls; img.alt = ''; img.loading = 'lazy';
  if(cheminTmdb){
    img.src = 'https://image.tmdb.org/t/p/w92' + cheminTmdb;
    img.onerror = function(){ img.remove(); };
    return img;
  }
  var nom = prenom ? (nomFamille + ', ' + prenom) : nomFamille;
  var candidats = (tcLocalPortraitDuoCandidates(nom) || [tcLocalPortraitCandidates(nom)])[0];
  if(!candidats || !candidats.length) return null;
  var reste = candidats.slice(1);
  img.src = candidats[0];
  img.onerror = function(){
    if(reste.length){ img.src = reste.shift(); return; }
    img.remove();
  };
  return img;
}

// Détecte une erreur Supabase due à une session expirée / non authentifiée
// (JWT expiré, refresh échoué, 401). Permet d'afficher un message dédié plutôt
// qu'une erreur générique quand le token expire pendant la saisie d'un formulaire.
function tcIsAuthError(err){
  if(!err) return false;
  var msg = err.message || String(err);
  var code = err.code || err.status || '';
  return /JWT|session|expired|invalid.*token|not.*authenticated|refresh.*token/i.test(msg)
    || code === 401 || code === '401' || code === 'PGRST301';
}

// Signale clairement une session expirée et invite à se reconnecter, sans perdre
// la saisie en cours (bannière fixe non intrusive de shared.js). Le texte saisi
// dans les formulaires n'est pas effacé : l'utilisateur peut se reconnecter dans
// un autre onglet puis réessayer.
function tcNotifyAuthExpired(){
  var msg = (typeof t === 'function') ? t('tc_session_expired')
    : 'Votre session a expiré. Reconnectez-vous pour enregistrer vos changements.';
  if(typeof tcShowBanner === 'function') tcShowBanner('tc-auth-expired', msg, '#b3261e');
  else alert(msg);
}

// ── ERREURS SUPABASE : PANNE ≠ RÉSULTAT VIDE ─────────────────────────────
// supabase-js ne REJETTE JAMAIS ses promesses. Une requête en échec (RLS,
// réseau, jeton expiré, 5xx) résout normalement, avec { data: null, error }.
// Un code qui ne lit que `data` confond donc « le serveur est en panne » et
// « il n'y a rien à afficher » — et affiche le second dans les deux cas.
// tcSbError transforme l'erreur en exception : impossible de l'ignorer.
function tcSbError(err, source){
  var e = new Error('[' + source + '] ' + ((err && err.message) || 'erreur Supabase'));
  e.tcSource = source;
  e.tcCode = err && err.code;
  return e;
}

// Charge la table "cineastes" en totalité (paginé, db.max_rows plafonne à 1000 lignes/requête)
// Les rattachements à un courant viennent de la table de liaison
// "cineaste_courant" (un lien par ligne : cineaste_id, courant_id, rang) et
// sont remis en forme ici, à l'arrivée, dans la propriété `courants` de
// chaque fiche — un tableau d'id rangés par rang croissant. Ils référencent
// la table "courants" (catalogue bilingue), voir tcLoadCourants/tcCourantLabel.
// `fbid` a ete retire : telecharge a chaque visite, il n'est lu NULLE PART
// dans le code. `url_facebook` aussi : il ne sert qu'a la fiche d'un
// cineaste, et est desormais charge a son ouverture (tcChargerLienFacebook).
// A eux deux ils representaient un tiers du catalogue transfere a chaque
// chargement de page, soit environ 1,3 Go par mois d'egress Supabase.
//
// DEUX LISTES DE COLONNES, ET C'EST VOULU.
//   — TC_CINEASTES_COLONNES nomme les propriétés d'une fiche TELLE QU'ELLE
//     ARRIVE DANS LE SITE, une fois remise en forme. C'est elle que lit
//     l'empreinte de relecture (tcEmpreinteCineastes, index.js) pour savoir si
//     quelque chose a changé depuis la dernière visite. `courants` y figure
//     comme une colonne ordinaire : le tableau [12, 7] se résume en « 12,7 »,
//     de sorte qu'un rattachement ajouté, retiré ou déplacé se voie — y
//     compris un cinquième, qu'aucune colonne ne saurait plus porter.
//   — TC_CINEASTES_SELECT est ce qu'on demande à PostgREST. Les deux
//     différaient déjà par `id`, jamais transféré ; elles diffèrent désormais
//     aussi par la forme des rattachements.
var TC_CINEASTES_COLONNES = 'nom,duo,naissance,deces,vivant,pays,pays2,pays3,photo_tmdb,courants';

// `cineaste_courant(courant_id,rang)` est une ressource IMBRIQUÉE : PostgREST
// suit la clé étrangère et renvoie les liens de chaque fiche dans la fiche
// elle-même, en un seul aller-retour et sans transporter d'identifiant de
// cinéaste. Le rang n'est pas trié ici par la base — une ressource imbriquée
// n'a pas d'ordre garanti — mais à l'arrivée, par tcLiensEnIds : l'ordre des
// rattachements est CHRONOLOGIQUE et ne souffre aucun aléa.
var TC_CINEASTES_SELECT = 'nom,duo,naissance,deces,vivant,pays,pays2,pays3,photo_tmdb,cineaste_courant(courant_id,rang)';

// ── LE REPLI DE BASCULE ──────────────────────────────────────────────────
// Tant que les quatre anciennes colonnes existent en base, ce fichier sait
// encore les lire. Il ne s'en sert QUE si la table de liaison manque à
// l'appel — script de création pas encore passé, ou relation pas encore vue
// par le cache de schéma de PostgREST. Sans ce repli, déployer les fichiers
// avant le script SQL viderait l'index entier ; avec lui, l'ordre des deux
// opérations n'a plus d'importance.
//
// IL NE SE DÉCLENCHE QUE SUR CETTE PANNE-LÀ. Une erreur de droits, une
// coupure réseau ou un plantage de la base continuent de remonter tels quels :
// un index vide doit se dire, et non se rattraper en douce avec des données
// d'une autre forme.
var TC_CINEASTES_SELECT_HERITE = 'nom,duo,naissance,deces,vivant,pays,pays2,pays3,photo_tmdb,courant,courant2,courant3,courant4';

// 42703 : la colonne n'existe pas. PGRST204 : PostgREST ne la connaît pas
// encore (cache de schéma). Même esprit que ci-dessus, pour le troisième pays
// de carrière, qui arrive par le même script que la table de liaison mais peut
// très bien être passé séparément.
function tcColonneAbsente(err, nom){
  var code = (err && (err.tcCode || err.code)) || '';
  var m = (err && err.message) || '';
  if(code === '42703' || code === 'PGRST204') return new RegExp('\\b' + nom + '\\b').test(m) || !m;
  return new RegExp('\\b' + nom + '\\b').test(m) && /(does not exist|schema cache|n'existe pas)/i.test(m);
}

// ── CE QUE LE SCHÉMA SAIT FAIRE, APPRIS À L'USAGE ────────────────────────
// Deux drapeaux, posés une seule fois chacun, à la première panne de schéma
// qui les concerne. Ils évitent de refaire un aller-retour perdu à chaque page
// de l'index : une fois su que la table de liaison ou la colonne manque, le
// select suivant ne les demande plus.
var _TC_SANS_LIAISON = false;
var _TC_SANS_PAYS3 = false;

function tcCineastesSelect(){
  var sel = _TC_SANS_LIAISON ? TC_CINEASTES_SELECT_HERITE : TC_CINEASTES_SELECT;
  return _TC_SANS_PAYS3 ? sel.replace('pays3,', '') : sel;
}

// 42P01 : la table n'existe pas. PGRST200 : la table existe mais PostgREST ne
// connaît pas encore la relation (cache de schéma). Le libellé est testé en
// dernier recours, pour les versions qui ne renvoient pas de code.
function tcLiaisonCourantsAbsente(err){
  var code = (err && (err.tcCode || err.code)) || '';
  if(code === '42P01' || code === 'PGRST200' || code === 'PGRST204') return true;
  var m = (err && err.message) || '';
  return /cineaste_courant/.test(m) && /(relationship|does not exist|schema cache|n'existe pas)/i.test(m);
}

// Les id d'une fiche, rangés par rang croissant, vides écartés.
// Le tri est STABLE sur le rang : deux liens ne peuvent pas partager un rang
// (contrainte d'unicité), mais une base à moitié migrée le pourrait, et deux
// rattachements ne doivent jamais changer de place d'un chargement à l'autre.
function tcLiensEnIds(liens){
  if(!Array.isArray(liens)) return [];
  return liens.map(function(l, i){ return { id: l && l.courant_id, rang: Number(l && l.rang) || 0, i: i }; })
    .sort(function(a, b){ return (a.rang - b.rang) || (a.i - b.i); })
    .map(function(l){ return l.id; })
    .filter(function(v){ return !!v; });
}

// Remet les liens en forme, fiche par fiche, et RETIRE la ressource imbriquée.
// Ce retrait n'est pas cosmétique : le cache local enregistre toutes les
// propriétés d'une fiche (tcCacheEncoder, index.js), et garder les objets
// bruts à côté du tableau d'id doublerait leur poids dans localStorage.
function tcMettreEnFormeLiens(rows){
  for(var i = 0; i < rows.length; i++){
    var r = rows[i];
    if(!r || r.cineaste_courant === undefined) continue;
    r.courants = tcLiensEnIds(r.cineaste_courant);
    delete r.cineaste_courant;
  }
  return rows;
}

// Une page de la table `cineastes`. Utilisee par les deux strategies ci-dessous.
function tcChargerPageCineastes(sbClient, debut, pageSize, essais){
  essais = essais || 0;
  return tcPageCineastesBrute(sbClient, tcCineastesSelect(), debut, pageSize)
    .then(tcMettreEnFormeLiens)
    .catch(function(err){
      // DEUX PANNES DE SCHÉMA, ET DEUX SEULEMENT, FONT UN NOUVEL ESSAI. Tout
      // le reste — droits, réseau, base en panne — remonte tel quel : un index
      // vide doit se dire, et non se rattraper en douce.
      var liaison = tcLiaisonCourantsAbsente(err);
      var colonne = !liaison && tcColonneAbsente(err, 'pays3');
      // Le compteur d'essais, et non l'état des drapeaux, est ce qui BORNE la
      // récursion. La nuance a son importance : les pages de l'index partent
      // toutes EN MÊME TEMPS (tcLoadAllCineastes), si bien qu'une page peut
      // très bien échouer sur une panne qu'une page voisine vient de signaler.
      // Son drapeau est alors déjà posé, et la refuser au motif qu'il l'est
      // reviendrait à punir la plus lente des quatre — ce qui vidait l'index
      // entier, sans que rien ne distingue cette panne-là d'une vraie.
      if((!liaison && !colonne) || essais >= 2) throw err;
      if(liaison) _TC_SANS_LIAISON = true;
      else _TC_SANS_PAYS3 = true;
      return tcChargerPageCineastes(sbClient, debut, pageSize, essais + 1);
    });
}

function tcPageCineastesBrute(sbClient, colonnes, debut, pageSize){
  return Promise.resolve(
    sbClient.from('cineastes').select(colonnes)
      .order('id', { ascending: true })
      .range(debut, debut + pageSize - 1)
  ).then(function(res){
    // Sans ce test, une panne renvoyait [] : l'index s'affichait vide, sans
    // bannière, sans retry, et le cache local valide était écrasé.
    if(res && res.error) throw tcSbError(res.error, 'cineastes');
    return res.data || [];
  });
}

// Repli : l'ancienne pagination, une page apres l'autre. N'est utilisee que si
// le comptage prealable echoue (droits, panne) ; elle reste correcte, juste
// plus lente. Cf. audit B-29, action A-038.
function tcLoadAllCineastesSequentiel(sbClient, offset, pageSize){
  return tcChargerPageCineastes(sbClient, offset, pageSize).then(function(rows){
    if(rows.length === pageSize){
      return tcLoadAllCineastesSequentiel(sbClient, offset + pageSize, pageSize)
        .then(function(more){ return rows.concat(more); });
    }
    return rows;
  });
}

// PostgREST plafonne chaque reponse a 1000 lignes : il faut donc plusieurs
// requetes pour les ~3300 cineastes. Elles etaient enchainees (chacune
// attendait la precedente), soit ~2,3 s d'attente pure. On demande desormais
// d'abord le NOMBRE de lignes (head:true = aucune donnee rapportee), puis on
// lance toutes les pages EN PARALLELE. Promise.all preserve l'ordre du
// tableau, donc l'ordre par id est conserve.
function tcLoadAllCineastes(sbClient, offset, pageSize){
  offset = offset || 0;
  pageSize = pageSize || 1000;
  return sbClient.from('cineastes').select('id', { count: 'exact', head: true })
    .then(function(r){
      return (r && !r.error && typeof r.count === 'number') ? r.count : null;
    }, function(){ return null; })
    .then(function(total){
      // Comptage indisponible : on retombe sur l'enchainement classique.
      if(total === null) return tcLoadAllCineastesSequentiel(sbClient, offset, pageSize);
      var pages = [];
      for(var debut = offset; debut < total; debut += pageSize){
        pages.push(tcChargerPageCineastes(sbClient, debut, pageSize));
      }
      if(!pages.length) return [];
      return Promise.all(pages).then(function(morceaux){
        var out = [];
        for(var i = 0; i < morceaux.length; i++) out = out.concat(morceaux[i]);
        return out;
      });
    });
}

// ── LE REPÈRE DE MODIFICATION ────────────────────────────────────────────
// Les listes du site (cinéastes, tops, soumissions) pèsent des centaines de
// kilo-octets et changent quelques fois par jour ; elles étaient pourtant
// relues en entier à chaque retour sur l'onglet, puis chaque minute. On
// demande désormais d'abord à la base une empreinte de chaque liste (fonction
// tc_reperes, une centaine d'octets) : identique, on garde ce qu'on a.
//
// Rend null si le repère est indisponible (panne, ou economie-donnees.sql pas
// encore exécuté). Null veut dire « je ne sais pas » : l'appelant relit alors
// tout, comme avant. Ne jamais l'interpréter comme « rien n'a changé ».
var _TC_SANS_REPERES = false;

function tcLireReperes(sbClient){
  if(_TC_SANS_REPERES || !sbClient) return Promise.resolve(null);
  return tcWithRetryTimeout(function(){ return sbClient.rpc('tc_reperes'); }, { retries: 0, timeoutMs: 5000 })
    .then(function(res){
      if(res && res.error){
        // PGRST202 : la fonction n'existe pas. Inutile de la redemander
        // jusqu'au prochain chargement de la page.
        if(res.error.code === 'PGRST202') _TC_SANS_REPERES = true;
        return null;
      }
      var r = res && res.data;
      return (r && r.cineastes && r.courants && r.tops && r.soumissions) ? r : null;
    }, function(){ return null; });
}

// ── CATALOGUE DES COURANTS (table de référence bilingue "courants") ──────
// Chargé une fois et mis en cache ; résolu en libellé FR/EN au moment de
// l'affichage (comme tcCountryLabel pour les pays), pour que le changement
// de langue en cours de session reste correct sans recharger les données.
var _TC_COURANTS_CACHE = null;

// `associes` : les courants associés à une catégorie (associations.sql). Tant
// que la colonne n'existe pas en base, on relit sans elle — le catalogue ne
// doit pas disparaître du site parce que le script n'est pas encore passé.
var _TC_SANS_ASSOCIES = false;
function tcLoadCourants(sbClient){
  var colonnes = 'id, nom_fr, nom_en, pays, annee_debut, annee_fin, type, adulte';
  return sbClient.from('courants').select(colonnes + (_TC_SANS_ASSOCIES ? '' : ', associes')).then(function(res){
    if(res && res.error && res.error.code === '42703' && !_TC_SANS_ASSOCIES){
      _TC_SANS_ASSOCIES = true;
      return tcLoadCourants(sbClient);
    }
    // Le garde-fou de loadData (« results[3] vaut null si le fetch a échoué »)
    // ne pouvait pas fonctionner : sur res.error on retournait [], qui est
    // truthy. Le repli sur l'ancien catalogue n'était jamais atteint.
    if(res && res.error) throw tcSbError(res.error, 'courants');
    var rows = res.data || [];
    // Catalogue vide = on ne remplace pas celui déjà en mémoire : sinon
    // libellés et drapeaux de courants disparaissent de tout le site.
    if(!rows.length) return rows;
    var map = {};
    rows.forEach(function(row){ map[row.id] = row; });
    _TC_COURANTS_CACHE = map;
    return rows;
  });
}

// Drapeau du courant (pays d'origine), même rendu que pour un cinéaste.
function tcCourantFlagHtml(id, cssClass){
  if(!id || !_TC_COURANTS_CACHE) return '';
  var row = _TC_COURANTS_CACHE[id];
  if(!row) return '';
  return tcFlagHtml(row.pays, cssClass);
}

// Période du courant : "1958–1964", "depuis 1958" (fin absente) ou '' si aucune année.
function tcCourantYears(id){
  if(!id || !_TC_COURANTS_CACHE) return '';
  var row = _TC_COURANTS_CACHE[id];
  if(!row || !row.annee_debut) return '';
  return row.annee_fin ? (row.annee_debut + '–' + row.annee_fin) : String(row.annee_debut);
}

function tcCourantLabel(id){
  if(!id || !_TC_COURANTS_CACHE) return '';
  var row = _TC_COURANTS_CACHE[id];
  if(!row) return '';
  var lang = 'fr';
  try{ lang = localStorage.getItem('tc-lang') || 'fr'; }catch(e){}
  return (lang === 'en' && row.nom_en) ? row.nom_en : row.nom_fr;
}

// ── LES CONTENUS SENSIBLES ───────────────────────────────────────────────
// Deux choses, sur ce site, ne paraissent que si le cinéphile l'a demandé :
// les entrées du catalogue cochées « Contenu sensible » en back-office
// (colonne `courants.adulte` — aujourd'hui la seule catégorie « CINEMA
// PORNOGRAPHIQUE ») et le drapeau du Troisième Reich (code pays « dr », voir
// tcFlagHtml dans flagsdata.js). Les deux sont MASQUÉS PAR DÉFAUT.
//
// CE QUI EST MASQUÉ, ET CE QUI NE L'EST PAS. L'entrée sensible disparaît de
// tout ce qui l'affiche de lui-même : étiquettes d'une fiche de cinéaste,
// frise du catalogue, sélecteurs, décomptes, liste des cinéastes rattachés.
// Elle n'est pas EFFACÉE pour autant — le rattachement reste en base, la fiche
// du cinéaste s'ouvre normalement, et le back-office continue de tout voir,
// puisque admin.js autorise les contenus sensibles dès son chargement. Le
// drapeau, lui, n'est pas retiré mais REMPLACÉ par une pastille neutre qui
// garde le pays en infobulle : l'information de carrière demeure, l'emblème
// non. Les alignements de drapeaux d'une fiche à l'autre restent donc les
// mêmes, là où un drapeau absent aurait eu l'air d'une donnée manquante.
//
// LE RÉGLAGE EST PERSONNEL ET VAUT PAR COMPTE : « Mon profil >
// Confidentialité », table `contributor_preferences`, colonne
// `contenus_sensibles`, décochée par défaut. Une table à part et non une
// colonne de `contributors`, dont la lecture est publique : ce que quelqu'un
// accepte de voir ne regarde que lui. Un visiteur non connecté n'a donc rien à
// décocher, et ne voit pas ces contenus.
//
// LE DÉFAUT EST « MASQUÉ », Y COMPRIS EN CAS DE PANNE. Tant que le profil
// n'est pas lu — page en cours de chargement, lecture échouée, colonne pas
// encore créée —, l'autorisation reste à false. C'est l'inverse du repli
// habituel de ce fichier : ailleurs, une panne de lecture ne doit rien faire
// disparaître ; ici, elle ne doit rien faire apparaître.
var _TC_SENSIBLE_OK = false;

function tcSensibleAutoriser(valeur){ _TC_SENSIBLE_OK = (valeur === true); }
function tcSensibleAutorise(){ return _TC_SENSIBLE_OK === true; }

// Lit le réglage du cinéphile connecté et le pose. Rend une promesse qui ne
// rejette jamais : l'appelant n'a rien à rattraper, puisque l'échec donne le
// même résultat que l'absence de réglage — masqué.
//
// AUCUN IDENTIFIANT À PASSER, et ce n'est pas un oubli : la politique de
// lecture de `contributor_preferences` ne laisse voir que sa propre ligne
// (contributor_id = tc_current_contributor_id()). Un `select` sans filtre
// rend donc au plus une ligne, celle de la personne connectée, et zéro pour un
// visiteur. Le site n'a ainsi pas besoin d'attendre d'avoir lu la fiche de
// cinéphile — qui arrive plus tard — pour savoir quoi masquer.
//
// LE RÉGLAGE EST LU AVANT LE PREMIER RENDU, et c'est tout l'enjeu : lu après,
// un contenu sensible paraîtrait le temps d'un battement chez quelqu'un qui a
// demandé à ne pas le voir. Dans l'autre sens l'erreur est bénigne — un
// contenu autorisé qui arrive avec un peu de retard.
function tcLirePreferenceSensible(sbClient){
  if(!sbClient || !sbClient.from) return Promise.resolve(false);
  return Promise.resolve(
    sbClient.from('contributor_preferences').select('contenus_sensibles').limit(1)
  ).then(function(res){
    var ligne = res && !res.error && res.data && res.data[0];
    var ok = !!(ligne && ligne.contenus_sensibles === true);
    tcSensibleAutoriser(ok);
    return ok;
  }).catch(function(){ tcSensibleAutoriser(false); return false; });
}

// Les codes pays dont le drapeau ne paraît pas sans autorisation. Une table
// plutôt qu'une comparaison écrite en dur : le jour où un second code s'y
// ajoute, il s'ajoute ici et nulle part ailleurs.
var TC_PAYS_SENSIBLES = { dr: true };
function tcPaysSensible(code){
  return !!(code && Object.prototype.hasOwnProperty.call(TC_PAYS_SENSIBLES, code));
}

// L'entrée du catalogue est-elle classée « contenu sensible » ? C'est la
// colonne booléenne `adulte` de la table « courants », posée par le
// back-office (Admin > Gestion des courants).
//
// REPLI SUR « TOUT PUBLIC ». Une colonne absente ou un catalogue venu du cache
// local d'une visite antérieure rendent `undefined` : l'entrée paraît alors
// comme une autre. Ce repli-là ne peut rien révéler d'une base plus ancienne —
// la colonne est chargée avec le catalogue depuis bien avant ce réglage — et
// il évite qu'une panne de lecture ne vide la frise.
function tcCourantAdulte(id){
  if(!id || !_TC_COURANTS_CACHE) return false;
  var row = _TC_COURANTS_CACHE[id];
  return !!(row && row.adulte);
}

// L'INFOBULLE D'UN DRAPEAU MASQUÉ. Le pays d'abord, la raison ensuite : sans
// elle, la pastille neutre passerait pour une image qui n'a pas chargé, et le
// visiteur n'aurait aucun moyen de savoir que le réglage existe.
function tcTitreDrapeauMasque(titre){
  return String(titre || '') + ' — ' + tcTexte('flag_masque', 'contenu sensible, masqué par défaut (Mon profil > Confidentialité)');
}

// Une entrée du catalogue paraît-elle ? SEUL POINT DE DÉCISION DU SITE : la
// frise, les sélecteurs, les décomptes et les étiquettes passent tous par lui,
// directement ou par tcCourantIds.
function tcCourantVisible(id){
  return tcSensibleAutorise() || !tcCourantAdulte(id);
}

// ── LE TEXTE DE PRÉSENTATION D'UNE ENTRÉE DU CATALOGUE ──────────────────
// Deux colonnes de la table « courants » : description_fr et description_en.
//
// ELLES NE SONT PAS CHARGÉES AVEC LE CATALOGUE (tcLoadCourants), ET C'EST
// VOLONTAIRE. À cent trente entrées de plusieurs phrases dans deux
// langues, cela ferait une bonne centaine de kilo-octets transférés à CHAQUE
// visite de N'IMPORTE QUELLE page, pour un texte qu'on ne lit qu'en ouvrant
// une fiche de courant. Le lien Facebook d'un cinéaste avait exactement ce
// défaut et a été sorti du catalogue pour la même raison (cf. le commentaire
// de TC_CINEASTES_COLONNES plus haut, et tcChargerLienFacebook dans index.js).
//
// On lit donc le texte à l'ouverture de la fiche, et une seule fois par
// entrée : le cache ci-dessous le garde pour le reste de la session.
var _TC_PRESENTATIONS = {};

// La bonne langue, avec repli sur l'autre : un texte en français vaut mieux
// qu'un blanc pour un visiteur anglophone, et réciproquement.
function tcPresentationLangue(row){
  if(!row) return '';
  var lang = 'fr';
  try{ lang = localStorage.getItem('tc-lang') || 'fr'; }catch(e){}
  var fr = (row.description_fr || '').trim();
  var en = (row.description_en || '').trim();
  return (lang === 'en') ? (en || fr) : (fr || en);
}

function tcPresentationCourant(sbClient, id){
  if(!id) return Promise.resolve('');
  if(_TC_PRESENTATIONS[id]) return Promise.resolve(tcPresentationLangue(_TC_PRESENTATIONS[id]));
  return Promise.resolve(
    sbClient.from('courants').select('description_fr, description_en').eq('id', id).maybeSingle()
  ).then(function(res){
    // Échec silencieux assumé, comme pour le lien Facebook : l'absence de ce
    // paragraphe ne mérite ni bannière ni journalisation, et la fiche reste
    // entièrement utilisable sans lui. On met tout de même la réponse vide en
    // cache, pour ne pas redemander la base à chaque réouverture.
    var row = (res && !res.error && res.data) ? res.data : { description_fr: null, description_en: null };
    _TC_PRESENTATIONS[id] = row;
    return tcPresentationLangue(row);
  }).catch(function(){ return ''; });
}

// Retourne les id de courants d'un cinéaste, dans l'ordre CHRONOLOGIQUE de la
// table de liaison, sans les vides et sans ce que le réglage « contenus
// sensibles » masque.
//
// AUCUN PLAFOND : la fiche en porte autant que la base en compte. Le
// cinquième rattachement d'une fiche sort d'ici comme les quatre premiers,
// sans que rien n'ait à changer chez les appelants.
//
// DEUX FORMES ACCEPTÉES, ET C'EST CE QUI REND LA BASCULE INDOLORE :
//   — `courants`, le tableau rangé par rang que pose tcMettreEnFormeLiens ;
//   — à défaut, les quatre anciennes colonnes, telles que les a gardées le
//     cache local d'une visite antérieure, ou telles que les rend le repli de
//     bascule quand la table de liaison manque à l'appel.
// Les vides sont écartés dans les deux cas — null, undefined ET 0, parce
// qu'un emplacement à zéro a existé en base — et les trous tolérés : une
// fiche dont seul le deuxième emplacement est rempli rend un rattachement, et
// non un vide suivi d'un rattachement.
function tcCourantIds(c){
  if(!c) return [];
  var ids = Array.isArray(c.courants)
    ? c.courants
    : [c.courant, c.courant2, c.courant3, c.courant4];
  return ids.filter(function(v){ return !!v && tcCourantVisible(v); });
}

// ── LES TYPES D'ENTRÉE DU CATALOGUE (table "courant_types") ──────────────
// « Courant » et « Catégorie » étaient deux valeurs écrites en dur dans une
// contrainte de la base : ajouter « École », « Collectif », « Studio »…
// imposait d'y toucher. Ce sont désormais les lignes d'une table, gérée
// depuis « Admin > Gestion des courants ».
//
// Chaque type déclare sa FAMILLE : 'courant' ou 'categorie'. C'est la
// famille — et elle seule — que lit le reste du site. Un type inventé demain
// se range donc d'un côté ou de l'autre sans qu'aucune autre ligne de code
// n'ait à le connaître.
//
// Le repli ci-dessous (TC_TYPES_DE_BASE) fait vivre la page même si la table
// n'est pas lisible : une panne réseau ne doit pas faire disparaître toutes
// les étiquettes du site.
var TC_TYPES_DE_BASE = {
  courant:   { cle: 'courant',   nom_fr: 'Courant cinématographique', nom_en: 'Film movement', famille: 'courant',   ordre: 10 },
  categorie: { cle: 'categorie', nom_fr: 'Catégorie',                 nom_en: 'Category',      famille: 'categorie', ordre: 20 }
};
var _TC_TYPES_CACHE = null;

function tcLoadCourantTypes(sbClient){
  return sbClient.from('courant_types').select('cle, nom_fr, nom_en, famille, ordre')
    .order('ordre', { ascending: true }).then(function(res){
      // Même règle que pour les courants : une panne ne remplace pas le
      // catalogue déjà en mémoire, et un catalogue vide n'efface rien.
      if(res && res.error) throw tcSbError(res.error, 'courant_types');
      var rows = res.data || [];
      if(!rows.length) return rows;
      var map = {};
      rows.forEach(function(row){ map[row.cle] = row; });
      _TC_TYPES_CACHE = map;
      return rows;
    });
}

// Les types connus, triés, sous forme de tableau. Sert aux listes
// déroulantes de l'administration.
function tcCourantTypesListe(){
  var src = _TC_TYPES_CACHE || TC_TYPES_DE_BASE;
  var out = [];
  for(var k in src){ if(Object.prototype.hasOwnProperty.call(src, k)) out.push(src[k]); }
  return out.sort(function(a, b){
    if((a.ordre || 0) !== (b.ordre || 0)) return (a.ordre || 0) - (b.ordre || 0);
    return String(a.nom_fr || '').localeCompare(String(b.nom_fr || ''));
  });
}

// Libellé affichable d'un type, dans la langue en cours.
function tcCourantTypeLabel(cle){
  var src = _TC_TYPES_CACHE || TC_TYPES_DE_BASE;
  var row = src[cle] || TC_TYPES_DE_BASE[cle];
  if(!row) return cle || '';
  var lang = 'fr';
  try{ lang = localStorage.getItem('tc-lang') || 'fr'; }catch(e){}
  return (lang === 'en' && row.nom_en) ? row.nom_en : row.nom_fr;
}

// Famille d'un type : 'courant' ou 'categorie'. Un type inconnu (table pas
// encore chargée, ligne supprimée entre-temps) est traité comme un courant,
// ce qui était déjà le comportement du site avant cette table.
function tcCourantTypeFamille(cle){
  var src = _TC_TYPES_CACHE || TC_TYPES_DE_BASE;
  var row = src[cle] || TC_TYPES_DE_BASE[cle];
  return (row && row.famille === 'categorie') ? 'categorie' : 'courant';
}

// Famille d'une entrée du catalogue, par son id : 'courant' (mouvement daté,
// école, collectif, studio…) ou 'categorie' (transversale, ex. Cinéma Bis,
// Cinéma d'animation). Défaut 'courant' si absent.
//
// Le nom de cette fonction n'a pas changé : tout le site l'appelle, et elle
// répond toujours la même chose pour les deux types d'origine.
function tcCourantType(id){
  if(!id || !_TC_COURANTS_CACHE) return 'courant';
  var row = _TC_COURANTS_CACHE[id];
  return row ? tcCourantTypeFamille(row.type) : 'courant';
}

// Le type EXACT d'une entrée (sa clé : 'ecole', 'studio'…), par opposition à
// sa famille. Utile là où l'on veut nommer précisément l'étiquette.
function tcCourantTypeCle(id){
  if(!id || !_TC_COURANTS_CACHE) return 'courant';
  var row = _TC_COURANTS_CACHE[id];
  return (row && row.type) || 'courant';
}

// ── FILMS « VUS MAIS NON CLASSÉS » ────────────────────────
// Un top peut comporter une partie SANS numérotation : des films vus, mais que
// le cinéphile n'a pas voulu classer. Un top entier peut être de cette nature,
// ou seulement une section placée après la partie numérotée.
//
// Ces films vivent dans le MÊME tableau « films » que les autres, marqués d'un
// drapeau « nc » et privés de « rang ». Ce choix est délibéré : toutes les
// statistiques du site parcourent « films » ou lisent « films.length ». Un
// second tableau aurait obligé à reprendre une quarantaine de calculs ; le
// drapeau les laisse tous justes sans y toucher, et les tops existants, qui
// n'ont pas de « nc », ne changent pas d'un iota.
//
// L'affichage, lui, les reconnaît au drapeau : pas de numéro, et un intertitre
// pour dire pourquoi.

// Ligne-repère écrite dans le texte brut, entre les deux parties. C'est elle qui
// permet aux éditeurs à une seule zone de texte (modification d'une soumission,
// back-office) de faire l'aller-retour sans rien perdre.
var TC_MARQUEUR_NC = '--- vus mais non classés ---';

// Reconnaît la ligne-repère, quelle que soit sa décoration (tirets, croisillons,
// crochets, guillemets) et dans les deux langues.
//
// Volontairement exigeante sur les MOTS : un simple « --- » collé au milieu
// d'une liste ne doit pas basculer la moitié du top en « non classé » à l'insu
// de la personne. Le site n'a donc jamais besoin qu'on la tape : la case à
// cocher des formulaires l'écrit, et les éditeurs la relisent.
function tcEstMarqueurNC(ligne){
  var s = String(ligne || '').trim();
  if(!s) return false;
  // On dépouille la décoration autour des mots.
  s = s.replace(/^[\s\-\u2013\u2014_=*#\[\(\u00ab"']+/, '')
       .replace(/[\s\-\u2013\u2014_=*#\]\)\u00bb"':.]+$/, '')
       .trim().toLowerCase().replace(/\s+/g, ' ');
  // Accents retirés : « non classés » s'écrit aussi « non classes ».
  if(s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s === 'vus mais non classes' || s === 'vu mais non classe'
      || s === 'sans classement' || s === 'hors classement'
      || s === 'non classes' || s === 'non classe'
      || s === 'seen but unranked' || s === 'unranked'
      || s === 'no ranking' || s === 'without ranking';
}

// Un film appartient-il à la partie non classée ?
function tcFilmNonClasse(f){ return !!(f && f.nc); }

// Faut-il poser l'intertitre devant ce film ? Oui devant le PREMIER film non
// classé de la liste. Un top entièrement non classé le porte donc aussi, en
// tête : c'est précisément ce qu'il y a à dire au lecteur.
function tcDoitPoserIntertitreNC(films, index){
  if(!films || !films[index] || !films[index].nc) return false;
  return !(index > 0 && films[index - 1] && films[index - 1].nc);
}

// Libellé de l'intertitre. Passe par tcTexte, donc utilisable aussi dans le
// back-office, qui ne charge pas i18n.js (A-066).
function tcLibelleNC(){
  return tcTexte('nc_intertitre', 'Vus mais non classés');
}

// L'intertitre en texte HTML, pour les listes construites par concaténation.
// Chaîne vide si ce film n'en demande pas.
function tcIntertitreNCHtml(films, index){
  if(!tcDoitPoserIntertitreNC(films, index)) return '';
  return '<li class="tc-nc-sep">' + escapeHtml(tcLibelleNC()) + '</li>';
}

// Le même intertitre, en élément, pour les listes construites noeud par noeud.
// Ne pose rien si ce film n'en demande pas.
function tcPoserIntertitreNC(listeEl, films, index){
  if(!listeEl || !tcDoitPoserIntertitreNC(films, index)) return;
  var li = document.createElement('li');
  li.className = 'tc-nc-sep';
  li.textContent = tcLibelleNC();
  listeEl.appendChild(li);
}

// Reconstruit le texte d'un top pour une zone de saisie : la partie numérotée,
// puis la ligne-repère, puis la partie non classée. Relire ce texte avec
// parseTopsBrut redonne le même tableau de films.
function tcFilmsVersTexte(films){
  var classes = [], nonClasses = [];
  (films || []).forEach(function(f){
    if(!f || !f.titre) return;
    var ligne = f.titre + (f.annee ? ' (' + f.annee + ')' : '');
    if(f.nc) nonClasses.push(ligne);
    else classes.push(ligne);
  });
  var lignes = classes.map(function(l, i){ return (i + 1) + '. ' + l; });
  if(nonClasses.length){
    lignes.push(TC_MARQUEUR_NC);
    lignes = lignes.concat(nonClasses);
  }
  return lignes.join('\n');
}

// Réunit la partie numérotée et la partie non classée saisies dans DEUX zones de
// texte séparées (la case à cocher des formulaires) en un seul texte brut, que
// parseTopsBrut sait relire. C'est ce texte qui part en base comme « raw_text » :
// la soumission se relit donc telle qu'elle a été saisie.
function tcTexteAvecNC(texteClasse, texteNonClasse){
  var a = String(texteClasse || '').trim();
  var b = String(texteNonClasse || '').trim();
  if(!b) return a;
  return (a ? a + '\n' : '') + TC_MARQUEUR_NC + '\n' + b;
}

// L'analyseur de listes collées.
//
// opts.sansClassement : tout le texte est non classé dès la première ligne,
// sans attendre la ligne-repère. Sert à analyser la zone de texte dédiée des
// formulaires. Sinon, c'est la ligne-repère rencontrée dans le texte qui fait
// basculer la lecture, pour tout ce qui suit.
function parseTopsBrut(texte, opts){
  var films = [];
  var rang = 0;
  // Lignes non vides que l'analyseur n'a pas su lire. Elles etaient
  // abandonnees sans un mot : si 8 lignes sur 10 etaient numerotees, le top
  // partait ampute de 2 films et personne ne s'en apercevait avant la
  // moderation. Cf. audit A-15.
  var ignorees = [];
  // Une annee doit rester plausible. « (9999) » etait accepte tel quel.
  var anneeMax = new Date().getFullYear() + 3;
  var sansClassement = !!(opts && opts.sansClassement);
  texte.split('\n').forEach(function(line){
    line = line.trim();
    if(!line) return;
    // La ligne-repère ne produit pas de film : elle change le mode de lecture.
    if(tcEstMarqueurNC(line)){ sansClassement = true; return; }
    var contenu;
    if(sansClassement){
      // Aucune numérotation attendue : toute ligne non vide est un film, et
      // aucune n'est donc « ignoree ». Un numéro ou une puce laissés par un
      // copier-coller sont simplement retirés du titre.
      contenu = line.replace(/^(?:\d+[\.\-\)]|[\-\u2013\u2014\u2022\*\u00b7])\s*/, '').trim();
      if(!contenu) return;
    } else {
      var m = line.match(/^(\d+)[\.\-\)]\s*(.+)$/);
      if(!m){ ignorees.push(line); return; }
      contenu = m[2].trim();
    }
    var annee = null;
    var anneeM = contenu.match(/\((\d{4})\)\s*$/);
    if(anneeM){
      var valeur = parseInt(anneeM[1], 10);
      if(valeur >= 1888 && valeur <= anneeMax){
        annee = valeur;
        contenu = contenu.slice(0, anneeM.index).trim();
      }
      // Hors bornes : on ne la retire pas du titre. Le film ressort alors
      // dans l'avertissement « N films sans annee », donc visiblement.
    }
    if(sansClassement){
      // Pas de « rang » : il n'aurait aucun sens ici, et son absence est ce qui
      // distingue ces films partout ailleurs.
      films.push({ titre: contenu, annee: annee, nc: true });
    } else {
      rang++;
      films.push({ rang: rang, titre: contenu, annee: annee });
    }
  });
  // Porte sur le tableau plutot que dans un objet enveloppe : aucun appelant
  // existant n'est casse, et JSON.stringify d'un tableau ignore cette
  // propriete, donc rien n'est ajoute aux soumissions envoyees en base.
  films.ignorees = ignorees;
  return films;
}

// Relit le texte d'un ÉDITEUR à une seule zone (modification d'une soumission
// déjà analysée, back-office). La numérotation y est FACULTATIVE : la personne
// retouche une liste déjà reconnue, et une ligne qu'elle ajoute sans numéro ne
// doit pas disparaître en silence. La ligne-repère fait basculer la suite dans
// la partie « vus mais non classés ».
//
// parseTopsBrut, lui, reste exigeant sur la numérotation : c'est ce qui lui
// permet de distinguer un film d'un commentaire dans une liste collée brute.
function tcRelireTexteEdite(texte){
  var films = [];
  var rang = 0;
  var nc = false;
  String(texte || '').split('\n').forEach(function(line){
    line = line.trim();
    if(!line) return;
    if(tcEstMarqueurNC(line)){ nc = true; return; }
    line = line.replace(/^\d+[\.\-\)\s]+/, '').trim();
    var am = line.match(/\((\d{4})\)\s*$/);
    var annee = am ? parseInt(am[1], 10) : null;
    var titre = line.replace(/\(\d{4}\)\s*$/, '').trim();
    if(nc){ films.push({ titre: titre, annee: annee, nc: true }); }
    else { rang++; films.push({ rang: rang, titre: titre, annee: annee }); }
  });
  return films;
}

// Message d'avertissement pour les lignes non reconnues par parseTopsBrut.
// Retourne une chaine vide s'il n'y en a aucune. Cf. audit A-15.
function tcMessageLignesIgnorees(films){
  var ign = films && films.ignorees;
  if(!ign || !ign.length) return '';
  // Les guillemets sont poses par i18n.js : « » en francais, “ ” en anglais.
  var apercu = ign.slice(0, 3).map(function(l){
    return l.length > 40 ? l.slice(0, 40) + '\u2026' : l;
  });
  if(typeof t === 'function') return t('mt_lignes_ignorees', [ign.length, apercu, ign.length > 3]);
  return ign.length + ' ligne(s) non reconnue(s) : ' + apercu.join(' / ');
}

function formatPresentation(text){
  var s=escapeHtml(text);
  s=s.replace(/\*\*([\s\S]+?)\*\*/g,'<strong>$1</strong>');
  s=s.replace(/\*([\s\S]+?)\*/g,'<em>$1</em>');
  s=s.replace(/__([\s\S]+?)__/g,'<u>$1</u>');
  s=s.replace(/\n/g,'<br>');
  return s;
}

// ── TEXTES TRADUITS, RESOLUS AU DERNIER MOMENT ────────────
// utils.js et shared.js sont charges AVANT i18n.js : la fonction t() n'existe
// pas encore quand ces fichiers s'executent. tcTexte ne va donc chercher la
// traduction qu'au moment de l'affichage.
//
// Le second argument est le texte francais. Il s'affiche si i18n.js est
// absent (c'est le cas du back-office depuis A-066) ou si la cle manque.
// Un message en francais vaut toujours mieux qu'un nom de cle (A-081).
//
// Cette fonction vit ici, et non dans shared.js, parce que l'ordre des
// balises <script> n'est pas le meme d'une page a l'autre : utils.js est
// charge avant shared.js sur submit.html et admin.html. utils.js reste ainsi
// utilisable seul, sans rien supposer de l'ordre de chargement.
//
// Attention : t() renvoie le NOM de la cle quand la traduction manque. Ce
// nom est une chaine, donc indiscernable d'un vrai texte par un simple test
// de type. C'est pourquoi la comparaison porte sur la cle elle-meme.
function tcTexte(cle, repli, arg){
  if(typeof t === 'function'){
    var v = t(cle, arg);
    if(v && v !== cle) return v;
  }
  return repli;
}

function friendlyError(err){
  if(!err) return tcTexte('err_generique','Une erreur est survenue.');
  var msg = err.message || String(err);
  if(/JWT|session|expired|invalid.*token/i.test(msg)) return tcTexte('err_session','Votre session a expiré. Merci de vous reconnecter.');
  if(/duplicate key|unique constraint/i.test(msg)) return tcTexte('err_doublon','Cette entrée existe déjà.');
  if(/Failed to fetch|NetworkError|network|fetch|timeout|délai/i.test(msg)) return tcTexte('err_reseau','Problème de connexion. Vérifiez votre réseau et réessayez.');
  // 42501 = « insufficient_privilege » cote Postgres. C'est l'erreur la plus
  // frequente d'un back-office Supabase, et son message ne contient pas
  // toujours les mots ci-dessous : on teste donc aussi le code (A-103).
  if(err.code === '42501' || /permission|RLS|policy|row-level security/i.test(msg))
    return tcTexte('err_non_autorise','Vos droits ne permettent pas cette action.');
  return tcTexte('err_generique_detail', 'Une erreur est survenue : ' + msg, msg);
}

// Détecte si une erreur est de nature réseau/timeout (donc rejouable),
// par opposition aux erreurs de permission RLS ou de validation qui ne
// doivent jamais être retentées automatiquement.
function tcIsTransientNetworkError(err){
  if(!err) return false;
  if(err.name==='AbortError'||err.name==='TC_TIMEOUT') return true;
  var msg = err.message || String(err);
  if(/permission|RLS|policy|row-level security|duplicate key|unique constraint|JWT|invalid.*token|validation/i.test(msg)) return false;
  return /Failed to fetch|NetworkError|network|fetch|timeout|délai|ECONNRESET|ETIMEDOUT/i.test(msg);
}

// fetch() avec timeout via AbortController + retry léger sur erreurs transitoires.
// opts accepte les options fetch standard ; timeoutMs (def. 12000) et retries (def. 2).
function tcFetchWithTimeout(url, opts){
  opts = opts || {};
  var timeoutMs = opts.timeoutMs || 12000;
  var retries = opts.retries !== undefined ? opts.retries : 2;
  var delays = [500, 1500];
  function attempt(n){
    var controller = new AbortController();
    var timer = setTimeout(function(){ controller.abort(); }, timeoutMs);
    var fetchOpts = {};
    for(var k in opts){ if(k!=='timeoutMs'&&k!=='retries') fetchOpts[k]=opts[k]; }
    fetchOpts.signal = controller.signal;
    return fetch(url, fetchOpts).then(function(res){
      clearTimeout(timer);
      return res;
    }).catch(function(err){
      clearTimeout(timer);
      if(err.name==='AbortError'){
        err = new Error('Délai de connexion dépassé pour ' + url);
        err.name = 'TC_TIMEOUT';
      }
      if(n < retries && tcIsTransientNetworkError(err)){
        return new Promise(function(resolve){ setTimeout(resolve, delays[n]||1500); }).then(function(){ return attempt(n+1); });
      }
      throw err;
    });
  }
  return attempt(0);
}

// Enveloppe une promesse Supabase (ou autre) avec un timeout, et retente
// automatiquement en cas d'échec réseau/timeout (pas pour les erreurs de
// permission/validation, qui échouent immédiatement).
// promiseFactory : fonction sans argument qui RETOURNE une promesse (pas la promesse elle-même,
// pour pouvoir la relancer proprement à chaque tentative).
function tcWithRetryTimeout(promiseFactory, opts){
  opts = opts || {};
  var timeoutMs = opts.timeoutMs || 15000;
  var retries = opts.retries !== undefined ? opts.retries : 2;
  var delays = [500, 1500];
  function attempt(n){
    var timeoutErr = new Error('Délai de connexion dépassé.');
    timeoutErr.name = 'TC_TIMEOUT';
    var timer;
    var timeoutPromise = new Promise(function(_, reject){
      timer = setTimeout(function(){ reject(timeoutErr); }, timeoutMs);
    });
    return Promise.race([promiseFactory(), timeoutPromise]).then(function(res){
      clearTimeout(timer);
      if(res && res.error && tcIsTransientNetworkError(res.error) && n < retries){
        return new Promise(function(resolve){ setTimeout(resolve, delays[n]||1500); }).then(function(){ return attempt(n+1); });
      }
      return res;
    }).catch(function(err){
      clearTimeout(timer);
      if(n < retries && tcIsTransientNetworkError(err)){
        return new Promise(function(resolve){ setTimeout(resolve, delays[n]||1500); }).then(function(){ return attempt(n+1); });
      }
      throw err;
    });
  }
  return attempt(0);
}

// URL assainie pour la journalisation des erreurs.
//
// `location.href` transmettait l'adresse complete, fragment et query string
// compris. Or le flux d'authentification Supabase de ce site est en mode
// `implicit` (index.js:101, submit.js:4) : les liens de reinitialisation de
// mot de passe et d'invitation reviennent sous la forme
//   submit.html#access_token=...&refresh_token=...&type=recovery
// Toute erreur JS survenant pendant que l'utilisateur est sur cette adresse
// ecrivait ces jetons en clair dans `error_logs`. Cf. audit A-09.
//
// Regle retenue :
//   - la query string est toujours retiree : aucune valeur de diagnostic. Les
//     seules observees a ce jour etaient des `fbclid` de pistage Facebook ;
//   - le fragment est conserve, car il porte le routage du site
//     (#/cineaste/...) et donc l'information la plus utile au diagnostic,
//     SAUF s'il contient un `=`, signature d'un couple cle=valeur, donc d'un
//     jeton. Sur les 87 lignes deja enregistrees, 71 ont un fragment et
//     aucune ne contient de `=` : la regle ne perd aucun diagnostic existant.
function tcSafeUrl(){
  try{
    var base = location.origin + location.pathname;
    var frag = String(location.hash || '');
    if(frag.indexOf('=') !== -1) frag = '#[fragment-retire]';
    return (base + frag).slice(0, 500);
  }catch(e){ return ''; }
}

// Colonnes de `contributors` lisibles par un compte connecte.
//
// La colonne `email` en est volontairement absente : plus aucun role client
// n'a le droit de la lire (cf. audit A-01). Un `select('*')` echouerait donc
// desormais avec « permission denied for column email » : on enumere.
//
// SI VOUS AJOUTEZ UNE COLONNE a la table et qu'elle doit etre lue par le
// site, il faut la declarer a DEUX endroits : ici, et dans le GRANT cote
// base. Dans cet ordre-la, jamais l'inverse : une colonne demandee ici mais
// non accordee en base fait echouer toute la requete.
var TC_CONTRIB_COLONNES = 'id,name,display_name,auth_id,created_at,cineaste_coeur,cineaste_autres,film_coeur,film_autres,presentation,avatar_url,json_name,is_admin,can_validate_courants,last_seen_at';

// ── UNE SESSION D'INVITE EN EST-ELLE UNE ? ────────────────────
//
// Le Jeu du photogramme ouvre une session ANONYME pour qui veut jouer sans
// compte (cf. photogramme.js, section 4 bis). Supabase range cette session
// au meme endroit que les autres : les trois pages du site la retrouvent
// donc telle quelle, et croiraient avoir affaire a un cinephile connecte.
//
// ELLES N'EN ONT PAS. Un invite n'a ni tops, ni profil, ni soumissions, ni
// back-office : hors du jeu, il est un visiteur ordinaire, et chaque page
// le traite comme tel en appelant ceci.
//
// Accepte indifferemment une session ou l'utilisateur qu'elle porte.
function tcEstInvite(sessionOuUser){
  if(!sessionOuUser) return false;
  var u = sessionOuUser.user || sessionOuUser;
  return !!(u && u.is_anonymous);
}

// ── LE JOURNAL DES CONNEXIONS ─────────────────────────────────
// Une visite de plus pour le cinéphile connecté. Les trois pages du site
// l'appellent une fois, au moment où elles reconnaissent le compte.
//
// POURQUOI UNE TABLE, ET PAS UN SIMPLE COMPTEUR. `contributors.last_seen_at`
// existait déjà, mais il est ÉCRASÉ à chaque visite : il dit quand quelqu'un
// est venu la dernière fois, jamais combien de fois il est venu. L'historique
// d'avant l'installation de ce journal est donc perdu pour de bon — personne
// ne peut le reconstituer. Le compte part de zéro le jour de l'installation,
// et il est juste pour toujours ensuite.
//
// CE N'EST PAS UN COMPTEUR DE PAGES VUES. C'est la base qui decide s'il
// s'agit d'une visite neuve ou de la suite de la précédente (une demi-heure
// d'écart) : recharger une page dix fois de suite ne vaut qu'une connexion,
// et revenir le soir en vaut une seconde.
//
// ÉCHEC SILENCIEUX, TOUJOURS. Visiteur non connecté, fonction SQL pas encore
// installée, réseau coupé : rien ne doit remonter à l'écran. Compter les
// visites est un agrément de back-office, ce n'est pas le service rendu au
// visiteur — il ne doit jamais en voir l'ombre d'un message.
function tcJournalConnexion(sbClient){
  try{
    if(!sbClient || !sbClient.rpc) return;
    sbClient.rpc('tc_journal_connexion').then(function(){}, function(){});
  }catch(e){ /* rien : un agrément ne casse jamais une page */ }
}

// Envoi best-effort des erreurs JS vers la table Supabase `error_logs`.
// Ne doit jamais lancer d'exception ni bloquer l'UI : échecs ignorés silencieusement.
function tcReportErrorToSupabase(message, stack){
  try{
    if(typeof TC_SUPABASE_URL==='undefined'||typeof TC_SUPABASE_KEY==='undefined') return;
    // Timeout via AbortController : un envoi best-effort ne doit jamais rester
    // suspendu indéfiniment (réseau figé) et laisser une requête en attente.
    var _ctrl = new AbortController();
    var _timer = setTimeout(function(){ _ctrl.abort(); }, 8000);
    fetch(TC_SUPABASE_URL + '/rest/v1/error_logs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': TC_SUPABASE_KEY,
        'Authorization': 'Bearer ' + TC_SUPABASE_KEY
      },
      body: JSON.stringify({
        message: String(message || '').slice(0, 2000),
        stack: String(stack || '').slice(0, 4000),
        url: tcSafeUrl(),
        user_agent: String(navigator.userAgent || '').slice(0, 400)
      }),
      signal: _ctrl.signal
    }).then(function(){ clearTimeout(_timer); }).catch(function(){ clearTimeout(_timer); });
  }catch(e){}
}

document.addEventListener('click',function(e){
  if(!e.target.closest('.autocomplete-wrap')){
    document.querySelectorAll('.autocomplete-dropdown.visible').forEach(function(dd){
      dd.classList.remove('visible');
      var inp=dd.parentElement&&dd.parentElement.querySelector('[role="combobox"]');
      if(inp){inp.setAttribute('aria-expanded','false');inp.removeAttribute('aria-activedescendant');}
    });
  }
});

function createAutocomplete(config){
  var inputId=config.inputId,dropdownId=config.dropdownId;
  var getItems=config.getItems,onSelect=config.onSelect;
  var minChars=config.minChars!==undefined?config.minChars:2;
  var maxItems=config.maxItems||(typeof TC_AUTOCOMPLETE_MAX!=='undefined'?TC_AUTOCOMPLETE_MAX:12);
  var _idx=-1;
  var _debounceTimer=null;
  function inp(){return document.getElementById(inputId);}
  function dd(){return document.getElementById(dropdownId);}
  function renderDebounced(){
    clearTimeout(_debounceTimer);
    _debounceTimer=setTimeout(render,130);
  }
  function render(){
    var el=inp(),dr=dd();if(!el||!dr)return;
    var q=normStr(el.value.trim());_idx=-1;
    if(q.length<minChars){dr.classList.remove('visible');dr.innerHTML='';el.setAttribute('aria-expanded','false');return;}
    var res=getItems().filter(function(n){return normStr(n).indexOf(q)!==-1;}).slice(0,maxItems);
    if(!res.length){dr.classList.remove('visible');dr.innerHTML='';el.setAttribute('aria-expanded','false');return;}
    dr.innerHTML='';
    res.forEach(function(nom,i){
      var ni=normStr(nom),at=ni.indexOf(q);
      var div=document.createElement('div');
      div.className='autocomplete-item';div.setAttribute('role','option');
      div.setAttribute('id',dropdownId+'-o'+i);div.setAttribute('aria-selected','false');
      div.setAttribute('data-nom',nom);
      div.appendChild(document.createTextNode(nom.slice(0,at)));
      var b=document.createElement('b');b.textContent=nom.slice(at,at+q.length);div.appendChild(b);
      div.appendChild(document.createTextNode(nom.slice(at+q.length)));
      div.addEventListener('mousedown',function(e){e.preventDefault();select(this.getAttribute('data-nom'));});
      dr.appendChild(div);
    });
    dr.classList.add('visible');el.setAttribute('aria-expanded','true');
  }
  function select(nom){
    var el=inp(),dr=dd();
    if(el)el.value=nom;
    if(dr){dr.classList.remove('visible');dr.innerHTML='';}
    if(el){el.setAttribute('aria-expanded','false');el.removeAttribute('aria-activedescendant');}
    _idx=-1;onSelect(nom);
  }
  function key(e){
    var el=inp(),dr=dd();var items=dr?dr.querySelectorAll('.autocomplete-item'):[];
    if(e.key==='ArrowDown'){e.preventDefault();_idx=Math.min(_idx+1,items.length-1);upd(items);}
    else if(e.key==='ArrowUp'){e.preventDefault();_idx=Math.max(_idx-1,0);upd(items);}
    else if(e.key==='Enter'&&_idx>=0){e.preventDefault();select(items[_idx].getAttribute('data-nom'));}
    else if(e.key==='Escape'){if(dr){dr.classList.remove('visible');}if(el){el.setAttribute('aria-expanded','false');}  _idx=-1;}
  }
  function upd(items){
    var el=inp();
    items.forEach(function(it,i){
      it.classList.toggle('selected',i===_idx);
      it.setAttribute('aria-selected',i===_idx?'true':'false');
    });
    if(_idx>=0&&el){
      el.setAttribute('aria-activedescendant',dropdownId+'-o'+_idx);
      if(items[_idx])items[_idx].scrollIntoView({block:'nearest'});
    }
    else if(el)el.removeAttribute('aria-activedescendant');
  }
  function setup(){
    var el=inp(),dr=dd();if(!el||!dr)return;
    el.setAttribute('role','combobox');el.setAttribute('aria-autocomplete','list');
    el.setAttribute('aria-expanded','false');el.setAttribute('aria-haspopup','listbox');
    el.setAttribute('aria-controls',dropdownId);dr.setAttribute('role','listbox');
    el.addEventListener('input',renderDebounced);el.addEventListener('keydown',key);
  }
  if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',setup);}else{setup();}
  return {select:select,render:render};
}

// ── ACCESSIBILITE ────────────────────────────────────────────────────────
// Rend activable au clavier un element qui n'est ni <button> ni <a href>.
// Sans cela, la tabulation ne s'y arrete pas et Entree n'y fait rien : les
// lignes de l'index, les lettres de l'alphabet et les cartes de cinephiles
// etaient donc inaccessibles a qui n'utilise pas de souris.
//   el      : l'element a rendre activable
//   action  : fonction executee au clic ou a l'appui sur Entree/Espace
//   libelle : ce que le lecteur d'ecran annonce (facultatif)
// Cf. audit B-01, action A-001.
function tcRendreActivable(el, action, libelle){
  if(!el || typeof action !== 'function') return;
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  if(libelle) el.setAttribute('aria-label', libelle);
  el.addEventListener('click', action);
  el.addEventListener('keydown', function(e){
    if(e.key === 'Enter' || e.key === ' '){
      e.preventDefault(); // empeche Espace de faire defiler la page
      action();
    }
  });
}

// Annonce un message aux lecteurs d'ecran, sans rien afficher a l'ecran.
// Le texte est depose dans la region #tc-annonces (aria-live="polite"), que
// les lecteurs d'ecran relisent des qu'elle change. Sans cela, un changement
// de liste ou une banniere d'erreur passaient totalement inapercus.
// Cf. audit B-07, action A-031.
function tcAnnoncer(msg){
  var el = document.getElementById('tc-annonces');
  if(!el || !msg) return;
  // Re-deposer un texte identique ne declenche aucune annonce : on vide
  // d'abord, puis on ecrit au tick suivant.
  el.textContent = '';
  setTimeout(function(){ el.textContent = msg; }, 50);
}

// Met en sommeil l'arriere-plan pendant qu'une fiche est ouverte.
// ATTENTION : #fiche-overlay est lui-meme A L'INTERIEUR de #main-wrapper.
// Poser `inert` sur main-wrapper rendrait donc la fiche elle-meme
// inutilisable au clavier. On neutralise uniquement les FRERES de la fiche.
function tcFondInerte(actif){
  var mw = document.getElementById('main-wrapper');
  var ov = document.getElementById('fiche-overlay');
  if(!mw) return;
  var enfants = mw.children;
  for(var i = 0; i < enfants.length; i++){
    if(enfants[i] === ov) continue;
    if(actif){
      enfants[i].setAttribute('inert', '');
      enfants[i].setAttribute('aria-hidden', 'true');
    } else {
      enfants[i].removeAttribute('inert');
      enfants[i].removeAttribute('aria-hidden');
    }
  }
}

// ── BARRE DE BOUTONS PARCOURUE AUX FLECHES ───────────────────────────────
// Rendre les 26 lettres de l'alphabet focalisables une par une obligerait a
// appuyer 26 fois sur Tab pour atteindre la liste. Le motif standard est
// le « tabindex glissant » : la barre entiere ne compte que pour UN arret
// de tabulation, et on circule a l'interieur avec les fleches.
function tcBarreRovingMaj(bar, actif){
  if(!bar) return;
  var items = bar.querySelectorAll('[role="button"]');
  if(!items.length) return;
  if(!actif) actif = items[0];
  for(var i = 0; i < items.length; i++){
    items[i].setAttribute('tabindex', items[i] === actif ? '0' : '-1');
  }
}

// Le role et le libelle de la barre sont poses dans le HTML (data-i18n-aria),
// pour qu'ils suivent le changement de langue : cette fonction ne s'occupe
// que du deplacement au clavier.
function tcBarreRoving(bar){
  if(!bar) return;
  if(bar._tcRoving) return;   // un seul ecouteur, meme si la barre est reconstruite
  bar._tcRoving = true;
  bar.addEventListener('keydown', function(e){
    var pas = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    var estPas = Object.prototype.hasOwnProperty.call(pas, e.key);
    if(!estPas && e.key !== 'Home' && e.key !== 'End') return;
    var items = [].slice.call(bar.querySelectorAll('[role="button"]'));
    var i = items.indexOf(document.activeElement);
    if(i === -1) return;
    e.preventDefault();
    var j;
    if(e.key === 'Home') j = 0;
    else if(e.key === 'End') j = items.length - 1;
    else j = (i + pas[e.key] + items.length) % items.length;
    tcBarreRovingMaj(bar, items[j]);
    items[j].focus();
  });
}

// ── LE DERNIER CHOIX D'UN MENU DÉROULANT ──────────────────────────────────
// Deux cent soixante-dix pays, cent cinquante courants : les menus les plus
// longs du site portent déjà un groupe « Les plus utilisés » en tête, qui se
// lit sur l'index. Celui-là répond à « qu'est-ce qu'on met d'habitude ? », pas
// à « qu'est-ce que je viens de mettre ? » — et la saisie, elle, se fait par
// séries : huit cinéastes japonais d'affilée, puis six néo-réalistes.
//
// D'où cette seconde ligne, posée AU-DESSUS de la première : les derniers
// choix réellement enregistrés pour ce genre de champ, dans ce navigateur.
//
// TROIS ÉLÉMENTS AU PLUS, DU PLUS RÉCENT AU PLUS ANCIEN. Il n'y en a eu qu'un
// longtemps, pour que le haut du menu ne bouge jamais ; mais la saisie se fait
// par séries ENTRELACÉES — on alterne deux ou trois courants sur une dizaine
// de fiches — et un seul souvenir renvoyait sans cesse aux groupes du dessous.
// Trois, c'est la série courante sans que le menu devienne mouvant : le choix
// le plus récent reste toujours la première ligne, à la même place.
//
// UNE SEULE CLEF, COMPATIBLE AVEC L'ANCIENNE. La pile est enregistrée dans la
// clef qui portait déjà le dernier choix, les identifiants séparés par des
// virgules : un navigateur qui n'a mémorisé qu'une valeur la relit donc telle
// quelle, et personne ne perd son souvenir au passage. Ni les identifiants de
// courants (des nombres) ni les codes pays (deux lettres) ne contiennent de
// virgule.
//
// DEUX GENRES, PAS PLUS : 'pays' et 'courant'. Les quatre emplacements d'une
// fiche partagent donc la même mémoire, comme les deux pays de carrière — ce
// qu'on vient de saisir dans l'emplacement 1 est précisément ce qu'on cherche
// dans l'emplacement 2.
//
// Le stockage peut manquer (navigation privée, quota atteint, réglages du
// navigateur) : lecture et écriture échouent alors en silence et le menu s'en
// tient à ses groupes habituels. Aucun champ ne dépend de cette mémoire pour
// fonctionner, et rien n'en sort jamais vers la base.
var TC_DERNIER_PREFIXE = 'tc-dernier-';
var TC_DERNIERS_MAX = 3;

// Les derniers choix, du plus récent au plus ancien, sans doublon et sans
// trou. `max` permet d'en demander moins (un sélecteur de pays n'en affiche
// toujours qu'un seul).
function tcDerniersChoix(genre, max){
  var brut;
  try { brut = localStorage.getItem(TC_DERNIER_PREFIXE + genre) || ''; }
  catch(e){ return []; }
  var vus = {};
  var liste = [];
  brut.split(',').forEach(function(v){
    var val = String(v).trim();
    if(!val || vus[val]) return;
    vus[val] = true;
    liste.push(val);
  });
  return liste.slice(0, max || TC_DERNIERS_MAX);
}

function tcDernierChoix(genre){
  return tcDerniersChoix(genre, 1)[0] || '';
}

// « — emplacement vide — » et « — » ne sont pas des choix : les mémoriser
// mettrait une ligne vide en tête du menu suivant.
//
// Un choix déjà dans la pile n'en crée pas un second : il remonte en tête.
function tcMemoriserChoix(genre, valeur){
  if(!valeur) return;
  var val = String(valeur);
  var liste = tcDerniersChoix(genre, TC_DERNIERS_MAX).filter(function(v){ return v !== val; });
  liste.unshift(val);
  try { localStorage.setItem(TC_DERNIER_PREFIXE + genre, liste.slice(0, TC_DERNIERS_MAX).join(',')); }
  catch(e){}
}

// Mémorise le choix d'un <select> à chaque changement. Posé une seule fois par
// élément : les menus de l'admin sont reconstruits à chaque rendu de fiche, et
// un écouteur de plus à chaque passage finirait par en compter des dizaines.
function tcSuivreChoix(sel, genre){
  if(!sel || sel._tcSuiviChoix) return;
  sel._tcSuiviChoix = true;
  sel.addEventListener('change', function(){ tcMemoriserChoix(genre, sel.value); });
}
