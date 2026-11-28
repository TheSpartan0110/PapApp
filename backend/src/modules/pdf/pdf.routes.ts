import type { FastifyInstance } from 'fastify';
import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../plugins/auth.js';
import { formatFechaISO } from '../../utils/fecha.js';

function money(val: unknown): string {
  return `$${Number(val ?? 0).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function crearPdfBuffer(renderFn: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // Media Carta / A5 horizontal profesional (595 x 420 pt)
    const doc = new PDFDocument({ size: 'A5', layout: 'landscape', margin: 28 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    renderFn(doc);
    doc.end();
  });
}

function pintarEncabezado(
  doc: PDFKit.PDFDocument,
  cfg: {
    nombreNegocio: string;
    nit: string | null;
    direccion: string | null;
    telefono: string | null;
    encabezadoPdf: string | null;
  },
  titulo: string,
  consecutivo: string,
  fecha: string
) {
  const left = 28;
  const right = doc.page.width - 28;

  doc.rect(left, 24, right - left, 44).fill('#f8fafc').stroke('#cbd5e1');
  doc.fillColor('#0f172a').fontSize(13).font('Helvetica-Bold').text(cfg.nombreNegocio, left + 8, 30, { width: 320 });
  const sub = [cfg.nit ? `NIT: ${cfg.nit}` : '', cfg.direccion ?? '', cfg.telefono ? `Tel: ${cfg.telefono}` : '']
    .filter(Boolean)
    .join(' | ');
  doc.fillColor('#475569').fontSize(7.5).font('Helvetica').text(sub || cfg.encabezadoPdf || 'Sistema Comercial Interno', left + 8, 46, { width: 320 });

  doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text(titulo, right - 210, 30, { width: 202, align: 'right' });
  doc.fillColor('#b45309').fontSize(9.5).font('Helvetica-Bold').text(`N° ${consecutivo}`, right - 210, 44, { width: 202, align: 'right' });
  doc.fillColor('#334155').fontSize(8).font('Helvetica').text(`Fecha: ${fecha}`, right - 210, 56, { width: 202, align: 'right' });

  doc.y = 78;
  doc.fillColor('#0f172a');
}

function pintarTabla(
  doc: PDFKit.PDFDocument,
  cols: Array<{ label: string; width: number; align?: 'left' | 'right' | 'center' }>,
  rows: string[][]
) {
  const startX = 28;
  let y = doc.y;

  // Header
  const totalWidth = cols.reduce((s, c) => s + c.width, 0);
  doc.rect(startX, y, totalWidth, 16).fill('#e2e8f0');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8);
  let x = startX;
  for (const col of cols) {
    doc.text(col.label, x + 4, y + 4, { width: col.width - 8, align: col.align ?? 'left' });
    x += col.width;
  }
  y += 17;

  doc.font('Helvetica').fontSize(8).fillColor('#1e293b');
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    if (y > doc.page.height - 60) {
      doc.addPage();
      y = 30;
    }
    if (rIdx % 2 === 1) {
      doc.rect(startX, y - 1, totalWidth, 14).fill('#f8fafc');
      doc.fillColor('#1e293b');
    }
    x = startX;
    for (let cIdx = 0; cIdx < cols.length; cIdx++) {
      doc.text(rows[rIdx][cIdx] ?? '', x + 4, y + 2, {
        width: cols[cIdx].width - 8,
        align: cols[cIdx].align ?? 'left',
      });
      x += cols[cIdx].width;
    }
    y += 14;
  }
  doc.moveTo(startX, y).lineTo(startX + totalWidth, y).stroke('#cbd5e1');
  doc.y = y + 8;
}

function pintarPieFirmas(doc: PDFKit.PDFDocument) {
  const y = Math.max(doc.y + 18, doc.page.height - 52);
  doc.moveTo(40, y).lineTo(220, y).stroke('#94a3b8');
  doc.moveTo(350, y).lineTo(540, y).stroke('#94a3b8');
  doc.fontSize(7.5).fillColor('#64748b');
  doc.text('Elaborado / Bodega', 40, y + 4, { width: 180, align: 'center' });
  doc.text('Recibí Conforme / Firma', 350, y + 4, { width: 190, align: 'center' });
}

export async function pdfRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  app.get('/:tipo/:id', async (request, reply) => {
    const { tipo, id } = request.params as { tipo: string; id: string };
    const docId = Number(id);
    const cfg = await prisma.configuracion.findUniqueOrThrow({ where: { id: 1 } });

    let filename = `${tipo}_${docId}.pdf`;
    let pdfOut: Buffer;

    if (tipo === 'venta') {
      const v = await prisma.venta.findUniqueOrThrow({
        where: { id: docId },
        include: { terceroCliente: true, detalles: { include: { producto: true } } },
      });
      filename = `${v.consecutivo}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'COMPROBANTE DE VENTA', v.consecutivo, formatFechaISO(v.fechaOperativa));
        doc.fontSize(8.5).font('Helvetica-Bold').text(`Cliente: `, { continued: true }).font('Helvetica').text(`${v.terceroCliente.codigo} - ${v.terceroCliente.nombre}    |    Modalidad: ${v.modalidad}${v.fechaVencimiento ? `    |    Vence: ${formatFechaISO(v.fechaVencimiento)}` : ''}`);
        if (v.vendedorReferencia) doc.text(`Vendedor Ref.: ${v.vendedorReferencia}`);
        doc.moveDown(0.5);

        pintarTabla(
          doc,
          [
            { label: 'Código', width: 55 },
            { label: 'Producto', width: 225 },
            { label: 'Bultos', width: 55, align: 'right' },
            { label: 'Precio Ref.', width: 75, align: 'right' },
            { label: 'Dcto', width: 55, align: 'right' },
            { label: 'Subtotal', width: 74, align: 'right' },
          ],
          v.detalles.map((d) => [
            d.producto.codigo,
            d.producto.nombre,
            String(d.cantidadBultos),
            money(d.precioUnitarioRef),
            money(d.descuento),
            money(d.subtotal),
          ])
        );

        doc.font('Helvetica-Bold').fontSize(9.5).text(
          `TOTAL: ${money(v.total)}     |     ABONO INICIAL: ${money(v.abonoInicial)}     |     SALDO PENDIENTE: ${money(v.saldoPendiente)}`,
          { align: 'right' }
        );
        pintarPieFirmas(doc);
      });
    } else if (tipo === 'viaje') {
      const vj = await prisma.liquidacionViaje.findUniqueOrThrow({
        where: { id: docId },
        include: { variedad: true, proveedor: true, lavadero1: true, lavadero2: true, detalles: { include: { producto: true } } },
      });
      filename = `${vj.consecutivo}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'LIQUIDACIÓN DE VIAJE', vj.consecutivo, formatFechaISO(vj.fechaOperativa));
        doc.fontSize(8.5).font('Helvetica').text(
          `Proveedor: ${vj.proveedor.nombre} (${vj.modalidadPapa})  |  Variedad: ${vj.variedad.nombre}  |  Sucios: ${vj.bultosSucios}  |  Limpios: ${vj.totalBultosLimpios}  |  Merma: ${vj.mermaLavadoBultos}`
        );
        doc.text(
          `Papa: ${money(vj.totalPapaSucia)}  |  Lav1: ${money(vj.totalLavada1)}${vj.lavadero1 ? ` (${vj.lavadero1.nombre})` : ''}  |  Lav2: ${money(vj.totalLavada2)}  |  Flete: ${money(vj.totalFlete)}  |  Descargue: ${money(vj.totalDescargue)}`
        );
        doc.moveDown(0.5);

        pintarTabla(
          doc,
          [
            { label: 'X', width: 25, align: 'center' },
            { label: 'Referencia', width: 230 },
            { label: 'Bultos', width: 65, align: 'right' },
            { label: 'Costo Unit.', width: 105, align: 'right' },
            { label: 'Subtotal', width: 114, align: 'right' },
          ],
          vj.detalles.map((d) => [
            d.marcaAbsorcionX ? 'X' : '',
            `${d.producto.codigo} - ${d.producto.nombre}`,
            String(d.cantidadBultos),
            money(d.costoUnitarioFinal),
            money(d.subtotalAsignado),
          ])
        );

        doc.font('Helvetica-Bold').fontSize(10).text(`GRAN TOTAL VIAJE: ${money(vj.granTotalViaje)}`, { align: 'right' });
        pintarPieFirmas(doc);
      });
    } else if (tipo === 'abono') {
      const ab = await prisma.abonoCliente.findUniqueOrThrow({
        where: { id: docId },
        include: { terceroCliente: true, aplicaciones: { include: { venta: true } } },
      });
      filename = `${ab.consecutivo}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'RECIBO DE CAJA', ab.consecutivo, formatFechaISO(ab.fechaOperativa));
        doc.fontSize(8.5).text(`Cliente: ${ab.terceroCliente.codigo} - ${ab.terceroCliente.nombre}  |  Medio de Pago: ${ab.medioPago}`);
        doc.moveDown(0.5);
        pintarTabla(
          doc,
          [
            { label: 'Factura Afectada', width: 200 },
            { label: 'Monto Aplicado', width: 170, align: 'right' },
            { label: 'Descuento Pronto Pago', width: 169, align: 'right' },
          ],
          ab.aplicaciones.map((a) => [a.venta.consecutivo, money(a.montoAplicado), money(a.descuentoAplicado)])
        );
        doc.font('Helvetica-Bold').fontSize(9.5).text(
          `RECIBIDO: ${money(ab.montoRecibido)}   |   DESCUENTO: ${money(ab.descuentoProntoPago)}   |   NUEVO SALDO CLIENTE: ${money(ab.terceroCliente.saldoPorCobrar)}`,
          { align: 'right' }
        );
        pintarPieFirmas(doc);
      });
    } else if (tipo === 'pago') {
      const pg = await prisma.pagoTercero.findUniqueOrThrow({
        where: { id: docId },
        include: { tercero: true, aplicaciones: { include: { obligacionCompra: true } } },
      });
      filename = `${pg.consecutivo}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'COMPROBANTE DE EGRESO', pg.consecutivo, formatFechaISO(pg.fechaOperativa));
        doc.fontSize(8.5).text(`Acreedor: ${pg.tercero.codigo} - ${pg.tercero.nombre}  |  Medio de Pago: ${pg.medioPago}`);
        doc.moveDown(0.5);
        pintarTabla(
          doc,
          [
            { label: 'Obligación', width: 140 },
            { label: 'Origen', width: 130 },
            { label: 'Pagado', width: 135, align: 'right' },
            { label: 'Descuento', width: 134, align: 'right' },
          ],
          pg.aplicaciones.map((a) => [
            a.obligacionCompra.consecutivo,
            a.obligacionCompra.origen,
            money(a.montoAplicado),
            money(a.descuentoAplicado),
          ])
        );
        doc.font('Helvetica-Bold').fontSize(9.5).text(
          `TOTAL PAGADO: ${money(pg.montoPagado)}   |   SALDO PENDIENTE ACREEDOR: ${money(pg.tercero.saldoPorPagar)}`,
          { align: 'right' }
        );
        pintarPieFirmas(doc);
      });
    } else if (tipo === 'cruce') {
      const cr = await prisma.cruceCuentasTercero.findUniqueOrThrow({
        where: { id: docId },
        include: { tercero: true },
      });
      filename = `${cr.consecutivo}.pdf`;
      const det = cr.detalleCruce as {
        facturasAfectadas?: Array<{ consecutivo: string; monto: string }>;
        obligacionesAfectadas?: Array<{ consecutivo: string; monto: string }>;
      };
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'NOTA DE CRUCE DE CUENTAS', cr.consecutivo, formatFechaISO(cr.fechaOperativa));
        doc.fontSize(8.5).text(`Tercero: ${cr.tercero.codigo} - ${cr.tercero.nombre}  |  Sin movimiento de Caja`);
        doc.moveDown(0.5);
        const maxLen = Math.max(det.facturasAfectadas?.length ?? 0, det.obligacionesAfectadas?.length ?? 0);
        const rows: string[][] = [];
        for (let i = 0; i < maxLen; i++) {
          const f = det.facturasAfectadas?.[i];
          const o = det.obligacionesAfectadas?.[i];
          rows.push([
            f ? f.consecutivo : '',
            f ? money(f.monto) : '',
            o ? o.consecutivo : '',
            o ? money(o.monto) : '',
          ]);
        }
        pintarTabla(
          doc,
          [
            { label: 'Factura CxC', width: 135 },
            { label: 'Valor CxC', width: 134, align: 'right' },
            { label: 'Obligación CxP', width: 135 },
            { label: 'Valor CxP', width: 135, align: 'right' },
          ],
          rows
        );
        doc.font('Helvetica-Bold').fontSize(9.5).text(
          `MONTO COMPENSADO: ${money(cr.montoCruzado)}   |   CxC Restante: ${money(cr.tercero.saldoPorCobrar)}   |   CxP Restante: ${money(cr.tercero.saldoPorPagar)}`,
          { align: 'right' }
        );
        pintarPieFirmas(doc);
      });
    } else if (tipo === 'devolucion') {
      const dv = await prisma.devolucionVenta.findUniqueOrThrow({
        where: { id: docId },
        include: {
          venta: { include: { terceroCliente: true } },
          detalles: { include: { detalleVenta: { include: { producto: true } } } },
        },
      });
      filename = `${dv.consecutivo}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'NOTA DE DEVOLUCIÓN', dv.consecutivo, formatFechaISO(dv.fechaOperativa));
        doc.fontSize(8.5).text(`Factura Origen: ${dv.venta.consecutivo}  |  Cliente: ${dv.venta.terceroCliente.nombre}  |  Motivo: ${dv.motivo}`);
        doc.moveDown(0.5);
        pintarTabla(
          doc,
          [
            { label: 'Producto Devuelto', width: 320 },
            { label: 'Bultos', width: 95, align: 'right' },
            { label: 'Valor Devuelto', width: 124, align: 'right' },
          ],
          dv.detalles.map((d) => [d.detalleVenta.producto.nombre, String(d.cantidadBultos), money(d.subtotalDevuelto)])
        );
        doc.font('Helvetica-Bold').fontSize(9.5).text(
          `TOTAL DEVUELTO: ${money(dv.totalDevuelto)}   |   A CARTERA: ${money(dv.montoCartera)}   |   REEMBOLSO CAJA: ${money(dv.montoReembolsadoCaja)}`,
          { align: 'right' }
        );
        pintarPieFirmas(doc);
      });
    } else if (tipo === 'cierre') {
      const j = await prisma.jornadaCaja.findUniqueOrThrow({ where: { id: docId } });
      const foto = await prisma.fotoInventario.findUnique({ where: { fechaOperativa: j.fechaOperativa } });
      filename = `${j.consecutivoCierre ?? 'CIERRE'}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'ACTA DE CIERRE DIARIO', j.consecutivoCierre ?? 'BORRADOR', formatFechaISO(j.fechaOperativa));
        pintarTabla(
          doc,
          [
            { label: 'Bolsa', width: 95 },
            { label: 'Inicial', width: 88, align: 'right' },
            { label: 'Entradas', width: 88, align: 'right' },
            { label: 'Salidas', width: 88, align: 'right' },
            { label: 'Esperado', width: 90, align: 'right' },
            { label: 'Real / Dif', width: 90, align: 'right' },
          ],
          [
            [
              'EFECTIVO',
              money(j.saldoInicialEfectivo),
              money(j.entradasEfectivo),
              money(j.salidasEfectivo),
              money(j.saldoEsperadoEfectivo),
              `${money(j.saldoRealEfectivo ?? j.saldoEsperadoEfectivo)} (${money(j.diferenciaEfectivo)})`,
            ],
            [
              'TRANSFERENCIAS',
              money(j.saldoInicialTransf),
              money(j.entradasTransf),
              money(j.salidasTransf),
              money(j.saldoEsperadoTransf),
              `${money(j.saldoRealTransf ?? j.saldoEsperadoTransf)} (${money(j.diferenciaTransf)})`,
            ],
          ]
        );
        doc.font('Helvetica-Bold').fontSize(9.5).text(`SALDO TOTAL CAJA: ${money(j.saldoTotalCaja)}`, { align: 'right' });
        if (foto) {
          doc.font('Helvetica').fontSize(8.5).text(
            `Foto de Inventario (${formatFechaISO(foto.fechaOperativa)}): ${foto.totalBultos} bultos — Valorizado: ${money(foto.valorTotalInventario)}`
          );
        }
        if (j.observacionesCierre) doc.text(`Observaciones: ${j.observacionesCierre}`);
        pintarPieFirmas(doc);
      });
    } else {
      const ob = await prisma.obligacionCompra.findUniqueOrThrow({
        where: { id: docId },
        include: { tercero: true, detallesDirectos: { include: { producto: true } } },
      });
      filename = `${ob.consecutivo}.pdf`;
      pdfOut = await crearPdfBuffer((doc) => {
        pintarEncabezado(doc, cfg, 'SOPORTE DE COMPRA / OBLIGACIÓN', ob.consecutivo, formatFechaISO(ob.fechaOperativa));
        doc.fontSize(8.5).text(`Tercero: ${ob.tercero.codigo} - ${ob.tercero.nombre}  |  Origen: ${ob.origen}  |  Modalidad: ${ob.modalidad}`);
        doc.moveDown(0.5);
        if (ob.detallesDirectos.length > 0) {
          pintarTabla(
            doc,
            [
              { label: 'Producto', width: 260 },
              { label: 'Bultos', width: 70, align: 'right' },
              { label: 'Unitario Ref.', width: 100, align: 'right' },
              { label: 'Subtotal', width: 109, align: 'right' },
            ],
            ob.detallesDirectos.map((d) => [
              d.producto.nombre,
              String(d.cantidadBultos),
              money(d.precioUnitarioRef),
              money(d.subtotal),
            ])
          );
        } else if (ob.observaciones) {
          doc.text(`Detalle: ${ob.observaciones}`);
        }
        doc.font('Helvetica-Bold').fontSize(9.5).text(
          `TOTAL: ${money(ob.total)}   |   SALDO PENDIENTE: ${money(ob.saldoPendiente)}`,
          { align: 'right' }
        );
        pintarPieFirmas(doc);
      });
    }

    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `inline; filename="${filename}"`);
    return reply.send(pdfOut);
  });
}
