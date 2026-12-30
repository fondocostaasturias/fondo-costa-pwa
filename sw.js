const CACHE_NAME = "fondo-costa-v20";
const ASSETS = [
  "./",
  "./index.html",
  "./ATTRIBUTION.md",
  "./LICENSE",
  "./manifest.webmanifest",
  "./css/style.css",
  "./js/tide.js",
  "./js/viewer-3d.js",
  "./js/app.js",
  "./icons/icon.svg",
  "./vendor/maplibre-gl.js",
  "./vendor/maplibre-gl.css",
  "./vendor/pmtiles.js",
  "./data/asturias-fondos.geojson",
  "./data/asturias-rias.geojson",
  "./data/toponimos-costa.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

async function handleStandardGet(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (url.protocol === "http:" || url.protocol === "https:") {
      event.respondWith(Response.error());
    }
    return;
  }

  // Dejar pasar intactas peticiones no-GET, Range y archivos .pmtiles
  // sin interceptarlas ni cachearlas a medias.
  if (
    req.method !== "GET" ||
    req.headers.has("range") ||
    url.pathname.toLowerCase().endsWith(".pmtiles")
  ) {
    return;
  }

  event.respondWith(handleStandardGet(req));
});
