import {
  MedioPago,
  NaturalezaMovimientoCaja,
  TipoMovimientoCaja,
} from '@prisma/client';
import { z } from 'zod';

const fechaIsoSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de fecha inválido (use YYYY-MM-DD)');

/**
 * 14 Categorías oficiales de Gastos Operativos del Negocio (Spec §14.4).
 * Nota estricta: "Descuento" queda prohibido como categoría física de Caja.
 */
export const CATEGORIAS_GASTO_OPERATIVO = [
  'Cargue y Descargue Operativo',
  'Flete / Transporte Operativo',
  'Costales y Empaques',
  'Salarios / Jornales',
  'Subsidio',
  'Servicios Públicos',
  'Cafetería y Alimentación',
  'Papelería y Aseo',
  'Propina',
  'Pasada / Peajes / Parqueadero',
  'Seguro',
  'Coomerca / Administración Plaza',
  'Gastos Bancarios / Comisiones',
  'Otros Gastos Operativos',
] as const;

export const CATEGORIA_OTRO_INGRESO = 'Otros Ingresos Operativos' as const;

export const abrirSesionCajaSchema = z.object({
  fechaOperativa: fechaIsoSchema.optional(),
  saldoInicialEfectivo: z.coerce
    .number()
    .min(0, 'El saldo inicial en efectivo no puede ser negativo')
    .default(0),
  saldoInicialTransferencia: z.coerce
    .number()
    .min(0, 'El saldo inicial en transferencias no puede ser negativo')
    .default(0),
  observacionesApertura: z.string().trim().max(500).nullable().optional(),
});

export const cerrarSesionCajaSchema = z.object({
  saldoRealEfectivo: z.coerce
    .number()
    .min(0, 'El saldo real contado en efectivo no puede ser negativo'),
  saldoRealTransferencia: z.coerce
    .number()
    .min(0, 'El saldo real conciliado en transferencias no puede ser negativo'),
  observacionesCierre: z.string().trim().max(600).nullable().optional(),
});

export const registrarMovimientoManualCajaSchema = z
  .object({
    tipo: z.nativeEnum(TipoMovimientoCaja),
    categoria: z.string().trim().min(2, 'Seleccione una categoría válida').max(120),
    medioPago: z.nativeEnum(MedioPago),
    monto: z.coerce.number().positive('El monto del movimiento debe ser mayor a 0'),
    referenciaPago: z.string().trim().max(120).nullable().optional(),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.tipo === TipoMovimientoCaja.INGRESO && val.categoria !== CATEGORIA_OTRO_INGRESO) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categoria'],
        message: `Para ingresos manuales utilice la categoría "${CATEGORIA_OTRO_INGRESO}".`,
      });
    }

    if (
      val.tipo === TipoMovimientoCaja.EGRESO &&
      !(CATEGORIAS_GASTO_OPERATIVO as readonly string[]).includes(val.categoria)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categoria'],
        message:
          'Categoría de gasto operativo no permitida. Seleccione una de las 14 categorías oficiales del negocio.',
      });
    }

    const exigeDetalle =
      val.categoria === 'Otros Gastos Operativos' || val.categoria === CATEGORIA_OTRO_INGRESO;
    if (exigeDetalle && (!val.observaciones || val.observaciones.length < 4)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['observaciones'],
        message: 'La observación descriptiva es obligatoria para categorías "Otros".',
      });
    }
  });

export const anularMovimientoCajaSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo justificativo de anulación es obligatorio (mínimo 5 caracteres)')
    .max(500),
});

export const filtroSesionesCajaSchema = z.object({
  estado: z.enum(['ABIERTA', 'CERRADA']).optional(),
  limite: z.coerce.number().int().min(1).max(100).default(20),
});

export const filtroMovimientosCajaSchema = z.object({
  sesionCajaId: z.string().uuid().optional(),
  tipo: z.nativeEnum(TipoMovimientoCaja).optional(),
  medioPago: z.nativeEnum(MedioPago).optional(),
  naturaleza: z.nativeEnum(NaturalezaMovimientoCaja).optional(),
  limite: z.coerce.number().int().min(1).max(250).default(120),
});
