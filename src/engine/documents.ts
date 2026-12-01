// T-155 (décision du DG du 01/12/2026) : coffre de documents du contrat. Ici, seulement ce qui ne dépend ni du réseau ni du
// chiffrement (types, identifiants, documents orphelins) ; le reste est dans cloud.ts et sync/coffre.ts.
import type { ISODate } from './dates';
import type { DocFin } from './finContrat';

// T-157 (décision du DG du 01/12/2026) : rangement par catégories ; bulletins de salaire Pajemploi rangés par mois.
export const CATEGORIES_DOCUMENT = [
  { k: 'contrat', l: 'Contrat' },
  { k: 'paie', l: 'Paie' },
  { k: 'fin', l: 'Fin de contrat' },
  { k: 'autre', l: 'Autres' },
] as const;
export type CategorieDocument = (typeof CATEGORIES_DOCUMENT)[number]['k'];

export const TYPES_DOCUMENT = [
  { k: 'contrat', l: 'Contrat signé', cat: 'contrat' },
  { k: 'avenant', l: 'Avenant', cat: 'contrat' },
  { k: 'bulletin', l: 'Bulletin de salaire', cat: 'paie' },
  { k: 'certificat', l: 'Certificat de travail', cat: 'fin' },
  { k: 'attestation', l: 'Attestation France Travail', cat: 'fin' },
  { k: 'solde', l: 'Reçu pour solde de tout compte', cat: 'fin' },
  { k: 'autre', l: 'Autre document', cat: 'autre' },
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
  /** Bulletin de salaire : mois payé (AAAA-MM) */
  mois?: string;
}

export const TAILLE_MAX = 10 * 1024 * 1024;

function typeDe(t: string) {
  return TYPES_DOCUMENT.find((x) => x.k === t) ?? TYPES_DOCUMENT[TYPES_DOCUMENT.length - 1];
}

export function libelleDocument(t: TypeDocument): string {
  return typeDe(t).l;
}

export function categorieDe(t: TypeDocument): CategorieDocument {
  return typeDe(t).cat;
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export const MOIS_VALIDE = /^(19|20)\d\d-(0[1-9]|1[0-2])$/;

export function libelleMois(m: string): string {
  return MOIS_VALIDE.test(m) ? `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : m;
}

/** Nom affiché : « Bulletin de salaire novembre 2026 » pour un bulletin, le type sinon. */
export function titreDocument(d: Pick<DocContrat, 'type' | 'mois'>): string {
  return d.type === 'bulletin' && d.mois && MOIS_VALIDE.test(d.mois) ? `${libelleDocument(d.type)} ${libelleMois(d.mois)}` : libelleDocument(d.type);
}

/** Le bulletin qu'on range d'habitude : celui du mois précédent (déclaré au début du mois suivant). */
export function moisParDefaut(jour: ISODate): string {
  const a = Number(jour.slice(0, 4));
  const m = Number(jour.slice(5, 7));
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Documents rangés par catégorie, dans l'ordre Contrat, Paie, Fin de contrat, Autres ; catégories vides omises.
 * Bulletins du mois le plus récent au plus ancien ; les autres, du plus récent ajout au plus ancien.
 */
export function rangerDocuments(docs: readonly DocContrat[]): Array<{ cat: CategorieDocument; l: string; docs: DocContrat[] }> {
  const cle = (d: DocContrat) => (d.type === 'bulletin' && d.mois ? d.mois : d.ajoutLe.slice(0, 7)) + d.ajoutLe + d.id;
  return CATEGORIES_DOCUMENT.map((c) => ({
    cat: c.k,
    l: c.l,
    docs: docs.filter((d) => categorieDe(d.type) === c.k).sort((a, b) => (cle(a) < cle(b) ? 1 : cle(a) > cle(b) ? -1 : 0)),
  })).filter((g) => g.docs.length > 0);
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

/** Délai du nettoyage (une fois par jour au plus) */
export const AGE_ORPHELIN_MS = 24 * 3600 * 1000;
/** Fichier dont le contrat n'existe plus (contrat supprimé) : effacé après 30 jours seulement */
export const AGE_CONTRAT_DISPARU_MS = 30 * 24 * 3600 * 1000;

/**
 * Contenu chiffré d'un fichier du coffre : sa fiche (contrat, type, date, format) puis le fichier lui-même. 4 octets pour la
 * longueur de la fiche (JSON), la fiche, puis le fichier. Contrôle de la n° 99, R3 : un fichier se rattache seul.
 */
export type FicheDocument = DocContrat & { cid: string };
export function emballer(fiche: FicheDocument, data: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const f = new TextEncoder().encode(JSON.stringify(fiche));
  const out = new Uint8Array(4 + f.length + data.length);
  new DataView(out.buffer).setUint32(0, f.length);
  out.set(f, 4);
  out.set(data, 4 + f.length);
  return out;
}
export function deballer(b: Uint8Array<ArrayBuffer>): { meta: FicheDocument; data: Uint8Array<ArrayBuffer> } {
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0);
  if (n > b.length - 4 || n > 4096) throw new Error('Fiche illisible');
  const meta = JSON.parse(new TextDecoder().decode(b.slice(4, 4 + n))) as FicheDocument;
  if (!meta || typeof meta.cid !== 'string' || typeof meta.type !== 'string') throw new Error('Fiche illisible');
  return { meta, data: b.slice(4 + n) };
}

/**
 * Sort d'un fichier qu'aucun contrat ne cite (et pas supprimé exprès) : `rattacher` à son contrat s'il existe ; `effacer`
 * si son contrat n'existe plus depuis plus de 30 jours (date de suppression du contrat lue en ligne ; inconnue : date
 * d'ajout du fichier, toujours antérieure) ; `garder` sinon. Contrôle de la n° 99, L1 : un contrat supprimé par erreur,
 * puis rétabli depuis une sauvegarde, retrouve ses documents pendant 30 jours.
 */
export function sortOrphelin(id: string, fiche: FicheDocument, contratsExistants: Set<string>, now: number, contratSupprimeLe?: number): 'rattacher' | 'effacer' | 'garder' {
  if (contratsExistants.has(fiche.cid)) return 'rattacher';
  const depuis = contratSupprimeLe ?? heureDeId(id);
  return depuis !== null && depuis !== undefined && now - depuis > AGE_CONTRAT_DISPARU_MS ? 'effacer' : 'garder';
}
