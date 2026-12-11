# documentacion-entrega Specification

## Purpose
Define el contenido mínimo y verificable de la documentación con la que se entrega el proyecto, para que un evaluador o un nuevo desarrollador entienda qué se construyó, cómo usarlo y cómo se probó, sin leer el código.

## Requirements

### Requirement: README del repositorio
El repositorio SHALL tener un `README.md` en la raíz. Indica qué es el proyecto, las URLs de producción, la arquitectura en una vista, cómo correrlo en local y probarlo, y enlaza al resto de la documentación de entrega.

#### Scenario: Puesta en marcha desde el README
- **WHEN** alguien con Node, pnpm y Docker sigue solo el README en una copia nueva del repositorio
- **THEN** levanta la API y el frontend en local y puede ejecutar las pruebas

### Requirement: Límites de la plataforma en el README
El README SHALL tener una tabla con los límites vigentes de los planes gratuitos que afectan al sistema, con su fecha de confirmación y el consumo observado en las pruebas del proyecto. Incluye, al menos, peticiones al día, CPU por petición y subrequests de Workers, consultas al día de Hyperdrive, filas escritas y almacenamiento de Durable Objects, y cómputo y almacenamiento de Neon.

#### Scenario: Consulta de un límite
- **WHEN** un lector busca cuántas consultas al día admite Hyperdrive
- **THEN** encuentra el valor (100.000), la fecha de confirmación y cuántas consultas usó el proyecto en sus pruebas

### Requirement: Arquitectura final documentada
El informe final SHALL describir la arquitectura desplegada con diagramas actualizados de alto nivel, de los flujos principales y del despliegue. Indica de forma explícita que no hay cola de mensajes, balanceador propio, servidor siempre encendido ni monitor externo.

#### Scenario: Correspondencia con lo desplegado
- **WHEN** se compara el diagrama de alto nivel con la configuración versionada del despliegue
- **THEN** cada pieza y cada enlace del diagrama existe en la configuración, y no falta ninguna pieza de ella

### Requirement: Informe de pruebas
El informe final SHALL resumir los resultados de las pruebas con su fecha y su fuente:
- unitarias, de integración y e2e;
- escenarios k6 de concurrencia, idempotencia, expiración y pérdida del almacén;
- revisión de seguridad;
- pruebas de compatibilidad con Cloudflare;
- prueba de humo en producción.

Cada resultado MUST enlazar su evidencia en el repositorio.

#### Scenario: Trazabilidad de un resultado
- **WHEN** el informe afirma que 300 reservas concurrentes sobre 5 unidades dieron exactamente 5
- **THEN** el enlace lleva al JSON de k6 y a la sección de `docs/compatibilidad-cloudflare.md` con esa corrida

### Requirement: Alcance diferido y desviaciones
El informe final SHALL tener una sección de alcance diferido, con RF-03 reportado como "diferido con justificación" y no como cumplido. También SHALL tener una sección de desviaciones respecto a la propuesta original, cada una con su justificación tomada de la parte técnica: Workers en lugar de NGINX y Docker, Cron Triggers en lugar de BullMQ y el Durable Object en lugar de Redis con Lua.

#### Scenario: Requerimiento diferido
- **WHEN** el evaluador busca RF-03 en el informe
- **THEN** lo encuentra como diferido, con la justificación, la mitigación actual y la mejora sugerida

### Requirement: Deuda técnica registrada
El informe final SHALL listar la deuda técnica conocida al cierre, cada una con su medición o su causa y la mejora sugerida. Entre ellas está la región de Neon en `us-east-2`, con su efecto medido en la latencia y en Lighthouse móvil.

#### Scenario: Región de la base
- **WHEN** el lector consulta por qué Lighthouse móvil queda por debajo de 80
- **THEN** el informe explica la distancia entre Neon y los Workers, da la medición y propone migrar a `sa-east-1`

### Requirement: Manual breve
SHALL existir un manual breve que explique, con los nombres de pantalla y botón que muestra la aplicación, los recorridos del cliente y del administrador. El cliente navega el catálogo, arma una PC, usa el asistente, compra y consulta el historial. El administrador gestiona el catálogo y el stock, las reglas y los reportes.

#### Scenario: Tarea del administrador
- **WHEN** un administrador nuevo quiere desactivar una regla de compatibilidad
- **THEN** el manual le indica la pantalla y los pasos, y que el cambio aplica a la siguiente validación

### Requirement: Guion de la demo
SHALL existir un guion de la demo con los pasos previos: despertar Neon, confirmar los límites y tener a mano las cuentas de demostración. Incluye cuatro recorridos con su duración estimada (cliente completo, asistente de IA, escenario de concurrencia y panel administrativo) y qué hacer si producción falla.

#### Scenario: Producción no responde durante la demo
- **WHEN** la API de producción no responde al empezar la demo
- **THEN** el guion indica cómo pasar al plan de respaldo local y en qué paso retomar
