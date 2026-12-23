const CACHE_NAME = "psiquia-pwa-v5";
const OFFLINE_URL = "/offline";
const SHELL_ASSETS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/images/icons/icon-192.png",
  "/images/icons/icon-512.png",
  "/images/icons/icon-maskable-512.png",
  "/images/icons/apple-touch-icon.png",
  "/images/icons/psiquia-icon.png",
  "/images/icons/icon-192.svg",
];

const IS_LOCALHOST = self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API routes, auth endpoints, or sensitive export responses
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/entrar") || url.pathname.startsWith("/auth")) {
    return;
  }

  // On localhost (next dev), NEVER cache /_next/static/ chunks because dev bundles are unhashed
  if (IS_LOCALHOST && url.pathname.startsWith("/_next/")) {
    return;
  }

  // Static Next.js production assets & icons: cache-first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/images/icons/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Authenticated app pages (/painel, /consultas, /pacientes, ...) are NEVER cached.
  // CacheStorage is shared by every account in this browser profile, so storing rendered
  // HTML would serve the previous user's clinical data after a logout or on a shared
  // machine. They stay network-only and fall back to the offline page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL).then((cached) => cached || Response.error())),
    );
  }
});

// Logout must not leave the previous account's shell behind.
self.addEventListener("message", (event) => {
  if (event.data === "psiquia:clear-caches") {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))));
  }
});
