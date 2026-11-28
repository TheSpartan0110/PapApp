export function parseFechaOperativa(fechaStr?: string): Date {
  if (!fechaStr) {
    const nowBogota = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return new Date(`${nowBogota}T00:00:00.000Z`);
  }
  const clean = fechaStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    throw new Error(`Fecha operativa inválida: ${fechaStr}`);
  }
  return new Date(`${clean}T00:00:00.000Z`);
}

export function formatFechaISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}
