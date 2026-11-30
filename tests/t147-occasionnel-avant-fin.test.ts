// T-147 (suite de la décision du DG du 30/11/2026 sur la T-146) : accueil occasionnel, déclaration faite avant la fin du mois.
// Le salaire se paie aussi par jour : les jours prévus encore à venir comptent comme faits (estimation), heures et salaire
// compris. Le calcul lui-même (computeMonth : impôts, fin de contrat) ne change pas.
// T-149 : l'avis « le mois a changé » compare des valeurs, pas des textes.
import { describe, expect, it } from 'vitest';
import type { AccueilOcc, Contract, DayRec } from '../src/engine/model';
import { makeCtx } from '../src/engine/payroll';
import { computeMonth, declarationLines, entretienDeclare, moisADeclarer, repasDeclare, totalAVerser } from '../src/engine/month';
import { texteMoisEnCours } from '../src/engine/resume';
import { changementsDepuisDeclaration, marquerDeclare, valeurCase } from '../src/declares';

const p8 = [{ start: '08:00', end: '16:00' }];
const semaine8 = { 1: p8, 2: p8, 3: p8, 4: p8, 5: p8 };
const contrat = (accueils: AccueilOcc[], over: Partial<Contract> = {}): Contract => ({
  id: 'o1', child: 'Tom', family: 'Durand', color: 0, start: '2026-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
  planning: {}, rateNet: 500, majoration: 25, majorationCompl: 0, entretienJour: 400, entretienMode: 'jour', repasPrix: 300,
  repasParJour: 1, repasParents: false, kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-09-01',
  balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0, alsaceMoselle: false,
  planningVariable: false, accueilOccasionnel: true, cdd: false, departement: '31', accueils, ...over,
} as Contract);
// Accueil du lundi 16 au vendredi 27/11/2026, 8 h par jour : 10 jours.
const A: AccueilOcc = { id: 'a1', du: '2026-11-16', au: '2026-11-27', planning: semaine8 };
const ligne = (ls: { label: string; value: string; hint?: string }[], label: string) => ls.find((l) => l.label === label)!;

describe('T-147 : accueil occasionnel, mois en cours', () => {
  it('au mercredi 25/11 : 8 jours passés, 2 prévus (26 et 27) comptés en estimation, comme le mois fini', () => {
    const ctx = makeCtx(contrat([A]), [], [], '2026-11-25');
    const reel = computeMonth(ctx, '2026-11', 0);
    const r = moisADeclarer(ctx, '2026-11', 0);
    const fin = computeMonth(makeCtx(contrat([A]), [], [], '2026-11-30'), '2026-11', 0);
    expect(reel.joursActivite).toBe(8);
    expect(r.occasionnelEstime).toBe(true);
    expect(r.joursPrevus).toBe(2);
    expect(r.joursActivite).toBe(10);
    expect(r.heuresNormales).toBe(80);
    expect(r.netTotal).toBe(fin.netTotal);
    expect(entretienDeclare(r)).toBe(10 * 400);
    expect(repasDeclare(r)).toBe(10 * 300);
    expect(totalAVerser(r)).toBe(totalAVerser(fin));
    // Jours passés gardés pour l'entretien et les repas (même forme que la T-146).
    expect(r.entretien).toBe(8 * 400);
    expect(r.presenceDays).toBe(8);
    // Le calcul lui-même ne bouge pas (impôts, fin de contrat).
    expect(reel.occasionnelEstime).toBeUndefined();
    expect(reel.joursActivite).toBe(8);
    const cases = declarationLines(ctx, r);
    expect(ligne(cases, 'Salaire net').hint).toBe('Dont 2 jours prévus, estimation');
    expect(ligne(cases, 'Jours d’activité').hint).toBe('Dont 2 jours prévus, estimation');
    expect(ligne(cases, 'Heures normales').hint).toContain('jours prévus compris (estimation)');
    expect(ligne(cases, 'Indemnités d’entretien').hint).toBe('10 jours d’accueil, dont 2 prévus, estimation');
    expect(texteMoisEnCours('2026-11', undefined, true, true)).toBe('Estimation : les heures, l’entretien et les repas des jours prévus jusqu’au 30/11 sont comptés.');
  });
  it('une absence déjà notée pour un jour à venir n’est pas comptée', () => {
    const recs: DayRec[] = [{ key: 'o1|2026-11-27', cid: 'o1', date: '2026-11-27', abs: 'parents' }];
    const r = moisADeclarer(makeCtx(contrat([A]), recs, [], '2026-11-25'), '2026-11', 0);
    expect(r.joursPrevus).toBe(1);
    expect(r.joursActivite).toBe(9);
  });
  it('aucun jour prévu à venir, mois fini ou contrat régulier : le mois tel quel', () => {
    const tard = makeCtx(contrat([A]), [], [], '2026-11-28');
    expect(moisADeclarer(tard, '2026-11', 0)).toEqual(computeMonth(makeCtx(contrat([A]), [], [], '2026-11-28'), '2026-11', 0));
    const apres = makeCtx(contrat([A]), [], [], '2026-12-02');
    expect(moisADeclarer(apres, '2026-11', 0).occasionnelEstime).toBeUndefined();
    const regulier = contrat([], { accueilOccasionnel: false, planning: semaine8 });
    expect(moisADeclarer(makeCtx(regulier, [], [], '2026-11-25'), '2026-11', 0).occasionnelEstime).toBeUndefined();
  });
});

describe('T-149 : l’avis compare des valeurs, pas des textes', () => {
  it('même valeur écrite autrement : pas de changement', () => {
    expect(valeurCase('12 h')).toBe(valeurCase('12 h 00'));
    expect(valeurCase('1 234,50 €')).toBe(valeurCase('1234,5 €'));
    expect(valeurCase('0 h')).toBe(valeurCase('0 min'));
    expect(valeurCase('10')).toBe(valeurCase(' 10 '));
    expect(valeurCase('45 min')).toBe(valeurCase('0 h 45'));
  });
  it('valeur différente : changement', () => {
    expect(valeurCase('12 h')).not.toBe(valeurCase('13 h'));
    expect(valeurCase('40,00 €')).not.toBe(valeurCase('40,01 €'));
    expect(valeurCase('10')).not.toBe(valeurCase('10 €'));
  });
  it('avis : un changement de format seul ne déclenche rien ; un vrai changement, si', () => {
    const c = marquerDeclare(contrat([A]), '2026-11', '2026-11-25', { 'Heures normales': '80 h', 'Salaire net': '400,00 €' });
    expect(changementsDepuisDeclaration(c, '2026-11', [{ label: 'Heures normales', value: '80 h 00' }, { label: 'Salaire net', value: '400 €' }])).toEqual([]);
    expect(changementsDepuisDeclaration(c, '2026-11', [{ label: 'Heures normales', value: '72 h' }])).toEqual([{ label: 'Heures normales', avant: '80 h', apres: '72 h' }]);
  });
});
