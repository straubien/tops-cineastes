// Remplace courant4.test.js, qui vérifiait le PLAFOND de quatre courants.
// Il n'y a plus de plafond : les rattachements vivent dans la table de liaison
// `cineaste_courant`, une ligne par rattachement, avec un rang. Ce qu'il faut
// désormais tenir, et ce que ce fichier vérifie :
//
//   1. l'ORDRE CHRONOLOGIQUE, qui est la donnée elle-même et non une
//      présentation : le rang 1 est le premier courant de la carrière ;
//   2. l'absence de plafond, en lecture comme en écriture ;
//   3. le repli de bascule, pour que l'ordre de déploiement (fichiers avant
//      script SQL, ou l'inverse) n'ait aucune conséquence ;
//   4. les contenus sensibles, masqués par défaut ;
//   5. la forme héritée, encore lue tant que les quatre colonnes existent.
const test = require('node:test');
const assert = require('node:assert');
const { charger } = require('./_charger.js');
const bac = charger('utils.js');

const ids = (o) => JSON.stringify(bac.tcCourantIds(o));

// ── 1. L'ORDRE CHRONOLOGIQUE ──────────────────────────────────────────────
// PostgREST ne garantit AUCUN ordre sur une ressource imbriquée : les liens
// peuvent arriver dans n'importe quelle suite. C'est tcLiensEnIds qui les
// remet dans l'ordre des rangs — sans quoi le site afficherait le dernier
// courant d'une carrière en premier, et la fiche dirait le contraire du vrai.
test('les liens sont rendus dans l\'ordre des rangs, pas dans celui de la réponse', () => {
  const liens = [
    { courant_id: 118, rang: 3 },
    { courant_id: 96, rang: 1 },
    { courant_id: 112, rang: 4 },
    { courant_id: 33, rang: 2 }
  ];
  assert.strictEqual(JSON.stringify(bac.tcLiensEnIds(liens)), JSON.stringify([96, 33, 118, 112]));
});

test('à rangs égaux ou absents, l\'ordre d\'arrivée est conservé (tri stable)', () => {
  // Un rang manquant ou nul ne doit pas réordonner la fiche au hasard : il
  // vaut 0, et les égalités gardent l'ordre de la réponse.
  const liens = [{ courant_id: 7 }, { courant_id: 8 }, { courant_id: 9, rang: 1 }];
  assert.strictEqual(JSON.stringify(bac.tcLiensEnIds(liens)), JSON.stringify([7, 8, 9]));
});

test('tcLiensEnIds écarte les liens vides sans décaler les autres', () => {
  const liens = [{ courant_id: 5, rang: 1 }, { courant_id: null, rang: 2 }, { courant_id: 6, rang: 3 }];
  assert.strictEqual(JSON.stringify(bac.tcLiensEnIds(liens)), JSON.stringify([5, 6]));
  assert.strictEqual(JSON.stringify(bac.tcLiensEnIds(null)), JSON.stringify([]));
  assert.strictEqual(JSON.stringify(bac.tcLiensEnIds([])), JSON.stringify([]));
});

// ── 2. PLUS DE PLAFOND ────────────────────────────────────────────────────
test('tcCourantIds rend autant de rattachements qu\'il y en a, au-delà de quatre', () => {
  assert.strictEqual(ids({ courants: [1, 2, 3, 4, 5, 6] }), JSON.stringify([1, 2, 3, 4, 5, 6]));
});

test('tcCourantIds n\'invente ni ne réordonne : il rend la liste telle quelle', () => {
  // L'ordre reçu est déjà l'ordre chronologique. Un tri numérique ici
  // remonterait le courant de plus petit identifiant, c'est-à-dire le plus
  // anciennement SAISI, qui n'a rien à voir avec le plus ancien de la carrière.
  assert.strictEqual(ids({ courants: [176, 55, 17, 63] }), JSON.stringify([176, 55, 17, 63]));
});

test('tcCourantIds supporte une fiche sans rattachement', () => {
  assert.strictEqual(ids({ courants: [] }), JSON.stringify([]));
  assert.strictEqual(ids({}), JSON.stringify([]));
  assert.strictEqual(ids(null), JSON.stringify([]));
});

// ── 3. LA FORME HÉRITÉE ───────────────────────────────────────────────────
// Les quatre colonnes ne sont pas supprimées dans la même bascule (script 19,
// à passer plus tard). Tant qu'elles sont là, une fiche qui arrive sous
// l'ancienne forme doit sortir exactement comme avant.
test('une fiche à quatre colonnes ressort dans le même ordre qu\'avant', () => {
  assert.strictEqual(ids({ courant: 1, courant2: 2, courant3: 3, courant4: 4 }), JSON.stringify([1, 2, 3, 4]));
});

test('les colonnes vides sont ignorées, la quatrième comme les autres', () => {
  assert.strictEqual(ids({ courant: 1, courant2: null, courant3: 0, courant4: 9 }), JSON.stringify([1, 9]));
  assert.strictEqual(ids({ courant: 5 }), JSON.stringify([5]));
  assert.strictEqual(ids({ courant: 1, courant2: 2, courant3: 3, courant4: null }), JSON.stringify([1, 2, 3]));
});

test('`courants` l\'emporte sur les colonnes quand les deux sont là', () => {
  // Pendant la bascule, une réponse peut porter les deux. La table de liaison
  // est la source : c'est elle que le back-office écrit.
  assert.strictEqual(
    ids({ courants: [7, 8, 9, 10, 11], courant: 1, courant2: 2, courant3: 3, courant4: 4 }),
    JSON.stringify([7, 8, 9, 10, 11]));
});

// ── 4. LA REQUÊTE ET L'EMPREINTE ──────────────────────────────────────────
test('la requête demande la ressource imbriquée, le repli les quatre colonnes', () => {
  assert.ok(bac.TC_CINEASTES_SELECT.includes('cineaste_courant(courant_id,rang)'));
  assert.ok(!/(^|,)courant4(,|$)/.test(bac.TC_CINEASTES_SELECT));
  assert.ok(bac.TC_CINEASTES_SELECT_HERITE.split(',').includes('courant4'));
  // Le troisième pays de carrière est demandé dans les deux formes : il ne
  // dépend pas de la table de liaison, et un repli qui l'oublierait viderait
  // le troisième drapeau de toutes les fiches.
  assert.ok(bac.TC_CINEASTES_SELECT.includes('pays3'));
  assert.ok(bac.TC_CINEASTES_SELECT_HERITE.includes('pays3'));
});

test('l\'empreinte de relecture suit les rattachements', () => {
  // index.js construit l'empreinte d'une fiche à partir de cette liste. Sans
  // `courants` dedans, un cinquième rattachement ajouté en back-office ne
  // changerait pas l'empreinte, et les onglets déjà ouverts garderaient
  // l'ancienne fiche jusqu'à un rechargement complet.
  const cols = bac.TC_CINEASTES_COLONNES.split(',');
  assert.ok(cols.includes('courants'));
  assert.ok(cols.includes('pays3'));
  assert.ok(!cols.includes('courant4'));
});

test('tcMettreEnFormeLiens pose `courants` et retire la ressource imbriquée', () => {
  const rows = [{ nom: 'X', cineaste_courant: [{ courant_id: 2, rang: 2 }, { courant_id: 1, rang: 1 }] }];
  bac.tcMettreEnFormeLiens(rows);
  assert.strictEqual(JSON.stringify(rows[0].courants), JSON.stringify([1, 2]));
  assert.ok(!('cineaste_courant' in rows[0]));
});

test('tcMettreEnFormeLiens laisse intacte une fiche de l\'ancienne forme', () => {
  // Le repli renvoie des fiches sans ressource imbriquée : y poser
  // `courants: []` les viderait de leurs courants.
  const rows = [{ nom: 'X', courant: 3, courant2: 4 }];
  bac.tcMettreEnFormeLiens(rows);
  assert.ok(!('courants' in rows[0]));
  assert.strictEqual(ids(rows[0]), JSON.stringify([3, 4]));
});

// ── 5. LE REPLI DE BASCULE ────────────────────────────────────────────────
// LES DEUX DRAPEAUX DE SCHÉMA SONT GLOBAUX, ET C'EST LE BUT : une panne apprise
// ne se réapprend pas à chaque page. Les tests doivent donc les remettre à zéro,
// sans quoi le premier repli déciderait du résultat des suivants.
function schemaNeuf(){
  bac._TC_SANS_LIAISON = false;
  bac._TC_SANS_PAYS3 = false;
}

function faussePage(reponses){
  const appels = [];
  return {
    appels,
    from(){ return this; },
    select(colonnes){ appels.push(colonnes); this._c = colonnes; return this; },
    order(){ return this; },
    range(){ return Promise.resolve(reponses[appels.length - 1]); }
  };
}

test('la table de liaison absente fait replier la lecture sur les colonnes', async () => {
  schemaNeuf();
  const sb = faussePage([
    { error: { code: 'PGRST200', message: "Could not find a relationship between 'cineastes' and 'cineaste_courant' in the schema cache" } },
    { data: [{ nom: 'X', courant: 1, courant2: 2 }] }
  ]);
  const rows = await bac.tcChargerPageCineastes(sb, 0, 1000);
  assert.strictEqual(sb.appels.length, 2);
  assert.ok(sb.appels[1].includes('courant4'));
  assert.strictEqual(ids(rows[0]), JSON.stringify([1, 2]));
});

test('une panne de droits ou de réseau remonte, elle ne se replie pas', async () => {
  schemaNeuf();
  // Un index vide doit se dire. Se rabattre en silence sur une autre forme de
  // données masquerait une politique RLS cassée, et le site paraîtrait sain.
  const sb = faussePage([{ error: { code: '42501', message: 'permission denied for table cineastes' } }]);
  await assert.rejects(() => bac.tcChargerPageCineastes(sb, 0, 1000));
  assert.strictEqual(sb.appels.length, 1);
});

test('aucun repli quand la lecture passe', async () => {
  schemaNeuf();
  const sb = faussePage([{ data: [{ nom: 'X', cineaste_courant: [{ courant_id: 4, rang: 1 }] }] }]);
  const rows = await bac.tcChargerPageCineastes(sb, 0, 1000);
  assert.strictEqual(sb.appels.length, 1);
  assert.strictEqual(ids(rows[0]), JSON.stringify([4]));
});

test('la colonne pays3 absente fait repartir la lecture sans elle', async () => {
  // Le script SQL qui ajoute pays3 peut très bien être passé après la mise en
  // ligne des fichiers. Sans ce repli, l'index entier resterait vide pour une
  // colonne qui ne sert qu'à un troisième drapeau.
  schemaNeuf();
  const sb = faussePage([
    { error: { code: '42703', message: 'column cineastes.pays3 does not exist' } },
    { data: [{ nom: 'X', pays: 'de', pays2: 'us', cineaste_courant: [{ courant_id: 2, rang: 1 }] }] }
  ]);
  const rows = await bac.tcChargerPageCineastes(sb, 0, 1000);
  assert.strictEqual(sb.appels.length, 2);
  assert.ok(sb.appels[0].includes('pays3'));
  assert.ok(!sb.appels[1].includes('pays3'));
  // La table de liaison, elle, est toujours demandée : les deux pannes sont
  // indépendantes, et l'une ne doit pas faire renoncer à l'autre.
  assert.ok(sb.appels[1].includes('cineaste_courant(courant_id,rang)'));
  assert.strictEqual(ids(rows[0]), JSON.stringify([2]));
});

test('les deux pannes de schéma à la fois font au plus deux reprises', async () => {
  schemaNeuf();
  const sb = faussePage([
    { error: { code: 'PGRST200', message: "Could not find a relationship between 'cineastes' and 'cineaste_courant' in the schema cache" } },
    { error: { code: '42703', message: 'column cineastes.pays3 does not exist' } },
    { data: [{ nom: 'X', courant: 1, courant2: 2 }] }
  ]);
  const rows = await bac.tcChargerPageCineastes(sb, 0, 1000);
  assert.strictEqual(sb.appels.length, 3);
  assert.ok(sb.appels[2].includes('courant4'));
  assert.ok(!sb.appels[2].includes('pays3'));
  assert.strictEqual(ids(rows[0]), JSON.stringify([1, 2]));
});

test('une page qui échoue après le drapeau d\'une autre se replie quand même', async () => {
  // Les pages de l'index partent toutes en même temps. Celle-ci arrive en
  // retard, sur une panne qu'une page voisine a déjà signalée : son drapeau
  // est donc posé avant même son premier essai. Elle doit se replier comme les
  // autres, et non remonter l'erreur — c'est ce qui vidait l'index entier.
  schemaNeuf();
  bac._TC_SANS_PAYS3 = true;   // posé par une page voisine
  const sb = faussePage([
    { error: { code: 'PGRST200', message: "Could not find a relationship between 'cineastes' and 'cineaste_courant' in the schema cache" } },
    { data: [{ nom: 'X', courant: 3 }] }
  ]);
  const rows = await bac.tcChargerPageCineastes(sb, 0, 1000);
  assert.strictEqual(sb.appels.length, 2);
  assert.ok(!sb.appels[0].includes('pays3'));
  assert.strictEqual(ids(rows[0]), JSON.stringify([3]));
});

test('la même panne deux fois de suite finit par remonter', async () => {
  // Le compteur d'essais est ce qui borne la récursion : sans lui, une panne
  // que le repli ne corrige pas boucherait indéfiniment.
  schemaNeuf();
  const pgrst200 = { error: { code: 'PGRST200', message: "Could not find a relationship between 'cineastes' and 'cineaste_courant' in the schema cache" } };
  const sb = faussePage([pgrst200, pgrst200, pgrst200]);
  await assert.rejects(() => bac.tcChargerPageCineastes(sb, 0, 1000));
  assert.strictEqual(sb.appels.length, 3);
});

test('une troisième panne de schéma remonte au lieu de boucler', async () => {
  // La récursion n'est bornée que par les deux drapeaux : si une erreur de
  // schéma survient une fois les deux posés, elle doit sortir.
  schemaNeuf();
  const sb = faussePage([
    { error: { code: 'PGRST200', message: "Could not find a relationship between 'cineastes' and 'cineaste_courant' in the schema cache" } },
    { error: { code: '42703', message: 'column cineastes.pays3 does not exist' } },
    { error: { code: '42703', message: 'column cineastes.duo does not exist' } }
  ]);
  await assert.rejects(() => bac.tcChargerPageCineastes(sb, 0, 1000));
  assert.strictEqual(sb.appels.length, 3);
});

// ── 6. LES CONTENUS SENSIBLES ─────────────────────────────────────────────
// Le filtrage se fait dans tcCourantIds, donc sur TOUTES les formes à la fois
// et pour tous les appelants : étiquettes, frise, décomptes, sélecteurs.
test('un rattachement sensible est masqué par défaut et ne décale pas les autres', async () => {
  await bac.tcLoadCourants({
    from(){ return this; },
    select(){ return Promise.resolve({ data: [
      { id: 1, nom_fr: 'A', adulte: false },
      { id: 2, nom_fr: 'PORNO', adulte: true },
      { id: 3, nom_fr: 'C', adulte: false }
    ] }); }
  });
  bac.tcSensibleAutoriser(false);
  assert.strictEqual(ids({ courants: [1, 2, 3] }), JSON.stringify([1, 3]));
  assert.strictEqual(ids({ courant: 1, courant2: 2, courant3: 3 }), JSON.stringify([1, 3]));
  assert.strictEqual(bac.tcCourantVisible(2), false);

  bac.tcSensibleAutoriser(true);
  assert.strictEqual(ids({ courants: [1, 2, 3] }), JSON.stringify([1, 2, 3]));
  assert.strictEqual(bac.tcCourantVisible(2), true);

  // Le défaut est « masqué », y compris sur une valeur qui n'est pas `true` :
  // une lecture de profil échouée ne doit rien faire apparaître.
  bac.tcSensibleAutoriser(undefined);
  assert.strictEqual(bac.tcSensibleAutorise(), false);
  assert.strictEqual(ids({ courants: [1, 2, 3] }), JSON.stringify([1, 3]));
});

test('le drapeau du Troisième Reich est le seul code pays sensible', () => {
  assert.strictEqual(bac.tcPaysSensible('dr'), true);
  assert.strictEqual(bac.tcPaysSensible('de'), false);
  assert.strictEqual(bac.tcPaysSensible(''), false);
  assert.strictEqual(bac.tcPaysSensible(null), false);
  assert.strictEqual(bac.tcPaysSensible('hasOwnProperty'), false);
});
