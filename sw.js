var CACHE = "tartan-v5";

var CORE_ASSETS = [
    "./",
    "./index.html",
    "./manifest.json",
    "./css/styles.css",
    "./js/data.js",
    "./js/prng.js",
    "./js/utils.js",
    "./js/parser.js",
    "./js/generator.js",
    "./js/renderer.js",
    "./js/ui.js"
];

var OPTIONAL_ASSETS = [
    "./assets/icon.png",
    "./assets/og-image.png",
    "./assets/favicon.svg",
    "./assets/favicon.ico",
    "./assets/favicon-16x16.png",
    "./assets/favicon-32x32.png",
    "./assets/favicon-120x120.png",
    "./assets/favicon-128x128.png",
    "./assets/favicon-192x192.png",
    "./assets/apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
    e.waitUntil(
        caches.open(CACHE).then(function (cache) {
            OPTIONAL_ASSETS.forEach(function (url) {
                fetch(url).then(function (res) {
                    if (res.ok) cache.put(url, res);
                }).catch(function () {});
            });
            return cache.addAll(CORE_ASSETS);
        })
    );
    self.skipWaiting();
});

self.addEventListener("activate", function (e) {
    e.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(
                keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
                    return caches.delete(k);
                })
            );
        })
    );
    self.clients.claim();
});

self.addEventListener("fetch", function (e) {
    if (!e.request.url.startsWith(self.location.origin)) {
        return;
    }

    e.respondWith(
        caches.match(e.request).then(function (cachedResponse) {
            if (cachedResponse) {
                return cachedResponse;
            }
            return fetch(e.request).then(function (networkResponse) {
                if (networkResponse && networkResponse.status === 200) {
                    var responseClone = networkResponse.clone();
                    caches.open(CACHE).then(function (cache) {
                        cache.put(e.request, responseClone);
                    });
                }
                return networkResponse;
            });
        })
    );
});
