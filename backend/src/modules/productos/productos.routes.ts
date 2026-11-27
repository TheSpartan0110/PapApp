import { AccionAuditoria, Prisma, Producto } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { decimalOrNullToNumber, decimalToNumber, round2, toDecimal } from '../../utils/decimal.js';
import { NotFoundError } from '../../utils/errors.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  cambiarEstadoProductoSchema,
  filtroProductosSchema,
  productoBodySchema,
} from './productos.schemas.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export function serializarProducto(p: Producto) {
  const pesoKg = toDecimal(p.pesoBultoKg);
  const stockBultos = toDecimal(p.stockBultos);
  const costoPromedio = toDecimal(p.costoPromedio);
  const stockKgInformativo = stockBultos.mul(pesoKg).toDecimalPlaces(2).toNumber();
  const valorInventario = stockBultos.mul(costoPromedio).toDecimalPlaces(2).toNumber();

  return {
    id: p.id,
    nombre: p.nombre,
    variedad: p.variedad,
    tipo: p.tipo,
    pesoBultoKg: decimalToNumber(p.pesoBultoKg),
    costoReferencia: decimalOrNullToNumber(p.costoReferencia),
    stockBultos: decimalToNumber(p.stockBultos),
    stockKgInformativo,
    costoPromedio: decimalToNumber(p.costoPromedio),
    valorInventario,
    activo: p.activo,
    observaciones: p.observaciones,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function productosRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/productos', async (request) => {
    const query = filtroProductosSchema.parse(request.query);
    const where: Prisma.ProductoWhereInput = {};

    if (query.tipo) {
      where.tipo = query.tipo;
    }
    if (query.variedad) {
      where.variedad = { equals: query.variedad, mode: 'insensitive' };
    }
    if (query.activo !== undefined) {
      where.activo = query.activo;
    }
    if (query.busqueda) {
      where.OR = [
        { nombre: { contains: query.busqueda, mode: 'insensitive' } },
        { variedad: { contains: query.busqueda, mode: 'insensitive' } },
        { observaciones: { contains: query.busqueda, mode: 'insensitive' } },
      ];
    }

    const items = await app.prisma.producto.findMany({
      where,
      orderBy: [{ activo: 'desc' }, { variedad: 'asc' }, { nombre: 'asc' }],
    });

    return { items: items.map(serializarProducto) };
  });

  app.post('/api/productos', async (request, reply) => {
    const body = productoBodySchema.parse(request.body);

    const creado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.producto.create({
        data: {
          nombre: body.nombre,
          variedad: body.variedad,
          tipo: body.tipo,
          pesoBultoKg: round2(body.pesoBultoKg),
          costoReferencia:
            body.costoReferencia !== null && body.costoReferencia !== undefined
              ? round2(body.costoReferencia)
              : null,
          observaciones: body.observaciones || null,
          activo: true,
        },
      });

      const serializado = serializarProducto(nuevo);
      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Producto',
        entidadId: nuevo.id,
        accion: AccionAuditoria.CREAR,
        valorNuevo: serializado,
        motivo: 'Creación de producto en catálogo',
        ipOrigen: request.ip,
      });

      return serializado;
    });

    return reply.status(201).send({ producto: creado });
  });

  app.put('/api/productos/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = productoBodySchema.parse(request.body);

    const existente = await app.prisma.producto.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError('Producto no encontrado.');
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.producto.update({
        where: { id },
        data: {
          nombre: body.nombre,
          variedad: body.variedad,
          tipo: body.tipo,
          pesoBultoKg: round2(body.pesoBultoKg),
          costoReferencia:
            body.costoReferencia !== null && body.costoReferencia !== undefined
              ? round2(body.costoReferencia)
              : null,
          observaciones: body.observaciones || null,
        },
      });

      const serializadoAnterior = serializarProducto(existente);
      const serializadoNuevo = serializarProducto(nuevo);

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Producto',
        entidadId: id,
        accion: AccionAuditoria.ACTUALIZAR,
        valorAnterior: serializadoAnterior,
        valorNuevo: serializadoNuevo,
        motivo: 'Actualización de producto en catálogo',
        ipOrigen: request.ip,
      });

      return serializadoNuevo;
    });

    return { producto: actualizado };
  });

  app.patch('/api/productos/:id/estado', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = cambiarEstadoProductoSchema.parse(request.body);

    const existente = await app.prisma.producto.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundError('Producto no encontrado.');
    }

    const actualizado = await app.prisma.$transaction(async (tx) => {
      const nuevo = await tx.producto.update({
        where: { id },
        data: { activo: body.activo },
      });

      const serializadoAnterior = serializarProducto(existente);
      const serializadoNuevo = serializarProducto(nuevo);

      await registrarAuditoria(tx, {
        usuarioId: request.user.sub,
        entidad: 'Producto',
        entidadId: id,
        accion: AccionAuditoria.CAMBIAR_ESTADO,
        valorAnterior: serializadoAnterior,
        valorNuevo: serializadoNuevo,
        motivo: body.motivo || (body.activo ? 'Reactivación de producto' : 'Inactivación de producto'),
        ipOrigen: request.ip,
      });

      return serializadoNuevo;
    });

    return { producto: actualizado };
  });
}
