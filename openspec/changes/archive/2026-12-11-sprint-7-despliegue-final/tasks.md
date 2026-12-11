# Tasks

## 1. Verificación del despliegue existente (HU-36c)

- [x] 1.1 Inventario de producción, solo lectura, con su evidencia en una sección nueva de `docs/compatibilidad-cloudflare.md`, "Despliegue final (Sprint 7)":
  - `wrangler secret list` de la API: están `IA_GATEWAY_URL` y `CF_AIG_TOKEN`, y ninguna cadena de Neon;
  - `wrangler hyperdrive get` con el caché desactivado;
  - `vars` de `wrangler.jsonc` (`COOKIE_DOMAIN=.xdtech.store`, `FRONTEND_ORIGIN`);
  - `www` → 308;
  - `/health/ready` 200;
  - último run de la CI en `main` con migraciones y despliegue en verde.
- [x] 1.2 Cron Triggers en producción (D5):
  - `wrangler tail` durante 6 minutos, con al menos 5 ejecuciones `ok` de `* * * * *` y 1 de `*/5 * * * *`;
  - la última limpieza `0 4 * * *` en Workers Logs con la consulta de telemetría por MCP (solo lectura);
  - conteos, fechas y resultado anotados en la misma sección.

## 2. Prueba de humo de escritura en producción

- [x] 2.1 Extraer el borrado de `tests/k6/verificar.mjs` a `tests/compartido/limpieza.mjs` (`borrarCorrida`) sin cambiar su comportamiento. Se verifica en local con el Postgres de Docker: `preparar.mjs --escenario idempotencia`, k6 y `verificar.mjs` en verde, sin filas de la corrida.
- [x] 2.2 `playwright.produccion.config.ts` con proyectos `chromium` y `firefox`, sin `webServer` ni reintentos, más `tests/produccion/preparar.ts` y `limpiar.ts` (D1 y D2):
  - guardas: sin `E2E_URL` o `DIRECT_URL`, o con otra URL sin `HUMO_PERMITIR_OTRA_URL=1`, termina sin peticiones;
  - producto de humo con 2 unidades;
  - limpieza en `globalTeardown` y ejecutable sola (`--corrida <id>`, o todo `humo-%`);
  - `tests/produccion/datos.json` y `resultados/` intermedios en `.gitignore`.
  - Verificación en local, contra `http://localhost:3000` con `HUMO_PERMITIR_OTRA_URL=1`: la guarda sin variables no hace peticiones, y preparar más limpiar deja 0 filas.
- [x] 2.3 `tests/produccion/humo.spec.ts` (D3), con los ayudantes de `tests/e2e/datos.ts`:
  - registro, inicio de sesión con `GET /auth/me` desde la página;
  - compra del producto de humo: reserva, pago aprobado, comprobante con número y orden en `/cuenta/compras`;
  - asistente con la recomendación (IA o respaldo) y cierre de sesión;
  - un JSON de resumen en `tests/produccion/resultados/`, sin cookies ni contraseñas.
  - Se verifica en verde en local contra `wrangler dev` y `next start`, con `HUMO_PERMITIR_OTRA_URL=1`, en Chromium y Firefox.
- [x] 2.4 Corrida contra producción (`E2E_URL=https://xdtech.store`, `DIRECT_URL` de Neon) en Chromium y Firefox, en verde:
  - después, una consulta de solo lectura confirma 0 cuentas `humo-%`, 0 productos `marca='humo'` y el stock de los productos reales igual al de antes;
  - el JSON de resumen se versiona;
  - resultado, versiones de los navegadores, origen de la recomendación y números de comprobante consumidos se anotan en `docs/compatibilidad-cloudflare.md`.
  - Si aparece un defecto de la aplicación, se corrige con su prueba antes de repetir la corrida.

## 3. Preparación de la demo

- [x] 3.1 `scripts/preparar-demo.mjs` (D4):
  - comprueba `/health/ready` con reintentos, `/health/live`, `xdtech.store` 200, `www` 308 y `/productos?limite=1`;
  - una línea con su tiempo por comprobación, y código 1 nombrando la dependencia que falla.
  - Se verifica contra producción (en verde, con los tiempos) y contra una URL local con la API apagada (termina con código 1 y el motivo).
- [x] 3.2 Límites vigentes de los planes gratuitos (D6), confirmados en la documentación oficial con URL y fecha: Workers (peticiones al día, CPU, subrequests, tamaño del bundle), Hyperdrive, Durable Objects y Neon. Si alguno difiere, se corrige la sección 2.1 de `docs/00_parte_tecnica.md`. Se verifica con la tabla de límites, con fuentes, en el borrador del README.
- [x] 3.3 Consumo observado (D6):
  - GraphQL Analytics por MCP, solo lectura, con el máximo diario de 30 días y el día de las corridas de k6: peticiones y CPU del Worker, filas de Durable Objects y consultas de Hyperdrive;
  - horas de cómputo y almacenamiento de Neon, que se piden al usuario de la consola de Neon;
  - se verifica con la columna de consumo completa y la nota del recurso más cercano a su límite.
- [x] 3.4 Ensayo del plan de respaldo local (D7): Docker, migraciones, semillas, `wrangler dev` y el frontend apuntando a `localhost:8787`. Se verifica que el catálogo, el armador, una compra y `/admin` funcionan sin Neon. Los comandos y la duración del ensayo se anotan para el README.

## 4. Documentación de entrega

- [x] 4.1 `README.md` en la raíz (spec `documentacion-entrega`):
  - qué es, URLs y arquitectura en una vista;
  - puesta en marcha local y pruebas;
  - la tabla de límites y consumo de 3.2 y 3.3;
  - el plan de respaldo de 3.4;
  - enlaces a informe, manual y guion.
  - Se verifica siguiendo la puesta en marcha en una copia nueva (`git worktree`) hasta levantar la API y correr `pnpm test`. Formato con Prettier.
- [x] 4.2 `docs/01_arquitectura_despliegue.md` pasa a estado final (D8):
  - piezas, entornos y orden de verificación actualizados;
  - diagramas Mermaid de alto nivel y CI coherentes con `wrangler.jsonc` y `ci.yml`;
  - "No hay cola de mensajes, balanceador propio, servidor siempre encendido ni monitor externo".
  - Se verifica cotejando cada pieza y enlace del diagrama con la configuración versionada.
- [x] 4.3 `docs/informe-final.md`:
  - arquitectura final con las cinco piezas y los servicios auxiliares, con el supuesto anotado, y diagramas de despliegue y de las secuencias de compra y de reserva concurrente;
  - informe de pruebas, una línea por resultado con su fecha y su enlace a la evidencia: unitarias, integración y e2e (conteos de la última CI), k6, seguridad, compatibilidad y humo de producción;
  - alcance diferido (RF-03 como "diferido con justificación");
  - desviaciones con su justificación;
  - deuda técnica, incluida la región de Neon con su medición;
  - `workers.dev` (D9).
  - Se verifica comprobando que cada enlace del informe abre una sección o un archivo existente.
- [ ] 4.4 **(Omitida por decisión del desarrollador, 2026-12-11: se cerró el sprint sin el recorrido del panel en producción ni el ensayo cronometrado.)** `docs/manual.md`: recorridos del cliente y del administrador, con los nombres de pantalla y botón tomados de la aplicación. Se verifica recorriendo el manual en producción paso a paso; ningún nombre falta en la interfaz.
- [ ] 4.5 **(Omitida por decisión del desarrollador, 2026-12-11: se cerró el sprint sin el recorrido del panel en producción ni el ensayo cronometrado.)** `docs/demo.md`:
  - pasos previos: `preparar-demo.mjs`, revisión de los límites el día anterior y cuentas de demostración;
  - los cuatro recorridos con su duración;
  - el paso al respaldo local y la limpieza de humo como control.
  - Se verifica con un ensayo cronometrado de los cuatro recorridos en producción, cuyas duraciones reales se anotan. Lo confirma el usuario.

## 5. Cierre

- [x] 5.1 `docs/00_parte_tecnica.md`:
  - la sección 10 registra la decisión de mantener Neon en `us-east-2`;
  - la sección 11 actualiza los riesgos con lo medido en el sprint.
  - Se verifica con `pnpm format:check` y `pnpm lint` en verde.
- [x] 5.2 Push a `main` con la CI en verde (verificar, e2e y desplegar). Después, `scripts/preparar-demo.mjs` y `@humo` de solo lectura contra producción (`E2E_URL=https://xdtech.store pnpm test:e2e --grep @humo`), en verde.

## Workflow follow-up

- Archivar el cambio cuando el usuario confirme el ensayo de la demo (4.5).
