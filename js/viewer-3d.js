(() => {
  "use strict";

  const DEM_SOURCE_ID = "asturias-dem";
  const HILLSHADE_SOURCE_ID = "asturias-dem-hillshade";
  const TIDE_COLOR_SOURCE_ID = "asturias-tide-color";
  const CONTOURS_SOURCE_ID = "asturias-contours";
  const TOPONYMS_SOURCE_ID = "asturias-toponyms-3d";

  const LAYER_TIDE_COLOR = "terrain-3d-color";
  const LAYER_HILLSHADE = "terrain-3d-hillshade";
  const LAYER_CONTOURS_LINE = "terrain-3d-contours-line";
  const LAYER_CONTOURS_LABEL = "terrain-3d-contours-label";
  const LAYER_TOPONYMS_3D = "terrain-3d-toponyms";

  const LAYERS_3D = [
    LAYER_TIDE_COLOR,
    LAYER_HILLSHADE,
    LAYER_CONTOURS_LINE,
    LAYER_CONTOURS_LABEL,
    LAYER_TOPONYMS_3D
  ];

  // Capas 2D que se ocultan al entrar en modo 3D y se restauran intactas al volver a Fondos
  const LAYERS_2D_TO_HIDE = [
    "fondos-fill",
    "fondos-outline",
    "rugosidad-pattern",
    "rugosidad-outline",
    "coastline-line",
    "places-points"
  ];

  const ASTURIAS_BOUNDS = [-7.25, 43.20, -4.35, 43.82];
  const DEM_MIN_ZOOM_3D = 8;
  const DEM_MAX_ZOOM_3D = 14;
  const DEM_TILE_SIZE = 256;
  const COLOR_TILE_SIZE = 256;
  const COLOR_PIXELS = COLOR_TILE_SIZE * COLOR_TILE_SIZE;

  const TERRAIN_EXAGGERATION = 2.2;
  const TARGET_PITCH_3D = 60;
  const MIN_TIDE_M = 0.0;
  const MAX_TIDE_M = 4.5;
  const DEM_TILE_CACHE_LIMIT = 96;
  const CONTOURS_TILE_CACHE_LIMIT = 32;
  const CONTOURS_SOURCE_LAYER = "contours";
  const TIDE_SLIDER_DEBOUNCE_MS = 70;
  const TIDE_LIVE_REFRESH_MS = 60000;
  const SEA_METERS_PER_PX_Z0 = (40075016.686 * Math.cos((43.55 * Math.PI) / 180)) / COLOR_TILE_SIZE;
  const SEA_LIGHT_ALT_RAD = (38 * Math.PI) / 180;
  const SEA_LIGHT_COS = Math.cos(SEA_LIGHT_ALT_RAD);
  const SEA_LIGHT_LX = -SEA_LIGHT_COS * Math.SQRT1_2; // Luz NW 315° (Oeste)
  const SEA_LIGHT_LY = -SEA_LIGHT_COS * Math.SQRT1_2; // Luz NW 315° (Norte)
  const SEA_LIGHT_LZ = Math.sin(SEA_LIGHT_ALT_RAD);
  const SEA_SHADE_GAIN = 10.0;
  const SEA_SURF_RAMP_M = 0.6;
  const SEA_TERRAIN_FACTOR = 3.0;
  const SEA_TERRAIN_TRANSITION_M = 4.0;
  const DEM_VALID_MIN_M = -120.0;
  const DEM_VALID_MAX_M = 3000.0;
  const DEM_SPIKE_MIN_DIFF_M = 120.0;
  const DEM_SPIKE_PREFILTER_M = 90.0;
  const DEM_SPIKE_SPREAD_MULT = 2.5;
  const DEM_ANOMALOUS_TILES_LIMIT = 64;
  const DEM_DECODE_FAIL_REPORT_THRESHOLD = 2;
  const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const textDecoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

  const CONTOUR_BADGES = [
    { id: "contour-lbl--20", text: "-20 m", border: "#60a5fa", fg: "#dbeafe", bg: "rgba(5, 16, 36, 0.88)" },
    { id: "contour-lbl--15", text: "-15 m", border: "#38bdf8", fg: "#e0f2fe", bg: "rgba(6, 20, 42, 0.88)" },
    { id: "contour-lbl--10", text: "-10 m", border: "#22d3ee", fg: "#cffafe", bg: "rgba(6, 24, 44, 0.88)" },
    { id: "contour-lbl--5", text: "-5 m", border: "#7dd3fc", fg: "#e0f2fe", bg: "rgba(7, 22, 42, 0.88)" },
    { id: "contour-lbl--3", text: "-3 m", border: "#5eead4", fg: "#ccfbf1", bg: "rgba(6, 26, 40, 0.88)" },
    { id: "contour-lbl--2", text: "-2 m", border: "#67e8f9", fg: "#ecfeff", bg: "rgba(7, 26, 44, 0.88)" },
    { id: "contour-lbl--1", text: "-1 m", border: "#99f6e4", fg: "#f0fdfa", bg: "rgba(7, 30, 42, 0.88)" },
    { id: "contour-lbl-0", text: "0 m", border: "#ffffff", fg: "#ffffff", bg: "rgba(11, 19, 32, 0.92)" },
    { id: "contour-lbl-1", text: "+1 m", border: "#fde68a", fg: "#fef9c3", bg: "rgba(32, 24, 10, 0.90)" },
    { id: "contour-lbl-2.5", text: "+2,5 m", border: "#fdba74", fg: "#ffedd5", bg: "rgba(38, 22, 10, 0.90)" }
  ];

  const CONTOUR_BADGE_MAP = new Map(CONTOUR_BADGES.map((b) => [b.id, b]));

  // Paleta continua en función de la altura relativa al nivel del agua (rel = elev - marea)
  // [relMeters, R, G, B] — alto contraste entre 0 m y -25 m (somera, veriles y talud)
  const COLOR_STOPS = [
    [-30.0, 12, 34, 68],       // Mar profundo exterior
    [-25.0, 18, 52, 98],       // Base del talud (azul índigo marino)
    [-15.0, 22, 82, 138],      // Talud medio (azul cobalto luminoso)
    [-10.0, 20, 114, 166],     // Veril exterior / caída de plataforma
    [-5.0, 14, 148, 178],      // Veril somero / cantiles sumergidos
    [-2.5, 28, 196, 200],      // Plataforma somera / bajos (turquesa vivo)
    [-1.0, 96, 232, 224],      // Zona somera / bajío inmediato (aguamarina)
    [-0.12, 176, 247, 248],    // Rompiente somera
    [0.0, 236, 252, 255],      // Espuma / línea de agua viva
    [0.12, 198, 166, 114],     // Arena húmeda intermareal
    [1.2, 218, 191, 138],      // Intermareal medio
    [2.8, 226, 206, 162],      // Playa seca / rasa
    [5.5, 174, 160, 138],      // Roca costera / pedrero emergido
    [14.0, 134, 132, 114],     // Acantilado / roca gris
    [40.0, 96, 118, 86],       // Matorral y pradera costera
    [120.0, 72, 98, 70],       // Ladera cantábrica
    [350.0, 62, 84, 64],       // Monte interior
    [900.0, 96, 104, 96],      // Cresta alta
    [2200.0, 158, 162, 160]
  ];

  const TYPE_PRIORITY = {
    Cabo: 1,
    "Ría": 2,
    Puerto: 3,
    Zona: 4,
    Playa: 5,
    Ensenada: 6,
    Villa: 7
  };

  // =========================================================================
  // LUT RGBA PRECALCULADA (Uint32Array) PARA COLOREADO O(1) POR PÍXEL
  // =========================================================================
  const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 0x04;
  const FINE_MIN = -30.0;
  const FINE_MAX = 120.0;
  const FINE_STEP = 0.05;
  const FINE_INV_STEP = 1 / FINE_STEP; // 20
  const FINE_COUNT = Math.round((FINE_MAX - FINE_MIN) * FINE_INV_STEP) + 1;

  const COARSE_MAX = 2200.0;
  const COARSE_STEP = 5.0;
  const COARSE_INV_STEP = 1 / COARSE_STEP;
  const COARSE_COUNT = Math.round((COARSE_MAX - FINE_MAX) * COARSE_INV_STEP) + 1;

  function packRgba32(r, g, b, a = 255) {
    if (IS_LITTLE_ENDIAN) {
      return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    }
    return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
  }

  function evalStopColor32(rel) {
    const stops = COLOR_STOPS;
    const lastIdx = stops.length - 1;
    if (rel <= stops[0][0]) {
      return packRgba32(stops[0][1], stops[0][2], stops[0][3]);
    }
    if (rel >= stops[lastIdx][0]) {
      return packRgba32(stops[lastIdx][1], stops[lastIdx][2], stops[lastIdx][3]);
    }
    let lo = 0;
    let hi = lastIdx;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (stops[mid][0] <= rel) lo = mid;
      else hi = mid;
    }
    const s0 = stops[lo];
    const s1 = stops[hi];
    const t = (rel - s0[0]) / (s1[0] - s0[0]);
    return packRgba32(
      (s0[1] + (s1[1] - s0[1]) * t) | 0,
      (s0[2] + (s1[2] - s0[2]) * t) | 0,
      (s0[3] + (s1[3] - s0[3]) * t) | 0
    );
  }

  const LUT_FINE = new Uint32Array(FINE_COUNT);
  for (let i = 0; i < FINE_COUNT; i++) {
    LUT_FINE[i] = evalStopColor32(FINE_MIN + i * FINE_STEP);
  }
  const LUT_COARSE = new Uint32Array(COARSE_COUNT);
  for (let i = 0; i < COARSE_COUNT; i++) {
    LUT_COARSE[i] = evalStopColor32(FINE_MAX + i * COARSE_STEP);
  }
  const DEEP_SEA_COLOR32 = LUT_FINE[0];
  const PEAK_COLOR32 = LUT_COARSE[COARSE_COUNT - 1];

  // =========================================================================
  // ESTADO DEL MÓDULO Y BUFFERS REUTILIZABLES (CERO RESERVAS POR TESELA)
  // =========================================================================
  let bridge = null;
  let active = false;
  let styleReady = false;
  let assetsRegistered = false;
  let demPmtiles = null;
  let contoursPmtiles = null;
  let demErrorReported = false;
  let demConsecutiveDecodeFailures = 0;

  let currentTideM = 2.2;
  let tideMode = "live"; // "live" | "time" | "manual"
  let lastTideState = null;
  let lastValidInputMs = null;
  let drawerOpen = false;
  let lastAppliedTideKey = null;
  let pendingTideKey = null;
  let tideDebounceTimer = null;
  let liveRefreshTimer = null;

  // Caché LRU de elevaciones 256x256 decodificadas (256 KB/tesela, ~24 MB máx.)
  const demTileCache = new Map();
  const demTilePending = new Map();
  const contoursTileCache = new Map();
  const contoursTilePending = new Map();
  const toponymByIconId = new Map();
  const anomalousTileKeys = new Set();
  const demDiagnostics = {
    canvasGetImageDataCorrupted: null,
    decodePathCounts: {
      "png-native": 0,
      videoframe: 0,
      canvas2d: 0
    },
    sanitizedPixels: 0,
    anomalousTiles: []
  };
  const sanitizeNeighborsBuf = new Float64Array(8);

  let decodeCanvas = null;
  let decodeCtx = null;
  let renderCanvas = null;
  let renderCtx = null;
  let reusableImageData = null;
  let reusableRgba32 = null;
  let reusableTerrainImageData = null;
  let reusableTerrainRgba32 = null;
  let fallbackTerrainImageData = null;
  let reusableSeaElevA = null;
  let reusableSeaElevB = null;
  let badgeCanvas = null;
  let badgeCtx = null;
  let fallbackSeaImageData = null;

  // Referencias DOM
  let modeFondosBtn = null;
  let mode3dBtn = null;
  let tidePanelEl = null;
  let tideSliderEl = null;
  let tideValueEl = null;
  let tidePhaseEl = null;
  let tideBadgeEl = null;
  let tideBadgeTextEl = null;
  let tideNowBtn = null;
  let tideSimMetaEl = null;
  let tideSimDrawerEl = null;
  let tideSimDateEl = null;
  let tideSimTimeEl = null;
  let tideSimNoteEl = null;
  let tideShortcutBtns = [];

  function clampTide(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 2.2;
    return Math.max(MIN_TIDE_M, Math.min(MAX_TIDE_M, Math.round(num * 10) / 10));
  }

  function tideToKey(m) {
    return Math.round(m * 10);
  }

  function formatMetersEs(val) {
    return Number(val).toFixed(1).replace(".", ",");
  }

  function formatShortDateTimeEs(date) {
    const d = date instanceof Date ? date : new Date(date);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${dd}/${mm} ${hh}:${mi}`;
  }

  function toLocalDateInputValue(date) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function toLocalTimeInputValue(date) {
    const d = date instanceof Date ? date : new Date(date);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function parseLocalDateTimeInputs(dateStr, timeStr) {
    if (typeof dateStr !== "string" || typeof timeStr !== "string") return null;
    const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
    const tMatch = /^(\d{2}):(\d{2})/.exec(timeStr.trim());
    if (!dMatch || !tMatch) return null;

    const year = Number(dMatch[1]);
    const month = Number(dMatch[2]);
    const day = Number(dMatch[3]);
    const hours = Number(tMatch[1]);
    const minutes = Number(tMatch[2]);

    if (
      year < 1970 ||
      year > 2100 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hours < 0 ||
      hours > 23 ||
      minutes < 0 ||
      minutes > 59
    ) {
      return null;
    }

    const parsed = new Date(year, month - 1, day, hours, minutes, 0, 0);
    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return null;
    }
    const ms = parsed.getTime();
    return Number.isFinite(ms) ? ms : null;
  }

  function tidePhaseLabel(m) {
    if (m <= 0.9) return "Bajamar";
    if (m >= 3.6) return "Pleamar";
    return "Media marea";
  }

  function getReferenceLon() {
    return bridge && typeof bridge.getTideReferenceLon === "function"
      ? bridge.getTideReferenceLon()
      : -5.66;
  }

  function getClockTimestamp() {
    if (bridge && typeof bridge.getTideTimestamp === "function") {
      const ts = bridge.getTideTimestamp();
      if (Number.isFinite(ts)) return ts;
    }
    return Date.now();
  }

  function isClockTimeSimulated() {
    return Boolean(
      bridge &&
      typeof bridge.isTideTimeSimulated === "function" &&
      bridge.isTideTimeSimulated()
    );
  }

  function evaluateTideState(tsMs) {
    if (!window.AsturiasTide) return null;
    const fn =
      typeof window.AsturiasTide.evaluateAt === "function"
        ? window.AsturiasTide.evaluateAt
        : window.AsturiasTide.getTideState;
    if (typeof fn !== "function") return null;
    return fn(tsMs, getReferenceLon());
  }

  function getLiveTideMeters() {
    const state = evaluateTideState(Date.now());
    return clampTide(state ? state.height : 2.2);
  }

  function getDecodeContext() {
    if (!decodeCtx) {
      if (typeof OffscreenCanvas !== "undefined") {
        decodeCanvas = new OffscreenCanvas(COLOR_TILE_SIZE, COLOR_TILE_SIZE);
      } else {
        decodeCanvas = document.createElement("canvas");
        decodeCanvas.width = COLOR_TILE_SIZE;
        decodeCanvas.height = COLOR_TILE_SIZE;
      }
      decodeCtx = decodeCanvas.getContext("2d", { willReadFrequently: true });
      // Muestreo vecino más próximo como salvaguarda en RGB Terrarium (evita picos falsos si hubiera reescalado)
      decodeCtx.imageSmoothingEnabled = false;
    }
    return decodeCtx;
  }

  function ensureRenderBuffers() {
    if (!reusableImageData) {
      reusableImageData = new ImageData(COLOR_TILE_SIZE, COLOR_TILE_SIZE);
      reusableRgba32 = new Uint32Array(reusableImageData.data.buffer);
    }
    if (!renderCtx && typeof OffscreenCanvas !== "undefined") {
      renderCanvas = new OffscreenCanvas(COLOR_TILE_SIZE, COLOR_TILE_SIZE);
      renderCtx = renderCanvas.getContext("2d");
    }
  }

  function ensureTerrainRenderBuffers() {
    if (!reusableTerrainImageData) {
      reusableTerrainImageData = new ImageData(DEM_TILE_SIZE, DEM_TILE_SIZE);
      reusableTerrainRgba32 = new Uint32Array(reusableTerrainImageData.data.buffer);
    }
  }

  function detectCanvasGetImageDataCorrupted() {
    if (demDiagnostics.canvasGetImageDataCorrupted !== null) {
      return demDiagnostics.canvasGetImageDataCorrupted;
    }
    try {
      const size = 5;
      let canvas = null;
      if (typeof OffscreenCanvas !== "undefined") {
        canvas = new OffscreenCanvas(size, size);
      } else if (typeof document !== "undefined") {
        canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
      }
      const ctx = canvas ? canvas.getContext("2d", { willReadFrequently: true }) : null;
      if (!ctx) return null;
      for (let i = 0; i < size * size; i++) {
        const base = i * 4;
        ctx.fillStyle = `rgb(${base},${base + 1},${base + 2})`;
        ctx.fillRect(i % size, Math.floor(i / size), 1, 1);
      }
      const data = ctx.getImageData(0, 0, size, size).data;
      let corrupted = false;
      for (let i = 0; i < size * size * 4; i++) {
        if (i % 4 !== 3 && data[i] !== i) {
          corrupted = true;
          break;
        }
      }
      demDiagnostics.canvasGetImageDataCorrupted = corrupted;
      return corrupted;
    } catch {
      return null;
    }
  }

  function getDemDiagnostics() {
    if (demDiagnostics.canvasGetImageDataCorrupted === null) {
      detectCanvasGetImageDataCorrupted();
    }
    return {
      canvasGetImageDataCorrupted: demDiagnostics.canvasGetImageDataCorrupted,
      decodePathCounts: {
        "png-native": demDiagnostics.decodePathCounts["png-native"],
        videoframe: demDiagnostics.decodePathCounts.videoframe,
        canvas2d: demDiagnostics.decodePathCounts.canvas2d
      },
      sanitizedPixels: demDiagnostics.sanitizedPixels,
      anomalousTiles: demDiagnostics.anomalousTiles.map((entry) => ({ ...entry }))
    };
  }

  async function createExactImageBitmap(source) {
    try {
      return await createImageBitmap(source, {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none"
      });
    } catch {
      return createImageBitmap(source);
    }
  }

  async function decodePngTerrariumExact(arrayBuffer) {
    if (typeof DecompressionStream !== "function" || !arrayBuffer) return null;
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (bytes.byteLength < 33) return null;

    for (let i = 0; i < 8; i++) {
      if (bytes[i] !== PNG_SIGNATURE[i]) return null;
    }

    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 8;
    let width = 0;
    let height = 0;
    let bpp = 0;
    let hasIhdr = false;
    const idatChunks = [];
    let idatTotalLen = 0;

    while (pos + 12 <= bytes.byteLength) {
      const chunkLen = dv.getUint32(pos, false);
      const chunkType = dv.getUint32(pos + 4, false);
      const dataStart = pos + 8;
      const dataEnd = dataStart + chunkLen;
      if (dataEnd + 4 > bytes.byteLength) return null;

      if (chunkType === 0x49484452) {
        // IHDR
        if (chunkLen !== 13) return null;
        width = dv.getUint32(dataStart, false);
        height = dv.getUint32(dataStart + 4, false);
        const bitDepth = bytes[dataStart + 8];
        const colorType = bytes[dataStart + 9];
        const compression = bytes[dataStart + 10];
        const filterMethod = bytes[dataStart + 11];
        const interlace = bytes[dataStart + 12];
        if (
          width !== COLOR_TILE_SIZE ||
          height !== COLOR_TILE_SIZE ||
          bitDepth !== 8 ||
          (colorType !== 2 && colorType !== 6) ||
          compression !== 0 ||
          filterMethod !== 0 ||
          interlace !== 0
        ) {
          return null;
        }
        bpp = colorType === 2 ? 3 : 4;
        hasIhdr = true;
      } else if (chunkType === 0x49444154) {
        // IDAT
        if (chunkLen > 0) {
          idatChunks.push(bytes.subarray(dataStart, dataEnd));
          idatTotalLen += chunkLen;
        }
      } else if (chunkType === 0x49454e44) {
        // IEND
        break;
      }

      pos = dataEnd + 4;
    }

    if (!hasIhdr || idatTotalLen === 0) return null;

    let idatBytes;
    if (idatChunks.length === 1) {
      idatBytes = idatChunks[0];
    } else {
      idatBytes = new Uint8Array(idatTotalLen);
      let offset = 0;
      for (let i = 0; i < idatChunks.length; i++) {
        idatBytes.set(idatChunks[i], offset);
        offset += idatChunks[i].byteLength;
      }
    }

    let inflated;
    try {
      const stream = new Blob([idatBytes]).stream().pipeThrough(new DecompressionStream("deflate"));
      inflated = new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      return null;
    }

    const rowBytes = width * bpp;
    const stride = rowBytes + 1;
    if (inflated.byteLength !== height * stride) return null;

    let prevRow = new Uint8Array(rowBytes);
    let currRow = new Uint8Array(rowBytes);
    const elev = new Float32Array(COLOR_PIXELS);

    for (let y = 0; y < height; y++) {
      const srcBase = y * stride;
      const filterType = inflated[srcBase];
      const srcOff = srcBase + 1;

      if (filterType === 0) {
        currRow.set(inflated.subarray(srcOff, srcOff + rowBytes));
      } else if (filterType === 1) {
        for (let i = 0; i < bpp; i++) {
          currRow[i] = inflated[srcOff + i];
        }
        for (let i = bpp; i < rowBytes; i++) {
          currRow[i] = (inflated[srcOff + i] + currRow[i - bpp]) & 0xff;
        }
      } else if (filterType === 2) {
        for (let i = 0; i < rowBytes; i++) {
          currRow[i] = (inflated[srcOff + i] + prevRow[i]) & 0xff;
        }
      } else if (filterType === 3) {
        for (let i = 0; i < bpp; i++) {
          currRow[i] = (inflated[srcOff + i] + (prevRow[i] >>> 1)) & 0xff;
        }
        for (let i = bpp; i < rowBytes; i++) {
          currRow[i] = (inflated[srcOff + i] + ((currRow[i - bpp] + prevRow[i]) >>> 1)) & 0xff;
        }
      } else if (filterType === 4) {
        for (let i = 0; i < bpp; i++) {
          currRow[i] = (inflated[srcOff + i] + prevRow[i]) & 0xff;
        }
        for (let i = bpp; i < rowBytes; i++) {
          const a = currRow[i - bpp];
          const b = prevRow[i];
          const c = prevRow[i - bpp];
          const p = a + b - c;
          const pa = p >= a ? p - a : a - p;
          const pb = p >= b ? p - b : b - p;
          const pc = p >= c ? p - c : c - p;
          const pr = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
          currRow[i] = (inflated[srcOff + i] + pr) & 0xff;
        }
      } else {
        return null;
      }

      const dstRow = y * width;
      for (let x = 0, p = 0; x < width; x++, p += bpp) {
        elev[dstRow + x] = (currRow[p] * 256.0 + currRow[p + 1] + currRow[p + 2] / 256.0) - 32768.0;
      }

      const swap = prevRow;
      prevRow = currRow;
      currRow = swap;
    }

    return elev;
  }

  async function decodeBitmapViaVideoFrame(bmp) {
    if (
      typeof VideoFrame === "undefined" ||
      !bmp ||
      bmp.width !== COLOR_TILE_SIZE ||
      bmp.height !== COLOR_TILE_SIZE
    ) {
      return null;
    }
    let frame = null;
    try {
      frame = new VideoFrame(bmp, { timestamp: 0 });
      const fmt = frame.format;
      if (fmt !== "RGBA" && fmt !== "RGBX" && fmt !== "BGRA" && fmt !== "BGRX") {
        return null;
      }
      const isBgr = fmt === "BGRA" || fmt === "BGRX";
      const copyOpts = {
        rect: { x: 0, y: 0, width: COLOR_TILE_SIZE, height: COLOR_TILE_SIZE },
        layout: [{ offset: 0, stride: COLOR_TILE_SIZE * 4 }]
      };
      if (
        typeof frame.allocationSize === "function" &&
        frame.allocationSize(copyOpts) > COLOR_PIXELS * 4
      ) {
        return null;
      }
      const buf = new Uint8Array(COLOR_PIXELS * 4);
      const layouts = await frame.copyTo(buf, copyOpts);
      if (
        Array.isArray(layouts) &&
        layouts.length > 0 &&
        (layouts[0].offset !== 0 || layouts[0].stride !== COLOR_TILE_SIZE * 4)
      ) {
        return null;
      }
      const elev = new Float32Array(COLOR_PIXELS);
      if (isBgr) {
        for (let i = 0, p = 0; i < COLOR_PIXELS; i++, p += 4) {
          elev[i] = (buf[p + 2] * 256.0 + buf[p + 1] + buf[p] / 256.0) - 32768.0;
        }
      } else {
        for (let i = 0, p = 0; i < COLOR_PIXELS; i++, p += 4) {
          elev[i] = (buf[p] * 256.0 + buf[p + 1] + buf[p + 2] / 256.0) - 32768.0;
        }
      }
      return elev;
    } catch {
      return null;
    } finally {
      if (frame) {
        try { frame.close(); } catch {}
      }
    }
  }

  function decodeBitmapViaCanvas2D(bmp) {
    const ctx = getDecodeContext();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, COLOR_TILE_SIZE, COLOR_TILE_SIZE);
    if (bmp.width === COLOR_TILE_SIZE && bmp.height === COLOR_TILE_SIZE) {
      ctx.drawImage(bmp, 0, 0);
    } else {
      ctx.drawImage(bmp, 0, 0, COLOR_TILE_SIZE, COLOR_TILE_SIZE);
    }
    const pixels = ctx.getImageData(0, 0, COLOR_TILE_SIZE, COLOR_TILE_SIZE).data;
    const elev = new Float32Array(COLOR_PIXELS);
    for (let i = 0, p = 0; i < COLOR_PIXELS; i++, p += 4) {
      elev[i] = (pixels[p] * 256.0 + pixels[p + 1] + pixels[p + 2] / 256.0) - 32768.0;
    }
    return elev;
  }

  function isValidDemElevation(v) {
    return Number.isFinite(v) && v >= DEM_VALID_MIN_M && v <= DEM_VALID_MAX_M;
  }

  function sanitizeElevationTile(elev, z, decodePath) {
    const size = COLOR_TILE_SIZE;
    const last = size - 1;
    const runLocalSpikeCheck = decodePath === "canvas2d" || z >= 13;
    let fixIndices = null;
    let fixValues = null;
    let invalidCount = 0;
    let spikeCount = 0;
    const nb = sanitizeNeighborsBuf;

    for (let y = 0; y < size; y++) {
      const row = y * size;
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < last ? y + 1 : last;
      const rowYm = ym * size;
      const rowYp = yp * size;

      for (let x = 0; x < size; x++) {
        const idx = row + x;
        const v = elev[idx];
        const invalid = !isValidDemElevation(v);

        if (!invalid) {
          if (!runLocalSpikeCheck) continue;
          const xm = x > 0 ? x - 1 : 0;
          const xp = x < last ? x + 1 : last;
          const avg4 = 0.25 * (elev[row + xm] + elev[row + xp] + elev[rowYm + x] + elev[rowYp + x]);
          if (Number.isFinite(avg4) && Math.abs(v - avg4) <= DEM_SPIKE_PREFILTER_M) {
            continue;
          }
        }

        const xm = x > 0 ? x - 1 : 0;
        const xp = x < last ? x + 1 : last;
        let cnt = 0;
        const c0 = elev[rowYm + xm]; if (isValidDemElevation(c0)) nb[cnt++] = c0;
        const c1 = elev[rowYm + x];  if (isValidDemElevation(c1)) nb[cnt++] = c1;
        const c2 = elev[rowYm + xp]; if (isValidDemElevation(c2)) nb[cnt++] = c2;
        const c3 = elev[row + xm];   if (isValidDemElevation(c3)) nb[cnt++] = c3;
        const c4 = elev[row + xp];   if (isValidDemElevation(c4)) nb[cnt++] = c4;
        const c5 = elev[rowYp + xm]; if (isValidDemElevation(c5)) nb[cnt++] = c5;
        const c6 = elev[rowYp + x];  if (isValidDemElevation(c6)) nb[cnt++] = c6;
        const c7 = elev[rowYp + xp]; if (isValidDemElevation(c7)) nb[cnt++] = c7;

        let replacement = null;
        if (cnt > 0) {
          for (let i = 1; i < cnt; i++) {
            const val = nb[i];
            let j = i - 1;
            while (j >= 0 && nb[j] > val) {
              nb[j + 1] = nb[j];
              j--;
            }
            nb[j + 1] = val;
          }
          const half = cnt >> 1;
          const med = (cnt & 1) === 1 ? nb[half] : 0.5 * (nb[half - 1] + nb[half]);

          if (invalid) {
            replacement = med;
            invalidCount++;
          } else if (cnt >= 5) {
            const spread = cnt >= 7 ? nb[cnt - 2] - nb[1] : nb[cnt - 1] - nb[0];
            const diff = Math.abs(v - med);
            const minThreshold = spread * DEM_SPIKE_SPREAD_MULT > 30.0 ? spread * DEM_SPIKE_SPREAD_MULT : 30.0;
            if (diff > DEM_SPIKE_MIN_DIFF_M && diff > minThreshold) {
              replacement = med;
              spikeCount++;
            }
          }
        } else if (invalid) {
          replacement = -30.0;
          invalidCount++;
        }

        if (replacement !== null) {
          if (!fixIndices) {
            fixIndices = [];
            fixValues = [];
          }
          fixIndices.push(idx);
          fixValues.push(replacement);
        }
      }
    }

    if (fixIndices) {
      for (let i = 0; i < fixIndices.length; i++) {
        elev[fixIndices[i]] = fixValues[i];
      }
      return {
        fixedCount: fixIndices.length,
        invalidCount,
        spikeCount
      };
    }
    return { fixedCount: 0, invalidCount: 0, spikeCount: 0 };
  }

  function getBadgeContext() {
    if (!badgeCtx) {
      badgeCanvas = document.createElement("canvas");
      badgeCtx = badgeCanvas.getContext("2d", { willReadFrequently: true });
    }
    return badgeCtx;
  }

  function cacheDemTile(key, arr) {
    if (demTileCache.has(key)) {
      demTileCache.delete(key);
    } else if (demTileCache.size >= DEM_TILE_CACHE_LIMIT) {
      const oldestKey = demTileCache.keys().next().value;
      demTileCache.delete(oldestKey);
    }
    demTileCache.set(key, arr);
  }

  function isWithinAsturiasBounds(lon, lat) {
    return (
      lon >= ASTURIAS_BOUNDS[0] &&
      lon <= ASTURIAS_BOUNDS[2] &&
      lat >= ASTURIAS_BOUNDS[1] &&
      lat <= ASTURIAS_BOUNDS[3]
    );
  }

  function lonLatToTileCoord(lon, lat, z) {
    const n = 2 ** z;
    const xFloat = ((lon + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const tx = Math.floor(xFloat);
    const ty = Math.floor(yFloat);
    return {
      z,
      tx,
      ty,
      key: `${z}/${tx}/${ty}`,
      fracX: xFloat - tx,
      fracY: yFloat - ty
    };
  }

  function interpolateTileElevation(elev, fracX, fracY) {
    if (!elev || elev.length < COLOR_PIXELS) return null;
    const px = Math.max(0, Math.min(COLOR_TILE_SIZE - 1, fracX * COLOR_TILE_SIZE - 0.5));
    const py = Math.max(0, Math.min(COLOR_TILE_SIZE - 1, fracY * COLOR_TILE_SIZE - 0.5));
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const x1 = Math.min(COLOR_TILE_SIZE - 1, x0 + 1);
    const y1 = Math.min(COLOR_TILE_SIZE - 1, y0 + 1);
    const wx = px - x0;
    const wy = py - y0;
    const row0 = y0 * COLOR_TILE_SIZE;
    const row1 = y1 * COLOR_TILE_SIZE;
    const z00 = elev[row0 + x0];
    const z10 = elev[row0 + x1];
    const z01 = elev[row1 + x0];
    const z11 = elev[row1 + x1];
    const top = z00 + (z10 - z00) * wx;
    const bot = z01 + (z11 - z01) * wx;
    const val = top + (bot - top) * wy;
    return Number.isFinite(val) ? val : null;
  }

  function ensureDemArchive() {
    if (demPmtiles) return demPmtiles;
    if (typeof pmtiles === "undefined") return null;
    const demAbsUrl = new URL("./data/asturias-terrain-dem.pmtiles", window.location.href).href;
    const makeSource =
      bridge && typeof bridge.createPmtilesSource === "function"
        ? bridge.createPmtilesSource
        : (url) => url;
    demPmtiles = new pmtiles.PMTiles(makeSource(demAbsUrl));
    return demPmtiles;
  }

  function ensureContoursArchive() {
    if (contoursPmtiles) return contoursPmtiles;
    if (typeof pmtiles === "undefined") return null;
    const contoursAbsUrl = new URL("./data/asturias-contours.pmtiles", window.location.href).href;
    const makeSource =
      bridge && typeof bridge.createPmtilesSource === "function"
        ? bridge.createPmtilesSource
        : (url) => url;
    contoursPmtiles = new pmtiles.PMTiles(makeSource(contoursAbsUrl));
    return contoursPmtiles;
  }

  async function loadDemElevationTile(z, x, y, silent = false) {
    const key = `${z}/${x}/${y}`;
    if (demTileCache.has(key)) {
      const hit = demTileCache.get(key);
      demTileCache.delete(key);
      demTileCache.set(key, hit);
      return hit;
    }
    if (demTilePending.has(key)) {
      return demTilePending.get(key);
    }
    const archive = ensureDemArchive();
    if (!archive) return null;

    const promise = (async () => {
      try {
        if (demDiagnostics.canvasGetImageDataCorrupted === null) {
          detectCanvasGetImageDataCorrupted();
        }
        const resp = await archive.getZxy(z, x, y);
        if (!resp) {
          cacheDemTile(key, null);
          return null;
        }
        if (!resp.data || !resp.data.byteLength) {
          console.warn("[fondo-costa 3D] DEM tile vacío:", key);
          return null;
        }

        let decodePath = "png-native";
        let elev = await decodePngTerrariumExact(resp.data);

        if (!elev) {
          const blob = new Blob([resp.data], { type: "image/png" });
          let bmp = null;
          try {
            bmp = await createExactImageBitmap(blob);
          } catch (decodeErr) {
            const isAbort =
              decodeErr && (decodeErr.name === "AbortError" || /aborted|abort/i.test(decodeErr.message || ""));
            if (isAbort) throw decodeErr;
            const bytes = resp.data instanceof Uint8Array ? resp.data : new Uint8Array(resp.data);
            const hasPngSig = bytes.byteLength >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
            console.warn("[fondo-costa 3D] DEM tile no decodificable:", key, {
              byteLength: bytes.byteLength,
              hasPngSig,
              name: decodeErr && decodeErr.name ? decodeErr.name : "Error",
              message: decodeErr && decodeErr.message ? decodeErr.message : String(decodeErr)
            });
            const hasDecodedTiles =
              demDiagnostics.decodePathCounts["png-native"] > 0 ||
              demDiagnostics.decodePathCounts.videoframe > 0 ||
              demDiagnostics.decodePathCounts.canvas2d > 0;
            if (!hasDecodedTiles) {
              demConsecutiveDecodeFailures++;
              if (demConsecutiveDecodeFailures >= DEM_DECODE_FAIL_REPORT_THRESHOLD) {
                throw decodeErr;
              }
            }
            return null;
          }
          try {
            elev = await decodeBitmapViaVideoFrame(bmp);
            if (elev) {
              decodePath = "videoframe";
            } else {
              elev = decodeBitmapViaCanvas2D(bmp);
              decodePath = "canvas2d";
            }
          } finally {
            bmp.close();
          }
        }

        demDiagnostics.decodePathCounts[decodePath]++;
        const san = sanitizeElevationTile(elev, z, decodePath);
        if (san.fixedCount > 0) {
          demDiagnostics.sanitizedPixels += san.fixedCount;
          if (!anomalousTileKeys.has(key) && demDiagnostics.anomalousTiles.length < DEM_ANOMALOUS_TILES_LIMIT) {
            anomalousTileKeys.add(key);
            demDiagnostics.anomalousTiles.push({
              tile: key,
              decodePath,
              fixedCount: san.fixedCount,
              invalidCount: san.invalidCount,
              spikeCount: san.spikeCount
            });
          }
          console.warn("[fondo-costa 3D] DEM tile sanitized", key, {
            decodePath,
            fixedCount: san.fixedCount,
            invalidCount: san.invalidCount,
            spikeCount: san.spikeCount
          });
        }

        cacheDemTile(key, elev);
        demConsecutiveDecodeFailures = 0;
        if (demErrorReported) {
          demErrorReported = false;
          syncStatusBadge();
        }
        return elev;
      } catch (err) {
        const isAbort = err && (err.name === "AbortError" || /aborted|abort/i.test(err.message || ""));
        if (!silent && !isAbort && active && !demErrorReported) {
          demErrorReported = true;
          const detail = err && err.message ? err.message : String(err || "error cargando DEM");
          console.error("[fondo-costa 3D] Error leyendo DEM:", key, err);
          if (bridge && typeof bridge.setStatus === "function") {
            bridge.setStatus(`Relieve 3D: ${detail}`, true);
          }
        }
        return null;
      } finally {
        demTilePending.delete(key);
      }
    })();

    demTilePending.set(key, promise);
    return promise;
  }

  // =========================================================================
  // RESPALDO MVT DE ISOBATAS/COTAS (SI NO HAY DEM DISPONIBLE)
  // =========================================================================
  function decodeUtf8(bytes, start, end) {
    const slice = bytes.subarray(start, end);
    if (textDecoder) return textDecoder.decode(slice);
    let out = "";
    for (let i = 0; i < slice.length; i++) out += String.fromCharCode(slice[i]);
    return out;
  }

  function readVarint(bytes, state) {
    let result = 0;
    let multiplier = 1;
    while (state.pos < bytes.length) {
      const b = bytes[state.pos++];
      result += (b & 0x7f) * multiplier;
      if (b < 0x80) return result;
      multiplier *= 128;
    }
    return result;
  }

  function skipProtobufField(bytes, state, wireType) {
    if (wireType === 0) {
      readVarint(bytes, state);
    } else if (wireType === 1) {
      state.pos += 8;
    } else if (wireType === 2) {
      const len = readVarint(bytes, state);
      state.pos += len;
    } else if (wireType === 5) {
      state.pos += 4;
    } else {
      state.pos = bytes.length;
    }
  }

  function decodeZigZag(n) {
    return (n >>> 1) ^ -(n & 1);
  }

  function decodeMvtValue(bytes, start, end) {
    const state = { pos: start };
    while (state.pos < end) {
      const tag = readVarint(bytes, state);
      const field = tag >>> 3;
      const wt = tag & 7;
      if (field === 1 && wt === 2) {
        const len = readVarint(bytes, state);
        return decodeUtf8(bytes, state.pos, state.pos + len);
      }
      if (field === 2 && wt === 5) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset + state.pos, 4);
        return dv.getFloat32(0, true);
      }
      if (field === 3 && wt === 1) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset + state.pos, 8);
        return dv.getFloat64(0, true);
      }
      if ((field === 4 || field === 5) && wt === 0) {
        return readVarint(bytes, state);
      }
      if (field === 6 && wt === 0) {
        return decodeZigZag(readVarint(bytes, state));
      }
      if (field === 7 && wt === 0) {
        return Boolean(readVarint(bytes, state));
      }
      skipProtobufField(bytes, state, wt);
    }
    return null;
  }

  function computeLineBbox(pts) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of pts) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
    return [minX, minY, maxX, maxY];
  }

  function decodeMvtContourFeature(bytes, start, end, keys, values) {
    const state = { pos: start };
    let geomType = 0;
    let elevVal = NaN;
    let geomStart = -1;
    let geomEnd = -1;

    while (state.pos < end) {
      const tag = readVarint(bytes, state);
      const field = tag >>> 3;
      const wt = tag & 7;
      if (field === 2 && wt === 2) {
        const len = readVarint(bytes, state);
        const tagEnd = state.pos + len;
        while (state.pos < tagEnd) {
          const kIdx = readVarint(bytes, state);
          const vIdx = readVarint(bytes, state);
          if (keys[kIdx] === "elev") {
            elevVal = Number(values[vIdx]);
          }
        }
      } else if (field === 3 && wt === 0) {
        geomType = readVarint(bytes, state);
      } else if (field === 4 && wt === 2) {
        const len = readVarint(bytes, state);
        geomStart = state.pos;
        geomEnd = state.pos + len;
        state.pos = geomEnd;
      } else {
        skipProtobufField(bytes, state, wt);
      }
    }

    if (geomType !== 2 || !Number.isFinite(elevVal) || geomStart < 0) return [];

    const gState = { pos: geomStart };
    let x = 0;
    let y = 0;
    let currentLine = [];
    const lines = [];

    const flushLine = () => {
      if (currentLine.length >= 2) {
        lines.push({
          elev: elevVal,
          pts: currentLine,
          bbox: computeLineBbox(currentLine)
        });
      }
      currentLine = [];
    };

    while (gState.pos < geomEnd) {
      const cmdInt = readVarint(bytes, gState);
      const cmd = cmdInt & 0x7;
      const count = cmdInt >>> 3;
      if (cmd === 1) {
        for (let i = 0; i < count; i++) {
          flushLine();
          x += decodeZigZag(readVarint(bytes, gState));
          y += decodeZigZag(readVarint(bytes, gState));
          currentLine = [[x, y]];
        }
      } else if (cmd === 2) {
        for (let i = 0; i < count; i++) {
          x += decodeZigZag(readVarint(bytes, gState));
          y += decodeZigZag(readVarint(bytes, gState));
          currentLine.push([x, y]);
        }
      } else if (cmd === 7) {
        flushLine();
      } else {
        break;
      }
    }
    flushLine();

    return lines;
  }

  function decodeContoursMvt(buffer) {
    if (!buffer || !buffer.byteLength) return null;
    const bytes = new Uint8Array(buffer);
    const state = { pos: 0 };

    while (state.pos < bytes.length) {
      const tag = readVarint(bytes, state);
      const field = tag >>> 3;
      const wt = tag & 7;
      if (field === 3 && wt === 2) {
        const len = readVarint(bytes, state);
        const layerStart = state.pos;
        const layerEnd = state.pos + len;
        state.pos = layerEnd;

        const lState = { pos: layerStart };
        let name = "";
        let extent = 4096;
        const keys = [];
        const values = [];
        const featRanges = [];

        while (lState.pos < layerEnd) {
          const lTag = readVarint(bytes, lState);
          const lField = lTag >>> 3;
          const lWt = lTag & 7;
          if (lField === 1 && lWt === 2) {
            const nLen = readVarint(bytes, lState);
            name = decodeUtf8(bytes, lState.pos, lState.pos + nLen);
            lState.pos += nLen;
          } else if (lField === 2 && lWt === 2) {
            const fLen = readVarint(bytes, lState);
            featRanges.push([lState.pos, lState.pos + fLen]);
            lState.pos += fLen;
          } else if (lField === 3 && lWt === 2) {
            const kLen = readVarint(bytes, lState);
            keys.push(decodeUtf8(bytes, lState.pos, lState.pos + kLen));
            lState.pos += kLen;
          } else if (lField === 4 && lWt === 2) {
            const vLen = readVarint(bytes, lState);
            values.push(decodeMvtValue(bytes, lState.pos, lState.pos + vLen));
            lState.pos += vLen;
          } else if (lField === 5 && lWt === 0) {
            extent = readVarint(bytes, lState);
          } else {
            skipProtobufField(bytes, lState, lWt);
          }
        }

        if (name === CONTOURS_SOURCE_LAYER) {
          const lines = [];
          for (const [fStart, fEnd] of featRanges) {
            const decoded = decodeMvtContourFeature(bytes, fStart, fEnd, keys, values);
            for (const line of decoded) lines.push(line);
          }
          return lines.length ? { extent, lines } : null;
        }
      } else {
        skipProtobufField(bytes, state, wt);
      }
    }
    return null;
  }

  function cacheContoursTile(key, data) {
    if (contoursTileCache.has(key)) {
      contoursTileCache.delete(key);
    } else if (contoursTileCache.size >= CONTOURS_TILE_CACHE_LIMIT) {
      const oldestKey = contoursTileCache.keys().next().value;
      contoursTileCache.delete(oldestKey);
    }
    contoursTileCache.set(key, data);
  }

  async function loadContoursTile(z, tx, ty) {
    const key = `${z}/${tx}/${ty}`;
    if (contoursTileCache.has(key)) {
      const hit = contoursTileCache.get(key);
      contoursTileCache.delete(key);
      contoursTileCache.set(key, hit);
      return hit;
    }
    if (contoursTilePending.has(key)) {
      return contoursTilePending.get(key);
    }
    const archive = ensureContoursArchive();
    if (!archive) return null;

    const promise = (async () => {
      try {
        const resp = await archive.getZxy(z, tx, ty);
        const parsed = resp && resp.data ? decodeContoursMvt(resp.data) : null;
        cacheContoursTile(key, parsed);
        return parsed;
      } catch {
        return null;
      } finally {
        contoursTilePending.delete(key);
      }
    })();

    contoursTilePending.set(key, promise);
    return promise;
  }

  function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * dx - px;
    const cy = ay + t * dy - py;
    return cx * cx + cy * cy;
  }

  function findNearestContourInTile(tileData, fracX, fracY) {
    if (!tileData || !tileData.lines.length) return null;
    const px = fracX * tileData.extent;
    const py = fracY * tileData.extent;
    let minDistSq = Infinity;
    let bestElev = null;

    for (const line of tileData.lines) {
      const b = line.bbox;
      const dxBox = px < b[0] ? b[0] - px : (px > b[2] ? px - b[2] : 0);
      const dyBox = py < b[1] ? b[1] - py : (py > b[3] ? py - b[3] : 0);
      if (dxBox * dxBox + dyBox * dyBox >= minDistSq) continue;

      const pts = line.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const dSq = pointToSegmentDistSq(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (dSq < minDistSq) {
          minDistSq = dSq;
          bestElev = line.elev;
        }
      }
    }

    return bestElev !== null ? { elev: bestElev, distSq: minDistSq } : null;
  }

  function sampleElevationCached(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !isWithinAsturiasBounds(lon, lat)) {
      return { status: "outside" };
    }
    for (let z = DEM_MAX_ZOOM_3D; z >= DEM_MIN_ZOOM_3D; z--) {
      const tile = lonLatToTileCoord(lon, lat, z);
      if (!demTileCache.has(tile.key)) continue;
      const arr = demTileCache.get(tile.key);
      if (!arr) continue;
      const elev = interpolateTileElevation(arr, tile.fracX, tile.fracY);
      if (elev !== null) {
        return {
          status: "hit",
          elev,
          zoom: z,
          needsRefine: z < DEM_MAX_ZOOM_3D,
          source: "dem"
        };
      }
    }
    return { status: "miss" };
  }

  async function sampleNearestContourAsync(lon, lat) {
    const zooms = [DEM_MAX_ZOOM_3D, 12];
    for (const z of zooms) {
      const tile = lonLatToTileCoord(lon, lat, z);
      const tileData = await loadContoursTile(z, tile.tx, tile.ty);
      const nearest = findNearestContourInTile(tileData, tile.fracX, tile.fracY);
      if (nearest && Number.isFinite(nearest.elev)) {
        return {
          elev: nearest.elev,
          zoom: z,
          source: "contour"
        };
      }
    }
    return null;
  }

  async function sampleElevationAsync(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !isWithinAsturiasBounds(lon, lat)) {
      return null;
    }

    const zooms = [DEM_MAX_ZOOM_3D, 12];
    for (const z of zooms) {
      const tile = lonLatToTileCoord(lon, lat, z);
      const arr = await loadDemElevationTile(z, tile.tx, tile.ty, true);
      if (!arr) continue;
      const elev = interpolateTileElevation(arr, tile.fracX, tile.fracY);
      if (elev !== null) {
        return {
          elev,
          zoom: z,
          source: "dem"
        };
      }
    }

    return sampleNearestContourAsync(lon, lat);
  }

  function remapTerrainElevation(z) {
    if (!Number.isFinite(z)) return remapTerrainElevation(-30.0);
    if (z >= 0) return z;
    const u = -z;
    if (u <= SEA_TERRAIN_TRANSITION_M) {
      return -(u + (0.5 * (SEA_TERRAIN_FACTOR - 1.0) * u * u) / SEA_TERRAIN_TRANSITION_M);
    }
    return -(SEA_TERRAIN_FACTOR * u - 0.5 * (SEA_TERRAIN_FACTOR - 1.0) * SEA_TERRAIN_TRANSITION_M);
  }

  function encodeTerrariumRgba32(elevM) {
    const clamped = elevM < -1000.0 ? -1000.0 : (elevM > 10000.0 ? 10000.0 : elevM);
    const scaled = Math.round((clamped + 32768.0) * 256.0);
    const r = (scaled >>> 16) & 0xff;
    const g = (scaled >>> 8) & 0xff;
    const b = scaled & 0xff;
    return packRgba32(r, g, b, 255);
  }

  function smoothUnderwaterField(elev, tideM, passes) {
    if (!reusableSeaElevA) {
      reusableSeaElevA = new Float32Array(COLOR_PIXELS);
      reusableSeaElevB = new Float32Array(COLOR_PIXELS);
    }
    const src = reusableSeaElevA;
    const dst = reusableSeaElevB;

    // Clampeamos tierra al nivel del agua para evitar sangrado de acantilados sobre el mar
    for (let i = 0; i < COLOR_PIXELS; i++) {
      const e = elev[i];
      src[i] = e < tideM ? e : tideM;
    }

    const size = COLOR_TILE_SIZE;
    const last = size - 1;
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < size; y++) {
        const row = y * size;
        dst[row] = 0.75 * src[row] + 0.25 * src[row + 1];
        for (let x = 1; x < last; x++) {
          const idx = row + x;
          dst[idx] = 0.25 * src[idx - 1] + 0.5 * src[idx] + 0.25 * src[idx + 1];
        }
        dst[row + last] = 0.25 * src[row + last - 1] + 0.75 * src[row + last];
      }
      for (let x = 0; x < size; x++) {
        src[x] = 0.75 * dst[x] + 0.25 * dst[size + x];
      }
      for (let y = 1; y < last; y++) {
        const row = y * size;
        const prevRow = row - size;
        const nextRow = row + size;
        for (let x = 0; x < size; x++) {
          src[row + x] = 0.25 * dst[prevRow + x] + 0.5 * dst[row + x] + 0.25 * dst[nextRow + x];
        }
      }
      const lastRow = last * size;
      const prevLastRow = lastRow - size;
      for (let x = 0; x < size; x++) {
        src[lastRow + x] = 0.25 * dst[prevLastRow + x] + 0.75 * dst[lastRow + x];
      }
    }
    return src;
  }

  function shadeUnderwaterPixel32(base32, dotMinusLz, weight) {
    const s = dotMinusLz * weight;
    if (s > -0.002 && s < 0.002) return base32;

    let r, g, b;
    if (IS_LITTLE_ENDIAN) {
      r = base32 & 0xff;
      g = (base32 >>> 8) & 0xff;
      b = (base32 >>> 16) & 0xff;
    } else {
      r = (base32 >>> 24) & 0xff;
      g = (base32 >>> 16) & 0xff;
      b = (base32 >>> 8) & 0xff;
    }

    if (s > 0) {
      const hi = Math.min(1.0, s / (1.0 - SEA_LIGHT_LZ));
      const mix = hi * 0.42;
      r = (r + (172 - r) * mix) | 0;
      g = (g + (232 - g) * mix) | 0;
      b = (b + (255 - b) * mix) | 0;
    } else {
      const sh = Math.min(1.0, -s / SEA_LIGHT_LZ);
      const mix = sh * 0.58;
      r = (r + (3 - r) * mix) | 0;
      g = (g + (10 - g) * mix) | 0;
      b = (b + (24 - b) * mix) | 0;
    }
    return packRgba32(r, g, b, 255);
  }

  function createFallbackSeaBitmap() {
    ensureRenderBuffers();
    if (!fallbackSeaImageData) {
      fallbackSeaImageData = new ImageData(COLOR_TILE_SIZE, COLOR_TILE_SIZE);
      new Uint32Array(fallbackSeaImageData.data.buffer).fill(DEEP_SEA_COLOR32);
    }
    if (renderCtx && renderCanvas && typeof renderCanvas.transferToImageBitmap === "function") {
      renderCtx.putImageData(fallbackSeaImageData, 0, 0);
      return Promise.resolve(renderCanvas.transferToImageBitmap());
    }
    return createImageBitmap(
      new ImageData(new Uint8ClampedArray(fallbackSeaImageData.data), COLOR_TILE_SIZE, COLOR_TILE_SIZE)
    );
  }

  function createFallbackTerrainDemBitmap() {
    ensureTerrainRenderBuffers();
    if (!fallbackTerrainImageData) {
      fallbackTerrainImageData = new ImageData(DEM_TILE_SIZE, DEM_TILE_SIZE);
      new Uint32Array(fallbackTerrainImageData.data.buffer).fill(
        encodeTerrariumRgba32(remapTerrainElevation(-30.0))
      );
    }
    return createExactImageBitmap(
      new ImageData(new Uint8ClampedArray(fallbackTerrainImageData.data), DEM_TILE_SIZE, DEM_TILE_SIZE)
    );
  }

  async function renderTerrainDemTile(z, x, y) {
    const elev = await loadDemElevationTile(z, x, y);
    if (!elev) {
      return createFallbackTerrainDemBitmap();
    }

    ensureTerrainRenderBuffers();
    const out32 = reusableTerrainRgba32;
    for (let i = 0; i < COLOR_PIXELS; i++) {
      out32[i] = encodeTerrariumRgba32(remapTerrainElevation(elev[i]));
    }

    return createExactImageBitmap(
      new ImageData(new Uint8ClampedArray(reusableTerrainImageData.data), DEM_TILE_SIZE, DEM_TILE_SIZE)
    );
  }

  async function renderTideColorTile(z, x, y, tideM) {
    const elev = await loadDemElevationTile(z, x, y);
    if (!elev) {
      return createFallbackSeaBitmap();
    }

    ensureRenderBuffers();
    const out32 = reusableRgba32;
    const fineMaxIdx = FINE_COUNT - 1;
    const coarseMaxIdx = COARSE_COUNT - 1;
    let minSub = Infinity;
    let maxSub = -Infinity;

    // Bucle caliente O(1) sin asignaciones ni búsquedas binarias
    for (let i = 0; i < COLOR_PIXELS; i++) {
      const e = elev[i];
      const rel = e - tideM;
      if (rel < 0) {
        if (e < minSub) minSub = e;
        if (e > maxSub) maxSub = e;
      }
      if (rel <= FINE_MIN) {
        out32[i] = DEEP_SEA_COLOR32;
      } else if (rel <= FINE_MAX) {
        const idx = ((rel - FINE_MIN) * FINE_INV_STEP + 0.5) | 0;
        out32[i] = LUT_FINE[idx > fineMaxIdx ? fineMaxIdx : idx];
      } else if (rel < COARSE_MAX) {
        const idx = ((rel - FINE_MAX) * COARSE_INV_STEP + 0.5) | 0;
        out32[i] = LUT_COARSE[idx > coarseMaxIdx ? coarseMaxIdx : idx];
      } else {
        out32[i] = PEAK_COLOR32;
      }
    }

    // Hillshade analítico direccional (NW 315°) solo sobre fondo sumergido con relieve real
    if (minSub < maxSub - 0.02) {
      const smoothPasses = z >= 13 ? 2 : (z >= 11 ? 1 : 0);
      const stride = z >= 13 ? 2 : 1;
      const smooth = smoothUnderwaterField(elev, tideM, smoothPasses);
      const pxMeters = Math.max(1.0, SEA_METERS_PER_PX_Z0 / (2 ** z));
      const size = COLOR_TILE_SIZE;
      const last = size - 1;

      for (let py = 0; py < size; py++) {
        const row = py * size;
        const ym = py >= stride ? py - stride : 0;
        const yp = py + stride <= last ? py + stride : last;
        const dyM = (yp - ym) * pxMeters;
        const rowYm = ym * size;
        const rowYp = yp * size;

        for (let px = 0; px < size; px++) {
          const idx = row + px;
          const rel = elev[idx] - tideM;
          if (rel >= 0) continue;

          const xm = px >= stride ? px - stride : 0;
          const xp = px + stride <= last ? px + stride : last;
          const dxM = (xp - xm) * pxMeters;

          const dzdx = ((smooth[row + xp] - smooth[row + xm]) / dxM) * SEA_SHADE_GAIN;
          const dzdy = ((smooth[rowYp + px] - smooth[rowYm + px]) / dyM) * SEA_SHADE_GAIN;
          const invLen = 1.0 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1.0);
          const dot = (-dzdx * SEA_LIGHT_LX - dzdy * SEA_LIGHT_LY + SEA_LIGHT_LZ) * invLen;

          let weight = 1.0;
          if (rel > -SEA_SURF_RAMP_M) {
            const t = -rel / SEA_SURF_RAMP_M;
            weight = t * t * (3.0 - 2.0 * t);
          }

          out32[idx] = shadeUnderwaterPixel32(out32[idx], dot - SEA_LIGHT_LZ, weight);
        }
      }
    }

    if (renderCtx && renderCanvas && typeof renderCanvas.transferToImageBitmap === "function") {
      renderCtx.putImageData(reusableImageData, 0, 0);
      return renderCanvas.transferToImageBitmap();
    }
    return createImageBitmap(
      new ImageData(new Uint8ClampedArray(reusableImageData.data), COLOR_TILE_SIZE, COLOR_TILE_SIZE)
    );
  }

  // =========================================================================
  // SPRITES CANVAS 2X REUTILIZADOS (CURVAS Y TOPÓNIMOS EN CAPA WEBGL SYMBOL)
  // =========================================================================
  function drawPillBadge(text, border, fg, bg, fontPx, padX, heightPx) {
    const scale = 2;
    const ctx = getBadgeContext();
    const font = `700 ${fontPx * scale}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.font = font;
    const textW = Math.ceil(ctx.measureText(text).width);
    const w = textW + padX * 2 * scale;
    const h = heightPx * scale;

    badgeCanvas.width = w;
    badgeCanvas.height = h;

    const r = 5 * scale;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(r, 1);
    ctx.lineTo(w - r, 1);
    ctx.quadraticCurveTo(w - 1, 1, w - 1, r);
    ctx.lineTo(w - 1, h - r);
    ctx.quadraticCurveTo(w - 1, h - 1, w - r, h - 1);
    ctx.lineTo(r, h - 1);
    ctx.quadraticCurveTo(1, h - 1, 1, h - r);
    ctx.lineTo(1, r);
    ctx.quadraticCurveTo(1, 1, r, 1);
    ctx.closePath();

    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 1.4 * scale;
    ctx.strokeStyle = border;
    ctx.stroke();

    ctx.font = font;
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 0.5);

    const imgData = ctx.getImageData(0, 0, w, h);
    return { width: w, height: h, data: new Uint8Array(imgData.data) };
  }

  function createContourBadgeImage(spec) {
    return drawPillBadge(spec.text, spec.border, spec.fg, spec.bg, 10, 6, 17);
  }

  function createToponymBadgeImage(item) {
    const kind = item.t || "";
    let border = "rgba(148, 163, 184, 0.45)";
    let fg = "#f8fafc";
    if (kind === "Cabo") {
      border = "rgba(251, 191, 36, 0.72)";
      fg = "#fef3c7";
    } else if (kind === "Puerto" || kind === "Ría") {
      border = "rgba(56, 189, 248, 0.72)";
      fg = "#e0f2fe";
    }
    return drawPillBadge(item.n, border, fg, "rgba(7, 16, 29, 0.84)", 10.5, 7, 19);
  }

  function ensureContourBadgeImages(map) {
    for (const spec of CONTOUR_BADGES) {
      if (!map.hasImage(spec.id)) {
        map.addImage(spec.id, createContourBadgeImage(spec), { pixelRatio: 2 });
      }
    }
  }

  function handleStyleImageMissing(e) {
    if (!bridge || !bridge.map || !e || !e.id) return;
    const id = e.id;
    const map = bridge.map;
    if (map.hasImage(id)) return;

    const contourSpec = CONTOUR_BADGE_MAP.get(id);
    if (contourSpec) {
      map.addImage(id, createContourBadgeImage(contourSpec), { pixelRatio: 2 });
      return;
    }

    const topoItem = toponymByIconId.get(id);
    if (topoItem) {
      map.addImage(id, createToponymBadgeImage(topoItem), { pixelRatio: 2 });
    }
  }

  function buildToponymsGeoJSON() {
    toponymByIconId.clear();
    const places = bridge && typeof bridge.getCoastalPlaces === "function"
      ? bridge.getCoastalPlaces()
      : [];
    if (!places || !places.length) {
      return { type: "FeatureCollection", features: [] };
    }

    const features = [];
    for (let i = 0; i < places.length; i++) {
      const item = places[i];
      const lon = Number(item.lon);
      const lat = Number(item.lat);
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || !item.n) continue;
      const iconId = `topo-3d-${i}`;
      const prio = TYPE_PRIORITY[item.t] || 10;
      const sortKey = prio * 100 + Math.min(99, String(item.n).length);
      toponymByIconId.set(iconId, item);
      features.push({
        type: "Feature",
        properties: {
          iconId,
          kind: item.t || "",
          sortKey
        },
        geometry: {
          type: "Point",
          coordinates: [lon, lat]
        }
      });
    }
    return { type: "FeatureCollection", features };
  }

  function syncToponymsSource() {
    if (!assetsRegistered || !bridge || !bridge.map) return;
    const src = bridge.map.getSource(TOPONYMS_SOURCE_ID);
    if (src && typeof src.setData === "function") {
      src.setData(buildToponymsGeoJSON());
    }
  }

  function tideTileTemplate(tideKey) {
    return `tidecolor://${tideKey}/{z}/{x}/{y}`;
  }

  function register3DAssetsOnce() {
    if (assetsRegistered || !bridge || !bridge.map) return;
    const { map, protocol } = bridge;

    const demAbsUrl = new URL("./data/asturias-terrain-dem.pmtiles", window.location.href).href;
    const contoursAbsUrl = new URL("./data/asturias-contours.pmtiles", window.location.href).href;
    ensureDemArchive();
    ensureContoursArchive();
    if (protocol) {
      if (demPmtiles) protocol.add(demPmtiles);
      if (contoursPmtiles) protocol.add(contoursPmtiles);
    }

    // Protocolo local 256x256 nativo con LUT O(1) y buffers reutilizados
    maplibregl.addProtocol("tidecolor", async (params) => {
      const m = /^tidecolor:\/\/(-?\d+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url);
      if (!m) {
        return { data: await createFallbackSeaBitmap() };
      }
      const tideM = Number(m[1]) / 10;
      const z = Number(m[2]);
      const x = Number(m[3]);
      const y = Number(m[4]);
      const bmp = await renderTideColorTile(z, x, y, tideM);
      return { data: bmp };
    });

    // Protocolo local Terrarium con exageración geométrica diferencial bajo el agua (C1 suave en 0 m)
    maplibregl.addProtocol("terraindem", async (params) => {
      const m = /^terraindem:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url);
      if (!m) {
        return { data: await createFallbackTerrainDemBitmap() };
      }
      const z = Number(m[1]);
      const x = Number(m[2]);
      const y = Number(m[3]);
      const bmp = await renderTerrainDemTile(z, x, y);
      return { data: bmp };
    });

    map.on("styleimagemissing", handleStyleImageMissing);
    ensureContourBadgeImages(map);

    const demTileTemplate = `pmtiles://${demAbsUrl}/{z}/{x}/{y}`;
    const terrainDemTileTemplate = "terraindem://{z}/{x}/{y}";

    // Uso explícito de tiles + maxzoom: 14 con exageración diferencial submarina
    // reutilizando demTileCache sin alterar los valores reales de #depth-readout.
    if (!map.getSource(DEM_SOURCE_ID)) {
      map.addSource(DEM_SOURCE_ID, {
        type: "raster-dem",
        tiles: [terrainDemTileTemplate],
        encoding: "terrarium",
        tileSize: DEM_TILE_SIZE,
        minzoom: 8,
        maxzoom: DEM_MAX_ZOOM_3D,
        bounds: ASTURIAS_BOUNDS
      });
    }

    if (!map.getSource(HILLSHADE_SOURCE_ID)) {
      map.addSource(HILLSHADE_SOURCE_ID, {
        type: "raster-dem",
        tiles: [demTileTemplate],
        encoding: "terrarium",
        tileSize: DEM_TILE_SIZE,
        minzoom: 8,
        maxzoom: DEM_MAX_ZOOM_3D,
        bounds: ASTURIAS_BOUNDS
      });
    }

    const initialKey = tideToKey(currentTideM);
    lastAppliedTideKey = initialKey;
    if (!map.getSource(TIDE_COLOR_SOURCE_ID)) {
      map.addSource(TIDE_COLOR_SOURCE_ID, {
        type: "raster",
        tiles: [tideTileTemplate(initialKey)],
        tileSize: COLOR_TILE_SIZE,
        minzoom: 8,
        maxzoom: DEM_MAX_ZOOM_3D,
        bounds: ASTURIAS_BOUNDS
      });
    }

    if (!map.getSource(CONTOURS_SOURCE_ID)) {
      map.addSource(CONTOURS_SOURCE_ID, {
        type: "vector",
        url: `pmtiles://${contoursAbsUrl}`
      });
    }

    if (!map.getSource(TOPONYMS_SOURCE_ID)) {
      map.addSource(TOPONYMS_SOURCE_ID, {
        type: "geojson",
        data: buildToponymsGeoJSON()
      });
    }

    const beforeId = map.getLayer("cast-line") ? "cast-line" : undefined;

    if (!map.getLayer(LAYER_TIDE_COLOR)) {
      map.addLayer(
        {
          id: LAYER_TIDE_COLOR,
          type: "raster",
          source: TIDE_COLOR_SOURCE_ID,
          layout: { visibility: "none" },
          paint: {
            "raster-opacity": 1,
            "raster-fade-duration": 0,
            "raster-resampling": "linear"
          }
        },
        beforeId
      );
    }

    if (!map.getLayer(LAYER_HILLSHADE)) {
      map.addLayer(
        {
          id: LAYER_HILLSHADE,
          type: "hillshade",
          source: HILLSHADE_SOURCE_ID,
          layout: { visibility: "none" },
          paint: {
            "hillshade-illumination-direction": 315,
            "hillshade-illumination-anchor": "map",
            "hillshade-exaggeration": 0.72,
            "hillshade-shadow-color": "#061120",
            "hillshade-highlight-color": "#fff8e1",
            "hillshade-accent-color": "#1e293b"
          }
        },
        beforeId
      );
    }

    if (!map.getLayer(LAYER_CONTOURS_LINE)) {
      map.addLayer(
        {
          id: LAYER_CONTOURS_LINE,
          type: "line",
          source: CONTOURS_SOURCE_ID,
          "source-layer": "contours",
          minzoom: 8.5,
          layout: {
            visibility: "none",
            "line-join": "round",
            "line-cap": "round"
          },
          paint: {
            "line-color": [
              "match",
              ["get", "label"],
              "-20 m", "#60a5fa",
              "-15 m", "#38bdf8",
              "-10 m", "#22d3ee",
              "-5 m", "#7dd3fc",
              "-3 m", "#5eead4",
              "-2 m", "#67e8f9",
              "-1 m", "#99f6e4",
              "0 m", "#ffffff",
              "+1 m", "#fde68a",
              "+2,5 m", "#fdba74",
              "#e2e8f0"
            ],
            "line-width": [
              "interpolate",
              ["linear"],
              ["zoom"],
              9, [
                "match",
                ["get", "label"],
                "0 m", 1.5,
                ["-5 m", "-10 m", "-15 m", "-20 m"], 1.05,
                ["-1 m", "-2 m", "-3 m"], 0.75,
                0.95
              ],
              13, [
                "match",
                ["get", "label"],
                "0 m", 2.5,
                ["-5 m", "-10 m", "-15 m", "-20 m"], 1.75,
                ["-1 m", "-2 m", "-3 m"], 1.3,
                1.6
              ],
              15, [
                "match",
                ["get", "label"],
                "0 m", 3.0,
                ["-5 m", "-10 m", "-15 m", "-20 m"], 2.15,
                ["-1 m", "-2 m", "-3 m"], 1.65,
                2.0
              ]
            ],
            "line-opacity": [
              "interpolate",
              ["linear"],
              ["zoom"],
              8.5, [
                "match",
                ["get", "label"],
                ["-1 m", "-3 m"], 0.18,
                0.62
              ],
              11, [
                "match",
                ["get", "label"],
                ["-1 m", "-3 m"], 0.68,
                0.9
              ],
              12.5, [
                "match",
                ["get", "label"],
                ["-1 m", "-3 m"], 0.88,
                0.94
              ]
            ]
          }
        },
        beforeId
      );
    }

    if (!map.getLayer(LAYER_CONTOURS_LABEL)) {
      map.addLayer(
        {
          id: LAYER_CONTOURS_LABEL,
          type: "symbol",
          source: CONTOURS_SOURCE_ID,
          "source-layer": "contours",
          minzoom: 9.8,
          layout: {
            visibility: "none",
            "symbol-placement": "line",
            "symbol-spacing": 190,
            "symbol-sort-key": [
              "match",
              ["get", "label"],
              "0 m", 1,
              "-5 m", 2,
              "-10 m", 3,
              "-20 m", 4,
              "-15 m", 5,
              "-2 m", 6,
              "+1 m", 7,
              "+2,5 m", 8,
              "-3 m", 9,
              "-1 m", 10,
              12
            ],
            "icon-image": [
              "match",
              ["get", "label"],
              "-20 m", "contour-lbl--20",
              "-15 m", "contour-lbl--15",
              "-10 m", "contour-lbl--10",
              "-5 m", "contour-lbl--5",
              "-3 m", "contour-lbl--3",
              "-2 m", "contour-lbl--2",
              "-1 m", "contour-lbl--1",
              "0 m", "contour-lbl-0",
              "+1 m", "contour-lbl-1",
              "+2,5 m", "contour-lbl-2.5",
              ""
            ],
            "icon-rotation-alignment": "viewport",
            "icon-pitch-alignment": "viewport",
            "icon-allow-overlap": false,
            "icon-padding": 4
          }
        },
        beforeId
      );
    }

    if (!map.getLayer(LAYER_TOPONYMS_3D)) {
      map.addLayer(
        {
          id: LAYER_TOPONYMS_3D,
          type: "symbol",
          source: TOPONYMS_SOURCE_ID,
          minzoom: 9,
          layout: {
            visibility: "none",
            "icon-image": ["get", "iconId"],
            "icon-anchor": "bottom",
            "icon-offset": [0, -4],
            "icon-rotation-alignment": "viewport",
            "icon-pitch-alignment": "viewport",
            "icon-allow-overlap": false,
            "icon-ignore-placement": false,
            "icon-padding": 6,
            "symbol-sort-key": ["get", "sortKey"]
          }
        },
        beforeId
      );
    }

    assetsRegistered = true;
  }

  function setLayerVisibility(map, layerIds, visible) {
    const val = visible ? "visible" : "none";
    for (const id of layerIds) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", val);
      }
    }
  }

  function syncStatusBadge() {
    if (!active || !bridge || typeof bridge.setStatus !== "function") return;
    let suffix = "";
    if (tideMode === "time" && lastTideState && lastTideState.date) {
      suffix = ` (sim. ${formatShortDateTimeEs(lastTideState.date)})`;
    } else if (tideMode === "manual") {
      suffix = " (sim.)";
    }
    bridge.setStatus(`Relieve 3D · Marea ${formatMetersEs(currentTideM)} m${suffix}`);
  }

  function syncDateTimeInputs(tsMs) {
    const validMs = Number.isFinite(tsMs) ? tsMs : Date.now();
    lastValidInputMs = validMs;
    const d = new Date(validMs);
    if (tideSimDateEl) {
      tideSimDateEl.value = toLocalDateInputValue(d);
    }
    if (tideSimTimeEl) {
      tideSimTimeEl.value = toLocalTimeInputValue(d);
    }
  }

  function syncSimNoteUI() {
    if (!tideSimNoteEl) return;
    const showNote = drawerOpen || tideMode === "time";
    tideSimNoteEl.hidden = !showNote;
    if (!showNote) return;

    if (
      tideMode !== "manual" &&
      lastTideState &&
      Number.isFinite(lastTideState.height) &&
      (lastTideState.height > MAX_TIDE_M + 0.04 || lastTideState.height < MIN_TIDE_M - 0.04)
    ) {
      const boundLabel = lastTideState.height > MAX_TIDE_M ? `máx. ${formatMetersEs(MAX_TIDE_M)} m` : `mín. ${formatMetersEs(MIN_TIDE_M)} m`;
      tideSimNoteEl.textContent = `Astronómica (~${formatMetersEs(lastTideState.height)} m) · sin efecto meteo · 3D ${boundLabel}`;
    } else {
      tideSimNoteEl.textContent = "Astronómica · sin efecto meteo";
    }
  }

  function setTideDrawerOpen(open) {
    const nextOpen = Boolean(open);
    drawerOpen = nextOpen;
    if (tideSimDrawerEl) {
      tideSimDrawerEl.hidden = !nextOpen;
    }
    if (tideBadgeEl) {
      tideBadgeEl.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      tideBadgeEl.title = nextOpen
        ? "Plegar selector de fecha y hora"
        : "Desplegar selector de fecha y hora de marea";
    }
    if (nextOpen) {
      syncDateTimeInputs(getClockTimestamp());
    }
    syncSimNoteUI();
  }

  function syncTideUI() {
    const isLive = tideMode === "live";
    const isTimeSim = tideMode === "time";
    const isManual = tideMode === "manual";
    const isSimulated = !isLive;

    if (tidePanelEl) {
      tidePanelEl.classList.toggle("is-simulated", isSimulated);
    }
    if (tideSliderEl) {
      tideSliderEl.value = currentTideM.toFixed(1);
    }
    if (tideValueEl) {
      tideValueEl.textContent = `${formatMetersEs(currentTideM)} m`;
    }
    if (tidePhaseEl) {
      tidePhaseEl.textContent =
        !isManual && lastTideState && lastTideState.phaseLabel
          ? lastTideState.phaseLabel
          : tidePhaseLabel(currentTideM);
    }
    if (tideBadgeTextEl) {
      tideBadgeTextEl.textContent = isLive ? "Ahora" : "Simulado";
    } else if (tideBadgeEl) {
      tideBadgeEl.textContent = isLive ? "Ahora" : "Simulado";
    }
    if (tideBadgeEl) {
      tideBadgeEl.classList.toggle("is-live", isLive);
      tideBadgeEl.classList.toggle("is-simulated", isSimulated);
    }
    if (tideNowBtn) {
      tideNowBtn.classList.toggle("is-active", isLive);
    }
    if (tideSimMetaEl) {
      if (isTimeSim && lastTideState) {
        const dtText = formatShortDateTimeEs(lastTideState.date);
        const nextTxt = lastTideState.nextEvent
          ? `${lastTideState.nextEvent.label} ${lastTideState.nextEvent.timeText}`
          : "";
        const idxTxt = Number.isFinite(lastTideState.estimatedCoefficient)
          ? `Índ. ${lastTideState.estimatedCoefficient}`
          : "";
        tideSimMetaEl.textContent = [dtText, nextTxt, idxTxt].filter(Boolean).join(" · ");
        tideSimMetaEl.hidden = false;
      } else if (isManual) {
        tideSimMetaEl.textContent = "Cota manual (deslizador)";
        tideSimMetaEl.hidden = false;
      } else {
        tideSimMetaEl.textContent = "";
        tideSimMetaEl.hidden = true;
      }
    }
    syncSimNoteUI();
    syncStatusBadge();
  }

  function clearTideDebounce() {
    if (tideDebounceTimer !== null) {
      window.clearTimeout(tideDebounceTimer);
      tideDebounceTimer = null;
    }
    pendingTideKey = null;
  }

  function applyTideToRasterNow() {
    clearTideDebounce();
    if (!active || !bridge || !bridge.map || !assetsRegistered) return;
    const nextKey = tideToKey(currentTideM);
    if (nextKey === lastAppliedTideKey) return;
    lastAppliedTideKey = nextKey;
    const src = bridge.map.getSource(TIDE_COLOR_SOURCE_ID);
    if (src && typeof src.setTiles === "function") {
      src.setTiles([tideTileTemplate(nextKey)]);
    }
  }

  function scheduleTideRasterUpdate(immediate = false) {
    const nextKey = tideToKey(currentTideM);
    if (immediate) {
      applyTideToRasterNow();
      return;
    }
    if (nextKey === pendingTideKey) return;
    if (pendingTideKey === null && nextKey === lastAppliedTideKey) return;

    if (tideDebounceTimer !== null) {
      window.clearTimeout(tideDebounceTimer);
    }
    pendingTideKey = nextKey;
    tideDebounceTimer = window.setTimeout(() => {
      tideDebounceTimer = null;
      pendingTideKey = null;
      applyTideToRasterNow();
    }, TIDE_SLIDER_DEBOUNCE_MS);
  }

  function notifyTideChange() {
    if (bridge && typeof bridge.onTideChange === "function") {
      bridge.onTideChange();
    }
  }

  function applyTimeSimulation(nextMs, immediate = true) {
    if (!Number.isFinite(nextMs)) return;
    tideMode = "time";
    lastTideState = evaluateTideState(nextMs);
    currentTideM = clampTide(lastTideState ? lastTideState.height : currentTideM);
    syncDateTimeInputs(nextMs);
    syncTideUI();
    if (active) {
      scheduleTideRasterUpdate(immediate);
    }
    if (bridge && typeof bridge.onTideTimeChange === "function") {
      bridge.onTideTimeChange(nextMs, { immediate });
    } else {
      notifyTideChange();
    }
  }

  function applyManualSliderHeight(meters, immediate = false) {
    const nextM = clampTide(meters);
    const wasTimeSim = tideMode === "time" || isClockTimeSimulated();
    const prevKey = tideToKey(currentTideM);
    const nextKey = tideToKey(nextM);
    const modeChanged = tideMode !== "manual";

    tideMode = "manual";
    lastTideState = null;
    currentTideM = nextM;

    if (nextKey !== prevKey || modeChanged) {
      syncTideUI();
    }
    if (active && (nextKey !== lastAppliedTideKey || immediate)) {
      scheduleTideRasterUpdate(immediate);
    }
    if (wasTimeSim && bridge && typeof bridge.onTideTimeChange === "function") {
      bridge.onTideTimeChange(null, { fromManualSlider: true, silentNotify: true });
    }
    if (nextKey !== prevKey || modeChanged || wasTimeSim) {
      notifyTideChange();
    }
  }

  function resetToLiveTide(fromBridge = false) {
    const nowMs = Date.now();
    tideMode = "live";
    lastTideState = evaluateTideState(nowMs);
    currentTideM = clampTide(lastTideState ? lastTideState.height : getLiveTideMeters());
    setTideDrawerOpen(false);
    syncDateTimeInputs(nowMs);
    syncTideUI();
    if (active) {
      scheduleTideRasterUpdate(true);
    }
    if (!fromBridge && bridge && typeof bridge.onTideTimeChange === "function") {
      bridge.onTideTimeChange(null, { immediate: true });
    } else {
      notifyTideChange();
    }
  }

  function syncTideClock(immediate = true) {
    const isTimeSim = isClockTimeSimulated();
    if (tideMode === "manual" && !isTimeSim && !immediate) {
      return;
    }
    const ts = getClockTimestamp();
    const nextMode = isTimeSim ? "time" : "live";
    const nextState = evaluateTideState(ts);
    const nextM = clampTide(nextState ? nextState.height : 2.2);
    const prevKey = tideToKey(currentTideM);
    const nextKey = tideToKey(nextM);
    const modeChanged = tideMode !== nextMode;

    tideMode = nextMode;
    lastTideState = nextState;
    currentTideM = nextM;

    if (drawerOpen || isTimeSim) {
      syncDateTimeInputs(ts);
    }
    syncTideUI();
    if (active && (nextKey !== lastAppliedTideKey || immediate)) {
      scheduleTideRasterUpdate(immediate);
    }
    if (nextKey !== prevKey || modeChanged) {
      notifyTideChange();
    }
  }

  function syncLiveTide() {
    if (!active || tideMode === "manual") return;
    syncTideClock(true);
  }

  function getActiveTide() {
    const isSimulated = tideMode !== "live";
    return {
      active,
      height: currentTideM,
      isSimulated,
      isTimeSimulated: tideMode === "time",
      isManualHeight: tideMode === "manual",
      timestamp: tideMode === "manual" ? Date.now() : getClockTimestamp()
    };
  }

  function handleDateTimeInputChange() {
    const dateVal = tideSimDateEl ? tideSimDateEl.value : "";
    const timeVal = tideSimTimeEl ? tideSimTimeEl.value : "";
    const parsedMs = parseLocalDateTimeInputs(dateVal, timeVal);
    if (parsedMs === null) {
      const fallbackMs = Number.isFinite(lastValidInputMs) ? lastValidInputMs : getClockTimestamp();
      syncDateTimeInputs(fallbackMs);
      return;
    }
    applyTimeSimulation(parsedMs, true);
  }

  function handleTideShortcut(action) {
    const baseMs = getClockTimestamp();
    const lon = getReferenceLon();
    if (action === "add-1h") {
      applyTimeSimulation(baseMs + 3600000, true);
      return;
    }
    if (action === "add-3h") {
      applyTimeSimulation(baseMs + 3 * 3600000, true);
      return;
    }
    if (
      (action === "next-low" || action === "next-high") &&
      window.AsturiasTide &&
      typeof window.AsturiasTide.getNextExtremum === "function"
    ) {
      const type = action === "next-low" ? "bajamar" : "pleamar";
      const ext = window.AsturiasTide.getNextExtremum(baseMs, type, lon);
      if (ext && Number.isFinite(ext.ms)) {
        applyTimeSimulation(ext.ms, true);
      }
    }
  }

  function syncModeButtons() {
    if (modeFondosBtn) {
      modeFondosBtn.classList.toggle("is-active", !active);
      modeFondosBtn.setAttribute("aria-pressed", !active ? "true" : "false");
    }
    if (mode3dBtn) {
      mode3dBtn.classList.toggle("is-active", active);
      mode3dBtn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    if (tidePanelEl) {
      tidePanelEl.hidden = !active;
    }
  }

  function enter3D() {
    if (active || !bridge || !bridge.map) return;
    const { map } = bridge;

    const doActivate = () => {
      active = true;
      demErrorReported = false;
      demConsecutiveDecodeFailures = 0;
      const isTimeSim = isClockTimeSimulated();
      const ts = getClockTimestamp();
      tideMode = isTimeSim ? "time" : "live";
      lastTideState = evaluateTideState(ts);
      currentTideM = clampTide(lastTideState ? lastTideState.height : getLiveTideMeters());
      if (isTimeSim) {
        syncDateTimeInputs(ts);
      }

      register3DAssetsOnce();
      ensureContourBadgeImages(map);
      if (!toponymByIconId.size) {
        syncToponymsSource();
      }

      // Ocultar capas planas 2D de sustrato y etiquetas 2D sin alterar sus estilos
      setLayerVisibility(map, LAYERS_2D_TO_HIDE, false);
      if (typeof bridge.clearPlaceLabels === "function") {
        bridge.clearPlaceLabels();
      }

      // Sincronizar nivel de marea actual en la fuente ráster antes de mostrar
      applyTideToRasterNow();

      setLayerVisibility(map, LAYERS_3D, true);

      map.setTerrain({
        source: DEM_SOURCE_ID,
        exaggeration: TERRAIN_EXAGGERATION
      });

      const nextZoom = map.getZoom() < 10.2 ? 11.2 : map.getZoom();
      map.easeTo({
        pitch: TARGET_PITCH_3D,
        zoom: nextZoom,
        duration: 480
      });

      syncModeButtons();
      syncTideUI();
      notifyTideChange();
      if (typeof bridge.onModeChange === "function") {
        bridge.onModeChange(true);
      }

      if (liveRefreshTimer) window.clearInterval(liveRefreshTimer);
      liveRefreshTimer = window.setInterval(() => {
        if (active && tideMode === "live" && !isClockTimeSimulated()) {
          syncTideClock(true);
        }
      }, TIDE_LIVE_REFRESH_MS);
    };

    if (styleReady || map.isStyleLoaded()) {
      doActivate();
    } else {
      map.once("style.load", () => {
        styleReady = true;
        doActivate();
      });
    }
  }

  function exit3D() {
    if (!active || !bridge || !bridge.map) return;
    const { map } = bridge;

    active = false;
    demErrorReported = false;
    demConsecutiveDecodeFailures = 0;
    setTideDrawerOpen(false);
    clearTideDebounce();
    if (liveRefreshTimer) {
      window.clearInterval(liveRefreshTimer);
      liveRefreshTimer = null;
    }

    map.setTerrain(null);
    setLayerVisibility(map, LAYERS_3D, false);

    // Restaurar capas 2D originales intactas
    setLayerVisibility(map, LAYERS_2D_TO_HIDE, true);

    map.easeTo({
      pitch: 0,
      bearing: 0,
      duration: 340
    });

    syncModeButtons();
    notifyTideChange();
    if (typeof bridge.onModeChange === "function") {
      bridge.onModeChange(false);
    }

    if (typeof bridge.syncPlaceLabels === "function") {
      map.once("moveend", () => {
        if (!active) bridge.syncPlaceLabels();
      });
      bridge.syncPlaceLabels();
    }

    if (typeof bridge.setStatus === "function") {
      bridge.setStatus("Carta 2D · Fondos");
    }
  }

  function bindUI() {
    modeFondosBtn = document.getElementById("mode-fondos-btn");
    mode3dBtn = document.getElementById("mode-3d-btn");
    tidePanelEl = document.getElementById("tide-3d-panel");
    tideSliderEl = document.getElementById("tide-3d-slider");
    tideValueEl = document.getElementById("tide-3d-value");
    tidePhaseEl = document.getElementById("tide-3d-phase");
    tideBadgeEl = document.getElementById("tide-3d-badge");
    tideBadgeTextEl = document.getElementById("tide-3d-badge-text");
    tideNowBtn = document.getElementById("tide-3d-now-btn");
    tideSimMetaEl = document.getElementById("tide-3d-sim-meta");
    tideSimDrawerEl = document.getElementById("tide-3d-sim-drawer");
    tideSimDateEl = document.getElementById("tide-sim-date");
    tideSimTimeEl = document.getElementById("tide-sim-time");
    tideSimNoteEl = document.getElementById("tide-3d-sim-note");
    tideShortcutBtns = Array.from(document.querySelectorAll("[data-tide-shortcut]"));

    if (modeFondosBtn) {
      modeFondosBtn.addEventListener("click", () => exit3D());
    }
    if (mode3dBtn) {
      mode3dBtn.addEventListener("click", () => enter3D());
    }
    if (tideBadgeEl) {
      tideBadgeEl.addEventListener("click", () => {
        setTideDrawerOpen(!drawerOpen);
      });
    }
    if (tideSimDateEl) {
      tideSimDateEl.addEventListener("change", handleDateTimeInputChange);
    }
    if (tideSimTimeEl) {
      tideSimTimeEl.addEventListener("change", handleDateTimeInputChange);
    }
    tideShortcutBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        handleTideShortcut(btn.dataset.tideShortcut);
      });
    });
    if (tideSliderEl) {
      tideSliderEl.addEventListener("input", () => {
        applyManualSliderHeight(Number(tideSliderEl.value), false);
      });
      tideSliderEl.addEventListener("change", () => {
        applyManualSliderHeight(Number(tideSliderEl.value), true);
      });
    }
    if (tideNowBtn) {
      tideNowBtn.addEventListener("click", () => {
        resetToLiveTide(false);
      });
    }

    syncModeButtons();
  }

  function init(ctx) {
    bridge = ctx;
    bindUI();

    if (bridge && bridge.map) {
      if (bridge.map.isStyleLoaded()) {
        styleReady = true;
      }
      bridge.map.on("style.load", () => {
        styleReady = true;
      });
      bridge.map.on("load", () => {
        styleReady = true;
      });
    }
  }

  window.FondoCosta3D = {
    init,
    is3DActive: () => active,
    enter3D,
    exit3D,
    getActiveTide,
    syncLiveTide,
    syncTideClock,
    resetToLiveTide: () => resetToLiveTide(true),
    setTideDrawerOpen,
    sampleElevationCached,
    sampleElevationAsync,
    getDemDiagnostics,
    refreshToponyms: () => {
      syncToponymsSource();
    }
  };
})();
