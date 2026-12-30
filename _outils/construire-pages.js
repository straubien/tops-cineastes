// ---------------------------------------------------------------------------
//  FABRIQUE LES PAGES LISIBLES PAR LES MOTEURS DE RECHERCHE
//
//  Le site est assemblé dans le navigateur, derrière des ancres (« #cineaste/… »).
//  Google ignore ce qui suit un « # » : il ne voyait donc qu'UNE page. Ce script
//  écrit, à chaque mise en ligne, une vraie page par cinéaste et par courant,
//  les listes qui y mènent, et le plan du site (sitemap.xml).
//
//  RIEN DE TOUT CELA N'EST DANS LE DÉPÔT : les pages sont écrites dans _site/,
//  le dossier que GitHub publie. Elles se refont seules, chaque nuit et à
//  chaque envoi (.github/workflows/publier-le-site.yml).
//
//  Lancer à la main, une fois le site construit par Jekyll dans _site/ :
//      node _outils/construire-pages.js
//
//  CE QUI N'Y FIGURE PAS, EXPRÈS : le nom des cinéphiles, leurs commentaires et
//  les contenus sensibles (tcCourantAdulte). Les pages ne donnent que des
//  totaux : un pseudo ne devient pas trouvable dans Google à cause d'elles.
// ---------------------------------------------------------------------------
const fs = require('node:fs');
const path = require('node:path');
const { charger } = require('../_tests/_charger.js');

const RACINE = path.join(__dirname, '..');
const site = charger('flagsdata.js', 'utils.js', 'config.js');
const esc = site.escapeHtml;

const ADRESSE = 'https://topscineastes.com/';
const NOM_DU_SITE = 'TOPS / CINÉASTES';
const FILMS_MAX = 30;

// ── LECTURE DE LA BASE ──────────────────────────────────────────
// Les tops pèsent plusieurs mégaoctets : on les lit UNE fois par jour, et les
// publications suivantes reprennent la copie (conservée par GitHub Actions).
async function lireTable(table, colonnes, ordre){
  const lignes = [];
  const pas = 1000;                       // plafond de Supabase par réponse
  for(let debut = 0; ; debut += pas){
    const url = (process.env.TC_SUPABASE_URL || site.TC_SUPABASE_URL) + '/rest/v1/' + table
      + '?select=' + encodeURIComponent(colonnes) + '&order=' + ordre + '&limit=' + pas + '&offset=' + debut;
    let page = null, erreur = null;
    for(let essai = 0; essai < 3 && !page; essai++){
      if(essai) await new Promise(function(r){ setTimeout(r, 2000 * essai); });
      try{
        const rep = await fetch(url, {
          headers: { apikey: site.TC_SUPABASE_KEY, Authorization: 'Bearer ' + site.TC_SUPABASE_KEY },
          signal: AbortSignal.timeout(30000)
        });
        if(!rep.ok) throw new Error('réponse ' + rep.status + ' ' + (await rep.text()).slice(0, 200));
        page = await rep.json();
      }catch(e){ erreur = e; }
    }
    if(!page) throw new Error('Lecture de « ' + table + ' » impossible : ' + erreur.message);
    lignes.push(...page);
    if(page.length < pas) return lignes;
  }
}

async function lireBase(){
  const [cineastes, liens, courants, types, alias, tops] = await Promise.all([
    lireTable('cineastes', 'id,nom,duo,naissance,deces,pays,pays2,pays3,photo_tmdb', 'id'),
    lireTable('cineaste_courant', 'cineaste_id,courant_id,rang', 'cineaste_id,rang,courant_id'),
    lireTable('courants', 'id,nom_fr,pays,annee_debut,annee_fin,type,adulte,description_fr', 'id'),
    lireTable('courant_types', 'cle,nom_fr', 'cle'),
    lireTable('film_title_aliases', 'titre_fr,titre_en', 'id'),
    lireTable('tops', 'cineaste_nom,films,published_at', 'id')
  ]);
  if(!cineastes.length || !tops.length) throw new Error('La base a répondu, mais sans cinéastes ou sans tops.');
  return { cineastes, liens, courants, types, alias, tops };
}

async function obtenirDonnees(fichier, relire){
  const jour = new Date().toISOString().slice(0, 10);
  let copie = null;
  try{ copie = JSON.parse(fs.readFileSync(fichier, 'utf8')); }catch(e){ /* première fois */ }
  if(copie && copie.jour === jour && !relire) return copie.donnees;
  try{
    const donnees = await lireBase();
    fs.mkdirSync(path.dirname(fichier), { recursive: true });
    fs.writeFileSync(fichier, JSON.stringify({ jour, donnees }));
    return donnees;
  }catch(e){
    // Une panne de la base ne doit ni vider le site de ses pages, ni empêcher
    // de publier : on reprend la dernière copie. Sans copie, on s'arrête, et
    // GitHub laisse en ligne la version précédente.
    if(!copie) throw e;
    console.warn('::warning::Base illisible, pages refaites avec la copie du ' + copie.jour + '. ' + e.message);
    return copie.donnees;
  }
}

// ── NOMS, DATES, ADRESSES ───────────────────────────────────────
// « BRESSON, Robert » → « Robert BRESSON » : l'ordre dans lequel on cherche.
function nomNaturel(nom){
  const nu = site.tcNomNu(nom);
  const i = nu.indexOf(',');
  if(i === -1) return nu.trim();
  return (nu.slice(i + 1).trim() + ' ' + nu.slice(0, i).trim()).replace(/(['’]) /g, '$1');
}

function enAdresse(texte){
  return site.normStr(String(texte)).replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Une adresse par élément, jamais deux fois la même. Le suffixe d'un homonyme
// reste dans l'adresse : elle ne change donc pas quand l'autre fiche apparaît.
function attribuerAdresses(elements, texte){
  const prises = new Set(['index']);
  elements.slice().sort(function(a, b){ return a.id - b.id; }).forEach(function(e){
    const base = enAdresse(texte(e)) || String(e.id);
    e.adresse = prises.has(base) ? base + '-' + e.id : base;
    prises.add(e.adresse);
  });
}

function adresseDuNom(nom){
  const suffixe = site.tcSuffixeHomonyme(nom);
  return nomNaturel(nom) + (suffixe ? ' ' + suffixe : '');
}

function dates(c){
  function une(n, d){
    if(!n) return '';
    return d ? n + '–' + d : String(n);
  }
  if(!Array.isArray(c.naissance)) return une(c.naissance, c.deces);
  const deces = Array.isArray(c.deces) ? c.deces : [];
  const deux = [0, 1].map(function(i){ return une(c.naissance[i], deces[i]); });
  return deux[0] || deux[1] ? (deux[0] || '?') + ' / ' + (deux[1] || '?') : '';
}

function initiale(nom){
  const l = site.normStr(nom).charAt(0);
  return /[a-z]/.test(l) ? l : '0';
}

// ── LES FILMS LES PLUS CITÉS ────────────────────────────────────
// Un même film s'écrit de dix façons d'un top à l'autre : « L'argent »,
// « L’Argent », « Kids (***) », « Vertigo », « Sueurs froides - Vertigo »,
// « Vertigo (Sueurs froides) », « Un condamné… ou Le vent souffle où il veut ».
//
// LES TITRES DOUBLES SERVENT DE DICTIONNAIRE : qui a écrit « Sueurs froides -
// Vertigo » nous apprend que les deux n'en font qu'un, et les tops qui ne
// portent que l'un ou l'autre se rejoignent. Trois garde-fous :
//   — un titre n'est coupé que si l'un de ses morceaux existe aussi seul chez
//     ce cinéaste (« Vivre ou mourir » reste entier) ;
//   — deux titres cités séparément dans un même top sont deux films ;
//   — le même titre à plus de trois ans d'écart aussi (« L'homme qui en savait
//     trop », 1934 et 1956).
function titrePropre(titre){
  let s = String(titre || '').trim(), avant;
  do { avant = s; s = s.replace(/\s+[([][^()[\]]*[)\]]\s*$/, '').trim(); } while(s !== avant);
  return s;
}

function cleTitre(titre){
  const mots = site.normStr(titre).replace(/œ/g, 'oe').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return mots.replace(/^(le|la|les|l|un|une|the|a|an) (?=.)/, '').replace(/ /g, '') || titre;
}

function plusFrequent(comptes){
  return Array.from(comptes).sort(function(a, b){
    return b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'fr');
  }).map(function(e){ return e[0]; })[0];
}

function compter(comptes, valeur){ comptes.set(valeur, (comptes.get(valeur) || 0) + 1); }

const RE_COUPE = /\s+[-–—/]\s+|,?\s+ou\s+/i;
const RE_NUMERO = /^(vol|part|chap|[eé]pisode|saison|season|segment|\d|[ivx]+$)/i;

// Les films d'un top : titre affichable, clef, année, et les autres titres que
// la même ligne donne au film.
function lireTitres(top, seuls){
  const lignes = [];
  (top.films || []).forEach(function(f){
    const propre = titrePropre(f && f.titre);
    if(!propre) return;
    const ligne = { titre: propre, cle: cleTitre(propre), autres: [], annee: parseInt(f.annee, 10) || null,
      premier: !f.nc && f.rang === 1, rang: f.nc ? null : f.rang };
    const m = propre.match(RE_COUPE);
    if(m){
      const debut = propre.slice(0, m.index).trim(), fin = propre.slice(m.index + m[0].length).trim();
      if(debut && fin && !RE_NUMERO.test(fin) && (seuls.has(cleTitre(debut)) || seuls.has(cleTitre(fin)))){
        ligne.double = !/ou/i.test(m[0]);
        ligne.titre = debut; ligne.cle = cleTitre(debut); ligne.autres.push(cleTitre(fin));
      }
    }
    const entre = String(f.titre).trim().slice(propre.length).match(/[([]([^()[\]]+)[)\]]/);
    if(entre && seuls.has(cleTitre(entre[1]))) ligne.autres.push(cleTitre(entre[1]));
    lignes.push(ligne);
  });
  return lignes;
}

function anneesProches(a, b){ return !a || !b || Math.abs(a - b) <= 3; }

function filmsCites(tops, alias){
  const seuls = new Set();
  tops.forEach(function(t){ (t.films || []).forEach(function(f){ seuls.add(cleTitre(titrePropre(f && f.titre))); }); });
  const listes = tops.map(function(t){ return lireTitres(t, seuls); });

  // Réunir les clefs qui désignent le même film.
  const chef = new Map();
  function groupe(cle){ let c = cle; while(chef.has(c)) c = chef.get(c); return c; }
  function distincts(a, b){
    return listes.some(function(lignes){
      return lignes.some(function(x){
        return groupe(x.cle) === a && lignes.some(function(y){
          return groupe(y.cle) === b && anneesProches(x.annee, y.annee);
        });
      });
    });
  }
  function reunir(x, y){
    const a = groupe(x), b = groupe(y);
    if(a !== b && !distincts(a, b)) chef.set(b, a);
  }
  listes.forEach(function(lignes){
    lignes.forEach(function(l){
      l.autres.forEach(function(autre){ reunir(l.cle, autre); });
      if(alias.has(l.cle)) reunir(alias.get(l.cle), l.cle);
    });
  });

  // Quel titre est le français ? Celui qu'on écrit devant dans « Cris et
  // chuchotements - Viskningar och rop », ou que donne la table des traductions.
  const francais = new Map();
  function voter(cle, voix){ francais.set(cle, (francais.get(cle) || 0) + voix); }
  listes.forEach(function(lignes){
    lignes.forEach(function(l){ if(l.double){ voter(l.cle, 1); voter(l.autres[0], -1); } });
  });
  new Set(alias.values()).forEach(function(cle){ if(chef.has(cle) || francais.has(cle) || seuls.has(cle)) voter(cle, 1000); });

  // Dans chaque groupe, un film par période : les années qui se suivent de près
  // n'en font qu'un, et les lignes sans année vont au plus cité.
  const groupes = new Map();
  listes.forEach(function(lignes, top){
    lignes.forEach(function(l){
      const g = groupe(l.cle);
      if(!groupes.has(g)) groupes.set(g, []);
      groupes.get(g).push(Object.assign({ top }, l));
    });
  });
  const films = [];
  groupes.forEach(function(lignes){
    const paquets = [];
    lignes.filter(function(l){ return l.annee; }).sort(function(a, b){ return a.annee - b.annee; }).forEach(function(l){
      const dernier = paquets[paquets.length - 1];
      if(dernier && l.annee - dernier[dernier.length - 1].annee <= 3) dernier.push(l); else paquets.push([l]);
    });
    if(!paquets.length) paquets.push([]);
    const gros = paquets.reduce(function(a, b){ return b.length > a.length ? b : a; });
    lignes.forEach(function(l){ if(!l.annee) gros.push(l); });
    paquets.forEach(function(p){
      const parCle = new Map(), annees = new Map(), vus = new Map();
      p.forEach(function(l){
        if(!parCle.has(l.cle)) parCle.set(l.cle, []);
        parCle.get(l.cle).push(l.titre);
        if(l.annee) compter(annees, l.annee);
        if(!vus.has(l.top)) vus.set(l.top, l);     // un film ne compte qu'une fois par top
      });
      // Le titre français d'abord, s'il est connu ; sinon le plus employé. Puis
      // l'autre : on cherche un film sous l'un ou sous l'autre.
      const cles = Array.from(parCle.keys()).sort(function(a, b){
        return parCle.get(b).length - parCle.get(a).length || a.localeCompare(b, 'fr');
      });
      const fr = cles.filter(function(c){ return francais.get(c) > 0; }).sort(function(a, b){ return francais.get(b) - francais.get(a); })[0];
      const premiere = fr || cles[0];
      const seconde = cles.filter(function(c){ return c !== premiere && (!fr || !(francais.get(c) > 0)); })[0];
      const ecrire = function(cle){
        const n = new Map();
        parCle.get(cle).forEach(function(x){ compter(n, x); });
        return plusFrequent(n);
      };
      const rangs = Array.from(vus.values()).map(function(l){ return l.rang; }).filter(Boolean);
      films.push({ titre: ecrire(premiere), autre: seconde ? ecrire(seconde) : null, annee: plusFrequent(annees) || null, citations: vus.size,
        premiers: Array.from(vus.values()).filter(function(l){ return l.premier; }).length,
        rangMoyen: rangs.length ? rangs.reduce(function(a, b){ return a + b; }, 0) / rangs.length : Infinity });
    });
  });

  return films.sort(function(a, b){
    if(a.citations !== b.citations) return b.citations - a.citations;
    if(a.rangMoyen !== b.rangMoyen) return a.rangMoyen < b.rangMoyen ? -1 : 1;
    return a.titre.localeCompare(b.titre, 'fr');
  });
}

// ── ASSEMBLAGE DES DONNÉES ──────────────────────────────────────
function preparer(donnees, collections){
  const alias = new Map();
  donnees.alias.forEach(function(a){
    if(a.titre_fr && a.titre_en) alias.set(cleTitre(a.titre_en), cleTitre(a.titre_fr));
  });

  const topsPar = new Map();
  function ajouter(nom, top){ if(!topsPar.has(nom)) topsPar.set(nom, []); topsPar.get(nom).push(top); }
  donnees.tops.forEach(function(t){ ajouter(t.cineaste_nom, t); });
  collections.forEach(function(c){
    c.tops.forEach(function(t){ if(t && t.cineaste) ajouter(t.cineaste, t); });
  });

  const types = new Map(donnees.types.map(function(t){ return [t.cle, t.nom_fr]; }));
  const courants = donnees.courants.filter(function(c){ return !c.adulte; });
  attribuerAdresses(courants, function(c){ return c.nom_fr; });
  const courantPar = new Map(courants.map(function(c){
    c.typeNom = types.get(c.type) || 'Courant';
    c.membres = [];
    return [c.id, c];
  }));

  const cineastes = donnees.cineastes;
  attribuerAdresses(cineastes, function(c){ return adresseDuNom(c.nom); });
  const cineastePar = new Map(cineastes.map(function(c){
    const tops = (topsPar.get(c.nom) || []).filter(function(t){ return (t.films || []).length; });
    c.affiche = nomNaturel(c.nom);
    c.dates = dates(c);
    c.nbTops = tops.length;
    c.films = filmsCites(tops, alias);
    c.maj = tops.map(function(t){ return t.published_at || ''; }).sort().pop() || '';
    c.courants = [];
    return [c.id, c];
  }));
  donnees.liens.slice().sort(function(a, b){ return a.rang - b.rang; }).forEach(function(l){
    const c = cineastePar.get(l.cineaste_id), k = courantPar.get(l.courant_id);
    if(c && k){ c.courants.push(k); k.membres.push(c); }
  });

  cineastes.sort(function(a, b){ return site.tcComparerNoms(a.nom, b.nom); });
  courants.sort(function(a, b){ return a.nom_fr.localeCompare(b.nom_fr, 'fr'); });
  courants.forEach(function(k){ k.membres.sort(function(a, b){ return site.tcComparerNoms(a.nom, b.nom); }); });
  // Sans aucun top, une page n'aurait rien à dire : Google la tiendrait pour vide.
  return { publies: cineastes.filter(function(c){ return c.films.length; }),
           courants: courants.filter(function(k){ return k.membres.length; }) };
}

// ── LES PAGES ───────────────────────────────────────────────────
// L'en-tête est repris de la page des mentions légales : une entrée ajoutée au
// menu là-bas se retrouve ici sans rien changer.
function lireEntete(sortie){
  const page = fs.readFileSync(path.join(sortie, 'mentions-legales.html'), 'utf8');
  const m = page.match(/<header class="header">[\s\S]*?<\/header>/);
  if(!m) throw new Error('En-tête introuvable dans mentions-legales.html');
  return m[0].replace(/href="(?!https?:|#|\/)/g, 'href="../');
}

function pluriel(n, mot){ return n + ' ' + mot + (n > 1 ? 's' : ''); }

function raccourcir(texte, max){
  const s = String(texte).replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  if(s.length <= max) return s;
  return s.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[\s,;:.]+$/, '') + '…';
}

function gabarit(p, ctx){
  const v = '?v=' + ctx.version;
  const image = p.image || ADRESSE + 'og-image-3.png';
  return `<!DOCTYPE html>
<html lang="fr" class="tc-entre">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' https://gc.zgo.at; style-src 'self'; font-src 'self'; img-src 'self' data: https://image.tmdb.org https://topscineastes.goatcounter.com; connect-src 'self' https://topscineastes.goatcounter.com; base-uri 'self'; form-action 'self';">
<title>${esc(p.titre)} — ${NOM_DU_SITE}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${ADRESSE}${p.chemin}">
<meta property="og:title" content="${esc(p.titre)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${ADRESSE}${p.chemin}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NOM_DU_SITE}">
<meta property="og:locale" content="fr_FR">
<meta name="twitter:card" content="${p.image ? 'summary' : 'summary_large_image'}">
<script src="../shared.js${v}"></script>
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<link rel="stylesheet" href="../style.css${v}">
<link rel="stylesheet" href="../pages.css${v}">
</head>
<body>
${ctx.entete}
<main class="doc${p.large ? ' page-large' : ''}">
${p.corps}
</main>
<footer class="doc-pied">
  <a href="../cineastes/">Tous les cinéastes</a>
  <span class="doc-pied-sep" aria-hidden="true">&middot;</span>
  <a href="../courants/">Courants</a>
  <span class="doc-pied-sep" aria-hidden="true">&middot;</span>
  <a href="../confidentialite.html">Confidentialité</a>
  <span class="doc-pied-sep" aria-hidden="true">&middot;</span>
  <a href="../mentions-legales.html">Mentions légales</a>
</footer>
<script defer src="../contact.js${v}"></script>
<script data-goatcounter="https://topscineastes.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</body>
</html>
`;
}

function lienCineaste(c){
  const nom = esc(c.affiche);
  const suite = c.dates ? ' <span class="doc-precision">' + esc(c.dates) + '</span>' : '';
  return (c.films.length ? '<a href="../cineastes/' + c.adresse + '.html">' + nom + '</a>' : nom) + suite;
}

function pageCineaste(c){
  const pays = [c.pays, c.pays2, c.pays3].filter(Boolean).map(function(p){ return site.tcCountryLabel(p); });
  const photo = [].concat(c.photo_tmdb || []).filter(function(f){ return /^\/[\w.-]+$/.test(f || ''); })[0];
  const cites = c.films.slice(0, 3).map(function(f){ return f.titre; }).join(', ');
  const reste = c.films.length - FILMS_MAX;
  const sousTitre = [c.dates, pays.join(', ')].filter(Boolean).join(' · ');
  return {
    chemin: 'cineastes/' + c.adresse + '.html',
    titre: c.affiche + (c.homonyme && c.dates ? ' (' + c.dates + ')' : '') + ' : films préférés des cinéphiles',
    description: raccourcir('Les films de ' + c.affiche + (c.dates ? ' (' + c.dates + ')' : '')
      + ' les plus cités par les cinéphiles : ' + cites + '. ' + pluriel(c.nbTops, 'top') + ' à consulter.', 160),
    image: photo ? 'https://image.tmdb.org/t/p/w500' + photo : null,
    maj: c.maj,
    corps: `<a class="doc-retour" href="index-${initiale(c.nom)}.html">&#8592; Tous les cinéastes</a>
${photo ? '<img class="page-portrait" src="https://image.tmdb.org/t/p/w185' + photo + '" alt="" width="120" height="180">\n' : ''}<h1>${esc(c.affiche)}</h1>
<div class="doc-date">${esc(sousTitre)}</div>
${c.courants.length ? '<p>' + c.courants.map(function(k){ return '<a href="../courants/' + k.adresse + '.html">' + esc(k.nom_fr) + '</a>'; }).join(' · ') + '</p>\n' : ''}<p><a class="page-bouton" href="../index.html#cineaste/${encodeURIComponent(c.nom).replace(/'/g, '%27')}">${c.nbTops > 1 ? 'Voir les ' + c.nbTops + ' tops' : 'Voir le top'} dans l’index</a></p>
<h2>Les films les plus cités</h2>
<ol>
${c.films.slice(0, FILMS_MAX).map(function(f){
    return '<li><strong>' + esc(f.titre) + '</strong>' + (f.autre ? ' / ' + esc(f.autre) : '') + (f.annee ? ' (' + esc(f.annee) + ')' : '')
      + ' <span class="doc-precision">' + pluriel(f.citations, 'top')
      + (f.premiers ? ', n° 1 dans ' + f.premiers : '') + '</span></li>';
  }).join('\n')}
</ol>
${reste > 0 ? '<p class="doc-precision">Et ' + (reste > 1 ? reste + ' autres titres.' : '1 autre titre.') + '</p>\n' : ''}`
  };
}

function anneesDuCourant(k){
  return k.annee_debut ? (k.annee_fin ? k.annee_debut + '–' + k.annee_fin : 'depuis ' + k.annee_debut) : '';
}

function pageCourant(k){
  const annees = anneesDuCourant(k);
  const texte = (k.description_fr || '').trim();
  const sousTitre = [k.typeNom, annees, k.pays ? site.tcCountryLabel(k.pays) : ''].filter(Boolean).join(' · ');
  return {
    chemin: 'courants/' + k.adresse + '.html',
    titre: k.nom_fr + (annees ? ' (' + annees + ')' : '') + ' : cinéastes et films',
    description: raccourcir(texte || k.nom_fr + ' : ' + k.membres.map(function(c){ return c.affiche; }).join(', '), 160),
    maj: '',
    corps: `<a class="doc-retour" href="./">&#8592; Tous les courants</a>
<h1>${esc(k.nom_fr)}</h1>
<div class="doc-date">${esc(sousTitre)}</div>
${texte ? '<p>' + site.formatPresentation(texte) + '</p>\n' : ''}<h2>${pluriel(k.membres.length, 'cinéaste')}</h2>
<ul class="page-liste">
${k.membres.map(function(c){ return '<li>' + lienCineaste(c) + '</li>'; }).join('\n')}
</ul>`
  };
}

// Le haut des trois sortes de listes : le lien « Plan du site » du pied de page
// y mène, et les deux onglets font passer des cinéastes aux courants.
function hautDePlan(titre, ici, publies, courants){
  const onglet = function(cle, adresse, nom, n){
    return '<a href="' + adresse + '"' + (cle === ici ? ' class="actif" aria-current="true"' : '') + '>' + nom
      + ' <span class="page-nombre">' + n + '</span></a>';
  };
  return '<a class="doc-retour" href="../index.html#' + (ici === 'courants' ? 'statistiques' : 'index') + '">&#8592; Retour au site</a>\n'
    + '<p class="page-surtitre">Plan du site</p>\n<h1>' + titre + '</h1>\n<nav class="page-onglets" aria-label="Plan du site">'
    + onglet('cineastes', '../cineastes/', 'Cinéastes', publies.length)
    + onglet('courants', '../courants/', 'Courants et catégories', courants.length) + '</nav>\n';
}

function vignette(c){
  const photo = [].concat(c.photo_tmdb || []).filter(function(f){ return /^\/[\w.-]+$/.test(f || ''); })[0];
  return '<li><a href="' + c.adresse + '.html"><span class="page-vignette">'
    + (photo ? '<img src="https://image.tmdb.org/t/p/w185' + photo + '" alt="" width="185" height="278" loading="lazy">' : '')
    + '</span>' + esc(c.affiche) + '</a><span class="doc-precision">' + pluriel(c.nbTops, 'top') + '</span></li>';
}

// « Société de production » → « Sociétés de production »
function typeAuPluriel(nom){ return nom.replace(/^[^\s]*[^\sxs](?=\s|$)/, '$&s'); }

function pagesListes(publies, courants){
  const lettres = Array.from(new Set(publies.map(function(c){ return initiale(c.nom); }))).sort();
  const ecrireLettre = function(l){ return l === '0' ? '#' : l.toUpperCase(); };
  const alphabet = function(ici){
    return '<nav class="page-alphabet" aria-label="Cinéastes par initiale">' + lettres.map(function(l){
      const nom = ecrireLettre(l);
      return l === ici ? '<strong aria-current="page">' + nom + '</strong>' : '<a href="index-' + l + '.html">' + nom + '</a>';
    }).join(' ') + '</nav>';
  };
  const pages = lettres.map(function(l, i){
    const ceux = publies.filter(function(c){ return initiale(c.nom) === l; });
    const nom = ecrireLettre(l);
    const voisine = function(v, avant, apres){
      return v ? '<a href="index-' + v + '.html">' + avant + 'Lettre ' + ecrireLettre(v) + apres + '</a>' : '<span></span>';
    };
    return { chemin: 'cineastes/index-' + l + '.html', titre: 'Cinéastes : lettre ' + nom, maj: '', large: true,
      description: raccourcir(ceux.length + ' cinéastes, de ' + ceux[0].affiche + ' à ' + ceux[ceux.length - 1].affiche + ' : leurs films préférés des cinéphiles.', 160),
      corps: hautDePlan('Cinéastes : ' + nom, 'cineastes', publies, courants) + alphabet(l)
        + '\n<h2>' + pluriel(ceux.length, 'cinéaste') + '</h2>'
        + '\n<ul class="page-liste">\n' + ceux.map(function(c){ return '<li>' + lienCineaste(c) + '</li>'; }).join('\n') + '\n</ul>'
        + '\n<nav class="page-voisines" aria-label="Lettres voisines">' + voisine(lettres[i - 1], '&#8592; ', '') + voisine(lettres[i + 1], '', ' &#8594;') + '</nav>' };
  });
  const connus = publies.slice().sort(function(a, b){ return b.nbTops - a.nbTops; }).slice(0, 30);
  pages.push({ chemin: 'cineastes/', titre: 'Tous les cinéastes', maj: '', large: true,
    description: publies.length + ' cinéastes, de A à Z, et les films que les cinéphiles préfèrent chez chacun.',
    corps: hautDePlan('Tous les cinéastes', 'cineastes', publies, courants) + alphabet(null)
      + '\n<h2>Ceux qui ont le plus de tops</h2>\n<ul class="page-vignettes">\n' + connus.map(vignette).join('\n') + '\n</ul>' });

  // Les courants, rangés par type : les types les plus fournis d'abord.
  const parType = new Map();
  courants.forEach(function(k){
    if(!parType.has(k.typeNom)) parType.set(k.typeNom, []);
    parType.get(k.typeNom).push(k);
  });
  const groupes = Array.from(parType).sort(function(a, b){ return b[1].length - a[1].length || a[0].localeCompare(b[0], 'fr'); });
  pages.push({ chemin: 'courants/', titre: 'Courants et catégories du cinéma', maj: '', large: true,
    description: courants.length + ' courants, écoles, périodes et catégories du cinéma, avec leurs cinéastes.',
    corps: hautDePlan('Courants et catégories', 'courants', publies, courants)
      + '<nav class="page-types" aria-label="Types de courants">' + groupes.map(function(g){
        return '<a href="#' + enAdresse(g[0]) + '">' + esc(typeAuPluriel(g[0])) + ' <span class="page-nombre">' + g[1].length + '</span></a>';
      }).join(' ') + '</nav>\n'
      + groupes.map(function(g){
        return '<h2 id="' + enAdresse(g[0]) + '">' + esc(typeAuPluriel(g[0])) + '</h2>\n<ul class="page-liste page-liste-courants">\n'
          + g[1].map(function(k){
            const detail = [k.pays ? site.tcCountryLabel(k.pays) : '', anneesDuCourant(k)].filter(Boolean).join(' · ');
            return '<li><span><a href="' + k.adresse + '.html">' + esc(k.nom_fr) + '</a>'
              + (detail ? '<span class="page-detail">' + esc(detail) + '</span>' : '') + '</span> <span class="doc-precision">'
              + pluriel(k.membres.length, 'cinéaste') + '</span></li>';
          }).join('\n') + '\n</ul>';
      }).join('\n') });
  return pages;
}

function planDuSite(pages){
  const fixes = ['', 'photogramme.html', 'mentions-legales.html', 'confidentialite.html'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + fixes.map(function(f){ return { chemin: f, maj: '' }; }).concat(pages).map(function(p){
      return '<url><loc>' + esc(ADRESSE + p.chemin) + '</loc>' + (p.maj ? '<lastmod>' + p.maj.slice(0, 10) + '</lastmod>' : '') + '</url>';
    }).join('\n') + '\n</urlset>\n';
}

function construire(donnees, collections, sortie){
  const { publies, courants } = preparer(donnees, collections);
  const homonymes = new Map();
  publies.forEach(function(c){ homonymes.set(c.affiche, (homonymes.get(c.affiche) || 0) + 1); });
  publies.forEach(function(c){ c.homonyme = homonymes.get(c.affiche) > 1; });

  const ctx = { entete: lireEntete(sortie), version: new Date().toISOString().replace(/\D/g, '').slice(0, 14) };
  const pages = pagesListes(publies, courants).concat(courants.map(pageCourant), publies.map(pageCineaste));
  ['cineastes', 'courants'].forEach(function(d){ fs.mkdirSync(path.join(sortie, d), { recursive: true }); });
  const ecrites = new Set();
  pages.forEach(function(p){
    const fichier = p.chemin.endsWith('/') ? p.chemin + 'index.html' : p.chemin;
    if(ecrites.has(fichier)) throw new Error('Deux pages pour la même adresse : ' + fichier);
    ecrites.add(fichier);
    fs.writeFileSync(path.join(sortie, fichier), gabarit(p, ctx));
  });
  fs.writeFileSync(path.join(sortie, 'sitemap.xml'), planDuSite(pages));
  return { cineastes: publies.length, courants: courants.length, pages: pages.length };
}

async function principal(){
  const sortie = path.resolve(process.env.TC_SORTIE || path.join(RACINE, '_site'));
  const copie = path.resolve(process.env.TC_COPIE || path.join(RACINE, '_copie-base', 'donnees.json'));
  const donnees = await obtenirDonnees(copie, process.env.TC_RELIRE === '1');
  const collections = ['muzard.json', 'cnudde.json'].map(function(f){
    return JSON.parse(fs.readFileSync(path.join(RACINE, f), 'utf8'));
  });
  const bilan = construire(donnees, collections, sortie);
  console.log(bilan.pages + ' pages écrites : ' + bilan.cineastes + ' cinéastes, ' + bilan.courants + ' courants, et les listes.');
}

module.exports = { construire, obtenirDonnees, nomNaturel, enAdresse, titrePropre, cleTitre, filmsCites, raccourcir, dates };

if(require.main === module){
  principal().catch(function(e){ console.error('::error::' + e.message); process.exit(1); });
}
