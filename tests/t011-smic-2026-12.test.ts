// T-011 : paquet du SMIC du 1er décembre 2026 (moteur A).
// Source des valeurs : décret n° 2026-1082 du 25 novembre 2026 portant relèvement du salaire minimum de croissance,
// JORF n° 0276 du 26/11/2026, texte n° 8, lu sur Légifrance le 02/12/2026 (calculateur-arvela, rapports/veille-smic-2026-12.md) :
// art. 1, 1° « son montant est porté à 12,51 euros l'heure » ; art. 1, 2° « A Mayotte, son montant est fixé à 9,71 euros
// l'heure » ; art. 2 « le montant du minimum garanti [...] est fixé à 4,39 euros ». Avant : SMIC 12,31 €, Mayotte 9,56 €,
// MG 4,35 € (arrêté du 22 mai 2026).
// Entretien : CCN IDCC 3239, art. 114.1, journée de 9 h « sans pouvoir être inférieur à 90 % du minimum garanti », soit
// MG ÷ 10 par heure ; un plancher s'arrondit au centime supérieur (T-109, correction 3).
// Minimum légal : CASF D423-9, « ne peut être inférieure à 0,281 fois le montant du salaire minimum de croissance ».
// Minimum conventionnel : annexe 5 de la CCN, avenant n° 10 (4,20 € brut, 4,37 € avec le titre AM-AP), reconduit.
import { describe, expect, it } from 'vitest';
import type { Contract, Planning } from '../src/engine/model';
import { makeCtx, monthBase } from '../src/engine/payroll';
import { computeMonth } from '../src/engine/month';
import { fiscalYear } from '../src/engine/fiscal';
import {
  BAREMES_VERIFIES_JUSQU_AU, baremesAttendus, entretienHoraireMin, entretienPlancher, minConvDepuis, minimumBrut,
  minimumTitreAmAp, ratesAt, valeurDepuis,
} from '../src/engine/rates';
import { smicMayotte } from '../src/engine/regions';

function week(start: string, end: string, days = [1, 2, 3, 4, 5]): Planning {
  const p: Planning = {};
  for (const d of days) p[d] = [{ start, end }];
  return p;
}
function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'c1', child: 'Léa', family: 'Martin', color: 0, start: '2026-01-05', yearType: 'complete', weeks: 52, weeksOff: [],
    planning: week('08:00', '17:00'), rateNet: 350, majoration: 10, entretienJour: 0, repasPrix: 0, repasParJour: 0,
    kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-01-05',
    balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0,
    alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false, ...over,
  };
}

describe('T-011 : SMIC et MG au 1er décembre 2026 (décret n° 2026-1082)', () => {
  it('ratesAt : 12,51 € et 4,39 € du 01/12 au 31/12/2026 ; encore 12,31 € et 4,35 € le 30/11/2026', () => {
    expect(ratesAt('2026-12-01')).toMatchObject({ smic: 1251, mg: 439 });
    expect(ratesAt('2026-12-31')).toMatchObject({ smic: 1251, mg: 439 });
    expect(ratesAt('2026-11-30')).toMatchObject({ smic: 1231, mg: 435 });
    expect(ratesAt('2026-12-01')!.source).toMatch(/2026-1082/);
  });
  it('barèmes vérifiés jusqu’au 31/12/2026 : décembre calculé, janvier 2027 attendu', () => {
    expect(BAREMES_VERIFIES_JUSQU_AU).toBe('2026-12-31');
    expect(baremesAttendus('2026-12-15')).toBe(false);
    expect(baremesAttendus('2027-01-01')).toBe(true);
  });
  it('SMIC de Mayotte : 9,71 € au 01/12/2026, 9,56 € le 30/11/2026', () => {
    expect(smicMayotte('2026-12-01')).toBe(971);
    expect(smicMayotte('2026-11-30')).toBe(956);
  });
});

describe('T-011 : indemnité d’entretien (art. 114.1, MG ÷ 10 par heure)', () => {
  it('9 h : 3,96 € au 01/12/2026 (4,39 × 9 ÷ 10 = 3,951, centime supérieur) ; 3,92 € au 30/11/2026 (3,915)', () => {
    expect(entretienPlancher('2026-12-01', 540)).toBe(396);
    expect(entretienPlancher('2026-11-30', 540)).toBe(392);
    expect(entretienHoraireMin('2026-12-01')).toBe(43.9);
  });
  it('journée courte : le plancher de 2,65 € reste (5 h : 4,39 × 5 ÷ 10 = 2,195 €)', () => {
    expect(entretienPlancher('2026-12-01', 300)).toBe(265);
  });
});

describe('T-011 : minimum de salaire en décembre 2026', () => {
  it('minimum légal D423-9 : 0,281 × 12,51 € = 3,515 €, sous la grille ; minimum retenu 4,20 € (grille de l’annexe 5)', () => {
    const m = minimumBrut('2026-12-01')!;
    expect(m.legal).toBeCloseTo((281 * 1251) / 1000, 9); // 351,531 centimes
    expect(m.conv).toBe(420);
    expect(m.certain).toBe(420);
    expect(m.source).toBe('grille');
  });
  it('Mayotte : minimum légal 0,281 × 9,71 € = 2,729 €, minimum retenu 4,20 €', () => {
    const m = minimumBrut('2026-12-01', 'mayotte')!;
    expect(m.legal).toBeCloseTo((281 * 971) / 1000, 9);
    expect(m.certain).toBe(420);
  });
  it('la grille n’a pas changé : minimum cité depuis le 01/06/2026, net 3,28 €, 4,37 € avec le titre AM-AP', () => {
    expect(minConvDepuis('2026-12-15')).toBe('2026-06-01');
    expect(ratesAt('2026-12-15')!.minConvNet).toBe(328);
    expect(valeurDepuis('2026-12-15', 'minConvNet')).toBe('2026-06-01');
    expect(minimumTitreAmAp('2026-12-15')).toBe(437);
  });
});

describe('T-011 : mois complet de décembre 2026', () => {
  // Contrat de démonstration : 9 h par jour, du lundi au vendredi, 3,50 € net, entretien laissé au plancher.
  // Décembre 2026 : 23 jours du lundi au vendredi (le 1er est un mardi), moins le vendredi 25 (Noël, férié) = 22 jours.
  const ctx = makeCtx(contract(), [], [], '2027-01-05');
  it('le mois est calculé (plus de « barèmes attendus »), sans cas non géré', () => {
    const r = computeMonth(ctx, '2026-12');
    expect(r.nonGere).toEqual([]);
    expect(r.netTotal).toBeGreaterThan(0);
  });
  it('entretien au nouveau plancher : 22 jours × 3,96 €', () => {
    const b = monthBase(ctx, '2026-12');
    expect(b.presenceDays).toBe(22);
    expect(b.entretien).toBe(22 * 396);
  });
  it('abattement fiscal : le SMIC de décembre (12,51 €) entre dans les SMIC de l’année 2026', () => {
    expect(fiscalYear(ctx, 2026).smics).toEqual([1202, 1231, 1251]);
  });
});
