// Mr. Pasto – funcionamento sem internet.
// Guarda só os arquivos do próprio app. Chamadas ao banco (Supabase) nunca passam por aqui.
const CACHE = "mrpasto-v3";
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "index.html", "config.js", "manifest.webmanifest"]).catch(() => null)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("mrpasto-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;                    // banco e outros: sempre direto
  // A página e o config.js são sempre conferidos no servidor (evita abrir uma página velha que
  // aponta para arquivos que não existem mais). Os demais: rede primeiro; sem internet ou se o
  // servidor não tiver mais o arquivo, usa a cópia guardada.
  const conferir = r.mode === "navigate" || u.pathname.endsWith("/config.js") || u.pathname.endsWith("/index.html");
  e.respondWith(fetch(conferir ? new Request(r, { cache: "no-cache" }) : r).then(resp => {
    if (resp && resp.ok) { const cp = resp.clone(); caches.open(CACHE).then(c => c.put(r, cp)); return resp; }
    return caches.match(r).then(m => m || resp);
  }).catch(() => caches.match(r).then(m => m || (r.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});
