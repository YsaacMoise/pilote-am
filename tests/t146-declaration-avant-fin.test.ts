// T-146 (décision du DG du 30/11/2026) : déclaration Pajemploi faite avant la fin du mois (dès le 25).
// 1. L'entretien et les repas des jours prévus encore à venir sont comptés en estimation dans les cases et le total ;
//    `entretien` et `repas` restent les jours passés (impôts, fin de contrat). Les km ne se prévoient pas.
// 2. « C'est déclaré » garde les cases affichées ; si le mois change ensuite, l'app le dit, case par case.
// Porte : rapports/PORTE_T-146.md (CCN 114.1 : IE due par jour de travail effectif, donc estimation ; aucun délai chiffré).
import { describe, expect, it } from 'vitest';
import { annulerDeclare, changementsDepuisDeclaration, marquerDeclare, texteChangement, valeursDeclarees } from '../src/declares';
import { computeMonth, declarationLines, entretienDeclare, repasDeclare, totalAVerser } from '../src/engine/month';
import { makeCtx } from '../src/engine/payroll';
import { euros } from '../src/engine/money';
import type { Contract, DayRec, Planning } from '../src/engine/model';

function week(start: string, end: string, days = [1, 2, 3, 4, 5]): Planning {
  const p: Planning = {};
  for (const d of days) p[d] = [{ start, end }];
  return p;
}
const base = (o: Partial<Contract> = {}): Contract => ({
  id: 'c1', child: 'Lucas', family: 'Lyun', color: 0, start: '2026-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
  planning: week('08:00', '17:00'), rateNet: 400, majoration: 10, entretienJour: 400, entretienMode: 'jour', repasPrix: 300,
  repasParJour: 1, repasParents: false, kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-09-01',
  balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0,
  alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false, ...o,
} as Contract);
const rec = (date: string, r: Partial<DayRec>): DayRec => ({ key: `c1|${date}`, cid: 'c1', date, ...r });
const ligne = (c: Contract, recs: DayRec[], jour: string, label: string) => {
  const ctx = makeCtx(c, recs, [], jour);
  return declarationLines(ctx, computeMonth(ctx, '2026-11', 0)).find((x) => x.label === label)!;
};

// Novembre 2026 : 20 jours ouvrés hors 11 novembre. Au mercredi 25 : 17 jours passés, 3 prévus (26, 27, 30).
describe('Jours prévus comptés en estimation', () => {
  it('au 25/11 : 20 jours d’entretien et de repas, dont 3 prévus', () => {
    const ctx = makeCtx(base(), [], [], '2026-11-25');
    const r = computeMonth(ctx, '2026-11', 0);
    expect(r.presenceDays).toBe(17);
    expect(r.joursPrevus).toBe(3);
    expect(r.entretien).toBe(17 * 400); // jours passés seulement (impôts, fin de contrat)
    expect(entretienDeclare(r)).toBe(20 * 400);
    expect(repasDeclare(r)).toBe(20 * 300);
    const fin = computeMonth(makeCtx(base(), [], [], '2026-11-30'), '2026-11', 0);
    expect(totalAVerser(r)).toBe(totalAVerser(fin));
    const ie = ligne(base(), [], '2026-11-25', 'Indemnités d’entretien');
    expect(ie.value).toBe(euros(8000));
    expect(ie.hint).toBe('20 jours d’accueil, dont 3 prévus, estimation');
    expect(ligne(base(), [], '2026-11-25', 'Frais de repas').hint).toBe('Dont 3 jours prévus, estimation');
    expect(ligne(base(), [], '2026-11-25', 'Frais kilométriques').hint).toBe('Trajets notés au 25/11');
  });
  it('une absence déjà notée pour un jour à venir n’est pas comptée', () => {
    const ctx = makeCtx(base(), [rec('2026-11-27', { abs: 'parents' })], [], '2026-11-25');
    const r = computeMonth(ctx, '2026-11', 0);
    expect(r.joursPrevus).toBe(2);
    expect(entretienDeclare(r)).toBe(19 * 400);
  });
  it('mois terminé : aucune estimation, aide d’avant', () => {
    const ctx = makeCtx(base(), [], [], '2026-12-02');
    const r = computeMonth(ctx, '2026-11', 0);
    expect(r.joursPrevus ?? 0).toBe(0);
    expect(entretienDeclare(r)).toBe(20 * 400);
    expect(ligne(base(), [], '2026-12-02', 'Indemnités d’entretien').hint).toBe('20 jours d’accueil');
    expect(ligne(base(), [], '2026-12-02', 'Frais de repas').hint).toBeUndefined();
  });
  it('accueil occasionnel : pas d’estimation (T-147)', () => {
    const c = base({ planning: {}, accueilOccasionnel: true, majorationCompl: 0,
      accueils: [{ id: 'a1', du: '2026-11-02', au: '2026-11-30', planning: week('08:00', '17:00') }] } as unknown as Partial<Contract>);
    const r = computeMonth(makeCtx(c, [], [], '2026-11-25'), '2026-11', 0);
    expect(r.joursPrevus ?? 0).toBe(0);
  });
});

describe('Mois changé depuis « C’est déclaré »', () => {
  const declareLe25 = () => {
    const ctx = makeCtx(base(), [], [], '2026-11-25');
    const lignes = declarationLines(ctx, computeMonth(ctx, '2026-11', 0));
    return marquerDeclare(base(), '2026-11', '2026-11-25', valeursDeclarees(lignes));
  };
  it('rien ne change : aucun avis', () => {
    const c = declareLe25();
    const ctx = makeCtx(c, [], [], '2026-12-01');
    expect(changementsDepuisDeclaration(c, '2026-11', declarationLines(ctx, computeMonth(ctx, '2026-11', 0)))).toEqual([]);
  });
  it('l’enfant absent le 27 (payé) : entretien et repas changent, le salaire non', () => {
    const c = declareLe25();
    const ctx = makeCtx(c, [rec('2026-11-27', { abs: 'parents' })], [], '2026-12-01');
    const ch = changementsDepuisDeclaration(c, '2026-11', declarationLines(ctx, computeMonth(ctx, '2026-11', 0)));
    expect(ch).toEqual([
      { label: 'Indemnités d’entretien', avant: euros(8000), apres: euros(7600) },
      { label: 'Frais de repas', avant: euros(6000), apres: euros(5700) },
    ]);
    expect(texteChangement('novembre 2026', '2026-11-25', ch)).toBe(`Novembre 2026 a changé depuis la déclaration notée le 25/11. Indemnités d’entretien : ${euros(8000)} → ${euros(7600)} ; Frais de repas : ${euros(6000)} → ${euros(5700)}. Le parent corrige sa déclaration sur son compte Pajemploi.`);
    expect(texteChangement('novembre 2026', '2026-11-25', ch, true)).toContain('Corrigez votre déclaration sur votre compte Pajemploi.');
  });
  it('annuler « C’est déclaré » retire les valeurs gardées', () => {
    const c = annulerDeclare(declareLe25(), '2026-11');
    expect(c.declares).toBeUndefined();
    expect(c.declaresValeurs).toBeUndefined();
  });
  it('déclaré avant cette version (sans valeurs gardées) : aucun avis', () => {
    const c = marquerDeclare(base(), '2026-11', '2026-11-25');
    const ctx = makeCtx(c, [rec('2026-11-27', { abs: 'parents' })], [], '2026-12-01');
    expect(changementsDepuisDeclaration(c, '2026-11', declarationLines(ctx, computeMonth(ctx, '2026-11', 0)))).toEqual([]);
  });
});

describe('Textes du mois en cours selon l’estimation (réserve 1 du contrôle)', () => {
  it('relevé : « estimé » seulement si des jours prévus sont comptés (T-147 : accueil occasionnel aussi, heures comprises)', async () => {
    const { releveDonnees } = await import('../src/releve/donnees');
    const o = { amName: 'Awa', now: new Date('2026-11-25T10:00:00'), version: 't' };
    expect(releveDonnees(makeCtx(base(), [], [], '2026-11-25'), '2026-11', o).estime).toBe(true);
    const occ = base({ planning: {}, accueilOccasionnel: true, majorationCompl: 0,
      accueils: [{ id: 'a1', du: '2026-11-02', au: '2026-11-30', planning: week('08:00', '17:00') }] } as unknown as Partial<Contract>);
    const ro = releveDonnees(makeCtx(occ, [], [], '2026-11-25'), '2026-11', o);
    expect(ro.estime).toBe(true);
    expect(ro.estimeHeures).toBe(true);
    expect(releveDonnees(makeCtx(base(), [], [], '2026-11-25'), '2026-11', o).estimeHeures).toBe(false);
    expect(releveDonnees(makeCtx(base(), [], [], '2026-12-02'), '2026-11', { ...o, now: new Date('2026-12-02T10:00:00') }).estime).toBe(false);
  });
});
