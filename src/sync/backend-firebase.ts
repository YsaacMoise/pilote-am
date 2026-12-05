// Service en ligne de production : Firebase (projet arvela-app, base Firestore à Paris).
// Chargé à la demande : l'app démarre et marche sans ce module.
import { initializeApp } from 'firebase/app';
import {
  applyActionCode, browserLocalPersistence, confirmPasswordReset, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, indexedDBLocalPersistence,
  initializeAuth, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword,
  signOut, verifyPasswordResetCode,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDocsFromServer, setDoc, initializeFirestore, onSnapshot, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager,
  query, runTransaction, serverTimestamp, Timestamp, waitForPendingWrites, where, writeBatch, type DocumentData,
} from 'firebase/firestore';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { appCheckActif, ESSAI, firebaseConfig, RECAPTCHA_SITE_KEY, SEQUESTRE_PEM } from '../firebase-config';
import { errCode, type Backend, type CloudUser, type SharedDoc } from './backend';
import { docId, isSyncedStore, type RemoteDoc } from './plan';
import { deviceId } from '../cloud-state';

// T-112 : construction d'essai du robot des parcours seulement (scripts/robot-parcours.sh emulateurs). VITE_EMU_AUTH
// (http://hôte:port) et VITE_EMU_FIRESTORE (hôte:port) branchent la connexion et la base sur les émulateurs Firebase locaux,
// projet « demo-arvela » (un projet « demo- » ne peut joindre aucune ressource réelle), App Check coupé. Le site publié est
// construit sans ces variables : ce code disparaît du paquet (vérifié dans dist/ par la T-112).
const EMU_AUTH = import.meta.env.VITE_EMU_AUTH as string | undefined;
const EMU_FIRESTORE = import.meta.env.VITE_EMU_FIRESTORE as string | undefined;
const EMULATEURS = !!(EMU_AUTH && EMU_FIRESTORE);
const app = initializeApp(EMULATEURS ? { apiKey: 'demo-cle', authDomain: 'demo-arvela.firebaseapp.com', projectId: 'demo-arvela', appId: '1:0:web:0' } : firebaseConfig);
// App Check (audit, avant phase 2) : prouve à Firebase que les demandes viennent bien de l'app publiée
// sur arvela.fr, et pas d'un robot qui appellerait directement le service. Démarré avant la connexion
// et la base pour que leurs premières demandes portent déjà le jeton. Tant que la protection n'est pas
// rendue obligatoire dans la console, une demande sans jeton passe quand même : rien ne peut bloquer l'app.
// Durée de vie du jeton réglée à 7 jours dans la console, pour limiter le nombre d'évaluations reCAPTCHA
// (10 000 gratuites par mois, payantes au-delà).
if (!EMULATEURS && typeof location !== 'undefined' && appCheckActif(location.hostname)) {
  try {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
  } catch {
    /* App Check indisponible : la connexion et la base continuent sans jeton */
  }
}
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
auth.languageCode = 'fr';
if (EMULATEURS) connectAuthEmulator(auth, EMU_AUTH!, { disableWarnings: true });
// Cache persistant : les changements faits hors ligne sont gardés et envoyés au retour du réseau, même après fermeture.
// Page des parents : rien n'est gardé sur leur appareil (cache en mémoire seulement).
const pageParents = typeof location !== 'undefined' && location.hash.startsWith('#/p/');
const fs = initializeFirestore(app, { localCache: pageParents ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// T-155 : coffre de documents. Le module de stockage n'est chargé qu'au premier fichier (paquet de démarrage inchangé).
// Les fichiers sont déjà chiffrés sur le téléphone (sync/coffre.ts) : en ligne, rien de lisible. Pas d'émulateur de stockage
// pour le robot : les constructions d'essai sur émulateurs refusent les fichiers (le faux service les gère, lui).
async function stockage() {
  if (EMULATEURS) throw Object.assign(new Error('Pas de stockage sur les émulateurs'), { code: 'unavailable' });
  const m = await import('firebase/storage');
  return { m, st: m.getStorage(app) };
}
async function refFichier(id: string) {
  const u = auth.currentUser;
  if (!u) throw Object.assign(new Error('Pas de compte connecté'), { code: 'auth/no-current-user' });
  const { m, st } = await stockage();
  return { m, r: m.ref(st, `users/${u.uid}/documents/${id}`) };
}
if (EMULATEURS) {
  const [hote, port] = EMU_FIRESTORE!.split(':');
  connectFirestoreEmulator(fs, hote, Number(port));
}

const BATCH = 400;

function connecte() {
  const u = auth.currentUser;
  if (!u) throw Object.assign(new Error('Pas de compte connecté'), { code: 'auth/no-current-user' });
  return u;
}

// Envois en cours : la requête écoutée ne voit pas les écritures non confirmées, on les compte nous-mêmes.
let inflight = 0;
const pendSubs = new Set<(p: boolean) => void>();
function track(p: Promise<unknown>) {
  inflight++;
  pendSubs.forEach((f) => f(true));
  p.catch(() => {}).finally(() => {
    inflight--;
    if (!inflight) pendSubs.forEach((f) => f(false));
  });
}
// Au démarrage, des changements d'une session précédente peuvent attendre encore le réseau.
track(waitForPendingWrites(fs));

// Envois refusés par le serveur (C-023) : Firestore ne rejette la promesse d'un envoi que pour un refus définitif
// (règles, document invalide, quota), jamais pour une absence de réseau. Le refus est remonté au lieu d'être perdu.
type Rejected = (code: string, docs: Array<{ s: RemoteDoc['s']; k: string }>) => void;
const rejSubs = new Set<Rejected>();
function rejected(e: unknown, docs: Array<{ s: RemoteDoc['s']; k: string }>) {
  console.warn('envoi refusé', e);
  const code = errCode(e);
  rejSubs.forEach((f) => f(code, docs));
}

/** T-125 : fonctions serveur de la copie scellée (functions/sequestre.js, région europe-west9), chargées à la demande. */
async function appel(nom: string): Promise<unknown> {
  // T-112 : la copie scellée (Cloud KMS) n'existe pas sur les émulateurs : réponse « indisponible », sans requête vers l'extérieur.
  if (EMULATEURS || ESSAI) throw Object.assign(new Error('Copie scellée absente des émulateurs et de l\'essai'), { code: 'functions/unavailable' });
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  return (await httpsCallable(getFunctions(app, 'europe-west9'), nom)()).data;
}

function toRemote(data: DocumentData): RemoteDoc | null {
  if (!isSyncedStore(data.s) || typeof data.k !== 'string') return null;
  const t = data.t instanceof Timestamp ? data.t.toMillis() : 0;
  return { s: data.s, k: data.k, v: typeof data.v === 'string' ? data.v : null, t, ...(typeof data.d === 'string' ? { d: data.d } : {}) };
}

function col(uid: string) {
  return collection(fs, 'users', uid, 'data');
}

export const backend: Backend = {
  durableQueue: true,

  onUser(cb) {
    return onAuthStateChanged(auth, (u) => cb(u ? ({ uid: u.uid, email: u.email, verified: u.emailVerified } satisfies CloudUser) : null));
  },
  async createAccount(email, password) {
    await createUserWithEmailAndPassword(auth, email, password);
  },
  async signIn(email, password) {
    await signInWithEmailAndPassword(auth, email, password);
  },
  async resetPassword(email) {
    await sendPasswordResetEmail(auth, email);
  },
  async verifyResetCode(code) {
    return verifyPasswordResetCode(auth, code);
  },
  async confirmReset(code, password) {
    await confirmPasswordReset(auth, code, password);
  },
  async sendVerification() {
    if (auth.currentUser) await sendEmailVerification(auth.currentUser);
  },
  async refreshUser() {
    const u = auth.currentUser;
    if (!u) return null;
    await u.reload();
    return { uid: u.uid, email: u.email, verified: u.emailVerified };
  },
  async applyEmailCode(code) {
    await applyActionCode(auth, code);
  },
  async signOut() {
    await signOut(auth);
  },
  async deleteAccount(password) {
    const u = auth.currentUser;
    if (!u?.email) throw Object.assign(new Error('Pas de compte connecté'), { code: 'auth/no-current-user' });
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
    // Liens parents d'abord : ils deviennent inutilisables tout de suite.
    const liens = await getDocsFromServer(query(collection(fs, 'partages'), where('owner', '==', u.uid)));
    // Pierres tombales plutôt qu'effacement : l'identifiant reste pris, personne ne peut recréer le lien.
    for (const d of liens.docs) if (d.data().revoque !== true) await setDoc(d.ref, { owner: u.uid, revoque: true, t: serverTimestamp() });
    // T-155 : fichiers du coffre de documents.
    if (!EMULATEURS) {
      const { m, st } = await stockage();
      const tout = await m.listAll(m.ref(st, `users/${u.uid}/documents`));
      for (const r of tout.items) await m.deleteObject(r);
    }
    // T-049 : jetons de notification et rappels du compte. Un refus (règles pas encore publiées) n'arrête pas la suppression.
    for (const c of ['appareils', 'rappels']) {
      try {
        const docs = await getDocsFromServer(query(collection(fs, c), where('uid', '==', u.uid)));
        for (const d of docs.docs) await deleteDoc(d.ref);
      } catch (e) {
        if ((e as { code?: string })?.code !== 'permission-denied') throw e;
      }
    }
    const snap = await getDocsFromServer(col(u.uid));
    for (let i = 0; i < snap.docs.length; i += BATCH) {
      const b = writeBatch(fs);
      for (const d of snap.docs.slice(i, i + BATCH)) b.delete(d.ref);
      await b.commit();
    }
    await deleteUser(u);
  },

  async fetchAll(uid) {
    const snap = await getDocsFromServer(col(uid));
    return snap.docs.map((d) => toRemote(d.data())).filter((x): x is RemoteDoc => !!x);
  },
  async write(uid, docs) {
    const me = deviceId();
    for (let i = 0; i < docs.length; i += BATCH) {
      const b = writeBatch(fs);
      const lot = docs.slice(i, i + BATCH);
      const data = (d: Omit<RemoteDoc, 't'>) => ({ s: d.s, k: d.k, v: d.v, t: serverTimestamp(), d: me });
      for (const d of lot) b.set(doc(col(uid), docId(d.s, d.k)), data(d));
      // Hors ligne, la promesse n'aboutit qu'au retour du réseau : on ne l'attend pas, la file est gardée par Firestore.
      const p = b.commit();
      p.catch((e) => {
        if (lot.length === 1) { rejected(e, [{ s: lot[0].s, k: lot[0].k }]); return; }
        // Un lot est refusé en entier pour un seul document invalide : on renvoie chaque document seul,
        // et seuls ceux qui sont refusés à leur tour sont remontés (relecture contradictoire, point 4).
        const refuses: Array<{ s: RemoteDoc['s']; k: string }> = [];
        let derniere: unknown = e;
        const seuls = Promise.all(lot.map((d) => setDoc(doc(col(uid), docId(d.s, d.k)), data(d)).catch((x) => { refuses.push({ s: d.s, k: d.k }); derniere = x; })));
        track(seuls);
        void seuls.then(() => { if (refuses.length) rejected(derniere, refuses); });
      });
      track(p);
    }
  },
  async sequestreClePublique() {
    return SEQUESTRE_PEM || null;
  },
  async sequestreDemander() {
    return ((await appel('sequestreDemander')) as { pret: number }).pret;
  },
  async sequestreEtat() {
    return ((await appel('sequestreEtat')) as { pret: number | null }).pret;
  },
  async sequestreAnnuler() {
    await appel('sequestreAnnuler');
  },
  async sequestreOuvrir() {
    return (await appel('sequestreOuvrir')) as { s: string; u: string; c: string };
  },
  async creerCoffre(uid, v) {
    const ref = doc(col(uid), docId('kv', 'coffre'));
    return runTransaction(fs, async (tx) => {
      const cur = await tx.get(ref);
      const enLigne = cur.exists() ? cur.data().v : null;
      if (typeof enLigne === 'string') return enLigne;
      tx.set(ref, { s: 'kv', k: 'coffre', v, t: serverTimestamp(), d: deviceId() });
      return v;
    });
  },
  async remplacerSi(uid, docs) {
    let n = 0;
    // Par lots de 100 (une transaction lit chaque document puis écrit ceux qui n'ont pas changé).
    for (let i = 0; i < docs.length; i += 100) {
      const lot = docs.slice(i, i + 100);
      n += await runTransaction(fs, async (tx) => {
        const refs = lot.map((d) => doc(col(uid), docId(d.s, d.k)));
        const curs = await Promise.all(refs.map((r) => tx.get(r)));
        let k = 0;
        lot.forEach((d, j) => {
          const t = curs[j].data()?.t;
          const lu = t instanceof Timestamp ? t.toMillis() : 0;
          if (!curs[j].exists() || lu !== d.t) return;
          tx.set(refs[j], { s: d.s, k: d.k, v: d.v, t: serverTimestamp(), d: deviceId() });
          k++;
        });
        return k;
      });
    }
    return n;
  },
  listen(uid, since, cb, onError) {
    const me = deviceId();
    const q = query(col(uid), where('t', '>', Timestamp.fromMillis(since)));
    return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      const docs: RemoteDoc[] = [];
      let maxT = 0;
      for (const ch of snap.docChanges()) {
        if (ch.type === 'removed') continue; // sorti de la requête, pas supprimé : les suppressions sont des pierres tombales
        if (ch.doc.metadata.hasPendingWrites) continue;
        const data = ch.doc.data();
        const r = toRemote(data);
        if (!r) continue;
        if (r.t > maxT) maxT = r.t;
        if (data.d === me) continue; // écho de ce téléphone
        docs.push(r);
      }
      cb(docs, { fromCache: snap.metadata.fromCache, maxT });
    }, onError);
  },
  onRejected(cb) {
    rejSubs.add(cb);
    return () => { rejSubs.delete(cb); };
  },
  onPending(cb) {
    pendSubs.add(cb);
    cb(inflight > 0);
    return () => { pendSubs.delete(cb); };
  },
  async waitPending(timeoutMs) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        waitForPendingWrites(fs).then(() => true),
        new Promise<boolean>((res) => { timer = setTimeout(() => res(false), timeoutMs); }),
      ]);
    } finally { clearTimeout(timer); }
  },

  async putShare(id, d) {
    const u = auth.currentUser;
    if (!u) throw Object.assign(new Error('Pas de compte connecté'), { code: 'auth/no-current-user' });
    // Comme les autres envois : gardé dans la file hors ligne, envoyé au retour du réseau.
    const p = setDoc(doc(fs, 'partages', id), { owner: u.uid, v: d.v, iv: d.iv, salt: d.salt, t: serverTimestamp() });
    p.catch((e) => rejected(e, []));
    track(p);
  },
  async listShares() {
    const u = auth.currentUser;
    if (!u) return [];
    const snap = await getDocsFromServer(query(collection(fs, 'partages'), where('owner', '==', u.uid)));
    // Les liens déjà coupés (pierres tombales) ne comptent pas.
    return snap.docs.filter((d) => d.data().revoque !== true).map((d) => d.id);
  },
  async deleteShare(id) {
    // Lien coupé : remplacé par une pierre tombale (sans contenu) qui garde l'identifiant pris
    // (relecture de sécurité du 04/11/2026 : un lien effacé pouvait être recréé par un parent qui le connaissait).
    const u = auth.currentUser;
    if (!u) throw Object.assign(new Error('Pas de compte connecté'), { code: 'auth/no-current-user' });
    await setDoc(doc(fs, 'partages', id), { owner: u.uid, revoque: true, t: serverTimestamp() });
  },
  async putFile(id, data) {
    const { m, r } = await refFichier(id);
    await m.uploadBytes(r, data, { contentType: 'application/octet-stream' });
  },
  async getFile(id) {
    const { m, r } = await refFichier(id);
    try {
      return new Uint8Array(await m.getBytes(r));
    } catch (e) {
      if (errCode(e) === 'storage/object-not-found') return null;
      throw e;
    }
  },
  async deleteFile(id) {
    const { m, r } = await refFichier(id);
    try {
      await m.deleteObject(r);
    } catch (e) {
      if (errCode(e) !== 'storage/object-not-found') throw e;
    }
  },
  async listFiles() {
    const u = auth.currentUser;
    if (!u) return [];
    const { m, st } = await stockage();
    return (await m.listAll(m.ref(st, `users/${u.uid}/documents`))).items.map((r) => r.name);
  },
  // T-049 : rappel de départ. Le jeton de notification de ce téléphone et les rappels calculés sur le téléphone.
  async jetonNotification(cleWebPush, sw) {
    const m = await import('firebase/messaging');
    return m.getToken(m.getMessaging(app), { vapidKey: cleWebPush, serviceWorkerRegistration: sw });
  },
  async oublierJeton() {
    const m = await import('firebase/messaging');
    await m.deleteToken(m.getMessaging(app)).catch(() => false);
  },
  async enregistrerAppareil(idAppareil, jeton) {
    const u = connecte();
    await setDoc(doc(fs, 'appareils', `${u.uid}_${idAppareil}`), { uid: u.uid, jeton, vu: serverTimestamp() });
  },
  async supprimerAppareil(idAppareil) {
    const u = auth.currentUser;
    if (!u) return;
    await deleteDoc(doc(fs, 'appareils', `${u.uid}_${idAppareil}`));
  },
  async supprimerTousAppareils() {
    const u = auth.currentUser;
    if (!u) return;
    const docs = await getDocsFromServer(query(collection(fs, 'appareils'), where('uid', '==', u.uid)));
    for (const d of docs.docs) await deleteDoc(d.ref);
  },
  async ecrireRappels(ecrire, effacer) {
    const u = connecte();
    const ops = [
      ...ecrire.map((r) => (b: ReturnType<typeof writeBatch>) => b.set(doc(fs, 'rappels', `${u.uid}_${r.id}`), {
        uid: u.uid, type: r.type, jour: r.jour, prevue: r.prevue, envoi: Timestamp.fromMillis(r.envoi), n: r.n,
      })),
      ...effacer.map((id) => (b: ReturnType<typeof writeBatch>) => b.delete(doc(fs, 'rappels', `${u.uid}_${id}`))),
    ];
    for (let i = 0; i < ops.length; i += BATCH) {
      const b = writeBatch(fs);
      ops.slice(i, i + BATCH).forEach((f) => f(b));
      await b.commit();
    }
  },
  async listerRappels() {
    const u = auth.currentUser;
    if (!u) return [];
    const p = `${u.uid}_`;
    const snap = await getDocsFromServer(query(collection(fs, 'rappels'), where('uid', '==', u.uid)));
    return snap.docs.map((d) => d.id.slice(p.length));
  },
  async rappelEssai() {
    if (EMULATEURS || ESSAI) throw Object.assign(new Error('Rappels absents des émulateurs et de l\'essai'), { code: 'functions/unavailable' });
    const { getFunctions, httpsCallable } = await import('firebase/functions');
    return Number((await httpsCallable(getFunctions(app, 'europe-west9'), 'rappelEssai')()).data) || 0;
  },
  watchShare(id, cb, onError) {
    return onSnapshot(doc(fs, 'partages', id), (snap) => {
      const data = snap.data();
      if (!data || typeof data.v !== 'string') { if (!snap.metadata.fromCache) cb(null); return; }
      const t = data.t instanceof Timestamp ? data.t.toMillis() : Date.now();
      cb({ v: data.v, iv: String(data.iv), salt: String(data.salt), t } satisfies SharedDoc);
    }, onError);
  },
};
