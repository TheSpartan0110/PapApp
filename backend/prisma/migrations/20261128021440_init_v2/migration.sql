-- CreateEnum
CREATE TYPE "RolUsuario" AS ENUM ('ADMINISTRADOR');

-- CreateEnum
CREATE TYPE "NivelRiesgo" AS ENUM ('EXCELENTE', 'BUENO', 'REGULAR', 'RESTRINGIDO', 'BLOQUEADO');

-- CreateEnum
CREATE TYPE "ModalidadPago" AS ENUM ('CONTADO', 'CREDITO');

-- CreateEnum
CREATE TYPE "MedioPago" AS ENUM ('EFECTIVO', 'TRANSFERENCIA');

-- CreateEnum
CREATE TYPE "ModoPrecio" AS ENUM ('UNITARIO', 'TOTAL');

-- CreateEnum
CREATE TYPE "OrigenObligacionCompra" AS ENUM ('VIAJE_PAPA', 'VIAJE_LAVADA', 'VIAJE_FLETE', 'VIAJE_DESCARGUE', 'COMPRA_DIRECTA', 'CORTE_GANANCIA', 'SALDO_INICIAL');

-- CreateEnum
CREATE TYPE "EstadoDocumento" AS ENUM ('ACTIVO', 'ANULADO');

-- CreateEnum
CREATE TYPE "OrigenCapturaVenta" AS ENUM ('PLANILLA_CUADERNO', 'IA_CUADERNO', 'INDIVIDUAL', 'SALDO_INICIAL');

-- CreateEnum
CREATE TYPE "TipoResultadoReclasificacion" AS ENUM ('RECLASIFICACION_PURA', 'MERMA_BODEGA', 'AJUSTE_POSITIVO');

-- CreateEnum
CREATE TYPE "TipoMovimientoKardex" AS ENUM ('ENTRADA_VIAJE', 'ENTRADA_COMPRA', 'SALIDA_VENTA', 'ENTRADA_DEVOLUCION', 'RECLASIFICACION', 'MERMA', 'AJUSTE_INICIAL', 'ANULACION');

-- CreateEnum
CREATE TYPE "EstadoJornadaCaja" AS ENUM ('ABIERTA', 'CERRADA', 'REABIERTA');

-- CreateEnum
CREATE TYPE "TipoMovimientoCaja" AS ENUM ('INGRESO', 'EGRESO');

-- CreateEnum
CREATE TYPE "CategoriaMovimientoCaja" AS ENUM ('VENTA_CONTADO', 'ABONO_INICIAL_VENTA', 'ABONO_CARTERA', 'COMPRA_CONTADO', 'PAGO_TERCERO', 'REEMBOLSO_DEVOLUCION', 'PRESTAMO_OTORGADO', 'COBRO_PRESTAMO', 'PRESTAMO_RECIBIDO', 'PAGO_PRESTAMO', 'GASTO_OPERATIVO', 'OTRO_INGRESO', 'AJUSTE_SOBRANTE', 'AJUSTE_FALTANTE', 'REVERSION');

-- CreateEnum
CREATE TYPE "TipoPrestamo" AS ENUM ('POR_COBRAR', 'POR_PAGAR');

-- CreateEnum
CREATE TYPE "IaProveedor" AS ENUM ('GEMINI', 'OPENAI');

-- CreateTable
CREATE TABLE "configuracion" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "nombre_negocio" TEXT NOT NULL,
    "nit" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "encabezado_pdf" TEXT,
    "tarifa_lavada_50kg" DECIMAL(14,2) NOT NULL DEFAULT 4500,
    "tarifa_lavada_65kg" DECIMAL(14,2) NOT NULL DEFAULT 3200,
    "tarifa_descargue_bulto" DECIMAL(14,2) NOT NULL DEFAULT 500,
    "modo_miles_defecto" BOOLEAN NOT NULL DEFAULT true,
    "tercero_socio_defecto_id" INTEGER,
    "inicializado" BOOLEAN NOT NULL DEFAULT false,
    "prefijo_fv" TEXT NOT NULL DEFAULT 'FV',
    "consecutivo_fv" INTEGER NOT NULL DEFAULT 1,
    "prefijo_pp" TEXT NOT NULL DEFAULT 'PP',
    "consecutivo_pp" INTEGER NOT NULL DEFAULT 1,
    "prefijo_cp" TEXT NOT NULL DEFAULT 'CP',
    "consecutivo_cp" INTEGER NOT NULL DEFAULT 1,
    "prefijo_rc" TEXT NOT NULL DEFAULT 'RC',
    "consecutivo_rc" INTEGER NOT NULL DEFAULT 1,
    "prefijo_ce" TEXT NOT NULL DEFAULT 'CE',
    "consecutivo_ce" INTEGER NOT NULL DEFAULT 1,
    "prefijo_cr" TEXT NOT NULL DEFAULT 'CR',
    "consecutivo_cr" INTEGER NOT NULL DEFAULT 1,
    "prefijo_dv" TEXT NOT NULL DEFAULT 'DV',
    "consecutivo_dv" INTEGER NOT NULL DEFAULT 1,
    "prefijo_ri" TEXT NOT NULL DEFAULT 'RI',
    "consecutivo_ri" INTEGER NOT NULL DEFAULT 1,
    "prefijo_cc" TEXT NOT NULL DEFAULT 'CC',
    "consecutivo_cc" INTEGER NOT NULL DEFAULT 1,
    "prefijo_cg" TEXT NOT NULL DEFAULT 'CG',
    "consecutivo_cg" INTEGER NOT NULL DEFAULT 1,
    "ia_activa" BOOLEAN NOT NULL DEFAULT false,
    "ia_proveedor" "IaProveedor" NOT NULL DEFAULT 'GEMINI',
    "ia_modelo" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    "ia_api_key_cifrada" TEXT,
    "diccionario_alias_cuaderno" JSONB NOT NULL DEFAULT '{}',
    "variedad_defecto_cuaderno_id" INTEGER,
    "peso_defecto_cuaderno_kg" DECIMAL(6,2) NOT NULL DEFAULT 50,
    "backup_hora_cron" TEXT NOT NULL DEFAULT '0 20 * * *',
    "backup_retencion_dias" INTEGER NOT NULL DEFAULT 30,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "rol" "RolUsuario" NOT NULL DEFAULT 'ADMINISTRADOR',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "ultimo_acceso" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" SERIAL NOT NULL,
    "fecha_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario_id" INTEGER,
    "entidad" TEXT NOT NULL,
    "entidad_id" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "valor_anterior" JSONB,
    "valor_nuevo" JSONB,
    "motivo" TEXT,
    "ip_origen" TEXT,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lotes_inicializacion" (
    "id" SERIAL NOT NULL,
    "fecha_corte_inicial" DATE NOT NULL,
    "terceros_importados" INTEGER NOT NULL DEFAULT 0,
    "productos_importados" INTEGER NOT NULL DEFAULT 0,
    "cxc_inicial_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cxp_inicial_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "prestamos_cobrar_inicial" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "prestamos_pagar_inicial" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "inventario_inicial_valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "caja_inicial_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "patrimonio_inicial_sellado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "origen" TEXT NOT NULL DEFAULT 'MANUAL',
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lotes_inicializacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "variedades_papa" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "variedades_papa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "variedad_id" INTEGER NOT NULL,
    "calibre" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "peso_bulto_kg" DECIMAL(6,2) NOT NULL DEFAULT 50,
    "absorbe_por_defecto" BOOLEAN NOT NULL DEFAULT false,
    "stock_bultos" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "valor_unitario_vigente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "terceros" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "documento" TEXT,
    "telefono" TEXT,
    "ubicacion" TEXT,
    "es_cliente" BOOLEAN NOT NULL DEFAULT false,
    "es_proveedor" BOOLEAN NOT NULL DEFAULT false,
    "es_lavadero" BOOLEAN NOT NULL DEFAULT false,
    "es_transportador" BOOLEAN NOT NULL DEFAULT false,
    "es_socio_prestamista" BOOLEAN NOT NULL DEFAULT false,
    "es_generico_caja" BOOLEAN NOT NULL DEFAULT false,
    "nivel_riesgo" "NivelRiesgo" NOT NULL DEFAULT 'BUENO',
    "dias_plazo_defecto" INTEGER NOT NULL DEFAULT 15,
    "cupo_credito" DECIMAL(14,2),
    "saldo_por_cobrar" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_por_pagar" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "terceros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "liquidaciones_viaje" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "variedad_id" INTEGER NOT NULL,
    "proveedor_id" INTEGER NOT NULL,
    "modalidad_papa" "ModalidadPago" NOT NULL,
    "bultos_sucios" DECIMAL(12,2) NOT NULL,
    "bultos_tramo1" DECIMAL(12,2) NOT NULL,
    "precio_tramo1" DECIMAL(14,2) NOT NULL,
    "bultos_tramo2" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "precio_tramo2" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_papa_sucia" DECIMAL(14,2) NOT NULL,
    "lavadero1_id" INTEGER,
    "modalidad_lav1" "ModalidadPago",
    "lav1_bultos_50" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lav1_tarifa_50" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "lav1_bultos_65" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lav1_tarifa_65" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_lavada1" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "lavadero2_id" INTEGER,
    "modalidad_lav2" "ModalidadPago",
    "lav2_bultos_50" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lav2_tarifa_50" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "lav2_bultos_65" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lav2_tarifa_65" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_lavada2" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "transportador_id" INTEGER,
    "modalidad_flete" "ModalidadPago",
    "total_flete" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tercero_descargue_id" INTEGER,
    "modalidad_descargue" "ModalidadPago",
    "tarifa_descargue" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_descargue" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "gran_total_viaje" DECIMAL(14,2) NOT NULL,
    "total_bultos_limpios" DECIMAL(12,2) NOT NULL,
    "merma_lavado_bultos" DECIMAL(12,2) NOT NULL,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "liquidaciones_viaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_liquidacion_viaje" (
    "id" SERIAL NOT NULL,
    "liquidacion_viaje_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "marca_absorcion_x" BOOLEAN NOT NULL DEFAULT false,
    "precio_base" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "costo_unitario_final" DECIMAL(14,4) NOT NULL,
    "subtotal_asignado" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_liquidacion_viaje_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "obligaciones_compra" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "tercero_id" INTEGER NOT NULL,
    "origen" "OrigenObligacionCompra" NOT NULL,
    "liquidacion_viaje_id" INTEGER,
    "modalidad" "ModalidadPago" NOT NULL,
    "fecha_vencimiento" DATE,
    "total" DECIMAL(14,2) NOT NULL,
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_pendiente" DECIMAL(14,2) NOT NULL,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "obligaciones_compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_compra_directa" (
    "id" SERIAL NOT NULL,
    "obligacion_compra_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "modo_precio" "ModoPrecio" NOT NULL DEFAULT 'UNITARIO',
    "precio_unitario_ref" DECIMAL(14,4) NOT NULL,
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_compra_directa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos_terceros" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "tercero_id" INTEGER NOT NULL,
    "monto_pagado" DECIMAL(14,2) NOT NULL,
    "descuento_pronto_pago" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "medio_pago" "MedioPago" NOT NULL,
    "referencia" TEXT,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagos_terceros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aplicaciones_pago_tercero" (
    "id" SERIAL NOT NULL,
    "pago_tercero_id" INTEGER NOT NULL,
    "obligacion_compra_id" INTEGER NOT NULL,
    "monto_aplicado" DECIMAL(14,2) NOT NULL,
    "descuento_aplicado" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "aplicaciones_pago_tercero_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ventas" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "tercero_cliente_id" INTEGER NOT NULL,
    "origen_captura" "OrigenCapturaVenta" NOT NULL DEFAULT 'INDIVIDUAL',
    "vendedor_referencia" TEXT,
    "modalidad" "ModalidadPago" NOT NULL,
    "medio_pago_inicial" "MedioPago",
    "fecha_vencimiento" DATE,
    "total" DECIMAL(14,2) NOT NULL,
    "abono_inicial" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_pendiente" DECIMAL(14,2) NOT NULL,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ventas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_venta" (
    "id" SERIAL NOT NULL,
    "venta_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "cantidad_devuelta" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "modo_precio" "ModoPrecio" NOT NULL DEFAULT 'UNITARIO',
    "precio_unitario_ref" DECIMAL(14,4) NOT NULL,
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "subtotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devoluciones_venta" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "venta_id" INTEGER NOT NULL,
    "total_devuelto" DECIMAL(14,2) NOT NULL,
    "monto_cartera" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "monto_reembolsado_caja" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "medio_pago_reembolso" "MedioPago",
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "motivo" TEXT NOT NULL,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devoluciones_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_devolucion_venta" (
    "id" SERIAL NOT NULL,
    "devolucion_id" INTEGER NOT NULL,
    "detalle_venta_id" INTEGER NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "subtotal_devuelto" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_devolucion_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "abonos_clientes" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "tercero_cliente_id" INTEGER NOT NULL,
    "monto_recibido" DECIMAL(14,2) NOT NULL,
    "descuento_pronto_pago" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "medio_pago" "MedioPago" NOT NULL,
    "referencia" TEXT,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "abonos_clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aplicaciones_abono_cliente" (
    "id" SERIAL NOT NULL,
    "abono_cliente_id" INTEGER NOT NULL,
    "venta_id" INTEGER NOT NULL,
    "monto_aplicado" DECIMAL(14,2) NOT NULL,
    "descuento_aplicado" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "aplicaciones_abono_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cruces_cuentas_tercero" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "tercero_id" INTEGER NOT NULL,
    "monto_cruzado" DECIMAL(14,2) NOT NULL,
    "detalle_cruce" JSONB NOT NULL,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cruces_cuentas_tercero_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reclasificaciones_inventario" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "variedad_id" INTEGER,
    "delta_neto_bultos" DECIMAL(12,2) NOT NULL,
    "tipo_resultado" "TipoResultadoReclasificacion" NOT NULL,
    "motivo" TEXT,
    "observaciones" TEXT,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "motivo_anulacion" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reclasificaciones_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_reclasificacion" (
    "id" SERIAL NOT NULL,
    "reclasificacion_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "delta_bultos" DECIMAL(12,2) NOT NULL,
    "stock_antes" DECIMAL(12,2) NOT NULL,
    "stock_despues" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "detalles_reclasificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id" SERIAL NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "tipo" "TipoMovimientoKardex" NOT NULL,
    "delta_bultos" DECIMAL(12,2) NOT NULL,
    "saldo_resultante" DECIMAL(12,2) NOT NULL,
    "valor_unitario" DECIMAL(14,2),
    "entidad_origen" TEXT NOT NULL,
    "entidad_origen_id" INTEGER NOT NULL,
    "consecutivo_ref" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fotos_inventario" (
    "id" SERIAL NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "total_bultos" DECIMAL(12,2) NOT NULL,
    "valor_total_inventario" DECIMAL(14,2) NOT NULL,
    "es_corte_inicial" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" TEXT,
    "actualizado_por_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fotos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_foto_inventario" (
    "id" SERIAL NOT NULL,
    "foto_inventario_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "stock_bultos" DECIMAL(12,2) NOT NULL,
    "valor_unitario" DECIMAL(14,2) NOT NULL,
    "subtotal_valorizado" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_foto_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jornadas_caja" (
    "id" SERIAL NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "estado" "EstadoJornadaCaja" NOT NULL DEFAULT 'ABIERTA',
    "consecutivo_cierre" TEXT,
    "saldo_inicial_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_inicial_transf" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "entradas_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "entradas_transf" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "salidas_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "salidas_transf" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_esperado_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_esperado_transf" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_real_efectivo" DECIMAL(14,2),
    "saldo_real_transf" DECIMAL(14,2),
    "diferencia_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "diferencia_transf" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "saldo_total_caja" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "observaciones_cierre" TEXT,
    "motivo_reapertura" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "cerrada_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "jornadas_caja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_caja" (
    "id" SERIAL NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "jornada_caja_id" INTEGER NOT NULL,
    "tipo" "TipoMovimientoCaja" NOT NULL,
    "medio_pago" "MedioPago" NOT NULL,
    "categoria" "CategoriaMovimientoCaja" NOT NULL,
    "subcategoria" TEXT,
    "tercero_id" INTEGER,
    "monto" DECIMAL(14,2) NOT NULL,
    "descripcion" TEXT,
    "referencia" TEXT,
    "entidad_origen" TEXT,
    "entidad_origen_id" INTEGER,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_caja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prestamos" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "tipo" "TipoPrestamo" NOT NULL,
    "tercero_id" INTEGER NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "monto_principal" DECIMAL(14,2) NOT NULL,
    "saldo_capital" DECIMAL(14,2) NOT NULL,
    "desembolso_en_caja" BOOLEAN NOT NULL DEFAULT true,
    "medio_pago" "MedioPago",
    "observaciones" TEXT,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prestamos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_prestamo" (
    "id" SERIAL NOT NULL,
    "prestamo_id" INTEGER NOT NULL,
    "fecha_operativa" DATE NOT NULL,
    "tipo" TEXT NOT NULL,
    "abono_capital" DECIMAL(14,2) NOT NULL,
    "monto_intereses" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "medio_pago" "MedioPago",
    "movimiento_caja_id" INTEGER,
    "observaciones" TEXT,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_prestamo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cortes_ganancias" (
    "id" SERIAL NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha_inicial" DATE NOT NULL,
    "fecha_final" DATE NOT NULL,
    "utilidad_bruta_calculada" DECIMAL(14,2) NOT NULL,
    "gastos_calculados" DECIMAL(14,2) NOT NULL,
    "utilidad_neta_calculada" DECIMAL(14,2) NOT NULL,
    "monto_trasladado_cxp" DECIMAL(14,2) NOT NULL,
    "tercero_socio_id" INTEGER NOT NULL,
    "obligacion_compra_id" INTEGER NOT NULL,
    "observaciones" TEXT,
    "estado" "EstadoDocumento" NOT NULL DEFAULT 'ACTIVO',
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cortes_ganancias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_username_key" ON "usuarios"("username");

-- CreateIndex
CREATE INDEX "auditoria_entidad_entidad_id_idx" ON "auditoria"("entidad", "entidad_id");

-- CreateIndex
CREATE INDEX "auditoria_fecha_hora_idx" ON "auditoria"("fecha_hora");

-- CreateIndex
CREATE UNIQUE INDEX "variedades_papa_nombre_key" ON "variedades_papa"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_key" ON "productos"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "productos_nombre_key" ON "productos"("nombre");

-- CreateIndex
CREATE INDEX "productos_variedad_id_idx" ON "productos"("variedad_id");

-- CreateIndex
CREATE UNIQUE INDEX "terceros_codigo_key" ON "terceros"("codigo");

-- CreateIndex
CREATE INDEX "terceros_nombre_idx" ON "terceros"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "liquidaciones_viaje_consecutivo_key" ON "liquidaciones_viaje"("consecutivo");

-- CreateIndex
CREATE INDEX "liquidaciones_viaje_fecha_operativa_idx" ON "liquidaciones_viaje"("fecha_operativa");

-- CreateIndex
CREATE UNIQUE INDEX "obligaciones_compra_consecutivo_key" ON "obligaciones_compra"("consecutivo");

-- CreateIndex
CREATE INDEX "obligaciones_compra_fecha_operativa_idx" ON "obligaciones_compra"("fecha_operativa");

-- CreateIndex
CREATE INDEX "obligaciones_compra_tercero_id_estado_idx" ON "obligaciones_compra"("tercero_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "pagos_terceros_consecutivo_key" ON "pagos_terceros"("consecutivo");

-- CreateIndex
CREATE INDEX "pagos_terceros_fecha_operativa_idx" ON "pagos_terceros"("fecha_operativa");

-- CreateIndex
CREATE INDEX "pagos_terceros_tercero_id_idx" ON "pagos_terceros"("tercero_id");

-- CreateIndex
CREATE UNIQUE INDEX "ventas_consecutivo_key" ON "ventas"("consecutivo");

-- CreateIndex
CREATE INDEX "ventas_fecha_operativa_idx" ON "ventas"("fecha_operativa");

-- CreateIndex
CREATE INDEX "ventas_tercero_cliente_id_estado_idx" ON "ventas"("tercero_cliente_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "devoluciones_venta_consecutivo_key" ON "devoluciones_venta"("consecutivo");

-- CreateIndex
CREATE INDEX "devoluciones_venta_fecha_operativa_idx" ON "devoluciones_venta"("fecha_operativa");

-- CreateIndex
CREATE UNIQUE INDEX "abonos_clientes_consecutivo_key" ON "abonos_clientes"("consecutivo");

-- CreateIndex
CREATE INDEX "abonos_clientes_fecha_operativa_idx" ON "abonos_clientes"("fecha_operativa");

-- CreateIndex
CREATE INDEX "abonos_clientes_tercero_cliente_id_idx" ON "abonos_clientes"("tercero_cliente_id");

-- CreateIndex
CREATE UNIQUE INDEX "cruces_cuentas_tercero_consecutivo_key" ON "cruces_cuentas_tercero"("consecutivo");

-- CreateIndex
CREATE INDEX "cruces_cuentas_tercero_fecha_operativa_idx" ON "cruces_cuentas_tercero"("fecha_operativa");

-- CreateIndex
CREATE INDEX "cruces_cuentas_tercero_tercero_id_idx" ON "cruces_cuentas_tercero"("tercero_id");

-- CreateIndex
CREATE UNIQUE INDEX "reclasificaciones_inventario_consecutivo_key" ON "reclasificaciones_inventario"("consecutivo");

-- CreateIndex
CREATE INDEX "reclasificaciones_inventario_fecha_operativa_idx" ON "reclasificaciones_inventario"("fecha_operativa");

-- CreateIndex
CREATE INDEX "movimientos_inventario_producto_id_fecha_operativa_idx" ON "movimientos_inventario"("producto_id", "fecha_operativa");

-- CreateIndex
CREATE INDEX "movimientos_inventario_entidad_origen_entidad_origen_id_idx" ON "movimientos_inventario"("entidad_origen", "entidad_origen_id");

-- CreateIndex
CREATE UNIQUE INDEX "fotos_inventario_fecha_operativa_key" ON "fotos_inventario"("fecha_operativa");

-- CreateIndex
CREATE UNIQUE INDEX "jornadas_caja_fecha_operativa_key" ON "jornadas_caja"("fecha_operativa");

-- CreateIndex
CREATE UNIQUE INDEX "jornadas_caja_consecutivo_cierre_key" ON "jornadas_caja"("consecutivo_cierre");

-- CreateIndex
CREATE INDEX "movimientos_caja_fecha_operativa_estado_idx" ON "movimientos_caja"("fecha_operativa", "estado");

-- CreateIndex
CREATE INDEX "movimientos_caja_jornada_caja_id_idx" ON "movimientos_caja"("jornada_caja_id");

-- CreateIndex
CREATE UNIQUE INDEX "prestamos_consecutivo_key" ON "prestamos"("consecutivo");

-- CreateIndex
CREATE INDEX "prestamos_tipo_estado_idx" ON "prestamos"("tipo", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "cortes_ganancias_consecutivo_key" ON "cortes_ganancias"("consecutivo");

-- AddForeignKey
ALTER TABLE "configuracion" ADD CONSTRAINT "configuracion_tercero_socio_defecto_id_fkey" FOREIGN KEY ("tercero_socio_defecto_id") REFERENCES "terceros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lotes_inicializacion" ADD CONSTRAINT "lotes_inicializacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_variedad_id_fkey" FOREIGN KEY ("variedad_id") REFERENCES "variedades_papa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_variedad_id_fkey" FOREIGN KEY ("variedad_id") REFERENCES "variedades_papa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_lavadero1_id_fkey" FOREIGN KEY ("lavadero1_id") REFERENCES "terceros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_lavadero2_id_fkey" FOREIGN KEY ("lavadero2_id") REFERENCES "terceros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_transportador_id_fkey" FOREIGN KEY ("transportador_id") REFERENCES "terceros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_tercero_descargue_id_fkey" FOREIGN KEY ("tercero_descargue_id") REFERENCES "terceros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liquidaciones_viaje" ADD CONSTRAINT "liquidaciones_viaje_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_liquidacion_viaje" ADD CONSTRAINT "detalles_liquidacion_viaje_liquidacion_viaje_id_fkey" FOREIGN KEY ("liquidacion_viaje_id") REFERENCES "liquidaciones_viaje"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_liquidacion_viaje" ADD CONSTRAINT "detalles_liquidacion_viaje_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligaciones_compra" ADD CONSTRAINT "obligaciones_compra_tercero_id_fkey" FOREIGN KEY ("tercero_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligaciones_compra" ADD CONSTRAINT "obligaciones_compra_liquidacion_viaje_id_fkey" FOREIGN KEY ("liquidacion_viaje_id") REFERENCES "liquidaciones_viaje"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obligaciones_compra" ADD CONSTRAINT "obligaciones_compra_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_compra_directa" ADD CONSTRAINT "detalles_compra_directa_obligacion_compra_id_fkey" FOREIGN KEY ("obligacion_compra_id") REFERENCES "obligaciones_compra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_compra_directa" ADD CONSTRAINT "detalles_compra_directa_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_terceros" ADD CONSTRAINT "pagos_terceros_tercero_id_fkey" FOREIGN KEY ("tercero_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_terceros" ADD CONSTRAINT "pagos_terceros_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_pago_tercero" ADD CONSTRAINT "aplicaciones_pago_tercero_pago_tercero_id_fkey" FOREIGN KEY ("pago_tercero_id") REFERENCES "pagos_terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_pago_tercero" ADD CONSTRAINT "aplicaciones_pago_tercero_obligacion_compra_id_fkey" FOREIGN KEY ("obligacion_compra_id") REFERENCES "obligaciones_compra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_tercero_cliente_id_fkey" FOREIGN KEY ("tercero_cliente_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_venta" ADD CONSTRAINT "detalles_venta_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "ventas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_venta" ADD CONSTRAINT "detalles_venta_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones_venta" ADD CONSTRAINT "devoluciones_venta_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "ventas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones_venta" ADD CONSTRAINT "devoluciones_venta_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_devolucion_venta" ADD CONSTRAINT "detalles_devolucion_venta_devolucion_id_fkey" FOREIGN KEY ("devolucion_id") REFERENCES "devoluciones_venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_devolucion_venta" ADD CONSTRAINT "detalles_devolucion_venta_detalle_venta_id_fkey" FOREIGN KEY ("detalle_venta_id") REFERENCES "detalles_venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abonos_clientes" ADD CONSTRAINT "abonos_clientes_tercero_cliente_id_fkey" FOREIGN KEY ("tercero_cliente_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abonos_clientes" ADD CONSTRAINT "abonos_clientes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_abono_cliente" ADD CONSTRAINT "aplicaciones_abono_cliente_abono_cliente_id_fkey" FOREIGN KEY ("abono_cliente_id") REFERENCES "abonos_clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_abono_cliente" ADD CONSTRAINT "aplicaciones_abono_cliente_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "ventas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cruces_cuentas_tercero" ADD CONSTRAINT "cruces_cuentas_tercero_tercero_id_fkey" FOREIGN KEY ("tercero_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cruces_cuentas_tercero" ADD CONSTRAINT "cruces_cuentas_tercero_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclasificaciones_inventario" ADD CONSTRAINT "reclasificaciones_inventario_variedad_id_fkey" FOREIGN KEY ("variedad_id") REFERENCES "variedades_papa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclasificaciones_inventario" ADD CONSTRAINT "reclasificaciones_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_reclasificacion" ADD CONSTRAINT "detalles_reclasificacion_reclasificacion_id_fkey" FOREIGN KEY ("reclasificacion_id") REFERENCES "reclasificaciones_inventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_reclasificacion" ADD CONSTRAINT "detalles_reclasificacion_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos_inventario" ADD CONSTRAINT "fotos_inventario_actualizado_por_id_fkey" FOREIGN KEY ("actualizado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_foto_inventario" ADD CONSTRAINT "detalles_foto_inventario_foto_inventario_id_fkey" FOREIGN KEY ("foto_inventario_id") REFERENCES "fotos_inventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_foto_inventario" ADD CONSTRAINT "detalles_foto_inventario_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jornadas_caja" ADD CONSTRAINT "jornadas_caja_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_jornada_caja_id_fkey" FOREIGN KEY ("jornada_caja_id") REFERENCES "jornadas_caja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_tercero_id_fkey" FOREIGN KEY ("tercero_id") REFERENCES "terceros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestamos" ADD CONSTRAINT "prestamos_tercero_id_fkey" FOREIGN KEY ("tercero_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestamos" ADD CONSTRAINT "prestamos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_prestamo" ADD CONSTRAINT "movimientos_prestamo_prestamo_id_fkey" FOREIGN KEY ("prestamo_id") REFERENCES "prestamos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_prestamo" ADD CONSTRAINT "movimientos_prestamo_movimiento_caja_id_fkey" FOREIGN KEY ("movimiento_caja_id") REFERENCES "movimientos_caja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_prestamo" ADD CONSTRAINT "movimientos_prestamo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cortes_ganancias" ADD CONSTRAINT "cortes_ganancias_tercero_socio_id_fkey" FOREIGN KEY ("tercero_socio_id") REFERENCES "terceros"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cortes_ganancias" ADD CONSTRAINT "cortes_ganancias_obligacion_compra_id_fkey" FOREIGN KEY ("obligacion_compra_id") REFERENCES "obligaciones_compra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cortes_ganancias" ADD CONSTRAINT "cortes_ganancias_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- Restricciones CHECK e índices parciales de integridad (PapApp v2.1)
-- ============================================================================
ALTER TABLE "productos" ADD CONSTRAINT "chk_productos_stock_no_negativo" CHECK ("stock_bultos" >= 0);
ALTER TABLE "ventas" ADD CONSTRAINT "chk_ventas_saldo_no_negativo" CHECK ("saldo_pendiente" >= 0);
ALTER TABLE "obligaciones_compra" ADD CONSTRAINT "chk_obligaciones_saldo_no_negativo" CHECK ("saldo_pendiente" >= 0);
ALTER TABLE "prestamos" ADD CONSTRAINT "chk_prestamos_capital_no_negativo" CHECK ("saldo_capital" >= 0);
CREATE UNIQUE INDEX "uq_terceros_unico_generico_caja" ON "terceros" ("es_generico_caja") WHERE "es_generico_caja" = true;
