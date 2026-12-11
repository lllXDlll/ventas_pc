// Preparación de la demo (spec puesta-en-produccion, design D4 del Sprint 7). Despierta Neon
// con una petición real a la API y comprueba que la API, el frontend y sus dependencias
// responden. Solo lee: se puede ejecutar cuantas veces haga falta.
//
// Uso: node scripts/preparar-demo.mjs
//   API_URL y WEB_URL sobrescriben https://api.xdtech.store y https://xdtech.store.
//   Con un WEB_URL que no sea xdtech.store, se omite la comprobación de www.

const API = (process.env.API_URL ?? 'https://api.xdtech.store').replace(/\/$/, '');
const WEB = (process.env.WEB_URL ?? 'https://xdtech.store').replace(/\/$/, '');
const INTENTOS_READY = 5;
const ESPERA_MS = 5000;
const TIEMPO_LIMITE_MS = 15000;

let fallos = 0;

/** fetch con tiempo límite; devuelve la respuesta, o el error si no hubo respuesta. */
async function pedir(url, opciones = {}) {
  const inicio = performance.now();
  try {
    const res = await fetch(url, { ...opciones, signal: AbortSignal.timeout(TIEMPO_LIMITE_MS) });
    return { res, ms: Math.round(performance.now() - inicio) };
  } catch (error) {
    return { error, ms: Math.round(performance.now() - inicio) };
  }
}

function informar(ok, nombre, ms, detalle = '') {
  if (!ok) fallos++;
  console.log(`${ok ? '✓' : '✗'} ${nombre.padEnd(34)} ${String(ms).padStart(6)} ms  ${detalle}`);
}

// 1. Dependencias: la primera petición despierta Neon (puede tardar o fallar mientras arranca).
{
  let ultimo;
  for (let intento = 1; intento <= INTENTOS_READY; intento++) {
    const { res, error, ms } = await pedir(`${API}/health/ready`);
    const cuerpo = res ? await res.json().catch(() => ({})) : {};
    ultimo = { res, error, ms, cuerpo, intento };
    if (res?.status === 200) break;
    if (intento < INTENTOS_READY) await new Promise((r) => setTimeout(r, ESPERA_MS));
  }
  const { res, error, ms, cuerpo, intento } = ultimo;
  const caidas = Object.entries(cuerpo.dependencias ?? {})
    .filter(([, estado]) => estado !== 'ok')
    .map(([nombre]) => nombre);
  informar(
    res?.status === 200,
    'API /health/ready (Neon y almacén)',
    ms,
    res?.status === 200
      ? `intento ${intento}`
      : error
        ? `sin respuesta tras ${intento} intentos (${error.cause?.code ?? error.name})`
        : `${res.status} tras ${intento} intentos; falla: ${caidas.join(', ') || 'desconocida'}`,
  );
}

// 2. Resto de comprobaciones: rápidas, sin reintentos.
const comprobaciones = [
  ['API /health/live', `${API}/health/live`, (r) => r.status === 200],
  [
    'API /productos (catálogo)',
    `${API}/productos?porPagina=1`,
    async (r) => r.status === 200 && ((await r.json()).productos?.length ?? 0) > 0,
    'sin productos activos',
  ],
  ['Frontend', `${WEB}/`, (r) => r.status === 200],
];
if (WEB === 'https://xdtech.store') {
  comprobaciones.push([
    'www redirige al dominio principal',
    'https://www.xdtech.store/',
    (r) => r.status === 308 && r.headers.get('location')?.startsWith(WEB),
    'sin redirección 308',
    { redirect: 'manual' },
  ]);
}
for (const [nombre, url, valida, motivo = 'respuesta inesperada', opciones] of comprobaciones) {
  const { res, error, ms } = await pedir(url, opciones);
  const ok = res ? await valida(res) : false;
  informar(
    ok,
    nombre,
    ms,
    ok
      ? ''
      : error
        ? `sin respuesta (${error.cause?.code ?? error.name})`
        : `${res.status}: ${motivo}`,
  );
}

console.log(fallos ? `\n${fallos} comprobación(es) fallaron.` : '\nTodo listo para la demo.');
process.exit(fallos ? 1 : 0);
