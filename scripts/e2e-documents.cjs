// T-155 (décision du DG du 01/12/2026) : parcours automatisé du coffre de documents, avec le faux service en ligne
// (scripts/fake-cloud.mjs). Un PDF et une photo entrent au coffre depuis la fiche ; en ligne, rien de lisible ; le
// document se rouvre ; un document de fin coche sa case ; la suppression efface le fichier en ligne.
// Usage : VITE_FAKE_CLOUD=http://localhost:4180 npm run build ; node scripts/fake-cloud.mjs 4180 & node scripts/serve.mjs 4173 &
//         node scripts/e2e-documents.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const base = process.env.BASE || 'http://localhost:4173/pilote-am/';
const cloud = process.env.CLOUD || 'http://localhost:4180';
const out = path.join(__dirname, 'out', 't155');
fs.mkdirSync(out, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error('ÉCHEC : ' + msg);
  console.log('  ok  ' + msg);
}
async function attendreQue(cond, timeout, msg) {
  const fin = Date.now() + timeout;
  for (;;) {
    if (await cond()) return;
    if (Date.now() > fin) throw new Error('Délai dépassé : ' + msg);
    await new Promise((r) => setTimeout(r, 300));
  }
}
const post = (p, body) => fetch(cloud + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
const get = (p) => fetch(cloud + p).then((r) => r.json());
const dump = async (uid) => (await get(`/dump?uid=${uid}`)).docs;
const contratEnLigne = async (uid) => JSON.parse((await dump(uid)).find((d) => d.s === 'contracts' && d.k === 'c1').v);
async function contratQuand(uid, f) {
  let c;
  await attendreQue(async () => f((c = await contratEnLigne(uid))), 15000, 'contrat envoyé en ligne');
  return c;
}
const stable = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
const week = (start, end) => Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [{ start, end }]]));
const contrat = {
  id: 'c1', child: 'Lou', family: 'Petit', color: 1, start: '2026-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
  planning: week('08:00', '17:00'), rateNet: 400, majoration: 10, entretienJour: 400, entretienMode: 'jour', repasPrix: 0, repasParJour: 0, repasParents: true,
  kmTaux: 0, cpMode: 'juin', majoreFiscal: false, departement: '75', alsaceMoselle: false, mayotte: false, planningVariable: false,
  accueilOccasionnel: false, cdd: false, trackedFrom: '2026-09-01',
  balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0, cpSaisi: true }, history: [], createdAt: 1,
};
const reglages = { k: 'settings', v: { amName: 'Sonia', enfantsACharge: 0, onboarded: true, conditionsAcceptees: { version: '2026-11-26-2', date: today } } };
const PDF = '%PDF-1.4\n% Certificat de travail de Sonia Martin, NIR 2 85 07 75 123 456 78\n%%EOF\n';
// Photo : PNG de 2 x 2 pixels
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64');

(async () => {
  await post('/reset-all', {});
  const b = await chromium.launch();
  const email = 'sonia-docs@exemple.fr';
  const { uid } = await post('/create', { email, password: 'Motdepasse-solide' });
  await post('/write', { uid, d: 'ancien', docs: [{ s: 'kv', k: 'settings', v: stable(reglages) }, { s: 'contracts', k: 'c1', v: stable(contrat) }] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris', hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  if (process.env.DEBUG_DOCS) p.on('console', (m) => console.log('   [page]', m.type(), m.text().slice(0, 300)));
  await p.goto(base);
  await p.evaluate(({ uid, email }) => {
    for (const [k, v] of Object.entries({ 'pam-fake-user': JSON.stringify({ uid, email, verified: true }), 'pam-cloud-pending': uid, 'pam-mesure': 'non', 'pam-mesure-info': '1' })) localStorage.setItem(k, v);
  }, { uid, email });
  await p.reload();
  await attendreQue(() => p.evaluate(() => !!localStorage.getItem('pam-sante-chiffrement')), 30000, 'coffre prêt');

  console.log('\n== Fiche : un PDF entre au coffre ==');
  await p.goto(base + '#/enfant/c1');
  await p.getByRole('heading', { name: 'Documents' }).waitFor();
  await p.getByLabel('Type de document').selectOption('certificat');
  await p.locator('input[type=file]').setInputFiles({ name: 'certificat.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) });
  await p.getByText('Certificat de travail gardé').waitFor({ timeout: 15000 });
  let fichiers = (await get(`/file-list?uid=${uid}`)).ids;
  assert(fichiers.length === 1 && /^[0-9a-z]{6,10}-[0-9a-z]{16}$/.test(fichiers[0]), 'un fichier en ligne, au format d’identifiant des règles du stockage');
  const enLigne = Buffer.from((await get(`/file-get?uid=${uid}&id=${fichiers[0]}`)).data, 'base64');
  assert(enLigne[0] === 1 && enLigne.length > Buffer.byteLength(PDF) + 29 + 4, 'fichier en ligne : version 1, vecteur, fiche et fichier chiffrés, étiquette');
  assert(!/Sonia|%PDF|certificat|c1/.test(enLigne.toString('latin1')), 'en ligne : rien de lisible (ni le nom, ni l’en-tête PDF, ni le type, ni le contrat)');
  const c1 = await contratQuand(uid, (c) => c.documents?.length === 1);
  assert(c1.documents?.length === 1 && c1.documents[0].type === 'certificat' && !JSON.stringify(c1.documents).includes('certificat.pdf'), 'avec le contrat : le type et la date, jamais le nom du fichier');
  assert(c1.docsFin?.certificat === today, 'document de fin : sa case est cochée');

  console.log('\n== Une photo entre au coffre ==');
  await p.getByLabel('Type de document').selectOption('contrat');
  await p.locator('input[type=file]').setInputFiles({ name: 'IMG_0001.png', mimeType: 'image/png', buffer: PNG });
  await p.getByText('Contrat signé gardé').waitFor({ timeout: 15000 });
  const c1b = await contratQuand(uid, (c) => c.documents?.length === 2);
  assert(c1b.documents.find((d) => d.type === 'contrat')?.mime === 'image/jpeg', 'photo redessinée en JPEG avant le chiffrement');

  console.log('\n== T-157 : un bulletin de salaire, rangé par mois et par catégorie ==');
  await p.getByLabel('Type de document').selectOption('bulletin');
  await p.getByLabel('Mois payé').fill('2026-10');
  await p.locator('input[type=file]').setInputFiles({ name: 'bulletin.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) });
  await p.getByText('Bulletin de salaire octobre 2026 gardé').waitFor({ timeout: 15000 });
  const c1m = await contratQuand(uid, (c) => c.documents?.length === 3);
  assert(c1m.documents.find((d) => d.type === 'bulletin')?.mois === '2026-10', 'bulletin : le mois payé est gardé avec le contrat');
  const cats = await p.locator('.docs-cat').allTextContents();
  assert(JSON.stringify(cats) === JSON.stringify(['Contrat', 'Paie', 'Fin de contrat']), `catégories dans l’ordre (${cats.join(', ')})`);
  await p.screenshot({ path: path.join(out, 'fiche-documents.png'), fullPage: true });

  console.log('\n== Le document se rouvre ==');
  await p.getByRole('button', { name: /^Certificat de travail/ }).click();
  const lien = p.getByRole('link', { name: 'Ouvrir le PDF' });
  await lien.waitFor();
  assert((await lien.getAttribute('href')).startsWith('blob:'), 'PDF ouvert depuis le téléphone (adresse blob:, rien ne repasse par le réseau)');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Enregistrer sur le téléphone' }).click()]);
  const lu = fs.readFileSync(await dl.path(), 'latin1');
  assert(lu === PDF && /^Certificat de travail Lou \d{4}-\d{2}-\d{2}\.pdf$/.test(dl.suggestedFilename()), 'PDF déchiffré à l’identique, enregistré sous un nom clair');
  await p.screenshot({ path: path.join(out, 'document-ouvert.png') });
  await p.keyboard.press('Escape');

  console.log('\n== Suppression ==');
  await p.getByRole('button', { name: /^Supprimer : certificat de travail/ }).click();
  await p.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await attendreQue(async () => (await get(`/file-list?uid=${uid}`)).ids.length === 2, 10000, 'fichier effacé en ligne');
  const c1c = await contratQuand(uid, (c) => c.documents?.length === 2);
  assert(c1c.documents.length === 2 && !c1c.documents.some((d) => d.type === 'certificat'), 'document retiré du contrat, fichier effacé en ligne');

  console.log('\n== T-157 : « Mes documents » réunit les documents ==');
  await p.goto(base + '#/plus');
  await p.getByRole('link', { name: /Mes documents/ }).click();
  await p.getByRole('heading', { name: 'Lou' }).waitFor();
  const cats2 = await p.locator('.docs-cat').allTextContents();
  assert(JSON.stringify(cats2) === JSON.stringify(['Contrat', 'Paie']) && (await p.getByLabel('Type de document').count()) === 0, `Mes documents : par enfant puis catégorie, sans ajout (${cats2.join(', ')})`);
  await p.screenshot({ path: path.join(out, 'mes-documents.png'), fullPage: true });

  console.log('\n== Contrat enregistré sans ses documents par un autre téléphone (contrôle de la n° 99, R3) ==');
  // Le nettoyage du jour (premier lancement) doit être passé : sinon il ne repasserait pas avant demain.
  await attendreQue(() => p.evaluate(() => !!localStorage.getItem('pam-fichiers-nettoyes')), 20000, 'premier nettoyage du jour');
  const sansDocs = { ...c1c };
  delete sansDocs.documents;
  delete sansDocs.documentsSupprimes;
  await post('/write', { uid, d: 'autre-telephone', docs: [{ s: 'contracts', k: 'c1', v: stable(sansDocs) }] });
  await contratQuand(uid, (c) => !c.documents);
  // Ce téléphone reçoit la version de l'autre : le document disparaît de son contrat.
  await attendreQue(() => p.evaluate(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('pam-donnees', 1); q.onsuccess = () => r(q.result); });
    return new Promise((r) => { const q = db.transaction('contracts').objectStore('contracts').get('c1'); q.onsuccess = () => { r(!q.result?.documents?.length); db.close(); }; });
  }), 15000, 'version de l’autre téléphone reçue');
  await p.evaluate(() => localStorage.removeItem('pam-fichiers-nettoyes'));
  await p.reload();
  const c1d = await contratQuand(uid, (c) => c.documents?.length === 2);
  const ids = (l) => l.map((d) => d.id).sort().join(',');
  assert(ids(c1d.documents) === ids(c1c.documents) && c1d.documents.find((d) => d.type === 'bulletin')?.mois === '2026-10' && (await get(`/file-list?uid=${uid}`)).ids.length === 2, 'les fichiers ne sont pas effacés : ils reviennent seuls dans leur contrat, mois compris');
  assert(!c1d.documents.some((d) => d.type === 'certificat'), 'le document supprimé exprès ne revient pas');

  assert(erreurs.length === 0, `aucune erreur JavaScript (${erreurs.join(' | ')})`);
  await b.close();
  console.log('\nParcours du coffre de documents : conforme');
})().catch((e) => { console.error(e); process.exit(1); });
