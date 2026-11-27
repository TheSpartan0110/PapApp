import { EstadoSesionCaja, Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NotFoundError } from '../../utils/errors.js';
import { obtenerFechaHoyLocal } from '../../utils/fechas.js';
import {
  CATEGORIAS_GASTO_OPERATIVO,
  CATEGORIA_OTRO_INGRESO,
  abrirSesionCajaSchema,
  anularMovimientoCajaSchema,
  cerrarSesionCajaSchema,
  filtroMovimientosCajaSchema,
  filtroSesionesCajaSchema,
  registrarMovimientoManualCajaSchema,
} from './caja.schemas.js';
import {
  abrirSesionCaja,
  anularMovimientoManualCaja,
  cerrarSesionCaja,
  registrarMovimientoManualCaja,
  serializarMovimientoCaja,
  serializarSesionCaja,
} from './caja.service.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function cajaRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/caja/categorias', async () => {
    return {
      gastosOperativos: [...CATEGORIAS_GASTO_OPERATIVO],
      ingresosManuales: [CATEGORIA_OTRO_INGRESO],
    };
  });

  app.get('/api/caja/sesion-actual', async () => {
    const [sesionAbierta, ultimaCerrada, totalSesiones] = await Promise.all([
      app.prisma.sesionCaja.findFirst({
        where: { estado: EstadoSesionCaja.ABIERTA },
        include: {
          abiertaPor: { select: { id: true, username: true, nombre: true } },
        },
      }),
      app.prisma.sesionCaja.findFirst({
        where: { estado: EstadoSesionCaja.CERRADA },
        orderBy: [{ fechaOperativa: 'desc' }, { fechaCierre: 'desc' }],
        include: {
          abiertaPor: { select: { id: true, username: true, nombre: true } },
          cerradaPor: { select: { id: true, username: true, nombre: true } },
        },
      }),
      app.prisma.sesionCaja.count(),
    ]);

    return {
      fechaSugeridaHoy: obtenerFechaHoyLocal(),
      esPrimeraAperturaHistorica: totalSesiones === 0,
      sesionAbierta: sesionAbierta ? serializarSesionCaja(sesionAbierta) : null,
      ultimaCerrada: ultimaCerrada ? serializarSesionCaja(ultimaCerrada) : null,
    };
  });

  app.get('/api/caja/sesiones', async (request) => {
    const query = filtroSesionesCajaSchema.parse(request.query);
    const where: Prisma.SesionCajaWhereInput = {};
    if (query.estado) {
      where.estado = query.estado;
    }

    const items = await app.prisma.sesionCaja.findMany({
      where,
      take: query.limite,
      orderBy: [{ fechaOperativa: 'desc' }, { fechaApertura: 'desc' }],
      include: {
        abiertaPor: { select: { id: true, username: true, nombre: true } },
        cerradaPor: { select: { id: true, username: true, nombre: true } },
      },
    });

    return { items: items.map(serializarSesionCaja) };
  });

  app.get('/api/caja/sesiones/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const sesion = await app.prisma.sesionCaja.findUnique({
      where: { id },
      include: {
        abiertaPor: { select: { id: true, username: true, nombre: true } },
        cerradaPor: { select: { id: true, username: true, nombre: true } },
        movimientos: {
          orderBy: { fecha: 'desc' },
          include: { usuario: { select: { id: true, username: true, nombre: true } } },
        },
      },
    });

    if (!sesion) {
      throw new NotFoundError('Sesión de caja no encontrada.');
    }

    return {
      sesion: serializarSesionCaja(sesion),
      movimientos: sesion.movimientos.map(serializarMovimientoCaja),
    };
  });

  app.post('/api/caja/sesiones/abrir', async (request, reply) => {
    const body = abrirSesionCajaSchema.parse(request.body ?? {});
    const sesion = await abrirSesionCaja(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ sesion });
  });

  app.post('/api/caja/sesiones/cerrar', async (request) => {
    const body = cerrarSesionCajaSchema.parse(request.body);
    const sesion = await cerrarSesionCaja(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return { sesion };
  });

  app.get('/api/caja/movimientos', async (request) => {
    const query = filtroMovimientosCajaSchema.parse(request.query);
    let sesionId = query.sesionCajaId;

    if (!sesionId) {
      const abierta = await app.prisma.sesionCaja.findFirst({
        where: { estado: EstadoSesionCaja.ABIERTA },
        select: { id: true },
      });
      sesionId = abierta?.id;
    }

    if (!sesionId) {
      return { items: [] };
    }

    const where: Prisma.MovimientoCajaWhereInput = {
      sesionCajaId: sesionId,
    };
    if (query.tipo) where.tipo = query.tipo;
    if (query.medioPago) where.medioPago = query.medioPago;
    if (query.naturaleza) where.naturaleza = query.naturaleza;

    const items = await app.prisma.movimientoCaja.findMany({
      where,
      take: query.limite,
      orderBy: { fecha: 'desc' },
      include: {
        usuario: { select: { id: true, username: true, nombre: true } },
      },
    });

    return { items: items.map(serializarMovimientoCaja) };
  });

  app.post('/api/caja/movimientos', async (request, reply) => {
    const body = registrarMovimientoManualCajaSchema.parse(request.body);
    const movimiento = await registrarMovimientoManualCaja(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ movimiento });
  });

  app.post('/api/caja/movimientos/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularMovimientoCajaSchema.parse(request.body);
    const movimiento = await anularMovimientoManualCaja(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return { movimiento };
  });
}
