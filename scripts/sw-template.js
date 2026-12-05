// Service worker d’Arvela (version de travail). Caches préfixés « pam- ».
// La base Claude Code est servie sous /cc/ sur la même origine : on n'y touche jamais.
const VERSION = '__VERSION__';
const CACHE = 'pam-' + VERSION;
const ASSETS = __ASSETS__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('pam-') && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'pam-skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // La base enregistrée sous /cc/ a son propre service worker
  if (url.pathname.startsWith(scope.pathname + 'cc/')) return;
  // Vidéos : lues par morceaux (requêtes « Range », réponses 206 que le cache refuse) et trop lourdes pour le hors ligne :
  // le navigateur les charge directement, sans passer par ce service worker.
  if (url.pathname.startsWith(scope.pathname + 'videos/')) return;
  // Lien reçu par e-mail (nouveau mot de passe) : toujours la dernière version du site, pour que la page existe.
  if (req.mode === 'navigate' && url.searchParams.has('oobCode')) {
    event.respondWith(fetch(req).catch(() => caches.open(CACHE).then((c) => c.match('./')).then((r) => r || Response.error())));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE).then((c) => c.match('./').then((r) => r || fetch(req)))
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') c.put(req, res.clone());
        return res;
      }))
    )
  );
});

// T-049 : rappels d'arrivée et de départ. Le serveur envoie un message de données (Firebase Cloud Messaging) sans prénom : jour, heure
// prévue, titre et texte. Une notification est toujours affichée (iOS l'exige pour chaque message reçu). Une notification par
// plage : la même étiquette remplace l'ancienne au lieu de l'empiler.
self.addEventListener('push', (event) => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch { m = {}; }
  const d = (m && m.data) || m || {};
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(d.jour || '') ? d.jour : '';
  const h = /^\d{4}$/.test(d.h || '') ? d.h : '';
  const type = d.type === 'arrivee' ? 'arrivee' : 'depart';
  const titre = typeof d.titre === 'string' && d.titre ? d.titre.slice(0, 80) : 'Arvela';
  const corps = typeof d.corps === 'string' ? d.corps.slice(0, 160) : '';
  const url = new URL(jour && h ? `./?rappel=${type}&j=${jour}&h=${h}` : './', self.registration.scope).href;
  event.waitUntil(Promise.all([
    self.registration.showNotification(titre, {
      body: corps,
      tag: jour && h ? `rappel-${type}-${jour}-${h}` : 'rappel-essai',
      icon: new URL('./icons/icon-192.png', self.registration.scope).href,
      badge: new URL('./icons/icon-192.png', self.registration.scope).href,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: { url },
    }),
    self.navigator && 'setAppBadge' in self.navigator ? self.navigator.setAppBadge(1).catch(() => {}) : Promise.resolve(),
  ]));
});

// Toucher la notification : Arvela s'ouvre (ou revient au premier plan) sur l'écran Aujourd'hui, au pointage visé.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const f = fenetres.find((c) => c.url.startsWith(self.registration.scope));
    if (f) {
      await f.focus().catch(() => {});
      f.postMessage({ type: 'rappel', url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
