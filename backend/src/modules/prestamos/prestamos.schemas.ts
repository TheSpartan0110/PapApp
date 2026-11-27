import {
  EstadoPrestamo,
  MedioPagoPrestamo,
  SubtipoTerceroPrestamo,
  TipoPrestamo,
} from '@prisma/client';
import { z } from 'zod';

const SUBTIPOS_POR_COBRAR = new Set<SubtipoTerceroPrestamo>([
  SubtipoTerceroPrestamo.PROPIETARIO,
  SubtipoTerceroPrestamo.EMPLEADO,
  SubtipoTerceroPrestamo.TERCERO,
]);

const SUBTIPOS_POR_PAGAR = new Set<SubtipoTerceroPrestamo>([
  SubtipoTerceroPrestamo.BANCO,
  SubtipoTerceroPrestamo.PRESTAMISTA,
  SubtipoTerceroPrestamo.SOCIO,
  SubtipoTerceroPrestamo.TERCERO,
]);

export const crearPrestamoSchema = z
  .object({
    tipo: z.nativeEnum(TipoPrestamo),
    subtipoTercero: z.nativeEnum(SubtipoTerceroPrestamo),
    nombreTercero: z.string().trim().min(2, 'El nombre del tercero es obligatorio').max(140),
    documento: z.string().trim().max(40).nullable().optional(),
    telefono: z.string().trim().max(40).nullable().optional(),
    montoPrincipal: z.coerce.number().positive('El monto principal debe ser mayor a 0'),
    medioPagoDesembolso: z.nativeEnum(MedioPagoPrestamo),
    referenciaPago: z.string().trim().max(120).nullable().optional(),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.tipo === TipoPrestamo.POR_COBRAR) {
      if (!SUBTIPOS_POR_COBRAR.has(val.subtipoTercero)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['subtipoTercero'],
          message:
            'Para préstamos POR_COBRAR el destinatario debe ser PROPIETARIO, EMPLEADO o TERCERO.',
        });
      }
      if (val.medioPagoDesembolso === MedioPagoPrestamo.EXTERNO_SIN_CAJA) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['medioPagoDesembolso'],
          message:
            'Un préstamo concedido (POR_COBRAR) debe desembolsarse en EFECTIVO o TRANSFERENCIA desde Caja.',
        });
      }
    } else {
      if (!SUBTIPOS_POR_PAGAR.has(val.subtipoTercero)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['subtipoTercero'],
          message:
            'Para obligaciones POR_PAGAR el acreedor debe ser BANCO, PRESTAMISTA, SOCIO o TERCERO.',
        });
      }
    }
  });

export const registrarPagoPrestamoSchema = z
  .object({
    abonoCapital: z.coerce.number().min(0, 'El abono a capital no puede ser negativo').default(0),
    montoIntereses: z.coerce
      .number()
      .min(0, 'El monto de intereses no puede ser negativo')
      .default(0),
    medioPago: z.nativeEnum(MedioPagoPrestamo),
    referenciaPago: z.string().trim().max(120).nullable().optional(),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.abonoCapital + val.montoIntereses <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['abonoCapital'],
        message: 'La suma de Abono a Capital más Intereses debe ser mayor a 0.',
      });
    }
  });

export const motivoReversionPrestamoSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo justificativo es obligatorio (mínimo 5 caracteres)')
    .max(500),
});

export const filtroPrestamosSchema = z.object({
  tipo: z.nativeEnum(TipoPrestamo).optional(),
  estado: z.nativeEnum(EstadoPrestamo).optional(),
  limite: z.coerce.number().int().min(1).max(150).default(80),
});
