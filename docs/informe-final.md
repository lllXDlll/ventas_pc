# Informe final: xdtech.store

Cierre del proyecto al **2026-12-11** (Sprint 7). Resume qué se construyó, cómo está desplegado, cómo se probó y qué queda pendiente. Cada resultado enlaza su evidencia en el repositorio; las tablas completas viven en esos documentos y no se copian aquí.

- **Tienda:** https://xdtech.store
- **API:** https://api.xdtech.store
- **Repositorio:** `README.md` (puesta en marcha, límites y plan de respaldo), `docs/manual.md` (uso) y `docs/demo.md` (guion de la demo).

## 1. Arquitectura final

### 1.1 Piezas

El sistema corre en cinco piezas de ejecución, todas en planes gratuitos:

1. **Worker del frontend** (`xdtech-web`): Next.js con OpenNext en `xdtech.store`.
2. **Worker de la API** (`xdtech-api`): NestJS en `api.xdtech.store`.
3. **Neon Postgres por Hyperdrive:** fuente de verdad, en `us-east-2`, con el caché de Hyperdrive desactivado.
4. **Durable Objects:** `Inventario` (reservas atómicas de stock) y `Limites` (límites de peticiones).
5. **Cron Triggers:** expiración de reservas (cada minuto), reconciliación (cada 5 minutos) y limpieza de sesiones (diaria).

**Servicios auxiliares:** R2 (imágenes de producto) y AI Gateway (llamadas a Anthropic para el asistente).

> **Supuesto:** el documento del Sprint 7 enumera cinco piezas y no menciona R2 ni AI Gateway, que se agregaron en los Sprints 1.5 y 5. Se tratan como servicios auxiliares de la API, no como piezas nuevas.

No hay cola de mensajes, balanceador propio, servidor siempre encendido ni monitor externo.

### 1.2 Alto nivel

```mermaid
flowchart LR
    U[Navegador del cliente] -->|HTTPS| CF[Red de Cloudflare<br/>DNS + CDN + TLS]
    CF -->|xdtech.store| WEB[Worker xdtech-web<br/>Next.js con OpenNext]
    CF -->|api.xdtech.store| API[Worker xdtech-api<br/>NestJS]
    WEB -->|HTTPS: precarga en el servidor| API
    API -->|SQL por Hyperdrive| PG[(Neon Postgres us-east-2)]
    API --> INV{{DO Inventario}}
    API --> LIM{{DO Limites}}
    API --> R2[(R2: xdtech-imagenes)]
    API -->|HTTPS| AIG[AI Gateway] --> LLM[Anthropic]
    CRON[Cron Triggers] -->|scheduled| API
```

Cada pieza y enlace corresponde a un binding, ruta o secreto de `apps/api/wrangler.jsonc` y `apps/web/wrangler.jsonc`. El cotejo está en la tarea 4.2 del Sprint 7, y el detalle de bajo nivel en [docs/01_arquitectura_despliegue.md](01_arquitectura_despliegue.md).

### 1.3 Despliegue

```mermaid
flowchart LR
    DEV[Push a main] --> GH[GitHub Actions]
    GH --> V[verificar]
    GH --> E[e2e]
    V --> D[desplegar]
    E --> D
    D -->|prisma migrate deploy| PG[(Neon)]
    D -->|wrangler deploy| API[xdtech-api]
    D -->|wrangler deploy| WEB[xdtech-web]
    D -->|curl /health/live| API
```

La API se despliega antes que el frontend. Los jobs y sus pasos están en [docs/01_arquitectura_despliegue.md, sección 2.7](01_arquitectura_despliegue.md#27-cicd).

### 1.4 Compra con reserva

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

### 1.5 Reserva concurrente sobre el último stock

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
    S-->>A: C2: falta el producto
    A-->>C1: 201 reserva
    A-->>C2: 409 sin stock
```

## 2. Informe de pruebas

Una línea por resultado, con su fecha y su evidencia.

| Prueba | Fecha | Resultado | Evidencia |
|---|---|---|---|
| Unitarias y e2e de la API en workerd | 2026-12-11 | 201 de 201 (22 archivos) | [CI 48706739792](https://github.com/lllXDlll/ventas_pc/actions/runs/48706739792), job `verificar` |
| Unitarias del frontend | 2026-12-11 | 7 de 7 (2 archivos) | ídem |
| Integración (Postgres y Worker empaquetado) | 2026-12-11 | 175 de 175 (16 archivos) | ídem |
| e2e de navegador (Playwright, Chromium) | 2026-12-11 | 77 de 77 | ídem, job `e2e` |
| Compatibilidad con Cloudflare: 9 pruebas del Sprint 0 | 2026-11-11 | 9 de 9 OK | [compatibilidad-cloudflare.md, Resultados](compatibilidad-cloudflare.md#resultados) |
| k6 concurrencia en producción: 300 reservas sobre 5 unidades | 2026-12-11 | **Exactamente 5**, 295 sin stock, 0 inesperadas | [JSON](../tests/k6/resultados/concurrencia-produccion-2026-12-11-00-24-02.json) y [sección](compatibilidad-cloudflare.md#pruebas-de-carga-completas-sprint-6-hu-37b-tareas-62-y-63-2026-11-12-y-2026-12-11) |
| k6 idempotencia en producción: 5 clientes × 5 pagos con la misma clave | 2026-12-11 | 5 órdenes, 0 duplicadas | [JSON](../tests/k6/resultados/idempotencia-produccion-2026-12-11-00-24-25.json) y ídem |
| k6 concurrencia en local | 2026-11-12 | 5 reservas, 295 sin stock | [JSON](../tests/k6/resultados/concurrencia-local-2026-11-12-21-40-35.json) y ídem |
| k6 idempotencia en local | 2026-11-12 | 5 órdenes, 0 duplicadas | [JSON](../tests/k6/resultados/idempotencia-local-2026-11-12-21-40-30.json) y ídem |
| k6 expiración: TTL de 1 min y segunda oleada | 2026-11-12 | 5 y luego 5: el stock vuelve al expirar | [JSON](../tests/k6/resultados/expiracion-local-2026-11-12-21-40-20.json) y ídem |
| k6 pérdida del almacén: vaciado del Durable Object | 2026-11-12 | Reconstrucción 3, reconciliación 3, oleada 3 (lo correcto) | [JSON](../tests/k6/resultados/perdida-local-2026-11-12-21-38-51.json) y ídem |
| Revisión de seguridad: 13 puntos | 2026-11-12 y 2026-12-11 | 13 de 13 OK | [compatibilidad-cloudflare.md, Revisión de seguridad](compatibilidad-cloudflare.md#revisión-de-seguridad-sprint-6-tareas-71-a-73-2026-11-12-y-2026-12-11) |
| Escaneo de secretos (gitleaks, todo el historial) | 2026-12-11 | Sin hallazgos; corre en cada push | ídem y job `verificar` |
| Asistente de IA en producción, con IA y con el gateway caído | 2026-11-12 | Recomendación válida en ambos casos; con fallo, respaldo y nunca error | [compatibilidad-cloudflare.md, asistente](compatibilidad-cloudflare.md#verificación-del-asistente-en-producción-sprint-5-tarea-54-2026-11-12) |
| Inventario de producción (secretos, Hyperdrive, dominios, CI) | 2026-12-11 | Coincide con lo versionado | [compatibilidad-cloudflare.md, Inventario](compatibilidad-cloudflare.md#inventario-de-producción-tarea-11-2026-12-11) |
| Cron Triggers en producción | 2026-12-11 | Los tres horarios ejecutan, todos `ok` | [compatibilidad-cloudflare.md, Cron Triggers](compatibilidad-cloudflare.md#cron-triggers-en-producción-tarea-12-2026-12-11) |
| Humo de escritura en producción (Chromium y Firefox) | 2026-12-11 | Registro, sesión, compra, asistente con IA y cierre: OK en ambos; datos borrados | [JSON](../tests/produccion/resultados/humo-1796964847869.json) y [sección](compatibilidad-cloudflare.md#prueba-de-humo-de-escritura-en-producción-tarea-24-2026-12-11-0454-utc) |
| Lighthouse móvil en `/catalogo` | 2026-11-11 | Accesibilidad 100; rendimiento 71–79 (objetivo 80, no cumplido; ver deuda técnica) | [compatibilidad-cloudflare.md, Lighthouse](compatibilidad-cloudflare.md#lighthouse-móvil-en-catalogo-tarea-104-2026-11-11) |
| Plan de respaldo local, desde cero | 2026-12-11 | ~36 s hasta tener la tienda en local; 32 de 32 e2e contra él | [README, Plan de respaldo](../README.md#plan-de-respaldo-para-la-demo) |

## 3. Alcance diferido

### RF-03: recuperación de acceso por correo (diferido con justificación)

- **Estado:** **diferido con justificación**, no cumplido. No existen `/auth/recuperar` ni `/auth/restablecer`.
- **Justificación:** exige un proveedor de correo externo, verificar el dominio emisor (SPF y DKIM) y mantener un canal más, con planes gratuitos y un solo desarrollador. No participa en el objetivo central (consistencia del stock bajo concurrencia) ni en el flujo de compra.
- **Mitigación actual:** el registro y el inicio de sesión funcionan con normalidad. Quien olvide su contraseña debe registrar una cuenta nueva.
- **Mejora sugerida:** enlace de un solo uso por correo con un proveedor HTTP (por ejemplo Resend), dominio verificado, tabla `tokens_recuperacion` con vencimiento y límite por correo. Sin correo: restablecimiento por un administrador con contraseña temporal.

Fuente: [00_parte_tecnica.md, sección 10](00_parte_tecnica.md#10-alcance-diferido-desviaciones-y-justificación).

**Fuera de alcance desde la propuesta:** pasarela de pago real (el pago es simulado con tarjetas de prueba).

## 4. Desviaciones respecto a la propuesta original

Se mantiene Node.js, NestJS, PostgreSQL, claves de idempotencia, bloqueo optimista y el servicio de IA generativa.

| Propuesta | Implementado | Justificación |
|---|---|---|
| Instancias Docker detrás de NGINX | Cloudflare Workers | Ya es serverless y escala sin estado: da el escalado horizontal que pedía la propuesta sin balanceador propio, dentro del plan gratuito y con un solo desarrollador |
| Cola BullMQ para expirar reservas | Cron Triggers + expiración perezosa en cada reserva | No hace falta un proceso ni un Redis siempre encendidos; la expiración perezosa garantiza que una reserva vencida nunca bloquea stock, aunque el cron se retrase |
| Redis con scripts Lua para el stock disponible | Durable Object `Inventario` con SQLite | Procesa sus llamadas una por una, así que da la misma atomicidad que un script Lua sin una pieza externa. Medido: 300 reservas concurrentes sobre 5 unidades dan exactamente 5 |
| Hardware sugerido | Planes gratuitos de Cloudflare y Neon | Presupuesto: el único costo es el dominio |

Fuente: [00_parte_tecnica.md, sección 10](00_parte_tecnica.md#10-alcance-diferido-desviaciones-y-justificación). Las mediciones de la decisión del almacén están en [compatibilidad-cloudflare.md](compatibilidad-cloudflare.md#confirmación-de-la-opción-b-tarea-77-2026-11-11).

## 5. Deuda técnica

| Deuda | Medición o causa | Mejora sugerida |
|---|---|---|
| **Región de Neon (`us-east-2`) lejos de los Workers (São Paulo)** | Cada consulta suma ~150 ms. `/productos` tarda 0,80 s desde Lima y Lighthouse móvil queda en 71–79, bajo el objetivo de 80. Smart Placement no movió el Worker. Se decidió mantenerla para no migrar datos antes de la entrega | Migrar el proyecto a AWS `sa-east-1` y actualizar Hyperdrive y `NEON_DIRECT_URL` |
| **Neon nunca se suspende** | El cron `expirar` escribe en Postgres cada minuto aunque no haya reservas vencidas. Neon necesita 5 minutos sin consultas para suspenderse, así que queda encendido todo el día: 63,26 de 100 CU-hours del 2026-11-30 al 2026-12-11 (~5,5 al día). A ese ritmo se agotan hacia el 2026-12-17 y Neon suspende la base hasta el siguiente periodo | Que el cron solo toque Postgres cuando el Durable Object informe reservas vencidas, y reconciliar cada 30 minutos en lugar de cada 5 |
| CPU por encima de 10 ms bajo ráfagas | En k6 de producción, `POST /reservas` 21–68 ms y `POST /pagos/confirmar` 100 ms de mediana; el Durable Object 0–1 ms. Ninguna petición fue cortada | Plan de pago de Workers si aparece `Exceeded CPU` |
| PBKDF2 con 50.000 iteraciones | OWASP recomienda 600.000; Workers admite como máximo 100.000 y cada inicio de sesión pasaría los 10 ms | Subir a 100.000 con el plan de pago; el formato del hash ya guarda las iteraciones |
| `productos.marca` admite nulos | Para no romper la migración sobre datos existentes; la API la exige al crear | Pasar a `NOT NULL` |
| Las imágenes las sirve el Worker de la API | Cada imagen cuenta como petición del plan gratuito (con caché inmutable del navegador) | `caches.default` o un dominio público para el bucket de R2 |
| Huecos en el correlativo de comprobantes | `nextval` no se deshace si la transacción falla; las pruebas de idempotencia consumen números | Aceptado: nunca hay números repetidos |
| Costo del asistente estimado | `uso_asistente` no guarda qué modelo respondió | Guardar el modelo en cada consulta |
| Sin reembolso en una pasarela real | Si el pago se aprueba y la confirmación falla, hoy no se cobra nada | Anular o reembolsar al integrar una pasarela real |

## 6. Seguridad: `workers.dev` de la API

`xdtech-api.<cuenta>.workers.dev` sigue activo (`workers_dev: true`). Es la única forma de repetir k6 contra producción, porque el borde de Cloudflare responde 429 a muchas peticiones desde una sola IP en `api.xdtech.store`. Pasa por el mismo Worker, con sus mismos límites por `CF-Connecting-IP`, guardas de rol y validación. La cookie de sesión no se envía a ese host (su dominio es `xdtech.store`), así que no sirve para sesiones del navegador. Apagarlo rompería la reproducibilidad de este informe de pruebas.

## 7. Riesgos para la demo

- **Neon:** el cómputo alcanza hasta cerca del 2026-12-17 (sección 5). `scripts/preparar-demo.mjs` despierta la base y verifica cada dependencia antes de empezar.
- **Producción caída:** el plan de respaldo local del README levanta la tienda completa en ~36 s.
- **Límites de los planes gratuitos:** la tabla del README tiene fecha de confirmación y el consumo observado.
