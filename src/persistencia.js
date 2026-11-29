// Respaldo local de notas de voz cuando RTDB no está disponible (IndexedDB).
// Normalmente el audio se guarda en Realtime Database y `limpiar-rtdb.mjs`
// elimina su `dataUrl` a los 30 días. Estas copias locales también caducan.

const DB_NAME = 'analisis-audios';
const DB_VERSION = 1;
const STORE = 'audios';
export const DIAS_RETENCION_AUDIO = 30;

const abrirDB = () => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') {
    reject(new Error('IndexedDB no disponible'));
    return;
  }
  const req = indexedDB.open(DB_NAME, DB_VERSION);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error || new Error('No se pudo abrir IndexedDB'));
});

export const guardarAudioNota = async (id, dataUrl, fecha) => {
  if (!id || !dataUrl) return false;
  const db = await abrirDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id, dataUrl, fecha: fecha || null, creado: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  } finally {
    db.close();
  }
};

export const leerAudioNota = async (id) => {
  if (!id) return null;
  const db = await abrirDB();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
};

export const borrarAudioNota = async (id) => {
  if (!id) return;
  const db = await abrirDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

// Retención: cualquier audio con más de 30 días se elimina del navegador.
export const limpiarAudiosAntiguos = async (dias = DIAS_RETENCION_AUDIO) => {
  const db = await abrirDB();
  const limite = Date.now() - dias * 24 * 60 * 60 * 1000;
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const entry = cursor.value;
        const fecha = entry && entry.creado ? entry.creado : 0;
        if (!fecha || fecha < limite) cursor.delete();
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};
