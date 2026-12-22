// 網頁：先連網，斷線才用快取（改版馬上生效）；地圖檔：先用快取
const C = 'life-v33', SHELL = ['./', './manifest.json', './icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('life-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // 相簿／行車紀錄器「分享 → 生活台」：檔案先存起來，再打開檢舉頁
  if (e.request.method === 'POST' && u.origin === location.origin && u.searchParams.get('share') === '1') {
    e.respondWith((async () => { try { const fd = await e.request.formData(), c = await caches.open('life-share');
      for (const k of await c.keys()) await c.delete(k);
      let i = 0; for (const f of fd.getAll('media')) if (f && f.size) await c.put('./__share/' + (i++), new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'file'), 'x-mod': String(f.lastModified || '') } }));
    } catch (err) {} return Response.redirect('./?share=1', 303); })());
    return;
  }
  if (e.request.method !== 'GET') return;
  const keep = r => { if (r.ok) { const x = r.clone(); caches.open(C).then(c => c.put(e.request, x)); } return r; };
  if (u.hostname === 'cdn.jsdelivr.net') e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
  else if (u.origin === location.origin && !u.pathname.includes('/stock/')) e.respondWith(fetch(u.href, { cache: 'no-cache' }).then(keep).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
// 點股票通知：回到開著的生活台，沒開就開一個
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || './#stock';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const w = l.find(c => c.url.includes('/life/')); return w ? w.navigate(url).then(c => (c || w).focus()) : clients.openWindow(url); }));
});
