import { AccionAuditoria, Prisma, Proveedor } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { decimalToNumber } from '../../utils/decimal.js';
import { NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  cambiarEstadoProveedorSchema,
  filtroProveedoresSchema,
  proveedorBodySchema,
} from './proveedores.schemas.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export function serializarProveedor(p: Proveedor) {
  return {
    id: p.id,
    nombre: p.nombre,
    documento: p.documento,
    telefono: p.telefono,
    ubicacion: p.ubicacion,
    saldoPorPagar: decimalToNumber(p.saldoPorPagar),
    activo: p.activo,
    observaciones: p.observaciones,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function proveedoresRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/proveedores', async (request) => {
    const query = filtroProveedoresSchema.parse(request.query);
    const where: Prisma.ProveedorWhereInput = {};

    if (query.activo !== undefined) {
      where.activo = query.activo;
    }
    if (query.busqueda) {
      where.OR = [
        { nombre: { contains: query.busqueda, mode: 'insensitive' } },
        { documento: { contains: query.busqueda, mode: 'insensitive' } },
        { telefono: { contains: query.busqueda, mode: 'insensitive' } },
        { ubicacion: { contains: query.busqueda, mode: 'insensitive' } },
      ];
    }

    const items = await app.prisma.proveedor.findMany({
      where,
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    });

    return { items: items.map(serializarProveedor) };
  });

  app.post('/api/proveedores', async (request, reply) => {
    const body = proveedorBodySchema.parse(request.body);

    const creado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.proveedor.create({
        data: {
          nombre: body.nombre,
          documento: body.documento || null,
          telefono: body.telefono || null,
          ubicacion: body.ubicacion || null,
          observaciones: body.observaciones || null,
          activo: true,
        },
      });

      const serializado = serializarProveedor(nuevo);
      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Proveedor',
        entidadId: nuevo.id,
        accion: AccionAuditoria.CREAR,
        valorNuevo: serializado,
        motivo: 'Creación de proveedor',
        ipOrigen: request.ip,
      });

      return serializado;
    });

    return reply.status(201).send({ proveedor: creado });
  });

  app.put('/api/proveedores/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = proveedorBodySchema.parse(request.body);

    const existente = await app.prisma.proveedor.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError('Proveedor no encontrado.');
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.proveedor.update({
        where: { id },
        data: {
          nombre: body.nombre,
          documento: body.documento || null,
          telefono: body.telefono || null,
          ubicacion: body.ubicacion || null,
          observaciones: body.observaciones || null,
        },
      });

      const serializadoAnterior = serializarProveedor(existente);
      const serializadoNuevo = serializarProveedor(nuevo);

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Proveedor',
        entidadId: id,
        accion: AccionAuditoria.ACTUALIZAR,
        valorAnterior: serializadoAnterior,
        valorNuevo: serializadoNuevo,
        motivo: 'Actualización de proveedor',
        ipOrigen: request.ip,
      });

      return serializadoNuevo;
    });

    return { proveedor: actualizado };
  });

  app.patch('/api/proveedores/:id/estado', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = cambiarEstadoProveedorSchema.parse(request.body);

    const existente = await app.prisma.proveedor.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError('Proveedor no encontrado.');
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.proveedor.update({
        where: { id },
        data: { activo: body.activo },
      });

      const serializadoAnterior = serializarProveedor(existente);
      const serializadoNuevo = serializarProveedor(nuevo);

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Proveedor',
        entidadId: id,
        accion: AccionAuditoria.CAMBIAR_ESTADO,
        valorAnterior: serializadoAnterior,
        valorNuevo: serializadoNuevo,
        motivo: body.motivo || (body.activo ? 'Reactivación de proveedor' : 'Inactivación de proveedor'),
        ipOrigen: request.ip,
      });

      return serializadoNuevo;
    });

    return { proveedor: actualizado };
  });
}
