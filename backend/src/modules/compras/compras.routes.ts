import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NotFoundError } from '../../utils/errors.js';
import {
  anularCompraSchema,
  crearCompraSchema,
  filtroComprasSchema,
  pagarCostoAdicionalSchema,
} from './compras.schemas.js';
import {
  anularCompra,
  pagarCostoAdicionalCompra,
  registrarCompra,
  serializarCompra,
} from './compras.service.js';
import {
  crearPagoProveedorSchema,
  filtroPagosProveedorSchema,
} from './pagos-proveedor.schemas.js';
import {
  anularPagoProveedor,
  obtenerEstadoCuentaProveedor,
  registrarPagoProveedor,
  serializarPagoProveedor,
} from './pagos-proveedor.service.js';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function comprasRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', app.authenticate);

  app.get('/api/compras', async (request) => {
    const query = filtroComprasSchema.parse(request.query);
    const where: Prisma.CompraWhereInput = {};

    if (query.proveedorId) where.proveedorId = query.proveedorId;
    if (query.modalidadPago) where.modalidadPago = query.modalidadPago;

    const items = await app.prisma.compra.findMany({
      where,
      take: query.limite,
      orderBy: [{ fechaOperativa: 'desc' }, { fecha: 'desc' }],
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        detalles: {
          include: {
            producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
          },
        },
      },
    });

    const serializados = items.map((c) => serializarCompra(c));
    const filtrados = query.soloCostosPendientes
      ? serializados.filter((c) => c.totalCostosAdicionalesPendientes > 0)
      : serializados;

    return { items: filtrados };
  });

  app.get('/api/compras/:id', async (request) => {
    const { id } = idParamSchema.parse(request.params);

    const [compra, movimientosCaja] = await Promise.all([
      app.prisma.compra.findUnique({
        where: { id },
        include: {
          proveedor: { select: { id: true, nombre: true, documento: true } },
          usuario: { select: { id: true, username: true, nombre: true } },
          detalles: {
            include: {
              producto: { select: { id: true, nombre: true, variedad: true, tipo: true } },
            },
          },
        },
      }),
      app.prisma.movimientoCaja.findMany({
        where: { origenTipo: 'COMPRA', origenId: id },
        orderBy: { fecha: 'desc' },
        include: {
          usuario: { select: { id: true, username: true, nombre: true } },
        },
      }),
    ]);

    if (!compra) {
      throw new NotFoundError('Compra no encontrada.');
    }

    return { compra: serializarCompra(compra, movimientosCaja) };
  });

  app.post('/api/compras', async (request, reply) => {
    const body = crearCompraSchema.parse(request.body);
    const compra = await registrarCompra(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return reply.status(201).send({ compra });
  });

  app.post('/api/compras/:id/costos-adicionales/pagar', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = pagarCostoAdicionalSchema.parse(request.body);

    const resultado = await pagarCostoAdicionalCompra(app.prisma, id, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });

    return resultado;
  });

  app.post('/api/compras/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularCompraSchema.parse(request.body);
    const compra = await anularCompra(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { compra };
  });

  // ==========================================================================
  // CUENTAS POR PAGAR Y PAGOS A PROVEEDORES (CE-######)
  // ==========================================================================

  app.get('/api/proveedores/:id/estado-cuenta', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    return obtenerEstadoCuentaProveedor(app.prisma, id);
  });

  app.get('/api/proveedores/pagos', async (request) => {
    const query = filtroPagosProveedorSchema.parse(request.query);
    const where: Prisma.PagoProveedorWhereInput = {};
    if (query.proveedorId) where.proveedorId = query.proveedorId;

    const items = await app.prisma.pagoProveedor.findMany({
      where,
      take: query.limite,
      orderBy: [{ fechaOperativa: 'desc' }, { fecha: 'desc' }],
      include: {
        proveedor: { select: { id: true, nombre: true, documento: true } },
        usuario: { select: { id: true, username: true, nombre: true } },
        aplicaciones: {
          include: {
            compra: { select: { id: true, consecutivo: true, fechaOperativa: true } },
          },
        },
      },
    });

    return { items: items.map(serializarPagoProveedor) };
  });

  app.post('/api/proveedores/pagos', async (request, reply) => {
    const body = crearPagoProveedorSchema.parse(request.body);
    const pago = await registrarPagoProveedor(app.prisma, body, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return reply.status(201).send({ pago });
  });

  app.post('/api/proveedores/pagos/:id/anular', async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = anularCompraSchema.parse(request.body);
    const pago = await anularPagoProveedor(app.prisma, id, body.motivo, {
      usuarioId: request.user.sub,
      ipOrigen: request.ip,
    });
    return { pago };
  });
}
