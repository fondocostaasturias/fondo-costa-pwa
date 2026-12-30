const CACHE_NAME = "fondo-costa-v18";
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
  "./data/toponimos-costa.json",
  "./data/asturias.pmtiles",
  "./data/asturias-detalle-costa.pmtiles"
];

// PMTiles de relieve 3D y curvas: NO se precachean en modo Fondos;
// se cachean bajo demanda la primera vez que se entra en modo 3D con soporte Range 206 offline.
const ON_DEMAND_PMTILES_SUFFIXES = [
  "/data/asturias-terrain-dem.pmtiles",
  "/data/asturias-contours.pmtiles"
];

const inflightOnDemandCache = new Map();

function isOnDemandPmtiles(pathname) {
  return ON_DEMAND_PMTILES_SUFFIXES.some((suffix) => pathname.endsWith(suffix));
}

function cleanAssetUrl(rawUrl) {
  const u = new URL(rawUrl);
  u.search = "";
  u.hash = "";
  return u.href;
}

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

async function buildRangeResponse(sourceResponse, rangeHeader) {
  const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return sourceResponse;

  const blob = await sourceResponse.blob();
  const size = blob.size;
  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;

  if (Number.isNaN(start) || Number.isNaN(requestedEnd) || start >= size || start > requestedEnd) {
    return new Response(null, {
      status: 416,
      statusText: "Range Not Satisfiable",
      headers: {
        "Content-Range": `bytes */${size}`
      }
    });
  }

  const end = Math.min(requestedEnd, size - 1);
  const sliced = blob.slice(start, end + 1);
  const headers = new Headers();
  headers.set("Content-Type", sourceResponse.headers.get("Content-Type") || "application/octet-stream");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));

  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers
  });
}

function cacheOnDemandFullAsset(assetUrl) {
  if (inflightOnDemandCache.has(assetUrl)) {
    return inflightOnDemandCache.get(assetUrl);
  }

  const job = (async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      const existing = await cache.match(assetUrl);
      if (existing) return;

      const fullResp = await fetch(assetUrl, { cache: "no-store" });
      if (fullResp && fullResp.status === 200) {
        await cache.put(assetUrl, fullResp);
      }
    } catch {
      // Silencioso en caso de pérdida de conexión; se reintentará en el próximo acceso online
    } finally {
      inflightOnDemandCache.delete(assetUrl);
    }
  })();

  inflightOnDemandCache.set(assetUrl, job);
  return job;
}

async function handleRangeRequest(event, request, rangeHeader, pathname) {
  const assetUrl = cleanAssetUrl(request.url);
  const cached = await caches.match(assetUrl);
  if (cached) {
    return buildRangeResponse(cached, rangeHeader);
  }

  // Si es un PMTiles 3D bajo demanda, cacheamos el archivo completo en segundo plano
  // mientras servimos este Range de red inmediatamente para respuesta instantánea.
  if (isOnDemandPmtiles(pathname)) {
    event.waitUntil(cacheOnDemandFullAsset(assetUrl));
  }

  const networkResp = await fetch(request);
  if (networkResp.status === 200) {
    if (isOnDemandPmtiles(pathname)) {
      const copy = networkResp.clone();
      event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.put(assetUrl, copy)).catch(() => {})
      );
    }
    return buildRangeResponse(networkResp, rangeHeader);
  }
  return networkResp;
}

async function handleStandardGet(event, request, pathname) {
  const assetUrl = cleanAssetUrl(request.url);
  const cached = await caches.match(isOnDemandPmtiles(pathname) ? assetUrl : request);
  if (cached) return cached;

  const networkResp = await fetch(request);
  if (isOnDemandPmtiles(pathname) && networkResp && networkResp.status === 200) {
    const copy = networkResp.clone();
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => cache.put(assetUrl, copy)).catch(() => {})
    );
  }
  return networkResp;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    if (url.protocol === "http:" || url.protocol === "https:") {
      event.respondWith(Response.error());
    }
    return;
  }

  if (event.request.method !== "GET") return;

  const rangeHeader = event.request.headers.get("range");
  if (rangeHeader) {
    event.respondWith(handleRangeRequest(event, event.request, rangeHeader, url.pathname));
    return;
  }

  event.respondWith(handleStandardGet(event, event.request, url.pathname));
});
