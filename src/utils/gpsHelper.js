/**
 * Construye el enlace directo de Google Maps a partir de latitud y longitud.
 * @param {number} lat
 * @param {number} lng
 * @returns {string}
 */
export function buildGoogleMapsUrl(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    return '';
  }
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

/**
 * Captura un snapshot puntual de coordenadas GPS al momento exacto de la entrega.
 * @param {PositionOptions} options
 * @returns {Promise<{ lat: number, lng: number, accuracy: number, timestamp: number, mapsUrl: string }>}
 */
export function captureGpsSnapshot(options = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Este dispositivo no soporta geolocalización GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude: lat, longitude: lng, accuracy } = position.coords;
        resolve({
          lat,
          lng,
          accuracy,
          timestamp: position.timestamp,
          mapsUrl: buildGoogleMapsUrl(lat, lng),
        });
      },
      (error) => {
        const messages = {
          [error.PERMISSION_DENIED]:
            'Permiso de ubicación denegado. Habilita el GPS para registrar la entrega.',
          [error.POSITION_UNAVAILABLE]:
            'No se pudo obtener la ubicación GPS. Verifica que el GPS esté activo.',
          [error.TIMEOUT]:
            'Tiempo de espera agotado al obtener coordenadas GPS. Intenta nuevamente.',
        };
        reject(new Error(messages[error.code] || 'Error al obtener la ubicación GPS.'));
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
        ...options,
      },
    );
  });
}
