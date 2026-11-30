import { describe, expect, it } from 'vitest';
import { moisParDefaut } from '../src/screens/Mois';
import { declarationLines, computeMonth } from '../src/engine/month';
import { makeCtx } from '../src/engine/payroll';
import type { Contract, Planning } from '../src/engine/model';

// T-145 (questions du DG du 30/11/2026) : mois ouvert par défaut au début du mois ; aide de la case « Heures normales ».
function week(start: string, end: string, days = [1, 2, 3, 4, 5]): Planning {
  const p: Planning = {};
  for (const d of days) p[d] = [{ start, end }];
  return p;
}
const base = (): Contract => ({
  id: 'c1', child: 'Léa', family: 'Martin', color: 0, start: '2026-01-05', yearType: 'complete', weeks: 52, weeksOff: [],
  planning: week('08:00', '17:00'), rateNet: 350, majoration: 10, entretienJour: 0, repasPrix: 0, repasParJour: 0,
  kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-01-05',
  balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0,
  alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false,
});

describe('Mois ouvert par défaut', () => {
  it('du 1er au 5 : le mois précédent tant qu’il n’est pas noté déclaré', () => {
    expect(moisParDefaut([base()], '2026-12-01')).toBe('2026-11');
    expect(moisParDefaut([base()], '2026-12-05')).toBe('2026-11');
  });
  it('à partir du 6 : le mois en cours', () => {
    expect(moisParDefaut([base()], '2026-12-06')).toBe('2026-12');
  });
  it('mois précédent déclaré pour tous les enfants : le mois en cours', () => {
    const c = { ...base(), declares: { '2026-11': '2026-11-30' } } as Contract;
    expect(moisParDefaut([c], '2026-12-02')).toBe('2026-12');
  });
  it('un seul enfant pas encore déclaré suffit', () => {
    const a = { ...base(), declares: { '2026-11': '2026-11-30' } } as Contract;
    const b = { ...base(), id: 'c2', child: 'Tom' };
    expect(moisParDefaut([a, b], '2026-12-02')).toBe('2026-11');
  });
  it('janvier : décembre de l’année d’avant', () => {
    expect(moisParDefaut([base()], '2027-01-03')).toBe('2026-12');
  });
  it('aucun contrat le mois précédent : le mois en cours', () => {
    const c = { ...base(), start: '2026-12-01', trackedFrom: '2026-12-01' };
    expect(moisParDefaut([c], '2026-12-02')).toBe('2026-12');
  });
});

describe('Case « Heures normales »', () => {
  it('l’aide dit que les heures en plus n’y sont pas', () => {
    const c = base();
    const ctx = makeCtx(c, [], [], '2026-11-30');
    const l = declarationLines(ctx, computeMonth(ctx, '2026-11', 0)).find((x) => x.label === 'Heures normales');
    expect(l?.hint).toBe('Les heures du contrat payées ce mois, sans les heures en plus, arrondies à l’heure');
  });
});
