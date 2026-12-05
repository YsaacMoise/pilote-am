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
import { JETON_MAX_MS, decision, jetonMort, lireRappel, message, messageEssai } from './envoi.js';

initializeApp();
const db = getFirestore();
const COMPTE = 'arvela-rappels@arvela-app.iam.gserviceaccount.com';
const opts = { region: 'europe-west9', serviceAccount: COMPTE, memory: '256MiB', maxInstances: 1 };

async function jetons(uid) {
  const snap = await db.collection('appareils').where('uid', '==', uid).get();
  return snap.docs.filter((d) => typeof d.data().jeton === 'string').map((d) => ({ ref: d.ref, jeton: d.data().jeton }));
}

/** Envoie à chaque téléphone ; efface les jetons refusés. Rend le nombre de téléphones joints. */
async function envoyer(uid, fabrique) {
  const tel = await jetons(uid);
  let n = 0;
  for (const t of tel) {
    try {
      await getMessaging().send(fabrique(t.jeton));
      n++;
    } catch (e) {
      if (jetonMort(e?.code)) await t.ref.delete().catch(() => {});
      else logger.warn('rappel non envoyé', { code: e?.code });
    }
  }
  return n;
}

export const rappelsEnvoi = onSchedule({ ...opts, schedule: 'every 1 minutes', timeZone: 'Europe/Paris', retryCount: 0 }, async () => {
  const maintenant = Date.now();
  const dus = await db.collection('rappels').where('envoi', '<=', Timestamp.fromMillis(maintenant)).limit(500).get();
  let envoyes = 0, jetes = 0;
  for (const doc of dus.docs) {
    const r = lireRappel(doc.id, doc.data());
    if (r && decision(r, maintenant) === 'envoyer') { await envoyer(r.uid, (j) => message(j, r)); envoyes++; }
    else jetes++;
    await doc.ref.delete();
  }
  // Une fois par jour (3 h 00, heure de Paris) : jetons des téléphones qui n'ont plus ouvert l'app depuis 60 jours.
  const p = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  if (p.getHours() === 3 && p.getMinutes() === 0) {
    const vieux = await db.collection('appareils').where('vu', '<', Timestamp.fromMillis(maintenant - JETON_MAX_MS)).limit(500).get();
    for (const d of vieux.docs) await d.ref.delete();
  }
  if (envoyes || jetes) logger.info('rappels', { envoyes, jetes });
});

/** « Envoyer un essai » (Réglages) : un message tout de suite aux téléphones du compte connecté. */
export const rappelEssai = onCall({ ...opts, enforceAppCheck: false }, async (req) => {
  if (!req.auth?.uid) throw new HttpsError('unauthenticated', 'Connecte-toi.');
  return envoyer(req.auth.uid, messageEssai);
});
