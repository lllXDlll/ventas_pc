# Proposal

## Why

El sistema está completo y se despliega solo desde `main` desde el Sprint 0, pero nunca se comprobó en producción el recorrido que se va a presentar: registro, sesión entre `xdtech.store` y `api.xdtech.store`, compra de extremo a extremo y asistente. Hoy la prueba de humo posterior al despliegue solo llama a `/health/live`, y las pruebas `@humo` existentes solo leen.

Tampoco existe la documentación de entrega: el repositorio no tiene README, ni informe final, ni manual (`docs/sprint_07_despliegue.md`). Este sprint cierra el proyecto: el sistema verificado en línea, la demo ensayada y la documentación entregada.

## What Changes

**Verificación del despliegue final (HU-36c)**
- **Lo que ya está y solo se verifica con evidencia** (no se reconstruye):
  - API en `api.xdtech.store`, frontend en `xdtech.store` y `www` redirigido con 308;
  - Neon por Hyperdrive y el Durable Object `Inventario`;
  - despliegue desde `main` con migraciones en un paso de la CI;
  - secretos del Worker para la IA (`IA_GATEWAY_URL`, `CF_AIG_TOKEN`) y variables de `wrangler.jsonc`.
- **Prueba de humo de escritura en producción**, nueva:
  - registro, inicio y cierre de sesión en al menos dos navegadores (Chromium y Firefox), con la cookie de `Domain=.xdtech.store`;
  - compra de extremo a extremo: reserva, pago simulado, comprobante e historial;
  - una consulta al asistente.
  - Usa datos propios (cuentas `@xdtech.test` y un producto de prueba) y los borra al terminar, como `tests/k6/verificar.mjs`. Así no toca el stock ni el historial del catálogo real.
- **Cron Triggers en producción:** se verifica que los tres horarios se ejecutan, con su resultado.
- **Preparación de la demo:**
  - un script que despierta Neon con una petición real y comprueba que la API está lista;
  - un registro del consumo observado contra los límites vigentes de los planes gratuitos, que se confirman antes de la demo.
- **Plan de respaldo:** se documenta y se ensaya levantar el backend con `wrangler dev` y Postgres en Docker.

**Región de Neon**
- Se mantiene en `us-east-2` (decisión del usuario). El informe la registra como deuda técnica, con su medición: ~150 ms por consulta y Lighthouse móvil en 71–79. No se migra antes de la demo.

**Documentación de entrega**, en Markdown dentro del repositorio (decisión del usuario):
- **`README.md`** en la raíz:
  - qué es el proyecto, sus URLs y cómo correrlo en local;
  - los límites vigentes de Workers, Neon, Hyperdrive y Durable Objects, junto al consumo observado en las pruebas;
  - el plan de respaldo.
- **`docs/informe-final.md`:**
  - arquitectura final, con diagramas Mermaid actualizados y sin cola de mensajes ni balanceador propio;
  - informe de pruebas con los resultados de k6 y de `docs/compatibilidad-cloudflare.md`;
  - alcance diferido (RF-03, recuperación de acceso);
  - desviaciones respecto a la propuesta original con su justificación (Workers en lugar de NGINX y Docker, Cron Triggers en lugar de BullMQ y la decisión del caché), tomadas de la sección 10 de `docs/00_parte_tecnica.md`.
- **`docs/manual.md`:** manual breve del cliente y del administrador.
- **`docs/demo.md`:** guion de la demo con los cuatro recorridos (cliente, asistente, concurrencia y panel) y los pasos previos.

## Capabilities

### New Capabilities
- `puesta-en-produccion`: comprobaciones del sistema en línea, que son:
  - la prueba de humo de escritura con limpieza;
  - la sesión entre subdominios en varios navegadores;
  - los Cron Triggers activos;
  - la preparación de la demo (despertar Neon, límites y consumo);
  - el plan de respaldo local.
- `documentacion-entrega`: contenido mínimo y verificable de README, informe final, manual y guion de la demo.

### Modified Capabilities
(ninguna: el despliegue continuo, las tareas programadas y la salud de la API no cambian de comportamiento; este sprint los verifica en producción)

## Impact

- **Código de la aplicación:** no hay cambios previstos en la API ni en el frontend. Si la prueba de humo encuentra un defecto, se corrige con su prueba.
- **Pruebas:**
  - una suite de Playwright solo para producción, con escritura, y proyectos Chromium y Firefox;
  - un script de preparación y limpieza de sus datos con `DIRECT_URL`.
- **Scripts:** uno nuevo que despierta Neon y comprueba la API antes de la demo.
- **CI:** sin cambios en los jobs. La suite de producción se lanza a mano, nunca en cada push.
- **Producción:** la prueba de humo crea y borra sus propios datos, y consume números del correlativo de comprobantes y una consulta del asistente (~US$0,05) por navegador.
- **Documentación:**
  - nuevos `README.md`, `docs/informe-final.md`, `docs/manual.md` y `docs/demo.md`;
  - resultados del sprint en `docs/compatibilidad-cloudflare.md`;
  - estado final en `docs/01_arquitectura_despliegue.md`.
