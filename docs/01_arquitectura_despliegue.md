# Arquitectura de despliegue

> **Estado final (Sprint 7, 2026-12-11).** Describe lo que está desplegado en producción y versionado en `apps/api/wrangler.jsonc`, `apps/web/wrangler.jsonc` y `.github/workflows/ci.yml`. Complementa `00_parte_tecnica.md`, que manda ante cualquier diferencia. Las mediciones están en `docs/compatibilidad-cloudflare.md` y el resumen de resultados en `docs/informe-final.md`.

## 1. Arquitectura de alto nivel

### 1.1 Vista general

```mermaid
flowchart LR
    U[Navegador del cliente] -->|HTTPS| CF[Red de Cloudflare<br/>DNS + CDN + TLS]
    CF -->|xdtech.store| WEB[Worker xdtech-web<br/>Next.js con OpenNext]
    CF -->|api.xdtech.store| API[Worker xdtech-api<br/>NestJS]
    WEB -->|HTTPS: precarga en el servidor| API
    API -->|SQL por Hyperdrive, adapter-pg| PG[(Neon Postgres us-east-2<br/>fuente de verdad)]
    API -->|reservas atómicas| INV{{Durable Object Inventario<br/>un objeto, SQLite}}
    API -->|límites de peticiones| LIM{{Durable Object Limites<br/>un objeto por clave}}
    API -->|imágenes de producto| R2[(R2: xdtech-imagenes)]
    API -->|HTTPS| AIG[AI Gateway] --> LLM[Anthropic]
    CRON[Cron Triggers<br/>3 horarios] -->|scheduled| API
```

El navegador llama a la API directamente (`credentials: 'include'`). El Worker del frontend también la llama, desde el servidor, para precargar el catálogo en el HTML. Los dos Workers no comparten bindings: el frontend no tiene acceso a Postgres, a los Durable Objects ni a R2.

### 1.2 Piezas

Las cinco piezas de ejecución son los dos Workers, Neon por Hyperdrive, los Durable Objects y los Cron Triggers. R2 y AI Gateway son servicios auxiliares.

| Pieza | Rol | Plataforma | Configuración |
|---|---|---|---|
| Cloudflare (DNS, CDN, TLS) | Entrada única para `xdtech.store` y `api.xdtech.store` | Cloudflare | Zona `xdtech.store` |
| Frontend | Next.js: catálogo, armador, carrito, asistente, compra, panel | Worker `xdtech-web` con `@opennextjs/cloudflare` | `apps/web/wrangler.jsonc` |
| API | NestJS (adaptador Express) como Worker | Worker `xdtech-api` con Smart Placement | `apps/api/wrangler.jsonc` |
| Base de datos | Postgres, fuente de verdad de stock, órdenes, sesiones y uso del asistente | Neon (`us-east-2`) por Hyperdrive `xdtech-neon`, caché desactivado; Prisma con `@prisma/adapter-pg` | Binding `HYPERDRIVE` |
| Almacén de disponibilidad | Disponible = físico − reservas activas, con reservas atómicas y vencimiento | Durable Object `Inventario` con SQLite | Binding `INVENTARIO` |
| Límites de peticiones | Contadores de registro e inicio de sesión | Durable Object `Limites` con SQLite | Binding `LIMITES` |
| Tareas programadas | Expiración, reconciliación, limpieza de sesiones | Cron Triggers | `triggers.crons` |
| Imágenes de producto | Imagen opcional por producto, subida por el ADMIN y servida por la API | R2 | Binding `IMAGENES` |
| Proveedor de IA | Recomendaciones, detrás de la interfaz `ProveedorIA` | Anthropic a través de AI Gateway | Secretos `IA_GATEWAY_URL` y `CF_AIG_TOKEN` |
| CI/CD | Verificación, e2e, migraciones y despliegue | GitHub Actions + Wrangler | `.github/workflows/ci.yml` |

No hay cola de mensajes, balanceador propio, servidor siempre encendido ni monitor externo.

### 1.3 Principios que condicionan el diseño

1. **Postgres es la verdad; el almacén de disponibilidad es la vía rápida.** Si el almacén se pierde, se reconstruye desde Postgres.
2. **Los Workers no guardan estado entre peticiones.** Nada en memoria: ni contadores, ni sesiones, ni cachés de stock.
3. **La IA solo recomienda.** No participa en reservas ni en pagos, y toda recomendación pasa por el motor de reglas.
4. **Cada decisión de plataforma se probó antes de depender de ella** (Sprint 0, nueve pruebas, todas OK).

### 1.4 Dominios y red

| Host | Destino | Mecanismo |
|---|---|---|
| `xdtech.store` | Worker del frontend | Custom Domain |
| `www.xdtech.store` | Worker del frontend | Custom Domain; redirige con 308 a `xdtech.store` |
| `api.xdtech.store` | Worker de la API | Custom Domain |
| `xdtech-web.<cuenta>.workers.dev` | Worker del frontend | `workers_dev: true` (sin uso; la cookie de sesión no aplica a ese host) |
| `xdtech-api.<cuenta>.workers.dev` | Worker de la API | `workers_dev: true`: el mismo Worker, con sus propios límites por IP. Se mantiene para repetir k6 contra producción sin el 429 del borde |

- Ambos hosts comparten el sitio `xdtech.store`, por lo que la cookie de sesión usa `Domain=.xdtech.store` y `SameSite=Lax`.
- CORS con credenciales solo para el origen del frontend.
- La IP del cliente se lee de `CF-Connecting-IP`; `req.ip` no es fiable en Workers.

### 1.5 Flujos principales

**Compra con reserva (camino crítico)**

```mermaid
sequenceDiagram
    participant C as Cliente
    participant A as API (Worker)
    participant S as DO Inventario
    participant P as Postgres (Neon)
    C->>A: POST /reservas
    A->>S: expirar vencidas + reservar todo o nada
    S-->>A: OK o falta producto X
    A->>P: registrar reserva ACTIVA
    A-->>C: reserva con tiempo restante
    C->>A: POST /pagos (Idempotency-Key)
    A->>P: transacción: UPDATE stock ... WHERE cantidad >= n AND version = v
    A->>P: crear orden y comprobante (clave de idempotencia única)
    A->>S: cerrar reserva sin devolver stock
    A-->>C: orden confirmada
```

**Reserva concurrente sobre el último stock**

```mermaid
sequenceDiagram
    participant C1 as Cliente 1
    participant C2 as Cliente 2
    participant A as API (instancias distintas)
    participant S as DO Inventario (un solo hilo)
    C1->>A: POST /reservas (1 unidad)
    C2->>A: POST /reservas (1 unidad)
    A->>S: reservar (C1)
    A->>S: reservar (C2)
    Note over S: atiende una llamada a la vez
    S-->>A: C1: OK, disponible 1 → 0
    S-->>A: C2: falta el producto (disponible 0)
    A-->>C1: 201 reserva
    A-->>C2: 409 sin stock
```

Medido: 300 reservas concurrentes sobre 5 unidades dan exactamente 5 (Sprint 0, Sprint 3 y Sprint 6 en producción).

**Asistente de IA:** el cliente indica presupuesto y uso, la API preselecciona candidatos con stock desde Postgres, llama al modelo por AI Gateway (respuesta JSON), valida con el motor de reglas, reintenta una vez con los motivos de rechazo y, si falla o hay timeout, usa el armador determinístico. Registra todo en `uso_asistente`.

**Tareas programadas:** tres Cron Triggers invocan el handler `scheduled` del mismo Worker:

| Horario | Trabajo |
|---|---|
| `* * * * *` | `expirar`: libera las reservas vencidas |
| `*/5 * * * *` | `reconciliar`: recalcula el disponible desde Postgres |
| `0 4 * * *` | `limpiarSesiones`: borra sesiones vencidas y revocadas |

## 2. Arquitectura de bajo nivel

### 2.1 Worker de la API

- `wrangler.jsonc`: `name: xdtech-api`, `main: src/worker.ts`, `compatibility_date: 2026-11-01` (sin flag `nodejs_compat`), Custom Domain `api.xdtech.store`, `workers_dev: true`, Smart Placement, Workers Logs (`observability.enabled`), los tres crons, los dos Durable Objects, R2 e Hyperdrive. Variables no secretas: cookie, origen del frontend, duración de la sesión, límites e IA.
- `src/worker.ts`: crea una sola vez por instancia la aplicación NestJS y Prisma (en el ámbito global, para que su CPU cuente como arranque y no como petición), la expone con `createServer` de `node:http` y `httpServerHandler` de `cloudflare:node`, y exporta por defecto la clase `Api` (`WorkerEntrypoint` con `fetch` y `scheduled`) junto a las clases `Inventario` y `Limites`.
- El handler `scheduled` elige el trabajo según el cron que lo disparó (`src/programadas/despacho.ts`; una prueba verifica que coincide con `wrangler.jsonc`).
- No hay `listen` real, `upgrade`, WebSockets ni `net.Server`.
- **Límites del plan gratuito:** ver la tabla del `README.md`, confirmada el 2026-12-11.

### 2.2 Capas dentro de la API

```
Controladores (HTTP, DTOs, guardas de sesión y rol)
        │
Módulos de dominio: catalogo, compatibilidad (motor de reglas), configuraciones,
                   carrito, reservas, pagos, historial, notificaciones,
                   asistente, admin (reglas y reportes; el catálogo y el stock
                   del panel están en catalogo)
        │
Puertos: DisponibleService (almacén), ProveedorIA, Prisma (Postgres)
```

- El **motor de reglas** (6 reglas: SOCKET, RAM, POTENCIA, DIMENSIONES, FACTOR_FORMA, ALMACENAMIENTO) es código puro sin dependencias de infraestructura. Sus parámetros y su estado activo se leen de la base y el ADMIN los edita desde el panel.
- `DisponibleService` es la única puerta al almacén de disponibilidad. Si hiciera falta otro almacén, solo cambiaría su implementación.

### 2.3 Base de datos (Neon)

- El Worker se conecta por **Hyperdrive** (binding `HYPERDRIVE`), creado con la cadena **directa** de Neon y el **caché de consultas desactivado**. La cadena vive en Hyperdrive, no en el Worker. En local, `localConnectionString` apunta al Postgres de Docker.
- Prisma: un `PrismaClient` por instancia y **una sola conexión `pg` por petición**, compartida por todas sus consultas y cerrada con `waitUntil` al responder.
- Las migraciones de Prisma se aplican en el job `desplegar` de la CI con la cadena directa (secreto `NEON_DIRECT_URL`), nunca al arrancar el Worker.
- Neon está en `us-east-2`. Se decidió mantenerlo ahí en el Sprint 7. El costo medido en latencia está en la deuda técnica del informe final.
- Neon suspende el cómputo tras 5 minutos sin uso. La primera petición tarda ~0,9 s; `scripts/preparar-demo.mjs` lo despierta antes de la demo.
- Tablas clave para la concurrencia: `stock` (con `version`), `reservas`, `reserva_items`, `ordenes` (con `clave_idempotencia` única), `sesiones`, `uso_asistente`.

### 2.4 Almacén de disponibilidad

Se eligió en el Sprint 0 el **Durable Object `Inventario`** (opción B) frente a Upstash Redis con Lua (opción A, no implementada). Un solo objeto (`idFromName` fijo) atiende todas las reservas en un único hilo, así que `reservar` verifica todos los productos y descuenta todos o ninguno sin carreras.

| Aspecto | Implementación |
|---|---|
| Almacenamiento | Tablas SQLite `disponible`, `reservas`, `reserva_items` |
| Expiración | Método `expirar`, llamado al reservar y por el cron de cada minuto |
| Reconstrucción | Método `reconstruir` desde Postgres; producto ausente = "no inicializado", nunca cero |
| Reconciliación | Cron de cada 5 minutos |
| Costo por reserva | 1 subrequest y ~4 filas escritas |

La elección siguió la regla de la sección 5.3 de `00_parte_tecnica.md` y está registrada en `docs/compatibilidad-cloudflare.md`.

### 2.5 Sesiones y límites de peticiones

- Sesión: token opaco aleatorio en la cookie `xd_sesion` (`HttpOnly; Secure; SameSite=Lax; Domain=.xdtech.store`), 7 días. En Postgres se guarda solo su SHA-256 (tabla `sesiones`). El cierre de sesión la revoca y registra `revocada_en`, y el cron diario borra las vencidas y las revocadas hace más de un día. Sin JWT.
- Roles: una guarda global de NestJS lee `@RequiereSesion()` y `@Roles()`. Todo `/admin` exige ADMIN, y una prueba recorre todas las rutas `/admin` registradas para que ninguna quede abierta.
- Límites: registro por IP (5/hora), inicio de sesión por correo (5 fallos/15 min, se reinicia al acertar) y por IP (50/15 min), asistente por usuario (10/24 h contado desde `uso_asistente`). Los contadores de registro e inicio de sesión viven en el Durable Object `Limites`, un objeto por clave (`registro:ip:…`, `login:correo:…`, `login:ip:…`), con ventana fija. La IP se lee de `CF-Connecting-IP`, agrupando IPv6 por prefijo /64. Los valores se configuran con las variables `LIMITE_*`. Al superar un límite, la API responde 429 con `Retry-After`.

### 2.6 Frontend

- Next.js desplegado con OpenNext y Wrangler como Worker `xdtech-web`, sin bindings aparte de sus recursos estáticos (`ASSETS`). El build de OpenNext se hace en Linux (CI): en Windows falla por los enlaces simbólicos de pnpm. En local se usa `next build` y `next start`.
- Llama a la API con `credentials: 'include'`; no guarda tokens en el navegador.
- Por capas: `app/` compone, `features/` lee datos con TanStack Query (precarga en el servidor e hidratación), `components/` presenta y `lib/` ayuda.
- Las imágenes de producto se piden a `api.xdtech.store/productos/:id/imagen/:archivo` (`<img>` sin optimizador). Cada imagen nueva tiene otra URL, así que la caché del navegador es inmutable.
- `NEXT_PUBLIC_API_URL` fija la URL de la API al compilar.

### 2.7 CI/CD

```mermaid
flowchart LR
    P[Push o PR] --> V[verificar<br/>gitleaks, formato, lint, tipos,<br/>unitarias y workerd, migraciones,<br/>integración, builds]
    P --> E[e2e<br/>Playwright con Postgres de servicio]
    V --> D
    E --> D[desplegar · solo push a main]
    D --> M[Migraciones en Neon] --> S[Semilla de categorías y reglas]
    S --> DA[Desplegar la API] --> DW[Desplegar el frontend] --> H[Humo: /health/live]
```

- `verificar` y `e2e` corren en paralelo en cada push y PR. `desplegar` necesita los dos y solo corre con push a `main`.
- Secretos de la CI: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y `NEON_DIRECT_URL`.
- Secretos del Worker de la API (`wrangler secret put`): `IA_GATEWAY_URL` y `CF_AIG_TOKEN`. El Worker del frontend no tiene secretos. Nada de secretos en el repositorio: `.dev.vars` y `.env` están fuera de git y gitleaks lo verifica en cada push.

### 2.8 Entornos

| Entorno | API | Postgres | Durable Objects | Uso |
|---|---|---|---|---|
| Local | `wrangler dev` en `:8787` | Docker (`localConnectionString`) | Locales de `wrangler dev` | Desarrollo, e2e, k6 y respaldo de la demo |
| CI | workerd (Vitest), Worker empaquetado y `wrangler dev` (e2e) | Servicio Postgres | Dentro de workerd | Verificación |
| Producción | `api.xdtech.store` | Neon por Hyperdrive | `Inventario` y `Limites` | Uso real y demo |

El plan de respaldo de la demo (local completo, ensayado el 2026-12-11 en ~36 s) está en el `README.md`.

### 2.9 Salud y observabilidad

- `GET /health/live`: sin dependencias, responde 200.
- `GET /health/ready`: verifica Postgres y el almacén (503 con la dependencia que falla).
- Workers Logs activado en los dos Workers (3 días de retención) y `wrangler tail` para seguir en vivo; las analíticas de Workers, Durable Objects e Hyperdrive se consultan por GraphQL. Sin monitor externo.

### 2.10 Seguridad en el despliegue

- HTTPS de extremo a extremo gestionado por Cloudflare.
- CORS restringido al origen del frontend; cookie `Secure` y `HttpOnly`.
- Guardas de rol en todos los endpoints administrativos; validación de DTOs.
- Las credenciales de IA solo existen como secretos del Worker.
- Las rutas `/pruebas` existen solo con `PRUEBAS_HABILITADAS`, que en producción está apagado (lo verifica una prueba `@humo`).
- Revisión de seguridad y escaneo de secretos del Sprint 6 en `docs/compatibilidad-cloudflare.md`.

## 3. Riesgos de despliegue y respuesta

| Riesgo | Medido | Respuesta |
|---|---|---|
| CPU por encima de 10 ms por petición | API p99 58–203 ms al día; ninguna petición cortada por CPU | Inicialización global de NestJS y Prisma. Si aparece `Exceeded CPU`, plan de pago de Workers |
| Cuotas diarias agotadas (Workers, Hyperdrive, Durable Objects) | Pico de 12,5 % (peticiones de Workers, día de k6) | Pruebas de carga en local; una corrida por escenario contra producción |
| 429 del borde con muchas peticiones desde una IP | Ocurre en `api.xdtech.store` | k6 contra `workers.dev` (por eso sigue activo) |
| Neon suspendido al empezar la demo | ~0,9 s la primera petición | `scripts/preparar-demo.mjs` lo despierta y verifica todo |
| Latencia por la distancia a Neon (`us-east-2`) | Ver deuda técnica del informe final | Migrar a `sa-east-1` como mejora |
| Pérdida de datos del almacén | Escenario k6 de recuperación OK (Sprint 6) | Reconstrucción perezosa y reconciliación cada 5 minutos |
| Producción caída durante la demo | — | Plan de respaldo local del `README.md` |

## 4. Orden de verificación

Después de cada despliegue a producción:

1. **CI en verde:** `verificar`, `e2e` y `desplegar`, que termina con la prueba de humo de `/health/live`.
2. **`node scripts/preparar-demo.mjs`:** `/health/ready` (despierta Neon), `/health/live`, catálogo con productos, portada en 200 y `www` en 308. Sale con código 1 y nombra la dependencia que falla.
3. **Pruebas `@humo` de solo lectura:** `E2E_URL=https://xdtech.store E2E_API_URL=https://api.xdtech.store pnpm test:e2e --grep @humo` (sin `E2E_API_URL`, la prueba del endpoint de pruebas apunta a `localhost:8787` y falla).
4. **Solo antes de una entrega o una demo:** la prueba de humo de escritura (`playwright.produccion.config.ts`), que registra, compra y limpia sus propios datos. Ver `docs/compatibilidad-cloudflare.md`.

Historial de verificación por sprint: Sprint 0 (nueve pruebas de compatibilidad), Sprint 3 (k6 local de concurrencia), Sprint 6 (k6 y seguridad en producción) y Sprint 7 (inventario de producción, crons y humo de escritura en Chromium y Firefox).
