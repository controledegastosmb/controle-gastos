// Controle de Gastos — app offline/rápido (PWA)
// Estratégia: rede primeiro (sempre pega a versão nova), cópia local se a internet falhar.
const CACHE = "gastos-mb-v3";
const ARQUIVOS = ["./", "index.html", "css/style.css", "js/config.js", "js/app.js", "js/modulos.js",
                  "manifest.json", "img/logo.svg", "img/icone-192.png", "img/icone-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // dados do Supabase nunca vão para o cache
  if (url.hostname.endsWith("supabase.co")) return;
  e.respondWith(
    fetch(req).then((resp) => {
      if (resp.ok && (url.origin === location.origin || url.hostname === "cdn.jsdelivr.net")) {
        const copia = resp.clone();
        caches.open(CACHE).then((c) => c.put(req, copia));
      }
      return resp;
    }).catch(() => caches.match(req).then((r) => r || caches.match("index.html")))
  );
});
