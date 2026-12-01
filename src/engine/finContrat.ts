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

/** Contrat archivé : la fermeture est passée. Plus rien ne s'y modifie (Pajemploi ne permet plus de corriger). */
export function estArchive(c: Pick<Contract, 'end' | 'declares' | 'lienJusqua'>, t: ISODate): boolean {
  const f = fermetureLien(c);
  return !!f && t >= f;
}

/** Préavis : la fermeture tombe dans les 7 prochains jours (contrat terminé seulement). */
export function fermetureProche(c: Pick<Contract, 'end' | 'declares' | 'lienJusqua'>, t: ISODate): ISODate | undefined {
  const f = fermetureLien(c);
  if (!f || !c.end || c.end >= t) return undefined;
  return t < f && t >= addDays(f, -7) ? f : undefined;
}

/** Report d'un mois, à partir de la fermeture actuelle. */
export function reporterFermeture(c: Pick<Contract, 'end' | 'declares' | 'lienJusqua'>): ISODate | undefined {
  const f = fermetureLien(c);
  return f ? addMonthsToDate(f, 1) : undefined;
}
