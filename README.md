# PapApp 🥔

> Sistema web comercializable de gestión operativa, liquidación de viajes y lavado, inventario por calibres (`50 Kg` / `65 Kg`), cartera, cuentas por pagar, tesorería ágil y contabilidad patrimonial interna para comercializadoras mayoristas de papa. Diseñado con **núcleo 100% Offline en red local (LAN)** y asistente híbrido opcional de **Transcripción de Cuaderno con IA**.

---

## 📌 Estado Actual del Proyecto

- **Fase actual:** Especificación funcional y técnica rediseñada y aprobada (**[spec.md v2.1](spec.md)**) — *Base limpia pre-implementación*.
- **Enfoque del diseño v2.1:** Alineado de extremo a extremo con el flujo real de trabajo del auxiliar en plaza mayorista: elimina pasos redundantes, lleva toda la contabilidad comercial y patrimonial de forma 100% interna, erradica los residuos de centavos por divisiones inexactas, incorpora lectura asistida de fotos del cuaderno de ventas (`Foto → Planilla`) e incluye un módulo de **Inicialización e Importación desde Excel** para que cualquier empresa compradora arranque desde cero o migre sus saldos cuadrados el día 1.

---

## 🏛️ Arquitectura y Stack Aprobado (`ADR-001` a `ADR-009`)

- **Estilo:** Monolito Modular instalable por empresa, orquestado con **Docker Compose** (`TZ=America/Bogota`).
- **Punto de Entrada LAN:** **Nginx** como servidor de la SPA y *reverse proxy* (`/api`) en un único puerto local para PC principal, tablets y celulares conectados al Wi-Fi de la bodega.
- **Backend:** Node.js LTS + TypeScript + **Fastify** + **Zod**.
- **Base de Datos y ORM:** **PostgreSQL 16** + **Prisma ORM** (modelo relacional de **30 entidades** con aritmética exacta `DECIMAL`, cero `Float`).
- **Frontend:** **React 18** + TypeScript + **Vite** + **TailwindCSS** (optimizado para captura masiva por teclado, pegado `Ctrl+V` de fotos de cuaderno, atajo en miles `×1.000` y consulta *responsive* en móvil/tablet).
- **Documentos, Intercambio Offline e IA Opcional:** **PDFKit** en servidor (8 comprobantes en **Media Carta / A4**) + importación/exportación local en **CSV y Excel (`.xlsx`)** + conector multimodal opcional **BYOK** (**Gemini Flash** / **OpenAI `gpt-4o-mini`**) con procesamiento efímero en RAM.
- **Seguridad y Respaldos:** Autenticación JWT con cuentas nominativas (rol operativo completo `ADMINISTRADOR`), hash `argon2`/`bcrypt`, cifrado `AES-256-GCM` para credenciales externas, auditoría inmutable y copias `pg_dump` automáticas + descarga manual en 1 clic.

---

## 📄 Pilares Operativos y Contables del Negocio

1. **Rentabilidad Real por Juego de Inventarios (`BALANCE`) + Prueba Patrimonial (`PYG`):**
   - La utilidad oficial entre dos cortes se calcula mediante **Juego de Inventarios**:
     `Utilidad Bruta = Ventas Netas + Inventario Final − Compras Netas − Inventario Inicial` y `Utilidad Neta = Utilidad Bruta − Gastos`.
   - El inventario se valora con el **último costo unitario de entrada** o ajuste manual confirmado en la **Foto de Valoración (`FotoInventario`)** integrada al cierre diario.
   - Todo corte se valida con dos candados automáticos: **Cuadre Físico de Bultos** y **Prueba de Ecuación Patrimonial (`CxC + Inventario + Saldo Total Caja − CxP`)** exacta al peso, permitiendo además **Cortes / Traslados opcionales de Ganancias** a cuenta por pagar del propietario/socio.
2. **Liquidación de Viaje (`Presupuesto`) en 1 Sola Pantalla:**
   - Liquida en un único paso la llegada de camiones de papa sucia: proveedor (1 o 2 precios), hasta 2 lavaderos con tarifas diferenciadas por peso (`50 Kg` y `65 Kg`), flete y descargue, creando **cuentas por pagar (`CxP`) o salidas de caja independientes** por cada tercero involucrado, cuadrando el costo con **marca `"X"`** e ingresando los bultos limpios directo al stock.
   - Incluye **Compra Directa** para papa ya limpia y **Grilla Rápida de Reclasificación / Merma (`+/-`)** para movimientos internos en bodega.
3. **Maestro Único de Terceros Multi-Rol y Cruce `CxC` vs `CxP`:**
   - Unifica en una sola tabla a clientes, proveedores, lavaderos, transportadores y socios/prestamistas (con ficha 360° de saldos a favor y en contra) y permite **compensar/cruzar cuentas (`CxC` contra `CxP`)** sin fingir movimientos de caja.
4. **Transcripción Ultrarrápida del Cuaderno (Manual + Asistente IA Opcional) y Cero Centavos Basura:**
   - Combina **Modo Planilla de Cuaderno** (captura masiva en grilla que genera/agrupa las facturas del día) con factura individual sin límite de ítems, conmutador de captura en miles (`140` → `$140.000`) y entrada dual **`Precio Unitario ↔ Valor Total Exacto`** (eliminando descuadres en ventas como `3 bultos por $100.000`).
   - Incluye **Transcripción Inteligente `Foto → Planilla` (BYOK opcional):** permite pegar con `Ctrl+V` o arrastrar desde el PC la foto del cuaderno de ventas; la IA interpreta abreviaturas y catálogo en memoria (descartando la imagen sin guardarla en disco) y vuelca los renglones en la planilla resaltando en amarillo cualquier duda para edición previa.
5. **Tesorería en Lote (`FIFO` Automático) y Jornadas Reabribles en Cascada:**
   - **Planilla Rápida de Tesorería** para registrar todos los recaudos, pagos a proveedores/lavaderos y gastos del día en una sola vista aplicando `FIFO` automático sin buscar códigos de factura.
   - Arqueo dual (`Efectivo` y `Transferencias` + `Saldo Total` para `PYG`), selección libre de `fecha_operativa` para transcribir días acumulados y **Reapertura Auditada de Días Cerrados** con recálculo automático en cascada del arrastre de Caja.
6. **Inicialización Multi-Empresa desde Cero o Excel:**
   - Arranca limpio desde cero e incluye un asistente de **Inicialización** para importar catálogos y saldos iniciales (`CxC`, `CxP`, préstamos, inventario y caja) desde plantillas Excel/CSV sellando el Patrimonio Base Inicial cuadrado.

---

## 🗺️ Hoja de Ruta de Implementación (MVP)

1. **Fase 1 — Base, Seguridad, Maestros Unificados, Inicialización y Auditoría:** Infraestructura Docker + Nginx + PostgreSQL/Prisma (30 entidades `DECIMAL`), Auth JWT, Auditoría transversal, Configuración, Maestro único de `Tercero` multi-rol, Catálogo `Variedad × Calibre × Peso (50Kg/65Kg)` en 1 clic, Asistente de Inicialización/Importación Excel y Backups.
2. **Fase 2 — Liquidación de Viajes (`Presupuesto`), Compras Directas, Inventario y Fotos:** Pantalla única de Liquidación de Viaje con `CxP` por tercero y absorción `"X"`, Compra Directa, Kardex de bultos, Grilla rápida de Reclasificación/Merma (`+/-`) y `FotoInventario`.
3. **Fase 3 — Ventas Ultrarrápidas (Planilla + Asistente IA de Cuaderno + Factura), Devoluciones y Cartera:** Captura en lote desde cuaderno + transcripción opcional `Foto → Planilla` en memoria (`Ctrl+V`/drag-and-drop con alertas de confianza) + factura individual, cálculo exacto `Precio Unitario ↔ Valor Total`, modo miles (`×1.000`), control de riesgo/cupo y Devoluciones (`DV`).
4. **Fase 4 — Tesorería en Lote, Cruces `CxC`/`CxP`, Préstamos y Caja con Cascada:** Planilla Rápida de Tesorería (`FIFO` automático + gastos), Cruce de Cuentas (`CR`), Préstamos, Jornadas de Caja duales por `fecha_operativa` y Reapertura Auditada con recálculo en cascada.
5. **Fase 5 — Balance (`Juego de Inventarios`), Prueba Patrimonial (`PYG`), PDFs y Excel:** Tablero de `BALANCE` y `PYG` con candados de cuadre y Cortes de Ganancias (`CG`), 8 comprobantes PDF en **Media Carta / A4** y exportación completa a **CSV / Excel (`.xlsx`)**.

---

## 📚 Documentación

- Especificación funcional y técnica completa: **[spec.md](spec.md)**
