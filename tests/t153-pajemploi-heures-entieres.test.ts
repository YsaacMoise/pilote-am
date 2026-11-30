// T-153 : Pajemploi n'accepte que des heures entières (constat du DG du 30/11/2026, « 3 h 30 » et « 3,5 » refusés).
// Règle du guide Pajemploi : décimale < 0,5 → entier inférieur ; ≥ 0,5 → entier supérieur. Le salaire reste sur les heures faites.
import { describe, expect, it } from 'vitest';
import { heuresPajemploi } from '../src/engine/month';
import { changementsDepuisDeclaration, valeurCase } from '../src/declares';
import { valeurACopier } from '../src/screens/Mois';

describe('T-153 : heures Pajemploi en nombre entier', () => {
  it('arrondi de Pajemploi', () => {
    expect(heuresPajemploi(0)).toBe(0);
    expect(heuresPajemploi(20)).toBe(0); // 0,33 h
    expect(heuresPajemploi(29)).toBe(0);
    expect(heuresPajemploi(30)).toBe(1); // 0,5 h : entier supérieur
    expect(heuresPajemploi(209)).toBe(3); // 3,48 h
    expect(heuresPajemploi(210)).toBe(4); // 3,5 h
    expect(heuresPajemploi(240)).toBe(4);
    expect(heuresPajemploi(650)).toBe(11); // 10 h 50
  });
  it('la valeur copiée est un entier, sans « h »', () => {
    expect(valeurACopier('4 h')).toBe('4');
    expect(valeurACopier('0 h')).toBe('0');
  });
  it('un mois noté « 3 h 30 » avant la T-153 et affiché « 4 h » ensuite n’a pas changé', () => {
    expect(valeurCase('3 h 30')).toBe(valeurCase('4 h'));
    expect(valeurCase('20 min')).toBe(valeurCase('0 h'));
    expect(valeurCase('3 h 20')).not.toBe(valeurCase('4 h'));
    const c = { declares: { '2026-11': '2026-11-30' }, declaresValeurs: { '2026-11': { 'Heures complémentaires': '3 h 30', 'Heures majorées': '0 h' } } };
    expect(changementsDepuisDeclaration(c as never, '2026-11', [
      { label: 'Heures complémentaires', value: '4 h' }, { label: 'Heures majorées', value: '0 h' },
    ])).toEqual([]);
    expect(changementsDepuisDeclaration(c as never, '2026-11', [{ label: 'Heures complémentaires', value: '5 h' }])).toHaveLength(1);
  });
});
