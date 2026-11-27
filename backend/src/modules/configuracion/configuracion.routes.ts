import {
  AccionAuditoria,
  EstadoOperacion,
  EstadoPrestamo,
  EstadoSesionCaja,
  EstadoVenta,
  NaturalezaMovimientoCaja,
  TipoPrestamo,
} from '@prisma/client';
import { Decimal } from 'decimal.js';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { toDecimal } from '../../utils/decimal.js';
import { obtenerFechaHoyLocal, parseFechaOperativa } from '../../utils/fechas.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import { listarArchivosBackup, reprogramarTareaBackup } from '../backups/backups.service.js';
import { serializarSesionCaja } from '../caja/caja.service.js';
import { obtenerOCrearConfiguracion } from './configuracion.service.js';

const prefijoRegex = /^[A-Z0-9]{1,6}$/;
const horaRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const actualizarConfigSchema = z.object({
  nombreNegocio: z.string().trim().min(2, 'El nombre del negocio es obligatorio').max(120),
  documentoNit: z.string().trim().max(40).nullable().optional(),
  telefono: z.string().trim().max(40).nullable().optional(),
  direccion: z.string().trim().max(180).nullable().optional(),
  ciudad: z.string().trim().max(80).nullable().optional(),
  leyendaPdf: z.string().trim().max(300).nullable().optional(),
  prefijoVenta: z.string().trim().toUpperCase().regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)'),
  prefijoCompra: z.string().trim().toUpperCase().regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)'),
  prefijoAbono: z.string().trim().toUpperCase().regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)'),
  prefijoPagoProveedor: z.string().trim().toUpperCase().regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)'),
  prefijoDevolucion: z.string().trim().toUpperCase().regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)'),
  prefijoCierreCaja: z.string().trim().toUpperCase().regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)'),
  prefijoClasificacion: z
    .string()
    .trim()
    .toUpperCase()
    .regex(prefijoRegex, 'Prefijo inválido (1-6 letras/números)')
    .default('CL'),
  backupAutomaticoActivo: z.boolean(),
  horaBackupAutomatico: z.string().regex(horaRegex, 'Formato de hora inválido (HH:MM en 24h)'),
  diasRetencionBackups: z.coerce.number().int().min(1).max(3650),
  motivo: z.string().trim().max(240).optional(),
});

export async function configuracionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/configuracion', async () => {
    const config = await obtenerOCrearConfiguracion(app.prisma);
    return { configuracion: config };
  });

  app.put('/api/configuracion', async (request) => {
    const body = actualizarConfigSchema.parse(request.body);
    const anterior = await obtenerOCrearConfiguracion(app.prisma);

    const actualizada = await app.prisma.$transaction(async (tx) => {
      const nueva = await tx.configuracion.update({
        where: { id: 1 },
        data: {
          nombreNegocio: body.nombreNegocio,
          documentoNit: body.documentoNit || null,
          telefono: body.telefono || null,
          direccion: body.direccion || null,
          ciudad: body.ciudad || null,
          leyendaPdf: body.leyendaPdf || null,
          prefijoVenta: body.prefijoVenta,
          prefijoCompra: body.prefijoCompra,
          prefijoAbono: body.prefijoAbono,
          prefijoPagoProveedor: body.prefijoPagoProveedor,
          prefijoDevolucion: body.prefijoDevolucion,
          prefijoCierreCaja: body.prefijoCierreCaja,
          prefijoClasificacion: body.prefijoClasificacion,
          backupAutomaticoActivo: body.backupAutomaticoActivo,
          horaBackupAutomatico: body.horaBackupAutomatico,
          diasRetencionBackups: body.diasRetencionBackups,
        },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Configuracion',
        entidadId: '1',
        accion: AccionAuditoria.ACTUALIZAR,
        valorAnterior: anterior,
        valorNuevo: nueva,
        motivo: body.motivo || 'Actualización de parámetros del negocio',
        ipOrigen: request.ip,
      });

      return nueva;
    });

    reprogramarTareaBackup(app, actualizada);

    return { configuracion: actualizada };
  });

  // Resumen ejecutivo rápido para el Dashboard (Fases 1 a 3)
  app.get('/api/resumen', async () => {
    const fechaHoy = parseFechaOperativa(obtenerFechaHoyLocal());

    const [
      configuracion,
      productosActivosLista,
      productosPorTipo,
      clientesActivosLista,
      clientesPorRiesgo,
      proveedoresActivosLista,
      totalUsuariosActivos,
      sesionAbierta,
      facturasVencidasLista,
      prestamosActivosLista,
      ultimasAuditorias,
      backups,
    ] = await Promise.all([
      obtenerOCrearConfiguracion(app.prisma),
      app.prisma.producto.findMany({ where: { activo: true } }),
      app.prisma.producto.groupBy({
        by: ['tipo'],
        where: { activo: true },
        _count: { _all: true },
      }),
      app.prisma.cliente.findMany
        ? app.prisma.cliente.findMany({ where: { activo: true } })
        : Promise.resolve([]),
      app.prisma.cliente.groupBy({
        by: ['nivelRiesgo'],
        where: { activo: true },
        _count: { _all: true },
      }),
      app.prisma.proveedor.findMany({ where: { activo: true } }),
      app.prisma.usuario.count({ where: { activo: true } }),
      app.prisma.sesionCaja
        ? app.prisma.sesionCaja.findFirst({
            where: { estado: EstadoSesionCaja.ABIERTA },
            include: { abiertaPor: { select: { id: true, username: true, nombre: true } } },
          })
        : Promise.resolve(null),
      app.prisma.venta
        ? app.prisma.venta.findMany({
            where: {
              estado: { in: [EstadoVenta.ACTIVA, EstadoVenta.DEVUELTA_PARCIAL] },
              saldoPendiente: { gt: 0 },
              fechaVencimiento: { lt: fechaHoy },
            },
            select: { saldoPendiente: true },
          })
        : Promise.resolve([]),
      app.prisma.prestamo
        ? app.prisma.prestamo.findMany({
            where: { estado: EstadoPrestamo.ACTIVO },
            select: { tipo: true, saldoCapital: true },
          })
        : Promise.resolve([]),
      app.prisma.auditoria.findMany({
        take: 6,
        orderBy: { fechaHora: 'desc' },
        include: {
          usuario: { select: { username: true, nombre: true } },
        },
      }),
      listarArchivosBackup(),
    ]);

    let ventasJornadaActual = new Decimal(0);
    let gastosOperativosJornada = new Decimal(0);
    if (sesionAbierta && app.prisma.venta) {
      const ventasDia = await app.prisma.venta.findMany({
        where: {
          fechaOperativa: sesionAbierta.fechaOperativa,
          estado: { not: EstadoVenta.ANULADA },
        },
        select: { total: true },
      });
      for (const v of ventasDia) {
        ventasJornadaActual = ventasJornadaActual.plus(toDecimal(v.total));
      }
    }
    if (sesionAbierta && app.prisma.movimientoCaja) {
      const gastosDia = await app.prisma.movimientoCaja.findMany({
        where: {
          sesionCajaId: sesionAbierta.id,
          estado: EstadoOperacion.ACTIVA,
          naturaleza: {
            in: [
              NaturalezaMovimientoCaja.GASTO_OPERATIVO,
              NaturalezaMovimientoCaja.GASTO_FINANCIERO,
            ],
          },
        },
        select: { monto: true },
      });
      for (const g of gastosDia) {
        gastosOperativosJornada = gastosOperativosJornada.plus(toDecimal(g.monto));
      }
    }

    let totalPrestamosPorCobrar = new Decimal(0);
    let totalPrestamosPorPagar = new Decimal(0);
    for (const pr of prestamosActivosLista) {
      if (pr.tipo === TipoPrestamo.POR_COBRAR) {
        totalPrestamosPorCobrar = totalPrestamosPorCobrar.plus(toDecimal(pr.saldoCapital));
      } else {
        totalPrestamosPorPagar = totalPrestamosPorPagar.plus(toDecimal(pr.saldoCapital));
      }
    }

    let totalBultosInventario = new Decimal(0);
    let valorTotalInventario = new Decimal(0);
    for (const p of productosActivosLista) {
      const bultos = toDecimal(p.stockBultos);
      const costo = toDecimal(p.costoPromedio);
      totalBultosInventario = totalBultosInventario.plus(bultos);
      valorTotalInventario = valorTotalInventario.plus(
        bultos.mul(costo).toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
      );
    }

    let totalPorCobrarClientes = new Decimal(0);
    for (const cli of clientesActivosLista) {
      totalPorCobrarClientes = totalPorCobrarClientes.plus(toDecimal(cli.saldoPorCobrar));
    }

    let totalCarteraVencida = new Decimal(0);
    for (const fv of facturasVencidasLista) {
      totalCarteraVencida = totalCarteraVencida.plus(toDecimal(fv.saldoPendiente));
    }

    let totalPorPagarProveedores = new Decimal(0);
    for (const prov of proveedoresActivosLista) {
      totalPorPagarProveedores = totalPorPagarProveedores.plus(toDecimal(prov.saldoPorPagar));
    }

    return {
      negocio: configuracion.nombreNegocio,
      timezone: process.env.TZ || 'America/Bogota',
      sesionCajaActual: sesionAbierta ? serializarSesionCaja(sesionAbierta) : null,
      metricas: {
        productosActivos: productosActivosLista.length,
        productosPorTipo: productosPorTipo.reduce<Record<string, number>>((acc, item) => {
          acc[item.tipo] = item._count._all;
          return acc;
        }, {}),
        totalBultosInventario: totalBultosInventario.toDecimalPlaces(2).toNumber(),
        valorTotalInventario: valorTotalInventario.toDecimalPlaces(2).toNumber(),
        clientesActivos: clientesActivosLista.length,
        clientesPorRiesgo: clientesPorRiesgo.reduce<Record<string, number>>((acc, item) => {
          acc[item.nivelRiesgo] = item._count._all;
          return acc;
        }, {}),
        totalPorCobrarClientes: totalPorCobrarClientes.toDecimalPlaces(2).toNumber(),
        totalCarteraVencida: totalCarteraVencida.toDecimalPlaces(2).toNumber(),
        ventasJornadaActual: ventasJornadaActual.toDecimalPlaces(2).toNumber(),
        gastosOperativosJornada: gastosOperativosJornada.toDecimalPlaces(2).toNumber(),
        totalPrestamosPorCobrar: totalPrestamosPorCobrar.toDecimalPlaces(2).toNumber(),
        totalPrestamosPorPagar: totalPrestamosPorPagar.toDecimalPlaces(2).toNumber(),
        proveedoresActivos: proveedoresActivosLista.length,
        totalPorPagarProveedores: totalPorPagarProveedores.toDecimalPlaces(2).toNumber(),
        usuariosActivos: totalUsuariosActivos,
        totalBackups: backups.length,
        ultimoBackup: backups[0] ?? null,
      },
      ultimasAuditorias,
    };
  });
}
