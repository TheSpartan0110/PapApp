import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { registrarMovimientoCaja, revertirMovimientosCajaDeDocumento } from '../../services/caja.service.js';

const crearPrestamoSchema = z.object({
  fechaOperativa: z.string().optional(),
  tipo: z.enum(['POR_COBRAR', 'POR_PAGAR']),
  terceroId: z.coerce.number().int().positive(),
  montoPrincipal: z.coerce.number().positive(),
  desembolsoEnCaja: z.boolean().default(true),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  observaciones: z.string().max(300).optional(),
});

const abonoPrestamoSchema = z.object({
  fechaOperativa: z.string().optional(),
  abonoCapital: z.coerce.number().min(0),
  montoIntereses: z.coerce.number().min(0).default(0),
  medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  observaciones: z.string().max(300).optional(),
});

export async function prestamosRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async (request) => {
    const q = request.query as { tipo?: string; soloPendientes?: string };
    const where: Record<string, unknown> = { estado: 'ACTIVO' };
    if (q.tipo) where.tipo = q.tipo;
    if (q.soloPendientes === 'true') where.saldoCapital = { gt: 0 };

    const items = await prisma.prestamo.findMany({
      where,
      include: {
        tercero: { select: { id: true, codigo: true, nombre: true } },
        movimientos: { where: { estado: 'ACTIVO' }, orderBy: { id: 'desc' } },
      },
      orderBy: { id: 'desc' },
    });
    return { items };
  });

  app.post('/', async (request, reply) => {
    const body = crearPrestamoSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);
    const monto = roundMoney(body.montoPrincipal);

    const created = await prisma.$transaction(async (tx) => {
      const count = await tx.prestamo.count();
      const consecutivo = `PR-${String(count + 1).padStart(6, '0')}`;

      const prestamo = await tx.prestamo.create({
        data: {
          consecutivo,
          tipo: body.tipo,
          terceroId: body.terceroId,
          fechaOperativa,
          montoPrincipal: monto.toFixed(2),
          saldoCapital: monto.toFixed(2),
          desembolsoEnCaja: body.desembolsoEnCaja,
          medioPago: body.desembolsoEnCaja ? body.medioPago : null,
          observaciones: body.observaciones,
          usuarioId: request.user.id,
        },
      });

      let movCajaId: number | null = null;
      if (body.desembolsoEnCaja) {
        const mov = await registrarMovimientoCaja(tx, {
          fechaOperativa,
          tipo: body.tipo === 'POR_COBRAR' ? 'EGRESO' : 'INGRESO',
          medioPago: body.medioPago,
          categoria: body.tipo === 'POR_COBRAR' ? 'PRESTAMO_OTORGADO' : 'PRESTAMO_RECIBIDO',
          terceroId: body.terceroId,
          monto: monto.toFixed(2),
          descripcion: `Desembolso préstamo ${consecutivo}`,
          entidadOrigen: 'Prestamo',
          entidadOrigenId: prestamo.id,
          usuarioId: request.user.id,
        });
        movCajaId = mov?.id ?? null;
      }

      await tx.movimientoPrestamo.create({
        data: {
          prestamoId: prestamo.id,
          fechaOperativa,
          tipo: 'DESEMBOLSO',
          abonoCapital: monto.toFixed(2),
          montoIntereses: '0.00',
          medioPago: body.desembolsoEnCaja ? body.medioPago : null,
          movimientoCajaId: movCajaId,
          observaciones: body.observaciones,
          usuarioId: request.user.id,
        },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Prestamo',
        entidadId: prestamo.id,
        accion: 'CREAR',
        valorNuevo: { consecutivo, tipo: body.tipo, monto: monto.toFixed(2) },
        ipOrigen: request.ip,
      });

      return prestamo;
    });

    return reply.status(201).send({ item: created });
  });

  app.post('/:id/abonos', async (request, reply) => {
    const { id } = request.params as { id: string };
    const prestamoId = Number(id);
    const body = abonoPrestamoSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const abonoCap = roundMoney(body.abonoCapital);
    const intereses = roundMoney(body.montoIntereses);
    const totalMov = roundMoney(abonoCap.plus(intereses));

    if (totalMov.lte(0)) {
      throw new AppError('El abono a capital más intereses debe ser mayor a cero', 400, 'INVALID_AMOUNT');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const prestamo = await tx.prestamo.findUniqueOrThrow({ where: { id: prestamoId } });
      if (prestamo.estado === 'ANULADO') {
        throw new AppError('El préstamo está anulado', 400, 'PRESTAMO_ANULADO');
      }
      if (abonoCap.gt(D(prestamo.saldoCapital))) {
        throw new AppError(
          `El abono a capital ($${abonoCap.toFixed(2)}) supera el saldo pendiente ($${D(prestamo.saldoCapital).toFixed(2)}).`,
          400,
          'EXCEEDS_CAPITAL'
        );
      }

      const movPrest = await tx.movimientoPrestamo.create({
        data: {
          prestamoId: prestamo.id,
          fechaOperativa,
          tipo: 'ABONO',
          abonoCapital: abonoCap.toFixed(2),
          montoIntereses: intereses.toFixed(2),
          medioPago: body.medioPago,
          observaciones: body.observaciones,
          usuarioId: request.user.id,
        },
      });

      const mov = await registrarMovimientoCaja(tx, {
        fechaOperativa,
        tipo: prestamo.tipo === 'POR_COBRAR' ? 'INGRESO' : 'EGRESO',
        medioPago: body.medioPago,
        categoria: prestamo.tipo === 'POR_COBRAR' ? 'COBRO_PRESTAMO' : 'PAGO_PRESTAMO',
        terceroId: prestamo.terceroId,
        monto: totalMov.toFixed(2),
        descripcion: `Abono préstamo ${prestamo.consecutivo} (Cap: $${abonoCap.toFixed(0)} / Int: $${intereses.toFixed(0)})`,
        entidadOrigen: 'MovimientoPrestamo',
        entidadOrigenId: movPrest.id,
        usuarioId: request.user.id,
      });

      if (mov) {
        await tx.movimientoPrestamo.update({
          where: { id: movPrest.id },
          data: { movimientoCajaId: mov.id },
        });
      }

      const nuevoSaldo = roundMoney(D(prestamo.saldoCapital).minus(abonoCap));
      const pUpd = await tx.prestamo.update({
        where: { id: prestamo.id },
        data: { saldoCapital: nuevoSaldo.toFixed(2) },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Prestamo',
        entidadId: prestamo.id,
        accion: 'ABONO',
        valorNuevo: { abonoCapital: abonoCap.toFixed(2), intereses: intereses.toFixed(2), nuevoSaldo: nuevoSaldo.toFixed(2) },
        ipOrigen: request.ip,
      });

      return pUpd;
    });

    return reply.status(201).send({ item: updated });
  });

  app.post('/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulado = await prisma.$transaction(async (tx) => {
      const prestamo = await tx.prestamo.findUniqueOrThrow({
        where: { id: Number(id) },
        include: { movimientos: { where: { estado: 'ACTIVO' } } },
      });
      if (prestamo.estado === 'ANULADO') {
        throw new AppError('El préstamo ya está anulado', 400, 'ALREADY_ANNULLED');
      }
      if (prestamo.movimientos.some((m) => m.tipo === 'ABONO')) {
        throw new AppError('No se puede anular un préstamo con abonos activos', 409, 'HAS_ACTIVE_PAYMENTS');
      }

      if (prestamo.desembolsoEnCaja) {
        await revertirMovimientosCajaDeDocumento(tx, {
          entidadOrigen: 'Prestamo',
          entidadOrigenId: prestamo.id,
          fechaDocumento: prestamo.fechaOperativa,
          modoCajaCerrada: body.modoCajaCerrada,
          fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
          motivo: body.motivo,
          usuarioId: request.user.id,
          ipOrigen: request.ip,
        });
      }

      await tx.movimientoPrestamo.updateMany({
        where: { prestamoId: prestamo.id, estado: 'ACTIVO' },
        data: { estado: 'ANULADO' },
      });

      const upd = await tx.prestamo.update({
        where: { id: prestamo.id },
        data: { estado: 'ANULADO', saldoCapital: '0.00' },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Prestamo',
        entidadId: prestamo.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return upd;
    });

    return { item: anulado };
  });
}
