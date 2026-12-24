// Tests des noms de cinéastes tels que les cinéphiles les écrivent dans leurs
// favoris : le nom court d'un duo.
//
// Lancer :  npm test
const { test } = require('node:test');
const assert = require('node:assert');
const { charger } = require('./_charger');

const u = charger('utils.js');

test('tcDuoCourt : les deux noms de famille, quel que soit le séparateur', () => {
  assert.equal(u.tcDuoCourt('Jean-Marie STRAUB & Danièle HUILLET'), 'STRAUB & HUILLET');
  assert.equal(u.tcDuoCourt('STRAUB/HUILLET'), 'STRAUB & HUILLET');
  assert.equal(u.tcDuoCourt('GIANIKIAN & RICCI LUCCHI'), 'GIANIKIAN & RICCI LUCCHI');
});

test('tcDuoCourt : null quand il n’y a pas deux noms de famille', () => {
  assert.equal(u.tcDuoCourt('Joel & Ethan COEN'), null);
  assert.equal(u.tcDuoCourt('COEN, Joel & Ethan'), null);
  assert.equal(u.tcDuoCourt('Robert BRESSON'), null);
  assert.equal(u.tcDuoCourt(''), null);
});
