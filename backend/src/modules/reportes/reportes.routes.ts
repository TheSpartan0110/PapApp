import type { FastifyInstance } from 'fastify';
import ExcelJS from 'exceljs';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { D, roundMoney } from '../../utils/decimal.js';
import { formatFechaISO, parseFechaOperativa } from '../../utils/fecha.js';

export async function reportesRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/cartera-edades', async () => {
    const hoy = parseFechaOperativa();
    const ventas = await prisma.venta.findMany({
      where: { estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
      include: { terceroCliente: { select: { id: true, codigo: true, nombre: true, nivelRiesgo: true } } },
      orderBy: { fechaOperativa: 'asc' },
    });

    const resumen = { alDia: D(0), d1a15: D(0), d16a30: D(0), mas30: D(0), total: D(0) };

    const items = ventas.map((v) => {
      const refDate = v.fechaVencimiento ?? v.fechaOperativa;
      const diasMora = Math.floor((hoy.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24));
      let rango = 'Al día';
      const saldo = D(v.saldoPendiente);
      resumen.total = resumen.total.plus(saldo);
      if (diasMora > 30) {
        rango = '> 30 días';
        resumen.mas30 = resumen.mas30.plus(saldo);
      } else if (diasMora > 15) {
        rango = '16-30 días';
        resumen.d16a30 = resumen.d16a30.plus(saldo);
      } else if (diasMora > 0) {
        rango = '1-15 días';
        resumen.d1a15 = resumen.d1a15.plus(saldo);
      } else {
        resumen.alDia = resumen.alDia.plus(saldo);
      }

      return {
        id: v.id,
        consecutivo: v.consecutivo,
        fechaOperativa: formatFechaISO(v.fechaOperativa),
        fechaVencimiento: v.fechaVencimiento ? formatFechaISO(v.fechaVencimiento) : null,
        cliente: v.terceroCliente,
        total: v.total,
        saldoPendiente: v.saldoPendiente,
        diasMora: Math.max(0, diasMora),
        rango,
      };
    });

    return {
      items,
      resumen: {
        alDia: roundMoney(resumen.alDia).toFixed(2),
        d1a15: roundMoney(resumen.d1a15).toFixed(2),
        d16a30: roundMoney(resumen.d16a30).toFixed(2),
        mas30: roundMoney(resumen.mas30).toFixed(2),
        total: roundMoney(resumen.total).toFixed(2),
      },
    };
  });

  app.get('/gastos-por-categoria', async (request) => {
    const q = request.query as { desde?: string; hasta?: string };
    const where: Record<string, unknown> = { estado: 'ACTIVO', categoria: 'GASTO_OPERATIVO' };
    if (q.desde || q.hasta) {
      where.fechaOperativa = {
        ...(q.desde ? { gte: parseFechaOperativa(q.desde) } : {}),
        ...(q.hasta ? { lte: parseFechaOperativa(q.hasta) } : {}),
      };
    }

    const movs = await prisma.movimientoCaja.findMany({ where });
    const map = new Map<string, ReturnType<typeof D>>();
    let total = D(0);
    for (const m of movs) {
      const cat = m.subcategoria || 'Sin subcategoría';
      map.set(cat, (map.get(cat) ?? D(0)).plus(m.monto));
      total = total.plus(m.monto);
    }

    return {
      total: roundMoney(total).toFixed(2),
      items: Array.from(map.entries())
        .map(([subcategoria, monto]) => ({ subcategoria, monto: roundMoney(monto).toFixed(2) }))
        .sort((a, b) => Number(b.monto) - Number(a.monto)),
    };
  });

  app.get('/exportar/:tipo', async (request, reply) => {
    const { tipo } = request.params as { tipo: string };
    const q = request.query as { formato?: string; desde?: string; hasta?: string };
    const formato = q.formato === 'csv' ? 'csv' : 'xlsx';
    const filtroFecha =
      q.desde || q.hasta
        ? {
            fechaOperativa: {
              ...(q.desde ? { gte: parseFechaOperativa(q.desde) } : {}),
              ...(q.hasta ? { lte: parseFechaOperativa(q.hasta) } : {}),
            },
          }
        : {};

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`PapApp_${tipo}`);

    if (tipo === 'inventario') {
      ws.addRow([
        'Código',
        'Producto',
        'Variedad',
        'Calibre',
        'Peso Estándar (Kg)',
        'Stock (Bultos)',
        'Kg Informativos',
        'Valor Unitario Vigente',
        'Valor Total',
      ]);
      const prods = await prisma.producto.findMany({ include: { variedad: true }, orderBy: { codigo: 'asc' } });
      for (const p of prods) {
        const kg = D(p.stockBultos).mul(p.pesoBultoKg).toFixed(2);
        const valTot = D(p.stockBultos).mul(p.valorUnitarioVigente).toFixed(2);
        ws.addRow([
          p.codigo,
          p.nombre,
          p.variedad.nombre,
          p.calibre,
          Number(p.pesoBultoKg),
          Number(p.stockBultos),
          Number(kg),
          Number(p.valorUnitarioVigente),
          Number(valTot),
        ]);
      }
    } else if (tipo === 'kardex') {
      ws.addRow(['Fecha', 'Código', 'Producto', 'Tipo', 'Delta Bultos', 'Saldo Resultante', 'Documento', 'Usuario']);
      const rows = await prisma.movimientoInventario.findMany({
        where: filtroFecha,
        include: { producto: true, usuario: true },
        orderBy: { id: 'desc' },
      });
      for (const r of rows) {
        ws.addRow([
          formatFechaISO(r.fechaOperativa),
          r.producto.codigo,
          r.producto.nombre,
          r.tipo,
          Number(r.deltaBultos),
          Number(r.saldoResultante),
          r.consecutivoRef ?? '',
          r.usuario.username,
        ]);
      }
    } else if (tipo === 'viajes') {
      ws.addRow([
        'Consecutivo',
        'Fecha',
        'Variedad',
        'Proveedor',
        'Bultos Sucios',
        'Bultos Limpios',
        'Merma Lavado',
        'Total Papa',
        'Lavada 1',
        'Lavada 2',
        'Flete',
        'Descargue',
        'Gran Total',
        'Estado',
      ]);
      const rows = await prisma.liquidacionViaje.findMany({
        where: filtroFecha,
        include: { variedad: true, proveedor: true },
        orderBy: { id: 'desc' },
      });
      for (const v of rows) {
        ws.addRow([
          v.consecutivo,
          formatFechaISO(v.fechaOperativa),
          v.variedad.nombre,
          v.proveedor.nombre,
          Number(v.bultosSucios),
          Number(v.totalBultosLimpios),
          Number(v.mermaLavadoBultos),
          Number(v.totalPapaSucia),
          Number(v.totalLavada1),
          Number(v.totalLavada2),
          Number(v.totalFlete),
          Number(v.totalDescargue),
          Number(v.granTotalViaje),
          v.estado,
        ]);
      }
    } else if (tipo === 'ventas') {
      ws.addRow([
        'Consecutivo',
        'Fecha',
        'Código Cli',
        'Cliente',
        'Vendedor Ref.',
        'Origen',
        'Modalidad',
        'Total',
        'Abono Inicial',
        'Saldo Pendiente',
        'Estado',
      ]);
      const ventas = await prisma.venta.findMany({
        where: filtroFecha,
        include: { terceroCliente: true },
        orderBy: { id: 'desc' },
      });
      for (const v of ventas) {
        ws.addRow([
          v.consecutivo,
          formatFechaISO(v.fechaOperativa),
          v.terceroCliente.codigo,
          v.terceroCliente.nombre,
          v.vendedorReferencia ?? '',
          v.origenCaptura,
          v.modalidad,
          Number(v.total),
          Number(v.abonoInicial),
          Number(v.saldoPendiente),
          v.estado,
        ]);
      }
    } else if (tipo === 'cartera') {
      const hoy = parseFechaOperativa();
      ws.addRow(['Factura', 'Fecha', 'Vencimiento', 'Código', 'Cliente', 'Riesgo', 'Total', 'Saldo Pendiente', 'Días Mora']);
      const ventas = await prisma.venta.findMany({
        where: { estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
        include: { terceroCliente: true },
        orderBy: { fechaOperativa: 'asc' },
      });
      for (const v of ventas) {
        const ref = v.fechaVencimiento ?? v.fechaOperativa;
        const mora = Math.max(0, Math.floor((hoy.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24)));
        ws.addRow([
          v.consecutivo,
          formatFechaISO(v.fechaOperativa),
          v.fechaVencimiento ? formatFechaISO(v.fechaVencimiento) : '',
          v.terceroCliente.codigo,
          v.terceroCliente.nombre,
          v.terceroCliente.nivelRiesgo,
          Number(v.total),
          Number(v.saldoPendiente),
          mora,
        ]);
      }
    } else if (tipo === 'cxp') {
      ws.addRow(['Obligación', 'Fecha', 'Origen', 'Código', 'Acreedor', 'Modalidad', 'Total', 'Saldo Pendiente', 'Estado']);
      const obs = await prisma.obligacionCompra.findMany({
        where: { estado: 'ACTIVO', saldoPendiente: { gt: 0 } },
        include: { tercero: true },
        orderBy: { fechaOperativa: 'asc' },
      });
      for (const o of obs) {
        ws.addRow([
          o.consecutivo,
          formatFechaISO(o.fechaOperativa),
          o.origen,
          o.tercero.codigo,
          o.tercero.nombre,
          o.modalidad,
          Number(o.total),
          Number(o.saldoPendiente),
          o.estado,
        ]);
      }
    } else if (tipo === 'gastos') {
      ws.addRow(['Fecha', 'Subcategoría', 'Descripción', 'Medio Pago', 'Monto']);
      const movs = await prisma.movimientoCaja.findMany({
        where: { ...filtroFecha, estado: 'ACTIVO', categoria: 'GASTO_OPERATIVO' },
        orderBy: { fechaOperativa: 'desc' },
      });
      for (const m of movs) {
        ws.addRow([
          formatFechaISO(m.fechaOperativa),
          m.subcategoria ?? 'General',
          m.descripcion ?? '',
          m.medioPago,
          Number(m.monto),
        ]);
      }
    } else if (tipo === 'prestamos') {
      ws.addRow(['Consecutivo', 'Tipo', 'Fecha', 'Tercero', 'Principal', 'Saldo Capital', 'En Caja', 'Estado']);
      const rows = await prisma.prestamo.findMany({
        include: { tercero: true },
        orderBy: { id: 'desc' },
      });
      for (const p of rows) {
        ws.addRow([
          p.consecutivo,
          p.tipo,
          formatFechaISO(p.fechaOperativa),
          p.tercero.nombre,
          Number(p.montoPrincipal),
          Number(p.saldoCapital),
          p.desembolsoEnCaja ? 'SI' : 'NO',
          p.estado,
        ]);
      }
    } else if (tipo === 'caja') {
      ws.addRow([
        'Fecha',
        'Estado',
        'Saldo Ini Ef',
        'Saldo Ini Tr',
        'Entradas Ef',
        'Entradas Tr',
        'Salidas Ef',
        'Salidas Tr',
        'Dif Ef',
        'Dif Tr',
        'Saldo Total',
      ]);
      const jornadas = await prisma.jornadaCaja.findMany({
        where: filtroFecha,
        orderBy: { fechaOperativa: 'asc' },
      });
      for (const j of jornadas) {
        ws.addRow([
          formatFechaISO(j.fechaOperativa),
          j.estado,
          Number(j.saldoInicialEfectivo),
          Number(j.saldoInicialTransf),
          Number(j.entradasEfectivo),
          Number(j.entradasTransf),
          Number(j.salidasEfectivo),
          Number(j.salidasTransf),
          Number(j.diferenciaEfectivo),
          Number(j.diferenciaTransf),
          Number(j.saldoTotalCaja),
        ]);
      }
    } else {
      ws.addRow([
        'Código',
        'Nombre',
        'Documento',
        'Teléfono',
        'Cliente',
        'Proveedor',
        'Lavadero',
        'Transportador',
        'Socio',
        'Saldo CxC',
        'Saldo CxP',
      ]);
      const terceros = await prisma.tercero.findMany({ orderBy: { nombre: 'asc' } });
      for (const t of terceros) {
        ws.addRow([
          t.codigo,
          t.nombre,
          t.documento ?? '',
          t.telefono ?? '',
          t.esCliente ? 'SI' : 'NO',
          t.esProveedor ? 'SI' : 'NO',
          t.esLavadero ? 'SI' : 'NO',
          t.esTransportador ? 'SI' : 'NO',
          t.esSocioPrestamista ? 'SI' : 'NO',
          Number(t.saldoPorCobrar),
          Number(t.saldoPorPagar),
        ]);
      }
    }

    if (formato === 'csv') {
      const buf = await wb.csv.writeBuffer();
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="papapp_${tipo}.csv"`);
      return reply.send(Buffer.from(buf));
    }

    const buf = await wb.xlsx.writeBuffer();
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    reply.header('Content-Disposition', `attachment; filename="papapp_${tipo}.xlsx"`);
    return reply.send(Buffer.from(buf));
  });
}
