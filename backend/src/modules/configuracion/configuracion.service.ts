import { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from '../../utils/errors.js';

export type TipoDocumentoConsecutivo =
  | 'VENTA'
  | 'COMPRA'
  | 'ABONO_CLIENTE'
  | 'PAGO_PROVEEDOR'
  | 'DEVOLUCION_VENTA'
  | 'CIERRE_CAJA'
  | 'CLASIFICACION';

type DbClient = Prisma.TransactionClient | PrismaClient;

const MAPA_COLUMNAS: Record<
  TipoDocumentoConsecutivo,
  { colPrefijo: string; colConsecutivo: string }
> = {
  VENTA: { colPrefijo: 'prefijo_venta', colConsecutivo: 'consecutivo_venta' },
  COMPRA: { colPrefijo: 'prefijo_compra', colConsecutivo: 'consecutivo_compra' },
  ABONO_CLIENTE: { colPrefijo: 'prefijo_abono', colConsecutivo: 'consecutivo_abono' },
  PAGO_PROVEEDOR: { colPrefijo: 'prefijo_pago_proveedor', colConsecutivo: 'consecutivo_pago_proveedor' },
  DEVOLUCION_VENTA: { colPrefijo: 'prefijo_devolucion', colConsecutivo: 'consecutivo_devolucion' },
  CIERRE_CAJA: { colPrefijo: 'prefijo_cierre_caja', colConsecutivo: 'consecutivo_cierre_caja' },
  CLASIFICACION: { colPrefijo: 'prefijo_clasificacion', colConsecutivo: 'consecutivo_clasificacion' },
};

export function formatearConsecutivo(prefijo: string, numero: number): string {
  return `${prefijo.trim().toUpperCase()}-${String(numero).padStart(6, '0')}`;
}

/**
 * Incrementa de forma atómica en PostgreSQL (bloqueo de fila implícito en UPDATE ... RETURNING)
 * el consecutivo del tipo de documento solicitado.
 */
export async function generarSiguienteConsecutivo(
  tx: DbClient,
  tipo: TipoDocumentoConsecutivo,
): Promise<string> {
  const cols = MAPA_COLUMNAS[tipo];
  if (!cols) {
    throw new AppError(`Tipo de consecutivo no soportado: ${tipo}`, 400, 'INVALID_SEQUENCE_TYPE');
  }

  const sql = `
    UPDATE "configuracion"
    SET "${cols.colConsecutivo}" = "${cols.colConsecutivo}" + 1,
        "updated_at" = NOW()
    WHERE "id" = 1
    RETURNING "${cols.colPrefijo}" AS prefijo, "${cols.colConsecutivo}" AS numero
  `;

  const filas = await tx.$queryRawUnsafe<Array<{ prefijo: string; numero: number }>>(sql);
  const resultado = filas[0];

  if (!resultado) {
    throw new AppError(
      'No existe el registro maestro de configuración (id=1). Ejecute la semilla inicial.',
      500,
      'CONFIG_NOT_INITIALIZED',
    );
  }

  return formatearConsecutivo(resultado.prefijo, Number(resultado.numero));
}

export async function obtenerOCrearConfiguracion(prisma: PrismaClient) {
  const existente = await prisma.configuracion.findUnique({ where: { id: 1 } });
  if (existente) return existente;

  return prisma.configuracion.create({
    data: {
      id: 1,
      nombreNegocio: 'Comercializadora PapApp',
      ciudad: 'Colombia',
      leyendaPdf: 'Documento interno operativo generado por PapApp (No equivale a factura electrónica DIAN).',
    },
  });
}
