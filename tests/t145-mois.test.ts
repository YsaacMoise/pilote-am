import { describe, expect, it } from 'vitest';
import { moisParDefaut } from '../src/screens/Mois';
import { declarationLines, computeMonth } from '../src/engine/month';
import { makeCtx } from '../src/engine/payroll';
import type { Contract, DayRec, Planning } from '../src/engine/model';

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

// Cas du DG (Lucas, novembre 2026) : 45 h (9 h × 5), 11/11 férié chômé, un jour malade sans certificat (payé), 1 h en plus.
const lucas = (): Contract => ({ ...base(), planning: week('08:00', '17:00'), start: '2026-09-01', trackedFrom: '2026-09-01' });
const rec = (date: string, r: Partial<DayRec>): DayRec => ({ key: `c1|${date}`, cid: 'c1', date, ...r });
const heures = (recs: DayRec[]) => {
  const ctx = makeCtx(lucas(), [rec('2026-11-18', { abs: 'malade' }), ...recs], [], '2026-11-30');
  const r = computeMonth(ctx, '2026-11', 0);
  const l = declarationLines(ctx, r);
  return { r, normales: l.find((x) => x.label === 'Heures normales')!, maj: l.find((x) => x.label === 'Heures majorées')!.value };
};

describe('Case « Heures normales »', () => {
  it('mois sans heure en plus : les heures du contrat', () => {
    const { r, normales } = heures([]);
    expect(r.heuresNormales).toBe(195);
    expect(normales.hint).toBe('Les heures du contrat payées ce mois, arrondies à l’heure');
  });
  it('1 h en plus la semaine du férié : 37 h faites, pas au-delà des 45 h du contrat, heure normale nommée dans l’aide', () => {
    const { r, normales, maj } = heures([rec('2026-11-12', { pres: [{ a: '08:00', d: '18:00' }] })]);
    expect(r.heuresNormales).toBe(196);
    expect(r.complMin).toBe(0);
    expect(maj).toBe('0 h');
    expect(normales.hint).toBe('Les heures du contrat payées ce mois, arrondies à l’heure, dont 1 h en plus du planning une semaine avec absence');
  });
  it('1 h en plus une semaine pleine : 46 h faites, 1 heure majorée', () => {
    const { r, normales, maj } = heures([rec('2026-11-25', { pres: [{ a: '08:00', d: '18:00' }] })]);
    expect(r.heuresNormales).toBe(195);
    expect(maj).toBe('1 h');
    expect(normales.hint).toBe('Les heures du contrat payées ce mois, arrondies à l’heure');
  });
});
