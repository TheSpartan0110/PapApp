import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const negocioNombre = process.env.SEED_NEGOCIO_NOMBRE || 'Comercializadora PapApp';
  const adminPass = process.env.SEED_ADMIN_PASSWORD || 'admin123';
  const auxPass = process.env.SEED_AUXILIAR_PASSWORD || 'auxiliar123';

  await prisma.configuracion.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      nombreNegocio: negocioNombre,
      tarifaLavada50Kg: 4500,
      tarifaLavada65Kg: 3200,
      tarifaDescargueBulto: 500,
      modoMilesDefecto: true,
      inicializado: false,
      diccionarioAliasCuaderno: {
        pri: 'Primera',
        tr: 'Tronco',
        mp: 'Medio Pollo',
        men: 'Menuda',
        pel: 'Peladora',
        rec: 'Rechazo',
        sob: 'Sobras',
        cap: 'Capira',
        nev: 'Nevada',
        roj: 'Roja',
        pur: 'Puracé',
      },
    },
  });

  const adminHash = await bcrypt.hash(adminPass, 10);
  await prisma.usuario.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: adminHash,
      nombre: 'Administrador Principal',
      rol: 'ADMINISTRADOR',
      activo: true,
    },
  });

  const auxHash = await bcrypt.hash(auxPass, 10);
  await prisma.usuario.upsert({
    where: { username: 'auxiliar' },
    update: {},
    create: {
      username: 'auxiliar',
      passwordHash: auxHash,
      nombre: 'Auxiliar Contable',
      rol: 'ADMINISTRADOR',
      activo: true,
    },
  });

  await prisma.tercero.upsert({
    where: { codigo: '44444' },
    update: {},
    create: {
      codigo: '44444',
      nombre: 'GENERICO CAJA / MOSTRADOR',
      esCliente: true,
      esGenericoCaja: true,
      nivelRiesgo: 'BLOQUEADO',
      diasPlazoDefecto: 0,
      activo: true,
      observaciones: 'Tercero reservado para ventas de contado sin cliente nominal y gastos menores de caja.',
    },
  });

  const variedadesBase = ['Capira', 'Nevada', 'Roja', 'Puracé', 'Otra'];
  for (let i = 0; i < variedadesBase.length; i++) {
    await prisma.variedadPapa.upsert({
      where: { nombre: variedadesBase[i] },
      update: {},
      create: {
        nombre: variedadesBase[i],
        orden: i + 1,
        activa: true,
      },
    });
  }

  console.log('[PapApp Seed] Base v2.1 inicializada limpiamente.');
}

main()
  .catch((e) => {
    console.error('[PapApp Seed Error]', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
