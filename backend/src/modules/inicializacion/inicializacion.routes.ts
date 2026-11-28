import type { FastifyInstance } from 'fastify';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../plugins/errorHandler.js';
import { D, roundBultos, roundMoney } from '../../utils/decimal.js';
import { parseFechaOperativa } from '../../utils/fecha.js';
import { generarConsecutivo } from '../../utils/consecutivo.js';
import { registrarAuditoria } from '../auditoria/auditoria.service.js';

const initPayloadSchema = z.object({
  fechaCorteInicial: z.string(),
  origen: z.enum(['MANUAL', 'EXCEL']).default('MANUAL'),
  cajaEfectivoInicial: z.coerce.number().min(0).default(0),
  cajaTransfInicial: z.coerce.number().min(0).default(0),
  terceros: z
    .array(
      z.object({
        codigo: z.string().min(1),
        nombre: z.string().min(2),
        documento: z.string().optional(),
        telefono: z.string().optional(),
        ubicacion: z.string().optional(),
        esCliente: z.boolean().default(true),
        esProveedor: z.boolean().default(false),
        esLavadero: z.boolean().default(false),
        esTransportador: z.boolean().default(false),
        esSocioPrestamista: z.boolean().default(false),
      })
    )
    .default([]),
  productos: z
    .array(
      z.object({
        codigo: z.string().min(1),
        variedad: z.string().min(2),
        calibre: z.string().min(2),
        nombre: z.string().min(2),
        pesoBultoKg: z.coerce.number().positive().default(50),
        absorbePorDefecto: z.boolean().default(false),
      })
    )
    .default([]),
  inventarioInicial: z
    .array(
      z.object({
        productoCodigo: z.string().min(1),
        stockBultos: z.coerce.number().min(0),
        valorUnitario: z.coerce.number().min(0),
      })
    )
    .default([]),
  cxcIniciales: z
    .array(
      z.object({
        terceroCodigo: z.string().min(1),
        montoPendiente: z.coerce.number().positive(),
        fechaVencimiento: z.string().optional(),
        observaciones: z.string().optional(),
      })
    )
    .default([]),
  cxpIniciales: z
    .array(
      z.object({
        terceroCodigo: z.string().min(1),
        montoPendiente: z.coerce.number().positive(),
        fechaVencimiento: z.string().optional(),
        observaciones: z.string().optional(),
      })
    )
    .default([]),
  prestamosIniciales: z
    .array(
      z.object({
        terceroCodigo: z.string().min(1),
        tipo: z.enum(['POR_COBRAR', 'POR_PAGAR']),
        saldoCapital: z.coerce.number().positive(),
        observaciones: z.string().optional(),
      })
    )
    .default([]),
});

export async function inicializacionRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/estado', async () => {
    const [config, lotes] = await Promise.all([
      prisma.configuracion.findUniqueOrThrow({ where: { id: 1 } }),
      prisma.loteInicializacion.findMany({
        orderBy: { id: 'desc' },
        include: { usuario: { select: { username: true, nombre: true } } },
      }),
    ]);
    return { inicializado: config.inicializado, lotes };
  });

  app.get('/plantilla-excel', async (_request, reply) => {
    const wb = new ExcelJS.Workbook();

    const wsTerceros = wb.addWorksheet('Terceros');
    wsTerceros.addRow([
      'codigo',
      'nombre',
      'documento',
      'telefono',
      'ubicacion',
      'esCliente',
      'esProveedor',
      'esLavadero',
      'esTransportador',
      'esSocioPrestamista',
    ]);
    wsTerceros.addRow([
      '20001',
      'Ejemplo Cliente/Proveedor',
      '',
      '3001234567',
      'Plaza Mayorista',
      'SI',
      'SI',
      'NO',
      'NO',
      'NO',
    ]);

    const wsProd = wb.addWorksheet('Productos');
    wsProd.addRow(['codigo', 'variedad', 'calibre', 'nombre', 'pesoBultoKg', 'absorbePorDefecto']);
    wsProd.addRow(['0001', 'Capira', 'Primera', 'Capira Primera 50Kg', 50, 'NO']);
    wsProd.addRow(['0003', 'Capira', 'Tronco', 'Capira Tronco 50Kg', 50, 'SI']);

    const wsInv = wb.addWorksheet('Inventario_Inicial');
    wsInv.addRow(['productoCodigo', 'stockBultos', 'valorUnitario']);
    wsInv.addRow(['0003', 10, 150000]);

    const wsCxc = wb.addWorksheet('CxC_Iniciales');
    wsCxc.addRow(['terceroCodigo', 'montoPendiente', 'fechaVencimiento', 'observaciones']);
    wsCxc.addRow(['20001', 500000, '2026-12-05', 'Saldo inicial factura anterior']);

    const wsCxp = wb.addWorksheet('CxP_Iniciales');
    wsCxp.addRow(['terceroCodigo', 'montoPendiente', 'fechaVencimiento', 'observaciones']);

    const wsPrest = wb.addWorksheet('Prestamos_Iniciales');
    wsPrest.addRow(['terceroCodigo', 'tipo', 'saldoCapital', 'observaciones']);
    wsPrest.addRow(['20001', 'POR_COBRAR', 200000, 'Vale inicial']);

    const buf = await wb.xlsx.writeBuffer();
    reply.header(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    reply.header('Content-Disposition', 'attachment; filename="PapApp_Plantilla_Inicializacion.xlsx"');
    return reply.send(Buffer.from(buf));
  });

  app.post('/parsear-excel', async (request) => {
    const file = await request.file();
    if (!file) {
      throw new AppError('Debe adjuntar un archivo .xlsx', 400, 'FILE_REQUIRED');
    }
    const buffer = await file.toBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    const toBool = (v: unknown) => {
      const s = String(v ?? '').trim().toUpperCase();
      return s === 'SI' || s === 'SÍ' || s === 'TRUE' || s === '1' || s === 'X';
    };

    const parseSheet = (name: string) => {
      const ws = wb.getWorksheet(name);
      if (!ws) return [];
      const headers: string[] = [];
      const rows: Record<string, unknown>[] = [];
      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) {
          row.eachCell((cell, colNumber) => {
            headers[colNumber] = String(cell.value ?? '').trim();
          });
        } else {
          const obj: Record<string, unknown> = {};
          let hasData = false;
          row.eachCell((cell, colNumber) => {
            const key = headers[colNumber];
            if (!key) return;
            const val = cell.value;
            if (val !== null && val !== undefined && String(val).trim() !== '') {
              hasData = true;
            }
            obj[key] = val instanceof Date ? val.toISOString().slice(0, 10) : val;
          });
          if (hasData) rows.push(obj);
        }
      });
      return rows;
    };

    return {
      terceros: parseSheet('Terceros').map((r) => ({
        codigo: String(r.codigo ?? '').trim(),
        nombre: String(r.nombre ?? '').trim(),
        documento: r.documento ? String(r.documento).trim() : undefined,
        telefono: r.telefono ? String(r.telefono).trim() : undefined,
        ubicacion: r.ubicacion ? String(r.ubicacion).trim() : undefined,
        esCliente: toBool(r.esCliente),
        esProveedor: toBool(r.esProveedor),
        esLavadero: toBool(r.esLavadero),
        esTransportador: toBool(r.esTransportador),
        esSocioPrestamista: toBool(r.esSocioPrestamista),
      })),
      productos: parseSheet('Productos').map((r) => ({
        codigo: String(r.codigo ?? '').trim(),
        variedad: String(r.variedad ?? '').trim(),
        calibre: String(r.calibre ?? '').trim(),
        nombre: String(r.nombre ?? '').trim(),
        pesoBultoKg: Number(r.pesoBultoKg ?? 50),
        absorbePorDefecto: toBool(r.absorbePorDefecto),
      })),
      inventarioInicial: parseSheet('Inventario_Inicial').map((r) => ({
        productoCodigo: String(r.productoCodigo ?? '').trim(),
        stockBultos: Number(r.stockBultos ?? 0),
        valorUnitario: Number(r.valorUnitario ?? 0),
      })),
      cxcIniciales: parseSheet('CxC_Iniciales').map((r) => ({
        terceroCodigo: String(r.terceroCodigo ?? '').trim(),
        montoPendiente: Number(r.montoPendiente ?? 0),
        fechaVencimiento: r.fechaVencimiento ? String(r.fechaVencimiento) : undefined,
        observaciones: r.observaciones ? String(r.observaciones) : undefined,
      })),
      cxpIniciales: parseSheet('CxP_Iniciales').map((r) => ({
        terceroCodigo: String(r.terceroCodigo ?? '').trim(),
        montoPendiente: Number(r.montoPendiente ?? 0),
        fechaVencimiento: r.fechaVencimiento ? String(r.fechaVencimiento) : undefined,
        observaciones: r.observaciones ? String(r.observaciones) : undefined,
      })),
      prestamosIniciales: parseSheet('Prestamos_Iniciales').map((r) => ({
        terceroCodigo: String(r.terceroCodigo ?? '').trim(),
        tipo: String(r.tipo ?? 'POR_COBRAR').trim() as 'POR_COBRAR' | 'POR_PAGAR',
        saldoCapital: Number(r.saldoCapital ?? 0),
        observaciones: r.observaciones ? String(r.observaciones) : undefined,
      })),
    };
  });

  /**
   * Dry-run previo: valida referencias cruzadas y precalcula Patrimonio Base Inicial sin escribir en BD.
   */
  app.post('/validar', async (request) => {
    const body = initPayloadSchema.parse(request.body);
    const errores: string[] = [];

    const [tercerosDb, prodsDb] = await Promise.all([
      prisma.tercero.findMany({ select: { codigo: true } }),
      prisma.producto.findMany({ select: { codigo: true } }),
    ]);

    const codigosTerceros = new Set([
      ...tercerosDb.map((t) => t.codigo),
      ...body.terceros.map((t) => t.codigo),
    ]);
    const codigosProds = new Set([
      ...prodsDb.map((p) => p.codigo),
      ...body.productos.map((p) => p.codigo),
    ]);

    let invValor = D(0);
    let invBultos = D(0);
    body.inventarioInicial.forEach((inv, idx) => {
      if (!codigosProds.has(inv.productoCodigo)) {
        errores.push(`Inventario fila ${idx + 1}: código de producto "${inv.productoCodigo}" no existe.`);
      }
      invBultos = invBultos.plus(inv.stockBultos);
      invValor = invValor.plus(D(inv.stockBultos).mul(inv.valorUnitario));
    });

    let cxcTotal = D(0);
    body.cxcIniciales.forEach((c, idx) => {
      if (!codigosTerceros.has(c.terceroCodigo)) {
        errores.push(`CxC fila ${idx + 1}: tercero "${c.terceroCodigo}" no existe.`);
      }
      cxcTotal = cxcTotal.plus(c.montoPendiente);
    });

    let cxpTotal = D(0);
    body.cxpIniciales.forEach((c, idx) => {
      if (!codigosTerceros.has(c.terceroCodigo)) {
        errores.push(`CxP fila ${idx + 1}: tercero "${c.terceroCodigo}" no existe.`);
      }
      cxpTotal = cxpTotal.plus(c.montoPendiente);
    });

    let prCobrar = D(0);
    let prPagar = D(0);
    body.prestamosIniciales.forEach((p, idx) => {
      if (!codigosTerceros.has(p.terceroCodigo)) {
        errores.push(`Préstamo fila ${idx + 1}: tercero "${p.terceroCodigo}" no existe.`);
      }
      if (p.tipo === 'POR_COBRAR') prCobrar = prCobrar.plus(p.saldoCapital);
      else prPagar = prPagar.plus(p.saldoCapital);
    });

    const cajaTotal = roundMoney(D(body.cajaEfectivoInicial).plus(body.cajaTransfInicial));
    const patrimonioEstimado = roundMoney(
      cxcTotal.plus(prCobrar).plus(invValor).plus(cajaTotal).minus(cxpTotal).minus(prPagar)
    );

    return {
      valido: errores.length === 0,
      errores,
      resumen: {
        terceros: body.terceros.length,
        productos: body.productos.length,
        inventarioBultos: roundBultos(invBultos).toFixed(2),
        inventarioValor: roundMoney(invValor).toFixed(2),
        cxcTotal: roundMoney(cxcTotal).toFixed(2),
        cxpTotal: roundMoney(cxpTotal).toFixed(2),
        prestamosCobrar: roundMoney(prCobrar).toFixed(2),
        prestamosPagar: roundMoney(prPagar).toFixed(2),
        cajaTotal: cajaTotal.toFixed(2),
        patrimonioEstimado: patrimonioEstimado.toFixed(2),
      },
    };
  });

  app.post('/ejecutar', async (request, reply) => {
    const body = initPayloadSchema.parse(request.body);
    const fechaCorte = parseFechaOperativa(body.fechaCorteInicial);

    const resultado = await prisma.$transaction(async (tx) => {
      const cfg = await tx.configuracion.findUniqueOrThrow({ where: { id: 1 } });
      if (cfg.inicializado) {
        throw new AppError(
          'El negocio ya fue inicializado previamente. No se puede repetir la carga inicial.',
          409,
          'ALREADY_INITIALIZED'
        );
      }

      let tercerosImportados = 0;
      for (const t of body.terceros) {
        if (t.codigo === '44444') continue;
        await tx.tercero.upsert({
          where: { codigo: t.codigo },
          update: {
            nombre: t.nombre,
            documento: t.documento,
            telefono: t.telefono,
            ubicacion: t.ubicacion,
            esCliente: t.esCliente,
            esProveedor: t.esProveedor,
            esLavadero: t.esLavadero,
            esTransportador: t.esTransportador,
            esSocioPrestamista: t.esSocioPrestamista,
          },
          create: {
            codigo: t.codigo,
            nombre: t.nombre,
            documento: t.documento,
            telefono: t.telefono,
            ubicacion: t.ubicacion,
            esCliente: t.esCliente,
            esProveedor: t.esProveedor,
            esLavadero: t.esLavadero,
            esTransportador: t.esTransportador,
            esSocioPrestamista: t.esSocioPrestamista,
          },
        });
        tercerosImportados++;
      }

      let productosImportados = 0;
      for (const pr of body.productos) {
        const variedad = await tx.variedadPapa.upsert({
          where: { nombre: pr.variedad },
          update: {},
          create: { nombre: pr.variedad, activa: true },
        });
        await tx.producto.upsert({
          where: { codigo: pr.codigo },
          update: {
            variedadId: variedad.id,
            calibre: pr.calibre,
            nombre: pr.nombre,
            pesoBultoKg: pr.pesoBultoKg,
            absorbePorDefecto: pr.absorbePorDefecto,
          },
          create: {
            codigo: pr.codigo,
            variedadId: variedad.id,
            calibre: pr.calibre,
            nombre: pr.nombre,
            pesoBultoKg: pr.pesoBultoKg,
            absorbePorDefecto: pr.absorbePorDefecto,
          },
        });
        productosImportados++;
      }

      let totalBultosInv = D(0);
      let inventarioInicialValor = D(0);
      const detallesFoto: Array<{
        productoId: number;
        stockBultos: string;
        valorUnitario: string;
        subtotalValor: string;
      }> = [];

      for (const inv of body.inventarioInicial) {
        const prod = await tx.producto.findUnique({ where: { codigo: inv.productoCodigo } });
        if (!prod) {
          throw new AppError(
            `Producto con código "${inv.productoCodigo}" no existe. Inclúyalo en la hoja Productos o créelo antes.`,
            400,
            'PRODUCT_NOT_FOUND'
          );
        }
        const bultos = roundBultos(inv.stockBultos);
        const valUnit = roundMoney(inv.valorUnitario);
        const subtotal = roundMoney(bultos.mul(valUnit));

        await tx.producto.update({
          where: { id: prod.id },
          data: {
            stockBultos: bultos.toFixed(2),
            valorUnitarioVigente: valUnit.toFixed(2),
          },
        });

        if (bultos.gt(0)) {
          await tx.movimientoInventario.create({
            data: {
              fechaOperativa: fechaCorte,
              productoId: prod.id,
              tipo: 'AJUSTE_INICIAL',
              deltaBultos: bultos.toFixed(2),
              saldoResultante: bultos.toFixed(2),
              valorUnitario: valUnit.toFixed(2),
              entidadOrigen: 'LoteInicializacion',
              entidadOrigenId: 1,
              consecutivoRef: 'INI-000001',
              usuarioId: request.user.id,
            },
          });
          detallesFoto.push({
            productoId: prod.id,
            stockBultos: bultos.toFixed(2),
            valorUnitario: valUnit.toFixed(2),
            subtotalValor: subtotal.toFixed(2),
          });
          totalBultosInv = roundBultos(totalBultosInv.plus(bultos));
          inventarioInicialValor = roundMoney(inventarioInicialValor.plus(subtotal));
        }
      }

      await tx.fotoInventario.create({
        data: {
          fechaOperativa: fechaCorte,
          totalBultos: totalBultosInv.toFixed(2),
          valorTotalInventario: inventarioInicialValor.toFixed(2),
          esCorteInicial: true,
          observaciones: 'Foto inicial de inventario (Inicialización)',
          actualizadoPorId: request.user.id,
          detalles: { create: detallesFoto },
        },
      });

      let cxcInicialTotal = D(0);
      for (const cxc of body.cxcIniciales) {
        const tercero = await tx.tercero.findUnique({ where: { codigo: cxc.terceroCodigo } });
        if (!tercero) {
          throw new AppError(`Tercero "${cxc.terceroCodigo}" no encontrado para CxC inicial`, 400);
        }
        const monto = roundMoney(cxc.montoPendiente);
        const consecutivo = await generarConsecutivo(tx, 'FV');
        await tx.venta.create({
          data: {
            consecutivo,
            fechaOperativa: fechaCorte,
            terceroClienteId: tercero.id,
            origenCaptura: 'SALDO_INICIAL',
            modalidad: 'CREDITO',
            fechaVencimiento: cxc.fechaVencimiento ? parseFechaOperativa(cxc.fechaVencimiento) : null,
            total: monto.toFixed(2),
            abonoInicial: '0.00',
            saldoPendiente: monto.toFixed(2),
            observaciones: cxc.observaciones ?? 'Saldo inicial importado',
            usuarioId: request.user.id,
          },
        });
        await tx.tercero.update({
          where: { id: tercero.id },
          data: {
            esCliente: true,
            saldoPorCobrar: roundMoney(D(tercero.saldoPorCobrar).plus(monto)).toFixed(2),
          },
        });
        cxcInicialTotal = roundMoney(cxcInicialTotal.plus(monto));
      }

      let cxpInicialTotal = D(0);
      for (const cxp of body.cxpIniciales) {
        const tercero = await tx.tercero.findUnique({ where: { codigo: cxp.terceroCodigo } });
        if (!tercero) {
          throw new AppError(`Tercero "${cxp.terceroCodigo}" no encontrado para CxP inicial`, 400);
        }
        const monto = roundMoney(cxp.montoPendiente);
        const consecutivo = await generarConsecutivo(tx, 'CP');
        await tx.obligacionCompra.create({
          data: {
            consecutivo,
            fechaOperativa: fechaCorte,
            terceroId: tercero.id,
            origen: 'SALDO_INICIAL',
            modalidad: 'CREDITO',
            fechaVencimiento: cxp.fechaVencimiento ? parseFechaOperativa(cxp.fechaVencimiento) : null,
            total: monto.toFixed(2),
            saldoPendiente: monto.toFixed(2),
            observaciones: cxp.observaciones ?? 'Saldo inicial importado',
            usuarioId: request.user.id,
          },
        });
        await tx.tercero.update({
          where: { id: tercero.id },
          data: {
            saldoPorPagar: roundMoney(D(tercero.saldoPorPagar).plus(monto)).toFixed(2),
          },
        });
        cxpInicialTotal = roundMoney(cxpInicialTotal.plus(monto));
      }

      let prestamosCobrarInicial = D(0);
      let prestamosPagarInicial = D(0);
      for (let idx = 0; idx < body.prestamosIniciales.length; idx++) {
        const pr = body.prestamosIniciales[idx];
        const tercero = await tx.tercero.findUnique({ where: { codigo: pr.terceroCodigo } });
        if (!tercero) {
          throw new AppError(`Tercero "${pr.terceroCodigo}" no encontrado para préstamo inicial`, 400);
        }
        const monto = roundMoney(pr.saldoCapital);
        const prestamo = await tx.prestamo.create({
          data: {
            consecutivo: `PR-INI-${String(idx + 1).padStart(4, '0')}`,
            tipo: pr.tipo,
            terceroId: tercero.id,
            fechaOperativa: fechaCorte,
            montoPrincipal: monto.toFixed(2),
            saldoCapital: monto.toFixed(2),
            desembolsoEnCaja: false,
            observaciones: pr.observaciones ?? 'Préstamo inicial importado',
            usuarioId: request.user.id,
          },
        });

        // Crítico para trazabilidad histórica PYG: registrar el desembolso inicial en MovimientoPrestamo
        await tx.movimientoPrestamo.create({
          data: {
            prestamoId: prestamo.id,
            fechaOperativa: fechaCorte,
            tipo: 'DESEMBOLSO',
            abonoCapital: monto.toFixed(2),
            montoIntereses: '0.00',
            observaciones: 'Saldo inicial importado',
            usuarioId: request.user.id,
          },
        });

        if (pr.tipo === 'POR_COBRAR') {
          prestamosCobrarInicial = roundMoney(prestamosCobrarInicial.plus(monto));
        } else {
          prestamosPagarInicial = roundMoney(prestamosPagarInicial.plus(monto));
        }
      }

      const cajaEf = roundMoney(body.cajaEfectivoInicial);
      const cajaTr = roundMoney(body.cajaTransfInicial);
      const cajaTotal = roundMoney(cajaEf.plus(cajaTr));

      const ccConsec = await generarConsecutivo(tx, 'CC');
      await tx.jornadaCaja.create({
        data: {
          fechaOperativa: fechaCorte,
          estado: 'CERRADA',
          consecutivoCierre: ccConsec,
          saldoInicialEfectivo: cajaEf.toFixed(2),
          saldoInicialTransf: cajaTr.toFixed(2),
          saldoEsperadoEfectivo: cajaEf.toFixed(2),
          saldoEsperadoTransf: cajaTr.toFixed(2),
          saldoRealEfectivo: cajaEf.toFixed(2),
          saldoRealTransf: cajaTr.toFixed(2),
          saldoTotalCaja: cajaTotal.toFixed(2),
          observacionesCierre: 'Corte inicial sellado en Inicialización',
          usuarioId: request.user.id,
          cerradaAt: new Date(),
        },
      });

      const patrimonioSellado = roundMoney(
        cxcInicialTotal
          .plus(prestamosCobrarInicial)
          .plus(inventarioInicialValor)
          .plus(cajaTotal)
          .minus(cxpInicialTotal)
          .minus(prestamosPagarInicial)
      );

      const lote = await tx.loteInicializacion.create({
        data: {
          fechaCorteInicial: fechaCorte,
          tercerosImportados,
          productosImportados,
          cxcInicialTotal: cxcInicialTotal.toFixed(2),
          cxpInicialTotal: cxpInicialTotal.toFixed(2),
          prestamosCobrarInicial: prestamosCobrarInicial.toFixed(2),
          prestamosPagarInicial: prestamosPagarInicial.toFixed(2),
          inventarioInicialValor: inventarioInicialValor.toFixed(2),
          cajaInicialTotal: cajaTotal.toFixed(2),
          patrimonioInicialSellado: patrimonioSellado.toFixed(2),
          origen: body.origen,
          usuarioId: request.user.id,
        },
      });

      await tx.configuracion.update({
        where: { id: 1 },
        data: { inicializado: true },
      });

      await registrarAuditoria(tx, {
        usuarioId: request.user.id,
        entidad: 'LoteInicializacion',
        entidadId: lote.id,
        accion: 'INICIALIZAR_NEGOCIO',
        valorNuevo: lote,
        ipOrigen: request.ip,
      });

      return lote;
    });

    return reply.status(201).send({ lote: resultado });
  });
}
