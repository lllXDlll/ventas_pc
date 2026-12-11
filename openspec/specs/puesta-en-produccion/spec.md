# puesta-en-produccion Specification

## Purpose
Comprueba con evidencia que el sistema desplegado en Cloudflare funciona de extremo a extremo para los recorridos que se presentan, y deja preparada la demo: base despierta, límites confirmados y un plan de respaldo ensayado.

## Requirements

### Requirement: Prueba de humo de escritura en producción
Una suite de humo SHALL recorrer en producción, desde el frontend de `xdtech.store`, el registro, el inicio y el cierre de sesión, una compra completa (reserva, pago simulado aprobado, comprobante e historial) y una consulta al asistente. MUST lanzarse a mano, nunca en cada push.

#### Scenario: Recorrido completo en verde
- **WHEN** se lanza la suite contra producción con sus datos preparados
- **THEN** cada paso termina con la pantalla esperada: cuenta creada, sesión iniciada, comprobante con número, la orden en el historial, una recomendación válida (de la IA o de respaldo) y la sesión cerrada

#### Scenario: Lanzamiento accidental
- **WHEN** se ejecuta la suite sin la URL de producción ni los datos preparados
- **THEN** no hace ninguna petición de escritura y termina indicando lo que falta

### Requirement: Datos propios de la prueba de humo
La prueba de humo SHALL comprar solo un producto creado para ella, con stock propio, y usar cuentas `@xdtech.test`. Al terminar, MUST borrar sus cuentas, sesiones, carritos, reservas, órdenes, comprobantes, notificaciones y el producto, aunque la suite haya fallado. MUST NOT alterar el stock ni el historial de los productos reales.

#### Scenario: Limpieza tras una corrida exitosa
- **WHEN** termina la suite y se ejecuta la limpieza
- **THEN** una consulta de solo lectura no encuentra cuentas ni productos de la corrida, y el stock de los productos reales es el mismo que antes

#### Scenario: Limpieza tras una falla
- **WHEN** la suite falla a mitad de la compra
- **THEN** la limpieza borra igual lo que la corrida alcanzó a crear

### Requirement: Sesión entre subdominios en varios navegadores
El registro, el inicio y el cierre de sesión en producción SHALL funcionar en al menos dos motores de navegador distintos (Chromium y Firefox), con la cookie de sesión de la API para `Domain=.xdtech.store` enviada desde `xdtech.store`.

#### Scenario: Sesión en Chromium y Firefox
- **WHEN** la suite corre en Chromium y en Firefox
- **THEN** en ambos la cabecera muestra la sesión después de iniciar sesión, las pantallas con sesión cargan los datos de la cuenta y, tras cerrar sesión, piden iniciar sesión de nuevo

### Requirement: Tareas programadas activas en producción
Los tres Cron Triggers SHALL estar registrados en el Worker de la API en producción, y cada uno MUST haberse ejecutado con resultado correcto en una ventana de observación. Los horarios son expiración cada minuto, reconciliación cada 5 minutos y limpieza diaria de sesiones.

#### Scenario: Ejecuciones observadas
- **WHEN** se observa el Worker de la API durante al menos 5 minutos y se revisa la última limpieza diaria
- **THEN** hay ejecuciones correctas de la expiración y de la reconciliación en la ventana, y una de la limpieza en las últimas 24 horas

### Requirement: Preparación de la demo
Antes de la demo SHALL poder ejecutarse un único comando que despierta Neon con una petición real a la API y confirma que la API, el frontend y sus dependencias responden. MUST informar el tiempo de cada comprobación y terminar con error si alguna falla después de los reintentos.

#### Scenario: Base dormida
- **WHEN** Neon está suspendida y se ejecuta el comando
- **THEN** la primera comprobación de dependencias puede tardar, el comando reintenta y termina en verde con los tiempos medidos

#### Scenario: Dependencia caída
- **WHEN** Postgres o el almacén de disponibilidad no responden tras los reintentos
- **THEN** el comando termina con error e indica qué dependencia falló

### Requirement: Límites y consumo confirmados antes de la demo
Antes de la demo, los límites vigentes de los planes gratuitos SHALL confirmarse en la documentación oficial y registrarse junto al consumo observado del proyecto. Abarcan Workers, Hyperdrive, Durable Objects y Neon. MUST indicarse qué recurso queda más cerca de su límite.

#### Scenario: Registro de límites
- **WHEN** se revisan los límites y el consumo antes de la demo
- **THEN** cada límite figura con su valor, la fecha de la consulta, la fuente y el consumo observado del proyecto

### Requirement: Plan de respaldo local
SHALL existir un procedimiento documentado y ensayado para presentar el sistema sin depender de producción. Levanta el backend con `wrangler dev` y Postgres en Docker, con datos de demostración, y el frontend apuntando a esa API.

#### Scenario: Ensayo del respaldo
- **WHEN** se sigue el procedimiento en una máquina con Docker
- **THEN** el catálogo, el armador, una compra y el panel funcionan en local sin conexión a Neon
