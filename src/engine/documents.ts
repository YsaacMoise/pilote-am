// T-155 (décision du DG du 01/12/2026) : coffre de documents du contrat. Ici, seulement ce qui ne dépend ni du réseau ni du
// chiffrement (types, identifiants, documents orphelins) ; le reste est dans cloud.ts et sync/coffre.ts.
import type { ISODate } from './dates';
import type { Contract } from './model';
import type { DocFin } from './finContrat';

export const TYPES_DOCUMENT = [
  { k: 'contrat', l: 'Contrat signé' },
  { k: 'avenant', l: 'Avenant' },
  { k: 'certificat', l: 'Certificat de travail' },
  { k: 'attestation', l: 'Attestation France Travail' },
  { k: 'solde', l: 'Reçu pour solde de tout compte' },
  { k: 'autre', l: 'Autre document' },
] as const;
export type TypeDocument = (typeof TYPES_DOCUMENT)[number]['k'];

/** Ce qui est gardé avec le contrat : jamais le nom du fichier ni son contenu (le fichier est chiffré, à part) */
export interface DocContrat {
  id: string;
  type: TypeDocument;
  ajoutLe: ISODate;
  mime: 'image/jpeg' | 'application/pdf';
  /** Taille du fichier en clair, en octets */
  taille: number;
  /** Empreinte de la clé du coffre qui l'a chiffré */
  k: string;
}

export const TAILLE_MAX = 10 * 1024 * 1024;

export function libelleDocument(t: TypeDocument): string {
  return TYPES_DOCUMENT.find((x) => x.k === t)!.l;
}

/** Les documents de fin cochent leur case (T-154) quand ils entrent au coffre. */
export function caseDeFin(t: TypeDocument): DocFin | undefined {
  return t === 'certificat' || t === 'attestation' || t === 'solde' ? t : undefined;
}

/** Identifiant : heure d'ajout (base 36) puis 16 caractères au hasard. L'heure sert au nettoyage des fichiers orphelins. */
export function nouvelId(now: number, alea: Uint8Array): string {
  const a = [...alea].map((b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('').slice(0, 16);
  return `${now.toString(36)}-${a}`;
}

export function heureDeId(id: string): number | null {
  const m = /^([0-9a-z]{6,10})-[0-9a-z]{16}$/.exec(id);
  return m ? parseInt(m[1], 36) : null;
}

export const ID_DOCUMENT = /^[0-9a-z]{6,10}-[0-9a-z]{16}$/;

/**
 * Fichiers en ligne qu'aucun contrat ne cite plus (document supprimé, contrat supprimé puis délai d'annulation passé) :
 * effacés s'ils ont plus d'un jour, pour ne jamais effacer un fichier qu'un autre appareil vient d'envoyer et dont le
 * contrat n'est pas encore arrivé ici.
 */
export const AGE_ORPHELIN_MS = 24 * 3600 * 1000;
export function orphelins(enLigne: string[], contrats: Pick<Contract, 'documents'>[], now: number): string[] {
  const cites = new Set(contrats.flatMap((c) => (c.documents ?? []).map((d) => d.id)));
  return enLigne.filter((id) => {
    if (cites.has(id)) return false;
    const h = heureDeId(id);
    return h !== null && now - h > AGE_ORPHELIN_MS;
  });
}
