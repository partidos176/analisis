# ⚽ FútbolTotal Análisis

Plataforma profesional de **tagueo, videoanálisis táctico y scouting de fútbol en tiempo real**. Combina un frontend **React 19 + Vite 8**, sincronización con **Firebase Realtime Database/Auth** y un **servidor local Express + FFmpeg** para corte, montaje y gestión de vídeo.

Está pensada para analistas, entrenadores y cuerpos técnicos que registran acciones durante un partido o revisan vídeo después.

---

## 🧭 Vistas principales

Al iniciar sesión se accede a un menú con tres modos:

- **ON LIVE**: registro de acciones en directo con pestañas por área.
- **TOTALES**: agregados y estadísticas por partido, jornada, jugador o periodo.
- **OFF LIVE**: análisis de vídeo con timeline, cortes y montaje.

### ON LIVE — pestañas
| Pestaña | Contenido |
|---|---|
| `ALINEACION` | Alineación 1-4-4-2, dorsales y jugadores. |
| `ACCIONES` | Registro de acciones propias/rival, tiros, faltas, centros, córners, pérdidas, transiciones, goles, penaltis, saques, infracciones y ocasiones. Los botones `FALTAS PROPIAS` (debajo de `ON RIVAL`) y `FALTAS RIVAL` (debajo de `OFF RIVAL`) suman +1 al pulsarlos (registran la acción y guardan su contador con el partido). Incluye un botón `PAUSE`/`CONTINUAR` bajo la jornada para detener y reanudar los dos contadores de tiempo. Los botones laterales (tiro, centro y falta) se ordenan con `IZQUIERDA` encima de `DERECHA`, tanto en la columna propia como en la rival. En el listado de acciones se puede eliminar tanto una acción como una finalización con el botón `×`, recalculando los contadores a partir del registro restante. |
| `FINALIZACIONES` | Finalizaciones: fuera, blocaje, final a boca, final desde dentro, despejes, etc. Al elegir una finalización se vuelve a la hoja desde la que se abrió (PANTALLA o ACCIONES). |
| `GOLES` | Listado de goles propios y rivales. |
| `SUSTITUCIONES` | Cambios de jugadores. |
| `DATOS` | Matriz acción × finalización del partido, con selector de periodos (`TODOS`, `0-15`, `16-30`, `31-FIN 1ª PARTE`, `INICIO 2ª PARTE - 60`, `61-75`, `76-FIN 2ª PARTE`). Al elegir un tramo solo se cruzan las acciones y finalizaciones registradas en él (los tramos de la 2ª parte se cuentan desde `INICIO 2ª PARTE`). |
| `POSESIÓN` | Posesión propia/rival y disputas. En la tabla por minutos, los porcentajes de posesión propia y rival se muestran siempre en negro. |
| `VÍDEOS` | Carga/gestión del vídeo del partido y reproducción. Los offsets de sincronización se guardan por partido/vídeo, así que al reabrir basta con cargar el vídeo. En el desplegable de acciones aparecen primero las acciones propias y después las del rival, ordenadas alfabéticamente dentro de cada grupo. El desplegable de filtros incluye la opción `NOTAS`, que muestra todas las notas con su texto editable; al pulsar el minuto, el vídeo va a ese punto en silencio. |
| `NOTA VOZ` | Notas asociadas al análisis, numeradas consecutivamente desde la 1 (reproducir audio, minuto ajustable con `+`/`-`, bloque de texto editable y acciones; sin nombre de archivo ni etiqueta «Nube»). El audio y sus metadatos (texto, minuto, fecha, tipo y nombre) se guardan en Realtime Database (máx. ~7 MB por nota); el workflow de limpieza borra el audio a los 30 días y conserva los metadatos. Si no se puede subir, la nota queda de respaldo en IndexedDB del navegador. |
| `PANTALLA` | Tagueo en directo con un vídeo flotante (se arrastra, se redimensiona y se oculta con `OCULTAR`/`VER VÍDEO`) y velocidades `x1`/`x2`/`x3` para el vídeo y los contadores. El botón `PAUSE`/`CONTINUAR` detiene o reanuda también el vídeo. Los dos contadores (tiempo del partido y contador de parte) se pueden editar con un clic (`mm:ss`), incluso con el vídeo reproduciéndose. `INICIO 1ª PARTE` e `INICIO 2ª PARTE` arrancan a la vez los contadores y el vídeo. Al salir de la hoja PANTALLA se pausan el vídeo y los contadores, y se reanudan al volver (si seguían en marcha). |

### TOTALES — pestañas
`TOTAL RESULTADOS`, `TOTAL GOLES`, `TOTAL ACCIONES`, `PERIODO/ACCIÓN`, `TOTAL %`, `TOTAL POSESIÓN`, `TOTAL JUGADO`, `MINUTOS JORNADA`, `DATOS JUGADOR`, `CADETES`.

Incluye filtros por jornada, rol, encuentro, estado al descanso, marca del primer gol y estado final.

La pestaña `PERIODO/ACCIÓN` muestra, en cada tabla (acciones propias y rivales), una columna `OCASIONES` justo después de `PERIODO` con el número de ocasiones registradas en el tramo de minutos de cada fila, respetando el filtro de partido seleccionado en cada tabla. Cada tabla cuenta solo las ocasiones de su equipo: se considera ocasión rival cuando la última acción registrada antes de ella empieza por `RIVAL ` (misma regla que el cruce acción/finalización); en caso contrario se cuenta como propia.

La pestaña `TOTAL JUGADO` permite descargar su tabla como imagen JPG (botón `↓`); la imagen se exporta con fondo blanco para coincidir con el fondo de la página.

En la pestaña `DATOS JUGADOR`, si el jugador seleccionado tiene posición de portero (la posición se puede cambiar con el desplegable), la línea `ASISTENCIAS` se sustituye por `PORTERÍAS A CERO`, que cuenta los partidos jugados sin encajar gol mientras estuvo en el campo.

### OFF LIVE
- Timeline de acciones con filas editables y periodos (1ª parte, 2ª parte, prórroga).
- Saltos al segundo exacto del vídeo al seleccionar una jugada.
- Exportación de clips y montajes.
- Composición de vídeo con overlay de tracking (`src/compositeVideo.js`).

---

## 🎬 Servidor local de vídeo (Express + FFmpeg)

El archivo `server.js` expone una API para trabajar con vídeos grandes sin subirlos por el navegador:

- `POST /api/videos/copiar`: copia un vídeo desde la biblioteca local (mismo nombre/tamaño) a la caché de trabajo.
- `POST /api/videos/borrar`: elimina un vídeo de la caché.
- `GET /api/cortar`: estado/consulta del servicio de corte.
- `POST /api/upload`: subida de un vídeo completo.
- `POST /api/upload-init` / `POST /api/upload-chunk` / `POST /api/upload-complete`: subida por fragmentos para vídeos muy grandes.
- `POST /api/cortar`: corte de un tramo de vídeo.
- `POST /api/trim-webm`: recorte específico para WebM.
- `POST /api/recurso`: subida de recursos auxiliares.
- `GET /api/estado`: estado del servidor/caché.
- `POST /api/montaje`: montaje final con FFmpeg (tramos, fundidos y concatenación). Los tiempos de cada tramo y de cada operando de fundido se recortan contra la duración real del fichero (las imágenes reciben `-loop 1`); si un fundido aun así no se puede componer se descarta y se entrega un corte seco en su lugar (cabecera `X-Montaje-Omitidos`) en vez de fallar el montaje entero.
- `POST /api/guardar-partido`: autoguardado de un partido en JSON en disco.

El servidor usa `ffmpeg-static`, caché en `.video-cache`, temporales en `.tmp-cortes` y una carpeta de biblioteca local configurada en `server.js`.

---

## 📁 Estructura del proyecto

```
analisis/
├── src/
│   ├── App.jsx              # Aplicación principal (vistas, tagueo, totales, timeline)
│   ├── components/Login.jsx # Autenticación Firebase
│   ├── compositeVideo.js    # Overlay de tracking sobre vídeo
│   ├── ffmpegCut.js         # Corte en cliente con FFmpeg.wasm
│   ├── firebase.js          # Configuración Firebase (RTDB + Auth)
│   ├── main.jsx
│   └── index.css
├── server.js                # API Express + FFmpeg
├── vite.config.js
├── firebase.json            # Hosting
├── storage.rules            # Reglas de Storage
├── pnpm-workspace.yaml      # allowBuilds de pnpm
└── package.json
```

---

## 🚀 Instalación y Puesta en Marcha

### Prerrequisitos
- Node.js **26.0.0 o superior**
- pnpm

### Instalación
```bash
pnpm install
```

### Desarrollo
Frontend:
```bash
pnpm dev
```

Servidor de vídeo (otra terminal):
```bash
pnpm server
```

Abrir `http://localhost:5173`.

### Build
```bash
pnpm build
```

### Deploy (Firebase Hosting + reglas de Realtime Database)
```bash
pnpm deploy
```
Publica `dist` y las reglas de `database.rules.json` (necesarias para que se guarden las notas de voz).

---

## 📦 Stack principal

- **React 19** + **Vite 8**
- **Firebase** Realtime Database + Auth
- **Express 5** + **FFmpeg** (`ffmpeg-static`, `archiver`, `multer`)
- **FFmpeg.wasm** (`@ffmpeg/ffmpeg`, `@ffmpeg/util`)
- **TensorFlow.js** + **COCO-SSD** para detección
- **Recharts**, **Lucide**, **jszip**, **xlsx**, **html2canvas**

---

## 🔐 Seguridad y mantenimiento

- `engines.node` y `.nvmrc` los actualiza el workflow `update-node.yml` a la última LTS de Node.js (03:00 UTC diario).
- **Dependabot** diario: npm a las 04:30 y GitHub Actions a las 05:30 (hora de Madrid), agrupado en `todas` y con `target-branch: main`. Las actualizaciones *major* se gestionan manualmente.
- **CI** (`ci.yml`): instala con pnpm y comprueba el build; el auto-merge de Dependabot espera a que CI pase antes de fusionar.
- Reglas de Realtime Database en `database.rules.json` (declaradas en `firebase.json`). Se publican con `pnpm deploy` (o manualmente en Firebase Console → Realtime Database → Rules); prohíben cualquier escritura en `sharedVideos` y permiten `dataUrl` en las notas. Tras cambiar las reglas, hay que volver a publicarlas para que las notas de voz se guarden.
- **Política de datos**: el audio de las notas se guarda en RTDB (`matches/<id>/audios/<id>/dataUrl`) y se elimina automáticamente a los 30 días mediante `limpieza-rtdb.yml`; los metadatos de texto se conservan. Si la subida falla, `src/persistencia.js` guarda una copia local en IndexedDB con caducidad de 30 días. `sanitizeForFirebase` descarta cadenas `data:` o mayores de 100.000 caracteres en los payloads genéricos; el audio se escribe aparte en su propio nodo.
- **Backup y limpieza** (mismo patrón que `facturasypresupuestosatm`): `backup-rtdb.yml` exporta y cifra la RTDB cada domingo 04:00 UTC en `backups/rtdb/` (excluyendo `sharedVideos`); `limpieza-rtdb.yml` ejecuta cada día a las 05:00 UTC `scripts/limpiar-rtdb.mjs ejecutar`, que borra `sharedVideos` si reaparece y quita el audio con más de 30 días conservando los metadatos. Requieren los secrets `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_DATABASE_URL` y `BACKUP_PASSPHRASE` en este repositorio. Comandos manuales: `pnpm backup:rtdb`, `pnpm backup:rtdb:verificar`, `pnpm limpiar:rtdb` (plan) y `pnpm limpiar:rtdb:ejecutar`.
- **Regla de código**: ningún componente nuevo debe superar las 500 líneas (ver `AGENTS.md`).

### Cambios importantes

- **2027-01-01**: en el listado de la hoja `ACCIONES`, cada acción dispone de un botón `×` para eliminarla igual que las finalizaciones; al borrarla se recalculan los contadores desde `actionLog`.
- **2027-01-01**: en el desplegable de acciones de la hoja `VÍDEOS`, las acciones propias aparecen primero y las del rival después, ordenadas alfabéticamente dentro de cada grupo (antes se mostraban en el orden de registro, mezcladas).
- **2027-01-01**: selector de periodos en la hoja `DATOS` (`0-15`, `16-30`, `31-FIN 1ª PARTE`, `INICIO 2ª PARTE - 60`, `61-75`, `76-FIN 2ª PARTE`, además de `TODOS`). El filtrado se aplica antes de cruzar acciones con finalizaciones, y los minutos de la segunda parte se calculan relativos al marcador `INICIO 2ª PARTE` (lógica en `src/datosPeriodos.js`).

- **2026-11-29 (iPad)**: las notas de voz se convierten de `data:` URL a `blob:` URL antes de reproducirse, porque Safari/iOS no reproduce audio desde `data:` URLs. La grabación usa el tipo MIME soportado por `MediaRecorder` (`audio/mp4` en Safari) para que el audio siga siendo reproducible si falla la conversión a MP3.
- **2026-11-29**: eliminado por completo el nodo `sharedVideos` de Realtime Database (contiene vídeos en base64). Añadidos `firebase-admin`, `scripts/backup-rtdb.mjs`, `scripts/limpiar-rtdb.mjs` y los workflows `backup-rtdb.yml` y `limpieza-rtdb.yml`, inspirados en `facturasypresupuestosatm`. Las notas de voz vuelven a guardar el audio en RTDB (con caducidad de 30 días por el workflow de limpieza); IndexedDB queda solo como respaldo si falla la subida. `database.rules.json` prohíbe `sharedVideos` y permite `dataUrl` en las notas (publicar las reglas).
- **2026-11-18**: calcada la configuración de `Noticias`: Dependabot diario y escalonado (también para GitHub Actions), CI con pnpm, auto-merge tras CI y `update-node.yml` + `scripts/update-node-version.mjs` para actualizar Node.js a la última LTS con commit directo a `main`.
