import imageCompression from 'browser-image-compression';

export const DEFAULT_COMPRESSION_OPTIONS = {
  maxSizeMB: 0.15,
  maxWidthOrHeight: 1080,
  useWebWorker: true,
  fileType: 'image/jpeg',
  initialQuality: 0.7,
};

/**
 * Comprime una foto de entrega (paquete + DUI) a máximo 1080px, JPEG 70% (~150KB).
 * @param {File|Blob} file Archivo original capturado desde cámara o galería.
 * @param {object} overrides Opciones opcionales para sobrescribir la configuración base.
 * @returns {Promise<File|Blob>}
 */
export async function compressDeliveryPhoto(file, overrides = {}) {
  if (!file) {
    throw new Error('No se proporcionó ninguna imagen para comprimir.');
  }

  return imageCompression(file, {
    ...DEFAULT_COMPRESSION_OPTIONS,
    ...overrides,
  });
}

/**
 * Convierte un Blob/File a Data URL (útil para previsualización o cola offline).
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.readAsDataURL(blob);
  });
}
