// T-049 : rappels d'arrivée et de départ, côté téléphone (chargé avec le compte en ligne).
// - Activer : autorisation du téléphone (après un geste de l'AM), jeton de notification de ce téléphone, réglage du compte.
// - Tenir la liste : à chaque changement des données (pointage, journée, absence, contrat), la liste des rappels des
//   3 prochains jours est recalculée (rappels-pointage.ts) et seul l'écart part en ligne.
// - Couper : jeton de ce téléphone et rappels du compte effacés.
import { ctxFor, logUsage, saveSettings, state, subscribe } from './store';
import { compteBranche } from './cloud';
import { deviceId, lsGet, lsSet } from './cloud-state';
import { CLE_WEB_PUSH } from './firebase-config';
import { isDemo } from './db';
import { addDays, today } from './engine/dates';
import { JOURS_RAPPEL, ecartRappels, empreinte, rappelsAPlanifier } from './rappels-pointage';

const ENVOYES = 'pam-rappels-envoyes';
const JETON = 'pam-rappel-jeton';
/** Jour du dernier renvoi du jeton (une fois par jour à l'ouverture : date de dernière ouverture, jeton renouvelé par le téléphone) */
const JETON_JOUR = 'pam-rappel-jeton-jour';

export type EtatRappel =
  | 'indisponible' // navigateur sans notifications, démonstration, essai, ou clé pas encore créée
  | 'installer' // iPhone : l'app doit être ouverte depuis l'écran d'accueil
  | 'compte' // il faut un compte branché
  | 'refuse' // autorisation refusée dans le téléphone
  | 'proposer' // activé par défaut sur le compte, il ne manque que l'autorisation du téléphone (un toucher)
  | 'coupe' // coupé par l'AM dans Réglages
  | 'actif';

function iPhone(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function ecranAccueil(): boolean {
  return (navigator as { standalone?: boolean }).standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches;
}

/** Ce que l'écran Réglages doit montrer pour ce téléphone. */
export function etatRappel(): EtatRappel {
  if (!CLE_WEB_PUSH || isDemo() || !import.meta.env.PROD || !('serviceWorker' in navigator)) return 'indisponible';
  if (iPhone() && !ecranAccueil()) return 'installer';
  if (!('Notification' in window) || !('PushManager' in window)) return 'indisponible';
  if (!compteBranche()) return 'compte';
  if (Notification.permission === 'denied') return 'refuse';
  const c = compteBranche()!;
  // Activés par défaut (demande du DG du 07/12/2026) : seul un « Couper » de l'AM les éteint.
  if (state.settings.rappelPointage === false) return 'coupe';
  if (lsGet(JETON) === c.uid && Notification.permission === 'granted') return 'actif';
  return Notification.permission === 'granted' ? 'actif' : 'proposer';
}

const PLUS_TARD = 'pam-rappel-plus-tard';
/** La carte « Rappels de pointage » d'Aujourd'hui : à montrer (pas de « Plus tard » depuis moins de 3 jours). */
export function proposerRappel(): boolean {
  if (etatRappel() !== 'proposer') return false;
  const t = Number(lsGet(PLUS_TARD) ?? 0);
  return !t || Date.now() - t > 3 * 24 * 3600000;
}
export function plusTard(): void {
  lsSet(PLUS_TARD, String(Date.now()));
  logUsage('rappel_plus_tard', 'aujourdhui');
}

/** « Activer » : appelé directement par l'appui (iOS n'accepte la demande d'autorisation qu'après un geste). */
export async function activerRappels(): Promise<void> {
  const c = compteBranche();
  if (!c) throw new Error('Connecte-toi d’abord à ton compte.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    logUsage('rappel_refuse', 'reglages');
    throw new Error('Le téléphone n’autorise pas les notifications d’Arvela. Autorise-les dans ses réglages, puis réessaie.');
  }
  await envoyerJeton(c);
  saveSettings({ rappelPointage: true });
  logUsage('rappel_active', 'reglages');
  await tenirListe(true);
}

/** Jeton de ce téléphone demandé à Firebase et enregistré en ligne (date de dernière ouverture mise à jour). */
async function envoyerJeton(c: NonNullable<ReturnType<typeof compteBranche>>): Promise<void> {
  const sw = await navigator.serviceWorker.ready;
  const jeton = await c.be.jetonNotification(CLE_WEB_PUSH, sw);
  await c.be.enregistrerAppareil(deviceId(), jeton);
  lsSet(JETON, c.uid);
  lsSet(JETON_JOUR, today());
}

/**
 * Activation sans geste quand le téléphone a déjà donné son autorisation (autre compte, réinstallation, autre appareil
 * du même compte) : rien n'est demandé à l'AM.
 */
async function activerSansGeste(): Promise<void> {
  const c = compteBranche();
  if (!c || state.settings.rappelPointage === false || lsGet(JETON) === c.uid) return;
  if (etatRappel() !== 'actif' || !CLE_WEB_PUSH) return;
  try {
    await envoyerJeton(c);
    if (state.settings.rappelPointage !== true) saveSettings({ rappelPointage: true });
    logUsage('rappel_active_auto', 'aujourdhui');
    await tenirListe(true);
  } catch { /* réseau absent : réessayé à la prochaine ouverture */ }
}

/**
 * Une fois par jour à l'ouverture : le jeton est redemandé et renvoyé. La date d'ouverture reste à jour (le serveur efface
 * les jetons après 60 jours sans ouverture) et un jeton changé par le téléphone (notifications coupées puis rétablies) suit.
 */
async function rafraichirJeton(): Promise<void> {
  const c = compteBranche();
  if (!c || !state.settings.rappelPointage || lsGet(JETON) !== c.uid || lsGet(JETON_JOUR) === today()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted' || !CLE_WEB_PUSH) return;
  await envoyerJeton(c).catch(() => {});
}

/** « Couper » : plus aucun téléphone du compte ne reçoit rien, et plus aucun rappel n'est gardé en ligne. */
export async function couperRappels(): Promise<void> {
  saveSettings({ rappelPointage: false });
  await oublierCeTelephone();
  const c = compteBranche();
  if (c) {
    await c.be.supprimerTousAppareils().catch(() => {});
    const ids = await c.be.listerRappels().catch(() => Object.keys(envoyes(c.uid)));
    if (ids.length) await c.be.ecrireRappels([], ids);
  }
  lsSet(ENVOYES, null);
  logUsage('rappel_coupe', 'reglages');
}

/**
 * Ce téléphone quitte le compte (déconnexion, suppression) ou coupe les rappels : son jeton est effacé en ligne, et
 * l'abonnement aux notifications est retiré sur le téléphone même sans réseau (le jeton devient mort, le serveur l'efface).
 */
export async function oublierCeTelephone(): Promise<void> {
  const c = compteBranche();
  if (!lsGet(JETON)) return;
  lsSet(JETON, null);
  lsSet(JETON_JOUR, null);
  if (c) {
    await c.be.supprimerAppareil(deviceId()).catch(() => {});
    await c.be.oublierJeton().catch(() => {});
  }
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch { /* pas de service worker ou pas d'abonnement */ }
}

export async function envoyerEssai(): Promise<number> {
  const c = compteBranche();
  if (!c) throw new Error('Connecte-toi d’abord à ton compte.');
  logUsage('rappel_essai', 'reglages');
  return c.be.rappelEssai();
}

function envoyes(uid: string): Record<string, string> {
  try {
    const v = JSON.parse(lsGet(ENVOYES) ?? 'null') as { uid: string; r: Record<string, string> } | null;
    return v?.uid === uid ? v.r : {};
  } catch { return {}; }
}

let enCours: Promise<void> | null = null;
let aRefaire = false;
let relu = false;

/**
 * Recalcule les rappels et envoie l'écart. `relire` : la liste en ligne est relue d'abord (première fois de la session,
 * activation), pour effacer aussi ce qu'un autre téléphone du compte aurait laissé.
 */
export async function tenirListe(relire = false): Promise<void> {
  if (enCours) { aRefaire = true; return enCours; }
  enCours = (async () => {
    const c = compteBranche();
    if (!c || !state.settings.rappelPointage || isDemo()) return;
    const maintenant = Date.now();
    const jour = today();
    // Contrats actifs à un moment de la semaine calculée (un contrat qui commence demain compte aussi).
    const fin = addDays(jour, JOURS_RAPPEL - 1);
    const contrats = state.contracts.filter((x) => x.start <= fin && (!x.end || x.end >= jour));
    const voulus = rappelsAPlanifier(contrats.map((x) => ctxFor(x)), jour, maintenant);
    let deja = envoyes(c.uid);
    if (relire || !relu) {
      const enLigne = await c.be.listerRappels();
      relu = true;
      // Ce qui est en ligne sans être connu ici est à effacer ; ce qui est connu ici sans être en ligne est à réécrire.
      deja = Object.fromEntries(enLigne.map((id) => [id, deja[id] ?? '?']));
    }
    const { ecrire, effacer } = ecartRappels(voulus, deja);
    if (!ecrire.length && !effacer.length) return;
    await c.be.ecrireRappels(ecrire, effacer);
    lsSet(ENVOYES, JSON.stringify({ uid: c.uid, r: Object.fromEntries(voulus.map((r) => [r.id, empreinte(r)])) }));
  })().catch(() => { /* réseau absent : la liste est refaite au prochain changement ou à la prochaine ouverture */ })
    .finally(() => {
      enCours = null;
      if (aRefaire) { aRefaire = false; void tenirListe(); }
    });
  return enCours;
}

let minuterie: ReturnType<typeof setTimeout> | undefined;
let branche = false;

/** Démarré une fois le compte branché : la liste suit les changements, avec un court délai pour grouper les gestes. */
export function suivreRappels(): void {
  if (branche) return;
  branche = true;
  subscribe(() => {
    if (!state.settings.rappelPointage) return;
    clearTimeout(minuterie);
    minuterie = setTimeout(() => void tenirListe(), 2000);
  });
  // À chaque retour dans l'app (le téléphone la garde en arrière-plan), la liste est refaite : le jour a pu changer.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {});
    void activerSansGeste();
    if (!state.settings.rappelPointage) return;
    void rafraichirJeton();
    void tenirListe();
  });
  void activerSansGeste().then(() => rafraichirJeton());
  void tenirListe(true);
}
