import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundBultos, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

async function calcularPatrimonioEnFecha(fecha: Date) {
  // 1. CxC históricas hasta fecha (<= fecha)
  const ventas = await prisma.venta.findMany({
    where: { estado: 'ACTIVO', fechaOperativa: { lte: fecha } },
    select: {
      id: true,
      terceroClienteId: true,
      total: true,
      abonoInicial: true,
      terceroCliente: { select: { codigo: true, nombre: true } },
    },
  });
  const abonos = await prisma.aplicacionAbonoCliente.findMany({
    where: { abonoCliente: { estado: 'ACTIVO', fechaOperativa: { lte: fecha } } },
    select: {
      ventaId: true,
      montoAplicado: true,
      descuentoAplicado: true,
      abonoCliente: { select: { terceroClienteId: true } },
    },
  });
  const devs = await prisma.devolucionVenta.findMany({
    where: { estado: 'ACTIVO', fechaOperativa: { lte: fecha } },
    select: {
      montoCartera: true,
      venta: { select: { terceroClienteId: true } },
    },
  });
  const cruces = await prisma.cruceCuentasTercero.findMany({
    where: { estado: 'ACTIVO', fechaOperativa: { lte: fecha } },
    select: { terceroId: true, montoCruzado: true },
  });

  const cxcPorTercero = new Map<number, { nombre: string; codigo: string; saldo: ReturnType<typeof D> }>();
  let cxc = D(0);
  for (const v of ventas) {
    const net = roundMoney(D(v.total).minus(v.abonoInicial));
    cxc = cxc.plus(net);
    const cur = cxcPorTercero.get(v.terceroClienteId) ?? {
      nombre: v.terceroCliente.nombre,
      codigo: v.terceroCliente.codigo,
      saldo: D(0),
    };
    cur.saldo = cur.saldo.plus(net);
    cxcPorTercero.set(v.terceroClienteId, cur);
  }
  for (const a of abonos) {
    const red = roundMoney(D(a.montoAplicado).plus(a.descuentoAplicado));
    cxc = cxc.minus(red);
    const cur = cxcPorTercero.get(a.abonoCliente.terceroClienteId);
    if (cur) cur.saldo = cur.saldo.minus(red);
  }
  for (const d of devs) {
    const red = D(d.montoCartera);
    cxc = cxc.minus(red);
    const cur = cxcPorTercero.get(d.venta.terceroClienteId);
    if (cur) cur.saldo = cur.saldo.minus(red);
  }
  for (const c of cruces) {
    const red = D(c.montoCruzado);
    cxc = cxc.minus(red);
    const cur = cxcPorTercero.get(c.terceroId);
    if (cur) cur.saldo = cur.saldo.minus(red);
  }
  cxc = roundMoney(cxc);

  // 2. CxP históricas hasta fecha (<= fecha)
  const obs = await prisma.obligacionCompra.findMany({
    where: { estado: 'ACTIVO', modalidad: 'CREDITO', fechaOperativa: { lte: fecha } },
    select: {
      terceroId: true,
      total: true,
      tercero: { select: { codigo: true, nombre: true } },
    },
  });
  const pagos = await prisma.aplicacionPagoTercero.findMany({
    where: { pagoTercero: { estado: 'ACTIVO', fechaOperativa: { lte: fecha } } },
    select: {
      montoAplicado: true,
      descuentoAplicado: true,
      pagoTercero: { select: { terceroId: true } },
    },
  });

  const cxpPorTercero = new Map<number, { nombre: string; codigo: string; saldo: ReturnType<typeof D> }>();
  let cxp = D(0);
  for (const o of obs) {
    const val = D(o.total);
    cxp = cxp.plus(val);
    const cur = cxpPorTercero.get(o.terceroId) ?? {
      nombre: o.tercero.nombre,
      codigo: o.tercero.codigo,
      saldo: D(0),
    };
    cur.saldo = cur.saldo.plus(val);
    cxpPorTercero.set(o.terceroId, cur);
  }
  for (const p of pagos) {
    const red = roundMoney(D(p.montoAplicado).plus(p.descuentoAplicado));
    cxp = cxp.minus(red);
    const cur = cxpPorTercero.get(p.pagoTercero.terceroId);
    if (cur) cur.saldo = cur.saldo.minus(red);
  }
  for (const c of cruces) {
    const red = D(c.montoCruzado);
    cxp = cxp.minus(red);
    const cur = cxpPorTercero.get(c.terceroId);
    if (cur) cur.saldo = cur.saldo.minus(red);
  }
  cxp = roundMoney(cxp);

  // 3. Préstamos históricos hasta fecha (<= fecha)
  const movPrestamos = await prisma.movimientoPrestamo.findMany({
    where: { estado: 'ACTIVO', fechaOperativa: { lte: fecha }, prestamo: { estado: 'ACTIVO' } },
    include: { prestamo: { select: { tipo: true } } },
  });
  let prestamosCobrar = D(0);
  let prestamosPagar = D(0);
  for (const mp of movPrestamos) {
    const cap = D(mp.abonoCapital);
    if (mp.prestamo.tipo === 'POR_COBRAR') {
      prestamosCobrar = mp.tipo === 'DESEMBOLSO' ? prestamosCobrar.plus(cap) : prestamosCobrar.minus(cap);
    } else {
      prestamosPagar = mp.tipo === 'DESEMBOLSO' ? prestamosPagar.plus(cap) : prestamosPagar.minus(cap);
    }
  }
  prestamosCobrar = roundMoney(prestamosCobrar);
  prestamosPagar = roundMoney(prestamosPagar);

  // 4. Foto de Inventario en fecha
  const foto = await prisma.fotoInventario.findUnique({ where: { fechaOperativa: fecha } });
  const inventarioValor = foto ? roundMoney(foto.valorTotalInventario) : D(0);
  const inventarioBultos = foto ? roundBultos(foto.totalBultos) : D(0);

  // 5. Saldo Total Caja (Efectivo + Transferencias) en fecha
  const jornada = await prisma.jornadaCaja.findFirst({
    where: { fechaOperativa: { lte: fecha } },
    orderBy: { fechaOperativa: 'desc' },
  });
  const saldoCaja = jornada ? roundMoney(jornada.saldoTotalCaja) : D(0);

  const activos = roundMoney(cxc.plus(prestamosCobrar).plus(inventarioValor).plus(saldoCaja));
  const pasivos = roundMoney(cxp.plus(prestamosPagar));
  const patrimonioNeto = roundMoney(activos.minus(pasivos));

  return {
    fotoExiste: Boolean(foto),
    cxc: cxc.toFixed(2),
    prestamosCobrar: prestamosCobrar.toFixed(2),
    inventarioValor: inventarioValor.toFixed(2),
    inventarioBultos: inventarioBultos.toFixed(2),
    saldoCaja: saldoCaja.toFixed(2),
    activos: activos.toFixed(2),
    cxp: cxp.toFixed(2),
    prestamosPagar: prestamosPagar.toFixed(2),
    pasivos: pasivos.toFixed(2),
    patrimonioNeto: patrimonioNeto.toFixed(2),
    detalleCxc: Array.from(cxcPorTercero.entries())
      .map(([terceroId, info]) => ({ terceroId, codigo: info.codigo, nombre: info.nombre, saldo: roundMoney(info.saldo).toFixed(2) }))
      .filter((x) => Number(x.saldo) > 0)
      .sort((a, b) => Number(b.saldo) - Number(a.saldo)),
    detalleCxp: Array.from(cxpPorTercero.entries())
      .map(([terceroId, info]) => ({ terceroId, codigo: info.codigo, nombre: info.nombre, saldo: roundMoney(info.saldo).toFixed(2) }))
      .filter((x) => Number(x.saldo) > 0)
      .sort((a, b) => Number(b.saldo) - Number(a.saldo)),
  };
}

export async function balanceRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/', async (request) => {
    const q = request.query as { fechaInicial?: string; fechaFinal?: string };
    const fotos = await prisma.fotoInventario.findMany({ orderBy: { fechaOperativa: 'asc' } });
    if (fotos.length === 0) {
      throw new AppError(
        'No existen fotos de valoración de inventario aún. Tome una foto o inicialice el negocio.',
        400,
        'NO_INVENTORY_SNAPSHOTS'
      );
    }

    const t0 = q.fechaInicial ? parseFechaOperativa(q.fechaInicial) : fotos[0].fechaOperativa;
    const t1 = q.fechaFinal ? parseFechaOperativa(q.fechaFinal) : fotos[fotos.length - 1].fechaOperativa;

    if (t1 < t0) {
      throw new AppError('La fecha final no puede ser menor que la fecha inicial', 400, 'INVALID_DATE_RANGE');
    }

    const [pat0, pat1] = await Promise.all([calcularPatrimonioEnFecha(t0), calcularPatrimonioEnFecha(t1)]);
    const rango = { gt: t0, lte: t1 };

    const [
      ventasPeriodo,
      devsPeriodo,
      obsPeriodo,
      abonosPeriodo,
      pagosPeriodo,
      movCajaPeriodo,
      movPrestPeriodo,
      prestamosSinCajaPeriodo,
      viajesPeriodo,
      comprasDirPeriodo,
      reclasifPeriodo,
      cortesPeriodo,
    ] = await Promise.all([
      prisma.venta.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
        include: { detalles: true },
      }),
      prisma.devolucionVenta.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
        include: { detalles: true },
      }),
      prisma.obligacionCompra.findMany({
        where: {
          estado: 'ACTIVO',
          fechaOperativa: rango,
          origen: { notIn: ['CORTE_GANANCIA', 'SALDO_INICIAL'] },
        },
      }),
      prisma.abonoCliente.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
      }),
      prisma.pagoTercero.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
      }),
      prisma.movimientoCaja.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
      }),
      prisma.movimientoPrestamo.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango, tipo: 'ABONO', prestamo: { estado: 'ACTIVO' } },
        include: { prestamo: { select: { tipo: true } } },
      }),
      prisma.prestamo.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango, desembolsoEnCaja: false },
      }),
      prisma.liquidacionViaje.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
      }),
      prisma.detalleCompraDirecta.findMany({
        where: { obligacionCompra: { estado: 'ACTIVO', fechaOperativa: rango } },
      }),
      prisma.reclasificacionInventario.findMany({
        where: { estado: 'ACTIVO', fechaOperativa: rango },
      }),
      prisma.corteGanancia.findMany({
        where: { estado: 'ACTIVO', fechaFinal: rango },
      }),
    ]);

    let ventasBrutas = D(0);
    let bultosVendidos = D(0);
    for (const v of ventasPeriodo) {
      ventasBrutas = ventasBrutas.plus(v.total);
      for (const d of v.detalles) bultosVendidos = bultosVendidos.plus(d.cantidadBultos);
    }

    let devoluciones = D(0);
    let bultosDevueltos = D(0);
    for (const dv of devsPeriodo) {
      devoluciones = devoluciones.plus(dv.totalDevuelto);
      for (const d of dv.detalles) bultosDevueltos = bultosDevueltos.plus(d.cantidadBultos);
    }

    const ventasNetas = roundMoney(ventasBrutas.minus(devoluciones));
    const bultosVendidosNetos = roundBultos(bultosVendidos.minus(bultosDevueltos));

    let comprasNetas = D(0);
    for (const ob of obsPeriodo) {
      comprasNetas = comprasNetas.plus(ob.total);
    }
    comprasNetas = roundMoney(comprasNetas);

    let bultosComprados = D(0);
    for (const vj of viajesPeriodo) bultosComprados = bultosComprados.plus(vj.totalBultosLimpios);
    for (const cd of comprasDirPeriodo) bultosComprados = bultosComprados.plus(cd.cantidadBultos);
    bultosComprados = roundBultos(bultosComprados);

    let bultosReclasifNeto = D(0);
    let mermasRegistradasBultos = D(0);
    for (const r of reclasifPeriodo) {
      const delta = D(r.deltaNetoBultos);
      bultosReclasifNeto = bultosReclasifNeto.plus(delta);
      if (delta.lt(0)) mermasRegistradasBultos = mermasRegistradasBultos.plus(delta.abs());
    }
    bultosReclasifNeto = roundBultos(bultosReclasifNeto);
    mermasRegistradasBultos = roundBultos(mermasRegistradasBultos);

    // Gastos netos del período con desglose auditable
    let gastosOperativos = D(0);
    let otrosIngresos = D(0);
    let ajustesCajaNetos = D(0);
    for (const mc of movCajaPeriodo) {
      if (mc.categoria === 'GASTO_OPERATIVO') gastosOperativos = gastosOperativos.plus(mc.monto);
      if (mc.categoria === 'OTRO_INGRESO') otrosIngresos = otrosIngresos.plus(mc.monto);
      if (mc.categoria === 'AJUSTE_FALTANTE') ajustesCajaNetos = ajustesCajaNetos.plus(mc.monto);
      if (mc.categoria === 'AJUSTE_SOBRANTE') ajustesCajaNetos = ajustesCajaNetos.minus(mc.monto);
    }

    let descuentosCedidos = D(0);
    for (const ab of abonosPeriodo) descuentosCedidos = descuentosCedidos.plus(ab.descuentoProntoPago);
    let descuentosObtenidos = D(0);
    for (const pg of pagosPeriodo) descuentosObtenidos = descuentosObtenidos.plus(pg.descuentoProntoPago);

    let interesesPagados = D(0);
    let interesesCobrados = D(0);
    for (const mp of movPrestPeriodo) {
      if (mp.prestamo.tipo === 'POR_PAGAR') interesesPagados = interesesPagados.plus(mp.montoIntereses);
      else interesesCobrados = interesesCobrados.plus(mp.montoIntereses);
    }

    const gastosNetos = roundMoney(
      gastosOperativos
        .plus(descuentosCedidos)
        .plus(interesesPagados)
        .plus(ajustesCajaNetos)
        .minus(otrosIngresos)
        .minus(descuentosObtenidos)
        .minus(interesesCobrados)
    );

    const invIni = D(pat0.inventarioValor);
    const invFin = D(pat1.inventarioValor);
    const costoMercanciaVendida = roundMoney(invIni.plus(comprasNetas).minus(invFin));
    const utilidadBruta = roundMoney(ventasNetas.plus(invFin).minus(comprasNetas).minus(invIni));
    const utilidadNeta = roundMoney(utilidadBruta.minus(gastosNetos));

    // Candado 1: Cuadre físico de bultos
    const difBultos = roundBultos(
      bultosVendidosNetos
        .plus(pat1.inventarioBultos)
        .minus(pat0.inventarioBultos)
        .minus(bultosComprados)
        .minus(bultosReclasifNeto)
    );

    // Candado 2: Prueba Patrimonial (PYG)
    let cortesTrasladados = D(0);
    for (const cg of cortesPeriodo) cortesTrasladados = cortesTrasladados.plus(cg.montoTrasladadoCxp);

    let desembolsosExternosNetos = D(0);
    for (const ps of prestamosSinCajaPeriodo) {
      // Préstamo sin desembolso en caja registrado dentro del período
      desembolsosExternosNetos =
        ps.tipo === 'POR_PAGAR'
          ? desembolsosExternosNetos.plus(ps.montoPrincipal)
          : desembolsosExternosNetos.minus(ps.montoPrincipal);
    }

    const variacionPatrimonial = roundMoney(
      D(pat1.patrimonioNeto)
        .minus(pat0.patrimonioNeto)
        .plus(cortesTrasladados)
        .plus(desembolsosExternosNetos)
    );
    const diferenciaContable = roundMoney(variacionPatrimonial.minus(utilidadNeta));

    // Diagnóstico accionable en caso de descuadre
    const diagnostico: string[] = [];
    if (!pat0.fotoExiste) diagnostico.push(`No existe FotoInventario guardada para fecha inicial ${t0.toISOString().slice(0, 10)}.`);
    if (!pat1.fotoExiste) diagnostico.push(`No existe FotoInventario guardada para fecha final ${t1.toISOString().slice(0, 10)}.`);
    if (!difBultos.eq(0)) {
      diagnostico.push(
        `Diferencia física de ${difBultos.toFixed(2)} bultos. Tome/actualice la FotoInventario de ${t1.toISOString().slice(0, 10)} si realizó movimientos posteriores a la foto.`
      );
    }
    if (!diferenciaContable.eq(0)) {
      diagnostico.push(
        `Diferencia patrimonial de $${diferenciaContable.toFixed(2)}. Verifique si hubo movimientos de caja en jornadas reabiertas o fotos desactualizadas.`
      );
    }

    return {
      rango: {
        fechaInicial: t0.toISOString().slice(0, 10),
        fechaFinal: t1.toISOString().slice(0, 10),
      },
      balance: {
        inventarioInicialValor: invIni.toFixed(2),
        inventarioFinalValor: invFin.toFixed(2),
        ventasBrutas: roundMoney(ventasBrutas).toFixed(2),
        devolucionesValor: roundMoney(devoluciones).toFixed(2),
        ventasNetas: ventasNetas.toFixed(2),
        comprasNetas: comprasNetas.toFixed(2),
        costoMercanciaVendida: costoMercanciaVendida.toFixed(2),
        utilidadBruta: utilidadBruta.toFixed(2),
        gastosNetos: gastosNetos.toFixed(2),
        gastosDesglose: {
          gastosOperativos: roundMoney(gastosOperativos).toFixed(2),
          descuentosCedidos: roundMoney(descuentosCedidos).toFixed(2),
          interesesPagados: roundMoney(interesesPagados).toFixed(2),
          ajustesCajaNetos: roundMoney(ajustesCajaNetos).toFixed(2),
          otrosIngresos: roundMoney(otrosIngresos).toFixed(2),
          descuentosObtenidos: roundMoney(descuentosObtenidos).toFixed(2),
          interesesCobrados: roundMoney(interesesCobrados).toFixed(2),
        },
        utilidadNeta: utilidadNeta.toFixed(2),
        cuadreBultos: {
          bultosInicial: pat0.inventarioBultos,
          bultosComprados: bultosComprados.toFixed(2),
          bultosReclasifNeto: bultosReclasifNeto.toFixed(2),
          mermasRegistradasBultos: mermasRegistradasBultos.toFixed(2),
          bultosVendidosNetos: bultosVendidosNetos.toFixed(2),
          bultosFinal: pat1.inventarioBultos,
          diferenciaBultos: difBultos.toFixed(2),
          estado: difBultos.eq(0) ? 'CUADRADO' : 'REVISAR INVENTARIO',
        },
      },
      pyg: {
        inicial: pat0,
        final: pat1,
        cortesTrasladados: roundMoney(cortesTrasladados).toFixed(2),
        desembolsosExternosNetos: roundMoney(desembolsosExternosNetos).toFixed(2),
        variacionPatrimonial: variacionPatrimonial.toFixed(2),
        diferenciaContable: diferenciaContable.toFixed(2),
        estado: diferenciaContable.eq(0) ? 'CUADRADO' : 'DESCUADRADO',
      },
      diagnostico,
    };
  });

  app.get('/cortes-ganancias', async () => {
    const items = await prisma.corteGanancia.findMany({
      include: {
        terceroSocio: { select: { id: true, codigo: true, nombre: true } },
        obligacionCompra: { select: { id: true, consecutivo: true, saldoPendiente: true, estado: true } },
      },
      orderBy: { id: 'desc' },
    });
    return { items };
  });

  app.post('/cortes-ganancias', async (request, reply) => {
    const body = z
      .object({
        fechaInicial: z.string(),
        fechaFinal: z.string(),
        terceroSocioId: z.coerce.number().int().positive(),
        montoTrasladar: z.coerce.number().positive(),
        utilidadBrutaCalc: z.coerce.number(),
        gastosCalculados: z.coerce.number(),
        utilidadNetaCalc: z.coerce.number(),
        observaciones: z.string().optional(),
      })
      .parse(request.body);

    const t0 = parseFechaOperativa(body.fechaInicial);
    const t1 = parseFechaOperativa(body.fechaFinal);
    const monto = roundMoney(body.montoTrasladar);

    const created = await prisma.$transaction(async (tx) => {
      const consecutivoCp = await generarConsecutivo(tx, 'CP');
      const consecutivoCg = await generarConsecutivo(tx, 'CG');

      const ob = await tx.obligacionCompra.create({
        data: {
          consecutivo: consecutivoCp,
          fechaOperativa: t1,
          terceroId: body.terceroSocioId,
          origen: 'CORTE_GANANCIA',
          modalidad: 'CREDITO',
          total: monto.toFixed(2),
          saldoPendiente: monto.toFixed(2),
          observaciones: `Corte de ganancias ${consecutivoCg} (${body.fechaInicial} a ${body.fechaFinal})`,
          usuarioId: request.user.id,
        },
      });

      const ter = await tx.tercero.findUniqueOrThrow({ where: { id: body.terceroSocioId } });
      await tx.tercero.update({
        where: { id: body.terceroSocioId },
        data: { saldoPorPagar: roundMoney(D(ter.saldoPorPagar).plus(monto)).toFixed(2) },
      });

      const corte = await tx.corteGanancia.create({
        data: {
          consecutivo: consecutivoCg,
          fechaInicial: t0,
          fechaFinal: t1,
          utilidadBrutaCalc: roundMoney(body.utilidadBrutaCalc).toFixed(2),
          gastosCalculados: roundMoney(body.gastosCalculados).toFixed(2),
          utilidadNetaCalc: roundMoney(body.utilidadNetaCalc).toFixed(2),
          montoTrasladadoCxp: monto.toFixed(2),
          terceroSocioId: body.terceroSocioId,
          obligacionCompraId: ob.id,
          observaciones: body.observaciones,
          usuarioId: request.user.id,
        },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'CorteGanancia',
        entidadId: corte.id,
        accion: 'CREAR',
        valorNuevo: { consecutivoCg, monto: monto.toFixed(2) },
        ipOrigen: request.ip,
      });

      return corte;
    });

    return reply.status(201).send({ item: created });
  });
}
