// globalSetup de la prueba de humo de producción (design D2 del Sprint 7): crea un producto
// propio con 2 unidades (una por navegador) para no tocar el stock de los productos reales.
// Las cuentas las registra cada prueba por la interfaz.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { ARCHIVO_DATOS, entorno, type DatosCorrida } from './entorno.ts';

/** Unidades del producto de humo: una compra por navegador (Chromium y Firefox). */
export const UNIDADES_HUMO = 2;

export default async function preparar(): Promise<void> {
  const { bd: cadena } = entorno(); // falla antes de conectarse si falta algo
  const corrida = `humo-${Date.now()}`;
  const productoId = randomUUID();
  const productoNombre = `Fuente de prueba de humo ${corrida.slice(5)}`;

  const bd = new pg.Client({ connectionString: cadena, connectionTimeoutMillis: 30_000 });
  await bd.connect();
  try {
    await bd.query('BEGIN');
    const { rowCount } = await bd.query(
      `INSERT INTO productos (id, nombre, marca, categoria_id, tipo, precio, atributos, actualizado_en)
       SELECT $1, $2, 'humo', id, 'COMPONENTE', 199.00, '{"potenciaEntregadaW": 500}', now()
         FROM categorias WHERE codigo = 'FUENTE'`,
      [productoId, productoNombre],
    );
    if (rowCount !== 1) throw new Error('no existe la categoría FUENTE');
    await bd.query('INSERT INTO stock (id, producto_id, cantidad) VALUES ($1, $2, $3)', [
      randomUUID(),
      productoId,
      UNIDADES_HUMO,
    ]);
    await bd.query('COMMIT');
  } catch (error) {
    await bd.query('ROLLBACK');
    throw error;
  } finally {
    await bd.end();
  }

  const datos: DatosCorrida = { corrida, productoId, productoNombre };
  writeFileSync(ARCHIVO_DATOS, JSON.stringify(datos));
  console.log(`humo: corrida ${corrida}, producto ${productoId} con ${UNIDADES_HUMO} unidades`);
}
