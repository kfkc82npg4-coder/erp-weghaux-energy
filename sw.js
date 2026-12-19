/* WEGHAUX ENERGY ERP — service worker
   Estratégia network-first para a página: atualização publicada aparece
   rápido e ninguém fica preso em versão velha. Arquivos estáticos do
   próprio site e os scripts CDN essenciais (supabase-js, pdf.js, os
   leitores de planilha/Word e o gerador de Excel do romaneio) são guardados como reserva para a
   consulta offline abrir sem internet.
   Respostas da API do Supabase e qualquer outra requisição de dados
   NUNCA são cacheadas aqui: dado autenticado só existe no retrato
   local sanitizado que o próprio app grava (sem preços/assinaturas),
   nunca em cache de rede. */
"use strict";

/* Mantenha APP_VERSION igual ao APP_VERSION do index.html.
   O nome do cache muda a cada versão, forçando a atualização
   e apagando o cache da versão anterior na ativação. */
var APP_VERSION = "1.9.11";
var CACHE = "weghaux-erp-v" + APP_VERSION;
var STATIC_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./weghaux-logo.png"
];
/* Scripts públicos e fixos de CDN usados pelo index.html. Só estes
   endereços exatos entram no cache (stale-while-revalidate). */
var CDN_SCRIPTS = [
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) {
        return cache.addAll(STATIC_FILES).then(function () {
          // CDN é reserva offline: se um script falhar agora, ele é
          // cacheado no primeiro uso online (fetch abaixo).
          return Promise.all(CDN_SCRIPTS.map(function (url) {
            return cache.add(url).catch(function () { /* tenta depois */ });
          }));
        });
      })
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

  // Scripts CDN conhecidos: cache-first com atualização em segundo
  // plano (stale-while-revalidate). Sem internet, usa o guardado.
  if (CDN_SCRIPTS.indexOf(url.href) !== -1) {
    event.respondWith(
      caches.open(CACHE).then(function (cache) {
        return cache.match(req, { ignoreSearch: true }).then(function (cached) {
          var network = fetch(req).then(function (res) {
            if (res && (res.ok || res.type === "opaque")) {
              cache.put(req, res.clone()).catch(function () {});
            }
            return res;
          }).catch(function () { return cached; });
          return cached || network;
        });
      })
    );
    return;
  }

  // Qualquer outra origem (API do Supabase, OCR etc.): rede direto,
  // sem cache — dado autenticado nunca fica em cache de rede.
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
