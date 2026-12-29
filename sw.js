const CACHE = "sinodo-v15-2026-12-29-pastor-devocional-ficha-pdf-senha";
const ARQUIVOS = ["./", "index.html", "style.css", "app.js", "config.js", "icon.svg", "manifest.webmanifest"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(chaves =>
    Promise.all(chaves.filter(c => c !== CACHE).map(c => caches.delete(c)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then(resposta => {
    const copia = resposta.clone();
    caches.open(CACHE).then(c => c.put(e.request, copia));
    return resposta;
  }).catch(() => caches.match(e.request)));
});
