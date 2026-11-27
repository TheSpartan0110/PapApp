import { Decimal } from '@prisma/client/runtime/library';
import { NivelRiesgoCliente, PrismaClient, RolUsuario, TipoProducto } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { resolverRutaSeguraBackup } from '../src/modules/backups/backups.service.js';
import {
  formatearConsecutivo,
  generarSiguienteConsecutivo,
} from '../src/modules/configuracion/configuracion.service.js';

/**
 * Crea un cliente Prisma en memoria transaccional para probar de extremo a extremo
 * el servidor Fastify, middlewares JWT, validaciones Zod, reglas de negocio y auditoría
 * sin depender de un motor externo durante ejecuciones unitarias/CI rápidas.
 */
function crearPrismaEnMemoria() {
  const ahora = () => new Date();

  const state = {
    configuracion: {
      id: 1,
      nombreNegocio: 'Comercializadora PapApp',
      documentoNit: '900123456-1',
      telefono: '3001234567',
      direccion: 'Central Mayorista Bodega 12',
      ciudad: 'Tunja',
      leyendaPdf: 'Soporte interno PapApp',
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
    auditorias: [] as any[],
  };

  const adminId = crypto.randomUUID();
  const auxId = crypto.randomUUID();

  state.usuarios.set(adminId, {
    id: adminId,
    username: 'admin',
    passwordHash: bcrypt.hashSync('admin123', 8),
    nombre: 'Administrador Principal',
    rol: RolUsuario.ADMINISTRADOR,
    activo: true,
    ultimoAcceso: null,
    createdAt: ahora(),
    updatedAt: ahora(),
  });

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
    observaciones: 'Cliente genérico de contado',
    createdAt: ahora(),
    updatedAt: ahora(),
  });

  const client: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(client),
    $queryRaw: async () => [{ '?column?': 1 }],
    $queryRawUnsafe: async (sql: string) => {
      if (sql.includes('consecutivo_venta')) {
        state.configuracion.consecutivoVenta += 1;
        return [
          {
            prefijo: state.configuracion.prefijoVenta,
            numero: state.configuracion.consecutivoVenta,
          },
        ];
      }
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
        if (where.id) {
          const u = state.usuarios.get(where.id);
          return u ? { ...u } : null;
        }
        if (where.username) {
          for (const u of state.usuarios.values()) {
            if (u.username === where.username) return { ...u };
          }
        }
        return null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const found = await client.usuario.findUnique({ where });
        if (!found) throw new Error('Usuario no encontrado');
        return found;
      },
      findMany: async () => Array.from(state.usuarios.values()),
      count: async ({ where }: any = {}) =>
        Array.from(state.usuarios.values()).filter((u) =>
          where?.activo !== undefined ? u.activo === where.activo : true,
        ).length,
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const nuevo = {
          id,
          ...data,
          ultimoAcceso: null,
          createdAt: ahora(),
          updatedAt: ahora(),
        };
        state.usuarios.set(id, nuevo);
        return nuevo;
      },
      update: async ({ where, data }: any) => {
        const actual = state.usuarios.get(where.id);
        Object.assign(actual, data, { updatedAt: ahora() });
        return actual;
      },
    },
    producto: {
      findMany: async ({ where }: any = {}) =>
        Array.from(state.productos.values()).filter((p) => {
          if (where?.activo !== undefined && p.activo !== where.activo) return false;
          if (where?.tipo && p.tipo !== where.tipo) return false;
          return true;
        }),
      findUnique: async ({ where }: any) => state.productos.get(where.id) ?? null,
      count: async () => state.productos.size,
      groupBy: async () => [],
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const nuevo = {
          id,
          nombre: data.nombre,
          variedad: data.variedad,
          tipo: data.tipo,
          pesoBultoKg: new Decimal(data.pesoBultoKg),
          costoReferencia: data.costoReferencia !== null ? new Decimal(data.costoReferencia) : null,
          stockBultos: new Decimal('0.00'),
          costoPromedio: new Decimal('0.00'),
          activo: data.activo ?? true,
          observaciones: data.observaciones ?? null,
          createdAt: ahora(),
          updatedAt: ahora(),
        };
        state.productos.set(id, nuevo);
        return nuevo;
      },
      update: async ({ where, data }: any) => {
        const actual = state.productos.get(where.id);
        if (data.nombre !== undefined) actual.nombre = data.nombre;
        if (data.variedad !== undefined) actual.variedad = data.variedad;
        if (data.tipo !== undefined) actual.tipo = data.tipo;
        if (data.pesoBultoKg !== undefined) actual.pesoBultoKg = new Decimal(data.pesoBultoKg);
        if (data.costoReferencia !== undefined) {
          actual.costoReferencia =
            data.costoReferencia !== null ? new Decimal(data.costoReferencia) : null;
        }
        if (data.activo !== undefined) actual.activo = data.activo;
        if (data.observaciones !== undefined) actual.observaciones = data.observaciones;
        actual.updatedAt = ahora();
        return actual;
      },
    },
    cliente: {
      findMany: async () => Array.from(state.clientes.values()),
      findUnique: async ({ where }: any) => state.clientes.get(where.id) ?? null,
      count: async () => state.clientes.size,
      groupBy: async () => [],
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const nuevo = {
          id,
          ...data,
          cupoCredito: data.cupoCredito !== null ? new Decimal(data.cupoCredito) : null,
          saldoPorCobrar: new Decimal('0.00'),
          createdAt: ahora(),
          updatedAt: ahora(),
        };
        state.clientes.set(id, nuevo);
        return nuevo;
      },
      update: async ({ where, data }: any) => {
        const actual = state.clientes.get(where.id);
        Object.assign(actual, data, {
          cupoCredito:
            data.cupoCredito !== undefined
              ? data.cupoCredito !== null
                ? new Decimal(data.cupoCredito)
                : null
              : actual.cupoCredito,
          updatedAt: ahora(),
        });
        return actual;
      },
    },
    proveedor: {
      findMany: async () => Array.from(state.proveedores.values()),
      findUnique: async ({ where }: any) => state.proveedores.get(where.id) ?? null,
      count: async () => state.proveedores.size,
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const nuevo = {
          id,
          ...data,
          saldoPorPagar: new Decimal('0.00'),
          createdAt: ahora(),
          updatedAt: ahora(),
        };
        state.proveedores.set(id, nuevo);
        return nuevo;
      },
      update: async ({ where, data }: any) => {
        const actual = state.proveedores.get(where.id);
        Object.assign(actual, data, { updatedAt: ahora() });
        return actual;
      },
    },
    auditoria: {
      create: async ({ data }: any) => {
        const usuario = data.usuarioId ? state.usuarios.get(data.usuarioId) ?? null : null;
        const item = {
          id: crypto.randomUUID(),
          fechaHora: ahora(),
          ...data,
          usuario: usuario
            ? { id: usuario.id, username: usuario.username, nombre: usuario.nombre }
            : null,
        };
        state.auditorias.unshift(item);
        return item;
      },
      count: async () => state.auditorias.length,
      findMany: async ({ take = 50, skip = 0 }: any = {}) =>
        state.auditorias.slice(skip, skip + take),
    },
    _ids: { adminId, auxId, mostradorId },
    _state: state,
  };

  return client as PrismaClient & {
    _ids: { adminId: string; auxId: string; mostradorId: string };
    _state: typeof state;
  };
}

describe('PapApp Fase 1 — Integración API, Seguridad, Catálogos y Auditoría', () => {
  const mockPrisma = crearPrismaEnMemoria();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let adminToken = '';
  let auxiliarToken = '';

  beforeAll(async () => {
    app = await buildApp({ prismaClient: mockPrisma, logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health confirma estado ok y zona horaria America/Bogota', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.timezone).toBe('America/Bogota');
    expect(body.database).toBe('connected');
  });

  it('POST /api/auth/login autentica usuarios válidos y audita intentos fallidos', async () => {
    const failRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'wrong' },
    });
    expect(failRes.statusCode).toBe(401);

    const okAdmin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'admin', password: 'admin123' },
    });
    expect(okAdmin.statusCode).toBe(200);
    adminToken = okAdmin.json().token;
    expect(adminToken).toBeTruthy();

    const okAux = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'auxiliar', password: 'auxiliar123' },
    });
    expect(okAux.statusCode).toBe(200);
    auxiliarToken = okAux.json().token;
  });

  it('Revoca de inmediato el acceso de un token JWT cuando el usuario pasa a inactivo (Spec §5.2)', async () => {
    // 1. Verificar que auxiliar puede consultar /api/auth/me antes de ser inactivada
    const meAntes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${auxiliarToken}` },
    });
    expect(meAntes.statusCode).toBe(200);

    // 2. Admin impide auto-desactivarse a sí mismo
    const autoOff = await app.inject({
      method: 'PATCH',
      url: `/api/usuarios/${mockPrisma._ids.adminId}/estado`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { activo: false, motivo: 'Prueba auto bloqueo' },
    });
    expect(autoOff.statusCode).toBe(422);

    // 3. Admin inactiva a auxiliar
    const inactivarRes = await app.inject({
      method: 'PATCH',
      url: `/api/usuarios/${mockPrisma._ids.auxId}/estado`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { activo: false, motivo: 'Fin de turno temporal' },
    });
    expect(inactivarRes.statusCode).toBe(200);

    // 4. Token ya emitido de auxiliar es rechazado inmediatamente con 401
    const meDespues = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${auxiliarToken}` },
    });
    expect(meDespues.statusCode).toBe(401);
  });

  it('Gestiona Productos con precisión Decimal, conversión Kg y auditoría automática', async () => {
    const crearRes = await app.inject({
      method: 'POST',
      url: '/api/productos',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        nombre: 'Pastusa Menuda',
        variedad: 'Pastusa',
        tipo: TipoProducto.SUBPRODUCTO,
        pesoBultoKg: 50,
        costoReferencia: 38500.5,
        observaciones: 'Subproducto pastusa limpia',
      },
    });

    expect(crearRes.statusCode).toBe(201);
    const prod = crearRes.json().producto;
    expect(prod.pesoBultoKg).toBe(50);
    expect(prod.costoReferencia).toBe(38500.5);
    expect(prod.stockBultos).toBe(0);
    expect(prod.stockKgInformativo).toBe(0);

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/productos',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().items).toHaveLength(1);
  });

  it('Protege al Cliente Mostrador contra inactivación o bloqueo y crea clientes normales', async () => {
    const mostradorId = mockPrisma._ids.mostradorId;

    const inactivarMostrador = await app.inject({
      method: 'PATCH',
      url: `/api/clientes/${mostradorId}/estado`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { activo: false, motivo: 'Intento indebido' },
    });
    expect(inactivarMostrador.statusCode).toBe(422);

    const bloquearMostrador = await app.inject({
      method: 'PUT',
      url: `/api/clientes/${mostradorId}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        nombre: 'Otro Nombre',
        nivelRiesgo: 'BLOQUEADO',
        diasPlazoDefecto: 30,
      },
    });
    expect(bloquearMostrador.statusCode).toBe(422);

    const crearCliente = await app.inject({
      method: 'POST',
      url: '/api/clientes',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        nombre: 'Autoservicio El Rosal',
        documento: '901555888-2',
        telefono: '3115556677',
        nivelRiesgo: 'RESTRINGIDO',
        diasPlazoDefecto: 15,
        cupoCredito: 2500000,
      },
    });
    expect(crearCliente.statusCode).toBe(201);
    expect(crearCliente.json().cliente.cupoCredito).toBe(2500000);
  });

  it('Crea Proveedores y registra todos los eventos en Auditoría sin exponer hashes de contraseña', async () => {
    const provRes = await app.inject({
      method: 'POST',
      url: '/api/proveedores',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        nombre: 'Finca San Isidro',
        documento: '74123456',
        ubicacion: 'Ventaquemada, Boyacá',
      },
    });
    expect(provRes.statusCode).toBe(201);

    const auditRes = await app.inject({
      method: 'GET',
      url: '/api/auditoria',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(auditRes.statusCode).toBe(200);
    const body = auditRes.json();
    expect(body.items.length).toBeGreaterThanOrEqual(5);

    const serializado = JSON.stringify(body.items);
    expect(serializado).not.toContain('passwordHash');
    expect(serializado).not.toContain('$2a$');
    expect(serializado).not.toContain('$2b$');
  });

  it('Genera consecutivos legibles incrementales y bloquea path traversal en backups', async () => {
    expect(formatearConsecutivo('fv', 1)).toBe('FV-000001');
    const c1 = await generarSiguienteConsecutivo(mockPrisma, 'VENTA');
    const c2 = await generarSiguienteConsecutivo(mockPrisma, 'VENTA');
    const cl1 = await generarSiguienteConsecutivo(mockPrisma, 'CLASIFICACION');
    expect(c1).toBe('FV-000001');
    expect(c2).toBe('FV-000002');
    expect(cl1).toBe('CL-000001');

    expect(() => resolverRutaSeguraBackup('../.env')).toThrow();
    expect(() => resolverRutaSeguraBackup('archivo_invalido.exe')).toThrow();
  });
});
