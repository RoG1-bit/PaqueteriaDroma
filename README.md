# Control de Paquetes · Última Milla (PWA)

PWA en **Vite + React + Tailwind CSS v4 + Firebase** (Auth, Firestore y Storage) para control operativo de paquetes de última milla (**Temu / Forza / JIT**) diseñada para **12 conductores y 1 administrador**.

## Características principales

- **Modo offline real**: persistencia local de Firestore (`persistentLocalCache`) + cola **Dexie (IndexedDB)** para fotos y firmas capturadas sin señal que se sincronizan automáticamente al reconectar.
- **Guía única como ID**: la colección `paquetes` en Firestore usa el número de guía de barras normalizado como ID del documento para evitar duplicados entre conductores.
- **Estados del paquete**: `EN_RUTA`, `ENTREGADO_PENDIENTE_FORZA`, `LIQUIDADO_FORZA`, `DEVUELTO`.
- **Compresión automática**: fotos de paquete + DUI comprimidas a máx. `1080px`, JPEG `70%` (~`150KB`).
- **GPS puntual**: captura snapshot de coordenadas (`lat`, `lng`, precisión) solo al momento de la entrega con enlace directo a Google Maps.
- **Módulo Conductor**:
  - `Salida a Ruta`: escáner de código de barras en modo ráfaga + selector de proveedor (`TEMU`, `FORZA`, `JIT`).
  - `Entrega Forza`: receptor obligatorio, firma táctil en canvas, foto + DUI comprimida y GPS automático.
  - `Cierre de Ruta`: escaneo de devoluciones, cuadre `Salidas = Entregados + Devueltos`, detección de faltantes y botón **Cerrar en 0**.
- **Módulo Administrador**:
  - `Panel Forza`: tarjetas por paquete con botones de 1 clic (`Copiar guía`, `Copiar nombre`, `Descargar foto/firma`, `Marcar liquidado`).
  - `Cuadre Diario`: KPIs globales y tabla/lista por conductor con desglose de faltantes.
  - `Respaldo Semanal`: descarga de archivo `.ZIP` organizado por `fecha/conductor/` + `reporte_semanal.csv` con enlace de Google Maps.

## Configuración local

1. Instala dependencias:
   ```bash
   npm install
   ```
2. Copia `.env.example` a `.env` y completa tus credenciales de Firebase:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```
3. Inicia el servidor de desarrollo:
   ```bash
   npm run dev
   ```
4. Compila para producción (incluye Service Worker y manifiesto PWA):
   ```bash
   npm run build
   ```

> Si aún no configuras `.env`, la pantalla de login ofrece un **modo vista previa (Demo)** para explorar las pantallas de conductor y administrador.

## Estructura de usuarios en Firestore (`usuarios/{uid}`)

Crea los documentos de tus 12 conductores y 1 administrador en la colección `usuarios` usando el `uid` de Firebase Authentication:

```json
{
  "nombre": "Carlos Mendoza",
  "rol": "conductor",
  "unidad": "Unidad 01"
}
```

Para el administrador:

```json
{
  "nombre": "Administrador",
  "rol": "admin",
  "unidad": "Central"
}
```

## Reglas de seguridad y CORS de Storage

- Despliega `firestore.rules` y `storage.rules` en tu proyecto Firebase.
- Para permitir que el botón **Respaldo Semanal (.ZIP)** descargue imágenes desde Firebase Storage directamente en el navegador, configura CORS en tu bucket (ejemplo `cors.json` con `gsutil cors set cors.json gs://<TU_BUCKET>`):

```json
[
  {
    "origin": ["*"],
    "method": ["GET"],
    "maxAgeSeconds": 3600
  }
]
```
