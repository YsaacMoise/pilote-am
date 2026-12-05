// T-049 : rappels d'arrivée et de départ, côté téléphone (chargé avec le compte en ligne).
// - Activer : autorisation du téléphone (après un geste de l'AM), jeton de notification de ce téléphone, réglage du compte.
// - Tenir la liste : à chaque changement des données (pointage, journée, absence, contrat), la liste des rappels des
//   3 prochains jours est recalculée (rappels-pointage.ts) et seul l'écart part en ligne.
// - Couper : jeton de ce téléphone et rappels du compte effacés.
import { activeContracts, ctxFor, logUsage, saveSettings, state, subscribe } from './store';
import { compteBranche } from './cloud';
import { deviceId, lsGet, lsSet } from './cloud-state';
import { CLE_WEB_PUSH } from './firebase-config';
import { isDemo } from './db';
import { today } from './engine/dates';
import { ecartRappels, empreinte, rappelsAPlanifier } from './rappels-pointage';

const ENVOYES = 'pam-rappels-envoyes';
const JETON = 'pam-rappel-jeton';

export type EtatRappel =
  | 'indisponible' // navigateur sans notifications, démonstration, essai, ou clé pas encore créée
  | 'installer' // iPhone : l'app doit être ouverte depuis l'écran d'accueil
  | 'compte' // il faut un compte branché
  | 'refuse' // autorisation refusée dans le téléphone
  | 'coupe'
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
  return state.settings.rappelPointage && lsGet(JETON) && Notification.permission === 'granted' ? 'actif' : 'coupe';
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
  const sw = await navigator.serviceWorker.ready;
  const jeton = await c.be.jetonNotification(CLE_WEB_PUSH, sw);
  await c.be.enregistrerAppareil(deviceId(), jeton);
  lsSet(JETON, c.uid);
  saveSettings({ rappelPointage: true });
  logUsage('rappel_active', 'reglages');
  await tenirListe(true);
}

/** « Couper » : ce téléphone ne reçoit plus rien, et plus aucun rappel n'est gardé en ligne pour le compte. */
export async function couperRappels(): Promise<void> {
  saveSettings({ rappelPointage: false });
  await oublierCeTelephone();
  const c = compteBranche();
  if (c) {
    const ids = await c.be.listerRappels().catch(() => Object.keys(envoyes(c.uid)));
    if (ids.length) await c.be.ecrireRappels([], ids);
  }
  lsSet(ENVOYES, null);
  logUsage('rappel_coupe', 'reglages');
}

/** Ce téléphone quitte le compte (déconnexion) ou coupe le rappel : son jeton est effacé. */
export async function oublierCeTelephone(): Promise<void> {
  const c = compteBranche();
  if (!lsGet(JETON)) return;
  if (c) {
    await c.be.supprimerAppareil(deviceId()).catch(() => {});
    await c.be.oublierJeton().catch(() => {});
  }
  lsSet(JETON, null);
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
    const voulus = rappelsAPlanifier(activeContracts(jour).map((x) => ctxFor(x)), jour, maintenant);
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
    if (document.visibilityState === 'visible' && state.settings.rappelPointage) void tenirListe();
  });
  void tenirListe(true);
}
