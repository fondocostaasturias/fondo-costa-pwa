# Atribución de Datos y Licencias

Este proyecto es 100 % estático, funciona sin servidores propios ni de terceros y procesa la ubicación del dispositivo exclusivamente en local.

## 1. Sustratos Marinos (Capa Geológica)
* **Fuente:** EMODnet Geology — *Seabed Substrate 1:250k* (compilación regional IGME / IEO-CSIC para la costa de Asturias).
* **Licencia:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **Transformación:** Recorte geográfico al litoral asturiano, simplificación de atributos y redondeo de coordenadas a 5 decimales.

## 2. Rugosidad Intermareal y Relieve Costero 3D (IGN/CNIG MDT05 y MDT25)
* **Fuente:** Instituto Geográfico Nacional (IGN) / Centro Nacional de Información Geográfica (CNIG) — *Modelo Digital del Terreno de paso de malla 5 m (MDT05)* en el corredor costero y *MDT25* en el interior (© Instituto Geográfico Nacional).
* **Licencia:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **Transformación a PMTiles:**
  * Derivación de zonas de alta rugosidad intermareal (`rugosidad_costa`, atributo `clase = 1`) empaquetada offline en `data/asturias-detalle-costa.pmtiles` (zooms 10 a 15).
  * Unificación al Cero Hidrográfico de Gijón (`LAT`, `-2,30 m` respecto a NMMA Alicante), fusión continua con batimetría EMODnet y codificación en teselas ráster Terrarium PNG en `data/asturias-terrain-dem.pmtiles` (zooms 8 a 14).
  * Extracción de curvas de nivel vectoriales costeras e isobatas sumergidas (`-20 m`, `-15 m`, `-10 m`, `-5 m`, `-3 m`, `-2 m`, `-1 m`, `0 m`, `+1 m`, `+2,5 m`) empaquetadas en `data/asturias-contours.pmtiles` (zooms 8 a 14).

## 3. Batimetría Continua Costera (EMODnet Bathymetry)
* **Fuente:** EMODnet Bathymetry — *Digital Terrain Model (`emodnet__mean`, LAT)*.
* **Licencia:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **Transformación a PMTiles:** Recorte al litoral asturiano (`-30 m` a `0 m` LAT), interpolación y fusión batimétrica continua con el MDT05 costero en `data/asturias-terrain-dem.pmtiles`, y generación de isobatas sumergidas en `data/asturias-contours.pmtiles`.

## 4. Cartografía Base Offline (Tierra, Costa y Vías)
* **Fuente de datos:** [OpenStreetMap](https://www.openstreetmap.org/copyright) — © Colaboradores de OpenStreetMap.
* **Licencia de datos:** [Open Database License (ODbL 1.0)](https://opendatacommons.org/licenses/odbl/).
* **Empaquetado vectorial:** [Protomaps](https://protomaps.com/) (extracto regional PMTiles de Asturias, licencia BSD-3).
* **Índice offline de topónimos:** `data/toponimos-costa.json` derivado de datos de OpenStreetMap (ODbL 1.0) / Protomaps.
- **Sustratos estuáricos e intermareales de rías:** `data/asturias-rias.geojson` derivado por separado de capas de agua, playas interiores, marismas y escolleras de OpenStreetMap (ODbL 1.0), recortado sin solapamiento respecto a EMODnet.

## 5. Motor de Renderizado Local
* **MapLibre GL JS v4.7.1:** Licencia BSD-3-Clause (alojado localmente en `vendor/`).
* **PMTiles JS v3.2.0:** Licencia BSD-3-Clause (alojado localmente en `vendor/`).

## 6. Marea Astronómica Offline (Síntesis Armónica)
* **Método:** Síntesis armónica astronómica ejecutada localmente (`js/tide.js`, argumentos de equilibrio y factores nodales de Schureman/Doodson para $M_2, S_2, N_2, K_2, K_1, O_1, P_1, Q_1, M_4$) empleando los constituyentes armónicos referenciados a **Gijón (`-5,66°`)**.
* **Constituyentes de referencia:** Basados en constituyentes armónicos científicos abiertos de dominio público / [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (IHO / FES2014, LEGOS/CNES) calibrados para la referencia de Gijón (`-5,66°`).
* **Aproximaciones y alcance:** El ajuste horario por longitud en el litoral asturiano (`~11 min/grado`, acotado entre `-7,2°` y `-4,4°`), el índice estimado de intensidad mareal (`20–120`, normalizado respecto a una semiamplitud de referencia de `2,15 m`) y la regla de los doceavos (`1/12, 2/12, 3/12, 3/12, 2/12, 1/12`) son aproximaciones geométricas/hidráulicas orientativas sobre una estimación estrictamente astronómica respecto al cero hidrográfico, sin corrección meteorológica (presión atmosférica, viento ni oleaje) ni rango de dato oficial.

## Aviso de Uso
Tanto la cartografía geológica a escala 1:250.000, la capa de rugosidad intermareal derivada del MDT05 (5 m), el relieve continuo 3D y las isobatas sumergidas (IGN/CNIG MDT05 + EMODnet Bathymetry) como la estimación astronómica offline de marea tienen carácter exclusivamente orientativo para pesca recreativa desde costa y **no son aptos para navegación marítima**.
