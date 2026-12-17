// Fechas en hora local (toISOString() daría el día en UTC y fallaría cerca de medianoche).

const pad = (n) => n.toString().padStart(2, '0');

export function toIsoDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayIso() {
  return toIsoDate(new Date());
}

// 'YYYY-MM-DD' → Date a medianoche local.
export function parseIsoDate(iso) {
  return new Date(`${iso}T00:00:00`);
}

export function formatDate(iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return parseIsoDate(iso).toLocaleDateString('es-ES', options);
}

export function formatDateTime(isoDateTime) {
  if (!isoDateTime) return '';
  return new Date(isoDateTime).toLocaleString('es-ES', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

// Horas de inicio válidas: cada cuarto de hora dentro del horario de apertura.
export function quarterHours(openingHour, closingHour) {
  const times = [];
  for (let minutes = openingHour * 60; minutes < closingHour * 60; minutes += 15) {
    times.push(`${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`);
  }
  return times;
}

export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}
