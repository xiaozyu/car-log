// 網頁：先連網，斷線才用快取（改版馬上生效）；地圖檔：先用快取
const C = 'life-v3', SHELL = ['./', './manifest.json', './icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('life-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const keep = r => { if (r.ok) { const x = r.clone(); caches.open(C).then(c => c.put(e.request, x)); } return r; };
  if (u.hostname === 'cdn.jsdelivr.net') e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
  else if (u.origin === location.origin) e.respondWith(fetch(u.href, { cache: 'no-cache' }).then(keep).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
