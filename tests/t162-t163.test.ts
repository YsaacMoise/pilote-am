// T-162 : mois après la date des barèmes vérifiés (BAREMES_VERIFIES_JUSQU_AU) : ni sommes ni jours comptés (T-023).
// T-163 : restes de la contre-vérification de T-161 (rapports/T-161-relectures.md).
// Attendus : abattement = 3 × SMIC horaire × jours (CGI art. 80 sexies al. 1), plafonné au total des sommes reçues de tous
// les enfants (BOI-RSA-CHAMP-10-20-10 § 490, remarque 2). SMIC : 12,31 € en septembre 2026, 12,51 € en décembre 2026
// (rates.ts, décret n° 2026-1082).
import { describe, expect, it } from 'vitest';
import type { Contract, DayRec, Planning } from '../src/engine/model';
import { makeCtx } from '../src/engine/payroll';
import { computeMonth } from '../src/engine/month';
import {
  fiscalYear, fiscalYears, messagesFiscal, revenuCertain, MESSAGE_MOIS_AVANT_BAREMES, MESSAGE_MOIS_BAREMES_ATTENDUS, PART_NON_DEDUCTIBLE,
} from '../src/engine/fiscal';
import { BAREMES_VERIFIES_JUSQU_AU } from '../src/engine/rates';

function week(start: string, end: string, days = [1, 2, 3, 4, 5]): Planning {
  const p: Planning = {};
  for (const d of days) p[d] = [{ start, end }];
  return p;
}

function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'c1', child: 'Léa', family: 'Martin', color: 0, start: '2026-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
    planning: week('08:00', '17:00'), rateNet: 350, majoration: 10, entretienJour: 0, repasPrix: 0, repasParJour: 0,
    kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-09-01',
    alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false,
    balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0, ...over,
  };
}

const rec = (cid: string, date: string, r: Partial<DayRec>): DayRec => ({ key: `${cid}|${date}`, cid, date, ...r });
// Garde du mardi 08/09/2026 08:00 au mercredi 09/09/2026 08:00 : abattement de ces deux jours non calculé (T-161).
const nuit = (cid = 'c1') => [rec(cid, '2026-09-08', { pres: [{ a: '08:00', d: '23:59' }] }), rec(cid, '2026-09-09', { pres: [{ a: '00:00', d: '08:00' }] })];

describe('T-162 : mois après la date des barèmes vérifiés', () => {
  it('la date des barèmes vérifiés est le 31/12/2026 (sinon revoir les attendus ci-dessous)', () => {
    expect(BAREMES_VERIFIES_JUSQU_AU).toBe('2026-12-31');
  });

  // Contrat du 01/12/2026, 9 h du lundi au vendredi, horloge au 28/02/2027.
  const c = contract({ start: '2026-12-01', trackedFrom: '2026-12-01' });
  const ctx = makeCtx(c, [], [], '2027-02-28');

  it('décembre 2026 inchangé : 22 jours × 3 × 12,51 € = 825,66 € ; sommes = net + CSG non déductible et CRDS du mois', () => {
    const f = fiscalYear(ctx, 2026);
    expect(f.jours).toBe(22);
    expect(f.abattementBrut).toBe(22 * 3 * 1251);
    const dec = computeMonth(ctx, '2026-12', 0);
    expect(f.recu).toBe(dec.netTotal + Math.round(dec.brutEstime * PART_NON_DEDUCTIBLE) + dec.entretien + dec.repas + dec.km);
    expect(f.messages).toEqual([]);
    expect(f.moisSansBaremes).toBe(false);
    // Même résultat qu'avant 2027 : les mois de 2027 ne touchent pas 2026.
    expect(f).toEqual(fiscalYear(makeCtx(c, [], [], '2026-12-31'), 2026));
  });

  it('janvier et février 2027 : sommes et jours non comptés, un message, aucun brut demandé', () => {
    // Avant T-162 : sommes de 2027 comptées (brut estimé aux barèmes de 2026), abattement seul refusé.
    expect(computeMonth(ctx, '2027-01', 0).netTotal).toBeGreaterThan(0);
    const f = fiscalYear(ctx, 2027, 0, '2027-02');
    expect(f.recu).toBe(0);
    expect(f.netImposable).toBe(0);
    expect(f.jours).toBe(0);
    expect(f.abattementBrut).toBe(0);
    expect(f.brutInconnu).toBe(false);
    expect(f.partiel).toBe(false);
    expect(f.moisSansBaremes).toBe(true);
    expect(f.abattementPartielSurSommes).toBe(false);
    expect(f.messages).toEqual([{ date: '2027-01-01', texte: MESSAGE_MOIS_BAREMES_ATTENDUS }]);
    // Message vrai même après la publication des barèmes de 2027 : il dit qu'ils ne sont pas dans l'app.
    expect(MESSAGE_MOIS_BAREMES_ATTENDUS).toBe('Les barèmes en vigueur après le 31/12/2026 ne sont pas encore dans l’app : les mois qui suivent ne sont pas comptés (sommes reçues et jours d’accueil). L’app les compte dès que ces barèmes y sont ajoutés.');
  });

  it('écran : revenu imposable 2027 et reste de l’enfant « non calculé » (pas 0 €)', () => {
    const e = revenuCertain(fiscalYears([ctx], 2027, 0, '2027-02'));
    expect(e.totalNonCalcule).toBe(true);
    expect(e.sommesSansAbattement).toBe(false);
    expect(e.resteNonCalcule).toEqual([true]);
    // Direction (08/12/2026) : l'AM a été payée en 2027 ; aucun montant partiel (0 €) : tous « non calculé ».
    expect(e.anneeNonCalculee).toBe(true);
    // 2026 : tout est chiffré.
    const e26 = revenuCertain(fiscalYears([ctx], 2026));
    expect(e26.anneeNonCalculee).toBe(false);
    expect(e26.totalNonCalcule).toBe(false);
    expect(e26.resteNonCalcule).toEqual([false]);
  });
});

describe('T-163 (1) : mois d’avant le 01/01/2022 repris de bulletins', () => {
  const histo = ['2021-09', '2021-10', '2021-11', '2021-12'].map((month) => ({ month: month as `${number}-${number}`, net: 50000, brut: 64000, jours: 20, source: 'manuel' as const }));
  const c = contract({ start: '2021-09-01', trackedFrom: '2022-01-03', history: histo });
  const ctx = makeCtx(c, [], [], '2022-01-31');

  it('sommes et jours non comptés (SMIC de 2021 absent de l’app : abattement impossible), message, revenu non calculé', () => {
    // Avant T-163 : sommes comptées, abattement 0 faute de SMIC de 2021 dans l'app, indicateur faux.
    const f = fiscalYear(ctx, 2021);
    expect(f.recu).toBe(0);
    expect(f.jours).toBe(0);
    expect(f.moisHistorique).toBe(0);
    expect(f.moisSansBaremes).toBe(true);
    expect(f.messages).toEqual([{ date: '2021-09-01', texte: MESSAGE_MOIS_AVANT_BAREMES }]);
    expect(MESSAGE_MOIS_AVANT_BAREMES).toMatch(/^Période non gérée : avant le 01\/01\/2022.*Ces mois ne sont pas comptés/);
    const e = revenuCertain(fiscalYears([ctx], 2021));
    expect(e.totalNonCalcule).toBe(true);
    expect(e.resteNonCalcule).toEqual([true]);
    expect(e.anneeNonCalculee).toBe(true);
  });
});

describe('T-162 (direction, 08/12/2026) : le mois refusé de T-031 garde ses montants partiels', () => {
  it('accueil occasionnel (mois refusés) : année chiffrée, pas « non calculé » entière', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', accueilOccasionnel: true });
    const rows = fiscalYears([makeCtx(c, [], [], '2026-12-31')], 2026);
    expect(rows[0].messages.some((m) => /n’est pas calculé \(cas non géré\)/.test(m.texte))).toBe(true);
    expect(rows[0].moisSansBaremes).toBe(false);
    expect(revenuCertain(rows).anneeNonCalculee).toBe(false);
  });
});

describe('T-163 (2) : abattement déjà à son plafond, revenu imposable certain à 0 €', () => {
  // Septembre 2026, 9 h × 5 jours, 3,00 € net de l'heure : salaire mensualisé 45 h × 52 ÷ 12 = 195 h × 3,00 € = 585 €,
  // plus les heures de la nuit, la CSG non déductible et la CRDS. Abattement des 20 jours calculés :
  // 20 × 3 × 12,31 € = 738,60 €, au-dessus des sommes reçues.
  const calc = (over: Partial<Contract>, recs: DayRec[]) => makeCtx(contract({ rateNet: 300, ...over }), recs, [], '2026-09-30');

  it('un enfant : 0 € certain, reste de l’enfant 0 € (pas « non calculé »)', () => {
    const [f] = fiscalYears([calc({}, nuit())], 2026, 0, '2026-09');
    expect(f.abattementPartielSurSommes).toBe(true);
    expect(f.abattementBrut).toBe(20 * 3 * 1231);
    expect(f.netImposable).toBeGreaterThan(58500);
    expect(f.recu).toBeLessThan(73860);
    expect(f.abattement).toBe(f.recu);
    expect(f.imposable).toBe(0);
    expect(revenuCertain([f])).toEqual({ anneeNonCalculee: false, totalNonCalcule: false, sommesSansAbattement: false, abattementNonCalcule: [false], resteNonCalcule: [false] });
  });

  it('un enfant sous le plafond (10 € net de l’heure) : non calculé, total et reste', () => {
    // 195 h × 10 € = 1 950 € de sommes reçues, au-dessus des 738,60 € d'abattement calculé.
    const [f] = fiscalYears([calc({ rateNet: 1000 }, nuit())], 2026, 0, '2026-09');
    expect(f.recu).toBeGreaterThan(195000);
    expect(revenuCertain([f])).toEqual({ anneeNonCalculee: false, totalNonCalcule: true, sommesSansAbattement: true, abattementNonCalcule: [false], resteNonCalcule: [true] });
  });

  it('deux enfants : total à 0 € certain ; la part de chaque enfant dépend de l’abattement manquant : non calculée', () => {
    // Plafond tous enfants réunis, réparti au prorata de l'abattement de chacun (plafonnerAbattement) : l'abattement
    // manquant des deux nuits de Léa changerait la part de Tom aussi.
    const a = calc({}, nuit());
    const b = calc({ id: 'c2', child: 'Tom' }, []);
    const rows = fiscalYears([a, b], 2026, 0, '2026-09');
    expect(rows.reduce((s, r) => s + r.abattementBrut, 0)).toBeGreaterThanOrEqual(rows.reduce((s, r) => s + r.recu, 0));
    expect(rows.reduce((s, r) => s + r.imposable, 0)).toBe(0);
    expect(revenuCertain(rows)).toEqual({ anneeNonCalculee: false, totalNonCalcule: false, sommesSansAbattement: false, abattementNonCalcule: [false, true], resteNonCalcule: [true, true] });
  });

  it('rien ne manque : tout est chiffré', () => {
    const rows = fiscalYears([calc({}, []), calc({ id: 'c2', child: 'Tom' }, [])], 2026, 0, '2026-09');
    expect(revenuCertain(rows)).toEqual({ anneeNonCalculee: false, totalNonCalcule: false, sommesSansAbattement: false, abattementNonCalcule: [false, false], resteNonCalcule: [false, false] });
  });
});

describe('Relecture T-162 (D1, M1) : deux enfants, des jours sans abattement chez l’un', () => {
  const calc = (over: Partial<Contract>, recs: DayRec[]) => makeCtx(contract({ rateNet: 300, ...over }), recs, [], '2026-09-30');

  it('D1 : la part de Tom ne peut que baisser quand l’abattement manquant de Léa s’ajoute : « non calculé » ; Léa garde son minimum', () => {
    const rows = fiscalYears([calc({}, nuit()), calc({ id: 'c2', child: 'Tom' }, [])], 2026, 0, '2026-09');
    // Plafond atteint : chaque part = abattement de l'enfant × sommes reçues totales ÷ abattements totaux.
    const R = rows[0].recu + rows[1].recu;
    const A = rows[0].abattementBrut + rows[1].abattementBrut;
    expect(A).toBeGreaterThan(R);
    expect(rows[1].abattement).toBe(R - rows[0].abattement);
    // Les deux nuits de Léa, si elles avaient un abattement (au moins un jour de 3 SMIC : 36,93 €), font baisser la part de Tom.
    const x = 3 * 1231;
    const tomApres = Math.round((rows[1].abattementBrut * R) / (A + x));
    expect(tomApres).toBeLessThan(rows[1].abattement);
    const leaApres = Math.round(((rows[0].abattementBrut + x) * R) / (A + x));
    expect(leaApres).toBeGreaterThan(rows[0].abattement);
    expect(revenuCertain(rows).abattementNonCalcule).toEqual([false, true]);
  });

  it('deux enfants qui ont chacun des nuits : le minimum de l’un ne tient plus, les deux lignes « non calculé »', () => {
    const rows = fiscalYears([calc({}, nuit()), calc({ id: 'c2', child: 'Tom' }, nuit('c2'))], 2026, 0, '2026-09');
    expect(rows.every((r) => r.abattementPartielSurSommes)).toBe(true);
    const R = rows[0].recu + rows[1].recu;
    const A = rows[0].abattementBrut + rows[1].abattementBrut;
    expect(A).toBeGreaterThan(R);
    // Les nuits de Tom seules recevant leur abattement (au moins 3 SMIC : 36,93 €) : la part de Léa baisse.
    const x = 3 * 1231;
    expect(Math.round((rows[0].abattementBrut * R) / (A + x))).toBeLessThan(rows[0].abattement);
    expect(revenuCertain(rows).abattementNonCalcule).toEqual([true, true]);
  });

  it('M1 (direction) : plafond atteint mais un mois refusé (T-031) chez l’autre enfant : revenu non calculé', () => {
    const rows = fiscalYears([calc({}, nuit()), calc({ id: 'c2', child: 'Tom', accueilOccasionnel: true }, [])], 2026, 0, '2026-09');
    expect(rows[1].messages.some((m) => /Septembre 2026 n’est pas calculé \(cas non géré\)/.test(m.texte))).toBe(true);
    expect(rows[1].sommesIncompletes).toBe(true);
    expect(rows.reduce((s, r) => s + r.abattementBrut, 0)).toBeGreaterThanOrEqual(rows.reduce((s, r) => s + r.recu, 0));
    const e = revenuCertain(rows);
    expect(e.totalNonCalcule).toBe(true);
    expect(e.sommesSansAbattement).toBe(true);
  });

  it('M1 : un seul enfant au plafond, repas sans valeur officielle (sommes manquantes) : non calculé', () => {
    const rows = fiscalYears([makeCtx(contract({ rateNet: 300, start: '2025-09-01', trackedFrom: '2025-09-01', repasParents: true }),
      [rec('c1', '2025-09-09', { pres: [{ a: '08:00', d: '23:59' }] }), rec('c1', '2025-09-10', { pres: [{ a: '00:00', d: '08:00' }] })], [], '2025-09-30')], 2025, 0, '2025-09');
    expect(rows[0].abattementPartielSurSommes).toBe(true);
    expect(rows[0].sommesIncompletes).toBe(true);
    expect(rows[0].abattementBrut).toBeGreaterThanOrEqual(rows[0].recu);
    expect(revenuCertain(rows).totalNonCalcule).toBe(true);
  });
});

describe('T-163 (3) : note « le reste d’un enfant peut être négatif » masquée quand ce reste est non calculé', () => {
  it('deux enfants plafonnés, un sans tout son abattement : la note n’a pas de reste à expliquer', () => {
    // L'écran affiche la note si l'abattement de l'enfant est réduit par le plafond ou si son reste est négatif, et
    // seulement si son reste est chiffré (resteNonCalcule faux).
    const rows = fiscalYears([makeCtx(contract({ rateNet: 300 }), nuit(), [], '2026-09-30'), makeCtx(contract({ id: 'c2', child: 'Tom', rateNet: 300 }), [], [], '2026-09-30')], 2026, 0, '2026-09');
    const e = revenuCertain(rows);
    rows.forEach((f, i) => {
      expect(f.abattement).toBeLessThan(f.abattementBrut);
      expect(e.resteNonCalcule[i]).toBe(true);
    });
  });
});

describe('T-163 (4) : messages rangés par date, tous enfants réunis, chacun une fois', () => {
  it('ordre par date entre enfants ; un message commun n’apparaît qu’une fois, à sa première date', () => {
    const l = messagesFiscal([
      { messages: [{ date: '2026-09-01', texte: 'S' }, { date: '2026-10-31', texte: 'CDD' }] },
      { messages: [{ date: '2026-03-01', texte: 'M' }, { date: '2026-09-01', texte: 'S' }] },
    ]);
    expect(l).toEqual(['M', 'S', 'CDD']);
  });

  it('cas réel : mois refusés de deux enfants (accueil occasionnel), fin de CDD : ordre des mois', () => {
    const c1 = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', accueilOccasionnel: true, cdd: true, cddTerme: '2026-10-31', cddMotif: 'remplacement', end: '2026-10-31' } as Partial<Contract>);
    const c2 = contract({ id: 'c2', child: 'Tom', start: '2026-01-05', trackedFrom: '2026-01-05', accueilOccasionnel: true });
    const liste = messagesFiscal([fiscalYear(makeCtx(c1, [], [], '2026-12-31'), 2026), fiscalYear(makeCtx(c2, [], [], '2026-12-31'), 2026)]);
    expect(new Set(liste).size).toBe(liste.length);
    const mois = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const rang = liste.map((t) => mois.findIndex((m) => t.startsWith(`${m} 2026 n’est pas calculé`))).filter((i) => i >= 0);
    expect(rang.length).toBeGreaterThan(1);
    expect(rang).toEqual([...rang].sort((a, b) => a - b));
    // Fin du CDD (31/10/2026) après le mois refusé d'octobre et avant celui de novembre.
    const cdd = liste.findIndex((t) => t.startsWith('Fin du CDD'));
    expect(cdd).toBeGreaterThan(liste.findIndex((t) => t.startsWith('Octobre 2026')));
    const nov = liste.findIndex((t) => t.startsWith('Novembre 2026'));
    if (nov >= 0) expect(cdd).toBeLessThan(nov);
  });
});
