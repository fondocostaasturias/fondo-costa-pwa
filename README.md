# Fondo Costa Asturias

Carta batimétrica, relieve costero 3D y mapa de sustratos marinos de Asturias orientado a la pesca recreativa desde costa (simulación de lance y cálculo de riesgo de enroque), **100 % estática**, sin backend propio, sin analítica ni peticiones de red a APIs o CDNs de terceros en tiempo de ejecución, y con soporte offline completo.

## Qué es el proyecto

**Fondo Costa Asturias** (`index.html`) es una aplicación web progresiva (PWA, `manifest.webmanifest`) diseñada para consultar el tipo de fondo marino, la profundidad estimada y el relieve costero/intermareal a lo largo del litoral asturiano antes y durante una jornada de pesca desde costa:

- **Análisis de sustrato y riesgo de enroque (modo 2D Fondos):** evaluación puntual del fondo en el punto de caída y a lo largo de la trayectoria de recogida, con simulación interactiva de lance (distancia hasta `300 m`, rumbo `0°–359°`, arrastre del objetivo en mapa, GPS y brújula del dispositivo) y capa física opcional 2D (bosques, praderas, playas, acantilados, marismas, muelles y sendas).
- **Relieve costero 3D, batimetría e isobatas (`js/viewer-3d.js`):** visualización 3D continua tierra-mar sobre Cero Hidrográfico de Gijón (`LAT`) con sombreado direccional, isobatas sumergidas (`-20 m` a `+2,5 m`), estimación de profundidad sobre DEM/isobatas y simulación visual de marea en tiempo real, por fecha/hora o mediante deslizador manual (`0,0–4,5 m`).
- **Marea astronómica y utilidades de campo:** estimación astronómica offline de marea (`js/tide.js`, referencia Gijón con aproximaciones prácticas para pesca desde costa), buscador instantáneo de topónimos costeros, modo visión nocturna, limpieza de interfaz y bloqueo de pantalla (*Wake Lock*).
- **Privacidad estricta y cero peticiones externas en ejecución:**
  - Política de seguridad en `index.html` con CSP restrictiva (`default-src 'self'; connect-src 'self'; script-src 'self'; ...`) y `<meta name="referrer" content="no-referrer">`.
  - La ubicación devuelta por la API de geolocalización del navegador se procesa exclusivamente en local y nunca se transmite fuera del dispositivo.
  - `sw.js` bloquea explícitamente cualquier petición `http:`/`https:` hacia orígenes externos (`Response.error()`).
- **Soporte offline completo:**
  - Service Worker (`sw.js`, caché `fondo-costa-v18`) que precachea los **18 activos** base de la aplicación (HTML, CSS, JS, documentos legales `ATTRIBUTION.md` y `LICENSE`, librerías locales y capas 2D) y cachea bajo demanda los **2 archivos PMTiles 3D** (`asturias-terrain-dem.pmtiles` y `asturias-contours.pmtiles`) resolviendo peticiones HTTP `Range` (`206 Partial Content`) directamente desde la Cache Storage.
  - Persistencia exclusivamente local en `localStorage` para los pesqueros favoritos (`fondo_costa_favorites_v1`), la preferencia de modo visión nocturna (`fondo_costa_night_mode_v1`), la capa física 2D (`fondo_costa_physical_layer_v1`) y la aceptación del aviso de uso (`fondo_costa_nav_ack_v1`).

---

## Fuentes de datos y metodología (transparencia cartográfica)

El proyecto mantiene separadas las capas cartográficas según su origen y licencia para garantizar la trazabilidad de datos:

| Archivo | Contenido | Fuente | Licencia |
| :--- | :--- | :--- | :--- |
| `data/asturias-fondos.geojson` | Sustratos de mar abierto (**169 polígonos**, escala Folk real `folk5` y `folk7`, coords a 5 decimales) | EMODnet Geology — *Seabed Substrate 1:250k* (IGME / IEO-CSIC) | CC BY 4.0 |
| `data/asturias-detalle-costa.pmtiles` | Rugosidad intermareal y relieve costero (`rugosidad_costa`, `clase = 1`, zooms 10–15) | IGN / CNIG — Modelo Digital del Terreno 5 m (MDT05) | CC BY 4.0 |
| `data/asturias-terrain-dem.pmtiles` | Relieve continuo tierra-mar Terrarium PNG sobre LAT Gijón (`-30 m` a interior, zooms 8–14) | IGN / CNIG (MDT05 y MDT25) + EMODnet Bathymetry (`emodnet__mean`) | CC BY 4.0 |
| `data/asturias-contours.pmtiles` | Curvas costeras e isobatas sumergidas (`-20 m` a `+2,5 m`, capa `contours`, zooms 8–14) | IGN / CNIG (MDT05/MDT25) + EMODnet Bathymetry | CC BY 4.0 |
| `data/asturias.pmtiles` | Cartografía base vectorial offline (zooms 0–14: tierra, usos del suelo, agua, vías y lugares) | OpenStreetMap + Natural Earth / Protomaps Basemap | ODbL 1.0 (OSM) / Dominio público (NE) / BSD-3-Clause (empaquetado) |
| `data/asturias-rias.geojson` | Sustratos estuáricos e intermareales de rías (**162 polígonos**, sin solapamiento con EMODnet) | OpenStreetMap | ODbL 1.0 |
| `data/toponimos-costa.json` | Nomenclátor costero offline (**211 entradas**) | OpenStreetMap / Protomaps | ODbL 1.0 |
| `js/tide.js` | Síntesis armónica astronómica offline de marea (ref. Gijón `-5,66°`, `Z0 = 2,40 m`, sin efecto meteo) | Calibración local orientativa (ref. técnica IHO / FES2014, LEGOS/CNES) | Código propio MIT (parámetros orientativos, sin redistribución oficial) |

### Detalle de cada capa

- **Sustratos de mar abierto (`data/asturias-fondos.geojson`, 169 polígonos):** procedentes de **EMODnet Geology** (*Seabed Substrate 1:250k*, compilación regional IGME / IEO-CSIC para la costa de Asturias), bajo licencia **CC BY 4.0**, con clasificación geológica real en escala Folk (`folk5` y `folk7`), recortados al litoral asturiano con simplificación de atributos y redondeo de coordenadas a 5 decimales.
- **Relieve costero y rugosidad intermareal (`data/asturias-detalle-costa.pmtiles`):** derivado del Modelo Digital del Terreno de paso de malla 5 m (**MDT05**) del Instituto Geográfico Nacional (IGN / CNIG, © Instituto Geográfico Nacional), bajo licencia **CC BY 4.0**. Empaqueta la capa vectorial `rugosidad_costa` (`clase = 1`, zooms 10 a 15) para destacar zonas rocosas e irregulares en la franja intermareal.
- **Relieve continuo 3D y curvas/isobatas (`data/asturias-terrain-dem.pmtiles`, `data/asturias-contours.pmtiles`):** fusión continua del **MDT05** costero y **MDT25** interior (IGN / CNIG, CC BY 4.0) unificados al Cero Hidrográfico de Gijón (`LAT`, `-2,30 m` respecto a NMMA Alicante) con la batimetría **EMODnet Bathymetry** (`emodnet__mean`, `-30 m` a `0 m` LAT, CC BY 4.0), empaquetados en zooms 8 a 14 en formato Terrarium PNG y curvas vectoriales (`-20 m`, `-15 m`, `-10 m`, `-5 m`, `-3 m`, `-2 m`, `-1 m`, `0 m`, `+1 m`, `+2,5 m`).
- **Cartografía base terrestre y costera (`data/asturias.pmtiles`, zooms 0–14):** extracto regional PMTiles de Asturias generado con **Protomaps** (BSD-3-Clause) a partir de datos de **OpenStreetMap** (© Colaboradores de OpenStreetMap, licencia **ODbL 1.0**) y **Natural Earth** (dominio público en zooms bajos), que aporta tierra firme, acantilados, láminas y cursos de agua, usos del suelo, red viaria/sendas y lugares offline.
- **Sustratos estuáricos e intermareales de rías (`data/asturias-rias.geojson`, 162 polígonos):** extraídos de **OpenStreetMap** bajo licencia **ODbL 1.0** en un archivo separado para respetar el aislamiento de licencias respecto a EMODnet, y recortados geométricamente sin solapamiento respecto a `data/asturias-fondos.geojson`.
- **Topónimos costeros (`data/toponimos-costa.json`, 211 entradas):** nomenclátor local derivado de OpenStreetMap (ODbL 1.0) / Protomaps que agrupa playas, cabos, puertos, rías, ensenadas, villas y zonas costeras de Asturias para búsqueda instantánea offline y etiquetado en 3D.

> **Aviso metodológico sobre `data/asturias-rias.geojson` (OpenStreetMap):**
> OpenStreetMap **no contiene muestreos geológicos en escala Folk**. Por ello, la asignación de atributos `folk5` y `folk7` en las rías es una **equivalencia funcional orientativa** derivada de etiquetas reales de cobertura superficial de OSM (`natural=beach`, `wetland=tidalflat`/`saltmarsh`, `natural=water` + `water=tidal`/`estuary`, `man_made=breakwater`/`pier`, `natural=bare_rock`) hacia cuatro categorías prácticas de sustrato. En todos los registros se incluye explícitamente `(OSM)` en el atributo `detalle` para distinguirlos de los datos geológicos oficiales de EMODnet:
>
> | Etiquetas OSM de origen | `folk7` | `folk5` | Descripción (`detalle`) |
> | :--- | :--- | :--- | :--- |
> | `natural=beach` | `2. Sand` | `2. Sand` | `Arena estuárica / playa interior (OSM)` |
> | `wetland=tidalflat`, `wetland=saltmarsh` | `11. Mud` | `1. Mud to muddy Sand` | `Marisma / fango intermareal (OSM)` |
> | `natural=water` + `water=tidal`/`estuary` | `12. sandy Mud` | `1. Mud to muddy Sand` | `Canal de ría / fango arenoso (OSM)` |
> | `man_made=breakwater`/`pier`, `natural=bare_rock` | `5. Rock & boulders` | `5. Rock & boulders` | `Roca / escollera intermareal (OSM)` |

### Marea astronómica y aproximaciones prácticas (`js/tide.js`)

La predicción offline ejecuta síntesis armónica astronómica tomando **Gijón (`-5,66°`)** como referencia armónica base sobre cero hidrográfico (`Z0 = 2,40 m`, 9 constituyentes: `M2, S2, N2, K2, K1, O1, P1, Q1, M4`, sin corrección meteorológica). Sobre ese cálculo base se incorporan tres aproximaciones prácticas orientadas a la pesca desde costa:

- **Desfase horario geográfico por longitud:** corrección lineal a lo largo del litoral asturiano de `~11 min/grado` respecto a Gijón, acotada entre `-7,2°` y `-4,4°` (negativo al oeste y positivo al este). Es una aproximación geográfica orientativa y **no equivale a una estación armónica local**.
- **Índice estimado de intensidad mareal:** valor entre `20` y `120` calculado a partir de la semiamplitud del ciclo en curso normalizada respecto a una semiamplitud de referencia de `2,15 m`, y clasificado en **mareas muertas** (`< 45`), **mareas medias** (`45–79`) o **mareas vivas** (`≥ 80`). Es un indicador interno de amplitud relativa y **no equivale al coeficiente oficial**.
- **Hora de carrera y regla aproximada de los doceavos:** división de cada fase de llenante o vaciante en seis horas proporcionales con la secuencia `1/12, 2/12, 3/12, 3/12, 2/12, 1/12` como indicación de la **variación aproximada del nivel del mar**, **no de la velocidad real de corriente** ni del volumen desplazado.

---

## Arquitectura y despliegue local

### Stack y estructura

Sin procesos de compilación ni dependencias externas en tiempo de ejecución: HTML, CSS y JavaScript vanilla junto con las librerías de renderizado alojadas localmente en `vendor/`:

- **MapLibre GL JS `v4.7.1`** (`vendor/maplibre-gl.js`, `vendor/maplibre-gl.css`, `vendor/maplibre-gl.LICENSE.txt`) — licencia BSD-3-Clause.
- **PMTiles JS `v3.2.0`** (`vendor/pmtiles.js`, `vendor/pmtiles.LICENSE.txt`) — licencia BSD-3-Clause.

```text
fondo-costa-pwa/
├── index.html                           # Interfaz PWA, CSP estricta, modales legales y carga local
├── manifest.webmanifest                 # Manifiesto PWA offline
├── sw.js                                # Service Worker (caché fondo-costa-v18 + Range 206)
├── ATTRIBUTION.md                       # Detalle completo de fuentes, transformaciones y licencias
├── LICENSE                              # Licencia MIT (solo código fuente propio)
├── css/
│   └── style.css                        # Estilos UI, panel 3D y modo visión nocturna
├── js/
│   ├── app.js                           # Mapa 2D, sustratos, lance, GPS/brújula y localStorage
│   ├── viewer-3d.js                     # Relieve 3D Terrarium, marea visual, isobatas y profundidad
│   └── tide.js                          # Síntesis armónica astronómica offline de marea
├── icons/
│   ├── icon.svg                         # Icono vectorial PWA
│   └── icon-512.png                     # Icono ráster 512×512
├── vendor/
│   ├── maplibre-gl.js                   # MapLibre GL JS v4.7.1
│   ├── maplibre-gl.css                  # Estilos MapLibre GL JS v4.7.1
│   ├── maplibre-gl.LICENSE.txt          # Licencia BSD-3-Clause + avisos de MapLibre GL JS
│   ├── pmtiles.js                       # PMTiles JS v3.2.0
│   └── pmtiles.LICENSE.txt              # Licencia BSD-3-Clause de PMTiles JS (Protomaps LLC)
└── data/
    ├── asturias.pmtiles                 # Cartografía base offline z0–14 (OSM + Natural Earth / Protomaps)
    ├── asturias-detalle-costa.pmtiles   # Rugosidad intermareal MDT05 z10–15 (IGN / CNIG)
    ├── asturias-terrain-dem.pmtiles     # DEM continuo tierra-mar Terrarium z8–14 (IGN/CNIG + EMODnet)
    ├── asturias-contours.pmtiles        # Curvas costeras e isobatas z8–14 (IGN/CNIG + EMODnet)
    ├── asturias-fondos.geojson          # Sustratos mar abierto, 169 polígonos (EMODnet)
    ├── asturias-rias.geojson            # Sustratos de rías, 162 polígonos (OSM)
    └── toponimos-costa.json             # Nomenclátor costero, 211 entradas (OSM)
```

### Despliegue local

La aplicación debe servirse por HTTP/HTTPS (no mediante `file://`) para permitir `fetch`, el registro del Service Worker (`sw.js`) y las peticiones `Range` sobre los archivos `.pmtiles`:

```bash
python3 -m http.server 8080
```

Después, abre `http://localhost:8080` en el navegador (`localhost` es contexto seguro para Service Worker, geolocalización y sensores). Una vez completada la primera carga y activada la caché `fondo-costa-v18`, la aplicación 2D funciona sin conexión y las capas 3D se cachean automáticamente bajo demanda al abrir el modo 3D.

---

## Licencias y aviso de uso

- **Código fuente propio:** licencia MIT ([`LICENSE`](LICENSE)). No aplica a las librerías de terceros en `vendor/` (BSD-3-Clause) ni a los datos en `data/` (CC BY 4.0, ODbL 1.0 y dominio público).
- **Atribución completa:** consulta [`ATTRIBUTION.md`](ATTRIBUTION.md) para el detalle completo de fuentes, transformaciones, licencias de datos y dependencias locales.

Tanto la cartografía geológica a escala 1:250.000, la equivalencia orientativa de sustratos de rías (OSM), la capa de rugosidad intermareal derivada del MDT05 (5 m), el relieve continuo 3D, las estimaciones de profundidad y las isobatas sumergidas como la estimación astronómica offline de marea tienen carácter **exclusivamente orientativo para pesca recreativa desde costa y no son aptos para navegación marítima**. Este proyecto es independiente y no cuenta con respaldo ni relación oficial con IGN/CNIG, EMODnet, IGME, IEO-CSIC, OpenStreetMap, Protomaps, IHO ni LEGOS/CNES.
