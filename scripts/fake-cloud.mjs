// Faux service en ligne, en mémoire, pour les tests automatisés de la synchronisation.
// Usage : node scripts/fake-cloud.mjs 4180
import { createServer } from 'node:http';
import { generateKeyPairSync, privateDecrypt, constants } from 'node:crypto';

// T-125 : clé du faux « KMS » de la copie scellée (RSA-OAEP 3072, SHA-256, comme la clé Cloud KMS), et délai de test.
const kms = generateKeyPairSync('rsa', { modulusLength: 3072 });
const DELAI = Number(process.env.FAKE_DELAI_MS ?? 3000);
const demandes = new Map(); // uid -> { pret, ouverte, annulee }

const port = Number(process.argv[2] ?? 4180);
const users = new Map(); // email -> { uid, password }
const data = new Map(); // uid -> Map(docId -> doc)
const verifies = new Map(); // code du lien de confirmation -> email
const shares = new Map(); // id du lien parent -> { owner, v, iv, salt, t }
const resets = new Map(); // code du lien -> email (comme le lien d'un e-mail de réinitialisation)
const fichiers = new Map(); // T-155 : `${uid}/${id}` -> texte base64 du fichier chiffré
let clock = Date.now();

function send(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' });
  res.end(JSON.stringify(body));
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://x');
  let body = {};
  if (req.method === 'POST') {
    let raw = '';
    for await (const c of req) raw += c;
    body = raw ? JSON.parse(raw) : {};
  }
  switch (url.pathname) {
    case '/create': {
      if (users.has(body.email)) return send(res, 400, { code: 'auth/email-already-in-use' });
      const uid = 'u' + Math.random().toString(36).slice(2, 10);
      users.set(body.email, { uid, password: body.password });
      return send(res, 200, { uid });
    }
    case '/signin': {
      const u = users.get(body.email);
      if (!u || u.password !== body.password) return send(res, 400, { code: 'auth/invalid-credential' });
      return send(res, 200, { uid: u.uid, verified: !!u.verified });
    }
    case '/send-verify': {
      if (users.has(body.email)) verifies.set('verif-' + Math.random().toString(36).slice(2, 10), body.email);
      return send(res, 200, {});
    }
    case '/last-verify': return send(res, 200, { code: [...verifies].filter(([, e]) => e === url.searchParams.get('email')).pop()?.[0] ?? null });
    case '/apply-code': {
      const email = verifies.get(body.code);
      if (!email) return send(res, 400, { code: 'auth/invalid-action-code' });
      users.get(email).verified = true;
      verifies.delete(body.code);
      return send(res, 200, {});
    }
    case '/user': return send(res, 200, { verified: !!users.get(body.email)?.verified });
    case '/reset': {
      if (users.has(body.email)) resets.set('code-' + Math.random().toString(36).slice(2, 10), body.email);
      return send(res, 200, {});
    }
    // Pour les tests : le dernier lien « envoyé » à une adresse
    case '/last-reset': return send(res, 200, { code: [...resets].filter(([, e]) => e === url.searchParams.get('email')).pop()?.[0] ?? null });
    case '/verify-reset': {
      const email = resets.get(body.code);
      return email ? send(res, 200, { email }) : send(res, 400, { code: 'auth/invalid-action-code' });
    }
    case '/confirm-reset': {
      const email = resets.get(body.code);
      if (!email) return send(res, 400, { code: 'auth/invalid-action-code' });
      users.get(email).password = body.password;
      resets.delete(body.code);
      return send(res, 200, {});
    }
    case '/delete': {
      const u = users.get(body.email);
      if (!u || u.password !== body.password) return send(res, 400, { code: 'auth/invalid-credential' });
      data.delete(u.uid);
      // Comme la vraie suppression : les liens deviennent des pierres tombales, les fichiers disparaissent.
      for (const [id, sh] of shares) if (sh.owner === u.uid) shares.set(id, { owner: u.uid, revoque: true, t: ++clock });
      for (const k of [...fichiers.keys()]) if (k.startsWith(`${u.uid}/`)) fichiers.delete(k);
      users.delete(body.email);
      return send(res, 200, {});
    }
    // Lien parent : lisible par qui a l'identifiant, écrit et effacé par le seul compte qui l'a créé
    case '/share': {
      const sh = shares.get(url.searchParams.get('id'));
      return send(res, 200, { doc: sh && !sh.revoque ? { v: sh.v, iv: sh.iv, salt: sh.salt, t: sh.t } : null });
    }
    case '/share-list': return send(res, 200, { ids: [...shares].filter(([, sh]) => sh.owner === url.searchParams.get('owner') && !sh.revoque).map(([id]) => id) });
    case '/share-put': {
      const prev = shares.get(body.id);
      // Comme les règles Firestore : un lien coupé (pierre tombale) ne se rouvre jamais (remarque M2 du contrôle de la n° 98).
      if (prev && (prev.owner !== body.owner || prev.revoque)) return send(res, 403, { code: 'permission-denied' });
      shares.set(body.id, { owner: body.owner, v: body.v, iv: body.iv, salt: body.salt, t: ++clock });
      return send(res, 200, {});
    }
    case '/share-delete': {
      const prev = shares.get(body.id);
      if (prev && prev.owner !== body.owner) return send(res, 403, { code: 'permission-denied' });
      if (prev) shares.set(body.id, { owner: body.owner, revoque: true, t: ++clock });
      return send(res, 200, {});
    }
    // T-155 : coffre de documents (fichiers déjà chiffrés par l'app), comme storage.rules : 10 Mo en clair au plus.
    case '/file-put': {
      if (!/^[0-9a-z]{6,10}-[0-9a-z]{16}$/.test(body.id ?? '')) return send(res, 403, { code: 'storage/unauthorized' });
      if (Buffer.from(body.data ?? '', 'base64').length > 10 * 1024 * 1024 + 4100 + 29) return send(res, 403, { code: 'storage/unauthorized' });
      fichiers.set(`${body.uid}/${body.id}`, body.data);
      return send(res, 200, {});
    }
    case '/file-get': return send(res, 200, { data: fichiers.get(`${url.searchParams.get('uid')}/${url.searchParams.get('id')}`) ?? null });
    case '/file-delete': { fichiers.delete(`${body.uid}/${body.id}`); return send(res, 200, {}); }
    case '/file-list': {
      const p = `${url.searchParams.get('uid')}/`;
      return send(res, 200, { ids: [...fichiers.keys()].filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)) });
    }
    case '/write': {
      const m = data.get(body.uid) ?? new Map();
      data.set(body.uid, m);
      for (const d of body.docs) m.set(`${d.s}~${d.k}`, { ...d, t: ++clock, d: body.d });
      // T-148 : trace de chaque écriture (sans contenu) dans .robot/faux-service.log, pour qu'un parcours rouge dise qui a écrit quoi.
      console.log(`write ${body.d ?? '?'} ${body.docs.map((d) => `${d.s}~${d.k}@${m.get(`${d.s}~${d.k}`).t}${d.v && d.v.includes('"sante"') ? '+bloc' : ''}`).join(' ')}`);
      return send(res, 200, {});
    }
    // T-121 : coffre créé seulement s'il n'existe pas ; remplacement seulement si le document n'a pas changé
    case '/creer-coffre': {
      const m = data.get(body.uid) ?? new Map();
      data.set(body.uid, m);
      const cur = m.get('kv~coffre');
      if (cur && cur.v) return send(res, 200, { v: cur.v });
      m.set('kv~coffre', { s: 'kv', k: 'coffre', v: body.v, t: ++clock, d: body.d });
      return send(res, 200, { v: body.v });
    }
    case '/remplacer-si': {
      const m = data.get(body.uid) ?? new Map();
      let n = 0;
      for (const d of body.docs) {
        const cur = m.get(`${d.s}~${d.k}`);
        if (!cur || cur.t !== d.t) continue;
        m.set(`${d.s}~${d.k}`, { s: d.s, k: d.k, v: d.v, t: ++clock, d: body.d });
        n++;
      }
      console.log(`remplacer-si ${body.d ?? '?'} ${n}/${body.docs.length}`);
      return send(res, 200, { n });
    }
    // T-125 : copie scellée (comme functions/sequestre.js, avec la clé du faux KMS)
    case '/sequestre-cle': return send(res, 200, { pem: kms.publicKey.export({ type: 'spki', format: 'pem' }) });
    case '/sequestre-demander': {
      const cur = demandes.get(body.uid);
      if (cur && !cur.annulee && !cur.ouverte) return send(res, 200, { pret: cur.pret });
      const pret = Date.now() + DELAI;
      demandes.set(body.uid, { pret, ouverte: false, annulee: false });
      return send(res, 200, { pret });
    }
    case '/sequestre-etat': {
      const cur = demandes.get(body.uid);
      return send(res, 200, { pret: cur && !cur.annulee && !cur.ouverte ? cur.pret : null });
    }
    case '/sequestre-annuler': { const cur = demandes.get(body.uid); if (cur) cur.annulee = true; return send(res, 200, {}); }
    case '/sequestre-ouvrir': {
      const cur = demandes.get(body.uid);
      if (!cur || cur.annulee || cur.ouverte || Date.now() < cur.pret) return send(res, 400, { code: 'failed-precondition' });
      const doc = (data.get(body.uid) ?? new Map()).get('kv~sequestre');
      if (!doc?.v) return send(res, 400, { code: 'failed-precondition' });
      const v = JSON.parse(doc.v).v;
      const contenu = JSON.parse(privateDecrypt({ key: kms.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(v.c, 'base64url')).toString('utf8'));
      if (contenu.u !== body.uid || contenu.c !== v.coffre) return send(res, 403, { code: 'permission-denied' });
      cur.ouverte = true;
      return send(res, 200, contenu);
    }
    // Pour les tests : contenu d'un compte, tel qu'il est en ligne
    case '/dump': return send(res, 200, { docs: [...(data.get(url.searchParams.get('uid')) ?? new Map()).values()] });
    case '/docs': {
      const since = Number(url.searchParams.get('since'));
      const m = data.get(url.searchParams.get('uid')) ?? new Map();
      return send(res, 200, { docs: [...m.values()].filter((d) => d.t > since) });
    }
    case '/reset-all': {
      console.log('reset-all');
      users.clear();
      data.clear();
      shares.clear();
      fichiers.clear();
      return send(res, 200, {});
    }
    case '/stats': {
      const out = {};
      for (const [uid, m] of data) out[uid] = { total: m.size, live: [...m.values()].filter((d) => d.v !== null).length };
      return send(res, 200, out);
    }
    default: return send(res, 404, {});
  }
}).listen(port, () => console.log(`faux service en ligne sur http://localhost:${port}`));
