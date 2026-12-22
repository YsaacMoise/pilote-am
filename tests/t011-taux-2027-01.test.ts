// T-011 (suite) : paquet du 1er janvier 2027 (moteur A).
// Sources (calculateur-arvela, rapports/veille-2027-01.md, lecture du 22/12/2026 dans les fichiers JORF de la DILA) :
// - Décret n° 2026-1196 du 17 décembre 2026 portant relèvement du salaire minimum de croissance à Mayotte (NOR TRSX2634010D),
//   JORF n° 0295 du 18/12/2026, texte n° 9, art. 1 : « A compter du 1er janvier 2027, [...] le montant du salaire minimum
//   de croissance, applicable à Mayotte, est fixé à 10,03 euros l'heure. » Aucun article sur la métropole, les autres DROM
//   ni le minimum garanti.
// - Décret n° 2026-1082 du 25/11/2026, art. 1, 1° (SMIC 12,51 €) et art. 2 (MG 4,39 €) : toujours en vigueur.
// - Annexe 5 de la CCN IDCC 3239, avenant n° 10 : 4,20 € brut, aucun avenant étendu au 22/12/2026 ; net 3,28 € (Urssaf,
//   repère « Au 1er juin 2026 », aucun repère 2027 publié au 22/12/2026).
// - Avantage repas : « Montant de l'avantage en 2026 : 1 repas 5,50 € » (Urssaf) ; valeur 2027 non publiée au 22/12/2026.
// - Minimum légal : CASF D423-9, « ne peut être inférieure à 0,281 fois le montant du salaire minimum de croissance » ;
//   à Mayotte, SMIC de Mayotte (CASF R544-2 XV).
// - Entretien : CCN art. 114.1, 9 h « sans pouvoir être inférieur à 90 % du minimum garanti » (MG ÷ 10 par heure, centime
//   supérieur).
import { describe, expect, it } from 'vitest';
import {
  BAREMES_VERIFIES_JUSQU_AU, baremesAttendus, entretienPlancher, minConvDepuis, minimumBrut, ratesAt, repasAvantageAu,
  repasAvantageParAnnee, valeurDepuis,
} from '../src/engine/rates';
import { smicMayotte } from '../src/engine/regions';

describe('T-011 : barèmes au 1er janvier 2027 (décret n° 2026-1196)', () => {
  it('ratesAt : SMIC 12,51 €, MG 4,39 €, grille 4,20 € / 3,28 € le 31/12/2026 et le 01/01/2027', () => {
    // Décret 2026-1082, art. 1, 1° et art. 2 : 12,51 € et 4,39 € « A compter du 1er décembre 2026 », sans date de fin.
    expect(ratesAt('2026-12-31')).toMatchObject({ from: '2026-12-01', smic: 1251, mg: 439, minConvBrut: 420, minConvNet: 328 });
    // Décret 2026-1196 : Mayotte seulement ; la ligne du 01/01/2027 reprend les valeurs en vigueur.
    expect(ratesAt('2027-01-01')).toMatchObject({ from: '2027-01-01', smic: 1251, mg: 439, minConvBrut: 420, minConvNet: 328 });
    expect(ratesAt('2027-01-01')!.source).toMatch(/2026-1196/);
  });
  it('SMIC de Mayotte : 9,71 € le 31/12/2026, 10,03 € le 01/01/2027', () => {
    // Décret 2026-1082, art. 1, 2° : « A Mayotte, son montant est fixé à 9,71 euros l'heure ».
    expect(smicMayotte('2026-12-31')).toBe(971);
    // Décret 2026-1196, art. 1 : « [...] applicable à Mayotte, est fixé à 10,03 euros l'heure ».
    expect(smicMayotte('2027-01-01')).toBe(1003);
  });
  it('le SMIC date toujours du 01/12/2026 (aucun relèvement hors Mayotte au 01/01/2027)', () => {
    // Décret 2026-1196 : aucun article sur la métropole ; le SMIC hors Mayotte reste celui du décret 2026-1082.
    expect(valeurDepuis('2027-01-15', 'smic')).toBe('2026-12-01');
    // Avenant n° 10 à l'annexe 5 : grille inchangée depuis le 01/06/2026.
    expect(minConvDepuis('2027-01-15')).toBe('2026-06-01');
  });
  it('barèmes de janvier 2027 toujours attendus (cotisations 2027 non publiées au 22/12/2026)', () => {
    // Loi de financement de la sécurité sociale pour 2027 pas au JORF au 22/12/2026 (veille-2027-01.md, § 3).
    expect(BAREMES_VERIFIES_JUSQU_AU).toBe('2026-12-31');
    expect(baremesAttendus('2026-12-31')).toBe(false);
    expect(baremesAttendus('2027-01-01')).toBe(true);
  });
});

describe('T-011 : minimum de salaire au 1er janvier 2027', () => {
  it('métropole : minimum légal 0,281 × 12,51 € = 3,515 €, sous la grille ; minimum retenu 4,20 €', () => {
    // CASF D423-9 (0,281 × SMIC) ; décret 2026-1082 (12,51 €) ; avenant n° 10 (4,20 €).
    const m = minimumBrut('2027-01-01')!;
    expect(m.legal).toBeCloseTo((281 * 1251) / 1000, 9);
    expect(m.conv).toBe(420);
    expect(m.certain).toBe(420);
    expect(m.source).toBe('grille');
  });
  it('Mayotte : minimum légal 0,281 × 10,03 € = 2,818 €, sous la grille ; minimum retenu 4,20 €', () => {
    // CASF D423-9 et R544-2 XV (SMIC de Mayotte) ; décret 2026-1196, art. 1 (10,03 €) ; avenant n° 10 (4,20 €).
    const m = minimumBrut('2027-01-01', 'mayotte')!;
    expect(m.legal).toBeCloseTo((281 * 1003) / 1000, 9);
    expect(m.conv).toBe(420);
    expect(m.certain).toBe(420);
    expect(m.source).toBe('grille');
  });
});

describe('T-011 : avantage repas et entretien au 1er janvier 2027', () => {
  it('repas : 5,50 € en 2026, valeur 2027 inconnue de l’app', () => {
    // Urssaf : « Montant de l'avantage en 2026 : 1 repas 5,50 € ».
    expect(repasAvantageAu('2026-12-31')).toBe(550);
    // Valeur 2027 non publiée au 22/12/2026 (veille-2027-01.md, § 3) : absente, l'écran dit « pas encore connu de l'app ».
    expect(repasAvantageAu('2027-01-01')).toBeUndefined();
    expect(repasAvantageParAnnee()).toEqual([{ annee: '2026', montant: 550 }]);
  });
  it('entretien 9 h : 3,96 € le 01/01/2027 (MG 4,39 € inchangé : 4,39 × 9 ÷ 10 = 3,951, centime supérieur)', () => {
    // CCN art. 114.1 ; décret 2026-1082, art. 2 (MG 4,39 €) ; Urssaf « Au 1er décembre 2026 » : 3,96 € pour 9 h.
    expect(entretienPlancher('2027-01-01', 540)).toBe(396);
  });
});
