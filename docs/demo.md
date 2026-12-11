# Guion de la demo

Guion para la sustentación de xdtech.store. Son cuatro recorridos de unos 15 minutos en total, más un plan por si producción falla.

## 1. El día anterior

- [ ] **Límites de los planes gratuitos.** Revisa la tabla "Límites de la plataforma" del `README.md` contra las páginas oficiales que enlaza. Mira en particular el **cómputo de Neon**: al 2026-12-11 iban 63 de 100 CU-hours y el ritmo es de ~5,5 al día (se agotan hacia el 2026-12-17).
- [ ] **Cuentas de demostración en producción:**
  - **Administrador:** la tuya, creada con `semilla:admin`. Comprueba que entra al panel.
  - **Cliente:** regístrala hoy desde https://xdtech.store/registro (el registro admite 5 cuentas por hora desde una misma IP). Anota su correo y contraseña fuera del repositorio.
- [ ] **Respaldo local listo:** dependencias instaladas, imagen de Postgres descargada y el frontend compilado contra `localhost:8787` (sección "Plan de respaldo para la demo" del `README.md`). Para el recorrido de concurrencia en local, `k6` instalado.
- [ ] **Navegador:** sesión cerrada en xdtech.store y carrito vacío. Una segunda ventana con el panel de administrador ya abierto.

## 2. Antes de empezar (5 minutos antes)

1. **Despertar y verificar producción:**

   ```bash
   node scripts/preparar-demo.mjs
   ```

   Despierta Neon con `/health/ready` (hasta 5 intentos) y comprueba `/health/live`, el catálogo con productos, la portada y la redirección de `www`. Cada línea muestra su tiempo. Si termina con código 1, nombra la dependencia que falla: pasa a la sección 5.

2. **Control de limpieza:** confirma que no quedan datos de pruebas de humo en producción (requiere `DIRECT_URL` de Neon en la terminal):

   ```bash
   node tests/produccion/limpiar.ts
   ```

   Lo esperado es `humo: borrados 0 usuarios y 0 productos (todas las corridas); quedan 0 y 0`. Si borra algo, era un resto de una corrida anterior (solo toca cuentas `humo-%@xdtech.test` y productos de marca `humo`). Vuelve a vaciar `DIRECT_URL` después (`unset DIRECT_URL`).

## 3. Recorridos

Los nombres de pantalla y botón son los del `docs/manual.md`.

| # | Recorrido | Estimado | Ensayo real |
|---|---|---|---|
| 1 | Cliente completo | 4 min | _pendiente_ |
| 2 | Asistente de IA | 3 min | _pendiente_ |
| 3 | Escenario de concurrencia | 4 min | _pendiente_ |
| 4 | Panel administrativo | 4 min | _pendiente_ |

### Recorrido 1: cliente completo (4 min)

1. Inicio → **"Catálogo"**: filtra por **"Categoría"** y precio; abre un producto y muestra **"Especificaciones técnicas"**.
2. **"Ingresar"** con la cuenta de cliente.
3. **"Arma tu PC"**: elige procesador, placa, RAM, fuente y gabinete. Provoca una incompatibilidad a propósito (por ejemplo, una placa con otro socket) y muestra **"Incompatibilidades"** con su motivo; corrígela hasta **"Todo es compatible"**.
4. **"Guardar armado"** y luego **"Agregar al carrito"**.
5. **"Carrito"** → **"Iniciar compra"**: señala **"Stock reservado por"** (10 minutos).
6. **"Pagar"** con la tarjeta `4242 4242 4242 4242`, vencimiento futuro y CVV de 3 dígitos → comprobante.
7. **"Mis compras"** → **"Ver detalle"** y **"Ver comprobante"**.

**Mensaje:** el stock se reserva de forma atómica al iniciar la compra y el pago es idempotente; no se puede vender más de lo que hay.

### Recorrido 2: asistente de IA (3 min)

1. **"Armador IA"** con la sesión de cliente.
2. **"Presupuesto (S/)"** 4500, uso **Gaming**, **"Recomendar mi PC"**. Tarda ~15–20 s: aprovecha para explicar el flujo (preselección con stock → modelo → motor de reglas → reintento → respaldo).
3. Muestra la insignia **"Recomendada por IA"** y que la configuración es válida y con stock.
4. **"Editar en el armador"** para mostrar que la recomendación es un armado normal.

**Mensaje:** la IA solo recomienda; toda propuesta pasa por el motor de reglas y, si la IA falla, responde el respaldo determinístico (**"Recomendación de respaldo (sin IA)"**), nunca un error.

### Recorrido 3: escenario de concurrencia (4 min)

Muestra que 300 reservas simultáneas sobre 5 unidades dan exactamente 5.

**En vivo, en local** (recomendado: no toca producción). Con el respaldo local levantado y `DIRECT_URL` vacía:

```bash
node tests/k6/preparar.mjs http://localhost:8787 --escenario concurrencia
k6 run tests/k6/reserva_concurrente.js
node tests/k6/verificar.mjs
```

Señala en la salida de k6 los 5 `201` y 295 `409`, y en `verificar.mjs` las invariantes en verde (vendido ≤ stock, stock ≥ 0, Σ reservas activas ≤ stock) y la limpieza.

**Evidencia de producción:** abre `tests/k6/resultados/concurrencia-produccion-2026-12-11-00-24-02.json` y la sección de pruebas de carga de `docs/compatibilidad-cloudflare.md` (5 reservas, 295 sin stock, 0 inesperadas, contra producción).

**Mensaje:** el Durable Object `Inventario` atiende las reservas de una en una, con la misma atomicidad que Redis con Lua y sin una pieza externa.

### Recorrido 4: panel administrativo (4 min)

1. **"Panel"** con la cuenta de administrador → **"Productos y stock"**: **"Buscar productos"**, **"Editar"** un precio y **"Guardar cambios"**; muestra el precio nuevo en el catálogo público.
2. Cambia un **"Stock"** y **"Guardar stock"**.
3. **"Reglas"**: desactiva una regla (por ejemplo SOCKET), **"Guardar"**, y muestra en el armador que la incompatibilidad del recorrido 1 ya no aparece. Vuelve a activarla.
4. **"Reporte de ventas"** con el rango de hoy: la compra del recorrido 1 aparece en **"Total vendido"** y **"Productos más vendidos"**.
5. **"Reporte del asistente"**: la consulta del recorrido 2 en **"Consultas"** y **"Costo estimado"**.

**Mensaje:** las reglas se leen de la base en cada validación; un cambio aplica a la siguiente sin redeploy.

**Al terminar:** restaura el precio y el stock que cambiaste.

## 4. Puntos para las preguntas

- Arquitectura, pruebas, desviaciones y deuda técnica: `docs/informe-final.md`.
- Consumo frente a los límites gratuitos: tabla del `README.md`.
- RF-03 (recuperar acceso por correo) está **diferido con justificación**.

## 5. Si producción falla

**Señales:** `preparar-demo.mjs` termina con código 1, la portada no carga o la API responde 5xx.

1. Dilo en voz alta: "paso al plan de respaldo local, la misma aplicación sobre Postgres en Docker".
2. Levanta el respaldo con los comandos del `README.md` (sección "Plan de respaldo para la demo"). Ensayado el 2026-12-11: ~36 s con todo instalado.
3. Comprueba con `API_URL=http://localhost:8787 WEB_URL=http://localhost:3000 node scripts/preparar-demo.mjs`.
4. **Retoma en el mismo recorrido** en el que ibas, en http://localhost:3000:
   - **Cuentas:** usa el administrador local (`semilla:admin`) y registra un cliente local.
   - **Asistente:** en local responde con el respaldo (**"Recomendación de respaldo (sin IA)"**). Explícalo como la demostración del respaldo determinístico.
   - **Concurrencia:** el recorrido 3 ya corre en local; no cambia.
   - **Límites:** en local solo caben 5 registros por hora en total.

Si el fallo es de Neon por cuota (cómputo agotado), producción no vuelve hasta el siguiente periodo: sigue toda la demo en local.
