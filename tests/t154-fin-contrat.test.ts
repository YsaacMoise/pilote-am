// T-154 (décision du DG du 01/12/2026) : après la fin d'un contrat. Documents de fin (CCN socle commun, art. 69), fermeture
// du lien des parents 2 mois après la déclaration du dernier mois (délai de modification Pajemploi), contrat archivé.
import { describe, expect, it } from 'vitest';
import type { Contract, Planning } from '../src/engine/model';
import { makeCtx } from '../src/engine/payroll';
import { buildSnapshot } from '../src/partage/snapshot';
import { debutPreavis, docsEnRetard, estArchive, fermetureEffective, fermetureLien, fermetureProche, lienAFermer, limiteDenonciation, reporterFermeture, sortLien } from '../src/engine/finContrat';

function week(start: string, end: string): Planning {
  const p: Planning = {};
  for (const d of [1, 2, 3, 4, 5]) p[d] = [{ start, end }];
  return p;
}
const base: Contract = {
  id: 'c1', child: 'Léo', family: 'Martin', color: 2, start: '2026-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
  planning: week('08:15', '17:30'), rateNet: 400, majoration: 10, entretienJour: 0, repasPrix: 0, repasParJour: 0,
  kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-09-01',
  balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0,
  alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false,
};

describe('T-154 : fermeture du lien des parents', () => {
  it('sans date de fin : rien', () => {
    expect(fermetureLien(base)).toBeUndefined();
    expect(estArchive(base, '2030-01-01')).toBe(false);
  });
  it('dernier mois déclaré : 2 mois après la déclaration', () => {
    const c = { ...base, end: '2026-11-13', declares: { '2026-11': '2026-11-28' } };
    expect(fermetureLien(c)).toBe('2027-01-28');
    expect(estArchive(c, '2027-01-27')).toBe(false);
    expect(estArchive(c, '2027-01-28')).toBe(true);
  });
  it('dernier mois pas noté déclaré : 2 mois après le 5 du mois suivant (dernier jour pour déclarer)', () => {
    expect(fermetureLien({ ...base, end: '2026-11-13' })).toBe('2027-02-05');
    // Seul le dernier mois compte.
    expect(fermetureLien({ ...base, end: '2026-11-13', declares: { '2026-10': '2026-10-30' } })).toBe('2027-02-05');
  });
  it('report : un mois de plus, cumulable ; un report plus tôt que le calcul ne raccourcit pas', () => {
    const c = { ...base, end: '2026-11-13', declares: { '2026-11': '2026-11-28' } };
    const r1 = reporterFermeture(c, '2027-01-22')!;
    expect(r1).toBe('2027-02-28');
    expect(fermetureLien({ ...c, lienJusqua: r1 })).toBe('2027-02-28');
    expect(reporterFermeture({ ...c, lienJusqua: r1 }, '2027-02-20')).toBe('2027-03-28');
    expect(fermetureLien({ ...c, lienJusqua: '2026-12-01' })).toBe('2027-01-28');
  });
});

describe('T-154 : préavis de 7 jours garanti (contrôle de la n° 98, R1 et R2)', () => {
  const partage = { id: 'x', secret: 's', code: '1234', salt: 'y', createdAt: 0 };
  const c = { ...base, end: '2026-11-13', declares: { '2026-11': '2026-11-28' }, partage };
  it('le préavis commence 7 jours avant, contrat terminé et lien ouvert seulement', () => {
    expect(debutPreavis(c, '2027-01-20')).toBe(false);
    expect(debutPreavis(c, '2027-01-21')).toBe(true);
    expect(debutPreavis({ ...c, partage: undefined }, '2027-01-21')).toBe(false);
    expect(debutPreavis({ ...c, preavisLe: '2027-01-21' }, '2027-01-22')).toBe(false);
    expect(debutPreavis({ ...c, end: '2027-02-01' }, '2027-01-25')).toBe(false);
  });
  it('cas normal : fermeture à la date calculée, préavis affiché les 7 jours d’avant', () => {
    const p = { ...c, preavisLe: '2027-01-21' };
    expect(fermetureProche(p, '2027-01-21')).toBe('2027-01-28');
    expect(lienAFermer(p, '2027-01-27')).toBe(false);
    expect(lienAFermer(p, '2027-01-28')).toBe(true);
    expect(lienAFermer(c, '2027-03-01')).toBe(false);
  });
  it('contrat fini depuis longtemps (R2) ou date de fin tapée dans le passé (R1) : 7 jours après le début du préavis', () => {
    const vieux = { ...c, end: '2026-06-30', declares: {} };
    expect(debutPreavis(vieux, '2026-12-01')).toBe(true);
    const p = { ...vieux, preavisLe: '2026-12-01' };
    expect(fermetureEffective(p, '2026-12-01')).toBe('2026-12-08');
    expect(fermetureProche(p, '2026-12-03')).toBe('2026-12-08');
    expect(lienAFermer(p, '2026-12-07')).toBe(false);
    expect(lienAFermer(p, '2026-12-08')).toBe(true);
    expect(fermetureEffective(vieux, '2026-12-01')).toBe('2026-12-08');
  });
  it('archive : à la date calculée ; l’écran Fin reste ouvert pour corriger', () => {
    expect(estArchive({ ...c, end: '2025-12-19', declares: {} }, '2026-12-01')).toBe(true);
  });
});

describe('T-154 : documents de fin (art. 69)', () => {
  it('rien n’est en retard avant la fin plus 2 semaines', () => {
    const c = { ...base, end: '2026-11-13' };
    expect(docsEnRetard(c, '2026-11-27')).toEqual([]);
    expect(docsEnRetard(c, '2026-11-28')).toEqual(['certificat', 'attestation', 'solde']);
    expect(docsEnRetard({ ...c, docsFin: { certificat: '2026-11-13', solde: '2026-11-14' } }, '2026-12-01')).toEqual(['attestation']);
    expect(docsEnRetard(base, '2030-01-01')).toEqual([]);
  });
  it('solde de tout compte : contestable 6 mois après la signature', () => {
    expect(limiteDenonciation('2026-11-14')).toBe('2027-05-14');
    expect(limiteDenonciation('2026-08-31')).toBe('2027-02-28');
  });
});

describe('T-154 : page des parents d’un contrat terminé', () => {
  it('garde les deux derniers mois du contrat et donne la date de fermeture', () => {
    const c = { ...base, end: '2026-11-13', declares: { '2026-11': '2026-11-28' } };
    const snap = buildSnapshot({ ctx: makeCtx(c, [], [], '2027-01-10'), journal: [], amName: 'Sonia', enfants: 0, now: 1 });
    expect(snap.mois.map((m) => m.month)).toEqual(['2026-10', '2026-11']);
    expect(snap.fermeLe).toBe('2027-01-28');
  });
  it('contrat en cours : pas de date de fermeture, mois précédent et mois en cours', () => {
    const snap = buildSnapshot({ ctx: makeCtx(base, [], [], '2026-11-04'), journal: [], amName: 'Sonia', enfants: 0, now: 1 });
    expect(snap.fermeLe).toBeUndefined();
    expect(snap.mois.map((m) => m.month)).toEqual(['2026-10', '2026-11']);
  });
});

describe('T-154 : sort du lien à l’envoi (deuxième contrôle de la n° 98)', () => {
  const partage = { id: 'x', secret: 's', code: '1234', salt: 'y', createdAt: 0 };
  const c = { ...base, end: '2026-06-30', declares: {}, partage };
  it('le jour où le préavis commence, le lien reste vivant (un lien effacé ne se rouvre jamais)', () => {
    const s = sortLien(c, '2026-12-01', new Set())!;
    expect(s).toEqual({ vivant: true, preavis: true, fermer: false, coupeAilleurs: false });
  });
  it('vivant chaque jour du préavis, fermé seulement à sa fin', () => {
    const p = { ...c, preavisLe: '2026-12-01' };
    for (const d of ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-07']) expect(sortLien(p, d, new Set())!.vivant).toBe(true);
    expect(sortLien(p, '2026-12-08', new Set())).toEqual({ vivant: false, preavis: false, fermer: true, coupeAilleurs: false });
  });
  it('lien coupé sur un autre appareil : retiré, sans préavis', () => {
    expect(sortLien(c, '2026-12-01', new Set(['x']))).toEqual({ vivant: false, preavis: false, fermer: false, coupeAilleurs: true });
  });
  it('contrat en cours : vivant, rien d’autre', () => {
    expect(sortLien({ ...base, partage }, '2026-12-01', new Set())).toEqual({ vivant: true, preavis: false, fermer: false, coupeAilleurs: false });
    expect(sortLien(base, '2026-12-01', new Set())).toBeUndefined();
  });
});
