# Design

## Context

Ver `proposal.md` (Why). Estado observado al planificar (2026-12-10):

- **Producción ya en línea y desplegada desde `main`** (`.github/workflows/ci.yml`, job `desplegar`): migraciones en Neon con reintentos, semilla de categorías y reglas, `wrangler deploy` de la API y del frontend, y una prueba de humo que solo llama a `/health/live` y solo advierte si falla.
- **Endpoints:**
  - `https://www.xdtech.store/` responde 308 hacia `https://xdtech.store/`;
  - `GET /health/ready` responde 200 con `postgres: ok` y `almacen: ok`;
  - los endpoints de prototipo del Sprint 0 (`/__prueba/*`) ya responden 404.
- **`apps/api/wrangler.jsonc`:**
  - los tres crons (`* * * * *`, `*/5 * * * *`, `0 4 * * *`);
  - `observability.enabled: true`, así que Workers Logs guarda las ejecuciones pasadas;
  - `COOKIE_DOMAIN=.xdtech.store` y `FRONTEND_ORIGIN`;
  - `workers_dev: true`, porque la usan las corridas de k6.
- **Pruebas e2e:**
  - `playwright.config.ts` corre `tests/e2e/` en local y en la CI con Chromium;
  - con `E2E_URL`, solo las pruebas `@humo`, que no escriben;
  - `tests/e2e/datos.ts` ya tiene ayudantes (`registrar`, `ingresar`, `correoNuevo` con `@xdtech.test`).
- **Datos de prueba en producción:**
  - `tests/k6/preparar.mjs` y `verificar.mjs` ya crean y borran datos con `DIRECT_URL`, por SQL directo;
  - `apps/api/.dev.vars` tiene la `DIRECT_URL` de Neon, fuera de git. Sprint 6 confirmó que es la base de producción.
- **No existen** `README.md`, informe, manual ni guion de la demo. Los resultados técnicos están en `docs/compatibilidad-cloudflare.md`, la arquitectura en `docs/01_arquitectura_despliegue.md` y las desviaciones en la sección 10 de `docs/00_parte_tecnica.md`.

## Goals / Non-Goals

**Goals:**
- Evidencia reproducible de que los recorridos de la demo funcionan en producción, en dos motores de navegador, sin ensuciar datos reales.
- Un solo comando antes de la demo y un guion que no dependa de la memoria.
- Documentación de entrega que enlace la evidencia existente en lugar de copiarla.

**Non-Goals:**
- Cambiar la región de Neon (decisión del usuario: se documenta como deuda).
- Cambiar los jobs de la CI. La suite de escritura en producción no corre en cada push: costaría dinero (asistente) y números del correlativo en cada despliegue.
- Monitor externo o alertas: el proyecto no los usa (sección 1.2 de la arquitectura).
- Nuevas funcionalidades de la aplicación.

## Decisions

### D1. Suite de humo de producción como configuración de Playwright aparte
- **Qué es:** `playwright.produccion.config.ts`, con `testDir: tests/produccion` y proyectos `chromium` y `firefox`. No tiene `webServer`; usa `baseURL = E2E_URL` y `workers: 1`.
- **Guarda:**
  - sin `E2E_URL` o sin `DIRECT_URL`, el `globalSetup` falla antes de cualquier petición;
  - también falla si `E2E_URL` no es `https://xdtech.store` y no se pasó `HUMO_PERMITIR_OTRA_URL=1`.
- **Por qué una configuración aparte y no una etiqueta en `tests/e2e/`:** la configuración actual levanta servidores locales y tiene `retries` en la CI. Una prueba de escritura no debe reintentarse a ciegas, porque duplicaría compras. Así, la suite tampoco puede colarse en `pnpm test:e2e`.
- **Reutilización:** importa los ayudantes de `tests/e2e/datos.ts`, sin duplicar selectores.
- **Alternativa descartada:** un script Node con `fetch`, como `seguridad-produccion.mjs`. No prueba la cookie entre subdominios en un navegador real ni las pantallas, que es lo que pide HU-36c.

### D2. Datos propios: producto de humo y cuentas con prefijo de corrida
- **`globalSetup`** (`tests/produccion/preparar.ts`):
  - genera un id de corrida `humo-<marca de tiempo>`;
  - crea por SQL un producto activo de la categoría `FUENTE` (`marca = 'humo'`) con 2 unidades, una por navegador. Su disponible se inicializa por la reconstrucción perezosa;
  - guarda el id de corrida y el del producto en un archivo ignorado por git.
- **Cuentas:** cada prueba registra su cuenta por la interfaz, con `humo-<corrida>-<navegador>@xdtech.test`. Son 2 registros por corrida, bajo el límite de 5 por hora e IP.
- **`globalTeardown`** (`tests/produccion/limpiar.ts`):
  - corre siempre, también si hay fallas;
  - borra por el prefijo de correo y por el id de producto, en una transacción;
  - después cuenta por solo lectura que no quede nada.
- **Borrado compartido con k6:** el borrado de `verificar.mjs` se extrae a `tests/compartido/limpieza.mjs` (`borrarCorrida(bd, { patronCorreo, productoId })`), que usan los dos. El orden de borrado ya está probado en el Sprint 6.
- **Producto visible en el catálogo:** el producto es público durante la corrida, unos 2 minutos. Se acepta: es un componente válido y se borra al final.
- **Por qué no comprar un producto real:** el stock y el reporte de ventas reales cambiarían. Restaurarlos sería más frágil que borrar datos propios.

### D3. Recorrido de la prueba por navegador
Cada navegador hace un solo `test.step` encadenado. Una falla temprana corta el resto, y el `globalTeardown` limpia igual.

1. **Registro:** `/registro` → mensaje de éxito.
2. **Inicio de sesión:** la cabecera muestra la sesión, y `GET /auth/me` desde la página devuelve el correo. Esto prueba que la cookie `.xdtech.store` viaja a `api.`.
3. **Compra:**
   - detalle del producto de humo → agregar al carrito → reservar;
   - pagar con la tarjeta de prueba aprobada → el comprobante muestra su número;
   - `/cuenta/compras` (historial) muestra la orden.
4. **Asistente:** `/asistente` con un presupuesto holgado → aparece una recomendación con su insignia, de la IA o de respaldo. Las dos cuentan como éxito, porque la spec del asistente garantiza el respaldo. Se anota cuál salió.
5. **Cierre de sesión:** `/cuenta/compras` vuelve a pedir iniciar sesión (`/ingresar`).

- **Firefox:** se instala con `pnpm exec playwright install firefox`. Es solo local: la CI no lo necesita.
- **Evidencia:** el reporte `list` y un JSON de resumen en `tests/produccion/resultados/<fecha>.json` (navegador, pasos, número de comprobante, origen de la recomendación y duración). No guarda cookies ni contraseñas, y se versiona como los JSON de k6.

### D4. Comando de preparación de la demo
`scripts/preparar-demo.mjs`: Node sin dependencias, solo peticiones a dominios propios.

- **Comprobaciones:**
  - `GET https://api.xdtech.store/health/ready`, con hasta 5 intentos y 5 s entre ellos. La primera despierta Neon y mide el tiempo;
  - `GET /health/live`;
  - `GET https://xdtech.store/` (200);
  - `GET https://www.xdtech.store/` (308 hacia `xdtech.store`);
  - `GET /productos?limite=1` (200 con al menos un producto).
- **Salida:** una línea por comprobación, con su tiempo. Código 1 si alguna falla, nombrando la dependencia según `/health/ready`.
- **Sin escritura y sin `DIRECT_URL`:** se puede ejecutar cuantas veces haga falta antes de la demo.

### D5. Verificación de los Cron Triggers
- **Ventana en vivo:** `wrangler tail xdtech-api --format json` durante 6 minutos. Se cuentan los eventos `scheduled` por cron y su `outcome`. Se esperan al menos 5 de `* * * * *` y 1 de `*/5 * * * *`, todos `ok`.
- **Limpieza diaria:** no cabe en la ventana, así que se busca su última ejecución (04:00 UTC) en Workers Logs con la consulta de telemetría de la API de Cloudflare (MCP `cloudflare`, solo lectura). Gracias a `observability.enabled`, las ejecuciones pasadas quedan guardadas.
- **Registro:** los conteos y la fecha van a `docs/compatibilidad-cloudflare.md`.
- **Alternativa descartada:** un endpoint que exponga la última ejecución. Sería una superficie nueva solo para verificar, y los registros ya existen.

### D6. Límites vigentes y consumo observado
- **Límites:** se confirman en la documentación oficial de Cloudflare (Workers, Hyperdrive, Durable Objects) y de Neon (plan gratuito), anotando URL y fecha. Si un valor difiere de `docs/00_parte_tecnica.md` sección 2.1, manda el vigente y se corrige la parte técnica.
- **Consumo de Cloudflare:** GraphQL Analytics por el MCP `cloudflare`, solo lectura, con el máximo diario de los últimos 30 días y el día de las corridas de k6:
  - peticiones y CPU (p50 y p99) del Worker;
  - filas leídas y escritas de Durable Objects;
  - consultas de Hyperdrive.
- **Consumo de Neon:** horas de cómputo y almacenamiento. Las lee el usuario en la consola de Neon (el proyecto no tiene clave de la API de Neon) y se anotan.
- **Salida:** la tabla del README (spec `documentacion-entrega`) y una nota de qué recurso queda más cerca de su límite.

### D7. Plan de respaldo local
Ya existen las piezas: `docker compose up -d`, `migrate:deploy`, `semilla:categorias`, `semilla:catalogo`, `semilla:admin`, `wrangler dev` y `next`.

- **Documentación:** el procedimiento va al README como "Plan de respaldo para la demo", con los comandos exactos en PowerShell y bash.
- **Ensayo:** se hace una vez y se anota su duración en `docs/demo.md`.
- **Asistente en local:** sin secretos de IA, responde con el respaldo (`IA_SIN_CONFIGURAR`). El guion lo dice para que no sorprenda en la demo.

### D8. Documentación de entrega
- **Arquitectura final:** las "cinco piezas" del sprint son las de ejecución:
  1. el Worker del frontend;
  2. el Worker de la API;
  3. Neon por Hyperdrive;
  4. los Durable Objects (`Inventario` y `Limites`);
  5. los Cron Triggers.

  R2 (imágenes) y AI Gateway (IA) figuran como servicios auxiliares, porque no estaban en el documento del sprint cuando se escribió. Se registra como supuesto en el informe.
- **Diagramas:** en Mermaid, para que GitHub los dibuje y se versionen: alto nivel, despliegue y CI, y la secuencia de una compra y de una reserva concurrente. Se parte de los de `docs/01_arquitectura_despliegue.md`, que se actualiza a "estado final" en lugar de duplicarse.
- **Sin copiar evidencia:** el informe resume cada resultado en una línea y enlaza la sección o el JSON. No copia tablas enteras, así no hay dos versiones de un dato.
- **Fuentes del informe:**
  - "Desviaciones" y "Alcance diferido" se redactan desde la sección 10 de `docs/00_parte_tecnica.md`;
  - "Deuda técnica" toma la región de Neon (con la medición de Lighthouse de la tarea 10.4 del Sprint 1.5), `productos.marca` nulable, las imágenes servidas por el Worker y la CPU por encima de 10 ms bajo ráfagas (k6 del Sprint 6).
- **Manual:** usa los nombres visibles de pantalla y botón, que se toman de la aplicación, no de memoria.

### D9. `workers.dev` de la API se mantiene
`workers_dev: true` sigue activo: es la única forma de repetir k6 contra producción sin el 429 del borde. Pasa por el mismo Worker, con sus límites propios por `CF-Connecting-IP`. El informe lo menciona en seguridad. Apagarlo no lo pide el sprint y rompería la reproducibilidad del informe de pruebas.

## Risks / Trade-offs

- **[La suite deja datos si se corta el proceso, por ejemplo con Ctrl+C antes del teardown]** → la limpieza también se puede ejecutar sola (`node tests/produccion/limpiar.ts --corrida <id>` o sin id, para todo `humo-%`). El guion la incluye como paso de control.
- **[El asistente consume ~US$0,05 por navegador y cuenta en el límite de 20 por hora del gateway]** → 2 consultas por corrida. Se corre la suite pocas veces (al cerrar el sprint y el día antes de la demo).
- **[El correlativo de comprobantes salta 2 números por corrida]** → efecto aceptado, ya documentado para k6 (D7 del Sprint 6). Se anota en el informe.
- **[Registrar desde la misma IP choca con el límite de 5 por hora]** → 2 registros por corrida. Si se repite muchas veces en una hora, el `globalSetup` advierte del límite y la corrida espera o se aborta. Nunca se suben los límites en producción.
- **[Firefox en Windows y en producción puede diferir del de la CI]** → solo se usa en esta suite manual, y la evidencia anota la versión.
- **[Los límites de los planes gratuitos cambian entre la confirmación y la demo]** → la tabla lleva fecha, y el guion de la demo incluye revisarla el día anterior.
- **[El producto de humo aparece un momento en el catálogo público]** → nombre claro ("Fuente de prueba de humo"), 2 unidades y borrado al final.

## Migration Plan

No hay migraciones de esquema ni cambios en la CI.

- **Despliegue:** los scripts y la documentación nuevos llegan a producción con el flujo normal (push a `main`). La suite de producción y `preparar-demo.mjs` se ejecutan a mano después del despliegue.
- **Vuelta atrás:** borrar los archivos nuevos. Ninguno cambia el comportamiento de la API ni del frontend.
