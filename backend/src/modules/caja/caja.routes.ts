import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundBultos, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { obtenerOAbrirJornada, recalcularCascadaCaja } from '../../services/caja.service.js';
import { obtenerStockHistoricoEnFecha } from '../../services/kardex.service.js';

const cerrarJornadaSchema = z.object({
  saldoRealEfectivo: z.coerce.number().min(0),
  saldoRealTransf: z.coerce.number().min(0),
  observacionesCierre: z.string().optional(),
  guardarFotoInventario: z.boolean().default(true),
  preciosFoto: z
    .array(
      z.object({
        productoId: z.coerce.number().int().positive(),
        valorUnitario: z.coerce.number().min(0),
      })
    )
    .default([]),
});

export async function cajaRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/jornadas', async () => {
    const items = await prisma.jornadaCaja.findMany({
      orderBy: { fechaOperativa: 'desc' },
      take: 120,
    });
    return { items };
  });

  app.get('/jornada/:fecha', async (request) => {
    const { fecha } = request.params as { fecha: string };
    const fechaOperativa = parseFechaOperativa(fecha);

    const jornada = await prisma.$transaction(async (tx) => {
      const existing = await tx.jornadaCaja.findUnique({ where: { fechaOperativa } });
      if (existing) return existing;
      return obtenerOAbrirJornada(tx, fechaOperativa, request.user.id);
    });

    const movimientos = await prisma.movimientoCaja.findMany({
      where: { jornadaCajaId: jornada.id, estado: 'ACTIVO' },
      include: { tercero: { select: { id: true, codigo: true, nombre: true } } },
      orderBy: { id: 'desc' },
    });

    return { jornada, movimientos };
  });

  app.post('/jornada/:fecha/cerrar', async (request) => {
    const { fecha } = request.params as { fecha: string };
    const fechaOperativa = parseFechaOperativa(fecha);
    const body = cerrarJornadaSchema.parse(request.body);

    const res = await prisma.$transaction(async (tx) => {
      const jornada = await obtenerOAbrirJornada(tx, fechaOperativa, request.user.id);

      // Asegurar saldos esperados 100% frescos antes de calcular diferencia
      await recalcularCascadaCaja(tx, fechaOperativa);
      const fresca = await tx.jornadaCaja.findUniqueOrThrow({ where: { id: jornada.id } });

      const realEf = roundMoney(body.saldoRealEfectivo);
      const realTr = roundMoney(body.saldoRealTransf);
      const espEf = D(fresca.saldoEsperadoEfectivo);
      const espTr = D(fresca.saldoEsperadoTransf);

      const difEf = roundMoney(realEf.minus(espEf));
      const difTr = roundMoney(realTr.minus(espTr));

      if (
        (!difEf.eq(0) || !difTr.eq(0)) &&
        (!body.observacionesCierre || body.observacionesCierre.trim().length < 3)
      ) {
        throw new AppError(
          'Existe diferencia en el arqueo de caja. Debe ingresar una observación explicativa obligatoria.',
          400,
          'OBSERVACION_DIFERENCIA_REQUERIDA'
        );
      }

      if (body.guardarFotoInventario) {
        const overrideMap = new Map(body.preciosFoto.map((p) => [p.productoId, roundMoney(p.valorUnitario)]));
        const stockMap = await obtenerStockHistoricoEnFecha(tx, fechaOperativa);
        const productos = await tx.producto.findMany({
          where: { id: { in: Array.from(stockMap.keys()) } },
          orderBy: { codigo: 'asc' },
        });

        let totalBultos = D(0);
        let valorTotal = D(0);
        const detalles: Array<{
          productoId: number;
          stockBultos: string;
          valorUnitario: string;
          subtotalValor: string;
        }> = [];

        for (const p of productos) {
          const stock = stockMap.get(p.id) ?? D(0);
          const valUnit = overrideMap.get(p.id) ?? D(p.valorUnitarioVigente);
          if (overrideMap.has(p.id)) {
            await tx.producto.update({
              where: { id: p.id },
              data: { valorUnitarioVigente: valUnit.toFixed(2) },
            });
          }
          if (stock.gt(0)) {
            const sub = roundMoney(stock.mul(valUnit));
            totalBultos = roundBultos(totalBultos.plus(stock));
            valorTotal = roundMoney(valorTotal.plus(sub));
            detalles.push({
              productoId: p.id,
              stockBultos: stock.toFixed(2),
              valorUnitario: valUnit.toFixed(2),
              subtotalValor: sub.toFixed(2),
            });
          }
        }

        const fotoExist = await tx.fotoInventario.findUnique({ where: { fechaOperativa } });
        if (fotoExist) {
          await tx.detalleFotoInventario.deleteMany({ where: { fotoInventarioId: fotoExist.id } });
          await tx.fotoInventario.update({
            where: { id: fotoExist.id },
            data: {
              totalBultos: totalBultos.toFixed(2),
              valorTotalInventario: valorTotal.toFixed(2),
              actualizadoPorId: request.user.id,
              detalles: { create: detalles },
            },
          });
        } else {
          await tx.fotoInventario.create({
            data: {
              fechaOperativa,
              totalBultos: totalBultos.toFixed(2),
              valorTotalInventario: valorTotal.toFixed(2),
              actualizadoPorId: request.user.id,
              detalles: { create: detalles },
            },
          });
        }
      }

      const consecutivo = fresca.consecutivoCierre ?? (await generarConsecutivo(tx, 'CC'));
      const totalCaja = roundMoney(realEf.plus(realTr));

      await tx.jornadaCaja.update({
        where: { id: fresca.id },
        data: {
          estado: 'CERRADA',
          consecutivoCierre: consecutivo,
          saldoRealEfectivo: realEf.toFixed(2),
          saldoRealTransf: realTr.toFixed(2),
          diferenciaEfectivo: difEf.toFixed(2),
          diferenciaTransf: difTr.toFixed(2),
          saldoTotalCaja: totalCaja.toFixed(2),
          observacionesCierre: body.observacionesCierre ?? null,
          cerradaAt: new Date(),
        },
      });

      // recalcularCascadaCaja sincroniza AJUSTE_SOBRANTE/FALTANTE y propaga arrastre a días posteriores
      await recalcularCascadaCaja(tx, fechaOperativa);

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'JornadaCaja',
        entidadId: fresca.id,
        accion: 'CERRAR',
        valorNuevo: {
          consecutivo,
          realEf: realEf.toFixed(2),
          realTr: realTr.toFixed(2),
          difEf: difEf.toFixed(2),
          difTr: difTr.toFixed(2),
        },
        ipOrigen: request.ip,
      });

      return tx.jornadaCaja.findUniqueOrThrow({ where: { id: fresca.id } });
    });

    return { jornada: res };
  });

  app.post('/jornada/:fecha/reabrir', async (request) => {
    const { fecha } = request.params as { fecha: string };
    const fechaOperativa = parseFechaOperativa(fecha);
    const { motivo } = z.object({ motivo: z.string().min(3) }).parse(request.body);

    const res = await prisma.$transaction(async (tx) => {
      const jornada = await tx.jornadaCaja.findUniqueOrThrow({ where: { fechaOperativa } });
      if (jornada.estado !== 'CERRADA') {
        throw new AppError('La jornada no se encuentra cerrada', 400, 'JORNADA_NO_CERRADA');
      }

      await tx.movimientoCaja.updateMany({
        where: {
          jornadaCajaId: jornada.id,
          categoria: { in: ['AJUSTE_SOBRANTE', 'AJUSTE_FALTANTE'] },
          estado: 'ACTIVO',
        },
        data: { estado: 'ANULADO' },
      });

      await tx.jornadaCaja.update({
        where: { id: jornada.id },
        data: {
          estado: 'REABIERTA',
          motivoReapertura: motivo,
          saldoRealEfectivo: null,
          saldoRealTransf: null,
          diferenciaEfectivo: '0.00',
          diferenciaTransf: '0.00',
        },
      });

      await recalcularCascadaCaja(tx, fechaOperativa);

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'JornadaCaja',
        entidadId: jornada.id,
        accion: 'REABRIR',
        motivo,
        ipOrigen: request.ip,
      });

      return tx.jornadaCaja.findUniqueOrThrow({ where: { id: jornada.id } });
    });

    return { jornada: res };
  });
}
