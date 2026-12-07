// T-049 : parcours « Arvela ouverte en touchant un rappel » (contrôle du 05/12/2026 : à froid, les trois choix
// n'apparaissaient qu'une minute plus tard et « Déjà noté » était perdu). Démonstration, lundi 7/12/2026 à 17 h 36 :
// Adam est prévu de 8 h à 17 h 30. Aucun compte, aucune requête vers l'extérieur.
const { chromium } = require('playwright');
const Assistant = require('./e2e-assistant.cjs');
const path = require('path');
const fs = require('fs');
const base = process.env.BASE || 'http://localhost:4173/pilote-am/';
const cloud = process.env.CLOUD || '';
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

    // Demande du DG du 07/12/2026 : rappels activés d'office. Avec un compte (faux service), la carte « Rappels de pointage »
    // est en haut d'Aujourd'hui ; un toucher sur « Activer » suffit ; elle ne revient plus ensuite.
    if (cloud) {
      console.log('\n== Compte : rappels activés d’office, un seul toucher ==');
      await fetch(cloud + '/reset-all', { method: 'POST' });
      const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', hasTouch: true, isMobile: true });
      await ctx2.clock.install({ time: new Date('2026-12-07T10:00:00+01:00') });
      await ctx2.clock.resume();
      // Chromium sans écran répond toujours « refusé » aux notifications : le téléphone est simulé (pas encore demandé,
      // puis accordé au toucher), comme un iPhone qui n'a jamais vu la question.
      await ctx2.addInitScript(() => {
        Object.defineProperty(Notification, 'permission', { get: () => localStorage.getItem('e2e-permission') || 'default', configurable: true });
        Notification.requestPermission = () => { localStorage.setItem('e2e-permission', 'granted'); return Promise.resolve('granted'); };
      });
      const a = await ctx2.newPage();
      const err2 = [];
      a.on('pageerror', (e) => err2.push(e.message));
      await a.goto(base);
      await a.getByRole('button', { name: 'Créer mon compte gratuit' }).click();
      await Assistant.formulairePret(a);
      await a.getByLabel('Adresse e-mail').fill('rappel@exemple.fr');
      await a.getByLabel('Mot de passe').fill('Motdepasse-solide');
      await a.getByRole('button', { name: 'Créer mon compte' }).click();
      await Assistant.profil(a);
      await Assistant.ajouterEnfant(a, { prenom: 'Lou', famille: 'Petit', debut: '2026-11-02' });
      await a.goto(base + '#/');
      const carte = a.getByText('Rappels de pointage');
      await carte.first().waitFor({ timeout: 8000 });
      await a.screenshot({ path: path.join(out, 'rappel-carte.png'), fullPage: true });
      assert(true, 'avec un compte : la carte « Rappels de pointage » s’affiche sans rien régler');
      await a.getByRole('button', { name: 'Activer' }).click();
      await a.locator('.toast p', { hasText: 'Rappels activés.' }).waitFor({ timeout: 8000 });
      assert(true, 'un toucher sur « Activer » : « Rappels activés. »');
      await a.waitForTimeout(500);
      assert(!(await carte.count()), 'la carte disparaît une fois activé');
      await a.reload();
      await a.getByText('Lou').first().waitFor({ timeout: 8000 });
      await a.waitForTimeout(1500);
      assert(!(await a.getByText('Rappels de pointage').count()), 'la carte ne revient pas à la réouverture');
      const etat = await a.evaluate(() => ({ jeton: localStorage.getItem('pam-rappel-jeton') }));
      assert(!!etat.jeton, 'le jeton du téléphone est enregistré pour le compte');
      // Téléphone déjà autorisé mais sans jeton pour ce compte (autre appareil, réinstallation) : activé sans rien demander.
      await a.evaluate(() => localStorage.removeItem('pam-rappel-jeton'));
      await a.reload();
      await a.waitForFunction(() => !!localStorage.getItem('pam-rappel-jeton'), null, { timeout: 8000 });
      assert(!(await a.getByText('Rappels de pointage').count()), 'téléphone déjà autorisé : activé tout seul, sans carte');
      assert(err2.length === 0, `compte : aucune erreur JavaScript${err2.length ? ' : ' + err2.join(' | ') : ''}`);
    }
    console.log('\nParcours du rappel : tout est vert.');
  } catch (e) {
    await shot('echec').catch(() => {});
    for (const pg of b.contexts().flatMap((c) => c.pages())) await pg.screenshot({ path: path.join(out, 'rappel-echec-' + b.contexts().indexOf(pg.context()) + '.png'), fullPage: true }).catch(() => {});
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await b.close();
  }
})();
