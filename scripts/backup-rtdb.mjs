import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { cifrar, descifrar, hashSha256, hashesIguales } from './cifrado.mjs';

const DESTINO = 'backups/rtdb';
// sharedVideos se excluye a propósito: era un nodo con vídeos en base64 que ya
// se eliminó. Incluirlo superaría el límite de 100 MB por archivo de Git.
const RAMAS = ['matches', 'buzanada_matches', 'cadetesPlayers', 'cadetesByMatch', 'matchData'];
const modo = process.argv[2] ?? 'exportar';

async function escribir(ruta, contenido) {
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(ruta, contenido, 'utf8');
}

function passphrase() {
  const valor = process.env.BACKUP_PASSPHRASE;
  if (!valor) throw new Error('Falta BACKUP_PASSPHRASE.');
  return valor;
}

async function verificar(ruta) {
  const cifrado = await readFile(ruta, 'utf8');
  const rutaHash = `${ruta.replace(/\.enc\.json$/, '')}.sha256`;
  let hashGuardado = null;
  try {
    hashGuardado = (await readFile(rutaHash, 'utf8')).trim();
  } catch {
    // Sin hash no es error: puede ser un backup antiguo.
  }
  if (hashGuardado && !hashesIguales(hashGuardado, hashSha256(cifrado))) {
    throw new Error(`El hash de ${ruta} no coincide; el archivo pudo haberse modificado.`);
  }
  const json = JSON.parse(descifrar(cifrado, passphrase()));
  const ramas = Object.keys(json).length;
  if (ramas === 0) throw new Error('El backup descifrado está vacío.');
  console.log(`Verificado ${ruta}: ${ramas} rama(s), hash ${hashSha256(cifrado).slice(0, 12)}…`);
}

async function exportar() {
  const cuentaJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!cuentaJson) throw new Error('Falta FIREBASE_SERVICE_ACCOUNT.');
  const cuenta = JSON.parse(cuentaJson);
  const databaseURL =
    process.env.FIREBASE_DATABASE_URL ??
    `https://${cuenta.project_id}-default-rtdb.europe-west1.firebasedatabase.app`;
  const app = getApps()[0] ?? initializeApp({ credential: cert(cuenta), databaseURL });
  try {
    const instantes = new Date().toISOString();
    const db = getDatabase(app);
    const datos = {};
    for (const rama of RAMAS) {
      const valor = (await db.ref(rama).once('value')).val();
      if (valor !== null) datos[rama] = valor;
    }
    const ramas = Object.keys(datos).length;
    if (ramas === 0) {
      throw new Error('RTDB devolvió un árbol vacío; se conserva el backup anterior.');
    }
    const json = JSON.stringify(datos);
    const cifrado = cifrar(json, passphrase());
    if (descifrar(cifrado, passphrase()) !== json) {
      throw new Error('La verificación de ida y vuelta del cifrado ha fallado.');
    }
    const hash = hashSha256(cifrado);
    const dia = instantes.slice(0, 10);
    const mes = instantes.slice(0, 7);

    await escribir(join(DESTINO, 'ultimo.enc.json'), cifrado);
    await escribir(join(DESTINO, 'ultimo.sha256'), `${hash}\n`);
    await escribir(join(DESTINO, 'mensual', `${mes}.enc.json`), cifrado);
    await escribir(join(DESTINO, 'mensual', `${mes}.sha256`), `${hash}\n`);

    console.log(
      `Backup ${dia}: ${ramas} rama(s), ${Buffer.byteLength(json)} bytes en claro, ` +
        `${Buffer.byteLength(cifrado)} bytes cifrados, sha256 ${hash.slice(0, 12)}… ` +
        '(sharedVideos excluido).',
    );
  } finally {
    // Admin SDK deja la conexión RTDB abierta: sin esto Node no termina.
    await app.delete();
  }
}

const salvavidas = setTimeout(() => {
  console.error('Backup RTDB: forzando salida tras 180 s.');
  process.exit(process.exitCode ?? 0);
}, 180_000);
salvavidas.unref();

try {
  if (modo === 'exportar') await exportar();
  else if (modo === 'verificar') await verificar(process.argv[3] ?? join(DESTINO, 'ultimo.enc.json'));
  else throw new Error(`Modo desconocido: ${modo}. Usa exportar o verificar.`);
} catch (error) {
  console.error(`Backup RTDB: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
