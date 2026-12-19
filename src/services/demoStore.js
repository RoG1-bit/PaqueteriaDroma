import Dexie from 'dexie';
import {
  ACCIONES_HISTORIAL,
  CUSTODIO_TIPO,
  ESTADOS_PAQUETE,
} from '../config/firebase';
import { getDaysAgoDateKey, getLocalDateKey } from '../utils/dateHelper';
import { buildGoogleMapsUrl } from '../utils/gpsHelper';
import { blobToDataUrl } from '../utils/imageCompressor';

export const demoDb = new Dexie('ControlPaquetesDemoDB');

demoDb.version(1).stores({
  paquetes: 'guia, conductorId, fechaOperacion, estado',
  cierresRuta: 'id, fechaOperacion, conductorId',
  meta: 'key',
});

demoDb.version(2).stores({
  paquetes: 'guia, conductorId, fechaOperacion, estado, custodioTipo',
  cierresRuta: 'id, fechaOperacion, conductorId',
  meta: 'key',
});

const SEED_META_KEY = 'seeded_v3';
let seedPromise = null;

function normalizarGuiaLocal(rawGuia) {
  return String(rawGuia ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function getTimestampMillis(value) {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function makeHistoryEvent({
  accion,
  actorId,
  actorNombre,
  conductorId,
  conductorNombre,
  motivo = '',
  fecha = new Date().toISOString(),
}) {
  return {
    accion,
    fecha,
    actorId: actorId || conductorId || null,
    actorNombre: actorNombre || conductorNombre || 'Sistema',
    conductorId: conductorId || null,
    conductorNombre: conductorNombre || '',
    motivo: motivo || '',
  };
}

function createPhotoFallbackSvg(guia, receptor, fecha) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
    <rect width="640" height="420" fill="#e2e8f0"/>
    <rect x="24" y="24" width="592" height="372" rx="18" fill="#ffffff" stroke="#94a3b8" stroke-width="3"/>
    <rect x="24" y="24" width="592" height="68" rx="18" fill="#0f172a"/>
    <text x="48" y="66" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff">EVIDENCIA DEMO · PAQUETE + DUI</text>
    <text x="48" y="148" font-family="monospace" font-size="30" font-weight="bold" fill="#0f172a">${guia}</text>
    <text x="48" y="196" font-family="Arial, sans-serif" font-size="20" fill="#334155">Recibe: ${receptor}</text>
    <text x="48" y="232" font-family="Arial, sans-serif" font-size="16" fill="#64748b">Fecha: ${fecha}</text>
    <rect x="48" y="272" width="230" height="90" rx="10" fill="#dbeafe" stroke="#3b82f6" stroke-width="2"/>
    <text x="68" y="314" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#1e3a8a">DUI VERIFICADO</text>
    <text x="68" y="338" font-family="monospace" font-size="14" fill="#1d4ed8">01234567-8</text>
    <rect x="310" y="272" width="276" height="90" rx="10" fill="#fef3c7" stroke="#f59e0b" stroke-width="2"/>
    <text x="330" y="314" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#78350f">PAQUETE ENTREGADO</text>
    <text x="330" y="338" font-family="Arial, sans-serif" font-size="13" fill="#92400e">Imagen de prueba (IndexedDB)</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function createSignatureFallbackSvg(nombre) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="180" viewBox="0 0 520 180">
    <rect width="520" height="180" fill="#ffffff"/>
    <path d="M40 120 C75 40, 120 40, 115 110 C112 135, 165 65, 195 95 C220 120, 260 55, 290 98 C315 130, 360 72, 410 92 C435 102, 460 80, 480 86" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
    <line x1="36" y1="142" x2="484" y2="142" stroke="#cbd5e1" stroke-width="2"/>
    <text x="36" y="164" font-family="Arial, sans-serif" font-size="13" fill="#64748b">Firma demo: ${nombre}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function createMockPhotoDataUrl({ guia, receptor, proveedor, fecha }) {
  if (typeof document === 'undefined') {
    return createPhotoFallbackSvg(guia, receptor, fecha);
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return createPhotoFallbackSvg(guia, receptor, fecha);

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 640, 420);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.fillRect(20, 20, 600, 380);
    ctx.strokeRect(20, 20, 600, 380);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(20, 20, 600, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText('EVIDENCIA DEMO · PAQUETE + DUI', 42, 60);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(500, 36, 96, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(proveedor || 'TEMU', 548, 58);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 30px monospace';
    ctx.fillText(guia, 42, 140);

    ctx.fillStyle = '#334155';
    ctx.font = '19px Arial, sans-serif';
    ctx.fillText(`Recibe: ${receptor}`, 42, 184);

    ctx.fillStyle = '#64748b';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText(`Fecha operativa: ${fecha}`, 42, 214);

    ctx.fillStyle = '#dbeafe';
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.fillRect(42, 248, 260, 122);
    ctx.strokeRect(42, 248, 260, 122);
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText('DOCUMENTO DE IDENTIDAD (DUI)', 58, 278);
    ctx.fillStyle = '#93c5fd';
    ctx.fillRect(58, 294, 54, 60);
    ctx.fillStyle = '#1d4ed8';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('05421983-7', 124, 316);
    ctx.fillStyle = '#334155';
    ctx.font = '12px Arial, sans-serif';
    ctx.fillText('EL SALVADOR · DEMO', 124, 340);

    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.fillRect(326, 248, 272, 122);
    ctx.strokeRect(326, 248, 272, 122);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(326, 248, 272, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText('ETIQUETA DE PAQUETE', 340, 265);
    ctx.fillStyle = '#78350f';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(guia, 340, 306);

    ctx.fillStyle = '#0f172a';
    for (let x = 340; x < 570; x += 6) {
      const w = x % 12 === 0 ? 3 : 2;
      ctx.fillRect(x, 320, w, 34);
    }

    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return createPhotoFallbackSvg(guia, receptor, fecha);
  }
}

function createMockSignatureDataUrl(nombre, seed = 1) {
  if (typeof document === 'undefined') {
    return createSignatureFallbackSvg(nombre);
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 520;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) return createSignatureFallbackSvg(nombre);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 520, 180);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32, 140);
    ctx.lineTo(488, 140);
    ctx.stroke();

    const offset = (seed % 3) * 14;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, 118 - offset * 0.3);
    ctx.bezierCurveTo(85, 36 + offset * 0.4, 130, 44, 118, 112);
    ctx.bezierCurveTo(110, 134, 162, 58, 198, 96);
    ctx.bezierCurveTo(222, 122, 260, 52, 294, 98);
    ctx.bezierCurveTo(320, 130, 368, 70, 418, 94);
    ctx.quadraticCurveTo(454, 108, 476, 82);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(86, 126);
    ctx.quadraticCurveTo(250, 112, 430, 124);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '12px Arial, sans-serif';
    ctx.fillText(`Firma registrada: ${nombre}`, 34, 162);

    return canvas.toDataURL('image/png');
  } catch {
    return createSignatureFallbackSvg(nombre);
  }
}

function buildSeedPackages() {
  const hoy = getLocalDateKey();
  const ayer = getDaysAgoDateKey(1);
  const now = Date.now();
  const hrsAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();

  const carlos = { id: 'demo-conductor-1', nombre: 'Carlos Mendoza (Demo)' };
  const ana = { id: 'demo-conductor-2', nombre: 'Ana Torres (Demo)' };
  const admin = { id: 'demo-admin', nombre: 'Administrador (Demo)' };

  const makeGps = (lat, lng, accuracy = 11) => ({
    lat,
    lng,
    accuracy,
    timestamp: now,
    mapsUrl: buildGoogleMapsUrl(lat, lng),
  });

  return [
    // 1. Hoy EN_RUTA Carlos (intento 1)
    {
      guia: 'TMU-2026-000101',
      proveedor: 'TEMU',
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: carlos.nombre,
      intentos: 1,
      fechaOperacion: hoy,
      conductorId: carlos.id,
      conductorNombre: carlos.nombre,
      fechaSalida: hrsAgo(4),
      updatedAt: hrsAgo(4),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Carga matutina (TEMU)',
          fecha: hrsAgo(4),
        }),
      ],
    },
    // 2. Hoy EN_RUTA Carlos (intento 2: ayer salió con Ana, entró a Bodega, hoy reasignado a Carlos)
    {
      guia: 'JIT-2026-000102',
      proveedor: 'JIT',
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: carlos.nombre,
      intentos: 2,
      fechaOperacion: hoy,
      conductorId: carlos.id,
      conductorNombre: carlos.nombre,
      ultimoConductorId: ana.id,
      ultimoConductorNombre: ana.nombre,
      fechaSalida: hrsAgo(3.5),
      updatedAt: hrsAgo(3.5),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Carga matutina (JIT)',
          fecha: hrsAgo(29),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.INGRESO_BODEGA,
          actorId: admin.id,
          actorNombre: admin.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Cliente ausente',
          fecha: hrsAgo(19),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Reasignado desde Bodega',
          fecha: hrsAgo(3.5),
        }),
      ],
    },
    // 2b. Hoy EN_RUTA Carlos (FORZA, intento 1 — listo para probar Entrega Forza)
    {
      guia: 'FZA-2026-000104',
      proveedor: 'FORZA',
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: carlos.nombre,
      intentos: 1,
      fechaOperacion: hoy,
      conductorId: carlos.id,
      conductorNombre: carlos.nombre,
      fechaSalida: hrsAgo(3),
      updatedAt: hrsAgo(3),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Carga matutina (FORZA)',
          fecha: hrsAgo(3),
        }),
      ],
    },
    // 3. Ayer EN_CUSTODIA_CONDUCTOR (se quedó en casa/vehículo de Carlos)
    {
      guia: 'FZA-2026-000095',
      proveedor: 'FORZA',
      estado: ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: `${carlos.nombre} (En casa/vehículo)`,
      intentos: 1,
      fechaOperacion: ayer,
      conductorId: carlos.id,
      conductorNombre: carlos.nombre,
      motivoCustodia: 'Cliente pidió entrega al día siguiente',
      fechaSalida: hrsAgo(30),
      updatedAt: hrsAgo(18),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Carga matutina (FORZA)',
          fecha: hrsAgo(30),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.RETENIDO_CONDUCTOR,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Cliente pidió entrega al día siguiente',
          fecha: hrsAgo(18),
        }),
      ],
    },
    // 4. Ayer EN_BODEGA (devuelto por Ana, listo para reasignar hoy)
    {
      guia: 'TMU-2026-000098',
      proveedor: 'TEMU',
      estado: ESTADOS_PAQUETE.EN_BODEGA,
      custodioTipo: CUSTODIO_TIPO.BODEGA,
      custodioActualNombre: 'Bodega Central',
      intentos: 1,
      fechaOperacion: ayer,
      conductorId: ana.id,
      conductorNombre: ana.nombre,
      ultimoConductorId: ana.id,
      ultimoConductorNombre: ana.nombre,
      recibidoEnBodegaPor: admin.nombre,
      motivoDevolucion: 'Cliente ausente',
      fechaSalida: hrsAgo(29.5),
      fechaDevolucion: hrsAgo(17.5),
      updatedAt: hrsAgo(17.5),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Carga matutina (TEMU)',
          fecha: hrsAgo(29.5),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.INGRESO_BODEGA,
          actorId: admin.id,
          actorNombre: admin.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Cliente ausente',
          fecha: hrsAgo(17.5),
        }),
      ],
    },
    // 5. Ayer EN_BODEGA (devuelto por Ana, dirección incorrecta)
    {
      guia: 'JIT-2026-000099',
      proveedor: 'JIT',
      estado: ESTADOS_PAQUETE.EN_BODEGA,
      custodioTipo: CUSTODIO_TIPO.BODEGA,
      custodioActualNombre: 'Bodega Central',
      intentos: 1,
      fechaOperacion: ayer,
      conductorId: ana.id,
      conductorNombre: ana.nombre,
      ultimoConductorId: ana.id,
      ultimoConductorNombre: ana.nombre,
      recibidoEnBodegaPor: admin.nombre,
      motivoDevolucion: 'Dirección incorrecta / incompleta',
      fechaSalida: hrsAgo(29),
      fechaDevolucion: hrsAgo(17),
      updatedAt: hrsAgo(17),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Carga matutina (JIT)',
          fecha: hrsAgo(29),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.INGRESO_BODEGA,
          actorId: admin.id,
          actorNombre: admin.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Dirección incorrecta / incompleta',
          fecha: hrsAgo(17),
        }),
      ],
    },
    // 6. Hoy ENTREGADO_PENDIENTE_FORZA (Carlos)
    {
      guia: 'FZA-2026-000103',
      proveedor: 'FORZA',
      estado: ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA,
      custodioTipo: CUSTODIO_TIPO.ENTREGADO,
      custodioActualNombre: 'Cliente: María Elena López',
      intentos: 1,
      fechaOperacion: hoy,
      conductorId: carlos.id,
      conductorNombre: carlos.nombre,
      receptorNombre: 'María Elena López',
      gps: makeGps(13.698912, -89.224115, 9),
      fechaSalida: hrsAgo(5),
      fechaEntrega: hrsAgo(2),
      fechaEntregaISO: hrsAgo(2),
      updatedAt: hrsAgo(2),
      pendienteSyncMedia: false,
      fotoUrl: createMockPhotoDataUrl({
        guia: 'FZA-2026-000103',
        receptor: 'María Elena López',
        proveedor: 'FORZA',
        fecha: hoy,
      }),
      firmaUrl: createMockSignatureDataUrl('María Elena López', 1),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Carga matutina (FORZA)',
          fecha: hrsAgo(5),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.ENTREGADO_FORZA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Recibe: María Elena López',
          fecha: hrsAgo(2),
        }),
      ],
    },
    // 7. Hoy ENTREGADO_PENDIENTE_FORZA (Ana, FORZA)
    {
      guia: 'FZA-2026-000201',
      proveedor: 'FORZA',
      estado: ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA,
      custodioTipo: CUSTODIO_TIPO.ENTREGADO,
      custodioActualNombre: 'Cliente: José Roberto Castillo',
      intentos: 1,
      fechaOperacion: hoy,
      conductorId: ana.id,
      conductorNombre: ana.nombre,
      receptorNombre: 'José Roberto Castillo',
      gps: makeGps(13.704521, -89.211044, 14),
      fechaSalida: hrsAgo(4.5),
      fechaEntrega: hrsAgo(1.5),
      fechaEntregaISO: hrsAgo(1.5),
      updatedAt: hrsAgo(1.5),
      pendienteSyncMedia: false,
      fotoUrl: createMockPhotoDataUrl({
        guia: 'FZA-2026-000201',
        receptor: 'José Roberto Castillo',
        proveedor: 'FORZA',
        fecha: hoy,
      }),
      firmaUrl: createMockSignatureDataUrl('José Roberto Castillo', 2),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Carga matutina (FORZA)',
          fecha: hrsAgo(4.5),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.ENTREGADO_FORZA,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Recibe: José Roberto Castillo',
          fecha: hrsAgo(1.5),
        }),
      ],
    },
    // 8. Hoy ENTREGADO_JIT (Ana, JIT — entregado en app de JIT, sin foto/firma duplicada)
    {
      guia: 'JIT-2026-000202',
      proveedor: 'JIT',
      estado: ESTADOS_PAQUETE.ENTREGADO_JIT,
      custodioTipo: CUSTODIO_TIPO.ENTREGADO,
      custodioActualNombre: 'Entregado (App JIT)',
      intentos: 1,
      fechaOperacion: hoy,
      conductorId: ana.id,
      conductorNombre: ana.nombre,
      fechaSalida: hrsAgo(6),
      fechaEntrega: hrsAgo(2),
      fechaEntregaISO: hrsAgo(2),
      updatedAt: hrsAgo(2),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Carga matutina (JIT)',
          fecha: hrsAgo(6),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.ENTREGADO_JIT,
          actorId: ana.id,
          actorNombre: ana.nombre,
          conductorId: ana.id,
          conductorNombre: ana.nombre,
          motivo: 'Confirmado en cierre (entregado en app JIT)',
          fecha: hrsAgo(2),
        }),
      ],
    },
    // 9. Ayer LIQUIDADO_FORZA (Carlos)
    {
      guia: 'FZA-2026-000089',
      proveedor: 'FORZA',
      estado: ESTADOS_PAQUETE.LIQUIDADO_FORZA,
      custodioTipo: CUSTODIO_TIPO.ENTREGADO,
      custodioActualNombre: 'Cliente: Luis Antonio Herrera',
      intentos: 1,
      fechaOperacion: ayer,
      conductorId: carlos.id,
      conductorNombre: carlos.nombre,
      receptorNombre: 'Luis Antonio Herrera',
      gps: makeGps(13.69294, -89.21819, 10),
      fechaSalida: hrsAgo(28),
      fechaEntrega: hrsAgo(25),
      fechaEntregaISO: hrsAgo(25),
      fechaLiquidacion: hrsAgo(22),
      liquidadoPor: admin.id,
      updatedAt: hrsAgo(22),
      pendienteSyncMedia: false,
      fotoUrl: createMockPhotoDataUrl({
        guia: 'FZA-2026-000089',
        receptor: 'Luis Antonio Herrera',
        proveedor: 'FORZA',
        fecha: ayer,
      }),
      firmaUrl: createMockSignatureDataUrl('Luis Antonio Herrera', 1),
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Carga matutina (FORZA)',
          fecha: hrsAgo(28),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.ENTREGADO_FORZA,
          actorId: carlos.id,
          actorNombre: carlos.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Recibe: Luis Antonio Herrera',
          fecha: hrsAgo(25),
        }),
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.LIQUIDADO_FORZA,
          actorId: admin.id,
          actorNombre: admin.nombre,
          conductorId: carlos.id,
          conductorNombre: carlos.nombre,
          motivo: 'Liquidado en panel Forza',
          fecha: hrsAgo(22),
        }),
      ],
    },
  ];
}

export async function ensureDemoSeeded() {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    const alreadySeeded = await demoDb.meta.get(SEED_META_KEY);
    if (alreadySeeded) return;

    const samplePackages = buildSeedPackages();
    await demoDb.transaction(
      'rw',
      demoDb.paquetes,
      demoDb.cierresRuta,
      demoDb.meta,
      async () => {
        const checkAgain = await demoDb.meta.get(SEED_META_KEY);
        if (checkAgain) return;
        await demoDb.paquetes.clear();
        await demoDb.cierresRuta.clear();
        await demoDb.paquetes.bulkPut(samplePackages);
        await demoDb.meta.put({ key: SEED_META_KEY, value: true, at: Date.now() });
      },
    );
  })();

  try {
    await seedPromise;
  } finally {
    seedPromise = null;
  }
}

export async function resetDemoData() {
  await demoDb.transaction(
    'rw',
    demoDb.paquetes,
    demoDb.cierresRuta,
    demoDb.meta,
    async () => {
      await demoDb.paquetes.clear();
      await demoDb.cierresRuta.clear();
      await demoDb.meta.clear();
    },
  );
  seedPromise = null;
  await ensureDemoSeeded();
}

export async function demoObtenerPaquete(guia) {
  await ensureDemoSeeded();
  const guiaId = normalizarGuiaLocal(guia);
  if (!guiaId) {
    throw new Error('Número de guía inválido.');
  }
  const pkg = await demoDb.paquetes.get(guiaId);
  return pkg ? { id: pkg.guia, ...pkg } : null;
}

export async function demoRegistrarSalidaPaquete({
  guia,
  conductorId,
  conductorNombre,
  proveedor = 'TEMU',
  fechaOperacion,
}) {
  await ensureDemoSeeded();
  const guiaId = normalizarGuiaLocal(guia);
  if (!guiaId) {
    throw new Error('Número de guía requerido.');
  }

  const fechaHoy = fechaOperacion || getLocalDateKey();
  const nowISO = new Date().toISOString();
  const existente = await demoDb.paquetes.get(guiaId);

  if (!existente) {
    const payload = {
      guia: guiaId,
      proveedor,
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: conductorNombre || conductorId || 'Conductor',
      intentos: 1,
      fechaOperacion: fechaHoy,
      conductorId: conductorId || null,
      conductorNombre: conductorNombre || '',
      fechaSalida: nowISO,
      updatedAt: nowISO,
      historial: [
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.SALIDA_RUTA,
          actorId: conductorId,
          actorNombre: conductorNombre,
          conductorId,
          conductorNombre,
          motivo: `Carga matutina (${proveedor})`,
          fecha: nowISO,
        }),
      ],
    };

    await demoDb.paquetes.put(payload);
    return { id: guiaId, reasignado: false, ...payload };
  }

  const owner = existente.conductorNombre || existente.conductorId || 'otro conductor';
  const prevHistorial = Array.isArray(existente.historial) ? existente.historial : [];
  const nextIntentos = (existente.intentos || 1) + 1;

  // Caso 1: estaba en bodega (o legacy DEVUELTO) → cualquiera puede tomarlo
  if (
    existente.estado === ESTADOS_PAQUETE.EN_BODEGA ||
    existente.estado === ESTADOS_PAQUETE.DEVUELTO
  ) {
    const updated = {
      ...existente,
      guia: guiaId,
      proveedor: existente.proveedor || proveedor,
      estado: ESTADOS_PAQUETE.EN_RUTA,
      custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
      custodioActualNombre: conductorNombre || conductorId || 'Conductor',
      intentos: nextIntentos,
      ultimoConductorId: existente.conductorId || null,
      ultimoConductorNombre: existente.conductorNombre || '',
      conductorId: conductorId || null,
      conductorNombre: conductorNombre || '',
      fechaOperacion: fechaHoy,
      fechaSalida: nowISO,
      updatedAt: nowISO,
      historial: [
        ...prevHistorial,
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
          actorId: conductorId,
          actorNombre: conductorNombre,
          conductorId,
          conductorNombre,
          motivo: 'Reasignado desde Bodega',
          fecha: nowISO,
        }),
      ],
    };
    await demoDb.paquetes.put(updated);
    return { id: guiaId, reasignado: true, origenAnterior: 'BODEGA', ...updated };
  }

  // Caso 2: retenido en casa/vehículo del conductor
  if (existente.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR) {
    if (existente.conductorId === conductorId) {
      const updated = {
        ...existente,
        guia: guiaId,
        estado: ESTADOS_PAQUETE.EN_RUTA,
        custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
        custodioActualNombre: conductorNombre || conductorId || 'Conductor',
        intentos: nextIntentos,
        fechaOperacion: fechaHoy,
        fechaSalida: nowISO,
        updatedAt: nowISO,
        historial: [
          ...prevHistorial,
          makeHistoryEvent({
            accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
            actorId: conductorId,
            actorNombre: conductorNombre,
            conductorId,
            conductorNombre,
            motivo: 'Reintento desde custodia del conductor',
            fecha: nowISO,
          }),
        ],
      };
      await demoDb.paquetes.put(updated);
      return { id: guiaId, reasignado: true, origenAnterior: 'CUSTODIA', ...updated };
    }
    throw new Error(
      `Guía ${guiaId} está bajo custodia de ${owner} (en casa/vehículo). Debe ingresar primero a Bodega antes de reasignarse a otro conductor.`,
    );
  }

  // Caso 3: EN_RUTA
  if (existente.estado === ESTADOS_PAQUETE.EN_RUTA) {
    if (existente.conductorId === conductorId && existente.fechaOperacion < fechaHoy) {
      const updated = {
        ...existente,
        guia: guiaId,
        estado: ESTADOS_PAQUETE.EN_RUTA,
        custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
        custodioActualNombre: conductorNombre || conductorId || 'Conductor',
        intentos: nextIntentos,
        fechaOperacion: fechaHoy,
        fechaSalida: nowISO,
        updatedAt: nowISO,
        historial: [
          ...prevHistorial,
          makeHistoryEvent({
            accion: ACCIONES_HISTORIAL.REASIGNADO_RUTA,
            actorId: conductorId,
            actorNombre: conductorNombre,
            conductorId,
            conductorNombre,
            motivo: 'Continuación desde día anterior',
            fecha: nowISO,
          }),
        ],
      };
      await demoDb.paquetes.put(updated);
      return { id: guiaId, reasignado: true, origenAnterior: 'DIA_ANTERIOR', ...updated };
    }
    throw new Error(
      `Guía duplicada: ${guiaId} ya está EN RUTA con ${owner} (${existente.fechaOperacion}).`,
    );
  }

  // Caso 4: ya entregado o liquidado
  throw new Error(
    `La guía ${guiaId} ya fue entregada/liquidada (estado: ${existente.estado}).`,
  );
}

export async function demoRegistrarIngresoBodega({
  guia,
  actorId,
  actorNombre,
  motivo = '',
}) {
  await ensureDemoSeeded();
  const guiaId = normalizarGuiaLocal(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const actual = await demoDb.paquetes.get(guiaId);
  if (!actual) {
    throw new Error(`La guía ${guiaId} no existe en el registro de salidas.`);
  }
  if (
    actual.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_JIT
  ) {
    throw new Error(
      `La guía ${guiaId} ya está entregada/liquidada y no puede ingresar a Bodega.`,
    );
  }

  const nowISO = new Date().toISOString();
  const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
  const motivoClean = motivo.trim() || 'Devolución física en Bodega';

  const updated = {
    ...actual,
    estado: ESTADOS_PAQUETE.EN_BODEGA,
    custodioTipo: CUSTODIO_TIPO.BODEGA,
    custodioActualNombre: 'Bodega Central',
    ultimoConductorId: actual.conductorId || null,
    ultimoConductorNombre: actual.conductorNombre || '',
    recibidoEnBodegaPor: actorNombre || actorId || 'Bodega',
    devueltoPor: actorId || null,
    motivoDevolucion: motivoClean,
    fechaDevolucion: nowISO,
    updatedAt: nowISO,
    historial: [
      ...prevHistorial,
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.INGRESO_BODEGA,
        actorId,
        actorNombre: actorNombre || actorId || 'Bodega',
        conductorId: actual.conductorId,
        conductorNombre: actual.conductorNombre,
        motivo: motivoClean,
        fecha: nowISO,
      }),
    ],
  };

  await demoDb.paquetes.put(updated);
  return { id: guiaId, ...updated };
}

export async function demoRegistrarDevolucion({
  guia,
  conductorId,
  conductorNombre,
  motivo = '',
}) {
  return demoRegistrarIngresoBodega({
    guia,
    actorId: conductorId,
    actorNombre: conductorNombre || conductorId,
    motivo,
  });
}

export async function demoRegistrarCustodiaConductor({
  guia,
  conductorId,
  conductorNombre,
  motivo = '',
}) {
  await ensureDemoSeeded();
  const guiaId = normalizarGuiaLocal(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const actual = await demoDb.paquetes.get(guiaId);
  if (!actual) {
    throw new Error(`La guía ${guiaId} no existe en el registro de salidas.`);
  }
  if (
    actual.estado === ESTADOS_PAQUETE.LIQUIDADO_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA ||
    actual.estado === ESTADOS_PAQUETE.ENTREGADO_JIT
  ) {
    throw new Error(
      `La guía ${guiaId} ya está entregada/liquidada y no puede marcarse en custodia.`,
    );
  }
  if (conductorId && actual.conductorId && actual.conductorId !== conductorId) {
    throw new Error(
      `La guía ${guiaId} está asignada a ${actual.conductorNombre || actual.conductorId}.`,
    );
  }

  const nowISO = new Date().toISOString();
  const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
  const driverName = conductorNombre || actual.conductorNombre || 'Conductor';
  const motivoClean = motivo.trim() || 'Retenido para reintento mañana';

  const updated = {
    ...actual,
    estado: ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR,
    custodioTipo: CUSTODIO_TIPO.CONDUCTOR,
    custodioActualNombre: `${driverName} (En casa/vehículo)`,
    motivoCustodia: motivoClean,
    updatedAt: nowISO,
    historial: [
      ...prevHistorial,
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.RETENIDO_CONDUCTOR,
        actorId: conductorId || actual.conductorId,
        actorNombre: driverName,
        conductorId: actual.conductorId,
        conductorNombre: actual.conductorNombre,
        motivo: motivoClean,
        fecha: nowISO,
      }),
    ],
  };

  await demoDb.paquetes.put(updated);
  return { id: guiaId, ...updated };
}

export async function demoRegistrarEntregaForza({
  guia,
  conductorId,
  conductorNombre,
  fechaOperacion,
  receptorNombre,
  fotoBlob,
  firmaBlob,
  firmaTrazos = null,
  gps,
}) {
  await ensureDemoSeeded();
  const guiaId = normalizarGuiaLocal(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');
  if (!receptorNombre?.trim()) throw new Error('El nombre de quien recibe es obligatorio.');
  if (!fotoBlob) throw new Error('La foto del paquete + DUI es obligatoria.');
  if (!firmaBlob) throw new Error('La firma del receptor es obligatoria.');
  if (!gps || typeof gps.lat !== 'number' || typeof gps.lng !== 'number') {
    throw new Error('Las coordenadas GPS son obligatorias para registrar la entrega.');
  }

  const existing = (await demoDb.paquetes.get(guiaId)) || {};
  const prevHistorial = Array.isArray(existing.historial) ? existing.historial : [];
  const fotoUrl = await blobToDataUrl(fotoBlob);
  const firmaUrl = await blobToDataUrl(firmaBlob);
  const fecha = fechaOperacion || existing.fechaOperacion || getLocalDateKey();
  const entregaISO = new Date().toISOString();
  const cleanReceptor = receptorNombre.trim();
  const driverId = conductorId || existing.conductorId || null;
  const driverName = conductorNombre || existing.conductorNombre || '';

  const updated = {
    ...existing,
    guia: guiaId,
    proveedor: existing.proveedor || 'FORZA',
    estado: ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA,
    custodioTipo: CUSTODIO_TIPO.ENTREGADO,
    custodioActualNombre: `Cliente: ${cleanReceptor}`,
    intentos: existing.intentos || 1,
    receptorNombre: cleanReceptor,
    gps,
    fechaOperacion: fecha,
    conductorId: driverId,
    conductorNombre: driverName,
    fechaEntrega: entregaISO,
    fechaEntregaISO: entregaISO,
    updatedAt: entregaISO,
    fotoUrl,
    firmaUrl,
    ...(Array.isArray(firmaTrazos) && firmaTrazos.length > 0
      ? { firmaTrazos }
      : {}),
    pendienteSyncMedia: false,
    historial: [
      ...prevHistorial,
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.ENTREGADO_FORZA,
        actorId: driverId,
        actorNombre: driverName,
        conductorId: driverId,
        conductorNombre: driverName,
        motivo: `Recibe: ${cleanReceptor}`,
        fecha: entregaISO,
      }),
    ],
  };

  await demoDb.paquetes.put(updated);
  return { id: guiaId, offlineQueued: false, fotoUrl, firmaUrl };
}

export async function demoMarcarEntregadosJitEnBloque({
  guias = [],
  conductorId,
  conductorNombre,
}) {
  await ensureDemoSeeded();
  const nowISO = new Date().toISOString();
  const updatedList = [];

  for (const rawGuia of guias) {
    const guiaId = normalizarGuiaLocal(rawGuia);
    if (!guiaId) continue;
    const actual = await demoDb.paquetes.get(guiaId);
    if (!actual || actual.estado !== ESTADOS_PAQUETE.EN_RUTA) continue;
    if (conductorId && actual.conductorId && actual.conductorId !== conductorId) continue;

    const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];
    const updated = {
      ...actual,
      estado: ESTADOS_PAQUETE.ENTREGADO_JIT,
      custodioTipo: CUSTODIO_TIPO.ENTREGADO,
      custodioActualNombre: 'Entregado (App JIT)',
      fechaEntrega: nowISO,
      fechaEntregaISO: nowISO,
      updatedAt: nowISO,
      historial: [
        ...prevHistorial,
        makeHistoryEvent({
          accion: ACCIONES_HISTORIAL.ENTREGADO_JIT,
          actorId: conductorId || actual.conductorId,
          actorNombre: conductorNombre || actual.conductorNombre,
          conductorId: actual.conductorId,
          conductorNombre: actual.conductorNombre,
          motivo: 'Confirmado en cierre (entregado en app JIT)',
          fecha: nowISO,
        }),
      ],
    };

    await demoDb.paquetes.put(updated);
    updatedList.push({ id: guiaId, ...updated });
  }

  return { count: updatedList.length, updated: updatedList };
}

export async function demoMarcarLiquidadoForza({ guia, adminId, adminNombre }) {
  await ensureDemoSeeded();
  const guiaId = normalizarGuiaLocal(guia);
  if (!guiaId) throw new Error('Número de guía requerido.');

  const actual = await demoDb.paquetes.get(guiaId);
  if (!actual) return;
  const nowISO = new Date().toISOString();
  const prevHistorial = Array.isArray(actual.historial) ? actual.historial : [];

  await demoDb.paquetes.put({
    ...actual,
    estado: ESTADOS_PAQUETE.LIQUIDADO_FORZA,
    custodioTipo: CUSTODIO_TIPO.ENTREGADO,
    custodioActualNombre:
      actual.custodioActualNombre ||
      (actual.receptorNombre ? `Cliente: ${actual.receptorNombre}` : 'Cliente'),
    liquidadoPor: adminId || null,
    fechaLiquidacion: nowISO,
    updatedAt: nowISO,
    historial: [
      ...prevHistorial,
      makeHistoryEvent({
        accion: ACCIONES_HISTORIAL.LIQUIDADO_FORZA,
        actorId: adminId,
        actorNombre: adminNombre || 'Administrador',
        conductorId: actual.conductorId,
        conductorNombre: actual.conductorNombre,
        motivo: 'Liquidado en panel Forza',
        fecha: nowISO,
      }),
    ],
  });
}

export async function demoListarCustodiaPendienteConductor(conductorId, fechaHoy) {
  await ensureDemoSeeded();
  const today = fechaHoy || getLocalDateKey();
  const all = await demoDb.paquetes.toArray();
  return all
    .filter((p) => {
      if (p.conductorId !== conductorId) return false;
      if (p.estado === ESTADOS_PAQUETE.EN_CUSTODIA_CONDUCTOR) return true;
      return p.estado === ESTADOS_PAQUETE.EN_RUTA && p.fechaOperacion < today;
    })
    .map((p) => ({ id: p.guia, ...p }))
    .sort((a, b) => (a.fechaOperacion || '').localeCompare(b.fechaOperacion || ''));
}

export async function demoListarPaquetesTodos() {
  await ensureDemoSeeded();
  const all = await demoDb.paquetes.toArray();
  return all
    .map((p) => ({ id: p.guia, ...p }))
    .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
}

export async function demoListarPaquetesConductorFecha(conductorId, fechaOperacion) {
  await ensureDemoSeeded();
  const all = await demoDb.paquetes
    .where('fechaOperacion')
    .equals(fechaOperacion)
    .toArray();
  return all
    .filter((p) => p.conductorId === conductorId)
    .map((p) => ({ id: p.guia, ...p }))
    .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
}

export async function demoListarPaquetesPorFecha(fechaOperacion) {
  await ensureDemoSeeded();
  const all = await demoDb.paquetes
    .where('fechaOperacion')
    .equals(fechaOperacion)
    .toArray();
  return all
    .map((p) => ({ id: p.guia, ...p }))
    .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
}

export async function demoListarPaquetesPorRangoFechas(fechaInicio, fechaFin) {
  await ensureDemoSeeded();
  const all = await demoDb.paquetes.toArray();
  return all
    .filter((p) => p.fechaOperacion >= fechaInicio && p.fechaOperacion <= fechaFin)
    .map((p) => ({ id: p.guia, ...p }))
    .sort((a, b) => (b.fechaOperacion || '').localeCompare(a.fechaOperacion || ''));
}

export async function demoListarPaquetesForza(estadoFiltro = null) {
  await ensureDemoSeeded();
  const estados = estadoFiltro
    ? [estadoFiltro]
    : [ESTADOS_PAQUETE.ENTREGADO_PENDIENTE_FORZA, ESTADOS_PAQUETE.LIQUIDADO_FORZA];

  const all = await demoDb.paquetes.where('estado').anyOf(estados).toArray();
  return all
    .map((p) => ({ id: p.guia, ...p }))
    .sort(
      (a, b) =>
        getTimestampMillis(b.fechaEntrega || b.updatedAt) -
        getTimestampMillis(a.fechaEntrega || a.updatedAt),
    );
}

export async function demoGuardarCierreRuta({
  fechaOperacion,
  conductorId,
  conductorNombre,
  totalSalidas,
  totalEntregados,
  totalDevueltos = 0,
  totalEnBodega = 0,
  totalEnCustodia = 0,
  totalFaltantes = 0,
  guiasFaltantes = [],
  guiasEnCustodia = [],
  cerradoEnCero = false,
  observaciones = '',
}) {
  await ensureDemoSeeded();
  const fecha = fechaOperacion || getLocalDateKey();
  const cierreId = `${fecha}_${conductorId}`;
  const bodegaCount = totalEnBodega || totalDevueltos;
  const cuadrado =
    totalFaltantes === 0 &&
    totalSalidas === totalEntregados + bodegaCount + totalEnCustodia;

  const existing = (await demoDb.cierresRuta.get(cierreId)) || {};
  const payload = {
    ...existing,
    id: cierreId,
    fechaOperacion: fecha,
    conductorId,
    conductorNombre: conductorNombre || '',
    totalSalidas,
    totalEntregados,
    totalDevueltos: bodegaCount,
    totalEnBodega: bodegaCount,
    totalEnCustodia,
    totalFaltantes,
    guiasFaltantes,
    guiasEnCustodia,
    cerradoEnCero: Boolean(cerradoEnCero),
    cuadrado,
    observaciones: observaciones.trim(),
    fechaCierre: new Date().toISOString(),
  };

  await demoDb.cierresRuta.put(payload);
  return payload;
}

export async function demoObtenerCierreRuta(fechaOperacion, conductorId) {
  await ensureDemoSeeded();
  const cierre = await demoDb.cierresRuta.get(`${fechaOperacion}_${conductorId}`);
  return cierre ? { ...cierre } : null;
}

export async function demoListarCierresPorFecha(fechaOperacion) {
  await ensureDemoSeeded();
  const cierres = await demoDb.cierresRuta
    .where('fechaOperacion')
    .equals(fechaOperacion)
    .toArray();
  return cierres.map((c) => ({ ...c }));
}
