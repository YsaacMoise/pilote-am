// T-049 : rappels d'arrivée et de départ. Calcul sur le téléphone (src/rappels-pointage.ts) et ouverture sur les trois choix.
import { describe, expect, it } from 'vitest';
import type { AmLeave, Contract, DayRec, Planning } from '../src/engine/model';
import { makeCtx } from '../src/engine/payroll';
import {
  DELAI_RAPPEL_MIN, dejaNotes, ecartRappels, empreinte, heureTexte, instantLocal, lireAdresseRappel, rappelOuvertValide,
  rappelsAPlanifier, texteRappel,
} from '../src/rappels-pointage';
import { choixPointage, decisionAppui, nextAction } from '../src/screens/Today';

function week(start: string, end: string, days = [1, 2, 3, 4, 5]): Planning {
  const p: Planning = {};
  for (const d of days) p[d] = [{ start, end }];
  return p;
}
function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'c1', child: 'Léa', family: 'Martin', color: 0, start: '2026-01-05', yearType: 'complete', weeks: 52, weeksOff: [],
    planning: week('08:15', '17:30'), rateNet: 350, majoration: 10, entretienJour: 0, repasPrix: 0, repasParJour: 0,
    kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-01-05',
    balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0,
    alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false, ...over,
  };
}
const rec = (cid: string, date: string, r: Partial<DayRec>): DayRec => ({ key: `${cid}|${date}`, cid, date, ...r });
const LUNDI = '2026-12-07';
const DIM_SOIR = instantLocal('2026-12-06', '20:00');
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('T-049 : quels rappels', () => {
  it('chaque jour accueilli : arrivée 5 min après le début, départ 5 min après la fin, sur 7 jours (week-end exclu)', () => {
    const r = rappelsAPlanifier([makeCtx(contract(), [], [], LUNDI)], LUNDI, DIM_SOIR);
    expect(ids(r)).toEqual([
      '2026-12-07_0815_arrivee', '2026-12-07_1730_depart',
      '2026-12-08_0815_arrivee', '2026-12-08_1730_depart',
      '2026-12-09_0815_arrivee', '2026-12-09_1730_depart',
      '2026-12-10_0815_arrivee', '2026-12-10_1730_depart',
      '2026-12-11_0815_arrivee', '2026-12-11_1730_depart',
    ]);
    expect(r[1]).toEqual({ id: '2026-12-07_1730_depart', type: 'depart', jour: LUNDI, prevue: '17:30', envoi: instantLocal(LUNDI, '17:30') + DELAI_RAPPEL_MIN * 60000, n: 1 });
    expect(DELAI_RAPPEL_MIN).toBe(5);
  });
  it('pointage noté : plus de rappel pour lui', () => {
    const ctx = makeCtx(contract(), [rec('c1', LUNDI, { pres: [{ a: '08:20' }] })], [], LUNDI);
    expect(ids(rappelsAPlanifier([ctx], LUNDI, DIM_SOIR)).slice(0, 2)).toEqual(['2026-12-07_1730_depart', '2026-12-08_0815_arrivee']);
    const fini = makeCtx(contract(), [rec('c1', LUNDI, { pres: [{ a: '08:20', d: '17:31' }] })], [], LUNDI);
    expect(ids(rappelsAPlanifier([fini], LUNDI, DIM_SOIR))[0]).toBe('2026-12-08_0815_arrivee');
  });
  it('heure d’envoi passée : rien ; 5 minutes pile avant l’envoi : encore prévu', () => {
    const ctx = makeCtx(contract(), [], [], LUNDI);
    const avant = rappelsAPlanifier([ctx], LUNDI, instantLocal(LUNDI, '17:34'));
    expect(ids(avant)[0]).toBe('2026-12-07_1730_depart');
    expect(ids(rappelsAPlanifier([ctx], LUNDI, instantLocal(LUNDI, '17:35')))[0]).toBe('2026-12-08_0815_arrivee');
  });
  it('enfant absent, AM en congé, férié chômé, week-end : aucun rappel', () => {
    const absent = makeCtx(contract(), [rec('c1', LUNDI, { abs: 'parents' })], [], LUNDI);
    expect(ids(rappelsAPlanifier([absent], LUNDI, DIM_SOIR))[0]).toBe('2026-12-08_0815_arrivee');
    const conge: AmLeave = { id: 'l1', type: 'cp', from: LUNDI, to: '2026-12-08' };
    expect(ids(rappelsAPlanifier([makeCtx(contract(), [], [conge], LUNDI)], LUNDI, DIM_SOIR))[0]).toBe('2026-12-09_0815_arrivee');
    // Vendredi 25/12 (Noël) chômé, samedi et dimanche sans accueil : premier rappel le lundi 28
    const noel = rappelsAPlanifier([makeCtx(contract(), [], [], '2026-12-25')], '2026-12-25', instantLocal('2026-12-24', '20:00'));
    expect(ids(noel)[0]).toBe('2026-12-28_0815_arrivee');
  });
  it('hors contrat : rien avant le début ; un contrat qui commence jeudi a ses rappels dès jeudi', () => {
    const ctx = makeCtx(contract({ start: '2026-12-10', trackedFrom: '2026-12-10' }), [], [], LUNDI);
    expect(ids(rappelsAPlanifier([ctx], LUNDI, DIM_SOIR))[0]).toBe('2026-12-10_0815_arrivee');
    const fini = makeCtx(contract({ end: '2026-12-08' }), [], [], LUNDI);
    expect(ids(rappelsAPlanifier([fini], LUNDI, DIM_SOIR)).at(-1)).toBe('2026-12-08_1730_depart');
  });
  it('relecture du 05/12 : app ouverte le vendredi à 18 h, le lundi matin est prévu', () => {
    const vendredi = '2026-12-11';
    const r = rappelsAPlanifier([makeCtx(contract(), [], [], vendredi)], vendredi, instantLocal(vendredi, '18:00'));
    expect(ids(r).slice(0, 2)).toEqual(['2026-12-14_0815_arrivee', '2026-12-14_1730_depart']);
  });
  it('lundi de Pâques férié : le mardi est prévu depuis le vendredi', () => {
    // Lundi 29/03/2027 : lundi de Pâques (férié chômé)
    const r = rappelsAPlanifier([makeCtx(contract(), [], [], '2027-03-26')], '2027-03-26', instantLocal('2027-03-26', '18:00'));
    expect(ids(r)[0]).toBe('2027-03-30_0815_arrivee');
  });
  it('deux enfants à la même heure : un seul rappel, n = 2 ; heures différentes : deux rappels', () => {
    const a = makeCtx(contract(), [], [], LUNDI);
    const b = makeCtx(contract({ id: 'c2', child: 'Tom' }), [], [], LUNDI);
    const c = makeCtx(contract({ id: 'c3', child: 'Zoé', planning: week('09:00', '16:00') }), [], [], LUNDI);
    const r = rappelsAPlanifier([a, b, c], LUNDI, DIM_SOIR).filter((x) => x.jour === LUNDI);
    expect(r.map((x) => [x.id, x.n])).toEqual([
      ['2026-12-07_0815_arrivee', 2], ['2026-12-07_0900_arrivee', 1], ['2026-12-07_1600_depart', 1], ['2026-12-07_1730_depart', 2],
    ]);
  });
  it('deux plages dans la journée : quatre rappels', () => {
    const p: Planning = { 1: [{ start: '07:30', end: '12:00' }, { start: '16:30', end: '19:00' }] };
    const r = rappelsAPlanifier([makeCtx(contract({ planning: p }), [], [], LUNDI)], LUNDI, DIM_SOIR);
    expect(ids(r)).toEqual(['2026-12-07_0730_arrivee', '2026-12-07_1200_depart', '2026-12-07_1630_arrivee', '2026-12-07_1900_depart']);
  });
  it('aucun prénom, aucun contrat dans ce qui part en ligne', () => {
    const r = rappelsAPlanifier([makeCtx(contract(), [], [], LUNDI)], LUNDI, DIM_SOIR);
    expect(JSON.stringify(r)).not.toMatch(/Léa|Martin|c1/);
  });
});

describe('T-049 : textes', () => {
  it('sans prénom, au féminin pour l’arrivée, regroupés', () => {
    expect(heureTexte('17:00')).toBe('17 h');
    expect(texteRappel({ type: 'depart', prevue: '17:30', n: 1 })).toEqual({ titre: 'Départ prévu à 17 h 30', corps: 'Pas encore noté. Touche pour choisir l’heure.' });
    expect(texteRappel({ type: 'arrivee', prevue: '08:15', n: 1 })).toEqual({ titre: 'Arrivée prévue à 8 h 15', corps: 'Pas encore notée. Touche pour choisir l’heure.' });
    expect(texteRappel({ type: 'depart', prevue: '17:30', n: 2 }).titre).toBe('2 départs prévus à 17 h 30');
    expect(texteRappel({ type: 'arrivee', prevue: '08:15', n: 2 }).corps).toBe('Pas encore notés. Touche pour choisir l’heure.');
  });
});

describe('T-049 : écart avec ce qui est déjà en ligne', () => {
  it('n’écrit que ce qui change, efface ce qui ne sert plus', () => {
    const voulus = rappelsAPlanifier([makeCtx(contract(), [], [], LUNDI)], LUNDI, DIM_SOIR);
    const deja = Object.fromEntries(voulus.map((r) => [r.id, empreinte(r)]));
    expect(ecartRappels(voulus, deja)).toEqual({ ecrire: [], effacer: [] });
    const { ecrire, effacer } = ecartRappels(voulus.slice(1), { ...deja, [voulus[2].id]: '?', vieux: 'x' });
    expect(ids(ecrire)).toEqual([voulus[2].id]);
    expect(effacer.sort()).toEqual([voulus[0].id, 'vieux'].sort());
  });
});

describe('T-049 : ouverture depuis la notification', () => {
  const t0 = instantLocal(LUNDI, '17:36');
  it('adresse lue, adresse fausse refusée', () => {
    expect(lireAdresseRappel('?rappel=depart&j=2026-12-07&h=1730', t0)).toEqual({ type: 'depart', jour: LUNDI, prevue: '17:30', a: t0 });
    expect(lireAdresseRappel('?rappel=arrivee&j=2026-12-07&h=0815', t0)?.prevue).toBe('08:15');
    expect(lireAdresseRappel('?rappel=autre&j=2026-12-07&h=1730', t0)).toBeNull();
    expect(lireAdresseRappel('?rappel=depart&j=2026-12-07&h=2460', t0)).toBeNull();
    expect(lireAdresseRappel('?rappel=depart&j=demain&h=1730', t0)).toBeNull();
    expect(lireAdresseRappel('', t0)).toBeNull();
  });
  it('valable une heure, le jour même seulement', () => {
    const r = lireAdresseRappel('?rappel=depart&j=2026-12-07&h=1730', t0)!;
    expect(rappelOuvertValide(r, LUNDI, t0 + 59 * 60000)).toBe(r);
    expect(rappelOuvertValide(r, LUNDI, t0 + 61 * 60000)).toBeNull();
    expect(rappelOuvertValide(r, '2026-12-08', t0)).toBeNull();
  });
  it('départ à 17 h 36 depuis le rappel : les trois choix (au lieu de noter 17 h 36 sans rien demander)', () => {
    const planned = [{ start: '08:15', end: '17:30' }];
    const pres = rec('c1', LUNDI, { pres: [{ a: '08:15' }] });
    const na = nextAction({ planned }, pres);
    const r = { type: 'depart' as const, prevue: '17:30' };
    expect(choixPointage(planned, na, '17:36')).toBeNull();
    expect(choixPointage(planned, na, '17:36', r)).toEqual({ kind: 'd', idx: 0, prevue: '17:30', maintenant: '17:36', ecartMin: 6 });
    expect(decisionAppui(planned, na, '17:36', r)).toBe('choix');
    // Autre heure, ou rappel d'arrivée : sans effet sur le départ
    expect(choixPointage(planned, na, '17:36', { type: 'depart', prevue: '18:00' })).toBeNull();
    expect(choixPointage(planned, na, '17:36', { type: 'arrivee', prevue: '17:30' })).toBeNull();
    // Avant l'heure prévue : pas de choix
    expect(choixPointage(planned, na, '17:20', r)).toBeNull();
  });
  it('arrivée à 8 h 21 depuis le rappel : les trois choix', () => {
    const planned = [{ start: '08:15', end: '17:30' }];
    const na = nextAction({ planned }, undefined);
    expect(choixPointage(planned, na, '08:21', { type: 'arrivee', prevue: '08:15' })).toEqual({ kind: 'a', idx: 0, prevue: '08:15', maintenant: '08:21', ecartMin: 6 });
  });
  it('« Déjà noté » quand tous les pointages visés le sont', () => {
    const a = makeCtx(contract(), [rec('c1', LUNDI, { pres: [{ a: '08:15', d: '17:32' }] })], [], LUNDI);
    const b = makeCtx(contract({ id: 'c2' }), [rec('c2', LUNDI, { pres: [{ a: '08:15' }] })], [], LUNDI);
    expect(dejaNotes([a], { type: 'depart', jour: LUNDI, prevue: '17:30' })).toEqual(['17:32']);
    expect(dejaNotes([a, b], { type: 'depart', jour: LUNDI, prevue: '17:30' })).toBeNull();
    expect(dejaNotes([a, b], { type: 'arrivee', jour: LUNDI, prevue: '08:15' })).toEqual(['08:15', '08:15']);
    expect(dejaNotes([a], { type: 'depart', jour: LUNDI, prevue: '18:00' })).toBeNull();
  });
});
