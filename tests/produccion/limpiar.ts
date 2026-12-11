// Limpieza de la prueba de humo de producción (spec puesta-en-produccion, design D2 del
// Sprint 7). Corre como globalTeardown aunque la suite falle, y también se ejecuta sola:
//
//   node tests/produccion/limpiar.ts                    corrida de datos.json, o todo humo-%
//   node tests/produccion/limpiar.ts --corrida <id>     solo esa corrida
//   (DIRECT_URL obligatoria)
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { borrarCorrida } from '../compartido/limpieza.mjs';
import { ARCHIVO_DATOS, type DatosCorrida } from './entorno.ts';

interface Restos {
  usuarios: number;
  productos: number;
}

export async function limpiarCorrida(cadena: string, corrida?: string): Promise<Restos> {
  const datos: DatosCorrida | undefined = existsSync(ARCHIVO_DATOS)
    ? (JSON.parse(readFileSync(ARCHIVO_DATOS, 'utf8')) as DatosCorrida)
    : undefined;
  const id = corrida ?? datos?.corrida;
  const bd = new pg.Client({ connectionString: cadena, connectionTimeoutMillis: 30_000 });
  await bd.connect();
  try {
    // Sin id de corrida: todo lo que dejó cualquier corrida de humo (cuentas humo-% y
    // productos de marca 'humo').
    const patronCorreo = id ? `${id}-%` : 'humo-%@xdtech.test';
    const productos = id
      ? [datos?.corrida === id ? datos.productoId : undefined].filter((p): p is string => !!p)
      : (await bd.query<{ id: string }>(`SELECT id FROM productos WHERE marca = 'humo'`)).rows.map(
          (r) => r.id,
        );
    if (id && !productos.length) {
      const r = await bd.query<{ id: string }>(
        `SELECT id FROM productos WHERE marca = 'humo' AND nombre LIKE $1`,
        [`%${id.slice(5)}`],
      );
      productos.push(...r.rows.map((p) => p.id));
    }
    const borrado = await borrarCorrida(bd, { patronCorreo, productoIds: productos });

    // Comprobación de solo lectura de que no quedó nada de la corrida.
    const { rows } = await bd.query<Restos>(
      `SELECT (SELECT count(*) FROM usuarios WHERE correo LIKE $1)::int AS usuarios,
              (SELECT count(*) FROM productos WHERE id = ANY($2::uuid[]))::int AS productos`,
      [patronCorreo, productos],
    );
    console.log(
      `humo: borrados ${borrado.usuarios} usuarios y ${borrado.productos} productos (${id ?? 'todas las corridas'}); quedan ${rows[0].usuarios} y ${rows[0].productos}`,
    );
    if (!corrida || corrida === datos?.corrida) rmSync(ARCHIVO_DATOS, { force: true });
    return rows[0];
  } finally {
    await bd.end();
  }
}

/** globalTeardown: si la preparación no llegó a crear datos, no hay nada que limpiar. */
export default async function limpiar(): Promise<void> {
  const cadena = process.env.DIRECT_URL;
  if (!cadena || !existsSync(ARCHIVO_DATOS)) return;
  const restos = await limpiarCorrida(cadena);
  if (restos.usuarios || restos.productos) throw new Error('la limpieza dejó datos de la corrida');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cadena = process.env.DIRECT_URL;
  if (!cadena) {
    console.error('Falta DIRECT_URL');
    process.exit(2);
  }
  const pos = process.argv.indexOf('--corrida');
  const restos = await limpiarCorrida(cadena, pos >= 0 ? process.argv[pos + 1] : undefined);
  process.exit(restos.usuarios || restos.productos ? 1 : 0);
}
