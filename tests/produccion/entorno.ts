// Entorno de la prueba de humo de producción (spec puesta-en-produccion, design D1 y D2 del
// Sprint 7). Sin E2E_URL y DIRECT_URL no se hace ninguna petición: la suite escribe en la base.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const URL_PRODUCCION = 'https://xdtech.store';
export const API_PRODUCCION = 'https://api.xdtech.store';

/** Datos de la corrida (id y producto de humo): ignorado por Git, sin cookies ni contraseñas. */
export const ARCHIVO_DATOS = join(dirname(fileURLToPath(import.meta.url)), 'datos.json');
export const DIR_RESULTADOS = join(dirname(fileURLToPath(import.meta.url)), 'resultados');

export interface DatosCorrida {
  corrida: string;
  productoId: string;
  productoNombre: string;
}

/** Correo de la cuenta de un navegador en una corrida. */
export const correoHumo = (corrida: string, navegador: string) =>
  `${corrida}-${navegador}@xdtech.test`;

/**
 * Comprueba las variables antes de cualquier petición. Fuera de producción exige
 * HUMO_PERMITIR_OTRA_URL=1 (solo para probar la suite en local).
 */
export function entorno(): { web: string; api: string; bd: string } {
  const web = process.env.E2E_URL?.replace(/\/$/, '');
  const bd = process.env.DIRECT_URL;
  const faltan = [!web && 'E2E_URL', !bd && 'DIRECT_URL'].filter(Boolean);
  if (faltan.length || !web || !bd) {
    throw new Error(
      `Faltan ${faltan.join(' y ')}: la prueba de humo de producción no hace ninguna petición sin ellas.`,
    );
  }
  if (web !== URL_PRODUCCION && process.env.HUMO_PERMITIR_OTRA_URL !== '1') {
    throw new Error(
      `E2E_URL es ${web}, no ${URL_PRODUCCION}. Para otra URL, define HUMO_PERMITIR_OTRA_URL=1.`,
    );
  }
  const api =
    process.env.E2E_API_URL ?? (web === URL_PRODUCCION ? API_PRODUCCION : 'http://localhost:8787');
  return { web, api, bd };
}
