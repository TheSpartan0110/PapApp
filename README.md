# PapApp 🥔

> Sistema web interno de gestión comercial, inventario, clasificación, cartera, proveedores, préstamos, caja y reportes para empresa comercializadora de bultos de papa. Diseñado para operar **100% Offline en red local (LAN)**.

---

## 📌 Estado Actual del Proyecto

- **Especificación:** **[spec.md v1.4](spec.md)** (Aprobada).
- **Implementación actual:** **Fases 1, 2, 3 y 4 completadas** (Infraestructura Docker + Nginx proxy único, 24 entidades `DECIMAL` en PostgreSQL 16/Prisma, Auth JWT activa, Auditoría transversal, Catálogos, Backups, Caja dual con Gastos Operativos y Cierre Diario `CC`, Compras con Costo Integral, Kardex/Clasificación/Mermas, Ventas ágiles, Devoluciones, Cartera/Pagos FIFO, Préstamos con capital vs. intereses y Anulaciones seguras).

---

## 📦 Estructura del Proyecto

```text
TheSpartan0110_PapApp/
├── docker-compose.yml             # Orquestación PostgreSQL 16 + Backend + Nginx Web Proxy
├── .env.example                   # Plantilla documentada de variables de entorno
├── spec.md                        # Especificación funcional y técnica v1.3
├── backups/                       # Destino por defecto de respaldos (.sql.gz)
├── scripts/
│   └── restore-backup.ps1         # Script guiado de restauración en Windows/Docker
├── backend/                       # API Monolito Modular (Fastify 5 + Prisma 6 + Zod)
│   ├── Dockerfile                 # Multi-stage Node 22 Alpine + postgresql16-client
│   ├── prisma/
│   │   ├── schema.prisma          # 24 entidades con precisión DECIMAL exacta
│   │   ├── migrations/            # DDL + restricciones CHECK e índices parciales
│   │   └── seed.ts                # Semilla idempotente (config, usuarios, 8 papas, Mostrador)
│   ├── src/
│   │   ├── config/                # Entorno validado (TZ=America/Bogota) y cliente Prisma
│   │   ├── plugins/               # JWT Auth con corte inmediato a inactivos + Error handler
│   │   └── modules/               # auth, auditoria, configuracion, usuarios, productos, clientes, proveedores, backups
│   └── tests/
│       └── fase1.test.ts          # Suite de integración automatizada (Vitest)
└── frontend/                      # SPA React 18 + TypeScript + Vite + TailwindCSS (100% Offline)
    ├── Dockerfile                 # Build Vite -> Nginx Reverse Proxy (:80)
    ├── nginx.conf                 # Sirve SPA en / y redirige /api/ al backend
    └── src/
        ├── api/client.ts          # Cliente HTTP tipado y descarga autenticada de respaldos
        ├── context/AuthContext.tsx
        ├── components/            # Layout responsive PC/Tablet/Móvil y Modal por teclado
        └── pages/                 # Login, Dashboard, Productos, Clientes, Proveedores, Auditoría, Configuración
```

---

## 🚀 Puesta en Marcha (Producción LAN / Bodega)

1. Iniciar **Docker Desktop** en el computador principal.
2. *(Opcional)* Ajustar variables en `.env` (a partir de `.env.example`), por ejemplo `APP_PORT` o `BACKUP_HOST_PATH` para apuntar a una memoria USB o segundo disco (`D:/PapApp_Backups`).
3. Construir y levantar los servicios:
   ```powershell
   docker compose up -d --build
   ```
4. Abrir en el navegador:
   - **En el computador principal:** `http://localhost:3000`
   - **Desde tablets o celulares en la misma red Wi-Fi:** `http://<IP_LOCAL_DEL_PC>:3000`
   - **Estado de salud API:** `http://localhost:3000/api/health`

---

## 🛠️ Desarrollo Local y Pruebas

1. Levantar únicamente la base de datos PostgreSQL 16 (si no tienes una instancia local):
   ```powershell
   docker compose up -d db
   ```
2. **Backend (`http://localhost:4000`):**
   ```powershell
   cd backend
   npm install
   npx prisma migrate deploy
   npm run prisma:seed
   npm run dev
   ```
3. **Frontend (`http://localhost:5173` con proxy automático a `/api`):**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
4. **Ejecutar pruebas automatizadas:**
   ```powershell
   cd backend
   npm test
   ```

---

## 🔐 Usuarios Iniciales (Semilla)

En `v1.x` todas las cuentas operan bajo el rol completo **`ADMINISTRADOR`**, manteniendo usuarios individuales para trazabilidad exacta en la bitácora de **Auditoría**:

| Usuario | Contraseña Inicial | Propósito |
| :--- | :--- | :--- |
| `admin` | `admin123` | Administración general y supervisión del propietario |
| `auxiliar` | `auxiliar123` | Digitalización diaria del cuaderno, catálogos, caja y cartera |

*(Se recomienda cambiar las contraseñas iniciales desde **Configuración → Usuarios Nominativos** al desplegar en bodega).*

---

## 💾 Restauración de Copias de Seguridad

Para restaurar un archivo `.sql.gz` descargado desde la interfaz o almacenado en `backups/`:

```powershell
.\scripts\restore-backup.ps1 -BackupFile .\backups\papapp_manual_YYYYMMDD_HHMMSS.sql.gz
```

---

## 🗺️ Hoja de Ruta (MVP)

- [x] **Fase 1:** Infraestructura Docker + Nginx proxy único, modelo de 24 entidades (`DECIMAL`), Auth JWT activa, Auditoría transversal, Configuración/Consecutivos, Catálogos y Backups.
- [x] **Fase 2:** Sesiones de Caja (`Efectivo`/`Transferencia`), Compras con Costo Integral y rubros diferidos, Kardex con Promedio Ponderado, Clasificación (`CL`) y Mermas/Ajustes.
- [x] **Fase 3:** Captura ágil de Ventas (contado, crédito, mixtas), Devoluciones parciales/totales (`DV`), Abonos/Pagos (`RC`/`CE` con `FIFO` o manual) y Anulaciones seguras.
- [x] **Fase 4:** Gastos operativos categorizados, Préstamos por cobrar/pagar (capital vs. intereses) y Cierre Diario de Caja (`CC`).
- [ ] **Fase 5:** Reportes operativos, Estado de Resultados Interno, 6 comprobantes PDF (**Media Carta / A4**) y exportación **CSV / Excel (`.xlsx`)** para SIGO.
