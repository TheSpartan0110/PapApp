const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const bultosFormatter = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const kgFormatter = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const fechaHoraFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatCOP(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return copFormatter.format(value);
}

export function formatBultos(value: number | null | undefined): string {
  if (value === null || value === undefined) return '0,00';
  return bultosFormatter.format(value);
}

export function formatKg(value: number | null | undefined): string {
  if (value === null || value === undefined) return '0 Kg';
  return `${kgFormatter.format(value)} Kg`;
}

export function formatFechaHora(iso: string | null | undefined): string {
  if (!iso) return 'Nunca';
  return fechaHoraFormatter.format(new Date(iso));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
