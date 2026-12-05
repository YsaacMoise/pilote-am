// Matrice des règles de sécurité Firestore (audit C-040), exécutée sur l'émulateur :
//   npx firebase emulators:exec --only firestore --project demo-arvela "node tests/rules/rules.test.mjs"
// Chaque cas dit ce qui doit être accepté ou refusé. Le script s'arrête en erreur au premier écart.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, collectionGroup, query, where, serverTimestamp, Timestamp,
} from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-arvela',
  firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
});

const alice = env.authenticatedContext('alice').firestore();
const bob = env.authenticatedContext('bob').firestore();
const anon = env.unauthenticatedContext().firestore();
// Lien parent : identifiants de 22 caractères, comme ceux de l'app
const P0 = 'AAAAAAAAAAAAAAAAAAAAAA';
const P1 = 'BBBBBBBBBBBBBBBBBBBBBB';
// iv : 12 octets en base64url (16 caractères) ; sel : 16 octets (22 caractères), comme l'app.
const IV = 'iviviviviviviviv';
const SEL = 'selselselselselselsel_';
const lien = (owner = 'alice') => ({ owner, v: 'texte-chiffre', iv: IV, salt: SEL, t: serverTimestamp() });
const tombe = (owner = 'alice') => ({ owner, revoque: true, t: serverTimestamp() });
const appareil = (uid = 'alice') => ({ uid, jeton: 'jeton-fcm', vu: serverTimestamp() });
// Rappel cohérent : envoi 5 min après l'heure prévue, à Paris (UTC+1 en hiver), un jour qui suit la date du test.
const J1 = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const J3 = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const envoiParis = (jour, hhmm) => Timestamp.fromMillis(Date.parse(`${jour}T${hhmm}:00Z`) + 5 * 60000 - 3600000);
const rappel = (x = {}) => ({ uid: 'alice', type: 'depart', jour: J1, prevue: '17:30', envoi: envoiParis(J1, '17:30'), n: 1, ...x });
const idR = (hhmm = '1730', type = 'depart', jour = J1) => `rappels/alice_${jour}_${hhmm}_${type}`;
const bon = (k = 'c1') => ({ s: 'contracts', k, v: '{"child":"Léo"}', t: serverTimestamp(), d: 'appareil-1' });

// Une donnée existante d'Alice, posée hors règles
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'users/alice/data/contracts~c0'), { s: 'contracts', k: 'c0', v: 'x', t: Timestamp.now() });
  await setDoc(doc(ctx.firestore(), 'users/alice'), { cree: true });
  await setDoc(doc(ctx.firestore(), `partages/${P0}`), { owner: 'alice', v: 'chiffre', iv: 'iv', salt: 'sel', t: Timestamp.now() });
});

const cas = [
  ['1. Alice lit sa donnée', () => assertSucceeds(getDoc(doc(alice, 'users/alice/data/contracts~c0')))],
  ['2. Alice liste sa collection', () => assertSucceeds(getDocs(collection(alice, 'users/alice/data')))],
  ['3. Alice crée un document valide', () => assertSucceeds(setDoc(doc(alice, 'users/alice/data/contracts~c1'), bon()))],
  ['4. Alice met à jour un document valide', () => assertSucceeds(setDoc(doc(alice, 'users/alice/data/contracts~c1'), bon()))],
  ['5. Alice supprime sa donnée', () => assertSucceeds(deleteDoc(doc(alice, 'users/alice/data/contracts~c1')))],
  ['6. Alice écrit sans le champ d (facultatif)', () => assertSucceeds(setDoc(doc(alice, 'users/alice/data/kv~settings'), { s: 'kv', k: 'settings', v: null, t: serverTimestamp() }))],
  ['7. Anonyme lit : refusé', () => assertFails(getDoc(doc(anon, 'users/alice/data/contracts~c0')))],
  ['8. Anonyme écrit : refusé', () => assertFails(setDoc(doc(anon, 'users/alice/data/contracts~c9'), bon('c9')))],
  ['9. Anonyme liste : refusé', () => assertFails(getDocs(collection(anon, 'users/alice/data')))],
  ['10. Bob lit la donnée d’Alice : refusé', () => assertFails(getDoc(doc(bob, 'users/alice/data/contracts~c0')))],
  ['11. Bob liste la collection d’Alice : refusé', () => assertFails(getDocs(collection(bob, 'users/alice/data')))],
  ['12. Bob écrit chez Alice : refusé', () => assertFails(setDoc(doc(bob, 'users/alice/data/contracts~c9'), bon('c9')))],
  ['13. Bob met à jour chez Alice : refusé', () => assertFails(updateDoc(doc(bob, 'users/alice/data/contracts~c0'), { v: 'pirate', t: serverTimestamp() }))],
  ['14. Bob supprime chez Alice : refusé', () => assertFails(deleteDoc(doc(bob, 'users/alice/data/contracts~c0')))],
  ['15. Lecture du document users/alice lui-même : refusée', () => assertFails(getDoc(doc(alice, 'users/alice')))],
  ['16. Liste de la collection users : refusée', () => assertFails(getDocs(collection(alice, 'users')))],
  ['17. Requête de groupe de collections data : refusée', () => assertFails(getDocs(query(collectionGroup(alice, 'data'))))],
  ['18. Champ en trop : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~c2'), { ...bon('c2'), x: 1 }))],
  ['19. Champ s manquant : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~c2'), { k: 'c2', v: 'x', t: serverTimestamp() }))],
  ['20. Magasin inconnu (usage) : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/usage~u1'), { ...bon('u1'), s: 'usage' }))],
  ['21. Clé vide : refusée', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~vide'), { ...bon(''), k: '' }))],
  ['22. Clé de 301 caractères : refusée', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~long'), { ...bon('x'.repeat(301)) }))],
  ['23. Valeur de 500 001 caractères : refusée', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~gros'), { ...bon('gros'), v: 'x'.repeat(500001) }))],
  ['24. Valeur non texte : refusée', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~num'), { ...bon('num'), v: 42 }))],
  ['25. Horodatage antidaté : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~c3'), { ...bon('c3'), t: Timestamp.fromDate(new Date('2020-01-01')) }))],
  ['26. Identifiant d’appareil de 65 caractères : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/contracts~c4'), { ...bon('c4'), d: 'x'.repeat(65) }))],
  ['26 bis. T-121 : Alice crée son coffre', () => assertSucceeds(setDoc(doc(alice, 'users/alice/data/kv~coffre'), { s: 'kv', k: 'coffre', v: '{"k":"coffre","v":{"id":"a"}}', t: serverTimestamp() }))],
  ['26 ter. T-121 : Alice remplace son coffre : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/kv~coffre'), { s: 'kv', k: 'coffre', v: '{"k":"coffre","v":{"id":"b"}}', t: serverTimestamp() }))],
  ['26 quater. T-121 : Alice marque son coffre supprimé : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/kv~coffre'), { s: 'kv', k: 'coffre', v: null, t: serverTimestamp() }))],
  ['26 quinquies. T-121 : Alice efface son coffre (suppression du compte)', () => assertSucceeds(deleteDoc(doc(alice, 'users/alice/data/kv~coffre')))],
  ['26 sexies. T-125 : Alice range un paquet de clé d’accès (document à part, kv~coffre intact)', () => assertSucceeds(setDoc(doc(alice, 'users/alice/data/kv~cleacces-AbC_d-1'), { s: 'kv', k: 'cleacces-AbC_d-1', v: '{"k":"cleacces-AbC_d-1","v":{"version":1}}', t: serverTimestamp(), d: 'appareil-1' }))],
  ['26 septies. T-125 : Alice réécrit son paquet (renvoi par la synchronisation)', () => assertSucceeds(setDoc(doc(alice, 'users/alice/data/kv~cleacces-AbC_d-1'), { s: 'kv', k: 'cleacces-AbC_d-1', v: '{"k":"cleacces-AbC_d-1","v":{"version":1}}', t: serverTimestamp() }))],
  ['26 octies. T-125 : Alice retire un paquet', () => assertSucceeds(deleteDoc(doc(alice, 'users/alice/data/kv~cleacces-AbC_d-1')))],
  ['26 nonies. T-125 : Bob range un paquet chez Alice : refusé', () => assertFails(setDoc(doc(bob, 'users/alice/data/kv~cleacces-X'), { s: 'kv', k: 'cleacces-X', v: '{}', t: serverTimestamp() }))],
  ['26 decies. T-125 : Alice lit sa demande d’ouverture : refusé (fonctions serveur seulement)', () => assertFails(getDoc(doc(alice, 'sequestre-demandes/alice')))],
  ['26 undecies. T-125 : Alice écrit une demande d’ouverture : refusé', () => assertFails(setDoc(doc(alice, 'sequestre-demandes/alice'), { pret: 0 }))],
  ['26 duodecies. T-125 : Alice lit le journal des ouvertures : refusé', () => assertFails(getDocs(collection(alice, 'sequestre-journal')))],
  ['26 terdecies. T-125 : Alice écrit un e-mail à envoyer : refusé', () => assertFails(setDoc(doc(alice, 'mail/x'), { to: 'a@b.fr' }))],
  ['27. Écriture ailleurs que sous users/{uid}/data : refusée', () => assertFails(setDoc(doc(alice, 'autre/alice'), { a: 1 }))],
  // Lien parent
  ['28. Anonyme lit un lien dont il a l’identifiant', () => assertSucceeds(getDoc(doc(anon, `partages/${P0}`)))],
  ['29. Anonyme liste les liens : refusé', () => assertFails(getDocs(collection(anon, 'partages')))],
  ['30. Bob liste les liens d’Alice : refusé', () => assertFails(getDocs(query(collection(bob, 'partages'), where('owner', '==', 'alice'))))],
  ['31. Bob liste tous les liens : refusé', () => assertFails(getDocs(collection(bob, 'partages')))],
  ['32. Alice liste ses propres liens', () => assertSucceeds(getDocs(query(collection(alice, 'partages'), where('owner', '==', 'alice'))))],
  ['33. Alice crée un lien', () => assertSucceeds(setDoc(doc(alice, `partages/${P1}`), lien()))],
  ['34. Alice met à jour son lien', () => assertSucceeds(setDoc(doc(alice, `partages/${P1}`), lien()))],
  ['35. Anonyme crée un lien : refusé', () => assertFails(setDoc(doc(anon, 'partages/CCCCCCCCCCCCCCCCCCCCCC'), lien()))],
  ['36. Bob crée un lien au nom d’Alice : refusé', () => assertFails(setDoc(doc(bob, 'partages/CCCCCCCCCCCCCCCCCCCCCC'), lien('alice')))],
  ['37. Bob écrase le lien d’Alice : refusé', () => assertFails(setDoc(doc(bob, `partages/${P0}`), lien('bob')))],
  ['38. Bob efface le lien d’Alice : refusé', () => assertFails(deleteDoc(doc(bob, `partages/${P0}`)))],
  ['39. Anonyme efface un lien : refusé', () => assertFails(deleteDoc(doc(anon, `partages/${P0}`)))],
  ['40. Lien avec un champ en trop : refusé', () => assertFails(setDoc(doc(alice, 'partages/DDDDDDDDDDDDDDDDDDDDDD'), { ...lien(), child: 'Léo' }))],
  ['41. Lien de plus de 200 000 caractères : refusé', () => assertFails(setDoc(doc(alice, 'partages/DDDDDDDDDDDDDDDDDDDDDD'), { ...lien(), v: 'x'.repeat(200001) }))],
  ['42. Lien antidaté : refusé', () => assertFails(setDoc(doc(alice, 'partages/DDDDDDDDDDDDDDDDDDDDDD'), { ...lien(), t: Timestamp.fromDate(new Date('2020-01-01')) }))],
  ['43. Identifiant de lien trop court : refusé', () => assertFails(setDoc(doc(alice, 'partages/court'), lien()))],
  ['44. Alice efface son lien : refusé (un lien coupé devient une pierre tombale)', () => assertFails(deleteDoc(doc(alice, `partages/${P0}`)))],
  // Relecture de sécurité du 04/11/2026
  ['45. Document dont le nom ne correspond pas au magasin : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/nimporte-quoi-123'), bon('x')))],
  ['46. Document rangé sous un autre magasin : refusé', () => assertFails(setDoc(doc(alice, 'users/alice/data/days~c1'), bon('c1')))],
  ['47. Lien avec iv et sel vides : refusé', () => assertFails(setDoc(doc(alice, 'partages/EEEEEEEEEEEEEEEEEEEEEE'), { ...lien(), iv: '', salt: '' }))],
  ['48. Alice coupe son lien (pierre tombale)', () => assertSucceeds(setDoc(doc(alice, `partages/${P1}`), tombe()))],
  ['49. Lien coupé encore lisible, sans contenu', () => assertSucceeds(getDoc(doc(anon, `partages/${P1}`)))],
  ['50. Alice ne peut pas rouvrir un lien coupé', () => assertFails(setDoc(doc(alice, `partages/${P1}`), lien()))],
  ['51. Bob ne peut pas recréer un lien coupé', () => assertFails(setDoc(doc(bob, `partages/${P1}`), lien('bob')))],
  ['52. Bob ne peut pas poser de pierre tombale sur le lien d’Alice', () => assertFails(setDoc(doc(bob, `partages/${P0}`), tombe('bob')))],
  ['53. Pierre tombale avec contenu en plus : refusée', () => assertFails(setDoc(doc(alice, `partages/${P0}`), { ...tombe(), v: 'x' }))],
  // T-049 : jetons de notification et rappels d'arrivée et de départ.
  ['54. Alice enregistre le jeton de son téléphone', () => assertSucceeds(setDoc(doc(alice, 'appareils/alice_abcd1234efgh'), appareil()))],
  ['55. Alice relit son jeton', () => assertSucceeds(getDoc(doc(alice, 'appareils/alice_abcd1234efgh')))],
  ['56. Alice liste ses téléphones', () => assertSucceeds(getDocs(query(collection(alice, 'appareils'), where('uid', '==', 'alice'))))],
  ['57. Bob lit le jeton d’Alice : refusé', () => assertFails(getDoc(doc(bob, 'appareils/alice_abcd1234efgh')))],
  ['58. Bob liste les téléphones d’Alice : refusé', () => assertFails(getDocs(query(collection(bob, 'appareils'), where('uid', '==', 'alice'))))],
  ['59. Bob écrit un jeton au nom d’Alice : refusé', () => assertFails(setDoc(doc(bob, 'appareils/alice_zzzz1234'), appareil('alice')))],
  ['60. Jeton avec un champ en plus : refusé', () => assertFails(setDoc(doc(alice, 'appareils/alice_abcd1234efgh'), { ...appareil(), prenom: 'Léo' }))],
  ['61. Anonyme écrit un jeton : refusé', () => assertFails(setDoc(doc(anon, 'appareils/alice_abcd1234efgh'), appareil()))],
  ['62. Alice écrit un rappel de départ', () => assertSucceeds(setDoc(doc(alice, idR()), rappel()))],
  ['63. Alice écrit un rappel d’arrivée', () => assertSucceeds(setDoc(doc(alice, idR('0815', 'arrivee')), rappel({ type: 'arrivee', prevue: '08:15', envoi: envoiParis(J1, '08:15') })))],
  ['64. Alice liste ses rappels', () => assertSucceeds(getDocs(query(collection(alice, 'rappels'), where('uid', '==', 'alice'))))],
  ['65. Bob liste les rappels d’Alice : refusé', () => assertFails(getDocs(query(collection(bob, 'rappels'), where('uid', '==', 'alice'))))],
  ['66. Bob efface un rappel d’Alice : refusé', () => assertFails(deleteDoc(doc(bob, idR())))],
  ['67. Rappel avec un prénom : refusé', () => assertFails(setDoc(doc(alice, idR()), { ...rappel(), prenom: 'Léo' }))],
  ['68. Identifiant qui ne suit pas le contenu : refusé', () => assertFails(setDoc(doc(alice, idR('1800')), rappel()))],
  ['69. Envoi à plus de 8 jours : refusé', () => assertFails(setDoc(doc(alice, idR()), rappel({ envoi: Timestamp.fromMillis(Date.now() + 9 * 86400000) })))],
  ['70. Nombre d’enfants à 0 : refusé', () => assertFails(setDoc(doc(alice, idR()), rappel({ n: 0 })))],
  ['71. Type inconnu : refusé', () => assertFails(setDoc(doc(alice, idR('1730', 'autre')), rappel({ type: 'autre' })))],
  ['72 bis. Envoi tout de suite pour un rappel prévu dans 2 jours : refusé', () => assertFails(setDoc(doc(alice, idR('1730', 'depart', J3)), rappel({ envoi: Timestamp.fromMillis(Date.now() + 60000), jour: J3 })))],
  ['72 bis 2. Le même rappel avec son heure d’envoi juste : accepté', () => assertSucceeds(setDoc(doc(alice, idR('1730', 'depart', J3)), rappel({ jour: J3, envoi: envoiParis(J3, '17:30') })))],
  ['72 bis 3. Départ à 23 h 58 (envoi le lendemain) : accepté', () => assertSucceeds(setDoc(doc(alice, idR('2358')), rappel({ prevue: '23:58', envoi: envoiParis(J1, '23:58') })))],
  ['72 ter. Jour impossible (9999-99-99) : refusé', () => assertFails(setDoc(doc(alice, 'rappels/alice_9999-99-99_1730_depart'), rappel({ jour: '9999-99-99' })))],
  ['72 quater. Rappel de la Réunion (UTC+4) accepté', () => assertSucceeds(setDoc(doc(alice, idR('0700', 'arrivee')), rappel({ type: 'arrivee', prevue: '07:00', envoi: Timestamp.fromMillis(Date.parse(`${J1}T07:05:00Z`) - 4 * 3600000) })))],
  ['72. Alice efface son rappel', () => assertSucceeds(deleteDoc(doc(alice, idR())))],
  ['73. Alice efface son jeton', () => assertSucceeds(deleteDoc(doc(alice, 'appareils/alice_abcd1234efgh')))],
];

let ok = 0;
for (const [nom, f] of cas) {
  try {
    await f();
    ok++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    console.log(`ÉCHEC ${nom} : ${e?.message ?? e}`);
  }
}
await env.cleanup();
console.log(`\n${ok} cas sur ${cas.length} conformes.`);
process.exit(ok === cas.length ? 0 : 1);
