# PapApp 🥔

> Sistema web interno de gestión comercial, inventario, clasificación, cartera, proveedores, préstamos, caja y reportes para empresa comercializadora de bultos de papa. Diseñado para operar **100% Offline en red local (LAN)**.

---

## 📌 Estado Actual del Proyecto

- **Fase actual:** Especificación funcional y técnica aprobada (**[spec.md v1.3](spec.md)**) — *Pre-implementación*.
- **Propósito operativo:** Centralizar la operación diaria interna (transcripción ágil del cuaderno de ventas, control exacto de inventario en bultos, cuentas por cobrar/pagar, arqueo de efectivo vs. transferencias y rentabilidad real) y facilitar el puente contable hacia **SIGO** mediante reportes conciliados y exportación a **CSV / Excel (`.xlsx`)**.

---

## 🏛️ Arquitectura y Stack Aprobado (`ADR-001` a `ADR-007`)

- **Estilo:** Monolito Modular orquestado con **Docker Compose** (`TZ=America/Bogota`).
- **Punto de Entrada LAN:** **Nginx** como servidor de la SPA y *reverse proxy* (`/api`) en un único puerto local para PC, tablets y celulares en la red Wi-Fi de la bodega.
- **Backend:** Node.js LTS + TypeScript + **Fastify**.
- **Base de Datos y ORM:** **PostgreSQL 16** + **Prisma ORM** (modelo relacional de **24 entidades** con precisión exacta `DECIMAL`, sin `Float`).
- **Frontend:** **React 18** + TypeScript + **Vite** + **TailwindCSS** (optimizado para captura rápida por teclado en PC y consulta *responsive* en móvil/tablet).
- **Documentos y Exportación (100% Offline):** **PDFKit** en servidor (formato exclusivo **Media Carta / A4** con consecutivos legibles) + exportación local a **CSV / `.xlsx`**.
- **Seguridad y Respaldos:** Autenticación JWT con cuentas nominativas (rol operativo único `ADMINISTRADOR` en `v1.x`), hash `argon2`/`bcrypt`, inmutabilidad contable y copias de seguridad `pg_dump` automáticas (hacia ruta/unidad externa) + descarga manual desde interfaz.

---

## 📄 Reglas Clave del Negocio

1. **Unidad Oficial en Bultos:** Todo el inventario opera en bultos enteros o fraccionados (`0.25`, `0.50`, `1.50`, etc.) impidiendo saldos negativos. El peso por bulto (`50 Kg` por defecto por producto) se usa solo para conversión informativa a kilogramos.
2. **Costo Integral sin Doble Contabilización:** El costo de entrada al inventario prorratea por bultos `Papa + Lavada + Flete + Descargue` para alimentar el **Promedio Ponderado Móvil**. Cuando `Lavada`, `Flete` o `Descargue` se pagan desde Caja, se marcan como *Costo Capitalizable de Compra* para no restarlos por duplicado como gasto operativo.
3. **Clasificación con Conservación Contable:** Se soporta ingresar papa tipo `SUCIA` o `CLASIFICADA`. Al clasificar, los subproductos ingresan a un costo unitario de referencia editable y el **producto principal** absorbe exactamente el costo remanente y la merma física.
4. **Arqueo Dual (`Efectivo` vs. `Transferencias`) y Ventas Mixtas:** Cada cobro o pago distingue entre efectivo físico y transferencia digital, permitiendo ventas a crédito con abono inicial, devoluciones parciales/totales e imputación de abonos por **FIFO automático** o factura específica.
5. **Rentabilidad en Dos Niveles:** Cálculo separado de **Utilidad Bruta** (por producto, cliente, vendedor de referencia y período) y **Utilidad Operativa Neta** (descontando mermas, gastos operativos no capitalizables y costos financieros).
6. **Inmutabilidad y Trazabilidad:** Prohibición de borrado físico de movimientos, bloqueo de sesiones de caja cerradas y reversión compensatoria en la sesión abierta actual cuando se anulan operaciones de días anteriores.

---

## 🗺️ Hoja de Ruta de Implementación (MVP)

1. **Fase 1 — Base, Seguridad, Catálogos y Auditoría:** Infraestructura Docker + Nginx + PostgreSQL/Prisma (24 entidades), Auth JWT, Auditoría transversal, Configuración/Consecutivos, Catálogos (`Producto`, `Cliente`, `Proveedor`) y módulo de Backups.
2. **Fase 2 — Caja Base, Compras e Inventario:** Sesiones de Caja (`Efectivo`/`Transferencia`), Compras con Costo Integral, Kardex con Promedio Ponderado, Clasificación y Mermas.
3. **Fase 3 — Ventas Ágiles, Devoluciones y Cartera/Proveedores:** Captura rápida de Ventas (contado, crédito, mixtas), control de riesgo/cupo, Devoluciones parciales/totales, Abonos/Pagos (`FIFO` o manual) y Anulaciones seguras.
4. **Fase 4 — Gastos, Préstamos y Cierre Diario:** Gastos operativos, Préstamos por cobrar y por pagar (separando capital e intereses) y Cierre Diario de Caja con conciliación dual y bloqueo de jornada.
5. **Fase 5 — Reportes, PDFs y Exportación SIGO:** Reportes operativos y Estado de Resultados Interno, 6 comprobantes PDF en **Media Carta / A4** y exportación a **CSV / Excel (`.xlsx`)**.

---

## 📚 Documentación

- Especificación completa: **[spec.md](spec.md)**
