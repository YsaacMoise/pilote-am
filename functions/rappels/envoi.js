// T-049 : règles pures de l'envoi des rappels d'arrivée et de départ (testées par test/envoi.test.js). Aucun accès à Firebase ici.
//
// Le serveur ne lit aucun planning : le téléphone de l'AM a déjà calculé chaque rappel (jour, heure prévue, heure d'envoi,
// nombre d'enfants). Le message ne porte ni prénom, ni nom, ni contrat.

/** Un rappel en retard de plus de 15 minutes est jeté sans être envoyé : il ne servirait plus. */
export const RETARD_MAX_MS = 15 * 60000;
/** Durée de vie du message chez Apple et Google : au-delà, il n'est plus livré (téléphone éteint, hors réseau). */
export const TTL_S = 15 * 60;
/** Jeton de téléphone sans ouverture de l'app depuis 60 jours : effacé. */
export const JETON_MAX_MS = 60 * 24 * 3600000;

/** Heure lisible : « 17 h 30 », « 17 h ». */
export function heureTexte(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** Rappel lu en base, ou null s'il est mal formé (jamais envoyé, effacé). */
export function lireRappel(id, d) {
  if (!d || typeof d.uid !== 'string' || !id.startsWith(d.uid + '_')) return null;
  if (d.type !== 'depart' && d.type !== 'arrivee') return null;
  if (typeof d.jour !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.jour)) return null;
  if (typeof d.prevue !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.prevue)) return null;
  const n = Number.isInteger(d.n) && d.n >= 1 && d.n <= 20 ? d.n : null;
  const envoi = typeof d.envoi?.toMillis === 'function' ? d.envoi.toMillis() : Number(d.envoi);
  if (!n || !Number.isFinite(envoi)) return null;
  return { id, uid: d.uid, type: d.type, jour: d.jour, prevue: d.prevue, n, envoi };
}

/** Envoyer, jeter (trop tard) ou attendre. */
export function decision(r, maintenant) {
  if (r.envoi > maintenant) return 'attendre';
  return maintenant - r.envoi > RETARD_MAX_MS ? 'jeter' : 'envoyer';
}

/** Texte de la notification, le même que sur le téléphone (src/rappels-pointage.ts, texteRappel). */
export function texte(r) {
  const h = heureTexte(r.prevue);
  const corps = r.n > 1 ? 'Pas encore notés. Touche pour choisir l’heure.' : `Pas encore noté${r.type === 'arrivee' ? 'e' : ''}. Touche pour choisir l’heure.`;
  if (r.type === 'arrivee') return { titre: r.n > 1 ? `${r.n} arrivées prévues à ${h}` : `Arrivée prévue à ${h}`, corps };
  return { titre: r.n > 1 ? `${r.n} départs prévus à ${h}` : `Départ prévu à ${h}`, corps };
}

/** Message de données (pas de « notification » : le service worker de l'app l'affiche lui-même). */
export function message(jeton, r) {
  const t = texte(r);
  return {
    token: jeton,
    data: { type: r.type, jour: r.jour, h: r.prevue.replace(':', ''), titre: t.titre, corps: t.corps },
    webpush: { headers: { TTL: String(TTL_S), Urgency: 'high' } },
  };
}

export function messageEssai(jeton) {
  return {
    token: jeton,
    data: { titre: 'Rappel d’essai', corps: 'Les rappels de départ arrivent bien sur ce téléphone.' },
    webpush: { headers: { TTL: String(TTL_S), Urgency: 'high' } },
  };
}

/** Jeton refusé définitivement par Firebase Cloud Messaging : à effacer. */
export function jetonMort(code) {
  return code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token' || code === 'messaging/invalid-argument';
}
