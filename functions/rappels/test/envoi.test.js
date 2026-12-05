// T-049 : règles de l'envoi des rappels (node --test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PAR_COMPTE, RETARD_MAX_MS, decision, heureTexte, jetonMort, lireRappel, message, texte, trier } from '../envoi.js';

const base = { uid: 'abc', type: 'depart', jour: '2026-12-07', prevue: '17:30', n: 1, envoi: 1000 };

test('rappel bien formé lu, mal formé refusé', () => {
  assert.deepEqual(lireRappel('abc_2026-12-07_1730_depart', base), { id: 'abc_2026-12-07_1730_depart', uid: 'abc', type: 'depart', jour: '2026-12-07', prevue: '17:30', n: 1, envoi: 1000 });
  assert.equal(lireRappel('autre_x', base), null, 'identifiant d’un autre compte');
  assert.equal(lireRappel('abc_x', { ...base, type: 'arrivee' })?.type, 'arrivee');
  assert.equal(lireRappel('abc_x', { ...base, type: 'autre' }), null);
  assert.equal(lireRappel('abc_x', { ...base, prevue: '25:00' }), null);
  assert.equal(lireRappel('abc_x', { ...base, n: 0 }), null);
  assert.equal(lireRappel('abc_x', { ...base, n: 2.5 }), null);
  assert.equal(lireRappel('abc_x', { ...base, prenom: 'Lou' })?.prenom, undefined, 'aucun champ en plus ne passe');
});

test('envoyer, attendre ou jeter', () => {
  const r = lireRappel('abc_x', base);
  assert.equal(decision(r, 999), 'attendre');
  assert.equal(decision(r, 1000), 'envoyer');
  assert.equal(decision(r, 1000 + RETARD_MAX_MS), 'envoyer');
  assert.equal(decision(r, 1001 + RETARD_MAX_MS), 'jeter');
});

test('texte sans prénom, regroupé', () => {
  assert.equal(heureTexte('17:00'), '17 h');
  assert.equal(heureTexte('08:05'), '8 h 05');
  assert.deepEqual(texte({ prevue: '17:30', n: 1 }), { titre: 'Départ prévu à 17 h 30', corps: 'Pas encore noté. Touche pour choisir l’heure.' });
  assert.equal(texte({ prevue: '17:30', n: 2 }).titre, '2 départs prévus à 17 h 30');
  assert.deepEqual(texte({ type: 'arrivee', prevue: '08:15', n: 1 }), { titre: 'Arrivée prévue à 8 h 15', corps: 'Pas encore notée. Touche pour choisir l’heure.' });
  assert.equal(texte({ type: 'arrivee', prevue: '08:15', n: 3 }).titre, '3 arrivées prévues à 8 h 15');
});

test('message de données seulement, durée de vie 15 minutes', () => {
  const m = message('jeton', lireRappel('abc_x', base));
  assert.equal(m.notification, undefined);
  assert.deepEqual(m.data, { type: 'depart', jour: '2026-12-07', h: '1730', titre: 'Départ prévu à 17 h 30', corps: 'Pas encore noté. Touche pour choisir l’heure.' });
  assert.equal(m.webpush.headers.TTL, '900');
  assert.ok(Object.values(m.data).every((v) => typeof v === 'string'), 'FCM n’accepte que du texte dans data');
});

test('jetons morts', () => {
  assert.equal(jetonMort('messaging/registration-token-not-registered'), true);
  assert.equal(jetonMort('messaging/internal-error'), false);
  assert.equal(jetonMort('messaging/invalid-argument'), false, 'un message mal formé ne doit effacer aucun jeton');
});

test('plafond par compte : un compte qui remplit la base ne prend pas la place des autres', () => {
  const docs = [];
  for (let i = 0; i < 50; i++) docs.push({ id: `pirate_${i}`, data: { ...base, uid: 'pirate', n: 1 } });
  docs.push({ id: 'abc_2026-12-07_1730_depart', data: base });
  docs.push({ id: 'abc_x', data: { ...base, type: 'autre' } });
  const { envoyer, jeter } = trier(docs, 1000);
  assert.equal(envoyer.filter((r) => r.uid === 'pirate').length, MAX_PAR_COMPTE);
  assert.ok(envoyer.some((r) => r.uid === 'abc'));
  assert.equal(jeter.length, 50 - MAX_PAR_COMPTE + 1);
});
