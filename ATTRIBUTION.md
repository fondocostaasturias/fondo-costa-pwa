# Atribución de Datos y Licencias

Esta aplicación es 100 % estática: no utiliza backend propio, analítica ni llamadas de red a APIs o CDNs de terceros en tiempo de ejecución (con independencia del alojamiento estático desde el que se sirvan los archivos, como GitHub Pages). Las coordenadas obtenidas mediante la API de geolocalización del navegador se procesan exclusivamente en local y solo se guardan en el `localStorage` del dispositivo si el usuario añade un pesquero favorito.

**Alcance de licencias:** La licencia MIT del archivo [`LICENSE`](LICENSE) aplica exclusivamente al código fuente propio de este proyecto y **no** se extiende a las librerías de terceros en `vendor/` (BSD-3-Clause) ni a los conjuntos de datos en `data/` (CC BY 4.0, ODbL 1.0 y dominio público), que conservan sus respectivas licencias originales.

## 1. Sustratos Marinos (Capa Geológica)
* **Fuente:** EMODnet Geology — *Seabed Substrate 1:250k* (compilación regional IGME / IEO-CSIC para la costa de Asturias).
* **Licencia:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **Archivo y transformación:** `data/asturias-fondos.geojson` (169 polígonos). Recorte geográfico al litoral asturiano, simplificación de atributos (`folk5`, `folk7`, `detalle`) y redondeo de coordenadas a 5 decimales.

## 2. Rugosidad Intermareal y Relieve Costero 3D (IGN/CNIG MDT05 y MDT25)
* **Fuente:** Instituto Geográfico Nacional (IGN) / Centro Nacional de Información Geográfica (CNIG) — *Modelo Digital del Terreno de paso de malla 5 m (MDT05)* en el corredor costero y *MDT25* en el interior (© Instituto Geográfico Nacional).
* **Licencia:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **Transformación a PMTiles:**
  * Derivación de zonas de alta rugosidad intermareal (`rugosidad_costa`, atributo `clase = 1`) empaquetada offline en `data/asturias-detalle-costa.pmtiles` (zooms 10 a 15).
  * Unificación al Cero Hidrográfico de Gijón (`LAT`, `-2,30 m` respecto a NMMA Alicante), fusión continua con batimetría EMODnet y codificación en teselas ráster Terrarium PNG en `data/asturias-terrain-dem.pmtiles` (zooms 8 a 14).
  * Extracción de curvas de nivel vectoriales costeras e isobatas sumergidas (`-20 m`, `-15 m`, `-10 m`, `-5 m`, `-3 m`, `-2 m`, `-1 m`, `0 m`, `+1 m`, `+2,5 m`, capa `contours`) empaquetadas en `data/asturias-contours.pmtiles` (zooms 8 a 14).

## 3. Batimetría Continua Costera (EMODnet Bathymetry)
* **Fuente:** EMODnet Bathymetry — *Digital Terrain Model (`emodnet__mean`, LAT)*.
* **Licencia:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **Transformación a PMTiles:** Recorte al litoral asturiano (`-30 m` a `0 m` LAT), interpolación y fusión batimétrica continua con el MDT05 costero en `data/asturias-terrain-dem.pmtiles`, y generación de isobatas sumergidas en `data/asturias-contours.pmtiles`.

## 4. Cartografía Base Offline, Rías y Topónimos (OpenStreetMap / Protomaps)
* **Fuente de datos:** [OpenStreetMap](https://www.openstreetmap.org/copyright) — © Colaboradores de OpenStreetMap (complementado en zooms bajos con Natural Earth, de dominio público, dentro del basemap de Protomaps).
* **Licencia de datos:** [Open Database License (ODbL 1.0)](https://opendatacommons.org/licenses/odbl/) para los datos de OpenStreetMap; dominio público para Natural Earth.
* **Cartografía base vectorial:** `data/asturias.pmtiles` (zooms 0 a 14), extracto regional de [Protomaps](https://protomaps.com/) Basemap (empaquetado BSD-3-Clause) del que la aplicación utiliza las capas de tierra y acantilados (`earth`), usos del suelo (`landuse`), masas y cursos de agua (`water`), vías, sendas y muelles (`roads`) y lugares (`places`).
* **Índice offline de topónimos:** `data/toponimos-costa.json` (211 entradas) derivado de datos de OpenStreetMap (ODbL 1.0) / Protomaps.
* **Sustratos estuáricos e intermareales de rías:** `data/asturias-rias.geojson` (162 polígonos) derivado por separado de capas de agua, playas interiores, marismas y escolleras de OpenStreetMap (ODbL 1.0), recortado sin solapamiento geométrico respecto a `data/asturias-fondos.geojson` (EMODnet). Los atributos `folk5` y `folk7` asignados en este archivo constituyen una equivalencia funcional orientativa a partir de etiquetas OSM (identificada con `(OSM)` en `detalle`) y no muestreos geológicos oficiales en escala Folk.

## 5. Motor de Renderizado Local (`vendor/`)
* **MapLibre GL JS v4.7.1** (`vendor/maplibre-gl.js`, `vendor/maplibre-gl.css`): Licencia BSD-3-Clause — texto completo y avisos de componentes embebidos en [`vendor/maplibre-gl.LICENSE.txt`](vendor/maplibre-gl.LICENSE.txt).
* **PMTiles JS v3.2.0** (`vendor/pmtiles.js`): Licencia BSD-3-Clause (Copyright 2021 Protomaps LLC) — texto completo en [`vendor/pmtiles.LICENSE.txt`](vendor/pmtiles.LICENSE.txt).

## 6. Marea Astronómica Offline (Síntesis Armónica)
* **Método:** Síntesis armónica astronómica ejecutada localmente (`js/tide.js`, argumentos de equilibrio y factores nodales de Schureman/Doodson para `M2, S2, N2, K2, K1, O1, P1, Q1, M4`, con nivel medio `Z0 = 2,40 m` sobre cero hidrográfico LAT) empleando parámetros armónicos referenciados a **Gijón (`-5,66°`)**.
* **Parámetros de referencia:** 9 pares escalares aproximados de amplitud y fase calibrados localmente para la referencia de Gijón (`-5,66°`) a partir de valores publicados en literatura hidrográfica y referencias técnicas de modelos armónicos globales (IHO / FES2014, LEGOS/CNES), sin redistribución de rejillas ni productos oficiales y con carácter exclusivamente orientativo.
* **Aproximaciones y alcance:** El ajuste horario por longitud en el litoral asturiano (`~11 min/grado`, acotado entre `-7,2°` y `-4,4°`), el índice estimado de intensidad mareal (`20–120`, normalizado respecto a una semiamplitud de referencia de `2,15 m`) y la regla de los doceavos (`1/12, 2/12, 3/12, 3/12, 2/12, 1/12`) son aproximaciones geométricas/hidráulicas orientativas sobre una estimación estrictamente astronómica respecto al cero hidrográfico, sin corrección meteorológica (presión atmosférica, viento ni oleaje) ni rango de dato oficial.

## Aviso de Uso y No Afiliación
Tanto la cartografía geológica a escala 1:250.000 (`data/asturias-fondos.geojson`), la equivalencia orientativa de sustratos de rías (OSM, `data/asturias-rias.geojson`), la capa de rugosidad intermareal derivada del MDT05 (5 m), el relieve continuo 3D, las estimaciones de profundidad y las isobatas sumergidas (IGN/CNIG MDT05/MDT25 + EMODnet Bathymetry) como la estimación astronómica offline de marea tienen carácter exclusivamente orientativo para pesca recreativa desde costa y **no son aptos para navegación marítima**.

Este proyecto es independiente y el uso de los datos abiertos citados no implica respaldo, certificación ni relación oficial con IGN/CNIG, EMODnet, IGME, IEO-CSIC, OpenStreetMap, Protomaps, IHO ni LEGOS/CNES.
