/**
 * Devuelve la fecha local en formato YYYY-MM-DD (evita desfase UTC de medianoche).
 * @param {Date} [date]
 * @returns {string}
 */
export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Devuelve la fecha local de hace N días en formato YYYY-MM-DD.
 * @param {number} [days]
 * @returns {string}
 */
export function getDaysAgoDateKey(days = 7) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return getLocalDateKey(date);
}

/**
 * Formatea un Timestamp de Firestore, Date o string ISO a texto legible en español.
 * @param {any} value
 * @returns {string}
 */
export function formatDateTime(value) {
  if (!value) return '—';
  let date = null;

  if (typeof value?.toDate === 'function') {
    date = value.toDate();
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  }

  if (!date || Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('es-SV', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}
