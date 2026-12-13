const fs = require('fs');
const p = 'src/App.jsx';
const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);

function findButtonStart(idx) {
  for (let i = idx; i >= 0; i--) {
    if (lines[i].trim() === '<button') return i;
  }
  return -1;
}
function findButtonEnd(idx) {
  for (let i = idx; i < lines.length; i++) {
    if (lines[i].trim() === '</button>') return i;
  }
  return -1;
}

// find onClick lines
let centroDerIdx = lines.findIndex(l => l.includes("if (logAction('CENTRO DERECHA'))"));
let cornerIzqIdx = lines.findIndex(l => l.includes("if (logAction('CORNER IZQUIERDA'))"));
let faltaDerIdx = lines.findIndex(l => l.includes("if (logAction('FALTA DERECHA'))"));

console.log('centroDerIdx', centroDerIdx, 'cornerIzqIdx', cornerIzqIdx, 'faltaDerIdx', faltaDerIdx);

const centroDerStart = findButtonStart(centroDerIdx);
const cornerIzqStart = findButtonStart(cornerIzqIdx);
// block = from centroDerStart to line before cornerIzqStart
const blockLines = lines.slice(centroDerStart, cornerIzqStart);
// remove
const rest = lines.slice(0, centroDerStart).concat(lines.slice(cornerIzqStart));
// insertion point: before faltaDer button
const faltaDerStart = rest.findIndex(l => l.includes("if (logAction('FALTA DERECHA'))"));
const insertAt = findButtonStartInArr(rest, faltaDerStart);
function findButtonStartInArr(arr, idx) {
  for (let i = idx; i >= 0; i--) if (arr[i].trim() === '<button') return i;
  return -1;
}
const insertIndex = findButtonStartInArr(rest, faltaDerStart);
const newLines = rest.slice(0, insertIndex).concat(blockLines, rest.slice(insertIndex));
fs.writeFileSync(p, newLines.join('\n'), 'utf8');
console.log('done');
PY