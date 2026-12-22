// Taux réglementaires datés. Une revalorisation = une ligne ajoutée en bas.
// Montants en centimes entiers. Sources dans le README.
import { MOIS_NOMS, type ISODate } from './dates';
import { minConvNetRegion, MINIMUM_SANS_TITRE_MAYOTTE, netSurBrutRegion, smicMayotte, type Region } from './regions';
import { brutDepuisNet } from './brut';

export interface Rates {
  from: ISODate;
  /** SMIC horaire brut */
  smic: number;
  /** Minimum garanti */
  mg: number;
  /** Salaire horaire minimum conventionnel brut d'un assistant maternel (par enfant), sans la majoration du titre AM-GE/AM-AP */
  minConvBrut: number;
  /**
   * Salaire horaire minimum conventionnel net (repère officiel publié avec le brut). Absent quand aucun repère net
   * n'a été lu à la source pour la période (avant le 01/04/2025) : le contrôle se fait alors sur le brut seulement.
   */
  minConvNet?: number;
  /** Plancher d'indemnité d'entretien par journée d'accueil (art. 114.1 : « ne peut pas être inférieur à 2,65 € ») */
  entretienPlancherJour: number;
  /** Part du net dans le brut (cotisations salariales estimées), en pour-dix-mille */
  netSurBrut: number;
  /**
   * Valeur d'un repas fourni par les parents, avantage en nature imposable (barème Urssaf). Absente quand la valeur
   * de l'année n'a pas été lue à la source : le compteur fiscal le signale. T-025 C-6 : 5,50 € en 2026 lu sur urssaf.fr
   * (« Montant de l'avantage en 2026 : 1 repas 5,50 € ») ; la valeur 2025 (5,45 €) n'a été trouvée sur aucune source
   * admise le 18/11/2026 : retirée, 2025 et avant sont traités comme absents.
   */
  repasAvantage?: number;
  source: string;
}

/*
 * T-023 (BAREME-ABSENT). SMIC et MG : décrets et arrêtés de relèvement, art. 1 à 3, relus au JORF le 18/11/2026.
 * Minimum conventionnel : annexe 5 de la CCN IDCC 3239 et ses avenants n° 1 à 9 (tableau, art. 2 : « applicable à
 * compter du premier jour calendaire du mois suivant la date de parution de l'arrêté d'extension au Journal officiel »),
 * relus sur Légifrance le 18/11/2026. Détail et URL : projet/moteur/correctifs-t023.md, sections 1.4 et 1.5.
 * Avant le 01/01/2022 (entrée en vigueur de la CCN du 15 mars 2021) : période non gérée, aucune valeur.
 */
const ENTRETIEN = 265, NET_BRUT = 7810;
export const RATES: Rates[] = [
  { from: '2022-01-01', smic: 1057, mg: 376, minConvBrut: 297, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Décret n° 2021-1741 du 22/12/2021 (SMIC 10,57 €, MG 3,76 €) ; annexe 5 de la CCN, texte de base (2,97 €)' },
  { from: '2022-05-01', smic: 1085, mg: 386, minConvBrut: 297, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Arrêté du 19/04/2022 (SMIC 10,85 €, MG 3,86 €)' },
  { from: '2022-07-01', smic: 1085, mg: 386, minConvBrut: 306, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 1 du 18/02/2022 à l’annexe 5 (3,06 €), arrêté d’extension publié au JORF du 14/06/2022' },
  { from: '2022-08-01', smic: 1107, mg: 394, minConvBrut: 306, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Arrêté du 29/07/2022 (SMIC 11,07 €, MG 3,94 €)' },
  { from: '2022-09-01', smic: 1107, mg: 394, minConvBrut: 317, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 2 du 13/05/2022 (3,17 €), JORF du 23/08/2022' },
  { from: '2022-12-01', smic: 1107, mg: 394, minConvBrut: 320, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 3 du 15/09/2022 (3,20 €), JORF du 23/11/2022' },
  { from: '2023-01-01', smic: 1127, mg: 401, minConvBrut: 320, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Décret n° 2022-1608 du 22/12/2022 (SMIC 11,27 €, MG 4,01 €)' },
  { from: '2023-04-01', smic: 1127, mg: 401, minConvBrut: 326, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 4 du 08/12/2022 (3,26 €), JORF du 01/03/2023' },
  { from: '2023-05-01', smic: 1152, mg: 410, minConvBrut: 336, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Arrêté du 26/04/2023 (SMIC 11,52 €, MG 4,10 €) ; avenant n° 5 du 27/01/2023 (3,36 €), JORF du 18/04/2023' },
  { from: '2023-09-01', smic: 1152, mg: 410, minConvBrut: 343, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 6 du 17/05/2023 (3,43 €), JORF du 02/08/2023' },
  { from: '2024-01-01', smic: 1165, mg: 415, minConvBrut: 343, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Décret n° 2023-1216 du 20/12/2023 (SMIC 11,65 €, MG 4,15 €)' },
  { from: '2024-02-01', smic: 1165, mg: 415, minConvBrut: 345, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 7 du 16/10/2023 (3,45 €), JORF du 24/01/2024' },
  { from: '2024-05-01', smic: 1165, mg: 415, minConvBrut: 350, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 8 du 15/01/2024 (3,50 €), JORF du 26/04/2024' },
  { from: '2024-11-01', smic: 1188, mg: 422, minConvBrut: 350, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Décret n° 2024-951 du 23/10/2024 (SMIC 11,88 €, MG 4,22 €)' },
  {
    from: '2025-01-01', smic: 1188, mg: 422, minConvBrut: 350, minConvNet: 274, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'SMIC 11,88 € et MG 4,22 € (décret du 23/10/2024) ; minimum conventionnel 3,50 € brut (avenant n° 8, jusqu’au 31/03/2025) ; net 2,74 € (Urssaf, « Rémunérer un salarié à domicile ou un assistant maternel », mise à jour du 01/06/2026, historique « Du 1er janvier 2025 au 31 mars 2025 », métropole et Drom, lu le 18/11/2026, T-038)',
  },
  {
    from: '2025-04-01', smic: 1188, mg: 422, minConvBrut: 364, minConvNet: 286, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Avenant n° 9 du 25/11/2024 à l’annexe 5 (3,64 € brut), arrêté d’extension publié au JORF du 18/03/2025 ; net 2,86 € (Urssaf, « Rémunérer un salarié à domicile ou un assistant maternel », historique « Du 1er avril 2025 au 31 décembre 2025 », lu le 18/11/2026, T-030)',
  },
  {
    from: '2026-01-01', smic: 1202, mg: 425, minConvBrut: 364, minConvNet: 286, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT, repasAvantage: 550,
    source: 'SMIC 12,02 € et MG 4,25 € au 1er janvier 2026 ; minimum AM 3,64 € brut / 2,86 € net (Urssaf, « Rémunérer un salarié à domicile ou un assistant maternel », tableau « Du 1er janvier 2026 au 31 mai 2026 », lu le 18/11/2026, T-030 ; C-NET-02)',
  },
  {
    from: '2026-06-01', smic: 1231, mg: 435, minConvBrut: 420, minConvNet: 328, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT, repasAvantage: 550,
    source: 'Arrêté du 22 mai 2026 : SMIC 12,31 €, MG 4,35 € ; minimum conventionnel AM 4,20 € brut / 3,28 € net (Urssaf, « Rémunérer un salarié à domicile ou un assistant maternel », mise à jour du 01/06/2026, tableau « Au 1er juin 2026 », métropole et Drom, lu le 18/11/2026, T-038 ; même valeur dans la fiche DREETS du 12/06/2026)',
  },
  {
    // T-011 : SMIC et MG du décret ; minimum conventionnel reconduit de la ligne du 01/06/2026 (grille de l'annexe 5, pas le
    // décret). Plancher légal CASF D423-9 au 01/12/2026 : 0,281 × 12,51 € = 3,515 €, sous 4,20 € : la grille reste retenue.
    from: '2026-12-01', smic: 1251, mg: 439, minConvBrut: 420, minConvNet: 328, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT, repasAvantage: 550,
    source: 'Décret n° 2026-1082 du 25 novembre 2026 portant relèvement du salaire minimum de croissance (NOR TRSX2630843D), JORF n° 0276 du 26/11/2026, texte n° 8, art. 1, 1° (SMIC 12,51 € l’heure) et art. 2 (MG 4,39 €), « A compter du 1er décembre 2026 », lu sur Légifrance le 02/12/2026 (calculateur-arvela, rapports/veille-smic-2026-12.md, T-011) ; minimum conventionnel AM 4,20 € brut / 3,28 € net reconduit de la ligne du 01/06/2026 (avenant n° 10 à l’annexe 5) : liste des textes salaires de la CCN relue le 18/11/2026 (T-025), avenants n° 1 à 10 seuls pour l’annexe 5 ; aucun avenant étendu ne change la grille au 01/12/2026 : Légifrance, convention IDCC 3239 (KALICONT000044594539), textes « Salaires » au 03/12/2026, avenants n° 1 à 10 seuls pour l’annexe 5 (un avenant ne s’applique qu’au mois qui suit la parution de son arrêté d’extension), relecture indépendante T-011 du 07/12/2026',
  },
  {
    // T-011 (suite) : aucun changement hors Mayotte au 1er janvier 2027. Le décret n° 2026-1196 ne vise que Mayotte
    // (SMIC_MAYOTTE, regions.ts). SMIC 12,51 € et MG 4,39 € restent ceux du décret n° 2026-1082, sans date de fin.
    // Minimum conventionnel 4,20 € brut reconduit (aucun avenant étendu à l'annexe 5 au 22/12/2026) ; net 3,28 € reconduit
    // (repère Urssaf « Au 1er juin 2026 », aucun repère 2027 publié au 22/12/2026). Plancher légal CASF D423-9 :
    // 0,281 × 12,51 € = 3,515 €, sous 4,20 € : la grille reste retenue. Pas de repasAvantage : la valeur 2027 n'est pas publiée.
    from: '2027-01-01', smic: 1251, mg: 439, minConvBrut: 420, minConvNet: 328, entretienPlancherJour: ENTRETIEN, netSurBrut: NET_BRUT,
    source: 'Décret n° 2026-1196 du 17 décembre 2026 portant relèvement du salaire minimum de croissance à Mayotte (NOR TRSX2634010D), JORF n° 0295 du 18/12/2026, texte n° 9 : Mayotte seulement (art. 1 « A compter du 1er janvier 2027 [...] le montant du salaire minimum de croissance, applicable à Mayotte, est fixé à 10,03 euros l’heure »), aucun article sur la métropole, les autres DROM ni le minimum garanti ; SMIC 12,51 € et MG 4,39 € : décret n° 2026-1082 du 25/11/2026, art. 1, 1° et art. 2, toujours en vigueur ; minimum conventionnel AM 4,20 € brut reconduit (avenant n° 10 à l’annexe 5 ; aucun avenant étendu à l’annexe 5 au JORF du 01/11 au 22/12/2026) ; net 3,28 € reconduit (Urssaf, repère « Au 1er juin 2026 », aucun repère 2027 publié au 22/12/2026) ; avantage repas 2027 non publié, donc absent. Lecture dans les fichiers JORF de la DILA (echanges.dila.gouv.fr/OPENDATA/JORF, JORF_20261218-030832) le 22/12/2026 (calculateur-arvela, rapports/veille-2027-01.md, T-011)',
  },
];

/**
 * Réduction de cotisations salariales des heures complémentaires et majorées. T-109 (comparateur, correction 24) : textes relus
 * dans la base LEGI de la DILA (version en vigueur le 25/11/2026). CSS L241-17, I, 7° : ouvrent droit à la réduction « les
 * rémunérations versées aux assistants maternels [...] au titre des heures supplémentaires qu'ils accomplissent au delà d'une
 * durée hebdomadaire de quarante-cinq heures, ainsi que les salaires qui leur sont versés au titre des heures complémentaires
 * accomplies au sens de la convention collective » ; II : « produit d'un taux fixé par décret et des rémunérations », imputé
 * sur les cotisations salariales. CSS D241-21 : taux égal à la somme des taux des cotisations d'assurance vieillesse à la charge
 * du salarié, « dans la limite de 11,31 % » (6,90 + 0,40 + 3,15 + 0,86 = 11,31 %). Le net déclaré et le brut restent les
 * mêmes ; la réduction baisse les cotisations retenues et s'ajoute à la somme versée à l'AM (totalAVerser).
 */
export const REDUCTION_HS = 0.1131;

/**
 * Plafond annuel de l'exonération d'impôt de ces heures (CGI art. 81 quater), en rémunération nette imposable,
 * par année de revenus. 7 500 € depuis 2022 (brochure IR 2026, p. 105 ; inchangé par la loi de finances 2026).
 * Une hausse est discutée pour 2027 : ajouter une ligne quand la loi de finances 2027 sera publiée.
 */
const PLAFONDS_HS: { from: number; montant: number }[] = [{ from: 2022, montant: 750000 }];
export const PLAFOND_HS_EXONEREES = 750000;
export function plafondHS(annee: number): number {
  let p = PLAFONDS_HS[0].montant;
  for (const x of PLAFONDS_HS) if (x.from <= annee) p = x.montant;
  return p;
}

/** Premier jour couvert par des barèmes vérifiés à la source (T-023). Avant : « période non gérée ». */
export const PREMIERE_DATE_GEREE: ISODate = RATES[0].from;

export const MESSAGE_PERIODE_NON_GEREE =
  'Période non gérée : avant le 01/01/2022, les barèmes (SMIC, minimum garanti, minimum conventionnel) ne sont pas dans l’app.';

/** Barèmes en vigueur le jour `d`. `undefined` avant la première date vérifiée : jamais les barèmes d'une autre période. */
export function ratesAt(d: ISODate): Rates | undefined {
  let r: Rates | undefined;
  for (const x of RATES) if (x.from <= d) r = x;
  return r;
}

/** T-077 (R2) : barèmes du jour `d` avec le repère net du minimum de la région (Urssaf). */
export function ratesAtRegion(d: ISODate, region: Region): Rates | undefined {
  const r = ratesAt(d);
  if (!r || region === 'metropole') return r;
  return { ...r, minConvNet: minConvNetRegion(region, d, r.minConvNet) };
}

/** T-077 (R2) : texte sur la majoration du titre AM-GE, selon la région. */
export function minimumSansTitre(region: Region): string {
  return region === 'mayotte' ? MINIMUM_SANS_TITRE_MAYOTTE : MINIMUM_SANS_TITRE;
}

/** T-077 (R1) : part du net dans le brut de la région, en fraction (0,781 en métropole). */
export function partNetBrut(d: ISODate, region: Region = 'metropole'): number {
  return netSurBrutRegion(region, d, ratesAt(d)?.netSurBrut ?? NET_BRUT) / 10000;
}

/** Barèmes d'une date qui ne peut pas être antérieure à 2022 (aujourd'hui, simulation d'un futur accueil). */
export function ratesConnus(d: ISODate): Rates {
  const r = ratesAt(d);
  if (!r) throw new Error(MESSAGE_PERIODE_NON_GEREE);
  return r;
}

/**
 * T-025 C-3. Minimum horaire brut à la date `d` : le plus haut de la grille de l'annexe 5 et du minimum légal.
 * CASF D423-9 (en vigueur depuis le 01/05/2008, lu le 18/11/2026) : « la rémunération des assistants maternels ne peut
 * être inférieure à 0,281 fois le montant du salaire minimum de croissance par enfant et par heure d'accueil ».
 * Annexe 5, art. 2 : la grille reste applicable « dès lors qu'elles sont au moins aussi favorables que les dispositions
 * légales et réglementaires relatives au salaire minimum statutaire ».
 * T-103 (D3) : D423-9 dit « ne peut être inférieure à » 0,281 × SMIC. Un taux en centimes plus bas que la valeur exacte lui
 * est inférieur : le minimum en centimes est la valeur exacte arrondie au centime supérieur (`certain`). `legal` : valeur
 * exacte, en centimes non arrondis.
 */
export interface MinimumBrut { certain: number; legal: number; conv: number; source: 'grille' | 'legal' }
export function minimumBrut(d: ISODate, region: Region = 'metropole'): MinimumBrut | undefined {
  const r = ratesAt(d);
  if (!r) return undefined;
  // T-077 (R2) : CASF R544-2 XV, à Mayotte le minimum légal se calcule sur le « salaire minimum interprofessionnel en vigueur à Mayotte ».
  const smic = region === 'mayotte' ? smicMayotte(d) ?? r.smic : r.smic;
  const legal = (281 * smic) / 1000;
  const haut = Math.ceil(legal - 1e-9);
  const certain = Math.max(r.minConvBrut, haut);
  return { certain, legal, conv: r.minConvBrut, source: haut > r.minConvBrut ? 'legal' : 'grille' };
}

/** Libellé court du minimum brut, pour les écrans et les contrôles */
/**
 * T-033 (NET-01 à NET-03) : Urssaf, « Rémunérer un salarié à domicile ou un assistant maternel », tableau des minimums
 * des assistants maternels, renvoi * : « Le montant horaire minimum peut être majoré de 4 % (sauf à Mayotte) si
 * l'assistant maternel est titulaire du titre « Assistant maternel - garde d'enfants ». » L'app ne demande pas si l'AM a
 * ce titre : ses contrôles du minimum ne comptent pas cette majoration, et le disent. Aucun montant n'en dépend.
 */
// T-109 (comparateur, correction 22) : nom du titre dans l'avenant n° 10 à l'annexe 5 : « assistant maternel – assistant parental »
// (AM-AP) ; avant : « garde d'enfants » (AM-GE).
export const MINIMUM_SANS_TITRE = 'Ce minimum ne compte pas la majoration de 4 % prévue quand l’assistante maternelle a le titre « Assistant maternel – assistant parental » (ancien titre « garde d’enfants » ; convention, annexe 5). Si tu as ce titre, ton taux doit être d’au moins 4 % au-dessus de ce minimum.';

export function libelleMinimumBrut(m: MinimumBrut): string {
  const exact = (m.legal / 100).toFixed(3).replace('.', ',');
  if (m.source === 'legal') {
    return `${eurosCts(m.certain)} brut (minimum légal : 0,281 × SMIC = ${exact} €, arrondi au centime supérieur, au-dessus de la grille de la convention à ${eurosCts(m.conv)})`;
  }
  return `${eurosCts(m.certain)} brut`;
}
function eurosCts(c: number): string {
  return `${(c / 100).toFixed(2).replace('.', ',')} €`;
}

/**
 * Plancher d'entretien pour une journée de `min` minutes d'accueil : max(2,65 €, MG/10 par heure). `undefined` : période non gérée.
 * T-109 (comparateur, correction 3) : CCN 114.1, journée de 9 h : « sans pouvoir être inférieur à 90 % du minimum garanti »,
 * au prorata au-delà : un plancher ne s'arrondit pas en dessous : centime supérieur (MG 4,35 € : 9 h 15 → 4,03 €).
 */
export function entretienPlancher(d: ISODate, min: number): number | undefined {
  const r = ratesAt(d);
  if (!r) return undefined;
  return Math.max(r.entretienPlancherJour, Math.ceil((r.mg * min) / 600 - 1e-9));
}

/** Brut à partir du net : F1 (brut.ts) quand les taux sont vérifiés, sinon estimation interne */
export function netToBrut(net: number, d: ISODate, region: Region = 'metropole'): number {
  // T-115 (R3) : depuis 2024 (métropole, DROM, Alsace-Moselle), brut calculé comme le convertisseur officiel (brut.ts, F1).
  const f1 = brutDepuisNet(net, d, region);
  if (f1 !== undefined) return f1;
  // Estimation, pas un barème : même part net/brut pour toutes les périodes (choix signalé dans correctifs-t023.md).
  // T-077 (R1) : part propre à l'Alsace-Moselle et à Mayotte (regions.ts).
  return Math.round((net * 10000) / netSurBrutRegion(region, d, ratesAt(d)?.netSurBrut ?? NET_BRUT));
}


/**
 * Dernier jour couvert par des barèmes vérifiés. Le SMIC, le minimum garanti et les cotisations sont revalorisés
 * au moins chaque 1er janvier, le CMG chaque 1er avril : au-delà de cette date, l'app reprend les derniers barèmes
 * connus et doit le dire. À avancer à chaque revalorisation ajoutée. Seul ce fichier porte la date : simulation.ts et
 * conges.ts n'en ont pas de copie (vérifié par T-011 le 07/12/2026 ; simulation.ts la cite en commentaire pour le CMG).
 * 31/12/2026 (T-011) : décret n° 2026-1082 du 25/11/2026 paru au JORF du 26/11/2026, SMIC 12,51 € (Mayotte 9,71 €) et
 * MG 4,39 € au 1er décembre 2026 (lignes ci-dessus).
 * 22/12/2026 (T-011, suite) : décret n° 2026-1196 du 17/12/2026 (JORF du 18/12/2026) lu : SMIC de Mayotte 10,03 € au
 * 1er janvier 2027, rien d'autre ; ligne du 01/01/2027 ajoutée (SMIC 12,51 € et MG 4,39 € inchangés). La date ne bouge pas :
 * les cotisations 2027 (loi de financement de la sécurité sociale pour 2027 pas au JORF au 22/12/2026), les minimums nets
 * Urssaf 2027 et l'avantage repas 2027 ne sont pas publiés (calculateur-arvela, rapports/veille-2027-01.md).
 */
export const BAREMES_VERIFIES_JUSQU_AU: ISODate = '2026-12-31';

/** Vrai si un calcul à cette date repose sur des barèmes pas encore publiés */
export function baremesAttendus(d: ISODate): boolean {
  return d > BAREMES_VERIFIES_JUSQU_AU;
}

/**
 * T-103 (D4) : un mois dont les barèmes ne sont pas publiés n'est pas affiché comme un calcul : l'écran dit que les barèmes
 * sont attendus (le paquet du SMIC les ajoute à leur publication).
 */
export const messageBaremesAttendus = (moisLabel: string): string =>
  `Barèmes de ${moisLabel} attendus : le SMIC, le minimum garanti et les cotisations de ce mois ne sont pas encore publiés. L’app calcule ce mois dès leur publication.`;

/** Simulateur : les mois après la date des barèmes vérifiés reprennent les derniers barèmes publiés (prévision, dite telle quelle). */
export const MESSAGE_BAREMES_PUBLIES =
  `Les mois après le ${BAREMES_VERIFIES_JUSQU_AU.split('-').reverse().join('/')} reprennent les barèmes publiés à ce jour (SMIC, minimum garanti, cotisations, aide de la CAF) : leurs revalorisations ne sont pas encore publiées.`;

/*
 * T-041 (R-2, relecture V4) : les textes des écrans qui citent un montant ou une date de barème les lisent ici,
 * à la date du calcul, au lieu de les écrire en dur. Une revalorisation ajoutée dans RATES change donc aussi les textes.
 */

/** Premier jour depuis lequel la valeur `champ` en vigueur le jour `d` est inchangée (une ligne sans la valeur arrête). */
export function valeurDepuis(d: ISODate, champ: 'smic' | 'mg' | 'minConvBrut' | 'minConvNet'): ISODate | undefined {
  const r = ratesAt(d);
  if (!r || r[champ] === undefined) return undefined;
  let depuis = r.from;
  for (let k = RATES.indexOf(r) - 1; k >= 0 && RATES[k][champ] === r[champ]; k--) depuis = RATES[k].from;
  return depuis;
}

/** Premier jour depuis lequel le minimum conventionnel brut en vigueur le jour `d` a sa valeur actuelle. */
export function minConvDepuis(d: ISODate): ISODate | undefined {
  return valeurDepuis(d, 'minConvBrut');
}

/** Plancher horaire d'entretien (art. 114.1, 90 % du MG pour 9 h, soit MG ÷ 10), en centimes non arrondis. */
export function entretienHoraireMin(d: ISODate): number | undefined {
  const r = ratesAt(d);
  return r ? r.mg / 10 : undefined;
}

/**
 * Salaire horaire minimum brut majoré de 4 % pour l'assistant maternel titulaire du titre « Assistant maternel - garde
 * d'enfants ». T-041 suite, relu le 18/11/2026 : Urssaf, « Rémunérer un salarié à domicile ou un assistant maternel »,
 * « Mis à jour le 01 juin 2026 », tableau « Salaire horaire minimum pour l'emploi d'un assistant maternel », « Au 1er juin
 * 2026 » : « Salaire horaire brut majoré (4 %)* 4,37 € » (métropole et Drom, et Bas-Rhin, Haut-Rhin et Moselle ; Mayotte
 * « Non concerné ») ; renvoi * : « Le montant horaire minimum peut être majoré de 4 % (sauf à Mayotte) si l'assistant
 * maternel est titulaire du titre « Assistant maternel - garde d'enfants ». »
 * https://www.urssaf.fr/accueil/particulier/particulier-employeur/embaucher-un-salarie/remunerer-salarie-domicile.html
 * La valeur ne vaut que tant que la grille n'a pas changé depuis sa date : sinon `undefined`, et l'écran ne la cite pas.
 */
const MINIMUM_TITRE_AM_AP: { from: ISODate; brut: number }[] = [{ from: '2026-06-01', brut: 437 }]; // Urssaf, au 1er juin 2026
export function minimumTitreAmAp(d: ISODate): number | undefined {
  const depuis = minConvDepuis(d);
  return MINIMUM_TITRE_AM_AP.find((x) => x.from === depuis)?.brut;
}

/**
 * Valeur d'un repas (avantage en nature) au jour `d`, en centimes ; `undefined` si la valeur de la période n'a pas été
 * lue à la source (voir `repasAvantage`). L'année affichée à côté est celle de `d`.
 */
export function repasAvantageAu(d: ISODate): number | undefined {
  return ratesAt(d)?.repasAvantage;
}

/** Valeurs du repas lues à la source, par année (« 5,50 € en 2026 ») ; une année n'apparaît qu'avec une valeur unique. */
export function repasAvantageParAnnee(): { annee: string; montant: number }[] {
  const out = new Map<string, Set<number>>();
  for (const r of RATES) if (r.repasAvantage !== undefined) {
    const an = r.from.slice(0, 4);
    out.set(an, (out.get(an) ?? new Set()).add(r.repasAvantage));
  }
  return [...out].filter(([, v]) => v.size === 1).map(([annee, v]) => ({ annee, montant: [...v][0] }));
}

/** Date en toutes lettres, « 1er juin 2026 » */
export function dateLongue(d: ISODate): string {
  const j = Number(d.slice(8, 10));
  return `${j === 1 ? '1er' : j} ${MOIS_NOMS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
}

