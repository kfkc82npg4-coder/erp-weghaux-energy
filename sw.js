/* WEGHAUX ENERGY ERP — service worker
   Estratégia network-first para a página: atualização publicada aparece
   rápido e ninguém fica preso em versão velha. Só arquivos estáticos
   do próprio site são guardados como reserva offline. Respostas da
   API do Supabase, CDNs e qualquer requisição de outra origem NUNCA
   são cacheadas (dados autenticados não ficam no aparelho). */
"use strict";

/* Mantenha APP_VERSION igual ao APP_VERSION do index.html.
   O nome do cache muda a cada versão, forçando a atualização
   e apagando o cache da versão anterior na ativação. */
var APP_VERSION = "1.2.1";
var CACHE = "weghaux-erp-v" + APP_VERSION;
var STATIC_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./weghaux-logo.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(STATIC_FILES); })
      .then(function () { return self.skipWaiting(); })
      .catch(function () { /* instalação do PWA é opcional */ })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url = new URL(req.url);
  // Outra origem (Supabase, CDN do supabase-js/pdf.js): rede direto, sem cache.
  if (url.origin !== self.location.origin) return;

  var isPage = req.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("/index.html");

  if (isPage) {
    // Network-first: busca a versão mais nova; cache só como reserva offline.
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put("./index.html", copy); });
        }
        return res;
      }).catch(function () {
        return caches.match("./index.html", { ignoreSearch: true });
      })
    );
    return;
  }

  // Estáticos do próprio site (manifest, ícones, logo): rede primeiro,
  // com reserva em cache para abrir rápido/offline.
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true });
    })
  );
});
