# entrega-continua Specification

## Purpose

Garantiza que cada cambio se verifique automáticamente y que lo que llega a la rama principal quede desplegado en Cloudflare con el esquema migrado, sin secretos en el repositorio.

## Requirements

### Requirement: Verificación en cada push
Cada push y cada pull request SHALL ejecutar instalación, lint, pruebas unitarias, pruebas de integración contra Postgres y el almacén locales levantados como servicios, y build. Un fallo en cualquier paso MUST marcar la ejecución como fallida.

#### Scenario: Push con pruebas en verde
- **WHEN** se hace push de un cambio cuyas pruebas pasan
- **THEN** la ejecución de CI termina en verde

#### Scenario: Push con una prueba rota
- **WHEN** se hace push de un cambio con una prueba que falla
- **THEN** la ejecución de CI termina en rojo y no se despliega nada

### Requirement: Despliegue desde la rama principal
Al fusionar en la rama principal con la verificación en verde, la CI SHALL aplicar las migraciones en Neon con la cadena directa y después desplegar la API y el frontend con Wrangler. Si las migraciones fallan, MUST NOT desplegar.

#### Scenario: Fusión en la rama principal
- **WHEN** se fusiona un cambio en la rama principal y la verificación pasa
- **THEN** se aplican las migraciones y luego se despliegan la API y el frontend

#### Scenario: Migración fallida
- **WHEN** la migración falla en la CI
- **THEN** el despliegue no se ejecuta y la versión anterior sigue en línea

#### Scenario: Push en otra rama
- **WHEN** se hace push a una rama distinta de la principal
- **THEN** se ejecuta la verificación pero no el despliegue

### Requirement: Secretos fuera del repositorio
El repositorio MUST NOT contener secretos. La configuración de Wrangler versionada SHALL contener solo valores no secretos; los secretos de producción viven en Cloudflare y en GitHub, y los locales en `.dev.vars`, que está ignorado por Git. Los archivos de ejemplo SHALL documentar todas las variables necesarias.

#### Scenario: Archivo local de secretos
- **WHEN** existe `.dev.vars` en la carpeta de la API
- **THEN** Git lo ignora y no aparece como archivo a confirmar

#### Scenario: Variables documentadas
- **WHEN** un desarrollador copia `.env.example` y `.dev.vars.example` y completa los valores
- **THEN** la API arranca en local sin variables faltantes, incluidas `COOKIE_DOMAIN`, `FRONTEND_ORIGIN` y `SESSION_TTL_DAYS`

### Requirement: Servicio por HTTPS en los dominios propios
La API SHALL responder por HTTPS con certificado válido en `api.xdtech.store`, y el frontend en su dominio configurado (o en su plan B documentado).

#### Scenario: Acceso al dominio de la API
- **WHEN** se llama a `https://api.xdtech.store/health/live`
- **THEN** la respuesta es 200 con un certificado válido

#### Scenario: Acceso al frontend
- **WHEN** se abre el dominio del frontend en el navegador
- **THEN** la página carga por HTTPS sin advertencias de certificado

### Requirement: Escaneo de secretos
La verificación de cada push SHALL escanear el repositorio en busca de secretos. Entre ellos están:
- claves de API, incluida la de Anthropic;
- tokens de Cloudflare o del gateway;
- cadenas de conexión con contraseña;
- claves privadas.

Un hallazgo MUST hacer fallar la verificación y, en consecuencia, bloquear el despliegue. Los falsos positivos conocidos, como los valores de ejemplo de los archivos `.example` y las contraseñas de las pruebas locales, SHALL declararse en un archivo de excepciones versionado y no desactivando el escaneo.

#### Scenario: Secreto confirmado
- **WHEN** un commit agrega una cadena con forma de clave de API de Anthropic
- **THEN** el job de verificación falla, señala el archivo y la línea, y el despliegue no corre

#### Scenario: Historial limpio
- **WHEN** se escanea todo el historial al cerrar el Sprint 6
- **THEN** no hay hallazgos fuera de las excepciones declaradas
