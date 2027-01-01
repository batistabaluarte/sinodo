/* SINODO: cópia leve guardada no celular, para abrir como aplicativo
   instalado e continuar abrindo sem internet.
   TODA PUBLICAÇÃO FUTURA: atualize junto o número do CACHE e a
   lista NOVIDADES abaixo, em português claro e curto, e envie este
   arquivo junto. O balão "Nova versão disponível" pergunta as
   novidades a este service worker novo que está aguardando, então
   o texto acompanha a versão certa mesmo com publicações seguidas. */
const CACHE = "sinodo-v49-2027-01-01-novidades-balao";
const NOVIDADES = [
  "Patrimônio com número de identificação: já tem, gerar automaticamente ou deixar sem numeração.",
  "Foto do item no Patrimônio.",
  "Correção da atualização de versão."
];
const ARQUIVOS = ["./", "index.html", "style.css", "app.js", "config.js",
  "icon.svg", "icon-192.png", "icon-512.png", "icon-maskable-512.png",
  "apple-touch-icon.png", "manifest.webmanifest",
  "podcast-exemplo-1.mp3", "podcast-exemplo-2.mp3",
  "podcast-exemplo-3.mp4"];
self.addEventListener("install", e => {
  /* Sem skipWaiting automático: a versão nova fica aguardando e o
     aplicativo mostra o balão "Nova versão disponível". Só ativa
     quando a pessoa toca em Atualizar agora (mensagem abaixo).
     Na primeira instalação não há versão anterior, então ativa
     normalmente ao terminar de instalar. */
  /* cache "reload": busca cada arquivo direto no servidor, sem
     reaproveitar o cache HTTP do navegador. Sem isso, duas
     publicações seguidas faziam a versão nova guardar os arquivos
     da anterior e o aparelho "atualizava" para a versão velha. */
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(
    ARQUIVOS.map(a => new Request(a, { cache: "reload" })))));
});
self.addEventListener("message", e => {
  const tipo = e.data && e.data.type;
  if (tipo === "NOVIDADES_VERSAO") {
    const porta = e.ports && e.ports[0];
    if (porta) porta.postMessage({ type: "NOVIDADES_VERSAO",
      versao: CACHE, novidades: NOVIDADES });
    return;
  }
  if (tipo === "SKIP_WAITING" || tipo === "ATUALIZAR_AGORA") {
    /* Limpa caches antigos antes de ativar; dados locais, sessão e
       banco não são tocados (só Cache Storage de arquivos do app). */
    e.waitUntil(caches.keys()
      .then(chaves => Promise.all(
        chaves.filter(c => c !== CACHE).map(c => caches.delete(c))))
      .then(() => self.skipWaiting()));
  }
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(chaves =>
    Promise.all(chaves.filter(c => c !== CACHE).map(c => caches.delete(c)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  /* Arquivos do aplicativo sempre revalidados no servidor
     ("no-cache"), para o recarregamento depois de atualizar
     nunca pegar app.js/index guardados no cache HTTP. */
  const pedido = /\.(?:html|js|css|webmanifest)$/.test(url.pathname)
    ? new Request(e.request, { cache: "no-cache" }) : e.request;
  e.respondWith(fetch(pedido).then(resposta => {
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
