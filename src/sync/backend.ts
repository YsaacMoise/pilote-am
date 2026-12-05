// Ce dont la synchronisation a besoin d'un service en ligne. Firebase en production ;
// un faux serveur local pour les tests automatisés (jamais inclus dans le site publié).
import type { RemoteDoc } from './plan';

export interface CloudUser { uid: string; email: string | null; /** Adresse confirmée par le lien de l'e-mail */ verified?: boolean }

export interface ListenMeta {
  /** Les données viennent du cache du téléphone, pas du serveur (hors ligne) */
  fromCache: boolean;
  /** Heure serveur la plus récente vue, échos de ce téléphone compris (pour reprendre l'écoute au bon endroit) */
  maxT: number;
}

export interface Backend {
  /** Vrai si les écritures en attente survivent à la fermeture de l'app */
  durableQueue: boolean;
  onUser(cb: (u: CloudUser | null) => void): () => void;
  createAccount(email: string, password: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  /** Lien « nouveau mot de passe » reçu par e-mail : renvoie l'adresse du compte (le code n'est pas consommé) */
  verifyResetCode(code: string): Promise<string>;
  /** Enregistre le nouveau mot de passe avec le code du lien (le code est alors consommé) */
  confirmReset(code: string, password: string): Promise<void>;
  /** Envoie l'e-mail de confirmation d'adresse au compte connecté */
  sendVerification(): Promise<void>;
  /** Relit le compte connecté sur le serveur (adresse confirmée ou non) */
  refreshUser(): Promise<CloudUser | null>;
  /** Lien « confirmer mon adresse » reçu par e-mail */
  applyEmailCode(code: string): Promise<void>;
  signOut(): Promise<void>;
  /** Supprime toutes les données en ligne puis le compte (mot de passe redemandé par sécurité) */
  deleteAccount(password: string): Promise<void>;
  /** Tout le contenu du compte, lu sur le serveur (échoue hors ligne) */
  fetchAll(uid: string): Promise<RemoteDoc[]>;
  /** Écrit (ou marque supprimés, v = null) des documents ; l'heure est posée par le serveur */
  write(uid: string, docs: Array<Omit<RemoteDoc, 't'>>): Promise<void>;
  /**
   * T-121 : crée le coffre du compte (kv/coffre, contenu `v`) seulement s'il n'existe pas (transaction). Rend le contenu du
   * coffre en ligne après coup : le sien, ou celui qu'un autre appareil a créé avant. Il faut du réseau.
   */
  creerCoffre(uid: string, v: string): Promise<string>;
  /**
   * T-121 : remplace des documents seulement s'ils n'ont pas changé en ligne depuis la lecture (`t` = heure serveur lue) ;
   * transaction. Rend le nombre de documents écrits. Il faut du réseau.
   */
  remplacerSi(uid: string, docs: Array<{ s: RemoteDoc['s']; k: string; v: string; t: number }>): Promise<number>;
  /**
   * T-125 : copie scellée chez Arvela (sync/sequestre.ts). Clé publique KMS (PEM) ; null tant que le DG ne l'a pas créée.
   * Puis demande d'ouverture (rend l'heure où elle sera possible), état, annulation, ouverture (contenu déchiffré par KMS).
   */
  sequestreClePublique(): Promise<string | null>;
  sequestreDemander(): Promise<number>;
  sequestreEtat(): Promise<number | null>;
  sequestreAnnuler(): Promise<void>;
  sequestreOuvrir(): Promise<{ s: string; u: string; c: string }>;
  /** Écoute les documents modifiés après `since` (ms). Les échos des écritures de ce téléphone sont filtrés. */
  listen(uid: string, since: number, cb: (docs: RemoteDoc[], meta: ListenMeta) => void, onError: (e: unknown) => void): () => void;
  /**
   * Prévient quand le serveur refuse définitivement un envoi (droits, document invalide, quota…) : code d'erreur
   * et documents concernés (vide pour un lien parent). Hors ligne n'est pas un refus : l'envoi attend le réseau (C-023).
   */
  onRejected(cb: (code: string, docs: Array<{ s: RemoteDoc['s']; k: string }>) => void): () => void;
  /** Prévient quand des changements de ce téléphone attendent ou non d'être envoyés */
  onPending(cb: (pending: boolean) => void): () => void;
  /** Attend l'envoi des changements en attente ; faux si le délai expire (pas de réseau) */
  waitPending(timeoutMs: number): Promise<boolean>;
  /** Lien parent : écrit le texte chiffré au nom du compte connecté */
  putShare(id: string, d: Omit<SharedDoc, 't'>): Promise<void>;
  /** Lien parent : identifiants des liens du compte connecté encore en ligne */
  listShares(): Promise<string[]>;
  /** Lien parent : coupe le lien (le document disparaît) */
  deleteShare(id: string): Promise<void>;
  /** T-155 : coffre de documents. Écrit un fichier déjà chiffré (users/{uid}/documents/{id}). Il faut du réseau. */
  putFile(id: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
  /** T-155 : relit un fichier chiffré ; null s'il n'existe pas. Il faut du réseau. */
  getFile(id: string): Promise<Uint8Array<ArrayBuffer> | null>;
  /** T-155 : efface un fichier (sans erreur s'il n'existe plus) */
  deleteFile(id: string): Promise<void>;
  /** T-155 : identifiants des fichiers du compte en ligne */
  listFiles(): Promise<string[]>;
  /**
   * T-049 : rappels d'arrivée et de départ. Jeton de notification de ce téléphone (appareils/{uid}_{idAppareil}), effacé quand l'AM coupe
   * le rappel. Rappels à envoyer (rappels/{uid}_{id}) : jour, heure prévue, heure d'envoi, nombre d'enfants, rien d'autre.
   */
  /** Jeton de notification (Firebase Cloud Messaging) de ce téléphone, lié au service worker de l'app ; puis son oubli */
  jetonNotification(cleWebPush: string, sw: ServiceWorkerRegistration): Promise<string>;
  oublierJeton(): Promise<void>;
  enregistrerAppareil(idAppareil: string, jeton: string): Promise<void>;
  supprimerAppareil(idAppareil: string): Promise<void>;
  /** Tous les téléphones du compte (« Couper » : plus aucun téléphone ne reçoit les rappels) */
  supprimerTousAppareils(): Promise<void>;
  ecrireRappels(ecrire: RappelEnLigne[], effacer: string[]): Promise<void>;
  /** Identifiants (sans le préfixe du compte) des rappels du compte encore en ligne */
  listerRappels(): Promise<string[]>;
  /** Envoie tout de suite un rappel d'essai aux téléphones du compte ; rend le nombre de téléphones joints */
  rappelEssai(): Promise<number>;
  /** Lien parent, côté parents (sans compte) : suit le document en direct ; null s'il n'existe pas ou plus */
  watchShare(id: string, cb: (d: SharedDoc | null) => void, onError: (e: unknown) => void): () => void;
}

/** T-049 : rappel tel qu'il est écrit en ligne (aucun prénom, aucun contrat) */
export interface RappelEnLigne { id: string; type: 'arrivee' | 'depart'; jour: string; prevue: string; envoi: number; n: number }

/** Document du lien parent : texte chiffré, vecteur et sel (voir partage/crypto.ts) */
export interface SharedDoc { v: string; iv: string; salt: string; /** Heure serveur (ms) */ t: number }

/** Code d'erreur lisible (« auth/wrong-password »…) quel que soit le service */
export function errCode(e: unknown): string {
  return (e as { code?: string })?.code ?? String((e as Error)?.message ?? e);
}
