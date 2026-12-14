// T-166a : corrections de l'écran Mois (diagnostic T-165, vague 1).
// 1. G1 (S2-paie P1, A1) : texte au parent d'un mois pas fini : « estimation à corriger » sur les montants estimés et le total
//    (décision du DG T-146, rapports/PORTE_T-146.md l. 79 et 97), sans bloquer l'envoi.
// 2. S2-produit B1 : carte de l'enfant « À corriger » quand le mois déclaré a changé.
// 3. S2-produit B3 : texte au parent après un changement : il corrige une déclaration déjà faite.
// 4. S2-produit B2 : paie cachée : l'avis dit ce qui a changé, sans montant.
// 5. S2-produit B5 : « C'est déclaré » avant le 25 : confirmation, sans interdiction.
import { describe, expect, it } from 'vitest';
import { avertissementDeclareTot, changementsDepuisDeclaration, etatCarteDeclaration, marquerDeclare, texteChangement, valeursDeclarees } from '../src/declares';
import { computeMonth, declarationLines, declarationText, totalAVerser } from '../src/engine/month';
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
const texte = (c: Contract, recs: DayRec[], jour: string, correction?: string) => {
  const ctx = makeCtx(c, recs, [], jour);
  return declarationText(ctx, computeMonth(ctx, '2026-11', 0), 'Awa', correction);
};
// Novembre 2026 déclaré le 25 (3 jours prévus comptés), puis l'enfant absent le 27 : entretien et repas baissent.
const declareLe25 = () => {
  const ctx = makeCtx(base(), [], [], '2026-11-25');
  return marquerDeclare(base(), '2026-11', '2026-11-25', valeursDeclarees(declarationLines(ctx, computeMonth(ctx, '2026-11', 0))));
};
const apresAbsence = (c: Contract) => {
  const ctx = makeCtx(c, [rec('2026-11-27', { abs: 'parents' })], [], '2026-12-01');
  return declarationLines(ctx, computeMonth(ctx, '2026-11', 0));
};

describe('G1 : texte au parent d’un mois pas fini', () => {
  it('au 25/11 : entretien, repas et total portent « estimation à corriger », avec la date', () => {
    const t = texte(base(), [], '2026-11-25');
    const r = computeMonth(makeCtx(base(), [], [], '2026-11-25'), '2026-11', 0);
    expect(t).toContain(`• Indemnités d’entretien : ${euros(8000)} (estimation à corriger)`);
    expect(t).toContain(`• Frais de repas : ${euros(6000)} (estimation à corriger)`);
    expect(t).toContain(`Total à me verser : ${euros(totalAVerser(r))} (estimation à corriger)`);
    expect(t).toContain('Chiffres au 25/11 : le mois n’est pas fini.');
    // Le salaire mensualisé est fixe : il n'est pas marqué.
    expect(t).not.toMatch(/Salaire net : [^\n]*estimation/);
    // Aucun délai de modification Pajemploi.
    expect(t).not.toMatch(/un mois|deux mois/);
  });
  it('mois fini : aucun mot « estimation »', () => {
    expect(texte(base(), [], '2026-12-02')).not.toContain('estimation');
  });
});

describe('B1 : carte de l’enfant après un changement', () => {
  it('déclaré puis changé : « à corriger » ; sans changement : « déclaré » ; non noté : « à déclarer »', () => {
    const c = declareLe25();
    expect(etatCarteDeclaration(c, '2026-11', apresAbsence(c))).toBe('a-corriger');
    const ctx = makeCtx(c, [], [], '2026-12-01');
    expect(etatCarteDeclaration(c, '2026-11', declarationLines(ctx, computeMonth(ctx, '2026-11', 0)))).toBe('declare');
    expect(etatCarteDeclaration(base(), '2026-11', apresAbsence(base()))).toBe('a-declarer');
  });
});

describe('B3 : texte au parent après un changement', () => {
  it('commence par l’avis de correction pour les parents', () => {
    const c = declareLe25();
    const ch = changementsDepuisDeclaration(c, '2026-11', apresAbsence(c));
    const avis = texteChangement('novembre 2026', '2026-11-25', ch, true);
    const t = texte(c, [rec('2026-11-27', { abs: 'parents' })], '2026-12-01', avis);
    expect(t.startsWith(`Correction : Novembre 2026 a changé depuis la déclaration notée le 25/11. Indemnités d’entretien : ${euros(8000)} → ${euros(7600)}`)).toBe(true);
    expect(t).toContain('Corrigez votre déclaration sur votre compte Pajemploi.');
    expect(t).toContain('voici les éléments corrigés à déclarer');
  });
  it('sans changement : texte d’une première déclaration', () => {
    expect(texte(base(), [], '2026-12-02')).toMatch(/^Bonjour, voici les éléments à déclarer/);
  });
});

describe('B2 : avis de changement, paie cachée', () => {
  it('dit les cases et le sens, sans montant', () => {
    const c = declareLe25();
    const ch = changementsDepuisDeclaration(c, '2026-11', apresAbsence(c));
    const t = texteChangement('novembre 2026', '2026-11-25', ch, false, true);
    expect(t).toBe('Novembre 2026 a changé depuis la déclaration notée le 25/11. Indemnités d’entretien : en baisse ; Frais de repas : en baisse. Le parent corrige sa déclaration sur son compte Pajemploi.');
    expect(t).not.toMatch(/€|•/);
  });
  it('une case qui n’est pas un montant garde ses valeurs ; une hausse se dit', () => {
    const t = texteChangement('novembre 2026', '2026-11-25', [
      { label: 'Jours d’activité', avant: '20', apres: '19' },
      { label: 'Salaire net', avant: euros(80000), apres: euros(81000) },
    ], false, true);
    expect(t).toContain('Jours d’activité : 20 → 19 ; Salaire net : en hausse.');
  });
});

describe('B5 : « C’est déclaré » avant le 25', () => {
  it('avant le 25 : confirmation qui dit que le mois n’est pas fini', () => {
    const a = avertissementDeclareTot('2026-12', '2026-12-14');
    expect(a).toContain('Le mois n’est pas fini');
    expect(a).toContain('s’ouvre le 25/12');
    expect(a).not.toMatch(/un mois|deux mois/);
  });
  it('à partir du 25 et après le mois : aucune question', () => {
    expect(avertissementDeclareTot('2026-12', '2026-12-25')).toBeUndefined();
    expect(avertissementDeclareTot('2026-11', '2026-12-02')).toBeUndefined();
  });
});
