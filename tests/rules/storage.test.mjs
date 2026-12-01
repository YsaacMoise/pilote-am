// T-155 : matrice des règles du stockage (coffre de documents), exécutée sur l'émulateur :
//   npx firebase emulators:exec --only storage --project demo-arvela "node tests/rules/storage.test.mjs"
// Chaque cas dit ce qui doit être accepté ou refusé. Le script s'arrête en erreur au premier écart.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, deleteObject, listAll } from 'firebase/storage';

const env = await initializeTestEnvironment({
  projectId: 'demo-arvela',
  storage: { rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8') },
});

const alice = env.authenticatedContext('alice').storage();
const bob = env.authenticatedContext('bob').storage();
const anon = env.unauthenticatedContext().storage();
const ID = 'mi4k2b9c-abcdefghij012345';
const ID2 = 'mi4k2b9d-abcdefghij012345';
const chiffre = (n = 200) => new Uint8Array(n).fill(7);
const BIN = { contentType: 'application/octet-stream' };

let n = 0;
async function cas(nom, attendu, f) {
  n++;
  try {
    await (attendu ? assertSucceeds(f()) : assertFails(f()));
    console.log(`ok ${n} ${nom}`);
  } catch (e) {
    console.error(`ÉCHEC ${n} ${nom} : ${e.message}`);
    process.exit(1);
  }
}

await cas('alice écrit son fichier chiffré', true, () => uploadBytes(ref(alice, `users/alice/documents/${ID}`), chiffre(), BIN));
await cas('alice relit son fichier', true, () => getBytes(ref(alice, `users/alice/documents/${ID}`)));
await cas('alice liste ses fichiers', true, () => listAll(ref(alice, 'users/alice/documents')));
await cas('bob ne lit pas le fichier d’alice', false, () => getBytes(ref(bob, `users/alice/documents/${ID}`)));
await cas('bob ne liste pas les fichiers d’alice', false, () => listAll(ref(bob, 'users/alice/documents')));
await cas('bob n’écrit pas chez alice', false, () => uploadBytes(ref(bob, `users/alice/documents/${ID2}`), chiffre(), BIN));
await cas('bob n’efface pas chez alice', false, () => deleteObject(ref(bob, `users/alice/documents/${ID}`)));
await cas('sans compte : rien en lecture', false, () => getBytes(ref(anon, `users/alice/documents/${ID}`)));
await cas('sans compte : rien en écriture', false, () => uploadBytes(ref(anon, `users/alice/documents/${ID2}`), chiffre(), BIN));
await cas('un fichier ne se remplace pas', false, () => uploadBytes(ref(alice, `users/alice/documents/${ID}`), chiffre(), BIN));
await cas('identifiant hors format refusé', false, () => uploadBytes(ref(alice, 'users/alice/documents/../../x'), chiffre(), BIN));
await cas('identifiant au hasard refusé', false, () => uploadBytes(ref(alice, 'users/alice/documents/photo.jpg'), chiffre(), BIN));
await cas('type autre que binaire refusé (une image en clair)', false, () => uploadBytes(ref(alice, `users/alice/documents/${ID2}`), chiffre(), { contentType: 'image/jpeg' }));
await cas('fichier trop court pour être chiffré refusé', false, () => uploadBytes(ref(alice, `users/alice/documents/${ID2}`), chiffre(10), BIN));
await cas('fichier de plus de 10 Mo (fiche comprise) refusé', false, () => uploadBytes(ref(alice, `users/alice/documents/${ID2}`), chiffre(10 * 1024 * 1024 + 4100 + 30), BIN));
await cas('fichier de 10 Mo, fiche comprise, accepté', true, () => uploadBytes(ref(alice, `users/alice/documents/${ID2}`), chiffre(10 * 1024 * 1024 + 4100 + 29), BIN));
await cas('hors du coffre : fermé', false, () => uploadBytes(ref(alice, `users/alice/${ID}`), chiffre(), BIN));
await cas('alice efface son fichier', true, () => deleteObject(ref(alice, `users/alice/documents/${ID}`)));

await env.cleanup();
console.log(`${n} cas : tous conformes`);
process.exit(0);
