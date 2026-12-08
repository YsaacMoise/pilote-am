// T-162 (relecture, M3) : écran Impôts d'une année dont les barèmes ne sont pas dans l'app. Démo, horloge 46 jours après
// BAREMES_VERIFIES_JUSQU_AU (lue dans src/engine/rates.ts ; le 15/02/2027 pour le 31/12/2026) : l'année s'affiche « non calculé », sans aucun montant en euros (hors « Comment c'est calculé ») ; bandeau des
// barèmes une seule fois ; aucune erreur de la page. Usage : BASE=http://localhost:4173/ node scripts/e2e-impots.cjs
const { chromium } = require('playwright');
const base = process.env.BASE || 'http://localhost:4173/';
// Date des barèmes lue dans les sources du site servi. Pour simuler un paquet de barèmes en cours d'année (31/03/2027 par
// exemple), changer BAREMES_VERIFIES_JUSQU_AU dans une copie du dépôt, la construire et lancer ce script depuis cette copie.
const rates = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'engine', 'rates.ts'), 'utf8');
const jusquAu = rates.match(/BAREMES_VERIFIES_JUSQU_AU: ISODate = '(\d{4}-\d{2}-\d{2})'/)[1];
const horloge = new Date(`${jusquAu}T10:00:00Z`); horloge.setUTCDate(horloge.getUTCDate() + 46);
const annee = horloge.getUTCFullYear();
const dateFr = jusquAu.split('-').reverse().join('/');
(async () => {
  const b = await chromium.launch();
  const ecarts = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await ctx.clock.install({ time: horloge });
  await ctx.clock.resume();
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base); await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'Essayer avec des enfants fictifs' }).first().click(); await p.waitForTimeout(1500);
  const seule = p.getByText('Explorer seule');
  if (await seule.count()) { await seule.first().click(); await p.waitForTimeout(800); }
  await p.evaluate(() => { location.hash = '#/fiscal'; }); await p.waitForTimeout(1000);
  const voir = p.getByText('Voir ma paie');
  if (await voir.count()) { await voir.first().click(); await p.waitForTimeout(500); }
  const titre = await p.locator('main h2').first().innerText();
  if (titre !== `Revenus ${annee}`) ecarts.push(`titre : ${titre}`);
  // Texte de l'écran sans le bloc « Comment c'est calculé » (barèmes cités en euros, voulus).
  const texte = await p.locator('main').evaluate((m) => { const c = m.cloneNode(true); c.querySelectorAll('details.more').forEach((d) => d.remove()); return c.innerText; });
  const euros = texte.match(/.{0,30}€/g) || [];
  if (euros.length) ecarts.push(`montants affichés sur ${annee} : ${euros.join(' | ')}`);
  if (!/non calculé/.test(texte)) ecarts.push('« non calculé » absent');
  const bandeau = texte.split(`Les barèmes en vigueur après le ${dateFr} ne sont pas encore dans l’app`).length - 1;
  if (bandeau !== 1) ecarts.push(`bandeau des barèmes affiché ${bandeau} fois`);
  if (errs.length) ecarts.push(`erreurs de la page : ${errs.join(' | ')}`);
  await b.close();
  if (ecarts.length) { console.error('ÉCHEC : ' + ecarts.join(' ; ')); process.exit(1); }
  console.log(`  ok  Impôts ${annee} au ${horloge.toISOString().slice(0, 10)} : « non calculé », aucun montant, bandeau une fois, aucune erreur`);
})().catch((e) => { console.error('ÉCHEC : ' + e.message); process.exit(1); });
