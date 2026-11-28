import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const CALIBRES_ESTANDAR = [
  'Primera',
  'Tronco',
  'Medio Pollo',
  'Menuda',
  'Peladora',
  'Rechazo',
  'Sobras',
];

const PESOS_ESTANDAR = [50, 65];

const createVariedadSchema = z.object({
  nombre: z.string().min(2).max(50),
  orden: z.coerce.number().int().default(0),
});

const createProductoSchema = z.object({
  codigo: z.string().min(1).max(20).optional(),
  variedadId: z.coerce.number().int().positive(),
  calibre: z.string().min(2).max(40),
  nombre: z.string().min(2).max(100),
  pesoBultoKg: z.coerce.number().positive().default(50),
  absorbePorDefecto: z.boolean().default(false),
  valorUnitarioVigente: z.coerce.number().min(0).default(0),
  activo: z.boolean().default(true),
  observaciones: z.string().max(300).nullable().optional(),
});

async function siguienteCodigoProducto(): Promise<number> {
  const productos = await prisma.producto.findMany({ select: { codigo: true } });
  let maxNum = 0;
  for (const p of productos) {
    const n = Number.parseInt(p.codigo, 10);
    if (!Number.isNaN(n) && n > maxNum) maxNum = n;
  }
  return maxNum + 1;
}

export async function productosRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/variedades', async () => {
    const items = await prisma.variedadPapa.findMany({
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      include: { _count: { select: { productos: true } } },
    });
    return { items };
  });

  app.post('/variedades', async (request, reply) => {
    const body = createVariedadSchema.parse(request.body);
    const created = await prisma.$transaction(async (tx) => {
      const variedad = await tx.variedadPapa.create({
        data: { nombre: body.nombre.trim(), orden: body.orden },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'VariedadPapa',
        entidadId: variedad.id,
        accion: 'CREAR',
        valorNuevo: variedad,
        ipOrigen: request.ip,
      });
      return variedad;
    });
    return reply.status(201).send({ item: created });
  });

  app.post('/variedades/:id/generar-referencias', async (request, reply) => {
    const { id } = request.params as { id: string };
    const variedadId = Number(id);

    const creadas = await prisma.$transaction(async (tx) => {
      const variedad = await tx.variedadPapa.findUniqueOrThrow({ where: { id: variedadId } });
      let nextCode = await siguienteCodigoProducto();
      const result = [];

      for (const calibre of CALIBRES_ESTANDAR) {
        for (const peso of PESOS_ESTANDAR) {
          const nombre = `${variedad.nombre} ${calibre} ${peso}Kg`;
          const exists = await tx.producto.findUnique({ where: { nombre } });
          if (exists) continue;

          const codigo = String(nextCode++).padStart(4, '0');
          const prod = await tx.producto.create({
            data: {
              codigo,
              variedadId,
              calibre,
              nombre,
              pesoBultoKg: peso,
              absorbePorDefecto: calibre === 'Tronco' && peso === 50,
            },
          });
          result.push(prod);
        }
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'VariedadPapa',
        entidadId: variedadId,
        accion: 'GENERAR_REFERENCIAS_COMPLETAS',
        valorNuevo: { cantidadCreada: result.length },
        ipOrigen: request.ip,
      });

      return result;
    });

    return reply.status(201).send({ creadas, totalCreadas: creadas.length });
  });

  app.get('/', async (request) => {
    const q = request.query as { variedadId?: string; activo?: string; search?: string };
    const where: Record<string, unknown> = {};
    if (q.variedadId) where.variedadId = Number(q.variedadId);
    if (q.activo !== undefined) where.activo = q.activo === 'true';
    if (q.search) {
      where.OR = [
        { nombre: { contains: q.search, mode: 'insensitive' } },
        { codigo: { contains: q.search, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.producto.findMany({
      where,
      include: { variedad: true },
      orderBy: { codigo: 'asc' },
    });
    return { items };
  });

  app.post('/', async (request, reply) => {
    const body = createProductoSchema.parse(request.body);
    const nextCode = await siguienteCodigoProducto();
    const codigo = body.codigo?.trim() || String(nextCode).padStart(4, '0');

    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.producto.create({
        data: { ...body, codigo, nombre: body.nombre.trim() },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Producto',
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
    const productoId = Number(id);
    const body = createProductoSchema.partial().parse(request.body);

    const updated = await prisma.$transaction(async (tx) => {
      const prev = await tx.producto.findUniqueOrThrow({ where: { id: productoId } });
      const item = await tx.producto.update({
        where: { id: productoId },
        data: {
          ...body,
          ...(body.nombre ? { nombre: body.nombre.trim() } : {}),
        },
      });
      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Producto',
        entidadId: productoId,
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
