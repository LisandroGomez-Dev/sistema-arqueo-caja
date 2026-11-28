# 🧾 Sistema de Arqueo y Cierre de Caja Inteligente

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5.3-000000?logo=fastify&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6.6-2D3748?logo=prisma&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Copiloto_IA-Gemini_Flash--Lite-4F46E5?logo=googlegemini&logoColor=white)
![Vitest](https://img.shields.io/badge/Tests-71_Passing-6E9F18?logo=vitest&logoColor=white)

Sistema web **multi-caja** orientado a automatizar el registro de ingresos/egresos por método de pago y simplificar el **arqueo y cierre de caja en 1 clic**, incorporando un **Copiloto IA (`gemini-3.5-flash-lite` con fallback `gemini-3.1-flash-lite`)** en formato chat lateral deslizable para carga rápida manos libres, lectura de comprobantes y asistencia operativa 24/7 en cualquier turno.

> 🌐 **Demo en Vivo (Vercel + Supabase):** [**sistema-arqueo-caja-dusky.vercel.app**](https://sistema-arqueo-caja-dusky.vercel.app) *(acceso demo en 1 clic desde el login · Cajero `1234` / `4321` · Encargado `5678`)*  
> 📋 **Seguimiento del proyecto:** Podés ver el avance completo en el tablero Kanban: [**Roadmap - Sistema Arqueo de Caja**](https://github.com/LisandroGomez-Dev/sistema-arqueo-caja/projects)

### ⚡ Cómo probar el flujo completo en 1 minuto (sin instalar nada)
1. Entrá a [**sistema-arqueo-caja-dusky.vercel.app**](https://sistema-arqueo-caja-dusky.vercel.app) y hacé clic en **Lucas Gómez (`PIN 1234`)** en el panel izquierdo de **Demo Interactiva** para entrar directo al mostrador (o abrir una caja libre).
2. Registrá un ingreso rápido con `F1` o abrí el **Copiloto IA (`Ctrl+K`)** y probá escribir: *"Vendí 2 cocas de 1500 y un pan de 2000; pagó 3000 por QR y el resto en efectivo"* (o pegá con `Ctrl+V` la captura de un comprobante).
3. Tocá **Cerrar Caja en 1 Clic**, ingresá el efectivo contado y generá el comprobante de arqueo listo para WhatsApp.
4. Cerrá sesión e ingresá en 1 clic como **Martín Ruiz (`PIN 5678` · Encargado)** para auditar turnos activos, anular movimientos con motivo, configurar tolerancia de redondeo y resolver partes de incidencia.

---

## 🎯 Problema que resuelve

En la mayoría de los comercios chicos y medianos, el cierre de caja sigue siendo manual: contar billetes, revisar cupones de posnet y conciliar transferencias en planillas o cuadernos. Esto genera pérdida de tiempo al final de la jornada, errores humanos y falta de trazabilidad ante descuadres o contingencias en mostrador (con mayor impacto en turnos sin soporte administrativo).

### Solución: Arquitectura Hexagonal en 2 Capas

1. **Capa 1 — Núcleo de Caja Determinístico (Hexágono Central):**
   - Lógica contable pura y exacta (**cero `float`**): `decimal.js` en backend, `DECIMAL(12,2)` en PostgreSQL y `BigInt` en centavos en frontend (`RNF-01`).
   - Operación **Multi-Caja** con doble unicidad a nivel base de datos (`uniq_turno_abierto_por_caja` y `uniq_turno_abierto_por_usuario`, `RN-05`).
   - Inmutabilidad contable por **anulación lógica** con motivo obligatorio y reemplazo atómico opcional solo para `ENCARGADO` (`RN-01`, `RN-08`).
   - Motor determinístico de **redondeo/tolerancia comercial en efectivo** (`$0` estricto por defecto, configurable por Encargado) + foto histórica inmutable + seguimiento de **acumulado mensual por cajero** (*anti robo hormiga*, `RN-04`, `RN-07`).
2. **Capa 2 — Copiloto IA (`gemini-3.5-flash-lite`) — Chat Operativo 24/7 (`RN-09`, `RN-10`, `R3`):**
   - **Carga rápida por texto o dictado continuo de voz:** soporta múltiples productos/ítems y pagos mixtos; la IA extrae los ítems y el núcleo determinístico calcula subtotales, sumas y separación por medio de pago (`RN-02`).
   - **Lectura multimodal de tickets y comprobantes:** subida de foto o pegado directo (`Ctrl+V`) de transferencias/tickets con extracción de importe, canal y metadatos (`origen_carga = 'IA_COMPROBANTE'`).
   - **Asistente Operativo de Turno 24/7:** diagnóstico en solo lectura ante fallas de POSNET/QR o descuadres + propuesta de **Parte de Incidencia** editable (`PENDIENTE` → `RESUELTA` por Encargado).
   - **Resiliencia:** *Structured Outputs* + Zod + timeout máximo `8 s` + fallback automático a `gemini-3.1-flash-lite` + degradación elegante `HTTP 503` a carga manual sin interrumpir el mostrador.

![Arquitectura Hexagonal en 2 Capas](./docs/img/arquitectura-hexagonal.drawio.png)

---

## 💬 Copiloto IA en Mostrador (`M1` · Operativo 24/7)

<p align="center">
  <img src="./docs/img/chat-copiloto-m1-figma.png" alt="Chat Copiloto IA Operativo 24/7" width="420" />
</p>

---

## 🛠️ Stack Tecnológico y Patrones de Diseño

| Capa | Tecnología | Detalle |
| :--- | :--- | :--- |
| **Backend** | Node.js + TypeScript + Fastify + Zod | API REST (`/api/v1`), JWT por PIN y `RoleGuard` (`CAJERO` / `ENCARGADO`). |
| **Precisión Monetaria** | `decimal.js` (BE) · `BigInt` centavos (FE) · `DECIMAL(12,2)` (BD) | Prohibido `float`/`number` para importes (`RNF-01`, `RN-06`). |
| **Base de Datos** | Prisma ORM + PostgreSQL (Supabase) | 9 tablas en 3FN, índices únicos parciales y transacciones ACID. |
| **Copiloto IA** | `@google/genai` (`gemini-3.5-flash-lite` → fallback `3.1-flash-lite`) | *Structured Outputs* JSON Schema + validación Zod (`RN-09`, `R3`). |
| **Frontend** | React + Vite + TypeScript + Tailwind CSS + Lucide | Desktop-first (`1280px`) + responsive, atajos `F1`/`F2`/`Ctrl+K`/`Esc`. |
| **Testing** | Vitest (`23` archivos · `71` tests) | Dominio puro, casos de uso, adaptador IA, rate-limit e integración HTTP (`app.inject`). |
| **Seguridad y Deploy** | Vercel Services + Supabase Pooler + Rate-Limit IA | Frontend Vite y Backend Fastify unificados bajo una sola URL (`vercel.json`) y cuota IA de `15 req/min` por IP (`HTTP 429`). |
| **Patrones GoF** | **Facade**, **State**, **Strategy**, **Adapter** | `CajaFacade`, `EstadoTurno`, `EstrategiaRedondeo`, `AdaptadorGeminiIA`. |

---

## 🚀 Cómo ejecutarlo en local

### Requisitos previos
- Node.js `>= 20` y `npm`
- Base de datos PostgreSQL (local o Supabase)
- API Key de [Google AI Studio](https://aistudio.google.com/apikey) para el Copiloto IA (opcional: sin clave, el mostrador manual opera al 100% por regla `R3`)

### 1. Backend (`http://localhost:3000/api/v1`)
```bash
cd backend
cp .env.example .env
# Completá DATABASE_URL, DIRECT_URL, JWT_SECRET y GEMINI_API_KEY en backend/.env

npm install
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

### 2. Frontend (`http://localhost:5173`)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

### 3. Credenciales demo (en vivo y creadas por `prisma db seed`)
En la demo publicada (`VITE_MODO_DEMO=true`) tenés botones de **acceso rápido en 1 clic** en la pantalla de inicio, o podés ingresar manualmente con teclado numérico:
- **Cajero 1 (Lucas Gómez):** PIN `1234` *(Mostrador, apertura/cierre de caja y Copiloto IA)*
- **Cajero 2 (Sofía Pérez):** PIN `4321` *(Operación simultánea multi-caja)*
- **Encargado / Dueño (Martín Ruiz):** PIN `5678` *(Panel Encargado, anulaciones, tolerancia, historial e incidencias)*

### 4. Verificación y Tests Automatizados
```bash
# Backend: verificación de tipos, compilación y 71 tests (dominio, aplicación, IA, rate-limit e integración HTTP)
cd backend
npm run typecheck
npm run build
npm test

# Frontend: verificación de tipos y build de producción
cd ../frontend
npm run typecheck
npm run build
```

---

## 📚 Documentación Funcional y Técnica (`/docs`)

| Documento | Descripción | Estado |
| :--- | :--- | :---: |
| [01 - Alcance, Actores y Reglas de Negocio](./docs/01-alcance-y-reglas.md) | ERS del MVP: propósito, alcance, perfiles, `RN-01` a `RN-10`, `RF`, `RNF`, riesgos y Casos de Uso. | ✅ Completado (`#1`) |
| [02 - Modelo de Datos (DER)](./docs/02-modelo-datos.md) | Diseño entidad-relación 3FN (9 tablas multi-caja) y diccionario de datos. | ✅ Completado (`#11`) |
| [03 - Arquitectura en 2 Capas](./docs/03-arquitectura-dos-capas.md) | Arquitectura Hexagonal, 4 Patrones GoF, Diagrama de Clases, 4 Secuencias UML y contrato Gemini API. | ✅ Completado (`#12`) |
| [04 - Flujo de Pantallas (UX/UI)](./docs/04-flujo-pantallas.md) | Diseño Desktop PC (`1280px`), mapa de navegación, wireframes y estados visuales. | ✅ Completado (`#13`) |

---

## 🗺️ Trazabilidad de Entregas (Milestones `v0.1` → `v0.4`)

| Milestone | Issue | Entregable | Estado |
| :--- | :---: | :--- | :---: |
| `v0.1` | `#1`, `#11`, `#12`, `#13` | ERS, DER 9 tablas 3FN, Arquitectura Hexagonal + GoF y UX/UI en Figma | ✅ Completado |
| `v0.2` | `#2` | Scaffolding `backend/` + `frontend/`, Auth PIN/JWT, Multi-Caja y Apertura de Turno (`RN-05`) | ✅ Completado |
| `v0.2` | `#3` | Registro rápido de Ingresos/Egresos y Libro Diario en vivo (`RN-02`, `RN-06`) | ✅ Completado |
| `v0.2` | `#4` | Anulación lógica con motivo obligatorio, reemplazo atómico opcional y rol `ENCARGADO` (`RN-01`, `RN-08`) | ✅ Completado |
| `v0.3` | `#5` | Motor determinístico de redondeo/tolerancia (`Strategy`) + configuración `RF-09` + tests | ✅ Completado |
| `v0.3` | `#6` | Arqueo y Cierre en 1 Clic (`State`) + transacción atómica + comprobante WhatsApp (`RN-07`) | ✅ Completado |
| `v0.3` | `#7` | Panel Encargado: historial de cierres, filtros y acumulado mensual por cajero (`RN-04`) | ✅ Completado |
| `v0.4` | `#8` | Drawer `M1` Copiloto IA: carga por texto/voz continua, listado multi-ítem y pagos mixtos (`RN-09`) | ✅ Completado |
| `v0.4` | `#9` | Lectura multimodal de tickets y comprobantes por archivo o `Ctrl+V` (`RF-07`) | ✅ Completado |
| `v0.4` | `#10` | Asistente Operativo 24/7 + Partes de Incidencia (`RN-10`) + resolución en Panel Encargado | ✅ Completado |
