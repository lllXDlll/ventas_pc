# xdtech.store

Tienda en línea de computadoras y componentes. El cliente navega el catálogo, arma una PC con validación de compatibilidad, consulta a un asistente de IA, reserva el stock, paga con una pasarela simulada y recibe su comprobante. El administrador gestiona el catálogo, el stock, las reglas de compatibilidad y los reportes.

- **Tienda:** https://xdtech.store (`www.xdtech.store` redirige con 308)
- **API:** https://api.xdtech.store (estado: `/health/live` y `/health/ready`)

## Documentación

| Documento                                                          | Contenido                                                                               |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Informe final](docs/informe-final.md)                             | Arquitectura, resultados de las pruebas, alcance diferido, desviaciones y deuda técnica |
| [Manual de uso](docs/manual.md)                                    | Recorridos del cliente y del administrador                                              |
| [Guion de la demo](docs/demo.md)                                   | Pasos previos, recorridos cronometrados y qué hacer si falla producción                 |
| [Parte técnica](docs/00_parte_tecnica.md)                          | Requerimientos, decisiones y riesgos                                                    |
| [Arquitectura y despliegue](docs/01_arquitectura_despliegue.md)    | Piezas, entornos, CI y orden de verificación                                            |
| [Compatibilidad con Cloudflare](docs/compatibilidad-cloudflare.md) | Mediciones y pruebas sobre la plataforma                                                |

## Arquitectura

```mermaid
flowchart LR
  N[Navegador] -->|xdtech.store| W[Worker xdtech-web<br/>Next.js con OpenNext]
  N -->|api.xdtech.store| A[Worker xdtech-api<br/>NestJS]
  A -->|Hyperdrive| P[(Neon Postgres<br/>us-east-2)]
  A --> I[Durable Object Inventario<br/>reservas de stock]
  A --> L[Durable Object Limites<br/>límites de peticiones]
  A --> R[(R2<br/>imágenes)]
  A -->|AI Gateway| IA[Modelo de IA]
  C[Cron Triggers<br/>cada minuto, cada 5 min, 04:00 UTC] --> A
```

- **Sin servidores propios:** no hay cola de mensajes, balanceador, servidor siempre encendido ni monitor externo.
- **Durable Object `Inventario`:** serializa las reservas de cada producto. Así nunca se vende más stock del que hay.
- **Cron Triggers:** expiran las reservas vencidas (cada minuto), reconcilian el almacén con Postgres (cada 5 minutos) y limpian sesiones caducadas (diario).
- **CI de GitHub Actions:** cada push a `main` verifica, corre las e2e y despliega (migraciones en Neon, API y luego frontend).

Detalle en [docs/01_arquitectura_despliegue.md](docs/01_arquitectura_despliegue.md).

## Estructura

| Carpeta            | Contenido                                                          |
| ------------------ | ------------------------------------------------------------------ |
| `apps/api`         | API NestJS para Workers, esquema y migraciones de Prisma, semillas |
| `apps/web`         | Frontend Next.js (App Router) desplegado con OpenNext              |
| `tests/e2e`        | Pruebas de navegador con Playwright (local y CI)                   |
| `tests/produccion` | Prueba de humo de escritura contra producción (manual)             |
| `tests/k6`         | Pruebas de carga y concurrencia                                    |
| `scripts`          | `preparar-demo.mjs` y utilidades del repositorio                   |
| `openspec`         | Planificación por sprints (especificaciones y cambios archivados)  |

## Puesta en marcha local

**Requisitos:** Node 24 (ver `.nvmrc`), pnpm 12 (`corepack enable`) y Docker.

**`DIRECT_URL` debe estar vacía** en la terminal y en `.env`. Si apunta a Neon, las migraciones y las semillas escriben en producción.

```bash
pnpm install
cp .env.example .env
cp apps/api/.dev.vars.example apps/api/.dev.vars

docker compose up -d --wait                 # Postgres 17 en localhost:5432
pnpm --filter api migrate:deploy
pnpm --filter api semilla:categorias        # categorías y las 6 reglas de compatibilidad
pnpm --filter api semilla:catalogo          # 19 productos de ejemplo
ADMIN_CORREO=admin@xdtech.test ADMIN_CONTRASENA='<12 o más caracteres>' pnpm --filter api semilla:admin

pnpm --filter api dev                       # API en http://localhost:8787
pnpm --filter web dev                       # frontend en http://localhost:3000 (otra terminal)
```

Si ya tienes otra copia del repositorio con su Postgres levantado, `docker compose up` falla porque el puerto 5432 está ocupado. Usa ese mismo Postgres (las migraciones y las semillas son idempotentes) o detenlo antes. En PowerShell, usa `Copy-Item` en lugar de `cp` y define las variables con `$env:ADMIN_CORREO = '…'` antes del comando. Sin secretos de IA, el asistente usa un proveedor simulado.

## Pruebas

| Comando                           | Qué ejecuta                                                          | Necesita                                                 |
| --------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- |
| `pnpm test`                       | Unitarias de la API y del frontend, y e2e de la API en workerd       | Nada más                                                 |
| `pnpm --filter api test:int`      | Integración contra Postgres y el Worker empaquetado                  | Postgres local con migraciones                           |
| `pnpm test:e2e`                   | Navegador con Playwright: levanta la API y el frontend por su cuenta | Postgres local y `pnpm exec playwright install chromium` |
| `pnpm lint` y `pnpm format:check` | ESLint y Prettier                                                    | Nada más                                                 |

Las pruebas de carga (`tests/k6`) y la de humo de producción (`tests/produccion`) se ejecutan a mano. Sus instrucciones y resultados están en [docs/compatibilidad-cloudflare.md](docs/compatibilidad-cloudflare.md).

## Límites de la plataforma

Planes gratuitos, confirmados el **2026-12-11** en la documentación oficial. Al superar un límite diario, las operaciones de ese tipo fallan hasta las 00:00 UTC. Revisa esta tabla el día anterior a la demo.

| Servicio        | Límite (plan gratuito)                          | Valor                                                                                   | Consumo observado                                                                                                                                                                                        | Fuente                                                                                                           |
| --------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Workers         | Peticiones                                      | 100.000 al día                                                                          | Máx. 12.480 (12,5 %) el 2026-11-12, día de k6; base ~2.000–3.000, casi todo de los crons                                                                                                                 | [Workers: límites](https://developers.cloudflare.com/workers/platform/limits/)                                   |
| Workers         | CPU por petición                                | 10 ms                                                                                   | API: p50 5–57 ms, p99 58–203 ms; frontend: p50 1–257 ms, p99 260–908 ms. Errores: 30 el 2026-11-12 y 10 el 2026-12-05, 0 el resto                                                                        | ídem                                                                                                             |
| Workers         | Subrequests por petición                        | 50                                                                                      | 1 por reserva (Sprint 0)                                                                                                                                                                                 | ídem                                                                                                             |
| Workers         | Memoria                                         | 128 MB                                                                                  | —                                                                                                                                                                                                        | ídem                                                                                                             |
| Workers         | Tamaño del Worker (sin comprimir)               | 64 MiB; desde el 2026-09-04 ya no hay límite comprimido                                 | API 9.390 KiB (Sprint 5)                                                                                                                                                                                 | [Changelog 2026-09-04](https://developers.cloudflare.com/changelog/post/2026-09-04-increased-worker-size-limit/) |
| Workers         | Cron Triggers por cuenta                        | 5                                                                                       | 3                                                                                                                                                                                                        | [Workers: límites](https://developers.cloudflare.com/workers/platform/limits/)                                   |
| Workers Logs    | Eventos escritos y retención                    | 200.000 al día; 3 días (desde el 2026-12-01 rige la tarifa de Cloudflare Observability) | —                                                                                                                                                                                                        | [Workers: precios](https://developers.cloudflare.com/workers/platform/pricing/)                                  |
| Hyperdrive      | Consultas a la base                             | 100.000 al día (lecturas, escrituras y cambios de esquema)                              | Máx. 5.837 (5,8 %) el 2026-11-12; base ~2.000                                                                                                                                                            | [Hyperdrive: precios](https://developers.cloudflare.com/hyperdrive/platform/pricing/)                            |
| Hyperdrive      | Conexiones al origen por configuración          | ~20                                                                                     | —                                                                                                                                                                                                        | [Hyperdrive: límites](https://developers.cloudflare.com/hyperdrive/platform/limits/)                             |
| Hyperdrive      | Duración de una consulta; tiempo para conectar  | 60 s; 15 s                                                                              | —                                                                                                                                                                                                        | ídem                                                                                                             |
| Durable Objects | Peticiones (HTTP, RPC y alarmas)                | 100.000 al día                                                                          | Máx. 2.274 (2,3 %) el 2026-11-12; base ~1.800                                                                                                                                                            | [Durable Objects: precios](https://developers.cloudflare.com/durable-objects/platform/pricing/)                  |
| Durable Objects | Duración                                        | 13.000 GB-s al día                                                                      | —                                                                                                                                                                                                        | ídem                                                                                                             |
| Durable Objects | Filas leídas de SQLite                          | 5 millones al día                                                                       | Máx. 16.445 (0,3 %) el 2026-12-03                                                                                                                                                                        | ídem                                                                                                             |
| Durable Objects | Filas escritas de SQLite (los borrados cuentan) | 100.000 al día                                                                          | Máx. 358 (0,4 %) el 2026-11-12                                                                                                                                                                           | ídem                                                                                                             |
| Durable Objects | Datos almacenados                               | 5 GB en total; 1 GB por objeto                                                          | —                                                                                                                                                                                                        | ídem y [Durable Objects: límites](https://developers.cloudflare.com/durable-objects/platform/limits/)            |
| Neon            | Cómputo                                         | 100 CU-hours al mes por proyecto (autoescalado hasta 2 CU)                              | **63,26 CU-hours (63 %) del 2026-11-30 al 2026-12-11**, ~5,5 al día. A ese ritmo se agota hacia el 2026-12-17. Causa: el cron de cada minuto consulta Postgres y Neon nunca se suspende (ver nota abajo) | [Neon: precios](https://neon.com/pricing) (actualizada el 2026-12-08)                                            |
| Neon            | Almacenamiento                                  | 1 GB por proyecto (20 GB por cuenta)                                                    | 34,25 MB (3,4 %) más 1,34 MB de historial, al 2026-12-11                                                                                                                                                 | ídem                                                                                                             |
| Neon            | Transferencia saliente                          | 5 GB al mes por proyecto                                                                | 7,96 MB (0,2 %) del 2026-11-30 al 2026-12-11                                                                                                                                                             | ídem                                                                                                             |
| Neon            | Suspensión por inactividad                      | Tras 5 min, siempre activa                                                              | Primera `/health/ready` tras la suspensión: 0,88 s (Sprint 0). **En la práctica no se suspende:** el cron `expirar` escribe en Postgres cada minuto                                                      | ídem                                                                                                             |

Al superar las CU-hours o la transferencia, Neon suspende el cómputo del proyecto hasta el siguiente periodo de facturación. Al superar el almacenamiento, bloquea las escrituras.

**El recurso más cerca de su límite es el cómputo de Neon.** El cron `expirar` (cada minuto) ejecuta un `UPDATE` en Postgres aunque no haya reservas vencidas, así que Neon nunca pasa 5 minutos sin consultas y no se suspende. Con el mínimo de 0,25 CU encendido todo el día gasta ~6 CU-hours diarias, unas 180 al mes frente a las 100 del plan. Le siguen, muy lejos, las peticiones de Workers (12,5 % el día de k6). La CPU por petición pasa los 10 ms nominales a menudo, pero ninguna petición fue cortada.

## Plan de respaldo para la demo

Si Neon o Cloudflare fallan el día de la demo, la tienda completa corre en la propia máquina: Postgres en Docker, la API con `wrangler dev` (con los Durable Objects y los crons simulados) y el frontend con `next start`. No usa Neon ni ningún secreto.

**Antes de empezar:** la variable `DIRECT_URL` debe estar **vacía** en la terminal. Si existe, las migraciones y las semillas escriben en Neon (producción) en vez del Postgres local.

### PowerShell

```powershell
Remove-Item Env:DIRECT_URL -ErrorAction SilentlyContinue

docker compose up -d --wait
pnpm --filter api migrate:deploy
pnpm --filter api semilla:categorias
pnpm --filter api semilla:catalogo
$env:ADMIN_CORREO = 'admin-demo@xdtech.test'
$env:ADMIN_CONTRASENA = '<una clave local de 12 o más caracteres>'
pnpm --filter api semilla:admin

# Terminal 1: API en http://localhost:8787
pnpm --filter api exec wrangler dev --port 8787

# Terminal 2: frontend en http://localhost:3000
$env:NEXT_PUBLIC_API_URL = 'http://localhost:8787'
pnpm --filter web build
pnpm --filter web exec next start -p 3000
```

### bash

```bash
unset DIRECT_URL

docker compose up -d --wait
pnpm --filter api migrate:deploy
pnpm --filter api semilla:categorias
pnpm --filter api semilla:catalogo
ADMIN_CORREO=admin-demo@xdtech.test ADMIN_CONTRASENA='<una clave local de 12 o más caracteres>' \
  pnpm --filter api semilla:admin

# Terminal 1: API en http://localhost:8787
pnpm --filter api exec wrangler dev --port 8787

# Terminal 2: frontend en http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:8787 pnpm --filter web build
pnpm --filter web exec next start -p 3000
```

Comprueba que todo responde con `scripts/preparar-demo.mjs` apuntado a local: `API_URL=http://localhost:8787 WEB_URL=http://localhost:3000 node scripts/preparar-demo.mjs` en bash, o `$env:API_URL='http://localhost:8787'; $env:WEB_URL='http://localhost:3000'; node scripts/preparar-demo.mjs` en PowerShell.

### Ensayo del 2026-12-11

Con las dependencias ya instaladas y la imagen de Postgres descargada:

| Paso                                                      | Duración   |
| --------------------------------------------------------- | ---------- |
| `docker compose up -d --wait`                             | 0,9 s      |
| `migrate:deploy` (5 migraciones, ya aplicadas)            | 5,8 s      |
| Las tres semillas (6 reglas, 19 productos, administrador) | 1,5 s      |
| `wrangler dev` hasta que `/health/ready` responde 200     | 12,6 s     |
| `next build`                                              | 13,8 s     |
| `next start` hasta que la portada responde 200            | 1,7 s      |
| **Total**                                                 | **≈ 36 s** |

En una máquina nueva hay que sumar `pnpm install`, la descarga de la imagen de Postgres y `pnpm exec playwright install` si se van a correr las pruebas.

Verificación: las pruebas e2e del catálogo, el armador, la compra y el panel (`pnpm exec playwright test tests/e2e/catalogo.spec.ts tests/e2e/armador.spec.ts tests/e2e/compra.spec.ts tests/e2e/panel.spec.ts`) pasaron 32 de 32 en 1,6 min contra esta instalación, con la API que levanta Playwright.

**Diferencias con producción que conviene saber:**

- **El asistente** responde con el texto de respaldo, porque en local no hay secretos de IA.
- **Los límites son los reales.** En local ninguna petición trae `CF-Connecting-IP`, así que todas comparten la misma clave y solo caben 5 registros por hora en total. Para registrar más cuentas en la demo, arranca la API con `--var "LIMITE_REGISTRO_MAX:50"`. Las pruebas e2e necesitan además los límites de login altos: déjalas levantar su propia API (la de `playwright.config.ts`) en vez de reutilizar esta.
- **Los pagos** usan la misma pasarela simulada que producción (tarjeta 4242…).
