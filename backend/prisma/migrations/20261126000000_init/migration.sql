-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "RolUsuario" AS ENUM ('ADMINISTRADOR');

-- CreateEnum
CREATE TYPE "AccionAuditoria" AS ENUM ('CREAR', 'ACTUALIZAR', 'CAMBIAR_ESTADO', 'ANULAR', 'REVERTIR', 'DEVOLVER', 'ABRIR_CAJA', 'CERRAR_CAJA', 'LOGIN', 'LOGIN_FALLIDO', 'CAMBIAR_PASSWORD', 'BACKUP');

-- CreateEnum
CREATE TYPE "TipoProducto" AS ENUM ('SUCIA', 'CLASIFICADA', 'SUBPRODUCTO');

-- CreateEnum
CREATE TYPE "NivelRiesgoCliente" AS ENUM ('EXCELENTE', 'BUENO', 'REGULAR', 'RESTRINGIDO', 'BLOQUEADO');

-- CreateEnum
CREATE TYPE "ModalidadPago" AS ENUM ('CONTADO', 'CREDITO');

-- CreateEnum
CREATE TYPE "MedioPago" AS ENUM ('EFECTIVO', 'TRANSFERENCIA');

-- CreateEnum
CREATE TYPE "MedioPagoPrestamo" AS ENUM ('EFECTIVO', 'TRANSFERENCIA', 'EXTERNO_SIN_CAJA');

-- CreateEnum
CREATE TYPE "EstadoCompra" AS ENUM ('ACTIVA', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoVenta" AS ENUM ('ACTIVA', 'DEVUELTA_PARCIAL', 'DEVUELTA_TOTAL', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoOperacion" AS ENUM ('ACTIVA', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoMovimientoInventario" AS ENUM ('COMPRA', 'VENTA', 'DEVOLUCION_VENTA', 'CLASIFICACION_SALIDA', 'CLASIFICACION_ENTRADA', 'MERMA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO', 'REVERSION_ANULACION');

-- CreateEnum
CREATE TYPE "MotivoMerma" AS ENUM ('DANO_FISICO', 'DESCOMPOSICION', 'ERROR_OPERATIVO', 'AJUSTE_AUTORIZADO', 'CLASIFICACION_SIN_PRINCIPAL', 'OTROS');

-- CreateEnum
CREATE TYPE "EstadoSesionCaja" AS ENUM ('ABIERTA', 'CERRADA');

-- CreateEnum
CREATE TYPE "TipoMovimientoCaja" AS ENUM ('INGRESO', 'EGRESO');

-- CreateEnum
CREATE TYPE "NaturalezaMovimientoCaja" AS ENUM ('VENTA', 'CARTERA_CLIENTE', 'COMPRA_PROVEEDOR', 'COSTO_CAPITALIZABLE_COMPRA', 'REEMBOLSO_DEVOLUCION', 'GASTO_OPERATIVO', 'INGRESO_OPERATIVO', 'PRESTAMO_CAPITAL', 'GASTO_FINANCIERO', 'INGRESO_FINANCIERO', 'AJUSTE_DESCUADRE', 'REVERSION_ANULACION');

-- CreateEnum
CREATE TYPE "TipoPrestamo" AS ENUM ('POR_COBRAR', 'POR_PAGAR');

-- CreateEnum
CREATE TYPE "SubtipoTerceroPrestamo" AS ENUM ('PROPIETARIO', 'EMPLEADO', 'BANCO', 'PRESTAMISTA', 'SOCIO', 'TERCERO');

-- CreateEnum
CREATE TYPE "EstadoPrestamo" AS ENUM ('ACTIVO', 'PAGADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "TipoMovimientoPrestamo" AS ENUM ('DESEMBOLSO', 'PAGO_CUOTA', 'REVERSION');

-- CreateTable
CREATE TABLE "configuracion" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "nombre_negocio" TEXT NOT NULL,
    "documento_nit" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "ciudad" TEXT,
    "leyenda_pdf" TEXT,
    "prefijo_venta" TEXT NOT NULL DEFAULT 'FV',
    "consecutivo_venta" INTEGER NOT NULL DEFAULT 0,
    "prefijo_compra" TEXT NOT NULL DEFAULT 'CP',
    "consecutivo_compra" INTEGER NOT NULL DEFAULT 0,
    "prefijo_abono" TEXT NOT NULL DEFAULT 'RC',
    "consecutivo_abono" INTEGER NOT NULL DEFAULT 0,
    "prefijo_pago_proveedor" TEXT NOT NULL DEFAULT 'CE',
    "consecutivo_pago_proveedor" INTEGER NOT NULL DEFAULT 0,
    "prefijo_devolucion" TEXT NOT NULL DEFAULT 'DV',
    "consecutivo_devolucion" INTEGER NOT NULL DEFAULT 0,
    "prefijo_cierre_caja" TEXT NOT NULL DEFAULT 'CC',
    "consecutivo_cierre_caja" INTEGER NOT NULL DEFAULT 0,
    "backup_automatico_activo" BOOLEAN NOT NULL DEFAULT true,
    "hora_backup_automatico" TEXT NOT NULL DEFAULT '20:00',
    "dias_retencion_backups" INTEGER NOT NULL DEFAULT 30,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" UUID NOT NULL,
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
CREATE TABLE "auditorias" (
    "id" UUID NOT NULL,
    "fecha_hora" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario_id" UUID,
    "entidad" TEXT NOT NULL,
    "entidad_id" TEXT NOT NULL,
    "accion" "AccionAuditoria" NOT NULL,
    "valor_anterior" JSONB,
    "valor_nuevo" JSONB,
    "motivo" TEXT,
    "ip_origen" TEXT,

    CONSTRAINT "auditorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "variedad" TEXT NOT NULL,
    "tipo" "TipoProducto" NOT NULL,
    "peso_bulto_kg" DECIMAL(12,2) NOT NULL DEFAULT 50.00,
    "costo_referencia" DECIMAL(14,2),
    "stock_bultos" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "costo_promedio" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "documento" TEXT,
    "telefono" TEXT,
    "direccion" TEXT,
    "es_mostrador" BOOLEAN NOT NULL DEFAULT false,
    "nivel_riesgo" "NivelRiesgoCliente" NOT NULL DEFAULT 'BUENO',
    "dias_plazo_defecto" INTEGER NOT NULL DEFAULT 15,
    "cupo_credito" DECIMAL(14,2),
    "saldo_por_cobrar" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proveedores" (
    "id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "documento" TEXT,
    "telefono" TEXT,
    "ubicacion" TEXT,
    "saldo_por_pagar" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "observaciones" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compras" (
    "id" UUID NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "proveedor_id" UUID NOT NULL,
    "modalidad_pago" "ModalidadPago" NOT NULL,
    "medio_pago_inicial" "MedioPago",
    "fecha_vencimiento" TIMESTAMP(3),
    "total_bultos" DECIMAL(12,2) NOT NULL,
    "subtotal_papa" DECIMAL(14,2) NOT NULL,
    "descuento_total" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_papa_proveedor" DECIMAL(14,2) NOT NULL,
    "costo_lavada" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "costo_flete" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "costo_descargue" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_costo_integral" DECIMAL(14,2) NOT NULL,
    "abono_inicial_proveedor" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_pendiente_proveedor" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "estado" "EstadoCompra" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_compra" (
    "id" UUID NOT NULL,
    "compra_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "precio_unitario_papa" DECIMAL(14,2) NOT NULL,
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "subtotal_neto_papa" DECIMAL(14,2) NOT NULL,
    "costo_adicional_prorrateado" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "costo_unitario_integral" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos_proveedor" (
    "id" UUID NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "proveedor_id" UUID NOT NULL,
    "monto_pagado" DECIMAL(14,2) NOT NULL,
    "descuento_pronto_pago" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "medio_pago" "MedioPago" NOT NULL,
    "referencia_pago" TEXT,
    "saldo_anterior" DECIMAL(14,2) NOT NULL,
    "saldo_nuevo" DECIMAL(14,2) NOT NULL,
    "estado" "EstadoOperacion" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagos_proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aplicaciones_pago_proveedor" (
    "id" UUID NOT NULL,
    "pago_proveedor_id" UUID NOT NULL,
    "compra_id" UUID NOT NULL,
    "monto_aplicado" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "aplicaciones_pago_proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ventas" (
    "id" UUID NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cliente_id" UUID NOT NULL,
    "vendedor_referencia" TEXT,
    "modalidad_pago" "ModalidadPago" NOT NULL,
    "medio_pago_inicial" "MedioPago",
    "referencia_pago" TEXT,
    "fecha_vencimiento" TIMESTAMP(3),
    "subtotal" DECIMAL(14,2) NOT NULL,
    "descuento_total" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total" DECIMAL(14,2) NOT NULL,
    "abono_inicial" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_pendiente" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "estado" "EstadoVenta" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ventas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_venta" (
    "id" UUID NOT NULL,
    "venta_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "cantidad_devuelta" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "precio_unitario" DECIMAL(14,2) NOT NULL,
    "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "costo_unitario_promedio_historico" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devoluciones_venta" (
    "id" UUID NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "venta_id" UUID NOT NULL,
    "total_devuelto" DECIMAL(14,2) NOT NULL,
    "monto_aplicado_cartera" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "monto_reembolsado_caja" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "medio_pago_reembolso" "MedioPago",
    "estado" "EstadoOperacion" NOT NULL DEFAULT 'ACTIVA',
    "motivo" TEXT NOT NULL,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devoluciones_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_devolucion_venta" (
    "id" UUID NOT NULL,
    "devolucion_venta_id" UUID NOT NULL,
    "detalle_venta_id" UUID NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "valor_unitario_devuelto" DECIMAL(14,2) NOT NULL,
    "subtotal_devuelto" DECIMAL(14,2) NOT NULL,
    "costo_unitario_restaurado" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_devolucion_venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "abonos_cliente" (
    "id" UUID NOT NULL,
    "consecutivo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cliente_id" UUID NOT NULL,
    "monto_recibido" DECIMAL(14,2) NOT NULL,
    "descuento_pronto_pago" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "medio_pago" "MedioPago" NOT NULL,
    "referencia_pago" TEXT,
    "saldo_anterior" DECIMAL(14,2) NOT NULL,
    "saldo_nuevo" DECIMAL(14,2) NOT NULL,
    "estado" "EstadoOperacion" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "abonos_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aplicaciones_abono_cliente" (
    "id" UUID NOT NULL,
    "abono_cliente_id" UUID NOT NULL,
    "venta_id" UUID NOT NULL,
    "monto_aplicado" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "aplicaciones_abono_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clasificaciones_inventario" (
    "id" UUID NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "producto_origen_id" UUID NOT NULL,
    "cantidad_origen_bultos" DECIMAL(12,2) NOT NULL,
    "costo_unitario_origen" DECIMAL(14,2) NOT NULL,
    "costo_total_origen" DECIMAL(14,2) NOT NULL,
    "cantidad_perdida_bultos" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "gasto_merma_remanente" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "estado" "EstadoOperacion" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clasificaciones_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "detalles_clasificacion" (
    "id" UUID NOT NULL,
    "clasificacion_id" UUID NOT NULL,
    "producto_destino_id" UUID NOT NULL,
    "es_principal" BOOLEAN NOT NULL DEFAULT false,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "costo_unitario_resultante" DECIMAL(14,2) NOT NULL,
    "costo_total_asignado" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "detalles_clasificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mermas" (
    "id" UUID NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "producto_id" UUID NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "costo_unitario_historico" DECIMAL(14,2) NOT NULL,
    "costo_total_merma" DECIMAL(14,2) NOT NULL,
    "motivo" "MotivoMerma" NOT NULL,
    "estado" "EstadoOperacion" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mermas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id" UUID NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "producto_id" UUID NOT NULL,
    "tipo" "TipoMovimientoInventario" NOT NULL,
    "cantidad_bultos" DECIMAL(12,2) NOT NULL,
    "stock_anterior" DECIMAL(12,2) NOT NULL,
    "stock_resultante" DECIMAL(12,2) NOT NULL,
    "costo_unitario_movimiento" DECIMAL(14,2) NOT NULL,
    "costo_promedio_resultante" DECIMAL(14,2) NOT NULL,
    "origen_tipo" TEXT NOT NULL,
    "origen_id" TEXT NOT NULL,
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesiones_caja" (
    "id" UUID NOT NULL,
    "consecutivo_cierre" TEXT,
    "fecha_operativa" DATE NOT NULL,
    "estado" "EstadoSesionCaja" NOT NULL DEFAULT 'ABIERTA',
    "saldo_inicial_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_inicial_transferencia" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_entradas_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_salidas_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_esperado_efectivo" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_real_efectivo" DECIMAL(14,2),
    "diferencia_efectivo" DECIMAL(14,2),
    "total_entradas_transferencia" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "total_salidas_transferencia" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_esperado_transferencia" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "saldo_real_transferencia" DECIMAL(14,2),
    "diferencia_transferencia" DECIMAL(14,2),
    "observaciones_apertura" TEXT,
    "observaciones_cierre" TEXT,
    "fecha_apertura" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_cierre" TIMESTAMP(3),
    "abierta_por_id" UUID NOT NULL,
    "cerrada_por_id" UUID,

    CONSTRAINT "sesiones_caja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_caja" (
    "id" UUID NOT NULL,
    "sesion_caja_id" UUID NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipo" "TipoMovimientoCaja" NOT NULL,
    "naturaleza" "NaturalezaMovimientoCaja" NOT NULL,
    "categoria" TEXT NOT NULL,
    "medio_pago" "MedioPago" NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "referencia_pago" TEXT,
    "origen_tipo" TEXT,
    "origen_id" TEXT,
    "estado" "EstadoOperacion" NOT NULL DEFAULT 'ACTIVA',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,

    CONSTRAINT "movimientos_caja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prestamos" (
    "id" UUID NOT NULL,
    "tipo" "TipoPrestamo" NOT NULL,
    "subtipo_tercero" "SubtipoTerceroPrestamo" NOT NULL,
    "nombre_tercero" TEXT NOT NULL,
    "documento" TEXT,
    "telefono" TEXT,
    "fecha_inicio" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "monto_principal" DECIMAL(14,2) NOT NULL,
    "saldo_capital" DECIMAL(14,2) NOT NULL,
    "estado" "EstadoPrestamo" NOT NULL DEFAULT 'ACTIVO',
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prestamos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_prestamo" (
    "id" UUID NOT NULL,
    "prestamo_id" UUID NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipo_movimiento" "TipoMovimientoPrestamo" NOT NULL,
    "monto_total" DECIMAL(14,2) NOT NULL,
    "abono_capital" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "monto_intereses" DECIMAL(14,2) NOT NULL DEFAULT 0.00,
    "medio_pago" "MedioPagoPrestamo" NOT NULL,
    "movimiento_caja_id" UUID,
    "observaciones" TEXT,
    "usuario_id" UUID NOT NULL,

    CONSTRAINT "movimientos_prestamo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_username_key" ON "usuarios"("username");

-- CreateIndex
CREATE INDEX "usuarios_activo_idx" ON "usuarios"("activo");

-- CreateIndex
CREATE INDEX "auditorias_fecha_hora_idx" ON "auditorias"("fecha_hora" DESC);

-- CreateIndex
CREATE INDEX "auditorias_entidad_entidad_id_idx" ON "auditorias"("entidad", "entidad_id");

-- CreateIndex
CREATE INDEX "auditorias_usuario_id_idx" ON "auditorias"("usuario_id");

-- CreateIndex
CREATE INDEX "auditorias_accion_idx" ON "auditorias"("accion");

-- CreateIndex
CREATE UNIQUE INDEX "productos_nombre_key" ON "productos"("nombre");

-- CreateIndex
CREATE INDEX "productos_tipo_activo_idx" ON "productos"("tipo", "activo");

-- CreateIndex
CREATE INDEX "productos_variedad_idx" ON "productos"("variedad");

-- CreateIndex
CREATE INDEX "clientes_nombre_idx" ON "clientes"("nombre");

-- CreateIndex
CREATE INDEX "clientes_documento_idx" ON "clientes"("documento");

-- CreateIndex
CREATE INDEX "clientes_nivel_riesgo_activo_idx" ON "clientes"("nivel_riesgo", "activo");

-- CreateIndex
CREATE INDEX "proveedores_nombre_idx" ON "proveedores"("nombre");

-- CreateIndex
CREATE INDEX "proveedores_documento_idx" ON "proveedores"("documento");

-- CreateIndex
CREATE INDEX "proveedores_activo_idx" ON "proveedores"("activo");

-- CreateIndex
CREATE UNIQUE INDEX "compras_consecutivo_key" ON "compras"("consecutivo");

-- CreateIndex
CREATE INDEX "compras_fecha_idx" ON "compras"("fecha" DESC);

-- CreateIndex
CREATE INDEX "compras_proveedor_id_estado_idx" ON "compras"("proveedor_id", "estado");

-- CreateIndex
CREATE INDEX "compras_fecha_vencimiento_idx" ON "compras"("fecha_vencimiento");

-- CreateIndex
CREATE INDEX "detalles_compra_compra_id_idx" ON "detalles_compra"("compra_id");

-- CreateIndex
CREATE INDEX "detalles_compra_producto_id_idx" ON "detalles_compra"("producto_id");

-- CreateIndex
CREATE UNIQUE INDEX "pagos_proveedor_consecutivo_key" ON "pagos_proveedor"("consecutivo");

-- CreateIndex
CREATE INDEX "pagos_proveedor_proveedor_id_fecha_idx" ON "pagos_proveedor"("proveedor_id", "fecha" DESC);

-- CreateIndex
CREATE INDEX "aplicaciones_pago_proveedor_pago_proveedor_id_idx" ON "aplicaciones_pago_proveedor"("pago_proveedor_id");

-- CreateIndex
CREATE INDEX "aplicaciones_pago_proveedor_compra_id_idx" ON "aplicaciones_pago_proveedor"("compra_id");

-- CreateIndex
CREATE UNIQUE INDEX "ventas_consecutivo_key" ON "ventas"("consecutivo");

-- CreateIndex
CREATE INDEX "ventas_fecha_idx" ON "ventas"("fecha" DESC);

-- CreateIndex
CREATE INDEX "ventas_cliente_id_estado_idx" ON "ventas"("cliente_id", "estado");

-- CreateIndex
CREATE INDEX "ventas_fecha_vencimiento_idx" ON "ventas"("fecha_vencimiento");

-- CreateIndex
CREATE INDEX "ventas_vendedor_referencia_idx" ON "ventas"("vendedor_referencia");

-- CreateIndex
CREATE INDEX "detalles_venta_venta_id_idx" ON "detalles_venta"("venta_id");

-- CreateIndex
CREATE INDEX "detalles_venta_producto_id_idx" ON "detalles_venta"("producto_id");

-- CreateIndex
CREATE UNIQUE INDEX "devoluciones_venta_consecutivo_key" ON "devoluciones_venta"("consecutivo");

-- CreateIndex
CREATE INDEX "devoluciones_venta_venta_id_idx" ON "devoluciones_venta"("venta_id");

-- CreateIndex
CREATE INDEX "devoluciones_venta_fecha_idx" ON "devoluciones_venta"("fecha" DESC);

-- CreateIndex
CREATE INDEX "detalles_devolucion_venta_devolucion_venta_id_idx" ON "detalles_devolucion_venta"("devolucion_venta_id");

-- CreateIndex
CREATE UNIQUE INDEX "abonos_cliente_consecutivo_key" ON "abonos_cliente"("consecutivo");

-- CreateIndex
CREATE INDEX "abonos_cliente_cliente_id_fecha_idx" ON "abonos_cliente"("cliente_id", "fecha" DESC);

-- CreateIndex
CREATE INDEX "aplicaciones_abono_cliente_abono_cliente_id_idx" ON "aplicaciones_abono_cliente"("abono_cliente_id");

-- CreateIndex
CREATE INDEX "aplicaciones_abono_cliente_venta_id_idx" ON "aplicaciones_abono_cliente"("venta_id");

-- CreateIndex
CREATE INDEX "clasificaciones_inventario_fecha_idx" ON "clasificaciones_inventario"("fecha" DESC);

-- CreateIndex
CREATE INDEX "clasificaciones_inventario_producto_origen_id_idx" ON "clasificaciones_inventario"("producto_origen_id");

-- CreateIndex
CREATE INDEX "detalles_clasificacion_clasificacion_id_idx" ON "detalles_clasificacion"("clasificacion_id");

-- CreateIndex
CREATE INDEX "detalles_clasificacion_producto_destino_id_idx" ON "detalles_clasificacion"("producto_destino_id");

-- CreateIndex
CREATE INDEX "mermas_fecha_idx" ON "mermas"("fecha" DESC);

-- CreateIndex
CREATE INDEX "mermas_producto_id_idx" ON "mermas"("producto_id");

-- CreateIndex
CREATE INDEX "movimientos_inventario_producto_id_fecha_idx" ON "movimientos_inventario"("producto_id", "fecha" DESC);

-- CreateIndex
CREATE INDEX "movimientos_inventario_origen_tipo_origen_id_idx" ON "movimientos_inventario"("origen_tipo", "origen_id");

-- CreateIndex
CREATE UNIQUE INDEX "sesiones_caja_consecutivo_cierre_key" ON "sesiones_caja"("consecutivo_cierre");

-- CreateIndex
CREATE INDEX "sesiones_caja_fecha_operativa_idx" ON "sesiones_caja"("fecha_operativa" DESC);

-- CreateIndex
CREATE INDEX "sesiones_caja_estado_idx" ON "sesiones_caja"("estado");

-- CreateIndex
CREATE INDEX "movimientos_caja_sesion_caja_id_fecha_idx" ON "movimientos_caja"("sesion_caja_id", "fecha" DESC);

-- CreateIndex
CREATE INDEX "movimientos_caja_naturaleza_categoria_idx" ON "movimientos_caja"("naturaleza", "categoria");

-- CreateIndex
CREATE INDEX "movimientos_caja_origen_tipo_origen_id_idx" ON "movimientos_caja"("origen_tipo", "origen_id");

-- CreateIndex
CREATE INDEX "prestamos_tipo_estado_idx" ON "prestamos"("tipo", "estado");

-- CreateIndex
CREATE INDEX "movimientos_prestamo_prestamo_id_fecha_idx" ON "movimientos_prestamo"("prestamo_id", "fecha" DESC);

-- AddForeignKey
ALTER TABLE "auditorias" ADD CONSTRAINT "auditorias_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_compra" ADD CONSTRAINT "detalles_compra_compra_id_fkey" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_compra" ADD CONSTRAINT "detalles_compra_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_proveedor" ADD CONSTRAINT "pagos_proveedor_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_proveedor" ADD CONSTRAINT "pagos_proveedor_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_pago_proveedor" ADD CONSTRAINT "aplicaciones_pago_proveedor_pago_proveedor_id_fkey" FOREIGN KEY ("pago_proveedor_id") REFERENCES "pagos_proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_pago_proveedor" ADD CONSTRAINT "aplicaciones_pago_proveedor_compra_id_fkey" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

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
ALTER TABLE "detalles_devolucion_venta" ADD CONSTRAINT "detalles_devolucion_venta_devolucion_venta_id_fkey" FOREIGN KEY ("devolucion_venta_id") REFERENCES "devoluciones_venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_devolucion_venta" ADD CONSTRAINT "detalles_devolucion_venta_detalle_venta_id_fkey" FOREIGN KEY ("detalle_venta_id") REFERENCES "detalles_venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abonos_cliente" ADD CONSTRAINT "abonos_cliente_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "abonos_cliente" ADD CONSTRAINT "abonos_cliente_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_abono_cliente" ADD CONSTRAINT "aplicaciones_abono_cliente_abono_cliente_id_fkey" FOREIGN KEY ("abono_cliente_id") REFERENCES "abonos_cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aplicaciones_abono_cliente" ADD CONSTRAINT "aplicaciones_abono_cliente_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "ventas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clasificaciones_inventario" ADD CONSTRAINT "clasificaciones_inventario_producto_origen_id_fkey" FOREIGN KEY ("producto_origen_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clasificaciones_inventario" ADD CONSTRAINT "clasificaciones_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_clasificacion" ADD CONSTRAINT "detalles_clasificacion_clasificacion_id_fkey" FOREIGN KEY ("clasificacion_id") REFERENCES "clasificaciones_inventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalles_clasificacion" ADD CONSTRAINT "detalles_clasificacion_producto_destino_id_fkey" FOREIGN KEY ("producto_destino_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mermas" ADD CONSTRAINT "mermas_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mermas" ADD CONSTRAINT "mermas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones_caja" ADD CONSTRAINT "sesiones_caja_abierta_por_id_fkey" FOREIGN KEY ("abierta_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones_caja" ADD CONSTRAINT "sesiones_caja_cerrada_por_id_fkey" FOREIGN KEY ("cerrada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_sesion_caja_id_fkey" FOREIGN KEY ("sesion_caja_id") REFERENCES "sesiones_caja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestamos" ADD CONSTRAINT "prestamos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_prestamo" ADD CONSTRAINT "movimientos_prestamo_prestamo_id_fkey" FOREIGN KEY ("prestamo_id") REFERENCES "prestamos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_prestamo" ADD CONSTRAINT "movimientos_prestamo_movimiento_caja_id_fkey" FOREIGN KEY ("movimiento_caja_id") REFERENCES "movimientos_caja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_prestamo" ADD CONSTRAINT "movimientos_prestamo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- Restricciones adicionales de integridad financiera e inventario (Spec v1.3)
-- ============================================================================
ALTER TABLE "productos"
  ADD CONSTRAINT "chk_productos_stock_no_negativo" CHECK ("stock_bultos" >= 0),
  ADD CONSTRAINT "chk_productos_costo_no_negativo" CHECK ("costo_promedio" >= 0),
  ADD CONSTRAINT "chk_productos_peso_positivo" CHECK ("peso_bulto_kg" > 0);

ALTER TABLE "clientes"
  ADD CONSTRAINT "chk_clientes_plazo_no_negativo" CHECK ("dias_plazo_defecto" >= 0);

CREATE UNIQUE INDEX "idx_unico_cliente_mostrador"
  ON "clientes" ("es_mostrador") WHERE "es_mostrador" = true;

CREATE UNIQUE INDEX "idx_unica_sesion_caja_abierta"
  ON "sesiones_caja" ("estado") WHERE "estado" = 'ABIERTA';