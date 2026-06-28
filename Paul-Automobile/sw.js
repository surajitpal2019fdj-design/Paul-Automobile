const CACHE_NAME = "paul-automobile-pwa-v10";
const CORE_ASSETS = [
    "./",
    "./index.html",
    "./home.html",
    "./billing.html",
    "./new_index.html",
    "./parts_finder.html",
    "./key_customer.html",
    "./pro_tools.html",
    "./developer_options.html",
    "./admin.html",
    "./user_manual.html",
    "./manifest.webmanifest",
    "./pwa.js",
    "./entry-animations.css",
    "./entry-animations.js",
    "./premium-crm.css",
    "./premium-crm.js",
    "./app-core.js",
    "./billing-pro.js",
    "./inventory-pro.js",
    "./inventory-import.js",
    "./icons/icon-192.svg",
    "./icons/icon-512.svg"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys
                .filter((key) => key !== CACHE_NAME)
                .map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;

    const url = new URL(request.url);
    if (!["http:", "https:"].includes(url.protocol)) return;
    if (url.hostname.includes("firebaseio.com")) return;

    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    return response;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match("./index.html")))
        );
        return;
    }

    event.respondWith(
        caches.match(request).then((cached) => {
            if (cached) return cached;
            return fetch(request).then((response) => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                }
                return response;
            });
        })
    );
});
