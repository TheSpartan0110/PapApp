import { Decimal } from '@prisma/client/runtime/library';
import {
  EstadoCompra,
  EstadoOperacion,
  EstadoSesionCaja,
  PrismaClient,
  RolUsuario,
  TipoProducto,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

function crearPrismaEnMemoriaFase2() {
  const ahora = () => new Date();

  const state = {
    configuracion: {
      id: 1,
      nombreNegocio: 'Comercializadora PapApp',
      documentoNit: '900123456-1',
      telefono: '3001234567',
      direccion: 'Central Mayorista',
      ciudad: 'Tunja',
      leyendaPdf: 'Soporte interno',
      prefijoVenta: 'FV',
      consecutivoVenta: 0,
      prefijoCompra: 'CP',
      consecutivoCompra: 0,
      prefijoAbono: 'RC',
      consecutivoAbono: 0,
      prefijoPagoProveedor: 'CE',
      consecutivoPagoProveedor: 0,
      prefijoDevolucion: 'DV',
      consecutivoDevolucion: 0,
      prefijoCierreCaja: 'CC',
      consecutivoCierreCaja: 0,
      prefijoClasificacion: 'CL',
      consecutivoClasificacion: 0,
      backupAutomaticoActivo: true,
      horaBackupAutomatico: '20:00',
      diasRetencionBackups: 30,
      updatedAt: ahora(),
    },
    usuarios: new Map<string, any>(),
    productos: new Map<string, any>(),
    proveedores: new Map<string, any>(),
    sesionesCaja: new Map<string, any>(),
    movimientosCaja: [] as any[],
    compras: new Map<string, any>(),
    clasificaciones: new Map<string, any>(),
    mermas: [] as any[],
    movimientosInventario: [] as any[],
    auditorias: [] as any[],
  };

  const auxId = crypto.randomUUID();
  state.usuarios.set(auxId, {
    id: auxId,
    username: 'auxiliar',
    passwordHash: bcrypt.hashSync('auxiliar123', 8),
    nombre: 'Auxiliar Contable',
    rol: RolUsuario.ADMINISTRADOR,
    activo: true,
    ultimoAcceso: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const provId = crypto.randomUUID();
  state.proveedores.set(provId, {
    id: provId,
    nombre: 'Productores Ventaquemada',
    documento: '800555999-1',
    telefono: '3109998877',
    ubicacion: 'Ventaquemada',
    saldoPorPagar: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  function crearProdSemilla(
    nombre: string,
    tipo: TipoProducto,
    costoRef: string | null = null,
  ): string {
    const id = crypto.randomUUID();
    state.productos.set(id, {
      id,
      nombre,
      variedad: 'Capira',
      tipo,
      pesoBultoKg: new Decimal('50.00'),
      costoReferencia: costoRef !== null ? new Decimal(costoRef) : null,
      stockBultos: new Decimal('0.00'),
      costoPromedio: new Decimal('0.00'),
      activo: true,
      observaciones: null,
      createdAt: ahora(),
      updatedAt: ahora(),
    });
    return id;
  }

  const ids = {
    auxId,
    provId,
    suciaId: crearProdSemilla('Capira Sucia (Sin Clasificar)', TipoProducto.SUCIA),
    primeraId: crearProdSemilla('Capira Primera', TipoProducto.CLASIFICADA),
    troncoId: crearProdSemilla('Capira Tronco', TipoProducto.CLASIFICADA),
    menudaId: crearProdSemilla('Capira Menuda', TipoProducto.SUBPRODUCTO, '45000.00'),
    rechazoId: crearProdSemilla('Capira Rechazo', TipoProducto.SUBPRODUCTO, '25000.00'),
    sobrasId: crearProdSemilla('Capira Sobras', TipoProducto.SUBPRODUCTO, '15000.00'),
    peladoraId: crearProdSemilla('Capira Peladora', TipoProducto.SUBPRODUCTO, '40000.00'),
  };

  const attachUsuario = (uId: string | null | undefined) => {
    if (!uId) return null;
    const u = state.usuarios.get(uId);
    return u ? { id: u.id, username: u.username, nombre: u.nombre } : null;
  };

  const attachProducto = (pId: string) => {
    const p = state.productos.get(pId);
    return p
      ? {
          id: p.id,
          nombre: p.nombre,
          variedad: p.variedad,
          tipo: p.tipo,
          pesoBultoKg: p.pesoBultoKg,
        }
      : null;
  };

  const client: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(client),
    $queryRaw: async () => [{ ok: 1 }],
    $queryRawUnsafe: async (sql: string) => {
      if (sql.includes('consecutivo_compra')) {
        state.configuracion.consecutivoCompra += 1;
        return [
          {
            prefijo: state.configuracion.prefijoCompra,
            numero: state.configuracion.consecutivoCompra,
          },
        ];
      }
      if (sql.includes('consecutivo_clasificacion')) {
        state.configuracion.consecutivoClasificacion += 1;
        return [
          {
            prefijo: state.configuracion.prefijoClasificacion,
            numero: state.configuracion.consecutivoClasificacion,
          },
        ];
      }
      throw new Error(`SQL no simulado: ${sql}`);
    },
    configuracion: {
      findUnique: async ({ where }: any) => (where.id === 1 ? { ...state.configuracion } : null),
      update: async ({ data }: any) => {
        Object.assign(state.configuracion, data, { updatedAt: ahora() });
        return { ...state.configuracion };
      },
    },
    usuario: {
      findUnique: async ({ where }: any) => {
        if (where.id) return state.usuarios.get(where.id) ?? null;
        if (where.username) {
          for (const u of state.usuarios.values()) {
            if (u.username === where.username) return { ...u };
          }
        }
        return null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const u = await client.usuario.findUnique({ where });
        if (!u) throw new Error('Usuario no existe');
        return u;
      },
      count: async () => state.usuarios.size,
      update: async ({ where, data }: any) => {
        const u = state.usuarios.get(where.id);
        Object.assign(u, data);
        return u;
      },
    },
    cliente: {
      count: async () => 1,
      groupBy: async () => [],
    },
    proveedor: {
      findMany: async () => Array.from(state.proveedores.values()),
      findUnique: async ({ where }: any) => state.proveedores.get(where.id) ?? null,
      count: async () => state.proveedores.size,
      update: async ({ where, data }: any) => {
        const p = state.proveedores.get(where.id);
        if (data.saldoPorPagar !== undefined) {
          p.saldoPorPagar = new Decimal(data.saldoPorPagar);
        }
        p.updatedAt = ahora();
        return { ...p };
      },
    },
    producto: {
      findMany: async ({ where }: any = {}) =>
        Array.from(state.productos.values()).filter((p) => {
          if (where?.id?.in && !where.id.in.includes(p.id)) return false;
          if (where?.activo !== undefined && p.activo !== where.activo) return false;
          return true;
        }),
      findUnique: async ({ where }: any) => state.productos.get(where.id) ?? null,
      groupBy: async () => [],
      update: async ({ where, data }: any) => {
        const p = state.productos.get(where.id);
        if (data.stockBultos !== undefined) p.stockBultos = new Decimal(data.stockBultos);
        if (data.costoPromedio !== undefined) p.costoPromedio = new Decimal(data.costoPromedio);
        p.updatedAt = ahora();
        return { ...p };
      },
    },
    sesionCaja: {
      count: async () => state.sesionesCaja.size,
      findFirst: async ({ where }: any = {}) => {
        for (const s of state.sesionesCaja.values()) {
          if (where?.estado && s.estado !== where.estado) continue;
          if (
            where?.fechaOperativa &&
            s.fechaOperativa.toISOString() !== where.fechaOperativa.toISOString()
          ) {
            continue;
          }
          return { ...s, abiertaPor: attachUsuario(s.abiertaPorId), cerradaPor: null };
        }
        return null;
      },
      findUnique: async ({ where }: any) => state.sesionesCaja.get(where.id) ?? null,
      findMany: async () =>
        Array.from(state.sesionesCaja.values()).map((s) => ({
          ...s,
          abiertaPor: attachUsuario(s.abiertaPorId),
          cerradaPor: null,
        })),
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const nueva = {
          id,
          consecutivoCierre: null,
          fechaOperativa: data.fechaOperativa,
          estado: data.estado ?? EstadoSesionCaja.ABIERTA,
          saldoInicialEfectivo: new Decimal(data.saldoInicialEfectivo),
          saldoInicialTransferencia: new Decimal(data.saldoInicialTransferencia),
          totalEntradasEfectivo: new Decimal(data.totalEntradasEfectivo),
          totalSalidasEfectivo: new Decimal(data.totalSalidasEfectivo),
          saldoEsperadoEfectivo: new Decimal(data.saldoEsperadoEfectivo),
          saldoRealEfectivo: null,
          diferenciaEfectivo: null,
          totalEntradasTransferencia: new Decimal(data.totalEntradasTransferencia),
          totalSalidasTransferencia: new Decimal(data.totalSalidasTransferencia),
          saldoEsperadoTransferencia: new Decimal(data.saldoEsperadoTransferencia),
          saldoRealTransferencia: null,
          diferenciaTransferencia: null,
          observacionesApertura: data.observacionesApertura ?? null,
          observacionesCierre: null,
          fechaApertura: ahora(),
          fechaCierre: null,
          abiertaPorId: data.abiertaPorId,
          cerradaPorId: null,
        };
        state.sesionesCaja.set(id, nueva);
        return { ...nueva, abiertaPor: attachUsuario(nueva.abiertaPorId) };
      },
      update: async ({ where, data }: any) => {
        const s = state.sesionesCaja.get(where.id);
        for (const k of [
          'totalEntradasEfectivo',
          'totalSalidasEfectivo',
          'saldoEsperadoEfectivo',
          'totalEntradasTransferencia',
          'totalSalidasTransferencia',
          'saldoEsperadoTransferencia',
        ]) {
          if (data[k] !== undefined) s[k] = new Decimal(data[k]);
        }
        return { ...s };
      },
    },
    movimientoCaja: {
      create: async ({ data }: any) => {
        const mov = {
          id: crypto.randomUUID(),
          fecha: ahora(),
          ...data,
          monto: new Decimal(data.monto),
          estado: data.estado ?? EstadoOperacion.ACTIVA,
        };
        state.movimientosCaja.unshift(mov);
        return mov;
      },
      findMany: async ({ where }: any = {}) =>
        state.movimientosCaja
          .filter((m) => {
            if (where?.sesionCajaId && m.sesionCajaId !== where.sesionCajaId) return false;
            if (where?.origenTipo && m.origenTipo !== where.origenTipo) return false;
            if (where?.origenId && m.origenId !== where.origenId) return false;
            return true;
          })
          .map((m) => ({ ...m, usuario: attachUsuario(m.usuarioId) })),
    },
    compra: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const detalles = (data.detalles?.create ?? []).map((d: any) => ({
          id: crypto.randomUUID(),
          compraId: id,
          productoId: d.productoId,
          cantidadBultos: new Decimal(d.cantidadBultos),
          precioUnitarioPapa: new Decimal(d.precioUnitarioPapa),
          descuento: new Decimal(d.descuento),
          subtotalNetoPapa: new Decimal(d.subtotalNetoPapa),
          costoAdicionalProrrateado: new Decimal(d.costoAdicionalProrrateado),
          costoUnitarioIntegral: new Decimal(d.costoUnitarioIntegral),
        }));
        const nueva = {
          id,
          consecutivo: data.consecutivo,
          fecha: ahora(),
          fechaOperativa: data.fechaOperativa,
          proveedorId: data.proveedorId,
          modalidadPago: data.modalidadPago,
          medioPagoInicial: data.medioPagoInicial,
          fechaVencimiento: data.fechaVencimiento,
          totalBultos: new Decimal(data.totalBultos),
          subtotalPapa: new Decimal(data.subtotalPapa),
          descuentoTotal: new Decimal(data.descuentoTotal),
          totalPapaProveedor: new Decimal(data.totalPapaProveedor),
          costoLavada: new Decimal(data.costoLavada),
          costoLavadaPagado: new Decimal(data.costoLavadaPagado),
          costoFlete: new Decimal(data.costoFlete),
          costoFletePagado: new Decimal(data.costoFletePagado),
          costoDescargue: new Decimal(data.costoDescargue),
          costoDescarguePagado: new Decimal(data.costoDescarguePagado),
          totalCostoIntegral: new Decimal(data.totalCostoIntegral),
          abonoInicialProveedor: new Decimal(data.abonoInicialProveedor),
          saldoPendienteProveedor: new Decimal(data.saldoPendienteProveedor),
          estado: data.estado ?? EstadoCompra.ACTIVA,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          createdAt: ahora(),
          detalles,
        };
        state.compras.set(id, nueva);
        return nueva;
      },
      findUnique: async ({ where }: any) => {
        const c = state.compras.get(where.id);
        if (!c) return null;
        const prov = state.proveedores.get(c.proveedorId);
        return {
          ...c,
          proveedor: prov ? { id: prov.id, nombre: prov.nombre, documento: prov.documento } : null,
          usuario: attachUsuario(c.usuarioId),
          detalles: c.detalles.map((d: any) => ({
            ...d,
            producto: attachProducto(d.productoId),
          })),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const found = await client.compra.findUnique({ where });
        if (!found) throw new Error('Compra no encontrada');
        return found;
      },
      findMany: async () =>
        Promise.all(
          Array.from(state.compras.keys()).map((id) => client.compra.findUnique({ where: { id } })),
        ),
      update: async ({ where, data }: any) => {
        const c = state.compras.get(where.id);
        if (data.costoLavadaPagado !== undefined) {
          c.costoLavadaPagado = new Decimal(data.costoLavadaPagado);
        }
        if (data.costoFletePagado !== undefined) {
          c.costoFletePagado = new Decimal(data.costoFletePagado);
        }
        if (data.costoDescarguePagado !== undefined) {
          c.costoDescarguePagado = new Decimal(data.costoDescarguePagado);
        }
        return client.compra.findUnique({ where });
      },
    },
    clasificacionInventario: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const detalles = (data.detalles?.create ?? []).map((d: any) => ({
          id: crypto.randomUUID(),
          clasificacionId: id,
          productoDestinoId: d.productoDestinoId,
          esPrincipal: d.esPrincipal,
          cantidadBultos: new Decimal(d.cantidadBultos),
          costoUnitarioResultante: new Decimal(d.costoUnitarioResultante),
          costoTotalAsignado: new Decimal(d.costoTotalAsignado),
        }));
        const nueva = {
          id,
          consecutivo: data.consecutivo,
          fecha: ahora(),
          productoOrigenId: data.productoOrigenId,
          cantidadOrigenBultos: new Decimal(data.cantidadOrigenBultos),
          costoUnitarioOrigen: new Decimal(data.costoUnitarioOrigen),
          costoTotalOrigen: new Decimal(data.costoTotalOrigen),
          cantidadPerdidaBultos: new Decimal(data.cantidadPerdidaBultos),
          gastoMermaRemanente: new Decimal(data.gastoMermaRemanente),
          estado: EstadoOperacion.ACTIVA,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          createdAt: ahora(),
          detalles,
        };
        state.clasificaciones.set(id, nueva);
        return nueva;
      },
      findUnique: async ({ where }: any) => {
        const c = state.clasificaciones.get(where.id);
        if (!c) return null;
        return {
          ...c,
          productoOrigen: attachProducto(c.productoOrigenId),
          usuario: attachUsuario(c.usuarioId),
          detalles: c.detalles.map((d: any) => ({
            ...d,
            productoDestino: attachProducto(d.productoDestinoId),
          })),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const found = await client.clasificacionInventario.findUnique({ where });
        if (!found) throw new Error('Clasificación no encontrada');
        return found;
      },
      findMany: async () =>
        Promise.all(
          Array.from(state.clasificaciones.keys()).map((id) =>
            client.clasificacionInventario.findUnique({ where: { id } }),
          ),
        ),
    },
    merma: {
      create: async ({ data }: any) => {
        const item = {
          id: data.id ?? crypto.randomUUID(),
          fecha: ahora(),
          productoId: data.productoId,
          cantidadBultos: new Decimal(data.cantidadBultos),
          costoUnitarioHistorico: new Decimal(data.costoUnitarioHistorico),
          costoTotalMerma: new Decimal(data.costoTotalMerma),
          motivo: data.motivo,
          estado: EstadoOperacion.ACTIVA,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          producto: attachProducto(data.productoId),
          usuario: attachUsuario(data.usuarioId),
        };
        state.mermas.unshift(item);
        return item;
      },
      findMany: async () => state.mermas,
    },
    movimientoInventario: {
      create: async ({ data }: any) => {
        const item = {
          id: crypto.randomUUID(),
          fecha: ahora(),
          productoId: data.productoId,
          tipo: data.tipo,
          cantidadBultos: new Decimal(data.cantidadBultos),
          stockAnterior: new Decimal(data.stockAnterior),
          stockResultante: new Decimal(data.stockResultante),
          costoUnitarioMovimiento: new Decimal(data.costoUnitarioMovimiento),
          costoPromedioResultante: new Decimal(data.costoPromedioResultante),
          origenTipo: data.origenTipo,
          origenId: data.origenId,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
        };
        state.movimientosInventario.unshift(item);
        return item;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const m = state.movimientosInventario.find((x) => x.id === where.id);
        if (!m) throw new Error('MovimientoInventario no encontrado');
        return {
          ...m,
          producto: attachProducto(m.productoId),
          usuario: attachUsuario(m.usuarioId),
        };
      },
      findMany: async ({ where }: any = {}) =>
        state.movimientosInventario
          .filter((m) => (where?.productoId ? m.productoId === where.productoId : true))
          .map((m) => ({
            ...m,
            producto: attachProducto(m.productoId),
            usuario: attachUsuario(m.usuarioId),
          })),
    },
    auditoria: {
      create: async ({ data }: any) => {
        const a = { id: crypto.randomUUID(), fechaHora: ahora(), ...data };
        state.auditorias.unshift(a);
        return a;
      },
      findMany: async () => state.auditorias,
    },
    _ids: ids,
    _state: state,
  };

  return client as PrismaClient & { _ids: typeof ids; _state: typeof state };
}

describe('PapApp Fase 2 — Caja Dual, Compras con Costo Integral, Kardex, Clasificación y Mermas', () => {
  const mockPrisma = crearPrismaEnMemoriaFase2();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let token = '';
  let compraContadoId = '';

  beforeAll(async () => {
    app = await buildApp({ prismaClient: mockPrisma, logger: false });
    await app.ready();

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'auxiliar', password: 'auxiliar123' },
    });
    token = loginRes.json().token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Exige Sesión de Caja ABIERTA antes de comprar y abre jornada dual correctamente', async () => {
    const sinCajaRes = await app.inject({
      method: 'POST',
      url: '/api/compras',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        proveedorId: mockPrisma._ids.provId,
        modalidadPago: 'CONTADO',
        medioPagoInicial: 'EFECTIVO',
        detalles: [
          {
            productoId: mockPrisma._ids.suciaId,
            cantidadBultos: 20,
            precioUnitarioPapa: 80000,
          },
        ],
      },
    });
    expect(sinCajaRes.statusCode).toBe(422);
    expect(sinCajaRes.json().error).toBe('CASH_SESSION_REQUIRED');

    const abrirRes = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-26',
        saldoInicialEfectivo: 2500000,
        saldoInicialTransferencia: 1200000,
        observacionesApertura: 'Apertura inicial bodega',
      },
    });
    expect(abrirRes.statusCode).toBe(201);
    expect(abrirRes.json().sesion.estado).toBe('ABIERTA');
    expect(abrirRes.json().sesion.saldoEsperadoEfectivo).toBe(2500000);

    // Impide segunda sesión abierta simultánea
    const duplicadaRes = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: { fechaOperativa: '2026-11-27' },
    });
    expect(duplicadaRes.statusCode).toBe(409);
  });

  it('Registra Compra de Contado prorrateando Costo Integral y controla pagos diferidos por rubro', async () => {
    // 20 bultos @ $80.000 = $1.600.000 + (Lavada $80k + Flete $100k + Descargue $20k = $200k)
    // Costo Integral = $1.800.000 -> $90.000 / bulto
    const res = await app.inject({
      method: 'POST',
      url: '/api/compras',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        proveedorId: mockPrisma._ids.provId,
        modalidadPago: 'CONTADO',
        medioPagoInicial: 'EFECTIVO',
        costoLavada: 80000,
        costoFlete: 100000,
        costoDescargue: 20000,
        pagosCostosInmediatos: [
          { rubro: 'DESCARGUE', monto: 20000, medioPago: 'EFECTIVO' },
        ],
        detalles: [
          {
            productoId: mockPrisma._ids.suciaId,
            cantidadBultos: 20,
            precioUnitarioPapa: 80000,
            descuento: 0,
          },
        ],
      },
    });

    expect(res.statusCode).toBe(201);
    const compra = res.json().compra;
    compraContadoId = compra.id;
    expect(compra.consecutivo).toBe('CP-000001');
    expect(compra.fechaOperativa).toBe('2026-11-26');
    expect(compra.totalCostoIntegral).toBe(1800000);
    expect(compra.detalles[0].costoUnitarioIntegral).toBe(90000);
    expect(compra.costoDescarguePendiente).toBe(0);
    expect(compra.costoFletePendiente).toBe(100000);

    // Pagar FLETE diferido por TRANSFERENCIA
    const pagoFleteRes = await app.inject({
      method: 'POST',
      url: `/api/compras/${compraContadoId}/costos-adicionales/pagar`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        rubro: 'FLETE',
        monto: 100000,
        medioPago: 'TRANSFERENCIA',
        referenciaPago: 'NEQUI-991',
      },
    });
    expect(pagoFleteRes.statusCode).toBe(200);
    expect(pagoFleteRes.json().compra.costoFletePendiente).toBe(0);
    expect(pagoFleteRes.json().movimientoCaja.naturaleza).toBe('COSTO_CAPITALIZABLE_COMPRA');

    // Impedir doble pago del FLETE ya cancelado
    const doblePagoRes = await app.inject({
      method: 'POST',
      url: `/api/compras/${compraContadoId}/costos-adicionales/pagar`,
      headers: { authorization: `Bearer ${token}` },
      payload: { rubro: 'FLETE', monto: 10000, medioPago: 'EFECTIVO' },
    });
    expect(doblePagoRes.statusCode).toBe(422);
    expect(doblePagoRes.json().error).toBe('CAPITALIZABLE_COST_ALREADY_PAID');

    // Verificar arqueo dual esperado en Caja:
    // Efectivo: 2.500.000 - 1.600.000 (papa) - 20.000 (descargue) = 880.000
    // Transferencia: 1.200.000 - 100.000 (flete) = 1.100.000
    const cajaRes = await app.inject({
      method: 'GET',
      url: '/api/caja/sesion-actual',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(cajaRes.json().sesionAbierta.saldoEsperadoEfectivo).toBe(880000);
    expect(cajaRes.json().sesionAbierta.saldoEsperadoTransferencia).toBe(1100000);
  });

  it('Registra Compra multi-ítem a CRÉDITO con abono inicial y prorrateo por volumen', async () => {
    // 10 bultos Primera @ $100.000 ($1.000.000) + 30 bultos Tronco @ $70.000 ($2.100.000) = 40 bultos ($3.100.000)
    // Flete $160.000 -> $4.000/bulto -> Primera: $104.000/bulto, Tronco: $74.000/bulto
    const res = await app.inject({
      method: 'POST',
      url: '/api/compras',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        proveedorId: mockPrisma._ids.provId,
        modalidadPago: 'CREDITO',
        medioPagoInicial: 'TRANSFERENCIA',
        fechaVencimiento: '2026-12-10',
        abonoInicialProveedor: 500000,
        costoFlete: 160000,
        detalles: [
          {
            productoId: mockPrisma._ids.primeraId,
            cantidadBultos: 10,
            precioUnitarioPapa: 100000,
          },
          {
            productoId: mockPrisma._ids.troncoId,
            cantidadBultos: 30,
            precioUnitarioPapa: 70000,
          },
        ],
      },
    });

    expect(res.statusCode).toBe(201);
    const compra = res.json().compra;
    expect(compra.consecutivo).toBe('CP-000002');
    expect(compra.saldoPendienteProveedor).toBe(2600000);
    expect(compra.detalles[0].costoUnitarioIntegral).toBe(104000);
    expect(compra.detalles[1].costoUnitarioIntegral).toBe(74000);

    const prov = mockPrisma._state.proveedores.get(mockPrisma._ids.provId);
    expect(Number(prov.saldoPorPagar)).toBe(2600000);
  });

  it('Ejecuta Clasificación de Inventario (Spec §9.2) validando balance de masa y absorción de merma', async () => {
    // 1. Rechazar descuadre físico
    const descuadreRes = await app.inject({
      method: 'POST',
      url: '/api/inventario/clasificaciones',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        productoOrigenId: mockPrisma._ids.suciaId,
        cantidadOrigenBultos: 20,
        cantidadPerdidaBultos: 0.2,
        detalles: [
          { productoDestinoId: mockPrisma._ids.primeraId, esPrincipal: true, cantidadBultos: 15 },
        ],
      },
    });
    expect(descuadreRes.statusCode).toBe(422);
    expect(descuadreRes.json().error).toBe('MASS_BALANCE_MISMATCH');

    // 2. Ejemplo exacto Spec §9.2:
    // Origen: 20 bultos Capira Sucia @ $90.000 = $1.800.000
    // Subproductos: 3 Menuda ($45k=$135k) + 1 Rechazo ($25k=$25k) + 0.5 Sobras ($15k=$7.5k) = $167.500
    // Principal: 15 bultos Capira Primera -> absorbe $1.632.500 ($108.833,33 / bulto) + 0.50 pérdida
    const okRes = await app.inject({
      method: 'POST',
      url: '/api/inventario/clasificaciones',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        productoOrigenId: mockPrisma._ids.suciaId,
        cantidadOrigenBultos: 20,
        cantidadPerdidaBultos: 0.5,
        detalles: [
          { productoDestinoId: mockPrisma._ids.primeraId, esPrincipal: true, cantidadBultos: 15 },
          { productoDestinoId: mockPrisma._ids.menudaId, esPrincipal: false, cantidadBultos: 3 },
          { productoDestinoId: mockPrisma._ids.rechazoId, esPrincipal: false, cantidadBultos: 1 },
          { productoDestinoId: mockPrisma._ids.sobrasId, esPrincipal: false, cantidadBultos: 0.5 },
        ],
      },
    });

    expect(okRes.statusCode).toBe(201);
    const clasif = okRes.json().clasificacion;
    expect(clasif.consecutivo).toBe('CL-000001');
    expect(clasif.costoTotalOrigen).toBe(1800000);

    const detPrincipal = clasif.detalles.find((d: any) => d.esPrincipal);
    expect(detPrincipal.costoTotalAsignado).toBe(1632500);
    expect(detPrincipal.costoUnitarioResultante).toBe(108833.33);

    // Capira Sucia quedó en 0.00 bultos; Capira Primera pasó de 10 ($104.000) a 25 bultos ($106.900)
    const sucia = mockPrisma._state.productos.get(mockPrisma._ids.suciaId);
    const primera = mockPrisma._state.productos.get(mockPrisma._ids.primeraId);
    expect(Number(sucia.stockBultos)).toBe(0);
    expect(Number(primera.stockBultos)).toBe(25);
    expect(Number(primera.costoPromedio)).toBe(106900);
  });

  it('Registra Mermas, Ajustes Positivos e impide estrictamente inventario negativo', async () => {
    // Intento de merma mayor al stock disponible (Tronco tiene 30 bultos)
    const excesoRes = await app.inject({
      method: 'POST',
      url: '/api/inventario/mermas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        productoId: mockPrisma._ids.troncoId,
        cantidadBultos: 35,
        motivo: 'DESCOMPOSICION',
      },
    });
    expect(excesoRes.statusCode).toBe(422);
    expect(excesoRes.json().error).toBe('INSUFFICIENT_STOCK');

    // Merma válida de 2 bultos en Tronco (@ $74.000 = $148.000)
    const mermaRes = await app.inject({
      method: 'POST',
      url: '/api/inventario/mermas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        productoId: mockPrisma._ids.troncoId,
        cantidadBultos: 2,
        motivo: 'DESCOMPOSICION',
        observaciones: 'Humedad en bodega',
      },
    });
    expect(mermaRes.statusCode).toBe(201);
    expect(mermaRes.json().merma.costoTotalMerma).toBe(148000);

    const tronco = mockPrisma._state.productos.get(mockPrisma._ids.troncoId);
    expect(Number(tronco.stockBultos)).toBe(28);
    expect(Number(tronco.costoPromedio)).toBe(74000);

    // Ajuste positivo autorizado
    const ajustePosRes = await app.inject({
      method: 'POST',
      url: '/api/inventario/ajustes-positivos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        productoId: mockPrisma._ids.peladoraId,
        cantidadBultos: 4.5,
        costoUnitario: 40000,
        motivo: 'Conteo físico inicial autorizado por gerencia',
      },
    });
    expect(ajustePosRes.statusCode).toBe(201);
    expect(ajustePosRes.json().movimiento.stockResultante).toBe(4.5);
  });
});
