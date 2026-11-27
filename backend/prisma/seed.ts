import 'dotenv/config';
import { PrismaClient, TipoProducto, NivelRiesgoCliente, RolUsuario } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const nombreNegocio = process.env.SEED_NEGOCIO_NOMBRE || 'Comercializadora PapApp';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'admin123';
  const auxiliarPassword = process.env.SEED_AUXILIAR_PASSWORD || 'auxiliar123';

  // 1. Configuración única del negocio
  await prisma.configuracion.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      nombreNegocio,
      ciudad: 'Colombia',
      leyendaPdf: 'Documento interno operativo generado por PapApp (No equivale a factura electrónica DIAN).',
      prefijoVenta: 'FV',
      prefijoCompra: 'CP',
      prefijoAbono: 'RC',
      prefijoPagoProveedor: 'CE',
      prefijoDevolucion: 'DV',
      prefijoCierreCaja: 'CC',
      prefijoClasificacion: 'CL',
      backupAutomaticoActivo: true,
      horaBackupAutomatico: '20:00',
      diasRetencionBackups: 30,
    },
  });

  // 2. Usuarios nominativos iniciales (Rol único ADMINISTRADOR en v1.x)
  const adminHash = await bcrypt.hash(adminPassword, 10);
  const auxiliarHash = await bcrypt.hash(auxiliarPassword, 10);

  await prisma.usuario.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: adminHash,
      nombre: 'Administrador Principal',
      rol: RolUsuario.ADMINISTRADOR,
      activo: true,
    },
  });

  await prisma.usuario.upsert({
    where: { username: 'auxiliar' },
    update: {},
    create: {
      username: 'auxiliar',
      passwordHash: auxiliarHash,
      nombre: 'Auxiliar Contable y Operativa',
      rol: RolUsuario.ADMINISTRADOR,
      activo: true,
    },
  });

  // 3. Catálogo inicial de productos (Spec §6.2)
  const productosIniciales = [
    {
      nombre: 'Capira Sucia (Sin Clasificar)',
      variedad: 'Capira',
      tipo: TipoProducto.SUCIA,
      pesoBultoKg: 50,
      costoReferencia: null,
      observaciones: 'Papa bruta sin seleccionar para proceso de lavado y clasificación.',
    },
    {
      nombre: 'Capira Primera',
      variedad: 'Capira',
      tipo: TipoProducto.CLASIFICADA,
      pesoBultoKg: 50,
      costoReferencia: null,
      observaciones: 'Producto principal seleccionado de primera calidad.',
    },
    {
      nombre: 'Capira Tronco',
      variedad: 'Capira',
      tipo: TipoProducto.CLASIFICADA,
      pesoBultoKg: 50,
      costoReferencia: null,
      observaciones: 'Clasificación comercial tamaño grande / tronco.',
    },
    {
      nombre: 'Capira Medio Pollo',
      variedad: 'Capira',
      tipo: TipoProducto.CLASIFICADA,
      pesoBultoKg: 50,
      costoReferencia: null,
      observaciones: 'Clasificación comercial intermedia.',
    },
    {
      nombre: 'Capira Menuda',
      variedad: 'Capira',
      tipo: TipoProducto.SUBPRODUCTO,
      pesoBultoKg: 50,
      costoReferencia: 45000,
      observaciones: 'Subproducto derivado de clasificación.',
    },
    {
      nombre: 'Capira Peladora',
      variedad: 'Capira',
      tipo: TipoProducto.SUBPRODUCTO,
      pesoBultoKg: 50,
      costoReferencia: 40000,
      observaciones: 'Subproducto para pelado industrial/comercial.',
    },
    {
      nombre: 'Capira Rechazo',
      variedad: 'Capira',
      tipo: TipoProducto.SUBPRODUCTO,
      pesoBultoKg: 50,
      costoReferencia: 25000,
      observaciones: 'Subproducto de rechazo comercial.',
    },
    {
      nombre: 'Capira Sobras',
      variedad: 'Capira',
      tipo: TipoProducto.SUBPRODUCTO,
      pesoBultoKg: 50,
      costoReferencia: 15000,
      observaciones: 'Subproducto residual de selección.',
    },
  ];

  for (const prod of productosIniciales) {
    await prisma.producto.upsert({
      where: { nombre: prod.nombre },
      update: {},
      create: {
        nombre: prod.nombre,
        variedad: prod.variedad,
        tipo: prod.tipo,
        pesoBultoKg: prod.pesoBultoKg,
        costoReferencia: prod.costoReferencia,
        observaciones: prod.observaciones,
        activo: true,
      },
    });
  }

  // 4. Cliente Mostrador protegido para ventas rápidas de contado
  const existenteMostrador = await prisma.cliente.findFirst({
    where: { esMostrador: true },
  });

  if (!existenteMostrador) {
    await prisma.cliente.create({
      data: {
        nombre: 'Cliente Mostrador',
        documento: '222222222222',
        esMostrador: true,
        nivelRiesgo: NivelRiesgoCliente.EXCELENTE,
        diasPlazoDefecto: 0,
        activo: true,
        observaciones: 'Cliente genérico del sistema exclusivo para ventas rápidas de contado.',
      },
    });
  }

  console.log('[Seed] Datos iniciales de PapApp verificados correctamente.');
}

main()
  .catch((err) => {
    console.error('[Seed] Error inicializando base de datos:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
