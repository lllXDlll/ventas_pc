// Prueba de humo de escritura en producción (spec puesta-en-produccion, design D3 del
// Sprint 7). Por navegador: registro, inicio de sesión (con la cookie de Domain=.xdtech.store
// viajando a api.), compra del producto de humo, asistente y cierre de sesión. Se lanza con
// playwright.produccion.config.ts; los datos los crea preparar.ts y los borra limpiar.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { CONTRASENA, ingresar, registrar } from '../e2e/datos';
import {
  ARCHIVO_DATOS,
  correoHumo,
  DIR_RESULTADOS,
  entorno,
  type DatosCorrida,
} from './entorno.ts';

const APROBADA = '4242 4242 4242 4242';

interface Resumen {
  navegador: string;
  version: string;
  pasos: string[];
  comprobante?: string;
  recomendacion?: 'IA' | 'respaldo';
  duracionMs?: number;
}

/** Resumen de la corrida en tests/produccion/resultados/<corrida>.json (sin cookies). */
function guardarResumen(corrida: string, resumen: Resumen) {
  mkdirSync(DIR_RESULTADOS, { recursive: true });
  const archivo = join(DIR_RESULTADOS, `${corrida}.json`);
  const previo = existsSync(archivo)
    ? (JSON.parse(readFileSync(archivo, 'utf8')) as { navegadores: Resumen[] })
    : { navegadores: [] };
  const navegadores = [
    ...previo.navegadores.filter((n) => n.navegador !== resumen.navegador),
    resumen,
  ];
  writeFileSync(
    archivo,
    `${JSON.stringify({ corrida, fecha: new Date().toISOString(), url: entorno().web, navegadores }, null, 2)}\n`,
  );
}

/** GET /auth/me desde la página: prueba que la cookie de sesión viaja a la API. */
const sesionDesdeLaPagina = (page: Page, api: string) =>
  page.evaluate(async (url) => {
    const r = await fetch(`${url}/auth/me`, { credentials: 'include' });
    return {
      estado: r.status,
      correo: r.ok ? ((await r.json()) as { correo: string }).correo : '',
    };
  }, api);

test('registro, sesión, compra, asistente y cierre de sesión', async ({ page, browser }, info) => {
  const { api } = entorno();
  const datos = JSON.parse(readFileSync(ARCHIVO_DATOS, 'utf8')) as DatosCorrida;
  const navegador = info.project.name;
  const correo = correoHumo(datos.corrida, navegador);
  const resumen: Resumen = { navegador, version: browser.version(), pasos: [] };
  const inicio = Date.now();
  const cabecera = page.getByRole('banner');

  try {
    await test.step('registro', async () => {
      await registrar(page, correo, CONTRASENA);
      await expect(page.getByText(`La cuenta ${correo} está lista`)).toBeVisible();
      resumen.pasos.push('registro');
    });

    await test.step('inicio de sesión con la cookie entre subdominios', async () => {
      await ingresar(page, correo, CONTRASENA);
      await expect(cabecera.getByText(correo)).toBeVisible();
      expect(await sesionDesdeLaPagina(page, api)).toEqual({ estado: 200, correo });
      resumen.pasos.push('inicio de sesión');
    });

    await test.step('compra del producto de humo', async () => {
      await page.goto(`/catalogo/${datos.productoId}`);
      await page.waitForLoadState('networkidle');
      await page
        .getByRole('button', { name: `Añadir al carrito: ${datos.productoNombre}` })
        .click();
      await expect(
        page.getByRole('button', { name: `Añadido al carrito: ${datos.productoNombre}` }),
      ).toBeVisible();

      await page.goto('/carrito');
      await page
        .getByRole('complementary', { name: 'Resumen del carrito' })
        .getByRole('button', { name: 'Iniciar compra' })
        .click();
      const reserva = page.getByRole('region', { name: 'Tu reserva' });
      await expect(reserva.getByLabel('Tiempo restante')).toBeVisible();
      await reserva.getByRole('link', { name: 'Pagar' }).click();
      await expect(page).toHaveURL(/\/pago$/);
      await page.waitForLoadState('networkidle');

      const form = page.getByRole('form', { name: 'Datos de pago' });
      await form.getByLabel('Número de tarjeta').fill(APROBADA);
      await form.getByLabel('Vencimiento (MM/AA)').fill('12/30');
      await form.getByLabel('CVV').fill('123');
      await form.getByLabel('Titular').fill('Prueba de humo');
      await form.getByRole('button', { name: 'Pagar' }).click();

      const comprobante = page.getByRole('article', { name: /^Comprobante XD-\d{6,}$/ });
      await expect(comprobante).toBeVisible();
      await expect(comprobante).toContainText(datos.productoNombre);
      resumen.comprobante = (await comprobante.getAttribute('aria-label'))!.replace(
        'Comprobante ',
        '',
      );

      await cabecera.getByRole('link', { name: 'Mis compras' }).click();
      await expect(page.getByRole('table', { name: 'Mis compras' })).toContainText(
        resumen.comprobante,
      );
      resumen.pasos.push('compra');
    });

    await test.step('asistente', async () => {
      await page.goto('/asistente');
      const form = page.getByRole('form', { name: 'Pedir una recomendación' });
      await expect(form).toBeVisible();
      await page.waitForLoadState('networkidle');
      await form.getByLabel('Presupuesto (S/)').fill('6000');
      await form.getByRole('radio', { name: /^Gaming/ }).check();
      await form.getByRole('button', { name: 'Recomendar mi PC' }).click();

      // La IA real o el respaldo determinístico: los dos son una respuesta válida (spec asistente).
      const r = page.getByRole('region', { name: 'Recomendación' });
      const insignia = r
        .getByText(/Recomendada por IA|Recomendación de respaldo \(sin IA\)/)
        .first();
      await expect(insignia).toBeVisible({ timeout: 60_000 });
      await expect(
        r.getByRole('list', { name: 'Componentes recomendados' }).getByRole('listitem').first(),
      ).toBeVisible();
      resumen.recomendacion =
        (await insignia.textContent())?.trim() === 'Recomendada por IA' ? 'IA' : 'respaldo';
      resumen.pasos.push('asistente');
    });

    await test.step('cierre de sesión', async () => {
      await cabecera.getByRole('button', { name: 'Cerrar sesión' }).click();
      await expect(cabecera.getByRole('link', { name: 'Ingresar' })).toBeVisible();
      expect((await sesionDesdeLaPagina(page, api)).estado).toBe(401);
      await page.goto('/cuenta/compras');
      await expect(page).toHaveURL(/\/ingresar\?volver=%2Fcuenta%2Fcompras$/);
      resumen.pasos.push('cierre de sesión');
    });
  } finally {
    resumen.duracionMs = Date.now() - inicio;
    guardarResumen(datos.corrida, resumen);
  }
});
