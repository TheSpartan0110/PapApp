import { AccionAuditoria, Cliente, NivelRiesgoCliente, Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { decimalOrNullToNumber, decimalToNumber, round2 } from '../../utils/decimal.js';
import { AppError, NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  cambiarEstadoClienteSchema,
  clienteBodySchema,
  filtroClientesSchema,
} from './clientes.schemas.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export function serializarCliente(c: Cliente) {
  return {
    id: c.id,
    nombre: c.nombre,
    documento: c.documento,
    telefono: c.telefono,
    direccion: c.direccion,
    esMostrador: c.esMostrador,
    nivelRiesgo: c.nivelRiesgo,
    diasPlazoDefecto: c.diasPlazoDefecto,
    cupoCredito: decimalOrNullToNumber(c.cupoCredito),
    saldoPorCobrar: decimalToNumber(c.saldoPorCobrar),
    activo: c.activo,
    observaciones: c.observaciones,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export async function clientesRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/clientes', async (request) => {
    const query = filtroClientesSchema.parse(request.query);
    const where: Prisma.ClienteWhereInput = {};

    if (query.nivelRiesgo) {
      where.nivelRiesgo = query.nivelRiesgo;
    }
    if (query.activo !== undefined) {
      where.activo = query.activo;
    }
    if (query.busqueda) {
      where.OR = [
        { nombre: { contains: query.busqueda, mode: 'insensitive' } },
        { documento: { contains: query.busqueda, mode: 'insensitive' } },
        { telefono: { contains: query.busqueda, mode: 'insensitive' } },
        { direccion: { contains: query.busqueda, mode: 'insensitive' } },
      ];
    }

    const items = await app.prisma.cliente.findMany({
      where,
      orderBy: [{ esMostrador: 'desc' }, { activo: 'desc' }, { nombre: 'asc' }],
    });

    return { items: items.map(serializarCliente) };
  });

  app.post('/api/clientes', async (request, reply) => {
    const body = clienteBodySchema.parse(request.body);

    const creado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.cliente.create({
        data: {
          nombre: body.nombre,
          documento: body.documento || null,
          telefono: body.telefono || null,
          direccion: body.direccion || null,
          esMostrador: false,
          nivelRiesgo: body.nivelRiesgo,
          diasPlazoDefecto: body.diasPlazoDefecto,
          cupoCredito:
            body.cupoCredito !== null && body.cupoCredito !== undefined
              ? round2(body.cupoCredito)
              : null,
          observaciones: body.observaciones || null,
          activo: true,
        },
      });

      const serializado = serializarCliente(nuevo);
      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Cliente',
        entidadId: nuevo.id,
        accion: AccionAuditoria.CREAR,
        valorNuevo: serializado,
        motivo: 'Creación de cliente',
        ipOrigen: request.ip,
      });

      return serializado;
    });

    return reply.status(201).send({ cliente: creado });
  });

  app.put('/api/clientes/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = clienteBodySchema.parse(request.body);

    const existente = await app.prisma.cliente.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError('Cliente no encontrado.');
    }

    if (existente.esMostrador) {
      if (
        body.nivelRiesgo === NivelRiesgoCliente.BLOQUEADO ||
        body.nivelRiesgo === NivelRiesgoCliente.RESTRINGIDO
      ) {
        throw new AppError(
          'El Cliente Mostrador del sistema no puede marcarse como Bloqueado o Restringido.',
          422,
          'MOSTRADOR_PROTECTED',
        );
      }
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.cliente.update({
        where: { id },
        data: {
          nombre: existente.esMostrador ? 'Cliente Mostrador' : body.nombre,
          documento: body.documento || null,
          telefono: body.telefono || null,
          direccion: body.direccion || null,
          nivelRiesgo: existente.esMostrador ? NivelRiesgoCliente.EXCELENTE : body.nivelRiesgo,
          diasPlazoDefecto: existente.esMostrador ? 0 : body.diasPlazoDefecto,
          cupoCredito: existente.esMostrador
            ? null
            : body.cupoCredito !== null && body.cupoCredito !== undefined
              ? round2(body.cupoCredito)
              : null,
          observaciones: body.observaciones || null,
        },
      });

      const serializadoAnterior = serializarCliente(existente);
      const serializadoNuevo = serializarCliente(nuevo);

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Cliente',
        entidadId: id,
        accion: AccionAuditoria.ACTUALIZAR,
        valorAnterior: serializadoAnterior,
        valorNuevo: serializadoNuevo,
        motivo: 'Actualización de datos del cliente',
        ipOrigen: request.ip,
      });

      return serializadoNuevo;
    });

    return { cliente: actualizado };
  });

  app.patch('/api/clientes/:id/estado', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = cambiarEstadoClienteSchema.parse(request.body);

    const existente = await app.prisma.cliente.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError('Cliente no encontrado.');
    }

    if (existente.esMostrador && !body.activo) {
      throw new AppError(
        'El Cliente Mostrador es requerido por el sistema y no puede inactivarse.',
        422,
        'MOSTRADOR_PROTECTED',
      );
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.cliente.update({
        where: { id },
        data: { activo: body.activo },
      });

      const serializadoAnterior = serializarCliente(existente);
      const serializadoNuevo = serializarCliente(nuevo);

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Cliente',
        entidadId: id,
        accion: AccionAuditoria.CAMBIAR_ESTADO,
        valorAnterior: serializadoAnterior,
        valorNuevo: serializadoNuevo,
        motivo: body.motivo || (body.activo ? 'Reactivación de cliente' : 'Inactivación de cliente'),
        ipOrigen: request.ip,
      });

      return serializadoNuevo;
    });

    return { cliente: actualizado };
  });
}
