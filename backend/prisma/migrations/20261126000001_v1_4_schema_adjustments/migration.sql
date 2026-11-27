-- AlterTable: configuracion (prefijo y consecutivo para ClasificacionInventario)
ALTER TABLE "configuracion"
  ADD COLUMN "prefijo_clasificacion" TEXT NOT NULL DEFAULT 'CL',
  ADD COLUMN "consecutivo_clasificacion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable: compras (fecha_operativa + control pagado por rubro capitalizable)
ALTER TABLE "compras"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "costo_lavada_pagado" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN "costo_flete_pagado" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN "costo_descargue_pagado" DECIMAL(14,2) NOT NULL DEFAULT 0.00;

ALTER TABLE "compras"
  ADD CONSTRAINT "chk_compras_lavada_pagado"
    CHECK ("costo_lavada_pagado" >= 0 AND "costo_lavada_pagado" <= "costo_lavada"),
  ADD CONSTRAINT "chk_compras_flete_pagado"
    CHECK ("costo_flete_pagado" >= 0 AND "costo_flete_pagado" <= "costo_flete"),
  ADD CONSTRAINT "chk_compras_descargue_pagado"
    CHECK ("costo_descargue_pagado" >= 0 AND "costo_descargue_pagado" <= "costo_descargue");

-- AlterTable: fecha_operativa en operaciones monetarias
ALTER TABLE "pagos_proveedor"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "ventas"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "devoluciones_venta"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "abonos_cliente"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "movimientos_caja"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "rubro_costo_compra" TEXT;

ALTER TABLE "movimientos_prestamo"
  ADD COLUMN "fecha_operativa" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable: clasificaciones_inventario (consecutivo legible)
ALTER TABLE "clasificaciones_inventario"
  ADD COLUMN "consecutivo" TEXT NOT NULL;

CREATE UNIQUE INDEX "clasificaciones_inventario_consecutivo_key"
  ON "clasificaciones_inventario"("consecutivo");
