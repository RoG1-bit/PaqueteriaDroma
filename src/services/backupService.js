import JSZip from 'jszip';
import { buildGoogleMapsUrl } from '../utils/gpsHelper';

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizePathSegment(value, fallback = 'sin_dato') {
  const clean = String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
  return clean || fallback;
}

async function defaultFetchBlob(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al descargar archivo`);
  }
  return response.blob();
}

/**
 * Construye el contenido CSV (UTF-8 con BOM) de los paquetes para respaldo semanal.
 */
export function buildCsvContent(paquetes = []) {
  const headers = [
    'guia',
    'proveedor',
    'estado',
    'conductor',
    'custodio_actual',
    'intentos',
    'receptor',
    'fecha_operacion',
    'fecha_entrega',
    'latitud',
    'longitud',
    'google_maps_url',
    'motivo_devolucion',
  ];

  const rows = paquetes.map((pkg) => {
    const lat = pkg?.gps?.lat ?? '';
    const lng = pkg?.gps?.lng ?? '';
    const mapsUrl =
      typeof lat === 'number' && typeof lng === 'number'
        ? buildGoogleMapsUrl(lat, lng)
        : pkg?.gps?.mapsUrl || '';

    return [
      pkg.guia || pkg.id || '',
      pkg.proveedor || '',
      pkg.estado || '',
      pkg.conductorNombre || pkg.conductorId || '',
      pkg.custodioActualNombre || '',
      pkg.intentos || 1,
      pkg.receptorNombre || '',
      pkg.fechaOperacion || '',
      pkg.fechaEntregaISO || '',
      lat,
      lng,
      mapsUrl,
      pkg.motivoDevolucion || pkg.motivoCustodia || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
}

/**
 * Genera un archivo .ZIP con fotos organizadas por fecha/conductor y un .CSV con enlace de Google Maps.
 * Continúa si falla alguna imagen individual y registra el detalle en errores_descarga.txt.
 */
export async function generateWeeklyBackupZip(paquetes = [], options = {}) {
  const { fetchBlobFn = defaultFetchBlob, onProgress } =
    typeof options === 'function' ? { fetchBlobFn: options } : options;

  const zip = new JSZip();
  zip.file('reporte_semanal.csv', buildCsvContent(paquetes));

  const tasks = [];
  for (const pkg of paquetes) {
    const fechaFolder = sanitizePathSegment(
      pkg.fechaOperacion || pkg.fechaEntregaISO?.slice(0, 10),
      'sin_fecha',
    );
    const conductorFolder = sanitizePathSegment(
      pkg.conductorNombre || pkg.conductorId,
      'sin_conductor',
    );
    const guiaName = sanitizePathSegment(pkg.guia || pkg.id, 'guia');
    const basePath = `${fechaFolder}/${conductorFolder}`;

    if (pkg.fotoUrl) {
      tasks.push({
        guia: pkg.guia || pkg.id,
        url: pkg.fotoUrl,
        zipPath: `${basePath}/${guiaName}_foto_dui.jpg`,
      });
    }
    if (pkg.firmaUrl) {
      tasks.push({
        guia: pkg.guia || pkg.id,
        url: pkg.firmaUrl,
        zipPath: `${basePath}/${guiaName}_firma.png`,
      });
    }
  }

  const errors = [];
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    onProgress?.({
      current: i + 1,
      total: tasks.length,
      phase: 'descargando',
      message: `Descargando ${i + 1} de ${tasks.length}: ${task.guia}`,
    });

    try {
      const blob = await fetchBlobFn(task.url);
      zip.file(task.zipPath, blob);
    } catch (err) {
      errors.push(`${task.zipPath} (${task.url}): ${err?.message || 'Error desconocido'}`);
    }
  }

  if (errors.length > 0) {
    zip.file(
      'errores_descarga.txt',
      `No se pudieron descargar ${errors.length} archivo(s):\n\n${errors.join('\n')}\n`,
    );
  }

  onProgress?.({
    current: tasks.length,
    total: tasks.length,
    phase: 'comprimiendo',
    message: 'Generando archivo .ZIP...',
  });

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return { zipBlob, totalFiles: tasks.length, errors };
}

/**
 * Dispara la descarga de un Blob en el navegador.
 */
export function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
