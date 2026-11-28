# PapApp 🥔

> Sistema web comercializable de gestión operativa, liquidación de viajes y lavado, inventario por calibres (`50 Kg` / `65 Kg`), cartera, cuentas por pagar, tesorería ágil y contabilidad patrimonial interna para comercializadoras mayoristas de papa. Diseñado con **núcleo 100% Offline en red local (LAN)** y asistente híbrido opcional de **Transcripción de Cuaderno con IA**.

---

## 📌 Estado Actual del Proyecto

- **Versión implementada:** **v2.1 — Fases 1 a 5 completas y verificadas** sobre la especificación **[spec.md](spec.md)**.
- **Enfoque operativo v2.1:** Alineado de extremo a extremo con el flujo real de trabajo del auxiliar en plaza mayorista: lleva toda la contabilidad comercial y patrimonial de forma 100% interna, erradica los residuos de centavos por divisiones inexactas, incorpora lectura asistida de fotos del cuaderno de ventas (`Foto → Planilla`) con procesamiento efímero en RAM e incluye un módulo de **Inicialización e Importación desde Excel** para que cualquier empresa arranque desde cero o migre sus saldos cuadrados el día 1.

---

## 🏛️ Arquitectura y Stack (`ADR-001` a `ADR-009`)

- **Estilo:** Monolito Modular instalable por empresa, orquestado con **Docker Compose** (`TZ=America/Bogota`).
- **Punto de Entrada LAN:** **Nginx** como servidor de la SPA y *reverse proxy* (`/api`) en `http://localhost:3000` (configurable con `APP_PORT`) para PC principal, tablets y celulares conectados al Wi-Fi de la bodega.
- **Backend:** Node.js 22 LTS + TypeScript + **Fastify 5** + **Zod**.
- **Base de Datos y ORM:** **PostgreSQL 16** + **Prisma ORM** (modelo relacional de **30 entidades** con aritmética exacta `DECIMAL`, cero `Float`, y restricciones SQL `CHECK` para evitar stock o saldos negativos).
- **Frontend:** **React 18** + TypeScript + **Vite 6** + **TailwindCSS** (optimizado para captura masiva por teclado, pegado `Ctrl+V` de fotos de cuaderno con compresión local `<canvas>`, atajo en miles `×1.000` y consulta *responsive* en móvil/tablet).
- **Documentos, Intercambio Offline e IA Opcional:** **PDFKit** en servidor (8 comprobantes en **Media Carta / A4**) + importación/exportación local en **CSV y Excel (`.xlsx`)** con **ExcelJS** + conector multimodal opcional **BYOK** (**Gemini Flash** / **OpenAI `gpt-4o-mini`**) en memoria RAM.
- **Seguridad y Respaldos:** Autenticación JWT con cuentas nominativas, hash `bcryptjs`, cifrado `AES-256-GCM` para credenciales externas, auditoría inmutable y copias `pg_dump` automáticas diarias (`node-cron`) + descarga manual en 1 clic.

---

## 📂 Estructura del Repositorio

```text
├── docker-compose.yml            # Orquestación db (PostgreSQL 16) + backend + web (Nginx)
├── .env.example                  # Variables de entorno para producción/desarrollo
├── scripts/
│   └── restore-backup.ps1        # Script guiado para restaurar respaldos .sql / .sql.gz
├── backups/                      # Volumen local para copias de seguridad pg_dump
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma         # 30 entidades relacionales DECIMAL
│   │   ├── migrations/           # Migración inicial + restricciones SQL CHECK
│   │   └── seed.ts               # Semilla limpia (Configuración, admin/auxiliar, 44444, 5 variedades)
│   ├── src/
│   │   ├── config/               # env.ts, prisma.ts
│   │   ├── plugins/              # auth.ts (JWT), errorHandler.ts
│   │   ├── services/             # kardex.service.ts (FOR UPDATE), caja.service.ts (cascada)
│   │   ├── utils/                # decimal.ts, crypto.ts (AES-256-GCM), consecutivo.ts, fecha.ts
│   │   └── modules/              # 19 módulos: auth, usuarios, auditoria, configuracion, terceros,
│   │                             # productos, inicializacion, backups, viajes, compras, inventario,
│   │                             # ventas (+ ia-cuaderno), tesoreria, cruces, prestamos, caja,
│   │                             # balance, reportes, pdf
│   └── tests/
│       └── v2.test.ts            # Suite E2E de integración contra PostgreSQL real
└── frontend/
    ├── nginx.conf                # SPA + reverse proxy /api -> backend:4000
    └── src/
        ├── api/                  # Cliente HTTP + descarga de PDF/Excel/Backup
        ├── context/              # AuthContext + fechaOperativa + modoMiles (×1.000)
        ├── components/           # Layout con selector de fecha operativa y conmutador de miles
        ├── utils/                # Compresión local de imágenes (<canvas>, máx. 2048px)
        └── pages/                # 14 vistas operativas (Login, Dashboard, Terceros, Productos,
                                  # Inicialización, Configuración, Viajes/Compras, Inventario,
                                  # Ventas Cuaderno+IA, Tesorería/Cruces/Préstamos, Caja/Cierre,
                                  # Balance/PYG/Cortes, Reportes Excel/CSV, Auditoría)
```

---

## 🚀 Puesta en Marcha Rápida (Docker Compose — Producción LAN)

### Requisitos
- **Docker Desktop** (o Docker Engine + Compose v2) en ejecución.

### 1. Configurar variables de entorno
```powershell
Copy-Item .env.example .env
# Opcional: editar JWT_SECRET, IA_CREDENTIAL_SECRET y contraseñas semilla en .env
```

### 2. Construir y levantar toda la pila
```powershell
docker compose up -d --build
```

Al iniciar, el contenedor `papapp_v2_backend` ejecuta automáticamente `prisma migrate deploy` y `prisma/seed.ts` (idempotente) antes de levantar la API.

### 3. Acceder a la aplicación
- **Web (PC local / LAN):** `http://localhost:3000` (o `http://<IP_LOCAL_PC>:3000` desde tablets/celulares en la misma red Wi-Fi).
- **Verificación de salud:** `http://localhost:3000/api/health`
- **Credenciales iniciales (semilla):**
  - `admin` / `admin123` (cambiar contraseña desde **Configuración → Usuarios** en el primer ingreso).
  - `auxiliar` / `auxiliar123`.

---

## 🛠️ Desarrollo Local y Pruebas de Integración

### Base de datos PostgreSQL en Docker
```powershell
docker compose up -d db
```

### Backend (Fastify + Prisma + Vitest)
```powershell
cd backend
Copy-Item ..\.env.example .env
npm install
npx prisma migrate deploy
npx tsx prisma/seed.ts
npm run dev          # API en http://localhost:4000
```

Para ejecutar la suite de pruebas de integración E2E (valida todo el ciclo contable de Fases 1–5 con cuadre patrimonial exacto `$0.00`, reapertura en cascada, bloqueos `409`, 8 PDFs, Excel/CSV y protección anti-alucinación de IA):
```powershell
cd backend
npx prisma migrate reset --force
npm test
```

### Frontend (React 18 + Vite)
```powershell
cd frontend
npm install
npm run dev          # Vite en http://localhost:5173 (con proxy /api -> localhost:4000)
```

---

## 💾 Copias de Seguridad y Restauración

- **Backup automático:** Programado diariamente vía `BACKUP_CRON` (por defecto `0 20 * * *`, 8:00 p. m. `America/Bogota`) con retención configurable (`BACKUP_RETENTION_DAYS=30`) en la carpeta `./backups`.
- **Backup manual en 1 clic:** Desde **Configuración → Respaldos** en la interfaz web (`POST /api/backups/ejecutar` y descarga directa).
- **Restauración guiada (PowerShell):**
  ```powershell
  .\scripts\restore-backup.ps1 -BackupFile .\backups\papapp_backup_YYYYMMDD_HHMMSS.sql.gz
  ```

---

## 📄 Pilares Operativos y Contables Implementados

1. **Rentabilidad Real por Juego de Inventarios (`BALANCE`) + Prueba Patrimonial (`PYG`):**
   - `Utilidad Bruta = Ventas Netas + Inventario Final − Compras Netas − Inventario Inicial` y `Utilidad Neta = Utilidad Bruta − Gastos`.
   - Valoración por último costo de entrada o ajuste confirmado en la **Foto de Valoración (`FotoInventario`)** integrada al cierre diario, con reconstrucción histórica exacta de bultos a cualquier fecha.
   - Doble candado automático: **Cuadre Físico de Bultos** y **Prueba de Ecuación Patrimonial (`CxC + Inventario + Saldo Total Caja − CxP`)** exacta al peso + **Cortes / Traslados opcionales de Ganancias (`CG`)**.
2. **Liquidación de Viaje (`PP`) en 1 Sola Pantalla + Compra Directa (`CP`):**
   - Liquida camión de papa sucia con proveedor (1 o 2 tramos de precio), hasta 2 lavaderos con tarifas diferenciadas (`50 Kg` y `65 Kg`), flete y descargue, generando obligaciones `CxP` o salidas de caja independientes por tercero y absorbiendo costos de proceso mediante la **marca `"X"`**.
   - Incluye **Compra Directa** para papa limpia y **Grilla Rápida de Reclasificación / Merma (`+/-`)**.
3. **Maestro Único de Terceros Multi-Rol y Cruce `CxC` vs `CxP` (`CR`):**
   - Unifica clientes, proveedores, lavaderos, transportadores y socios/prestamistas con Ficha 360° y compensación directa `CxC ↔ CxP` (FIFO o selección manual) sin distorsionar la Caja.
4. **Transcripción Ultrarrápida del Cuaderno (Manual + Asistente IA BYOK) y Cero Centavos Basura:**
   - **Planilla de Cuaderno** en lote, **Factura Individual**, conmutador en miles (`×1.000`), modo **`Valor Total Exacto ↔ Precio Unitario`** y **Transcripción `Foto → Planilla`** (`Ctrl+V` / drag-and-drop) en memoria RAM sin guardar imágenes en disco.
5. **Tesorería en Lote (`FIFO`), Préstamos y Caja Dual Reabrible en Cascada:**
   - Planilla unificada de recaudos `RC`, pagos `CE` (con protección estricta anti-sobrepago) y gastos, préstamos con capital/intereses y **Reapertura Auditada** que recalcula automáticamente toda la cascada de días posteriores.
6. **Inicialización Multi-Empresa desde Cero o Excel:**
   - Asistente con descarga de plantilla `.xlsx`, validación *dry-run* y carga masiva de terceros, productos, inventario inicial, cartera, obligaciones, préstamos y caja inicial sellando el Patrimonio Base Inicial.

---

## 📚 Documentación

- Especificación funcional y técnica completa: **[spec.md](spec.md)**
