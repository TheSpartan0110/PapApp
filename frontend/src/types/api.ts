export type TipoProducto = 'SUCIA' | 'CLASIFICADA' | 'SUBPRODUCTO';
export type NivelRiesgoCliente = 'EXCELENTE' | 'BUENO' | 'REGULAR' | 'RESTRINGIDO' | 'BLOQUEADO';
export type MedioPago = 'EFECTIVO' | 'TRANSFERENCIA';
export type ModalidadPago = 'CONTADO' | 'CREDITO';
export type EstadoVenta = 'ACTIVA' | 'DEVUELTA_PARCIAL' | 'DEVUELTA_TOTAL' | 'ANULADA';
export type RubroCostoCompra = 'LAVADA' | 'FLETE' | 'DESCARGUE';
export type TipoMovimientoCaja = 'INGRESO' | 'EGRESO';
export type NaturalezaMovimientoCaja =
  | 'VENTA'
  | 'CARTERA_CLIENTE'
  | 'COMPRA_PROVEEDOR'
  | 'COSTO_CAPITALIZABLE_COMPRA'
  | 'REEMBOLSO_DEVOLUCION'
  | 'GASTO_OPERATIVO'
  | 'INGRESO_OPERATIVO'
  | 'PRESTAMO_CAPITAL'
  | 'GASTO_FINANCIERO'
  | 'INGRESO_FINANCIERO'
  | 'AJUSTE_DESCUADRE'
  | 'REVERSION_ANULACION';

export type TipoMovimientoInventario =
  | 'COMPRA'
  | 'VENTA'
  | 'DEVOLUCION_VENTA'
  | 'CLASIFICACION_SALIDA'
  | 'CLASIFICACION_ENTRADA'
  | 'MERMA'
  | 'AJUSTE_POSITIVO'
  | 'AJUSTE_NEGATIVO'
  | 'REVERSION_ANULACION';

export type MotivoMerma =
  | 'DANO_FISICO'
  | 'DESCOMPOSICION'
  | 'ERROR_OPERATIVO'
  | 'AJUSTE_AUTORIZADO'
  | 'CLASIFICACION_SIN_PRINCIPAL'
  | 'OTROS';

export type TipoPrestamo = 'POR_COBRAR' | 'POR_PAGAR';
export type SubtipoTerceroPrestamo =
  | 'PROPIETARIO'
  | 'EMPLEADO'
  | 'BANCO'
  | 'PRESTAMISTA'
  | 'SOCIO'
  | 'TERCERO';
export type EstadoPrestamo = 'ACTIVO' | 'PAGADO' | 'ANULADO';
export type MedioPagoPrestamo = 'EFECTIVO' | 'TRANSFERENCIA' | 'EXTERNO_SIN_CAJA';
export type TipoMovimientoPrestamo = 'DESEMBOLSO' | 'PAGO_CUOTA' | 'REVERSION';

export interface Usuario {
  id: string;
  username: string;
  nombre: string;
  rol: 'ADMINISTRADOR';
  activo?: boolean;
  ultimoAcceso?: string | null;
  createdAt?: string;
}

export interface Producto {
  id: string;
  nombre: string;
  variedad: string;
  tipo: TipoProducto;
  pesoBultoKg: number;
  costoReferencia: number | null;
  stockBultos: number;
  stockKgInformativo: number;
  costoPromedio: number;
  valorInventario: number;
  activo: boolean;
  observaciones: string | null;
  updatedAt: string;
}

export interface Cliente {
  id: string;
  nombre: string;
  documento: string | null;
  telefono: string | null;
  direccion: string | null;
  esMostrador: boolean;
  nivelRiesgo: NivelRiesgoCliente;
  diasPlazoDefecto: number;
  cupoCredito: number | null;
  saldoPorCobrar: number;
  activo: boolean;
  observaciones: string | null;
}

export interface Proveedor {
  id: string;
  nombre: string;
  documento: string | null;
  telefono: string | null;
  ubicacion: string | null;
  saldoPorPagar: number;
  activo: boolean;
  observaciones: string | null;
}

export interface ConfiguracionNegocio {
  id: number;
  nombreNegocio: string;
  documentoNit: string | null;
  telefono: string | null;
  direccion: string | null;
  ciudad: string | null;
  leyendaPdf: string | null;
  prefijoVenta: string;
  consecutivoVenta: number;
  prefijoCompra: string;
  consecutivoCompra: number;
  prefijoAbono: string;
  consecutivoAbono: number;
  prefijoPagoProveedor: string;
  consecutivoPagoProveedor: number;
  prefijoDevolucion: string;
  consecutivoDevolucion: number;
  prefijoCierreCaja: string;
  consecutivoCierreCaja: number;
  prefijoClasificacion: string;
  consecutivoClasificacion: number;
  backupAutomaticoActivo: boolean;
  horaBackupAutomatico: string;
  diasRetencionBackups: number;
  updatedAt: string;
}

export interface SesionCaja {
  id: string;
  consecutivoCierre: string | null;
  fechaOperativa: string | null;
  estado: 'ABIERTA' | 'CERRADA';
  saldoInicialEfectivo: number;
  saldoInicialTransferencia: number;
  totalEntradasEfectivo: number;
  totalSalidasEfectivo: number;
  saldoEsperadoEfectivo: number;
  saldoRealEfectivo: number | null;
  diferenciaEfectivo: number | null;
  totalEntradasTransferencia: number;
  totalSalidasTransferencia: number;
  saldoEsperadoTransferencia: number;
  saldoRealTransferencia: number | null;
  diferenciaTransferencia: number | null;
  observacionesApertura: string | null;
  observacionesCierre: string | null;
  fechaApertura: string;
  fechaCierre: string | null;
  abiertaPor: { id: string; username: string; nombre: string } | null;
  cerradaPor: { id: string; username: string; nombre: string } | null;
}

export interface EstadoCajaActualResponse {
  fechaSugeridaHoy: string;
  esPrimeraAperturaHistorica: boolean;
  sesionAbierta: SesionCaja | null;
  ultimaCerrada: SesionCaja | null;
}

export interface MovimientoCaja {
  id: string;
  sesionCajaId: string;
  fecha: string;
  fechaOperativa: string | null;
  tipo: TipoMovimientoCaja;
  naturaleza: NaturalezaMovimientoCaja;
  categoria: string;
  medioPago: MedioPago;
  monto: number;
  referenciaPago: string | null;
  origenTipo: string | null;
  origenId: string | null;
  rubroCostoCompra: string | null;
  estado: 'ACTIVA' | 'ANULADA';
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
}

export interface DetalleCompra {
  id: string;
  productoId: string;
  producto: { id: string; nombre: string; variedad: string; tipo: string } | null;
  cantidadBultos: number;
  precioUnitarioPapa: number;
  descuento: number;
  subtotalNetoPapa: number;
  costoAdicionalProrrateado: number;
  costoUnitarioIntegral: number;
}

export interface Compra {
  id: string;
  consecutivo: string;
  fecha: string;
  fechaOperativa: string | null;
  proveedorId: string;
  proveedor: { id: string; nombre: string; documento: string | null } | null;
  modalidadPago: ModalidadPago;
  medioPagoInicial: MedioPago | null;
  fechaVencimiento: string | null;
  totalBultos: number;
  subtotalPapa: number;
  descuentoTotal: number;
  totalPapaProveedor: number;
  costoLavada: number;
  costoLavadaPagado: number;
  costoLavadaPendiente: number;
  costoFlete: number;
  costoFletePagado: number;
  costoFletePendiente: number;
  costoDescargue: number;
  costoDescarguePagado: number;
  costoDescarguePendiente: number;
  totalCostosAdicionales: number;
  totalCostosAdicionalesPendientes: number;
  totalCostoIntegral: number;
  abonoInicialProveedor: number;
  saldoPendienteProveedor: number;
  estado: 'ACTIVA' | 'ANULADA';
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  detalles: DetalleCompra[];
  movimientosCaja?: MovimientoCaja[];
}

export interface DetalleVenta {
  id: string;
  productoId: string;
  producto: { id: string; nombre: string; variedad: string; tipo: string } | null;
  cantidadBultos: number;
  cantidadDevuelta: number;
  cantidadDisponibleDevolver: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
  costoUnitarioPromedioHistorico: number;
}

export interface DetalleDevolucionVenta {
  id: string;
  detalleVentaId: string;
  producto: { id: string; nombre: string; variedad: string } | null;
  cantidadBultos: number;
  valorUnitarioDevuelto: number;
  subtotalDevuelto: number;
  costoUnitarioRestaurado: number;
}

export interface DevolucionVenta {
  id: string;
  consecutivo: string;
  fecha: string;
  fechaOperativa: string | null;
  ventaId: string;
  venta: { id: string; consecutivo: string; cliente?: { id: string; nombre: string } | null } | null;
  totalDevuelto: number;
  montoAplicadoCartera: number;
  montoReembolsadoCaja: number;
  medioPagoReembolso: MedioPago | null;
  estado: 'ACTIVA' | 'ANULADA';
  motivo: string;
  usuario: { id: string; username: string; nombre: string } | null;
  detalles: DetalleDevolucionVenta[];
}

export interface Venta {
  id: string;
  consecutivo: string;
  fecha: string;
  fechaOperativa: string | null;
  clienteId: string;
  cliente: {
    id: string;
    nombre: string;
    documento: string | null;
    esMostrador: boolean;
    nivelRiesgo: NivelRiesgoCliente;
  } | null;
  vendedorReferencia: string | null;
  modalidadPago: ModalidadPago;
  medioPagoInicial: MedioPago | null;
  referenciaPago: string | null;
  fechaVencimiento: string | null;
  diasMora: number;
  totalBultos: number;
  subtotal: number;
  descuentoTotal: number;
  total: number;
  abonoInicial: number;
  saldoPendiente: number;
  estado: EstadoVenta;
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  detalles: DetalleVenta[];
  devoluciones?: DevolucionVenta[];
}

export interface AplicacionAbonoCliente {
  id: string;
  ventaId: string;
  ventaConsecutivo: string | null;
  ventaFechaOperativa: string | null;
  montoAplicado: number;
}

export interface AbonoCliente {
  id: string;
  consecutivo: string;
  fecha: string;
  fechaOperativa: string | null;
  clienteId: string;
  cliente: { id: string; nombre: string; documento: string | null } | null;
  montoRecibido: number;
  descuentoProntoPago: number;
  totalAcreditado: number;
  medioPago: MedioPago;
  referenciaPago: string | null;
  saldoAnterior: number;
  saldoNuevo: number;
  estado: 'ACTIVA' | 'ANULADA';
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  aplicaciones: AplicacionAbonoCliente[];
}

export interface ResumenCartera {
  fechaCorte: string | null;
  facturasAbiertasCount: number;
  totalCartera: number;
  totalVencida: number;
  edades: {
    alDia: number;
    mora1a15: number;
    mora16a30: number;
    moraMayor30: number;
  };
}

export interface EstadoCuentaCliente {
  cliente: Cliente;
  riesgoActual: {
    nivelRiesgo: NivelRiesgoCliente;
    saldoActual: number;
    cupoCredito: number | null;
    nuevoSaldoProyectado: number;
    tieneCarteraVencida: boolean;
    cantidadFacturasVencidas: number;
    superaCupo: boolean;
  };
  facturasPendientes: Venta[];
  abonos: AbonoCliente[];
}

export interface AplicacionPagoProveedor {
  id: string;
  compraId: string;
  compraConsecutivo: string | null;
  compraFechaOperativa: string | null;
  montoAplicado: number;
}

export interface PagoProveedor {
  id: string;
  consecutivo: string;
  fecha: string;
  fechaOperativa: string | null;
  proveedorId: string;
  proveedor: { id: string; nombre: string; documento: string | null } | null;
  montoPagado: number;
  descuentoProntoPago: number;
  totalAmortizado: number;
  medioPago: MedioPago;
  referenciaPago: string | null;
  saldoAnterior: number;
  saldoNuevo: number;
  estado: 'ACTIVA' | 'ANULADA';
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  aplicaciones: AplicacionPagoProveedor[];
}

export interface EstadoCuentaProveedor {
  proveedor: Proveedor;
  comprasPendientes: Compra[];
  pagos: PagoProveedor[];
}

export interface CategoriasCajaResponse {
  gastosOperativos: string[];
  ingresosManuales: string[];
}

export interface MovimientoPrestamo {
  id: string;
  prestamoId: string;
  fecha: string;
  fechaOperativa: string | null;
  tipoMovimiento: TipoMovimientoPrestamo;
  montoTotal: number;
  abonoCapital: number;
  montoIntereses: number;
  medioPago: MedioPagoPrestamo;
  movimientoCajaId: string | null;
  revertido: boolean;
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
}

export interface Prestamo {
  id: string;
  tipo: TipoPrestamo;
  subtipoTercero: SubtipoTerceroPrestamo;
  nombreTercero: string;
  documento: string | null;
  telefono: string | null;
  fechaInicio: string;
  montoPrincipal: number;
  saldoCapital: number;
  totalInteresesAcumulados: number;
  estado: EstadoPrestamo;
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  movimientos?: MovimientoPrestamo[];
}

export interface DetalleClasificacion {
  id: string;
  productoDestinoId: string;
  productoDestino: { id: string; nombre: string; variedad: string; tipo: string } | null;
  esPrincipal: boolean;
  cantidadBultos: number;
  costoUnitarioResultante: number;
  costoTotalAsignado: number;
}

export interface ClasificacionInventario {
  id: string;
  consecutivo: string;
  fecha: string;
  productoOrigenId: string;
  productoOrigen: { id: string; nombre: string; variedad: string; tipo: string } | null;
  cantidadOrigenBultos: number;
  costoUnitarioOrigen: number;
  costoTotalOrigen: number;
  cantidadPerdidaBultos: number;
  gastoMermaRemanente: number;
  estado: 'ACTIVA' | 'ANULADA';
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  detalles: DetalleClasificacion[];
}

export interface Merma {
  id: string;
  fecha: string;
  productoId: string;
  producto: { id: string; nombre: string; variedad: string } | null;
  cantidadBultos: number;
  costoUnitarioHistorico: number;
  costoTotalMerma: number;
  motivo: MotivoMerma;
  estado: 'ACTIVA' | 'ANULADA';
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
}

export interface MovimientoInventario {
  id: string;
  fecha: string;
  productoId: string;
  producto: { id: string; nombre: string; variedad: string; pesoBultoKg: number } | null;
  tipo: TipoMovimientoInventario;
  cantidadBultos: number;
  stockAnterior: number;
  stockResultante: number;
  costoUnitarioMovimiento: number;
  costoPromedioResultante: number;
  origenTipo: string;
  origenId: string;
  observaciones: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
}

export interface RegistroAuditoria {
  id: string;
  fechaHora: string;
  usuarioId: string | null;
  usuario: { id: string; username: string; nombre: string } | null;
  entidad: string;
  entidadId: string;
  accion: string;
  valorAnterior: unknown;
  valorNuevo: unknown;
  motivo: string | null;
  ipOrigen: string | null;
}

export interface BackupArchivo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ResumenDashboard {
  negocio: string;
  timezone: string;
  sesionCajaActual: SesionCaja | null;
  metricas: {
    productosActivos: number;
    productosPorTipo: Record<string, number>;
    totalBultosInventario: number;
    valorTotalInventario: number;
    clientesActivos: number;
    clientesPorRiesgo: Record<string, number>;
    totalPorCobrarClientes: number;
    totalCarteraVencida: number;
    ventasJornadaActual: number;
    gastosOperativosJornada: number;
    totalPrestamosPorCobrar: number;
    totalPrestamosPorPagar: number;
    proveedoresActivos: number;
    totalPorPagarProveedores: number;
    usuariosActivos: number;
    totalBackups: number;
    ultimoBackup: BackupArchivo | null;
  };
  ultimasAuditorias: RegistroAuditoria[];
}
