// T-166b : corrections du pointage (constats T-165 S1 B2, B3, B4, B8 ; réponses Q-D6, Q-D7, Q-D8 ; porte C2, C4, C5).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Contract, DayRec } from '../src/engine/model';
import { dayInfo, makeCtx } from '../src/engine/payroll';
import { dayLabel } from '../src/engine/dates';
import {
  choixPointage, etatOubli, heurePrevueRetenue, texteHeureDepart, mentionAvance, minutesArriveeEnPlus, nextAction, noterCertificat, ordreOublis,
  pointerJour, pointerPlagePrevue, proposerCertificat, questionPlage, questionVenu, TEXTE_CERTIFICAT, textesChoix, texteOublis, texteVenu,
} from '../src/screens/Today';

const src = readFileSync('src/screens/Today.tsx', 'utf8');
const LUNDI = '2026-11-23';
const contrat = (planning: Contract['planning']): Contract => ({
  id: 'c1', child: 'Violette', family: 'Martin', color: 1, start: '2026-09-01', yearType: 'complete', weeks: 52, weeksOff: [],
  planning, rateNet: 400, majoration: 10, entretienJour: 3.74, repasPrix: 2.5, repasParJour: 1,
  kmTaux: 0, cpMode: 'juin', majoreFiscal: false, trackedFrom: '2026-09-01',
  balances: { cpRestants: 0, cpEnCours: 0, maladieDeduits: 0 }, history: [], createdAt: 0,
  alsaceMoselle: false, planningVariable: false, accueilOccasionnel: false, cdd: false,
});
const rec = (x: Partial<DayRec> = {}, date = LUNDI): DayRec => ({ key: `c1|${date}`, cid: 'c1', date, ...x });
const JOUR = [{ start: '08:30', end: '17:00' }];
const DEUX = [{ start: '08:00', end: '12:00' }, { start: '13:30', end: '17:00' }];

describe('G2 (S1 B3, A3 ; Q-D8) : dernière plage passée sans arrivée', () => {
  it('après la fin prévue, la carte demande si l’accueil a eu lieu au lieu de proposer « Maintenant »', () => {
    const na = nextAction({ planned: JOUR }, undefined);
    expect(questionVenu(JOUR, na, undefined, '19:30')).toEqual({ idx: 0, debut: '08:30', fin: '17:00' });
    // La question du matin (plage suivie d'une autre) ne couvrait pas ce cas.
    expect(questionPlage(JOUR, na, undefined, '19:30')).toBeNull();
    // Avant la fin prévue, ou déjà arrivé : pas de question.
    expect(questionVenu(JOUR, na, undefined, '17:00')).toBeNull();
    expect(questionVenu(JOUR, nextAction({ planned: JOUR }, rec({ pres: [{ a: '08:30' }] })), [{ a: '08:30' }], '19:30')).toBeNull();
    // Deux plages : la première relève de la question du matin, la dernière de la nouvelle question.
    expect(questionVenu(DEUX, { idx: 0, kind: 'a' }, undefined, '12:30')).toBeNull();
    expect(questionVenu(DEUX, { idx: 1, kind: 'a' }, [{ a: '08:00', d: '12:00' }], '17:30')).toEqual({ idx: 1, debut: '13:30', fin: '17:00' });
    expect(texteVenu({ idx: 0, debut: '08:30', fin: '17:00' })).toBe('Accueil prévu de 8 h 30 à 17 h : a-t-il eu lieu ?');
  });
  it('les trois choix d’arrivée ne sont plus calculés quand la question est posée', () => {
    expect(src).toContain('choix = question || qv ? null : choixPointage(di.planned, na, maintenant, rappel);');
    expect(src).toContain("if (relireQuestion() || relireVenu() || decisionAppui(");
  });
  it('« Oui », départ à 19 h 30 : présence et minutes en plus comptées (entretien et repas gardés) ; l’ancien appui comptait 0 min', () => {
    const c = contrat({ 1: JOUR });
    const avant = makeCtx(c, [pointerJour(rec(), 0, 'a', '19:30', true)], [], LUNDI);
    expect(dayInfo(avant, LUNDI).presentMin).toBe(0);
    const oui = makeCtx(c, [pointerPlagePrevue(rec(), 0, { start: '08:30', end: '19:30' }, true)], [], LUNDI);
    expect(dayInfo(oui, LUNDI).presentMin).toBe(11 * 60);
    expect(dayInfo(oui, LUNDI).extraMin).toBe(150);
  });
  it('bandeau du lendemain : « L’heure prévue est retenue » seulement quand c’est vrai (M3)', () => {
    const c = contrat({ 1: JOUR });
    const MARDI = '2026-11-24';
    const ctx = makeCtx(c, [rec({ pres: [{ a: '19:30' }] })], [], MARDI);
    const di = dayInfo(ctx, LUNDI);
    expect(di.departOublie).toBe(true);
    expect(di.presentMin).toBe(0);
    expect(heurePrevueRetenue(di.planned, di.rec?.pres)).toBe(false);
    expect(heurePrevueRetenue(JOUR, [{ a: '08:40' }])).toBe(true);
    expect(etatOubli(di.planned, di.rec?.pres)).toBe('apresFin');
    const violette = { child: 'Violette', d: LUNDI, etat: 'apresFin' as const };
    const adam = { child: 'Adam', d: LUNDI, etat: 'retenue' as const };
    expect(texteOublis([adam])).toBe(`Adam le ${dayLabel(LUNDI)}. L’heure prévue est retenue en attendant.`);
    const seule = texteOublis([violette]);
    expect(seule).not.toContain('L’heure prévue est retenue');
    expect(seule).toBe(`Violette le ${dayLabel(LUNDI)}. Arrivée notée après la fin prévue : aucune présence n’est comptée ce jour-là (ni entretien ni repas) tant que le départ n’est pas noté.`);
    expect(texteOublis([adam, violette])).toBe(`Adam le ${dayLabel(LUNDI)}, Violette le ${dayLabel(LUNDI)}. L’heure prévue est retenue en attendant, sauf pour Violette le ${dayLabel(LUNDI)} (arrivée notée après la fin prévue) : aucune présence n’est comptée ce jour-là (ni entretien ni repas) tant que le départ n’est pas noté.`);
  });
  it('tour 1 : jour sans accueil prévu, cause juste (vendredi de Violette dans la démonstration)', () => {
    const c = contrat({ 1: JOUR });
    const MARDI = '2026-11-24';
    const DIM = '2026-11-22';
    const ctx = makeCtx(c, [rec({ pres: [{ a: '09:00' }] }, DIM)], [], MARDI);
    const di = dayInfo(ctx, DIM);
    expect(di.planned).toEqual([]);
    expect(di.departOublie).toBe(true);
    expect(di.presentMin).toBe(0);
    expect(etatOubli(di.planned, di.rec?.pres)).toBe('sansAccueil');
    const v = { child: 'Violette', d: DIM, etat: 'sansAccueil' as const };
    const seule = texteOublis([v]);
    expect(seule).not.toContain('après la fin prévue');
    expect(seule).toBe(`Violette le ${dayLabel(DIM)}. Jour sans accueil prévu : aucune présence n’est comptée ce jour-là (ni entretien ni repas) tant que le départ n’est pas noté.`);
    const adam = { child: 'Adam', d: LUNDI, etat: 'retenue' as const };
    expect(texteOublis([v, adam])).toBe(`Violette le ${dayLabel(DIM)}, Adam le ${dayLabel(LUNDI)}. L’heure prévue est retenue en attendant, sauf pour Violette le ${dayLabel(DIM)} (jour sans accueil prévu) : aucune présence n’est comptée ce jour-là (ni entretien ni repas) tant que le départ n’est pas noté.`);
    const r = { child: 'Rose', d: LUNDI, etat: 'apresFin' as const };
    expect(texteOublis([v, r])).toBe(`Violette le ${dayLabel(DIM)}, Rose le ${dayLabel(LUNDI)}. Pour Violette le ${dayLabel(DIM)} (jour sans accueil prévu), Rose le ${dayLabel(LUNDI)} (arrivée notée après la fin prévue), aucune présence n’est comptée ces jours-là (ni entretien ni repas) tant que le départ n’est pas noté.`);
  });
  it('tour 1 : textes nouveaux sans accord avec l’enfant (venu, parti, arrivé)', () => {
    expect(texteHeureDepart('Violette')).toBe('Heure de départ de Violette ?');
    expect(texteHeureDepart('Adam')).toBe('Heure de départ d’Adam ?');
    const accord = /\b(venue?|partie?)\b|est-(il|elle) (venu|parti|arrivé)/;
    expect(texteVenu({ idx: 0, debut: '08:30', fin: '17:00' })).not.toMatch(accord);
    const debut = src.indexOf('function VenuVue');
    const vue = src.slice(debut, src.indexOf('/** Question sur une plage passée sans pointage, avant', debut));
    expect(vue.length).toBeGreaterThan(100);
    expect(vue).not.toMatch(accord);
  });
});

describe('G3 (S1 B8, A9 ; Q-D7, C4) : certificat médical pour un enfant non venu', () => {
  it('« Non » mène à « Un certificat médical est-il arrivé ? »', () => {
    expect(TEXTE_CERTIFICAT).toBe('Un certificat médical est-il arrivé ?');
    expect(src).toContain("setEtape('certif')");
    // « Non, pas de certificat » : les autres motifs, sans le certificat.
    expect(src).toContain("!(sansCertificat && o.v === 'malade_certif')");
  });
  it('« Oui » écrit l’absence avec certificat ; le moteur existant la déduit (art. 105 et 111)', () => {
    const c = contrat({ 1: JOUR });
    const r = noterCertificat(rec({ pres: [{ a: '08:30' }], repas: 1 }), c.repasParJour, true);
    expect(r.abs).toBe('malade_certif');
    expect(r.pres).toBeUndefined();
    const di = dayInfo(makeCtx(c, [r], [], LUNDI), LUNDI);
    expect(di.kind).toBe('absent');
    expect(di.deducted).toBe(true);
  });
  it('un jour noté « malade, sans certificat » propose la question, le certificat pouvant arriver au retour', () => {
    expect(proposerCertificat({ abs: 'malade' }, LUNDI, '2026-11-25')).toBe(true);
    expect(proposerCertificat({ abs: 'malade' }, LUNDI, LUNDI)).toBe(true);
    expect(proposerCertificat({ abs: 'malade_certif' }, LUNDI, LUNDI)).toBe(false);
    expect(proposerCertificat({ abs: 'parents' }, LUNDI, LUNDI)).toBe(false);
    expect(proposerCertificat({ abs: 'malade' }, '2026-11-30', LUNDI)).toBe(false);
  });
});

describe('S1 B2 : « Corriger » mène à l’oubli visé', () => {
  it('le plus ancien départ oublié passe en tête, même si le premier contrat a un oubli aujourd’hui', () => {
    const l = ordreOublis([
      { child: 'Adam', d: '2026-12-08' }, { child: 'Adam', d: '2026-12-07' }, { child: 'Violette', d: '2026-12-04' }, { child: 'Rose', d: '2026-12-07' },
    ]);
    expect(l.map((x) => `${x.child} ${x.d}`)).toEqual(['Violette 2026-12-04', 'Adam 2026-12-07', 'Rose 2026-12-07', 'Adam 2026-12-08']);
  });
  it('le bouton ouvre la journée de cet oubli et sa fiche', () => {
    expect(src).toContain('const forgotten = ordreOublis(oublis);');
    expect(src).toContain('onClick={() => { setDay(forgotten[0].d); setEdit(forgotten[0].c); }}>Corriger</button>');
  });
});

describe('S1 B4 (A4 ; Q-D6, C5) : arrivée en avance annoncée', () => {
  it('moins de 60 min d’avance : minutes du moteur, « comptées en plus »', () => {
    const c = contrat({ 1: [{ start: '08:15', end: '17:00' }] });
    const ctx = makeCtx(c, [], [], LUNDI);
    // Pas de choix sous 60 min : l'heure de l'appui est notée, le message le dit.
    expect(choixPointage(dayInfo(ctx, LUNDI).planned, { idx: 0, kind: 'a' }, '07:20')).toBeNull();
    const n = minutesArriveeEnPlus(ctx, LUNDI, 0, '07:20');
    expect(n).toBe(55);
    expect(mentionAvance(n)).toBe(' (+55 min comptées en plus)');
    expect(minutesArriveeEnPlus(ctx, LUNDI, 0, '08:15')).toBe(0);
    expect(mentionAvance(0)).toBe('');
    expect(src).toContain('if (isArr) extra = mentionAvance(minutesArriveeEnPlus(ctx, day, na.idx, heure));');
  });
  it('deuxième plage : seules les minutes hors plages prévues comptent', () => {
    const c = contrat({ 1: DEUX });
    const ctx = makeCtx(c, [rec({ pres: [{ a: '08:00', d: '12:00' }] })], [], LUNDI);
    expect(minutesArriveeEnPlus(ctx, LUNDI, 1, '13:00')).toBe(30);
  });
  it('plus de 60 min d’avance : le bouton « Maintenant » le dit ; jamais « payées » pour une arrivée', () => {
    const ch = choixPointage(JOUR, { idx: 0, kind: 'a' }, '06:50')!;
    expect(ch.ecartMin).toBe(-100);
    expect(textesChoix({ ...ch, enPlusMin: 100 }).maintenant).toBe('Maintenant, 6 h 50 (+100 min comptées en plus)');
    expect(mentionAvance(5)).not.toContain('payées');
  });
});

describe('Revue T-166 (14/12/2026) : départ après la fin prévue, « comptées en plus », jamais « payées »', () => {
  it('le bouton « Maintenant » du départ dit « comptées en plus »', () => {
    const ch = choixPointage(JOUR, { idx: 0, kind: 'd' }, '17:40')!;
    expect(ch.kind).toBe('d');
    const texte = textesChoix({ ...ch, payeesMin: 40 }).maintenant;
    expect(texte).toBe('Maintenant, 17\u00a0h\u00a040 (+40 min comptées en plus)');
    expect(texte).not.toContain('payées');
    expect(textesChoix({ ...ch, payeesMin: 0 }).maintenant).toBe('Maintenant, 17\u00a0h\u00a040');
  });
  it('aucun texte de bouton ne contient « min payées »', () => {
    expect(src).not.toContain('min payées)');
  });
});
