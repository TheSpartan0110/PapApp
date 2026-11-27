import { Decimal } from '@prisma/client/runtime/library';
import {
  EstadoCompra,
  EstadoOperacion,
  EstadoSesionCaja,
  EstadoVenta,
  NivelRiesgoCliente,
  PrismaClient,
  RolUsuario,
  TipoProducto,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

function crearPrismaEnMemoriaFase3() {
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
    clientes: new Map<string, any>(),
    proveedores: new Map<string, any>(),
    sesionesCaja: new Map<string, any>(),
    movimientosCaja: new Map<string, any>(),
    compras: new Map<string, any>(),
    pagosProveedor: new Map<string, any>(),
    ventas: new Map<string, any>(),
    devolucionesVenta: new Map<string, any>(),
    abonosCliente: new Map<string, any>(),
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

  const mostradorId = crypto.randomUUID();
  state.clientes.set(mostradorId, {
    id: mostradorId,
    nombre: 'Cliente Mostrador',
    documento: '222222222222',
    telefono: null,
    direccion: null,
    esMostrador: true,
    nivelRiesgo: NivelRiesgoCliente.EXCELENTE,
    diasPlazoDefecto: 0,
    cupoCredito: null,
    saldoPorCobrar: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const cliBuenoId = crypto.randomUUID();
  state.clientes.set(cliBuenoId, {
    id: cliBuenoId,
    nombre: 'Restaurante La Cosecha',
    documento: '901222333-1',
    telefono: '3101112233',
    direccion: 'Calle 10',
    esMostrador: false,
    nivelRiesgo: NivelRiesgoCliente.BUENO,
    diasPlazoDefecto: 15,
    cupoCredito: new Decimal('5000000.00'),
    saldoPorCobrar: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const cliRestringidoId = crypto.randomUUID();
  state.clientes.set(cliRestringidoId, {
    id: cliRestringidoId,
    nombre: 'Fruver El Mercado',
    documento: '901444555-2',
    telefono: '3114445566',
    direccion: 'Plaza Sur',
    esMostrador: false,
    nivelRiesgo: NivelRiesgoCliente.RESTRINGIDO,
    diasPlazoDefecto: 8,
    cupoCredito: new Decimal('300000.00'),
    saldoPorCobrar: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const cliBloqueadoId = crypto.randomUUID();
  state.clientes.set(cliBloqueadoId, {
    id: cliBloqueadoId,
    nombre: 'Comercializadora Morosa',
    documento: '800999000-3',
    telefono: null,
    direccion: null,
    esMostrador: false,
    nivelRiesgo: NivelRiesgoCliente.BLOQUEADO,
    diasPlazoDefecto: 0,
    cupoCredito: new Decimal('0.00'),
    saldoPorCobrar: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const provId = crypto.randomUUID();
  state.proveedores.set(provId, {
    id: provId,
    nombre: 'Agroboyacá S.A.S.',
    documento: '900888777-4',
    telefono: '3207778899',
    ubicacion: 'Samacá',
    saldoPorPagar: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const prodPrimeraId = crypto.randomUUID();
  state.productos.set(prodPrimeraId, {
    id: prodPrimeraId,
    nombre: 'Capira Primera',
    variedad: 'Capira',
    tipo: TipoProducto.CLASIFICADA,
    pesoBultoKg: new Decimal('50.00'),
    costoReferencia: null,
    stockBultos: new Decimal('0.00'),
    costoPromedio: new Decimal('0.00'),
    activo: true,
    observaciones: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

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

  const attachCliente = (cId: string) => {
    const c = state.clientes.get(cId);
    return c
      ? {
          id: c.id,
          nombre: c.nombre,
          documento: c.documento,
          esMostrador: c.esMostrador,
          nivelRiesgo: c.nivelRiesgo,
        }
      : null;
  };

  const client: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(client),
    $queryRaw: async () => [{ ok: 1 }],
    $queryRawUnsafe: async (sql: string) => {
      const mapa: Array<[string, keyof typeof state.configuracion, keyof typeof state.configuracion]> = [
        ['consecutivo_venta', 'prefijoVenta', 'consecutivoVenta'],
        ['consecutivo_compra', 'prefijoCompra', 'consecutivoCompra'],
        ['consecutivo_abono', 'prefijoAbono', 'consecutivoAbono'],
        ['consecutivo_pago_proveedor', 'prefijoPagoProveedor', 'consecutivoPagoProveedor'],
        ['consecutivo_devolucion', 'prefijoDevolucion', 'consecutivoDevolucion'],
        ['consecutivo_clasificacion', 'prefijoClasificacion', 'consecutivoClasificacion'],
      ];
      for (const [col, prefKey, numKey] of mapa) {
        if (sql.includes(col)) {
          (state.configuracion[numKey] as number) += 1;
          return [
            {
              prefijo: state.configuracion[prefKey],
              numero: state.configuracion[numKey],
            },
          ];
        }
      }
      throw new Error(`SQL consecutivo no simulado: ${sql}`);
    },
    configuracion: {
      findUnique: async ({ where }: any) => (where.id === 1 ? { ...state.configuracion } : null),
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
      findMany: async () => Array.from(state.clientes.values()),
      findUnique: async ({ where }: any) => state.clientes.get(where.id) ?? null,
      findUniqueOrThrow: async ({ where }: any) => {
        const c = state.clientes.get(where.id);
        if (!c) throw new Error('Cliente no encontrado');
        return c;
      },
      groupBy: async () => [],
      update: async ({ where, data }: any) => {
        const c = state.clientes.get(where.id);
        if (data.saldoPorCobrar !== undefined) {
          c.saldoPorCobrar = new Decimal(data.saldoPorCobrar);
        }
        return { ...c };
      },
    },
    proveedor: {
      findMany: async () => Array.from(state.proveedores.values()),
      findUnique: async ({ where }: any) => state.proveedores.get(where.id) ?? null,
      findUniqueOrThrow: async ({ where }: any) => {
        const p = state.proveedores.get(where.id);
        if (!p) throw new Error('Proveedor no encontrado');
        return p;
      },
      update: async ({ where, data }: any) => {
        const p = state.proveedores.get(where.id);
        if (data.saldoPorPagar !== undefined) {
          p.saldoPorPagar = new Decimal(data.saldoPorPagar);
        }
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
        return { ...p };
      },
    },
    sesionCaja: {
      count: async () => state.sesionesCaja.size,
      findFirst: async ({ where }: any = {}) => {
        const lista = Array.from(state.sesionesCaja.values()).reverse();
        for (const s of lista) {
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
          'estado',
        ]) {
          if (data[k] !== undefined) {
            s[k] = k === 'estado' ? data[k] : new Decimal(data[k]);
          }
        }
        return { ...s };
      },
    },
    movimientoCaja: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const mov = {
          id,
          fecha: ahora(),
          ...data,
          monto: new Decimal(data.monto),
          estado: data.estado ?? EstadoOperacion.ACTIVA,
        };
        state.movimientosCaja.set(id, mov);
        return mov;
      },
      findMany: async ({ where }: any = {}) =>
        Array.from(state.movimientosCaja.values())
          .filter((m) => {
            if (where?.sesionCajaId && m.sesionCajaId !== where.sesionCajaId) return false;
            if (where?.origenTipo && m.origenTipo !== where.origenTipo) return false;
            if (where?.origenId && m.origenId !== where.origenId) return false;
            if (where?.estado && m.estado !== where.estado) return false;
            return true;
          })
          .map((m) => ({ ...m, usuario: attachUsuario(m.usuarioId) })),
      update: async ({ where, data }: any) => {
        const m = state.movimientosCaja.get(where.id);
        Object.assign(m, data);
        return { ...m };
      },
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
          detalles: c.detalles.map((d: any) => ({ ...d, producto: attachProducto(d.productoId) })),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const c = await client.compra.findUnique({ where });
        if (!c) throw new Error('Compra no encontrada');
        return c;
      },
      findMany: async ({ where }: any = {}) =>
        Array.from(state.compras.values()).filter((c) => {
          if (where?.proveedorId && c.proveedorId !== where.proveedorId) return false;
          if (where?.estado && c.estado !== where.estado) return false;
          if (
            where?.saldoPendienteProveedor?.gt !== undefined &&
            Number(c.saldoPendienteProveedor) <= where.saldoPendienteProveedor.gt
          ) {
            return false;
          }
          return true;
        }),
      update: async ({ where, data }: any) => {
        const c = state.compras.get(where.id);
        if (data.saldoPendienteProveedor !== undefined) {
          c.saldoPendienteProveedor = new Decimal(data.saldoPendienteProveedor);
        }
        if (data.estado !== undefined) c.estado = data.estado;
        if (data.observaciones !== undefined) c.observaciones = data.observaciones;
        return client.compra.findUnique({ where });
      },
    },
    pagoProveedor: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const aplicaciones = (data.aplicaciones?.create ?? []).map((a: any) => ({
          id: crypto.randomUUID(),
          pagoProveedorId: id,
          compraId: a.compraId,
          montoAplicado: new Decimal(a.montoAplicado),
        }));
        const item = {
          id,
          consecutivo: data.consecutivo,
          fecha: ahora(),
          fechaOperativa: data.fechaOperativa,
          proveedorId: data.proveedorId,
          montoPagado: new Decimal(data.montoPagado),
          descuentoProntoPago: new Decimal(data.descuentoProntoPago),
          medioPago: data.medioPago,
          referenciaPago: data.referenciaPago,
          saldoAnterior: new Decimal(data.saldoAnterior),
          saldoNuevo: new Decimal(data.saldoNuevo),
          estado: data.estado ?? EstadoOperacion.ACTIVA,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          aplicaciones,
        };
        state.pagosProveedor.set(id, item);
        return item;
      },
      findUnique: async ({ where }: any) => {
        const p = state.pagosProveedor.get(where.id);
        if (!p) return null;
        const prov = state.proveedores.get(p.proveedorId);
        return {
          ...p,
          proveedor: prov ? { id: prov.id, nombre: prov.nombre, documento: prov.documento } : null,
          usuario: attachUsuario(p.usuarioId),
          aplicaciones: p.aplicaciones.map((ap: any) => {
            const comp = state.compras.get(ap.compraId);
            return {
              ...ap,
              compra: comp
                ? { id: comp.id, consecutivo: comp.consecutivo, fechaOperativa: comp.fechaOperativa }
                : null,
            };
          }),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const p = await client.pagoProveedor.findUnique({ where });
        if (!p) throw new Error('PagoProveedor no existe');
        return p;
      },
      update: async ({ where, data }: any) => {
        const p = state.pagosProveedor.get(where.id);
        Object.assign(p, data);
        return client.pagoProveedor.findUnique({ where });
      },
    },
    aplicacionPagoProveedor: {
      count: async ({ where }: any) => {
        let total = 0;
        for (const p of state.pagosProveedor.values()) {
          if (where?.pagoProveedor?.estado && p.estado !== where.pagoProveedor.estado) continue;
          for (const ap of p.aplicaciones) {
            if (where?.compraId && ap.compraId === where.compraId) total += 1;
          }
        }
        return total;
      },
    },
    venta: {
      create: async ({ data }: any) => {
        const id = data.id ?? crypto.randomUUID();
        const detalles = (data.detalles?.create ?? []).map((d: any) => ({
          id: crypto.randomUUID(),
          ventaId: id,
          productoId: d.productoId,
          cantidadBultos: new Decimal(d.cantidadBultos),
          cantidadDevuelta: new Decimal(d.cantidadDevuelta),
          precioUnitario: new Decimal(d.precioUnitario),
          descuento: new Decimal(d.descuento),
          subtotal: new Decimal(d.subtotal),
          costoUnitarioPromedioHistorico: new Decimal(d.costoUnitarioPromedioHistorico),
        }));
        const nueva = {
          id,
          consecutivo: data.consecutivo,
          fecha: ahora(),
          fechaOperativa: data.fechaOperativa,
          clienteId: data.clienteId,
          vendedorReferencia: data.vendedorReferencia,
          modalidadPago: data.modalidadPago,
          medioPagoInicial: data.medioPagoInicial,
          referenciaPago: data.referenciaPago,
          fechaVencimiento: data.fechaVencimiento,
          subtotal: new Decimal(data.subtotal),
          descuentoTotal: new Decimal(data.descuentoTotal),
          total: new Decimal(data.total),
          abonoInicial: new Decimal(data.abonoInicial),
          saldoPendiente: new Decimal(data.saldoPendiente),
          estado: data.estado ?? EstadoVenta.ACTIVA,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          createdAt: ahora(),
          detalles,
        };
        state.ventas.set(id, nueva);
        return nueva;
      },
      findUnique: async ({ where }: any) => {
        const v = state.ventas.get(where.id);
        if (!v) return null;
        return {
          ...v,
          cliente: attachCliente(v.clienteId),
          usuario: attachUsuario(v.usuarioId),
          detalles: v.detalles.map((d: any) => ({ ...d, producto: attachProducto(d.productoId) })),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const v = await client.venta.findUnique({ where });
        if (!v) throw new Error('Venta no existe');
        return v;
      },
      findMany: async ({ where }: any = {}) => {
        const filtradas = Array.from(state.ventas.values()).filter((v) => {
          if (where?.clienteId && v.clienteId !== where.clienteId) return false;
          if (where?.estado?.in && !where.estado.in.includes(v.estado)) return false;
          if (where?.estado?.not && v.estado === where.estado.not) return false;
          if (
            where?.saldoPendiente?.gt !== undefined &&
            Number(v.saldoPendiente) <= where.saldoPendiente.gt
          ) {
            return false;
          }
          if (
            where?.fechaVencimiento?.lt &&
            (!v.fechaVencimiento || v.fechaVencimiento >= where.fechaVencimiento.lt)
          ) {
            return false;
          }
          return true;
        });

        filtradas.sort((a, b) => {
          const va = a.fechaVencimiento ? a.fechaVencimiento.getTime() : Number.MAX_SAFE_INTEGER;
          const vb = b.fechaVencimiento ? b.fechaVencimiento.getTime() : Number.MAX_SAFE_INTEGER;
          return va - vb;
        });

        return Promise.all(
          filtradas.map((v) => client.venta.findUnique({ where: { id: v.id } })),
        );
      },
      update: async ({ where, data }: any) => {
        const v = state.ventas.get(where.id);
        if (data.saldoPendiente !== undefined) v.saldoPendiente = new Decimal(data.saldoPendiente);
        if (data.estado !== undefined) v.estado = data.estado;
        if (data.observaciones !== undefined) v.observaciones = data.observaciones;
        return client.venta.findUnique({ where });
      },
    },
    detalleVenta: {
      update: async ({ where, data }: any) => {
        for (const v of state.ventas.values()) {
          const det = v.detalles.find((d: any) => d.id === where.id);
          if (det) {
            if (data.cantidadDevuelta !== undefined) {
              det.cantidadDevuelta = new Decimal(data.cantidadDevuelta);
            }
            return det;
          }
        }
        throw new Error('DetalleVenta no encontrado');
      },
    },
    devolucionVenta: {
      count: async ({ where }: any) =>
        Array.from(state.devolucionesVenta.values()).filter((dv) => {
          if (where?.ventaId && dv.ventaId !== where.ventaId) return false;
          if (where?.estado && dv.estado !== where.estado) return false;
          return true;
        }).length,
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const detalles = (data.detalles?.create ?? []).map((d: any) => ({
          id: crypto.randomUUID(),
          devolucionVentaId: id,
          detalleVentaId: d.detalleVentaId,
          cantidadBultos: new Decimal(d.cantidadBultos),
          valorUnitarioDevuelto: new Decimal(d.valorUnitarioDevuelto),
          subtotalDevuelto: new Decimal(d.subtotalDevuelto),
          costoUnitarioRestaurado: new Decimal(d.costoUnitarioRestaurado),
        }));
        const item = {
          id,
          consecutivo: data.consecutivo,
          fecha: ahora(),
          fechaOperativa: data.fechaOperativa,
          ventaId: data.ventaId,
          totalDevuelto: new Decimal(data.totalDevuelto),
          montoAplicadoCartera: new Decimal(data.montoAplicadoCartera),
          montoReembolsadoCaja: new Decimal(data.montoReembolsadoCaja),
          medioPagoReembolso: data.medioPagoReembolso,
          estado: data.estado ?? EstadoOperacion.ACTIVA,
          motivo: data.motivo,
          usuarioId: data.usuarioId,
          detalles,
        };
        state.devolucionesVenta.set(id, item);
        return item;
      },
      findUnique: async ({ where }: any) => {
        const dv = state.devolucionesVenta.get(where.id);
        if (!dv) return null;
        const venta = state.ventas.get(dv.ventaId);
        return {
          ...dv,
          venta: venta
            ? {
                id: venta.id,
                consecutivo: venta.consecutivo,
                clienteId: venta.clienteId,
                cliente: attachCliente(venta.clienteId),
              }
            : null,
          usuario: attachUsuario(dv.usuarioId),
          detalles: dv.detalles.map((d: any) => {
            const detOrig = venta?.detalles.find((x: any) => x.id === d.detalleVentaId);
            return {
              ...d,
              detalleVenta: detOrig
                ? { ...detOrig, producto: attachProducto(detOrig.productoId) }
                : null,
            };
          }),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const dv = await client.devolucionVenta.findUnique({ where });
        if (!dv) throw new Error('DevolucionVenta no existe');
        return dv;
      },
      update: async ({ where, data }: any) => {
        const dv = state.devolucionesVenta.get(where.id);
        Object.assign(dv, data);
        return client.devolucionVenta.findUnique({ where });
      },
    },
    abonoCliente: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const aplicaciones = (data.aplicaciones?.create ?? []).map((a: any) => ({
          id: crypto.randomUUID(),
          abonoClienteId: id,
          ventaId: a.ventaId,
          montoAplicado: new Decimal(a.montoAplicado),
        }));
        const item = {
          id,
          consecutivo: data.consecutivo,
          fecha: ahora(),
          fechaOperativa: data.fechaOperativa,
          clienteId: data.clienteId,
          montoRecibido: new Decimal(data.montoRecibido),
          descuentoProntoPago: new Decimal(data.descuentoProntoPago),
          medioPago: data.medioPago,
          referenciaPago: data.referenciaPago,
          saldoAnterior: new Decimal(data.saldoAnterior),
          saldoNuevo: new Decimal(data.saldoNuevo),
          estado: data.estado ?? EstadoOperacion.ACTIVA,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          aplicaciones,
        };
        state.abonosCliente.set(id, item);
        return item;
      },
      findUnique: async ({ where }: any) => {
        const a = state.abonosCliente.get(where.id);
        if (!a) return null;
        return {
          ...a,
          cliente: attachCliente(a.clienteId),
          usuario: attachUsuario(a.usuarioId),
          aplicaciones: a.aplicaciones.map((ap: any) => {
            const ven = state.ventas.get(ap.ventaId);
            return {
              ...ap,
              venta: ven
                ? { id: ven.id, consecutivo: ven.consecutivo, fechaOperativa: ven.fechaOperativa }
                : null,
            };
          }),
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const a = await client.abonoCliente.findUnique({ where });
        if (!a) throw new Error('AbonoCliente no existe');
        return a;
      },
      findMany: async () =>
        Promise.all(
          Array.from(state.abonosCliente.keys()).map((id) =>
            client.abonoCliente.findUnique({ where: { id } }),
          ),
        ),
      update: async ({ where, data }: any) => {
        const a = state.abonosCliente.get(where.id);
        Object.assign(a, data);
        return client.abonoCliente.findUnique({ where });
      },
    },
    aplicacionAbonoCliente: {
      count: async ({ where }: any) => {
        let total = 0;
        for (const a of state.abonosCliente.values()) {
          if (where?.abonoCliente?.estado && a.estado !== where.abonoCliente.estado) continue;
          for (const ap of a.aplicaciones) {
            if (where?.ventaId && ap.ventaId === where.ventaId) total += 1;
          }
        }
        return total;
      },
    },
    movimientoInventario: {
      create: async ({ data }: any) => {
        const item = { id: crypto.randomUUID(), fecha: ahora(), ...data };
        state.movimientosInventario.unshift(item);
        return item;
      },
    },
    auditoria: {
      create: async ({ data }: any) => {
        const a = { id: crypto.randomUUID(), fechaHora: ahora(), ...data };
        state.auditorias.unshift(a);
        return a;
      },
      findMany: async () => state.auditorias,
    },
    _ids: {
      auxId,
      mostradorId,
      cliBuenoId,
      cliRestringidoId,
      cliBloqueadoId,
      provId,
      prodPrimeraId,
    },
    _state: state,
  };

  return client as PrismaClient & {
    _ids: {
      auxId: string;
      mostradorId: string;
      cliBuenoId: string;
      cliRestringidoId: string;
      cliBloqueadoId: string;
      provId: string;
      prodPrimeraId: string;
    };
    _state: typeof state;
  };
}

describe('PapApp Fase 3 — Ventas Ágiles, Riesgo, Devoluciones, Cartera/Pagos FIFO y Anulaciones Seguras', () => {
  const mockPrisma = crearPrismaEnMemoriaFase3();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let token = '';
  let sesionDia1Id = '';
  let compraBaseId = '';
  let ventaMixtaId = '';
  let detalleVentaMixtaId = '';
  let ventaCredito2Id = '';
  let abonoFifoId = '';

  beforeAll(async () => {
    app = await buildApp({ prismaClient: mockPrisma, logger: false });
    await app.ready();

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'auxiliar', password: 'auxiliar123' },
    });
    token = loginRes.json().token;

    // Abrir sesión día 1 y comprar 50 bultos de Capira Primera @ $90.000 a crédito ($4.500.000)
    const sesRes = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-25',
        saldoInicialEfectivo: 1000000,
        saldoInicialTransferencia: 500000,
      },
    });
    sesionDia1Id = sesRes.json().sesion.id;

    const compRes = await app.inject({
      method: 'POST',
      url: '/api/compras',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        proveedorId: mockPrisma._ids.provId,
        modalidadPago: 'CREDITO',
        fechaVencimiento: '2026-12-10',
        detalles: [
          {
            productoId: mockPrisma._ids.prodPrimeraId,
            cantidadBultos: 50,
            precioUnitarioPapa: 90000,
          },
        ],
      },
    });
    compraBaseId = compRes.json().compra.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Valida reglas por Nivel de Riesgo y registra Ventas de Contado, Restringidas y Mixtas', async () => {
    // 1. Cliente Mostrador NO puede comprar a CRÉDITO
    const mostradorCred = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.mostradorId,
        modalidadPago: 'CREDITO',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 2, precioUnitario: 120000 },
        ],
      },
    });
    expect(mostradorCred.statusCode).toBe(422);
    expect(mostradorCred.json().error).toBe('MOSTRADOR_NO_CREDIT');

    // 2. Cliente BLOQUEADO NO puede comprar a CRÉDITO, pero SÍ de CONTADO
    const bloqCred = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliBloqueadoId,
        modalidadPago: 'CREDITO',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 2, precioUnitario: 120000 },
        ],
      },
    });
    expect(bloqCred.statusCode).toBe(422);
    expect(bloqCred.json().error).toBe('CLIENT_CREDIT_BLOCKED');

    const bloqContado = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliBloqueadoId,
        modalidadPago: 'CONTADO',
        medioPagoInicial: 'EFECTIVO',
        vendedorReferencia: 'Piso Bodega',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 2, precioUnitario: 120000 },
        ],
      },
    });
    expect(bloqContado.statusCode).toBe(201);
    expect(bloqContado.json().venta.consecutivo).toBe('FV-000001');
    expect(bloqContado.json().venta.detalles[0].costoUnitarioPromedioHistorico).toBe(90000);

    // 3. Cliente RESTRINGIDO (cupo $300.000) comprando $480.000 a crédito: exige confirmación + motivo
    const restSinConf = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliRestringidoId,
        modalidadPago: 'CREDITO',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 4, precioUnitario: 120000 },
        ],
      },
    });
    expect(restSinConf.statusCode).toBe(422);
    expect(restSinConf.json().error).toBe('RESTRICTED_CLIENT_CONFIRMATION_REQUIRED');

    const restConConf = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliRestringidoId,
        modalidadPago: 'CREDITO',
        confirmacionRiesgo: true,
        motivoExcepcionRiesgo: 'Autorizado telefónicamente por propietario',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 4, precioUnitario: 120000 },
        ],
      },
    });
    expect(restConConf.statusCode).toBe(201);

    // 4. Venta MIXTA a Cliente Bueno: 10 bultos @ $120.000 = $1.200.000, Abono Inicial $400.000 Efectivo, Saldo $800.000
    const mixtaRes = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliBuenoId,
        modalidadPago: 'CREDITO',
        medioPagoInicial: 'EFECTIVO',
        abonoInicial: 400000,
        fechaVencimiento: '2026-12-01',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 10, precioUnitario: 120000 },
        ],
      },
    });
    expect(mixtaRes.statusCode).toBe(201);
    ventaMixtaId = mixtaRes.json().venta.id;
    detalleVentaMixtaId = mixtaRes.json().venta.detalles[0].id;
    expect(mixtaRes.json().venta.saldoPendiente).toBe(800000);

    // Segunda venta a crédito a Cliente Bueno ($600.000, vencimiento posterior) para probar FIFO
    const v2Res = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliBuenoId,
        modalidadPago: 'CREDITO',
        fechaVencimiento: '2026-12-15',
        detalles: [
          { productoId: mockPrisma._ids.prodPrimeraId, cantidadBultos: 5, precioUnitario: 120000 },
        ],
      },
    });
    expect(v2Res.statusCode).toBe(201);
    ventaCredito2Id = v2Res.json().venta.id;
  });

  it('Procesa Devolución de Venta compensando primero Cartera y reembolsando excedente en Caja', async () => {
    // Venta Mixta tiene 10 bultos ($1.200.000) y saldoPendiente = $800.000.
    // Si devuelve 8 bultos ($960.000): aplica $800.000 a cartera (queda en 0) y reembolsa $160.000 en Caja!
    const devRes = await app.inject({
      method: 'POST',
      url: '/api/ventas/devoluciones',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        ventaId: ventaMixtaId,
        medioPagoReembolso: 'EFECTIVO',
        motivo: 'Devolución parcial acordada por humedad en 8 bultos',
        detalles: [{ detalleVentaId: detalleVentaMixtaId, cantidadBultos: 8 }],
      },
    });

    expect(devRes.statusCode).toBe(201);
    const dv = devRes.json().devolucion;
    expect(dv.consecutivo).toBe('DV-000001');
    expect(dv.totalDevuelto).toBe(960000);
    expect(dv.montoAplicadoCartera).toBe(800000);
    expect(dv.montoReembolsadoCaja).toBe(160000);

    // Anular esa devolución para restaurar el saldo de $800.000 y probar luego FIFO con las 2 facturas
    const anularDvRes = await app.inject({
      method: 'POST',
      url: `/api/ventas/devoluciones/${dv.id}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Corrección de prueba para restaurar factura mixta' },
    });
    expect(anularDvRes.statusCode).toBe(200);

    const ventaRestaurada = mockPrisma._state.ventas.get(ventaMixtaId);
    expect(Number(ventaRestaurada.saldoPendiente)).toBe(800000);
    expect(ventaRestaurada.estado).toBe('ACTIVA');
  });

  it('Imputa Abonos de Clientes (RC) y Pagos a Proveedores (CE) por FIFO con descuento pronto pago', async () => {
    // Cliente Bueno debe: Factura 1 ($800.000 vence dic-01) + Factura 2 ($600.000 vence dic-15) = $1.400.000.
    // Abono RC: Recibe $950.000 en TRANSFERENCIA + $50.000 descuento pronto pago = $1.000.000 acreditados.
    // Por FIFO debe cancelar $800.000 de Factura 1 (queda en $0) y $200.000 de Factura 2 (queda en $400.000).
    const rcRes = await app.inject({
      method: 'POST',
      url: '/api/cartera/abonos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        clienteId: mockPrisma._ids.cliBuenoId,
        montoRecibido: 950000,
        descuentoProntoPago: 50000,
        medioPago: 'TRANSFERENCIA',
        modoAplicacion: 'FIFO',
      },
    });
    expect(rcRes.statusCode).toBe(201);
    const abono = rcRes.json().abono;
    abonoFifoId = abono.id;
    expect(abono.consecutivo).toBe('RC-000001');
    expect(abono.saldoAnterior).toBe(1400000);
    expect(abono.saldoNuevo).toBe(400000);
    expect(abono.aplicaciones).toHaveLength(2);

    expect(Number(mockPrisma._state.ventas.get(ventaMixtaId).saldoPendiente)).toBe(0);
    expect(Number(mockPrisma._state.ventas.get(ventaCredito2Id).saldoPendiente)).toBe(400000);

    // Pago a Proveedor CE sobre Compra Base ($4.500.000): paga $1.900.000 + $100.000 descuento = $2.000.000
    const ceRes = await app.inject({
      method: 'POST',
      url: '/api/proveedores/pagos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        proveedorId: mockPrisma._ids.provId,
        montoPagado: 1900000,
        descuentoProntoPago: 100000,
        medioPago: 'TRANSFERENCIA',
        modoAplicacion: 'FIFO',
      },
    });
    expect(ceRes.statusCode).toBe(201);
    expect(ceRes.json().pago.consecutivo).toBe('CE-000001');
    expect(ceRes.json().pago.saldoNuevo).toBe(2500000);
  });

  it('Protege anulaciones con dependientes activos, stock consumido y genera contrapartida si la caja origen cerró', async () => {
    // 1. Bloquear anulación de Venta Mixta porque tiene el Abono RC-000001 activo
    const bloqVenta = await app.inject({
      method: 'POST',
      url: `/api/ventas/${ventaMixtaId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Intento con abono activo' },
    });
    expect(bloqVenta.statusCode).toBe(422);
    expect(bloqVenta.json().error).toBe('HAS_ACTIVE_DEPENDENTS');

    // 2. Bloquear anulación de Compra Base porque tiene PagoProveedor CE-000001 activo
    const bloqCompra = await app.inject({
      method: 'POST',
      url: `/api/compras/${compraBaseId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Intento con pago CE activo' },
    });
    expect(bloqCompra.statusCode).toBe(422);
    expect(bloqCompra.json().error).toBe('HAS_ACTIVE_DEPENDENTS');

    // 3. Simular cierre de Sesión Día 1 y apertura de Sesión Día 2 (Spec §21.2.5)
    await mockPrisma.sesionCaja.update({
      where: { id: sesionDia1Id },
      data: { estado: EstadoSesionCaja.CERRADA },
    });

    const sesDia2Res = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: { fechaOperativa: '2026-11-26' },
    });
    expect(sesDia2Res.statusCode).toBe(201);
    const sesionDia2Id = sesDia2Res.json().sesion.id;

    // 4. Anular RC-000001 (creado en Día 1 ya CERRADO): debe generar EGRESO de reversión ($950.000) en Día 2!
    const anularRc = await app.inject({
      method: 'POST',
      url: `/api/cartera/abonos/${abonoFifoId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Reversión de transferencia rechazada del día anterior' },
    });
    expect(anularRc.statusCode).toBe(200);

    const movsDia2 = Array.from(mockPrisma._state.movimientosCaja.values()).filter(
      (m) => m.sesionCajaId === sesionDia2Id,
    );
    expect(movsDia2).toHaveLength(1);
    expect(movsDia2[0].naturaleza).toBe('REVERSION_ANULACION');
    expect(movsDia2[0].tipo).toBe('EGRESO');
    expect(Number(movsDia2[0].monto)).toBe(950000);

    // 5. Ahora que RC-000001 está anulado, Venta Mixta SÍ puede anularse limpiamente
    const okAnularVenta = await app.inject({
      method: 'POST',
      url: `/api/ventas/${ventaMixtaId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Anulación autorizada tras reversar abono' },
    });
    expect(okAnularVenta.statusCode).toBe(200);
    expect(okAnularVenta.json().venta.estado).toBe('ANULADA');
  });
});
