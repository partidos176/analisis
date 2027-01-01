// Tramos de la hoja DATOS. Los minutos son relativos al inicio de cada parte
// y son inclusivos: 0-15 = minuto 0 al 15, 16-30 = minuto 16 al 30, etc.
export const PERIODOS_DATOS = [
  { id: 'todos', label: 'TODOS' },
  { id: '0-15', label: '0-15' },
  { id: '16-30', label: '16-30' },
  { id: '31-fin1', label: '31-FIN 1ª PARTE' },
  { id: '2-60', label: 'INICIO 2ª PARTE - 60' },
  { id: '61-75', label: '61-75' },
  { id: '76-fin2', label: '76-FIN 2ª PARTE' },
];

export const parseTimeSegundos = (str) => {
  const p = String(str || '0:0').split(':').map(Number);
  return (p[0] || 0) * 60 + (p[1] || 0);
};

// El reloj principal del partido es acumulado: no se reinicia al empezar la
// 2ª parte. Por eso necesitamos el segundo absoluto de INICIO 2ª PARTE para
// saber a qué parte pertenece cada entrada y desde dónde contar sus minutos.
export const limitesPartesDatos = (periodos = [], log = []) => {
  const p1 = (periodos || []).find(p => p && p.start && p.start.name === '1ª PARTE');
  const p2 = (periodos || []).find(p => p && p.start && p.start.name === '2ª PARTE');
  const inicio1 = p1 ? parseTimeSegundos(p1.start.time) : 0;
  let inicio2 = p2 ? parseTimeSegundos(p2.start.time) : null;
  if (inicio2 === null) {
    const marcado = (log || []).find(e => e && e.periodo === '2ª PARTE' && e.time);
    if (marcado) inicio2 = parseTimeSegundos(marcado.time);
  }
  return { inicio1, inicio2 };
};

export const entryEnPeriodoDatos = (entry, periodoId, { inicio1, inicio2 }) => {
  if (periodoId === 'todos') return true;
  if (!entry || !entry.time) return false;
  const t = parseTimeSegundos(entry.time);
  const segundaParte = inicio2 !== null ? t >= inicio2 : entry.periodo === '2ª PARTE';
  const rel = Math.floor((t - (segundaParte ? (inicio2 ?? 0) : inicio1)) / 60);
  if (rel < 0) return false;
  switch (periodoId) {
    case '0-15': return !segundaParte && rel <= 15;
    case '16-30': return !segundaParte && rel >= 16 && rel <= 30;
    case '31-fin1': return !segundaParte && rel >= 31;
    case '2-60': return segundaParte && rel <= 15;
    case '61-75': return segundaParte && rel >= 16 && rel <= 30;
    case '76-fin2': return segundaParte && rel >= 31;
    default: return true;
  }
};
