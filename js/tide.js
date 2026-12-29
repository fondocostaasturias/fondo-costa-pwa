(() => {
  "use strict";

  const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
  const DEG2RAD = Math.PI / 180;
  const MINUTE_MS = 60000;
  const HOUR_MS = 3600000;

  // Modelo armónico base referido a Gijón sobre cero hidrográfico (LAT).
  // La corrección horaria por longitud respecto a Gijón es una aproximación geográfica
  // lineal acotada al litoral asturiano y NO constituye un modelo armónico local.
  const GIJON_LON = -5.66;
  const LON_MIN = -7.2;
  const LON_MAX = -4.4;
  const OFFSET_MIN_PER_DEG = 11;
  const Z0 = 2.40;

  // Semiamplitud de referencia para normalizar el índice estimado de intensidad mareal (no coeficiente oficial).
  const REF_SEMIAMPLITUDE_M = 2.15;
  const MIN_ESTIMATED_COEFF = 20;
  const MAX_ESTIMATED_COEFF = 120;

  // Ventana de búsqueda de extremos consecutivos (±16 h) para cubrir desigualdad diurna
  // y garantizar próxima pleamar y próxima bajamar incluso justo tras un extremo.
  const EXTREMUM_WINDOW_HOURS = 16;
  const EXTREMUM_STEP_MS = 10 * MINUTE_MS;
  const DERIVATIVE_HALF_STEP_MS = 10000;
  const BISECTION_ITERS = 20;
  const MIN_EXTREMUM_GAP_MS = 30 * MINUTE_MS;

  const LON_CORRECTION_NOTE =
    "Aproximación geográfica por longitud respecto a Gijón; no es un modelo armónico local.";
  const INTENSITY_NOTE =
    "Índice estimado de intensidad mareal a partir de la semiamplitud del ciclo; no es un coeficiente oficial de marea.";
  const TWELFTHS_NOTE =
    "Regla aproximada de los doceavos sobre la variación del nivel del mar; no mide volumen ni velocidad real de corriente.";

  // Constituyentes armónicos de referencia para Gijón (amplitudes en m y fases de Greenwich G en UTC)
  const CONSTITUENTS = [
    { name: "M2", H: 1.335, G: 92.3 },
    { name: "S2", H: 0.465, G: 123.5 },
    { name: "N2", H: 0.275, G: 73.5 },
    { name: "K2", H: 0.130, G: 121.0 },
    { name: "K1", H: 0.068, G: 72.0 },
    { name: "O1", H: 0.063, G: 325.0 },
    { name: "P1", H: 0.022, G: 62.0 },
    { name: "Q1", H: 0.019, G: 280.0 },
    { name: "M4", H: 0.015, G: 250.0 }
  ];

  // Regla aproximada de los doceavos por hora de carrera (1ª a 6ª)
  const TWELFTHS_RULE = [
    { hour: 1, twelfths: 1, fraction: "1/12", variationLabel: "variación suave" },
    { hour: 2, twelfths: 2, fraction: "2/12", variationLabel: "variación moderada" },
    { hour: 3, twelfths: 3, fraction: "3/12", variationLabel: "variación intensa" },
    { hour: 4, twelfths: 3, fraction: "3/12", variationLabel: "variación intensa" },
    { hour: 5, twelfths: 2, fraction: "2/12", variationLabel: "variación moderada" },
    { hour: 6, twelfths: 1, fraction: "1/12", variationLabel: "variación suave" }
  ];

  function normDeg(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function resolveTimestamp(dateOrMs) {
    if (dateOrMs instanceof Date) {
      const t = dateOrMs.getTime();
      return Number.isFinite(t) ? t : Date.now();
    }
    if (typeof dateOrMs === "number" && Number.isFinite(dateOrMs)) {
      return dateOrMs;
    }
    if (typeof dateOrMs === "string" && dateOrMs.trim() !== "") {
      const parsed = Date.parse(dateOrMs);
      if (Number.isFinite(parsed)) return parsed;
    }
    return Date.now();
  }

  function clampLon(lon) {
    if (typeof lon !== "number" || !Number.isFinite(lon)) return GIJON_LON;
    return Math.max(LON_MIN, Math.min(LON_MAX, lon));
  }

  function formatOffsetText(offsetMinutes) {
    if (offsetMinutes === 0) return "0 min ref. Gijón";
    const sign = offsetMinutes > 0 ? "+" : "";
    return `${sign}${offsetMinutes} min ref. Gijón`;
  }

  // Corrección horaria por longitud: aproximación geográfica lineal respecto a Gijón (-5.66°)
  // Negativo al oeste de Gijón, positivo al este.
  function getLongitudeCorrection(lon) {
    const clampedLon = clampLon(lon);
    const rawOffset = Math.round((clampedLon - GIJON_LON) * OFFSET_MIN_PER_DEG);
    const offsetMinutes = rawOffset === 0 ? 0 : rawOffset;
    const offsetText = formatOffsetText(offsetMinutes);

    return {
      reference: "Gijón",
      referenceLon: GIJON_LON,
      clampedLon,
      offsetMinutes,
      offsetText,
      isGeographicApproximation: true,
      note: LON_CORRECTION_NOTE
    };
  }

  function astroArgs(ms) {
    const d = (ms - J2000_MS) / 86400000;
    const utcDate = new Date(ms);
    const utcHours =
      utcDate.getUTCHours() +
      utcDate.getUTCMinutes() / 60 +
      utcDate.getUTCSeconds() / 3600 +
      utcDate.getUTCMilliseconds() / 3600000;

    // Longitudes medias astronómicas (grados, época J2000.0)
    const s = normDeg(218.3164477 + 13.17639648 * d);
    const h = normDeg(280.46646 + 0.98564736 * d);
    const p = normDeg(83.3532465 + 0.11140353 * d);
    const N = normDeg(125.04452 - 0.05295377 * d);

    // Ángulos horarios respecto al paso superior en Greenwich (convención Schureman)
    const t = normDeg(15 * utcHours - 180);
    const tau0 = normDeg(t + h - s);

    return { t, tau0, s, h, p, N };
  }

  function nodalFactors(Ndeg) {
    const Nr = Ndeg * DEG2RAD;
    const cosN = Math.cos(Nr);
    const cos2N = Math.cos(2 * Nr);
    const cos3N = Math.cos(3 * Nr);
    const sinN = Math.sin(Nr);
    const sin2N = Math.sin(2 * Nr);
    const sin3N = Math.sin(3 * Nr);

    const fM2 = 1.0004 - 0.0373 * cosN + 0.0002 * cos2N;
    const uM2 = -2.14 * sinN;
    const fK2 = 1.0241 + 0.2863 * cosN + 0.0083 * cos2N - 0.0015 * cos3N;
    const uK2 = -17.74 * sinN + 0.68 * sin2N - 0.04 * sin3N;
    const fK1 = 1.0060 + 0.1150 * cosN - 0.0088 * cos2N + 0.0006 * cos3N;
    const uK1 = -8.86 * sinN + 0.68 * sin2N - 0.07 * sin3N;
    const fO1 = 1.0089 + 0.1871 * cosN - 0.0147 * cos2N + 0.0014 * cos3N;
    const uO1 = 10.80 * sinN - 1.34 * sin2N + 0.19 * sin3N;

    return {
      M2: { f: fM2, u: uM2 },
      S2: { f: 1.0, u: 0.0 },
      N2: { f: fM2, u: uM2 },
      K2: { f: fK2, u: uK2 },
      K1: { f: fK1, u: uK1 },
      O1: { f: fO1, u: uO1 },
      P1: { f: 1.0, u: 0.0 },
      Q1: { f: fO1, u: uO1 },
      M4: { f: fM2 * fM2, u: 2 * uM2 }
    };
  }

  function equilibriumV(name, a) {
    switch (name) {
      case "M2": return 2 * a.tau0;
      case "S2": return 2 * a.t;
      case "N2": return 2 * a.tau0 - a.s + a.p;
      case "K2": return 2 * a.t + 2 * a.h;
      case "K1": return a.t + a.h - 90;
      case "O1": return a.tau0 - a.s + 90;
      case "P1": return a.t - a.h + 90;
      case "Q1": return a.tau0 - 2 * a.s + a.p + 90;
      case "M4": return 4 * a.tau0;
      default: return 0;
    }
  }

  // Evalúa el modelo armónico base de Gijón en un instante UTC (ms)
  function evaluateGijonHeight(baseMs) {
    const args = astroArgs(baseMs);
    const nodal = nodalFactors(args.N);

    let height = Z0;
    for (const c of CONSTITUENTS) {
      const nf = nodal[c.name];
      const angleRad = (equilibriumV(c.name, args) + nf.u - c.G) * DEG2RAD;
      height += nf.f * c.H * Math.cos(angleRad);
    }
    return height;
  }

  // Coherencia de signo: la altura en la longitud consultada en el instante t
  // corresponde al modelo base de Gijón evaluado en (t - offsetMinutes).
  function predictHeight(dateOrMs, lon) {
    const validMs = resolveTimestamp(dateOrMs);
    const correction = getLongitudeCorrection(lon);
    return evaluateGijonHeight(validMs - correction.offsetMinutes * MINUTE_MS);
  }

  function baseDerivative(baseMs) {
    return (
      evaluateGijonHeight(baseMs + DERIVATIVE_HALF_STEP_MS) -
      evaluateGijonHeight(baseMs - DERIVATIVE_HALF_STEP_MS)
    );
  }

  function bisectExtremum(loMs, hiMs, isMax) {
    let lo = loMs;
    let hi = hiMs;
    for (let iter = 0; iter < BISECTION_ITERS; iter++) {
      const mid = (lo + hi) / 2;
      const dMid = baseDerivative(mid);
      if (isMax ? dMid > 0 : dMid < 0) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const extMs = Math.round((lo + hi) / 2);
    return {
      type: isMax ? "pleamar" : "bajamar",
      ms: extMs,
      heightRaw: evaluateGijonHeight(extMs)
    };
  }

  function findExtremaInWindow(baseNowMs) {
    const halfWindowMs = EXTREMUM_WINDOW_HOURS * HOUR_MS;
    const startMs = Math.floor((baseNowMs - halfWindowMs) / EXTREMUM_STEP_MS) * EXTREMUM_STEP_MS;
    const endMs = Math.ceil((baseNowMs + halfWindowMs) / EXTREMUM_STEP_MS) * EXTREMUM_STEP_MS;
    const extrema = [];

    let prevMs = startMs;
    let prevD = baseDerivative(prevMs);

    for (let currMs = startMs + EXTREMUM_STEP_MS; currMs <= endMs; currMs += EXTREMUM_STEP_MS) {
      const currD = baseDerivative(currMs);
      let found = null;

      if (prevD > 0 && currD <= 0) {
        found = bisectExtremum(prevMs, currMs, true);
      } else if (prevD < 0 && currD >= 0) {
        found = bisectExtremum(prevMs, currMs, false);
      }

      if (found) {
        const last = extrema[extrema.length - 1];
        if (!last || found.ms - last.ms >= MIN_EXTREMUM_GAP_MS) {
          extrema.push(found);
        } else if (last.type === found.type) {
          const isBetter =
            found.type === "pleamar"
              ? found.heightRaw > last.heightRaw
              : found.heightRaw < last.heightRaw;
          if (isBetter) {
            extrema[extrema.length - 1] = found;
          }
        }
      }

      prevMs = currMs;
      prevD = currD;
    }

    return extrema;
  }

  function findBracketingExtrema(baseNowMs, extremaList = null) {
    const extrema = Array.isArray(extremaList) ? extremaList : findExtremaInWindow(baseNowMs);
    for (let i = 0; i < extrema.length - 1; i++) {
      const prev = extrema[i];
      const next = extrema[i + 1];
      if (prev.ms <= baseNowMs && baseNowMs < next.ms && prev.type !== next.type) {
        return { prevBase: prev, nextBase: next };
      }
    }

    // Respaldo defensivo en caso extremo (no debería alcanzarse con ventana ±14 h)
    const isRising = baseDerivative(baseNowMs) >= 0;
    const halfCycleMs = Math.round(6.21 * HOUR_MS);
    const prevMs = baseNowMs - Math.round(halfCycleMs / 2);
    const nextMs = baseNowMs + Math.round(halfCycleMs / 2);
    return {
      prevBase: {
        type: isRising ? "bajamar" : "pleamar",
        ms: prevMs,
        heightRaw: evaluateGijonHeight(prevMs)
      },
      nextBase: {
        type: isRising ? "pleamar" : "bajamar",
        ms: nextMs,
        heightRaw: evaluateGijonHeight(nextMs)
      }
    };
  }

  function classifyIntensity(estimatedCoefficient) {
    if (estimatedCoefficient < 45) return "Mareas muertas";
    if (estimatedCoefficient < 80) return "Mareas medias";
    return "Mareas vivas";
  }

  function computeTwelfths(validMs, prevEventMs, nextEventMs, isRising) {
    const phase = isRising ? "llenante" : "vaciante";
    const durationMs = Math.max(1, nextEventMs - prevEventMs);
    const rawProgress = (validMs - prevEventMs) / durationMs;
    const progress = Math.max(0, Math.min(1, rawProgress));
    const hourIndex = Math.max(0, Math.min(5, Math.floor(progress * 6)));
    const rule = TWELFTHS_RULE[hourIndex];
    const description = `${rule.hour}ª hora de ${phase} · ${rule.variationLabel} (${rule.fraction})`;

    return {
      phase,
      progress: Number(progress.toFixed(4)),
      hour: rule.hour,
      twelfths: rule.twelfths,
      fraction: rule.fraction,
      variationLabel: rule.variationLabel,
      description,
      note: TWELFTHS_NOTE
    };
  }

  function formatLocalHHMM(date) {
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function formatRemaining(minutes) {
    const total = Math.max(1, Math.round(minutes));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h <= 0) return `${m}m`;
    return `${h}h ${String(m).padStart(2, "0")}m`;
  }

  function formatExtremumEvent(extBase, offsetMs, referenceMs) {
    if (!extBase) return null;
    const eventMs = extBase.ms + offsetMs;
    const eventDate = new Date(eventMs);
    const event = {
      type: extBase.type,
      label: extBase.type === "pleamar" ? "Plea" : "Baja",
      ms: eventMs,
      date: eventDate,
      timeText: formatLocalHHMM(eventDate),
      height: Number(extBase.heightRaw.toFixed(2))
    };
    if (typeof referenceMs === "number" && Number.isFinite(referenceMs)) {
      const minutesRemaining = Math.max(1, Math.round((eventMs - referenceMs) / MINUTE_MS));
      event.minutesRemaining = minutesRemaining;
      event.remainingText = formatRemaining(minutesRemaining);
    }
    return event;
  }

  function normalizeExtremumType(type) {
    const raw = String(type || "").toLowerCase().trim();
    if (raw === "pleamar" || raw === "high" || raw === "plea") return "pleamar";
    if (raw === "bajamar" || raw === "low" || raw === "baja") return "bajamar";
    return null;
  }

  function getNextExtremum(dateOrMs, type, lon = GIJON_LON, minLeadMs = MINUTE_MS) {
    const targetType = normalizeExtremumType(type);
    if (!targetType) return null;

    const validMs = resolveTimestamp(dateOrMs);
    const lonCorrection = getLongitudeCorrection(lon);
    const offsetMs = lonCorrection.offsetMinutes * MINUTE_MS;
    const baseNowMs = validMs - offsetMs;
    const leadMs = typeof minLeadMs === "number" && Number.isFinite(minLeadMs) && minLeadMs >= 0
      ? minLeadMs
      : MINUTE_MS;

    const extrema = findExtremaInWindow(baseNowMs);
    const match = extrema.find(
      (ext) => ext.type === targetType && ext.ms > baseNowMs + leadMs
    );
    if (!match) return null;
    return formatExtremumEvent(match, offsetMs, validMs);
  }

  function getTideState(dateOrMs, lon = GIJON_LON) {
    const validMs = resolveTimestamp(dateOrMs);
    const lonCorrection = getLongitudeCorrection(lon);
    const offsetMs = lonCorrection.offsetMinutes * MINUTE_MS;
    const baseNowMs = validMs - offsetMs;

    const currentHeightRaw = evaluateGijonHeight(baseNowMs);
    const extrema = findExtremaInWindow(baseNowMs);
    const { prevBase, nextBase } = findBracketingExtrema(baseNowMs, extrema);

    // Coherencia de signo: a los instantes de pleamar y bajamar del modelo base de Gijón
    // se les suma (+ offsetMinutes) para obtener la hora estimada en la longitud consultada.
    const prevEventMs = prevBase.ms + offsetMs;
    const nextEventMs = nextBase.ms + offsetMs;

    const isRising = nextBase.type === "pleamar";

    // Índice estimado de intensidad mareal a partir de la semiamplitud del ciclo actual
    const semiamplitudeRaw = Math.abs(nextBase.heightRaw - prevBase.heightRaw) / 2;
    const rawEstimatedCoeff = Math.round((semiamplitudeRaw / REF_SEMIAMPLITUDE_M) * 100);
    const estimatedCoefficient = Math.max(
      MIN_ESTIMATED_COEFF,
      Math.min(MAX_ESTIMATED_COEFF, rawEstimatedCoeff)
    );
    const intensityLabel = classifyIntensity(estimatedCoefficient);

    // Hora de carrera y regla aproximada de los doceavos
    const twelfths = computeTwelfths(validMs, prevEventMs, nextEventMs, isRising);

    const prevEvent = formatExtremumEvent(prevBase, offsetMs);
    const nextEvent = formatExtremumEvent(nextBase, offsetMs, validMs);

    const nextHighBase = extrema.find((ext) => ext.type === "pleamar" && ext.ms > baseNowMs);
    const nextLowBase = extrema.find((ext) => ext.type === "bajamar" && ext.ms > baseNowMs);
    const nextHigh = nextHighBase
      ? formatExtremumEvent(nextHighBase, offsetMs, validMs)
      : (nextBase.type === "pleamar" ? nextEvent : null);
    const nextLow = nextLowBase
      ? formatExtremumEvent(nextLowBase, offsetMs, validMs)
      : (nextBase.type === "bajamar" ? nextEvent : null);

    return {
      timestamp: validMs,
      date: new Date(validMs),
      height: Number(currentHeightRaw.toFixed(2)),
      state: isRising ? "Subiendo" : "Bajando",
      phase: isRising ? "llenante" : "vaciante",
      phaseLabel: isRising ? "Llenante" : "Vaciante",
      isRising,
      lon: lonCorrection.clampedLon,
      offsetMinutes: lonCorrection.offsetMinutes,
      offsetText: lonCorrection.offsetText,
      lonCorrection,
      semiamplitude: Number(semiamplitudeRaw.toFixed(2)),
      estimatedCoefficient,
      intensityLabel,
      intensityNote: INTENSITY_NOTE,
      twelfths,
      prevEvent,
      nextEvent,
      nextHigh,
      nextLow
    };
  }

  window.AsturiasTide = {
    getTideState,
    evaluateAt: getTideState,
    getNextExtremum,
    predictHeight,
    getLongitudeCorrection
  };
})();
