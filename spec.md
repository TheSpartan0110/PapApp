# PapApp — Especificación Funcional y Técnica (Spec.md)

- **Estado:** Aprobado para diseño detallado e implementación
- **Versión:** 1.4
- **Fecha:** Noviembre 2026

---

## 1. Resumen

**PapApp** es un sistema web interno de gestión comercial, inventario, cartera, proveedores, préstamos, caja y reportes para una empresa comercializadora de bultos de papa.

El sistema permite controlar existencias en bultos, compras con costo integral de adquisición, clasificación con absorción de merma, ventas de contado/crédito/mixtas, devoluciones, cuentas por cobrar, cuentas por pagar, gastos operativos, préstamos y cierre diario de caja diferenciando efectivo y transferencias.

PapApp opera **100% offline en red local (LAN)** como sistema operativo interno del negocio y **no reemplaza** el sistema contable oficial (**SIGO**), pero facilita la labor contable mediante reportes conciliados y exportación a **CSV / Excel (`.xlsx`)**.

---

## 2. Objetivos del Negocio

- **OBJ-01:** Conocer el inventario real disponible por variedad y clasificación en cualquier momento.
- **OBJ-02:** Controlar las cuentas por cobrar a clientes, sus cupos, niveles de riesgo y cartera vencida.
- **OBJ-03:** Controlar las cuentas por pagar a proveedores y costos asociados a las compras.
- **OBJ-04:** Controlar el flujo y arqueo diario de dinero separando **Efectivo físico** y **Transferencias**.
- **OBJ-05:** Calcular la rentabilidad real del negocio en dos niveles: **Utilidad Bruta** y **Utilidad Operativa Neta**.
- **OBJ-06:** Agilizar la digitalización diaria de operaciones desde cuaderno de ventas reduciendo errores de cálculo.
- **OBJ-07:** Mantener trazabilidad e inmutabilidad completa de todas las operaciones financieras y de inventario.
- **OBJ-08:** Centralizar la información operativa y facilitar su exportación manual hacia **SIGO**.

---

## 3. Fuera de Alcance (Versión 1.x)

No forman parte de la versión `1.x`:

- Facturación electrónica DIAN.
- Nómina formal y seguridad social.
- Declaraciones tributarias y contabilidad oficial NIIF.
- Integración automática por API con **SIGO** (se resuelve vía exportación CSV/Excel).
- Conciliación bancaria automática con portales bancarios.
- Operación multiempresa o multisucursal / multibodega.
- Aplicación móvil nativa en tiendas (iOS / Android).
- Lectores de códigos de barras o básculas electrónicas integradas.
- Impresión en tirilla térmica POS de 58mm/80mm (todos los documentos se emiten en **Media Carta / A4**).
- Segregación compleja de múltiples roles operativos (en `1.x` opera un único rol administrativo completo; ver `ADR-007`).

---

## 4. Contexto Operativo

### 4.1 Operación Actual
- Una empresa, una bodega y un punto de venta.
- En piso de bodega, el vendedor anota las ventas del día en un cuaderno físico.
- **Una sola persona (auxiliar contable / administración)** digitaliza las operaciones del cuaderno, registra compras, pagos, gastos y ejecuta el cierre de caja en PapApp.
- El propietario puede ingresar para consulta de reportes, supervisión o gestión directa.

### 4.2 Conectividad y Red Local
- El sistema debe operar **100% sin conexión a Internet** dentro de la red local (LAN / Wi-Fi) de la bodega.
- Todas las dependencias (fuentes tipográficas, iconos, librerías JS/CSS y motor de PDFs) deben servirse localmente desde los contenedores sin llamadas a CDNs externos.

### 4.3 Dispositivos de Acceso y Experiencia de Uso (UX)
- **Computador principal (foco operativo primario):** Formularios optimizados para **captura rápida por teclado** al transcribir múltiples ventas seguidas desde el cuaderno diario.
- **Tablet y Smartphone:** Interfaz web *responsive* para consultas rápidas de inventario, cartera, estados de cuenta y reportes dentro de la red Wi-Fi local.

---

## 5. Usuarios, Autenticación y Permisos

### 5.1 Modelo de Rol Único en v1.x (`ADMINISTRADOR`)
Dado que la digitalización y administración del sistema recae en una única persona operativa (con acceso ocasional del propietario), en la versión `1.x` se maneja un **único rol con permisos completos (`ADMINISTRADOR`)**:

- Gestión de usuarios y configuración del negocio.
- Gestión del catálogo de productos, clientes y proveedores.
- Registro de compras, costos asociados, clasificaciones, mermas y ajustes de inventario.
- Registro ágil de ventas (contado, crédito y mixtas), devoluciones y abonos de cartera.
- Apertura, gestión de ingresos/egresos, préstamos y cierre de sesiones de caja.
- Anulación y reversión controlada de movimientos con motivo obligatorio.
- Generación de PDFs, consulta de auditoría, exportación CSV/Excel y gestión de copias de seguridad.

### 5.2 Cuentas Nominativas y Seguridad de Acceso
- Aunque exista un solo rol funcional, **cada persona que use el sistema tendrá su propio usuario** (ej. `auxiliar`, `admin`) para preservar trazabilidad individual en el registro de auditoría.
- Si un usuario pasa a estado `inactivo`, el backend rechazará inmediatamente cualquier petición autenticada con su token activo.

---

## 6. Catálogo de Productos

### 6.1 Regla General y Tipos de Producto
Cada variedad y grado de selección comercial se administra como un producto independiente en inventario. El sistema soporta tres tipos lógicos dentro del catálogo:

1. **Papa Sucia / Sin Clasificar (`SUCIA`):** Permite ingresar viajes de papa bruta antes de pasar por selección/clasificación (ej. *Capira Sucia*, *Pastusa Sucia*).
2. **Clasificada Principal (`CLASIFICADA`):** Producto comercial principal listo para venta (ej. *Capira Primera*, *Capira Tronco*, *Capira Medio Pollo*).
3. **Subproducto (`SUBPRODUCTO`):** Derivados de menor valor comercial obtenidos al clasificar, los cuales cuentan con un costo unitario de referencia sugerido.

> **Flexibilidad de compra:** El negocio puede comprar tanto un producto tipo `SUCIA` (para clasificarlo después) como comprar directamente variedades ya `CLASIFICADAS` listas para la venta.

### 6.2 Productos Iniciales (Semilla)
- `Capira Sucia (Sin Clasificar)` — Tipo: `SUCIA`
- `Capira Primera` — Tipo: `CLASIFICADA`
- `Capira Tronco` — Tipo: `CLASIFICADA`
- `Capira Medio Pollo` — Tipo: `CLASIFICADA`
- `Capira Menuda` — Tipo: `SUBPRODUCTO`
- `Capira Peladora` — Tipo: `SUBPRODUCTO`
- `Capira Rechazo` — Tipo: `SUBPRODUCTO`
- `Capira Sobras` — Tipo: `SUBPRODUCTO`

### 6.3 Escalabilidad del Catálogo
El usuario puede crear sin intervención técnica nuevas variedades (*Nevada*, *Roja*, *Pastusa*, *Puracé*, *Única*, etc.) con sus respectivas clasificaciones.

### 6.4 Datos de Producto
- `Nombre` (único)
- `Variedad` (ej. Capira, Pastusa, Nevada)
- `Tipo` (`SUCIA` | `CLASIFICADA` | `SUBPRODUCTO`)
- `Peso estándar por bulto (Kg)` (`50.00 Kg` por defecto, configurable por producto)
- `Costo unitario de referencia` (opcional; usado como valor sugerido al ingresar subproductos en una clasificación)
- `Stock actual (Bultos)` (calculado/controlado transaccionalmente)
- `Costo promedio ponderado actual` (moneda por bulto)
- `Estado` (`Activo` / `Inactivo`)
- `Observaciones`

---

## 7. Reglas de Medición y Precisión Numérica

### 7.1 Unidad Operativa Oficial
- La unidad oficial de inventario, compra, clasificación, merma y venta es el **`Bulto`**.
- Todos los saldos y movimientos de inventario se almacenan exclusivamente en bultos.

### 7.2 Cantidades Fraccionadas y Precisión Decimal
- Se permiten fracciones decimales de bulto (ej. `0.25`, `0.50`, `1.50`, `10.75` bultos).
- **Regla técnica estricta:** Queda prohibido el uso de coma flotante binaria (`Float` / `Double`) en base de datos y lógica financiera.
  - Cantidades en bultos: `DECIMAL(12, 2)` (mínimo `0.01` bultos).
  - Valores monetarios (COP): `DECIMAL(14, 2)` con redondeo estándar comercial (`HALF_UP`).

### 7.3 Conversión Informativa a Kilogramos
- La equivalencia en kilogramos se calcula únicamente con fines informativos en pantalla y reportes usando el atributo del producto:
  `Kilogramos Informativos = Cantidad en Bultos × Peso Estándar por Bulto del Producto (50 Kg por defecto)`.

---

## 8. Gestión de Inventario

- **Operaciones controladas en Kardex:** Compras, Ventas, Devoluciones de Venta, Salidas/Entradas por Clasificación, Mermas, Ajustes de Inventario y Reversiones por Anulación.
- **Inventario Negativo Prohibido:** El sistema impedirá cualquier registro, salida o anulación de entrada cuya ejecución deje el stock de un producto por debajo de `0.00` bultos. Se aplicará bloqueo transaccional en base de datos (`SELECT ... FOR UPDATE` + restricción `CHECK (stock_bultos >= 0)`).
- **Gestión sin Lotes:** Se mantienen existencias acumuladas y un único costo promedio ponderado vigente por producto.

---

## 9. Clasificación de Inventario

### 9.1 Descripción del Proceso
En el proceso de selección/clasificación sale una cantidad de un **Producto Origen** (ej. *Capira Sucia* o *Capira Primera* por seleccionar) y se transforma en uno o varios **Productos Destino** (un producto principal + subproductos), pudiendo generar una **Pérdida / Merma física** (tierra, papa podrida, deshidratación).

### 9.2 Regla de Balance de Masa (Físico)
La suma en bultos de todos los productos generados más la pérdida debe ser exactamente igual a la cantidad de bultos tomada del producto origen:

```text
Cantidad Origen = Bultos Producto Principal + Σ(Bultos Subproductos) + Cantidad Perdida
```

**Ejemplo físico:**
- **Entrada (Origen):** `20.00 bultos` de *Capira Sucia* (a un costo promedio vigente de `$90.000 / bulto` → Valor total saliente = `$1.800.000`).
- **Resultado (Destino):**
  - `15.00 bultos` *Capira Primera* (Producto Principal)
  - `3.00 bultos` *Capira Menuda* (Subproducto)
  - `1.00 bulto` *Capira Rechazo* (Subproducto)
  - `0.50 bultos` *Capira Sobras* (Subproducto)
  - `0.50 bultos` *Pérdida por clasificación*
- **Verificación:** `15.00 + 3.00 + 1.00 + 0.50 + 0.50 = 20.00 bultos` ✅

### 9.3 Regla Matemática de Valoración y Absorción de Merma
Para conservar exactamente el valor contable del inventario sin inflar artificialmente el costo de los subproductos:

1. **Valor Total de Origen (`V_origen`):**
   `V_origen = Cantidad Origen × Costo Promedio Vigente del Producto Origen`
2. **Valoración de Subproductos (`V_sub`):**
   Cada subproducto `k` recibe un costo unitario asignado `c_sub[k]` (precargado con el `costo_referencia` del catálogo y editable por el usuario durante la clasificación):
   `V_sub = Σ (Bultos_Subproducto[k] × c_sub[k])`
   - *Validación obligatoria:* `V_sub` no puede superar `V_origen`.
3. **Absorción en Producto Principal (`c_principal`):**
   El producto marcado como **Principal** en la clasificación absorbe el remanente completo del valor de origen (incluyendo el costo monetario de los bultos perdidos):
   ```text
   Costo Unitario Entrada Principal = (V_origen - V_sub) / Bultos Producto Principal
   ```
   - *Caso borde:* Si en una clasificación excepcional no se obtiene producto principal (`Bultos Producto Principal = 0`) y `V_origen > V_sub`, el remanente `(V_origen - V_sub)` se registra directamente como **Gasto por Merma en Clasificación**.
4. **Actualización de Promedio Ponderado:**
   Cada línea resultante (principal y subproductos) ingresa a su respectivo producto recalculando su **Costo Promedio Ponderado**.

### 9.4 Datos de Clasificación
- `Consecutivo`, `Fecha`, `Producto origen`, `Cantidad origen`, `Costo unitario origen`, `Detalle de productos destino` (`producto`, `es_principal`, `cantidad_bultos`, `costo_unitario_asignado/calculado`), `Cantidad perdida`, `Observaciones`, `Usuario`.

---

## 10. Compras y Costo Integral de Adquisición

### 10.1 Estructura Multi-ítem y Costos Capitalizables
Toda compra posee un encabezado y `N` líneas de productos comprados al proveedor, además de los costos logísticos y de adecuación necesarios para dejar la papa disponible (`Lavada`, `Flete`, `Descargue`).

### 10.2 Datos de Compra
- **Encabezado:** `Consecutivo (CP-...)`, `Fecha`, `Proveedor`, `Modalidad de Pago al Proveedor` (`CONTADO` | `CREDITO`), `Medio de Pago` (si es contado: `EFECTIVO` | `TRANSFERENCIA`), `Fecha de Vencimiento` (si es crédito), `Costo Lavada`, `Costo Flete`, `Costo Descargue`, `Observaciones`, `Usuario`.
- **Detalle por línea:** `Producto`, `Cantidad (Bultos)`, `Precio Unitario Papa`, `Descuento línea`, `Subtotal Papa`, `Costo Adicional Prorrateado`, `Costo Unitario Integral`.

### 10.3 Prorrateo y Desacople Caja vs. Costo (Prevención de Doble Conteo)
1. **Prorrateo por volumen (bultos):** Si una compra incluye varios productos, la suma `Costos Adicionales = Lavada + Flete + Descargue` se distribuye entre las líneas de forma proporcional a la **cantidad de bultos** de cada línea:
   ```text
   Costo Adicional por Bulto = (Lavada + Flete + Descargue) / Total Bultos de la Compra
   Costo Unitario Integral Línea = (Subtotal Neto Línea / Bultos Línea) + Costo Adicional por Bulto
   ```
2. **Pago separado de costos adicionales sin doble contabilización y control por rubro:**
   - La deuda o pago de la papa corresponde al `Proveedor`, mientras que `Lavada`, `Flete` y `Descargue` suelen pagarse en efectivo o transferencia a terceros (lavadores, transportadores, coteros) en el momento de la compra o posteriormente.
   - La entidad `Compra` lleva control explícito del monto ya desembolsado por cada rubro (`costo_lavada_pagado`, `costo_flete_pagado`, `costo_descargue_pagado`), impidiendo que la suma pagada desde Caja supere el costo capitalizado registrado.
   - Al desembolsar estos rubros desde Caja (en el acto o después vinculándolos a la `Compra` e indicando el rubro), el movimiento de Caja se marca con naturaleza **`COSTO_CAPITALIZABLE_COMPRA`**.
   - **Efecto financiero exacto:** Resta dinero del arqueo de Caja (`Efectivo` o `Transferencia`), pero **NO se suma como Gasto Operativo** en el Estado de Resultados, ya que su costo ya quedó capitalizado dentro del valor del inventario y afectará la utilidad vía **Costo de Ventas** cuando se venda la papa.

### 10.4 Modalidades frente al Proveedor
- **Compra de Contado:** Genera `Entrada a Inventario (a Costo Integral)` + `Salida de Caja (Efectivo o Transferencia)` por el valor neto pagado al proveedor.
- **Compra a Crédito:** Genera `Entrada a Inventario (a Costo Integral)` + `Cuenta por Pagar al Proveedor` con fecha de vencimiento (permitiendo abono inicial opcional si aplica).

---

## 11. Ventas y Devoluciones

### 11.1 Modalidades de Venta (Soporte de Pago Mixto)
- **Venta de Contado:** Genera `Salida de Inventario` + `Ingreso en Caja` (`EFECTIVO` o `TRANSFERENCIA`). Puede registrarse a nombre de un cliente específico o usando el cliente predefinido **`Cliente Mostrador`**.
- **Venta a Crédito (pura o con Abono Inicial):**
  - Requiere un cliente nominal (distinto de `Cliente Mostrador`) y valida su nivel de riesgo y cupo.
  - Permite registrar un **Abono Inicial opcional** en el mismo formulario (`EFECTIVO` o `TRANSFERENCIA`).
  - Genera `Salida de Inventario` + `Ingreso en Caja` (por el abono inicial, si es `> 0`) + `Cuenta por Cobrar` por el `Saldo Pendiente = Total Venta - Abono Inicial`, asignando `Fecha de Vencimiento` (calculada según los días de plazo del cliente o editable).

### 11.2 Estructura y Captura Ágil desde Cuaderno
- **Multi-ítem:** Encabezado (`Consecutivo FV-...`, `Fecha`, `Cliente`, `Vendedor Referencia` [texto libre/selector opcional para reflejar el vendedor del cuaderno], `Modalidad`, `Fecha Vencimiento`, `Total`, `Abono Inicial`, `Medio de Pago`, `Observaciones`) + `N` líneas (`Producto`, `Cantidad Bultos`, `Precio Unitario Pactado`, `Descuento`, `Subtotal`).
- **Congelamiento del Costo de Ventas:** Cada línea de venta guarda el `costo_unitario_promedio_historico` vigente al instante de la venta para calcular con exactitud la utilidad histórica y procesar eventuales devoluciones.
- **Política de Precios:** Precio libre negociado por operación; los descuentos comerciales por línea disminuyen directamente el valor de la venta (no generan movimientos ficticios en caja).

### 11.3 Devoluciones de Venta (Parciales o Totales)
Cuando un cliente devuelve bultos de una venta registrada:
1. Se valida que la cantidad devuelta acumulada no supere la cantidad originalmente vendida en esa línea.
2. Reingresan los bultos al inventario al **`costo_unitario_promedio_historico`** con el que salieron en esa venta, recalculando el promedio ponderado del producto.
3. **Compensación financiera:**
   - Si la venta tenía `Saldo Pendiente` a crédito, reduce primero la cuenta por cobrar de esa venta (y del cliente).
   - Si excede el saldo pendiente o la venta fue de contado, registra un `Egreso de Caja` por reembolso (`EFECTIVO` o `TRANSFERENCIA`) en la **sesión de caja abierta actual**.

---

## 12. Clientes y Gestión de Cartera

### 12.1 Datos del Cliente
- `Nombre / Razón Social`, `Documento / NIT` (opcional), `Teléfono`, `Dirección / Ubicación`, `Nivel de Riesgo`, `Días de Plazo por Defecto` (ej. `8`, `15`, `30` días), `Cupo Máximo de Crédito` (opcional), `Saldo Actual por Cobrar`, `Es Cliente Mostrador` (booleano único del sistema), `Estado` (`Activo`/`Inactivo`), `Observaciones`.

### 12.2 Reglas Operativas por Nivel de Riesgo
| Nivel de Riesgo | Comportamiento del Sistema en Ventas |
| :--- | :--- |
| **`EXCELENTE` / `BUENO`** | Permite ventas de contado y crédito. Muestra aviso informativo si supera su `Cupo Máximo` o tiene facturas vencidas. |
| **`REGULAR`** | Permite contado y crédito mostrando alerta destacada de saldo actual y facturas próximas a vencer o vencidas. |
| **`RESTRINGIDO`** | Permite contado; si intenta comprar a crédito teniendo **cartera vencida** o superando su **cupo de crédito**, exige confirmación explícita con motivo registrado en auditoría. |
| **`BLOQUEADO`** | **Bloquea totalmente ventas a crédito** (únicamente permite ventas `CONTADO` pagadas al 100%). |

### 12.3 Imputación de Abonos (FIFO Automático o Selección de Factura)
Al registrar un **Abono de Cliente** (`RC-...`):
- Se indica `Monto Recibido`, `Medio de Pago` (`EFECTIVO` | `TRANSFERENCIA`), `Referencia` (opcional) y, si hubo rebaja al cobrar, un `Descuento por Pronto Pago` opcional (que disminuye la deuda como gasto/menor ingreso financiero sin fingir entrada de efectivo en caja).
- **Aplicación a facturas:** Por defecto, el sistema distribuye el abono automáticamente por **antigüedad (`FIFO`)** desde la venta con saldo pendiente más antigua hacia la más reciente, permitiendo también al usuario elegir manualmente a qué factura(s) específica(s) imputar el pago. Esto mantiene actualizado el saldo individual de cada factura y habilita el cálculo exacto de **Cartera Vencida**.

---

## 13. Proveedores y Cuentas por Pagar

### 13.1 Datos del Proveedor
- `Nombre`, `Documento / NIT` (opcional), `Teléfono`, `Ubicación / Zona / Vereda`, `Saldo Actual por Pagar`, `Estado` (`Activo`/`Inactivo`), `Observaciones`.

### 13.2 Operaciones y Pagos
- Crear y actualizar proveedor, consultar estado de cuenta e historial de compras/pagos.
- **Pagos parciales o totales (`CE-...`):** Registran `Monto Pagado`, `Medio de Pago` (`EFECTIVO` | `TRANSFERENCIA`), `Descuento por Pronto Pago Obtenido` (opcional, sin afectar efectivo) e imputan el pago a una compra específica o por **FIFO** automático sobre las compras a crédito abiertas.

---

## 14. Gestión de Caja y Medios de Pago

### 14.1 Separación de Bolsas por Medio de Pago
Todo movimiento monetario del sistema especifica obligatoriamente su `Medio de Pago`:
- **`EFECTIVO`:** Dinero físico en gaveta/caja de la bodega.
- **`TRANSFERENCIA`:** Pagos recibidos o enviados por medios digitales/bancarios (ej. Bancolombia, Nequi, Daviplata, llave/QR), registrando referencia/comprobante opcional.

### 14.2 Apertura de Sesión de Caja y Jornada Operativa
- Cada jornada opera sobre una **`SesionCaja`** con `fecha_operativa` y estado `ABIERTA`.
- La apertura toma automáticamente como saldo inicial el **`Saldo Real` declarado en el cierre inmediatamente anterior** (separado en `Saldo Inicial Efectivo` y `Saldo Inicial Transferencias`).
- No puede abrirse una nueva sesión de caja mientras exista una sesión anterior en estado `ABIERTA` (lo cual permite terminar de transcribir el cuaderno del día, cerrar formalmente esa jornada y luego abrir la siguiente).
- **Regla de `fecha_operativa`:** Toda operación monetaria (`Compra`, `Venta`, `DevolucionVenta`, `AbonoCliente`, `PagoProveedor`, `MovimientoCaja`, `MovimientoPrestamo`) exige una `SesionCaja` en estado `ABIERTA` y registra tanto su marca temporal real (`created_at`) como la `fecha_operativa` heredada de la sesión abierta, garantizando coherencia exacta entre reportes por fecha y arqueo de caja.

### 14.3 Categorías de Ingresos de Caja
- `Venta de Contado` / `Abono Inicial de Venta` *(automáticos desde Ventas)*
- `Abono de Cartera Clientes` *(automático desde Cartera)*
- `Desembolso de Préstamo Recibido` *(automático desde Préstamos)*
- `Cobro / Devolución de Préstamo Concedido` *(automático desde Préstamos)*
- `Ajuste por Sobrante de Caja` *(automático al cerrar con sobrante)*
- `Otros Ingresos Operativos` *(manual)*

### 14.4 Categorías de Egresos de Caja
- **Asociados a Inventario/Cartera/Deuda:**
  - `Compra de Contado` / `Pago a Proveedor`
  - `Costo Capitalizable de Compra` (`Lavada`, `Flete`, `Descargue` vinculados a una compra — *no van a gasto operativo*)
  - `Reembolso por Devolución de Venta`
  - `Préstamo Concedido` (a propietario, empleado o tercero)
  - `Pago de Préstamo Externo` (separado internamente en `Abono a Capital` + `Intereses / Gasto Financiero`)
- **Gastos Operativos del Negocio (afectan Utilidad Operativa Neta):**
  - `Cargue y Descargue Operativo` *(no vinculado a entrada de compra)*
  - `Flete / Transporte Operativo` *(ej. entregas o acarreos no capitalizables)*
  - `Costales y Empaques`
  - `Salarios / Jornales`
  - `Subsidio`
  - `Servicios Públicos`
  - `Cafetería y Alimentación`
  - `Papelería y Aseo`
  - `Propina`
  - `Pasada / Peajes / Parqueadero`
  - `Seguro`
  - `Coomerca / Administración Plaza`
  - `Gastos Bancarios / Comisiones`
  - `Ajuste por Faltante de Caja` *(automático al cerrar con faltante)*
  - `Otros Gastos Operativos`

> **Nota:** Se elimina `"Descuento"` como categoría de movimiento físico de Caja. Todo descuento comercial o por pronto pago se refleja en la transacción de venta, compra o cartera correspondiente.

---

## 15. Gestión de Préstamos

El módulo controla tanto **Cuentas por Cobrar por Préstamos** como **Obligaciones Financieras por Pagar**:

### 15.1 Préstamos Concedidos (`POR_COBRAR`)
- **Destinatarios:** `Propietario` (retiros retornables del dueño), `Empleados / Coteros` (anticipos o vales) y `Terceros`.
- **Desembolso:** Genera un `Egreso de Caja` (`EFECTIVO` o `TRANSFERENCIA`) y aumenta el saldo por cobrar del préstamo.
- **Abono / Devolución:** Genera un `Ingreso de Caja` y disminuye el saldo pendiente del préstamo (permitiendo registrar intereses a favor opcionales si aplica).

### 15.2 Préstamos Externos Recibidos (`POR_PAGAR`)
- **Acreedores:** `Bancos`, `Prestamistas`, `Socios`, `Terceros`.
- **Creación / Desembolso:** Registra la obligación principal. Puede ingresar dinero a Caja (`EFECTIVO` o `TRANSFERENCIA`) o marcarse como desembolso directo externo (ej. crédito bancario usado directamente fuera de caja).
- **Pago de Cuotas (Separación Capital vs. Intereses):** Cada pago especifica:
  - `Abono a Capital`: Disminuye el `saldo_capital` de la deuda.
  - `Intereses / Costos Financieros`: No disminuye el capital de la deuda; se contabiliza como **Gasto Financiero** para el cálculo de la Utilidad Operativa Neta.
  - La suma (`Capital + Intereses`) genera el `Egreso de Caja` correspondiente.

---

## 16. Mermas y Ajustes de Inventario

### 16.1 Motivos de Merma Permitidos
- `Daño físico`, `Descomposición / Pudrición`, `Error Operativo`, `Ajuste Autorizado`, `Otros` (con observación obligatoria).

### 16.2 Efecto en Inventario y Rentabilidad
- Disminuye la cantidad de bultos disponibles del producto.
- Se valora al **`Costo Promedio Ponderado` vigente** en el instante del registro (`Costo Total Merma = Bultos Merma × Costo Promedio Vigente`), manteniendo inalterado el costo unitario promedio de los bultos buenos restantes.
- No mueve Caja ni genera venta; su valor monetario se acumula como **Costo de Mermas** restando en la **Utilidad Operativa Neta** del período.

---

## 17. Cierre Diario de Caja

### 17.1 Conciliación Dual (`Efectivo` y `Transferencias`)
Al cierre de la jornada se concilian por separado ambas bolsas (`Efectivo` en gaveta y `Transferencias`):

```text
Total Entradas (por medio) = Ventas Contado + Abonos Iniciales + Abonos Cartera
                           + Préstamos Recibidos/Cobrados + Otros Ingresos

Total Salidas (por medio)  = Compras Contado + Pagos Proveedor + Costos Capitalizables Pagados
                           + Reembolsos Devolución + Gastos Operativos
                           + Préstamos Concedidos + Pagos Préstamos (Capital + Intereses)

Saldo Esperado (por medio) = Saldo Inicial + Total Entradas - Total Salidas
Diferencia (por medio)     = Saldo Real Declarado - Saldo Esperado
```

### 17.2 Tratamiento de Diferencias y Bloqueo de Período
1. Si `Diferencia ≠ 0`, el usuario debe ingresar una **observación explicativa obligatoria** y el sistema genera automáticamente un registro auditado de ajuste (`Ajuste por Sobrante` o `Ajuste por Faltante`) para que la siguiente apertura arranque exactamente con el **`Saldo Real Declarado`**.
2. **Inmutabilidad post-cierre:** Una vez una `SesionCaja` cambia a estado **`CERRADA`**, queda **bloqueado** insertar, editar o eliminar movimientos dentro de esa sesión o fecha operativa cerrada. Cualquier anulación o devolución posterior deberá impactar en la sesión `ABIERTA` actual.

---

## 18. Método de Costeo y Cálculo de Rentabilidad

### 18.1 Método Oficial de Valoración: Promedio Ponderado Móvil
Cada entrada a inventario (Compra a Costo Integral, Entrada por Clasificación o Reingreso por Devolución de Venta) recalcula el costo unitario promedio del producto:

```text
Nuevo Costo Promedio = (Valor Inventario Existente + Valor Nueva Entrada)
                       / (Cantidad Bultos Existente + Cantidad Bultos Nueva Entrada)
```
*(Si la existencia previa era `0.00`, el nuevo costo promedio es igual al costo unitario de la nueva entrada).*

### 18.2 Niveles de Rentabilidad (`OBJ-05`)
1. **Utilidad Bruta** *(calculable por venta, producto, cliente, vendedor de referencia y rango de fechas)*:
   ```text
   Ventas Netas   = Ventas Brutas - Descuentos en Línea - Devoluciones de Venta
   Costo Ventas   = Σ (Bultos Netos Vendidos × Costo Promedio Histórico de Salida)
   Utilidad Bruta = Ventas Netas - Costo de Ventas
   Margen Bruto % = (Utilidad Bruta / Ventas Netas) × 100
   ```
2. **Utilidad Operativa Neta** *(calculable por rango de fechas / estado de resultados interno)*:
   ```text
   Utilidad Operativa Neta = Utilidad Bruta
                           - Costo de Mermas (directas + remanentes sin principal)
                           - Gastos Operativos (no capitalizables)
                           - Gastos Financieros (intereses préstamos + descuentos pronto pago cedidos)
                           + Ingresos Otros / Descuentos pronto pago obtenidos
                           ± Ajustes por Diferencias de Caja
   ```

---

## 19. Reportes y Exportación Contable (Puente con SIGO)

Todos los reportes permiten filtrar por rango de fechas y cuentan con **exportación offline en 1 clic a CSV y Excel (`.xlsx`)** para facilitar la carga o conciliación en **SIGO**:

- **Inventario:** Existencias actuales valorizadas (bultos, Kg informativos, costo promedio, valor total), Kardex detallado por producto, Historial de clasificaciones (rendimiento y merma), Reporte de mermas y ajustes.
- **Ventas y Devoluciones:** Ventas por período, por cliente, por producto, por vendedor de referencia (cuaderno) y reporte de devoluciones.
- **Cartera (Clientes):** Cartera general, **Cartera vencida y edades de mora** (`Al día`, `1-15`, `16-30`, `>30` días según `fecha_vencimiento`), Estado de cuenta por cliente e Historial de abonos.
- **Proveedores y Compras:** Compras con desglose de Costo Integral (`Papa`, `Lavada`, `Flete`, `Descargue`), Saldos pendientes por pagar, Cuentas por pagar vencidas y Estado de cuenta por proveedor.
- **Caja y Préstamos:** Flujo de caja detallado (`Efectivo` vs. `Transferencia`), Relación de gastos por categoría, Historial de cierres diarios y Estado de préstamos (por cobrar y por pagar con capital vs. intereses).
- **Rentabilidad y Analítica:** Estado de Resultados Interno (`Utilidad Bruta` hasta `Utilidad Operativa Neta`), Rentabilidad por producto y cliente, Top clientes y Top productos.

---

## 20. Impresión y Documentos PDF

- Todos los comprobantes se generan en el servidor de forma **100% offline** como archivos **PDF descargables e imprimibles únicamente en formato Media Carta / A4**.
- Incluyen encabezado configurable del negocio y **numeración consecutiva legible** automática:

| Código | Documento PDF | Contenido Mínimo |
| :--- | :--- | :--- |
| **`FV-######`** | **Comprobante de Venta** | Consecutivo, fecha, cliente, vendedor ref., tabla de productos (bultos, precio, descuento, subtotal), total, modalidad, abono inicial, saldo pendiente y fecha de vencimiento. |
| **`CP-######`** | **Liquidación / Soporte de Compra** | Consecutivo, fecha, proveedor, productos comprados, precios, subtotal papa, costos adicionales registrados, modalidad y saldo por pagar al proveedor. |
| **`RC-######`** | **Recibo de Abono de Cliente** | Consecutivo, fecha, cliente, medio de pago, valor recibido, descuento pronto pago (si aplica), facturas afectadas, saldo anterior y nuevo saldo pendiente. |
| **`CE-######`** | **Comprobante de Pago a Proveedor** | Consecutivo, fecha, proveedor, medio de pago, valor pagado, compras afectadas, saldo anterior y saldo pendiente actual. |
| **`DV-######`** | **Nota de Devolución de Venta** | Consecutivo, fecha, venta origen (`FV`), cliente, productos y bultos devueltos, valor acreditado a cartera o reembolsado en caja. |
| **`CC-######`** | **Acta de Cierre Diario de Caja** | Consecutivo, fecha operativa, usuario, resumen de saldos iniciales, entradas, salidas, saldo esperado, saldo real y diferencia tanto para **Efectivo** como para **Transferencias**, y observaciones. |

---

## 21. Auditoría, Anulaciones y Reversiones

### 21.1 Inmutabilidad Financiera
Ninguna transacción financiera o de inventario (`Compra`, `Venta`, `Devolución`, `Abono`, `Pago`, `Clasificación`, `Merma`, `MovimientoCaja`, `Préstamo`, `CierreCaja`) podrá eliminarse físicamente (`DELETE` prohibido).

### 21.2 Reglas de Anulación y Reversión Segura
1. **Motivo obligatorio:** Toda anulación, ajuste o reversión exige texto justificativo.
2. **Bloqueo por documentos dependientes activos:** No se permite anular una `Compra` que tenga `PagoProveedor` activos asociados, ni una `Venta` que tenga `AbonoCliente` o `DevolucionVenta` activas asociadas; primero deben anularse los documentos dependientes.
3. **Protección contra stock negativo:** Si se intenta anular una `Compra` o `Clasificación` cuyos bultos ya fueron vendidos o consumidos y cuya reversión dejaría algún producto con stock `< 0`, **el sistema bloqueará la anulación** indicando el faltante.
4. **Recálculo de costo promedio y protección de valor negativo:** Al anular una entrada válida cuyo stock aún existe, se restan las unidades y su valor de entrada original recalculando el costo promedio del stock remanente (si el stock queda en `0`, el costo promedio se conserva como última referencia). Si debido a salidas intermedias a otro costo el valor monetario remanente resulta `< 0`, **el sistema bloqueará la anulación** exigiendo un ajuste manual de inventario/costo.
5. **Respeto a cajas cerradas:** Si se anula una operación monetaria cuya sesión de caja original ya está **`CERRADA`**, no se modifica el cierre histórico; el sistema genera automáticamente un **movimiento compensatorio de reversión** dentro de la `SesionCaja` actualmente **`ABIERTA`**.

### 21.3 Registro de Auditoría
Toda acción crítica almacena: `Fecha y Hora exacta (America/Bogota)`, `Usuario`, `Entidad`, `ID Registro`, `Acción`, `Valor Anterior (JSON)`, `Valor Nuevo (JSON)`, `Motivo` e `IP local`.

---

## 22. Requisitos No Funcionales (RNF)

- **RNF-01 Operación 100% Offline:** Cero dependencias de Internet o CDNs externos.
- **RNF-02 Seguridad:** Inicio de sesión obligatorio con JWT, contraseñas almacenadas con **hash irreversible (`argon2` o `bcrypt`)**, bloqueo básico ante intentos fallidos repetidos y validación activa del estado del usuario.
- **RNF-03 Zona Horaria Consistente:** Base de datos PostgreSQL y contenedor Backend configurados explícitamente en **`TZ=America/Bogota` (`UTC-5`)** para garantizar cortes diarios exactos sin desfase de medianoche UTC.
- **RNF-04 Rendimiento y Concurrencia:** Operaciones transaccionales habituales en `< 1 segundo` en LAN, ejecutadas dentro de transacciones ACID con control de bloqueo a nivel de fila.
- **RNF-05 Estrategia de Respaldo y Recuperación (Regla Local + Externa):**
  - **Automático diario:** Tarea programada local que ejecuta `pg_dump` comprimido con rotación de copias hacia un directorio montado configurable (idealmente unidad USB externa, segundo disco o carpeta sincronizada cuando haya red).
  - **Manual desde UI:** Botón en el módulo de Configuración para **descargar inmediatamente** un respaldo completo al equipo desde donde se navega y guía/script documentado de restauración rápida ante fallo del PC principal.
- **RNF-06 Diseño Responsive y Productividad:** Optimizado para digitación rápida en PC de escritorio y visualización fluida en tablets y celulares.

---

## 23. Modelo Conceptual (24 Entidades)

### A. Configuración, Seguridad y Auditoría (3)
1. **`Configuracion`:** Datos del negocio (encabezado PDF), prefijos y consecutivos (`FV`, `CP`, `RC`, `CE`, `DV`, `CC`, `CL`), parámetros de respaldo.
2. **`Usuario`:** `id`, `username`, `password_hash`, `nombre`, `rol` (`ADMINISTRADOR`), `activo`, `ultimo_acceso`.
3. **`Auditoria`:** `id`, `fecha_hora`, `usuario_id`, `entidad`, `entidad_id`, `accion`, `valor_anterior`, `valor_nuevo`, `motivo`, `ip_origen`.

### B. Catálogos Maestros (3)
4. **`Producto`:** `id`, `nombre`, `variedad`, `tipo` (`SUCIA` | `CLASIFICADA` | `SUBPRODUCTO`), `peso_bulto_kg`, `costo_referencia`, `stock_bultos`, `costo_promedio`, `activo`, `observaciones`.
5. **`Cliente`:** `id`, `nombre`, `documento`, `telefono`, `direccion`, `es_mostrador`, `nivel_riesgo`, `dias_plazo_defecto`, `cupo_credito`, `saldo_por_cobrar`, `activo`, `observaciones`.
6. **`Proveedor`:** `id`, `nombre`, `documento`, `telefono`, `ubicacion`, `saldo_por_pagar`, `activo`, `observaciones`.

### C. Compras y Proveedores (4)
7. **`Compra`:** Encabezado multi-ítem con `fecha_operativa`, costos adicionales (`costo_lavada`, `costo_flete`, `costo_descargue`) y su control pagado (`costo_lavada_pagado`, `costo_flete_pagado`, `costo_descargue_pagado`), modalidad, vencimiento, totales y saldo pendiente al proveedor.
8. **`DetalleCompra`:** Producto, cantidad en bultos, precio unitario papa, descuento, costo adicional prorrateado y costo unitario integral resultante.
9. **`PagoProveedor`:** Consecutivo `CE`, fecha, `fecha_operativa`, proveedor, monto pagado, descuento pronto pago, medio de pago y referencia.
10. **`AplicacionPagoProveedor`:** Relación de montos aplicados por compra (`FIFO` o manual).

### D. Ventas, Devoluciones y Cartera (6)
11. **`Venta`:** Consecutivo `FV`, fecha, `fecha_operativa`, cliente, `vendedor_referencia`, modalidad, vencimiento, totales, `abono_inicial`, `saldo_pendiente` y estado.
12. **`DetalleVenta`:** Producto, cantidad en bultos, cantidad devuelta acumulada, precio pactado, descuento, subtotal y `costo_unitario_promedio_historico`.
13. **`DevolucionVenta`:** Consecutivo `DV`, fecha, `fecha_operativa`, venta origen, total devuelto, monto aplicado a cartera y monto reembolsado en caja.
14. **`DetalleDevolucionVenta`:** Línea de venta afectada, cantidad de bultos reingresados y costo histórico restaurado.
15. **`AbonoCliente`:** Consecutivo `RC`, fecha, `fecha_operativa`, cliente, monto recibido, descuento pronto pago, medio de pago y referencia.
16. **`AplicacionAbonoCliente`:** Relación de montos aplicados por factura de venta (`FIFO` o manual).

### E. Inventario y Transformación (4)
17. **`ClasificacionInventario`:** Encabezado con consecutivo `CL`, producto origen, cantidad origen, costo total origen y pérdida en bultos.
18. **`DetalleClasificacion`:** Producto destino, indicador `es_principal`, cantidad generada y costo unitario resultante.
19. **`Merma`:** Producto, cantidad en bultos, costo promedio histórico, costo total de merma y motivo.
20. **`MovimientoInventario`:** Kardex inmutable de cada entrada/salida con saldo en bultos y costo promedio resultante.

### F. Caja y Préstamos (4)
21. **`SesionCaja`:** Jornada (`fecha_operativa`, estado `ABIERTA`/`CERRADA`, consecutivo `CC` al cerrar) con saldos iniciales, esperados, reales y diferencias para `EFECTIVO` y `TRANSFERENCIA`.
22. **`MovimientoCaja`:** Tabla unificada (`INGRESO` | `EGRESO`), `naturaleza` (operativo, capitalizable de compra, cartera, préstamo, ajuste, reversión), categoría, `medio_pago`, monto y vínculo polimórfico al documento origen.
23. **`Prestamo`:** Tipo (`POR_COBRAR` | `POR_PAGAR`), categoría de tercero, nombre del tercero, monto principal, `saldo_capital` y estado.
24. **`MovimientoPrestamo`:** Historial de desembolsos y pagos separando `abono_capital` y `monto_intereses`, vinculado a `MovimientoCaja` cuando mueve fondos.

---

## 24. Arquitectura Aprobada y Decisiones (ADRs)

### Estilo Arquitectónico: Monolito Modular con Punto de Entrada Único
```text
[ Navegador PC / Tablet / Móvil en LAN ]
                   │  (HTTP puerto único vía Nginx)
                   ▼
     [ Contenedor Nginx Reverse Proxy ]
        ├── /          ──► SPA Estática (React 18 + Vite + TailwindCSS)
        └── /api/*     ──► API Monolito Modular (Node.js + TypeScript + Fastify)
                                      │
                                      ▼
                    [ PostgreSQL 16 (Volumen Persistente + Backups) ]
```

**Módulos del Backend:** `Auth & Usuarios`, `Configuración & Backups`, `Catálogos`, `Inventario & Clasificación`, `Compras & Proveedores`, `Ventas, Devoluciones & Cartera`, `Caja & Préstamos`, `Reportes, PDFs & Exportación`, `Auditoría Transversal`.

---

### ADR-001: Arquitectura Monolítica Modular
- **Estado:** Aceptado.
- **Decisión:** Implementar un monolito modular desplegado localmente.
- **Revisar cuando:** Existan múltiples sedes/bodegas, más de 10 usuarios concurrentes o integración directa en nube con terceros.

### ADR-002: Operación Local On-Premises con Proxy Único (LAN Offline)
- **Estado:** Aceptado.
- **Decisión:** Operar 100% en red local sin Internet. **Nginx** actuará como servidor web del frontend y *reverse proxy* hacia `/api` en un único puerto local, evitando errores de CORS y facilitando el acceso desde tablets/celulares mediante la IP fija local (reserva DHCP en router) del PC anfitrión.

### ADR-003: Costeo Integral + Promedio Ponderado Móvil sin Doble Conteo
- **Estado:** Aceptado.
- **Decisión:** Valorar el inventario por Promedio Ponderado Móvil alimentado por el Costo Integral de Compra (`Papa + Lavada + Flete + Descargue` prorrateado por bultos), marcando el pago en caja de dichos costos adicionales como `COSTO_CAPITALIZABLE_COMPRA` para no restarlos nuevamente como gasto operativo.

### ADR-004: Inventario Basado en Bultos con Precisión `DECIMAL`
- **Estado:** Aceptado.
- **Decisión:** Toda la operación almacena existencias en bultos (`DECIMAL(12,2)`) y dinero en pesos (`DECIMAL(14,2)`). Los kilogramos son informativos según el `peso_bulto_kg` de cada producto (`50 Kg` por defecto).

### ADR-005: Inventario Acumulado sin Lotes y Absorción de Merma en Clasificación
- **Estado:** Aceptado.
- **Decisión:** No manejar lotes por venta; en clasificación, los subproductos toman un costo de referencia editable y el producto principal absorbe el costo restante y la merma física conservando el valor contable total.

### ADR-006: Stack Tecnológico Cerrado y Dockerizado
- **Estado:** Aceptado.
- **Decisión:** Orquestar con **Docker Compose** (con `TZ=America/Bogota` en todos los servicios):
  - **Backend:** Node.js LTS + TypeScript + **Fastify** + validación de esquemas (Zod / TypeBox).
  - **ORM y Base de Datos:** **Prisma ORM** + **PostgreSQL 16** con migraciones versionadas.
  - **Frontend:** **React 18** + TypeScript + **Vite** + **TailwindCSS** (servido en producción con **Nginx**).
  - **Documentos y Exportación Offline:** **PDFKit** (formato exclusivo Media Carta / A4) + generación local de CSV y `.xlsx`.
  - **Seguridad:** JWT + Hash `argon2` / `bcrypt`.

### ADR-007: Rol Único Operativo (`ADMINISTRADOR`) y Captura desde Cuaderno
- **Estado:** Aceptado.
- **Contexto:** En la operación actual el vendedor anota las ventas en cuaderno y una sola persona (auxiliar) digitaliza toda la operación en el sistema.
- **Decisión:** Unificar permisos en un único rol operativo completo (`ADMINISTRADOR`) manteniendo usuarios individuales para auditoría y priorizando una UX ágil de digitación y cierre por sesión de caja.
- **Revisar cuando:** Los vendedores pasen a registrar ventas directamente desde piso de bodega y se requiera restringir vistas financieras o cierres por rol.

---

## 25. Criterios Globales de Aceptación

- ✅ Operar 100% sin conexión a Internet en red local (LAN) con zona horaria `America/Bogota`.
- ✅ Gestionar productos tipo `SUCIA`, `CLASIFICADA` y `SUBPRODUCTO` en bultos fraccionados (`DECIMAL`).
- ✅ Registrar compras de contado y crédito prorrateando `Lavada`, `Flete` y `Descargue` sin doble cobro en gastos de caja.
- ✅ Registrar clasificaciones garantizando balance físico de bultos y conservación contable de costos con absorción de merma en el producto principal.
- ✅ Registrar ágilmente ventas de contado, crédito y mixtas (con abono inicial), validando riesgo/cupo del cliente e impidiendo inventario negativo.
- ✅ Procesar devoluciones parciales y totales de ventas restaurando costo histórico y ajustando cartera o caja.
- ✅ Aplicar abonos de clientes y pagos a proveedores por **FIFO automático** o selección manual de factura, controlando cartera vencida.
- ✅ Separar **Efectivo** y **Transferencias** en toda operación monetaria y en el arqueo/cierre diario de caja, bloqueando jornadas cerradas.
- ✅ Gestionar préstamos por cobrar (propietario, empleados, terceros) y por pagar (bancos, socios, terceros) separando capital e intereses.
- ✅ Calcular **Utilidad Bruta** y **Utilidad Operativa Neta** reales.
- ✅ Emitir los 6 comprobantes **PDF en tamaño Media Carta / A4** con numeración consecutiva legible y exportar reportes a **CSV / Excel (`.xlsx`)** para **SIGO**.
- ✅ Mantener auditoría inmutable completa y respaldos automáticos/manuales descargables.

---

## 26. Backlog de Implementación (MVP por Fases)

### Fase 1: Fundamentos, Seguridad, Catálogos y Auditoría Transversal
- Configuración de Docker Compose, Nginx proxy único, PostgreSQL 16 (`TZ=America/Bogota`), Prisma y esquema completo de 24 entidades.
- Autenticación JWT, gestión de usuarios nominativos (rol `ADMINISTRADOR`), validación de usuario activo y configuración general del negocio + consecutivos.
- Servicio/middleware transversal de **Auditoría inmutable**.
- CRUD de **Productos**, **Clientes** (incluyendo semilla de `Cliente Mostrador` y reglas de riesgo/plazo/cupo) y **Proveedores**.
- Módulo de **Respaldos (Backups)** automáticos locales/externos y descarga manual desde interfaz.

### Fase 2: Motor Base de Caja, Compras e Inventario
- Apertura y gestión base de **Sesiones de Caja** (`ABIERTA`) y registro unificado de `MovimientoCaja` (`EFECTIVO` y `TRANSFERENCIA`).
- Registro de **Compras** (contado y crédito) multi-ítem con prorrateo de **Costo Integral** (`Lavada`, `Flete`, `Descargue`) y pagos capitalizables separados.
- Motor transaccional de **Kardex**, **Promedio Ponderado Móvil** y bloqueo estricto contra inventario negativo.
- **Clasificación de Inventario** (balance de masa + valoración de subproductos y absorción de merma) y registro de **Mermas / Ajustes**.

### Fase 3: Ventas Ágiles, Devoluciones, Cartera y Proveedores
- Interfaz de digitación rápida de **Ventas** multi-ítem (contado, crédito y mixtas con abono inicial) y validaciones por Nivel de Riesgo.
- **Devoluciones de Venta** parciales y totales.
- **Abonos de Clientes** y **Pagos a Proveedores** con imputación **FIFO automática** o por factura y soporte de descuentos por pronto pago.
- Flujos de **Anulación y Reversión segura** (validando stock disponible y generando contrapartida en caja abierta cuando el día origen esté cerrado).

### Fase 4: Gastos Operativos, Préstamos y Cierre Diario de Caja
- Registro manual de ingresos y **Gastos Operativos** categorizados.
- Módulo completo de **Préstamos** (`POR_COBRAR` y `POR_PAGAR`) con separación de capital e intereses.
- **Cierre Diario de Caja** con arqueo dual (`Efectivo` vs. `Transferencia`), generación automática de ajustes por diferencia e inmutabilidad de jornadas cerradas.

### Fase 5: Reportes, Rentabilidad, PDFs (Media Carta/A4) y Exportación SIGO
- Reportes operativos y financieros completos: Inventario valorizado, Kardex, Cartera vencida por edades, Estado de cuenta de clientes/proveedores, Flujo de caja y **Estado de Resultados Interno (`Utilidad Bruta` y `Utilidad Operativa Neta`)**.
- Generación offline en servidor (PDFKit) de los **6 comprobantes PDF en formato Media Carta / A4**.
- Exportación offline a **CSV y Excel (`.xlsx`)** en todos los reportes.
