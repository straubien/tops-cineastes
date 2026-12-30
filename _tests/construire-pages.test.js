// Les pages destinées aux moteurs de recherche (_outils/construire-pages.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const p = require('../_outils/construire-pages.js');

const top = function(cineaste, films, extra){
  return Object.assign({ cineaste_nom: cineaste, published_at: '2026-06-16T11:45:34+00:00',
    films: films.map(function(f, i){ return Array.isArray(f) ? { rang: i + 1, titre: f[0], annee: f[1] } : { rang: i + 1, titre: f }; }) }, extra);
};

test('le nom se lit dans l’ordre naturel', function(){
  assert.equal(p.nomNaturel('BRESSON, Robert'), 'Robert BRESSON');
  assert.equal(p.nomNaturel('CLARK (II), Larry'), 'Larry CLARK');
  assert.equal(p.nomNaturel('VASILYEV, Sergei & Georgi'), 'Sergei & Georgi VASILYEV');
  assert.equal(p.nomNaturel('KOZINTSEV & TRAUBERG'), 'KOZINTSEV & TRAUBERG');
  assert.equal(p.nomNaturel('MEDVEDKINE (Groupes)'), 'MEDVEDKINE (Groupes)');
  assert.equal(p.nomNaturel("ABBADIE d'ARRAST, Harry d'"), "Harry d'ABBADIE d'ARRAST");
});

test('dates : duos, décès inconnu, dates absentes', function(){
  assert.equal(p.dates({ naissance: 1901, deces: 1999 }), '1901–1999');
  assert.equal(p.dates({ naissance: 1943, deces: null }), '1943');
  assert.equal(p.dates({ naissance: 1913, deces: '?' }), '1913–?');
  assert.equal(p.dates({ naissance: [1962, 1966], deces: [1994, null] }), '1962–1994 / 1966');
  assert.equal(p.dates({ naissance: [1965, 1965], deces: null }), '1965 / 1965');
  assert.equal(p.dates({ naissance: null, deces: null }), '');
});

test('un film écrit de plusieurs façons ne compte que pour un', function(){
  const films = p.filmsCites([
    top('X', [["L'argent", 1983], ['Un condamné à mort s\'est échappé ou Le vent souffle où il veut', 1956]]),
    top('X', [['L’Argent (***)'], ['Un condamné à mort s’est échappé', 1956], 'Les affaires publiques']),
    top('X', ["L'argent", 'Affaires publiques'])
  ], new Map());
  assert.deepEqual(films.map(function(f){ return [f.titre, f.annee, f.citations]; }), [
    ["L'argent", 1983, 3], ["Un condamné à mort s'est échappé", 1956, 2], ['Affaires publiques', null, 2]]);
  assert.equal(films[0].premiers, 3);
});

test('« ou » n’est coupé que si le titre court existe seul', function(){
  assert.equal(p.filmsCites([top('X', ['Vivre ou mourir'])], new Map())[0].titre, 'Vivre ou mourir');
});

test('un titre double réunit la version française et l’originale', function(){
  const films = p.filmsCites([
    top('X', [['Sueurs froides - Vertigo', 1958], ['Psychose', 1960]]),
    top('X', [['Vertigo', 1958], ['Psycho (Psychose)', 1960]]),
    top('X', ['Sueurs Froides', 'Psycho'])
  ], new Map());
  assert.deepEqual(films.map(function(f){ return [f.titre, f.autre, f.annee, f.citations]; }), [['Sueurs froides', 'Vertigo', 1958, 3], ['Psycho', 'Psychose', 1960, 3]]);
});

test('deux films distincts ne sont jamais réunis', function(){
  const films = p.filmsCites([
    top('X', [['L’homme qui en savait trop', 1956], ['L’homme qui en savait trop', 1934], ['Kill Bill - Volume 1', 2003], ['Kill Bill - Volume 2', 2004]]),
    top('X', [['Kill Bill', 2003], ['Alpha', 1990], ['Beta', 1991]]),
    top('X', [['Alpha - Beta', 1990]])
  ], new Map()).map(function(f){ return f.titre + ' ' + f.annee; });
  ['L’homme qui en savait trop 1956', 'L’homme qui en savait trop 1934', 'Kill Bill - Volume 1 2003',
    'Kill Bill - Volume 2 2004', 'Alpha 1990', 'Beta 1991'].forEach(function(t){ assert.ok(films.indexOf(t) !== -1, t + ' / ' + films); });
});

test('une parenthèse dans le titre reste, un titre non latin aussi', function(){
  assert.equal(p.titrePropre('Histoire(s) du cinéma'), 'Histoire(s) du cinéma');
  assert.equal(p.titrePropre('Ken Park (corréalisé par Ed Lachman)'), 'Ken Park');
  assert.notEqual(p.cleTitre('Процесс'), p.cleTitre('Октябрь'));
  assert.equal(p.cleTitre('?'), '?');
});

test('pages écrites : adresses, liens, plan du site, rien de privé ni de sensible', function(){
  const sortie = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-pages-'));
  fs.writeFileSync(path.join(sortie, 'mentions-legales.html'),
    '<header class="header"><a href="index.html#index">x</a></header>');
  const donnees = {
    cineastes: [
      { id: 513, nom: 'CLARK, Larry', naissance: 1943, pays: 'us', photo_tmdb: '/abc.jpg' },
      { id: 3717, nom: 'CLARK (II), Larry', naissance: 1948, pays: 'us', photo_tmdb: null },
      { id: 9, nom: 'SANS, Top', naissance: 1950, pays: 'fr', photo_tmdb: null },
      { id: 10, nom: '<b>MÉCHANT, "Jean', naissance: 1950, pays: 'fr', photo_tmdb: null }],
    liens: [{ cineaste_id: 513, courant_id: 1, rang: 1 }, { cineaste_id: 513, courant_id: 2, rang: 2 }, { cineaste_id: 9, courant_id: 1, rang: 1 }],
    courants: [{ id: 1, nom_fr: 'CINEMA INDEPENDANT', pays: 'us', annee_debut: 1913, type: 'categorie', adulte: false, description_fr: 'Autour de *Shadows*.' },
      { id: 2, nom_fr: 'ENTREE SENSIBLE', type: 'categorie', adulte: true, description_fr: 'x' }],
    types: [{ cle: 'categorie', nom_fr: 'Catégorie' }], alias: [],
    tops: [top('CLARK, Larry', [['Kids', 1995]], { contributor_id: 'IDENTIFIANT' }), top('CLARK (II), Larry', ['Passing Through']),
      top('<b>MÉCHANT, "Jean', ['<script>alert(1)</script>'])]
  };
  const bilan = p.construire(donnees, [{ contributeur: 'NOM DU CINEPHILE', tops: [{ cineaste: 'CLARK, Larry', films: [{ rang: 1, titre: 'Bully', annee: 2001 }] }] }], sortie);
  assert.equal(bilan.cineastes, 3);
  const lire = function(f){ return fs.readFileSync(path.join(sortie, f), 'utf8'); };
  const un = lire('cineastes/larry-clark.html');
  assert.match(lire('cineastes/larry-clark-ii.html'), /Passing Through/);
  assert.match(un, /<title>Larry CLARK \(1943\) :/);
  assert.match(un, /href="\.\.\/index\.html#cineaste\/CLARK%2C%20Larry"/);
  assert.match(un, /Voir les 2 tops/);
  assert.match(lire('courants/cinema-independant.html'), /<em>Shadows<\/em>/);
  assert.match(lire('courants/cinema-independant.html'), /<li>Top SANS/);
  assert.ok(!fs.existsSync(path.join(sortie, 'cineastes/top-sans.html')));
  const plan = lire('courants/index.html');
  assert.match(plan, /<h2 id="categorie">Catégories<\/h2>/);
  assert.match(plan, /États-Unis · depuis 1913/);
  assert.match(lire('cineastes/index.html'), /class="page-vignette"><img src="https:\/\/image\.tmdb\.org\/t\/p\/w185\/abc\.jpg"/);
  assert.match(lire('cineastes/index-c.html'), /<strong aria-current="page">C<\/strong>/);
  const tout = [];
  ['cineastes', 'courants'].forEach(function(d){ fs.readdirSync(path.join(sortie, d)).forEach(function(f){ tout.push(lire(d + '/' + f)); }); });
  const ensemble = tout.join('\n') + lire('sitemap.xml');
  ['SENSIBLE', 'IDENTIFIANT', 'NOM DU CINEPHILE', '<script>alert'].forEach(function(mot){ assert.ok(ensemble.indexOf(mot) === -1, mot); });
  assert.match(lire('sitemap.xml'), /larry-clark\.html<\/loc><lastmod>2026-06-16</);
  fs.rmSync(sortie, { recursive: true });
});

test('base en panne : la dernière copie sert, et sans copie on s’arrête', async function(){
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-copie-'));
  const fichier = path.join(dossier, 'donnees.json');
  const vraiFetch = globalThis.fetch, vraiTimeout = globalThis.setTimeout, vraiWarn = console.warn;
  globalThis.fetch = async function(){ throw new Error('panne'); };
  globalThis.setTimeout = function(f){ return vraiTimeout(f, 0); };
  console.warn = function(){};
  try{
    await assert.rejects(p.obtenirDonnees(fichier, false), /impossible/);
    fs.writeFileSync(fichier, JSON.stringify({ jour: '2020-01-01', donnees: { ok: 1 } }));
    assert.deepEqual(await p.obtenirDonnees(fichier, false), { ok: 1 });
  } finally { globalThis.fetch = vraiFetch; globalThis.setTimeout = vraiTimeout; console.warn = vraiWarn; fs.rmSync(dossier, { recursive: true }); }
});
