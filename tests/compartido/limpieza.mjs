// Borrado de los datos de una corrida de prueba contra Postgres, compartido por k6
// (tests/k6/verificar.mjs) y la prueba de humo de producción (tests/produccion/limpiar.ts).
// Design D2 del Sprint 7: mismo orden de borrado que el Sprint 6.

/**
 * Borra, en una transacción, todo lo creado por las cuentas cuyo correo coincide con
 * `patronCorreo` (patrón LIKE) y los productos indicados. Comprobantes, órdenes y reservas
 * se borran a mano porque no caen en cascada con el usuario. Sesiones, carritos,
 * configuraciones, notificaciones y uso del asistente sí caen en cascada.
 * Los productos van al final: sus ítems de orden, reserva y configuración ya no existen.
 *
 * @param {import('pg').Client} bd
 * @param {{ patronCorreo: string, productoIds?: string[] }} corrida
 * @returns {Promise<{ usuarios: number, productos: number }>}
 */
export async function borrarCorrida(bd, { patronCorreo, productoIds = [] }) {
  if (!patronCorreo || !patronCorreo.includes('%') || patronCorreo.length < 6) {
    throw new Error(`patrón de correo demasiado amplio: ${patronCorreo}`);
  }
  const usuarios = `SELECT id FROM usuarios WHERE correo LIKE $1`;
  const patron = [patronCorreo];
  await bd.query('BEGIN');
  try {
    await bd.query(
      `DELETE FROM comprobantes WHERE orden_id IN (SELECT id FROM ordenes WHERE usuario_id IN (${usuarios}))`,
      patron,
    );
    await bd.query(`DELETE FROM ordenes WHERE usuario_id IN (${usuarios})`, patron);
    await bd.query(`DELETE FROM reservas WHERE usuario_id IN (${usuarios})`, patron);
    const u = await bd.query(`DELETE FROM usuarios WHERE correo LIKE $1`, patron);
    const p = productoIds.length
      ? await bd.query('DELETE FROM productos WHERE id = ANY($1::uuid[])', [productoIds])
      : { rowCount: 0 };
    await bd.query('COMMIT');
    return { usuarios: u.rowCount, productos: p.rowCount };
  } catch (error) {
    await bd.query('ROLLBACK');
    throw error;
  }
}
