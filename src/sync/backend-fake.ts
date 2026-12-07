// Faux service en ligne pour les tests automatisés (scripts/fake-cloud.mjs).
// N'est inclus que si le site est construit avec VITE_FAKE_CLOUD : jamais dans le site publié.
import { errCode, type Backend, type CloudUser } from './backend';
import type { RemoteDoc } from './plan';
import { deviceId } from '../cloud-state';

const BASE = String(import.meta.env.VITE_FAKE_CLOUD);
const USER_KEY = 'pam-fake-user';

function err(code: string): Error {
  return Object.assign(new Error(code), { code });
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BASE + path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw err('auth/network-request-failed');
  }
  const j = await r.json();
  if (!r.ok) throw err(j.code ?? 'unknown');
  return j as T;
}

function lireFaux(k: string): Record<string, string> { try { return JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { return {}; } }
function ecrireFaux(k: string, v: Record<string, string>) { localStorage.setItem(k, JSON.stringify(v)); }

let current: CloudUser | null = (() => {
  try { return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null'); } catch { return null; }
})();
const userSubs = new Set<(u: CloudUser | null) => void>();
function setUser(u: CloudUser | null) {
  current = u;
  localStorage.setItem(USER_KEY, JSON.stringify(u));
  userSubs.forEach((f) => f(u));
}

// File d'envoi gardée dans localStorage : elle survit à la fermeture, comme celle de Firestore.
const Q_KEY = 'pam-fake-queue';
type Item = { uid: string; docs: Array<Omit<RemoteDoc, 't'>> };
function readQ(): Item[] { try { return JSON.parse(localStorage.getItem(Q_KEY) ?? '[]'); } catch { return []; } }
function writeQ(q: Item[]) { localStorage.setItem(Q_KEY, JSON.stringify(q)); pendSubs.forEach((f) => f(q.length > 0)); }
const pendSubs = new Set<(p: boolean) => void>();
const rejSubs = new Set<(code: string, docs: Array<{ s: RemoteDoc['s']; k: string }>) => void>();
let flushing = false;
async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    let q = readQ();
    while (q.length) {
      try {
        await call('/write', { ...q[0], d: deviceId() });
      } catch (e) {
        const code = errCode(e);
        // Seuls les refus définitifs sortent de la file ; le reste (réseau, serveur indisponible) est réessayé.
        if (!/permission-denied|invalid-argument|resource-exhausted|failed-precondition/.test(code)) throw e;
        // Refus du serveur (comme Firestore) : l'envoi sort de la file et le refus est remonté (C-023).
        const lot = q[0].docs.map((d) => ({ s: d.s, k: d.k }));
        rejSubs.forEach((f) => f(code, lot));
      }
      q = readQ().slice(1);
      writeQ(q);
    }
  } catch { /* hors ligne : on réessaiera */ } finally { flushing = false; }
}
setInterval(() => { void flush(); }, 1000);

export const backend: Backend = {
  durableQueue: true,
  onUser(cb) {
    userSubs.add(cb);
    setTimeout(() => cb(current), 0);
    return () => { userSubs.delete(cb); };
  },
  async createAccount(email, password) {
    if (password.length < 8) throw err('auth/weak-password');
    const r = await call<{ uid: string }>('/create', { email, password });
    setUser({ uid: r.uid, email, verified: false });
  },
  async signIn(email, password) {
    const r = await call<{ uid: string; verified?: boolean }>('/signin', { email, password });
    setUser({ uid: r.uid, email, verified: !!r.verified });
  },
  async resetPassword(email) { await call('/reset', { email }); },
  async verifyResetCode(code) { return (await call<{ email: string }>('/verify-reset', { code })).email; },
  async sendVerification() { if (current?.email) await call('/send-verify', { email: current.email }); },
  async refreshUser() {
    if (!current?.email) return null;
    const r = await call<{ verified: boolean }>('/user', { email: current.email });
    current = { ...current, verified: r.verified };
    return current;
  },
  async applyEmailCode(code) { await call('/apply-code', { code }); },
  async confirmReset(code, password) {
    if (password.length < 8) throw err('auth/weak-password');
    await call('/confirm-reset', { code, password });
  },
  async signOut() { setUser(null); },
  async deleteAccount(password) {
    if (!current) throw err('auth/no-current-user');
    await call('/delete', { email: current.email, password, uid: current.uid });
    setUser(null);
  },
  async fetchAll(uid) {
    return (await call<{ docs: RemoteDoc[] }>(`/docs?uid=${uid}&since=-1`)).docs;
  },
  async write(uid, docs) {
    writeQ([...readQ(), { uid, docs }]);
    void flush();
  },
  async sequestreClePublique() {
    return (await call<{ pem: string }>('/sequestre-cle')).pem;
  },
  async sequestreDemander() {
    return (await call<{ pret: number }>('/sequestre-demander', { uid: current?.uid })).pret;
  },
  async sequestreEtat() {
    return (await call<{ pret: number | null }>('/sequestre-etat', { uid: current?.uid })).pret;
  },
  async sequestreAnnuler() {
    await call('/sequestre-annuler', { uid: current?.uid });
  },
  async sequestreOuvrir() {
    return call<{ s: string; u: string; c: string }>('/sequestre-ouvrir', { uid: current?.uid });
  },
  async creerCoffre(uid, v) {
    return (await call<{ v: string }>('/creer-coffre', { uid, v, d: deviceId() })).v;
  },
  async remplacerSi(uid, docs) {
    return (await call<{ n: number }>('/remplacer-si', { uid, docs, d: deviceId() })).n;
  },
  listen(uid, since, cb, onError) {
    let s = since;
    let stop = false;
    const me = deviceId();
    const tick = async () => {
      if (stop) return;
      try {
        const r = await call<{ docs: Array<RemoteDoc & { d: string }> }>(`/docs?uid=${uid}&since=${s}`);
        for (const d of r.docs) if (d.t > s) s = d.t;
        cb(r.docs.filter((d) => d.d !== me), { fromCache: false, maxT: s });
      } catch (e) {
        if ((e as { code?: string }).code === 'permission-denied') onError(e);
        else cb([], { fromCache: true, maxT: 0 });
      }
      if (!stop) setTimeout(tick, 700);
    };
    void tick();
    return () => { stop = true; };
  },
  onRejected(cb) {
    rejSubs.add(cb);
    return () => { rejSubs.delete(cb); };
  },
  onPending(cb) {
    pendSubs.add(cb);
    cb(readQ().length > 0);
    return () => { pendSubs.delete(cb); };
  },
  async putShare(id, d) {
    if (!current) throw err('auth/no-current-user');
    await call('/share-put', { id, owner: current.uid, ...d });
  },
  async listShares() {
    if (!current) return [];
    return (await call<{ ids: string[] }>(`/share-list?owner=${current.uid}`)).ids;
  },
  async deleteShare(id) {
    if (!current) throw err('auth/no-current-user');
    await call('/share-delete', { id, owner: current.uid });
  },
  async putFile(id, data) {
    if (!current) throw err('auth/no-current-user');
    let bin = '';
    for (const b of data) bin += String.fromCharCode(b);
    await call('/file-put', { uid: current.uid, id, data: btoa(bin) });
  },
  async getFile(id) {
    if (!current) throw err('auth/no-current-user');
    const r = await call<{ data: string | null }>(`/file-get?uid=${current.uid}&id=${encodeURIComponent(id)}`);
    if (!r.data) return null;
    const t = atob(r.data);
    const out = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
    return out;
  },
  async deleteFile(id) {
    if (!current) throw err('auth/no-current-user');
    await call('/file-delete', { uid: current.uid, id });
  },
  // T-049 : rappels gardés sur ce téléphone seulement (le faux service ne sait pas envoyer de notification).
  async jetonNotification() { return 'faux-jeton'; },
  async oublierJeton() {},
  async enregistrerAppareil(idAppareil, jeton) {
    if (!current) throw err('auth/no-current-user');
    const a = lireFaux('pam-fake-appareils');
    a[`${current.uid}_${idAppareil}`] = jeton;
    ecrireFaux('pam-fake-appareils', a);
  },
  async supprimerAppareil(idAppareil) {
    if (!current) return;
    const a = lireFaux('pam-fake-appareils');
    delete a[`${current.uid}_${idAppareil}`];
    ecrireFaux('pam-fake-appareils', a);
  },
  async supprimerTousAppareils() {
    if (!current) return;
    const p = `${current.uid}_`;
    ecrireFaux('pam-fake-appareils', Object.fromEntries(Object.entries(lireFaux('pam-fake-appareils')).filter(([k]) => !k.startsWith(p))));
  },
  async ecrireRappels(ecrire, effacer) {
    if (!current) throw err('auth/no-current-user');
    const r = lireFaux('pam-fake-rappels');
    for (const x of ecrire) r[`${current.uid}_${x.id}`] = JSON.stringify(x);
    for (const id of effacer) delete r[`${current.uid}_${id}`];
    ecrireFaux('pam-fake-rappels', r);
  },
  async listerRappels() {
    if (!current) return [];
    const p = `${current.uid}_`;
    return Object.keys(lireFaux('pam-fake-rappels')).filter((k) => k.startsWith(p)).map((k) => k.slice(p.length));
  },
  async rappelEssai() {
    if (!current) throw err('auth/no-current-user');
    const p = `${current.uid}_`;
    return Object.keys(lireFaux('pam-fake-appareils')).filter((k) => k.startsWith(p)).length;
  },
  async listFiles() {
    if (!current) return [];
    return (await call<{ ids: string[] }>(`/file-list?uid=${current.uid}`)).ids;
  },
  watchShare(id, cb, onError) {
    let stop = false;
    let last = '';
    const tick = async () => {
      if (stop) return;
      try {
        const r = await call<{ doc: { v: string; iv: string; salt: string; t: number } | null }>(`/share?id=${encodeURIComponent(id)}`);
        const k = JSON.stringify(r.doc);
        if (k !== last) { last = k; cb(r.doc); }
      } catch (e) { onError(e); }
      if (!stop) setTimeout(tick, 700);
    };
    void tick();
    return () => { stop = true; };
  },
  async waitPending(timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await flush();
      if (!readQ().length) return true;
      await new Promise((r) => setTimeout(r, 200));
    }
    return !readQ().length;
  },
};
