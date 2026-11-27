import { Decimal } from '@prisma/client/runtime/library';
import {
  EstadoOperacion,
  EstadoPrestamo,
  EstadoSesionCaja,
  PrismaClient,
  RolUsuario,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

function crearPrismaEnMemoriaFase4() {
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
    sesionesCaja: new Map<string, any>(),
    movimientosCaja: new Map<string, any>(),
    prestamos: new Map<string, any>(),
    movimientosPrestamo: new Map<string, any>(),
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

  const attachUsuario = (uId: string | null | undefined) => {
    if (!uId) return null;
    const u = state.usuarios.get(uId);
    return u ? { id: u.id, username: u.username, nombre: u.nombre } : null;
  };

  const client: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(client),
    $queryRaw: async () => [{ ok: 1 }],
    $queryRawUnsafe: async (sql: string) => {
      if (sql.includes('consecutivo_cierre_caja')) {
        state.configuracion.consecutivoCierreCaja += 1;
        return [
          {
            prefijo: state.configuracion.prefijoCierreCaja,
            numero: state.configuracion.consecutivoCierreCaja,
          },
        ];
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
    producto: {
      findMany: async () => [],
      groupBy: async () => [],
    },
    cliente: {
      findMany: async () => [],
      groupBy: async () => [],
    },
    proveedor: {
      findMany: async () => [],
    },
    venta: {
      findMany: async () => [],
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
          return {
            ...s,
            abiertaPor: attachUsuario(s.abiertaPorId),
            cerradaPor: attachUsuario(s.cerradaPorId),
          };
        }
        return null;
      },
      findUnique: async ({ where, include }: any) => {
        const s = state.sesionesCaja.get(where.id);
        if (!s) return null;
        const base: any = {
          ...s,
          abiertaPor: attachUsuario(s.abiertaPorId),
          cerradaPor: attachUsuario(s.cerradaPorId),
        };
        if (include?.movimientos) {
          base.movimientos = Array.from(state.movimientosCaja.values())
            .filter((m) => m.sesionCajaId === s.id)
            .map((m) => ({ ...m, usuario: attachUsuario(m.usuarioId) }));
        }
        return base;
      },
      findMany: async () =>
        Array.from(state.sesionesCaja.values()).map((s) => ({
          ...s,
          abiertaPor: attachUsuario(s.abiertaPorId),
          cerradaPor: attachUsuario(s.cerradaPorId),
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
        return { ...nueva, abiertaPor: attachUsuario(nueva.abiertaPorId), cerradaPor: null };
      },
      update: async ({ where, data }: any) => {
        const s = state.sesionesCaja.get(where.id);
        for (const decKey of [
          'totalEntradasEfectivo',
          'totalSalidasEfectivo',
          'saldoEsperadoEfectivo',
          'saldoRealEfectivo',
          'diferenciaEfectivo',
          'totalEntradasTransferencia',
          'totalSalidasTransferencia',
          'saldoEsperadoTransferencia',
          'saldoRealTransferencia',
          'diferenciaTransferencia',
        ]) {
          if (data[decKey] !== undefined) {
            s[decKey] = data[decKey] !== null ? new Decimal(data[decKey]) : null;
          }
        }
        for (const rawKey of [
          'consecutivoCierre',
          'estado',
          'observacionesCierre',
          'fechaCierre',
          'cerradaPorId',
        ]) {
          if (data[rawKey] !== undefined) s[rawKey] = data[rawKey];
        }
        return {
          ...s,
          abiertaPor: attachUsuario(s.abiertaPorId),
          cerradaPor: attachUsuario(s.cerradaPorId),
        };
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
      findUnique: async ({ where }: any) => {
        const m = state.movimientosCaja.get(where.id);
        return m ? { ...m, usuario: attachUsuario(m.usuarioId) } : null;
      },
      findMany: async ({ where }: any = {}) =>
        Array.from(state.movimientosCaja.values())
          .filter((m) => {
            if (where?.sesionCajaId && m.sesionCajaId !== where.sesionCajaId) return false;
            if (where?.origenTipo && m.origenTipo !== where.origenTipo) return false;
            if (where?.origenId && m.origenId !== where.origenId) return false;
            if (where?.estado && m.estado !== where.estado) return false;
            if (where?.naturaleza && typeof where.naturaleza === 'string' && m.naturaleza !== where.naturaleza) {
              return false;
            }
            if (where?.naturaleza?.in && !where.naturaleza.in.includes(m.naturaleza)) {
              return false;
            }
            return true;
          })
          .map((m) => ({ ...m, usuario: attachUsuario(m.usuarioId) })),
      update: async ({ where, data }: any) => {
        const m = state.movimientosCaja.get(where.id);
        Object.assign(m, data);
        return { ...m, usuario: attachUsuario(m.usuarioId) };
      },
    },
    prestamo: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const item = {
          id,
          tipo: data.tipo,
          subtipoTercero: data.subtipoTercero,
          nombreTercero: data.nombreTercero,
          documento: data.documento,
          telefono: data.telefono,
          fechaInicio: ahora(),
          montoPrincipal: new Decimal(data.montoPrincipal),
          saldoCapital: new Decimal(data.saldoCapital),
          estado: data.estado ?? EstadoPrestamo.ACTIVO,
          observaciones: data.observaciones,
          usuarioId: data.usuarioId,
          createdAt: ahora(),
          updatedAt: ahora(),
        };
        state.prestamos.set(id, item);
        return item;
      },
      findUnique: async ({ where }: any) => {
        const p = state.prestamos.get(where.id);
        if (!p) return null;
        const movs = Array.from(state.movimientosPrestamo.values())
          .filter((m) => m.prestamoId === p.id)
          .reverse()
          .map((m) => ({ ...m, usuario: attachUsuario(m.usuarioId) }));
        return {
          ...p,
          usuario: attachUsuario(p.usuarioId),
          movimientos: movs,
        };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const p = await client.prestamo.findUnique({ where });
        if (!p) throw new Error('Préstamo no existe');
        return p;
      },
      findMany: async ({ where }: any = {}) => {
        const lista = Array.from(state.prestamos.values()).filter((p) => {
          if (where?.tipo && p.tipo !== where.tipo) return false;
          if (where?.estado && p.estado !== where.estado) return false;
          return true;
        });
        return Promise.all(
          lista.map((p) => client.prestamo.findUnique({ where: { id: p.id } })),
        );
      },
      update: async ({ where, data }: any) => {
        const p = state.prestamos.get(where.id);
        if (data.saldoCapital !== undefined) p.saldoCapital = new Decimal(data.saldoCapital);
        if (data.estado !== undefined) p.estado = data.estado;
        if (data.observaciones !== undefined) p.observaciones = data.observaciones;
        p.updatedAt = ahora();
        return client.prestamo.findUnique({ where });
      },
    },
    movimientoPrestamo: {
      create: async ({ data }: any) => {
        const id = data.id ?? crypto.randomUUID();
        const item = {
          id,
          prestamoId: data.prestamoId,
          fecha: ahora(),
          fechaOperativa: data.fechaOperativa,
          tipoMovimiento: data.tipoMovimiento,
          montoTotal: new Decimal(data.montoTotal),
          abonoCapital: new Decimal(data.abonoCapital),
          montoIntereses: new Decimal(data.montoIntereses),
          medioPago: data.medioPago,
          movimientoCajaId: data.movimientoCajaId ?? null,
          observaciones: data.observaciones ?? null,
          usuarioId: data.usuarioId,
        };
        state.movimientosPrestamo.set(id, item);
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
    _state: state,
  };

  return client as PrismaClient & { _state: typeof state };
}

describe('PapApp Fase 4 — Gastos Operativos, Préstamos (Capital vs. Intereses) y Cierre Diario CC', () => {
  const mockPrisma = crearPrismaEnMemoriaFase4();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let token = '';

  beforeAll(async () => {
    app = await buildApp({ prismaClient: mockPrisma, logger: false });
    await app.ready();

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'auxiliar', password: 'auxiliar123' },
    });
    token = loginRes.json().token;

    // Abrir sesión inicial Día 1: Efectivo $1.000.000, Transferencias $2.000.000
    await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-26',
        saldoInicialEfectivo: 1000000,
        saldoInicialTransferencia: 2000000,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('Registra y anula Gastos/Ingresos Operativos manuales bloqueando categorías inválidas como "Descuento"', async () => {
    // 1. Prohibir "Descuento" como categoría física de Caja (Spec §14.4 Nota)
    const descInvalido = await app.inject({
      method: 'POST',
      url: '/api/caja/movimientos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        tipo: 'EGRESO',
        categoria: 'Descuento',
        medioPago: 'EFECTIVO',
        monto: 20000,
      },
    });
    expect(descInvalido.statusCode).toBe(400);

    // 2. Registrar Gasto Operativo válido en Efectivo ($150.000)
    const gastoRes = await app.inject({
      method: 'POST',
      url: '/api/caja/movimientos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        tipo: 'EGRESO',
        categoria: 'Costales y Empaques',
        medioPago: 'EFECTIVO',
        monto: 150000,
        observaciones: 'Compra de empaques en plaza',
      },
    });
    expect(gastoRes.statusCode).toBe(201);
    expect(gastoRes.json().movimiento.naturaleza).toBe('GASTO_OPERATIVO');

    // 3. Registrar un segundo gasto erróneo ($50.000) y anularlo enseguida
    const errorGasto = await app.inject({
      method: 'POST',
      url: '/api/caja/movimientos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        tipo: 'EGRESO',
        categoria: 'Propina',
        medioPago: 'EFECTIVO',
        monto: 50000,
      },
    });
    const errorMovId = errorGasto.json().movimiento.id;

    const anularRes = await app.inject({
      method: 'POST',
      url: `/api/caja/movimientos/${errorMovId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Monto digitado por error' },
    });
    expect(anularRes.statusCode).toBe(200);
    expect(anularRes.json().movimiento.estado).toBe('ANULADA');

    // Efectivo esperado: 1.000.000 - 150.000 = 850.000 (los $50.000 anulados no inflan salidas)
    const cajaRes = await app.inject({
      method: 'GET',
      url: '/api/caja/sesion-actual',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(cajaRes.json().sesionAbierta.saldoEsperadoEfectivo).toBe(850000);
    expect(cajaRes.json().sesionAbierta.totalSalidasEfectivo).toBe(150000);
  });

  it('Gestiona Préstamos POR_COBRAR y POR_PAGAR (EXTERNO_SIN_CAJA, Capital vs. Intereses y Reversiones)', async () => {
    // 1. Préstamo POR_COBRAR a Empleado ($200.000 Efectivo) -> Efectivo baja de 850k a 650k
    const valeRes = await app.inject({
      method: 'POST',
      url: '/api/prestamos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        tipo: 'POR_COBRAR',
        subtipoTercero: 'EMPLEADO',
        nombreTercero: 'Pedro Gómez (Cotero)',
        montoPrincipal: 200000,
        medioPagoDesembolso: 'EFECTIVO',
      },
    });
    expect(valeRes.statusCode).toBe(201);
    const valeId = valeRes.json().prestamo.id;
    const movCajaDesembolsoId = valeRes.json().prestamo.movimientos[0].movimientoCajaId;

    // Impedir anular desde Caja un movimiento automático generado por Préstamos
    const intentoDirecto = await app.inject({
      method: 'POST',
      url: `/api/caja/movimientos/${movCajaDesembolsoId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Intento directo no permitido' },
    });
    expect(intentoDirecto.statusCode).toBe(422);
    expect(intentoDirecto.json().error).toBe('CANNOT_ANNUL_AUTOMATIC_CASH_MOVEMENT');

    // Cobrar abono al empleado: $80.000 capital + $5.000 intereses en Efectivo -> Efectivo sube de 650k a 735k
    const cobroVale = await app.inject({
      method: 'POST',
      url: `/api/prestamos/${valeId}/pagos`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        abonoCapital: 80000,
        montoIntereses: 5000,
        medioPago: 'EFECTIVO',
      },
    });
    expect(cobroVale.statusCode).toBe(200);
    expect(cobroVale.json().prestamo.saldoCapital).toBe(120000);
    expect(cobroVale.json().prestamo.totalInteresesAcumulados).toBe(5000);

    // 2. Obligación POR_PAGAR Bancaria recibida como EXTERNO_SIN_CAJA ($500.000) -> NO mueve Caja al crearse
    const bancoRes = await app.inject({
      method: 'POST',
      url: '/api/prestamos',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        tipo: 'POR_PAGAR',
        subtipoTercero: 'BANCO',
        nombreTercero: 'Banco Agrario',
        montoPrincipal: 500000,
        medioPagoDesembolso: 'EXTERNO_SIN_CAJA',
      },
    });
    expect(bancoRes.statusCode).toBe(201);
    const bancoId = bancoRes.json().prestamo.id;

    // Pagar el 100% del capital ($500.000) + $40.000 intereses por TRANSFERENCIA -> Transferencia baja de 2.000.000 a 1.460.000
    const pagoBanco = await app.inject({
      method: 'POST',
      url: `/api/prestamos/${bancoId}/pagos`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        abonoCapital: 500000,
        montoIntereses: 40000,
        medioPago: 'TRANSFERENCIA',
      },
    });
    expect(pagoBanco.statusCode).toBe(200);
    expect(pagoBanco.json().prestamo.estado).toBe('PAGADO');
    expect(pagoBanco.json().prestamo.saldoCapital).toBe(0);
    const cuotaBancoMovId = pagoBanco.json().prestamo.movimientos.find(
      (m: any) => m.tipoMovimiento === 'PAGO_CUOTA',
    ).id;

    // Bloquear anulación del préstamo mientras tenga cuota activa
    const bloqAnular = await app.inject({
      method: 'POST',
      url: `/api/prestamos/${bancoId}/anular`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Intento con cuota activa' },
    });
    expect(bloqAnular.statusCode).toBe(422);
    expect(bloqAnular.json().error).toBe('HAS_ACTIVE_DEPENDENTS');

    // Revertir la cuota bancaria -> restaura saldoCapital a $500.000, estado ACTIVO, y Transferencia vuelve a $2.000.000
    const revCuota = await app.inject({
      method: 'POST',
      url: `/api/prestamos/${bancoId}/movimientos/${cuotaBancoMovId}/revertir`,
      headers: { authorization: `Bearer ${token}` },
      payload: { motivo: 'Error en cuenta bancaria origen' },
    });
    expect(revCuota.statusCode).toBe(200);
    expect(revCuota.json().prestamo.estado).toBe('ACTIVO');
    expect(revCuota.json().prestamo.saldoCapital).toBe(500000);
  });

  it('Ejecuta Cierre Diario de Caja (CC-000001) con arqueo dual, ajustes por diferencia y herencia a Día 2', async () => {
    // Saldos esperados actuales: Efectivo = $735.000, Transferencias = $2.000.000
    // 1. Si declara descuadre sin observación -> rechaza con 422 CLOSING_DIFF_OBSERVATION_REQUIRED
    const cierreSinObs = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/cerrar',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        saldoRealEfectivo: 740000, // Sobrante +5.000
        saldoRealTransferencia: 1998000, // Faltante -2.000
      },
    });
    expect(cierreSinObs.statusCode).toBe(422);
    expect(cierreSinObs.json().error).toBe('CLOSING_DIFF_OBSERVATION_REQUIRED');

    // 2. Cierre válido con observación justificativa
    const cierreOk = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/cerrar',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        saldoRealEfectivo: 740000,
        saldoRealTransferencia: 1998000,
        observacionesCierre: 'Sobrante de monedas en gaveta y comisión bancaria de $2.000',
      },
    });
    expect(cierreOk.statusCode).toBe(200);
    const acta = cierreOk.json().sesion;
    expect(acta.consecutivoCierre).toBe('CC-000001');
    expect(acta.estado).toBe('CERRADA');
    expect(acta.saldoEsperadoEfectivo).toBe(735000);
    expect(acta.saldoRealEfectivo).toBe(740000);
    expect(acta.diferenciaEfectivo).toBe(5000);
    expect(acta.diferenciaTransferencia).toBe(-2000);

    // Verificar creación de los 2 movimientos automáticos AJUSTE_DESCUADRE
    const ajustes = Array.from(mockPrisma._state.movimientosCaja.values()).filter(
      (m) => m.naturaleza === 'AJUSTE_DESCUADRE',
    );
    expect(ajustes).toHaveLength(2);

    // 3. Bloquear reapertura de la fecha ya cerrada (2026-11-26)
    const reabrirCerrada = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: { fechaOperativa: '2026-11-26' },
    });
    expect(reabrirCerrada.statusCode).toBe(409);

    // 4. Abrir Día 2 (2026-11-27) y comprobar herencia exacta de los Saldos Reales Declarados ($740.000 y $1.998.000)
    const dia2Res = await app.inject({
      method: 'POST',
      url: '/api/caja/sesiones/abrir',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fechaOperativa: '2026-11-27',
        saldoInicialEfectivo: 9999999, // Debe ignorarse porque ya existe cierre previo (Spec §14.2)
      },
    });
    expect(dia2Res.statusCode).toBe(201);
    expect(dia2Res.json().sesion.saldoInicialEfectivo).toBe(740000);
    expect(dia2Res.json().sesion.saldoInicialTransferencia).toBe(1998000);
  });
});
