import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const VERSION = 1;
const AAD = Buffer.from('analisis-rtdb-backup-v1');

/** Cifra un texto con AES-256-GCM y una clave derivada con scrypt. */
export function cifrar(texto, passphrase) {
  if (!passphrase) throw new Error('Falta la passphrase de cifrado.');
  const sal = randomBytes(16);
  const iv = randomBytes(12);
  const clave = scryptSync(passphrase, sal, 32);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  cifrador.setAAD(AAD);
  const datos = Buffer.concat([cifrador.update(Buffer.from(texto, 'utf8')), cifrador.final()]);
  return JSON.stringify({
    version: VERSION,
    salt: sal.toString('base64'),
    iv: iv.toString('base64'),
    tag: cifrador.getAuthTag().toString('base64'),
    datos: datos.toString('base64'),
  });
}

/** Descifra un archivo generado por cifrar(). Falla si la passphrase o el contenido cambiaron. */
export function descifrar(contenido, passphrase) {
  if (!passphrase) throw new Error('Falta la passphrase de descifrado.');
  const sobre = JSON.parse(contenido);
  if (sobre.version !== VERSION) throw new Error(`Versión de backup desconocida: ${sobre.version}`);
  const sal = Buffer.from(sobre.salt, 'base64');
  const iv = Buffer.from(sobre.iv, 'base64');
  const tag = Buffer.from(sobre.tag, 'base64');
  const clave = scryptSync(passphrase, sal, 32);
  const descifrador = createDecipheriv('aes-256-gcm', clave, iv);
  descifrador.setAAD(AAD);
  descifrador.setAuthTag(tag);
  try {
    return Buffer.concat([
      descifrador.update(Buffer.from(sobre.datos, 'base64')),
      descifrador.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('No se ha podido descifrar: passphrase incorrecta o backup modificado.');
  }
}

export function hashSha256(contenido) {
  return createHash('sha256').update(contenido).digest('hex');
}

/** Comparación de hashes a prueba de tiempo constante. */
export function hashesIguales(a, b) {
  const izquierda = Buffer.from(a, 'hex');
  const derecha = Buffer.from(b, 'hex');
  return izquierda.length === derecha.length && timingSafeEqual(izquierda, derecha);
}
