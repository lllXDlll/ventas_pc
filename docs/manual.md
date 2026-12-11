# Manual de uso: xdtech.store

Manual breve para clientes y administradores de https://xdtech.store. Los nombres entre comillas son los que muestra la aplicación.

## Cliente

### Crear una cuenta e ingresar

1. Arriba a la derecha, pulsa **"Crear cuenta"**.
2. Escribe tu **"Correo"** y una **"Contraseña (8 caracteres o más)"** y pulsa **"Crear cuenta"**.
3. Aparece el aviso de que la cuenta está lista. Pulsa **"Ingresar"**, escribe tu correo y contraseña y pulsa **"Ingresar"**.

Tu correo aparece en la cabecera. Desde ese menú llegas a **"Mis compras"**, **"Mis configuraciones"** y **"Cerrar sesión"**.

> Si olvidas tu contraseña, por ahora no hay recuperación por correo: crea una cuenta nueva.

### Navegar el catálogo

1. Entra en **"Catálogo"** desde la cabecera o el inicio.
2. En **"Filtros"** elige **"Categoría"**, marca, **"Precio mínimo"** y **"Precio máximo"**, y pulsa **"Filtrar"**. Con **"Ordenar por"** cambias el orden.
3. Pulsa un producto para ver su detalle y sus **"Especificaciones técnicas"**.
4. Con **"Añadir al carrito"** lo agregas. Si dice **"Por ahora no hay unidades disponibles."**, no tiene stock.

### Armar una PC

1. Entra en **"Arma tu PC"** (acceso rápido de la cabecera).
2. Para cada categoría pulsa **"Elegir"** en el componente que quieras. Con **"Quitar una"** y **"Agregar una"** cambias las cantidades.
3. **"Tu armado"** muestra el **"Total"** y la compatibilidad. Si todo encaja dice **"Todo es compatible"**; si no, **"Incompatibilidades"** lista cada problema con su motivo.
4. Pulsa **"Guardar armado"** para guardarlo en **"Mis configuraciones"**, o **"Agregar al carrito"** para comprarlo.

### Pedir una recomendación al asistente

1. Entra en **"Armador IA"** (acceso rápido de la cabecera). Necesitas haber ingresado.
2. Escribe tu **"Presupuesto (S/)"** y responde **"¿Para qué la vas a usar?"**: Gaming, Diseño, Oficina, Estudio u Otro.
3. Pulsa **"Recomendar mi PC"**. Mientras arma la propuesta muestra **"Armando tu PC…"** (puede tardar unos 20 segundos).
4. La recomendación indica su origen: **"Recomendada por IA"** o **"Recomendación de respaldo (sin IA)"** si la IA no respondió. En ambos casos el motor de reglas la validó.
5. Pulsa **"Agregar al carrito"** o **"Editar en el armador"** para cambiar componentes.

Hay un límite de consultas por día por cuenta.

### Comprar

1. Abre el **"Carrito"** desde la cabecera. Revisa los productos y el **"Resumen"**.
2. Pulsa **"Iniciar compra"**. La tienda reserva el stock por 10 minutos y muestra **"Stock reservado por"** con el tiempo restante.
3. Pulsa **"Pagar"**. En **"Pago"** escribe los datos de la tarjeta de prueba: número `4242 4242 4242 4242`, cualquier vencimiento futuro, un CVV de 3 dígitos y el nombre **"Como figura en la tarjeta"**.
4. Pulsa **"Pagar"**. Verás **"¡Gracias por tu compra! Tu pago fue aprobado."** y el **"Comprobante de compra"**, que puedes **"Imprimir"**.

Si la reserva vence antes de pagar, aparece **"Tu reserva expiró y el stock volvió a estar disponible."** con el botón **"Reservar de nuevo"**. Con **"Cancelar reserva"** la liberas antes de tiempo. Si otro cliente se llevó el último stock, el carrito marca **"Sin stock suficiente"**.

### Consultar el historial

1. En el menú de tu cuenta, entra en **"Mis compras"**. La tabla muestra **"Fecha"**, **"Comprobante"**, **"Productos"**, **"Estado"** (**"Pagada"**) y **"Total"**.
2. **"Ver detalle"** abre la compra y **"Ver comprobante"** el comprobante.
3. En **"Mis configuraciones"** están tus armados guardados, con su estado (**"Compatible"** o **"Incompatible"**). **"Abrir en el armador"** los recupera.

La campana de **"Notificaciones"** avisa, por ejemplo, si un producto faltó al reservar.

## Administrador

Ingresa con una cuenta de administrador: la aplicación te lleva al panel. En cualquier momento llegas desde **"Panel"** en el menú de tu cuenta. El menú de **"Administración"** tiene **"Productos y stock"**, **"Reglas"**, **"Reporte de ventas"** y **"Reporte del asistente"**.

### Gestionar el catálogo

1. Entra en **"Productos y stock"** (**"Panel de catálogo"**).
2. **"Buscar productos"** filtra por nombre o marca, y **"Filtrar por categoría"** por categoría.
3. Para crear uno, pulsa **"Nuevo producto"** y completa **"Nombre"**, **"Marca"**, **"Categoría"**, **"Precio (S/)"**, **"Stock inicial"** y los **"Datos técnicos"** que pida la categoría. Pulsa **"Crear producto"**.
4. Para cambiarlo, pulsa **"Editar"** en su fila, cambia los datos y pulsa **"Guardar cambios"**. Desmarca **"Activo (visible en el catálogo)"** para ocultarlo.
5. La imagen se sube después de crear el producto: en **"Editar producto"**, **"Subir imagen"** (JPEG, PNG o WebP, hasta 2 MB). Luego puedes **"Reemplazar imagen"** o **"Quitar imagen"**.

Los cambios se ven en el catálogo público en la siguiente consulta.

### Ajustar el stock

1. En la tabla **"Productos del catálogo"**, cambia el número de la columna **"Stock"**.
2. Pulsa **"Guardar stock"**.

Si otra persona cambió el stock mientras tanto, el panel avisa del conflicto y muestra la cantidad vigente: revísala y vuelve a guardar.

### Activar o desactivar una regla de compatibilidad

1. Entra en **"Reglas"** (**"Reglas de compatibilidad"**).
2. Marca o desmarca **"Activa"** en la regla y, si tiene parámetros, cambia sus valores.
3. Pulsa **"Guardar"**.

El cambio aplica a la **siguiente validación** del armador, del asistente y del carrito, sin esperar ni reiniciar nada.

### Ver los reportes

1. Entra en **"Reporte de ventas"** o **"Reporte del asistente"**.
2. En **"Rango de fechas"** elige **"Desde"** y **"Hasta"** y pulsa **"Aplicar"**. Las fechas usan la hora de Lima.
3. **Ventas:** **"Total vendido"**, **"Órdenes"**, **"Ticket promedio"**, **"Ventas por día"** y **"Productos más vendidos"**.
4. **Asistente:** **"Consultas"**, **"Con respaldo"**, **"Latencia promedio"**, **"Costo estimado"**, **"Consultas por uso previsto"** y **"Motivos de respaldo"**.

Cada gráfico tiene debajo **"Ver los datos del gráfico"** con la misma información en tabla.
