const CACHE_NAME = "fondo-costa-v21";
const PMTILES_CACHE_NAME = "fondo-costa-pmtiles-v21";
const OFFLINE_PACK_CACHE_NAME = "fondo-costa-offline-pack-v1";
const VALID_CACHES = [CACHE_NAME, PMTILES_CACHE_NAME, OFFLINE_PACK_CACHE_NAME];
const MAX_PMTILES_RANGE_ENTRIES = 1500;
const MAX_PMTILES_RANGE_BYTES = 1024 * 1024;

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
      Promise.all(keys.filter((k) => !VALID_CACHES.includes(k)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

async function handleStandardGet(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  return fetch(request);
}

function cleanAssetUrl(url) {
  return `${url.origin}${url.pathname}`;
}

function parseClosedRange(rangeHeader) {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d+)-(\d+)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) {
    return null;
  }
  const length = end - start + 1;
  if (length <= 0 || length > MAX_PMTILES_RANGE_BYTES) return null;
  return { start, end, length };
}

function buildRangeCacheKey(cleanUrl, start, end) {
  return `${cleanUrl}?__pm_range=${start}-${end}`;
}

async function buildRangeResponse(sourceResponse, start, requestedEnd) {
  const blob = await sourceResponse.blob();
  const size = blob.size;
  if (size <= 0 || start >= size || requestedEnd < start) {
    return new Response(null, {
      status: 416,
      statusText: "Range Not Satisfiable",
      headers: { "Content-Range": `bytes */${size}` }
    });
  }
  const end = Math.min(requestedEnd, size - 1);
  const sliced = blob.slice(start, end + 1);
  const headers = new Headers();
  headers.set("Content-Type", sourceResponse.headers.get("Content-Type") || "application/octet-stream");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  const etag = sourceResponse.headers.get("ETag");
  if (etag) headers.set("ETag", etag);
  const cacheControl = sourceResponse.headers.get("Cache-Control");
  if (cacheControl) headers.set("Cache-Control", cacheControl);
  const expires = sourceResponse.headers.get("Expires");
  if (expires) headers.set("Expires", expires);
  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers
  });
}

async function toPartialResponse(cachedResp) {
  const buf = await cachedResp.arrayBuffer();
  if (!buf.byteLength) return null;
  const headers = new Headers();
  headers.set("Content-Type", cachedResp.headers.get("Content-Type") || "application/octet-stream");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Length", String(buf.byteLength));
  const contentRange = cachedResp.headers.get("X-PM-Content-Range");
  if (contentRange) headers.set("Content-Range", contentRange);
  const etag = cachedResp.headers.get("ETag");
  if (etag) headers.set("ETag", etag);
  const cacheControl = cachedResp.headers.get("Cache-Control");
  if (cacheControl) headers.set("Cache-Control", cacheControl);
  const expires = cachedResp.headers.get("Expires");
  if (expires) headers.set("Expires", expires);
  return new Response(buf, {
    status: 206,
    statusText: "Partial Content",
    headers
  });
}

async function purgeArchiveRanges(cache, archivePrefix) {
  const keys = await cache.keys();
  await Promise.all(
    keys.filter((k) => k.url.startsWith(archivePrefix)).map((k) => cache.delete(k))
  );
}

async function prunePmtilesCache(cache) {
  const keys = await cache.keys();
  let excess = keys.length - MAX_PMTILES_RANGE_ENTRIES;
  if (excess <= 0) return;
  for (const k of keys) {
    if (excess <= 0) break;
    if (k.url.includes("?__pm_range=0-")) continue;
    await cache.delete(k);
    excess--;
  }
}

async function storeRangeSlice(cache, cleanUrl, rangeKey, networkResp, expectedLength) {
  try {
    const buf = await networkResp.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > expectedLength) return;

    const etag = networkResp.headers.get("ETag");
    const strongEtag = etag && !etag.startsWith("W/") ? etag : null;
    if (strongEtag) {
      const headerKey = buildRangeCacheKey(cleanUrl, 0, 16383);
      const cachedHeader = await cache.match(headerKey);
      const cachedEtag = cachedHeader ? cachedHeader.headers.get("ETag") : null;
      if (cachedEtag && !cachedEtag.startsWith("W/") && cachedEtag !== strongEtag) {
        await purgeArchiveRanges(cache, `${cleanUrl}?__pm_range=`);
      }
    }

    const headers = new Headers();
    headers.set("Content-Type", networkResp.headers.get("Content-Type") || "application/octet-stream");
    headers.set("Content-Length", String(buf.byteLength));
    const contentRange = networkResp.headers.get("Content-Range");
    if (contentRange) headers.set("X-PM-Content-Range", contentRange);
    if (etag) headers.set("ETag", etag);
    const cacheControl = networkResp.headers.get("Cache-Control");
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    const expires = networkResp.headers.get("Expires");
    if (expires) headers.set("Expires", expires);

    await cache.put(
      rangeKey,
      new Response(buf, { status: 200, statusText: "OK", headers })
    );
    await prunePmtilesCache(cache);
  } catch {
    // QuotaExceededError u otro fallo de almacenamiento: degradar sin romper la red
  }
}

async function handlePmtilesRange(event, request, cleanUrl, range) {
  const offlinePack = await caches.open(OFFLINE_PACK_CACHE_NAME);
  const fullAsset = await offlinePack.match(cleanUrl);
  if (fullAsset) {
    return buildRangeResponse(fullAsset, range.start, range.end);
  }

  const rangeCache = await caches.open(PMTILES_CACHE_NAME);
  const rangeKey = buildRangeCacheKey(cleanUrl, range.start, range.end);
  const bypassCache = request.cache === "reload";

  if (!bypassCache) {
    const cached = await rangeCache.match(rangeKey);
    if (cached) {
      const partial = await toPartialResponse(cached);
      if (partial) return partial;
    }
  }

  try {
    const networkResp = await fetch(request);
    if (networkResp.status === 206) {
      const copy = networkResp.clone();
      event.waitUntil(storeRangeSlice(rangeCache, cleanUrl, rangeKey, copy, range.length));
    } else if (networkResp.status === 416) {
      event.waitUntil(rangeCache.delete(rangeKey).catch(() => {}));
    }
    return networkResp;
  } catch (err) {
    if (bypassCache) {
      const fallback = await rangeCache.match(rangeKey);
      if (fallback) {
        const partial = await toPartialResponse(fallback);
        if (partial) return partial;
      }
    }
    throw err;
  }
}

async function handlePmtilesFullGet(request, cleanUrl) {
  const offlinePack = await caches.open(OFFLINE_PACK_CACHE_NAME);
  const fullAsset = await offlinePack.match(cleanUrl);
  if (fullAsset) return fullAsset;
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

  if (req.method !== "GET") return;

  if (url.pathname.toLowerCase().endsWith(".pmtiles")) {
    if (req.cache === "no-store") return;
    const cleanUrl = cleanAssetUrl(url);
    const rangeHeader = req.headers.get("range");
    if (rangeHeader) {
      const range = parseClosedRange(rangeHeader);
      if (range) {
        event.respondWith(handlePmtilesRange(event, req, cleanUrl, range));
      }
      return;
    }
    event.respondWith(handlePmtilesFullGet(req, cleanUrl));
    return;
  }

  if (req.headers.has("range")) return;

  event.respondWith(handleStandardGet(req));
});
