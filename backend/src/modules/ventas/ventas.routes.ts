import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundBultos, roundMoney, roundUnitPrice } from '../../utils/decimal.js';
import { addDays, parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';
import {
  aplicarMovimientoInventario,
  bloquearProductosOrdenados,
  validarStockEnBloque,
} from '../../services/kardex.service.js';
import { registrarMovimientoCaja, revertirMovimientosCajaDeDocumento } from '../../services/caja.service.js';
import { transcribirFotoCuaderno } from './ia-cuaderno.service.js';

const lineaVentaSchema = z.object({
  productoId: z.coerce.number().int().positive(),
  cantidadBultos: z.coerce.number().positive(),
  modoPrecio: z.enum(['UNITARIO', 'TOTAL']).default('UNITARIO'),
  valor: z.coerce.number().min(0),
  descuento: z.coerce.number().min(0).default(0),
});

const createVentaSchema = z.object({
  fechaOperativa: z.string().optional(),
  terceroClienteId: z.coerce.number().int().positive(),
  origenCaptura: z.enum(['PLANILLA_CUADERNO', 'IA_CUADERNO', 'INDIVIDUAL']).default('INDIVIDUAL'),
  vendedorReferencia: z.string().max(80).optional(),
  modalidad: z.enum(['CONTADO', 'CREDITO']),
  medioPagoInicial: z.enum(['EFECTIVO', 'TRANSFERENCIA']).optional(),
  abonoInicial: z.coerce.number().min(0).default(0),
  diasPlazo: z.coerce.number().int().min(0).optional(),
  confirmarRiesgoRestringido: z.boolean().default(false),
  motivoRiesgo: z.string().optional(),
  observaciones: z.string().max(500).optional(),
  detalles: z.array(lineaVentaSchema).min(1),
});

const loteCuadernoSchema = z.object({
  fechaOperativa: z.string().optional(),
  agruparMostrador: z.boolean().default(true),
  agruparPorCliente: z.boolean().default(true),
  origenCaptura: z.enum(['PLANILLA_CUADERNO', 'IA_CUADERNO']).default('PLANILLA_CUADERNO'),
  confirmarRiesgoRestringido: z.boolean().default(false),
  motivoRiesgo: z.string().optional(),
  renglones: z
    .array(
      z.object({
        productoId: z.coerce.number().int().positive(),
        cantidadBultos: z.coerce.number().positive(),
        terceroClienteId: z.coerce.number().int().positive().nullable().optional(),
        modoPrecio: z.enum(['UNITARIO', 'TOTAL']).default('UNITARIO'),
        valor: z.coerce.number().min(0),
        descuento: z.coerce.number().min(0).default(0),
        modalidad: z.enum(['CONTADO', 'CREDITO']).default('CONTADO'),
        medioPago: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
        abonoInicial: z.coerce.number().min(0).default(0),
        vendedorReferencia: z.string().max(80).optional(),
      })
    )
    .min(1),
});

const devolucionSchema = z.object({
  fechaOperativa: z.string().optional(),
  ventaId: z.coerce.number().int().positive(),
  medioPagoReembolso: z.enum(['EFECTIVO', 'TRANSFERENCIA']).default('EFECTIVO'),
  motivo: z.string().min(3),
  detalles: z
    .array(
      z.object({
        detalleVentaId: z.coerce.number().int().positive(),
        cantidadBultos: z.coerce.number().positive(),
      })
    )
    .min(1),
});

function calcularLineas(detalles: Array<z.infer<typeof lineaVentaSchema>>) {
  let total = D(0);
  const calc = detalles.map((d) => {
    const bultos = roundBultos(d.cantidadBultos);
    const descuento = roundMoney(d.descuento);
    let subBruto: typeof total;
    let unitRef: typeof total;
    if (d.modoPrecio === 'TOTAL') {
      subBruto = roundMoney(d.valor);
      unitRef = roundUnitPrice(subBruto.div(bultos));
    } else {
      unitRef = roundUnitPrice(d.valor);
      subBruto = roundMoney(bultos.mul(unitRef));
    }
    const subtotal = roundMoney(subBruto.minus(descuento));
    if (subtotal.lt(0)) {
      throw new AppError('El descuento de línea no puede superar el valor bruto', 400, 'INVALID_DISCOUNT');
    }
    total = roundMoney(total.plus(subtotal));
    return {
      productoId: d.productoId,
      cantidadBultos: bultos,
      modoPrecio: d.modoPrecio,
      precioUnitarioRef: unitRef,
      descuento,
      subtotal,
    };
  });
  return { total, calc };
}

export async function ventasRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async (request) => {
    const q = request.query as {
      desde?: string;
      hasta?: string;
      clienteId?: string;
      soloPendientes?: string;
      estado?: string;
    };
    const where: Record<string, unknown> = {};
    if (q.estado) where.estado = q.estado;
    if (q.desde || q.hasta) {
      where.fechaOperativa = {
        ...(q.desde ? { gte: parseFechaOperativa(q.desde) } : {}),
        ...(q.hasta ? { lte: parseFechaOperativa(q.hasta) } : {}),
      };
    }
    if (q.clienteId) where.terceroClienteId = Number(q.clienteId);
    if (q.soloPendientes === 'true') {
      where.estado = 'ACTIVO';
      where.saldoPendiente = { gt: 0 };
    }

    const items = await prisma.venta.findMany({
      where,
      include: {
        terceroCliente: { select: { id: true, codigo: true, nombre: true, nivelRiesgo: true } },
        detalles: { include: { producto: { select: { id: true, codigo: true, nombre: true } } } },
      },
      orderBy: { id: 'desc' },
      take: 250,
    });
    return { items };
  });

  app.get('/devoluciones', async () => {
    const items = await prisma.devolucionVenta.findMany({
      include: {
        venta: { include: { terceroCliente: { select: { id: true, codigo: true, nombre: true } } } },
        detalles: { include: { detalleVenta: { include: { producto: { select: { codigo: true, nombre: true } } } } } },
      },
      orderBy: { id: 'desc' },
      take: 120,
    });
    return { items };
  });

  app.post('/', async (request, reply) => {
    const body = createVentaSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);
    const { total, calc } = calcularLineas(body.detalles);

    const created = await prisma.$transaction(async (tx) => {
      const cliente = await tx.tercero.findUniqueOrThrow({ where: { id: body.terceroClienteId } });

      if (body.modalidad === 'CREDITO') {
        if (cliente.esGenericoCaja) {
          throw new AppError('El cliente 44444 (Mostrador) no admite ventas a crédito', 400, 'MOSTRADOR_NO_CREDITO');
        }
        if (cliente.nivelRiesgo === 'BLOQUEADO') {
          throw new AppError(`El cliente ${cliente.nombre} está BLOQUEADO para crédito`, 403, 'CLIENT_BLOCKED');
        }
        if (cliente.nivelRiesgo === 'RESTRINGIDO') {
          const nuevoSaldo = roundMoney(D(cliente.saldoPorCobrar).plus(total).minus(body.abonoInicial));
          const superaCupo = cliente.cupoCredito !== null && nuevoSaldo.gt(D(cliente.cupoCredito));
          const vencidas = await tx.venta.count({
            where: {
              terceroClienteId: cliente.id,
              estado: 'ACTIVO',
              saldoPendiente: { gt: 0 },
              fechaVencimiento: { lt: fechaOperativa },
            },
          });
          if ((superaCupo || vencidas > 0) && !body.confirmarRiesgoRestringido) {
            throw new AppError(
              `Cliente RESTRINGIDO (${cliente.nombre}) tiene mora (${vencidas} fact.) o supera su cupo. Confirme explícitamente con motivo.`,
              409,
              'RISK_CONFIRMATION_REQUIRED'
            );
          }
          if ((superaCupo || vencidas > 0) && (!body.motivoRiesgo || body.motivoRiesgo.trim().length < 3)) {
            throw new AppError('Debe registrar un motivo de autorización para cliente RESTRINGIDO', 400, 'MOTIVO_RIESGO_REQUERIDO');
          }
        }
      }

      const abonoInicial =
        body.modalidad === 'CONTADO'
          ? total
          : roundMoney(D(body.abonoInicial).gt(total) ? total : D(body.abonoInicial));
      const saldoPendiente = roundMoney(total.minus(abonoInicial));

      const bloqueados = await bloquearProductosOrdenados(
        tx,
        calc.map((c) => c.productoId)
      );
      const reqMap = new Map<number, ReturnType<typeof D>>();
      for (const c of calc) {
        reqMap.set(c.productoId, roundBultos((reqMap.get(c.productoId) ?? D(0)).plus(c.cantidadBultos)));
      }
      validarStockEnBloque(bloqueados, reqMap);

      const consecutivo = await generarConsecutivo(tx, 'FV');
      const diasPlazo = body.diasPlazo ?? cliente.diasPlazoDefecto;

      const venta = await tx.venta.create({
        data: {
          consecutivo,
          fechaOperativa,
          terceroClienteId: cliente.id,
          origenCaptura: body.origenCaptura,
          vendedorReferencia: body.vendedorReferencia,
          modalidad: body.modalidad,
          medioPagoInicial: abonoInicial.gt(0) ? body.medioPagoInicial ?? 'EFECTIVO' : null,
          fechaVencimiento: body.modalidad === 'CREDITO' ? addDays(fechaOperativa, diasPlazo) : null,
          total: total.toFixed(2),
          abonoInicial: abonoInicial.toFixed(2),
          saldoPendiente: saldoPendiente.toFixed(2),
          observaciones: body.observaciones,
          usuarioId: request.user.id,
          detalles: {
            create: calc.map((c) => ({
              productoId: c.productoId,
              cantidadBultos: c.cantidadBultos.toFixed(2),
              modoPrecio: c.modoPrecio,
              precioUnitarioRef: c.precioUnitarioRef.toFixed(4),
              descuento: c.descuento.toFixed(2),
              subtotal: c.subtotal.toFixed(2),
            })),
          },
        },
        include: { detalles: true },
      });

      for (const c of calc) {
        await aplicarMovimientoInventario(tx, {
          fechaOperativa,
          productoId: c.productoId,
          tipo: 'SALIDA_VENTA',
          deltaBultos: c.cantidadBultos.neg().toFixed(2),
          entidadOrigen: 'Venta',
          entidadOrigenId: venta.id,
          consecutivoRef: consecutivo,
          usuarioId: request.user.id,
        });
      }

      if (abonoInicial.gt(0)) {
        await registrarMovimientoCaja(tx, {
          fechaOperativa,
          tipo: 'INGRESO',
          medioPago: body.medioPagoInicial ?? 'EFECTIVO',
          categoria: body.modalidad === 'CONTADO' ? 'VENTA_CONTADO' : 'ABONO_INICIAL_VENTA',
          terceroId: cliente.id,
          monto: abonoInicial.toFixed(2),
          descripcion: `Venta ${consecutivo}`,
          entidadOrigen: 'Venta',
          entidadOrigenId: venta.id,
          usuarioId: request.user.id,
        });
      }

      if (saldoPendiente.gt(0)) {
        await tx.tercero.update({
          where: { id: cliente.id },
          data: {
            esCliente: true,
            saldoPorCobrar: roundMoney(D(cliente.saldoPorCobrar).plus(saldoPendiente)).toFixed(2),
          },
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Venta',
        entidadId: venta.id,
        accion: 'CREAR',
        valorNuevo: { consecutivo, total: total.toFixed(2), saldoPendiente: saldoPendiente.toFixed(2) },
        motivo: body.motivoRiesgo,
        ipOrigen: request.ip,
      });

      return venta;
    });

    return reply.status(201).send({ item: created });
  });

  app.post('/lote', async (request, reply) => {
    const body = loteCuadernoSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const resultado = await prisma.$transaction(async (tx) => {
      const mostrador = await tx.tercero.findUniqueOrThrow({ where: { codigo: '44444' } });

      // 1. Bloqueo ordenado y validación en bloque de todo el stock requerido (resaltando todos los faltantes juntos)
      const bloqueados = await bloquearProductosOrdenados(
        tx,
        body.renglones.map((r) => r.productoId)
      );
      const reqMap = new Map<number, ReturnType<typeof D>>();
      for (const r of body.renglones) {
        reqMap.set(r.productoId, roundBultos((reqMap.get(r.productoId) ?? D(0)).plus(r.cantidadBultos)));
      }
      validarStockEnBloque(bloqueados, reqMap);

      // 2. Agrupación inteligente: mostrador contado por medio de pago, clientes nominales por cliente+modalidad+medioPago
      const grupos = new Map<
        string,
        {
          clienteId: number;
          modalidad: 'CONTADO' | 'CREDITO';
          medioPago: 'EFECTIVO' | 'TRANSFERENCIA';
          abonoInicial: ReturnType<typeof D>;
          vendedorRef?: string;
          detalles: Array<z.infer<typeof lineaVentaSchema>>;
        }
      >();

      body.renglones.forEach((r, idx) => {
        const clienteId = r.terceroClienteId ?? mostrador.id;
        const esMostrador = clienteId === mostrador.id;
        const modalidad = esMostrador ? 'CONTADO' : r.modalidad;

        let key: string;
        if (esMostrador && body.agruparMostrador) {
          key = `MOSTRADOR_${r.medioPago}`;
        } else if (!esMostrador && body.agruparPorCliente) {
          key = `CLI_${clienteId}_${modalidad}_${r.medioPago}`;
        } else {
          key = `IND_${idx}_${clienteId}_${modalidad}`;
        }

        const existing = grupos.get(key);
        const det: z.infer<typeof lineaVentaSchema> = {
          productoId: r.productoId,
          cantidadBultos: r.cantidadBultos,
          modoPrecio: r.modoPrecio,
          valor: r.valor,
          descuento: r.descuento,
        };

        if (existing) {
          existing.detalles.push(det);
          existing.abonoInicial = roundMoney(existing.abonoInicial.plus(r.abonoInicial));
          if (!existing.vendedorRef && r.vendedorReferencia) existing.vendedorRef = r.vendedorReferencia;
        } else {
          grupos.set(key, {
            clienteId,
            modalidad,
            medioPago: r.medioPago,
            abonoInicial: roundMoney(r.abonoInicial),
            vendedorRef: r.vendedorReferencia,
            detalles: [det],
          });
        }
      });

      const ventasCreadas = [];
      for (const grp of grupos.values()) {
        const cliente = await tx.tercero.findUniqueOrThrow({ where: { id: grp.clienteId } });
        const { total, calc } = calcularLineas(grp.detalles);

        if (grp.modalidad === 'CREDITO') {
          if (cliente.esGenericoCaja) {
            throw new AppError('Mostrador 44444 no permite crédito', 400, 'MOSTRADOR_NO_CREDITO');
          }
          if (cliente.nivelRiesgo === 'BLOQUEADO') {
            throw new AppError(`El cliente ${cliente.nombre} está BLOQUEADO para crédito`, 403, 'CLIENT_BLOCKED');
          }
          if (cliente.nivelRiesgo === 'RESTRINGIDO') {
            const nuevoSaldo = roundMoney(D(cliente.saldoPorCobrar).plus(total).minus(grp.abonoInicial));
            const superaCupo = cliente.cupoCredito !== null && nuevoSaldo.gt(D(cliente.cupoCredito));
            if (superaCupo && !body.confirmarRiesgoRestringido) {
              throw new AppError(
                `El cliente RESTRINGIDO ${cliente.nombre} supera su cupo en la planilla. Confirme explícitamente.`,
                409,
                'RISK_CONFIRMATION_REQUIRED'
              );
            }
          }
        }

        const abonoInicial =
          grp.modalidad === 'CONTADO'
            ? total
            : roundMoney(grp.abonoInicial.gt(total) ? total : grp.abonoInicial);
        const saldoPendiente = roundMoney(total.minus(abonoInicial));
        const consecutivo = await generarConsecutivo(tx, 'FV');

        const v = await tx.venta.create({
          data: {
            consecutivo,
            fechaOperativa,
            terceroClienteId: cliente.id,
            origenCaptura: body.origenCaptura,
            vendedorReferencia: grp.vendedorRef,
            modalidad: grp.modalidad,
            medioPagoInicial: abonoInicial.gt(0) ? grp.medioPago : null,
            fechaVencimiento:
              grp.modalidad === 'CREDITO' ? addDays(fechaOperativa, cliente.diasPlazoDefecto) : null,
            total: total.toFixed(2),
            abonoInicial: abonoInicial.toFixed(2),
            saldoPendiente: saldoPendiente.toFixed(2),
            usuarioId: request.user.id,
            detalles: {
              create: calc.map((c) => ({
                productoId: c.productoId,
                cantidadBultos: c.cantidadBultos.toFixed(2),
                modoPrecio: c.modoPrecio,
                precioUnitarioRef: c.precioUnitarioRef.toFixed(4),
                descuento: c.descuento.toFixed(2),
                subtotal: c.subtotal.toFixed(2),
              })),
            },
          },
          include: { detalles: true },
        });

        for (const c of calc) {
          await aplicarMovimientoInventario(tx, {
            fechaOperativa,
            productoId: c.productoId,
            tipo: 'SALIDA_VENTA',
            deltaBultos: c.cantidadBultos.neg().toFixed(2),
            entidadOrigen: 'Venta',
            entidadOrigenId: v.id,
            consecutivoRef: consecutivo,
            usuarioId: request.user.id,
          });
        }

        if (abonoInicial.gt(0)) {
          await registrarMovimientoCaja(tx, {
            fechaOperativa,
            tipo: 'INGRESO',
            medioPago: grp.medioPago,
            categoria: grp.modalidad === 'CONTADO' ? 'VENTA_CONTADO' : 'ABONO_INICIAL_VENTA',
            terceroId: cliente.id,
            monto: abonoInicial.toFixed(2),
            descripcion: `Planilla Cuaderno ${consecutivo}`,
            entidadOrigen: 'Venta',
            entidadOrigenId: v.id,
            usuarioId: request.user.id,
          });
        }

        if (saldoPendiente.gt(0)) {
          await tx.tercero.update({
            where: { id: cliente.id },
            data: {
              esCliente: true,
              saldoPorCobrar: roundMoney(D(cliente.saldoPorCobrar).plus(saldoPendiente)).toFixed(2),
            },
          });
        }

        ventasCreadas.push(v);
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Venta',
        entidadId: ventasCreadas.map((x) => x.consecutivo).join(','),
        accion: 'CREAR_LOTE_CUADERNO',
        valorNuevo: { cantidadFacturas: ventasCreadas.length, origen: body.origenCaptura },
        motivo: body.motivoRiesgo,
        ipOrigen: request.ip,
      });

      return ventasCreadas;
    });

    return reply.status(201).send({ items: resultado, totalFacturas: resultado.length });
  });

  app.post('/transcribir-cuaderno', async (request) => {
    const file = await request.file({ limits: { fileSize: 10 * 1024 * 1024 } });
    if (!file) {
      throw new AppError('Debe adjuntar una imagen del cuaderno', 400, 'IMAGE_REQUIRED');
    }

    let buffer: Buffer | null = await file.toBuffer();
    try {
      const cfg = await prisma.configuracion.findUniqueOrThrow({ where: { id: 1 } });
      if (!cfg.iaActiva || !cfg.iaApiKeyCifrada) {
        throw new AppError(
          'El Asistente IA de cuaderno no está activado o no tiene API Key configurada en Configuración.',
          400,
          'AI_NOT_CONFIGURED'
        );
      }

      const [productos, clientes, variedadDef] = await Promise.all([
        prisma.producto.findMany({
          where: { activo: true },
          select: { id: true, codigo: true, nombre: true, calibre: true, pesoBultoKg: true },
          orderBy: { codigo: 'asc' },
        }),
        prisma.tercero.findMany({
          where: { activo: true, esCliente: true, esGenericoCaja: false },
          select: { id: true, codigo: true, nombre: true },
          orderBy: { nombre: 'asc' },
        }),
        cfg.variedadDefectoCuadernoId
          ? prisma.variedadPapa.findUnique({ where: { id: cfg.variedadDefectoCuadernoId } })
          : Promise.resolve(null),
      ]);

      const lineas = await transcribirFotoCuaderno(buffer, file.mimetype || 'image/jpeg', {
        proveedor: cfg.iaProveedor,
        modelo: cfg.iaModelo,
        apiKeyCifrada: cfg.iaApiKeyCifrada,
        diccionarioAlias: (cfg.diccionarioAliasCuaderno as Record<string, string>) ?? {},
        variedadDefectoNombre: variedadDef?.nombre ?? null,
        pesoDefectoKg: Number(cfg.pesoDefectoCuadernoKg),
        productos: productos.map((p) => ({ ...p, pesoBultoKg: p.pesoBultoKg.toString() })),
        clientes,
      });

      return { lineas };
    } finally {
      buffer = null;
    }
  });

  app.post('/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const ventaId = Number(id);
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulada = await prisma.$transaction(async (tx) => {
      const venta = await tx.venta.findUniqueOrThrow({
        where: { id: ventaId },
        include: {
          detalles: true,
          aplicacionesAbono: { include: { abonoCliente: true } },
          devoluciones: true,
        },
      });
      if (venta.estado === 'ANULADO') {
        throw new AppError('La venta ya está anulada', 400, 'ALREADY_ANNULLED');
      }

      const tieneAbonosActivos = venta.aplicacionesAbono.some((a) => a.abonoCliente.estado === 'ACTIVO');
      const tieneDevsActivas = venta.devoluciones.some((d) => d.estado === 'ACTIVO');
      const saldoOriginalEsperado = roundMoney(D(venta.total).minus(venta.abonoInicial));
      const tieneCruceActivo = venta.modalidad === 'CREDITO' && !D(venta.saldoPendiente).eq(saldoOriginalEsperado);

      if (tieneAbonosActivos || tieneDevsActivas || tieneCruceActivo) {
        throw new AppError(
          'No se puede anular una venta con abonos, devoluciones o cruces activos. Anule primero los documentos dependientes.',
          409,
          'HAS_ACTIVE_DEPENDENCIES'
        );
      }

      const rev = await revertirMovimientosCajaDeDocumento(tx, {
        entidadOrigen: 'Venta',
        entidadOrigenId: venta.id,
        fechaDocumento: venta.fechaOperativa,
        modoCajaCerrada: body.modoCajaCerrada,
        fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
        motivo: body.motivo,
        usuarioId: request.user.id,
        ipOrigen: request.ip,
      });

      await bloquearProductosOrdenados(
        tx,
        venta.detalles.map((d) => d.productoId)
      );

      for (const d of venta.detalles) {
        await aplicarMovimientoInventario(tx, {
          fechaOperativa: rev.fechaEfectivaKardex,
          productoId: d.productoId,
          tipo: 'ANULACION',
          deltaBultos: D(d.cantidadBultos).toFixed(2),
          entidadOrigen: 'Venta',
          entidadOrigenId: venta.id,
          consecutivoRef: venta.consecutivo,
          usuarioId: request.user.id,
        });
      }

      if (D(venta.saldoPendiente).gt(0)) {
        const ter = await tx.tercero.findUniqueOrThrow({ where: { id: venta.terceroClienteId } });
        await tx.tercero.update({
          where: { id: venta.terceroClienteId },
          data: { saldoPorCobrar: roundMoney(D(ter.saldoPorCobrar).minus(venta.saldoPendiente)).toFixed(2) },
        });
      }

      const res = await tx.venta.update({
        where: { id: venta.id },
        data: { estado: 'ANULADO', motivoAnulacion: body.motivo, saldoPendiente: '0.00' },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'Venta',
        entidadId: venta.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return res;
    });

    return { item: anulada };
  });

  app.post('/devoluciones', async (request, reply) => {
    const body = devolucionSchema.parse(request.body);
    const fechaOperativa = parseFechaOperativa(body.fechaOperativa);

    const created = await prisma.$transaction(async (tx) => {
      const venta = await tx.venta.findUniqueOrThrow({
        where: { id: body.ventaId },
        include: { detalles: true },
      });
      if (venta.estado === 'ANULADO') {
        throw new AppError('No se puede devolver una venta anulada', 400, 'VENTA_ANULADA');
      }

      const detalleMap = new Map(venta.detalles.map((d) => [d.id, d]));
      let totalDevuelto = D(0);

      await bloquearProductosOrdenados(
        tx,
        venta.detalles.map((d) => d.productoId)
      );

      const lineasDev: Array<{
        detalleVentaId: number;
        productoId: number;
        cantidadBultos: typeof totalDevuelto;
        subtotalDevuelto: typeof totalDevuelto;
      }> = [];

      for (const reqDet of body.detalles) {
        const dv = detalleMap.get(reqDet.detalleVentaId);
        if (!dv) {
          throw new AppError(`Línea de venta ${reqDet.detalleVentaId} no pertenece a la factura`, 400);
        }
        const cant = roundBultos(reqDet.cantidadBultos);
        const disponibleDevolver = roundBultos(D(dv.cantidadBultos).minus(dv.cantidadDevuelta));
        if (cant.gt(disponibleDevolver)) {
          throw new AppError(
            `La cantidad a devolver (${cant.toFixed(2)}) supera la cantidad disponible (${disponibleDevolver.toFixed(2)}).`,
            400,
            'RETURN_EXCEEDS_SOLD'
          );
        }

        const sub =
          cant.eq(disponibleDevolver) && D(dv.cantidadDevuelta).eq(0)
            ? D(dv.subtotal)
            : roundMoney(D(dv.subtotal).mul(cant).div(dv.cantidadBultos));

        totalDevuelto = roundMoney(totalDevuelto.plus(sub));
        lineasDev.push({
          detalleVentaId: dv.id,
          productoId: dv.productoId,
          cantidadBultos: cant,
          subtotalDevuelto: sub,
        });
      }

      const saldoPend = D(venta.saldoPendiente);
      const montoCartera = saldoPend.gte(totalDevuelto) ? totalDevuelto : saldoPend;
      const montoReembolso = roundMoney(totalDevuelto.minus(montoCartera));

      const consecutivo = await generarConsecutivo(tx, 'DV');
      const dev = await tx.devolucionVenta.create({
        data: {
          consecutivo,
          fechaOperativa,
          ventaId: venta.id,
          totalDevuelto: totalDevuelto.toFixed(2),
          montoCartera: montoCartera.toFixed(2),
          montoReembolsadoCaja: montoReembolso.toFixed(2),
          medioPagoReembolso: montoReembolso.gt(0) ? body.medioPagoReembolso : null,
          motivo: body.motivo,
          usuarioId: request.user.id,
          detalles: {
            create: lineasDev.map((l) => ({
              detalleVentaId: l.detalleVentaId,
              cantidadBultos: l.cantidadBultos.toFixed(2),
              subtotalDevuelto: l.subtotalDevuelto.toFixed(2),
            })),
          },
        },
        include: { detalles: true },
      });

      for (const l of lineasDev) {
        const dvOrig = detalleMap.get(l.detalleVentaId)!;
        await tx.detalleVenta.update({
          where: { id: l.detalleVentaId },
          data: {
            cantidadDevuelta: roundBultos(D(dvOrig.cantidadDevuelta).plus(l.cantidadBultos)).toFixed(2),
          },
        });
        await aplicarMovimientoInventario(tx, {
          fechaOperativa,
          productoId: l.productoId,
          tipo: 'ENTRADA_DEVOLUCION',
          deltaBultos: l.cantidadBultos.toFixed(2),
          entidadOrigen: 'DevolucionVenta',
          entidadOrigenId: dev.id,
          consecutivoRef: consecutivo,
          usuarioId: request.user.id,
        });
      }

      if (montoCartera.gt(0)) {
        await tx.venta.update({
          where: { id: venta.id },
          data: { saldoPendiente: roundMoney(saldoPend.minus(montoCartera)).toFixed(2) },
        });
        const ter = await tx.tercero.findUniqueOrThrow({ where: { id: venta.terceroClienteId } });
        await tx.tercero.update({
          where: { id: venta.terceroClienteId },
          data: { saldoPorCobrar: roundMoney(D(ter.saldoPorCobrar).minus(montoCartera)).toFixed(2) },
        });
      }

      if (montoReembolso.gt(0)) {
        await registrarMovimientoCaja(tx, {
          fechaOperativa,
          tipo: 'EGRESO',
          medioPago: body.medioPagoReembolso,
          categoria: 'REEMBOLSO_DEVOLUCION',
          terceroId: venta.terceroClienteId,
          monto: montoReembolso.toFixed(2),
          descripcion: `Devolución ${consecutivo} sobre ${venta.consecutivo}`,
          entidadOrigen: 'DevolucionVenta',
          entidadOrigenId: dev.id,
          usuarioId: request.user.id,
        });
      }

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'DevolucionVenta',
        entidadId: dev.id,
        accion: 'CREAR',
        valorNuevo: { consecutivo, totalDevuelto: totalDevuelto.toFixed(2) },
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return dev;
    });

    return reply.status(201).send({ item: created });
  });

  app.post('/devoluciones/:id/anular', async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        motivo: z.string().min(3),
        modoCajaCerrada: z.enum(['BLOQUEAR', 'REABRIR_FECHA', 'REVERSION_ACTUAL']).default('BLOQUEAR'),
        fechaReversion: z.string().optional(),
      })
      .parse(request.body);

    const anulada = await prisma.$transaction(async (tx) => {
      const dev = await tx.devolucionVenta.findUniqueOrThrow({
        where: { id: Number(id) },
        include: { venta: true, detalles: { include: { detalleVenta: true } } },
      });
      if (dev.estado === 'ANULADO') {
        throw new AppError('La devolución ya está anulada', 400, 'ALREADY_ANNULLED');
      }

      const rev = await revertirMovimientosCajaDeDocumento(tx, {
        entidadOrigen: 'DevolucionVenta',
        entidadOrigenId: dev.id,
        fechaDocumento: dev.fechaOperativa,
        modoCajaCerrada: body.modoCajaCerrada,
        fechaReversion: body.fechaReversion ? parseFechaOperativa(body.fechaReversion) : undefined,
        motivo: body.motivo,
        usuarioId: request.user.id,
        ipOrigen: request.ip,
      });

      await bloquearProductosOrdenados(
        tx,
        dev.detalles.map((d) => d.detalleVenta.productoId)
      );

      for (const d of dev.detalles) {
        await aplicarMovimientoInventario(tx, {
          fechaOperativa: rev.fechaEfectivaKardex,
          productoId: d.detalleVenta.productoId,
          tipo: 'ANULACION',
          deltaBultos: D(d.cantidadBultos).neg().toFixed(2),
          entidadOrigen: 'DevolucionVenta',
          entidadOrigenId: dev.id,
          consecutivoRef: dev.consecutivo,
          usuarioId: request.user.id,
        });
        await tx.detalleVenta.update({
          where: { id: d.detalleVentaId },
          data: {
            cantidadDevuelta: roundBultos(D(d.detalleVenta.cantidadDevuelta).minus(d.cantidadBultos)).toFixed(2),
          },
        });
      }

      if (D(dev.montoCartera).gt(0)) {
        await tx.venta.update({
          where: { id: dev.ventaId },
          data: { saldoPendiente: roundMoney(D(dev.venta.saldoPendiente).plus(dev.montoCartera)).toFixed(2) },
        });
        const ter = await tx.tercero.findUniqueOrThrow({ where: { id: dev.venta.terceroClienteId } });
        await tx.tercero.update({
          where: { id: dev.venta.terceroClienteId },
          data: { saldoPorCobrar: roundMoney(D(ter.saldoPorCobrar).plus(dev.montoCartera)).toFixed(2) },
        });
      }

      const res = await tx.devolucionVenta.update({
        where: { id: dev.id },
        data: { estado: 'ANULADO', motivoAnulacion: body.motivo },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'DevolucionVenta',
        entidadId: dev.id,
        accion: 'ANULAR',
        motivo: body.motivo,
        ipOrigen: request.ip,
      });

      return res;
    });

    return { item: anulada };
  });
}
