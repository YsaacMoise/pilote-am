// Compteur fiscal (CGI art. 80 sexies) : abattement spécifique et revenu imposable estimé.
import { addDays, eachDay, lastDay, minutes, monthLabel, monthOf, monthsBetween, type Month } from './dates';
import { computeMonth } from './month';
import { dayInfo, termsAt, type Ctx, type DayInfo } from './payroll';
import { BAREMES_VERIFIES_JUSQU_AU, baremesAttendus, MESSAGE_PERIODE_NON_GEREE, plafondHS, ratesAt } from './rates';
import { partNonDeductibleRegion, regionDe, smicMayotte } from './regions';

export interface FiscalChild {
  cid: string;
  /** Sommes reçues : salaire net imposable estimé + entretien + repas + kilomètres */
  recu: number;
  /** Salaire net imposable estimé, hors heures complémentaires et majorées exonérées */
  netImposable: number;
  /**
   * Heures complémentaires et majorées : rémunération nette imposable qu'elles auraient (net déclaré, réduction de
   * cotisations, CSG non déductible et CRDS), avant le plafond annuel de l'exonération (CGI art. 81 quater).
   */
  hsValeur: number;
  /** Part exonérée (case 1GH de la déclaration de revenus) */
  hsExonere: number;
  /** Part au-delà du plafond annuel, réintégrée dans le net imposable */
  hsImposable: number;
  entretienRepas: number;
  /** Indemnités kilométriques (BOI-RSA-CHAMP-10-20-10 § 460 : indemnités de déplacement comprises) */
  km: number;
  /** Repas fournis par les parents, évalués au barème de l'avantage en nature */
  repasParents: number;
  jours: number;
  /** Jours de moins de 8 h (abattement au prorata) */
  joursCourts: number;
  abattementBrut: number;
  abattement: number;
  imposable: number;
  /** SMIC horaire retenu (le dernier de l'année) */
  smic: number;
  /** SMIC horaires successifs de l'année, dans l'ordre */
  smics: number[];
  facteur: number;
  partiel: boolean;
  /** T-103 (D1) : un mois calculé n'a pas de brut connu (taux horaire brut du contrat à saisir) : revenu imposable demandé */
  brutInconnu: boolean;
  /**
   * T-161 : sommes reçues non comptées (repas sans valeur officielle, fin de CDD, mois refusé), dit tel quel. Ne touche
   * pas l'abattement : celui-ci n'est incomplet que si `abattementNonGere` est rempli.
   */
  nonGere?: string;
  /**
   * T-161 : jours dont l'abattement n'est pas calculé (SMIC du jour pas dans l'app, garde qui passe minuit, mois refusé).
   * Rempli : `abattementBrut` ne compte pas ces jours ; l'écran affiche l'abattement des autres jours et ce message.
   */
  abattementNonGere?: string;
  /**
   * T-161 (direction) : des jours ont leurs sommes comptées mais pas leur abattement (jours après la date des barèmes
   * vérifiés, garde qui passe minuit) : le reste après abattement serait trop haut, l'écran le dit « non calculé ». Un mois
   * refusé (T-031) retire sommes et jours ensemble : il ne lève pas cet indicateur.
   */
  abattementPartielSurSommes: boolean;
  /** T-161 : messages un à un (abattement d'abord, puis sommes reçues), pour un affichage sans doublon (messagesFiscal) */
  messages: string[];
  /** Mois repris d'un bulletin : heures exonérées et kilomètres inconnus, comptés comme imposables ou absents */
  moisHistorique: number;
}

/** CSG non déductible (2,4 %) + CRDS (0,5 %) sur 98,25 % du brut : à réintégrer dans le net imposable */
export const PART_NON_DEDUCTIBLE = 0.029 * 0.9825;

/** Jour de garde effective pour l'abattement : enfant présent ou prévu présent, durée > 0 (BOFiP § 480, « garde effective ») */
const estGarde = (di: DayInfo): boolean => di.presentMin > 0 && (di.kind === 'present' || di.kind === 'prevu');

/** Plages de garde du jour, en minutes depuis minuit : présences pointées (départ saisi), sinon planning du jour prévu. */
function plagesGarde(di: DayInfo): [number, number][] {
  if (di.kind === 'present') return (di.rec?.pres ?? []).filter((p) => p.a && p.d).map((p) => [minutes(p.a!), minutes(p.d!)] as [number, number]).filter(([a, b]) => b > a);
  if (di.kind === 'prevu') return di.planned.map((p) => [minutes(p.start), minutes(p.end)] as [number, number]).filter(([a, b]) => b > a);
  return [];
}
// Les heures se saisissent de 00:00 à 23:59 : une garde qui finit à 23:59 (ou 24:00) touche minuit.
const finitAMinuit = (di: DayInfo): boolean => estGarde(di) && plagesGarde(di).some(([, b]) => b >= 23 * 60 + 59);
const commenceAMinuit = (di: DayInfo): boolean => estGarde(di) && plagesGarde(di).some(([a]) => a === 0);

/**
 * T-161 : garde qui passe minuit (garde de nuit, ou de 24 heures consécutives). CGI art. 80 sexies, al. 1 et 3 (version en
 * vigueur depuis le 12/06/2011, https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000024189561, lu le 07/12/2026) :
 * l'abattement vaut 3 SMIC horaires « par jour » et par enfant, et un SMIC horaire de plus « lorsque la durée de garde de
 * l'enfant est de vingt-quatre heures consécutives ». BOFiP BOI-RSA-CHAMP-10-20-10-20170224, § 480 à 500
 * (https://bofip.impots.gouv.fr/bofip/6377-PGP.html, lu le 07/12/2026) : § 480, forfait « par jour de garde effective »,
 * réduit sous 8 heures ; § 490, un SMIC horaire de plus pour 24 heures consécutives ; § 500, exemple « 200 jours, dont
 * 10 jours de garde de 24 heures » (190 × 4 SMIC + 10 × 5 SMIC). Aucun des deux textes ne dit comment compter une garde
 * à cheval sur deux jours civils (un jour de garde ou deux, prorata de chaque côté de minuit). L'app note les heures
 * jour par jour : elle ne tranche pas. L'abattement de ces jours n'est pas calculé, et l'écran le dit.
 */
function passeMinuit(ctx: Ctx, d: string): boolean {
  const di = dayInfo(ctx, d);
  if (!estGarde(di)) return false;
  if (di.presentMin >= 24 * 60 - 1) return true;
  if (finitAMinuit(di) && commenceAMinuit(dayInfo(ctx, addDays(d, 1)))) return true;
  return commenceAMinuit(di) && finitAMinuit(dayInfo(ctx, addDays(d, -1)));
}

const dateCourte = (d: string): string => d.split('-').reverse().join('/');

/** T-161 (T-023 : jamais le SMIC d'une autre période) : jours après la date des barèmes vérifiés */
export const MESSAGE_ABATTEMENT_SMIC_ATTENDU =
  `Le SMIC en vigueur après le ${dateCourte(BAREMES_VERIFIES_JUSQU_AU)} n’est pas encore dans l’app : l’abattement des jours d’accueil qui suivent n’est pas calculé. L’app le calcule dès que ce SMIC y est ajouté.`;

export const messageGardeMinuit = (jours: string[]): string =>
  `Garde qui passe minuit (nuit ou 24 h de suite) : ${jours.map(dateCourte).join(', ')}. Les impôts comptent l’abattement par jour de garde, avec un SMIC horaire de plus pour 24 h de suite (article 80 sexies du code général des impôts), sans dire comment compter une garde à cheval sur deux jours. L’abattement de ces jours n’est pas calculé : demande au centre des impôts.`;

export function fiscalYear(ctx: Ctx, year: number, enfants = 0, upTo?: Month): FiscalChild {
  const c = ctx.c;
  // SMIC horaire en vigueur le jour de la garde (BOI-RSA-CHAMP-10-20-10 § 490)
  const smics: number[] = [];
  const nonGere = new Set<string>();
  const abattementNonGere = new Set<string>();
  const joursMinuit: string[] = [];
  let smicAttendu = false;
  // T-023 : jamais le SMIC d'une autre période. Avant les barèmes vérifiés, ou après leur date de vérification
  // (BAREMES_VERIFIES_JUSQU_AU), pas d'abattement calculé pour ce jour.
  const region = regionDe(c);
  const PND = partNonDeductibleRegion(region, PART_NON_DEDUCTIBLE);
  let abatNational = 0;
  const smicAt = (d: string): number => {
    // T-161 : après la date des barèmes vérifiés, ratesAt rend le dernier SMIC connu : il n'est pas celui du jour.
    if (baremesAttendus(d)) { abattementNonGere.add(MESSAGE_ABATTEMENT_SMIC_ATTENDU); smicAttendu = true; abatNationalJour = 0; return 0; }
    const national = ratesAt(d)?.smic;
    if (national !== undefined) abatNationalJour = national;
    // T-103 (R6) : BOI-RSA-CHAMP-10-20-10 § 480 et suivants, SMIC « en vigueur pendant la période de garde » : à Mayotte, celui
    // de Mayotte (C. trav. L3423-1 et suivants).
    const v = region === 'mayotte' && national !== undefined ? smicMayotte(d) ?? national : national;
    if (v === undefined) { abattementNonGere.add(`${MESSAGE_PERIODE_NON_GEREE} L’abattement de ces jours n’est pas calculé.`); return 0; }
    if (smics[smics.length - 1] !== v) smics.push(v);
    return v;
  };
  const repasAt = (d: string): number => {
    const v = ratesAt(d)?.repasAvantage;
    if (v === undefined) { nonGere.add('Repas fournis par les parents : la valeur officielle du repas pour cette année n’est pas dans l’app. Ils ne sont pas comptés ; ajoute-les toi-même.'); return 0; }
    return v;
  };
  let abatNationalJour = 0;
  const facteur = c.majoreFiscal ? 4 : 3;
  let net = 0, hs = 0, er = 0, km = 0, rp = 0, jours = 0, courts = 0, abat = 0;
  let partiel = false;
  let brutInconnu = false;
  let moisHistorique = 0;
  const last = upTo && upTo < `${year}-12` ? upTo : (`${year}-12` as Month);
  // T-076 (vérification CDD, M4) : les sommes de la fin d'un CDD (régularisation et complément de salaire, indemnité de fin
  // de contrat, indemnité de congés non pris) ne sont pas dans les mois : le dire, comme les autres parts non comptées.
  if (c.cdd && c.end && c.end.slice(0, 4) === String(year) && monthOf(c.end) <= last) {
    nonGere.add(`Fin du CDD en ${monthLabel(monthOf(c.end))} : la régularisation et le complément de salaire, l’indemnité de fin de contrat et l’indemnité de congés non pris ne sont pas comptés ici. Ajoute-les à partir de ton dernier bulletin.`);
  }
  for (const m of monthsBetween(`${year}-01`, last)) {
    const r = computeMonth(ctx, m, enfants);
    if (!r.active) continue;
    // T-103 (D1) : le net imposable compte la CSG non déductible et la CRDS, sur le brut : un brut inconnu est demandé.
    if (!r.missing && !r.nonGere.length && !r.brutConnu) brutInconnu = true;
    if (r.missing) { partiel = true; continue; }
    // T-031 : mois refusé (cas non géré) : ni ses sommes ni ses jours ne sont comptés, et c'est dit.
    if (r.nonGere.length) {
      // T-161 (relecture) : message rangé dans abattementNonGere seul (il dit aussi que les sommes manquent) : affiché une fois.
      abattementNonGere.add(`${monthLabel(m).replace(/^./, (x) => x.toUpperCase())} n’est pas calculé (cas non géré) : ses sommes et ses jours d’accueil ne sont pas comptés. Ajoute-les à partir du bulletin de salaire.`);
      continue;
    }
    // C-019 : les heures complémentaires et majorées sont exonérées d'impôt (CGI art. 81 quater) ; elles sortent du net
    // imposable et des sommes reçues du régime spécial, dans la limite du plafond annuel (fiscalYears).
    const hsPart = r.hsNet + Math.round(r.hsBrut * PND);
    net += r.netTotal + Math.round(r.brutEstime * PND) - hsPart;
    hs += hsPart + r.reductionHS;
    er += r.entretien + r.repas;
    km += r.km;
    if (r.fromHistory) {
      moisHistorique++;
      // Sans détail des jours : jours d'activité du bulletin, journées supposées de 8 h ou plus.
      jours += r.joursActivite;
      abat += r.joursActivite * facteur * smicAt(lastDay(m));
      abatNational += r.joursActivite * facteur * abatNationalJour;
      if (termsAt(c, `${m}-01`).repasParents) rp += r.joursActivite * repasAt(lastDay(m));
      continue;
    }
    for (const d of eachDay(`${m}-01`, lastDay(m))) {
      const di = dayInfo(ctx, d);
      if (!estGarde(di)) continue;
      jours++;
      if (termsAt(c, d).repasParents) rp += repasAt(d);
      const ratio = Math.min(1, di.presentMin / 480);
      if (ratio < 1) courts++;
      // T-161 : garde qui passe minuit : jour compté dans l'accueil, abattement non calculé (voir passeMinuit).
      if (passeMinuit(ctx, d)) { joursMinuit.push(d); continue; }
      abat += facteur * smicAt(d) * ratio;
      abatNational += facteur * abatNationalJour * ratio;
    }
  }
  if (joursMinuit.length) abattementNonGere.add(messageGardeMinuit(joursMinuit));
  const recu = net + er + km + rp;
  const abattementBrut = Math.round(abat);
  const abattement = Math.min(abattementBrut, recu);
  return {
    cid: c.id, recu, netImposable: net, hsValeur: hs, hsExonere: hs, hsImposable: 0, entretienRepas: er, km, repasParents: rp, jours, joursCourts: courts, abattementBrut, abattement,
    // T-161 (relecture, T-023) : pas de repli sur le SMIC d'une autre période quand ceux de l'année sont attendus (0 : pas de montant).
    imposable: recu - abattement, smic: smics[smics.length - 1] ?? (baremesAttendus(`${year}-01-01`) ? 0 : ratesAt(`${year}-01-01`)?.smic ?? 0), smics, facteur, partiel, brutInconnu, moisHistorique,
    nonGere: nonGere.size ? [...nonGere].join(' ') : undefined,
    abattementNonGere: abattementNonGere.size ? [...abattementNonGere].join(' ') : undefined,
    abattementPartielSurSommes: smicAttendu || joursMinuit.length > 0,
    messages: [...abattementNonGere, ...nonGere],
  };
}

/** T-161 : messages de l'écran Impôts pour tous les enfants, chacun une seule fois, dans l'ordre */
export function messagesFiscal(rows: Pick<FiscalChild, 'messages'>[]): string[] {
  return [...new Set(rows.flatMap((r) => r.messages))];
}

/**
 * Applique le plafond annuel de l'exonération des heures complémentaires et majorées (7 500 € de rémunération nette
 * imposable par salariée, tous employeurs réunis : CGI art. 81 quater ; brochure impots.gouv 2026). La part au-delà
 * revient dans le net imposable de chaque enfant, au prorata de ses heures.
 */
export function plafonnerHS(rows: FiscalChild[], plafond: number): FiscalChild[] {
  const total = rows.reduce((a, r) => a + r.hsValeur, 0);
  const exces = Math.max(0, total - plafond);
  if (!exces) return rows;
  let reste = exces;
  // Le reste d'arrondi va au dernier enfant qui a des heures exonérées (jamais une part négative).
  const dernier = rows.map((r) => r.hsValeur > 0).lastIndexOf(true);
  return rows.map((r, i) => {
    const part = i === dernier ? reste : r.hsValeur > 0 ? Math.round((exces * r.hsValeur) / total) : 0;
    reste -= part;
    const recu = r.recu + part;
    const abattement = Math.min(r.abattementBrut, recu);
    return { ...r, hsImposable: part, hsExonere: r.hsValeur - part, netImposable: r.netImposable + part, recu, abattement, imposable: recu - abattement };
  });
}

/**
 * L'abattement est limité au total des sommes perçues de l'ensemble des enfants, pas enfant par enfant (brochure
 * impots.gouv « Assistants maternels », mars 2026, p. 89 ; BOI-RSA-CHAMP-10-20-10 § 490). Chaque enfant garde son
 * abattement entier tant que le total ne dépasse pas ; sinon chacun est réduit au prorata. Le reste d'un enfant
 * peut alors être négatif : seul le total compte.
 */
export function plafonnerAbattement(rows: FiscalChild[]): FiscalChild[] {
  const recu = rows.reduce((a, r) => a + r.recu, 0);
  const abat = rows.reduce((a, r) => a + r.abattementBrut, 0);
  const cible = Math.min(abat, recu);
  let reste = cible;
  return rows.map((r, i) => {
    const a = i === rows.length - 1 ? reste : abat > recu ? Math.round((r.abattementBrut * recu) / abat) : r.abattementBrut;
    reste -= a;
    return { ...r, abattement: a, imposable: r.recu - a };
  });
}

/** Tous les contrats de l'année : plafond des heures exonérées, puis plafond de l'abattement, tous enfants réunis */
export function fiscalYears(ctxs: Ctx[], year: number, enfants = 0, upTo?: Month): FiscalChild[] {
  return plafonnerAbattement(plafonnerHS(ctxs.map((ctx) => fiscalYear(ctx, year, enfants, upTo)), plafondHS(year)));
}
