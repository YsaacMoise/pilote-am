// T-049 (demandes du DG du 05/12/2026) : rappels d'arrivée et de départ. Chaque minute, à Paris (europe-west9, comme la base) :
// lit les rappels dus, les envoie aux téléphones du compte par Firebase Cloud Messaging, puis les efface.
// Le serveur ne lit aucun planning ni aucune donnée de l'AM : seulement les rappels et les jetons de ses téléphones.
// Compte de service dédié (docs/rappels.md) : lire et écrire la base, envoyer les messages, écrire les journaux.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { JETON_MAX_MS, jetonMort, message, messageEssai, trier } from './envoi.js';

initializeApp();
const db = getFirestore();
const COMPTE = 'arvela-rappels@arvela-app.iam.gserviceaccount.com';
const opts = { region: 'europe-west9', serviceAccount: COMPTE, memory: '256MiB', maxInstances: 1, timeoutSeconds: 120 };

async function jetons(uid) {
  const snap = await db.collection('appareils').where('uid', '==', uid).get();
  const vus = new Set();
  return snap.docs
    .map((d) => ({ ref: d.ref, jeton: d.data().jeton }))
    .filter((t) => typeof t.jeton === 'string' && !vus.has(t.jeton) && vus.add(t.jeton));
}

/** Envoie à chaque téléphone, en parallèle ; efface les jetons refusés. Rend le nombre de téléphones joints. */
async function envoyer(uid, fabrique) {
  const tel = await jetons(uid);
  const res = await Promise.all(tel.map(async (t) => {
    try {
      await getMessaging().send(fabrique(t.jeton));
      return 1;
    } catch (e) {
      if (jetonMort(e?.code)) await t.ref.delete().catch(() => {});
      else logger.warn('rappel non envoyé', { code: e?.code });
      return 0;
    }
  }));
  return res.reduce((a, b) => a + b, 0);
}

async function effacer(ids) {
  for (let i = 0; i < ids.length; i += 400) {
    const b = db.batch();
    ids.slice(i, i + 400).forEach((id) => b.delete(db.collection('rappels').doc(id)));
    await b.commit();
  }
}

export const rappelsEnvoi = onSchedule({ ...opts, schedule: 'every 1 minutes', timeZone: 'Europe/Paris', retryCount: 0 }, async () => {
  const debut = Date.now();
  let envoyes = 0, jetes = 0;
  // Pages de 500 jusqu'à épuisement (ou 90 s) : un compte qui remplirait la base ne bloque pas les autres.
  while (Date.now() - debut < 90000) {
    const maintenant = Date.now();
    const page = await db.collection('rappels').where('envoi', '<=', Timestamp.fromMillis(maintenant)).orderBy('envoi').limit(500).get();
    if (page.empty) break;
    const { envoyer: aEnvoyer, jeter } = trier(page.docs.map((d) => ({ id: d.id, data: d.data() })), maintenant);
    await Promise.all(aEnvoyer.map((r) => envoyer(r.uid, (j) => message(j, r))));
    await effacer([...aEnvoyer.map((r) => r.id), ...jeter]);
    envoyes += aEnvoyer.length;
    jetes += jeter.length;
    if (page.size < 500) break;
  }
  // Une fois par jour (3 h 00, heure de Paris) : jetons des téléphones qui n'ont plus ouvert l'app depuis 60 jours.
  const p = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  if (p.getHours() === 3 && p.getMinutes() === 0) {
    const vieux = await db.collection('appareils').where('vu', '<', Timestamp.fromMillis(debut - JETON_MAX_MS)).limit(500).get();
    for (const d of vieux.docs) await d.ref.delete();
  }
  if (envoyes || jetes) logger.info('rappels', { envoyes, jetes });
});

/** « Envoyer un essai » (Réglages) : un message tout de suite aux téléphones du compte connecté. */
export const rappelEssai = onCall({ ...opts, enforceAppCheck: false }, async (req) => {
  if (!req.auth?.uid) throw new HttpsError('unauthenticated', 'Connecte-toi.');
  return envoyer(req.auth.uid, messageEssai);
});
