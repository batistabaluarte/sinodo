/* SINODO: cópia leve guardada no celular, para abrir como aplicativo
   instalado e continuar abrindo sem internet. Para publicar versão
   nova, troque o número no nome do cache e envie este arquivo junto. */
const CACHE = "sinodo-v17-2026-12-30-registro-membro-instalavel";
const ARQUIVOS = ["./", "index.html", "style.css", "app.js", "config.js",
  "icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-512.png",
  "apple-touch-icon.png", "manifest.webmanifest"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(chaves =>
    Promise.all(chaves.filter(c => c !== CACHE).map(c => caches.delete(c)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(resposta => {
    if (resposta.ok) {
      const copia = resposta.clone();
      caches.open(CACHE).then(c => c.put(e.request, copia));
    }
    return resposta;
  }).catch(async () => {
    const guardado = await caches.match(e.request, { ignoreSearch: true });
    if (guardado) return guardado;
    if (e.request.mode === "navigate") {
      return (await caches.match("index.html")) || (await caches.match("./"));
    }
    return Response.error();
  }));
});
