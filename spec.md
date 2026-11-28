# PapApp — Especificación Funcional y Técnica (`spec.md`)

- **Estado:** Aprobado para diseño detallado e implementación
- **Versión:** 2.1
- **Fecha:** Noviembre 2026

---

## 1. Resumen

**PapApp** es un sistema web interno y comercializable de gestión comercial, liquidación de viajes y lavado, inventario por calibres y pesos, cartera, cuentas por pagar, tesorería, préstamos y contabilidad patrimonial interna para empresas comercializadoras y lavaderos mayoristas de papa.

El sistema está diseñado a partir del flujo operativo real de plaza mayorista: permite liquidar en un solo paso la llegada de camiones de papa sucia (generando cuentas por pagar independientes para proveedor, lavaderos con tarifas por peso `50 Kg` / `65 Kg`, flete y descargue, y distribuyendo los bultos limpios con absorción de costo por marca `"X"`), transcribir masivamente el cuaderno diario de ventas sin descuadres de centavos (de forma manual o asistida mediante **transcripción inteligente de fotos del cuaderno con IA multimodal**), ejecutar cobros y pagos en lote por antigüedad (`FIFO`), cruzar cuentas de terceros que son simultáneamente clientes y proveedores/lavaderos, controlar caja dual (`Efectivo` y `Transferencias`) con fechas operativas flexibles y calcular la utilidad exacta mediante **Juego de Inventarios (`BALANCE`)** validado contra la **Prueba de Ecuación Patrimonial (`PYG`)**.

PapApp opera con un **núcleo 100% offline en red local (LAN)** llevando toda la contabilidad comercial y patrimonial de forma autónoma e interna (con conexión opcional únicamente si la empresa activa el asistente en la nube para lectura de fotos del cuaderno bajo esquema **BYOK**), arranca limpio desde cero e incluye un módulo de **Inicialización e Importación desde Excel/CSV** para que cualquier empresa compradora del sistema pueda migrar sus catálogos y saldos iniciales cuadrados desde el primer día.

---

## 2. Objetivos del Negocio

- **OBJ-01:** Conocer en tiempo real las existencias en bultos por variedad, calibre y presentación (`50 Kg`, `65 Kg` u otra configurada), bloqueando saldos negativos.
- **OBJ-02:** Liquidar en una sola pantalla los viajes de papa sucia (`Presupuesto`), creando automáticamente las cuentas por pagar o pagos de contado independientes al proveedor, hasta dos lavaderos, transportador y descargue, e ingresando los bultos ya clasificados directo al inventario.
- **OBJ-03:** Unificar en un solo maestro de **Terceros** a clientes, proveedores, lavaderos, transportadores y socios/prestamistas, evitando doble digitación y habilitando cruces directos entre cuentas por cobrar (`CxC`) y cuentas por pagar (`CxP`).
- **OBJ-04:** Reducir al mínimo la fricción de digitación del auxiliar mediante **Planilla Masiva de Ventas (Modo Cuaderno)**, **Transcripción Inteligente de Fotos del Cuaderno con IA (`Foto → Planilla` opcional)**, **Planilla Rápida de Tesorería**, **atajo de captura en miles (`×1.000`)** y cálculo dual **`Precio Unitario ↔ Valor Total`** que erradica los residuos de centavos.
- **OBJ-05:** Controlar el flujo y arqueo diario de dinero separando **Efectivo físico** y **Transferencias**, manteniendo un **Saldo Total de Caja** consolidado para el cuadre patrimonial y permitiendo digitar fechas atrasadas o reabrir días cerrados con recálculo en cascada auditado.
- **OBJ-06:** Calcular la rentabilidad real mediante **Juego de Inventarios** entre fotos de valoración (`Ventas Netas + Inventario Final − Compras Netas − Inventario Inicial − Gastos`), respaldado por dos candados automáticos: **Cuadre Físico de Bultos** y **Prueba Patrimonial (`CxC + Inventario + Caja − CxP`)**, más cortes opcionales de traslado de ganancias al propietario/socio.
- **OBJ-07:** Permitir que cualquier comercializadora de papa adopte el sistema desde cero o cargando sus maestros y saldos iniciales mediante el asistente de **Inicialización** (manual o vía plantillas Excel/CSV).
- **OBJ-08:** Garantizar trazabilidad e inmutabilidad completa en auditoría, respaldos locales/externos y exportación offline a **PDF (Media Carta / A4)**, **CSV** y **Excel (`.xlsx`)**.

---

## 3. Fuera de Alcance (Versión 2.x Inicial)

No forman parte de esta versión:

- Facturación electrónica DIAN.
- Nómina formal, liquidación de prestaciones o seguridad social.
- Declaraciones tributarias o contabilidad oficial NIIF de propósito externo.
- Conciliación bancaria automática conectada a portales bancarios por Internet.
- Operación multiempresa en una misma base de datos o multisucursal en nube (cada empresa compradora instala su propia instancia local independiente y la parametriza desde `Configuración` e `Inicialización`).
- Aplicación móvil nativa en tiendas (iOS / Android).
- Integración por hardware con básculas electrónicas o lectores de códigos de barras.
- Impresión en tirilla térmica POS de 58mm/80mm (todos los documentos se emiten en **Media Carta / A4**).
- Segregación compleja de múltiples roles restringidos (opera un único rol administrativo completo con cuentas nominativas individuales para auditoría; ver `ADR-007`).

---

## 4. Contexto Operativo y Ergonomía de Flujo Diario

### 4.1 Rutina Real del Negocio
1. **Piso de bodega:** Las ventas del día se anotan de corrido en un cuaderno físico (a menudo indicando cantidad, calibre, cliente si es a crédito y precio por bulto o valor total cerrado del renglón, frecuentemente abreviado en miles).
2. **Auxiliar contable / administración:** Digitaliza viajes recibidos (`Presupuestos`), reclasificaciones de bodega, ventas del cuaderno, cobros de cartera, pagos a proveedores/lavaderos y gastos; al cerrar la jornada verifica la foto valorizada del inventario, el arqueo de caja y el cuadre general (`BALANCE` y `PYG`). Con frecuencia transcribe en una misma sesión operaciones acumuladas de 1 a 3 días anteriores.
3. **Propietario / Socios:** Consultan existencias, cartera, cuentas por pagar, flujo de caja, rentabilidad por corte y ejecutan o supervisan cortes de ganancias.

### 4.2 Conectividad 100% Offline Base + Asistente Híbrido Opcional
- El núcleo completo del sistema opera **100% sin conexión a Internet** dentro de la red local (LAN / Wi-Fi) de la bodega.
- Todas las dependencias (fuentes, iconos, estilos, motor de PDFs y librerías de importación/exportación Excel) se sirven localmente desde los contenedores sin llamadas a CDNs externos.
- **Extensión híbrida opcional:** Únicamente cuando el PC cuenta con salida a Internet y la empresa decide activar su propia API Key (**BYOK**), se habilita la lectura automática de fotos del cuaderno de ventas mediante IA multimodal en la nube; si no hay Internet o está desactivada, la Planilla de Cuaderno sigue operando al 100% de forma manual sin interrupciones.

### 4.3 Productividad de Teclado y Dispositivos (UX)
- **PC principal (foco operativo primario):**
  - Navegación completa por teclado (`Tab`, `Enter`, flechas, autocompletado instantáneo por código numérico corto como `0003` o `20101`, o por iniciales/nombre).
  - **Modo Captura en Miles (`×1.000`):** Interruptor visible y atajo rápido en grillas de ventas, viajes y tesorería que multiplica automáticamente por `1.000` las cifras monetarias digitadas (ej. digitar `140` registra `$140.000`; digitar `173` registra `$173.000`), evitando digitar miles de ceros al día.
- **Tablet y Smartphone:** Interfaz web *responsive* en la red Wi-Fi local para consulta ágil de inventario, estados de cuenta de terceros, caja y cuadres.

---

## 5. Usuarios, Autenticación e Inicialización del Sistema

### 5.1 Modelo de Rol Único (`ADMINISTRADOR`) con Cuentas Nominativas
- Todas las cuentas activas poseen permisos operativos completos (`ADMINISTRADOR`), pero **cada persona opera con su propio usuario nominativo** (ej. `admin`, `auxiliar1`, `auxiliar2`) para preservar trazabilidad individual exacta en la bitácora de auditoría.
- Si un usuario pasa a estado `inactivo`, el backend rechaza de inmediato cualquier petición autenticada con su sesión/token vigente.

### 5.2 Arranque desde Cero y Módulo de "Inicializar Negocio"
Para soportar tanto una bodega que inicia operaciones limpias como diferentes empresas comercializadoras que compran PapApp y migran desde sus propios libros de Excel:

1. **Estado inicial limpio:** Recién instalado, el sistema arranca en `$0` existencias, `$0` caja y `$0` cartera, únicamente con el usuario administrador inicial y el tercero reservado `44444 — Genérico Caja / Cliente Mostrador`.
2. **Asistente de Configuración e Inicialización (`Onboarding`):**
   - **Parámetros de la empresa:** Nombre comercial, NIT/RUT, dirección, teléfonos para encabezados PDF, tarifas sugeridas de lavado (`50 Kg` y `65 Kg`) y descargue por bulto, y tercero socio opcional para cortes de utilidad.
   - **Carga de Catálogos (Manual o Plantilla `.xlsx`/CSV):** Importación masiva o creación rápida de Variedades/Productos y del maestro de Terceros (respetando códigos internos existentes si la empresa ya los maneja).
   - **Corte de Saldos Iniciales (Manual o Plantilla `.xlsx`/CSV):** Permite cargar a una `fecha_corte_inicial` las facturas de venta abiertas (`CxC`), obligaciones de compra/lavado abiertas (`CxP`), préstamos vigentes (`POR_COBRAR` y `POR_PAGAR`), la **Foto Inicial de Inventario** (bultos y valor unitario por producto) y el **Saldo Inicial de Caja** (`Efectivo` y `Transferencias`).
   - **Sello de Patrimonio Inicial:** Calcula y registra automáticamente el `Patrimonio Base Inicial = CxC_0 + PréstamosCobrar_0 + Inventario_0 + Caja_0 − CxP_0 − PréstamosPagar_0`, dejando la Prueba Patrimonial (`PYG`) exactamente **`CUADRADA`** desde el minuto uno.

---

## 6. Maestro Único de Terceros y Catálogo de Productos

### 6.1 Maestro Unificado de Terceros (Multi-Rol)
En la plaza mayorista una misma persona o firma suele actuar simultáneamente como proveedor de viajes, comprador de bultos, lavadero o prestamista. Por ello existe una única entidad **`Tercero`**:

- **Identificación y contacto:** `Código corto` único (ej. `20001` en adelante autoasignado o editable; `44444` reservado para **`Genérico Caja / Cliente Mostrador`**), `Nombre / Razón Social`, `Documento / NIT` (opcional), `Teléfono`, `Ubicación / Zona / Local`.
- **Roles habilitados (combinables en un mismo registro):**
  - `es_cliente` (compra papa en bodega)
  - `es_proveedor` (vende viajes de papa sucia o limpia)
  - `es_lavadero` (presta servicio de lavado por bulto)
  - `es_transportador` (presta servicio de flete/descargue)
  - `es_socio_prestamista` (participa en préstamos o cortes de ganancias)
  - `es_generico_caja` (registro único del sistema `44444` para ventas de mostrador al contado y gastos menores de caja)
- **Parámetros de cartera (cuando `es_cliente = true`):** `Nivel de Riesgo` (`EXCELENTE`, `BUENO`, `REGULAR`, `RESTRINGIDO`, `BLOQUEADO`), `Días de Plazo por Defecto` (ej. `8`, `15`, `30`), `Cupo Máximo de Crédito` (opcional).
- **Vista Consolidada 360°:** Muestra en una sola ficha `Saldo por Cobrar (CxC)`, `Saldo por Pagar (CxP)`, `Préstamos Activos` y la **`Posición Neta`** frente al negocio.

### 6.2 Estructura del Catálogo de Productos (`Variedad` × `Calibre` × `Peso`)
Cada referencia inventariable se define por la combinación de **Variedad**, **Calibre Comercial** y **Presentación de Peso**:

- **Variedades estándar (configurables y ampliables):** *Capira*, *Nevada*, *Roja*, *Puracé*, *Otra* (más cualquier variedad adicional como *Pastusa*, *Única*, *Suprema*, etc.).
- **Calibres estándar por variedad (7 grados):**
  1. `Primera`
  2. `Tronco`
  3. `Medio Pollo`
  4. `Menuda`
  5. `Peladora`
  6. `Rechazo`
  7. `Sobras`
- **Presentaciones estándar por calibre:** **`50 Kg`** y **`65 Kg`** (permitiendo pesos personalizados adicionales si una empresa maneja otra presentación).
- **Creación en 1 clic (`"Crear Variedad Completa"`):** Al crear o activar una variedad, el usuario puede generar automáticamente en un clic sus **14 referencias** (`7 calibres × 2 pesos: 50 Kg y 65 Kg`) con códigos cortos consecutivos (`0001`, `0002`, ..., `0070`+).
- **Datos de `Producto`:** `Código corto` (`0001`...), `Variedad`, `Calibre`, `Nombre completo` (ej. `Capira Tronco 50Kg`), `Peso estándar por bulto (Kg)` (`50.00` o `65.00`), `Marca absorción por defecto ("X")`, `Stock actual (Bultos)`, `Valor unitario vigente ($/bulto)`, `Estado` (`Activo`/`Inactivo`) y `Observaciones`.

---

## 7. Reglas de Medición, Precisión Exacta y Cero Residuos

### 7.1 Unidad Oficial y Fracciones de Bulto
- La unidad oficial de inventario, viajes, compras, reclasificaciones y ventas es el **`Bulto`**, admitiendo fracciones decimales (ej. `0.25`, `0.50`, `1.50` bultos).
- El peso en kilogramos (`50 Kg` o `65 Kg`) determina las tarifas diferenciadas de lavado en la recepción de viajes y provee conversión informativa en reportes (`Kg = Bultos × Peso Estándar`).

### 7.2 Prohibición de Coma Flotante y Regla Anti-Residuos de Centavos
- **Prohibido `Float` / `Double`:** Toda columna y cálculo usa aritmética decimal exacta:
  - Cantidades en bultos: `DECIMAL(12, 2)`.
  - Valores monetarios (COP) y saldos: `DECIMAL(14, 2)` con redondeo `HALF_UP`.
  - Precios unitarios de referencia informativos: `DECIMAL(14, 4)`.
- **Regla de Subtotal Exacto en Operaciones Pactadas por Total:** Cuando en una venta o compra se pacta un **Valor Total cerrado** que no divide exacto entre la cantidad de bultos (ej. `3.00 bultos` por `$100.000` o `1.50 bultos` por `$173.000`), el **`Subtotal` (`$100.000,00` / `$173.000,00`) es la cifra contable primaria** que alimenta Ventas, Caja y Cartera, mientras que el precio unitario (`$33.333,3333` / `$115.333,3333`) se conserva únicamente como referencia informativa. Esto elimina de raíz los descuadres residuales de centavos (`-$0,05`, `.9999`) en cuentas por cobrar, cuentas por pagar y `PYG`.

---

## 8. Recepción de Viajes (`Presupuesto`), Compras Directas y Reclasificación

### 8.1 Liquidación de Viaje / Presupuesto en 1 Sola Pantalla (`PP-...`)
Replica y optimiza el flujo real de entrada de camión de papa sucia sin obligar a pasos intermedios:

1. **Encabezado y Papa Sucia:**
   - `Fecha operativa` (seleccionable, con selector ágil de fecha / días atrás), `Variedad del viaje` (ej. *Capira*), `Tercero Proveedor`, `Modalidad` (`CONTADO` | `CREDITO`, más medio de pago si es contado o vencimiento si es crédito).
   - `Total Bultos Sucios del Viaje` y soporte de **1 o 2 tramos de precio de compra** (`Bultos Tramo 1 × Precio 1` + `Bultos Tramo 2 × Precio 2` = `Total Papa Sucia`).
2. **Liquidación de Lavado (hasta 2 Lavaderos), Flete y Descargue:**
   - **Lavada 1 y Lavada 2 (opcionales):** Cada una permite elegir su propio `Tercero Lavadero`, modalidad independiente (`CONTADO` | `CREDITO`), bultos lavados de `50 Kg` y de `65 Kg` (sugeridos automáticamente según la distribución de calibres) y tarifas por peso precargadas desde Configuración y editables en el acto (ej. `$4.500 / bulto 50 Kg` y `$3.200 / bulto 65 Kg`).
   - **Flete (opcional):** `Tercero Transportador`, modalidad (`CONTADO` | `CREDITO`) y valor total pactado.
   - **Descargue (opcional):** `Tercero` (o `Genérico Caja` si sale de caja menor), modalidad (`CONTADO` | `CREDITO`) y tarifa por bulto precargada y editable (ej. `$500 / bulto`).
   - **`Gran Total del Viaje`:**
     ```text
     Gran Total Viaje = Total Papa Sucia + Lavada 1 + Lavada 2 + Flete + Descargue
     ```
3. **Grilla de Distribución por Calibres (`50 Kg` / `65 Kg`) y Cuadre con Marca `"X"`:**
   - Muestra las 14 referencias de la variedad seleccionada (`Primera 50Kg`, `Primera 65Kg`, ..., `Sobras 65Kg`).
   - El auxiliar digita los bultos limpios obtenidos en cada referencia. El sistema muestra en vivo el balance físico frente a los bultos sucios (`Bultos Sucios − Σ Bultos Limpios = Merma / Diferencia en Lavado`).
   - En los calibres secundarios (sin `"X"`), el usuario ingresa su precio base unitario estimado (`Subtotal Base = Bultos × Precio Base`).
   - En el o los calibres marcados con **`"X"`** (absorción del viaje), el sistema calcula automáticamente el costo unitario exacto para absorber el remanente del viaje (incluyendo lavado, flete, descargue y merma de tierra/lavado):
     ```text
     Costo Unitario Calibre(X) = (Gran Total Viaje − Σ Subtotal Calibres sin "X")
                                 / Σ Bultos Calibres con "X"
     ```
   - **Validación obligatoria (`PRESUPUESTO AJUSTADO`):** `Σ Subtotales sin "X"` no puede superar el `Gran Total Viaje`, debe existir al menos un calibre con bultos `> 0` marcado con `"X"` cuando haya remanente por distribuir, y cualquier diferencia de centavos por división inexacta se ajusta automáticamente en la última línea marcada con `"X"` para que la suma valorizada sea **idéntica al peso** al `Gran Total Viaje`.
4. **Efecto Transaccional Atómico al Guardar:**
   - Genera hasta **5 registros de `ObligacionCompra` (`CP-...`) independientes** (uno por cada tercero con valor `> 0`: Proveedor de papa, Lavadero 1, Lavadero 2, Transportador de flete y Tercero de descargue), registrando `Cuenta por Pagar` individual para los rubros a `CREDITO` o `Egreso de Caja` inmediato para los rubros de `CONTADO`.
   - Incrementa directamente `stock_bultos` en cada `Producto` limpio obtenido.
   - Actualiza el **`valor_unitario_vigente`** de cada `Producto` que recibió bultos (`> 0`) con su `Costo Unitario Final` resultante del viaje.
   - Permite imprimir/descargar de inmediato la **Planilla PDF de Liquidación del Viaje (`PP-######`)**.

### 8.2 Compra Directa de Papa Clasificada (`CP-...`)
Cuando la bodega compra bultos ya limpios/seleccionados listos para vender sin proceso de lavado:
- Formulario directo multi-ítem (`Fecha operativa`, `Tercero Proveedor`, `Modalidad CONTADO/CREDITO`, líneas con `Producto`, `Cantidad Bultos`, `Precio Unitario o Subtotal Exacto`, más flete/descargue opcional).
- Suma existencias en `Producto`, actualiza `valor_unitario_vigente` de las referencias compradas y crea la `Cuenta por Pagar` o `Salida de Caja`.

### 8.3 Reclasificación Rápida y Mermas de Bodega (`RI-...` — estilo `mod_inventario`)
Cuando un lote en piso cambia de calidad al reempacarse o presenta pudrición/merma:
- El usuario abre la **Grilla Rápida de Modificación de Inventario**, elige la variedad (o busca productos) y digita en una sola tabla cantidades negativas (`-` bultos que salen del calibre origen) y positivas (`+` bultos que entran al calibre destino).
- **Candado de stock:** Ningún producto puede quedar con `stock_bultos < 0`.
- **Clasificación automática del movimiento:**
  - Si `Σ Delta Bultos = 0`: Se registra como **Reclasificación de Calidad** sin pérdida física.
  - Si `Σ Delta Bultos < 0`: La diferencia negativa queda registrada explícitamente como **Merma Física de Bodega** con motivo obligatorio (`Reempaque / Selección`, `Descomposición / Pudrición`, `Daño físico`, `Ajuste Autorizado`).
  - Si `Σ Delta Bultos > 0`: Exige motivo de **Ajuste Positivo Autorizado** auditado.
- No requiere cálculos artificiales de absorción en el acto: el cambio de valor del stock queda reflejado de forma transparente en el **Juego de Inventarios** mediante los `valor_unitario_vigente` de cada calibre al cierre.

---

## 9. Ventas Ultrarrápidas desde Cuaderno, Asistente IA y Devoluciones

### 9.1 Doble Modalidad de Registro de Ventas
1. **Modo Planilla de Cuaderno (Captura Masiva en Lote):**
   - Grilla corrida tipo hoja de cálculo para transcribir sin interrupciones todos los renglones del cuaderno de una `fecha_operativa`:
     `Cantidad (Bultos)` | `Producto (código o nombre)` | `Cliente (vacío = 44444 Mostrador)` | `Precio Unitario` ↔ `Valor Total` | `Modalidad (Contado / Crédito)` | `Medio Pago (Efectivo / Transferencia)` | `Abono Inicial (opcional)` | `Vendedor Ref. (opcional)`.
   - Al confirmar la planilla:
     - Verifica en bloque que el stock disponible cubra la suma total de bultos requeridos por referencia (si falta algún calibre, resalta exactamente qué producto y cuántos bultos faltan sin perder lo digitado).
     - Agrupa automáticamente las líneas de mostrador de contado en comprobante(s) consolidados de `Genérico Caja` (o individuales si el usuario lo elige) y genera las facturas `FV-...` correspondientes por cada cliente nominal.
2. **Formulario de Factura Individual (`FV-...`):**
   - Sin límite de 20 ítems (soporta `N` líneas ilimitadas, repitiendo incluso un mismo producto a distintos precios pactados si el cliente llevó dos lotes distintos).
   - Soporta **Contado**, **Crédito puro** y **Crédito con Abono Inicial** (`Efectivo` o `Transferencia`), calculando `Saldo Pendiente = Total Venta − Abono Inicial` y `Fecha de Vencimiento` según los días de plazo del cliente.

### 9.2 Transcripción Inteligente de Fotos del Cuaderno con IA (`Foto → Planilla`, Híbrido Opcional)
Atributo diferenciador que automatiza el paso de las hojas manuscritas del cuaderno diario de ventas hacia la **Planilla de Cuaderno**, manteniendo revisión humana obligatoria antes de afectar inventario o cartera:

1. **Configuración BYOK por Empresa (`Configuración → Asistente IA`):**
   - Cada empresa compradora puede activar o desactivar libremente la función, seleccionar el proveedor multimodal en la nube (**Google Gemini Flash** u **OpenAI `gpt-4o-mini`**) e ingresar su propia **API Key** (almacenada cifrada en servidor).
   - **Diccionario Editable de Alias y Valores por Defecto del Cuaderno:** Permite definir las abreviaturas propias de la bodega (ej. `tr` = `Tronco`, `mp` = `Medio Pollo`, `pri` = `Primera`, `pel` = `Peladora`, `men` = `Menuda`, `cap` = `Capira`, `nev` = `Nevada`), así como la **variedad por defecto** y el **peso por defecto** (ej. `50 Kg`) cuando el vendedor no los especifica en un renglón.
2. **Captura Rápida en PC (`Arrastrar o Ctrl+V`):**
   - Dentro de **Modo Planilla de Cuaderno**, el usuario dispone de una zona/botón **"Importar Foto de Cuaderno"** que acepta **arrastrar y soltar** un archivo de imagen o **pegar directamente desde el portapapeles (`Ctrl+V`)** (optimizado para pegar al instante fotos recibidas por WhatsApp Web en el PC).
3. **Procesamiento Efímero en Memoria (Cero Almacenamiento de Imagen):**
   - El frontend comprime/escala la imagen si excede resolución útil y la envía al endpoint `POST /api/ventas/transcribir-cuaderno`.
   - El backend mantiene la imagen **únicamente en memoria RAM** durante la llamada, inyecta en el prompt el catálogo activo de `Producto` (`id`, `codigo`, `nombre`, `variedad`, `calibre`, `peso_bulto_kg`), el catálogo activo de `Tercero` con `es_cliente = true` (`id`, `codigo`, `nombre`) y el **Diccionario de Alias** de la empresa, y exige **Salida Estructurada (JSON Schema estricto)** por cada renglón de venta detectado:
     - `cantidad_bultos` (interpretando fracciones manuscritas como `1/2` → `0.50`, `1/4` → `0.25`, `1 y medio` → `1.50`).
     - `producto_id` mapeado (o `texto_producto_detectado` cuando no exista coincidencia clara).
     - `tercero_cliente_id` mapeado (`null` / `44444` si es venta sin nombre / mostrador de contado, o `texto_cliente_detectado` si escribió un nombre/apodo no encontrado).
     - `modo_precio` (`UNITARIO` | `TOTAL`) y `valor_monetario` normalizado en pesos (convirtiendo notación en miles cuando aplique, ej. `140` → `140000`).
     - `modalidad` (`CONTADO` | `CREDITO`) y `medio_pago` (`EFECTIVO` | `TRANSFERENCIA`, si se menciona ej. *"Nequi"* / *"transf"*).
     - `confianza` (`ALTA` | `MEDIA` | `BAJA`) y `observacion_ia` (ej. *"Tachón en precio"*, *"Cliente 'Sanfe' asociado por similitud a SAN FELIX"*).
   - **Descarte inmediato:** Una vez devuelto el JSON estructurado al navegador, el buffer de la imagen se libera de memoria **sin guardarse en disco ni en base de datos**.
4. **Edición Previa y Semáforo de Confianza en la Planilla:**
   - Los renglones interpretados se insertan directamente en la tabla editable normal de **Modo Planilla de Cuaderno** (sin dividir la pantalla con visores pesados).
   - Toda fila con `confianza != ALTA`, producto sin mapear o cliente dudoso se resalta visualmente en **amarillo/ámbar** mostrando el texto original leído por la IA como pista contextual, permitiendo al auxiliar corregir, agregar o eliminar filas antes de pulsar **Confirmar y Guardar Ventas**.
   - Si en ese momento no hay Internet o falla el proveedor externo, el sistema informa el motivo sin perder datos y deja disponible la digitación manual inmediata en la misma grilla.

### 9.3 Control de Inventario Negativo
- Ninguna venta puede dejar `stock_bultos < 0.00`. Se aplica bloqueo transaccional en base de datos (`SELECT ... FOR UPDATE` + restricción `CHECK (stock_bultos >= 0)`).

### 9.4 Devoluciones de Venta (`DV-...`)
Cuando un cliente devuelve parcial o totalmente bultos de una venta:
1. Se valida que la cantidad devuelta acumulada no supere la cantidad vendida en esa línea.
2. Reingresan los bultos físicamente al `stock_bultos` del producto.
3. **Compensación financiera:**
   - Si la factura origen tiene `Saldo Pendiente > 0`, disminuye primero la deuda (`CxC`) de esa factura y del tercero.
   - Si supera el saldo pendiente o la venta fue de contado, genera un `Egreso de Caja` por reembolso (`EFECTIVO` o `TRANSFERENCIA`) en la `fecha_operativa` indicada.

---

## 10. Cartera, Pagos, Cruce de Cuentas y Tesorería Rápida

### 10.1 Reglas Operativas por Nivel de Riesgo del Cliente
| Nivel de Riesgo | Comportamiento en Ventas a Crédito |
| :--- | :--- |
| **`EXCELENTE` / `BUENO`** | Permite contado y crédito; muestra aviso informativo si supera su cupo o tiene facturas vencidas. |
| **`REGULAR`** | Permite contado y crédito mostrando alerta destacada de saldo actual y facturas vencidas. |
| **`RESTRINGIDO`** | Permite contado; para crédito con mora o sobrecupo exige confirmación explícita con motivo en auditoría. |
| **`BLOQUEADO`** | **Bloquea ventas a crédito** (únicamente permite ventas `CONTADO` pagadas al 100%). |

### 10.2 Planilla Rápida de Tesorería (Recaudos, Pagos y Gastos en Lote)
Para evitar que el auxiliar tenga que preparar borradores externos o buscar números de factura uno por uno:
- **Vista unificada de Tesorería del Día** dividida en dos paneles ágiles (**Entradas / Recaudos** y **Salidas / Pagos y Gastos**), sin límite de líneas:
  - **Abonos de Clientes (`RC-...`):** Al elegir `Tercero` y digitar `Monto Recibido` + `Medio de Pago` (`EFECTIVO` | `TRANSFERENCIA`) + `Descuento Pronto Pago` opcional, el sistema **imputa automáticamente por `FIFO`** sobre sus facturas pendientes más antiguas, mostrando en línea qué facturas quedan canceladas o abonadas y permitiendo cambiar manualmente la selección de facturas con un clic si el pago corresponde a un documento específico.
  - **Pagos a Proveedores / Lavaderos / Transportadores / Socios (`CE-...`):** Misma lógica `FIFO` automática (o selección puntual de `ObligacionCompra`) con soporte de `Descuento Pronto Pago Obtenido`.
  - **Gastos Operativos Directos:** Contra `44444 — Genérico Caja` (o un tercero específico) eligiendo la categoría de gasto (`Salarios / Jornales`, `Subsidio`, `Pasada / Peajes`, `Coomerca / Administración Plaza`, `Servicios Públicos / Bombillo`, `Costales y Empaques`, `Cargue y Descargue Operativo`, `Flete Operativo`, `Cafetería`, `Papelería y Aseo`, `Propina`, `Seguro`, `Gastos Bancarios`, `Otros Gastos Operativos`).
- También se dispone de formularios individuales de `Recibo de Caja` y `Comprobante de Egreso` cuando se requiera emitir e imprimir un soporte individual en el acto.

### 10.3 Cruce / Compensación Directa de Cuentas (`CR-...`: `CxC` vs `CxP`)
Cuando un mismo `Tercero` nos debe facturas como cliente (`CxC > 0`) y simultáneamente le debemos viajes o lavadas (`CxP > 0`):
- La acción **`Cruzar Cuentas`** muestra lado a lado sus facturas por cobrar y obligaciones por pagar abiertas.
- Permite compensar hasta `min(Total CxC, Total CxP)` aplicando `FIFO` automático o selección manual de documentos en ambos lados.
- Disminuye en igual monto exacto el `saldo_por_cobrar` y el `saldo_por_pagar` del tercero sin tocar `Caja` ni alterar `Utilidad` (conservando intacta la Prueba Patrimonial `CxC − CxP`).

---

## 11. Gestión de Préstamos

Controla préstamos activos en ambos sentidos vinculados al maestro de `Tercero`:

### 11.1 Préstamos Concedidos (`POR_COBRAR` — "Préstamo a Externos")
- **Destinatarios:** Empleados/coteros (vales o anticipos), propietarios o terceros.
- **Desembolso:** Genera `Egreso de Caja` (`EFECTIVO` o `TRANSFERENCIA`) y crea/aumenta el `saldo_capital` por cobrar del préstamo (suma dentro del activo en `PYG`).
- **Abono / Recaudo:** Genera `Ingreso de Caja` y reduce el `saldo_capital` (con opción de registrar rendimiento/interés a favor si aplica).

### 11.2 Préstamos Recibidos (`POR_PAGAR` — "Préstamo a Puesto")
- **Acreedores:** Socios, familiares, prestamistas o bancos.
- **Desembolso:** Registra la obligación por pagar (suma dentro del pasivo en `PYG`), ingresando el dinero a `Caja` (`EFECTIVO` o `TRANSFERENCIA`) o marcándose como desembolso directo externo (ej. pago directo de un socio a un proveedor).
- **Pago:** Genera `Egreso de Caja` separando `Abono a Capital` (reduce deuda en `PYG`) e `Intereses / Costo Financiero` opcional (afecta gastos en `BALANCE`).

---

## 12. Caja Dual, Fechas Operativas Flexibles y Reapertura en Cascada

### 12.1 Separación Operativa (`Efectivo` vs. `Transferencias`) + Consolidado Patrimonial
Todo movimiento real de dinero especifica su `Medio de Pago`:
- **`EFECTIVO`:** Dinero físico en gaveta/caja de bodega.
- **`TRANSFERENCIA`:** Medios bancarios/digitales (Bancolombia, Nequi, Daviplata, QR/llave) con referencia opcional.
- **Consolidación automática:** El arqueo diario controla cada bolsa por separado y calcula además el **`Saldo Total Caja = Saldo Efectivo + Saldo Transferencias`**, valor que se integra directamente en la Prueba Patrimonial (`PYG`).

### 12.2 Operación Flexible por `Fecha Operativa`
- El auxiliar puede seleccionar libremente la **`fecha_operativa`** en la barra superior de trabajo o en cada formulario/planilla (por ejemplo, transcribir el lunes las operaciones del sábado y domingo), mientras el sistema guarda internamente tanto `fecha_operativa` como la fecha/hora exacta de digitación (`created_at`).
- Si aún no existe registro de `JornadaCaja` para esa `fecha_operativa`, se inicializa automáticamente arrastrando el saldo final del día operativo inmediatamente anterior:
  ```text
  Saldo Esperado (por medio) = Saldo Inicial + Entradas del Día − Salidas del Día
  ```

### 12.3 Cierre Diario Integrado (`Caja` + `Foto de Inventario`)
Al ejecutar el **Cierre Diario** de una `fecha_operativa`:
1. **Paso 1 — Confirmación de Foto de Valoración (`FotoInventario`):** Muestra la tabla de productos con existencias `> 0` y su `valor_unitario_vigente` actual (permitiendo ajustar cualquier precio unitario en esa misma vista) y graba la foto valorizada del día (`total_bultos` y `valor_total_inventario`).
2. **Paso 2 — Arqueo Dual de Caja:** Muestra `Saldo Esperado Efectivo` y `Saldo Esperado Transferencias`. El usuario confirma o digita el `Saldo Real Declarado` de cada bolsa (si hay diferencia `≠ 0`, exige observación y genera ajuste auditado de sobrante/faltante).
3. **Paso 3 — Verificación Instantánea de Cuadre:** Muestra en pantalla el semáforo de **Cuadre de Bultos** y **Prueba Patrimonial (`CUADRADO`)** y marca la jornada como `CERRADA` emitiendo el acta `CC-######`.

### 12.4 Reapertura Auditada con Recálculo en Cascada
Si después de cerrar un día el auxiliar detecta una venta omitida del cuaderno, un error de precio o un gasto faltante en una fecha pasada:
1. Ejecuta **`Reabrir Día Cerrado`** ingresando un **motivo obligatorio** que queda grabado en `Auditoría`.
2. Realiza las inserciones, anulaciones o ajustes necesarios en esa `fecha_operativa` y actualiza/confirma nuevamente el cierre de ese día (incluyendo su `FotoInventario` si cambió el stock).
3. **Arrastre automático en cascada:** El motor transaccional recalcula automáticamente en orden cronológico todos los `Saldo Inicial` y `Saldo Esperado/Final` de las jornadas de `Caja` posteriores hasta la fecha actual (igual a la fórmula viva de la hoja `Caja` del Excel, pero protegida en base de datos transaccional y 100% auditada).

---

## 13. Cálculo Oficial de Utilidad (`BALANCE`), Prueba Patrimonial (`PYG`) y Corte de Ganancias

### 13.1 Valoración de Inventario (Sin Promedio Ponderado Perpetuo)
Siguiendo fielmente el modelo contable real del negocio:
- Cada producto mantiene su **`valor_unitario_vigente`**, el cual se actualiza automáticamente al último costo unitario liquidado cuando ingresa mercancía de esa referencia (en `Liquidación de Viaje` o `Compra Directa`), y puede ser ajustado manualmente por el usuario antes o durante la toma de la **`FotoInventario`**.
- El módulo de `FotoInventario` (`val_inventario`) conserva la serie histórica de fotos por fecha (`total_bultos`, `valor_total` y desglose por referencia), permitiendo tomar o refrescar la foto de cualquier fecha en 1 clic.

### 13.2 Estado de Balance y Utilidad por Juego de Inventarios (`BALANCE`)
Dado cualquier rango entre una **`Fecha Inicial` (`t0`)** y una **`Fecha Final` (`t1`)** que cuenten con `FotoInventario`:

1. **Insumos del Período (`(t0, t1]`, excluyendo `t0` para movimientos de flujo o según corte):**
   - `Inventario Inicial (t0)`: Valor y bultos de la `FotoInventario` de cierre de `t0` (o del sello de `Inicialización` si es el primer período).
   - `Inventario Final (t1)`: Valor y bultos de la `FotoInventario` de cierre de `t1`.
   - `Ventas Netas`: Total de ventas activas del período menos descuentos comerciales y devoluciones de venta.
   - `Compras Netas`: Suma de todas las obligaciones/compras de mercancía y costos asociados del período (`Papa Sucia + Lavada 1 + Lavada 2 + Flete + Descargue + Compras Directas`) menos descuentos comerciales obtenidos.
   - `Gastos del Período`: Suma de gastos operativos de caja + costos financieros de préstamos + descuentos por pronto pago cedidos − otros ingresos operativos / descuentos por pronto pago obtenidos ∓ diferencias de arqueo de caja.
2. **Fórmulas Oficiales de Utilidad:**
   ```text
   Utilidad Bruta = Ventas Netas + Inventario Final − Compras Netas − Inventario Inicial
   Utilidad Neta  = Utilidad Bruta − Gastos del Período
   ```
   *(Donde implícitamente `Costo de Mercancía Vendida = Inventario Inicial + Compras Netas − Inventario Final`).*
3. **Candado 1 — Cuadre Físico de Bultos:**
   ```text
   Diferencia Bultos = (Bultos Vendidos Netos + Bultos Inv. Final)
                     − (Bultos Inv. Inicial + Bultos Limpios Comprados/Liquidados ± Bultos Netos Reclasificación/Merma)
   ```
   - Si `Diferencia Bultos == 0.00` → **`CUADRADO`** (mostrando por separado cuántos bultos correspondieron a mermas registradas). Si `≠ 0.00` → **`REVISAR INVENTARIO`**.

### 13.3 Candado 2 — Prueba de Ecuación Patrimonial (`PYG`)
En cualquier fecha de corte `t`, el sistema calcula la posición patrimonial exacta del negocio:

```text
Activos Operativos (t)  = Cuentas por Cobrar Clientes (t)
                        + Préstamos por Cobrar Activos (t)
                        + Inventario Valorizado [FotoInventario] (t)
                        + Saldo Total en Caja [Efectivo + Transferencias] (t)

Pasivos Operativos (t)  = Cuentas por Pagar [Proveedores + Lavaderos + Fletes + Descargues + Ganancias por Pagar] (t)
                        + Préstamos por Pagar Activos (t)

Patrimonio Neto (t)     = Activos Operativos (t) − Pasivos Operativos (t)
```

**Verificación automática contra `BALANCE` (`t0` → `t1`):**
```text
Variación Patrimonial Ajustada = Patrimonio Neto (t1) − Patrimonio Neto (t0) + Cortes de Ganancia Trasladados en (t0, t1]
Diferencia Contable            = Variación Patrimonial Ajustada − Utilidad Neta (t0 → t1)
```
- Debido a que el mismo `Inventario Final (t1)` participa en `BALANCE` y en `PYG` y toda operación es de partida doble interna con precisión `DECIMAL(14,2)`, **`Diferencia Contable` debe ser exactamente `$0,00` (`CUADRADO`)**, sin fórmulas de parche manual. Si por una foto de inventario desactualizada o saldo pendiente de sincronizar existiera diferencia, el sistema indica exactamente la causa para corregirla en un clic.

### 13.4 Función Opcional de "Corte / Traslado de Ganancias" (`CG-...`)
Para empresas que acostumbran liquidar periódicamente las ganancias acumuladas a favor del dueño o socios (dejando el corte patrimonial en su base inicial):
- Desde la vista de `BALANCE / PYG`, el botón **`Realizar Corte de Ganancias`** permite trasladar un monto (por defecto la `Utilidad Neta` del período) hacia una nueva **`ObligacionCompra` (`CxP` por concepto `Corte de Ganancias`)** a nombre del `Tercero Socio/Propietario` seleccionado.
- A partir de ese instante, la ganancia queda reconocida como cuenta por pagar al socio (pagable total o parcialmente en efectivo/transferencia desde Tesorería) y el nuevo período arranca limpio y cuadrado.

---

## 14. Reportes y Exportación Offline (`CSV` y `.xlsx`)

Todos los reportes operan 100% offline, filtran por fechas/terceros/variedades y cuentan con **exportación en 1 clic a CSV y Excel (`.xlsx`)**:

- **Balance y Prueba Patrimonial (`BALANCE` + `PYG`):** Vista integrada de Juego de Inventarios, Cuadre de Bultos, Ecuación Patrimonial y desglose de `CxC`, `CxP`, `Préstamos`, `Inventario` y `Caja` a la fecha de corte, más historial de Cortes de Ganancias.
- **Inventario y Valoración:** Existencias actuales por variedad y peso (`50 Kg` / `65 Kg`), historial de `FotoInventario` (`val_inventario`), Kardex físico de bultos, rendimiento y mermas de lavado por viaje e historial de reclasificaciones/mermas de bodega (`mod_inventario`).
- **Ventas y Cuaderno:** Ventas detalladas y consolidadas por fecha operativa, por cliente, por variedad/calibre, por vendedor de referencia y devoluciones.
- **Cartera (`CxC`) y Cuentas por Pagar (`CxP`):** Estados de cuenta unificados por `Tercero` (mostrando `CxC`, `CxP` y cruces `CR`), edades de cartera vencida (`Al día`, `1-15`, `16-30`, `>30` días) y obligaciones pendientes con proveedores y lavaderos.
- **Tesorería, Caja y Préstamos:** Libro diario de Caja (con columna de arrastre día a día al estilo de la hoja `Caja` del Excel, desglosado en `Efectivo`, `Transferencias` y `Total`), relación de gastos operativos por categoría y estado de préstamos por cobrar y por pagar.

---

## 15. Impresión y Documentos PDF (Media Carta / A4)

Todos los soportes se generan en el servidor de forma **100% offline** como archivos **PDF en formato Media Carta / A4** con encabezado configurable de la empresa y numeración consecutiva legible:

| Prefijo | Documento PDF | Contenido Mínimo |
| :--- | :--- | :--- |
| **`FV-######`** | **Factura / Comprobante de Venta** | Consecutivo, fecha, cliente, vendedor ref., líneas (bultos, calibre/peso, precio ref., descuento, subtotal exacto), total, modalidad, abono inicial, saldo pendiente y vencimiento. |
| **`PP-######`** | **Planilla de Liquidación de Viaje** | Consecutivo, fecha, variedad, proveedor y tramos de papa sucia, detalle de Lavada 1/2 (`50Kg`/`65Kg`), flete y descargue con sus terceros/modalidades, tabla distribuida con marca `"X"` y `Gran Total`. |
| **`CP-######`** | **Soporte de Compra / Obligación** | Consecutivo, fecha, tercero acreedor, origen (viaje, compra directa o corte), detalle, modalidad y saldo por pagar. |
| **`RC-######`** | **Recibo de Caja / Abono Cliente** | Consecutivo, fecha, tercero, medio de pago, monto recibido, descuento pronto pago, facturas afectadas, saldo anterior y nuevo saldo. |
| **`CE-######`** | **Comprobante de Egreso / Pago** | Consecutivo, fecha, tercero o concepto de gasto, medio de pago, valor pagado, obligaciones afectadas y saldo restante. |
| **`CR-######`** | **Nota de Cruce de Cuentas** | Consecutivo, fecha, tercero, relación de facturas `CxC` y obligaciones `CxP` compensadas y nuevos saldos netos. |
| **`DV-######`** | **Nota de Devolución de Venta** | Consecutivo, fecha, factura origen (`FV`), cliente, bultos reingresados y valor aplicado a cartera o reembolsado en caja. |
| **`CC-######`** | **Acta de Cierre Diario** | Consecutivo, fecha operativa, usuario, arqueo dual (`Efectivo`, `Transferencias` y `Total`), resumen de `FotoInventario` del día y estado de cuadre. |

---

## 16. Auditoría, Anulaciones y Reversiones

### 16.1 Inmutabilidad de Registros
Ninguna transacción (`LiquidacionViaje`, `ObligacionCompra`, `Venta`, `DevolucionVenta`, `AbonoCliente`, `PagoTercero`, `CruceCuentasTercero`, `ReclasificacionInventario`, `FotoInventario`, `JornadaCaja`, `MovimientoCaja`, `Prestamo`, `CorteGanancia`) puede borrarse físicamente (`DELETE` prohibido).

### 16.2 Reglas de Anulación Segura
1. **Motivo obligatorio:** Toda anulación, reapertura de jornada o ajuste manual exige justificación textual en auditoría.
2. **Bloqueo por documentos dependientes activos:** No se puede anular una `Venta` con abonos/cruces/devoluciones activas, ni una `ObligacionCompra` o `LiquidacionViaje` cuyas obligaciones tengan pagos o cruces activos; primero deben anularse dichos movimientos dependientes.
3. **Protección contra stock negativo:** Si anular una entrada (`LiquidacionViaje` o `CompraDirecta`) o una reclasificación dejara cualquier producto con `stock_bultos < 0`, el sistema bloquea la anulación indicando los bultos faltantes.
4. **Coherencia con jornadas cerradas:** Si la operación pertenece a una `fecha_operativa` cuya `JornadaCaja` está `CERRADA`, el usuario puede optar por **reabrir auditadamente esa fecha** (recalculando saldos en cascada para preservar exactitud histórica en ese corte) o aplicar una reversión compensatoria en la fecha actual abierta.

### 16.3 Bitácora de Auditoría
Almacena en cada evento crítico: `Fecha y Hora exacta (America/Bogota)`, `Usuario`, `Entidad`, `ID Registro`, `Acción`, `Valor Anterior (JSON)`, `Valor Nuevo (JSON)`, `Motivo` e `IP local`.

---

## 17. Requisitos No Funcionales (RNF)

- **RNF-01 Núcleo 100% Offline + IA Opcional Aislada:** Cero llamadas a CDNs o servicios externos para operar el sistema completo en LAN; la única petición externa permitida —estrictamente opcional y disparada por el usuario— es la consulta HTTPS al proveedor multimodal configurado (`Gemini` / `OpenAI`) al usar la transcripción de fotos del cuaderno, procesando la imagen en RAM y descartándola al instante.
- **RNF-02 Seguridad y Protección de Credenciales:** Autenticación obligatoria JWT, contraseñas con hash irreversible (`argon2` o `bcrypt`), control de intentos fallidos, corte inmediato a usuarios inactivos y cifrado simétrico en reposo (`AES-256-GCM`) para la API Key BYOK del asistente de IA (nunca expuesta en texto plano en respuestas al cliente).
- **RNF-03 Zona Horaria Consistente:** PostgreSQL y contenedor Backend fijados en **`TZ=America/Bogota` (`UTC-5`)**.
- **RNF-04 Rendimiento y Transaccionalidad ACID:** Respuesta `< 1 segundo` en LAN tanto en operaciones individuales como en guardado de planillas por lote (100+ líneas en una sola transacción ACID con bloqueo de filas ordenadas por `producto_id` para evitar *deadlocks*).
- **RNF-05 Estrategia de Respaldo Local + Externa:**
  - **Automático diario:** `pg_dump` comprimido con rotación hacia carpeta montada configurable (memoria USB externa, disco secundario o carpeta local sincronizable).
  - **Manual en 1 clic:** Descarga inmediata del archivo `.sql.gz` desde Configuración y script guiado de restauración (`restore-backup.ps1`).
- **RNF-06 Portabilidad Multi-Empresa:** Toda denominación del negocio, consecutivos, tarifas por defecto y catálogos iniciales son configurables sin tocar código fuente.

---

## 18. Modelo Conceptual de Datos (30 Entidades)

### A. Configuración, Inicialización, Seguridad y Auditoría (4)
1. **`Configuracion`:** Datos comerciales del encabezado PDF, tarifas sugeridas (`tarifa_lavada_50kg`, `tarifa_lavada_65kg`, `tarifa_descargue_bulto`), preferencia `modo_miles_defecto`, `tercero_socio_defecto_id`, consecutivos (`FV`, `PP`, `CP`, `RC`, `CE`, `CR`, `DV`, `RI`, `CC`, `CG`), bandera `inicializado`, parámetros del asistente opcional de IA (`ia_activa`, `ia_proveedor`, `ia_modelo`, `ia_api_key_cifrada`, `diccionario_alias_cuaderno`, `variedad_defecto_cuaderno_id`, `peso_defecto_cuaderno_kg`) y parámetros de backup.
2. **`Usuario`:** `id`, `username`, `password_hash`, `nombre`, `rol` (`ADMINISTRADOR`), `activo`, `ultimo_acceso`.
3. **`Auditoria`:** `id`, `fecha_hora`, `usuario_id`, `entidad`, `entidad_id`, `accion`, `valor_anterior`, `valor_nuevo`, `motivo`, `ip_origen`.
4. **`LoteInicializacion`:** Registro del corte inicial cargado manualmente o por archivo Excel/CSV (`fecha_corte_inicial`, resumen de terceros/productos/saldos importados y `patrimonio_inicial_sellado`).

### B. Catálogos Maestros Unificados (3)
5. **`VariedadPapa`:** `id`, `nombre` (*Capira*, *Nevada*, *Roja*, *Puracé*, *Otra*, ...), `orden`, `activa`.
6. **`Producto`:** `id`, `codigo` (`0001`...), `variedad_id`, `calibre`, `nombre`, `peso_bulto_kg` (`DECIMAL(6,2)`), `absorbe_por_defecto`, `stock_bultos` (`DECIMAL(12,2)`), `valor_unitario_vigente` (`DECIMAL(14,2)`), `activo`, `observaciones`.
7. **`Tercero`:** `id`, `codigo` (`20001+`, `44444`), `nombre`, `documento`, `telefono`, `ubicacion`, roles (`es_cliente`, `es_proveedor`, `es_lavadero`, `es_transportador`, `es_socio_prestamista`, `es_generico_caja`), parámetros de crédito (`nivel_riesgo`, `dias_plazo_defecto`, `cupo_credito`), `saldo_por_cobrar`, `saldo_por_pagar`, `activo`, `observaciones`.

### C. Liquidación de Viajes, Compras y Cuentas por Pagar (6)
8. **`LiquidacionViaje`:** Consecutivo `PP`, `fecha_operativa`, `variedad_id`, `proveedor_id`, `modalidad_papa`, `bultos_sucios`, tramos 1 y 2 de papa sucia, configuración y montos de `lavada_1`, `lavada_2` (bultos `50Kg`/`65Kg`, tarifas, terceros y modalidades), `flete` y `descargue`, `gran_total_viaje`, `merma_lavado_bultos`, `estado`.
9. **`DetalleLiquidacionViaje`:** `producto_id`, `cantidad_bultos`, `marca_absorcion_x` (booleano), `precio_base`, `costo_unitario_final`, `subtotal_asignado`.
10. **`ObligacionCompra`:** Consecutivo `CP`, `fecha_operativa`, `tercero_id`, `origen` (`VIAJE_PAPA`, `VIAJE_LAVADA`, `VIAJE_FLETE`, `VIAJE_DESCARGUE`, `COMPRA_DIRECTA`, `CORTE_GANANCIA`, `SALDO_INICIAL`), `liquidacion_viaje_id` (opcional), `modalidad`, `fecha_vencimiento`, `total`, `descuento`, `saldo_pendiente`, `estado`.
11. **`DetalleCompraDirecta`:** Líneas de productos para compras directas sin lavado (`obligacion_compra_id`, `producto_id`, `cantidad_bultos`, `modo_precio`, `precio_unitario_ref`, `subtotal`).
12. **`PagoTercero`:** Consecutivo `CE`, `fecha_operativa`, `tercero_id`, `monto_pagado`, `descuento_pronto_pago`, `medio_pago`, `referencia`, `estado`.
13. **`AplicacionPagoTercero`:** Imputación (`FIFO` o manual) entre `PagoTercero` y `ObligacionCompra`.

### D. Ventas, Devoluciones, Cartera y Cruces (7)
14. **`Venta`:** Consecutivo `FV`, `fecha_operativa`, `tercero_cliente_id`, `origen_captura` (`PLANILLA_CUADERNO` | `IA_CUADERNO` | `INDIVIDUAL`), `vendedor_referencia`, `modalidad`, `fecha_vencimiento`, `total`, `abono_inicial`, `saldo_pendiente`, `estado`.
15. **`DetalleVenta`:** `venta_id`, `producto_id`, `cantidad_bultos`, `cantidad_devuelta`, `modo_precio` (`UNITARIO` | `TOTAL`), `precio_unitario_ref` (`DECIMAL(14,4)`), `descuento`, `subtotal` (`DECIMAL(14,2)`).
16. **`DevolucionVenta`:** Consecutivo `DV`, `fecha_operativa`, `venta_id`, `total_devuelto`, `monto_cartera`, `monto_reembolsado_caja`, `estado`.
17. **`DetalleDevolucionVenta`:** `devolucion_id`, `detalle_venta_id`, `cantidad_bultos`, `subtotal_devuelto`.
18. **`AbonoCliente`:** Consecutivo `RC`, `fecha_operativa`, `tercero_cliente_id`, `monto_recibido`, `descuento_pronto_pago`, `medio_pago`, `referencia`, `estado`.
19. **`AplicacionAbonoCliente`:** Imputación (`FIFO` o manual) entre `AbonoCliente` y `Venta`.
20. **`CruceCuentasTercero`:** Consecutivo `CR`, `fecha_operativa`, `tercero_id`, `monto_cruzado`, detalle JSON/relacional de `Venta` (`CxC`) y `ObligacionCompra` (`CxP`) compensadas, `estado`.

### E. Inventario, Reclasificación y Fotos de Valoración (5)
21. **`ReclasificacionInventario`:** Consecutivo `RI`, `fecha_operativa`, `variedad_id` (opcional), `delta_neto_bultos`, `tipo_resultado` (`RECLASIFICACION_PURA` | `MERMA_BODEGA` | `AJUSTE_POSITIVO`), `motivo`, `observaciones`, `estado`.
22. **`DetalleReclasificacion`:** `reclasificacion_id`, `producto_id`, `delta_bultos` (`+/-`), `stock_antes`, `stock_despues`.
23. **`MovimientoInventario`:** Kardex físico inmutable en bultos de toda entrada, salida, devolución, reclasificación o reversión.
24. **`FotoInventario`:** Cierre valorizado por `fecha_operativa` (`total_bultos`, `valor_total_inventario`, `actualizado_por_id`, `updated_at`).
25. **`DetalleFotoInventario`:** `foto_inventario_id`, `producto_id`, `stock_bultos`, `valor_unitario`, `subtotal_valorizado`.

### F. Caja, Préstamos y Cortes de Ganancias (5)
26. **`JornadaCaja`:** Registro diario por `fecha_operativa` (`ABIERTA` | `CERRADA` | `REABIERTA`), consecutivo `CC` al cerrar, saldos iniciales, entradas, salidas, esperados, reales y diferencias para `EFECTIVO` y `TRANSFERENCIA`, más `saldo_total_caja`.
27. **`MovimientoCaja`:** Movimiento monetario real (`INGRESO` | `EGRESO`), `fecha_operativa`, `jornada_caja_id`, `medio_pago`, `categoria`, `tercero_id` (opcional), `monto`, referencia al documento origen y `estado`.
28. **`Prestamo`:** `tipo` (`POR_COBRAR` | `POR_PAGAR`), `tercero_id`, `fecha_operativa`, `monto_principal`, `saldo_capital`, `desembolso_en_caja` (booleano), `estado`.
29. **`MovimientoPrestamo`:** Desembolsos y abonos separando `abono_capital` y `monto_intereses`, vinculado a `MovimientoCaja` cuando mueve fondos.
30. **`CorteGanancia`:** Consecutivo `CG`, `fecha_inicial`, `fecha_final`, `utilidad_bruta_calculada`, `gastos_calculados`, `utilidad_neta_calculada`, `monto_trasladado_cxp`, `tercero_socio_id` y vínculo a la `ObligacionCompra` generada.

---

## 19. Arquitectura Aprobada y Decisiones (`ADR-001` a `ADR-009`)

### Estilo Arquitectónico: Monolito Modular Local con Proxy Único
```text
[ Navegador PC / Tablet / Móvil en LAN ]
                   │  (HTTP puerto único vía Nginx)
                   ▼
     [ Contenedor Nginx Reverse Proxy ]
        ├── /          ──► SPA Estática (React 18 + Vite + TailwindCSS)
        └── /api/*     ──► API Monolito Modular (Node.js + TypeScript + Fastify)
                                      ├──► [ PostgreSQL 16 (Volumen Persistente + Backups) ]
                                      └──► [ API Multimodal Nube (Gemini / OpenAI — Opcional BYOK en RAM) ]
```

**Módulos del Backend:** `Auth & Usuarios`, `Configuración, Inicialización & Backups`, `Terceros & Catálogo Productos`, `Viajes (Presupuesto), Compras & CxP`, `Inventario, Reclasificación & Fotos Valoración`, `Ventas (Planilla, Asistente IA Cuaderno & Factura), Devoluciones & CxC`, `Tesorería en Lote, Cruces, Caja & Préstamos`, `Balance (Juego Inventarios), PYG Patrimonial, PDFs & Exportación`, `Auditoría Transversal`.

---

### ADR-001: Arquitectura Monolítica Modular e Instalable por Empresa
- **Estado:** Aceptado.
- **Decisión:** Implementar un monolito modular desplegable localmente en cada empresa compradora, provisto de un módulo de **Inicialización** (manual o por plantillas Excel/CSV) para arrancar limpio o migrar saldos iniciales cuadrados sin modificar código.

### ADR-002: Operación 100% LAN Offline con Contabilidad Interna Autónoma
- **Estado:** Aceptado.
- **Decisión:** Operar 100% sin Internet detrás de **Nginx** en un único puerto local. Toda la contabilidad operativa y patrimonial del negocio se lleva internamente en PapApp, exportando reportes y tablas en CSV/`.xlsx` y soportes en PDF.

### ADR-003: Rentabilidad por Juego de Inventarios, Foto Valorizada y Prueba Patrimonial
- **Estado:** Aceptado.
- **Decisión:** Descartar el costo promedio ponderado perpetuo y calcular la utilidad oficial por **Juego de Inventarios** entre fotos de valoración (`Ventas + Inv. Final − Compras − Inv. Inicial − Gastos`), alimentando el valor por bulto con el último costo de entrada o ajuste manual al cierre, y verificando siempre la **Prueba de Ecuación Patrimonial (`CxC + Inventario + Caja − CxP`)** más cortes opcionales de ganancias a cuenta por pagar del socio.

### ADR-004: Precisión `DECIMAL` Exacta y Subtotal Mandatorio para Cero Centavos Basura
- **Estado:** Aceptado.
- **Decisión:** Almacenar bultos en `DECIMAL(12,2)` y dinero en `DECIMAL(14,2)`, permitiendo pactar líneas por **Valor Total exacto** donde el `Subtotal` entero/decimal manda contablemente y el precio unitario (`DECIMAL(14,4)`) es informativo, eliminando residuos de división inexacta.

### ADR-005: Liquidación Integral de Viaje en Un Paso (`Marca "X"`) y Reclasificación `+/-`
- **Estado:** Aceptado.
- **Decisión:** Unificar la entrada de camiones de papa sucia en una sola pantalla (`LiquidacionViaje`) que liquida proveedor, hasta dos lavaderos (con tarifas diferenciadas `50 Kg` / `65 Kg`), flete y descargue generando obligaciones independientes por tercero, distribuye calibres con absorción por marca `"X"` directo a inventario limpio, y complementa con grilla rápida `+/-` (`ReclasificacionInventario`) para movimientos internos de bodega.

### ADR-006: Maestro Único de Terceros Multi-Rol y Cruce Directo `CxC` vs `CxP`
- **Estado:** Aceptado.
- **Decisión:** Consolidar clientes, proveedores, lavaderos, transportadores y socios en una sola entidad `Tercero` y habilitar documentos de compensación (`CruceCuentasTercero`) para cruzar saldos a favor y en contra sin simular entradas/salidas en Caja.

### ADR-007: Ergonomía de Captura en Lote, Modo Miles y Jornadas Reabribles en Cascada
- **Estado:** Aceptado.
- **Decisión:** Proveer planillas masivas tipo hoja de cálculo para Ventas (cuaderno) y Tesorería (`FIFO` automático), conmutador `×1.000` para digitación rápida, selección libre de `fecha_operativa` y reapertura auditada de días cerrados con recálculo automático en cascada del arrastre de Caja.

### ADR-008: Stack Tecnológico Cerrado y Dockerizado
- **Estado:** Aceptado.
- **Decisión:** Orquestar con **Docker Compose** (`TZ=America/Bogota`):
  - **Backend:** Node.js LTS + TypeScript + **Fastify** + validación de esquemas (**Zod**).
  - **ORM y Base de Datos:** **Prisma ORM** + **PostgreSQL 16** con migraciones versionadas y restricciones `CHECK`.
  - **Frontend:** **React 18** + TypeScript + **Vite** + **TailwindCSS** servido por **Nginx**.
  - **Documentos e Intercambio de Datos Offline:** **PDFKit** (Media Carta / A4) + librería local de lectura/escritura **Excel (`.xlsx`) / CSV** para inicialización y reportes.
  - **Seguridad:** JWT + Hash `argon2` / `bcrypt` + cifrado `AES-256-GCM` para credenciales externas opcionales.

### ADR-009: Transcripción Híbrida Opcional de Fotos del Cuaderno (`BYOK` y Efímera en Memoria)
- **Estado:** Aceptado.
- **Contexto:** Leer manuscritos informales de bodega (abreviaturas, fracciones, tachones y precios en miles) con modelos OCR locales livianos produce alta tasa de error, mientras exigir una GPU dedicada encarece la adopción para las comercializadoras compradoras.
- **Decisión:** Integrar un conector multimodal opcional en la nube (**Gemini Flash** / **OpenAI `gpt-4o-mini`**) bajo esquema **BYOK** por empresa, alimentado dinámicamente con el catálogo activo (`Producto` y `Tercero`) más un diccionario configurable de abreviaturas. La foto se pega (`Ctrl+V`) o arrastra desde el PC, se procesa exclusivamente en RAM sin persistirse en disco y vuelca las filas estructuradas directo a la **Planilla de Cuaderno** resaltando dudas en amarillo para validación humana previa, manteniendo la digitación manual 100% offline como base permanente.

---

## 20. Criterios Globales de Aceptación

- ✅ Operar su núcleo completo 100% sin conexión a Internet en red local (LAN) con zona horaria `America/Bogota`.
- ✅ Arrancar desde cero manualmente y contar con asistente de **Inicialización / Importación Excel** que selle el Patrimonio Base Inicial cuadrado para cualquier empresa compradora.
- ✅ Gestionar un único maestro de **Terceros** multi-rol (`Cliente`, `Proveedor`, `Lavadero`, `Transportador`, `Socio`) con vista 360° y **Cruce de Cuentas (`CxC` vs `CxP`)** sin afectar Caja.
- ✅ Estructurar el catálogo por `Variedad × Calibre × Peso (50 Kg / 65 Kg)` con códigos cortos y creación de variedad completa (14 referencias) en 1 clic.
- ✅ Liquidar viajes completos en **1 sola pantalla (`Presupuesto`)** generando cuentas por pagar independientes para papa, lavaderos (`50 Kg`/`65 Kg`), flete y descargue, cuadrando costos con marca `"X"` e ingresando bultos limpios directo a stock.
- ✅ Ejecutar reclasificaciones y mermas en bodega mediante grilla rápida `+/-` (`mod_inventario`) bloqueando stock negativo.
- ✅ Capturar ventas mediante **Modo Planilla de Cuaderno** en lote y factura individual, soportando entrada por **Precio Unitario o Valor Total exacto** (cero centavos residuales) y **atajo `×1.000`**.
- ✅ Transcribir opcionalmente fotos del cuaderno de ventas (`Ctrl+V` o arrastrar imagen en PC) mediante **IA multimodal BYOK** usando el catálogo activo y diccionario de alias, descartando la imagen de memoria y cargando los renglones editables con alertas amarillas de confianza en la Planilla de Cuaderno.
- ✅ Capturar recaudos, pagos y gastos en lote desde la **Planilla Rápida de Tesorería** con cruce **`FIFO` automático** sin buscar números de factura.
- ✅ Operar Caja dual (`Efectivo` y `Transferencias` + `Saldo Total`), permitiendo elegir `fecha_operativa` para días acumulados y **Reabrir Días Cerrados** con motivo auditado y recálculo automático en cascada.
- ✅ Calcular utilidad exacta por **Juego de Inventarios (`BALANCE`)** con `FotoInventario` integrada al cierre, verificando **Cuadre de Bultos**, **Prueba Patrimonial (`PYG`)** al peso exacto y **Cortes opcionales de Ganancias**.
- ✅ Emitir los **8 documentos PDF en tamaño Media Carta / A4**, exportar reportes a **CSV / Excel (`.xlsx`)** y mantener auditoría inmutable y respaldos automáticos/manuales.

---

## 21. Backlog de Implementación (MVP por Fases)

### Fase 1: Base, Seguridad, Maestros Unificados, Inicialización y Auditoría
- Configuración de Docker Compose, Nginx proxy único, PostgreSQL 16 (`TZ=America/Bogota`), Prisma y esquema completo de **30 entidades `DECIMAL`**.
- Autenticación JWT, usuarios nominativos (`ADMINISTRADOR`), middleware transversal de **Auditoría inmutable**, Configuración general (tarifas `50 Kg`/`65 Kg`, consecutivos, modo miles, credenciales cifradas BYOK y diccionario de alias IA) y módulo de **Backups**.
- Maestro unificado de **`Tercero`** multi-rol (con semilla `44444 — Genérico Caja / Cliente Mostrador`) y catálogo **`VariedadPapa` + `Producto`** (`50 Kg` / `65 Kg`, códigos cortos y botón `"Crear Variedad Completa"`).
- Asistente de **Inicialización del Negocio** (carga manual e importación `.xlsx`/CSV de terceros, productos, saldos iniciales `CxC`/`CxP`/préstamos, foto inventario base y caja inicial sellando el Patrimonio Inicial).

### Fase 2: Liquidación de Viajes (`Presupuesto`), Compras Directas, Inventario y Fotos
- Pantalla única de **Liquidación de Viaje (`PP`)** con tramos de papa sucia, hasta 2 lavaderos por peso (`50 Kg` / `65 Kg`), flete y descargue con generación atómica de `ObligacionCompra` (`CP`) por tercero, grilla de 14 referencias con marca `"X"` e ingreso directo a stock + actualización de `valor_unitario_vigente`.
- **Compra Directa** de papa clasificada, Kardex de bultos con candado anti-negativos, **Grilla Rápida de Reclasificación / Merma (`RI`, `+/-`)** y módulo de **Foto de Valoración (`FotoInventario`)**.

### Fase 3: Ventas Ultrarrápidas (Planilla + Asistente IA de Cuaderno + Factura), Devoluciones y Cartera
- **Modo Planilla de Cuaderno** (captura masiva por teclado con conmutador `×1.000` y agrupación inteligente) + formulario de **Factura Individual (`FV`)** sin límite de ítems.
- **Transcripción Inteligente de Foto de Cuaderno (`Foto → Planilla`):** importación por arrastrar/soltar o `Ctrl+V`, procesamiento efímero en RAM contra proveedor multimodal (`Gemini`/`OpenAI` BYOK) con contexto de catálogo y alias, y resaltado amarillo de filas dudosas para edición previa.
- Motor de cálculo dual **`Precio Unitario ↔ Valor Total Exacto`**, validación por nivel de riesgo/cupo y **Devoluciones de Venta (`DV`)** parciales y totales.

### Fase 4: Tesorería en Lote, Cruces `CxC`/`CxP`, Préstamos y Caja con Cascada
- **Planilla Rápida de Tesorería** (cobros `RC`, pagos `CE` con imputación **`FIFO` automática** o manual y gastos operativos categorizados) + comprobantes individuales.
- **Cruce / Compensación de Cuentas (`CR`)** para terceros con `CxC` y `CxP` simultáneas, y módulo completo de **Préstamos** (`POR_COBRAR` y `POR_PAGAR`).
- **Jornadas de Caja** (`Efectivo` + `Transferencias` + `Total`) con `fecha_operativa` seleccionable, **Cierre Diario integrado** (Foto Inventario + Arqueo) y **Reapertura Auditada con recálculo en cascada**.

### Fase 5: Balance (Juego de Inventarios), Prueba Patrimonial (`PYG`), PDFs y Excel
- Motor y tablero de **`BALANCE`** (Juego de Inventarios entre dos fechas + Candado Físico de Bultos) y **`PYG`** (Prueba de Ecuación Patrimonial exacta al peso + acción opcional de **Corte / Traslado de Ganancias `CG`** a socio).
- Suite completa de reportes operativos y estados de cuenta 360° con exportación offline a **CSV y Excel (`.xlsx`)**.
- Generación offline en servidor (**PDFKit**) de los **8 documentos PDF en formato Media Carta / A4**.
