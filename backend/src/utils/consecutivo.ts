import type { Prisma } from '@prisma/client';
import { AppError } from '../plugins/errorHandler.js';

export type TipoConsecutivo =
  | 'FV'
  | 'PP'
  | 'CP'
  | 'RC'
  | 'CE'
  | 'CR'
  | 'DV'
  | 'RI'
  | 'CC'
  | 'CG';

const MAP_CONSECUTIVO: Record<
  TipoConsecutivo,
  { prefijoField: keyof Prisma.ConfiguracionSelect; numField: keyof Prisma.ConfiguracionSelect }
> = {
  FV: { prefijoField: 'prefijoFv', numField: 'consecutivoFv' },
  PP: { prefijoField: 'prefijoPp', numField: 'consecutivoPp' },
  CP: { prefijoField: 'prefijoCp', numField: 'consecutivoCp' },
  RC: { prefijoField: 'prefijoRc', numField: 'consecutivoRc' },
  CE: { prefijoField: 'prefijoCe', numField: 'consecutivoCe' },
  CR: { prefijoField: 'prefijoCr', numField: 'consecutivoCr' },
  DV: { prefijoField: 'prefijoDv', numField: 'consecutivoDv' },
  RI: { prefijoField: 'prefijoRi', numField: 'consecutivoRi' },
  CC: { prefijoField: 'prefijoCc', numField: 'consecutivoCc' },
  CG: { prefijoField: 'prefijoCg', numField: 'consecutivoCg' },
};

export async function generarConsecutivo(
  tx: Prisma.TransactionClient,
  tipo: TipoConsecutivo
): Promise<string> {
  const map = MAP_CONSECUTIVO[tipo];
  const locked = await tx.$queryRawUnsafe<Array<{ id: number }>>(
    `SELECT id FROM configuracion WHERE id = 1 FOR UPDATE`
  );
  if (!locked.length) {
    throw new AppError('Configuración del sistema no inicializada', 500, 'CONFIG_MISSING');
  }

  const config = await tx.configuracion.findUniqueOrThrow({ where: { id: 1 } });
  const record = config as unknown as Record<string, unknown>;
  const prefijo = String(record[map.prefijoField as string] ?? tipo);
  const actual = Number(record[map.numField as string] ?? 1);

  await tx.configuracion.update({
    where: { id: 1 },
    data: { [map.numField as string]: actual + 1 } as Prisma.ConfiguracionUpdateInput,
  });

  return `${prefijo}-${String(actual).padStart(6, '0')}`;
}
