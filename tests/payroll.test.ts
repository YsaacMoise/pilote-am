import { describe, expect, it } from 'vitest';
import type { AmLeave, Contract, DayRec, Planning } from '../src/engine/model';
import { makeCtx, messageSansSoldeEnfant, salaireMensualise, joursMensualises, mensuelMinutes, monthBase, sickDeductible, sickLectures, dayInfo } from '../src/engine/payroll';
import { computeMonth, declarationLines } from '../src/engine/month';
import { acquisition, compteur, cpForMonth, indemnite, joursOuvrables, MESSAGE_SEMAINES_SANS_ACCUEIL } from '../src/engine/conges';
import { finDeContrat } from '../src/engine/fin';
import { fiscalYear } from '../src/engine/fiscal';
import { controle } from '../src/engine/controle';
import { entretienPlancher } from '../src/engine/rates';
import { holidayName } from '../src/engine/holidays';
import { parseEuros, euros } from '../src/engine/money';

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
    // Décision du DG du 18/11/2026 : sans réponse aux 3 questions T-031, le mois n'est pas calculé.
    alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false, ...over,
  };
}

const rec = (date: string, r: Partial<DayRec>): DayRec => ({ key: `c1|${date}`, cid: 'c1', date, ...r });

describe('mensualisation (art. 109)', () => {
  it('année complète : 45 h × 52 ÷ 12 = 195 h, à 3,50 € net = 682,50 €', () => {
    const c = contract();
    expect(mensuelMinutes(c)).toBe(195 * 60);
    expect(salaireMensualise(c)).toBe(68250);
    expect(joursMensualises(c)).toBe(22); // 5 × 52 ÷ 12 = 21,67 → 22
  });
  it('année incomplète 46 semaines : 45 h × 46 ÷ 12 = 172,5 h → 603,75 €', () => {
    const c = contract({ yearType: 'incomplete', weeks: 46 });
    expect(salaireMensualise(c)).toBe(60375);
    expect(joursMensualises(c)).toBe(20); // 5 × 46 ÷ 12 = 19,17 → 20
  });
  it('40 h par semaine, 52 semaines, 3,50 € → 606,67 €', () => {
    expect(salaireMensualise(contract({ planning: week('08:00', '16:00') }))).toBe(60667);
  });
  it('planning avec deux plages le même jour', () => {
    const p: Planning = { 1: [{ start: '07:30', end: '09:00' }, { start: '16:30', end: '18:30' }] };
    const c = contract({ planning: p });
    expect(mensuelMinutes(c)).toBeCloseTo((3.5 * 60 * 52) / 12);
  });
  it('heures contractuelles au-delà de 45 h majorées dans la mensualisation', () => {
    // 50 h par semaine : 45 h × 3,50 + 5 h × 3,85 = 176,75 € × 52 ÷ 12 = 765,92 €
    const c = contract({ planning: week('08:00', '18:00') });
    expect(salaireMensualise(c)).toBe(76592);
  });
});

describe('retenue pour absence (art. 111)', () => {
  const leaves: AmLeave[] = [{ id: 'l1', type: 'am_malade', from: '2026-10-12', to: '2026-10-13' }];
  it('année complète : méthode des heures', () => {
    const ctx = makeCtx(contract(), [], leaves, '2026-11-15');
    const b = monthBase(ctx, '2026-10');
    expect(b.divisorDays).toBe(22);
    expect(b.divisorMin).toBe(22 * 9 * 60);
    expect(b.deductedMin).toBe(18 * 60);
    // 682,50 × 180 ÷ 198 = 620,45
    expect(b.base).toBe(62045);
    expect(b.retenue).toBe(68250 - 62045);
    expect(b.heuresNormales).toBe(177); // 195 × 180/198 = 177,27
    expect(b.joursActivite).toBe(20);
  });
  it('année incomplète : méthode des jours', () => {
    const ctx = makeCtx(contract({ yearType: 'incomplete', weeks: 46 }), [], leaves, '2026-11-15');
    const b = monthBase(ctx, '2026-10');
    // 603,75 × 20 ÷ 22 = 548,86
    expect(b.base).toBe(54886);
  });
  it('absence voulue par les parents : payée', () => {
    const ctx = makeCtx(contract(), [rec('2026-10-14', { abs: 'parents' })], [], '2026-11-15');
    expect(monthBase(ctx, '2026-10').base).toBe(68250);
  });
  // T-035b. CCN art. 105 al. 1 : « les temps d'absence non prévus sont rémunérés » ; CASF L423-20 ; service-public F12812
  // (« Autre cas ») : jours prévus non effectués du fait de l'absence de l'enfant = rémunérés. Salaire attendu : art. 109,
  // 45 h × 52 ÷ 12 = 195 h à 3,50 € = 682,50 €.
  it('absence de l’enfant notée « sans solde » (saisie d’avant) : payée, et signalée', () => {
    const ctx = makeCtx(contract(), [rec('2026-10-14', { abs: 'sans_solde_enfant' })], [], '2026-11-15');
    const b = monthBase(ctx, '2026-10');
    expect(b.base).toBe(68250);
    expect(b.deductedDays).toBe(0);
    expect(b.alerts).toContain(messageSansSoldeEnfant('2026-10-14'));
    expect(b.alerts.join(' ')).toMatch(/avenant/);
  });
  it('jour férié chômé : payé et compté dans le diviseur (audit C-006, fiches DREETS Occitanie et DDETS 31)', () => {
    const ctx = makeCtx(contract(), [], [], '2026-12-15');
    const b = monthBase(ctx, '2026-11'); // 11 novembre 2026 = mercredi
    expect(holidayName('2026-11-11')).toBe('11 novembre');
    expect(b.base).toBe(68250);
    expect(b.divisorDays).toBe(21); // 21 jours de semaine, férié chômé compris
    expect(b.joursActivite).toBe(22); // mois complet : jours mensualisés
  });
  it('mois d’entrée : prorata des heures prévues', () => {
    // Début le jeudi 15 octobre 2026 : 12 jours prévus sur 22
    const ctx = makeCtx(contract({ start: '2026-10-15', trackedFrom: '2026-10-15' }), [], [], '2026-11-15');
    const b = monthBase(ctx, '2026-10');
    expect(b.contractDays).toBe(12);
    expect(b.base).toBe(Math.round((68250 * 12) / 22));
    expect(b.joursActivite).toBe(12);
  });
});

describe('enfant malade (art. 105)', () => {
  it('5 jours d’absences courtes retenus, puis payés', () => {
    const recs = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19']
      .map((d) => rec(d, { abs: 'malade_certif' }));
    const ctx = makeCtx(contract(), recs, [], '2026-04-01');
    const s = sickDeductible(ctx);
    expect([...s].sort()).toEqual(['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-16', '2026-03-17']);
    expect(dayInfo(ctx, '2026-03-18').deducted).toBe(false);
    expect(monthBase(ctx, '2026-03').alerts.join(' ')).toMatch(/restent payés/);
  });
  it('une longue absence : retenue sur 14 jours calendaires consécutifs', () => {
    // du lundi 9 au vendredi 20 mars puis lundi 23 : 11 jours prévus, 23 mars hors des 14 jours
    const days = ['09', '10', '11', '12', '13', '16', '17', '18', '19', '20', '23'].map((d) => rec(`2026-03-${d}`, { abs: 'malade_certif' }));
    const ctx = makeCtx(contract(), days, [], '2026-04-01');
    const s = sickDeductible(ctx);
    expect(s.size).toBe(10);
    expect(s.has('2026-03-23')).toBe(false);
  });
  it('sans certificat : payé', () => {
    const ctx = makeCtx(contract(), [rec('2026-03-02', { abs: 'malade' })], [], '2026-04-01');
    expect(monthBase(ctx, '2026-03').base).toBe(68250);
  });
  it('jours déjà déduits avant l’app (solde de départ)', () => {
    const c = contract({ start: '2025-09-01', trackedFrom: '2026-01-01', balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 4 } });
    const ctx = makeCtx(c, [rec('2026-03-02', { abs: 'malade_certif' }), rec('2026-03-03', { abs: 'malade_certif' })], [], '2026-04-01');
    expect(sickDeductible(ctx).size).toBe(1);
  });
});

describe('heures complémentaires et majorées (art. 96 et 110)', () => {
  it('jusqu’à 45 h au taux du contrat', () => {
    // contrat 40 h (8 h–16 h) ; le lundi 5 octobre départ à 18 h → 2 h complémentaires
    const c = contract({ planning: week('08:00', '16:00') });
    const ctx = makeCtx(c, [rec('2026-10-05', { pres: [{ a: '08:00', d: '18:00' }] })], [], '2026-11-01');
    const b = monthBase(ctx, '2026-10');
    expect(b.complMin).toBe(120);
    expect(b.majMin).toBe(0);
    expect(b.complAmount).toBe(700);
  });
  it('au-delà de 45 h majorées de 10 %', () => {
    // contrat 44 h (8 h–16 h 48) ; +2 h 12 dans la semaine → 1 h complémentaire, 1 h 12 majorée
    const c = contract({ planning: week('08:00', '16:48') });
    const recs = [rec('2026-10-05', { pres: [{ a: '08:00', d: '18:00' }] }), rec('2026-10-06', { pres: [{ a: '07:00', d: '16:48' }] })];
    const ctx = makeCtx(c, recs, [], '2026-11-01');
    const b = monthBase(ctx, '2026-10');
    expect(b.complMin).toBe(60);
    expect(b.majMin).toBe(72);
    expect(b.majAmount).toBe(Math.round((72 * 350 * 110) / 100 / 60)); // 4,62 €
  });
  it('arrivée tardive sans incidence (payée)', () => {
    const ctx = makeCtx(contract(), [rec('2026-10-05', { pres: [{ a: '10:00', d: '17:00' }] })], [], '2026-11-01');
    const b = monthBase(ctx, '2026-10');
    expect(b.base).toBe(68250);
    expect(b.complMin).toBe(0);
  });
  it('départ oublié : signalé, heure prévue retenue', () => {
    const ctx = makeCtx(contract(), [rec('2026-10-05', { pres: [{ a: '08:00' }] })], [], '2026-11-01');
    const di = dayInfo(ctx, '2026-10-05');
    expect(di.departOublie).toBe(true);
    expect(di.presentMin).toBe(540);
    expect(monthBase(ctx, '2026-10').forgotten).toEqual(['2026-10-05']);
  });
});

describe('seuil des 45 h selon les absences de la semaine (art. 96-4, 99 ; Cass. soc. 10/09/2025)', () => {
  // Contrat 45 h (8 h–17 h, lundi au vendredi). Semaine du lundi 5 octobre 2026.
  // Lundi : absence ; mardi à vendredi : départ à 18 h, soit 1 h en plus par jour (4 h dans la semaine).
  const plus4h = ['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'].map((d) => rec(d, { pres: [{ a: '08:00', d: '18:00' }] }));
  const semaine = (recs: DayRec[], leaves: AmLeave[] = [], over: Partial<Contract> = {}) =>
    monthBase(makeCtx(contract(over), recs, leaves, '2026-11-15'), '2026-10');

  // T-103 (H2, revu après la porte-vérité) : CCN 96.4, heures « de travail effectuées » : une absence de l'enfant, même
  // payée, n'est pas une heure effectuée ; elle ne compte pas dans le seuil des 45 h.
  // T-109 (comparateur, 2.1) : 36 h effectuées sur 45 h au contrat : aucune heure complémentaire ; les 4 h faites en plus
  // sont payées en heures normales, au taux du contrat : 4 × 3,50 € = 14,00 €.
  it('absence voulue par les parents : payée, le jour ne compte pas, les 4 h sont des heures normales payées en plus (T-103 H2, T-109)', () => {
    const b = semaine([rec('2026-10-05', { abs: 'parents' }), ...plus4h]);
    expect(b.complMin).toBe(0);
    expect(b.normalesPlusMin).toBe(240);
    expect(b.normalesPlusAmount).toBe(1400);
    expect(b.majMin).toBe(0);
  });
  it('enfant malade sans certificat (payé) : le jour ne compte pas (T-103, H2)', () => {
    const b = semaine([rec('2026-10-05', { abs: 'malade' }), ...plus4h]);
    expect(b.majMin).toBe(0);
  });
  it('enfant malade avec certificat, jour retenu : le jour ne compte pas ; T-103 (H9) : les 4 h compensent la retenue, heures normales au taux du contrat', () => {
    const b = semaine([rec('2026-10-05', { abs: 'malade_certif' }), ...plus4h]);
    expect(b.deductedDays).toBe(1);
    // 36 h faites sur 45 h prévues : rien au-delà de la durée du contrat (CCN 96.4), donc aucune heure complémentaire ;
    // les 4 h sont payées au taux du contrat (4 × 3,50 € = 14,00 €), la retenue du lundi reste entière.
    expect(b.complMin).toBe(0);
    expect(b.normalesPlusMin).toBe(240);
    expect(b.normalesPlusAmount).toBe(1400);
    expect(b.majMin).toBe(0);
  });
  // T-035b : CCN art. 105 al. 1, absence non prévue = rémunérée ; plus de retenue. Le jour noté « sans solde » est traité
  // comme l'absence voulue par les parents.
  it('absence de l’enfant notée « sans solde » : payée, le jour ne compte pas, comme une absence voulue par les parents', () => {
    const b = semaine([rec('2026-10-05', { abs: 'sans_solde_enfant' }), ...plus4h]);
    expect(b.complMin).toBe(0);
    expect(b.normalesPlusMin).toBe(240);
    expect(b.majMin).toBe(0);
  });
  it('congés payés de l’AM avec droits acquis : le jour compte (Cass. soc. 10/09/2025)', () => {
    const cp: AmLeave[] = [{ id: 'l', type: 'cp', from: '2026-10-05', to: '2026-10-05' }];
    const b = semaine(plus4h, cp, { balances: { cpRestants: 10, cpEnCours: 0, maladieDeduits: 0 } });
    expect(b.majMin).toBe(240);
  });
  it('AM malade, enfant malade de l’AM, sans solde (retenus) : heures normales ; événement familial (payé) : heures normales aussi (T-103 H9, T-109)', () => {
    for (const type of ['am_malade', 'am_enfant_malade', 'sans_solde'] as const) {
      const b = semaine(plus4h, [{ id: 'l', type, from: '2026-10-05', to: '2026-10-05' }]);
      expect(b.complMin, type).toBe(0);
      expect(b.normalesPlusMin, type).toBe(240);
      expect(b.majMin, type).toBe(0);
    }
    const ev = semaine(plus4h, [{ id: 'l', type: 'evenement', from: '2026-10-05', to: '2026-10-05', joursEvenement: 4 }]);
    // T-109 : 36 h effectuées sous les 45 h du contrat : heures normales payées en plus, pas des heures complémentaires.
    expect(ev.complMin).toBe(0);
    expect(ev.normalesPlusMin).toBe(240);
  });
  it('férié chômé (mercredi 11 novembre 2026) : le jour ne compte pas', () => {
    const recs = ['2026-11-09', '2026-11-10', '2026-11-12', '2026-11-13'].map((d) => rec(d, { pres: [{ a: '08:00', d: '18:00' }] }));
    const b = monthBase(makeCtx(contract(), recs, [], '2026-12-15'), '2026-11');
    expect(b.complMin).toBe(0); // T-109 : 36 h effectuées, sous la durée du contrat
    expect(b.normalesPlusMin).toBe(240);
    expect(b.majMin).toBe(0);
    expect(b.base).toBe(68250); // férié payé : salaire maintenu
  });
  it('cas réel : 45 h à 7,45 € net, 5 absences des parents en octobre 2026, 1 h en plus chaque jour de présence', () => {
    const absents = ['2026-10-02', '2026-10-07', '2026-10-14', '2026-10-21', '2026-10-28'];
    const jours: string[] = [];
    for (let d = 1; d <= 31; d++) {
      const iso = `2026-10-${String(d).padStart(2, '0')}`;
      const wd = new Date(iso + 'T12:00:00Z').getUTCDay();
      if (wd >= 1 && wd <= 5) jours.push(iso);
    }
    expect(jours.length).toBe(22);
    const recs = jours.map((d) => absents.includes(d) ? rec(d, { abs: 'parents' }) : rec(d, { pres: [{ a: '08:00', d: '18:00' }] }));
    const b = monthBase(makeCtx(contract({ rateNet: 745, entretienJour: 422 }), recs, [], '2026-11-15'), '2026-10');
    expect(b.heuresNormales).toBe(212); // 195 h mensualisées + 17 h normales payées en plus
    expect(b.joursActivite).toBe(22);
    // T-103 (H2) : chaque semaine a une absence des parents (9 h non effectuées) : 36 h + 4 h en plus, sous 45 h. T-109 : les
    // 17 h ne dépassent pas la durée du contrat (CCN 96.4) : heures normales payées en plus, 17 × 7,45 = 126,65 €.
    expect(b.majMin).toBe(0);
    expect(b.complMin).toBe(0);
    expect(b.normalesPlusMin).toBe(17 * 60);
    expect(b.normalesPlusAmount).toBe(12665);
    expect(b.net).toBe(145275 + 12665);
    expect(b.entretien).toBe(17 * 435); // journées de 10 h : plancher 4,35 € > 4,22 € du contrat
  });
});

describe('jours fériés (art. 47)', () => {
  it('1er mai travaillé : +100 %', () => {
    const ctx = makeCtx(contract(), [rec('2026-05-01', { ferieTravaille: true })], [], '2026-06-01');
    const b = monthBase(ctx, '2026-05');
    expect(b.ferieAmount).toBe(3150); // 9 h × 3,50 €
  });
  it('autre férié travaillé : +10 %', () => {
    const ctx = makeCtx(contract(), [rec('2026-05-14', { ferieTravaille: true })], [], '2026-06-01'); // Ascension
    expect(monthBase(ctx, '2026-05').ferieAmount).toBe(315);
  });
});

describe('indemnité d’entretien (art. 114.1)', () => {
  it('max(2,65 €, MG ÷ 10 par heure)', () => {
    expect(entretienPlancher('2026-06-10', 540)).toBe(392); // 4,35 × 9 ÷ 10 = 3,915
    expect(entretienPlancher('2026-03-10', 540)).toBe(383); // 4,25 × 9 ÷ 10 = 3,825
    expect(entretienPlancher('2026-06-10', 300)).toBe(265); // 2,175 < 2,65
  });
  it('compte par jour d’accueil, pas les jours d’absence', () => {
    const ctx = makeCtx(contract(), [rec('2026-10-05', { abs: 'parents' })], [], '2026-11-01');
    const b = monthBase(ctx, '2026-10');
    expect(b.presenceDays).toBe(21);
    expect(b.entretien).toBe(21 * 392);
  });
  it('repas et kilomètres', () => {
    const c = contract({ repasPrix: 300, repasParJour: 1, kmTaux: 41 });
    // T-017 : un seul enfant dans la voiture (CCN art. 113) → 12 km × 0,41 € en entier
    const ctx = makeCtx(c, [rec('2026-10-05', { repas: 2, km: 12, kmEnfants: 1 })], [], '2026-11-01');
    const b = monthBase(ctx, '2026-10');
    expect(b.repas).toBe(23 * 300);
    expect(b.km).toBe(492);
  });
});

describe('congés payés (art. 48 et 102)', () => {
  it('période complète : 30 jours au plus', () => {
    const ctx = makeCtx(contract({ start: '2025-06-01', trackedFrom: '2025-06-01' }), [], [], '2026-06-15');
    expect(acquisition(ctx, 2025).jours).toBe(30);
  });
  it('année incomplète 46 semaines sans les semaines sans accueil au contrat : l’app les demande (T-103, B)', () => {
    const ctx = makeCtx(contract({ start: '2025-06-01', trackedFrom: '2025-06-01', yearType: 'incomplete', weeks: 46 }), [], [], '2026-06-15');
    expect(acquisition(ctx, 2025).aConfirmer?.message).toBe(MESSAGE_SEMAINES_SANS_ACCUEIL);
  });
  it('début en cours de période : arrondi au supérieur', () => {
    // T-103 (C10, C11) : Cass. soc. 10/01/1980, n° 78-41.140 : mois complets d'abord, reste au prorata (CCN 48.1.1.2).
    // 1er sept. 2026 → 31 mai 2027 : 9 mois complets → 22,5 → 23
    const ctx = makeCtx(contract({ start: '2026-09-01', trackedFrom: '2026-09-01' }), [], [], '2027-06-15');
    expect(acquisition(ctx, 2026).jours).toBe(23);
  });
  it('arrêt maladie de l’AM : 2 jours par mois au lieu de 2,5 (loi d’avril 2024)', () => {
    // T-103 (C10 bis) : absence dans la période : décompte le plus favorable (service-public F18260). En semaines :
    // 273 − 28 = 245 jours de travail ÷ 28 = 8,75 périodes × 2,5 = 21,875 ; arrêt : 4 semaines = 1 période × 2 = 2 ;
    // 23,875 → 24. (Méthode de 1980 : 8 mois + 2 jours, 22,18 → 23.)
    const c = contract({ start: '2026-09-01', trackedFrom: '2026-09-01' });
    const ctx = makeCtx(c, [], [{ id: 'm', type: 'am_malade', from: '2026-11-02', to: '2026-11-29' }], '2027-06-15');
    expect(acquisition(ctx, 2026).jours).toBe(24);
  });
  it('arrêt maladie en année incomplète : au prorata des semaines programmées', () => {
    // T-103 (B) : sans les semaines sans accueil au contrat, l'app les demande.
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01', yearType: 'incomplete', weeks: 46 });
    const ctx = makeCtx(c, [], [{ id: 'm', type: 'am_malade', from: '2025-10-06', to: '2025-11-30' }], '2026-06-15');
    expect(acquisition(ctx, 2025).aConfirmer?.message).toBe(MESSAGE_SEMAINES_SANS_ACCUEIL);
  });
  it('arrêt maladie toute la période : 24 jours au plus', () => {
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01' });
    const ctx = makeCtx(c, [], [{ id: 'm', type: 'am_malade', from: '2025-06-01', to: '2026-05-31' }], '2026-06-15');
    expect(acquisition(ctx, 2025).jours).toBe(24);
  });
  it('les autres absences de l’AM ne changent pas l’acquisition', () => {
    const c = contract({ start: '2026-09-01', trackedFrom: '2026-09-01' });
    const ctx = makeCtx(c, [], [{ id: 'e', type: 'evenement', from: '2026-11-02', to: '2026-11-06' }], '2027-06-15');
    expect(acquisition(ctx, 2026).jours).toBe(23); // T-103 (C10) : 9 mois complets, comme sans absence
  });
  it('jours ouvrables : lundi à samedi hors fériés', () => {
    expect(joursOuvrables('2026-08-10', '2026-08-23').length).toBe(11); // 15 août férié (samedi)
  });
  it('compteur : soldes de départ et prise', () => {
    const c = contract({ start: '2024-09-01', trackedFrom: '2026-07-01', balances: { cpRestants: 20, cpEnCours: 2.5, maladieDeduits: 0 } });
    const ctx = makeCtx(c, [], [{ id: 'l', type: 'cp', from: '2026-08-03', to: '2026-08-15' }], '2026-09-01');
    const k = compteur(ctx, '2026-09-01');
    expect(k.aPrendre).toBe(20);
    expect(k.pris).toBe(11); // 3 → 15 août, sans le 15 (férié) ni les dimanches
    expect(k.reste).toBe(9);
  });
  it('année incomplète sans les semaines sans accueil : indemnité de juin non calculée, le mois demande la donnée (T-103, B)', () => {
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01', yearType: 'incomplete', weeks: 46 });
    const ctx = makeCtx(c, [], [], '2026-07-01');
    const ind = indemnite(ctx, 2025);
    // base : 12 × 603,75 € = 7 245 € → dixième 724,50 € (ne dépend pas du nombre de jours acquis)
    expect(ind.dixieme).toBe(72450);
    expect(ind.aConfirmer?.message).toMatch(/non calculée.*semaines sans accueil/);
    const juin = cpForMonth(ctx, '2026-06');
    expect(juin.indemnite).toBe(0);
    const r = computeMonth(ctx, '2026-06');
    expect(r.nonGere.join(' ')).toMatch(/Indique dans le contrat toutes tes semaines sans accueil/);
    expect(r.nonGere.join(' ')).not.toMatch(/à confirmer/);
  });
  it('année complète : complément du dixième en juin seulement s’il est plus favorable', () => {
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01' });
    const ctx = makeCtx(c, [], [], '2026-07-01');
    const ind = indemnite(ctx, 2025);
    // dixième 819,00 € ; maintien 30 ÷ 6 × 45 × 3,50 = 787,50 € → complément 31,50 €
    expect(ind.dixieme).toBe(81900);
    expect(ind.maintien).toBe(78750);
    expect(cpForMonth(ctx, '2026-06').complement).toBe(3150);
  });
  it('versement au fur et à mesure : non calculé tant que les semaines sans accueil manquent (T-103, B)', () => {
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01', yearType: 'incomplete', weeks: 46, cpMode: 'fur' });
    const ctx = makeCtx(c, [], [{ id: 'l', type: 'cp', from: '2026-07-06', to: '2026-07-11' }], '2026-08-01');
    const juil = cpForMonth(ctx, '2026-07');
    expect(juil.indemnite).toBe(0);
    expect(juil.aConfirmer).toMatch(/non calculée/);
  });
});

describe('fin de contrat (art. 120, 121, 124)', () => {
  it('préavis selon l’ancienneté', () => {
    const mk = (start: string) => makeCtx(contract({ start, trackedFrom: start }), [], [], '2026-10-28');
    expect(finDeContrat(mk('2026-09-01'), '2026-10-28', 'retrait').preavisLabel).toBe('8 jours calendaires (convention collective, article 120)');
    expect(finDeContrat(mk('2026-03-01'), '2026-10-28', 'retrait').preavisLabel).toBe('15 jours calendaires (convention collective, article 120)');
    expect(finDeContrat(mk('2025-01-06'), '2026-10-28', 'demission').preavisLabel).toBe('1 mois (convention collective, article 120)');
  });
  it('indemnité de rupture : 1/80e des bruts dès 9 mois', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05' });
    const ctx = makeCtx(c, [], [], '2026-12-31');
    const f = finDeContrat(ctx, '2026-10-30', 'retrait');
    expect(f.ancienneteMois).toBe(9);
    expect(f.indemniteRupture).toBe(Math.round(f.totalBrut / 80));
    expect(f.indemniteRupture).toBeGreaterThan(0);
    const f2 = finDeContrat(makeCtx(contract({ start: '2026-05-04', trackedFrom: '2026-05-04' }), [], [], '2026-12-31'), '2026-10-30', 'retrait');
    expect(f2.indemniteRupture).toBe(0);
    // T-034 (A-47) : décès de l'enfant, indemnité due avant 9 mois. Service-public F16842 : « En cas de décès de l'enfant
    // du particulier employeur, cette condition d'ancienneté est supprimée et l'indemnité est due » ; « Son montant est
    // égal à 1/80e du total des salaires bruts perçus pendant la durée du contrat ».
    const f3 = finDeContrat(makeCtx(contract({ start: '2026-05-04', trackedFrom: '2026-05-04' }), [], [], '2026-12-31'), '2026-10-30', 'deces');
    expect(f3.ancienneteMois).toBeLessThan(9);
    expect(f3.indemniteRupture).toBeGreaterThan(0);
    expect(f3.indemniteRupture).toBe(Math.round(f3.totalBrut / 80));
    expect(f3.ruptureExplication).toMatch(/quelle que soit l’ancienneté/);
    const f4 = finDeContrat(makeCtx(contract({ start: '2026-01-05', trackedFrom: '2026-01-05' }), [], [], '2026-12-31'), '2026-10-30', 'deces');
    expect(f4.indemniteRupture).toBeGreaterThan(0);
  });
  it('historique incomplet signalé', () => {
    const c = contract({ start: '2025-09-01', trackedFrom: '2026-09-01', history: [{ month: '2025-09', net: 50000, source: 'manuel' }] });
    const f = finDeContrat(makeCtx(c, [], [], '2026-10-28'), '2026-10-28', 'retrait');
    expect(f.manquants.length).toBe(11);
    expect(f.alertes[0]).toMatch(/Historique incomplet/);
  });
  it('régularisation en année incomplète si des heures prévues n’ont pas été payées', () => {
    // 46 semaines payées ; les 6 semaines sans accueil de l'année sont prévues en été, après la fin : 3 mois accueillis à temps plein
    const ete = ['2026-07-20', '2026-07-27', '2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24'];
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46, weeksOff: ete });
    const f = finDeContrat(makeCtx(c, [], [], '2026-04-30'), '2026-03-20', 'retrait');
    expect(f.regulMinutes).toBeGreaterThan(0);
    expect(f.regularisation).toBe(Math.round((f.regulMinutes * 350) / 60));
  });
  it('T-103 (F1) : une seule date de fin (fiche officielle F2883) : régularisation calculée sans « à confirmer »', () => {
    const ete = ['2026-07-20', '2026-07-27', '2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24'];
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46, weeksOff: ete });
    // Lettre présentée le dimanche 22/03 : 8 jours, fin le dimanche 29/03 ; le lendemain est un lundi accueilli.
    const f = finDeContrat(makeCtx(c, [], [], '2026-04-30'), '2026-03-22', 'retrait');
    expect(f.dernierJour).toBe('2026-03-29');
    expect(f.regularisationAConfirmer).toBeUndefined();
  });
  it('audit C-002 (cas M3c) : une année terminée sans ses semaines sans accueil bloque la régularisation, avec une alerte', () => {
    const c = contract({ start: '2025-09-01', trackedFrom: '2025-09-01', yearType: 'incomplete', weeks: 46 });
    const f = finDeContrat(makeCtx(c, [], [], '2026-11-30'), '2026-10-01', 'retrait');
    expect(f.regularisation).toBe(0);
    // 6 pour l'année terminée (septembre 2025 → août 2026) et 6 pour l'année en cours, où aucune n'est saisie
    expect(f.alertes.join(' ')).toMatch(/il manque 12 semaines sans accueil/);
  });
  it('C-002 : une année pas encore terminée ne bloque pas ; l’app demande de vérifier les semaines', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46, weeksOff: ['2026-07-20', '2026-07-27'] });
    const f = finDeContrat(makeCtx(c, [], [], '2026-04-30'), '2026-03-20', 'retrait');
    expect(f.regularisation).toBeGreaterThan(0);
    expect(f.alertes.join(' ')).toMatch(/Vérifie que toutes les semaines sans accueil/);
  });
});

describe('fiscal (CGI art. 80 sexies)', () => {
  it('3 SMIC par jour d’au moins 8 h, plafonné aux sommes reçues', () => {
    const c = contract({ start: '2026-10-01', trackedFrom: '2026-10-01' });
    const ctx = makeCtx(c, [], [], '2026-10-31');
    const f = fiscalYear(ctx, 2026);
    expect(f.jours).toBe(22);
    expect(f.abattementBrut).toBe(22 * 3 * 1231);
    expect(f.abattement).toBe(Math.min(f.abattementBrut, f.recu));
    expect(f.imposable).toBe(f.recu - f.abattement);
  });
  it('prorata sous 8 h et majoration à 4 SMIC', () => {
    const c = contract({ start: '2026-10-01', trackedFrom: '2026-10-01', planning: week('08:00', '12:00'), majoreFiscal: true });
    const f = fiscalYear(makeCtx(c, [], [], '2026-10-31'), 2026);
    expect(f.abattementBrut).toBe(Math.round(22 * 4 * 1231 * 0.5));
    expect(f.joursCourts).toBe(22);
  });
});

describe('contrôle du bulletin', () => {
  it('détecte un net trop faible et un brut différent du taux brut du contrat (T-103, D1)', () => {
    const ctx = makeCtx(contract({ rateBrut: 448 }), [], [], '2026-11-01');
    const r = computeMonth(ctx, '2026-10');
    const checks = controle({ id: 'b', cid: 'c1', month: '2026-10', net: r.netTotal - 3000, brut: r.netTotal, source: 'manuel' }, r, 350, 'metropole', 448);
    expect(checks.some((x) => x.level === 'warn' && /manque 30,00/.test(x.title))).toBe(true);
    expect(checks.some((x) => x.title === 'Salaire brut différent')).toBe(true);
  });
  it('bulletin conforme (taux brut du contrat : 5,12 € pour 4,00 € net)', () => {
    const ctx = makeCtx(contract({ rateNet: 400, rateBrut: 512 }), [], [], '2026-11-01');
    const r = computeMonth(ctx, '2026-10');
    expect(r.brutConnu).toBe(true);
    expect(r.brutEstime).toBe(Math.round((r.netTotal * 512) / 400));
    const checks = controle({ id: 'b', cid: 'c1', month: '2026-10', net: r.netTotal, brut: r.brutEstime, heures: r.heuresNormales, jours: r.joursActivite, source: 'manuel' }, r, 400, 'metropole', 512);
    // T-033 : seule une information reste, le minimum ne compte pas la majoration du titre (Urssaf, renvoi *)
    expect(checks.filter((x) => x.level !== 'ok').map((x) => x.title)).toEqual(['Minimum vérifié sans le titre']);
    expect(checks.find((x) => x.level === 'info')!.detail).toMatch(/majoration de 4 %.*« Assistant maternel – assistant parental »/);
  });
  it('T-033 : taux sous le minimum, le message dit que la majoration du titre n’est pas comptée', () => {
    const ctx = makeCtx(contract({ rateNet: 300 }), [], [], '2026-11-01');
    const r = computeMonth(ctx, '2026-10');
    const checks = controle({ id: 'b', cid: 'c1', month: '2026-10', source: 'manuel' }, r, 300);
    const w = checks.find((x) => x.title === 'Taux du contrat sous le minimum')!;
    expect(w.detail).toMatch(/minimum conventionnel net \(3,28\s€\)/); // Urssaf, au 1er juin 2026 : « Salaire horaire net 3,28 € »
    expect(w.detail).toMatch(/ne compte pas la majoration de 4 %/);
  });
});

describe('déclaration Pajemploi', () => {
  it('cases dans l’ordre de l’écran Pajemploi 2026 (T-153)', () => {
    const ctx = makeCtx(contract(), [], [], '2026-11-01');
    const lines = declarationLines(ctx, computeMonth(ctx, '2026-10'));
    expect(lines.map((l) => l.label)).toEqual([
      'Heures complémentaires', 'Heures majorées', 'Jours de congés payés', 'Jours d’activité', 'Heures normales',
      'Salaire net', 'Indemnités d’entretien', 'Frais de repas', 'Frais kilométriques',
    ]);
    expect(lines[4].value).toBe('195\u00a0h');
    expect(lines[5].value).toBe(euros(68250));
  });
});

describe('montants', () => {
  it('saisie en euros → centimes', () => {
    expect(parseEuros('3,28')).toBe(328);
    expect(parseEuros('3.5 €')).toBe(350);
    expect(parseEuros('abc')).toBeNull();
    expect(euros(123456)).toBe('1 234,56 €');
  });
});

describe('régressions (relecture indépendante)', () => {
  const deuxPlages: Planning = {};
  for (const d of [1, 2, 3, 4, 5]) deuxPlages[d] = [{ start: '08:00', end: '12:00' }, { start: '14:00', end: '18:00' }];
  it('deux plages : une présence continue 8 h–18 h = 2 h en plus (la pause)', () => {
    const ctx = makeCtx(contract({ planning: deuxPlages }), [rec('2026-10-05', { pres: [{ a: '08:00', d: '18:00' }] })], [], '2026-11-01');
    expect(dayInfo(ctx, '2026-10-05').extraMin).toBe(120);
  });
  it('deux plages : présence l’après-midi seulement = rien en plus', () => {
    const ctx = makeCtx(contract({ planning: deuxPlages }), [rec('2026-10-05', { pres: [{ a: '14:00', d: '18:00' }] })], [], '2026-11-01');
    expect(dayInfo(ctx, '2026-10-05').extraMin).toBe(0);
  });
  it('année incomplète : accueil pendant une semaine sans accueil = heures complémentaires', () => {
    const c = contract({ yearType: 'incomplete', weeks: 40, weeksOff: ['2026-10-05'] });
    const ctx = makeCtx(c, [rec('2026-10-06', { pres: [{ a: '08:00', d: '17:00' }] })], [], '2026-11-01');
    const b = monthBase(ctx, '2026-10');
    expect(b.complMin).toBe(540);
    expect(b.majMin).toBe(0);
  });
  it('fin : congés déjà versés à la prise principale non payés deux fois', () => {
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01', yearType: 'incomplete', weeks: 46, cpMode: 'principale' });
    const leaves: AmLeave[] = [{ id: 'l', type: 'cp', from: '2026-08-03', to: '2026-08-14' }];
    const ctx = makeCtx(c, [], leaves, '2027-01-10');
    // T-019 (SUS-11) : année incomplète, l'indemnité de la prise principale est « à confirmer », pas payée.
    expect(cpForMonth(ctx, '2026-08').indemnite).toBe(0);
    expect(cpForMonth(ctx, '2026-08').aConfirmer).toBeDefined();
    const f = finDeContrat(ctx, '2027-01-04', 'demission');
    expect(f.cpAConfirmer).toBeDefined();
    const seul = finDeContrat(makeCtx({ ...c, cpMode: 'principale' }, [], leaves, '2027-01-10'), '2027-01-04', 'demission');
    // Rien de plus que la période en cours : la période précédente est soldée.
    expect(f.cpIndemnite).toBe(seul.cpIndemnite);
    const cur = indemnite(makeCtx({ ...c, end: f.dernierJour }, [], leaves, '2027-01-10'), 2026);
    expect(f.cpIndemnite).toBeLessThanOrEqual(Math.max(cur.dixieme, cur.maintien) + 1);
  });
  it('fin : régularisation d’une embauche en cours de mois sans double prorata', () => {
    const p: Planning = { 1: [{ start: '08:00', end: '17:00' }], 2: [{ start: '08:00', end: '17:00' }] };
    const c = contract({ start: '2026-03-16', trackedFrom: '2026-03-16', yearType: 'incomplete', weeks: 46, planning: p });
    const f = finDeContrat(makeCtx(c, [], [], '2026-04-30'), '2026-03-23', 'retrait');
    // Préavis jusqu’au 30 : 5 jours prévus sur 10 en mars → 69 h × 5/10 = 34,5 h payées ; dues : 16, 17, 23, 24, 30 = 45 h → 10,5 h
    expect(f.dernierJour).toBe('2026-03-30');
    expect(Math.round(f.regulMinutes / 6) / 10).toBeCloseTo((5 * 9) - 18 * 46 / 12 * 5 / 10, 0);
  });
  it('préavis : 1 mois à partir de l’annonce, dernier jour la veille du quantième', () => {
    const f = finDeContrat(makeCtx(contract({ start: '2024-01-08', trackedFrom: '2024-01-08' }), [], [], '2026-05-01'), '2026-03-15', 'retrait');
    expect(f.dernierJour).toBe('2026-04-14');
  });
  it('pointage un jour férié sans case cochée : compté comme travaillé', () => {
    const ctx = makeCtx(contract(), [rec('2026-05-14', { pres: [{ a: '08:00', d: '17:00' }] })], [], '2026-06-01');
    expect(monthBase(ctx, '2026-05').ferieAmount).toBe(315);
  });
});

describe('corrections après audit de paie (28/10/2026)', () => {
  it('Pajemploi : heures du contrat au-delà de 45 h déclarées en heures majorées (art. 96.4)', () => {
    // 47,5 h/semaine, 52 semaines : 195 h normales + 10,83 h majorées par mois
    const c = contract({ planning: week('08:00', '17:30') });
    const r = computeMonth(makeCtx(c, [], [], '2026-11-15'), '2026-10');
    expect(r.heuresNormales).toBe(195);
    expect(r.majContratMin).toBe(650); // 2,5 × 52 ÷ 12 = 10 h 50
    expect(r.majMin).toBe(0);
    const maj = declarationLines(makeCtx(c, [], [], '2026-11-15'), r).find((l) => l.label === 'Heures majorées');
    // T-153 : 10 h 50 faites, case Pajemploi en heure entière (arrondi au plus proche), détail sous la case.
    expect(maj?.value).toBe('11\u00a0h');
    expect(maj?.hint).toMatch(/Faites : 10\s?h\s?50, arrondies à l’heure$/);
  });
  it('Pajemploi : la retenue pour absence s’applique aux deux parts', () => {
    const c = contract({ planning: week('08:00', '17:30') });
    const leaves: AmLeave[] = [{ id: 'l1', type: 'am_malade', from: '2026-10-12', to: '2026-10-12' }];
    const r = computeMonth(makeCtx(c, [], leaves, '2026-11-15'), '2026-10');
    expect(r.paidFraction).toBeLessThan(1);
    expect(r.heuresNormales).toBe(Math.round(195 * r.paidFraction));
    expect(r.majContratMin).toBe(Math.round(650 * r.paidFraction));
  });
  it('abattement fiscal : SMIC en vigueur le jour de la garde (BOI-RSA-CHAMP-10-20-10 § 490)', () => {
    // Mai 2026 (SMIC 12,02 €) puis juin 2026 (12,31 €), journées de 9 h
    const c = contract({ start: '2026-05-01', trackedFrom: '2026-05-01' });
    const f = fiscalYear(makeCtx(c, [], [], '2026-06-30'), 2026, 0, '2026-06');
    const mai = 17, juin = 22; // 21 jours ouvrés en mai, moins 4 fériés (1er, 8, 14 et 25)
    expect(f.abattementBrut).toBe(Math.round(3 * (mai * 1202 + juin * 1231)));
    expect(f.smics).toEqual([1202, 1231]);
  });
  it('congés année incomplète, 40 semaines sans les semaines sans accueil au contrat : l’app les demande (T-103, B)', () => {
    const c = contract({ start: '2026-06-01', trackedFrom: '2026-06-01', yearType: 'incomplete', weeks: 40, planning: week('08:00', '16:00'), rateNet: 380 });
    const ctx = makeCtx(c, [], [], '2027-06-15');
    expect(acquisition(ctx, 2026).aConfirmer?.message).toBe(MESSAGE_SEMAINES_SANS_ACCUEIL);
  });
  it('maintien : heures au-delà de 45 h majorées comme dans le salaire', () => {
    // 47,5 h : 45 × 3,60 + 2,5 × 3,96 = 171,90 € par semaine ; 30 jours = 5 semaines = 859,50 €
    const c = contract({ start: '2025-06-01', trackedFrom: '2025-06-01', planning: week('08:00', '17:30'), rateNet: 360 });
    const ind = indemnite(makeCtx(c, [], [], '2026-07-01'), 2025);
    expect(ind.maintien).toBe(85950);
  });
});

describe('règles tranchées le 28/10/2026 (texte et fiches officielles)', () => {
  it('T-103 (F3) : rupture : 9 mois appréciés à la fin du contrat (CCN 60, 64, 64.2), pas à l’envoi de la lettre', () => {
    // Début 15/01/2026, lettre le 14/10 : 8 mois à l’envoi, 9 à la fin du préavis → indemnité due
    const c = contract({ start: '2026-01-15', trackedFrom: '2026-01-15' });
    const f = finDeContrat(makeCtx(c, [], [], '2026-12-31'), '2026-10-14', 'retrait');
    expect(f.indemniteRupture).toBeGreaterThan(0);
  });
  // T-103 (C1, C3) : CCN 105, lettre du texte (Cass. soc. 25/03/2020, n° 18-12.467) : seule une absence qui « dure »
  // 14 jours calendaires consécutifs est l'absence longue ; de 6 à 13 jours, c'est une absence courte (DREETS BFC 2026,
  // fiche 03 : « Une absence de 9 jours consécutifs devra ainsi être considérée comme une absence courte »).
  it('enfant malade : 1 jour court puis 10 jours prévus du 9 au 20 mars (certificat du 9 au 20, 12 jours calendaires) : 5 retenus', () => {
    const mars = ['09', '10', '11', '12', '13', '16', '17', '18', '19', '20'].map((d) => rec(`2026-03-${d}`, { abs: 'malade_certif', certifDu: '2026-03-09', certifAu: '2026-03-20' }));
    const days = [rec('2026-02-02', { abs: 'malade_certif', certifDu: '2026-02-02', certifAu: '2026-02-02' }), ...mars];
    const ctx = makeCtx(contract(), days, [], '2026-04-01');
    expect(sickDeductible(ctx).size).toBe(5);
    expect(sickLectures(ctx).demandes.size).toBe(0);
    const m = monthBase(ctx, '2026-03');
    expect(m.nonGere).toEqual([]);
  });
  it('même absence sans les dates du certificat : le certificat peut aller jusqu’au 22/03 (14 jours) : l’app demande les dates', () => {
    const days = ['2026-02-02', ...['09', '10', '11', '12', '13', '16', '17', '18', '19', '20'].map((d) => `2026-03-${d}`)].map((d) => rec(d, { abs: 'malade_certif' }));
    const ctx = makeCtx(contract(), days, [], '2026-04-01');
    expect(sickLectures(ctx).demandes.size).toBeGreaterThan(0);
    expect(monthBase(ctx, '2026-03').nonGere.join(' ')).toMatch(/indique les dates de début et de fin du certificat médical/);
  });
  it('enfant malade : 8 jours (10 jours calendaires) puis 1 jour : 5 retenus, le reste payé (absence courte), sans donnée à demander', () => {
    const days = [...['09', '10', '11', '12', '13', '16', '17', '18'].map((d) => `2026-03-${d}`), '2026-04-14'].map((d) => rec(d, { abs: 'malade_certif' }));
    const ctx = makeCtx(contract(), days, [], '2026-05-01');
    expect([...sickDeductible(ctx)]).toEqual(['2026-03-09', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13']);
    expect(sickLectures(ctx).demandes.size).toBe(0);
  });
  it('enfant malade : absence de 14 jours calendaires ou plus : 14 jours retenus, puis payé', () => {
    // Du lundi 2 au vendredi 20 mars : 15 jours prévus, 19 jours calendaires. Retenue jusqu'au 15/03 (14 jours calendaires).
    const days = ['02', '03', '04', '05', '06', '09', '10', '11', '12', '13', '16', '17', '18', '19', '20'].map((d) => rec(`2026-03-${d}`, { abs: 'malade_certif' }));
    const ctx = makeCtx(contract(), days, [], '2026-04-01');
    expect(sickDeductible(ctx).size).toBe(10);
    expect(sickLectures(ctx).demandes.size).toBe(0);
  });
  it('férié chômé non payé si l’AM est absente (maladie) le jour prévu juste avant', () => {
    // Lundi de Pâques 06/04/2026 ; AM malade le vendredi 03/04
    const leaves: AmLeave[] = [{ id: 'l', type: 'am_malade', from: '2026-04-03', to: '2026-04-03' }];
    const ctx = makeCtx(contract(), [], leaves, '2026-05-01');
    expect(dayInfo(ctx, '2026-04-06').deducted).toBe(true);
    expect(monthBase(ctx, '2026-04').alerts.join(' ')).toMatch(/Férié du 06\/04 non payé/);
  });
  it('férié chômé payé si l’AM était en congés payés la veille (absence autorisée)', () => {
    const leaves: AmLeave[] = [{ id: 'l', type: 'cp', from: '2026-03-30', to: '2026-04-03' }];
    expect(dayInfo(makeCtx(contract(), [], leaves, '2026-05-01'), '2026-04-06').deducted).toBe(false);
  });
  it('1er mai chômé toujours payé', () => {
    // Vendredi 1er mai 2026, AM malade le jeudi 30 avril
    const leaves: AmLeave[] = [{ id: 'l', type: 'am_malade', from: '2026-04-30', to: '2026-04-30' }];
    expect(dayInfo(makeCtx(contract(), [], leaves, '2026-06-01'), '2026-05-01').deducted).toBe(false);
  });
});

describe('repas fournis par les parents (avantage en nature, impots.gouv)', () => {
  it('chaque jour d’accueil ajoute 5,50 € aux sommes reçues en 2026', () => {
    const base = contract({ start: '2026-10-01', trackedFrom: '2026-10-01' });
    const sans = fiscalYear(makeCtx(base, [], [], '2026-10-31'), 2026);
    const avec = fiscalYear(makeCtx({ ...base, repasParents: true }, [], [], '2026-10-31'), 2026);
    expect(sans.repasParents).toBe(0);
    expect(avec.repasParents).toBe(22 * 550);
    expect(avec.recu - sans.recu).toBe(22 * 550);
  });
});

describe('avenants (nouvelles conditions à partir d’un mois)', () => {
  it('nouveau taux à partir du 1er juin : mai à l’ancien taux, juin au nouveau', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', avenants: [{ id: 'a1', from: '2026-06-01', changes: { rateNet: 400 } }] });
    const ctx = makeCtx(c, [], [], '2026-07-15');
    expect(monthBase(ctx, '2026-05').base).toBe(68250); // 195 h × 3,50
    expect(monthBase(ctx, '2026-06').base).toBe(78000); // 195 h × 4,00
  });
  it('nouveau planning : les heures mensualisées et les jours prévus changent', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05',
      avenants: [{ id: 'a1', from: '2026-09-01', changes: { planning: week('08:00', '17:00', [1, 2, 3, 4]) } }] });
    const ctx = makeCtx(c, [], [], '2026-10-15');
    expect(monthBase(ctx, '2026-08').heuresNormales).toBe(195);
    expect(monthBase(ctx, '2026-09').heuresNormales).toBe(156); // 36 h × 52 ÷ 12
    expect(dayInfo(ctx, '2026-09-04').plannedMin).toBe(0); // vendredi : plus d’accueil
    expect(dayInfo(ctx, '2026-08-28').plannedMin).toBe(540);
  });
  it('repas fournis par les parents à partir d’un avenant : compté aux impôts seulement après', () => {
    const c = contract({ start: '2026-10-01', trackedFrom: '2026-10-01', repasParents: false,
      avenants: [{ id: 'a1', from: '2026-11-01', changes: { repasParents: true } }] });
    const f = fiscalYear(makeCtx(c, [], [], '2026-11-30'), 2026, 0, '2026-11');
    expect(f.repasParents).toBe(20 * 550); // novembre : 21 jours ouvrés moins le 11 novembre
  });
});

describe('avenants en cours de mois et changement de type d’année', () => {
  it('avenant au 15 octobre : chaque période payée au prorata de ses heures prévues', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', avenants: [{ id: 'a1', from: '2026-10-15', changes: { rateNet: 400 } }] });
    const r = monthBase(makeCtx(c, [], [], '2026-11-15'), '2026-10');
    // octobre 2026 : 22 jours ouvrés, 10 avant le 15 et 12 à partir du 15 (9 h par jour)
    const avant = Math.round(68250 * (10 * 540) / (22 * 540));
    const apres = Math.round(78000 * (12 * 540) / (22 * 540));
    expect(r.base).toBe(avant + apres);
    expect(r.segments?.length).toBe(2);
    expect(r.alerts[0]).toMatch(/Avenant au 15\/10/);
  });
  it('mois suivant un avenant en cours de mois : nouveau salaire entier', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', avenants: [{ id: 'a1', from: '2026-10-15', changes: { rateNet: 400 } }] });
    expect(monthBase(makeCtx(c, [], [], '2026-12-15'), '2026-11').base).toBe(78000);
  });
  it('passage de l’année incomplète à l’année complète : nouvelle mensualisation et régularisation versée', () => {
    // 46 semaines prévues mais aucune semaine sans accueil saisie : toutes les semaines ont été accueillies
    // Semaines sans accueil prévues en fin d'année : aucune n'a été prise avant le passage en année complète.
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46,
      weeksOff: ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'],
      avenants: [{ id: 'a1', from: '2026-09-01', changes: { yearType: 'complete', weeks: 52 } }] });
    const ctx = makeCtx(c, [], [], '2026-10-15');
    expect(monthBase(ctx, '2026-08').base).toBe(60375);
    const sept = monthBase(ctx, '2026-09');
    expect(sept.regulAvenant ?? 0).toBeGreaterThan(0);
    expect(sept.net).toBe(68250 + (sept.regulAvenant ?? 0));
    expect(monthBase(ctx, '2026-10').regulAvenant ?? 0).toBe(0);
  });
  it('audit C-001 : un avenant de taux ne verse aucune régularisation ; elle se fait en fin de contrat, depuis l’embauche', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46,
      weeksOff: ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'],
      avenants: [{ id: 'a1', from: '2026-09-01', changes: { rateNet: 400 } }] });
    const ctx = makeCtx(c, [], [], '2026-12-31');
    expect(monthBase(ctx, '2026-09').regulAvenant).toBeUndefined();
    const f = finDeContrat(ctx, '2026-10-30', 'retrait');
    // Relecture contradictoire : chaque heure au taux de son jour (art. 109.2), pas tout au taux final.
    // Heures dues comptées à la main : jours de semaine du 5 janvier à la fin, hors semaines sans accueil, 9 h chacun.
    expect(f.dernierJour).toBe('2026-11-13');
    let dues = 0;
    for (let t = Date.UTC(2026, 0, 5); t <= Date.UTC(2026, 10, 13); t += 86400000) {
      const d = new Date(t), iso = d.toISOString().slice(0, 10), wd = d.getUTCDay();
      if (wd === 0 || wd === 6 || iso >= '2026-11-02') continue; // 2 et 9 novembre : semaines sans accueil
      dues += 9 * (iso >= '2026-09-01' ? 400 : 350);
    }
    const endCtx = makeCtx({ ...c, end: f.dernierJour }, [], [], '2026-12-31');
    let verse = 0;
    for (let m = 1; m <= 11; m++) verse += monthBase(endCtx, `2026-${String(m).padStart(2, '0')}` as any).base;
    expect(f.regularisation).toBe(Math.round(dues - verse));
  });
  it('audit C-001 (cas M1) : un avenant vide en cours d’année incomplète ne change pas le salaire du mois', () => {
    const p = week('08:00', '18:00', [1, 2, 3, 4]); // 40 h sur 4 jours
    const base = contract({ start: '2025-09-01', trackedFrom: '2025-09-01', yearType: 'incomplete', weeks: 46, rateNet: 380, planning: p,
      weeksOff: ['2025-12-22', '2025-12-29', '2026-04-13', '2026-08-03', '2026-08-10', '2026-08-17'] });
    const sans = monthBase(makeCtx(base, [], [], '2025-11-30'), '2025-10');
    const avec = monthBase(makeCtx({ ...base, avenants: [{ id: 'a', from: '2025-10-31', changes: {} }] }, [], [], '2025-11-30'), '2025-10');
    expect(avec.regulAvenant).toBeUndefined();
    expect(avec.net).toBe(sans.net);
  });
});

describe('corrections après audit indépendant (31 octobre 2026)', () => {
  it('C-004 (cas 38) : congés pris sans droits acquis, année complète : jours retenus comme congés sans solde', () => {
    // Contrat commencé le 1er septembre 2026, aucun droit acquis ; 12 jours ouvrables posés du 12 au 24 octobre.
    const c = contract({ start: '2026-09-01', trackedFrom: '2026-09-01' });
    const leaves: AmLeave[] = [{ id: 'cp', type: 'cp', from: '2026-10-12', to: '2026-10-24' }];
    const b = monthBase(makeCtx(c, [], leaves, '2026-11-15'), '2026-10');
    expect(b.deductedDays).toBe(10); // 10 jours prévus (lundi → vendredi) sur les 12 jours ouvrables
    expect(b.deductedMin).toBe(90 * 60);
    expect(b.base).toBe(Math.round((68250 * 108) / 198));
    expect(b.alerts.join(' ')).toMatch(/au-delà de tes droits acquis/);
  });
  it('C-004 : congés dans la limite des droits : payés, rien n’est retenu', () => {
    const c = contract({ start: '2025-06-02', trackedFrom: '2026-09-01', balances: { cpRestants: 30, cpEnCours: 0, maladieDeduits: 0 } });
    const leaves: AmLeave[] = [{ id: 'cp', type: 'cp', from: '2026-10-12', to: '2026-10-24' }];
    const b = monthBase(makeCtx(c, [], leaves, '2026-11-15'), '2026-10');
    expect(b.deductedDays).toBe(0);
    expect(b.base).toBe(68250);
  });
  it('C-004 : droits partiels consommés dans l’ordre, le reste devient sans solde', () => {
    // 5 jours ouvrables de droits ; 12 posés : du lundi 12 au samedi 17 → 5 payés (12-16), le samedi 17 et la semaine suivante sans solde
    const c = contract({ start: '2025-06-02', trackedFrom: '2026-09-01', balances: { cpRestants: 5, cpEnCours: 0, maladieDeduits: 0 } });
    const leaves: AmLeave[] = [{ id: 'cp', type: 'cp', from: '2026-10-12', to: '2026-10-24' }];
    const ctx = makeCtx(c, [], leaves, '2026-11-15');
    expect(dayInfo(ctx, '2026-10-16').deducted).toBe(false);
    expect(dayInfo(ctx, '2026-10-19').deducted).toBe(true);
    expect(monthBase(ctx, '2026-10').deductedDays).toBe(5);
  });
  it('C-004 : les enfants à charge ajoutent des droits et évitent une retenue à tort', () => {
    // T-103 (C10) : du 27 avril au 31 mai : mai, mois complet (2,5), et 4 jours d'avril au prorata (2,5 × 4 ÷ 28) = 2,86 → 3
    // jours ; avec 1 enfant à charge : 5 jours. 7 jours ouvrables posés (lundi 6 → lundi 13 juillet, le 14 juillet étant férié).
    const c = contract({ start: '2026-04-27', trackedFrom: '2026-04-27' });
    const leaves: AmLeave[] = [{ id: 'cp', type: 'cp', from: '2026-07-06', to: '2026-07-13' }];
    // Sans enfant : 6, 7, 8 payés ; 9, 10 et 13 (jours prévus) retenus. Avec 1 enfant : seul le lundi 13 est retenu.
    const sans = monthBase(makeCtx(c, [], leaves, '2026-08-15', 0), '2026-07');
    expect(sans.deductedDays).toBe(3);
    const avec = monthBase(makeCtx(c, [], leaves, '2026-08-15', 1), '2026-07');
    expect(avec.deductedDays).toBe(1);
  });
  it('C-006 : retenue d’un jour en novembre 2026 : le 11 novembre compte dans le diviseur (189 h et non 180 h)', () => {
    // Jeudi 19 novembre (pas le 12 : une absence au lendemain du 11 rendrait le férié non payé, article 47)
    const leaves: AmLeave[] = [{ id: 'l', type: 'am_malade', from: '2026-11-19', to: '2026-11-19' }];
    const b = monthBase(makeCtx(contract(), [], leaves, '2026-12-15'), '2026-11');
    expect(b.divisorMin).toBe(21 * 9 * 60);
    expect(b.base).toBe(Math.round((68250 * 180) / 189));
    expect(b.joursActivite).toBe(21);
  });
  it('C-006 : mois d’entrée avec un férié chômé : le férié est payé, il ne compte pas comme jour d’activité', () => {
    // Début le lundi 2 novembre 2026 ; le 11 novembre est chômé.
    const b = monthBase(makeCtx(contract({ start: '2026-11-02', trackedFrom: '2026-11-02' }), [], [], '2026-12-15'), '2026-11');
    expect(b.contractDays).toBe(21);
    expect(b.divisorDays).toBe(21);
    expect(b.base).toBe(68250);
    expect(b.joursActivite).toBe(20);
  });
});

describe('relecture contradictoire de la paie (31 octobre 2026)', () => {
  it('art. 111 : une semaine de congés payés reste dans le diviseur (octobre 2026, 1 jour de maladie : 31,02 € et non 40,15 €)', () => {
    const c = contract({ start: '2025-03-03', trackedFrom: '2025-03-03', balances: { cpRestants: 30, cpEnCours: 0, maladieDeduits: 0 } });
    const leaves: AmLeave[] = [
      { id: 'cp', type: 'cp', from: '2026-10-05', to: '2026-10-10' },
      { id: 'm', type: 'am_malade', from: '2026-10-20', to: '2026-10-20' },
    ];
    const b = monthBase(makeCtx(c, [], leaves, '2026-11-15'), '2026-10');
    expect(b.divisorMin).toBe(198 * 60);
    expect(b.retenue).toBe(Math.round((68250 * 9) / 198));
    expect(b.retenue).toBe(3102);
  });
  it('art. 111 : année incomplète, août avec 4 semaines sans accueil et 1 jour sans solde : 575,00 € et non 0 €', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46,
      weeksOff: ['2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24', '2026-12-21', '2026-12-28'] });
    const leaves: AmLeave[] = [{ id: 's', type: 'sans_solde', from: '2026-08-31', to: '2026-08-31' }];
    const b = monthBase(makeCtx(c, [], leaves, '2026-09-15'), '2026-08');
    expect(b.divisorDays).toBe(21);
    expect(b.base).toBe(57500);
  });
  it('bug A : les congés pris avant le début du suivi ne sont pas imputés une seconde fois sur le solde de départ', () => {
    const c = contract({ start: '2025-03-03', trackedFrom: '2026-10-01', balances: { cpRestants: 10, cpEnCours: 0, maladieDeduits: 0 } });
    const leaves: AmLeave[] = [
      { id: 'ete', type: 'cp', from: '2026-08-03', to: '2026-08-14' },
      { id: 'noel', type: 'cp', from: '2026-12-28', to: '2027-01-02' },
    ];
    const ctx = makeCtx(c, [], leaves, '2027-01-15');
    expect(monthBase(ctx, '2026-12').retenue).toBe(0);
    expect(compteur(ctx, '2027-01-05').pris).toBe(5); // 28, 29, 30, 31 décembre et 2 janvier (le 1er est férié)
  });
  it('solde fractionnaire : 2,5 jours de droits couvrent 3 jours pris', () => {
    const c = contract({ start: '2025-03-03', trackedFrom: '2026-10-01', balances: { cpRestants: 2.5, cpEnCours: 0, maladieDeduits: 0 } });
    const leaves: AmLeave[] = [{ id: 'cp', type: 'cp', from: '2026-10-12', to: '2026-10-14' }];
    expect(monthBase(makeCtx(c, [], leaves, '2026-11-15'), '2026-10').deductedDays).toBe(0);
  });
  it('bug C : les semaines sans accueil ajoutées par avenant sont comptées', () => {
    const c = contract({ start: '2025-09-01', trackedFrom: '2025-09-01', yearType: 'incomplete', weeks: 46, weeksOff: ['2025-12-22'],
      avenants: [{ id: 'a', from: '2026-03-02', changes: { weeksOff: ['2025-12-22', '2026-04-13', '2026-07-20', '2026-07-27', '2026-08-03', '2026-08-10', '2026-12-21'] } }] });
    const f = finDeContrat(makeCtx(c, [], [], '2026-11-30'), '2026-10-01', 'retrait');
    expect(f.alertes.join(' ')).not.toMatch(/il manque/);
  });
  it('bug D : un contrat ancien suivi depuis peu n’exige pas les semaines des années d’avant le suivi', () => {
    const c = contract({ start: '2023-09-04', trackedFrom: '2026-10-01', yearType: 'incomplete', weeks: 46 });
    const f = finDeContrat(makeCtx(c, [], [], '2026-12-31'), '2026-11-02', 'retrait');
    expect(f.alertes.join(' ')).not.toMatch(/il manque/);
  });
  it('bug E : passage en année complète en cours d’année, semaines d’après la bascule non exigées', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46,
      weeksOff: ['2026-04-13', '2026-07-20', '2026-07-27', '2026-08-03', '2026-08-10'],
      avenants: [{ id: 'a1', from: '2026-09-01', changes: { yearType: 'complete', weeks: 52 } }] });
    const sept = monthBase(makeCtx(c, [], [], '2026-10-15'), '2026-09');
    expect(sept.alerts.join(' ')).not.toMatch(/non calculée/);
  });
});

describe('seconde relecture contradictoire (31 octobre 2026)', () => {
  it('5b : dernière année non terminée sans aucune semaine sans accueil saisie : régularisation bloquée', () => {
    const c = contract({ start: '2025-09-01', trackedFrom: '2025-09-01', yearType: 'incomplete', weeks: 40 });
    const f = finDeContrat(makeCtx(c, [], [], '2026-07-31'), '2026-06-01', 'retrait');
    expect(f.regularisation).toBe(0);
    expect(f.alertes.join(' ')).toMatch(/il manque 12 semaines/);
  });
  it('5a : une semaine sans accueil apportée par un avenant compte aussi dans la paie', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', yearType: 'incomplete', weeks: 46, weeksOff: ['2026-12-21'],
      avenants: [{ id: 'a', from: '2026-03-02', changes: { weeksOff: ['2026-08-03'] } }] });
    expect(dayInfo(makeCtx(c, [], [], '2026-09-01'), '2026-08-04').plannedMin).toBe(0);
  });
  it('3 : compteur de congés avec un solde fractionnaire : pas de faux dépassement', () => {
    const c = contract({ start: '2025-03-03', trackedFrom: '2026-10-01', balances: { cpRestants: 2.5, cpEnCours: 0, maladieDeduits: 0 } });
    const leaves: AmLeave[] = [{ id: 'cp', type: 'cp', from: '2026-10-12', to: '2026-10-14' }];
    expect(compteur(makeCtx(c, [], leaves, '2026-11-15'), '2026-11-15').depassement).toBe(false);
  });
});

import { soldesDeDepart } from '../src/engine/conges';

describe('saisie simplifiée des congés à la reprise (31 octobre 2026)', () => {
  it('contrat commencé en mars 2025, suivi au 1er novembre 2026, 6 jours pris depuis juin', () => {
    const c = contract({ start: '2025-03-03', trackedFrom: '2025-03-03' });
    const s = soldesDeDepart(c, '2026-11-01', 6);
    expect(s.depuis).toBe('2026-06-01');
    expect(s.droitsAnDernier).toBe(30); // 52 semaines : 32,5 jours, plafonnés à 30
    expect(s.cpRestants).toBe(24);
    expect(s.cpEnCours).toBeCloseTo(((153 / 7) / 4) * 2.5, 2); // 1er juin → 31 octobre
  });
  it('contrat commencé le 1er décembre 2025 : 15 jours de droits, 17 avec un enfant à charge (T-103, C10 : 6 mois complets)', () => {
    const c = contract({ start: '2025-12-01', trackedFrom: '2025-12-01' });
    expect(soldesDeDepart(c, '2026-11-01', 0).droitsAnDernier).toBe(15);
    expect(soldesDeDepart(c, '2026-11-01', 0, 1).droitsAnDernier).toBe(17);
  });
  it('contrat commencé après le 1er juin 2026 : aucun droit de l’an dernier', () => {
    const c = contract({ start: '2026-09-01', trackedFrom: '2026-09-01' });
    const s = soldesDeDepart(c, '2026-11-01', 0);
    expect(s.droitsAnDernier).toBe(0);
    expect(s.cpRestants).toBe(0);
    expect(s.cpEnCours).toBeCloseTo(((61 / 7) / 4) * 2.5, 2);
  });
  it('avec ces soldes, une semaine de congés à Noël n’entraîne aucune retenue', () => {
    const base = contract({ start: '2025-03-03', trackedFrom: '2026-11-01' });
    const s = soldesDeDepart(base, '2026-11-01', 6);
    const c = { ...base, balances: { cpRestants: s.cpRestants, cpEnCours: s.cpEnCours, maladieDeduits: 0 } };
    const leaves: AmLeave[] = [{ id: 'noel', type: 'cp', from: '2026-12-21', to: '2026-12-26' }];
    expect(monthBase(makeCtx(c, [], leaves, '2027-01-15'), '2026-12').retenue).toBe(0);
  });
});

describe('audit C-017 : point de départ du préavis et inaptitude (art. 120, avenant n° 10)', () => {
  // Contrat du 5 janvier 2026 : 9 mois d'ancienneté au 30 octobre 2026.
  const ctx9 = () => makeCtx(contract({ start: '2026-01-05', trackedFrom: '2026-01-05' }), [], [], '2026-12-31');
  it('le préavis part de la première présentation de la lettre recommandée, pas de l’envoi ni de l’annonce', () => {
    // Envoi le 30/10, présentée le 03/11 : 15 jours calendaires du 03/11 au 17/11.
    const f = finDeContrat(ctx9(), '2026-10-30', 'retrait', 0, '2026-11-03');
    expect(f.preavisLabel).toBe('15 jours calendaires (convention collective, article 120)');
    expect(f.preavisFin).toBe('2026-11-17');
    // L'ancienneté reste appréciée à l'envoi.
    expect(f.ancienneteMois).toBe(9);
  });
  it('remise en main propre : le préavis part du jour de la remise', () => {
    const f = finDeContrat(ctx9(), '2026-10-30', 'retrait', 0, '2026-10-30');
    expect(f.preavisFin).toBe('2026-11-13');
  });
  it('un mois de préavis compté depuis la présentation', () => {
    const c = contract({ start: '2025-01-06', trackedFrom: '2025-01-06' });
    const f = finDeContrat(makeCtx(c, [], [], '2026-12-31'), '2026-10-28', 'demission', 0, '2026-10-31');
    expect(f.preavisLabel).toBe('1 mois (convention collective, article 120)');
    expect(f.preavisFin).toBe('2026-11-30');
  });
  it('une date de présentation antérieure à l’envoi est ignorée', () => {
    expect(finDeContrat(ctx9(), '2026-10-30', 'retrait', 0, '2026-10-20').preavisFin).toBe('2026-11-13');
  });
  // T-023 : CCN IDCC 3239 art. 120 (EN VIGUEUR ÉTENDU, relu par V2 le 18/11/2026, t021-contre-verification.md § 3) :
  // « un préavis est à effectuer en cas de rupture à l'initiative du particulier employeur ou du salarié. Sa durée est
  // au minimum de : – 8 jours calendaires lorsque l'enfant est accueilli depuis moins de 3 mois ». L'ancien attendu
  // (« pas de préavis » pour la démission) était contraire au texte.
  it('démission avant 3 mois : 8 jours calendaires, comme le retrait (CCN art. 120)', () => {
    const mk = () => makeCtx(contract({ start: '2026-09-01', trackedFrom: '2026-09-01' }), [], [], '2026-12-31');
    const d = finDeContrat(mk(), '2026-10-28', 'demission', 0, '2026-10-30');
    expect(d.preavisLabel).toBe('8 jours calendaires (convention collective, article 120)');
    expect(d.preavisFin).toBe('2026-11-06');
    expect(finDeContrat(mk(), '2026-10-28', 'retrait', 0, '2026-10-30').preavisFin).toBe('2026-11-06');
  });
  it('inaptitude professionnelle : 2/80e dès 9 mois, rien avant, sans préavis', () => {
    const f = finDeContrat(ctx9(), '2026-10-30', 'inaptitude_pro', 0, '2026-11-03');
    expect(f.indemniteRupture).toBe(Math.round((f.totalBrut * 2) / 80));
    expect(f.dernierJour).toBe('2026-10-30');
    const court = finDeContrat(makeCtx(contract({ start: '2026-05-04', trackedFrom: '2026-05-04' }), [], [], '2026-12-31'), '2026-10-30', 'inaptitude_pro');
    expect(court.indemniteRupture).toBe(0);
  });
  it('inaptitude sans lien avec le travail : 1/80e dès 9 mois, sans préavis', () => {
    const f = finDeContrat(ctx9(), '2026-10-30', 'inaptitude');
    expect(f.indemniteRupture).toBe(Math.round(f.totalBrut / 80));
    expect(f.dernierJour).toBe('2026-10-30');
  });
});

describe('audit C-003 : un avenant en cours de mois ne change pas les jours d’activité', () => {
  it('avenant de taux au 16 novembre : 22 jours mensualisés, comme sans avenant', () => {
    const sans = contract({ start: '2026-01-05', trackedFrom: '2026-01-05' });
    const avec = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', avenants: [{ id: 'a1', from: '2026-11-16', changes: { rateNet: 400 } }] });
    const a = monthBase(makeCtx(sans, [], [], '2026-12-15'), '2026-11');
    const b = monthBase(makeCtx(avec, [], [], '2026-12-15'), '2026-11');
    expect(a.joursActivite).toBe(22);
    expect(b.segments?.length).toBe(2);
    expect(b.joursActivite).toBe(22);
  });
  it('avenant de planning au 15 octobre (5 jours → 4 jours) : jours mensualisés proratisés par période', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05',
      avenants: [{ id: 'a1', from: '2026-10-15', changes: { planning: week('08:00', '17:00', [1, 2, 3, 4]) } }] });
    const r = monthBase(makeCtx(c, [], [], '2026-11-15'), '2026-10');
    // Avant : 22 jours mensualisés × 10/22 jours ouvrés d'octobre ; après : 18 (4 × 52 ÷ 12 = 17,33 → 18) × 9/17
    // (17 lundis à jeudis en octobre 2026, dont 9 à partir du 15). 10 + 9,53 = 19,53 → 20.
    expect(r.joursActivite).toBe(20);
  });
  it('avenant au 22 octobre (5 jours → 3 jours) : somme arrondie à l’entier supérieur, comme Pajemploi', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05',
      avenants: [{ id: 'a1', from: '2026-10-22', changes: { planning: week('08:00', '17:00', [1, 2, 3]) } }] });
    const r = monthBase(makeCtx(c, [], [], '2026-11-15'), '2026-10');
    // Avant : 22 × 15/22 = 15 ; après : 13 (3 × 52 ÷ 12 = 13) × 3/12 (lundis à mercredis d'octobre 2026,
    // dont 3 à partir du 22) = 3,25. 15 + 3,25 = 18,25 → 19 (et non 18 avec un arrondi au plus proche).
    expect(r.joursActivite).toBe(19);
  });
  it('avenant en cours de mois avec un jour retenu : un jour de moins', () => {
    const c = contract({ start: '2026-01-05', trackedFrom: '2026-01-05', avenants: [{ id: 'a1', from: '2026-11-16', changes: { rateNet: 400 } }] });
    // T-035b : le jour retenu est une absence pour maladie avec certificat (art. 105), et non plus un jour « sans solde ».
    const days = [rec('2026-11-20', { abs: 'malade_certif' })];
    expect(monthBase(makeCtx(c, days, [], '2026-12-15'), '2026-11').joursActivite).toBe(21);
  });
  it('entrée dans le mois : jours réellement prévus, inchangé', () => {
    const c = contract({ start: '2026-11-16', trackedFrom: '2026-11-16' });
    expect(monthBase(makeCtx(c, [], [], '2026-12-15'), '2026-11').joursActivite).toBe(11);
  });
});

describe('audit C-017, relecture contradictoire', () => {
  const ctx = () => makeCtx(contract({ start: '2024-01-08', trackedFrom: '2024-01-08' }), [], [], '2028-12-31');
  it('un mois de préavis en février et en année bissextile', () => {
    const fin = (p: string) => finDeContrat(ctx(), p, 'retrait', 0, p).preavisFin;
    expect(fin('2027-01-15')).toBe('2027-02-14');
    expect(fin('2027-01-31')).toBe('2027-02-28');
    expect(fin('2027-02-28')).toBe('2027-03-27');
    expect(fin('2028-01-31')).toBe('2028-02-29');
    expect(fin('2026-12-31')).toBe('2027-01-30');
  });
  it('inaptitude notifiée avant le 1er mai 2026 : pas de calcul, la raison est dite (T-109 : avant l’avenant n° 10, retrait de l’enfant)', () => {
    const avant = finDeContrat(ctx(), '2026-04-15', 'inaptitude_pro');
    expect(avant.nonGere?.join(' ')).toMatch(/avant le 1er mai 2026.*retrait de l’enfant/);
    expect(avant.indemniteRupture).toBe(0);
    const apres = finDeContrat(ctx(), '2026-05-04', 'inaptitude_pro');
    expect(apres.nonGere).toBeUndefined();
    expect(apres.alertes.join(' ')).not.toMatch(/avant le 1er mai 2026/);
  });
});

describe('barèmes provisoires', () => {
  it('avertit au-delà du dernier barème vérifié', async () => {
    const { baremesAttendus, BAREMES_VERIFIES_JUSQU_AU } = await import('../src/engine/rates');
    expect(baremesAttendus(BAREMES_VERIFIES_JUSQU_AU)).toBe(false);
    expect(baremesAttendus('2027-01-01')).toBe(true);
    // T-011 : le décret n° 2026-1082 (SMIC et MG au 1er décembre 2026) est paru et ajouté dans RATES : décembre n'est plus
    // « attendu » (avant T-011 : vrai au 01/12/2026, décret non publié au 18/11/2026, T-014).
    expect(baremesAttendus('2026-12-01')).toBe(false);
    expect(baremesAttendus('2026-12-31')).toBe(false);
    expect(baremesAttendus('2026-11-30')).toBe(false);
  });
});
