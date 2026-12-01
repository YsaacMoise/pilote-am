// T-154 (décision du DG du 01/12/2026) : après la fin d'un contrat. Documents de fin à recevoir, fermeture du lien des
// parents, contrat archivé (consultation seule). Rien ici n'est lu par le calcul de la paie.
import { addDays, addMonths, addMonthsToDate, monthOf, type ISODate } from './dates';
import type { Contract } from './model';

/**
 * Documents que le particulier employeur remet à la fin du contrat (CCN 3239, socle commun, art. 69 : certificat de
 * travail, attestation pour France Travail, reçu pour solde de tout compte).
 */
export const DOCS_FIN = [
  { k: 'certificat', l: 'Certificat de travail', dans: 'certificat de travail' },
  { k: 'attestation', l: 'Attestation France Travail', dans: 'attestation France Travail' },
  { k: 'solde', l: 'Reçu pour solde de tout compte', dans: 'reçu pour solde de tout compte' },
] as const;
export type DocFin = (typeof DOCS_FIN)[number]['k'];

/**
 * Art. 69 : remise à la date de fin ; par exception, 2 semaines au plus quand le préavis n'est pas fait à la demande de
 * l'AM. Avant ce second délai, l'app ne dit jamais qu'un document manque.
 */
export const DELAI_DOCS_JOURS = 14;

/** Art. 69 : le reçu pour solde de tout compte « peut être dénoncé dans les 6 mois qui suivent sa signature ». */
export function limiteDenonciation(signature: ISODate): ISODate {
  return addMonthsToDate(signature, 6);
}

/** Documents encore à recevoir, une fois le délai d'art. 69 passé (vide avant, ou sans date de fin). */
export function docsEnRetard(c: Pick<Contract, 'end' | 'docsFin'>, t: ISODate): DocFin[] {
  if (!c.end || t <= addDays(c.end, DELAI_DOCS_JOURS)) return [];
  return DOCS_FIN.filter((d) => !c.docsFin?.[d.k]).map((d) => d.k);
}

/**
 * Fermeture du lien des parents : 2 mois après la déclaration du dernier mois du contrat (Pajemploi permet de modifier une
 * déclaration pendant deux mois : guide Urssaf « Comment déclarer avec le service Pajemploi ? », mis à jour le 16/07/2026).
 * Déclaration : date notée par « C'est déclaré » ; sans elle, le 5 du mois suivant, dernier jour pour déclarer. Un report
 * demandé par l'AM (`lienJusqua`) repousse la date.
 */
export function fermetureLien(c: Pick<Contract, 'end' | 'declares' | 'lienJusqua'>): ISODate | undefined {
  if (!c.end) return undefined;
  const dernier = monthOf(c.end);
  const limite = `${addMonths(dernier, 1)}-05`;
  const calcule = addMonthsToDate(c.declares?.[dernier] ?? limite, 2);
  return c.lienJusqua && c.lienJusqua > calcule ? c.lienJusqua : calcule;
}

type Fin = Pick<Contract, 'end' | 'declares' | 'lienJusqua' | 'preavisLe'>;

/** Préavis minimal avant de fermer un lien (contrôle de la n° 98, R1 et R2). */
export const PREAVIS_JOURS = 7;

/**
 * Date de fermeture du lien, préavis compris : jamais moins de 7 jours après le début du préavis. Sans préavis commencé,
 * au plus tôt dans 7 jours (date donnée aux parents : la page ne se ferme jamais avant la fin du préavis).
 */
export function fermetureEffective(c: Fin, t: ISODate): ISODate | undefined {
  const f = fermetureLien(c);
  if (!f) return undefined;
  const plancher = addDays(c.preavisLe ?? t, PREAVIS_JOURS);
  return f > plancher ? f : plancher;
}

/** Le préavis commence : contrat terminé, lien ouvert, fermeture dans 7 jours ou moins, préavis pas encore commencé. */
export function debutPreavis(c: Fin & Pick<Contract, 'partage'>, t: ISODate): boolean {
  const f = fermetureLien(c);
  return !!c.partage && !!f && !!c.end && c.end < t && !c.preavisLe && t >= addDays(f, -PREAVIS_JOURS);
}

/** Lien à fermer : préavis commencé et sa fin atteinte. */
export function lienAFermer(c: Fin & Pick<Contract, 'partage'>, t: ISODate): boolean {
  if (!c.partage || !c.preavisLe) return false;
  const f = fermetureEffective(c, t);
  return !!f && t >= f;
}

/**
 * Contrat archivé (consultation seule) : la fermeture calculée est passée. L'écran Fin reste ouvert, pour corriger une date
 * de fin tapée par erreur (contrôle de la n° 98, R1).
 */
export function estArchive(c: Fin, t: ISODate): boolean {
  const f = fermetureLien(c);
  return !!f && t >= f;
}

/** Préavis affiché : date de fermeture du lien, quand le préavis a commencé et que la fermeture n'est pas atteinte. */
export function fermetureProche(c: Fin, t: ISODate): ISODate | undefined {
  if (!c.preavisLe) return undefined;
  const f = fermetureEffective(c, t);
  return f && t < f && t >= addDays(f, -PREAVIS_JOURS) ? f : undefined;
}

/** Report d'un mois, à partir de la fermeture actuelle ; le préavis repart de zéro (voir `preavisLe`). */
export function reporterFermeture(c: Fin, t: ISODate): ISODate | undefined {
  const f = fermetureEffective(c, t);
  return f ? addMonthsToDate(f, 1) : undefined;
}

/**
 * Sort de chaque lien des parents à l'envoi (cloud.ts, pushShares). `vivant` : le lien reste en ligne ; tout lien en ligne
 * qui n'est pas vivant est effacé, et un lien effacé ne se rouvre jamais (pierre tombale, règles Firestore). Le début du
 * préavis garde donc le lien vivant (deuxième contrôle de la n° 98).
 */
export type SortLien = { vivant: boolean; preavis: boolean; fermer: boolean; coupeAilleurs: boolean };
export function sortLien(c: Fin & Pick<Contract, 'partage'>, t: ISODate, coupes: Set<string>): SortLien | undefined {
  const k = c.partage;
  if (!k) return undefined;
  if (coupes.has(k.id)) return { vivant: false, preavis: false, fermer: false, coupeAilleurs: true };
  if (lienAFermer(c, t)) return { vivant: false, preavis: false, fermer: true, coupeAilleurs: false };
  return { vivant: true, preavis: debutPreavis(c, t), fermer: false, coupeAilleurs: false };
}
