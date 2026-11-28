import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/server.js';
import { prisma } from '../src/config/prisma.js';

let app: FastifyInstance;
let token = '';

describe('PapApp v2.1 — Suite Exhaustiva de Integración y Cuadre Contable', () => {
  beforeAll(async () => {
    app = await buildApp();
    await app.ready();

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'auxiliar', password: process.env.SEED_AUXILIAR_PASSWORD || 'auxiliar123' },
    });
    expect(loginRes.statusCode).toBe(200);
    token = loginRes.json().token;
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('1. Seguridad JWT: desactivar usuario invalida inmediatamente su sesión activa', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/usuarios',
      headers: { authorization: `Bearer ${token}` },
      payload: { username: 'temp_audit', nombre: 'Temporal', password: 'Password123!' },
    });
    expect(createRes.statusCode).toBe(201);
    const tempId = createRes.json().item.id;

    const tempLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'temp_audit', password: 'Password123!' },
    });
    const tempToken = tempLogin.json().token;

    await app.inject({
      method: 'PATCH',
      url: `/api/usuarios/${tempId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { activo: false },
    });

    const blocked = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${tempToken}` },
    });
    expect(blocked.statusCode).toBe(401);
  });

  it('2. Catálogo 1-clic (14 refs 50/65Kg), Terceros Multi-Rol e Inicialización con Dry-Run y Patrimonio Sellado', async () => {
    const varsRes = await app.inject({
      method: 'GET',
      url: '/api/productos/variedades',
      headers: { authorization: `Bearer ${token}` },
    });
    const capira = varsRes.json().items.find((v: { nombre: string }) => v.nombre === 'Capira');
    const genRes = await app.inject({
      method: 'POST',
      url: `/api/productos/variedades/${capira.id}/generar-referencias`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(genRes.statusCode).toBe(201);
    expect(genRes.json().totalCreadas).toBe(14);

    // Dry-run detecta código inexistente
    const badVal = await app.inject({
      method: 'POST',
      url: '/api/inicializacion/validar',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaCorteInicial: '2026-11-20',
        inventarioInicial: [{ productoCodigo: 'NO_EXISTE', stockBultos: 5, valorUnitario: 100000 }],
      },
    });
    expect(badVal.statusCode).toBe(200);
    expect(badVal.json().valido).toBe(false);

    // Inicialización completa con Terceros, Inventario, CxC, CxP, Préstamos POR_COBRAR y POR_PAGAR, y Caja Dual
    const initPayload = {
      fechaCorteInicial: '2026-11-20',
      origen: 'MANUAL',
      cajaEfectivoInicial: 5000000,
      cajaTransfInicial: 2000000,
      terceros: [
        { codigo: '20001', nombre: 'LARGA VIDA', esCliente: true, esProveedor: true, esLavadero: false, esTransportador: false, esSocioPrestamista: false },
        { codigo: '20002', nombre: 'LAVADERO NORTE', esCliente: false, esProveedor: false, esLavadero: true, esTransportador: false, esSocioPrestamista: false },
        { codigo: '20003', nombre: 'LAVADERO SUR', esCliente: false, esProveedor: false, esLavadero: true, esTransportador: true, esSocioPrestamista: false },
        { codigo: '20004', nombre: 'SOCIO PRINCIPAL', esCliente: false, esProveedor: false, esLavadero: false, esTransportador: false, esSocioPrestamista: true },
        { codigo: '20005', nombre: 'CLIENTE MOROSO', esCliente: true, esProveedor: false, esLavadero: false, esTransportador: false, esSocioPrestamista: false },
      ],
      inventarioInicial: [
        { productoCodigo: '0003', stockBultos: 10, valorUnitario: 150000 }, // 1,500,000
      ],
      cxcIniciales: [{ terceroCodigo: '20001', montoPendiente: 600000 }],
      cxpIniciales: [{ terceroCodigo: '20001', montoPendiente: 400000 }],
      prestamosIniciales: [
        { terceroCodigo: '20004', tipo: 'POR_PAGAR', saldoCapital: 1000000 },
        { terceroCodigo: '20005', tipo: 'POR_COBRAR', saldoCapital: 300000 },
      ],
    };

    const valOk = await app.inject({
      method: 'POST',
      url: '/api/inicializacion/validar',
      headers: { authorization: `Bearer ${token}` },
      payload: initPayload,
    });
    expect(valOk.json().valido).toBe(true);
    // Patrimonio = CxC(600k) + PrCobrar(300k) + Inv(1.5M) + Caja(7M) - CxP(400k) - PrPagar(1M) = 8,000,000
    expect(valOk.json().resumen.patrimonioEstimado).toBe('8000000.00');

    const initRes = await app.inject({
      method: 'POST',
      url: '/api/inicializacion/ejecutar',
      headers: { authorization: `Bearer ${token}` },
      payload: initPayload,
    });
    expect(initRes.statusCode).toBe(201);
    expect(Number(initRes.json().lote.patrimonioInicialSellado)).toBe(8000000);

    // Marcar 20005 como BLOQUEADO para prueba posterior
    const moroso = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20005' } });
    await app.inject({
      method: 'PATCH',
      url: `/api/terceros/${moroso.id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nivelRiesgo: 'BLOQUEADO' },
    });
  });

  it('3. Viaje (PP) con 2 tramos, 2 lavaderos (50/65Kg), flete, descargue, 5 obligaciones y suma exacta marca X', async () => {
    const pPrimera50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0001' } });
    const pTronco50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0003' } });
    const pMedio65 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0006' } });
    const prov = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20001' } });
    const lav1 = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20002' } });
    const lav2 = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20003' } });
    const generico = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '44444' } });

    const res = await app.inject({
      method: 'POST',
      url: '/api/viajes',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        variedadId: pTronco50.variedadId,
        proveedorId: prov.id,
        modalidadPapa: 'CREDITO',
        bultosTramo1: 15,
        precioTramo1: 100000, // 1,500,000
        bultosTramo2: 5,
        precioTramo2: 110000, // 550,000 => papa = 2,050,000
        lavadero1Id: lav1.id,
        modalidadLav1: 'CREDITO',
        lav1Bultos50: 14,
        lav1Tarifa50: 4500, // 63,000
        lavadero2Id: lav2.id,
        modalidadLav2: 'CREDITO',
        lav2Bultos65: 5,
        lav2Tarifa65: 3200, // 16,000
        transportadorId: lav2.id,
        modalidadFlete: 'CONTADO',
        medioPagoFlete: 'EFECTIVO',
        totalFlete: 80000,
        terceroDescargueId: generico.id,
        modalidadDescargue: 'CONTADO',
        medioPagoDescargue: 'EFECTIVO',
        tarifaDescargue: 500, // 20 * 500 = 10,000
        // Gran Total = 2,050,000 + 63,000 + 16,000 + 80,000 + 10,000 = 2,219,000
        detalles: [
          { productoId: pPrimera50.id, cantidadBultos: 7, marcaAbsorcionX: true, precioBase: 0 },
          { productoId: pTronco50.id, cantidadBultos: 7, marcaAbsorcionX: true, precioBase: 0 },
          { productoId: pMedio65.id, cantidadBultos: 5, marcaAbsorcionX: false, precioBase: 55000 }, // 275,000
        ],
      },
    });
    expect(res.statusCode).toBe(201);
    const viaje = res.json().item;
    expect(Number(viaje.granTotalViaje)).toBe(2219000);
    expect(viaje.obligaciones).toHaveLength(5);
    expect(Number(viaje.mermaLavadoBultos)).toBe(1);

    const sumaAsignada = viaje.detalles.reduce(
      (s: number, d: { subtotalAsignado: string }) => s + Number(d.subtotalAsignado),
      0
    );
    expect(Math.round(sumaAsignada * 100)).toBe(221900000);
  });

  it('4. Compra Directa + Reclasificación (+/-) + Merma + Bloqueo Stock Negativo', async () => {
    const pPrimera50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0001' } });
    const pTronco50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0003' } });
    const prov = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20001' } });

    const cdRes = await app.inject({
      method: 'POST',
      url: '/api/compras/directas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        terceroId: prov.id,
        modalidad: 'CREDITO',
        detalles: [{ productoId: pTronco50.id, cantidadBultos: 3, modoPrecio: 'TOTAL', valor: 400000 }],
      },
    });
    expect(cdRes.statusCode).toBe(201);

    // Reclasificación con merma (-2 Tronco -> +1.5 Primera = -0.5 merma)
    const recRes = await app.inject({
      method: 'POST',
      url: '/api/inventario/reclasificaciones',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        motivo: 'Pudrición en selección de bodega',
        detalles: [
          { productoId: pTronco50.id, deltaBultos: -2 },
          { productoId: pPrimera50.id, deltaBultos: 1.5 },
        ],
      },
    });
    expect(recRes.statusCode).toBe(201);
    expect(recRes.json().item.tipoResultado).toBe('MERMA_BODEGA');

    // Bloqueo stock negativo
    const badStock = await app.inject({
      method: 'POST',
      url: '/api/inventario/reclasificaciones',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        motivo: 'Intento negativo',
        detalles: [{ productoId: pPrimera50.id, deltaBultos: -999 }],
      },
    });
    expect(badStock.statusCode).toBe(400);
  });

  it('5. Planilla de Cuaderno (cero centavos basura, bloqueo BLOQUEADO, devolución DV) + Tesorería FIFO + Anti-Sobrepago + Cruce CR + Préstamo', async () => {
    const pTronco50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0003' } });
    const pPrimera50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0001' } });
    const largaVida = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20001' } });
    const moroso = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20005' } });
    const socio = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20004' } });

    // Bloqueo cliente BLOQUEADO en crédito
    const blkRes = await app.inject({
      method: 'POST',
      url: '/api/ventas/lote',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        renglones: [
          { productoId: pTronco50.id, cantidadBultos: 1, terceroClienteId: moroso.id, modoPrecio: 'UNITARIO', valor: 170000, modalidad: 'CREDITO', medioPago: 'EFECTIVO' },
        ],
      },
    });
    expect(blkRes.statusCode).toBe(403);

    // Planilla real con 3 bultos por $100.000 + 1.5 bultos por $173.000 (agrupados para LARGA VIDA) + Mostrador Contado
    const loteRes = await app.inject({
      method: 'POST',
      url: '/api/ventas/lote',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        agruparMostrador: true,
        agruparPorCliente: true,
        renglones: [
          { productoId: pTronco50.id, cantidadBultos: 3, terceroClienteId: largaVida.id, modoPrecio: 'TOTAL', valor: 100000, modalidad: 'CREDITO', medioPago: 'EFECTIVO' },
          { productoId: pPrimera50.id, cantidadBultos: 1.5, terceroClienteId: largaVida.id, modoPrecio: 'TOTAL', valor: 173000, modalidad: 'CREDITO', medioPago: 'EFECTIVO' },
          { productoId: pTronco50.id, cantidadBultos: 2, terceroClienteId: null, modoPrecio: 'UNITARIO', valor: 180000, modalidad: 'CONTADO', medioPago: 'TRANSFERENCIA' },
        ],
      },
    });
    expect(loteRes.statusCode).toBe(201);
    expect(loteRes.json().totalFacturas).toBe(2);
    const factLarga = loteRes.json().items.find((v: { terceroClienteId: number }) => v.terceroClienteId === largaVida.id);
    expect(Number(factLarga.total)).toBe(273000); // Exacto al peso!

    // Devolución parcial de 0.5 bultos de Primera
    const detPrimera = factLarga.detalles.find((d: { productoId: number }) => d.productoId === pPrimera50.id);
    const devRes = await app.inject({
      method: 'POST',
      url: '/api/ventas/devoluciones',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        ventaId: factLarga.id,
        motivo: 'Bulto golpeado',
        detalles: [{ detalleVentaId: detPrimera.id, cantidadBultos: 0.5 }],
      },
    });
    expect(devRes.statusCode).toBe(201);

    // Anti-sobrepago en Tesorería
    const overPay = await app.inject({
      method: 'POST',
      url: '/api/tesoreria/abonos-clientes',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        terceroClienteId: largaVida.id,
        montoRecibido: 99999999,
        medioPago: 'EFECTIVO',
      },
    });
    expect(overPay.statusCode).toBe(400);

    // Tesorería en lote (RC con descuento pronto pago + CE con descuento + Gasto Operativo)
    const tesRes = await app.inject({
      method: 'POST',
      url: '/api/tesoreria/lote',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        abonosClientes: [{ terceroClienteId: largaVida.id, montoRecibido: 290000, descuentoProntoPago: 10000, medioPago: 'EFECTIVO' }],
        pagosTerceros: [{ terceroId: largaVida.id, montoPagado: 495000, descuentoProntoPago: 5000, medioPago: 'TRANSFERENCIA' }],
        movimientosManuales: [
          { tipo: 'EGRESO', medioPago: 'EFECTIVO', categoria: 'GASTO_OPERATIVO', subcategoria: 'Pasada / Peajes', monto: 20000, descripcion: 'Pasada camión' },
        ],
      },
    });
    expect(tesRes.statusCode).toBe(201);

    // Cruce CxC vs CxP sin Caja
    const cruceRes = await app.inject({
      method: 'POST',
      url: '/api/cruces',
      headers: { authorization: `Bearer ${token}` },
      payload: { fechaOperativa: '2026-11-21', terceroId: largaVida.id, montoCruzar: 150000 },
    });
    expect(cruceRes.statusCode).toBe(201);

    // Abono a Préstamo POR_PAGAR con capital + intereses
    const pr = await prisma.prestamo.findFirstOrThrow({ where: { terceroId: socio.id, tipo: 'POR_PAGAR' } });
    const abPrRes = await app.inject({
      method: 'POST',
      url: `/api/prestamos/${pr.id}/abonos`,
      headers: { authorization: `Bearer ${token}` },
      payload: { fechaOperativa: '2026-11-21', abonoCapital: 200000, montoIntereses: 15000, medioPago: 'EFECTIVO' },
    });
    expect(abPrRes.statusCode).toBe(201);
  });

  it('6. Cierre Diario con Faltante + Día 2 + Reapertura en Cascada Día 1 + BALANCE/PYG == $0.00 + CorteGanancia', async () => {
    const j21Pre = (await app.inject({ method: 'GET', url: '/api/caja/jornada/2026-11-21', headers: { authorization: `Bearer ${token}` } })).json().jornada;
    const espEf21 = Number(j21Pre.saldoEsperadoEfectivo);
    const espTr21 = Number(j21Pre.saldoEsperadoTransf);

    // Cerrar Día 21 con faltante de $10,000 en efectivo
    const close21 = await app.inject({
      method: 'POST',
      url: '/api/caja/jornada/2026-11-21/cerrar',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        saldoRealEfectivo: espEf21 - 10000,
        saldoRealTransf: espTr21,
        observacionesCierre: 'Faltante menor de vueltos',
        guardarFotoInventario: true,
      },
    });
    expect(close21.statusCode).toBe(200);
    expect(Number(close21.json().jornada.diferenciaEfectivo)).toBe(-10000);

    // Verificar BALANCE y PYG exactos 20 -> 21
    const bal21 = (await app.inject({ method: 'GET', url: '/api/balance?fechaInicial=2026-11-20&fechaFinal=2026-11-21', headers: { authorization: `Bearer ${token}` } })).json();
    expect(bal21.balance.cuadreBultos.estado).toBe('CUADRADO');
    expect(Number(bal21.balance.cuadreBultos.mermasRegistradasBultos)).toBe(0.5);
    expect(bal21.pyg.estado).toBe('CUADRADO');
    expect(Number(bal21.pyg.diferenciaContable)).toBe(0);

    // Operaciones Día 22: venta contado + cierre Día 22
    const pPrimera50 = await prisma.producto.findUniqueOrThrow({ where: { codigo: '0001' } });
    await app.inject({
      method: 'POST',
      url: '/api/ventas/lote',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-22',
        renglones: [{ productoId: pPrimera50.id, cantidadBultos: 4, terceroClienteId: null, modoPrecio: 'UNITARIO', valor: 195000, modalidad: 'CONTADO', medioPago: 'EFECTIVO' }],
      },
    });

    const j22Pre = (await app.inject({ method: 'GET', url: '/api/caja/jornada/2026-11-22', headers: { authorization: `Bearer ${token}` } })).json().jornada;
    await app.inject({
      method: 'POST',
      url: '/api/caja/jornada/2026-11-22/cerrar',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        saldoRealEfectivo: Number(j22Pre.saldoEsperadoEfectivo),
        saldoRealTransf: Number(j22Pre.saldoEsperadoTransf),
        guardarFotoInventario: true,
      },
    });

    // REABRIR DÍA 21 -> insertar gasto olvidado de $5,000 -> re-cerrar Día 21 -> comprobar cascada en Día 22 y PYG $0.00!
    const reopen21 = await app.inject({
      method: 'POST',
      url: '/api/caja/jornada/2026-11-21/reabrir',
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Gasto de cafetería olvidado en cuaderno del día 21' },
    });
    expect(reopen21.statusCode).toBe(200);

    await app.inject({
      method: 'POST',
      url: '/api/tesoreria/movimientos-manuales',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-21',
        tipo: 'EGRESO',
        medioPago: 'EFECTIVO',
        categoria: 'GASTO_OPERATIVO',
        subcategoria: 'Cafetería',
        monto: 5000,
        descripcion: 'Tinto bodega olvidado',
      },
    });

    const reclose21 = await app.inject({
      method: 'POST',
      url: '/api/caja/jornada/2026-11-21/cerrar',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        saldoRealEfectivo: espEf21 - 15000,
        saldoRealTransf: espTr21,
        observacionesCierre: 'Re-cierre día 21 tras incluir cafetería',
        guardarFotoInventario: true,
      },
    });
    expect(reclose21.statusCode).toBe(200);

    // Verificar BALANCE y PYG 20 -> 22 SIGUEN CUADRADOS AL PESO ($0.00)!
    const bal22 = (await app.inject({ method: 'GET', url: '/api/balance?fechaInicial=2026-11-20&fechaFinal=2026-11-22', headers: { authorization: `Bearer ${token}` } })).json();
    expect(bal22.balance.cuadreBultos.estado).toBe('CUADRADO');
    expect(bal22.pyg.estado).toBe('CUADRADO');
    expect(Number(bal22.pyg.diferenciaContable)).toBe(0);

    // Corte de Ganancias (CG) a Socio Principal
    const socio = await prisma.tercero.findUniqueOrThrow({ where: { codigo: '20004' } });
    const cgRes = await app.inject({
      method: 'POST',
      url: '/api/balance/cortes-ganancias',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaInicial: '2026-11-20',
        fechaFinal: '2026-11-22',
        terceroSocioId: socio.id,
        montoTrasladar: 100000,
        utilidadBrutaCalc: Number(bal22.balance.utilidadBruta),
        gastosCalculados: Number(bal22.balance.gastosNetos),
        utilidadNetaCalc: Number(bal22.balance.utilidadNeta),
      },
    });
    expect(cgRes.statusCode).toBe(201);

    const balPostCorte = (await app.inject({ method: 'GET', url: '/api/balance?fechaInicial=2026-11-20&fechaFinal=2026-11-22', headers: { authorization: `Bearer ${token}` } })).json();
    expect(balPostCorte.pyg.estado).toBe('CUADRADO');
    expect(Number(balPostCorte.pyg.diferenciaContable)).toBe(0);

    // Prueba de bloqueo al anular una venta de día cerrado sin especificar modoCajaCerrada
    const ventaCerrada = await prisma.venta.findFirstOrThrow({
      where: { fechaOperativa: new Date('2026-11-22T00:00:00.000Z'), estado: 'ACTIVO' },
    });
    const blkAnular = await app.inject({
      method: 'POST',
      url: `/api/ventas/${ventaCerrada.id}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Prueba bloqueo jornada cerrada', modoCajaCerrada: 'BLOQUEAR' },
    });
    expect(blkAnular.statusCode).toBe(409);
  });

  it('7. IA Cuaderno (BYOK cifrado + defensa anti-alucinación de IDs) + 8 PDFs Media Carta + Exportación Excel/CSV', async () => {
    await app.inject({
      method: 'PATCH',
      url: '/api/configuracion',
      headers: { authorization: `Bearer ${token}` },
      payload: { iaActiva: true, iaProveedor: 'GEMINI', iaModelo: 'gemini-2.5-flash', iaApiKeyPlain: 'AIzaTestKeySecret' },
    });

    const mockFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    lineas: [
                      {
                        cantidadBultos: 1.5,
                        productoId: 999999, // ID alucinado que debe ser anulado por el guard
                        textoProductoDetectado: 'Capira Tronco',
                        terceroClienteId: null,
                        textoClienteDetectado: 'Mostrador',
                        modoPrecio: 'TOTAL',
                        valorMonetario: 173000,
                        modalidad: 'CONTADO',
                        medioPago: 'EFECTIVO',
                        confianza: 'ALTA',
                        observacionIa: null,
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    } as Response);

    const boundary = '----PapAppBoundaryV2';
    const payload = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="cuaderno.jpg"\r\nContent-Type: image/jpeg\r\n\r\nFAKEIMG\r\n--${boundary}--\r\n`
    );

    const iaRes = await app.inject({
      method: 'POST',
      url: '/api/ventas/transcribir-cuaderno',
      headers: { authorization: `Bearer ${token}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload,
    });
    expect(iaRes.statusCode).toBe(200);
    expect(iaRes.json().lineas[0].productoId).toBeNull();
    expect(iaRes.json().lineas[0].confianza).toBe('BAJA');
    mockFetch.mockRestore();

    // Verificar los 8 documentos PDF + Excel/CSV
    const [v, vj, ob, ab, pg, cr, dv, j] = await Promise.all([
      prisma.venta.findFirstOrThrow(),
      prisma.liquidacionViaje.findFirstOrThrow(),
      prisma.obligacionCompra.findFirstOrThrow(),
      prisma.abonoCliente.findFirstOrThrow(),
      prisma.pagoTercero.findFirstOrThrow(),
      prisma.cruceCuentasTercero.findFirstOrThrow(),
      prisma.devolucionVenta.findFirstOrThrow(),
      prisma.jornadaCaja.findFirstOrThrow(),
    ]);

    const pdfTargets = [
      `/api/pdf/venta/${v.id}`,
      `/api/pdf/viaje/${vj.id}`,
      `/api/pdf/obligacion/${ob.id}`,
      `/api/pdf/abono/${ab.id}`,
      `/api/pdf/pago/${pg.id}`,
      `/api/pdf/cruce/${cr.id}`,
      `/api/pdf/devolucion/${dv.id}`,
      `/api/pdf/cierre/${j.id}`,
    ];
    for (const url of pdfTargets) {
      const pdfRes = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
      expect(pdfRes.statusCode).toBe(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
      expect(pdfRes.rawPayload.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    }

    const xlsxRes = await app.inject({
      method: 'GET',
      url: '/api/reportes/exportar/inventario?formato=xlsx',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(xlsxRes.statusCode).toBe(200);
    expect(xlsxRes.rawPayload.length).toBeGreaterThan(100);

    const csvRes = await app.inject({
      method: 'GET',
      url: '/api/reportes/exportar/cartera?formato=csv',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.body).toContain('Factura');
  });
});
