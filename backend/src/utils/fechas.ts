import { env } from '../config/env.js';

const FECHA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Obtiene la fecha calendario actual en la zona horaria configurada (America/Bogota)
 * en formato exacto YYYY-MM-DD.
 */
export function obtenerFechaHoyLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: env.TZ || 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Convierte una cadena YYYY-MM-DD a Date UTC 00:00:00.000Z para columnas @db.Date de Prisma,
 * evitando desfases de día por zona horaria.
 */
export function parseFechaOperativa(fechaStr: string): Date {
  const limpia = fechaStr.trim();
  if (!FECHA_ISO_REGEX.test(limpia)) {
    throw new Error(`Formato de fecha operativa inválido: ${fechaStr}. Use YYYY-MM-DD.`);
  }
  const date = new Date(`${limpia}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== limpia) {
    throw new Error(`Fecha operativa inexistente: ${fechaStr}.`);
  }
  return date;
}

/**
 * Formatea una columna @db.Date de Prisma a cadena YYYY-MM-DD consistente.
 */
export function serializarFechaOperativa(fecha: Date | string | null | undefined): string | null {
  if (!fecha) return null;
  if (typeof fecha === 'string') return fecha.slice(0, 10);
  return fecha.toISOString().slice(0, 10);
}
