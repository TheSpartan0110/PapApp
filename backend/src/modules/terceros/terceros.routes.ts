import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, toMoneyString } from '../../utils/decimal.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const terceroBodySchema = z.object({
  codigo: z.string().min(1).max(20).optional(),
  nombre: z.string().min(2).max(120),
  documento: z.string().max(40).nullable().optional(),
  telefono: z.string().max(40).nullable().optional(),
  ubicacion: z.string().max(150).nullable().optional(),
  esCliente: z.boolean().default(false),
  esProveedor: z.boolean().default(false),
  esLavadero: z.boolean().default(false),
  esTransportador: z.boolean().default(false),
  esSocioPrestamista: z.boolean().default(false),
  nivelRiesgo: z.enum(['EXCELENTE', 'BUENO', 'REGULAR', 'RESTRINGIDO', 'BLOQUEADO']).default('BUENO'),
  diasPlazoDefecto: z.coerce.number().int().min(0).max(365).default(15),
  cupoCredito: z.coerce.number().min(0).nullable().optional(),
  activo: z.boolean().default(true),
  observaciones: z.string().max(500).nullable().optional(),
});

async function generarCodigoTercero(): Promise<string> {
  const existentes = await prisma.tercero.findMany({
    select: { codigo: true },
  });
  let maxNum = 20000;
  for (const t of existentes) {
    if (t.codigo === '44444') continue;
    const n = Number.parseInt(t.codigo, 10);
    if (!Number.isNaN(n) && n >= 20000 && n < 44444 && n > maxNum) {
      maxNum = n;
    }
  }
  return String(maxNum + 1);
}

export async function tercerosRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async (request) => {
    const q = request.query as { rol?: string; search?: string; activo?: string };
    const where: Record<string, unknown> = {};
    if (q.activo !== undefined) where.activo = q.activo === 'true';
    if (q.rol === 'cliente') where.esCliente = true;
    if (q.rol === 'proveedor') where.esProveedor = true;
    if (q.rol === 'lavadero') where.esLavadero = true;
    if (q.rol === 'transportador') where.esTransportador = true;
    if (q.rol === 'socio') where.esSocioPrestamista = true;
    if (q.search) {
      where.OR = [
        { nombre: { contains: q.search, mode: 'insensitive' } },
        { codigo: { contains: q.search, mode: 'insensitive' } },
        { documento: { contains: q.search, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.tercero.findMany({
      where,
      orderBy: [{ esGenericoCaja: 'desc' }, { nombre: 'asc' }],
    });
    return { items };
  });

  app.get('/:id/ficha360', async (request) => {
    const { id } = request.params as { id: string };
    const terceroId = Number(id);
    const tercero = await prisma.tercero.findUniqueOrThrow({ where: { id: terceroId } });

    const [facturasAbiertas, obligacionesAbiertas, prestamosActivos] = await Promise.all([
      prisma.venta.findMany({
        where: { terceroClienteId: terceroId, estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
        orderBy: { fechaOperativa: 'asc' },
      }),
      prisma.obligacionCompra.findMany({
        where: { terceroId, estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
        orderBy: { fechaOperativa: 'asc' },
      }),
      prisma.prestamo.findMany({
        where: { terceroId, estado: 'ACTIVO', saldoCapital: { gt: 0 } },
        orderBy: { fechaOperativa: 'asc' },
      }),
    ]);

    const cxc = D(tercero.saldoPorCobrar);
    const cxp = D(tercero.saldoPorPagar);
    const posicionNeta = toMoneyString(cxc.minus(cxp));

    return {
      tercero,
      posicionNeta,
      facturasAbiertas,
      obligacionesAbiertas,
      prestamosActivos,
    };
  });

  app.post('/', async (request, reply) => {
    const body = terceroBodySchema.parse(request.body);
    const codigo = body.codigo?.trim() || (await generarCodigoTercero());

    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.tercero.create({
        data: {
          ...body,
          codigo,
          nombre: body.nombre.trim(),
        },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Tercero',
        entidadId: item.id,
        accion: 'CREAR',
        valorNuevo: item,
        ipOrigen: request.ip,
      });
      return item;
    });

    return reply.status(201).send({ item: created });
  });

  app.patch('/:id', async (request) => {
    const { id } = request.params as { id: string };
    const terceroId = Number(id);
    const body = terceroBodySchema.partial().parse(request.body);

    const updated = await prisma.$transaction(async (tx) => {
      const prev = await tx.tercero.findUniqueOrThrow({ where: { id: terceroId } });
      if (prev.esGenericoCaja && body.activo === false) {
        throw new AppError('No se puede inactivar el tercero reservado 44444', 400, 'RESERVED_TERCERO');
      }
      const item = await tx.tercero.update({
        where: { id: terceroId },
        data: {
          ...body,
          ...(body.nombre ? { nombre: body.nombre.trim() } : {}),
        },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Tercero',
        entidadId: terceroId,
        accion: 'ACTUALIZAR',
        valorAnterior: prev,
        valorNuevo: item,
        ipOrigen: request.ip,
      });
      return item;
    });

    return { item: updated };
  });
}
