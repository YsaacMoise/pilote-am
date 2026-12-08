// T-161 : abattement spécifique des assistants maternels (CGI art. 80 sexies), trois corrections relevées par T-159.
// 1. Jours après BAREMES_VERIFIES_JUSQU_AU : pas d'abattement calculé (T-023). T-162 : ces mois ne sont plus comptés du tout.
// 2. Repas sans valeur officielle : touche les sommes reçues, pas l'abattement (deux champs séparés).
// 3. Garde qui passe minuit (nuit, 24 h de suite) : abattement de ces jours non calculé, dit (texte muet sur le décompte).
// Attendus 2026 : situations T159 du comparateur, refaites à la main par la relecture T-159 (rapports/T-159-relectures.md).
import { describe, expect, it } from 'vitest';
import type { Contract, DayRec, Planning } from '../src/engine/model';
import { makeCtx } from '../src/engine/payroll';
import { fiscalYear, messagesFiscal, MESSAGE_MOIS_BAREMES_ATTENDUS } from '../src/engine/fiscal';
import { BAREMES_VERIFIES_JUSQU_AU, ratesAt } from '../src/engine/rates';

function week(start: string, end: string, days = [1, 2, 3, 4, 5]): Planning {
  const p: Planning = {};
  for (const d of days) p[d] = [{ start, end }];
  return p;
}

function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'c1', child: 'Léa', family: 'Martin', color: 0, start: '2025-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
    planning: week('08:00', '17:00'), rateNet: 350, majoration: 10, entretienJour: 0, repasPrix: 0, repasParJour: 0,
    kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2025-09-01',
    alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false,
    balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0, ...over,
  };
}

const rec = (date: string, r: Partial<DayRec>): DayRec => ({ key: `c1|${date}`, cid: 'c1', date, ...r });

describe('T-161 (1) : pas de SMIC après la date des barèmes vérifiés', () => {
  it('la date des barèmes vérifiés est le 31/12/2026 (sinon revoir les attendus ci-dessous)', () => {
    expect(BAREMES_VERIFIES_JUSQU_AU).toBe('2026-12-31');
  });

  it('2026 inchangé : année complète, 9 h, métropole : 923 169 c, 252 jours, complet', () => {
    // 101 × 3 × 12,02 + 129 × 3 × 12,31 + 22 × 3 × 12,51 = 9 231,69 € (situation T159-2026-9H-ME).
    const f = fiscalYear(makeCtx(contract(), [], [], '2026-12-31'), 2026);
    expect(f.abattementBrut).toBe(923169);
    expect(f.jours).toBe(252);
    expect(f.joursCourts).toBe(0);
    expect(f.smics).toEqual([1202, 1231, 1251]);
    expect(f.abattementNonGere).toBeUndefined();
    expect(f.nonGere).toBeUndefined();
  });

  // T-162 : ces trois tests figeaient l'abattement seul refusé en 2027 (sommes comptées, revenu « non calculé »). Les
  // sommes de 2027 reposaient sur les barèmes de 2026 (brut estimé, CSG non déductible et CRDS) : le mois entier n'est plus
  // compté, comme l'écran Mois le refuse (T-103 D4). Attendus changés en conséquence.
  it('2027 (janvier à mars, 9 h) : mois non comptés (ni sommes ni jours), message présent (T-162)', () => {
    const c = contract({ start: '2027-01-04', trackedFrom: '2027-01-04' });
    const f = fiscalYear(makeCtx(c, [], [], '2027-03-31'), 2027, 0, '2027-03');
    expect(f.jours).toBe(0);
    expect(f.recu).toBe(0);
    expect(f.abattementBrut).toBe(0);
    expect(f.abattement).toBe(0);
    expect(f.smics).toEqual([]);
    expect(f.abattementNonGere).toBe(MESSAGE_MOIS_BAREMES_ATTENDUS);
    expect(f.abattementNonGere).toMatch(/Les barèmes en vigueur après le 31\/12\/2026 ne sont pas encore dans l’app/);
    expect(f.moisSansBaremes).toBe(true);
    expect(f.abattementPartielSurSommes).toBe(false);
    // T-023 : aucun SMIC d'une autre période dans l'étiquette (0 : pas de montant affiché).
    expect(f.smic).toBe(0);
  });

  it('2026 jusqu’à décembre puis 2027 du même contrat : 2026 complet, sans indicateur ; 2027 non compté (T-162)', () => {
    const c = contract({ start: '2026-11-01', trackedFrom: '2026-11-01' });
    const ctx = makeCtx(c, [], [], '2027-02-15');
    const a26 = fiscalYear(ctx, 2026);
    expect(a26.abattementBrut).toBe(156426);
    expect(a26.abattementPartielSurSommes).toBe(false);
    expect(a26.moisSansBaremes).toBe(false);
    expect(a26.messages).toEqual([]);
    const a27 = fiscalYear(ctx, 2027, 0, '2027-02');
    expect(a27.abattementBrut).toBe(0);
    expect(a27.abattementPartielSurSommes).toBe(false);
    expect(a27.moisSansBaremes).toBe(true);
    expect(a27.messages).toEqual([{ date: '2027-01-01', texte: MESSAGE_MOIS_BAREMES_ATTENDUS }]);
  });

  it('2027 à Mayotte : même refus (le SMIC de Mayotte de 2027 n’est pas dans l’app non plus)', () => {
    const c = contract({ start: '2027-01-04', trackedFrom: '2027-01-04', mayotte: true });
    const f = fiscalYear(makeCtx(c, [], [], '2027-03-31'), 2027, 0, '2027-03');
    expect(f.abattementBrut).toBe(0);
    expect(f.abattementNonGere).toBe(MESSAGE_MOIS_BAREMES_ATTENDUS);
  });

  it('année 2026 arrêtée en cours d’année (upTo) : inchangée, complète', () => {
    // Situation T159-2026-11-DEBUT : contrat du 01/11/2026. Novembre : 20 × 3 × 12,31 = 738,60 € ; jusqu'à décembre :
    // + 22 × 3 × 12,51 = 825,66 €, soit 1 564,26 €.
    const c = contract({ start: '2026-11-01', trackedFrom: '2026-11-01' });
    const nov = fiscalYear(makeCtx(c, [], [], '2026-12-31'), 2026, 0, '2026-11');
    expect(nov.abattementBrut).toBe(73860);
    expect(nov.jours).toBe(20);
    expect(nov.abattementNonGere).toBeUndefined();
    const dec = fiscalYear(makeCtx(c, [], [], '2026-12-31'), 2026, 0, '2026-12');
    expect(dec.abattementBrut).toBe(156426);
    expect(dec.abattementNonGere).toBeUndefined();
  });
});

describe('T-161 (2) : repas sans valeur officielle, à part de l’abattement', () => {
  it('2025, repas fournis par les parents : abattement calculé et complet, message des repas dans nonGere seul', () => {
    // urssaf.fr (T-025 C-6) : aucune valeur 2025 du repas lue à une source admise. Le SMIC 2025 est dans l'app.
    expect(ratesAt('2025-06-01')!.repasAvantage).toBeUndefined();
    const avec = fiscalYear(makeCtx(contract({ start: '2025-01-06', trackedFrom: '2025-01-06', repasParents: true }), [], [], '2025-12-31'), 2025);
    const sans = fiscalYear(makeCtx(contract({ start: '2025-01-06', trackedFrom: '2025-01-06' }), [], [], '2025-12-31'), 2025);
    expect(avec.abattementNonGere).toBeUndefined();
    expect(avec.nonGere).toMatch(/valeur officielle du repas pour cette année n’est pas dans l’app/);
    expect(avec.abattementBrut).toBeGreaterThan(0);
    expect(avec.abattementBrut).toBe(sans.abattementBrut);
    expect(avec.jours).toBe(sans.jours);
    // Un seul SMIC en 2025 : 3 × SMIC × jours (journées de 9 h, aucune de moins de 8 h).
    expect(avec.smics).toHaveLength(1);
    expect(avec.abattementBrut).toBe(3 * avec.smics[0] * avec.jours);
    expect(avec.repasParents).toBe(0);
  });
});

describe('T-161 (3) : garde qui passe minuit (CGI art. 80 sexies al. 3 ; BOFiP BOI-RSA-CHAMP-10-20-10 § 480 à 500)', () => {
  // Septembre 2026 : 22 jours ouvrés, SMIC 12,31 €. Sans garde de nuit : 22 × 3 × 12,31 = 812,46 €.
  const c = contract({ start: '2026-09-01', trackedFrom: '2026-09-01' });
  const calc = (recs: DayRec[]) => fiscalYear(makeCtx(c, recs, [], '2026-09-30'), 2026, 0, '2026-09');

  it('sans garde de nuit : 812,46 €, complet', () => {
    const f = calc([]);
    expect(f.abattementBrut).toBe(81246);
    expect(f.abattementNonGere).toBeUndefined();
  });

  it('garde du mardi 08:00 au mercredi 08:00 : ces deux jours sans abattement, dit ; les 20 autres calculés', () => {
    const f = calc([rec('2026-09-08', { pres: [{ a: '08:00', d: '23:59' }] }), rec('2026-09-09', { pres: [{ a: '00:00', d: '08:00' }] })]);
    expect(f.jours).toBe(22);
    expect(f.abattementBrut).toBe(20 * 3 * 1231);
    expect(f.abattementNonGere).toMatch(/Garde qui passe minuit.*08\/09\/2026, 09\/09\/2026/);
    expect(f.abattementNonGere).toMatch(/article 80 sexies/);
    expect(f.abattementPartielSurSommes).toBe(true);
  });

  it('08:00 à 23:59 sans suite le lendemain : calculé normalement', () => {
    const f = calc([rec('2026-09-08', { pres: [{ a: '08:00', d: '23:59' }] })]);
    expect(f.abattementNonGere).toBeUndefined();
    expect(f.abattementPartielSurSommes).toBe(false);
    expect(f.abattementBrut).toBe(81246);
  });

  it('journée entière (00:00 à 23:59) : abattement non calculé ce jour', () => {
    const f = calc([rec('2026-09-15', { pres: [{ a: '00:00', d: '23:59' }] })]);
    expect(f.abattementBrut).toBe(21 * 3 * 1231);
    expect(f.abattementNonGere).toMatch(/15\/09\/2026/);
  });

  it('garde du soir qui finit avant minuit, ou matin tôt sans veille jusqu’à minuit : calculée normalement', () => {
    const f = calc([rec('2026-09-08', { pres: [{ a: '08:00', d: '23:00' }] }), rec('2026-09-09', { pres: [{ a: '00:00', d: '08:00' }] })]);
    expect(f.abattementNonGere).toBeUndefined();
    expect(f.abattementBrut).toBe(81246);
  });
});

describe('T-161 (relecture) : chaque message de l’écran Impôts une seule fois', () => {
  it('mois refusés, fin de CDD, deux enfants : aucun message en double ; mois refusé sans indicateur « sommes »', () => {
    // Accueil occasionnel sans période d'accueil : mois refusés (T-031). CDD fini le 31/10/2026 : message de fin de CDD.
    const c1 = contract({ accueilOccasionnel: true, cdd: true, cddTerme: '2026-10-31', cddMotif: 'remplacement', end: '2026-10-31' } as Partial<Contract>);
    const c2 = contract({ id: 'c2', child: 'Tom', accueilOccasionnel: true });
    const f1 = fiscalYear(makeCtx(c1, [], [], '2026-12-31'), 2026);
    const f2 = fiscalYear(makeCtx(c2, [], [], '2026-12-31'), 2026);
    expect(f1.abattementNonGere).toMatch(/Septembre 2026 n’est pas calculé/);
    expect(f1.nonGere ?? '').not.toMatch(/n’est pas calculé \(cas non géré\)/);
    expect(f1.abattementPartielSurSommes).toBe(false);
    const liste = messagesFiscal([f1, f2]);
    expect(new Set(liste).size).toBe(liste.length);
    for (const mois of ['Mars', 'Septembre', 'Octobre']) {
      expect(liste.filter((t) => t.includes(`${mois} 2026 n’est pas calculé`))).toHaveLength(1);
    }
    // Chaque message isolé n'est contenu dans aucun autre (pas de chaîne réunissant plusieurs messages).
    for (const t of liste) expect(liste.filter((u) => u.includes(t))).toHaveLength(1);
  });
});
