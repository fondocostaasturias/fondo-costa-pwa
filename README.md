# Fondo Costa Asturias

Carta batimétrica y de sustratos costeros de Asturias orientada a la pesca recreativa desde costa (simulación de lance y cálculo de riesgo de enroque), **100 % estática**, sin backend, sin rastreo ni peticiones de red externas, y con soporte offline completo.

## Qué es el proyecto

**Fondo Costa Asturias** (`index.html`) es una aplicación web progresiva (PWA, `manifest.webmanifest`) diseñada para consultar el tipo de fondo marino y el relieve intermareal a lo largo del litoral asturiano antes y durante una jornada de pesca desde costa:

- **Análisis de sustrato y riesgo de enroque:** evaluación puntual del fondo en el punto de caída y a lo largo de la trayectoria de recogida, con simulación interactiva de lance (distancia hasta `300 m`, rumbo `0°–359°`, arrastre del objetivo en mapa, GPS y brújula del dispositivo).
- **Marea astronómica y utilidades de campo:** estimación astronómica offline de marea (`js/tide.js`, referencia Gijón con aproximaciones prácticas para pesca desde costa), buscador instantáneo de topónimos costeros, modo visión nocturna y bloqueo de pantalla (*Wake Lock*).
- **Privacidad estricta y cero peticiones externas:**
  - Política de seguridad en `index.html` con CSP restrictiva (`default-src 'self'; connect-src 'self'; script-src 'self'; ...`) y `<meta name="referrer" content="no-referrer">`.
  - La geolocalización del dispositivo se procesa exclusivamente en local.
  - `sw.js` bloquea explícitamente cualquier petición `http:`/`https:` hacia orígenes externos (`Response.error()`).
- **Soporte offline completo:**
  - Service Worker (`sw.js`, caché `fondo-costa-v11`) que precachea los 16 activos de la aplicación (HTML, CSS, JS, librerías locales y capas de datos) y resuelve peticiones HTTP `Range` (`206 Partial Content`) directamente desde la Cache Storage para servir los archivos `.pmtiles` sin conexión.
  - Persistencia local en `localStorage` para los pesqueros favoritos (`fondo_costa_favorites_v1`) y la preferencia de modo visión nocturna (`fondo_costa_night_mode_v1`).

---

## Fuentes de datos y metodología (transparencia cartográfica)

El proyecto mantiene separadas las capas cartográficas según su origen y licencia para garantizar la trazabilidad de datos:

| Archivo | Contenido | Fuente | Licencia |
| :--- | :--- | :--- | :--- |
| `data/asturias-detalle-costa.pmtiles` | Rugosidad intermareal y relieve costero (`rugosidad_costa`, `clase = 1`, zooms 10–15) | IGN / CNIG — Modelo Digital del Terreno 5 m (MDT05) | CC BY 4.0 |
| `data/asturias.pmtiles` | Cartografía base vectorial offline (tierra, costa, usos del suelo, aguas y vías) | OpenStreetMap / Protomaps | ODbL 1.0 (datos) / BSD-3 (empaquetado) |
| `data/asturias-fondos.geojson` | Sustratos de mar abierto (**169 polígonos**, escala Folk real `folk5` y `folk7`) | EMODnet Geology — *Seabed Substrate 1:250k* (IGME / IEO-CSIC) | CC BY 4.0 |
| `data/asturias-rias.geojson` | Sustratos estuáricos e intermareales de rías (**162 polígonos**, sin solapamiento con EMODnet) | OpenStreetMap | ODbL 1.0 |
| `data/toponimos-costa.json` | Nomenclátor costero offline (**211 entradas**) | OpenStreetMap / Protomaps | ODbL 1.0 |
| `js/tide.js` | Síntesis armónica astronómica offline de marea (ref. Gijón `-5,66°`, sin corrección meteorológica) | Constituyentes armónicos IHO / FES2014 (LEGOS/CNES) | Dominio público / CC BY 4.0 |

### Detalle de cada capa

- **Relieve costero y rugosidad intermareal (`data/asturias-detalle-costa.pmtiles`):** derivado del Modelo Digital del Terreno de paso de malla 5 m (**MDT05**) del Instituto Geográfico Nacional (IGN / CNIG, © Instituto Geográfico Nacional), bajo licencia **CC BY 4.0**. Empaqueta la capa vectorial `rugosidad_costa` (`clase = 1`, zooms 10 a 15) para destacar zonas rocosas e irregulares en la franja intermareal.
- **Cartografía base terrestre y costera (`data/asturias.pmtiles`):** extracto regional PMTiles de Asturias generado con **Protomaps** (BSD-3) a partir de datos de **OpenStreetMap** (© Colaboradores de OpenStreetMap, licencia **ODbL 1.0**), que aporta tierra firme, línea de costa, láminas de agua, usos del suelo y red viaria offline.
- **Sustratos de mar abierto (`data/asturias-fondos.geojson`, 169 polígonos):** procedentes de **EMODnet Geology** (*Seabed Substrate 1:250k*, compilación regional IGME / IEO-CSIC para la costa de Asturias), bajo licencia **CC BY 4.0**, con clasificación geológica real en escala Folk (`folk5` y `folk7`), recortados al litoral asturiano con simplificación de atributos y redondeo de coordenadas a 5 decimales.
- **Sustratos estuáricos e intermareales de rías (`data/asturias-rias.geojson`, 162 polígonos):** extraídos de **OpenStreetMap** bajo licencia **ODbL 1.0** en un archivo separado para respetar el aislamiento de licencias respecto a EMODnet, y recortados geométricamente para evitar cualquier solapamiento con `data/asturias-fondos.geojson`.
- **Topónimos costeros (`data/toponimos-costa.json`, 211 entradas):** nomenclátor local derivado de OpenStreetMap (ODbL 1.0) / Protomaps que agrupa playas, cabos, puertos, rías, ensenadas, villas y zonas costeras de Asturias para búsqueda instantánea offline.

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

La predicción offline ejecuta síntesis armónica astronómica tomando **Gijón (`-5,66°`)** como referencia armónica base sobre cero hidrográfico (9 constituyentes: $M_2, S_2, N_2, K_2, K_1, O_1, P_1, Q_1, M_4$, sin corrección meteorológica). Sobre ese cálculo base se incorporan tres aproximaciones prácticas orientadas a la pesca desde costa:

- **Desfase horario geográfico por longitud:** corrección lineal a lo largo del litoral asturiano de `~11 min/grado` respecto a Gijón, acotada entre `-7,2°` y `-4,4°` (negativo al oeste y positivo al este). Es una aproximación geográfica orientativa y **no equivale a una estación armónica local**.
- **Índice estimado de intensidad mareal:** valor entre `20` y `120` calculado a partir de la semiamplitud del ciclo en curso normalizada respecto a una semiamplitud de referencia de `2,15 m`, y clasificado en **mareas muertas** (`< 45`), **mareas medias** (`45–79`) o **mareas vivas** (`≥ 80`). Es un indicador interno de amplitud relativa y **no equivale al coeficiente oficial**.
- **Hora de carrera y regla aproximada de los doceavos:** división de cada fase de llenante o vaciante en seis horas proporcionales con la secuencia `1/12, 2/12, 3/12, 3/12, 2/12, 1/12` como indicación de la **variación aproximada del nivel del mar**, **no de la velocidad real de corriente** ni del volumen desplazado.

---

## Arquitectura y despliegue local

### Stack y estructura

Sin procesos de compilación ni dependencias externas en tiempo de ejecución: HTML, CSS y JavaScript vanilla junto con las librerías de renderizado alojadas localmente en `vendor/`:

- **MapLibre GL JS `v4.7.1`** (`vendor/maplibre-gl.js`, `vendor/maplibre-gl.css`) — licencia BSD-3-Clause.
- **PMTiles JS `v3.2.0`** (`vendor/pmtiles.js`) — licencia BSD-3-Clause.

```text
fondo-costa/
├── index.html                           # Interfaz PWA, CSP estricta y carga local
├── manifest.webmanifest                 # Manifiesto PWA offline
├── sw.js                                # Service Worker (caché fondo-costa-v11 + Range 206)
├── ATTRIBUTION.md                       # Detalle completo de fuentes y licencias
├── css/
│   └── style.css                        # Estilos UI y modo visión nocturna
├── js/
│   ├── app.js                           # Mapa, consulta de sustratos, lance, GPS/brújula y localStorage
│   └── tide.js                          # Síntesis armónica astronómica offline de marea
├── icons/
│   └── icon.svg                         # Icono vectorial PWA
├── vendor/
│   ├── maplibre-gl.js                   # MapLibre GL JS v4.7.1
│   ├── maplibre-gl.css                  # Estilos MapLibre GL JS v4.7.1
│   └── pmtiles.js                       # PMTiles JS v3.2.0
└── data/
    ├── asturias.pmtiles                 # Cartografía base offline (OSM / Protomaps)
    ├── asturias-detalle-costa.pmtiles   # Rugosidad intermareal MDT05 (IGN / CNIG)
    ├── asturias-fondos.geojson          # Sustratos mar abierto, 169 polígonos (EMODnet)
    ├── asturias-rias.geojson            # Sustratos de rías, 162 polígonos (OSM)
    └── toponimos-costa.json             # Nomenclátor costero, 211 entradas (OSM)
```

### Despliegue local

La aplicación debe servirse por HTTP/HTTPS (no mediante `file://`) para permitir `fetch`, el registro del Service Worker (`sw.js`) y las peticiones `Range` sobre los archivos `.pmtiles`:

```bash
python3 -m http.server 8080
```

Después, abre `http://localhost:8080` en el navegador (`localhost` es contexto seguro para Service Worker, geolocalización y sensores). Una vez completada la primera carga y activada la caché `fondo-costa-v11`, la aplicación funciona sin conexión.

---

## Licencias y aviso de uso

Consulta [`ATTRIBUTION.md`](ATTRIBUTION.md) para el detalle completo de atribuciones, licencias de datos y dependencias locales.

Tanto la cartografía geológica a escala 1:250.000, la capa de rugosidad intermareal derivada del MDT05 (5 m), la equivalencia orientativa de sustratos de rías (OSM) como la estimación astronómica offline de marea tienen carácter **exclusivamente orientativo para pesca recreativa desde costa y no son válidas para navegación marítima**.
