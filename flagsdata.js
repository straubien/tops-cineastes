// Données partagées pour les drapeaux des fiches cinéastes (+ admin)
//
// CE QUE DIT UN DRAPEAU. Sur une fiche de cinéaste, le ou les drapeaux
// indiquent le PAYS DE CARRIÈRE — le cinéma dans lequel l'œuvre s'est faite —
// et non la nationalité de la personne. Les deux coïncident souvent, pas
// toujours : Sirk a fait carrière aux États-Unis, Tarkovski a terminé la
// sienne en Suède. C'est pour cela qu'une fiche peut en porter DEUX
// (colonnes pays et pays2) : deux carrières distinctes, pas deux passeports.
// Le libellé de l'interface et l'infobulle disent « pays de carrière », et
// tcFlagHtml accepte un préfixe d'infobulle pour l'écrire.
//
// Sur une entrée du catalogue des courants, en revanche, le drapeau désigne
// le pays du courant lui-même : là, aucun préfixe n'est passé.
//
// - Codes ISO 3166-1 alpha-2 (minuscules) : pays existants, drapeau résolu via flagsapi.com
// - Codes historiques (majuscules) : pays/entités disparus, drapeau auto-hébergé dans /flags
//
// TC_COUNTRIES : liste affichée dans le sélecteur admin (code, libellé FR)
// TC_HISTORIC_FLAGS : codes historiques → chemin de l'image locale
// tcFlagUrl(code) : retourne l'URL du drapeau pour un code donné, ou null
// tcFlagHtml(code, opts) : retourne le HTML <img> du drapeau, ou '' si code vide/inconnu

var TC_HISTORIC_FLAGS = {
  'cs':  'flags/cs.png',
  'dd':  'flags/dd.png',
  'dr':  'flags/dr.png',
  'su':  'flags/su.png',
  'yu':  'flags/yu.png',
};

var TC_HISTORIC_LABELS = {
  'cs':  'Tchécoslovaquie',
  'dd':  'RDA',
  'dr':  'Troisième Reich',
  'su':  'URSS',
  'yu':  'Yougoslavie',
};

// Liste des pays ISO 3166-1 alpha-2 courants, libellés en français
var TC_ISO_COUNTRIES = {
  'af':'Afghanistan','za':'Afrique du Sud','al':'Albanie','dz':'Algérie','de':'Allemagne',
  'ad':'Andorre','ao':'Angola','sa':'Arabie saoudite','ar':'Argentine','am':'Arménie',
  'au':'Australie','at':'Autriche','az':'Azerbaïdjan','bs':'Bahamas','bh':'Bahreïn',
  'bd':'Bangladesh','be':'Belgique','bz':'Belize','bj':'Bénin','bt':'Bhoutan',
  'by':'Biélorussie','mm':'Birmanie','bo':'Bolivie','ba':'Bosnie-Herzégovine','bw':'Botswana',
  'br':'Brésil','bn':'Brunei','bg':'Bulgarie','bf':'Burkina Faso','bi':'Burundi',
  'kh':'Cambodge','cm':'Cameroun','ca':'Canada','cv':'Cap-Vert','cl':'Chili',
  'cn':'Chine','cy':'Chypre','co':'Colombie','km':'Comores','cg':'Congo',
  'cd':'Congo (RD)','kr':'Corée du Sud','kp':'Corée du Nord','cr':'Costa Rica','ci':'Côte d’Ivoire',
  'hr':'Croatie','cu':'Cuba','dk':'Danemark','dj':'Djibouti','eg':'Égypte',
  'ae':'Émirats arabes unis','ec':'Équateur','er':'Érythrée','es':'Espagne','ee':'Estonie',
  'us':'États-Unis','et':'Éthiopie','fi':'Finlande','fr':'France','ga':'Gabon',
  'gm':'Gambie','ge':'Géorgie','gh':'Ghana','gr':'Grèce','gt':'Guatemala',
  'gn':'Guinée','gw':'Guinée-Bissau','gq':'Guinée équatoriale','gy':'Guyana','ht':'Haïti',
  'hk':'Hong Kong','hn':'Honduras','hu':'Hongrie','in':'Inde','id':'Indonésie','iq':'Irak',
  'ir':'Iran','ie':'Irlande','is':'Islande','il':'Israël','it':'Italie',
  'jm':'Jamaïque','jp':'Japon','jo':'Jordanie','kz':'Kazakhstan','ke':'Kenya',
  'kg':'Kirghizistan','kw':'Koweït','la':'Laos','ls':'Lesotho','lv':'Lettonie',
  'lb':'Liban','lr':'Libéria','ly':'Libye','li':'Liechtenstein','lt':'Lituanie',
  'lu':'Luxembourg','mk':'Macédoine du Nord','mg':'Madagascar','my':'Malaisie','mw':'Malawi',
  'mv':'Maldives','ml':'Mali','mt':'Malte','ma':'Maroc','mu':'Maurice',
  'mr':'Mauritanie','mx':'Mexique','md':'Moldavie','mc':'Monaco','mn':'Mongolie',
  'me':'Monténégro','mz':'Mozambique','na':'Namibie','np':'Népal','ni':'Nicaragua',
  'ne':'Niger','ng':'Nigeria','no':'Norvège','nz':'Nouvelle-Zélande','om':'Oman',
  'ug':'Ouganda','uz':'Ouzbékistan','pk':'Pakistan','ps':'Palestine','pa':'Panama','pg':'Papouasie-Nouvelle-Guinée',
  'py':'Paraguay','nl':'Pays-Bas','pe':'Pérou','ph':'Philippines','pl':'Pologne',
  'pt':'Portugal','qa':'Qatar','do':'République dominicaine','cz':'République tchèque','ro':'Roumanie',
  'gb':'Royaume-Uni','ru':'Russie','rw':'Rwanda','sn':'Sénégal','rs':'Serbie',
  'sg':'Singapour','sk':'Slovaquie','si':'Slovénie','so':'Somalie','sd':'Soudan',
  'lk':'Sri Lanka','se':'Suède','ch':'Suisse','sr':'Suriname','sy':'Syrie',
  'tj':'Tadjikistan','tw':'Taïwan','tz':'Tanzanie','td':'Tchad','th':'Thaïlande',
  'tg':'Togo','tn':'Tunisie','tm':'Turkménistan','tr':'Turquie','ua':'Ukraine',
  'uy':'Uruguay','ve':'Venezuela','vn':'Vietnam','ye':'Yémen','zm':'Zambie',
  'zw':'Zimbabwe'
};

// Construit la liste complète { code, label, group } pour le sélecteur admin,
// triée alphabétiquement par libellé au sein de chaque groupe.
// Mémoïsée : TC_ISO_COUNTRIES/TC_HISTORIC_LABELS ne changent pas en cours de
// session, alors que cette fonction est appelée à chaque cinéaste affiché
// dans l'onglet "Drapeaux" de l'admin (jusqu'à 2x par ligne) — sans cache,
// retrier ~270 entrées à chaque appel gelait la page pendant une recherche.
var _tcCountrySelectOptionsCache = null;
function tcCountrySelectOptions(){
  if(_tcCountrySelectOptionsCache) return _tcCountrySelectOptionsCache;
  var iso = Object.keys(TC_ISO_COUNTRIES).map(function(code){
    return { code: code, label: TC_ISO_COUNTRIES[code], group: 'iso' };
  }).sort(function(a,b){ return a.label.localeCompare(b.label,'fr'); });
  var historic = Object.keys(TC_HISTORIC_LABELS).map(function(code){
    return { code: code, label: TC_HISTORIC_LABELS[code], group: 'historic' };
  }).sort(function(a,b){ return a.label.localeCompare(b.label,'fr'); });
  _tcCountrySelectOptionsCache = { iso: iso, historic: historic };
  return _tcCountrySelectOptionsCache;
}

function tcIsHistoricCode(code){
  return !!code && Object.prototype.hasOwnProperty.call(TC_HISTORIC_FLAGS, code);
}

function tcFlagUrl(code){
  if(!code) return null;
  if(tcIsHistoricCode(code)) return TC_HISTORIC_FLAGS[code];
  if(TC_ISO_COUNTRIES[code]) return 'https://flagsapi.com/' + code.toUpperCase() + '/flat/64.png';
  return null;
}

function tcCountryLabel(code){
  if(!code) return '';
  if(tcIsHistoricCode(code)) return TC_HISTORIC_LABELS[code];
  return TC_ISO_COUNTRIES[code] || code;
}

// Génère le HTML <img> du drapeau pour un code donné (ou '' si absent/inconnu)
//
// `titrePrefixe` (facultatif) est écrit devant le nom du pays dans l'infobulle
// ET dans le texte de remplacement : « Pays de carrière : Japon ». On le passe
// pour le drapeau d'un CINÉASTE, où le pays demande à être qualifié, et on
// l'omet pour celui d'un courant, où le pays se suffit à lui-même.
function tcFlagHtml(code, cssClass, titrePrefixe){
  var url = tcFlagUrl(code);
  if(!url) return '';
  var label = tcCountryLabel(code);
  var titre = titrePrefixe ? (titrePrefixe + ' : ' + label) : label;
  var cls = cssClass || 'tc-flag';

  // ── DRAPEAU SENSIBLE : LA PASTILLE NEUTRE ──────────────────────────────
  // Un seul code est concerné à ce jour — « dr », le Troisième Reich (cf.
  // TC_PAYS_SENSIBLES dans utils.js). L'emblème ne paraît que si le cinéphile
  // a coché « Contenus sensibles » dans son profil ; sinon il est REMPLACÉ,
  // et non retiré, par un carré neutre de même gabarit. Le pays reste dans
  // l'infobulle et dans le texte de remplacement : l'information de carrière
  // ne se perd pas, et la fiche n'a pas l'air d'une fiche sans drapeau.
  //
  // LE DÉFAUT EST « MASQUÉ », Y COMPRIS SANS utils.js. Une page qui
  // chargerait ce fichier seul n'a pas de quoi lire l'autorisation : la
  // pastille vaut alors mieux que l'emblème.
  if(typeof tcPaysSensible === 'function' && tcPaysSensible(code)
     && !(typeof tcSensibleAutorise === 'function' && tcSensibleAutorise())){
    var titreM = (typeof tcTitreDrapeauMasque === 'function') ? tcTitreDrapeauMasque(titre) : titre;
    // La classe de contexte donne le gabarit (40 px sur une fiche, 22 px dans
    // un portrait…), « tc-flag-masque » l'aspect : une seule règle CSS couvre
    // ainsi tous les emplacements, sans en énumérer les préfixes.
    return '<span class="'+cls+' tc-flag-masque" role="img"'
      + ' aria-label="'+escapeHtml(titreM)+'" title="'+escapeHtml(titreM)+'"></span>';
  }

  if(tcIsHistoricCode(code)) cls += ' ' + cls + '-historic';
  return '<img class="'+cls+'" src="'+url+'" alt="'+escapeHtml(titre)+'" title="'+escapeHtml(titre)+'" loading="lazy">';
}
