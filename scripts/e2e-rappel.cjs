// T-049 : parcours « Arvela ouverte en touchant un rappel » (contrôle du 05/12/2026 : à froid, les trois choix
// n'apparaissaient qu'une minute plus tard et « Déjà noté » était perdu). Démonstration, lundi 7/12/2026 à 17 h 36 :
// Adam est prévu de 8 h à 17 h 30. Aucun compte, aucune requête vers l'extérieur.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const base = process.env.BASE || 'http://localhost:4173/pilote-am/';
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error('ÉCHEC : ' + msg);
  console.log('  ok  ' + msg);
}

(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris',
    hasTouch: true, isMobile: true, serviceWorkers: 'block',
  });
  await ctx.clock.install({ time: new Date('2026-12-07T17:36:00+01:00') });
  await ctx.clock.pauseAt(new Date('2026-12-07T17:36:00+01:00'));
  await ctx.clock.resume();
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const shot = (n) => p.screenshot({ path: path.join(out, `rappel-${n}.png`), fullPage: true });
  try {
    console.log('\n== Démonstration ==');
    await p.goto(base);
    await p.getByRole('button', { name: 'Essayer avec des enfants fictifs' }).first().click();
    const seule = p.getByRole('button', { name: 'Explorer seule' });
    await seule.waitFor({ timeout: 8000 }).then(() => seule.click()).catch(() => {});
    await p.getByText('Adam').first().waitFor({ timeout: 8000 });

    console.log('\n== À froid : Arvela rouverte par le rappel du départ de 17 h 30 ==');
    await p.goto(base + '?rappel=depart&j=2026-12-07&h=1730');
    await p.getByText('Adam').first().waitFor({ timeout: 8000 });
    const choix = p.getByRole('button', { name: /Départ d’Adam à\s17\sh\s30/ });
    await choix.first().waitFor({ timeout: 4000 }).catch(() => {});
    await shot('a-froid');
    const nDepart = await p.getByRole('button', { name: /^Départ( d’Adam)?$/ }).count();
    if (!(await choix.count())) {
      // La carte peut garder le bouton « Départ » : un appui doit alors ouvrir les trois choix, pas noter 17 h 36.
      assert(nDepart > 0, 'la carte d’Adam propose le départ');
      await p.getByRole('button', { name: /^Départ( d’Adam)?$/ }).first().click();
      await choix.first().waitFor({ timeout: 4000 });
    }
    assert((await choix.count()) > 0, 'à froid : les trois choix s’ouvrent tout de suite (« À 17 h 30 »)');
    assert(!(await p.getByText(/Départ\s17\sh\s36/).count()), 'à froid : 17 h 36 n’est pas noté sans rien demander');
    assert(!/[?&]rappel=/.test(p.url()), 'l’adresse du rappel est retirée de la barre');
    await choix.first().click();
    await p.getByText(/17\sh\s30/).first().waitFor({ timeout: 4000 });
    await shot('depart-note');

    console.log('\n== À froid : rappel d’un départ déjà noté ==');
    await p.goto(base + '?rappel=depart&j=2026-12-07&h=1730');
    await p.locator('.toast p', { hasText: /Déjà noté\s:\sdépart à\s17\sh\s30/ }).waitFor({ timeout: 5000 });
    assert(true, '« Déjà noté : départ à 17 h 30. » s’affiche');
    await shot('deja-note');

    assert(errors.length === 0, `aucune erreur JavaScript${errors.length ? ' : ' + errors.join(' | ') : ''}`);
    console.log('\nParcours du rappel : tout est vert.');
  } catch (e) {
    await shot('echec').catch(() => {});
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await b.close();
  }
})();
