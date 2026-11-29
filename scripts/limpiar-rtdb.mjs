import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase, ref, update, remove } from 'firebase-admin/database';

const DIAS_RETENCION = 30;
const RAMAS = ['matches', 'buzanada_matches'];
const CAMPOS_AUDIO = ['dataUrl', 'audio', 'downloadURL'];
const modo = process.argv[2] ?? 'plan'; // plan | ejecutar
const ejecutar = modo === 'ejecutar';
if (modo !== 'plan' && modo !== 'ejecutar') {
  console.error('Uso: node scripts/limpiar-rtdb.mjs [plan|ejecutar]');
  process.exit(1);
}

// Las fechas de las notas se guardan como "2026-11-13T20-21-55-452Z".
function parsearFecha(fecha) {
  if (typeof fecha !== 'string') return null;
  const m = fecha.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/);
  if (m) {
    return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${m[7]}Z`);
  }
  const d = new Date(fecha);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function main() {
  const cuentaJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!cuentaJson) throw new Error('Falta FIREBASE_SERVICE_ACCOUNT.');
  const cuenta = JSON.parse(cuentaJson);
  const databaseURL =
    process.env.FIREBASE_DATABASE_URL ??
    `https://${cuenta.project_id}-default-rtdb.europe-west1.firebasedatabase.app`;
  const app = getApps()[0] ?? initializeApp({ credential: cert(cuenta), databaseURL });
  try {
    const db = getDatabase(app);
    const limite = Date.now() - DIAS_RETENCION * 24 * 60 * 60 * 1000;

    // 1. sharedVideos: borrado incondicional (puede haber vuelto a aparecer).
    console.log(ejecutar
      ? 'Borrando /sharedVideos…'
      : 'PLAN: si /sharedVideos existe, se borrará por completo.');
    if (ejecutar) await remove(ref(db, 'sharedVideos'));

    // 2. Audios con más de 30 días: quitar solo los campos base64, conservar metadatos.
    let notasRevisadas = 0;
    let notasALimpiar = 0;
    let bytes = 0;
    for (const rama of RAMAS) {
      const snap = await ref(db, rama).once('value');
      const partidos = snap.val();
      if (!partidos || typeof partidos !== 'object') continue;
      for (const [matchId, partido] of Object.entries(partidos)) {
        const audios = partido && partido.audios;
        if (!audios || typeof audios !== 'object') continue;
        for (const [audioId, nota] of Object.entries(audios)) {
          notasRevisadas += 1;
          const fecha = parsearFecha(nota && nota.fecha);
          if (!fecha || fecha.getTime() >= limite) continue;
          const presentes = CAMPOS_AUDIO.filter((k) => nota && typeof nota[k] === 'string' && nota[k].length > 0);
          if (presentes.length === 0) continue;
          notasALimpiar += 1;
          bytes += presentes.reduce((total, k) => total + nota[k].length, 0);
          if (ejecutar) {
            const borrado = {};
            for (const k of presentes) borrado[k] = null;
            await update(ref(db, `${rama}/${matchId}/audios/${audioId}`), borrado);
          }
        }
      }
    }

    console.log(
      `${ejecutar ? 'Ejecutado' : 'PLAN'}: ${notasRevisadas} nota(s) revisada(s), ` +
        `${notasALimpiar} con audio caducado (>${DIAS_RETENCION} días), ${bytes} bytes de base64 ` +
        `${ejecutar ? 'eliminados' : 'que se eliminarían'}.`,
    );
    if (!ejecutar) console.log('No se ha escrito nada. Para aplicar: node scripts/limpiar-rtdb.mjs ejecutar');
  } finally {
    await app.delete();
  }
}

const salvavidas = setTimeout(() => {
  console.error('Limpieza RTDB: forzando salida tras 180 s.');
  process.exit(process.exitCode ?? 0);
}, 180_000);
salvavidas.unref();

try {
  await main();
} catch (error) {
  console.error(`Limpieza RTDB: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
