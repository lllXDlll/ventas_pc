# Compatibilidad con Cloudflare: resultados del Sprint 0

> Registro de las pruebas de humo de HU-36b (parte técnica, sección 2.0). Ningún sprint posterior se apoya en una prueba sin resultado **OK** o sin plan B documentado. Este archivo también es insumo del informe final.
>
> Estados: **OK**, **No OK**, **Parcial** (hay mediciones pero falta completar la prueba) y **Pendiente**.

## Entorno de las pruebas

| Elemento | Versión / valor |
|---|---|
| Node.js | 24.18.0 |
| pnpm | 12.18.0 |
| Wrangler | 4.159.0 |
| workerd (local) | 1.20261109.1 |
| `compatibility_date` | 2026-11-01 |
| NestJS | 12.4.2 (adaptador Express 5.3.0) |
| Next.js / OpenNext | 16.4.6 / @opennextjs/cloudflare 1.20.16 |
| Sistema del desarrollador | Windows 11 Pro |

## Resultados

| # | Prueba | Resultado | Medidas | Decisión |
|---|---|---|---|---|
| 1 | NestJS en Workers | **OK, con dos ajustes** (decididos por el desarrollador el 2026-11-11) | Bundle desplegado: 7.330 KiB sin comprimir y 1.949 KiB con gzip (sin Prisma: 3.254 / 655 KiB). **CPU por petición en producción (`wrangler tail`, 40–60 peticiones por medición), `/health/live` · `/health/ready`:** (1) NestJS en la primera petición y un `PrismaClient` por petición: en caliente 1–2 · 14–24 ms; primera petición de cada isolate 32–128 · hasta 130 ms. (2) Con NestJS en el ámbito global: en caliente 1–4 · 15–79 ms; isolate frío 10–18 ms en `live`. (3) Con un `PrismaClient` por isolate y una conexión por petición: en caliente `ready` 3–8 ms; primera consulta del isolate 54–129 ms. (4) **Con Prisma precalentado en el ámbito global (estado actual): `live` 0–4 ms; `ready` 3–9 ms en caliente y 20–39 ms en la primera consulta de cada isolate.** Ninguna petición falló. Latencia del cliente desde Perú: `/health/live` ~0,45 s | **Seguir con NestJS** (Hono queda descartado). Ajustes: (a) NestJS y Prisma se inicializan en el ámbito global de `src/worker.ts`, donde la CPU cuenta como arranque del isolate y no como CPU de la petición; (b) un `PrismaClient` por isolate con una conexión `pg` por petición (design.md D4). Lo que queda en frío, por encima de los 10 ms, es la primera conexión real (SCRAM-SHA-256 de `pg`, ~4 ms en el perfil local) y la primera compilación de cada consulta. Ocurre una vez por isolate. Se vigila en el Sprint 3 con el escenario de carga |
| 2 | Next.js en Cloudflare | **OK** | Desplegado desde la CI (Linux) en `xdtech.store`, también en `*.workers.dev`. La página se renderiza en servidor en cada petición (marca de tiempo distinta) y su `fetch` en servidor a `api.xdtech.store` responde "API disponible". **En el navegador (Chrome 157, 2026-11-11), «Probar API con credenciales» devuelve 200.** La API responde con `Access-Control-Allow-Origin: https://xdtech.store` y `Allow-Credentials: true`. Worker del frontend: 648 KiB de recursos estáticos. `GET /` local: ~300 ms en la primera petición y ~38 ms en las siguientes | **Frontend en Cloudflare** (sin pasar a Vercel). Se despliega desde Linux (CI): **en Windows el build falla, dentro y fuera de OneDrive** (`EPERM` al crear enlaces simbólicos; con el Modo de desarrollador, "Acceso denegado" al leerlos en `.open-next/server-functions/default/node_modules/.pnpm`). **`cacheComponents`/`partialPrefetching` desactivados:** sin caché incremental, el Partial Prerender colgaba el render en Workers |
| 3 | Prisma con Neon por Hyperdrive | **OK** | Hyperdrive `xdtech-neon` con el caché desactivado (verificado con `wrangler hyperdrive get`). **Producción (2026-11-11):** con Neon suspendida (más de 6 min sin uso), la primera `/health/ready` tarda 877 ms de pared (incluye ~120 ms del Durable Object); con Neon despierta, 170–380 ms. **Escritura y lectura inmediata** (`POST /__prueba/escritura-lectura`: crea una fila con una conexión y la lee desde otra conexión nueva): leída de inmediato en 3 de 3 corridas y en otras 20 seguidas; escritura 152–991 ms y lectura 166–588 ms de pared; CPU p50 10,9 ms con tres conexiones (tres autenticaciones SCRAM). **Subrequests:** las conexiones por Hyperdrive no aparecen en la métrica `subrequests` del Worker (20 escritura-lectura, 60 conexiones: 0 subrequests). **Límites de Hyperdrive, plan gratuito** (documentación, consultada el 2026-11-11): **100.000 consultas por día**, leídas o escritas y con caché o sin ella (se reinicia a las 00:00 UTC; al superarlo, las consultas fallan); ~20 conexiones al origen por configuración; consultas de hasta 60 s; 15 s para conectar; 10 configuraciones por cuenta | **Neon por Hyperdrive con Prisma y `adapter-pg`, como estaba decidido.** No hace falta probar `@prisma/adapter-neon`. La cuota que hay que vigilar son las 100.000 consultas diarias de Hyperdrive: el cron de cada minuto (Sprint 3) debe hacer pocas consultas (1.440 ejecuciones por día). En las pruebas de Vitest dentro de workerd, `pg` no carga `pg-cloudflare` (falta la condición `workerd` en `require`), así que las pruebas con base de datos corren con `createTestHarness` de Wrangler |
| 4 | Almacén de disponibilidad (opción B, Durable Object) | **OK** | **Atomicidad:** 300 reservas concurrentes sobre 5 unidades dan exactamente 5 éxitos y disponible 0. Probado dentro de workerd (Vitest), por HTTP en local (3 de 3 corridas) y **en producción (2026-11-11 04:30 UTC): 5 exitosas, 295 `INSUFICIENTE`, disponible final 0.** Una reserva de varios productos es todo o nada, y `NO_INICIALIZADO` nunca se trata como 0. **Latencia en producción:** espera en el objeto p50 132 ms, p95 383 ms; latencia del cliente desde Perú con 300 conexiones simultáneas p50 0,93 s, p95 1,08 s y máx. 1,31 s (las 300 en 1,34 s). En local, la espera en el objeto fue p50 40–68 ms y p95 99–112 ms. **Filas escritas:** 4 por reserva de un producto y 2 + 2·N para N productos (tablas `WITHOUT ROWID`). Con 100.000 filas por día, eso da ~25.000 reservas de un producto por día. **Subrequests:** 1 por reserva (ver la prueba 9) | Ver "Confirmación de la opción B" más abajo. **Hallazgo:** en `api.xdtech.store`, las 300 peticiones simultáneas desde una sola IP reciben **429 del borde de Cloudflare** ("Access denied … used Cloudflare to restrict access"), antes de llegar al Worker. La corrida de producción se hizo por `xdtech-api.jorsh123gg.workers.dev`, que es el mismo Worker y el mismo Durable Object pero no pasa por las reglas de la zona. Con usuarios reales, cada uno desde su IP, esto no ocurre. Afecta al escenario k6 del Sprint 3 si se lanza desde una sola máquina |
| 5 | Hash de contraseñas (PBKDF2, Web Crypto) | **OK** | `GET /__prueba/pbkdf2` en producción (2026-11-11). CPU total de la petición según `wrangler tail` (6 muestras por valor; la primera de cada isolate sale más alta): 1.000 iteraciones 2–16 ms (mediana 3, base de la petición); 10.000 → 3–12 (3); 25.000 → 4–23 (5,5); **50.000 → 8–16 (9,5)**; 75.000 → 11–21 (12); 100.000 → 15–28 (16). **Por encima de 100.000, Workers lo rechaza:** `NotSupportedError: Pbkdf2 failed: iteration counts above 100000 are not supported`. Costo del hash: ~0,13 ms de CPU por cada 1.000 iteraciones (~6,5 ms con 50.000) | **PBKDF2-SHA256 con 50.000 iteraciones** (P7): es el mayor valor probado que deja el hash por debajo de ~8 ms (~6,5 ms) y la petición en ~10 ms. Formato `pbkdf2$50000$<sal>$<hash>`, que permite subir las iteraciones más adelante. **A tener en cuenta:** está por debajo de lo que recomienda OWASP para PBKDF2-SHA256 (600.000), un valor que Workers no permite. El tope del runtime es 100.000 (~13 ms de hash). Subir a 100.000 es decisión del desarrollador, a costa de pasar los 10 ms de CPU en cada inicio de sesión. No hace falta argon2id en WASM |
| 6 | Cookie entre subdominios | **OK** | La API (`POST /__prueba/cookie`) emite `xd_prueba=…; Max-Age=600; Domain=.xdtech.store; Path=/; HttpOnly; Secure; SameSite=Lax`. Desde `https://xdtech.store/pruebas/cookie`, con `credentials: 'include'`, el valor que recibe `api.xdtech.store` coincide con el emitido en **Chrome 157**, **Brave** (Chromium) y **Firefox 160**, todos en Windows (2026-11-11) | Sesión con cookie `httpOnly; Secure; SameSite=Lax; Domain=.xdtech.store` emitida por la API, como estaba previsto. No hace falta una alternativa de sesión |
| 7 | IP real (`CF-Connecting-IP`) | **OK** | Desde `api.xdtech.store` y desde `*.workers.dev` (2026-11-11), `CF-Connecting-IP` devuelve la IP pública del cliente (IPv6). `X-Forwarded-For` llega vacío. **La IP del socket que expone `httpServerHandler` coincide con `CF-Connecting-IP`**, al contrario de lo que se suponía | Usar `CF-Connecting-IP` de forma explícita en el límite de peticiones del Sprint 1, porque es la cabecera documentada y Cloudflare la reescribe en el borde. Como llegan direcciones IPv6, agrupar los intentos por prefijo /64 |
| 8 | Cron Trigger | **OK** | En local, `wrangler dev --test-scheduled` y `/__scheduled?cron=...` ejecutan `expirar`, `reconciliar` y `limpiarSesiones`, y un cron desconocido solo registra una advertencia. En producción (`wrangler tail`, 2026-11-11 02:20 UTC): `* * * * *` ejecuta `expirar` y `*/5 * * * *` ejecuta `reconciliar`, ambos con resultado Ok | Se mantienen los tres crons de D3 |
| 9 | Subrequests por reserva | **OK** | Métrica `subrequests` de las analíticas del Worker (GraphQL `workersInvocationsAdaptive`), en minutos con un solo tipo de tráfico (2026-11-11): **20 reservas de ejemplo (llamada al Durable Object + escritura en Postgres por Hyperdrive) = 22 subrequests**, es decir, 1 por reserva más 2 de la inicialización del objeto la primera vez. 20 `/health/ready` = 20 (1 por llamada al Durable Object). 20 escritura-lectura con 3 conexiones cada una = 0. Prueba de 300: 286 subrequests en 285 invocaciones. CPU p50 de la reserva de ejemplo: 8,4 ms | **1 subrequest por reserva, muy por debajo de 50.** La llamada al Durable Object cuenta como subrequest. Las conexiones por Hyperdrive no aparecen en la métrica, aunque sí cuentan para el límite de 6 conexiones simultáneas por petición (documentación de Workers) |

## Decisiones

### Tomadas por el desarrollador (2026-11-10)

| Tema | Decisión | Motivo |
|---|---|---|
| Node.js | 24 en local y en la CI | Es la versión instalada en el equipo de desarrollo |
| Acceso a Neon | Cloudflare Hyperdrive con Prisma y `@prisma/adapter-pg`; caché de consultas **desactivado** | Mantener la conexión dentro de Cloudflare. Sin caché, las lecturas de stock y de sesiones siempre son actuales |
| Almacén de disponibilidad | Opción B: Durable Object `Inventario` con SQLite. Upstash queda como respaldo | Cloudflare no ofrece un Redis propio, y KV no sirve (es eventualmente consistente). La prueba 4 debe confirmar la opción con la regla de la sección 5.3 |
| Gestor de paquetes, pruebas | pnpm workspaces y Vitest | Ver design.md (P1, P2) |
| Repositorio | GitHub, rama `main`, público | Ver design.md (P6) |

### Hallazgos técnicos

- **Primer despliegue (2026-11-11):** el job `desplegar` de la CI aplica las migraciones en Neon y publica la API en `api.xdtech.store` y el frontend en `xdtech.store` (Custom Domains con certificado válido; `www.xdtech.store` responde 308 hacia el apex). `/health/ready` en producción: Postgres por Hyperdrive y almacén `ok`. Los subdominios `*.workers.dev` quedan activos para diagnóstico.
- **Perfilado de CPU de `/health/ready` (2026-11-11).** En producción, la API de perfilado (`POST /accounts/…/workers/workers/xdtech-api/versions/latest/profile`) respondió 200 en tres capturas de 15–25 s con tráfico sostenido, pero perfila un isolate elegido entre las ejecuciones recientes, que no fue el que atendía ese tráfico: solo registró recolector de basura e inactividad (12–28 muestras). Por eso se perfiló el mismo bundle en `workerd` local (`wrangler dev` con el inspector de V8, 200 peticiones en caliente, muestreo cada 100 µs, contra el Postgres de Docker). Los milisegundos locales no son los de producción; sirven las proporciones. Puntos calientes por petición:
  - **PBKDF2 de la autenticación SCRAM-SHA-256 de `pg`** (`deriveKey`, `pg/lib/crypto/utils-webcrypto`): ~4,1 ms, el 10 % de la CPU. Se paga en cada conexión nueva, y hoy se abre una por petición. Falta confirmar si Hyperdrive también pide SCRAM a la conexión del Worker.
  - **Construcción de un `PrismaClient` por petición:** al crearse, deserializa el `parameterizationSchema` desde base64url con el polyfill de `Buffer` de Prisma (`[...atob(s)].map(...)`), lo que suma ~3,2 ms (≈8 %). Además crea un `QueryCompiler` nuevo y una caché de planes de consulta vacía, así que cada consulta se vuelve a compilar en WASM (~2,5 ms en funciones WASM).
  - El resto se reparte entre el puente `node:http` ↔ `fetch` de `httpServerHandler` (`#toReqRes`, ~3,4 ms) y Express/NestJS.
- **Cambio aplicado (2026-11-11):** un solo `PrismaClient` por isolate, con un adaptador que delega cada consulta en una conexión `pg` de la petición en curso (`AsyncLocalStorage`). Así no se comparte E/S entre peticiones, el esquema se deserializa una sola vez y se conserva la caché de planes. Perfil local de `/health/ready` después del cambio: **42,1 → 30,4 ms de CPU por petición (−28 %)**; desaparecen la deserialización del esquema y la recompilación en WASM, y queda el PBKDF2 de SCRAM. En producción, ver la prueba 1.
- **Escáneres:** minutos después de publicar llegan peticiones automáticas a `/.env` y `/.git/HEAD`; responden 404 sin contenido.

- **NestJS y esbuild:** esbuild, que Wrangler usa para empaquetar, no genera `emitDecoratorMetadata`. Por eso `tsc` compila a `dist/` y Wrangler empaqueta esa salida mediante `build.command`. En las pruebas, SWC cumple ese papel.
- **Dependencias opcionales de NestJS:** `@nestjs/microservices` y `@nestjs/websockets` se redirigen a un módulo vacío con `alias` en `wrangler.jsonc`.
- **Pruebas en workerd:** `@cloudflare/vitest-pool-workers` está obsoleto. Se usa `@cloudflare/vitest-plugin`.
- **OpenNext sin R2:** se configura sin la caché incremental en R2, porque R2 está fuera del stack y el frontend renderiza por petición.

### Confirmación de la opción B (tarea 7.7, 2026-11-11)

Regla de la sección 5.3 de la parte técnica, aplicada a la opción B (la A, Upstash, solo se prueba si la B falla):

| Criterio | Resultado | ¿Pasa? |
|---|---|---|
| Atomicidad | 300 reservas concurrentes sobre 5 unidades: exactamente 5 reservas y disponible 0, en local y en producción. Reserva de varios productos todo o nada | Sí |
| Funcionamiento en Workers | Durable Object `Inventario` con SQLite, declarado en `wrangler.jsonc` con `new_sqlite_classes`, desplegado y en uso desde `/health/ready` | Sí |
| Consumo | 4 filas escritas por reserva de un producto. Con el límite de 100.000 filas por día del plan gratuito, caben ~25.000 reservas diarias. Las pruebas y la demo usan unos cientos o miles (una corrida de 300 escribe 20 filas, porque solo las 5 exitosas escriben). Queda muy por debajo de la mitad de la cuota. 1 subrequest por reserva | Sí |
| Latencia | Producción, con 300 reservas simultáneas: espera en el objeto p50 132 ms y p95 383 ms; latencia del cliente desde Perú p50 0,93 s y p95 1,08 s. Una reserva aislada tarda lo que una llamada al objeto (~115 ms de pared en `/health/ready`) | Sí: aceptable para un flujo de compra |

**Decisión: se confirma la opción B.** No se prototipa Upstash. Motivo: pasa los cuatro criterios con margen, no suma una pieza externa ni otra cuenta, y el desarrollador ya la había elegido. Las referencias a Upstash de la parte técnica, la arquitectura y los Sprints 0, 1, 3, 6 y 7 se actualizaron en la tarea 8.2.

## Mediciones del Sprint 1 (tarea 6.2, 2026-11-11)

CPU por petición en producción (`wrangler tail`), medida con tres cuentas de prueba (`medicion-cpu-…@xdtech.test`). Hubo dos pasadas: la primera justo después de un despliegue, con instancias frías, y la segunda en caliente.

| Ruta | En caliente: mediana (rango) | Con instancias frías | Trabajo por petición |
|---|---|---|---|
| `GET /health/live` | 2 ms (1–3) | 11–18 ms | ninguno (referencia) |
| `GET /auth/me` | 7 ms (5–14) | hasta 67 ms | 1 consulta (sesión + usuario) |
| `GET /productos` | 15 ms (8–35) | hasta 155 ms | 2 consultas (listado + total) |
| `POST /auth/login` fallido | 25 ms (16–32) | hasta 169 ms | PBKDF2 (hash ficticio si no hay cuenta) + 2 llamadas a `Limites` + 1 consulta |
| `POST /auth/login` correcto | 32 ms (19–83) | hasta 111 ms | PBKDF2 + 3 llamadas a `Limites` + 3 consultas |
| `POST /auth/registro` | — | 29–136 ms | PBKDF2 + 1 llamada a `Limites` + 1 escritura |
| `POST /auth/logout` | — | 26 ms | 2 consultas |

- **Conexiones:** cada petición abre como mucho una conexión a Postgres (verificado con `pg_stat_database` en las pruebas de integración). Las 3 consultas de un inicio de sesión comparten la misma.
- **PBKDF2 pesa poco en el total:** con 50.000 iteraciones son ~6,5 ms (prueba 5) de los ~32 ms de un inicio de sesión. El resto es la conexión con su autenticación SCRAM (~4 ms), las consultas de Prisma y las llamadas a `Limites`. Bajar las iteraciones no deja el inicio de sesión por debajo de 10 ms; subirlas a 100.000 sumaría ~6,5 ms.
- **Decisión del desarrollador (2026-11-11): se mantienen 50.000 iteraciones.** Cambiarlas no resuelve el costo del inicio de sesión, que está en otras partes. Se revisa con la carga del Sprint 3.
- **Las rutas con consultas superan los 10 ms de CPU del plan gratuito.** En el Sprint 0 y en estas mediciones, ninguna petición fue cortada por CPU: el plan gratuito no corta al primer exceso. Si en la carga del Sprint 3 aparecen errores `Exceeded CPU`, las opciones son el plan de pago de Workers ($5 al mes, 30 s de CPU por petición) o reducir el trabajo por petición.
- **Limpieza:** las cuentas de prueba se borran con `DELETE FROM usuarios WHERE correo LIKE 'medicion-cpu-%@xdtech.test';`. Sus sesiones se borran en cascada.
- **Regla de límite de la zona:** la regla de rate limiting de `xdtech.store` bloqueaba la navegación normal con el error 1015: las pruebas `@humo` de Playwright la activaron en segundos. El desarrollador la eliminó el 2026-11-11. Los límites de registro e inicio de sesión los aplica la API con el Durable Object `Limites`.

## Prueba de R2 (Sprint 1.5, tarea 0.2, 2026-11-11)

**Resultado: OK. Se usa R2 para las imágenes de producto.**

La prueba usó un Worker temporal (`xdtech-prueba-r2`, en `workers.dev`, protegido por un token aleatorio) con el binding `IMAGENES` sobre el bucket de producción `xdtech-imagenes`, en la misma cuenta que la API. Al terminar se borraron el Worker y los objetos. Se usó un Worker aparte para no desplegar código sin revisar en `api.xdtech.store`.

| Operación (objeto de 2 MB con cabecera PNG) | Resultado | CPU (`wrangler tail`), mediana (rango) | Tiempo de pared |
|---|---|---|---|
| Escritura (`put` del cuerpo completo leído con `arrayBuffer()`) | 6 de 6 OK | 5 ms (2–7) | 565–1.782 ms (la primera, en frío) |
| Lectura (`get` con stream del cuerpo) | idéntica byte a byte, con `Content-Type` y `ETag` | 0 ms | — |
| Borrado (`delete` y `head` posterior) | 6 de 6 borrados; la lectura posterior da 404 | 1 ms (0–2) | — |

- **Coste de la subida:** la subida de 2 MB suma ~5 ms de CPU a lo que ya cuesta NestJS. Se espera una subida completa de ~15 ms, en el orden de `GET /productos`. Es una operación esporádica del administrador.
- **Lectura:** en stream no consume CPU apreciable, así que servir la imagen desde la API (design D9) es viable.
- **Plan B (no aplicado):** sin R2, no habría imágenes. Los productos mostrarían el icono de su categoría y las imágenes no se guardarían en Postgres.

## Mediciones del Sprint 1.5 (tarea 2.5, 2026-11-11)

CPU por petición en producción (`wrangler tail`), justo después del despliegue del Sprint 1.5. Se hicieron 8 rondas de 5 peticiones: listado sin filtros, por categoría con socket y orden, por texto con dos marcas, facetas globales y facetas por categoría.

| Ruta | Mediana (rango) | Trabajo por petición |
|---|---|---|
| `GET /productos` (con y sin filtros) | 14 ms (9–50) | 2 consultas (listado + total); los filtros nuevos van en la misma consulta |
| `GET /facetas` | 12 ms (6–36; 174 en la primera, en frío) | 3 consultas en una conexión (marcas, sockets con `$queryRaw`, rango de precio) |

- Los filtros por marca, socket, texto y orden no suben la CPU del listado. En el Sprint 1 la mediana era de 15 ms.
- Las facetas cuestan lo mismo que el listado. El frontend las guarda 5 minutos en caché (`staleTime`), así que no se piden en cada navegación.

## Lighthouse móvil en `/catalogo` (tarea 10.4, 2026-11-11)

**Resultado: accesibilidad 100 (objetivo ≥ 90, OK); rendimiento 71–79 en 6 corridas (objetivo ≥ 80, NO OK).**

| Corrida | Rendimiento | Accesibilidad | TTFB del documento | LCP | Cambio desplegado |
|---|---|---|---|---|---|
| 1–3 | 75, 79, 77 | 100 | 840–900 ms | 4,2–4,4 s | despliegue inicial del Sprint 1.5 |
| 4–6 | 71, 74, 76 | 100 | 1.170–2.640 ms | 4,4–5,9 s | Smart Placement + `relationJoins` |

**Causa.**
- El CLS es 0 y el TBT es de 220–280 ms. El LCP es el nombre de un producto, que ya llega en el HTML.
- Lo que pesa es la latencia hasta Neon. La base está en AWS `us-east-2` (Ohio) y los Workers corren en São Paulo (`Cf-Placement: local-GRU`), así que cada consulta suma unos 150 ms de ida y vuelta.
- Mediana de 5 a 9 peticiones desde Lima:

| Ruta | Consultas a Neon | TTFB |
|---|---|---|
| `/health/live` | 0 | 0,47 s |
| `/categorias` | 1 | 0,62 s |
| `/productos` | varias | 1,12 s |

**Correcciones aplicadas.**
- **Smart Placement en el Worker de la API.** Tras 25 minutos de tráfico ligero, Cloudflare mantuvo el Worker en GRU. Sin efecto.
- **`relationJoins` de Prisma.** La categoría y el stock se cargan con un JOIN en la misma consulta:
  - `/productos` pasa de 1,12 s a 0,80 s;
  - `/productos/:id` pasa de 0,98 s a 0,64 s.

  El TTFB del documento sigue variando de 1,2 a 2,6 s por el render de OpenNext más las llamadas a la API.

**Pendiente (decisión del desarrollador).**
- **Mover Neon a una región cercana a los visitantes** (AWS `sa-east-1`, São Paulo). Es la corrección de fondo: bajaría cada viaje de ~150 ms a unos pocos milisegundos. Exige crear el proyecto en esa región, migrar los datos y actualizar Hyperdrive y el secreto `NEON_DIRECT_URL`.
- **Una caché corta en el borde** para el catálogo público **no se aplica**: contradice el requisito "los cambios se ven en la siguiente consulta" (spec `catalogo`).

## Mediciones del Sprint 2 (tarea 3.3, 2026-11-11)

CPU por petición en producción (`wrangler tail`), justo después del despliegue del Sprint 2. Se usaron 10 peticiones por ruta, con una configuración de 5 productos (procesador, placa, RAM, fuente y gabinete) de una cuenta de prueba (`medicion-cpu-s2-…@xdtech.test`).

| Ruta | Mediana (rango) | Trabajo por petición |
|---|---|---|
| `POST /compatibilidad/validar` | 12 ms (6–134; los valores altos son las primeras peticiones, en frío) | 2 consultas (productos y reglas) y el motor puro |
| `GET /configuraciones/:id` | 21 ms (7–74) | sesión, configuración con sus ítems, productos y reglas (4 consultas), y el motor |

- **Validar cuesta lo mismo que listar el catálogo** (14 ms de mediana en el Sprint 1.5). El armador valida con 300 ms de antirrebote y caché por combinación de productos, así que no se valida en cada clic.
- **Limpieza:** `DELETE FROM usuarios WHERE correo LIKE 'medicion-cpu-%@xdtech.test';` borra la cuenta, y sus configuraciones se borran en cascada.

## Prueba de carga del Sprint 3 (HU-37a, tarea 5.2, 2026-11-12)

**Resultado: OK, sin sobreventa.** Hubo una sola corrida de k6 contra producción, lanzada contra `xdtech-api.<cuenta>.workers.dev`. En `api.xdtech.store` el borde responde 429 a 300 peticiones desde una IP.

**Escenario:**
- `tests/k6/preparar.mjs` creó en Neon un producto de 5 unidades y 300 clientes, cada uno con sesión y 1 unidad en el carrito. Las sesiones se insertaron directamente en la base por el límite de registro por IP.
- `tests/k6/reserva_concurrente.js` lanzó 300 VUs con 1 iteración cada uno sobre `POST /reservas`.

| Resultado | Valor |
|---|---|
| Reservas exitosas (201) | **5** |
| Sin stock (409) | 295 |
| Respuestas inesperadas | 0 |
| Latencia (p50 / p90 / p95 / máx.) | 2,53 s / 2,77 s / 2,81 s / 3,03 s |
| CPU de `POST /reservas` 201 (`wrangler tail`, mediana) | 35 ms (23–143) |
| CPU de `POST /reservas` 409 (mediana) | 97 ms (7–272; muchas instancias en frío a la vez) |

**Verificación en Postgres** (`tests/k6/verificar.mjs`):
- reservas activas: 5;
- Σ reservado: 5 ≤ 5;
- stock físico: 5 ≥ 0;
- ninguna orden por encima del stock.

Después, el script borró todos los datos de la corrida.

**Observaciones:**
- **CPU:** se pasa de los 10 ms del plan gratuito durante la ráfaga, sobre todo por el arranque de instancias nuevas. Ninguna petición fue cortada (0 respuestas inesperadas). Es lo previsto en el riesgo de CPU de la parte técnica; si apareciera `Exceeded CPU` en uso real, la salida es el plan de pago de Workers.
- **Latencia:** la domina la cola del único Durable Object y los viajes a Neon (`us-east-2`).
- **Captura parcial:** `wrangler tail` capturó 161 de 300 eventos, porque bajo esta carga muestrea.
- **En local** (`wrangler dev`): 5 exitosas, 295 sin stock y 0 inesperadas. Postgres local necesita `max_connections=400`, porque sin Hyperdrive cada petición abre su conexión.

## Verificación del asistente en producción (Sprint 5, tarea 5.4, 2026-11-12)

**Resultado: OK.** Claude Opus 5.5 responde por AI Gateway `xdtech-ia`, y cuando el gateway falla el cliente recibe la configuración del respaldo, nunca un error.

| Consulta | Resultado | Latencia |
|---|---|---|
| S/ 6000, gaming, con la IA respondiendo | `respaldo: false`, `VALIDA`, agregable; S/ 5752 (Ryzen 5 7600, RX 7800 XT, 32 GB DDR5, 2 × 1 TB NVMe, 750 W) | 17,0 s |
| 7 consultas (S/ 4000–6000; gaming, oficina y estudio) con el gateway respondiendo 402 | `respaldo: true`, `VALIDA`, agregable; motivo `IA_NO_DISPONIBLE` (`APIError 402`, en `wrangler tail`) | 3,6–5,3 s |

**Observaciones:**
- **El 402 vino del gateway, no del Worker:** la clave de Anthropic no estaba disponible para el gateway, que respondió *Payment Required*. Se corrigió en el panel, sin cambios de código. Ese caso sirvió de prueba real del respaldo con la IA inaccesible.
- **Panel del gateway (consulta con IA):** 3038 tokens de entrada y 1167 de salida, **US$0,0355**, 13,8 s de duración en el gateway. Queda por debajo de los US$0,05 estimados por consulta.
- **Latencia con IA:** 17 s de punta a punta en un solo intento: 13,8 s del modelo y el resto del catálogo, la reserva del cupo y el guardado. Está dentro del timeout de 20 s, y la pantalla muestra un indicador de espera mientras tanto.
- **Respuesta del modelo:** respetó el presupuesto, eligió solo productos de la preselección y aprovechó las cantidades (2 discos), y las explicaciones salieron en español y por componente.
- **`wrangler tail`** a veces no entrega el evento de `POST /asistente/recomendar` (muestreo). El motivo y los tokens de cada consulta también quedan en `uso_asistente`.

## Pruebas de carga completas (Sprint 6, HU-37b, tareas 6.2 y 6.3, 2026-11-12 y 2026-12-11)

**Corrida local** (`wrangler dev --test-scheduled`, Postgres en Docker con `max_connections=400`; `RESERVA_TTL_MIN=1` y `PRUEBAS_HABILITADAS=true`). Los resúmenes están en `tests/k6/resultados/*-local-*.json`.

| Escenario | Resultado | Latencia (p50 / p95 / máx.) |
|---|---|---|
| Concurrencia: 300 VUs sobre 5 unidades | **5** reservas, 295 sin stock, 0 inesperadas | 3,81 s / 3,83 s / 3,83 s |
| Idempotencia: 5 clientes × 5 pagos simultáneos con la misma clave | **5** órdenes, una por cliente; 0 duplicadas | 1,92 s / 2,82 s / 2,83 s |
| Expiración: 5 reservas sin pagar, TTL 1 min, 2.ª oleada de 50 | 1.ª oleada 5; disponible tras expirar 5; **2.ª oleada 5** | 0,77 s / 0,81 s / 0,81 s |
| Pérdida del almacén: 2 reservas, vaciado del Durable Object, oleada de 50 | Reconstrucción perezosa **3**; tras reconciliar **3**; oleada **3** | 0,67 s / 0,69 s / 0,69 s |

**Verificación en Postgres** (`tests/k6/verificar.mjs`, después de cada escenario):
- vendido ≤ stock inicial;
- stock físico ≥ 0;
- Σ reservas activas ≤ stock físico;
- los conteos propios de cada escenario.

Todo en verde, y la base quedó sin los datos de las corridas.

**Corrida en producción (tarea 6.3, 2026-12-11 00:24 UTC)** contra `xdtech-api.<cuenta>.workers.dev`, porque `api.xdtech.store` responde 429 a muchas peticiones desde una sola IP (prueba 4). `preparar.mjs` y `verificar.mjs` usaron el `DIRECT_URL` de Neon. Antes de lanzar k6 se comprobó que la API de producción servía el producto recién creado, es decir, que era la misma base. Los resúmenes están en `tests/k6/resultados/*-produccion-2026-12-11-*.json`.

| Escenario | Resultado | Latencia del cliente desde Perú (p50 / p95 / máx.) |
|---|---|---|
| Concurrencia: 300 VUs sobre 5 unidades | **5** reservas, 295 sin stock, 0 inesperadas | 2,25 s / 3,14 s / 3,49 s |
| Idempotencia: 5 clientes × 5 pagos simultáneos con la misma clave | **5** órdenes, una por cliente; 0 duplicadas, 0 inesperadas | 2,13 s / 3,95 s / 4,02 s |

**Verificación en Postgres (Neon)** con `verificar.mjs`:
- concurrencia: vendido 0 ≤ 5, stock 5 ≥ 0, Σ activas 5 ≤ 5 y 5 reservas activas;
- idempotencia: vendido 5 ≤ 5, stock 0, Σ activas 0, 5 órdenes y como máximo 1 por cliente.

Todo en verde. Después de borrar, una consulta de solo lectura encontró 0 usuarios `k6-%` y 0 productos `k6` (quedan los 19 productos del catálogo). Como estaba previsto (D7), la idempotencia consumió 5 números del correlativo de comprobantes.

**CPU en producción** (`wrangler tail --format json`; 207 eventos capturados de ~340 por el muestreo, todos `ok` y sin excepciones), mediana (rango):

| Operación | Muestras | CPU |
|---|---|---|
| `POST /reservas` 201 (concurrencia) | 5 | 21 ms (11–25) |
| `POST /reservas` 201 (idempotencia) | 5 | 52 ms (17–88) |
| `POST /reservas` 409 sin stock (concurrencia) | 147 | 68 ms (6–220) |
| `POST /pagos/confirmar` 201 (original y repeticiones) | 24 | 100 ms (18–222) |
| Durable Object `Inventario.reservar` | 19 | 0 ms (0–1) |

Las corridas del 2026-11-12 contra producción (`*-produccion-2026-11-12-*.json`) dieron 300 y 5 respuestas inesperadas con latencia 0: k6 no recibió respuesta. No se usan como resultado.

**A tener en cuenta:** bajo esta ráfaga, la CPU de `POST /reservas` y de `POST /pagos/confirmar` pasa de los 10 ms de la prueba 1. El Durable Object se queda en 0–1 ms, así que el costo está en el Worker: sesión, carrito y Postgres, con isolates fríos por la ráfaga. Ningún evento capturado terminó por límite de CPU (`outcome` siempre `ok`).

**Hallazgo corregido:** antes del Sprint 6, una reconciliación sobre un almacén vacío dejaba el disponible en el stock físico (5 en lugar de 3), porque solo descontaba las reservas que conocía el propio objeto. Ahora descuenta la unión de esas y las `ACTIVA` vigentes de Postgres (design D5). Lo cubren `test/pruebas.int.test.ts`, `test/inventario.e2e.test.ts` y el escenario de pérdida.

**Hallazgo corregido (e2e del Sprint 6):** `Inventario.consultarVarios` armaba un `IN (?, …)` con un parámetro por producto, y el SQLite de los Durable Objects admite como máximo 100 parámetros por consulta. El asistente consulta todo el catálogo activo, así que habría fallado al pasar de 100 productos activos. La base local de pruebas llegó a 111 y lo reveló. Ahora la lectura va por tandas de 100 (síncrona, sin romper la atomicidad de `reservar`), con una prueba de 250 productos en `test/inventario.e2e.test.ts`.

## Revisión de seguridad (Sprint 6, tareas 7.1 a 7.3, 2026-11-12 y 2026-12-11)

| Punto | Evidencia | Resultado |
|---|---|---|
| Hash de contraseñas | PBKDF2-SHA256, 50.000 iteraciones, sal propia y formato con parámetros (`auth/contrasenas.ts`). No se sube a 100.000, el máximo de Workers: duplicaría la CPU de cada registro e inicio de sesión, y el plan gratuito permite 10 ms | OK, decisión documentada |
| Sesiones con vencimiento | 7 días (`SESSION_TTL_DAYS`); las vencidas o revocadas se rechazan (spec autenticacion); limpieza al iniciar sesión y diaria a las 04:00 UTC | OK |
| Guardas de rol | `test/rutas-admin.e2e.test.ts` recorre todas las rutas registradas: toda `/admin` exige ADMIN y responde 401 sin sesión. El 403 con CLIENTE lo comprueban las pruebas de integración de catálogo, reglas y reportes | OK (incluye las 4 rutas nuevas) |
| Validación de entradas | Los 18 `@Body` y `@Query` usan una clase DTO con `ValidationPipe` (`whitelist` y `forbidNonWhitelisted`). Los ids de ruta con formato inválido responden 404 sin consultar la base | OK, sin correcciones |
| Límites de peticiones | Registro por IP y sesión por correo y por IP en el Durable Object `Limites`, con `CF-Connecting-IP`; asistente contado desde `uso_asistente` con bloqueo por usuario | OK |
| IP real del cliente | La IP de `xdtech.store/cdn-cgi/trace` coincide con `cf-connecting-ip` en `wrangler tail` (`2800:200:ff80:240:…`, agrupada por /64) | OK |
| Cookie de sesión | `scripts/seguridad-produccion.mjs`: `HttpOnly`, `Secure`, `SameSite=Lax` y `Domain=xdtech.store` | OK |
| CORS | Un `Origin: https://ejemplo.invalid` no recibe `Access-Control-Allow-Origin`; `https://xdtech.store` recibe su origen y `Allow-Credentials: true` | OK |
| Endpoint de pruebas | `POST /pruebas/inventario/vaciar` responde 404 en producción; la prueba unitaria falla si `PRUEBAS_HABILITADAS` aparece en `wrangler.jsonc` | OK |
| Sesiones vencidas | `scripts/seguridad-produccion.mjs` con `DIRECT_URL` de Neon (2026-12-11): 0 sesiones vencidas hace más de un día (de 1 en total, la de la cuenta desechable, que el script borra al terminar) | OK |
| IP real (repetición, 2026-12-11) | `/cdn-cgi/trace` dio `2800:200:ff80:240:…:1727`, y `wrangler tail` mostró la misma `cf-connecting-ip` en las 6 peticiones del script, incluido un `POST /auth/login` fallido (401) | OK |
| Límite de inicio de sesión con `X-Forwarded-For` falso | `seguridad-produccion.mjs --limite-ip` (2026-12-11), con un correo inexistente distinto y `X-Forwarded-For: 203.0.113.<n>` distinto en cada intento: **429 en el intento 50**. Con `LIMITE_LOGIN_IP_MAX=50`, el login correcto del mismo script más 49 fallidos llenan el cupo. En `wrangler tail`, el 429 llega con `x-forwarded-for=203.0.113.50` y la `cf-connecting-ip` real: el límite usa la IP de Cloudflare y no la cabecera. Efecto lateral: el inicio de sesión desde esa IP quedó bloqueado 15 minutos | OK |
| Secretos en el repositorio | gitleaks v8.30.1 sobre los 91 commits del historial: sin hallazgos. Con una clave falsa de Anthropic en un repositorio desechable, la regla `anthropic-api-key` la detecta y termina con código 1. Desde ahora corre en el job `verificar` | OK |

## Despliegue final (Sprint 7, HU-36c)

### Inventario de producción (tarea 1.1, 2026-12-11)

Solo lectura. Nada se cambió en producción para esta revisión.

| Punto | Evidencia | Resultado |
|---|---|---|
| Secretos del Worker de la API | `wrangler secret list`: solo `CF_AIG_TOKEN` e `IA_GATEWAY_URL`, ninguna cadena de Neon (vive en Hyperdrive) | OK |
| Secretos del Worker del frontend | `wrangler secret list`: ninguno (la URL de la API entra en el build como `NEXT_PUBLIC_API_URL`) | OK |
| Hyperdrive | `wrangler hyperdrive get`: configuración `xdtech-neon` hacia Neon en `us-east-2`, base `neondb`, con `caching.disabled: true` | OK |
| Variables no secretas | `apps/api/wrangler.jsonc`: `COOKIE_DOMAIN=.xdtech.store` y `FRONTEND_ORIGIN=https://xdtech.store`; tres crons declarados; `observability.enabled: true` | OK |
| Dominios | `https://xdtech.store/` 200; `https://www.xdtech.store/` 308 hacia `https://xdtech.store/`; `https://api.xdtech.store/health/ready` 200 con `postgres: ok` y `almacen: ok` (0,70 s) | OK |
| Despliegue desde `main` | Run 48706739792 (commit `74b5251`, 2026-12-11 03:34 UTC): en verde las migraciones en Neon, la semilla de categorías y reglas, el despliegue de la API y del frontend, y la prueba de humo | OK |
| Endpoints de prototipo del Sprint 0 | `/__prueba/cookie` y `/__prueba/pbkdf2` responden 404 | OK, retirados |

### Cron Triggers en producción (tarea 1.2, 2026-12-11)

**Ventana en vivo** (`wrangler tail xdtech-api --format json`, 04:35:29–04:40:29 UTC):

| Cron | Tarea | Ejecuciones | Resultado | Registro | CPU (ms) |
|---|---|---|---|---|---|
| `* * * * *` | `expirar` | 6 | todas `ok` | `resultado de tarea … expiradas: 0` | 2–70 (la primera y la última en isolates fríos) |
| `*/5 * * * *` | `reconciliar` | 1 | `ok` | `resultado de tarea … corregidos: 0` | 14 |

**Limpieza diaria** (Workers Logs, consulta de telemetría de solo lectura, ventana 03:59:30–04:01:30 UTC del 2026-12-11): el disparo `0 4 * * *` corrió a las 04:00:44 UTC con `outcome: ok` (CPU 31 ms, 117 ms de pared) y registró `tarea programada … limpiarSesiones` y `sesiones borradas … borradas: 0`. En la misma ventana aparecen también `* * * * *` (04:00:29 y 04:01:29) y `*/5 * * * *` (04:00:59), todos `ok`.

Resultado: **OK**. Los tres Cron Triggers están activos en producción y cada uno ejecuta su tarea.

### Prueba de humo de escritura en producción (tarea 2.4, 2026-12-11 04:54 UTC)

`E2E_URL=https://xdtech.store pnpm exec playwright test -c playwright.produccion.config.ts`, con la `DIRECT_URL` de Neon. Resumen en `tests/produccion/resultados/humo-1796964847869.json`.

| Navegador | Registro | Sesión (`GET /auth/me` desde la página) | Compra | Asistente | Cierre de sesión | Duración |
|---|---|---|---|---|---|---|
| Chromium 158.0.8127.18 | OK | 200, con el correo de la cuenta | OK, comprobante `XD-000006` | OK, **recomendada por IA** | OK: `/auth/me` 401 y `/cuenta/compras` lleva a `/ingresar` | 49,9 s |
| Firefox 159.0 | OK | 200, con el correo de la cuenta | OK, comprobante `XD-000007` | OK, **recomendada por IA** | OK | 47,2 s |

- **Cookie entre subdominios:** en los dos motores, la cookie que emite `api.xdtech.store` para `Domain=.xdtech.store` viaja en el `fetch` con credenciales desde `xdtech.store`.
- **Datos propios:** la compra fue del producto "Fuente de prueba de humo" (2 unidades, una por navegador), creado por `tests/produccion/preparar.ts`. `limpiar.ts` borró 2 usuarios y 1 producto, y su comprobación dejó 0 y 0.
- **Stock real intacto:** una consulta de solo lectura, antes y después, dio la misma huella del stock de los 19 productos reales (177 unidades) y 0 restos de humo.
- **Costo y efectos laterales:** 2 consultas del asistente con la IA real (~US$0,10) y 2 números del correlativo de comprobantes (`XD-000006` y `XD-000007`).
- **Verificación previa en local** (`wrangler dev` y `next start`, `HUMO_PERMITIR_OTRA_URL=1`): en verde en los dos navegadores, con el respaldo porque en local no hay secretos de IA. Una primera corrida falló en el paso del asistente por un localizador de la prueba (la insignia empieza con un espacio tras el ícono), no por la aplicación. Igual quedaron 0 cuentas, 0 productos y 0 órdenes: la limpieza tras una falla funciona.

### Verificación después del despliegue final (tarea 5.2, 2026-12-11)

- **CI** [48724824596](https://github.com/lllXDlll/ventas_pc/actions/runs/48724824596) sobre `8cc2340`: `verificar`, `e2e` y `desplegar` en verde.
- **`node scripts/preparar-demo.mjs`:** todo OK. `/health/ready` 1.367 ms en el intento 1, `/health/live` 836 ms, catálogo 1.551 ms, frontend 2.387 ms y `www` con 308 en 652 ms.
- **`@humo` de solo lectura** (`E2E_URL=https://xdtech.store E2E_API_URL=https://api.xdtech.store pnpm test:e2e --grep @humo`): 36 de 36 en 2,0 min. Una primera corrida sin `E2E_API_URL` dio 35 de 36: la prueba del endpoint de pruebas apuntó a `localhost:8787`.
