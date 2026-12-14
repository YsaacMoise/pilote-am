// Récapitulatif mensuel par enfant, dans l'ordre de la déclaration Pajemploi.
import { addDays, eachDay, lastDay, monthLabel, type Month } from './dates';
import { cpForMonth } from './conges';
import { brutConnu, brutDuNetMois, dayInfo, inContract, monthBase, termsAt, type Ctx, type MonthBase } from './payroll';
import { REDUCTION_HS } from './rates';
import { regionDe } from './regions';

export const MESSAGE_REDUCTION_HS_MAYOTTE = 'Mayotte : l’app ne calcule pas la réduction de cotisations de tes heures complémentaires et majorées. Ses règles à Mayotte (ordonnance n° 96-1122 et ses textes) ne sont pas encore lues dans l’app. Pajemploi la calcule : regarde ton relevé.';
import { euros, hoursLabel } from './money';

export interface MonthResult extends MonthBase {
  cpJours: number;
  cpIndemnite: number;
  cpComplement: number;
  cpNote?: string;
  /** Salaire net à déclarer, congés compris */
  netTotal: number;
  /** Brut du mois : celui du bulletin, ou net × brut ÷ net du contrat (T-103, D1) ; estimation interne si `brutConnu` est faux */
  brutEstime: number;
  /** T-103 (D1) : le brut est exact (bulletin ou taux horaire brut du contrat) ; sinon l'écran le demande */
  brutConnu: boolean;
  /**
   * Heures complémentaires et majorées (CGI art. 81 quater, CSS art. L241-17 : pour une assistante maternelle, heures
   * au-delà du contrat jusqu'à 45 h et heures au-delà de 45 h, prévues au contrat ou en plus) : valeur nette déclarée.
   */
  hsNet: number;
  /** Brut estimé de ces heures */
  hsBrut: number;
  /**
   * Réduction de cotisations salariales de ces heures (CSS L241-17, I, 7° ; D241-21 : 11,31 % de leur brut). T-109 : elle
   * s'ajoute au net déclaré dans la somme versée à l'AM (totalAVerser, `reductionVersee`). Comptée dans le total seulement
   * sur le brut exact (`brutConnu`) ; sans le taux horaire brut du contrat, l'écran le demande (`reductionHSManquante`).
   */
  reductionHS: number;
  /** T-109 : heures complémentaires ou majorées ce mois, mais brut inconnu : la réduction attend le taux horaire brut */
  reductionHSManquante: boolean;
}

/** Mois calculé (T-103 : une seule lecture, aussi pour un CDD : F11, F12) */
export function computeMonth(ctx: Ctx, m: Month, enfants = 0): MonthResult {
  return computeMonthLecture(ctx, m, enfants);
}

/**
 * Mois tel qu'il se déclare à Pajemploi et s'affiche (cases, total, détail, relevé, lien des parents). Les impôts et la fin
 * de contrat lisent computeMonth.
 * T-147 (suite de la décision du DG du 30/11/2026 sur la T-146) : accueil occasionnel, mois en cours : le salaire se paie aussi
 * par jour. Les jours prévus encore à venir sont comptés comme faits : c'est le même mois calculé au dernier jour (celui de
 * « si les jours restants se passent comme prévu »), en estimation. Entretien et repas gardent la forme de la T-146 (jours
 * passés + part prévue). Si ce calcul refuse le mois, le mois reste tel quel.
 */
export function moisADeclarer(ctx: Ctx, m: Month, enfants = 0): MonthResult {
  const r = computeMonth(ctx, m, enfants);
  if (!ctx.c.accueilOccasionnel || !r.active || r.fromHistory || r.nonGere.length) return r;
  const fin = lastDay(m);
  if (ctx.today >= fin || ctx.today < `${m}-01`) return r;
  let n = 0;
  for (const d of eachDay(addDays(ctx.today, 1), fin)) {
    if (!inContract(ctx.c, d)) continue;
    const di = dayInfo(ctx, d);
    if (di.kind === 'prevu' && di.plannedMin > 0) n++;
  }
  if (!n) return r;
  const f = computeMonth({ ...ctx, today: fin, cache: new Map() }, m, enfants);
  if (f.nonGere.length || !f.active) return r;
  return {
    ...f,
    alerts: r.alerts,
    entretien: r.entretien, entretienPrevu: Math.max(0, f.entretien - r.entretien),
    repas: r.repas, repasPrevu: Math.max(0, f.repas - r.repas),
    presenceDays: r.presenceDays, joursPrevus: n,
    occasionnelEstime: true,
  };
}

function computeMonthLecture(ctx: Ctx, m: Month, enfants = 0): MonthResult {
  const b = monthBase(ctx, m);
  const cp = cpForMonth(ctx, m, enfants);
  const netTotal = b.net + cp.indemnite + cp.complement;
  const alerts = [...b.alerts];
  // T-103 : indemnité de congés non calculée (donnée à saisir) : le mois attend la donnée, comme un cas non géré.
  const nonGere = cp.aConfirmer && !b.nonGere.includes(cp.aConfirmer) ? [...b.nonGere, cp.aConfirmer] : b.nonGere;
  // T-077 : à Mayotte, la réduction de cotisations des heures complémentaires et majorées (CSS L241-17) n'est pas estimée :
  // en métropole, ses 11,31 % sont les cotisations vieillesse de l'AM, qui sont différentes à Mayotte (Urssaf : 5,54 %).
  const mayotte = regionDe(ctx.c) === 'mayotte';
  if (mayotte && b.complAmount + b.majAmount + b.majContratAmount > 0) alerts.push(MESSAGE_REDUCTION_HS_MAYOTTE);
  const hsNet = b.complAmount + b.majAmount + b.majContratAmount;
  // T-118 (D-24) : mois d'avenant, période par période (brutDuNetMois).
  const hsBrut = brutDuNetMois(ctx.c, b, hsNet, (x) => x.hsNet);
  const exact = !!b.brut || brutConnu(ctx.c, lastDay(m));
  return {
    ...b,
    alerts,
    nonGere,
    cpJours: cp.jours,
    cpIndemnite: cp.indemnite,
    cpComplement: cp.complement,
    cpNote: cp.note,
    netTotal,
    brutEstime: b.brut ?? brutDuNetMois(ctx.c, b, netTotal, (x) => x.net),
    brutConnu: !!b.brut || brutConnu(ctx.c, lastDay(m)),
    hsNet,
    hsBrut,
    reductionHS: mayotte ? 0 : Math.round(hsBrut * REDUCTION_HS),
    reductionHSManquante: !mayotte && !exact && hsNet > 0,
  };
}

/** Total à verser par la famille : salaire net, entretien, repas et kilomètres (écran Mois, message au parent, relevé) */
/**
 * T-103 (M7) : mois en cours. Le salaire mensualisé couvre tout le mois (CCN 109) ; l'entretien et les repas suivent les
 * jours de travail effectif (114.1, 114.2) et ne sont connus que jusqu'à aujourd'hui. Renvoie « JJ/MM » (aujourd'hui) pour
 * un mois en cours, sinon undefined. Remplace « Provisoire jusqu'à la fin du mois ».
 */
export function moisEnCoursAu(today: string, m: Month): string | undefined {
  return today.slice(0, 7) === m && today < lastDay(m) ? `${today.slice(8, 10)}/${today.slice(5, 7)}` : undefined;
}

/**
 * T-109 (comparateur, correction 1) : la réduction de cotisations des heures complémentaires et majorées (CSS L241-17, I, 7° ;
 * D241-21) est versée à l'AM en plus du net déclaré : elle entre dans le total.
 */
export function totalAVerser(r: MonthResult): number {
  return r.netTotal + reductionVersee(r) + entretienDeclare(r) + repasDeclare(r) + r.km;
}

/** T-146 : indemnités d'entretien et repas à déclarer : jours passés plus jours prévus du mois en cours (estimation). */
export function entretienDeclare(r: MonthResult): number { return r.entretien + (r.entretienPrevu ?? 0); }
export function repasDeclare(r: MonthResult): number { return r.repas + (r.repasPrevu ?? 0); }
const dontPrevus = (n: number) => `dont ${n} prévu${n > 1 ? 's' : ''}, estimation`;
/** T-147 : « 3 jours prévus » (accueil occasionnel, mois en cours) */
const prevusTexte = (r: MonthResult) => `${r.joursPrevus} jour${(r.joursPrevus ?? 0) > 1 ? 's' : ''} prévu${(r.joursPrevus ?? 0) > 1 ? 's' : ''}`;
const estimeOcc = (r: MonthResult) => (r.occasionnelEstime ? ', jours prévus compris (estimation)' : '');

/** T-109 : réduction comptée dans le total (brut exact seulement : jamais un montant estimé) */
export function reductionVersee(r: MonthResult): number {
  return r.brutConnu ? (r.reductionHS ?? 0) : 0;
}

export const MESSAGE_REDUCTION_HS_BRUT = 'Heures complémentaires ou majorées ce mois : leur réduction de cotisations (11,31 % de leur brut) s’ajoute à la somme à verser. Indique ton taux horaire brut dans le contrat pour qu’elle soit comptée dans le total.';

/**
 * T-145 : aide de la case « Heures normales ». Les heures faites en plus une semaine avec absence n'y dépassent pas la durée
 * du contrat : ce ne sont pas des heures complémentaires (CCN 96.4 ; T-103 H9, T-109). L'aide le dit, avec leur nombre.
 */
export function aideHeuresNormales(r: MonthResult, occasionnel = false): string {
  const base = occasionnel ? 'Les heures d’accueil payées ce mois' : 'Les heures du contrat payées ce mois';
  const plus = r.normalesPlusMin ?? 0;
  return `${base}, jusqu’à 45\u00a0h par semaine, arrondies à l’heure${plus > 0 ? `, dont ${hoursLabel(plus)} en plus du planning une semaine avec absence` : ''}`;
}

export interface DeclLine { label: string; value: string; hint?: string }

/**
 * T-153 : Pajemploi n'accepte que des heures entières (« 3,5 » ou « 3 h 30 » refusés, constat du DG du 30/11/2026).
 * Règle de Pajemploi (guide primo-déclarant) : décimale inférieure à 0,5, entier inférieur ; 0,5 ou plus, entier supérieur.
 * Seule la case est arrondie : le salaire net reste calculé sur les heures faites.
 */
export function heuresPajemploi(min: number): number {
  return Math.floor(min / 60 + 0.5);
}

function caseHeures(min: number): string {
  return `${heuresPajemploi(min)}\u00a0h`;
}

/** Heures faites, quand elles ne tombent pas juste : rappelées sous la case arrondie. */
function faites(min: number): string {
  // « 10 h 50 » ne se coupe pas en fin de ligne sur téléphone : hoursLabel écrit des espaces insécables (contrôle de la n° 97, D-19).
  return min % 60 ? `. Faites : ${hoursLabel(min)}, arrondies à l’heure` : '';
}

/**
 * Les cases de la déclaration Pajemploi, dans l'ordre de son écran (T-153). `pourParents` (lien des parents) : le salaire à confirmer ne nomme
 * pas sa raison (décision du DG du 21/11/2026 : aucun motif d'absence de l'AM sur le lien des parents).
 */
export function declarationLines(ctx: Ctx, r: MonthResult, pourParents = false): DeclLine[] {
  // T-031 : mois refusé (cas non géré) : aucune case à déclarer n'est proposée.
  if (r.nonGere.length) return [];
  const t = termsAt(ctx.c, `${r.month}-01`);
  // T-104 (cas 2) : accueil occasionnel, jours de congés déclarés le mois où ils sont versés (Urssaf : « cette case concerne
  // uniquement les gardes de 46 semaines ou moins, ou les gardes occasionnelles »).
  const complete = t.yearType === 'complete' && !t.accueilOccasionnel;
  const majCompl = t.majorationCompl ?? 0;
  return [
    // T-153 : ordre de l'écran Pajemploi de 2026 (guide Urssaf « Comment déclarer avec le service Pajemploi ? », mis à jour
    // le 16/07/2026) : travail (complémentaires, majorées, congés payés, jours d'activité, heures normales), puis rémunération.
    {
      label: 'Heures complémentaires',
      value: caseHeures(r.complMin),
      hint: (majCompl ? `Jusqu’à 45\u00a0h dans la semaine, au taux du contrat majoré de ${majCompl}\u00a0%` : 'Jusqu’à 45\u00a0h dans la semaine, au taux du contrat') + faites(r.complMin),
    },
    {
      label: 'Heures majorées',
      value: caseHeures(r.majContratMin + r.majMin),
      hint: `Au-delà de 45\u00a0h dans la semaine, prévues au contrat ou en plus, +${termsAt(ctx.c, `${r.month}-01`).majoration}\u00a0%` + faites(r.majContratMin + r.majMin),
    },
    {
      label: 'Jours de congés payés',
      value: complete ? '0' : `${r.cpJours}`,
      hint: complete ? 'Année complète : les congés sont compris dans le salaire' : undefined,
    },
    { label: 'Jours d’activité', value: `${r.joursActivite}`, ...(r.occasionnelEstime ? { hint: `Dont ${prevusTexte(r)}, estimation` } : {}) },
    { label: 'Heures normales', value: `${r.heuresNormales}\u00a0h`, hint: aideHeuresNormales(r, t.accueilOccasionnel) + estimeOcc(r) },
    { label: 'Salaire net', value: euros(r.netTotal), ...(r.occasionnelEstime ? { hint: `Dont ${prevusTexte(r)}, estimation` } : {}) },
    {
      label: 'Indemnités d’entretien', value: euros(entretienDeclare(r)),
      hint: (() => { const n = r.presenceDays + (r.joursPrevus ?? 0); return `${n} jour${n > 1 ? 's' : ''} d’accueil${r.joursPrevus ? `, ${dontPrevus(r.joursPrevus)}` : ''}`; })(),
    },
    { label: 'Frais de repas', value: euros(repasDeclare(r)), ...(r.repasPrevu ? { hint: `Dont ${r.joursPrevus} jour${(r.joursPrevus ?? 0) > 1 ? 's' : ''} prévu${(r.joursPrevus ?? 0) > 1 ? 's' : ''}, estimation` } : {}) },
    { label: 'Frais kilométriques', value: euros(r.km), ...(moisEnCoursAu(ctx.today, r.month) ? { hint: `Trajets notés au ${moisEnCoursAu(ctx.today, r.month)}` } : {}) },
  ];
}

/**
 * Texte envoyé au parent : clair, sans jargon, avec le détail du salaire.
 * T-166a (T-165 S2-produit B3) : `correction` : avis du mois changé depuis « C'est déclaré » (texteChangement, pour les
 * parents), placé en tête : le parent sait qu'il corrige une déclaration déjà faite, comme sur le lien des parents.
 */
export function declarationText(ctx: Ctx, r: MonthResult, amName: string, correction?: string): string {
  const c = ctx.c;
  if (r.nonGere.length) {
    return [
      `Bonjour, l’application Arvela ne calcule pas ${monthLabel(r.month)} pour ${c.child} : c’est un cas qu’elle ne gère pas.`,
      '',
      'Faisons ensemble la déclaration Pajemploi de ce mois, sans l’application.',
      '',
      `Merci ! ${amName}`.trim(),
    ].join('\n');
  }
  const lines = declarationLines(ctx, r, true);
  // T-166a (T-165 S2-paie P1, A1) : mois en cours : les cases dont l'aide dit « estimation » (jours prévus comptés, décision
  // du DG T-146) le disent aussi au parent, avec le total : « estimation à corriger » (rapports/PORTE_T-146.md l. 79 et 97).
  const estime = (l: DeclLine) => !!l.hint && /estimation/.test(l.hint);
  const auJour = moisEnCoursAu(ctx.today, r.month);
  const totalEstime = lines.some(estime);
  const out: string[] = [];
  if (correction) {
    out.push(`Correction : ${correction}`);
    out.push('');
  }
  out.push(`Bonjour, voici les éléments ${correction ? 'corrigés ' : ''}à déclarer sur Pajemploi pour ${c.child}, ${monthLabel(r.month)} :`);
  if (totalEstime) out.push(`Chiffres au ${auJour ?? `${ctx.today.slice(8, 10)}/${ctx.today.slice(5, 7)}`} : le mois n’est pas fini. Les jours prévus jusqu’à la fin du mois sont comptés. Les chiffres marqués « estimation à corriger » changent si un de ces jours change.`);
  out.push('');
  for (const l of lines) out.push(`• ${l.label} : ${l.value}${estime(l) ? ' (estimation à corriger)' : ''}`);
  out.push('');
  out.push('Détail du salaire net :');
  if (c.accueilOccasionnel) out.push(`• Salaire des heures d’accueil du mois : ${euros(r.base)}`);
  else out.push(`• Salaire mensualisé : ${euros(r.salaireMens)}`);
  if (r.retenue) out.push(`• Retenue pour absence : −${euros(r.retenue)}`);
  if (r.normalesPlusAmount) out.push(`• Heures faites en plus la semaine d’une absence, au taux du contrat : ${euros(r.normalesPlusAmount)}`);
  if (r.complAmount) out.push(`• Heures complémentaires : ${euros(r.complAmount)}`);
  if (r.majAmount) out.push(`• Heures majorées en plus du contrat : ${euros(r.majAmount)}`);
  if (r.regulAvenant) out.push(`• Régularisation à l’avenant : ${euros(r.regulAvenant)}`);
  if (r.ferieAmount) out.push(`• Majoration jours fériés travaillés : ${euros(r.ferieAmount)}`);
  if (r.cpIndemnite) out.push(`• Indemnité de congés payés : ${euros(r.cpIndemnite)}`);
  if (r.cpComplement) out.push(`• Complément de congés payés : ${euros(r.cpComplement)}`);
  if (reductionVersee(r)) out.push(`• Réduction de cotisations des heures complémentaires et majorées, versée en plus du salaire net : ${euros(reductionVersee(r))}`);
  out.push('');
  out.push(`Total à me verser : ${euros(totalAVerser(r))}${totalEstime ? ' (estimation à corriger)' : ''}`);
  out.push('');
  out.push('Calcul fait avec l’application Arvela, outil d’aide indépendant de l’Urssaf : la déclaration Pajemploi fait foi.');
  out.push('');
  out.push(`Merci ! ${amName}`.trim());
  return out.join('\n');
}

