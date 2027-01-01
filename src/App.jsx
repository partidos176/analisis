import React, { useState, useEffect, useRef, useMemo } from 'react';
import { auth, db, onAuthStateChanged, signOut, ref, set, push, onValue, update, remove, get } from './firebase';
import { guardarAudioNota, borrarAudioNota, limpiarAudiosAntiguos, DIAS_RETENCION_AUDIO } from './persistencia';
import Login from './components/Login';
import html2canvas from 'html2canvas';
import { loadFFmpeg, cutVideoSingle, cutVideoMultiple, isBrowserCutSupported } from './ffmpegCut';
import { compositeVideoWithOverlay } from './compositeVideo';
import { PERIODOS_DATOS, limitesPartesDatos, entryEnPeriodoDatos } from './datosPeriodos';
import descargaImg from './descarga.png';
import cardenesImg from './jugadores/cardenes.jpg';
import ancorImg from './jugadores/ancor.jpg';
import cardonaImg from './jugadores/cardona.jpg';
import daniImg from './jugadores/dani.jpg';
import davidImg from './jugadores/david.jpg';
import diegoImg from './jugadores/diego.jpg';
import emilianoImg from './jugadores/emiliano.jpg';
import hectorImg from './jugadores/hector.jpg';
import jonasImg from './jugadores/jonas.jpg';
import juandaImg from './jugadores/juanda.jpg';
import kevinImg from './jugadores/kevin.jpg';
import lucasImg from './jugadores/lucas.jpg';
import lramirezImg from './jugadores/lramirez.jpg';
import oscarImg from './jugadores/oscar.jpg';
import raveloImg from './jugadores/ravelo.jpg';
import santanaImg from './jugadores/santana.jpg';
import santosImg from './jugadores/santos.jpg';
import nuhaImg from './jugadores/nuha.jpg';
import saulImg from './jugadores/saul.jpg';
import lorenImg from './jugadores/loren.jpg';
import oriolImg from './jugadores/oriol.jpg';
import samuelImg from './jugadores/samuel.jpg';
import bonillaImg from './jugadores/bonilla.png';
import lucasSanchezImg from './jugadores/lucas_sanchez.jpg';
import campoRefImg from './jugadores/campo_ref.jpg';
import devianImg from './jugadores/devian.png';
import denissonImg from './jugadores/denisson.png';
import braisImg from './jugadores/brais.png';
import acoidanImg from './jugadores/acoidan.png';
import jousepImg from './jugadores/jousep.png';
import alvaroImg from './jugadores/alvaro.png';
import { PieChart, Pie, Cell, Tooltip, Legend, LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Label } from 'recharts';
import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';

// Gol a favor del Tenerife: los del rival van en golesRivalList, pero la
// hoja de goles también mete filas con name 'RIVAL' (botón GOL RIVAL con
// team 'away', o +AÑADIR GOL con team 'home' si se elige RIVAL de
// goleador). Solo cuentan las que no son del rival por ninguna vía.
const esGolPropio = (g) => !!g && g.team !== 'away' && String(g.name || '').toUpperCase() !== 'RIVAL';

const jugadoresData = {
  CARDENES: { foto: cardenesImg, pos1: 'INTERIOR IZQUIERDO' },
  ANCOR: { foto: ancorImg, pos1: 'MEDIO CENTRO' },
  CARDONA: { foto: cardonaImg, pos1: 'INTERIOR DERECHO' },
  DANI: { foto: daniImg, pos1: 'CENTRAL DERECHO' },
  DAVID: { foto: davidImg, pos1: 'MEDIO CENTRO' },
  DIEGO: { foto: diegoImg, pos1: 'INTERIOR DERECHO' },
  EMILIANO: { foto: emilianoImg, pos1: 'PORTERO' },
  HECTOR: { foto: hectorImg, pos1: 'PORTERO' },
  JONAS: { foto: jonasImg, pos1: 'DELANTERO' },
  JUANDA: { foto: juandaImg, pos1: 'LATERAL IZQUIERDO' },
  KEVIN: { foto: kevinImg, pos1: 'CENTRAL' },
  LUCAS: { foto: lucasImg, pos1: 'CENTRAL' },
  'L. RAMIREZ': { foto: lramirezImg, pos1: 'PORTERO' },
  'L. SANCHEZ': { foto: lucasSanchezImg },
  OSCAR: { foto: oscarImg, pos1: 'LATERAL DERECHO' },
  RAVELO: { foto: raveloImg, pos1: 'LATERAL IZQUIERDO' },
  SANTANA: { foto: santanaImg, pos1: 'LATERAL IZQUIERDO' },
  SANTOS: { foto: santosImg, pos1: 'INTERIOR DERECHO' },
  NUHA: { foto: nuhaImg, pos1: 'CENTRAL DERECHO' },
  SAUL: { foto: saulImg, pos1: 'DELANTERO' },
  LOREN: { foto: lorenImg, pos1: 'MEDIO CENTRO' },
  ORIOL: { foto: oriolImg, pos1: 'MEDIO CENTRO' },
  BONILLA: { foto: bonillaImg, pos1: 'INTERIOR IZQUIERDO' },
  SAMUEL: { foto: samuelImg, pos1: 'EXTREMO IZQUIERDO' },
};

// Fotos solo para la pagina CADETES (no se usan en la alineacion ni en el campo)
const fotosCadetes = {
  DEVIAN: devianImg,
  DENISSON: denissonImg,
  BRAIS: braisImg,
  ACOIDAN: acoidanImg,
  JOUSEP: jousepImg,
  ALVARO: alvaroImg,
};

// La hoja ALINEACION tambien pinta a los cadetes (entran con
// addCadeteToAlineacion), asi que ahi hay que mirar tambien en fotosCadetes.

const LEGACY_NAME_MAP = { 'JUAN': 'JUANDA', 'JUAN ': 'JUANDA' };
const normalizePlayerName = (raw) => {
  if (!raw) return '';
  const n = String(raw).trim().toUpperCase();
  return LEGACY_NAME_MAP[n] || n;
};

// Busqueda de foto de cadete tolerante a tildes, mayusculas y demas
// palabras del nombre (la hoja CADETES puede tener 'ACOIDAN' y el dato
// llegar como 'Acoidan' o 'ACOIDÁN').
const claveFoto = (n) => normalizePlayerName(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
const mapaFotosCadetes = {};
Object.keys(fotosCadetes).forEach(k => { mapaFotosCadetes[claveFoto(k)] = fotosCadetes[k]; });
const fotoCadete = (n) => {
  const directa = fotosCadetes[normalizePlayerName(n)];
  if (directa) return directa;
  const c = claveFoto(n);
  if (!c) return null;
  if (mapaFotosCadetes[c]) return mapaFotosCadetes[c];
  if (c.length < 5) return null;
  const k = Object.keys(mapaFotosCadetes).find(kk => c.includes(kk) || kk.includes(c));
  return k ? mapaFotosCadetes[k] : null;
};
const fotoDeJugador = (n) => (jugadoresData[n] && jugadoresData[n].foto) || fotoCadete(n) || null;

const dedupePlayers = (list) => {
  const seen = new Set();
  return list.map(p => {
    if (!p || !p.name) return p;
    const norm = normalizePlayerName(p.name);
    if (!norm) return { ...p, name: '' };
    if (seen.has(norm)) return { ...p, name: '', status: '-' };
    seen.add(norm);
    if (norm !== p.name) return { ...p, name: norm };
    return p;
  });
};

// Jugadores en cancha en un minuto concreto del partido: titulares de salida
// mas las sustituciones ocurridas hasta ese minuto (misma escala que guardan
// goles y sustituciones: Math.floor(timerSeconds / 60)).
const jugadoresEnCancha = (minuto, playersList, subsList) => {
  const titulars = (playersList || []).filter(p => p && p.status === 'titular').map(p => p.name).filter(Boolean);
  const onField = [...titulars];
  (subsList || [])
    .filter(s => s && s.sale && s.entra)
    .sort((a, b) => (a.minuto || 0) - (b.minuto || 0))
    .forEach(s => {
      if ((s.minuto || 0) <= (minuto || 0)) {
        const outIdx = onField.indexOf(s.sale);
        if (outIdx !== -1) onField.splice(outIdx, 1);
        if (!onField.includes(s.entra)) onField.push(s.entra);
      }
    });
  return [...new Set(onField.map(n => String(n).toUpperCase()))];
};

// Lista de asistentes para un gol: la de su propio minuto. Si el gol no tiene
// minuto (goles antiguos o importados) se cae a la cancha en vivo.
const asistentesDelGol = (g, playersList, subsList, fallback) => {
  const m = g && g.minuto;
  if (m === null || m === undefined || m === '' || !Number.isFinite(Number(m))) return fallback || [];
  return jugadoresEnCancha(Number(m), playersList, subsList);
};

// Firebase Realtime Database no acepta `undefined` ni arrays dispersos en `update`.
// Convertimos `undefined` -> null y los arrays dispersos a arrays densos/objetos.
// Los datos codificados (data:) y las cadenas gigantes se descartan en los
// payloads genéricos. El audio de las notas se escribe aparte, en su propio nodo
// `audios/<id>/dataUrl`, y caduca a los 30 días con `scripts/limpiar-rtdb.mjs`.
const MAX_TEXTO_RTDB = 100000;
const sanitizeForFirebase = (value) => {
  if (value === undefined) return null;
  if (value === null) return null;
  if (typeof value === 'string') {
    if (value.startsWith('data:') || value.length > MAX_TEXTO_RTDB) return null;
    return value;
  }
  if (Array.isArray(value)) {
    return Array.from(value).map(sanitizeForFirebase);
  }
  if (typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      out[key] = sanitizeForFirebase(value[key]);
    }
    return out;
  }
  return value;
};

const defaultPlayersList = () => {
  const roster = Object.keys(jugadoresData);
  return Array(23).fill(null).map((_, i) => ({ name: roster[i] || '', status: '-' }));
};

const playerOptions = ['CARDENES', 'ANCOR', 'CARDONA', 'DANI', 'DAVID', 'DIEGO', 'EMILIANO', 'HECTOR', 'JONAS', 'JUANDA', 'KEVIN', 'L. RAMIREZ', 'L. SANCHEZ', 'LUCAS', 'NUHA', 'OSCAR', 'RAVELO', 'SANTANA', 'SANTOS', 'SAUL', 'LOREN', 'ORIOL', 'BONILLA', 'SAMUEL'];

const FORMACION_11 = [
  { x: 50, y: 10 },
  { x: 15, y: 28 },
  { x: 38, y: 28 },
  { x: 62, y: 28 },
  { x: 85, y: 28 },
  { x: 22, y: 52 },
  { x: 50, y: 52 },
  { x: 78, y: 52 },
  { x: 20, y: 78 },
  { x: 50, y: 85 },
  { x: 80, y: 78 },
];

const matchTabs = [
  { id: 'alineacion', label: 'ALINEACION' },
  { id: 'acciones', label: 'ACCIONES' },
  { id: 'finalizaciones', label: 'FINALIZACIONES' },
  { id: 'goles', label: 'GOLES' },
  { id: 'sustituciones', label: 'SUSTITUCIONES' },
  { id: 'datos', label: 'DATOS' },
  { id: 'posesion', label: 'POSESIÓN' },
  { id: 'videos', label: 'VÍDEOS' },
  { id: 'vario', label: 'NOTA VOZ' },
  { id: 'tomadatos', label: 'PANTALLA' }
];

const totalesTabsDef = [
  { id: 'totalresultados', label: 'TOTAL RESULTADOS' },
  { id: 'resumengoles', label: 'TOTAL GOLES' },
  { id: 'resumenacciones', label: 'TOTAL ACCIONES' },
  { id: 'periodoaccion', label: 'PERIODO/ACCIÓN' },
  { id: 'totalporcentaje', label: 'TOTAL %' },
  { id: 'posesion', label: 'TOTAL POSESIÓN' },
  { id: 'tiempojugado', label: 'TOTAL JUGADO' },
  { id: 'minutosjugados', label: 'MINUTOS JORNADA' },
  { id: 'jugadores', label: 'DATOS JUGADOR' },
  { id: 'cadetes', label: 'CADETES' }
];

// iOS/Safari no reproduce <audio> desde data: URLs. Los convertimos a blob: URLs
// (mismo bytes, origen local) y liberamos el object URL al cambiar o desmontar.
const useAudioSrc = (url) => {
  const [src, setSrc] = React.useState(() => (typeof url === 'string' && url.startsWith('data:') ? null : (url || null)));
  React.useEffect(() => {
    if (!url || !String(url).startsWith('data:')) {
      setSrc(url || null);
      return undefined;
    }
    let objectUrl = null;
    let cancelado = false;
    fetch(url)
      .then((r) => r.blob())
      .then((blob) => {
        if (cancelado) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch((err) => {
        console.warn('No se pudo preparar el audio para reproducirlo:', err);
        if (!cancelado) setSrc(url);
      });
    return () => {
      cancelado = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return src;
};

// Fila de una nota: número, play de audio, minuto ajustable (+/-) que lleva el
// vídeo a ese punto, bloque de texto editable y acciones. Comparten NOTA VOZ y VÍDEOS.
const NotaVozFila = ({ nota, numero, onBorrar, onSeek, onChangeTexto, onChangeMinuto }) => {
  const [texto, setTexto] = React.useState((nota && nota.texto) || '');
  const [sonando, setSonando] = React.useState(false);
  const audioRef = React.useRef(null);
  const audioSrc = useAudioSrc(nota && nota.url);
  React.useEffect(() => { setTexto((nota && nota.texto) || ''); }, [nota && nota.id, nota && nota.texto]);
  if (!nota) return null;
  const guardar = () => { if (onChangeTexto) onChangeTexto(nota, texto); };
  const toggleAudio = () => {
    const el = audioRef.current;
    if (!el) return;
    if (sonando) { el.pause(); el.currentTime = 0; setSonando(false); }
    else { const p = el.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); }
  };
  const moverMinuto = (delta) => {
    if (!onChangeMinuto) return;
    const p = String(nota.minuto || '0:00').split(':').map(Number);
    const total = Math.max(0, (p[0] || 0) * 60 + (p[1] || 0) + delta);
    const mm = Math.floor(total / 60);
    const ss = String(total % 60).padStart(2, '0');
    onChangeMinuto(nota, `${mm}:${ss}`);
  };
  const btnTiempo = (label, delta, title) => (
    <button
      type="button"
      onClick={() => moverMinuto(delta)}
      title={title}
      style={{ background: '#334155', color: '#e2e8f0', border: 'none', borderRadius: '4px', width: '22px', height: '22px', cursor: 'pointer', fontWeight: 900, fontSize: '0.85rem', lineHeight: '22px', padding: 0, flex: '0 0 auto' }}
    >
      {label}
    </button>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', background: 'var(--bg-secondary)', padding: '0.8rem 1rem', borderRadius: '8px', flexWrap: 'wrap' }}>
      <span title={`Nota ${numero}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', flex: '0 0 auto', borderRadius: '50%', background: '#eab308', color: '#0b1220', fontWeight: 900, fontSize: '0.85rem' }}>{numero}</span>
      {audioSrc && (
        <>
          <button
            type="button"
            onClick={toggleAudio}
            title={sonando ? 'Parar nota de voz' : 'Oír nota de voz'}
            aria-label={sonando ? 'Parar nota de voz' : 'Oír nota de voz'}
            style={{ background: sonando ? '#ef4444' : '#22c55e', color: '#fff', border: 'none', borderRadius: '4px', width: '28px', height: '28px', cursor: 'pointer', fontWeight: 900, fontSize: '0.8rem', lineHeight: '28px', padding: 0, flex: '0 0 auto' }}
          >
            {sonando ? '■' : '▶'}
          </button>
          <audio ref={audioRef} src={audioSrc} onPlay={() => setSonando(true)} onPause={() => setSonando(false)} onEnded={() => setSonando(false)} style={{ display: 'none' }} />
        </>
      )}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flex: '0 0 auto' }}>
        {btnTiempo('-', -1, 'Restar 1 segundo')}
        <span
          onClick={() => onSeek && onSeek(nota)}
          title={nota.minuto ? 'Ir al vídeo en este minuto' : ''}
          style={{ fontWeight: 800, fontSize: '0.85rem', color: '#38bdf8', minWidth: '54px', textAlign: 'center', cursor: onSeek && nota.minuto ? 'pointer' : 'default', textDecoration: onSeek && nota.minuto ? 'underline' : 'none', textUnderlineOffset: '2px' }}
        >
          {nota.minuto ? 'MIN ' + nota.minuto : '—'}
        </span>
        {btnTiempo('+', 1, 'Sumar 1 segundo')}
      </span>
      <input
        type="text"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={guardar}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        placeholder="Escribe una nota…"
        style={{ flex: 2, minWidth: '240px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '0.45rem 0.6rem', fontFamily: 'inherit', fontSize: '0.85rem' }}
      />
      {nota.soloLocal && (
        <span style={{ color: '#f59e0b', fontWeight: 700, fontSize: '0.75rem' }}>Solo local</span>
      )}
      {nota.errorSubida && (
        <span style={{ color: '#ef4444', fontWeight: 700, fontSize: '0.75rem' }}>{nota.errorSubida}</span>
      )}
      {nota.url && (
        <button
          onClick={() => { const link = document.createElement('a'); link.href = audioSrc || nota.url; const ext = String(nota.nombre || '').match(/\.[a-z0-9]+$/i); link.download = `nota-${numero}${ext ? ext[0] : ''}`; link.click(); }}
          style={{ background: '#0ea5e9', color: '#fff', border: 'none', borderRadius: '4px', padding: '0.35rem 0.7rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.7rem' }}
        >
          Descargar
        </button>
      )}
      <button
        onClick={() => onBorrar && onBorrar(nota)}
        style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: '4px', padding: '0.35rem 0.7rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.7rem' }}
      >
        &#10005;
      </button>
    </div>
  );
};

// Editor inline mm:ss de los contadores de tiempo (PANTALLA/ACCIONES).
const EditorTiempo = ({ minutos, segundos, color = '#38bdf8', onGuardar, onCancelar, style }) => {
  const [min, setMin] = useState(String(minutos));
  const [sec, setSec] = useState(String(segundos));
  const guardar = () => {
    const m = Math.max(0, parseInt(min, 10) || 0);
    const s = Math.max(0, Math.min(59, parseInt(sec, 10) || 0));
    onGuardar(m * 60 + s);
  };
  const alPulsarTecla = (e) => {
    if (e.key === 'Enter') guardar();
    else if (e.key === 'Escape') onCancelar();
  };
  const estiloInput = {
    width: '40px',
    background: 'var(--bg-primary)',
    border: `1px solid ${color}`,
    borderRadius: '6px',
    color,
    fontWeight: 900,
    fontFamily: 'var(--font-mono)',
    fontSize: '1.4rem',
    textAlign: 'center',
    padding: '0.2rem'
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem', background: 'var(--bg-secondary)', padding: '0.5rem 1.2rem', borderRadius: 'var(--radius-full)', ...style }}>
      <input
        type="number"
        min="0"
        max="120"
        value={min}
        placeholder="0"
        autoFocus
        onChange={(e) => setMin(e.target.value)}
        onKeyDown={alPulsarTecla}
        style={estiloInput}
        className="no-spinner"
      />
      <span style={{ color, fontWeight: 900, fontSize: '1.4rem', fontFamily: 'var(--font-mono)' }}>:</span>
      <input
        type="number"
        min="0"
        max="59"
        value={sec}
        placeholder="0"
        onChange={(e) => setSec(e.target.value)}
        onKeyDown={alPulsarTecla}
        onBlur={guardar}
        style={estiloInput}
        className="no-spinner"
      />
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [vista, setVista] = useState('menu');
  const [timelineVideo, setTimelineVideo] = useState(null);
  const [timelineTime, setTimelineTime] = useState(0);
  const [fin1Time, setFin1Time] = useState(null);
  const [fin1EndTime, setFin1EndTime] = useState(null);
  const [inicio2Time, setInicio2Time] = useState(null);
  const [fin2EndTime, setFin2EndTime] = useState(null);
  const [timelineRows, setTimelineRows] = useState([]);
  const [timelineRows2, setTimelineRows2] = useState([{ action: '', finalization: '', time: null }]);
  const [showAllRows1, setShowAllRows1] = useState(false);
  const [showAllRows2, setShowAllRows2] = useState(false);
  const timelineVideoUrl = useMemo(() => timelineVideo ? URL.createObjectURL(timelineVideo) : null, [timelineVideo]);
  const timelineVideoRef = useRef(null);

  useEffect(() => {
    if (!timelineVideo) return;
    const v = timelineVideoRef.current;
    if (!v) return;
    const handler = (e) => {
      if (e.code === 'End' || e.code === 'Home' || e.code === 'ArrowRight' || e.code === 'ArrowLeft' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.code === 'End') v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
        else if (e.code === 'Home') v.currentTime = Math.max(0, v.currentTime - 5);
        else if (e.code === 'ArrowRight') v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
        else if (e.code === 'ArrowLeft') v.currentTime = Math.max(0, v.currentTime - 5);
        else if (e.code === 'Space') { if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause(); }
      }
    };
    v.addEventListener('keydown', handler, { capture: true });
    return () => v.removeEventListener('keydown', handler, { capture: true });
  }, [timelineVideo]);

  useEffect(() => {
    if (!timelineVideo) return;
    const iv = setInterval(() => {
      const v = timelineVideoRef.current;
      if (v) {
        const t = Math.floor(v.currentTime || 0);
        setTimelineTime(prev => (prev === t ? prev : t));
      }
    }, 500);
    return () => clearInterval(iv);
  }, [timelineVideo]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const alCambiar = () => {
      const fs = document.fullscreenElement;
      setFsActivo(!!fs);
    };
    document.addEventListener('fullscreenchange', alCambiar);
    return () => document.removeEventListener('fullscreenchange', alCambiar);
  }, []);

  useEffect(() => {
    const pickVideo = () => {
      const fs = document.fullscreenElement;
      if (fs) {
        if (fs.tagName === 'VIDEO') return fs;
        try {
          const dentro = fs.querySelector && fs.querySelector('video');
          if (dentro) return dentro;
        } catch (_) {}
      }
      const a = document.activeElement;
      if (a && a.tagName === 'VIDEO') return a;
      if (videoRef.current && videoRef.current.isConnected) return videoRef.current;
      return document.querySelector('video');
    };
    const esEditable = () => {
      const t = (document.activeElement && document.activeElement.tagName) || '';
      return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT';
    };
    const handleKeyDown = (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && tag !== 'BUTTON') {
        e.preventDefault();
        const v = pickVideo();
        if (v) {
          const willPlay = v.paused;
          setTimeout(() => {
            if (willPlay) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
            else v.pause();
          }, 0);
        }
      }
      if (e.code === 'Home' && !esEditable()) {
        e.preventDefault();
        const v = pickVideo();
        if (v) v.currentTime = Math.max(0, v.currentTime - 5);
      }
      if (e.code === 'ArrowRight' && !esEditable()) {
        e.preventDefault();
        const v = pickVideo();
        if (v) v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
      }
      if (e.code === 'ArrowLeft' && !esEditable()) {
        e.preventDefault();
        const v = pickVideo();
        if (v) v.currentTime = Math.max(0, v.currentTime - 5);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [homeTeam, setHomeTeam] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [matchday, setMatchday] = useState('');
  const [saved, setSaved] = useState(false);
  const [matches, setMatches] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [currentMatch, setCurrentMatch] = useState(null);
  const [activeTab, setActiveTab] = useState('acciones');
  const [totalesTab, setTotalesTab] = useState('totalresultados');
  const [partidoPorcentaje, setPartidoPorcentaje] = useState('');
  const [equipoPorcentaje, setEquipoPorcentaje] = useState('');
  const [accionPorcentaje, setAccionPorcentaje] = useState('');
  const [partidoPeriodoAccion, setPartidoPeriodoAccion] = useState('');
  const [partidoPeriodoRival, setPartidoPeriodoRival] = useState('');
  const [datosPeriodo, setDatosPeriodo] = useState('todos');
  const [filtroJornada, setFiltroJornada] = useState('');
  const [filtroRol, setFiltroRol] = useState('');
  const [filtroEncuentro, setFiltroEncuentro] = useState('');
  const [filtroEstadoHt, setFiltroEstadoHt] = useState('');
  const [filtroMarcaPrimero, setFiltroMarcaPrimero] = useState('');
  const [filtroEstadoFinal, setFiltroEstadoFinal] = useState('');
  const [filtroResDescanso, setFiltroResDescanso] = useState('');
  const [filtroResFinal, setFiltroResFinal] = useState('');
  const [tiroDerechaCount, setTiroDerechaCount] = useState(0);
  const [tiroAreaCount, setTiroAreaCount] = useState(0);
  const [rivalTiroDerechaCount, setRivalTiroDerechaCount] = useState(0);
  const [rivalTiroAreaCount, setRivalTiroAreaCount] = useState(0);
  const [tiroIzquierdaCount, setTiroIzquierdaCount] = useState(0);
  const [tiroFrontalCount, setTiroFrontalCount] = useState(0);
  const [faltaDerechaCount, setFaltaDerechaCount] = useState(0);
  const [faltaIzquierdaCount, setFaltaIzquierdaCount] = useState(0);
  const [faltaFrontalCount, setFaltaFrontalCount] = useState(0);
  const [centroDerechaCount, setCentroDerechaCount] = useState(0);
  const [centroIzquierdaCount, setCentroIzquierdaCount] = useState(0);
  const [cornerIzquierdaCount, setCornerIzquierdaCount] = useState(0);
  const [cornerDerechaCount, setCornerDerechaCount] = useState(0);
  const [rivalTiroIzquierdaCount, setRivalTiroIzquierdaCount] = useState(0);
  const [rivalTiroFrontalCount, setRivalTiroFrontalCount] = useState(0);
  const [rivalFaltaDerechaCount, setRivalFaltaDerechaCount] = useState(0);
  const [rivalFaltaIzquierdaCount, setRivalFaltaIzquierdaCount] = useState(0);
  const [rivalFaltaFrontalCount, setRivalFaltaFrontalCount] = useState(0);
  const [rivalCentroDerechaCount, setRivalCentroDerechaCount] = useState(0);
  const [rivalCentroIzquierdaCount, setRivalCentroIzquierdaCount] = useState(0);
  const [rivalCornerIzquierdaCount, setRivalCornerIzquierdaCount] = useState(0);
  const [rivalCornerDerechaCount, setRivalCornerDerechaCount] = useState(0);
  const [inicioPropioCount, setInicioPropioCount] = useState(0);
  const [inicioRivalCount, setInicioRivalCount] = useState(0);
  const [onRivalCount, setOnRivalCount] = useState(0);
  const [offRivalCount, setOffRivalCount] = useState(0);
  const [onNeutroCount, setOnNeutroCount] = useState(0);
  const [offNeutroCount, setOffNeutroCount] = useState(0);
  const [perdidasCount, setPerdidasCount] = useState(0); const [transicionCount, setTransicionCount] = useState(0);
  const [faltasPropiasCount, setFaltasPropiasCount] = useState(0);
  const [faltasRivalCount, setFaltasRivalCount] = useState(0);
  const [fueraCount, setFueraCount] = useState(0);
  const [blocajeCount, setBlocajeCount] = useState(0);
  const [finalBocaCount, setFinalBocaCount] = useState(0);
  const [finalDespCount, setFinalDespCount] = useState(0);
  const [finalFueraCount, setFinalFueraCount] = useState(0);
  const [despejeDefensaCount, setDespejeDefensaCount] = useState(0);
  const [despejePorteroCount, setDespejePorteroCount] = useState(0);
  const [golCount, setGolCount] = useState(0);
  const [golRivalCount, setGolRivalCount] = useState(0);
  const [penalCount, setPenalCount] = useState(0);
  const [penalFueraCount, setPenalFueraCount] = useState(0);
  const [penalGolCount, setPenalGolCount] = useState(0);
  const [penalGolRivalCount, setPenalGolRivalCount] = useState(0);
  const [saqueEsquinaFueraCount, setSaqueEsquinaFueraCount] = useState(0);
  const [infraccionCount, setInfraccionCount] = useState(0);
  const [ocasionCount, setOcasionCount] = useState(0);

  const [golesList, setGolesList] = useState([]);
  const [golesRivalList, setGolesRivalList] = useState([]);
  const [fromRival, setFromRival] = useState(false);
  const [lastGoalType, setLastGoalType] = useState(null);
  const [periodo, setPeriodo] = useState('1ª PARTE');
  const lastAccionRef = useRef('');
  const [selectedPlayer, setSelectedPlayer] = useState('');
  const [selectedJornadaTiempo, setSelectedJornadaTiempo] = useState('');
  const [playerStatus, setPlayerStatus] = useState('titular');
  const [players, setPlayers] = useState(defaultPlayersList());
  const [cadetesPlayers, setCadetesPlayers] = useState(() => {
    try {
      const saved = localStorage.getItem('cadetesPlayers');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [cadetesNewName, setCadetesNewName] = useState('');
  const [cadetesMatchId, setCadetesMatchId] = useState('');
  const [cadetesAlineacionMatchId, setCadetesAlineacionMatchId] = useState('');
  const [cadetesAlineacionOpen, setCadetesAlineacionOpen] = useState(false);
  const [cadetesMinutosName, setCadetesMinutosName] = useState('');
  const [cadetesDropdownOpen, setCadetesDropdownOpen] = useState(false);
  const [cadetesJornadaWarning, setCadetesJornadaWarning] = useState(false);
  const [cadetesInsertOk, setCadetesInsertOk] = useState(false);
  const [cadetesByMatch, setCadetesByMatch] = useState(() => {
    try {
      const saved = localStorage.getItem('cadetesByMatch');
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  });
  // Hoja ALINEACION: foto seleccionada y desplegable de cajetines { idx, x, y }
  const [fotoSel, setFotoSel] = useState(null);
  const [menuFoto, setMenuFoto] = useState(null);
  useEffect(() => {
    if (!menuFoto) return;
    const cerrar = () => setMenuFoto(null);
    document.addEventListener('click', cerrar);
    return () => document.removeEventListener('click', cerrar);
  }, [menuFoto]);
  const [draggingMapIdx, setDraggingMapIdx] = useState(null);
  const campoRef = useRef(null);
  const dragMovedRefGlobal = useRef(false);
  const nativeDragRef = useRef(false);
  const undoSnapshotRef = useRef(null);
  const prevPlayersRef = useRef(players);
  const isUndoingRef = useRef(false);
  const [, forceHistUpdate] = useState(0);
  useEffect(() => {
    if (isUndoingRef.current) {
      isUndoingRef.current = false;
      prevPlayersRef.current = JSON.parse(JSON.stringify(players));
      return;
    }
    if (JSON.stringify(prevPlayersRef.current) === JSON.stringify(players)) return;
    undoSnapshotRef.current = JSON.parse(JSON.stringify(prevPlayersRef.current));
    prevPlayersRef.current = JSON.parse(JSON.stringify(players));
    forceHistUpdate(v => v + 1);
  }, [players]);
  const handleUndoPlayers = () => {
    if (!undoSnapshotRef.current) return;
    const prev = undoSnapshotRef.current;
    undoSnapshotRef.current = null;
    isUndoingRef.current = true;
    setPlayers(prev);
    forceHistUpdate(v => v + 1);
  };
  useEffect(() => {
    // limpia deshacer al cambiar de partido
    undoSnapshotRef.current = null;
    prevPlayersRef.current = JSON.parse(JSON.stringify(players));
    setFotoSel(null);
    setMenuFoto(null);
    forceHistUpdate(v => v + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMatch?.id]);
  const cadetesSyncRef = useRef({ loadedPlayers: false, lastPlayers: '', loadedByMatch: false, lastByMatch: '' });
  useEffect(() => {
    // Carga inicial desde Firebase; si está vacío, migra lo local una vez
    let off1, off2;
    try {
      off1 = onValue(ref(db, 'cadetesPlayers'), (snap) => {
        if (snap.exists()) {
          const val = snap.val();
          cadetesSyncRef.current.lastPlayers = JSON.stringify(val);
          setCadetesPlayers(Array.isArray(val) ? val : []);
          try { localStorage.setItem('cadetesPlayers', JSON.stringify(val)); } catch {}
        } else {
          try {
            const local = localStorage.getItem('cadetesPlayers');
            if (local) {
              const v = JSON.parse(local);
              cadetesSyncRef.current.lastPlayers = JSON.stringify(v);
              set(ref(db, 'cadetesPlayers'), sanitizeForFirebase(v)).catch(() => {});
            }
          } catch {}
        }
        cadetesSyncRef.current.loadedPlayers = true;
      }, () => { cadetesSyncRef.current.loadedPlayers = true; });
      off2 = onValue(ref(db, 'cadetesByMatch'), (snap) => {
        if (snap.exists()) {
          const val = snap.val();
          cadetesSyncRef.current.lastByMatch = JSON.stringify(val);
          setCadetesByMatch(val && typeof val === 'object' ? val : {});
          try { localStorage.setItem('cadetesByMatch', JSON.stringify(val)); } catch {}
        } else {
          try {
            const local = localStorage.getItem('cadetesByMatch');
            if (local) {
              const v = JSON.parse(local);
              cadetesSyncRef.current.lastByMatch = JSON.stringify(v);
              set(ref(db, 'cadetesByMatch'), sanitizeForFirebase(v)).catch(() => {});
            }
          } catch {}
        }
        cadetesSyncRef.current.loadedByMatch = true;
      }, () => { cadetesSyncRef.current.loadedByMatch = true; });
    } catch {}
    return () => { try { off1 && off1(); } catch {} try { off2 && off2(); } catch {} };
  }, []);
  useEffect(() => {
    try { localStorage.setItem('cadetesPlayers', JSON.stringify(cadetesPlayers)); } catch {}
    if (!cadetesSyncRef.current.loadedPlayers) return;
    const raw = JSON.stringify(cadetesPlayers);
    if (raw === cadetesSyncRef.current.lastPlayers) return;
    cadetesSyncRef.current.lastPlayers = raw;
    set(ref(db, 'cadetesPlayers'), sanitizeForFirebase(cadetesPlayers)).catch(() => {});
  }, [cadetesPlayers]);
  useEffect(() => {
    try { localStorage.setItem('cadetesByMatch', JSON.stringify(cadetesByMatch)); } catch {}
    if (!cadetesSyncRef.current.loadedByMatch) return;
    const raw = JSON.stringify(cadetesByMatch);
    if (raw === cadetesSyncRef.current.lastByMatch) return;
    cadetesSyncRef.current.lastByMatch = raw;
    set(ref(db, 'cadetesByMatch'), sanitizeForFirebase(cadetesByMatch)).catch(() => {});
  }, [cadetesByMatch]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && activeTab === 'alineacion' && currentMatch && undoSnapshotRef.current) {
        e.preventDefault();
        const prev = undoSnapshotRef.current;
        undoSnapshotRef.current = null;
        isUndoingRef.current = true;
        setPlayers(prev);
        forceHistUpdate(v => v + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, currentMatch]);
  useEffect(() => {
    if (draggingMapIdx == null) return;
    const handleMove = (e) => {
      if (nativeDragRef.current) return;
      const rect = campoRef.current?.getBoundingClientRect();
      if (!rect) return;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      const x = ((clientX - rect.left) / rect.width) * 100;
      const y = ((clientY - rect.top) / rect.height) * 100;
      const nx = Math.max(6, Math.min(94, x));
      const ny = Math.max(6, Math.min(94, y));
      dragMovedRefGlobal.current = true;
      setPlayers(prev => {
        const copy = [...prev];
        const cur = copy[draggingMapIdx];
        if (!cur || !cur.name) return prev;
        const next = { ...cur, mapX: nx, mapY: ny };
        // Arrastrando desde la plantilla, al mover se promueve a titular
        // (asi funciona tambien con el dedo en pantalla; al soltar sobre un
        // cajetin manda el drop y se queda en ese cajetin).
        if (cur.status === '-' && copy.filter(q => q.status === 'titular').length < 11) next.status = 'titular';
        copy[draggingMapIdx] = next;
        return copy;
      });
    };
    const handleUp = () => {
      setDraggingMapIdx(null);
      setTimeout(() => { dragMovedRefGlobal.current = false; }, 80);
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleUp);
    };
  }, [draggingMapIdx]);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerInterval, setTimerInterval] = useState(null);
  const [contadorParteSeconds, setContadorParteSeconds] = useState(0);
  const [contadorParteRunning, setContadorParteRunning] = useState(false);
  const [timersPausados, setTimersPausados] = useState(false);
  const timersPrevRef = useRef({ timer: false, contador: false });
  const timerBaseRef = useRef(0);
  const timerStartMsRef = useRef(0);
  const contadorBaseRef = useRef(0);
  const contadorStartMsRef = useRef(0);
  const [actionLog, setActionLog] = useState([]);
  const [sustituciones, setSustituciones] = useState([]);
  const [resumenFiltro, setResumenFiltro] = useState('PROPIO');
  const [contadorWarning, setContadorWarning] = useState(false);
  const [igualarAviso, setIgualarAviso] = useState(false);
  const [fin2Aviso, setFin2Aviso] = useState(false);
  const [editingTimer, setEditingTimer] = useState(false);
  const [editingContador, setEditingContador] = useState(false);
  // Hoja a la que volver al terminar en FINALIZACIONES (PANTALLA o ACCIONES).
  const hojaOrigenFinalizacionesRef = useRef('acciones');
  const [posesionMatchIds, setPosesionMatchIds] = useState([]);
  const [posesionDropdownOpen, setPosesionDropdownOpen] = useState(false);
  const [hiddenLines, setHiddenLines] = useState({});
  const [hiddenPoseRows, setHiddenPoseRows] = useState(new Set());

  useEffect(() => {
    if (!posesionDropdownOpen) return;
    const handler = () => setPosesionDropdownOpen(false);
    const timer = setTimeout(() => document.addEventListener('click', handler), 0);
    return () => { clearTimeout(timer); document.removeEventListener('click', handler); };
  }, [posesionDropdownOpen]);
  const [dataLoadedId, setDataLoadedId] = useState(null);

  const [saveError, setSaveError] = useState('');
  const [jugadorSeleccionado, setJugadorSeleccionado] = useState('');
   const [posicionJugador, setPosicionJugador] = useState(() => { try { return JSON.parse(localStorage.getItem('posicionJugador') || '{}'); } catch { return {}; } });
  const fichaJugadorRef = useRef(null);
  const alineacionRef = useRef(null);
  const totalJugadoRef = useRef(null);
  const [videoFile, setVideoFile] = useState(null);
  const [videoFileName, setVideoFileName] = useState('');
  const [videoUploaded, setVideoUploaded] = useState(false);
  const [videoUrl, setVideoUrl] = useState(null);
  const [videoTimeOffset, setVideoTimeOffset] = useState(null);
  const [videoTimeOffset2, setVideoTimeOffset2] = useState(null);
  // Los offsets de sincronización se guardan por nombre de vídeo para que al
  // volver a entrar en la app solo haya que cargar el vídeo: no hace falta
  // volver a pulsar «Sincroniza 1ª parte» ni lo de 2ª.
  useEffect(() => {
    if (!videoFileName) return;
    try {
      localStorage.setItem('ft_video_offsets_' + videoFileName, JSON.stringify({ off1: videoTimeOffset, off2: videoTimeOffset2 }));
    } catch (_) {}
  }, [videoTimeOffset, videoTimeOffset2, videoFileName]);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const videoRef = useRef(null);
  const previewVideoRef = useRef(null);
  const contenedorVideoRef = useRef(null);
  // ── Hoja PANTALLA: vídeo flotante y velocidades de tagueo ─────────────────
  const tomadatosVideoRef = useRef(null);
  const tomadatosPanelRef = useRef(null);
  const tomadatosVideoInputRef = useRef(null);
  const [tomadatosVideoVisible, setTomadatosVideoVisible] = useState(true);
  const [tomadatosVideoAncho, setTomadatosVideoAncho] = useState(480);
  const [tomadatosVideoPos, setTomadatosVideoPos] = useState({ x: 24, y: 96 });
  const [timerSpeedMultiplier, setTimerSpeedMultiplier] = useState(1);
  const tomadatosVideoEstadoRef = useRef({ url: null, time: 0, playing: false, rate: 1 });
  // Estado del vídeo/contadores al salir de PANTALLA para reanudarlos al volver.
  const videoEraReproduciendoRef = useRef(false);
  const autoPausaPorHojaRef = useRef(false);
  const suprimirClickVideoRef = useRef(false);
  const videoClockMainRef = useRef(null);
  const videoClockPartRef = useRef(null);
  const [fsActivo, setFsActivo] = useState(false);
  const [corteSegundos, setCorteSegundos] = useState(15);
  const [filtroAccion, setFiltroAccion] = useState('');
  const [corteError, setCorteError] = useState('');
  const [cortandoTodos, setCortandoTodos] = useState(false);
  const [corteProgress, setCorteProgress] = useState(0);
  const BUILD_SERVER_URL = import.meta.env.VITE_CORTES_SERVER_URL || '';
  const [customServerUrl, setCustomServerUrl] = useState(() => {
    try { return localStorage.getItem('ft_custom_server_url') || ''; } catch { return ''; }
  });
  const [resolvedServerUrl, setResolvedServerUrl] = useState('');
  const SERVER_URL = resolvedServerUrl;

  const [servidorCortesDisponible, setServidorCortesDisponible] = useState(null);
  const [conectandoServidor, setConectandoServidor] = useState(false);


  const conectarServidor = async () => {
    setConectandoServidor(true);
    await checkServerStatus();
    await comprobarCacheServidor();
    setConectandoServidor(false);
  };

  const comprobarCacheServidor = async (archivo, nombreArchivo) => {
    const f = archivo || videoFile;
    const nomb = nombreArchivo || videoFileName;
    if (!f) return false;
    const urls = [customServerUrl, 'http://localhost:3001', BUILD_SERVER_URL].filter(Boolean);
    for (const url of urls) {
      try {
        const r = await fetch(url + '/api/cortar');
        const d = await r.json();
        if (d && d.ok === true && d.cached && d.cachedName === (f.name || nomb) && Number(d.cachedSize) === f.size) {
          setResolvedServerUrl(url);
          setServidorCortesDisponible(true);
          setVideoUploaded(true);
          return true;
        }
      } catch (_) {}
    }
    return false;
  };

  // ── Hoja PANTALLA ─────────────────────────────────────────────────────────
  // Carga de vídeo compartida con la hoja VÍDEOS (botón AGREGAR VÍDEO).
  const handleVideoFileSelected = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (previewVideoUrl) URL.revokeObjectURL(previewVideoUrl);
    let safeFile = file;
    try {
      safeFile = new Blob([file], { type: file.type || 'video/mp4' });
      try { safeFile.name = file.name; } catch (_) {}
    } catch (err) {
      console.warn('[vídeo] no se pudo crear Blob, uso File original', err);
    }
    setVideoFile(safeFile);
    setVideoFileName(file.name);
    setVideoUploaded(false);
    comprobarCacheServidor(safeFile, file.name);
    setVideoUrl(URL.createObjectURL(safeFile));
    try {
      const guardado = JSON.parse(localStorage.getItem('ft_video_offsets_' + file.name) || 'null');
      if (guardado && (guardado.off1 != null || guardado.off2 != null)) {
        if (guardado.off1 != null) setVideoTimeOffset(guardado.off1);
        if (guardado.off2 != null) setVideoTimeOffset2(guardado.off2);
      }
    } catch (_) {}
    setAccionSeleccionada(null);
    setPreviewVideoUrl(null);
    setPreviewNombres([]);
    setCorteError('');
    setTomadatosVideoVisible(true);
    e.target.value = '';
  };

  // x1/x2/x3: velocidad del vídeo (1x/2x/3x) y de los contadores de tiempo.
  const reproducirVideoVelocidad = (multiplicador) => {
    const v = tomadatosVideoRef.current;
    if (v) {
      try { v.playbackRate = multiplicador; } catch (_) {}
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
    }
    setTimerSpeedMultiplier(multiplicador);
    setTomadatosVideoVisible(true);
    if (timersPausados) {
      timerBaseRef.current = timerSeconds;
      timerStartMsRef.current = Date.now();
      contadorBaseRef.current = contadorParteSeconds;
      contadorStartMsRef.current = Date.now();
      setTimerRunning(true);
      setContadorParteRunning(true);
      setTimersPausados(false);
    } else {
      setTimerRunning(true);
      setContadorParteRunning(true);
    }
  };

  // Arrastrar el panel flotante por la pantalla (barra superior o el propio vídeo).
  const iniciarMovimientoVideoTomadatos = (e, desdeVideo = false) => {
    if (e.target.closest && e.target.closest('button')) return;
    if (desdeVideo) {
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientY > r.bottom - 48) return;
    } else {
      e.preventDefault();
    }
    const inicio = { px: e.clientX, py: e.clientY, x: tomadatosVideoPos.x, y: tomadatosVideoPos.y };
    let movido = false;
    const alMover = (ev) => {
      const dx = ev.clientX - inicio.px;
      const dy = ev.clientY - inicio.py;
      if (!movido && Math.abs(dx) + Math.abs(dy) < 6) return;
      movido = true;
      setTomadatosVideoPos({
        x: Math.max(0, Math.min(window.innerWidth - 80, inicio.x + dx)),
        y: Math.max(0, Math.min(window.innerHeight - 80, inicio.y + dy))
      });
    };
    const alSoltar = () => {
      window.removeEventListener('pointermove', alMover);
      window.removeEventListener('pointerup', alSoltar);
      window.removeEventListener('pointercancel', alSoltar);
      document.body.style.userSelect = '';
      if (movido && desdeVideo) {
        suprimirClickVideoRef.current = true;
        setTimeout(() => { suprimirClickVideoRef.current = false; }, 0);
      }
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', alMover);
    window.addEventListener('pointerup', alSoltar);
    window.addEventListener('pointercancel', alSoltar);
  };

  // Redimensionar el vídeo arrastrando la esquina inferior derecha.
  const iniciarResizeVideoTomadatos = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const inicio = { x: e.clientX, ancho: tomadatosVideoAncho };
    const alMover = (ev) => {
      const max = Math.max(240, Math.min(window.innerWidth - 60, 1600));
      setTomadatosVideoAncho(Math.max(240, Math.min(max, inicio.ancho + (ev.clientX - inicio.x))));
    };
    const alSoltar = () => {
      window.removeEventListener('pointermove', alMover);
      window.removeEventListener('pointerup', alSoltar);
      window.removeEventListener('pointercancel', alSoltar);
      document.body.style.userSelect = '';
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', alMover);
    window.addEventListener('pointerup', alSoltar);
    window.addEventListener('pointercancel', alSoltar);
  };

  // Contadores guiados por el vídeo real (pausas, buffering y 2x/3x incluidos).
  const reiniciarRelojVideo = (v) => {
    videoClockMainRef.current = { videoStart: v.currentTime, timerStart: timerSeconds };
    videoClockPartRef.current = { videoStart: v.currentTime, timerStart: contadorParteSeconds };
  };
  const sincronizarRelojVideo = (v) => {
    if (!timerRunning || timersPausados) return;
    if (!videoClockMainRef.current) videoClockMainRef.current = { videoStart: v.currentTime, timerStart: timerSeconds };
    if (!videoClockPartRef.current) videoClockPartRef.current = { videoStart: v.currentTime, timerStart: contadorParteSeconds };
    const bm = videoClockMainRef.current;
    const objetivoMain = Math.round(bm.timerStart + (v.currentTime - bm.videoStart));
    if (Math.abs(timerSeconds - objetivoMain) > 10) {
      videoClockMainRef.current = { videoStart: v.currentTime, timerStart: timerSeconds };
    } else if (objetivoMain !== timerSeconds) {
      setTimerSeconds(objetivoMain);
    }
    if (contadorParteRunning) {
      const bp = videoClockPartRef.current;
      const objetivoPart = Math.round(bp.timerStart + (v.currentTime - bp.videoStart));
      if (Math.abs(contadorParteSeconds - objetivoPart) > 10) {
        videoClockPartRef.current = { videoStart: v.currentTime, timerStart: contadorParteSeconds };
      } else if (objetivoPart !== contadorParteSeconds) {
        setContadorParteSeconds(objetivoPart);
      }
    }
  };
  const [accionSeleccionada, setAccionSeleccionada] = useState(null);
  const [corteInicio, setCorteInicio] = useState(0);
  const [corteFin, setCorteFin] = useState(15);
  const [previewVideoUrl, setPreviewVideoUrl] = useState(null);
  const [previewNombres, setPreviewNombres] = useState([]);
  const [generandoPreview, setGenerandoPreview] = useState(false);
  const [ajusteAcciones, setAjusteAcciones] = useState({});
  const [ajusteAccionesFin, setAjusteAccionesFin] = useState({});
  const [cortesGenerados, setCortesGenerados] = useState([]);
  const [generandoAccion, setGenerandoAccion] = useState(null);
  const [progresoAccion, setProgresoAccion] = useState({});
  const [trailPointsPorCorte, setTrailPointsPorCorte] = useState({});
  const [variosItems, setVariosItems] = useState([]);
  const [variosBaseTimes, setVariosBaseTimes] = useState({});
  const [grabandoAudio, setGrabandoAudio] = useState(false);
  const [audiosVario, setAudiosVario] = useState([]);
  const [subiendoAudio, setSubiendoAudio] = useState(false);
  // Borra una nota de voz (audio y metadatos en la nube, o copia local de respaldo).
  const borrarNotaVoz = (nota) => {
    if (!nota) return;
    if (nota.id) borrarAudioNota(nota.id).catch((err) => console.warn('No se pudo borrar el audio local:', err));
    if (nota.id && !String(nota.id).startsWith('local-') && currentMatch && currentMatch.id) {
      remove(ref(db, `matches/${currentMatch.id}/audios/${nota.id}`)).catch((err) => console.warn('No se pudo borrar la nota:', err));
    }
    if (nota.url && String(nota.url).startsWith('blob:')) { try { URL.revokeObjectURL(nota.url); } catch (_) {} }
    setAudiosVario((prev) => prev.filter((x) => x !== nota));
  };
  // Guarda el texto de una nota (nube si tiene id remoto; si no, solo local).
  const guardarTextoNota = (nota, texto) => {
    if (!nota) return;
    if (nota.id && !String(nota.id).startsWith('local-') && currentMatch && currentMatch.id) {
      update(ref(db, `matches/${currentMatch.id}/audios/${nota.id}`), { texto: texto || '' }).catch((err) => console.warn('No se pudo guardar el texto de la nota:', err));
    } else {
      setAudiosVario((prev) => prev.map((x) => (x === nota ? { ...x, texto: texto || '' } : x)));
    }
  };
  // Ajusta el minuto de una nota (nube si tiene id remoto; si no, solo local).
  const guardarMinutoNota = (nota, minuto) => {
    if (!nota) return;
    if (nota.id && !String(nota.id).startsWith('local-') && currentMatch && currentMatch.id) {
      update(ref(db, `matches/${currentMatch.id}/audios/${nota.id}`), { minuto: minuto || '' }).catch((err) => console.warn('No se pudo guardar el minuto de la nota:', err));
    } else {
      setAudiosVario((prev) => prev.map((x) => (x === nota ? { ...x, minuto: minuto || '' } : x)));
    }
  };
  // Lleva el reproductor principal al minuto de la nota (reloj del partido +
  // offset del periodo) y lo reproduce en silencio, para que se vea la imagen
  // en ese punto pero solo se oiga la nota de voz.
  const irAVideoANota = (nota) => {
    const vid = videoPrincipal();
    if (!vid) return;
    try { vid.muted = true; } catch (_) {}
    if (!nota || !nota.minuto) {
      const p = vid.play(); if (p && typeof p.catch === 'function') p.catch(() => {});
      return;
    }
    const pmin = String(nota.minuto).split(':').map(Number);
    const segs = (pmin[0] || 0) * 60 + (pmin[1] || 0);
    const inicios2 = actionLog
      .filter((e) => e && e.name === '2ª PARTE' && e.time)
      .map((e) => { const q = String(e.time).split(':').map(Number); return (q[0] || 0) * 60 + (q[1] || 0); });
    const periodo = inicios2.length && segs >= Math.min(...inicios2) ? '2ª PARTE' : '1ª PARTE';
    try { vid.currentTime = Math.max(0, segs + offsetParaPeriodo(periodo)); } catch (_) { /* vídeo sin cargar */ }
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') playPromise.catch(() => {});
  };
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const toggleGrabarAudio = async () => {
    try {
      if (grabandoAudio) {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
        setGrabandoAudio(false);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      // Safari/iOS graba audio/mp4; forzar webm produciría archivos ilegibles allí.
      const mimeProbe = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = mimeProbe.find((m) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)) || '';
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (e) => { if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data); };
      mr.onstop = async () => {
        const mimeGrabacion = mr.mimeType || 'audio/webm';
        const extEntrada = mimeGrabacion.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeGrabacion });
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const minGrab = Math.floor(timerSeconds / 60);
        const segGrab = Math.floor(timerSeconds % 60);
        const minutoGrab = `${minGrab}:${String(segGrab).padStart(2, '0')}`;
        let finalBlob;
        let url;
        let nombre;
        let tipo = mimeGrabacion;
        try {
          const ffmpeg = await loadFFmpeg();
          const inputData = new Uint8Array(await blob.arrayBuffer());
          const archivoEntrada = `audio_in.${extEntrada}`;
          await ffmpeg.writeFile(archivoEntrada, inputData);
          await ffmpeg.exec(['-i', archivoEntrada, '-c:a', 'libmp3lame', '-b:a', '192k', 'audio_out.mp3']);
          const out = await ffmpeg.readFile('audio_out.mp3');
          finalBlob = new Blob([out], { type: 'audio/mpeg' });
          url = URL.createObjectURL(finalBlob);
          nombre = `audio-${ts}.mp3`;
          tipo = 'audio/mpeg';
        } catch (e) {
          console.warn(`Conversión a mp3 falló, se guarda en ${extEntrada}`, e);
          finalBlob = blob;
          url = URL.createObjectURL(blob);
          nombre = `audio-${ts}.${extEntrada}`;
        }
        const idAud = 'a' + Date.now() + Math.floor(Math.random() * 1000000);
        setSubiendoAudio(true);
        stream.getTracks().forEach((t) => t.stop());
        let dataUrl = null;
        try {
          dataUrl = await new Promise((resolve, reject) => {
            const rd = new FileReader();
            rd.onload = () => resolve(rd.result);
            rd.onerror = () => reject(rd.error || new Error('No se pudo leer el audio'));
            rd.readAsDataURL(finalBlob);
          });
        } catch (err) {
          console.warn('No se pudo convertir el audio a data URL:', err);
        }
        try {
          if (!currentMatch || !currentMatch.id) throw new Error('Abre primero un partido para guardar la nota');
          if (!dataUrl) throw new Error('No se pudo leer el audio');
          if (finalBlob.size > 7 * 1024 * 1024) throw new Error('Nota demasiado larga para RTDB (máx ~7 MB)');
          // El audio y sus metadatos se guardan en RTDB. `scripts/limpiar-rtdb.mjs`
          // elimina el `dataUrl` a los 30 días y conserva los metadatos de texto.
          await set(ref(db, `matches/${currentMatch.id}/audios/${idAud}`), {
            nombre, fecha: ts, minuto: minutoGrab, tipo, texto: '', dataUrl
          });
        } catch (err) {
          // Sin conexión o sin permisos: la nota queda solo en este navegador.
          const errorSubida = 'No se pudo guardar en la nube: ' + ((err && err.message) || err);
          console.error('Error guardando audio en RTDB:', err);
          const idLocal = 'local-' + idAud;
          let urlLocal = url;
          if (dataUrl) {
            try { await guardarAudioNota(idLocal, dataUrl, ts); urlLocal = dataUrl; }
            catch (err2) { console.warn('No se pudo guardar el audio en IndexedDB:', err2); }
          }
          setAudiosVario((prev) => [...prev, {
            id: idLocal, url: urlLocal, nombre, fecha: ts, minuto: minutoGrab, tipo, texto: '',
            soloLocal: true, errorSubida
          }]);
        } finally {
          setSubiendoAudio(false);
        }
      };
      mr.start();
      setGrabandoAudio(true);
    } catch (err) {
      console.error('Error grabando audio:', err);
      window.alert('No se pudo grabar audio: ' + (err && err.message ? err.message : err));
    }
  };
  const [trackingMode, setTrackingMode] = useState(false);
  const [trackingModel, setTrackingModel] = useState(null);
  const [modelLoading, setModelLoading] = useState(false);
  const [trailPoints, setTrailPoints] = useState([]);
  const [isTracking, setIsTracking] = useState(false);
  const trailCanvasRef = useRef(null);
  const trackingIntervalRef = useRef(null);
  const trailStartRef = useRef(null);
  const lastDetectedRef = useRef(null);

  const checkServerStatus = async () => {
    const urls = [customServerUrl, 'http://localhost:3001', BUILD_SERVER_URL].filter(Boolean);
    for (const url of urls) {
      try {
        const r = await fetch(url + '/api/cortar');
        const d = await r.json();
        if (d.ok === true) {
          setResolvedServerUrl(url);
          setServidorCortesDisponible(true);
          return;
        }
      } catch {}
    }
    setServidorCortesDisponible(false);
  };

  const TAMANO_FRAGMENTO = 64 * 1024 * 1024;
  const subirVideoAlServidor = async (onProgress) => {
    if (!videoFile || !SERVER_URL) throw new Error('No hay vídeo o servidor no disponible');
    if (videoFile.size > 256 * 1024 * 1024) {
      const total = Math.ceil(videoFile.size / TAMANO_FRAGMENTO);
      const initResp = await fetch(SERVER_URL + '/api/upload-init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalChunks: total, name: videoFileName || 'video' })
      });
      if (!initResp.ok) throw new Error('No se pudo iniciar la subida');
      const { uploadId } = await initResp.json();
      for (let i = 0; i < total; i++) {
        const parte = videoFile.slice(i * TAMANO_FRAGMENTO, Math.min((i + 1) * TAMANO_FRAGMENTO, videoFile.size));
        const fd = new FormData();
        fd.append('uploadId', uploadId);
        fd.append('index', String(i));
        fd.append('chunk', parte, 'chunk');
        let ok = false;
        let ultimoError = null;
        for (let intento = 0; intento < 3 && !ok; intento++) {
          try {
            const r = await fetch(SERVER_URL + '/api/upload-chunk', { method: 'POST', body: fd });
            if (!r.ok) { const ed = await r.json().catch(() => ({})); throw new Error((ed && ed.error) || 'Error en fragmento'); }
            ok = true;
          } catch (e) {
            ultimoError = e;
            await new Promise((res) => setTimeout(res, 1000));
          }
        }
        if (!ok) throw ultimoError;
        if (onProgress) onProgress((i + 1) / total);
      }
      const finResp = await fetch(SERVER_URL + '/api/upload-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId })
      });
      if (!finResp.ok) { const ed = await finResp.json().catch(() => ({})); throw new Error((ed && ed.error) || 'Error completando subida'); }
      setVideoUploaded(true);
      return;
    }
    await new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('video', videoFile);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', SERVER_URL + '/api/upload');
      if (onProgress) {
        xhr.upload.onprogress = (ev) => { if (ev.lengthComputable && ev.total > 0) onProgress(ev.loaded / ev.total); };
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) { setVideoUploaded(true); resolve(); return; }
        let msg = 'Error al subir vídeo';
        try { const d = typeof xhr.response === 'string' ? JSON.parse(xhr.response) : xhr.response; if (d && d.error) msg = d.error; } catch (_) {}
        reject(new Error(msg));
      };
      xhr.onerror = () => reject(new Error('No se pudo conectar al servidor'));
      xhr.responseType = 'json';
      xhr.send(formData);
    });
  };

  useEffect(() => {
    checkServerStatus();
    const interval = setInterval(checkServerStatus, 30000);
    return () => clearInterval(interval);
  }, [customServerUrl]);

  useEffect(() => {
    if (!user) return;
    const matchesRef = ref(db, 'matches');
    const unsubscribe = onValue(matchesRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const list = Object.entries(data).map(([id, val]) => ({ ...val, id }));
        // Auto-reparar: si algún partido guardó un campo "id" interno que no coincide con su clave, quitarlo
        Object.entries(data).forEach(([id, val]) => {
          if (val && typeof val === 'object' && val.id && val.id !== id) {
            update(ref(db, `matches/${id}`), { id: null }).catch((e) => console.warn('No se pudo limpiar id interno:', id, e));
          }
        });
        setMatches(list);
      } else {
        setMatches([]);
      }
    });
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    const id = currentMatch && currentMatch.id;
    if (!id) { setAudiosVario([]); return; }
    const audiosRef = ref(db, `matches/${id}/audios`);
    const off = onValue(audiosRef, (snap) => {
      if (!snap.exists()) {
        setAudiosVario((prev) => prev.filter((x) => x && String(x.id || '').startsWith('local-')));
        return;
      }
      const val = snap.val();
      const list = Object.entries(val).map(([key, a]) => ({
        id: key,
        url: (a && (a.dataUrl || a.downloadURL)) || null,
        nombre: a && a.nombre,
        fecha: a && a.fecha,
        minuto: a && a.minuto,
        tipo: a && a.tipo,
        texto: (a && a.texto) || ''
      }));
      setAudiosVario((prev) => {
        const locales = prev.filter((x) => x && String(x.id || '').startsWith('local-'));
        return [...list, ...locales];
      });
    });
    return () => off();
  }, [currentMatch && currentMatch.id]);

  // Retención del audio local: 30 días como máximo.
  useEffect(() => {
    limpiarAudiosAntiguos(DIAS_RETENCION_AUDIO).catch((err) => console.warn('No se pudo limpiar audios antiguos:', err));
  }, [user && user.uid]);

  const handleSaveMatch = async (e) => {
    e.preventDefault();
    if (!homeTeam || !awayTeam || !matchday) return;
    try {
      const matchesRef = ref(db, 'matches');
      const newMatchRef = push(matchesRef);
      const newId = newMatchRef.key;
      await set(newMatchRef, {
        homeTeam,
        awayTeam,
        matchday: Number(matchday),
        homeScore: 0,
        awayScore: 0,
        createdAt: Date.now()
      });
      setHomeTeam('');
      setAwayTeam('');
      setMatchday('');
      resetMatchData();
      setCurrentMatch({ id: newId, homeTeam, awayTeam, matchday: Number(matchday), homeScore: 0, awayScore: 0 });
      setActiveTab('alineacion');
    } catch (err) {
      console.error('Error guardando partido:', err);
      window.alert('Error al guardar el partido: ' + (err && err.message ? err.message : err));
    }
  };

  const handleEdit = (match) => {
    setEditingId(match.id);
    setHomeTeam(match.homeTeam);
    setAwayTeam(match.awayTeam);
    setMatchday(match.matchday);
  };

  const handleDeleteMatch = async (match) => {
    if (!match || !match.id) return;
    if (!window.confirm(`¿Borrar el partido ${match.homeTeam} vs ${match.awayTeam} (J${match.matchday})?`)) return;
    try {
      const duplicados = matches.filter(x => x && x.id !== match.id && Number(x.matchday) === Number(match.matchday));
      // Si el partido borrado está abierto, cerrarlo ANTES (si no, el autoguardado lo recrea)
      if (currentMatch && currentMatch.id === match.id) {
        setCurrentMatch(null);
        resetMatchData();
      }
      await remove(ref(db, `matches/${match.id}`));
      // Verificar que de verdad se borró
      const check = await get(ref(db, `matches/${match.id}`));
      if (check.exists()) {
        window.alert('No se pudo borrar el partido (sigue en la base de datos). Error de permisos o el autoguardado lo volvió a crear. id: ' + match.id);
        return;
      }
      if (duplicados.length > 0) {
        window.alert(`Partido borrado.\nAVISO: quedan ${duplicados.length} partido(s) más con J${match.matchday} (duplicados): ${duplicados.map(d => `${d.homeTeam} vs ${d.awayTeam} (id ${d.id})`).join(', ')}`);
      } else {
        window.alert('Partido borrado correctamente.');
      }
    } catch (err) {
      console.error('Error al borrar el partido:', err);
      window.alert('No se pudo borrar el partido: ' + (err && err.message ? err.message : err));
    }
  };

  const handleUpdateMatch = async (e) => {
    e.preventDefault();
    if (!homeTeam || !awayTeam || !matchday || !editingId) return;
    try {
      await update(ref(db, `matches/${editingId}`), {
        homeTeam,
        awayTeam,
        matchday: Number(matchday)
      });
      setEditingId(null);
      setHomeTeam('');
      setAwayTeam('');
      setMatchday('');
    } catch (err) {
      console.error('Error actualizando partido:', err);
      window.alert('Error al actualizar el partido: ' + (err && err.message ? err.message : err));
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setHomeTeam('');
    setAwayTeam('');
    setMatchday('');
  };

  const resetMatchData = () => {
    setTiroDerechaCount(0);
    setRivalTiroDerechaCount(0);
    setTiroIzquierdaCount(0);
    setTiroFrontalCount(0);
    setFaltaDerechaCount(0);
    setFaltaIzquierdaCount(0);
    setFaltaFrontalCount(0);
    setCentroDerechaCount(0);
    setCentroIzquierdaCount(0);
    setCornerIzquierdaCount(0);
    setCornerDerechaCount(0);
    setRivalTiroIzquierdaCount(0);
    setRivalTiroFrontalCount(0);
    setRivalFaltaDerechaCount(0);
    setRivalFaltaIzquierdaCount(0);
    setRivalFaltaFrontalCount(0);
    setRivalCentroDerechaCount(0);
    setRivalCentroIzquierdaCount(0);
    setRivalCornerIzquierdaCount(0);
    setRivalCornerDerechaCount(0);
    setInicioPropioCount(0);
    setInicioRivalCount(0);
    setOnRivalCount(0);
    setOffRivalCount(0);
    setOnNeutroCount(0);
    setOffNeutroCount(0);
    setPerdidasCount(0);
    setTransicionCount(0);
    setTiroAreaCount(0);
    setRivalTiroAreaCount(0);
    setFueraCount(0);
    setBlocajeCount(0);
    setFinalBocaCount(0);
    setFinalDespCount(0);
    setFinalFueraCount(0);
    setDespejeDefensaCount(0);
    setDespejePorteroCount(0);
    setGolCount(0);
    setGolRivalCount(0);
    setPenalCount(0);
    setPenalFueraCount(0);
    setPenalGolCount(0);
    setPenalGolRivalCount(0);
    setSaqueEsquinaFueraCount(0);
    setInfraccionCount(0);
    setOcasionCount(0);
    setGolesList([]);
    setGolesRivalList([]);
    setPlayers(defaultPlayersList());
    setTimerSeconds(0);
    setTimerRunning(false);
    timerBaseRef.current = 0;
    timerStartMsRef.current = 0;
    setActionLog([]);
    setSustituciones([]);
    setFromRival(false);
    setPeriodo('1ª PARTE');
    setVideoTimeOffset(null);
    setVideoTimeOffset2(null);
  };

  const normalizeArray = (v) => {
    if (!v) return [];
    if (Array.isArray(v)) return v;
    return Object.values(v);
  };

  const isFinMarker = (n) => n === 'FIN' || n === 'FIN 1ª PARTE' || n === 'FIN 2ª PARTE';
  const isPeriodMarker = (n) => n === '1ª PARTE' || n === '2ª PARTE' || isFinMarker(n);
  // Periodos por nombre: el INICIO 1ª se cierra con FIN 1ª (o FIN) y el
  // INICIO 2ª con FIN 2ª (o FIN). Así, aunque el FIN 1ª y el INICIO 2ª
  // compartan hora (47:38), cada periodo cierra con su propio FIN y no
  // se dan duraciones de 00:01.
  const normalizarMarcadorPeriodo = (n) => {
    const s = String(n || '').trim().toUpperCase();
    if (s === 'INICIO 1ª PARTE' || s === 'INICIO 1A PARTE' || s === '1A PARTE') return '1ª PARTE';
    if (s === 'INICIO 2ª PARTE' || s === 'INICIO 2A PARTE' || s === '2A PARTE') return '2ª PARTE';
    if (s === 'FIN 1A PARTE') return 'FIN 1ª PARTE';
    if (s === 'FIN 2A PARTE') return 'FIN 2ª PARTE';
    if (s === 'FIN PARTIDO') return 'FIN';
    return n;
  };
  const construirPeriodos = (log) => {
    const conHora = (log || []).filter(e => e && e.time).map(e => ({ ...e, name: normalizarMarcadorPeriodo(e.name) }));
    const t = (e) => parseTime(e.time);
    // Evita marcadores duplicados (doble clic) que generaban periodos espurios.
    const vistos = new Set();
    const starts = conHora
      .filter(e => e.name === '1ª PARTE' || e.name === '2ª PARTE')
      .filter(e => { const k = e.name + '|' + e.time; if (vistos.has(k)) return false; vistos.add(k); return true; })
      .sort((a, b) => t(a) - t(b));
    const fins = conHora.filter(e => isFinMarker(e.name)).sort((a, b) => t(a) - t(b));
    return starts.map((s, i) => {
      const limite = i + 1 < starts.length ? t(starts[i + 1]) : Infinity;
      const prefijo = s.name === '2ª PARTE' ? 'FIN 2ª PARTE' : 'FIN 1ª PARTE';
      const otroFin = s.name === '2ª PARTE' ? 'FIN 1ª PARTE' : 'FIN 2ª PARTE';
      // Se toma el ÚLTIMO fin válido antes del siguiente periodo: así se
      // ignoran FIN espurios (p.ej. un FIN 1ª PARTE a los 00:03) y se
      // cierra cada parte con su propio FIN aunque compartan hora con el
      // INICIO de la siguiente.
      const candidatosPrefijo = fins.filter(f => f.name === prefijo && t(f) >= t(s) && t(f) <= limite);
      const finPrefijo = candidatosPrefijo.length
        ? candidatosPrefijo.reduce((a, b) => (t(b) > t(a) ? b : a))
        : null;
      const candidatosReserva = fins.filter(f => f.name !== otroFin && t(f) > t(s) && t(f) <= limite);
      const finReserva = candidatosReserva.length
        ? candidatosReserva.reduce((a, b) => (t(b) > t(a) ? b : a))
        : null;
      const fin = finPrefijo || finReserva;
      return { start: s, end: fin || null };
    });
  };
  const periodoDeAccion = (entry) => {
    if (entry && entry.periodo) return entry.periodo;
    let periodo = '1ª PARTE';
    const crono = [...actionLog].reverse();
    for (const e of crono) {
      if (!e) continue;
      if (e.name === '2ª PARTE') periodo = '2ª PARTE';
      if (e === entry) return periodo;
    }
    return periodo;
  };
  const offsetParaPeriodo = (p) => {
    if (p === '2ª PARTE') return videoTimeOffset2 != null ? Math.floor(videoTimeOffset2) : (videoTimeOffset != null ? Math.floor(videoTimeOffset) : 0);
    return videoTimeOffset != null ? Math.floor(videoTimeOffset) : (videoTimeOffset2 != null ? Math.floor(videoTimeOffset2) : 0);
  };
  const offsetParaVideo = (v) => {
    if (videoTimeOffset != null && videoTimeOffset2 != null) {
      const fin1 = [...actionLog].reverse().find((e) => e && (e.name === 'FIN 1ª PARTE' || e.name === 'FIN'));
      if (fin1 && fin1.time) {
        const p = String(fin1.time).split(':').map(Number);
        const limite = ((p[0] || 0) * 60 + (p[1] || 0)) + Math.floor(videoTimeOffset);
        if (v < limite) return Math.floor(videoTimeOffset);
      }
      return Math.floor(videoTimeOffset2);
    }
    return offsetParaPeriodo('2ª PARTE');
  };
  const periodoParaVideo = (v) => {
    if (videoTimeOffset == null || videoTimeOffset2 == null) return '1ª PARTE';
    const fin1 = [...actionLog].reverse().find((e) => e && (e.name === 'FIN 1ª PARTE' || e.name === 'FIN'));
    if (fin1 && fin1.time) {
      const p = String(fin1.time).split(':').map(Number);
      const limite = ((p[0] || 0) * 60 + (p[1] || 0)) + Math.floor(videoTimeOffset);
      if (v < limite) return '1ª PARTE';
    }
    return '2ª PARTE';
  };

  // Devuelve siempre el <video> principal (el de la hoja VÍDEOS), no la vista
  // previa de la accion seleccionada. Asi pulsar un tiempo siempre mueve la
  // barra correcta aunque el ref compartido haya quedado a null.
  const videoPrincipal = () => {
    const v = typeof document !== 'undefined' ? document.querySelector('#video-container video') : null;
    if (v) return v;
    return (videoRef.current && videoRef.current.isConnected) ? videoRef.current : null;
  };

  // Cortes generados (se guardan para no perderlos al generar el siguiente).
  const descargarCorte = async (gen) => {
    if (!gen || !gen.blob) return;
    let blob = gen.blob;
    const trailData = gen.trail;
    if (trailData && trailData.points && trailData.points.length >= 2) {
      try { blob = await compositeVideoWithOverlay(gen.blob, trailData); } catch (_) {}
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = gen.name + (blob.type.includes('webm') ? '.webm' : '.mp4');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };
  const borrarCorte = (key) => {
    const it = cortesGenerados.find(c => c.key === key);
    if (it && it.url) URL.revokeObjectURL(it.url);
    setCortesGenerados(prev => prev.filter(c => c.key !== key));
  };
  const borrarCortesTodos = () => {
    cortesGenerados.forEach(g => { if (g && g.url) URL.revokeObjectURL(g.url); });
    setCortesGenerados([]);
  };
  const descargarCortesTodos = async () => {
    if (!cortesGenerados.length) return;
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      for (const gen of cortesGenerados) {
        let blob = gen.blob;
        if (gen.trail && gen.trail.points && gen.trail.points.length >= 2) {
          try { blob = await compositeVideoWithOverlay(gen.blob, gen.trail); } catch (_) {}
        }
        zip.file(gen.name + (blob.type.includes('webm') ? '.webm' : '.mp4'), blob);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cortes_varios.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (e) { setCorteError('No se pudieron empaquetar los cortes: ' + (e && e.message ? e.message : e)); }
  };

  // Al cambiar o quitar el vídeo se descartan los cortes generados (dejan de ser válidos).
  useEffect(() => {
    setCortesGenerados(prev => {
      prev.forEach(g => { if (g && g.url) URL.revokeObjectURL(g.url); });
      return [];
    });
    setVariosItems([]);
    setVariosBaseTimes({});
  }, [videoUrl]);

  const videosPorPartidoRef = useRef({});

  const guardarVideoActual = () => {
    if (currentMatch && currentMatch.id) {
      videosPorPartidoRef.current[currentMatch.id] = {
        file: videoFile,
        fileName: videoFileName,
        url: videoUrl,
        offset: videoTimeOffset,
        offset2: videoTimeOffset2,
        uploaded: videoUploaded
      };
    }
  };

  const restaurarVideoPartido = (matchId) => {
    const g = videosPorPartidoRef.current[matchId];
    if (g && g.url) {
      setVideoFile(g.file);
      setVideoFileName(g.fileName || '');
      setVideoUrl(g.url);
      // Mantener los offsets del partido si el vídeo en memoria no tiene sync
      if (g.offset != null) setVideoTimeOffset(g.offset);
      if (g.offset2 != null) setVideoTimeOffset2(g.offset2);
      setVideoUploaded(false);
      if (g.file) comprobarCacheServidor(g.file, g.fileName);
    } else {
      setVideoFile(null);
      setVideoFileName('');
      setVideoUrl(null);
      // No se borran los offsets: ya se restauraron desde el partido en
      // applyMatchData, así que al cargar solo el vídeo siguen visibles y no
      // hace falta volver a sincronizar.
      setVideoUploaded(false);
    }
    setAccionSeleccionada(null);
    setPreviewVideoUrl(null);
    setPreviewNombres([]);
    setCorteError('');
  };

  const applyMatchData = (match, keepCurrent = false, skipPlayers = false) => {
    resetMatchData();
    if (!skipPlayers) {
      let rawPlayers = match.players ? normalizeArray(match.players) : defaultPlayersList();
      rawPlayers = rawPlayers.map(p => p && p.name ? { ...p, name: normalizePlayerName(p.name) } : p);
      while (rawPlayers.length < 24) rawPlayers.push({ name: '', status: '-' });
      setPlayers(rawPlayers.slice(0, 40));
    }
    const logAcciones = {};
    normalizeArray(match.actionLog).forEach(e => {
      if (e && e.type === 'accion' && !isPeriodMarker(e.name)) {
        logAcciones[e.name] = (logAcciones[e.name] || 0) + 1;
      }
    });
    setTiroDerechaCount(Math.max(match.tiroDerechaCount ?? 0, logAcciones['TIRO DERECHA'] || 0));
    setTiroAreaCount(Math.max(match.tiroAreaCount ?? 0, logAcciones['TIRO AREA'] || 0));
    setRivalTiroDerechaCount(Math.max(match.rivalTiroDerechaCount ?? 0, logAcciones['RIVAL TIRO DERECHA'] || 0));
    setRivalTiroAreaCount(Math.max(match.rivalTiroAreaCount ?? 0, logAcciones['RIVAL TIRO AREA'] || 0));
    setTiroIzquierdaCount(Math.max(match.tiroIzquierdaCount ?? 0, logAcciones['TIRO IZQUIERDA'] || 0));
    setTiroFrontalCount(Math.max(match.tiroFrontalCount ?? 0, logAcciones['TIRO FRONTAL'] || 0));
    setFaltaDerechaCount(Math.max(match.faltaDerechaCount ?? 0, logAcciones['FALTA DERECHA'] || 0));
    setFaltaIzquierdaCount(Math.max(match.faltaIzquierdaCount ?? 0, logAcciones['FALTA IZQUIERDA'] || 0));
    setFaltaFrontalCount(Math.max(match.faltaFrontalCount ?? 0, logAcciones['FALTA FRONTAL'] || 0));
    setCentroDerechaCount(Math.max(match.centroDerechaCount ?? 0, logAcciones['CENTRO DERECHA'] || 0));
    setCentroIzquierdaCount(Math.max(match.centroIzquierdaCount ?? 0, logAcciones['CENTRO IZQUIERDA'] || 0));
    setCornerIzquierdaCount(Math.max(match.cornerIzquierdaCount ?? 0, logAcciones['CORNER IZQUIERDA'] || 0));
    setCornerDerechaCount(Math.max(match.cornerDerechaCount ?? 0, logAcciones['CORNER DERECHA'] || 0));
    setRivalTiroIzquierdaCount(Math.max(match.rivalTiroIzquierdaCount ?? 0, logAcciones['RIVAL TIRO IZQUIERDA'] || 0));
    setRivalTiroFrontalCount(Math.max(match.rivalTiroFrontalCount ?? 0, logAcciones['RIVAL TIRO FRONTAL'] || 0));
    setRivalFaltaDerechaCount(Math.max(match.rivalFaltaDerechaCount ?? 0, logAcciones['RIVAL FALTA DERECHA'] || 0));
    setRivalFaltaIzquierdaCount(Math.max(match.rivalFaltaIzquierdaCount ?? 0, logAcciones['RIVAL FALTA IZQUIERDA'] || 0));
    setRivalFaltaFrontalCount(Math.max(match.rivalFaltaFrontalCount ?? 0, logAcciones['RIVAL FALTA FRONTAL'] || 0));
    setRivalCentroDerechaCount(Math.max(match.rivalCentroDerechaCount ?? 0, logAcciones['RIVAL CENTRO DERECHA'] || 0));
    setRivalCentroIzquierdaCount(Math.max(match.rivalCentroIzquierdaCount ?? 0, logAcciones['RIVAL CENTRO IZQUIERDA'] || 0));
    setRivalCornerIzquierdaCount(Math.max(match.rivalCornerIzquierdaCount ?? 0, logAcciones['RIVAL CORNER IZQUIERDA'] || 0));
    setRivalCornerDerechaCount(Math.max(match.rivalCornerDerechaCount ?? 0, logAcciones['RIVAL CORNER DERECHA'] || 0));
    setInicioPropioCount(Math.max(match.inicioPropioCount ?? 0, logAcciones['INICIO PROPIO'] || 0));
    setInicioRivalCount(Math.max(match.inicioRivalCount ?? 0, logAcciones['INICIO RIVAL'] || 0));
    setOnRivalCount(Math.max(match.onRivalCount ?? 0, logAcciones['ON RIVAL'] || 0));
    setOffRivalCount(Math.max(match.offRivalCount ?? 0, logAcciones['OFF RIVAL'] || 0));
    setOnNeutroCount(Math.max(match.onNeutroCount ?? 0, logAcciones['ON NEUTRO'] || 0, logAcciones['ON PROPIO'] || 0));
    setOffNeutroCount(Math.max(match.offNeutroCount ?? 0, logAcciones['OFF NEUTRO'] || 0, logAcciones['OFF PROPIO'] || 0));
    setPerdidasCount(Math.max(match.perdidasCount ?? 0, logAcciones['PÉRDIDAS'] || 0));
    setTransicionCount(Math.max(match.transicionCount ?? 0, logAcciones['TRANSICION'] || 0));
    setFaltasPropiasCount(Math.max(match.faltasPropiasCount ?? 0, logAcciones['FALTAS PROPIAS'] || 0));
    setFaltasRivalCount(Math.max(match.faltasRivalCount ?? 0, logAcciones['FALTAS RIVAL'] || 0));
    setFueraCount(match.fueraCount ?? 0);
    setBlocajeCount(match.blocajeCount ?? 0);
    setFinalBocaCount(match.finalBocaCount ?? 0);
    setFinalDespCount(match.finalDespCount ?? 0);
    setFinalFueraCount(match.finalFueraCount ?? 0);
    setDespejeDefensaCount(match.despejeDefensaCount ?? 0);
    setDespejePorteroCount(match.despejePorteroCount ?? 0);
    setGolCount(match.golCount ?? 0);
    setGolRivalCount(match.golRivalCount ?? 0);
    setPenalCount(match.penalCount ?? 0);
    setPenalFueraCount(match.penalFueraCount ?? 0);
    setPenalGolCount(match.penalGolCount ?? 0);
    setPenalGolRivalCount(match.penalGolRivalCount ?? 0);
    setSaqueEsquinaFueraCount(match.saqueEsquinaFueraCount ?? 0);
    setInfraccionCount(match.infraccionCount ?? 0);
    setOcasionCount(match.ocasionCount ?? 0);
    setGolesList(normalizeArray(match.golesList));
    setGolesRivalList(normalizeArray(match.golesRivalList));
    if (!skipPlayers) {
      let rawPlayers = match.players ? normalizeArray(match.players) : defaultPlayersList();
      rawPlayers = rawPlayers.map(p => p && p.name ? { ...p, name: normalizePlayerName(p.name) } : p);
      while (rawPlayers.length < 24) rawPlayers.push({ name: '', status: '-' });
      setPlayers(rawPlayers.slice(0, 40));
    }
    setTimerSeconds(match.timerSeconds ?? 0);
    setTimerRunning(match.timerRunning ?? false);
    if (match.timerRunning) {
      timerBaseRef.current = match.timerSeconds ?? 0;
      timerStartMsRef.current = Date.now();
    }
    setActionLog(normalizeArray(match.actionLog));
    setSustituciones(normalizeArray(match.sustituciones));
    // Restaurar offsets de sincronización del vídeo guardados en el partido,
    // para no tener que volver a sincronizar al reabrirlo: basta con cargar
    // el vídeo y los offsets ya estarán visibles.
    setVideoTimeOffset(match.videoTimeOffset != null ? match.videoTimeOffset : null);
    setVideoTimeOffset2(match.videoTimeOffset2 != null ? match.videoTimeOffset2 : null);
    if (!keepCurrent) setCurrentMatch(match);
  };

  const handleOpenMatch = async (match) => {
    setActiveTab('alineacion');
    if (!currentMatch || currentMatch.id !== match.id) {
      guardarVideoActual();
      applyMatchData(match, false);
      restaurarVideoPartido(match.id);
    } else {
      applyMatchData(match, false);
    }
  };

  const buildMatchPayload = () => sanitizeForFirebase({
      tiroDerechaCount,
      tiroAreaCount,
      rivalTiroDerechaCount,
      rivalTiroAreaCount,
      tiroIzquierdaCount,
      tiroFrontalCount,
      faltaDerechaCount,
      faltaIzquierdaCount,
      faltaFrontalCount,
      centroDerechaCount,
      centroIzquierdaCount,
      cornerIzquierdaCount,
      cornerDerechaCount,
      rivalTiroIzquierdaCount,
      rivalTiroFrontalCount,
      rivalFaltaDerechaCount,
      rivalFaltaIzquierdaCount,
      rivalFaltaFrontalCount,
      rivalCentroDerechaCount,
      rivalCentroIzquierdaCount,
      rivalCornerIzquierdaCount,
      rivalCornerDerechaCount,
      inicioPropioCount,
      inicioRivalCount,
      onRivalCount,
      offRivalCount,
      onNeutroCount,
      offNeutroCount,
      perdidasCount,
      transicionCount,
      faltasPropiasCount,
      faltasRivalCount,
      fueraCount,
      blocajeCount,
      finalBocaCount,
      finalDespCount,
      finalFueraCount,
      despejeDefensaCount,
      despejePorteroCount,
      golCount: golesList.filter(esGolPropio).length,
      golRivalCount: golesRivalList.length,
      penalCount,
      penalFueraCount,
      penalGolCount,
      penalGolRivalCount,
      saqueEsquinaFueraCount,
      infraccionCount,
      ocasionCount,
      golesList,
      golesRivalList,
      players,
      timerSeconds,
      timerRunning,
      actionLog,
      sustituciones,
      videoTimeOffset,
      videoTimeOffset2
    });

  const saveMatchData = async (id) => {
    if (!id) return;
    const payload = buildMatchPayload();
    try {
      const matchRef = ref(db, `matches/${id}`);
      await update(matchRef, payload);
      setSaveError('');
    } catch (err) {
      console.error('Error guardando datos del partido:', err);
      setSaveError('No se pudieron guardar los datos: ' + (err && err.message ? err.message : err));
    }
  };

  // A. Copia local del partido (funciona sin conexión): localStorage + descarga JSON
  const guardarCopiaLocal = (silencioso = false) => {
    if (!currentMatch) { if (!silencioso) alert('No hay partido abierto para guardar'); return; }
    try {
      const payload = buildMatchPayload();
      const entry = {
        app: 'futboltotal-copia-partido', version: 1,
        savedAt: Date.now(),
        matchId: currentMatch.id,
        homeTeam: currentMatch.homeTeam, awayTeam: currentMatch.awayTeam, matchday: currentMatch.matchday,
        payload
      };
      const raw = JSON.stringify(entry);
      try {
        localStorage.setItem(`ft_copia_${currentMatch.id}`, raw);
        localStorage.setItem(`ft_copia_${currentMatch.id}_meta`, JSON.stringify({ savedAt: entry.savedAt }));
      } catch {
        if (!silencioso) alert('Copia generada, pero no cupo en el almacenamiento local: conserva el archivo descargado.');
      }
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `datos J${currentMatch.matchday || '?'}_${currentMatch.homeTeam || ''}_vs_${currentMatch.awayTeam || ''}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (!silencioso) alert('Copia local guardada (' + new Date(entry.savedAt).toLocaleString() + ')');
    } catch (err) {
      if (!silencioso) alert('No se pudo guardar la copia: ' + (err?.message || err));
      else console.error('Error en la copia local automática:', err);
    }
  };

  const exportarCopiaDeMatch = (m) => {
    if (!m) return;
    if (currentMatch && currentMatch.id === m.id) { guardarCopiaLocal(); return; }
    try {
      const norm = (v) => (Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []));
      const payload = sanitizeForFirebase({
        ...m,
        players: norm(m.players),
        actionLog: norm(m.actionLog),
        golesList: norm(m.golesList),
        golesRivalList: norm(m.golesRivalList),
        sustituciones: norm(m.sustituciones)
      });
      delete payload.id;
      const entry = {
        app: 'futboltotal-copia-partido', version: 1,
        savedAt: Date.now(),
        matchId: m.id,
        homeTeam: m.homeTeam, awayTeam: m.awayTeam, matchday: m.matchday,
        payload
      };
      const raw = JSON.stringify(entry);
      try {
        localStorage.setItem(`ft_copia_${m.id}`, raw);
        localStorage.setItem(`ft_copia_${m.id}_meta`, JSON.stringify({ savedAt: entry.savedAt }));
      } catch {
        alert('Copia generada, pero no cupo en el almacenamiento local: conserva el archivo descargado.');
      }
      const blob = new Blob([raw], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `datos J${m.matchday || '?'}_${m.homeTeam || ''}_vs_${m.awayTeam || ''}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      alert('Copia local guardada (' + new Date(entry.savedAt).toLocaleString() + ')');
    } catch (err) {
      alert('No se pudo guardar la copia: ' + (err?.message || err));
    }
  };

  const aplicarCopiaLocal = (entry) => {
    if (!entry || !entry.payload || !Array.isArray(entry.payload.actionLog) || !Array.isArray(entry.payload.players)) {
      alert('Archivo de copia no válido'); return;
    }
    const base = entry.matchId
      ? { id: entry.matchId, homeTeam: entry.homeTeam, awayTeam: entry.awayTeam, matchday: entry.matchday }
      : (currentMatch || {});
    applyMatchData({ ...base, ...entry.payload }, false);
    alert('Copia restaurada. Pulsa GUARDAR o EXPORTAR para conservarla en Firebase.');
  };

  const recuperarCopiaArchivo = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.onchange = () => {
      const file = inp.files && inp.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try { aplicarCopiaLocal(JSON.parse(reader.result)); }
        catch { alert('No se pudo leer el archivo de copia'); }
      };
      reader.readAsText(file);
    };
    inp.click();
  };

  const recuperarCopiaMemoria = () => {
    if (!currentMatch) { alert('Abre primero el partido'); return; }
    try {
      const raw = localStorage.getItem(`ft_copia_${currentMatch.id}`);
      if (!raw) { alert('No hay copia local guardada para este partido'); return; }
      aplicarCopiaLocal(JSON.parse(raw));
    } catch { alert('No se pudo leer la copia local'); }
  };

  const addCadeteToAlineacion = async (matchId, name) => {
    const norm = normalizePlayerName(name);
    if (!matchId || !norm) return;
    try {
      const pRef = ref(db, `matches/${matchId}/players`);
      const snap = await get(pRef);
      let list = normalizeArray(snap.exists() ? snap.val() : []);
      if (list.some(p => p && normalizePlayerName(p.name) === norm)) return;
      const emptyIdx = list.findIndex(p => !p || !p.name);
      if (emptyIdx !== -1) {
        list[emptyIdx] = { ...list[emptyIdx], name: norm, status: '-', esCadete: true };
      } else {
        list = [...list, { name: norm, status: '-', esCadete: true }];
      }
      await set(pRef, sanitizeForFirebase(list));
      setCadetesInsertOk(true);
      setTimeout(() => setCadetesInsertOk(false), 2500);
      if (currentMatch && currentMatch.id === matchId) {
        setPlayers(prev => {
          if (prev.some(p => p && normalizePlayerName(p.name) === norm)) return prev;
          const copy = [...prev];
          let idx = copy.findIndex(q => !q.name);
          if (idx === -1) {
            copy.push({ name: '', status: '-' });
            idx = copy.length - 1;
          }
          copy[idx] = { ...copy[idx], name: norm, status: '-', esCadete: true };
          return copy;
        });
      }
    } catch (err) {
      console.error('Error añadiendo cadete a alineación:', err);
    }
  };

  const esCadete = (name) => {
    const norm = normalizePlayerName(name);
    if (!norm) return false;
    if ((cadetesByMatch[currentMatch?.id] || []).some(n => normalizePlayerName(n) === norm)) return true;
    return players.some(p => p && p.esCadete && normalizePlayerName(p.name) === norm);
  };

  const esCadeteGlobal = (name) => {
    const norm = normalizePlayerName(name);
    if (!norm) return false;
    for (const arr of Object.values(cadetesByMatch)) {
      if ((arr || []).some(n => normalizePlayerName(n) === norm)) return true;
    }
    if (esCadete(name)) return true;
    for (const m of matches) {
      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
      if (pl.some(p => p && p.esCadete && normalizePlayerName(p.name) === norm)) return true;
    }
    return false;
  };

  const handleBackToList = async () => {
    if (currentMatch) {
      try {
        await saveMatchData(currentMatch.id);
      } catch (err) {
        console.error('Error guardando datos del partido:', err);
      }
    }
    guardarVideoActual();
    setCurrentMatch(null);
    resetMatchData();
  };

  useEffect(() => {
    if (!currentMatch) return;
    saveMatchData(currentMatch.id);
  }, [currentMatch, tiroDerechaCount, tiroAreaCount, rivalTiroDerechaCount, rivalTiroAreaCount, tiroIzquierdaCount, tiroFrontalCount, faltaDerechaCount, faltaIzquierdaCount, faltaFrontalCount, centroDerechaCount, centroIzquierdaCount, cornerIzquierdaCount, cornerDerechaCount, rivalTiroIzquierdaCount, rivalTiroFrontalCount, rivalFaltaDerechaCount, rivalFaltaIzquierdaCount, rivalFaltaFrontalCount, rivalCentroDerechaCount, rivalCentroIzquierdaCount, rivalCornerIzquierdaCount, rivalCornerDerechaCount, inicioPropioCount, inicioRivalCount, onRivalCount, offRivalCount, onNeutroCount, offNeutroCount,       perdidasCount,
      transicionCount, faltasPropiasCount, faltasRivalCount,
      fueraCount,
      blocajeCount,
      finalBocaCount,
      finalDespCount,
      finalFueraCount,
      despejeDefensaCount, despejePorteroCount, golCount,       golRivalCount,
      penalCount,
      penalFueraCount,
      penalGolCount,
      penalGolRivalCount,
      saqueEsquinaFueraCount, infraccionCount, ocasionCount, golesList, golesRivalList, players, timerSeconds, timerRunning, actionLog, sustituciones, videoTimeOffset, videoTimeOffset2]);
  useEffect(() => { setGolCount(golesList.filter(esGolPropio).length); }, [golesList]);
  useEffect(() => { setGolRivalCount(golesRivalList.length); }, [golesRivalList]);

  // Auto-exportar (botón EXPORTAR de la hoja ACCIONES) al alcanzar cada 15:00 de partido:
  // 15:00, 30:00, 45:00, 60:00, 75:00 y 90:00. Se hace en silencio (sin popup) para no
  // congelar el contador, que avanza por setInterval.
  const prevTimerRef = useRef(timerSeconds);
  useEffect(() => {
    const prev = prevTimerRef.current;
    prevTimerRef.current = timerSeconds;
    if (!timerRunning || !currentMatch) return;
    if (timerSeconds === prev + 1 && timerSeconds > 0 && timerSeconds % 900 === 0) {
      guardarCopiaLocal(true);
    }
  }, [timerSeconds, timerRunning, currentMatch]);

  // Autoguardado cada 5 minutos: solo copia interna en el navegador (localStorage). No genera ficheros.
  const buildPayloadRef = useRef();
  buildPayloadRef.current = buildMatchPayload;
  useEffect(() => {
    const matchId = currentMatch && currentMatch.id;
    if (!matchId) return;
    const guardar = () => {
      try {
        const payload = buildPayloadRef.current();
        const entry = {
          app: 'futboltotal-copia-partido', version: 1,
          savedAt: Date.now(),
          matchId,
          homeTeam: currentMatch.homeTeam, awayTeam: currentMatch.awayTeam, matchday: currentMatch.matchday,
          payload
        };
        localStorage.setItem(`ft_copia_${matchId}`, JSON.stringify(entry));
        localStorage.setItem(`ft_copia_${matchId}_meta`, JSON.stringify({ savedAt: entry.savedAt }));
      } catch (_) { /* sin espacio local: se ignora */ }
    };
    guardar();
    const iv = setInterval(guardar, 5 * 60 * 1000);
    return () => clearInterval(iv);
  }, [currentMatch && currentMatch.id]);

  const generarTodosLosCortes = async () => {
    if (!videoFile) {
      setCorteError('Selecciona primero el archivo de vídeo');
      return;
    }
    const excludedNames = ['1ª PARTE', '2ª PARTE', 'FIN', 'FIN 1ª PARTE', 'FIN 2ª PARTE'];
    const acciones = actionLog.filter(e => e && e.time && e.type !== 'finalizacion' && !excludedNames.includes(e.name) && (filtroAccion === '' || filtroAccion === '__notas__' || e.name === filtroAccion));
    if (acciones.length === 0) {
      setCorteError('No hay acciones registradas para cortar');
      return;
    }
    setCorteError('');
    setCortandoTodos(true);
    setCorteProgress(0);
    try {
      const base = videoFileName.replace(/\.[^.]+$/, '') || 'partido';
      const cortes = acciones.map(e => {
        const offsetSecs = offsetParaPeriodo(periodoDeAccion(e));
        const parts = String(e.time).split(':').map(Number);
        const actionSecs = (parts[0] || 0) * 60 + (parts[1] || 0);
        const ajuste = ajusteAcciones[e.name + '_' + e.time] || 0;
        const ajusteFin = ajusteAccionesFin[e.name + '_' + e.time] || 0;
        const totalSecs = Math.max(0, actionSecs + offsetSecs + ajuste);
        const finSecs = totalSecs + 5 + ajusteFin;
        const duracion = Math.max(1, finSecs - totalSecs);
        const mm = String(Math.floor(totalSecs / 60)).padStart(2, '0');
        const ss = String(totalSecs % 60).padStart(2, '0');
        const adjustedTime = `${mm}:${ss}`;
        return { time: adjustedTime, name: `${base}_corte_${adjustedTime}`, duracion: String(duracion) };
      });
      const tryServerBatch = async () => {
        if (!videoUploaded) {
          await subirVideoAlServidor((f) => setCorteProgress(Math.round(f * 100)));
        }
        const resp = await fetch(SERVER_URL + '/api/cortar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cortes })
        });
        if (!resp.ok) { const errData = await resp.json().catch(() => ({})); throw new Error(errData.error || 'Error en el servidor'); }
        const contentType = resp.headers.get('content-type') || '';
        if (contentType.includes('application/zip')) {
          const zipBlob = await resp.blob();
          const url = URL.createObjectURL(zipBlob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${base}_cortes.zip`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
        } else {
          const videoBlob = await resp.blob();
          const url = URL.createObjectURL(videoBlob);
          const a = document.createElement('a');
          a.href = url;
          a.download = cortes[0].name + '.mp4';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
        }
      };
      if (servidorCortesDisponible) {
        try {
          await tryServerBatch();
          return;
        } catch (serverErr) {
          console.warn('Servidor falló, reintentando...', serverErr.message);
          await new Promise(r => setTimeout(r, 2000));
          try {
            await tryServerBatch();
            return;
          } catch (serverErr2) {
            console.warn('Servidor no disponible, reintentando una vez más...', serverErr2.message);
            setServidorCortesDisponible(false);
            await new Promise(r => setTimeout(r, 3000));
            checkServerStatus();
            try {
              await tryServerBatch();
              return;
            } catch (serverErr3) {
              setServidorCortesDisponible(false);
            }
          }
        }
      }
      if (!isBrowserCutSupported(videoFile)) {
        setCorteError('Servidor no detectado, reintentando conexión...');
        checkServerStatus();
        await new Promise(r => setTimeout(r, 2000));
        try {
          await tryServerBatch();
          return;
        } catch (finalErr) {
          throw new Error('El archivo supera los 4 GB y el servidor de cortes no está disponible. Comprime el vídeo en la pestaña de vídeo o inicia el servidor con: node server.js');
        }
      }
      {
        const results = await cutVideoMultiple(videoFile, cortes, (p) => setCorteProgress(p));
        if (results.length === 1) {
          const url = URL.createObjectURL(results[0].blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = results[0].name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
        } else {
          const JSZip = (await import('jszip')).default;
          const zip = new JSZip();
          for (const r of results) zip.file(r.name, r.blob);
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          const url = URL.createObjectURL(zipBlob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${base}_cortes.zip`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
        }
      }
    } catch (err) {
      console.error('Error cortes:', err);
      setCorteError('Error: ' + (err.message || err));
    } finally {
      setCortandoTodos(false);
    }
  };

  const generarPreviewCorte = async () => {
    if (!videoFile) {
      setCorteError('Selecciona primero el archivo de vídeo');
      return;
    }
    const excludedNames = ['1ª PARTE', '2ª PARTE', 'FIN', 'FIN 1ª PARTE', 'FIN 2ª PARTE'];
    const acciones = actionLog.filter(e => e && e.time && e.type !== 'finalizacion' && !excludedNames.includes(e.name) && (filtroAccion === '' || filtroAccion === '__notas__' || e.name === filtroAccion));
    if (acciones.length === 0) {
      setCorteError('No hay acciones para generar');
      return;
    }
    setGenerandoPreview(true);
    setCorteError('');
    try {
      const base = videoFileName.replace(/\.[^.]+$/, '') || 'partido';
      const cortes = acciones.map(e => {
        const offsetSecs = offsetParaPeriodo(periodoDeAccion(e));
        const parts = String(e.time).split(':').map(Number);
        const actionSecs = (parts[0] || 0) * 60 + (parts[1] || 0);
        const ajuste = ajusteAcciones[e.name + '_' + e.time] || 0;
        const ajusteFin = ajusteAccionesFin[e.name + '_' + e.time] || 0;
        const totalSecs = Math.max(0, actionSecs + offsetSecs - 2 + ajuste);
        const finSecs = totalSecs + 5 + ajusteFin;
        const duracion = Math.max(1, finSecs - totalSecs);
        const mm = String(Math.floor(totalSecs / 60)).padStart(2, '0');
        const ss = String(totalSecs % 60).padStart(2, '0');
        const adjustedTime = `${mm}:${ss}`;
        return { time: adjustedTime, name: `${base}_corte_${adjustedTime}`, actionName: e.name, duracion: String(duracion) };
      });
      const nameCount = {};
      const nombres = cortes.map(c => {
        nameCount[c.actionName] = (nameCount[c.actionName] || 0) + 1;
        const count = nameCount[c.actionName];
        const total = acciones.filter(a => a.name === c.actionName).length;
        return total > 1 ? `${c.actionName} ${count}` : c.actionName;
      });
      const results = await cutVideoMultiple(videoFile, cortes);
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const r of results) zip.file(r.name, r.blob);
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      if (previewVideoUrl) URL.revokeObjectURL(previewVideoUrl);
      setPreviewVideoUrl(URL.createObjectURL(zipBlob));
      setPreviewNombres(nombres);
    } catch (err) {
      console.error('Error preview:', err);
      setCorteError('Error: ' + (err.message || err));
    } finally {
      setGenerandoPreview(false);
    }
  };

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const parseTime = (str) => {
    const [m, s] = str.split(':').map(Number);
    return (m || 0) * 60 + (s || 0);
  };

  const logAction = (name, type = 'accion') => {
    const isTimerButton = isPeriodMarker(name);
    // Se puede taguear con PAUSE activo (tiempo congelado), también al
    // completar una acción en FINALIZACIONES con el reloj pausado.
    if (!timerRunning && !isTimerButton && !timersPausados) {
      setContadorWarning(true);
      setTimeout(() => setContadorWarning(false), 2500);
      return false;
    }
    if (type === 'accion') {
      lastAccionRef.current = name;
    }
    setActionLog(prev => [{ name, time: formatTime(timerSeconds), type }, ...prev]);
    return true;
  };

  // Cambia de hoja recordando desde cuál se abre FINALIZACIONES, para volver
  // a ella al taguear el resultado (por ejemplo desde PANTALLA).
  const cambiarHoja = (destino) => {
    if (destino === 'finalizaciones' && activeTab !== 'finalizaciones') {
      hojaOrigenFinalizacionesRef.current = activeTab === 'tomadatos' ? 'tomadatos' : 'acciones';
    }
    setActiveTab(destino);
  };

  const volverDeFinalizaciones = () => setActiveTab(hojaOrigenFinalizacionesRef.current);

  const decrementCounter = (name) => {
    const map = {
      'TIRO DERECHA': setTiroDerechaCount,
      'TIRO AREA': setTiroAreaCount,
      'TIRO IZQUIERDA': setTiroIzquierdaCount,
      'TIRO FRONTAL': setTiroFrontalCount,
      'FALTA DERECHA': setFaltaDerechaCount,
      'FALTA IZQUIERDA': setFaltaIzquierdaCount,
      'FALTA FRONTAL': setFaltaFrontalCount,
      'CENTRO DERECHA': setCentroDerechaCount,
      'CENTRO IZQUIERDA': setCentroIzquierdaCount,
      'CORNER IZQUIERDA': setCornerIzquierdaCount,
      'CORNER DERECHA': setCornerDerechaCount,
      'RIVAL TIRO DERECHA': setRivalTiroDerechaCount,
      'RIVAL TIRO AREA': setRivalTiroAreaCount,
      'RIVAL TIRO IZQUIERDA': setRivalTiroIzquierdaCount,
      'RIVAL TIRO FRONTAL': setRivalTiroFrontalCount,
      'RIVAL FALTA DERECHA': setRivalFaltaDerechaCount,
      'RIVAL FALTA IZQUIERDA': setRivalFaltaIzquierdaCount,
      'RIVAL FALTA FRONTAL': setRivalFaltaFrontalCount,
      'RIVAL CENTRO DERECHA': setRivalCentroDerechaCount,
      'RIVAL CENTRO IZQUIERDA': setRivalCentroIzquierdaCount,
      'RIVAL CORNER IZQUIERDA': setRivalCornerIzquierdaCount,
      'RIVAL CORNER DERECHA': setRivalCornerDerechaCount,
      'INICIO PROPIO': setInicioPropioCount,
      'INICIO RIVAL': setInicioRivalCount,
      'ON RIVAL': setOnRivalCount,
      'ON NEUTRO': setOnNeutroCount,
      'ON PROPIO': setOnNeutroCount,
      'OFF RIVAL': setOffRivalCount,
      'OFF NEUTRO': setOffNeutroCount,
      'OFF PROPIO': setOffNeutroCount,
    'PÉRDIDAS': setPerdidasCount,
    'TRANSICION': setTransicionCount,
    'FALTAS PROPIAS': setFaltasPropiasCount,
    'FALTAS RIVAL': setFaltasRivalCount,
      'TRANSICION': setTransicionCount,
      'OCASION': setOcasionCount,
      'FUERA': setFueraCount,
      'BLOCAJE': setBlocajeCount,
      'DESPEJE DEFENSA': setDespejeDefensaCount,
      'DESPEJE PORTERO': setDespejePorteroCount,
      'SAQUE DE ESQUINA': setSaqueEsquinaFueraCount,
      'GOL': setGolCount,
      'GOL RIVAL': setGolRivalCount,
      'PENAL + FUERA': (fn) => { setPenalCount(fn); setPenalFueraCount(fn); },
      'PENAL + GOL': (fn) => { setPenalCount(fn); setPenalGolCount(fn); },
      'PENAL + GOL RIVAL': (fn) => { setPenalCount(fn); setPenalGolRivalCount(fn); },
      'INFRACCION': setInfraccionCount
    };
    const setter = map[name];
    if (setter) {
      setter(prev => Math.max(0, prev - 1));
    }
    if (name === 'GOL' || name === 'PENAL + GOL') {
      setGolesList(prev => prev.slice(0, -1));
    }
    if (name === 'GOL RIVAL') {
      setGolesRivalList(prev => prev.slice(0, -1));
    }
  };

  // Recalcula todos los contadores a partir del listado de acciones para que
  // siempre estén sincronizados (evita contadores "fantasma" al borrar acciones).
  const ACCION_COUNTERS = {
    'TIRO DERECHA': setTiroDerechaCount,
    'TIRO AREA': setTiroAreaCount,
    'TIRO IZQUIERDA': setTiroIzquierdaCount,
    'TIRO FRONTAL': setTiroFrontalCount,
    'FALTA DERECHA': setFaltaDerechaCount,
    'FALTA IZQUIERDA': setFaltaIzquierdaCount,
    'FALTA FRONTAL': setFaltaFrontalCount,
    'CENTRO DERECHA': setCentroDerechaCount,
    'CENTRO IZQUIERDA': setCentroIzquierdaCount,
    'CORNER IZQUIERDA': setCornerIzquierdaCount,
    'CORNER DERECHA': setCornerDerechaCount,
    'RIVAL TIRO DERECHA': setRivalTiroDerechaCount,
    'RIVAL TIRO AREA': setRivalTiroAreaCount,
    'RIVAL TIRO IZQUIERDA': setRivalTiroIzquierdaCount,
    'RIVAL TIRO FRONTAL': setRivalTiroFrontalCount,
    'RIVAL FALTA DERECHA': setRivalFaltaDerechaCount,
    'RIVAL FALTA IZQUIERDA': setRivalFaltaIzquierdaCount,
    'RIVAL FALTA FRONTAL': setRivalFaltaFrontalCount,
    'RIVAL CENTRO DERECHA': setRivalCentroDerechaCount,
    'RIVAL CENTRO IZQUIERDA': setRivalCentroIzquierdaCount,
    'RIVAL CORNER IZQUIERDA': setRivalCornerIzquierdaCount,
    'RIVAL CORNER DERECHA': setRivalCornerDerechaCount,
    'INICIO PROPIO': setInicioPropioCount,
    'INICIO RIVAL': setInicioRivalCount,
    'ON RIVAL': setOnRivalCount,
    'ON NEUTRO': setOnNeutroCount,
    'ON PROPIO': setOnNeutroCount,
    'OFF RIVAL': setOffRivalCount,
    'OFF NEUTRO': setOffNeutroCount,
    'OFF PROPIO': setOffNeutroCount,
    'PÉRDIDAS': setPerdidasCount,
    'FALTAS PROPIAS': setFaltasPropiasCount,
    'FALTAS RIVAL': setFaltasRivalCount,
    'OCASION': setOcasionCount,
    'FUERA': setFueraCount,
    'BLOCAJE': setBlocajeCount,
    'FINAL+BLOCA': setFinalBocaCount,
    'FINAL+DESP': setFinalDespCount,
    'FINAL+FUERA': setFinalFueraCount,
    'DESPEJE DEFENSA': setDespejeDefensaCount,
    'DESPEJE PORTERO': setDespejePorteroCount,
    'SAQUE DE ESQUINA': setSaqueEsquinaFueraCount,
    'GOL': setGolCount,
    'GOL RIVAL': setGolRivalCount,
    'PENAL + FUERA': setPenalFueraCount,
    'PENAL + GOL': setPenalGolCount,
    'PENAL + GOL RIVAL': setPenalGolRivalCount,
    'INFRACCION': setInfraccionCount
  };
  const PENAL_NAMES = ['PENAL + FUERA', 'PENAL + GOL', 'PENAL + GOL RIVAL'];

  const recomputeCountersFromLog = (log) => {
    const counts = {};
    (log || []).forEach((e) => { if (e && e.name) counts[e.name] = (counts[e.name] || 0) + 1; });
    Object.entries(ACCION_COUNTERS).forEach(([name, setter]) => setter(counts[name] || 0));
    const penalTotal = PENAL_NAMES.reduce((s, n) => s + (counts[n] || 0), 0);
    setPenalCount(penalTotal);
  };

  // Arranca el vídeo de PANTALLA si está cargado (lo usan INICIO de parte).
  const reproducirVideoPantalla = () => {
    const v = tomadatosVideoRef.current;
    if (!v) return;
    if (v.ended) { try { v.currentTime = 0; } catch (_) {} }
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  };

  const handlePrimeraParte = () => {
    setPeriodo('1ª PARTE');
    setTimerSeconds(0);
    timerBaseRef.current = 0;
    timerStartMsRef.current = Date.now();
    setTimerRunning(true);
    setContadorParteSeconds(0);
    contadorBaseRef.current = 0;
    contadorStartMsRef.current = Date.now();
    setContadorParteRunning(true);
    setTimersPausados(false);
    videoClockMainRef.current = null;
    videoClockPartRef.current = null;
    reproducirVideoPantalla();
    logAction('1ª PARTE');
  };

  const handleSegundaParte = () => {
    setPeriodo('2ª PARTE');
    timerBaseRef.current = timerSeconds;
    timerStartMsRef.current = Date.now();
    setTimerRunning(true);
    setContadorParteSeconds(0);
    contadorBaseRef.current = 0;
    contadorStartMsRef.current = Date.now();
    setContadorParteRunning(true);
    setTimersPausados(false);
    videoClockPartRef.current = null;
    reproducirVideoPantalla();
    logAction('2ª PARTE');
  };

  const handleFin = (name = 'FIN') => {
    const now = Date.now();
    if (timerRunning) {
      const elapsed = Math.floor((now - timerStartMsRef.current) / 1000);
      setTimerSeconds(timerBaseRef.current + elapsed);
    }
    if (contadorParteRunning) {
      const elapsed = Math.floor((now - contadorStartMsRef.current) / 1000);
      setContadorParteSeconds(contadorBaseRef.current + elapsed);
    }
    setTimerRunning(false);
    setContadorParteRunning(false);
    setTimersPausados(false);
    logAction(name);
  };

  const handleResetContador = () => {
    if (!window.confirm('¿Seguro que quieres poner todos los contadores a cero?')) return;
    setTimerSeconds(0);
    timerBaseRef.current = 0;
    timerStartMsRef.current = 0;
    setActionLog([]);
    setGolesList([]);
    setGolesRivalList([]);
    recomputeCountersFromLog([]);
    setContadorParteSeconds(0);
    contadorBaseRef.current = 0;
    contadorStartMsRef.current = 0;
    setContadorParteRunning(false);
    setTimersPausados(false);
  };

  // Guarda un tiempo editado a mano y reancla los relojes (también el del
  // vídeo) para que la reproducción no sobrescriba el valor.
  const guardarTimerEditado = (total) => {
    setTimerSeconds(total);
    timerBaseRef.current = total;
    timerStartMsRef.current = Date.now();
    const v = tomadatosVideoRef.current;
    videoClockMainRef.current = v ? { videoStart: v.currentTime, timerStart: total } : null;
    setEditingTimer(false);
  };

  const guardarContadorEditado = (total) => {
    setContadorParteSeconds(total);
    contadorBaseRef.current = total;
    contadorStartMsRef.current = Date.now();
    const v = tomadatosVideoRef.current;
    videoClockPartRef.current = v ? { videoStart: v.currentTime, timerStart: total } : null;
    setEditingContador(false);
  };

  // El reloj del partido sigue al vídeo cuando estamos en PANTALLA (aunque
  // esté en pausa, como siempre) o cuando el vídeo sigue reproduciéndose en
  // segundo plano en otra hoja. Si está parado fuera de PANTALLA, manda el
  // reloj de pared de siempre.
  const videoControlaReloj = () => {
    const v = tomadatosVideoRef.current;
    if (!v) return false;
    return activeTab === 'tomadatos' || !v.paused;
  };

  // Detiene los contadores guardando su estado (PAUSE o salida de PANTALLA).
  const pausarTimers = () => {
    const now = Date.now();
    // Con vídeo en PANTALLA el contador lo marca el vídeo: no se recalcula
    // desde el reloj para no descuadrarlo.
    if (timerRunning && !tomadatosVideoRef.current) {
      const elapsed = Math.floor((now - timerStartMsRef.current) / 1000) * timerSpeedMultiplier;
      setTimerSeconds(timerBaseRef.current + elapsed);
    }
    if (contadorParteRunning && !tomadatosVideoRef.current) {
      const elapsed = Math.floor((now - contadorStartMsRef.current) / 1000) * timerSpeedMultiplier;
      setContadorParteSeconds(contadorBaseRef.current + elapsed);
    }
    timersPrevRef.current = { timer: timerRunning, contador: contadorParteRunning };
    setTimerRunning(false);
    setContadorParteRunning(false);
    setTimersPausados(true);
  };

  // Reanuda los contadores desde donde se pausaron.
  const reanudarTimers = () => {
    const { timer, contador } = timersPrevRef.current;
    // Reanudar: anclar al reloj real
    timerBaseRef.current = timerSeconds;
    timerStartMsRef.current = Date.now();
    contadorBaseRef.current = contadorParteSeconds;
    contadorStartMsRef.current = Date.now();
    setTimerRunning(timer || contador ? timer : true);
    setContadorParteRunning(timer || contador ? contador : true);
    setTimersPausados(false);
  };

  const togglePauseTimers = () => {
    // Un toque manual del usuario anula la pausa automática por cambio de hoja.
    autoPausaPorHojaRef.current = false;
    if (timersPausados) {
      reanudarTimers();
      if (tomadatosVideoRef.current) {
        const p = tomadatosVideoRef.current.play();
        if (p && p.catch) p.catch(() => {});
      }
    } else {
      pausarTimers();
      // Pausa manual: no reanudar el vídeo automáticamente al volver a PANTALLA.
      videoEraReproduciendoRef.current = false;
      if (tomadatosVideoRef.current) {
        tomadatosVideoRef.current.pause();
      }
    }
  };

  // Al salir de PANTALLA se pausan el vídeo y los contadores; al volver se
  // reanudan en el mismo instante (solo lo que seguía en marcha).
  const hojaAnteriorRef = useRef(activeTab);
  useEffect(() => {
    const anterior = hojaAnteriorRef.current;
    hojaAnteriorRef.current = activeTab;
    if (anterior === activeTab) return;
    const v = tomadatosVideoRef.current;
    if (anterior === 'tomadatos' && activeTab !== 'tomadatos') {
      videoEraReproduciendoRef.current = !!(v && !v.paused);
      if (v && !v.paused) v.pause();
      autoPausaPorHojaRef.current = !timersPausados && (timerRunning || contadorParteRunning);
      if (autoPausaPorHojaRef.current) pausarTimers();
    } else if (anterior !== 'tomadatos' && activeTab === 'tomadatos') {
      if (autoPausaPorHojaRef.current) {
        autoPausaPorHojaRef.current = false;
        if (timersPausados) reanudarTimers();
      }
      if (videoEraReproduciendoRef.current) {
        videoEraReproduciendoRef.current = false;
        const p = v && v.play();
        if (p && p.catch) p.catch(() => {});
      }
    }
  }, [activeTab]);

  useEffect(() => {
    if (!timerRunning) return;
    // Anclamos el contador al reloj real para evitar deriva acumulada por
    // setInterval (pestañas en segundo plano, renderizados pesados, etc.).
    timerBaseRef.current = timerSeconds;
    timerStartMsRef.current = Date.now();
    const interval = setInterval(() => {
      // Con vídeo en PANTALLA manda el vídeo (onTimeUpdate); x2/x3 multiplican.
      if (videoControlaReloj()) return;
      const elapsed = Math.floor((Date.now() - timerStartMsRef.current) / 1000) * timerSpeedMultiplier;
      setTimerSeconds(timerBaseRef.current + elapsed);
    }, 1000 / timerSpeedMultiplier);
    return () => clearInterval(interval);
  }, [timerRunning, timerSpeedMultiplier, activeTab]);

  useEffect(() => {
    if (!contadorParteRunning) return;
    contadorBaseRef.current = contadorParteSeconds;
    contadorStartMsRef.current = Date.now();
    const interval = setInterval(() => {
      if (videoControlaReloj()) return;
      const elapsed = Math.floor((Date.now() - contadorStartMsRef.current) / 1000) * timerSpeedMultiplier;
      setContadorParteSeconds(contadorBaseRef.current + elapsed);
    }, 1000 / timerSpeedMultiplier);
    return () => clearInterval(interval);
  }, [contadorParteRunning, timerSpeedMultiplier, activeTab]);

  // Al volver a la pestaña (o a la ventana), recalcular al instante para
  // compensar los ticks que el navegador haya pausado en segundo plano.
  useEffect(() => {
    const recalc = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (videoControlaReloj()) return;
      const now = Date.now();
      if (timerRunning) {
        const elapsed = Math.floor((now - timerStartMsRef.current) / 1000) * timerSpeedMultiplier;
        const val = timerBaseRef.current + elapsed;
        setTimerSeconds(val);
        timerBaseRef.current = val;
        timerStartMsRef.current = now;
      }
      if (contadorParteRunning) {
        const elapsed = Math.floor((now - contadorStartMsRef.current) / 1000) * timerSpeedMultiplier;
        const val = contadorBaseRef.current + elapsed;
        setContadorParteSeconds(val);
        contadorBaseRef.current = val;
        contadorStartMsRef.current = now;
      }
    };
    document.addEventListener('visibilitychange', recalc);
    window.addEventListener('focus', recalc);
    window.addEventListener('pageshow', recalc);
    return () => {
      document.removeEventListener('visibilitychange', recalc);
      window.removeEventListener('focus', recalc);
      window.removeEventListener('pageshow', recalc);
    };
  }, [timerRunning, contadorParteRunning, activeTab]);

  // Conserva el instante, la velocidad y el estado del vídeo de PANTALLA si el
  // reproductor se desmonta (p. ej. al salir del partido) y se vuelve a montar.
  // Cambiar de hoja ya no lo desmonta: el vídeo sigue reproduciéndose.
  useEffect(() => {
    const v = tomadatosVideoRef.current;
    if (!v) return;
    const estado = tomadatosVideoEstadoRef.current;
    if (estado.url && estado.url === videoUrl) {
      if (estado.time > 0) { try { v.currentTime = estado.time; } catch (_) {} }
      try { v.playbackRate = estado.rate || 1; } catch (_) {}
      if (estado.playing) {
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      }
    }
    return () => {
      estado.url = v.src;
      estado.time = v.currentTime || 0;
      estado.playing = !v.paused;
      estado.rate = v.playbackRate || 1;
    };
  }, [videoUrl]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Error signing out:', err);
    }
  };

  const loadTrackingModel = async () => {
    if (trackingModel) return trackingModel;
    setModelLoading(true);
    try {
      await tf.ready();
      const model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
      setTrackingModel(model);
      setModelLoading(false);
      return model;
    } catch (e) {
      console.error('Error loading model:', e);
      setModelLoading(false);
      return null;
    }
  };

  const startTracking = async (clickX, clickY) => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) { try { await video.play(); } catch (e) { /* noop */ } }
    const model = trackingModel || await loadTrackingModel();
    if (!model) return;
    const predictions = await model.detect(video);
    const persons = predictions.filter(p => p.class === 'person');
    if (persons.length === 0) { setTrackingMode(false); return; }
    let best = persons[0];
    let bestDist = Infinity;
    const videoRect = video.getBoundingClientRect();
    const scaleX = video.videoWidth / videoRect.width;
    const scaleY = video.videoHeight / videoRect.height;
    const absX = clickX * scaleX;
    const absY = clickY * scaleY;
    for (const p of persons) {
      const cx = p.bbox[0] + p.bbox[2] / 2;
      const cy = p.bbox[1] + p.bbox[3] / 2;
      const dist = Math.sqrt((cx - absX) ** 2 + (cy - absY) ** 2);
      if (dist < bestDist) { bestDist = dist; best = p; }
    }
    const cx = best.bbox[0] + best.bbox[2] / 2;
    const cy = best.bbox[1] + best.bbox[3] / 2;
    setIsTracking(true);
    trailStartRef.current = Date.now();
    lastDetectedRef.current = { x: cx, y: cy, bbox: best.bbox };
    setTrailPoints([{ x: cx, y: cy, time: Date.now(), videoTime: videoRef.current ? videoRef.current.currentTime : 0, bbox: best.bbox }]);
    trackingIntervalRef.current = setInterval(async () => {
      if (!videoRef.current || videoRef.current.paused) { stopTracking(); return; }
      const preds = await model.detect(videoRef.current);
      const ps = preds.filter(p => p.class === 'person');
      if (ps.length === 0) return;
      const prev = lastDetectedRef.current;
      let closest = ps[0];
      let closestDist = Infinity;
      for (const p of ps) {
        const pcx = p.bbox[0] + p.bbox[2] / 2;
        const pcy = p.bbox[1] + p.bbox[3] / 2;
        const d = prev ? Math.sqrt((pcx - prev.x) ** 2 + (pcy - prev.y) ** 2) : 0;
        if (d < closestDist) { closestDist = d; closest = p; }
      }
      const ncx = closest.bbox[0] + closest.bbox[2] / 2;
      const ncy = closest.bbox[1] + closest.bbox[3] / 2;
      lastDetectedRef.current = { x: ncx, y: ncy, bbox: closest.bbox };
      setTrailPoints(prev => [...prev, { x: ncx, y: ncy, time: Date.now(), videoTime: videoRef.current ? videoRef.current.currentTime : 0, bbox: closest.bbox }]);
      if (Date.now() - trailStartRef.current >= 2000) stopTracking();
    }, 150);
  };

  const stopTracking = () => {
    if (trackingIntervalRef.current) { clearInterval(trackingIntervalRef.current); trackingIntervalRef.current = null; }
    setIsTracking(false);
  };

  useEffect(() => {
    const canvas = trailCanvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || trailPoints.length === 0) return;
    const ctx = canvas.getContext('2d');
    const draw = () => {
      const rect = video.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = rect.width;
      canvas.height = rect.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const scaleX = canvas.width / video.videoWidth;
      const scaleY = canvas.height / video.videoHeight;
      if (trailPoints.length > 1) {
        for (let i = 1; i < trailPoints.length; i++) {
          const alpha = 0.3 + 0.7 * (i / trailPoints.length);
          ctx.beginPath();
          ctx.moveTo(trailPoints[i - 1].x * scaleX, trailPoints[i - 1].y * scaleY);
          ctx.lineTo(trailPoints[i].x * scaleX, trailPoints[i].y * scaleY);
          ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
          ctx.lineWidth = 4;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }
      const last = trailPoints[trailPoints.length - 1];
      if (last && last.bbox) {
        const bx = last.bbox[0] * scaleX;
        const by = last.bbox[1] * scaleY;
        const bw = last.bbox[2] * scaleX;
        const bh = last.bbox[3] * scaleY;
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 3;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.15)';
        ctx.fillRect(bx, by, bw, bh);
      }
    };
    let animId;
    const loop = () => { draw(); animId = requestAnimationFrame(loop); };
    loop();
    return () => cancelAnimationFrame(animId);
  }, [trailPoints]);

  useEffect(() => {
    return () => { if (trackingIntervalRef.current) clearInterval(trackingIntervalRef.current); };
  }, []);

  if (loading) {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="login-brand">
            <div className="brand-logo">FT</div>
            <h1 className="login-title">Cargando</h1>
                  </div>
                </div>
              </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  // Menú principal con 2 opciones
  if (vista === 'menu') {
    const opciones = [
      { id: 'analisis', titulo: 'ON LIVE', descripcion: '', color: '#0284c7' },
      { id: 'totales', titulo: 'TOTALES', descripcion: '', color: '#f59e0b' },
      { id: 'offlive', titulo: 'OFF LIVE', descripcion: '', color: '#22c55e' }
    ];
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <header style={{
          background: 'var(--bg-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
          padding: '0.6rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          zIndex: 50
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="brand-logo">FT</div>
            <span style={{ fontWeight: 800, fontSize: '1.15rem' }}>FútbolTotal Análisis</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <button className="btn-sm btn-secondary" onClick={handleLogout}>Salir</button>
          </div>
        </header>
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem', gap: '2rem' }}>
          <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.5rem' }}>
            {opciones.map((op) => (
              <button
                key={op.id}
                onClick={() => setVista(op.id)}
                style={{
                  width: '360px',
                  padding: '3.5rem 2.5rem',
                  background: '#facc15',
                  border: `2px solid ${op.color}`,
                  borderRadius: 'var(--radius-lg)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.75rem',
                  transition: 'transform 0.15s ease'
                }}
              >
                <span style={{
                  fontWeight: 900,
                  fontSize: '2.6rem',
                  color: '#ffffff',
                  background: 'transparent',
                  padding: '0.8rem 1.8rem',
                  borderRadius: '12px',
                  letterSpacing: '0.04em',
                  textAlign: 'center',
                  width: '100%'
                }}>
                  {op.titulo}
                </span>
                <span style={{ color: '#94a3b8', fontWeight: 600, fontSize: '0.85rem' }}>{op.descripcion}</span>
              </button>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // Vista de OFF LIVE
  if (vista === 'offlive') {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <header className="app-header">
          <button className="btn-sm btn-secondary app-back-btn" onClick={() => setVista('menu')}>&#8592;</button>
          <nav className="app-tabs">
            <button className="tab-btn active">TIMELINE</button>
          </nav>
          <div className="app-header-actions">
            <button
              onClick={() => setVista('menu')}
              title="Volver al menú"
              style={{ background: '#0284c7', border: 'none', borderRadius: '10px', padding: '0.5rem 1rem', fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: '0.8rem', color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,0.4)' }}
            >
              &#8592; MENÚ
            </button>
          </div>
        </header>
        <main style={{ flex: 1, padding: '2rem' }}>
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '2rem',
            minHeight: '400px',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.5rem',
            alignItems: 'center'
          }}>
            {timelineVideo ? (
              <>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', marginTop: '0.5rem' }}>
                <div style={{ position: 'relative', width: '70%' }}>
                  <video
                    ref={timelineVideoRef}
                    src={timelineVideoUrl}
                    controls
                    onTimeUpdate={(e) => setTimelineTime(Math.floor(e.target.currentTime))}
                    onSeeked={(e) => setTimelineTime(Math.floor(e.target.currentTime))}
                    onPlay={(e) => setTimelineTime(Math.floor(e.target.currentTime))}
                    style={{ width: '100%', height: 'auto', borderRadius: '8px', display: 'block' }}
                  />
                  <button
                    onClick={() => { setTimelineVideo(null); setTimelineTime(0); }}
                    style={{
                      position: 'absolute',
                      top: '10px',
                      right: '10px',
                      background: '#ef4444',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '50%',
                      width: '32px',
                      height: '32px',
                      fontSize: '1rem',
                      fontWeight: 900,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      zIndex: 10,
                      boxShadow: '0 2px 8px rgba(0,0,0,0.4)'
                    }}
                  >
                    ✕
                  </button>
                  <span style={{
                    position: 'absolute',
                    bottom: '32px',
                    left: '50px',
                    background: 'rgba(0,0,0,0.7)',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '6px',
                    fontFamily: 'var(--font-mono)',
                    zIndex: 10
                  }}>
                    {String(Math.floor(timelineTime / 60)).padStart(2, '0')}:{String(timelineTime % 60).padStart(2, '0')}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', order: -1, width: '100%', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button onClick={() => { setFin1Time(timelineTime); setTimelineRows(prev => [...prev, { action: 'INICIO 1ª PARTE', finalization: '', time: timelineTime }, { action: '', finalization: '-', time: null }]); }} style={{ background: '#0284c7', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.5rem', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                      INICIO 1ª PARTE
                    </button>
                    {fin1Time !== null && (
                      <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)', background: '#0284c7', padding: '0.2rem 0.5rem', borderRadius: '6px' }}>
                        {String(Math.floor(fin1Time / 60)).padStart(2, '0')}:{String(fin1Time % 60).padStart(2, '0')}
                      </span>
                    )}
                    <button onClick={() => setFin1EndTime(timelineTime)} style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.5rem', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                      FIN 1ª PARTE
                    </button>
                    {fin1EndTime !== null && (
                      <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)', background: '#ef4444', padding: '0.2rem 0.5rem', borderRadius: '6px' }}>
                        {String(Math.floor(fin1EndTime / 60)).padStart(2, '0')}:{String(fin1EndTime % 60).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button onClick={() => setInicio2Time(timelineTime)} style={{ background: '#0284c7', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.5rem', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                      INICIO 2ª PARTE
                    </button>
                    {inicio2Time !== null && (
                      <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)', background: '#0284c7', padding: '0.2rem 0.5rem', borderRadius: '6px' }}>
                        {String(Math.floor(inicio2Time / 60)).padStart(2, '0')}:{String(inicio2Time % 60).padStart(2, '0')}
                      </span>
                    )}
                    <button onClick={() => setFin2EndTime(timelineTime)} style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '8px', padding: '0.5rem 1.5rem', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
                      FIN 2ª PARTE
                    </button>
                    {fin2EndTime !== null && (
                      <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)', background: '#ef4444', padding: '0.2rem 0.5rem', borderRadius: '6px' }}>
                        {String(Math.floor(fin2EndTime / 60)).padStart(2, '0')}:{String(fin2EndTime % 60).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                  {fin1EndTime !== null && inicio2Time !== null && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'Inter, sans-serif', background: '#22c55e', padding: '0.2rem 0.5rem', borderRadius: '6px' }}>DESCANSO:</span>
                      <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)', background: '#22c55e', padding: '0.2rem 0.5rem', borderRadius: '6px' }}>
                        {String(Math.floor((inicio2Time - fin1EndTime) / 60)).padStart(2, '0')}:{String((inicio2Time - fin1EndTime) % 60).padStart(2, '0')}
                      </span>
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <button onClick={() => {
                      if (timelineRows.length > 0 && timelineRows[timelineRows.length - 1].action === 'FIN 1ª PARTE') {
                        setTimelineRows2(prev => [...prev, { action: '', finalization: '-', time: null }]);
                      } else {
                        setTimelineRows(prev => [...prev, { action: '', finalization: '-', time: null }]);
                      }
                    }} style={{ background: '#6366f1', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.3rem 0.8rem', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 2px 6px rgba(0,0,0,0.3)' }}>
                    GENERAR LINEA
                  </button>
                    <button onClick={() => {
                      const toMatchTime = (rawTime, isParte2) => {
                        if (fin1Time == null) return null;
                        if (isParte2 && inicio2Time != null && fin1EndTime != null) {
                          const descanso = inicio2Time - fin1EndTime;
                          return Math.max(0, rawTime - descanso - fin1Time);
                        }
                        return Math.max(0, rawTime - fin1Time);
                      };
                      const fmt = (secs) => {
                        if (secs == null) return '--:--';
                        const s = Math.floor(secs);
                        return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
                      };
                      const data = {
                        tiempoInicio1: fin1Time,
                        tiempoFin1: fin1EndTime,
                        tiempoInicio2: inicio2Time,
                        tiempoFin2: fin2EndTime,
                        partes: [
                          ...timelineRows.map(r => ({ parte: '1ª PARTE', accion: r.action, finalizacion: r.finalization, tiempo: r.time, tiempoMatch: fmt(toMatchTime(r.time, false)) })),
                          ...timelineRows2.map(r => ({ parte: '2ª PARTE', accion: r.action, finalizacion: r.finalization, tiempo: r.time, tiempoMatch: fmt(toMatchTime(r.time, true)) }))
                        ]
                      };
                      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'timeline_data.json';
                      a.click();
                      URL.revokeObjectURL(url);
                    }} style={{ background: '#f59e0b', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.3rem 0.8rem', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 2px 6px rgba(0,0,0,0.3)' }}>
                      EXPORTAR
                    </button>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <div style={{ flex: 1, textAlign: 'center' }}>
                  <div style={{ fontWeight: 700, fontSize: '1.5rem', color: '#ffffff', textDecoration: 'underline' }}>
                    1ª PARTE
                  </div>
                  {timelineRows.length > 2 && (
                    <button onClick={() => setShowAllRows1(!showAllRows1)} style={{ background: '#6366f1', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.2rem 0.6rem', fontWeight: 700, fontSize: '0.7rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', marginTop: '0.3rem' }}>
                      {showAllRows1 ? 'Mostrar menos' : `Ver todas (${timelineRows.length})`}
                    </button>
                  )}
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.5rem', tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '35%' }} />
                      <col style={{ width: '35%' }} />
                      <col style={{ width: '30%' }} />
                    </colgroup>
                    <tbody>
                      {(showAllRows1 ? timelineRows : timelineRows.slice(-2)).map((row, idx) => {
                        const realIdx = showAllRows1 ? idx : timelineRows.length - 2 + idx;
                        return (
                        <tr key={realIdx}>
                          <td style={{ padding: '0.1rem 0.2rem', border: '1px solid var(--border-subtle)' }}>
                            <select value={row.action} onChange={(e) => {
                              setTimelineRows(prev => {
                                let updated = prev.map((r, i) => i === realIdx ? { ...r, action: e.target.value, time: e.target.value !== '' && r.time == null ? timelineTime : r.time } : r);
                                if (e.target.value === 'FIN 1ª PARTE' || e.target.value === 'FIN 2ª PARTE') {
                                  updated = updated.filter((r, i) => i <= realIdx || r.action !== '');
                                } else if (e.target.value !== '' && !updated.some(r => r.action === '')) {
                                  updated.push({ action: '', finalization: '-', time: null });
                                }
                                return updated;
                              });
                            }} style={{ width: '100%', background: '#1e293b', color: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '0.1rem 0.2rem', fontWeight: 600, fontSize: '0.7rem', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>
                              <option value="">Seleccionar acción...</option>
                              {['ON PROPIO','OFF PROPIO','ON RIVAL','OFF RIVAL','TIRO AREA','TIRO DERECHA','TIRO IZQUIERDA','TIRO FRONTAL','CENTRO DERECHA','CENTRO IZQUIERDA','FALTA DERECHA','FALTA IZQUIERDA','FALTA FRONTAL','CORNER IZQUIERDA','CORNER DERECHA','RIVAL TIRO DERECHA','RIVAL TIRO AREA','RIVAL TIRO IZQUIERDA','RIVAL TIRO FRONTAL','RIVAL CENTRO DERECHA','RIVAL CENTRO IZQUIERDA','RIVAL FALTA DERECHA','RIVAL FALTA IZQUIERDA','RIVAL FALTA FRONTAL','RIVAL CORNER IZQUIERDA','RIVAL CORNER DERECHA','INICIO PROPIO','INICIO RIVAL','ON NEUTRO','OFF NEUTRO','PÉRDIDAS','FALTAS PROPIAS','FALTAS RIVAL','INICIO 1ª PARTE','FIN 1ª PARTE','INICIO 2ª PARTE','FIN 2ª PARTE'].map(a => (
                                <option key={a} value={a}>{a}</option>
                              ))}
                            </select>
                          </td>
                           <td style={{ padding: '0.1rem 0.2rem', border: '1px solid var(--border-subtle)' }}>
                            <select value={row.finalization} onChange={(e) => {
                              const val = e.target.value;
                              setTimelineRows(prev => {
                                let updated = prev.map((r, i) => i === realIdx ? { ...r, finalization: val } : r);
                                if (val !== '' && updated[realIdx].action !== '' && !isFinMarker(updated[realIdx].action)) {
                                  updated.push({ action: '', finalization: '-', time: null });
                                }
                                return updated;
                              });
                            }} style={{ width: '100%', background: '#1e293b', color: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '0.1rem 0.2rem', fontWeight: 600, fontSize: '0.7rem', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>
                              <option value="-">-</option>
                              {['OCASION','FUERA','BLOCAJE','FINAL+BLOCA','FINAL+DESP','FINAL+FUERA','DESPEJE DEFENSA','DESPEJE PORTERO','SAQUE DE ESQUINA','GOL','GOL RIVAL','PENAL + FUERA','PENAL + GOL','PENAL + GOL RIVAL','INFRACCION'].map(f => (
                                <option key={f} value={f}>{f}</option>
                              ))}
                            </select>
                          </td>
                          <td style={{ padding: '0.1rem 0.2rem', border: '1px solid var(--border-subtle)', background: '#1e293b', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem' }}>
                            <span onClick={() => { if (row.time != null && timelineVideoRef.current) { timelineVideoRef.current.currentTime = row.time; } }} style={{ color: '#60a5fa', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'var(--font-mono)', cursor: row.time != null ? 'pointer' : 'default', textDecoration: row.time != null ? 'underline' : 'none' }}>
                              {row.time != null ? String(Math.floor(row.time / 60)).padStart(2, '0') + ':' + String(row.time % 60).padStart(2, '0') : '--:--'}
                            </span>
                            <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'var(--font-mono)' }}>
                              {row.time != null && fin1Time != null ? (() => {
                                const elapsed = Math.max(0, row.time - fin1Time);
                                return String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0');
                              })() : '--:--'}
                            </span>
                            {timelineRows.length > 0 && (
                              <button onClick={() => {
                                const updated = timelineRows.filter((_, i) => i !== realIdx);
                                setTimelineRows(updated);
                              }} style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '4px', width: '20px', height: '20px', fontSize: '0.7rem', fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                ✕
                              </button>
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                    </table>
                  </div>
                <div style={{ flex: 1 }}>
                  <div style={{ textAlign: 'center', fontWeight: 700, fontSize: '1.5rem', color: '#ffffff', textDecoration: 'underline' }}>
                    2ª PARTE
                  </div>
                  {timelineRows2.length > 2 && (
                    <button onClick={() => setShowAllRows2(!showAllRows2)} style={{ background: '#6366f1', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.2rem 0.6rem', fontWeight: 700, fontSize: '0.7rem', cursor: 'pointer', fontFamily: 'Inter, sans-serif', marginTop: '0.3rem' }}>
                      {showAllRows2 ? 'Mostrar menos' : `Ver todas (${timelineRows2.length})`}
                    </button>
                  )}
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.5rem', tableLayout: 'fixed' }}>
                    <colgroup>
                      <col style={{ width: '35%' }} />
                      <col style={{ width: '35%' }} />
                      <col style={{ width: '30%' }} />
                    </colgroup>
                    <tbody>
                      {(showAllRows2 ? timelineRows2 : timelineRows2.slice(-2)).map((row, idx) => {
                        const realIdx = showAllRows2 ? idx : timelineRows2.length - 2 + idx;
                        return (
                          <tr key={realIdx}>
                            <td style={{ padding: '0.1rem 0.2rem', border: '1px solid var(--border-subtle)' }}>
                              <select value={row.action} onChange={(e) => {
                                setTimelineRows2(prev => {
                                  let updated = prev.map((r, i) => i === realIdx ? { ...r, action: e.target.value, time: e.target.value !== '' && r.time == null ? timelineTime : r.time } : r);
                                  if (e.target.value === 'FIN 2ª PARTE') {
                                    updated = updated.filter((r, i) => i <= realIdx || r.action !== '');
                                  } else if (e.target.value !== '' && !updated.some(r => r.action === '')) {
                                    updated.push({ action: '', finalization: '-', time: null });
                                  }
                                  return updated;
                                });
                              }} style={{ width: '100%', background: '#1e293b', color: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '0.1rem 0.2rem', fontWeight: 600, fontSize: '0.7rem', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>
                                <option value="">Seleccionar acción...</option>
                                {['ON PROPIO','OFF PROPIO','ON RIVAL','OFF RIVAL','TIRO AREA','TIRO DERECHA','TIRO IZQUIERDA','TIRO FRONTAL','CENTRO DERECHA','CENTRO IZQUIERDA','FALTA DERECHA','FALTA IZQUIERDA','FALTA FRONTAL','CORNER IZQUIERDA','CORNER DERECHA','RIVAL TIRO DERECHA','RIVAL TIRO AREA','RIVAL TIRO IZQUIERDA','RIVAL TIRO FRONTAL','RIVAL CENTRO DERECHA','RIVAL CENTRO IZQUIERDA','RIVAL FALTA DERECHA','RIVAL FALTA IZQUIERDA','RIVAL FALTA FRONTAL','RIVAL CORNER IZQUIERDA','RIVAL CORNER DERECHA','INICIO PROPIO','INICIO RIVAL','ON NEUTRO','OFF NEUTRO','PÉRDIDAS','FALTAS PROPIAS','FALTAS RIVAL','INICIO 1ª PARTE','FIN 1ª PARTE','INICIO 2ª PARTE','FIN 2ª PARTE'].map(a => (
                                  <option key={a} value={a}>{a}</option>
                                ))}
                              </select>
                            </td>
                            <td style={{ padding: '0.1rem 0.2rem', border: '1px solid var(--border-subtle)' }}>
                              <select value={row.finalization} onChange={(e) => {
                                const val = e.target.value;
                                setTimelineRows2(prev => {
                                  let updated = prev.map((r, i) => i === realIdx ? { ...r, finalization: val } : r);
                                  if (val !== '' && updated[realIdx].action !== '' && !isFinMarker(updated[realIdx].action)) {
                                    updated.push({ action: '', finalization: '-', time: null });
                                  }
                                  return updated;
                                });
                              }} style={{ width: '100%', background: '#1e293b', color: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '0.1rem 0.2rem', fontWeight: 600, fontSize: '0.7rem', fontFamily: 'Inter, sans-serif', cursor: 'pointer' }}>
                                <option value="-">-</option>
                                {['OCASION','FUERA','BLOCAJE','FINAL+BLOCA','FINAL+DESP','FINAL+FUERA','DESPEJE DEFENSA','DESPEJE PORTERO','SAQUE DE ESQUINA','GOL','GOL RIVAL','PENAL + FUERA','PENAL + GOL','PENAL + GOL RIVAL','INFRACCION'].map(f => (
                                  <option key={f} value={f}>{f}</option>
                                ))}
                              </select>
                            </td>
                            <td style={{ padding: '0.1rem 0.2rem', border: '1px solid var(--border-subtle)', background: '#1e293b', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem' }}>
                              <span onClick={() => { if (row.time != null && timelineVideoRef.current) { timelineVideoRef.current.currentTime = row.time; } }} style={{ color: '#60a5fa', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'var(--font-mono)', cursor: row.time != null ? 'pointer' : 'default', textDecoration: row.time != null ? 'underline' : 'none' }}>
                                {row.time != null ? String(Math.floor(row.time / 60)).padStart(2, '0') + ':' + String(row.time % 60).padStart(2, '0') : '--:--'}
                              </span>
                              <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'var(--font-mono)' }}>
                                {row.time != null && fin1Time != null && inicio2Time != null && fin1EndTime != null ? (() => {
                                  const descanso = inicio2Time - fin1EndTime;
                                  const elapsed = Math.max(0, row.time - descanso - fin1Time);
                                  return String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0');
                                })() : '--:--'}
                              </span>
                              <button onClick={() => {
                                setTimelineRows2(prev => prev.filter((_, i) => i !== realIdx));
                              }} style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '4px', width: '20px', height: '20px', fontSize: '0.7rem', fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                ✕
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <label style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                width: '300px',
                height: '150px',
                border: '2px dashed var(--border-subtle)',
                borderRadius: '12px',
                cursor: 'pointer',
                color: '#94a3b8',
                fontSize: '1rem',
                gap: '0.5rem',
                transition: 'border-color 0.2s'
              }}>
                <span style={{ fontSize: '2rem' }}>+</span>
                <span>Seleccionar video</span>
                <input
                  type="file"
                  style={{ display: 'none' }}
                  accept="video/*"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (file) setTimelineVideo(file);
                  }}
                />
              </label>
            )}
          </div>
        </main>
      </div>
    );
  }

  const ACCIONES_TOTALES = ['TIRO AREA', 'TIRO DERECHA', 'TIRO IZQUIERDA', 'TIRO FRONTAL', 'CENTRO DERECHA', 'CENTRO IZQUIERDA', 'FALTA DERECHA', 'FALTA IZQUIERDA', 'FALTA FRONTAL', 'CORNER IZQUIERDA', 'CORNER DERECHA', 'RIVAL TIRO DERECHA', 'RIVAL TIRO AREA', 'RIVAL TIRO IZQUIERDA', 'RIVAL TIRO FRONTAL', 'RIVAL CENTRO DERECHA', 'RIVAL CENTRO IZQUIERDA', 'RIVAL FALTA DERECHA', 'RIVAL FALTA IZQUIERDA', 'RIVAL FALTA FRONTAL', 'RIVAL CORNER IZQUIERDA', 'RIVAL CORNER DERECHA'];
  const matchesDelEquipo = (eq) => {
    const base = matches.slice();
    if (currentMatch && !base.some(m => m.id === currentMatch.id)) base.push(currentMatch);
    return eq ? base.filter(m => m.homeTeam === eq || m.awayTeam === eq) : base;
  };
  const accionesParaEquipo = (eq, pj) => {
    if (!eq) return ACCIONES_TOTALES;
    const usadas = new Set();
    const recoger = (al) => {
      const logArr = Array.isArray(al) ? al : (al ? Object.values(al) : []);
      logArr.forEach(e => {
        if (e && e.type === 'accion' && !isPeriodMarker(e.name)) usadas.add(e.name);
      });
    };
    const esDelEquipo = (m) => m.homeTeam === eq || m.awayTeam === eq;
    matches.forEach(m => {
      if (!esDelEquipo(m)) return;
      if (pj && m.id !== pj) return;
      if (currentMatch && m.id === currentMatch.id) return;
      recoger(m.actionLog);
    });
    if (currentMatch && esDelEquipo(currentMatch) && (!pj || pj === currentMatch.id)) recoger(actionLog);
    const base = eq.toUpperCase().includes('TENERIFE') ? ACCIONES_TOTALES.filter(a => !a.startsWith('RIVAL ')) : ACCIONES_TOTALES.filter(a => a.startsWith('RIVAL '));
    return base.filter(a => usadas.has(a));
  };

  // Vista de Totales
  if (vista === 'totales') {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <header className="app-header">
          <button className="btn-sm btn-secondary app-back-btn" onClick={() => setVista('menu')}>&#8592;</button>
          <nav className="app-tabs">
            {totalesTabsDef.map((tab) => {
              const apilar = tab.label !== 'TOTAL %' && tab.label.includes(' ');
              return (
              <button
                key={tab.id}
                className={`tab-btn${totalesTab === tab.id ? ' active' : ''}`}
                onClick={() => setTotalesTab(tab.id)}
                style={apilar ? { display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.1, whiteSpace: 'normal' } : undefined}
              >
                {apilar
                  ? tab.label.split(' ').map((word, i) => <span key={i}>{word}</span>)
                  : tab.label}
              </button>
              );
            })}
          </nav>
          <div className="app-header-actions">
            <button
              onClick={() => setVista('menu')}
              title="Volver al menú"
              style={{ background: '#0284c7', border: 'none', borderRadius: '10px', padding: '0.5rem 1rem', fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: '0.8rem', color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,0.4)' }}
            >
              &#8592; MENÚ
            </button>
            <button className="btn-sm btn-secondary" onClick={handleLogout}>Salir</button>
          </div>
        </header>
        <main style={{ flex: 1, padding: '2rem', display: 'flex', justifyContent: 'center', background: (totalesTab === 'resumengoles' || totalesTab === 'resumenacciones' || totalesTab === 'periodoaccion' || totalesTab === 'tiempojugado') ? '#ffffff' : 'transparent' }}>
          <div style={{ width: '100%', maxWidth: '1200px' }}>
              {totalesTab === 'totalresultados' && (
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)', padding: '2rem', minHeight: '400px', display: 'flex', flexDirection: 'column', gap: '1.5rem', alignItems: 'center' }}>
                  <div style={{ width: '100%', maxWidth: '1100px', overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'rgba(251,191,36,0.1)' }}>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Jornada</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Rol</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Encuentro</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Resultado Descanso</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Estado Descanso</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Marca Primero</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Resultado Final</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ffffff' }}>Estado Final</th>
                        </tr>
                        <tr>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroJornada} onChange={e => setFiltroJornada(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todas</option>
                              {[...new Set(matches.filter(m => m.matchday).map(m => m.matchday))].sort((a, b) => a - b).map(j => <option key={j} value={j}>{j}</option>)}
                            </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroRol} onChange={e => setFiltroRol(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todos</option>
                              <option value="Local">Local</option>
                              <option value="Visitante">Visitante</option>
                            </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroEncuentro} onChange={e => setFiltroEncuentro(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                             <option value="">Todos</option>
                             {[...new Set(matches.filter(m => m.matchday).map(m => `${m.homeTeam || '-'} vs ${m.awayTeam || '-'}`))].sort().map(enc => <option key={enc} value={enc}>{enc}</option>)}
                           </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroResDescanso} onChange={e => setFiltroResDescanso(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todos</option>
                              {[...new Set(matches.filter(m => m.matchday).map(m => { const hg = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []); const ag = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []); const hh = hg.filter(g => g && esGolPropio(g) && g.periodo === '1ª PARTE').length; const ah = ag.filter(g => g && g.periodo === '1ª PARTE').length; const isH = (m.homeTeam || '').toUpperCase().includes('TENERIFE'); return isH ? (hh + ' - ' + ah) : (ah + ' - ' + hh); }))].sort().map(v => <option key={v} value={v}>{v}</option>)}
                            </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroEstadoHt} onChange={e => setFiltroEstadoHt(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todos</option>
                              <option value="Victoria">Victoria</option>
                              <option value="Empate">Empate</option>
                              <option value="Derrota">Derrota</option>
                            </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroMarcaPrimero} onChange={e => setFiltroMarcaPrimero(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todos</option>
                              <option value="CD TENERIFE">CD TENERIFE</option>
                              <option value="RIVAL">RIVAL</option>
                            </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroResFinal} onChange={e => setFiltroResFinal(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todos</option>
                              {[...new Set(matches.filter(m => m.matchday).map(m => { const hg = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []); const ag = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []); const hp = hg.filter(esGolPropio).length; const isH = (m.homeTeam || '').toUpperCase().includes('TENERIFE'); return isH ? (hp + ' - ' + ag.length) : (ag.length + ' - ' + hp); }))].sort().map(v => <option key={v} value={v}>{v}</option>)}
                            </select>
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem' }}>
                            <select value={filtroEstadoFinal} onChange={e => setFiltroEstadoFinal(e.target.value)} style={{ width: '100%', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.25rem', textAlign: 'center', cursor: 'pointer' }}>
                              <option value="">Todos</option>
                              <option value="Victoria">Victoria</option>
                              <option value="Empate">Empate</option>
                              <option value="Derrota">Derrota</option>
                            </select>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {matches
                          .filter(m => m.matchday)
                          .map(m => {
                            const homeGl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                            const awayGl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                            const homeHt = homeGl.filter(g => g && esGolPropio(g) && g.periodo === '1ª PARTE').length;
                            const awayHt = awayGl.filter(g => g && g.periodo === '1ª PARTE').length;
                            const isHome = (m.homeTeam || '').toUpperCase().includes('TENERIFE');
                            const marcaPrimero = (() => {
                              const al = Array.isArray(m.actionLog) ? m.actionLog : (m.actionLog ? Object.values(m.actionLog) : []);
                              const toSecs = (t) => { const p = String(t || '0:0').split(':').map(Number); return (p[0] || 0) * 60 + (p[1] || 0); };
                              const golesPropio = al.filter(e => e && (e.name === 'GOL' || e.name === 'PENAL + GOL')).sort((a, b) => toSecs(a.time) - toSecs(b.time));
                              const golesRival = al.filter(e => e && (e.name === 'GOL RIVAL' || e.name === 'PENAL + GOL RIVAL')).sort((a, b) => toSecs(a.time) - toSecs(b.time));
                              if (golesPropio.length === 0 && golesRival.length === 0) return '-';
                              if (golesPropio.length === 0) return 'RIVAL';
                              if (golesRival.length === 0) return 'CD TENERIFE';
                              const firstPropio = toSecs(golesPropio[0].time);
                              const firstRival = toSecs(golesRival[0].time);
                              return firstPropio < firstRival ? 'CD TENERIFE' : firstRival < firstPropio ? 'RIVAL' : 'Simultáneo';
                            })();
                            const estadoHt = homeHt > awayHt ? 'Victoria' : homeHt < awayHt ? 'Derrota' : 'Empate';
                            const homeGoalsCount = homeGl.filter(esGolPropio).length;
                             const estadoFinal = homeGoalsCount > awayGl.length ? 'Victoria' : homeGoalsCount < awayGl.length ? 'Derrota' : 'Empate';
                            const rol = isHome ? 'Local' : 'Visitante';
                            const encuentro = `${m.homeTeam || '-'} vs ${m.awayTeam || '-'}`;
                            const resDescanso = `${homeHt} - ${awayHt}`;
                            const resFinal = `${homeGoalsCount} - ${awayGl.length}`;
                            const hayFiltro = !!(filtroJornada || filtroRol || filtroEncuentro || filtroEstadoHt || filtroMarcaPrimero || filtroEstadoFinal || filtroResDescanso || filtroResFinal);
               if (!hayFiltro) return null;
               if (filtroJornada && String(m.matchday) !== filtroJornada) return null;
                            if (filtroRol && rol !== filtroRol) return null;
                            if (filtroEncuentro && !encuentro.toLowerCase().includes(filtroEncuentro.toLowerCase())) return null;
                            if (filtroEstadoHt && estadoHt !== filtroEstadoHt) return null;
                            if (filtroMarcaPrimero && marcaPrimero !== filtroMarcaPrimero) return null;
                            if (filtroEstadoFinal && estadoFinal !== filtroEstadoFinal) return null;
                             const resDescansoDisplay = isHome ? `${homeHt} - ${awayHt}` : `${awayHt} - ${homeHt}`;
                             const resFinalDisplay = isHome ? `${homeGoalsCount} - ${awayGl.length}` : `${awayGl.length} - ${homeGoalsCount}`;
                             if (filtroResDescanso && resDescansoDisplay !== filtroResDescanso) return null;
                             if (filtroResFinal && resFinalDisplay !== filtroResFinal) return null;
                            return m;
                          })
                          .filter(Boolean)
                          .sort((a, b) => (a.matchday || 0) - (b.matchday || 0))
                          .map((m, i) => {
                            const homeGl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                            const awayGl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                            const homeHt = homeGl.filter(g => g && esGolPropio(g) && g.periodo === '1ª PARTE').length;
                            const awayHt = awayGl.filter(g => g && g.periodo === '1ª PARTE').length;
                            const isHome = (m.homeTeam || '').toUpperCase().includes('TENERIFE');
                            const marcaPrimero = (() => {
                              const al = Array.isArray(m.actionLog) ? m.actionLog : (m.actionLog ? Object.values(m.actionLog) : []);
                              const toSecs = (t) => { const p = String(t || '0:0').split(':').map(Number); return (p[0] || 0) * 60 + (p[1] || 0); };
                              const golesPropio = al.filter(e => e && (e.name === 'GOL' || e.name === 'PENAL + GOL')).sort((a, b) => toSecs(a.time) - toSecs(b.time));
                              const golesRival = al.filter(e => e && (e.name === 'GOL RIVAL' || e.name === 'PENAL + GOL RIVAL')).sort((a, b) => toSecs(a.time) - toSecs(b.time));
                              if (golesPropio.length === 0 && golesRival.length === 0) return '-';
                              if (golesPropio.length === 0) return 'RIVAL';
                              if (golesRival.length === 0) return 'CD TENERIFE';
                              const firstPropio = toSecs(golesPropio[0].time);
                              const firstRival = toSecs(golesRival[0].time);
                              return firstPropio < firstRival ? 'CD TENERIFE' : firstRival < firstPropio ? 'RIVAL' : 'Simultáneo';
                            })();
                            const estadoHt = homeHt > awayHt ? 'Victoria' : homeHt < awayHt ? 'Derrota' : 'Empate';
                            const homeGoalsCount = homeGl.filter(esGolPropio).length;
                             const estadoFinal = homeGoalsCount > awayGl.length ? 'Victoria' : homeGoalsCount < awayGl.length ? 'Derrota' : 'Empate';
                            return (
                            <tr key={m.id || i} style={{ background: i % 2 === 0 ? 'rgba(56,189,248,0.06)' : 'transparent' }}>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', color: '#ffffff', fontWeight: 800, fontSize: '0.95rem' }}>{m.matchday}</td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', color: '#ffffff', fontWeight: 800, fontSize: '0.9rem' }}>{isHome ? 'Local' : 'Visitante'}</td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', color: '#ffffff', fontWeight: 700, fontSize: '0.9rem' }}>{(m.homeTeam || '-')} vs {(m.awayTeam || '-')}</td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 900, fontSize: '1rem', fontFamily: 'var(--font-mono)', color: estadoHt === 'Victoria' ? '#22c55e' : estadoHt === 'Derrota' ? '#ef4444' : '#fbbf24' }}>
                                {isHome ? `${homeHt} - ${awayHt}` : `${awayHt} - ${homeHt}`}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.9rem', color: estadoHt === 'Victoria' ? '#22c55e' : estadoHt === 'Derrota' ? '#ef4444' : '#fbbf24' }}>
                                {estadoHt}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.9rem', color: marcaPrimero === 'CD TENERIFE' ? '#22c55e' : marcaPrimero === 'RIVAL' ? '#ef4444' : '#94a3b8' }}>
                                {marcaPrimero}
                              </td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 900, fontSize: '1.1rem', fontFamily: 'var(--font-mono)', color: estadoFinal === 'Victoria' ? '#22c55e' : estadoFinal === 'Derrota' ? '#ef4444' : '#f59e0b' }}>
                                {isHome ? `${homeGoalsCount} - ${awayGl.length}` : `${awayGl.length} - ${homeGoalsCount}`}
                              </td>
                              {(() => {
                            const homeGoalsCount = homeGl.filter(esGolPropio).length;
                             const estadoFinal = homeGoalsCount > awayGl.length ? 'Victoria' : homeGoalsCount < awayGl.length ? 'Derrota' : 'Empate';
                                return (
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.9rem', color: estadoFinal === 'Victoria' ? '#22c55e' : estadoFinal === 'Derrota' ? '#ef4444' : '#fbbf24' }}>
                                    {estadoFinal}
                                  </td>
                                );
                              })()}
                            </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    const localMatches = matches.filter(m => m.matchday && (m.homeTeam || '').toUpperCase().includes('TENERIFE'));
                    const awayMatches = matches.filter(m => m.matchday && !(m.homeTeam || '').toUpperCase().includes('TENERIFE') && ((m.awayTeam || '').toUpperCase().includes('TENERIFE')));
                    let lVic = 0, lEmp = 0, lDer = 0, lGf = 0, lGc = 0;
                    localMatches.forEach(m => {
                      const hg = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                      const ag = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                      lGf += hg.filter(esGolPropio).length; lGc += ag.length;
                      if (hg.filter(esGolPropio).length > ag.length) lVic++;
                      else if (hg.filter(esGolPropio).length === ag.length) lEmp++;
                      else lDer++;
                    });
                    let vVic = 0, vEmp = 0, vDer = 0, vGf = 0, vGc = 0;
                    awayMatches.forEach(m => {
                      const hg = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                      const ag = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                      vGf += hg.filter(esGolPropio).length; vGc += ag.length;
                      if (hg.filter(esGolPropio).length > ag.length) vVic++;
                      else if (hg.filter(esGolPropio).length === ag.length) vEmp++;
                      else vDer++;
                    });
                    if (localMatches.length === 0 && awayMatches.length === 0) return null;
                    const allCells = [];
                    if (localMatches.length > 0) {
                      [{ label: 'VICTORIAS LOCAL', value: lVic, color: '#22c55e' }, { label: 'EMPATES LOCAL', value: lEmp, color: '#fbbf24' }, { label: 'DERROTAS LOCAL', value: lDer, color: '#ef4444' }, { label: 'GOLES PROPIOS LOCAL', value: lGf, color: '#38bdf8' }, { label: 'GOLES RIVAL LOCAL', value: lGc, color: '#f97316' }].forEach(item => allCells.push(item));
                    }
                    if (awayMatches.length > 0) {
                      [{ label: 'VICTORIAS VISITANTE', value: vVic, color: '#22c55e' }, { label: 'EMPATES VISITANTE', value: vEmp, color: '#fbbf24' }, { label: 'DERROTAS VISITANTE', value: vDer, color: '#ef4444' }, { label: 'GOLES PROPIOS VISITANTE', value: vGf, color: '#38bdf8' }, { label: 'GOLES RIVAL VISITANTE', value: vGc, color: '#f97316' }].forEach(item => allCells.push(item));
                    }
                    [{ label: 'TOTAL VICTORIAS', value: lVic + vVic, color: '#ff6ec7', labelColor: '#ff6ec7' }, { label: 'TOTAL EMPATES', value: lEmp + vEmp, color: '#ff6ec7', labelColor: '#ff6ec7' }, { label: 'TOTAL DERROTAS', value: lDer + vDer, color: '#ff6ec7', labelColor: '#ff6ec7' }, { label: 'TOTAL GOLES PROPIOS', value: lGf + vGf, color: '#ff6ec7', labelColor: '#ff6ec7' }, { label: 'TOTAL GOLES RIVAL', value: lGc + vGc, color: '#ff6ec7', labelColor: '#ff6ec7' }].forEach(item => allCells.push(item));
                    return (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '1rem', marginTop: '1.5rem' }}>
                        {allCells.map((item, i) => (
                          <div key={i} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '1rem 1.5rem', textAlign: 'center' }}>
                            <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', color: item.labelColor || '#ffffff', letterSpacing: '0.05em', marginBottom: '0.3rem' }}>{item.label}</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 900, color: item.color, fontFamily: 'var(--font-mono)' }}>{item.value}</div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'resumengoles' && (
                <div style={{
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  {(() => {
                    const stats = {};
                    const addGoal = (name, tipo) => {
                      if (!name) return;
                      if (!stats[name]) stats[name] = { total: 0, pie: 0, cabeza: 0, penal: 0 };
                      stats[name].total += 1;
                      if (tipo === 'PIE') stats[name].pie += 1;
                      else if (tipo === 'CABEZA') stats[name].cabeza += 1;
                      else if (tipo === 'PENAL') stats[name].penal += 1;
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const gl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                      gl.forEach(g => { if (esGolPropio(g)) addGoal(g.name || 'P. META RIVAL', g.tipo); });
                    });
                    golesList.forEach(g => { if (esGolPropio(g)) addGoal(g.name || 'P. META RIVAL', g.tipo); });
                    const filas = Object.entries(stats).sort((a, b) => b[1].total - a[1].total);
                    const asistStats = {};
                    const addAsist = (name2) => {
                      if (!name2 || name2.toUpperCase() === 'SIN ASISTENCIA') return;
                      asistStats[name2] = (asistStats[name2] || 0) + 1;
                    };
                    const contarAsist = (gl) => {
                      gl.forEach(g => { if (esGolPropio(g) && g.name2) addAsist(g.name2); });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const gl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                      contarAsist(gl);
                    });
                    contarAsist(golesList);
                    const filasAsist = Object.entries(asistStats).sort((a, b) => b[1] - a[1]);
                    let totalGoles = 0;
                    const periodos = [
                      { name: 'MIN. 0-15', desde: 0, hasta: 15 },
                      { name: 'MIN. 16-30', desde: 16, hasta: 30 },
                      { name: 'MIN. 31-45', desde: 31, hasta: 45 },
                      { name: 'MIN. 46-60', desde: 46, hasta: 60 },
                      { name: 'MIN. 61-75', desde: 61, hasta: 75 },
                      { name: 'MIN. 76-90', desde: 76, hasta: 90 }
                    ];
                    const contarGoles = (gl) => {
                      gl.forEach(g => {
                        if (!esGolPropio(g)) return;
                        totalGoles += 1;
                        const min = g.minuto || 0;
                        const p = periodos.find(p => min >= p.desde && min <= p.hasta) || periodos[periodos.length - 1];
                        p.goles = (p.goles || 0) + 1;
                      });
                    };
                    const accionStats = {};
                    let pMetaCount = 0;
                    const contarAccion = (gl) => {
                      gl.forEach(g => {
                        if (!esGolPropio(g)) return;
                        if (g.tipo === 'P. META RIVAL' || g.tipo === 'P. META') { pMetaCount += 1; return; }
                        const acc = g.accion || 'SIN ACCIÓN';
                        accionStats[acc] = (accionStats[acc] || 0) + 1;
                      });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const gl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                      contarGoles(gl);
                      contarAccion(gl);
                    });
                    contarGoles(golesList);
                    contarAccion(golesList);
                    const filasAccion = Object.entries(accionStats).sort((a, b) => b[1] - a[1]);
                    const chartData = periodos.map(p => ({
                      name: p.name,
                      value: p.goles || 0,
                      pct: totalGoles > 0 ? ((p.goles || 0) / totalGoles) * 100 : 0
                    }));
                    let totalGolesRival = 0;
                    let sinMinutoRival = 0;
                    const periodosRival = periodos.map(p => ({ ...p, goles: 0 }));
                    const contarGolesRival = (gl) => {
                      gl.forEach(g => {
                        if (!g) return;
                        totalGolesRival += 1;
                        const min = g.minuto;
                        if (min === undefined || min === null) {
                          sinMinutoRival += 1;
                          return;
                        }
                        const p = periodosRival.find(p => min >= p.desde && min <= p.hasta) || periodosRival[periodosRival.length - 1];
                        p.goles = (p.goles || 0) + 1;
                      });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const gl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                      if (gl.length) {
                        contarGolesRival(gl);
                      } else {
                        const n = m.golRivalCount ?? 0;
                        totalGolesRival += n;
                        sinMinutoRival += n;
                      }
                    });
                    const currentGl = Array.isArray(golesRivalList) ? golesRivalList : (golesRivalList ? Object.values(golesRivalList) : []);
                    if (currentGl.length) {
                      contarGolesRival(currentGl);
                    }
                    const chartDataRival = periodosRival
                      .map(p => ({
                        name: p.name,
                        value: p.goles || 0,
                        pct: totalGolesRival > 0 ? ((p.goles || 0) / totalGolesRival) * 100 : 0
                      }))
                      .filter(p => p.value > 0);
                    const COLORS = ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#94a3b8'];
                    const golesPorJornada = {};
                    const contarJornada = (gl, md) => {
                      const jornada = Number(md);
                      if (!gl || !jornada) return;
                      const n = gl.filter(esGolPropio).length;
                      golesPorJornada[jornada] = (golesPorJornada[jornada] || 0) + n;
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      contarJornada(m.golesList, m.matchday);
                    });
                    if (currentMatch) contarJornada(golesList, currentMatch.matchday);
                    const rangoGoles = (a, b) => Object.entries(golesPorJornada).filter(([md]) => md >= a && md <= b).reduce((s, [, v]) => s + v, 0);
                    const tramos = [
                      { name: 'J.1 - J.12', value: rangoGoles(1, 12) },
                      { name: 'J.13 - J.24', value: rangoGoles(13, 24) },
                      { name: 'J.25 - J.36', value: rangoGoles(25, 36) }
                    ];
                    const golesRivalTotal = matches.reduce((s, m) => {
                      if (currentMatch && m.id === currentMatch.id) return s;
                      const gl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                      return s + (gl.length || (m.golRivalCount ?? 0));
                    }, 0) + currentGl.length;
                    const golesRivalPorJornada = {};
                    const contarJornadaRival = (md, n) => {
                      const jornada = Number(md);
                      if (!jornada || !n) return;
                      golesRivalPorJornada[jornada] = (golesRivalPorJornada[jornada] || 0) + n;
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const gl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                      contarJornadaRival(m.matchday, gl.length || (m.golRivalCount ?? 0));
                    });
                    if (currentMatch) contarJornadaRival(currentMatch.matchday, currentGl.length);
                    const rangoGolesRival = (a, b) => Object.entries(golesRivalPorJornada).filter(([md]) => md >= a && md <= b).reduce((s, [, v]) => s + v, 0);
                    const tramosRival = [
                      { name: 'J.1 - J.12', value: rangoGolesRival(1, 12) },
                      { name: 'J.13 - J.24', value: rangoGolesRival(13, 24) },
                      { name: 'J.25 - J.36', value: rangoGolesRival(25, 36) }
                    ];
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        <span style={{ color: '#000000', fontWeight: 900, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center', lineHeight: 1, margin: 0, padding: 0 }}>GOLES PROPIOS</span>
                        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: '320px', overflowX: 'auto' }}>
                            <span style={{ color: '#f97316', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center', display: 'block', marginBottom: '0.5rem' }}>GOLES</span>
                            <table style={{ width: 'auto', margin: '0 auto', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                              <thead>
                                <tr>
<th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '12rem', textAlign: 'center', color: '#be185d', fontWeight: 800, textTransform: 'uppercase' }}>JUGADOR</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#be185d', fontWeight: 800, textTransform: 'uppercase' }}>TOTAL</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#be185d', fontWeight: 800, textTransform: 'uppercase' }}>PIE</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#be185d', fontWeight: 800, textTransform: 'uppercase' }}>CABEZA</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#be185d', fontWeight: 800, textTransform: 'uppercase' }}>PENAL</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filas.map(([n, s]) => (
                                  <tr key={n}>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '12rem', textAlign: 'center', color: '#000000', fontWeight: 700 }}>{n}</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{s.total || '-'}</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{s.pie || '-'}</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{s.cabeza || '-'}</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', width: '3.5rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{s.penal || '-'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div style={{ minWidth: '320px', marginLeft: 'auto', overflowX: 'auto' }}>
                            <span style={{ color: '#f97316', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center', display: 'block', marginBottom: '0.5rem', marginLeft: '-14rem' }}>ASISTENCIAS</span>
                            <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                              <thead>
                                <tr>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'left', color: '#be185d', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>JUGADOR</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#be185d', fontWeight: 800, textTransform: 'uppercase' }}>TOTAL</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filasAsist.map(([n, v]) => (
                                  <tr key={n}>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{n}</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{v}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0', alignItems: 'center' }}>
                         <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'flex-start', justifyContent: 'center', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4.5rem' }}>
                          <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                            <thead>
                              <tr>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#f97316', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>JORNADAS</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#f97316', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>GOLES</th>
                              </tr>
                            </thead>
                            <tbody>
                              {tramos.map((t) => (
                                <tr key={t.name}>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{t.name}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{t.value || '-'}</td>
                                </tr>
                              ))}
                              <tr>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#1e40af', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{tramos.reduce((s, t) => s + t.value, 0) || '-'}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        {chartData.length > 0 && (
                          <div style={{ width: 'fit-content', display: 'flex', justifyContent: 'center' }}>
                            <PieChart width={600} height={480} margin={{ top: 50, right: 80, bottom: 20, left: 80 }}>
                              <Pie
                                data={chartData}
                                cx="50%"
                                cy="30%"
                                outerRadius={90}
                                dataKey="value"
                                isAnimationActive={false}
                                labelLine={{ stroke: '#605E5C', strokeWidth: 1.5 }}
                                label={(props) => {
                                  if ((props.value || 0) === 0) return null;
                                  const pct = (props.percent || 0) * 100;
                                  const pctTxt = pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(2);
                                  return (
                                    <text
                                      x={props.x}
                                      y={props.y}
                                      dy={4}
                                      textAnchor={props.textAnchor}
                                      fill="#000000"
                                      fontSize={14}
                                      fontWeight={700}
                                      stroke="none"
                                    >
                                      {props.name}{' '}
                                      <tspan fill="#1e40af" fontSize={17} fontWeight={900}>{props.value}</tspan>
                                      {' '}({pctTxt}%)
                                    </text>
                                  );
                                }}
                              >
                                {chartData.map((_, i) => (
                                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                ))}
                              </Pie>
                              <Tooltip />
                            </PieChart>
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4.5rem' }}>
                          {filasAccion.length > 0 && (
                            <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                              <thead>
                                <tr>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'left', color: '#f97316', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>PROCEDENCIA</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#f97316', fontWeight: 800, textTransform: 'uppercase' }}>GOLES</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filasAccion.map(([n, v]) => (
                                  <tr key={n}>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{n}</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{v || '-'}</td>
                                  </tr>
                                ))}
                                {pMetaCount > 0 && (
                                  <tr>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 900, whiteSpace: 'nowrap' }}>P. META RIVAL</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{pMetaCount}</td>
                                  </tr>
                                )}
                                <tr>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#1e40af', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{filasAccion.reduce((s, [, v]) => s + v, 0) + pMetaCount || '-'}</td>
                                </tr>
                              </tbody>
                            </table>
                          )}
                        </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', padding: '1rem 2rem' }}>
                          <span style={{ color: '#f87171', fontWeight: 900, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center' }}>GOLES RIVAL</span>
                          <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', justifyContent: 'center', marginTop: '2rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                              <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                                <thead>
                                  <tr>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#f97316', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>JORNADAS</th>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#f97316', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>GOLES</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {tramosRival.map((t) => (
                                    <tr key={t.name}>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{t.name}</td>
                                       <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{t.value || '-'}</td>
                                    </tr>
                                  ))}
                                  <tr>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#ef4444', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#ef4444', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{tramosRival.reduce((s, t) => s + t.value, 0) || '-'}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                            {chartDataRival.length > 0 && (
                              <div style={{ width: 'fit-content', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
                                <PieChart width={520} height={460} margin={{ top: 30, right: 80, bottom: 60, left: 80 }}>
                                  <Pie
                                    data={chartDataRival}
                                    cx="50%"
                                    cy="20%"
                                    outerRadius={90}
                                    startAngle={90}
                                    endAngle={450}
                                    dataKey="value"
                                    isAnimationActive={false}
                                    labelLine={{ stroke: '#605E5C', strokeWidth: 1.5 }}
                                    label={(props) => {
                                      if ((props.value || 0) === 0) return null;
                                      const pct = (props.percent || 0) * 100;
                                      const pctTxt = pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(2);
                                      return (
                                        <text
                                          x={props.x}
                                          y={props.y}
                                          dy={4}
                                          textAnchor={props.textAnchor}
                                          fill="#000000"
                                          fontSize={14}
                                          fontWeight={700}
                                          stroke="none"
                                        >
                                          {props.name}{' '}
                                          <tspan fill="#ef4444" fontSize={17} fontWeight={900}>{props.value}</tspan>
                                          {' '}({pctTxt}%)
                                        </text>
                                      );
                                    }}
                                  >
                                    {chartDataRival.map((_, i) => (
                                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                                    ))}
                                  </Pie>
                                  <Tooltip />
                                </PieChart>
                              </div>
                            )}
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                              <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                                <thead>
                                  <tr>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'left', color: '#f97316', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>PROCEDENCIA</th>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#f97316', fontWeight: 800, textTransform: 'uppercase' }}>GOLES</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(() => {
                                    const accionStatsRival = {};
                                    let pMetaRivalCount = 0;
                                    const contarAccionRival = (gl) => {
                                      gl.forEach(g => {
                                        if (!g) return;
                                        if (g.tipo === 'P. META RIVAL' || g.tipo === 'P. META') { pMetaRivalCount += 1; return; }
                                        const acc = g.accion || 'SIN ACCIÓN';
                                        accionStatsRival[acc] = (accionStatsRival[acc] || 0) + 1;
                                      });
                                    };
                                    matches.forEach(m => {
                                      if (currentMatch && m.id === currentMatch.id) return;
                                      const gl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                                      contarAccionRival(gl);
                                    });
                                    contarAccionRival(currentGl);
                                    const filasAccionRival = Object.entries(accionStatsRival).sort((a, b) => b[1] - a[1]);
                                    return (
                                      <>
                                        {filasAccionRival.map(([n, v]) => (
                                          <tr key={n}>
                                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{n.replace('RIVAL ', 'R. ')}</td>
                                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{v || '-'}</td>
                                          </tr>
                                        ))}
                                        {pMetaRivalCount > 0 && (
                                          <tr>
                                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 900, whiteSpace: 'nowrap' }}>P. META PROPIA</td>
                                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{pMetaRivalCount}</td>
                                          </tr>
                                        )}
                                        <tr>
                                          <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#ef4444', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                          <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#ef4444', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{filasAccionRival.reduce((s, [, v]) => s + v, 0) + pMetaRivalCount || '-'}</td>
                                        </tr>
                                      </>
                                    );
                                  })()}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'resumenacciones' && (
                <div style={{
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}                >
                  {(() => {
                    const live = {
                      ocasionCount, fueraCount, blocajeCount, despejeDefensaCount, despejePorteroCount,
                      saqueEsquinaFueraCount, golCount: golesList.filter(esGolPropio).length, golRivalCount: golesRivalList.length, penalCount, infraccionCount,
                      tiroDerechaCount, tiroIzquierdaCount, tiroFrontalCount,
                      faltaDerechaCount, faltaIzquierdaCount, faltaFrontalCount,
                      centroDerechaCount, centroIzquierdaCount,
                      cornerIzquierdaCount, cornerDerechaCount,
                      inicioPropioCount, inicioRivalCount,
                      onRivalCount, offRivalCount, onNeutroCount, offNeutroCount,
                      rivalTiroDerechaCount, rivalTiroIzquierdaCount, rivalTiroFrontalCount,
                      rivalFaltaDerechaCount, rivalFaltaIzquierdaCount, rivalFaltaFrontalCount,
                      rivalCentroDerechaCount, rivalCentroIzquierdaCount,
                      rivalCornerIzquierdaCount, rivalCornerDerechaCount
                    };
                    const grupos = [];
                    const totalPor = (key) => {
                      let t = (live[key] || 0);
                      matches.forEach(m => {
                        if (currentMatch && m.id === currentMatch.id) return;
                        t += (m[key] ?? 0);
                      });
                      return t;
                    };
                    const finalizacionesOrder = ['GOL', 'OCASION', 'FUERA', 'BLOCAJE', 'FINAL+BLOCA', 'FINAL+DESP', 'FINAL+FUERA', 'DESPEJE DEFENSA', 'DESPEJE PORTERO', 'SAQUE DE ESQUINA', 'PENAL + GOL', 'PENAL + FUERA', 'PENAL + GOL RIVAL', 'GOL RIVAL', 'INFRACCION'];
                    const accionesOrder = ['TIRO AREA', 'TIRO DERECHA', 'TIRO IZQUIERDA', 'TIRO FRONTAL', 'CENTRO DERECHA', 'CENTRO IZQUIERDA', 'FALTA DERECHA', 'FALTA IZQUIERDA', 'FALTA FRONTAL', 'CORNER IZQUIERDA', 'CORNER DERECHA', 'RIVAL TIRO DERECHA', 'RIVAL TIRO AREA', 'RIVAL TIRO IZQUIERDA', 'RIVAL TIRO FRONTAL', 'RIVAL CENTRO DERECHA', 'RIVAL CENTRO IZQUIERDA', 'RIVAL FALTA DERECHA', 'RIVAL FALTA IZQUIERDA', 'RIVAL FALTA FRONTAL', 'RIVAL CORNER IZQUIERDA', 'RIVAL CORNER DERECHA', 'INICIO PROPIO', 'INICIO RIVAL', 'ON RIVAL', 'OFF RIVAL', 'ON NEUTRO', 'ON PROPIO', 'OFF NEUTRO', 'OFF PROPIO', 'PÉRDIDAS'];
                    const cruce = {};
                    const cruceTotal = {};
                    const cruceRows = {};
                    finalizacionesOrder.forEach(f => { cruceTotal[f] = 0; });
                    const procesarLog = (al) => {
                      const logArr = Array.isArray(al) ? al : (al ? Object.values(al) : []);
                      const crono = [...logArr].reverse();
                      let ultimaAccion = '';
                      crono.forEach(entry => {
                        if (!entry) return;
                        if (entry.type === 'accion' && !isPeriodMarker(entry.name)) {
                          ultimaAccion = entry.name;
                        } else if (entry.type === 'finalizacion') {
                          const acc = ultimaAccion || 'SIN ACCION';
                          cruce[acc] = cruce[acc] || {};
                          cruce[acc][entry.name] = (cruce[acc][entry.name] || 0) + 1;
                          cruceTotal[entry.name] = (cruceTotal[entry.name] || 0) + 1;
                          if (entry.name !== 'OCASION') cruceRows[acc] = (cruceRows[acc] || 0) + 1;
                        }
                      });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      procesarLog(m.actionLog);
                    });
                    procesarLog(actionLog);
                    const cruceAcciones = Object.keys(cruce).sort((a, b) => {
                      const ia = accionesOrder.indexOf(a);
                      const ib = accionesOrder.indexOf(b);
                      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.localeCompare(b);
                    });
                    const cruceFinalizaciones = Object.keys(cruceTotal).filter(f => cruceTotal[f] > 0).sort((a, b) => {
                      const ia = finalizacionesOrder.indexOf(a);
                      const ib = finalizacionesOrder.indexOf(b);
                      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
                    });
                    const cruceRivalAcciones = cruceAcciones.filter(a => a.startsWith('RIVAL '));
                    const crucePropiasAcciones = cruceAcciones.filter(a => !a.startsWith('RIVAL '));
                    const crucePropiasTotal = {};
                    const cruceRivalTotal = {};
                    crucePropiasAcciones.forEach(a => {
                      Object.keys(cruce[a] || {}).forEach(f => {
                        crucePropiasTotal[f] = (crucePropiasTotal[f] || 0) + cruce[a][f];
                      });
                    });
                    cruceRivalAcciones.forEach(a => {
                      Object.keys(cruce[a] || {}).forEach(f => {
                        cruceRivalTotal[f] = (cruceRivalTotal[f] || 0) + cruce[a][f];
                      });
                    });
                    const crucePropiasFinalizaciones = cruceFinalizaciones.filter(f => f !== 'GOL RIVAL' && f !== 'PENAL + GOL RIVAL' && crucePropiasAcciones.some(a => (cruce[a][f] || 0) > 0)).sort((a, b) => (a === 'OCASION' ? -1 : b === 'OCASION' ? 1 : 0));
                    const cruceRivalFinalizaciones = cruceFinalizaciones.filter(f => f !== 'GOL' && f !== 'PENAL + GOL' && cruceRivalAcciones.some(a => (cruce[a][f] || 0) > 0));
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        {crucePropiasAcciones.length > 0 && crucePropiasFinalizaciones.length > 0 && (
                          <div>
                            <div style={{ textAlign: 'center', marginBottom: '0.5rem' }}>
                              <span style={{ color: '#000000', fontWeight: 800, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>TOTAL ACCIONES PROPIAS</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'center' }}>
                              <table style={{ borderCollapse: 'collapse', fontSize: '0.95rem' }}>
                                <thead>
                                  <tr>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'left', color: '#facc15', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>ACCION</th>
                                    {crucePropiasFinalizaciones.map(f => (
                                      <th key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#facc15', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{f}</th>
                                    ))}
                                     <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontWeight: 800, textTransform: 'uppercase' }}>TOTAL</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {crucePropiasAcciones.map(a => (
                                    <tr key={a}>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{a}</td>
                                      {crucePropiasFinalizaciones.map(f => (
                                        <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: (cruce[a][f] || 0) > 0 ? (f === 'OCASION' ? '#eab308' : '#39ff14') : '#475569', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{cruce[a][f] || ''}</td>
                                      ))}
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{cruceRows[a] || '-'}</td>
                                    </tr>
                                  ))}
                                  <tr>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', color: '#000000', background: '#f97316', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                    {crucePropiasFinalizaciones.map(f => (
                                      <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#000000', background: '#f97316', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{crucePropiasTotal[f] || '-'}</td>
                                    ))}
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{crucePropiasAcciones.reduce((sum, a) => sum + (cruceRows[a] || 0), 0) || '-'}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                        {cruceRivalAcciones.length > 0 && cruceRivalFinalizaciones.length > 0 && (
                          <div>
                            <div style={{ textAlign: 'center', marginBottom: '0.5rem' }}>
                              <span style={{ color: '#ef4444', fontWeight: 800, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>TOTAL ACCIONES RIVAL</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'center' }}>
                              <table style={{ borderCollapse: 'collapse', fontSize: '0.95rem' }}>
                                <thead>
                                  <tr>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'left', color: '#facc15', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>ACCION</th>
                                    {(() => {
                                      const golesCols = cruceRivalFinalizaciones.filter(f => f === 'GOL RIVAL' || f === 'PENAL + GOL RIVAL');
                                      const ocasionCols = cruceRivalFinalizaciones.filter(f => f === 'OCASION');
                                      const otrasCols = cruceRivalFinalizaciones.filter(f => f !== 'GOL RIVAL' && f !== 'PENAL + GOL RIVAL' && f !== 'OCASION');
                                      return [...ocasionCols, ...golesCols, ...otrasCols].map(f => (
                                        <th key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#facc15', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{f}</th>
                                      ));
                                    })()}
                                     <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontWeight: 800, textTransform: 'uppercase' }}>TOTAL</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {cruceRivalAcciones.map(a => (
                                    <tr key={a}>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', color: '#ef4444', fontWeight: 700, whiteSpace: 'nowrap' }}>{a.replace('RIVAL ', 'R. ')}</td>
{(() => {
                                        const golesCols = cruceRivalFinalizaciones.filter(f => f === 'GOL RIVAL' || f === 'PENAL + GOL RIVAL');
                                        const ocasionCols = cruceRivalFinalizaciones.filter(f => f === 'OCASION');
                                        const otrasCols = cruceRivalFinalizaciones.filter(f => f !== 'GOL RIVAL' && f !== 'PENAL + GOL RIVAL' && f !== 'OCASION');
                                        return [...ocasionCols, ...golesCols, ...otrasCols].map(f => (
                                          <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: (cruce[a][f] || 0) > 0 ? (f === 'OCASION' ? '#eab308' : '#39ff14') : '#475569', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{cruce[a][f] || ''}</td>
                                        ));
                                      })()}
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{cruceRows[a] || '-'}</td>
                                    </tr>
                                  ))}
                                  <tr>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', color: '#000000', background: '#f97316', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                    {(() => {
                                      const golesCols = cruceRivalFinalizaciones.filter(f => f === 'GOL RIVAL' || f === 'PENAL + GOL RIVAL');
                                      const ocasionCols = cruceRivalFinalizaciones.filter(f => f === 'OCASION');
                                      const otrasCols = cruceRivalFinalizaciones.filter(f => f !== 'GOL RIVAL' && f !== 'PENAL + GOL RIVAL' && f !== 'OCASION');
                                      return [...ocasionCols, ...golesCols, ...otrasCols].map(f => (
                                        <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#000000', background: '#f97316', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{cruceRivalTotal[f] || '-'}</td>
                                      ));
                                    })()}
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.6rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{cruceRivalAcciones.reduce((sum, a) => sum + (cruceRows[a] || 0), 0) || '-'}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                        {grupos.map(([titulo, filasDef]) => (
                          <div key={titulo}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                              <span style={{ color: '#94a3b8', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{titulo}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'center' }}>
                              <table style={{ borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                                <thead>
                                  <tr>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'left', color: '#facc15', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>ACCION</th>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#facc15', fontWeight: 800, textTransform: 'uppercase' }}>TOTAL</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {filasDef.map(([label, key]) => (
                                    <tr key={key}>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap' }}>{label}</td>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{totalPor(key)}</td>
                                    </tr>
                                  ))}
                                  <tr>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL</td>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{filasDef.reduce((s, [, key]) => s + totalPor(key), 0)}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'periodoaccion' && (
                <div style={{
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  {(() => {
                    const rangos = [[0, 15], [16, 30], [31, 45], [46, 60], [61, 75], [76, 90]];
                    const propias = ACCIONES_TOTALES.filter(a => !a.startsWith('RIVAL '));
                    const rivales = ACCIONES_TOTALES.filter(a => a.startsWith('RIVAL '));
                    const minutode = (t) => {
                      if (!t) return null;
                      const p = String(t).split(':').map(Number);
                      if (p.length < 2 || isNaN(p[0])) return null;
                      return p[0];
                    };
                    const contar = (al, filtro) => {
                      const res = {};
                      const logArr = Array.isArray(al) ? al : (al ? Object.values(al) : []);
                      [...logArr].reverse().forEach(entry => {
                        if (!entry) return;
                        if (isPeriodMarker(entry.name)) return;
                        if (entry.type === 'finalizacion') return;
                        if (!filtro.includes(entry.name)) return;
                        const min = minutode(entry.time);
                        res[entry.name] = res[entry.name] || {};
                        if (min != null) res[entry.name][min] = (res[entry.name][min] || 0) + 1;
                        else res[entry.name]['sin'] = (res[entry.name]['sin'] || 0) + 1;
                      });
                      return res;
                    };
                    const contarOcasiones = (al, soloRival) => {
                      const res = {};
                      const logArr = Array.isArray(al) ? al : (al ? Object.values(al) : []);
                      let ultimaAccion = '';
                      [...logArr].reverse().forEach(entry => {
                        if (!entry) return;
                        if (entry.type === 'accion' && !isPeriodMarker(entry.name)) {
                          ultimaAccion = entry.name;
                          return;
                        }
                        if (entry.name !== 'OCASION') return;
                        // Igual que en el cruce de acciones: la finalización pertenece
                        // al equipo de la última acción registrada antes de ella.
                        if (ultimaAccion.startsWith('RIVAL ') !== soloRival) return;
                        const min = minutode(entry.time);
                        if (min != null) res[min] = (res[min] || 0) + 1;
                        else res['sin'] = (res['sin'] || 0) + 1;
                      });
                      return res;
                    };
                    const sumarEn = (destino, origen) => {
                      Object.keys(origen).forEach(k => {
                        destino[k] = destino[k] || {};
                        Object.keys(origen[k]).forEach(min => {
                          destino[k][min] = (destino[k][min] || 0) + origen[k][min];
                        });
                      });
                    };
                    const sumarMinutos = (destino, origen) => {
                      Object.keys(origen).forEach(min => {
                        destino[min] = (destino[min] || 0) + origen[min];
                      });
                    };
                    const porMinuto = {};
                    const porMinutoRival = {};
                    const porMinutoOcasiones = {};
                    const porMinutoOcasionesRival = {};
                    const listaPartidos = [];
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      listaPartidos.push(m);
                      if (!partidoPeriodoAccion || m.id === partidoPeriodoAccion) {
                        sumarEn(porMinuto, contar(m.actionLog, propias));
                        sumarMinutos(porMinutoOcasiones, contarOcasiones(m.actionLog, false));
                      }
                      if (!partidoPeriodoRival || m.id === partidoPeriodoRival) {
                        sumarEn(porMinutoRival, contar(m.actionLog, rivales));
                        sumarMinutos(porMinutoOcasionesRival, contarOcasiones(m.actionLog, true));
                      }
                    });
                    if (currentMatch) {
                      listaPartidos.push(currentMatch);
                      if (!partidoPeriodoAccion || partidoPeriodoAccion === currentMatch.id) {
                        sumarEn(porMinuto, contar(actionLog, propias));
                        sumarMinutos(porMinutoOcasiones, contarOcasiones(actionLog, false));
                      }
                      if (!partidoPeriodoRival || partidoPeriodoRival === currentMatch.id) {
                        sumarEn(porMinutoRival, contar(actionLog, rivales));
                        sumarMinutos(porMinutoOcasionesRival, contarOcasiones(actionLog, true));
                      }
                    }
                    const cols = propias.filter(a => Object.keys(porMinuto[a] || {}).length > 0);
                    const colsRival = rivales.filter(a => Object.keys(porMinutoRival[a] || {}).length > 0);
                    const pintarTabla = (titulo, colorTitulo, colsT, datos, ocasionesDatos) => {
                      if (!colsT.length) return null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
                          <span style={{ color: colorTitulo, fontWeight: 800, fontSize: '1.1rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{titulo}</span>
                          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', overflowX: 'auto' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flexShrink: 0 }}>
                              <span style={{ color: '#facc15', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center' }}>PARTIDO</span>
                              <select
                                className="input-control"
                                value={titulo === 'ACCIONES PROPIAS' ? partidoPeriodoAccion : partidoPeriodoRival}
                                onChange={(e) => titulo === 'ACCIONES PROPIAS' ? setPartidoPeriodoAccion(e.target.value) : setPartidoPeriodoRival(e.target.value)}
                                style={{ background: '#ffffff', color: '#000000', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.5rem 0.7rem', fontWeight: 800, fontSize: '0.85rem', fontFamily: 'var(--font-mono)', maxWidth: '220px' }}
                              >
                                <option value="">TODOS</option>
                                {listaPartidos.filter(m => m.matchday != null && m.matchday !== '').slice().sort((a, b) => (Number(a.matchday) || 0) - (Number(b.matchday) || 0)).map(m => (
                                  <option key={m.id} value={m.id}>
                                    {`J${m.matchday} ${m.homeTeam || ''} - ${m.awayTeam || ''}`}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <table style={{ borderCollapse: 'collapse', fontSize: '0.95rem' }}>
                              <thead>
                                <tr>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.55rem 0.8rem', textAlign: 'center', color: '#facc15', fontWeight: 800, textTransform: 'uppercase' }}>PERIODO</th>
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.55rem 0.5rem', textAlign: 'center', color: '#eab308', fontWeight: 800, textTransform: 'uppercase' }}>OCASIONES</th>
                                  {colsT.map(a => (
                                    <th key={a} style={{ border: '1px solid var(--border-subtle)', padding: '0.55rem 0.5rem', textAlign: 'center', color: '#facc15', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', fontSize: '0.8rem', lineHeight: 1.15 }}>
                                      {a.split(' ').map((w, i) => (
                                        <div key={i}>{w}</div>
                                      ))}
                                    </th>
                                  ))}
                                  <th style={{ border: '1px solid var(--border-subtle)', padding: '0.55rem 0.5rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontWeight: 800, textTransform: 'uppercase' }}>TOTAL</th>
                                </tr>
                              </thead>
                              <tbody>
                                {rangos.map(([d, h]) => {
                                  const filaTot = {};
                                  colsT.forEach(a => {
                                    let s = 0;
                                    Object.keys(datos[a] || {}).forEach(min => {
                                      const mNum = Number(min);
                                      if (mNum >= d && mNum <= h) s += datos[a][min];
                                    });
                                    filaTot[a] = s;
                                  });
                                  const totalFila = colsT.reduce((s, a) => s + filaTot[a], 0);
                                  const ocasionesFila = Object.keys(ocasionesDatos || {}).reduce((s, min) => {
                                    const mNum = Number(min);
                                    return (mNum >= d && mNum <= h) ? s + (Number(ocasionesDatos[min]) || 0) : s;
                                  }, 0);
                                  return (
                                    <tr key={`${titulo}-${d}-${h}`}>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', color: '#000000', fontWeight: 700, whiteSpace: 'nowrap', textAlign: 'center' }}>{d}-{h}</td>
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.65rem', textAlign: 'center', color: ocasionesFila > 0 ? '#eab308' : '#475569', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{ocasionesFila || ''}</td>
                                      {colsT.map(a => (
                                        <td key={a} style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.65rem', textAlign: 'center', color: filaTot[a] > 0 ? '#39ff14' : '#475569', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{filaTot[a] || ''}</td>
                                      ))}
                                      <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.5rem', textAlign: 'center', color: '#831843', background: '#fbcfe8', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{totalFila || '-'}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    };
                    if (!cols.length && !colsRival.length) {
                      return (
                        <div style={{ textAlign: 'center', color: '#94a3b8', fontWeight: 700, fontSize: '0.95rem' }}>
                          Sin acciones registradas. Abre un partido y registra acciones (TIRO, CENTRO...).
                        </div>
                      );
                    }
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', alignItems: 'center' }}>
                        {pintarTabla('ACCIONES PROPIAS', '#000000', cols, porMinuto, porMinutoOcasiones)}
                        {pintarTabla('ACCIONES RIVAL', '#ef4444', colsRival, porMinutoRival, porMinutoOcasionesRival)}
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'totalporcentaje' && (
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-start' }}>
                    <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em', alignSelf: 'stretch', textAlign: 'center' }}>ACCIONES</span>
                    <select
                      className="input-control"
                      value={accionPorcentaje}
                      onChange={(e) => setAccionPorcentaje(e.target.value)}
                      style={{ width: 'fit-content', maxWidth: '100%', background: 'var(--bg-secondary)', color: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.6rem 0.9rem', fontWeight: 800, fontSize: '0.95rem', fontFamily: 'var(--font-mono)' }}
                    >
                      <option value="">— Selecciona una acción —</option>
                      {(() => {
                        const usadas = new Set();
                        matches.forEach(m => {
                          if (currentMatch && m.id === currentMatch.id) return;
                          const logArr = Array.isArray(m.actionLog) ? m.actionLog : (m.actionLog ? Object.values(m.actionLog) : []);
                          logArr.forEach(e => { if (e && e.type === 'accion' && !isPeriodMarker(e.name)) usadas.add(e.name); });
                        });
                        const logArr = Array.isArray(actionLog) ? actionLog : [];
                        logArr.forEach(e => { if (e && e.type === 'accion' && !isPeriodMarker(e.name)) usadas.add(e.name); });
                        return ACCIONES_TOTALES.filter(a => usadas.has(a)).map(a => (
                          <option key={a} value={a}>{a}</option>
                        ));
                      })()}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-start' }}>
                    <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em', alignSelf: 'stretch', textAlign: 'center' }}>JORNADA</span>
                    <select
                      className="input-control"
                      value={partidoPorcentaje}
                      onChange={(e) => {
                        const v = e.target.value;
                        setPartidoPorcentaje(v);
                        if (accionPorcentaje && !accionesParaEquipo('', v).includes(accionPorcentaje)) setAccionPorcentaje('');
                      }}
                      style={{ width: 'fit-content', maxWidth: '100%', background: 'var(--bg-secondary)', color: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.6rem 0.9rem', fontWeight: 800, fontSize: '0.95rem', fontFamily: 'var(--font-mono)' }}
                    >
                      <option value="">TODAS</option>
                      {matchesDelEquipo('').filter(m => m.matchday != null && m.matchday !== '').slice().sort((a, b) => (Number(a.matchday) || 0) - (Number(b.matchday) || 0)).map(m => {
                        const homeIsTenerife = m.homeTeam && m.homeTeam.toUpperCase().includes('TENERIFE');
                        const awayIsTenerife = m.awayTeam && m.awayTeam.toUpperCase().includes('TENERIFE');
                        const golesTenerife = (m.golesList || []).filter(esGolPropio).length;
                        const golesRival = (m.golesRivalList || []).length;
                        const homeScore = homeIsTenerife ? golesTenerife : golesRival;
                        const awayScore = awayIsTenerife ? golesTenerife : golesRival;
                        return (
                          <option key={m.id} value={m.id}>
                            {`J${m.matchday ?? '?'} ${m.homeTeam || ''} vs ${m.awayTeam || ''} ${homeScore}-${awayScore}`}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  </div>
                  {accionPorcentaje && (() => {
                    const finalsOrder = ['GOL', 'OCASION', 'FUERA', 'BLOCAJE', 'FINAL+BLOCA', 'FINAL+DESP', 'FINAL+FUERA', 'DESPEJE DEFENSA', 'DESPEJE PORTERO', 'SAQUE DE ESQUINA', 'PENAL + GOL', 'PENAL + FUERA', 'PENAL + GOL RIVAL', 'GOL RIVAL', 'INFRACCION'];
                    const res = {};
                    const contar = (al) => {
                      const logArr = Array.isArray(al) ? al : (al ? Object.values(al) : []);
                      let ultimaAccion = '';
                      [...logArr].reverse().forEach(entry => {
                        if (!entry) return;
                        if (entry.type === 'accion' && !isPeriodMarker(entry.name)) ultimaAccion = entry.name;
                        else if (entry.type === 'finalizacion' && ultimaAccion === accionPorcentaje) res[entry.name] = (res[entry.name] || 0) + 1;
                      });
                    };
                    const esDelEquipo = (m) => true;
                    const pasaJornada = (m) => !partidoPorcentaje || m.id === partidoPorcentaje;
                    matchesDelEquipo('').forEach(m => {
                      if (!pasaJornada(m)) return;
                      if (currentMatch && m.id === currentMatch.id) return;
                      contar(m.actionLog);
                    });
                    if (currentMatch && pasaJornada(currentMatch)) contar(actionLog);
                    const data = finalsOrder.filter(f => f !== 'OCASION' && res[f] > 0).map(f => ({ name: f, v: res[f] }));
                    const total = data.reduce((s, d) => s + d.v, 0);
                    // Cada color con el siguiente en tono claro/oscuro alternado
                    const colores = data.map((d, idx) => {
                      const i = finalsOrder.indexOf(d.name);
                      const matiz = (i * 24) % 360;
                      const luz = idx % 2 === 0 ? 38 : 72;
                      return `hsl(${matiz}, 90%, ${luz}%)`;
                    });
                    if (!total) {
                      return (
                        <div style={{ textAlign: 'center', color: '#94a3b8', fontWeight: 700, fontSize: '0.95rem' }}>
                          Sin registros de {accionPorcentaje}.
                        </div>
                      );
                    }
                    const cx = 380, cy = 215, R = 145, rIn = 0;
                    const pt = (rad, a) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
                    let ang = -Math.PI / 2;
                    const arcs = data.map((d, i) => {
                      const frac = d.v / total;
                      const a0 = ang;
                      const a1 = ang + frac * 2 * Math.PI;
                      ang = a1;
                      const mid = (a0 + a1) / 2;
                      const large = frac > 0.5 ? 1 : 0;
                      let path, fillRule;
                      if (frac >= 0.999) {
                        path = `M ${cx - R} ${cy} A ${R} ${R} 0 1 1 ${cx + R} ${cy} A ${R} ${R} 0 1 1 ${cx - R} ${cy} Z`;
                        fillRule = 'nonzero';
                      } else {
                        const [ox0, oy0] = pt(R, a0);
                        const [ox1, oy1] = pt(R, a1);
                        const [ix1, iy1] = pt(rIn, a1);
                        const [ix0, iy0] = pt(rIn, a0);
                        path = `M ${ox0} ${oy0} A ${R} ${R} 0 ${large} 1 ${ox1} ${oy1} L ${ix1} ${iy1} A ${rIn} ${rIn} 0 ${large} 0 ${ix0} ${iy0} Z`;
                      }
                      const [px, py] = pt(R + 8, mid);
                      const [qx, qy] = pt(R + 42, mid);
                      const der = Math.cos(mid) >= 0 ? 1 : -1;
                      const labelX = Math.max(90, Math.min(670, cx + der * 215));
                      const [mx, my] = pt((R + rIn) / 2, mid);
                      return { ...d, color: colores[i], path, fillRule, pct: (frac * 100).toFixed(1), frac, px, py, qx, qy, der, labelX, mx, my };
                    });
                    return (
                      <div style={{ display: 'flex', justifyContent: 'center' }}>
                        <svg viewBox="0 0 760 430" style={{ width: '100%', maxWidth: '760px', height: 'auto', overflow: 'visible' }}>
                          {arcs.map(a => <path key={a.name} d={a.path} fill={a.color} fillRule={a.fillRule} stroke="#0f172a" strokeWidth="2" />)}
                          {arcs.map(a => (
                            <text key={`p-${a.name}`} x={a.mx} y={a.my} textAnchor="middle" dominantBaseline="middle" style={{ fill: '#ffffff', fontWeight: 800, fontSize: '13px', paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 3 }}>{a.pct}%</text>
                          ))}
                          {arcs.map(a => (
                            <g key={`l-${a.name}`} style={{ stroke: a.color, strokeWidth: 1.5, strokeDasharray: '4 4', fill: 'none' }}>
                              <line x1={a.px} y1={a.py} x2={a.qx} y2={a.qy} />
                              <line x1={a.qx} y1={a.qy} x2={a.labelX} y2={a.qy} />
                              <circle cx={a.labelX} cy={a.qy} r="4.5" fill={a.color} stroke="none" />
                            </g>
                          ))}
                          {arcs.map(a => (
                            <g key={`t-${a.name}`}>
                              <text x={a.labelX + a.der * 12} y={a.qy - 11} textAnchor={a.der > 0 ? 'start' : 'end'} style={{ fill: a.color, fontWeight: 800, fontSize: '15px' }}>{a.name}</text>
                              <text x={a.labelX + a.der * 12} y={a.qy + 6} textAnchor="middle" style={{ fill: a.color, fontWeight: 800, fontSize: '15px' }}>{a.v}</text>
                              <text x={a.labelX + a.der * 12} y={a.qy + 22} textAnchor="middle" style={{ fill: a.color, fontWeight: 800, fontSize: '14px' }}>({a.pct}%)</text>
                            </g>
                          ))}
                        </svg>
                        <div style={{ textAlign: 'center', marginTop: '2.5rem', fontWeight: 800, fontSize: '1.2rem', color: '#ffffff', textDecoration: 'underline' }}>
                          TOTAL: {total}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'jugadores' && (
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  {(() => {
                    const nombres = new Set(Object.keys(jugadoresData));
                    const names = [...nombres];
                    const calcMatchMinutes = (pl, subs, durationSec) => {
                      const minutos = {};
                      const titular = {};
                      const suplente = {};
                      names.forEach(n => { minutos[n] = 0; titular[n] = 0; suplente[n] = 0; });
                      const subsSorted = (Array.isArray(subs) ? subs : (subs ? Object.values(subs) : [])).filter(s => s && s.sale && s.entra).sort((a, b) => (a.minuto || 0) - (b.minuto || 0));
                      names.forEach(n => {
                        const empiezaTitular = (Array.isArray(pl) ? pl : []).some(p => p && p.name === n && p.status === 'titular');
                        let entrySec = empiezaTitular ? 0 : null;
                        subsSorted.forEach(s => {
                          const subSec = (s.minuto || 0) * 60;
                          if (s.sale === n && entrySec !== null) {
                            const added = Math.max(0, subSec - entrySec);
                            minutos[n] += added;
                            if (empiezaTitular) titular[n] += added; else suplente[n] += added;
                            entrySec = null;
                          } else if (s.entra === n) {
                            if (entrySec !== null) {
                              const added = Math.max(0, subSec - entrySec);
                              minutos[n] += added;
                              if (empiezaTitular) titular[n] += added; else suplente[n] += added;
                            }
                            entrySec = subSec;
                          }
                        });
                        if (entrySec !== null) {
                          const added = Math.max(0, (durationSec || 0) - entrySec);
                          minutos[n] += added;
                          if (empiezaTitular) titular[n] += added; else suplente[n] += added;
                        }
                      });
                      return { minutos, titular, suplente };
                    };
                    const totalMinutos = {};
                    const totalTitular = {};
                    const totalSuplente = {};
                    names.forEach(n => { totalMinutos[n] = 0; totalTitular[n] = 0; totalSuplente[n] = 0; });
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                      const mMin = calcMatchMinutes(pl, m.sustituciones, m.timerSeconds || 0);
                      names.forEach(n => { totalMinutos[n] += mMin.minutos[n]; totalTitular[n] += mMin.titular[n]; totalSuplente[n] += mMin.suplente[n]; });
                    });
                    const liveMin = calcMatchMinutes(players, sustituciones, timerSeconds);
                    names.forEach(n => { totalMinutos[n] += liveMin.minutos[n]; totalTitular[n] += liveMin.titular[n]; totalSuplente[n] += liveMin.suplente[n]; });
                    let totalPartidosDuracion = 0;
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      totalPartidosDuracion += m.timerSeconds || 0;
                    });
                    totalPartidosDuracion += timerSeconds;
                    const titularCount = {};
                    const suplenteCount = {};
                    const noConvocadoCount = {};
                    const lesionadoCount = {};
                    const divHonorCount = {};
                    const tenerifeCCount = {};
                    names.forEach(n => { titularCount[n] = 0; suplenteCount[n] = 0; noConvocadoCount[n] = 0; lesionadoCount[n] = 0; divHonorCount[n] = 0; tenerifeCCount[n] = 0; });
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                      pl.forEach(p => {
                        if (p && p.name && p.status === 'titular') titularCount[p.name] += 1;
                        if (p && p.name && p.status === 'suplente') suplenteCount[p.name] += 1;
                        if (p && p.name && p.status === 'no convocado') noConvocadoCount[p.name] += 1;
                        if (p && p.name && p.status === 'lesion') lesionadoCount[p.name] += 1;
                        if (p && p.name && p.status === 'division honor') divHonorCount[p.name] += 1;
                        if (p && p.name && p.status === 'tenerife c') tenerifeCCount[p.name] += 1;
                      });
                    });
                    (Array.isArray(players) ? players : []).forEach(p => {
                      if (p && p.name && p.status === 'titular') titularCount[p.name] += 1;
                      if (p && p.name && p.status === 'suplente') suplenteCount[p.name] += 1;
                      if (p && p.name && p.status === 'no convocado') noConvocadoCount[p.name] += 1;
                      if (p && p.name && p.status === 'lesion') lesionadoCount[p.name] += 1;
                      if (p && p.name && p.status === 'division honor') divHonorCount[p.name] += 1;
                      if (p && p.name && p.status === 'tenerife c') tenerifeCCount[p.name] += 1;
                    });
                    const golCountPerPlayer = {};
                    const golPiePerPlayer = {};
                    const golCabezaPerPlayer = {};
                    const golPenalPerPlayer = {};
                    const asistPerPlayer = {};
                    names.forEach(n => { golCountPerPlayer[n] = 0; golPiePerPlayer[n] = 0; golCabezaPerPlayer[n] = 0; golPenalPerPlayer[n] = 0; asistPerPlayer[n] = 0; });
                    const contarGoles = (gl) => {
                      const arr = Array.isArray(gl) ? gl : (gl ? Object.values(gl) : []);
                      arr.forEach(g => {
                        if (g && g.name) {
                          golCountPerPlayer[g.name] += 1;
                          if ((g.tipo || '').toUpperCase() === 'PIE') golPiePerPlayer[g.name] += 1;
                          if ((g.tipo || '').toUpperCase() === 'CABEZA') golCabezaPerPlayer[g.name] += 1;
                          if ((g.tipo || '').toUpperCase() === 'PENAL') golPenalPerPlayer[g.name] += 1;
                        }
                        if (g && g.name2 && g.name2.toUpperCase() !== 'SIN ASISTENCIA') asistPerPlayer[g.name2] += 1;
                      });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      contarGoles(m.golesList);
                    });
                    contarGoles(golesList);
                    const golesAccion = {};
                    const derivarAcciones = (al) => {
                      const logArr = Array.isArray(al) ? al : (al ? Object.values(al) : []);
                      const crono = [...logArr].reverse();
                      const res = [];
                      let ultimaAccion = '';
                      crono.forEach(entry => {
                        if (entry && entry.type === 'accion' && !isPeriodMarker(entry.name)) {
                          ultimaAccion = entry.name;
                        } else if (entry && entry.name === 'GOL') {
                          res.push(ultimaAccion || 'GOL');
                        } else if (entry && entry.name === 'PENAL + GOL') {
                          res.push('PENAL');
                        }
                      });
                      return res;
                    };
                    const contarAccionGoles = (gl, al) => {
                      const arr = Array.isArray(gl) ? gl : (gl ? Object.values(gl) : []);
                      const acciones = derivarAcciones(al);
                      arr.forEach((g, idx) => {
                        if (g && g.name && g.name === jugadorSeleccionado) {
                          const accion = g.accion || acciones[idx] || '';
                          golesAccion[accion] = (golesAccion[accion] || 0) + 1;
                        }
                      });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      contarAccionGoles(m.golesList, m.actionLog);
                    });
                    contarAccionGoles(golesList, actionLog);
                    const rivalGoalsWhilePlaying = {};
                    const porteriasACero = {};
                    names.forEach(n => { rivalGoalsWhilePlaying[n] = 0; porteriasACero[n] = 0; });
                    const contarRivalGoals = (m, subs) => {
                      if (!m) return;
                      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                      const rgl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                      const subsArr = (Array.isArray(subs) ? subs : (subs ? Object.values(subs) : [])).filter(s => s && (s.sale || s.entra));
                      const matchEnd = Math.max(Math.floor((m.timerSeconds || 0) / 60), ...rgl.map(g => (g && g.minuto) || 0));
                      names.forEach(n => {
                        const p = pl.find(x => x && x.name === n);
                        if (!p) return;
                        let entry = null;
                        let exit = null;
                        if (p.status === 'titular') {
                          entry = 0;
                          const sale = subsArr.find(s => s.sale === n);
                          if (sale) exit = sale.minuto || 0;
                        } else if (p.status === 'suplente') {
                          const entra = subsArr.find(s => s.entra === n);
                          if (entra) {
                            entry = entra.minuto || 0;
                            const sale = subsArr.find(s => s.sale === n);
                            if (sale) exit = sale.minuto || 0;
                          }
                        }
                        if (entry === null) return;
                        const fin = exit === null ? matchEnd : exit;
                        let encajadosEnPartido = 0;
                        rgl.forEach(g => {
                          if (g && g.minuto >= entry && g.minuto <= fin) encajadosEnPartido += 1;
                        });
                        rivalGoalsWhilePlaying[n] += encajadosEnPartido;
                        if (encajadosEnPartido === 0) porteriasACero[n] += 1;
                      });
                    };
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      contarRivalGoals(m, m.sustituciones);
                    });
                    contarRivalGoals({ players, golesRivalList, timerSeconds }, sustituciones);
const minutosPorJornada = [];
  matches.forEach(m => {
    const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
    const mMin = calcMatchMinutes(pl, m.sustituciones, m.timerSeconds || 0);
    if (mMin.titular[jugadorSeleccionado] > 0 || mMin.suplente[jugadorSeleccionado] > 0) {
      minutosPorJornada.push({ name: `J${m.matchday || '?'} — ${m.homeTeam || '?'} vs ${m.awayTeam || '?'}`, minutos: mMin.minutos[jugadorSeleccionado] || 0, titular: mMin.titular[jugadorSeleccionado], suplente: mMin.suplente[jugadorSeleccionado] });
    }
  });
                    const posicionEfectiva = (posicionJugador[jugadorSeleccionado] ?? jugadoresData[jugadorSeleccionado]?.pos1 ?? '').toUpperCase();
                    const esPortero = posicionEfectiva.includes('PORTERO');
                    return (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', marginBottom: '0.5rem' }}>
                    {jugadorSeleccionado && (
                      <button
                        onClick={async () => {
                          if (!fichaJugadorRef.current) return;
                          try {
                            const canvas = await html2canvas(fichaJugadorRef.current, { backgroundColor: '#0b0f19', scale: 2 });
                            const link = document.createElement('a');
                            link.download = `${jugadorSeleccionado}_ficha.jpg`;
                            link.href = canvas.toDataURL('image/jpeg', 0.95);
                            link.click();
                          } catch (err) {
                            console.error('Error exportando imagen:', err);
                          }
                        }}
                        style={{
                          background: '#22c55e',
                          color: '#000',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0.3rem 0.6rem',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: '1.1rem',
                          textTransform: 'uppercase'
                        }}
                      >
                        ↓
                      </button>
                    )}
                    </div>
                  <div ref={fichaJugadorRef} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', gap: '1rem', alignItems: 'flex-start', overflow: 'visible', position: 'relative' }}>
                      {jugadorSeleccionado && minutosPorJornada.length > 0 && (
                      <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 5, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '0.7rem' }}>
                          <span style={{ color: '#a78bfa', fontWeight: 800, fontSize: '0.85rem', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem', display: 'block', textAlign: 'center', width: '100%' }}>
                            MINUTOS POR JORNADA
                          </span>
                          <table style={{ borderCollapse: 'collapse', fontFamily: 'var(--font-mono, monospace)', fontSize: '0.85rem' }}>
                            <thead>
                              <tr>
                                <th style={{ padding: '0.3rem 0.6rem', color: '#ffffff', fontWeight: 800, textAlign: 'left', borderBottom: '1px solid #334155', fontSize: '0.9rem' }}>JORNADA</th>
                                <th style={{ padding: '0.3rem 0.6rem', color: '#39ff14', fontWeight: 800, textAlign: 'center', borderBottom: '1px solid #334155', fontSize: '0.9rem' }}>TITULAR</th>
                                <th style={{ padding: '0.3rem 0.6rem', color: '#eab308', fontWeight: 800, textAlign: 'center', borderBottom: '1px solid #334155', fontSize: '0.9rem' }}>SUPLENTE</th>
                              </tr>
                            </thead>
<tbody>
      {minutosPorJornada.map((j, i) => (
        <tr key={i}>
        <td style={{ padding: '0.3rem 0.6rem', color: '#ffffff', fontWeight: 700, borderBottom: '1px solid #1e293b' }}>
          {(() => {
            const parts = j.name.split(/(J\d+)/);
            return parts.map((part, idx) =>
              /^J\d+$/.test(part)
                ? <span key={idx} style={{ color: '#f472b6' }}>{part}</span>
                : <React.Fragment key={idx}>{part}</React.Fragment>
            );
          })()}
        </td>
                                  <td style={{ padding: '0.3rem 0.6rem', color: j.titular > 0 ? '#39ff14' : '#475569', fontWeight: j.titular > 0 ? 700 : 400, textAlign: 'center', borderBottom: '1px solid #1e293b' }}>
                                    {j.titular > 0 ? formatTime(j.titular) : '-'}
                                  </td>
                                  <td style={{ padding: '0.3rem 0.6rem', color: j.suplente > 0 ? '#eab308' : '#475569', fontWeight: j.suplente > 0 ? 700 : 400, textAlign: 'center', borderBottom: '1px solid #1e293b' }}>
                                    {j.suplente > 0 ? formatTime(j.suplente) : '-'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-start' }}>
                    <select
                      value={jugadorSeleccionado}
                      onChange={(e) => setJugadorSeleccionado(e.target.value)}
                      style={{
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '1.3rem',
                        padding: '0.2rem 0.4rem',
                        textTransform: 'uppercase',
                        cursor: 'pointer',
                        width: '150px',
                        marginTop: '0.5rem'
                      }}
                    >
                      <option value="">-</option>
                      {names.sort().map((n) => (
                        <option key={n} value={n}>
                          {jugadoresData[n] && jugadoresData[n].foto && (
                            <img src={jugadoresData[n].foto} alt="" style={{ width: '20px', height: '26px', objectFit: 'cover', verticalAlign: 'middle', marginRight: '6px', borderRadius: '3px' }} />
                          )}
                          {n}
                        </option>
                      ))}
                    </select>

                    {jugadoresData[jugadorSeleccionado] && jugadoresData[jugadorSeleccionado].foto && (
                      <img
                        src={jugadoresData[jugadorSeleccionado].foto}
                        alt={jugadorSeleccionado}
                        style={{
                          width: '150px',
                          height: '200px',
                          objectFit: 'cover',
                          borderRadius: '12px',
                          border: '2px solid var(--border-subtle)',
                          marginTop: '0.5rem'
                        }}
                      />
                    )}
                    {jugadorSeleccionado && (
                      <select
                        value={posicionJugador[jugadorSeleccionado] ?? jugadoresData[jugadorSeleccionado]?.pos1 ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPosicionJugador(prev => {
                            const next = { ...prev, [jugadorSeleccionado]: val };
                            try { localStorage.setItem('posicionJugador', JSON.stringify(next)); } catch {}
                            return next;
                          });
                        }}
                        style={{
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          padding: '0.3rem 0.5rem',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          fontFamily: 'inherit',
                          cursor: 'pointer',
                          width: '165px',
                          textAlign: 'center'
                        }}
                      >
                        <option value="">-</option>
                        {['PORTERO','LATERAL DERECHO','LATERAL IZQUIERDO','CENTRAL','CENTRAL DERECHO','CENTRAL IZQUIERDO','INTERIOR DERECHO','INTERIOR IZQUIERDO','MEDIO CENTRO','DELANTERO','EXTREMO DERECHO','EXTREMO IZQUIERDO'].map(p => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    )}
                    {jugadoresData[jugadorSeleccionado] && jugadoresData[jugadorSeleccionado].pos2 && (
                      <span style={{ color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', width: '150px', textAlign: 'center' }}>
                        {jugadoresData[jugadorSeleccionado].pos2}
                      </span>
                    )}
                    </div>
                    <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', width: '100%' }}>
                    <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', marginTop: '1rem' }}>
                    {jugadorSeleccionado && (
                      <span style={{ fontWeight: 800, fontSize: '1.3rem', fontFamily: 'var(--font-mono)' }}>
                        <span style={{ color: '#ffffff' }}>DISPUTA {formatTime(totalMinutos[jugadorSeleccionado] || 0)} MIN.</span>
                        <span style={{ color: '#ffffff' }}> = </span>
                        <span style={{ color: '#39ff14' }}>Titular {formatTime(totalTitular[jugadorSeleccionado] || 0)}</span>
                        <span style={{ color: '#ffffff' }}> + </span>
                        <span style={{ color: '#eab308' }}>Suplente {formatTime(totalSuplente[jugadorSeleccionado] || 0)}</span>
                      </span>
                    )}
                    {jugadorSeleccionado && (
                      <span style={{ color: '#a78bfa', fontWeight: 800, fontSize: '1.3rem', fontFamily: 'var(--font-mono)' }}>
                        JUGADO: {totalPartidosDuracion > 0 ? Math.round(((totalMinutos[jugadorSeleccionado] || 0) / totalPartidosDuracion) * 100) : 0}%
                      </span>
                    )}
                    <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start', width: '100%' }}>
                    <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                    {jugadorSeleccionado && (
                      <span style={{ color: '#e044a7', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        {esPortero
                          ? `PORTERÍAS A CERO: ${porteriasACero[jugadorSeleccionado] || 0}`
                          : `ASISTENCIAS: ${asistPerPlayer[jugadorSeleccionado] || 0}`}
                      </span>
                    )}
                    {jugadorSeleccionado && jugadorSeleccionado !== 'EMILIANO' && jugadorSeleccionado !== 'HECTOR' && jugadorSeleccionado !== 'L. RAMIREZ' && (
                      <span style={{ color: '#00bfff', fontWeight: 800, fontSize: '1.5rem', fontFamily: 'var(--font-mono)', marginLeft: '10rem' }}>
                        TOTAL DE GOLES: {golCountPerPlayer[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    </div>
                    </div>
                    </div>
                    <div style={{ display: 'flex', gap: '1rem', marginLeft: '9rem' }}>
                    {jugadorSeleccionado && (
                      <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)', marginLeft: '-9rem' }}>
                        TITULAR: {titularCount[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && jugadorSeleccionado !== 'EMILIANO' && jugadorSeleccionado !== 'HECTOR' && jugadorSeleccionado !== 'L. RAMIREZ' && (
                      <span style={{ color: '#00bfff', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)', marginLeft: '12rem' }}>
                        PIE: {golPiePerPlayer[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && jugadorSeleccionado !== 'EMILIANO' && jugadorSeleccionado !== 'HECTOR' && jugadorSeleccionado !== 'L. RAMIREZ' && (
                      <span style={{ color: '#00bfff', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        CABEZA: {golCabezaPerPlayer[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && jugadorSeleccionado !== 'EMILIANO' && jugadorSeleccionado !== 'HECTOR' && jugadorSeleccionado !== 'L. RAMIREZ' && (
                      <span style={{ color: '#00bfff', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        PENAL: {golPenalPerPlayer[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    </div>
                    {jugadorSeleccionado && (
                      <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        SUPLENTE: {suplenteCount[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && (
                      <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        NO CONVOCADO: {noConvocadoCount[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && (
                      <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        LESIONADO: {lesionadoCount[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && (
                      <span style={{ color: '#facc15', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        DIV. HONOR: {divHonorCount[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado && (
                      <span style={{ color: '#eab308', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        TENERIFE C: {tenerifeCCount[jugadorSeleccionado] || 0}
                      </span>
                    )}
                    {jugadorSeleccionado === 'HECTOR' || jugadorSeleccionado === 'EMILIANO' || jugadorSeleccionado === 'L. RAMIREZ' ? (
                      <span style={{ color: '#ff4d4d', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}>
                        GOLES ENCAJADOS: {rivalGoalsWhilePlaying[jugadorSeleccionado] || 0}
                      </span>
                    ) : null}
                    {jugadorSeleccionado && jugadorSeleccionado !== 'HECTOR' && jugadorSeleccionado !== 'EMILIANO' && jugadorSeleccionado !== 'L. RAMIREZ' && (
                      <table style={{ borderCollapse: 'collapse', marginTop: '1rem', fontFamily: 'var(--font-mono)' }}>
                        <thead>
                          <tr>
                            <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', color: '#00ff87', fontSize: '0.9rem', textTransform: 'uppercase', textAlign: 'left' }}>ACCIÓN</th>
                            <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', color: '#00ff87', fontSize: '0.9rem', textTransform: 'uppercase', textAlign: 'center' }}>GOLES</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.keys(golesAccion).length === 0 ? (
                            <tr>
                              <td colSpan="2" style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', color: '#ffffff', fontSize: '0.9rem' }}>
                                -
                              </td>
                            </tr>
                          ) : (
                            Object.keys(golesAccion).sort().map(accion => (
                              <tr key={accion}>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', color: '#ffffff', fontSize: '0.9rem' }}>{accion}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', color: '#ffffff', fontSize: '0.9rem', textAlign: 'center' }}>{golesAccion[accion]}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    )}
                      {jugadorSeleccionado && minutosPorJornada.length > 0 && (
                        <div style={{ marginTop: '1.5rem', width: 'calc(100% + 4rem)', marginLeft: '-2rem' }}>
                          <span style={{ color: '#a78bfa', fontWeight: 800, fontSize: '1.1rem', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem', display: 'block', textAlign: 'center' }}>
                            EVOLUCIÓN MINUTOS
                          </span>
                          <ResponsiveContainer width="100%" height={250}>
                            <LineChart data={minutosPorJornada} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                              <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} interval={0} tickFormatter={(v) => v.split('—')[0].trim()} />
                              <YAxis stroke="#94a3b8" fontSize={10} tickFormatter={(v) => Math.round(v / 60)}>
                                <Label value="MINUTOS" angle={-90} position="insideLeft" offset={20} style={{ fill: '#94a3b8', fontSize: '0.8rem', fontFamily: 'var(--font-mono)', textAnchor: 'middle' }} />
                              </YAxis>
                              <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', color: '#ffffff' }} formatter={(value) => [`${Math.round(value / 60)} min`, 'Minutos']} />
                              <Line type="monotone" dataKey="minutos" stroke="#e2e8f0" strokeWidth={3} dot={{ fill: '#e2e8f0', r: 4 }} activeDot={{ r: 6 }} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                    </div>
                    </div>
                  </div>
                    </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'tiempojugado' && (
                <div style={{
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  {(() => {
                    const names = [...new Set([
                      ...players.map(p => p.name).filter(Boolean),
                      ...Object.keys(jugadoresData),
                      ...matches.flatMap(m => {
                        const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                        return pl.map(p => p && p.name).filter(Boolean);
                      })
                    ])];
                    const calcMatchMinutes = (pl, subs, durationSec) => {
                      const minutos = {};
                      const titular = {};
                      const suplente = {};
                      names.forEach(n => { minutos[n] = 0; titular[n] = 0; suplente[n] = 0; });
                      const subsSorted = (Array.isArray(subs) ? subs : (subs ? Object.values(subs) : [])).filter(s => s && s.sale && s.entra).sort((a, b) => (a.minuto || 0) - (b.minuto || 0));
                      names.forEach(n => {
                        const empiezaTitular = (Array.isArray(pl) ? pl : []).some(p => p && p.name === n && p.status === 'titular');
                        let entrySec = empiezaTitular ? 0 : null;
                        subsSorted.forEach(s => {
                          const subSec = (s.minuto || 0) * 60;
                          if (s.sale === n && entrySec !== null) {
                            const added = Math.max(0, subSec - entrySec);
                            minutos[n] += added;
                            if (empiezaTitular) titular[n] += added; else suplente[n] += added;
                            entrySec = null;
                          } else if (s.entra === n) {
                            if (entrySec !== null) {
                              const added = Math.max(0, subSec - entrySec);
                              minutos[n] += added;
                              if (empiezaTitular) titular[n] += added; else suplente[n] += added;
                            }
                            entrySec = subSec;
                          }
                        });
                        if (entrySec !== null) {
                          const added = Math.max(0, (durationSec || 0) - entrySec);
                          minutos[n] += added;
                          if (empiezaTitular) titular[n] += added; else suplente[n] += added;
                        }
                      });
                      return { minutos, titular, suplente };
                    };
                    const totalMinutos = {};
                    const totalTitular = {};
                    const totalSuplente = {};
                    names.forEach(n => { totalMinutos[n] = 0; totalTitular[n] = 0; totalSuplente[n] = 0; });
                    let totalPartidosDuracion = 0;
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                      const mDur = m.timerSeconds || 0;
                      totalPartidosDuracion += mDur;
                      const mMin = calcMatchMinutes(pl, m.sustituciones, mDur);
                      names.forEach(n => { totalMinutos[n] += mMin.minutos[n]; });
                      pl.forEach(p => {
                        if (p && p.status === 'titular') totalTitular[p.name] = (totalTitular[p.name] || 0) + 1;
                        else if (p && p.status === 'suplente') totalSuplente[p.name] = (totalSuplente[p.name] || 0) + 1;
                      });
                    });
                    totalPartidosDuracion += timerSeconds;
                    const liveMin = calcMatchMinutes(players, sustituciones, timerSeconds);
                    names.forEach(n => { totalMinutos[n] += liveMin.minutos[n]; });
                    players.forEach(p => {
                      if (p && p.status === 'titular') totalTitular[p.name] = (totalTitular[p.name] || 0) + 1;
                      else if (p && p.status === 'suplente') totalSuplente[p.name] = (totalSuplente[p.name] || 0) + 1;
                    });
                    const filas = Object.entries(totalMinutos).sort((a, b) => b[1] - a[1]);
                    const noConvocadoCount = {};
                    const lesionadoCount = {};
                    const divHonorCount = {};
                    const tenerifeCCount = {};
                    names.forEach(n => { noConvocadoCount[n] = 0; lesionadoCount[n] = 0; divHonorCount[n] = 0; tenerifeCCount[n] = 0; });
                    matches.forEach(m => {
                      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                      const noConvocados = new Set(pl.filter(p => p && p.status === 'no convocado').map(p => p.name).filter(Boolean));
                      const lesionados = new Set(pl.filter(p => p && p.status === 'lesion').map(p => p.name).filter(Boolean));
                      const divHonor = new Set(pl.filter(p => p && p.status === 'division honor').map(p => p.name).filter(Boolean));
                      const tenerifeC = new Set(pl.filter(p => p && p.status === 'tenerife c').map(p => p.name).filter(Boolean));
                      names.forEach(n => {
                        if (noConvocados.has(n)) noConvocadoCount[n] += 1;
                        if (lesionados.has(n)) lesionadoCount[n] += 1;
                        if (divHonor.has(n)) divHonorCount[n] += 1;
                        if (tenerifeC.has(n)) tenerifeCCount[n] += 1;
                      });
                    });
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            onClick={async () => {
                              if (!totalJugadoRef.current) return;
                              try {
                                const canvas = await html2canvas(totalJugadoRef.current, { backgroundColor: '#ffffff', scale: 2, useCORS: true });
                                const link = document.createElement('a');
                                link.download = `total_jugado_J${currentMatch?.matchday || '?'}_${currentMatch?.homeTeam || ''}_vs_${currentMatch?.awayTeam || ''}.jpg`;
                                link.href = canvas.toDataURL('image/jpeg', 0.95);
                                link.click();
                              } catch (err) {
                                console.error('Error exportando imagen total jugado:', err);
                              }
                            }}
                            title="Descargar tabla como imagen JPG"
                            style={{
                              background: '#22c55e',
                              color: '#000',
                              border: 'none',
                              borderRadius: '8px',
                              padding: '0.3rem 0.6rem',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: '1.1rem',
                              textTransform: 'uppercase'
                            }}
                          >
                            ↓
                          </button>
                        </div>
                        <div ref={totalJugadoRef} style={{ overflowX: 'auto' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                            <thead>
                              <tr>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'left', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>JUGADOR</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>MINUTOS</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>% JUGADO</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>TITULAR</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>SUPLENTE</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>LESIONADO</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>DIV. HONOR</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>TENERIFE C</th>
                                <th style={{ border: '1px solid var(--border-subtle)', padding: '0.25rem 0.35rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.1rem' }}>NO CONVOCADO</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filas.map(([n, m]) => (
                                <tr key={n}>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', color: esCadeteGlobal(n) ? '#ef4444' : '#000000', fontWeight: 700, fontSize: '0.95rem' }}>{n}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#000000', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{formatTime(m)}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#1e40af', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{totalPartidosDuracion > 0 ? Math.round((m / totalPartidosDuracion) * 100) : 0}%</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#39ff14', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{totalTitular[n] || 0}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#eab308', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{totalSuplente[n] || 0}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#38bdf8', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{lesionadoCount[n]}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#f472b6', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{divHonorCount[n]}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#a16207', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{tenerifeCCount[n]}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.3rem 0.4rem', textAlign: 'center', color: '#ef4444', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.95rem' }}>{noConvocadoCount[n]}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'minutosjugados' && (
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  {(() => {
                    const names = [...new Set([
                      ...players.map(p => p.name).filter(Boolean),
                      ...Object.keys(jugadoresData),
                      ...matches.flatMap(m => {
                        const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                        return pl.map(p => p && p.name).filter(Boolean);
                      })
                    ])];
                    const calcMatchMinutes = (pl, subs, durationSec) => {
                      const minutos = {};
                      names.forEach(n => { minutos[n] = 0; });
                      const subsSorted = (Array.isArray(subs) ? subs : (subs ? Object.values(subs) : [])).filter(s => s && s.sale && s.entra).sort((a, b) => (a.minuto || 0) - (b.minuto || 0));
                      names.forEach(n => {
                        let entrySec = (Array.isArray(pl) ? pl : []).some(p => p && p.name === n && p.status === 'titular') ? 0 : null;
                        subsSorted.forEach(s => {
                          const subSec = (s.minuto || 0) * 60;
                          if (s.sale === n && entrySec !== null) {
                            minutos[n] += Math.max(0, subSec - entrySec);
                            entrySec = null;
                          } else if (s.entra === n) {
                            entrySec = subSec;
                          }
                        });
                        if (entrySec !== null) {
                          minutos[n] += Math.max(0, (durationSec || 0) - entrySec);
                        }
                      });
                      return minutos;
                    };
                    const totalMinutos = {};
                    names.forEach(n => totalMinutos[n] = 0);
                    let totalPartidosDuracion = 0;
                    matches.forEach(m => {
                      if (currentMatch && m.id === currentMatch.id) return;
                      const pl = Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : []);
                      const mDur = m.timerSeconds || 0;
                      totalPartidosDuracion += mDur;
                      const mMin = calcMatchMinutes(pl, m.sustituciones, mDur);
                      names.forEach(n => totalMinutos[n] += mMin[n]);
                    });
                    totalPartidosDuracion += timerSeconds;
                    const liveMin = calcMatchMinutes(players, sustituciones, timerSeconds);
                    names.forEach(n => totalMinutos[n] += liveMin[n]);
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        <div>
                          <div style={{ marginBottom: '0.8rem' }}>
                            <label style={{ color: '#94a3b8', fontWeight: 800, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginRight: '0.5rem' }}>PARTIDO:</label>
                            <select
                              value={selectedJornadaTiempo}
                              onChange={e => setSelectedJornadaTiempo(e.target.value)}
                              style={{
                                background: 'var(--bg-secondary)',
                                color: '#ffffff',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: 'var(--radius-md)',
                                padding: '0.4rem 0.8rem',
                                fontWeight: 700,
                                fontSize: '0.8rem',
                                cursor: 'pointer'
                              }}
                            >
                              <option value="">Seleccionar jornada</option>
                              {matches.filter(m => m.matchday).sort((a, b) => b.matchday - a.matchday).map(m => (
                                <option key={m.id} value={m.id}>J{m.matchday} — {m.homeTeam} vs {m.awayTeam}</option>
                              ))}
                              {currentMatch && <option value={currentMatch.id}>J{currentMatch.matchday} — {currentMatch.homeTeam} vs {currentMatch.awayTeam} (ahora)</option>}
                            </select>
                          </div>
                          {selectedJornadaTiempo && (() => {
                            const selMatch = matches.find(m => m.id === selectedJornadaTiempo) || (currentMatch && currentMatch.id === selectedJornadaTiempo ? currentMatch : null);
                            if (!selMatch) return <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Partido no encontrado</span>;
                            const pl = Array.isArray(selMatch.players) ? selMatch.players : (selMatch.players ? Object.values(selMatch.players) : []);
                            const mDur = selMatch.timerSeconds || 0;
                            const mMin = calcMatchMinutes(pl, selMatch.sustituciones, mDur);
                            const rolOrder = { titular: 0, suplente: 1, lesion: 2, 'division honor': 3, 'tenerife c': 4, 'no convocado': 5 };
                            // Solo los convocados de ese partido: titulares y suplentes.
                            const convocadoDe = (n) => pl.find(p => p && normalizePlayerName(p.name) === normalizePlayerName(n));
                            const jornadaFilas = Object.entries(mMin)
                              .filter(([n]) => {
                                const e = convocadoDe(n);
                                return !!e && (e.status === 'titular' || e.status === 'suplente');
                              })
                              .sort((a, b) => {
                                const sa = convocadoDe(a[0]);
                                const sb = convocadoDe(b[0]);
                                const ra = rolOrder[sa ? sa.status : 'no convocado'] ?? 5;
                                const rb = rolOrder[sb ? sb.status : 'no convocado'] ?? 5;
                                return ra - rb || b[1] - a[1];
                              });
                            if (jornadaFilas.length === 0) return <span style={{ color: '#94a3b8', fontSize: '0.85rem', fontStyle: 'italic' }}>Sin convocatorias (titulares o suplentes) en este partido</span>;
                            return (
                            <table style={{ width: 'auto', margin: '0 auto', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                                <thead>
                                  <tr>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.6rem 0.7rem', width: '12rem', textAlign: 'left', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.25rem' }}>JUGADOR</th>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.6rem 0.7rem', width: '9rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.25rem' }}>ROL</th>
                                    <th style={{ border: '1px solid var(--border-subtle)', padding: '0.6rem 0.7rem', width: '7rem', textAlign: 'center', color: '#d97706', fontWeight: 800, textTransform: 'uppercase', fontSize: '1.25rem' }}>MINUTOS</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {jornadaFilas.map(([n, m]) => {
                                    const status = pl.find(p => p && p.name === n);
                                    const rol = status ? status.status : 'no convocado';
                                    const rolColor = rol === 'titular' ? '#39ff14' : rol === 'suplente' ? '#eab308' : rol === 'lesion' ? '#38bdf8' : rol === 'division honor' ? '#f472b6' : rol === 'tenerife c' ? '#06b6d4' : '#ef4444';
                                    return (
                                      <tr key={n}>
                                    <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.6rem', width: '12rem', color: esCadeteGlobal(n) ? '#ef4444' : '#ffffff', fontWeight: 700, fontSize: '0.9rem' }}>{n}</td>
                                        <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.6rem', width: '9rem', textAlign: 'center', color: rolColor, fontWeight: 800, textTransform: 'uppercase', fontSize: '0.85rem' }}>{rol}</td>
                                        <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.6rem', width: '7rem', textAlign: 'center', color: '#ffffff', fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '0.9rem' }}>{m > 0 ? formatTime(m) : '-'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            );
                          })()}
                          {!selectedJornadaTiempo && (
                            <span style={{ color: '#64748b', fontSize: '0.85rem', fontStyle: 'italic' }}>Selecciona una jornada para ver los minutos jugados</span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {totalesTab === 'posesion' && (() => {
                const parseTime = (str) => { const p = String(str).split(':').map(Number); return (p[0]||0)*60+(p[1]||0); };

                const matchOptions = matches
                  .filter(m => m.matchday)
                  .map(m => {
                    const homeGl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                    const awayGl = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                    const tfeGl = homeGl.filter(esGolPropio);
                    const isHomeTfe = (m.homeTeam || '').toUpperCase().includes('TENERIFE');
                    const score = isHomeTfe ? ` (${tfeGl.length}-${awayGl.length})` : ` (${awayGl.length}-${tfeGl.length})`;
                    return { id: m.id, matchday: m.matchday, label: 'J.' + m.matchday + ' — ' + (m.homeTeam || '') + ' vs ' + (m.awayTeam || '') + score };
                  })
                  .sort((a, b) => (a.matchday || 0) - (b.matchday || 0));

                const selectedIds = posesionMatchIds;

                const buildRowsForMatch = (m) => {
                  const log = normalizeArray(m.actionLog || []);
                  const pds = construirPeriodos(log);
                  const md = m.matchday || 0;
                  const teamInfo = (m.homeTeam || '') + ' vs ' + (m.awayTeam || '');
                  const homeGl2 = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                  const awayGl2 = Array.isArray(m.golesRivalList) ? m.golesRivalList : (m.golesRivalList ? Object.values(m.golesRivalList) : []);
                  const tfeGl2 = homeGl2.filter(esGolPropio);
                  const isHomeTfe2 = (m.homeTeam || '').toUpperCase().includes('TENERIFE');
                  const score = isHomeTfe2 ? ' (' + tfeGl2.length + '-' + awayGl2.length + ')' : ' (' + awayGl2.length + '-' + tfeGl2.length + ')';
                  const rws = pds.map(p => {
                    const startTime = parseTime(p.start.time);
                    const endTime = p.end ? parseTime(p.end.time) : (m.timerSeconds || 0);
                    const periodoTotal = Math.max(1, endTime - startTime);
                    const entries = log.filter(e => e && e.time && (e.name === 'ON PROPIO' || e.name === 'OFF PROPIO' || e.name === 'ON RIVAL' || e.name === 'OFF RIVAL')).map(e => ({ ...e, secs: parseTime(e.time) })).filter(e => e.secs >= startTime && e.secs <= endTime).sort((a,b) => a.secs - b.secs);
                    let ownSecs = 0, rivalSecs = 0, onPropioStart = null, onRivalStart = null;
                    entries.forEach(e => {
                      if (e.name === 'ON PROPIO') { onPropioStart = e.secs; }
                      else if (e.name === 'OFF PROPIO' && onPropioStart !== null) { ownSecs += e.secs - onPropioStart; onPropioStart = null; }
                      else if (e.name === 'ON RIVAL') { onRivalStart = e.secs; }
                      else if (e.name === 'OFF RIVAL' && onRivalStart !== null) { rivalSecs += e.secs - onRivalStart; onRivalStart = null; }
                    });
                    if (onPropioStart !== null) ownSecs += endTime - onPropioStart;
                    if (onRivalStart !== null) rivalSecs += endTime - onRivalStart;
                    const ownPct = Math.round((ownSecs / periodoTotal) * 100);
                    const ownEfec = (ownSecs + rivalSecs) > 0 ? Math.round((ownSecs / (ownSecs + rivalSecs)) * 100) : 0;
                    const rivalEfec = (ownSecs + rivalSecs) > 0 ? Math.round((rivalSecs / (ownSecs + rivalSecs)) * 100) : 0;
                    const rivalPct = Math.round((rivalSecs / periodoTotal) * 100);
                    const neutroPct = Math.round(Math.max(0, periodoTotal - ownSecs - rivalSecs) / periodoTotal * 100);
                    return { label: 'J.' + md + ' — ' + p.start.name + ' — ' + teamInfo + score, ownPct: String(ownPct), ownEfec: String(ownEfec), rivalEfec: String(rivalEfec), rivalPct: String(rivalPct), neutroPct: String(neutroPct), ownSecs, rivalSecs, periodoTotal };
                  });
                  let tOwn = 0, tRiv = 0, tDur = 0;
                  rws.forEach(r => { tOwn += r.ownSecs; tRiv += r.rivalSecs; tDur += r.periodoTotal; });
                  const subtotal = { label: 'J.' + md + ' — TOTAL — ' + teamInfo + score, ownPct: String(tDur > 0 ? Math.round((tOwn / tDur) * 100) : 0), ownEfec: String((tOwn + tRiv) > 0 ? Math.round((tOwn / (tOwn + tRiv)) * 100) : 0), rivalEfec: String((tOwn + tRiv) > 0 ? Math.round((tRiv / (tOwn + tRiv)) * 100) : 0), rivalPct: String(tDur > 0 ? Math.round((tRiv / tDur) * 100) : 0), neutroPct: String(tDur > 0 ? Math.round(Math.max(0, tDur - tOwn - tRiv) / tDur * 100) : 0), ownSecs: tOwn, rivalSecs: tRiv, periodoTotal: tDur };
                  return { rows: rws, subtotal, matchday: md };
                };
                const allMatchData = selectedIds.map(id => { const m = matches.find(x => x.id === id); return m ? buildRowsForMatch(m) : null; }).filter(Boolean);
                let grandOwn = 0, grandRiv = 0, grandDur = 0;
                allMatchData.forEach(d => { grandOwn += d.subtotal.ownSecs; grandRiv += d.subtotal.rivalSecs; grandDur += d.subtotal.periodoTotal; });
                const grandTotal = { label: 'TOTAL GENERAL', ownPct: String(grandDur > 0 ? Math.round((grandOwn / grandDur) * 100) : 0), ownEfec: String((grandOwn + grandRiv) > 0 ? Math.round((grandOwn / (grandOwn + grandRiv)) * 100) : 0), rivalEfec: String((grandOwn + grandRiv) > 0 ? Math.round((grandRiv / (grandOwn + grandRiv)) * 100) : 0), rivalPct: String(grandDur > 0 ? Math.round((grandRiv / grandDur) * 100) : 0), neutroPct: String(grandDur > 0 ? Math.round(Math.max(0, grandDur - grandOwn - grandRiv) / grandDur * 100) : 0) };
                const toggleMatch = (id) => { setPosesionMatchIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]); };
                const toggleAll = () => { if (posesionMatchIds.length === matchOptions.length) { setPosesionMatchIds([]); } else { setPosesionMatchIds(matchOptions.map(o => o.id)); } };
                const dropdownLabel = selectedIds.length === 0 ? 'Seleccionar jornada' : selectedIds.length === matchOptions.length ? 'Todas' : selectedIds.length === 1 ? 'jornada' : selectedIds.length + ' jornadas';
                return (
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)', padding: '2rem', minHeight: '400px', display: 'flex', flexDirection: 'column', gap: '1.5rem', alignItems: 'center' }}>
                  <div style={{ width: '100%', maxWidth: '700px', overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'rgba(56,189,248,0.1)' }}>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'left', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', position: 'relative', minWidth: '24rem' }}>
                            {matchOptions.length > 0 ? (
                              <div style={{ position: 'relative' }}>
                                <div
                                  onClick={() => setPosesionDropdownOpen(!posesionDropdownOpen)}
                                  style={{ background: 'transparent', color: '#ffffff', padding: '0.25rem 0.4rem', fontWeight: 700, fontSize: '1rem', cursor: 'pointer', borderRadius: 'var(--radius-sm)', userSelect: 'none' }}
                                >
                                  {dropdownLabel} ▾
                                </div>
                                {posesionDropdownOpen && (
                                  <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 100, minWidth: '320px', background: '#2dd4bf', borderRadius: 'var(--radius-sm)', boxShadow: '0 4px 12px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
                                    <div
                                      onClick={(e) => { e.stopPropagation(); toggleAll(); }}
                                      style={{ padding: '0.4rem 0.6rem', cursor: 'pointer', color: '#000000', fontWeight: 800, fontSize: '0.85rem', background: 'rgba(0,0,0,0.1)', borderBottom: '1px solid rgba(0,0,0,0.15)' }}
                                    >
                                      {posesionMatchIds.length === matchOptions.length ? 'Todas' : 'Seleccionar todas'}
                                    </div>
                                    {matchOptions.map(o => {
                                      const checked = selectedIds.includes(o.id);
                                      return (
                                      <div
                                        key={o.id}
                                        onClick={(e) => { e.stopPropagation(); toggleMatch(o.id); }}
                                        style={{ padding: '0.4rem 0.6rem', cursor: 'pointer', color: checked ? '#ffffff' : '#000000', fontWeight: checked ? 800 : 600, fontSize: '0.85rem', background: checked ? 'rgba(255,255,255,0.2)' : 'transparent' }}
                                        onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; }}
                                        onMouseLeave={(e) => { e.currentTarget.style.background = checked ? 'rgba(255,255,255,0.2)' : 'transparent'; }}
                                      >
                                        {checked ? '\u2611' : '\u2610'} {o.label}
                                      </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : 'Período'}
                          </th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '1rem', textTransform: 'uppercase', color: '#38bdf8' }}>Posesion propia</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '1rem', textTransform: 'uppercase', color: '#ef4444' }}>Posesion rival</th>
                          <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#38bdf8' }}>Ver <button onClick={() => setHiddenPoseRows(new Set())} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#ffffff', fontSize: '1rem', marginLeft: '0.3rem', verticalAlign: 'middle' }} title="Mostrar todas">&#8634;</button></th>
                        </tr>
                      </thead>
                      <tbody>
                        {allMatchData.flatMap((d, mi) => [
                          ...d.rows.filter(r => !hiddenPoseRows.has(r.label)).map((r, ri) => (
                            <tr key={mi + '-' + ri} style={{ background: ri % 2 === 0 ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)' }}>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'left', color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', whiteSpace: 'nowrap' }}>{r.label}</td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center', color: '#38bdf8', fontWeight: 700, fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>{r.ownEfec}%</td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center', color: '#ef4444', fontWeight: 700, fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>{r.rivalEfec}%</td>
                              <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center' }}>
                                <button onClick={() => setHiddenPoseRows(prev => { const s = new Set(prev); s.has(r.label) ? s.delete(r.label) : s.add(r.label); return s; })} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#ffffff', fontSize: '1.1rem' }} title="Ocultar/Mostrar">&#128065;</button>
                              </td>
                            </tr>
                          )), ...(!hiddenPoseRows.has(d.subtotal.label) ? [
                          <tr key={'sub-' + mi} style={{ background: 'rgba(56,189,248,0.12)' }}>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'left', color: '#ffffff', fontWeight: 700, fontSize: '0.9rem' }}>{d.subtotal.label}</td>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center', color: '#38bdf8', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)' }}>{d.subtotal.ownEfec}%</td>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center', color: '#ef4444', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)' }}>{d.subtotal.rivalEfec}%</td>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center' }}>
                              <button onClick={() => setHiddenPoseRows(prev => { const s = new Set(prev); s.has(d.subtotal.label) ? s.delete(d.subtotal.label) : s.add(d.subtotal.label); return s; })} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#ffffff', fontSize: '1.1rem' }} title="Ocultar/Mostrar">&#128065;</button>
                            </td>
                          </tr>
                          ] : [])
                        ])}
                        {allMatchData.length > 0 && !hiddenPoseRows.has(grandTotal.label) && (
                          <tr style={{ background: 'rgba(251,191,36,0.15)' }}>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'left', color: '#fbbf24', fontWeight: 900, fontSize: '1rem' }}>{grandTotal.label}</td>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', color: '#38bdf8', fontWeight: 900, fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>{grandTotal.ownEfec}%</td>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', color: '#ef4444', fontWeight: 900, fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>{grandTotal.rivalEfec}%</td>
                            <td style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center' }}></td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    // Tabla de posesión propia por bloques de 15 minutos.
                    const labels = ['0-15', '16-30', '31-45', '46-60', '61-75', '76-90'];
                    const datosMap = {};
                    labels.forEach(l => { datosMap[l] = { label: l, ownSecs: 0, rivalSecs: 0 }; });
                    selectedIds.forEach(id => {
                      const m = matches.find(x => x.id === id);
                      if (!m) return;
                      const log = normalizeArray(m.actionLog || []);
                      const eventos = log.filter(e => e && e.time && (e.name === 'ON PROPIO' || e.name === 'OFF PROPIO' || e.name === 'ON RIVAL' || e.name === 'OFF RIVAL')).map(e => ({ ...e, secs: parseTime(e.time) })).sort((a, b) => a.secs - b.secs);
                      let ownStart = null, rivStart = null;
                      const ownInt = [], rivInt = [];
                      eventos.forEach(e => {
                        if (e.name === 'ON PROPIO') ownStart = e.secs;
                        else if (e.name === 'OFF PROPIO' && ownStart !== null) { ownInt.push([ownStart, e.secs]); ownStart = null; }
                        else if (e.name === 'ON RIVAL') rivStart = e.secs;
                        else if (e.name === 'OFF RIVAL' && rivStart !== null) { rivInt.push([rivStart, e.secs]); rivStart = null; }
                      });
                      const finMatch = m.timerSeconds || 5400;
                      if (ownStart !== null) ownInt.push([ownStart, finMatch]);
                      if (rivStart !== null) rivInt.push([rivStart, finMatch]);
                      const solape = (intervals, bIni, bFin) => { let s = 0; intervals.forEach(([a, b]) => { s += Math.max(0, Math.min(b, bFin) - Math.max(a, bIni)); }); return s; };
                      const pds = construirPeriodos(log);
                      const finPrimera = pds.length > 0 && pds[0].end ? parseTime(pds[0].end.time) : finMatch;
                      const inicioSegunda = pds.length > 1 ? parseTime(pds[1].start.time) : finPrimera;
                      const finSegunda = pds.length > 1 && pds[1].end ? parseTime(pds[1].end.time) : finMatch;
                      const bloquesMatch = [
                        { label: '0-15', ini: 0, fin: 900 },
                        { label: '16-30', ini: 900, fin: 1800 },
                        { label: '31-45', ini: 1800, fin: finPrimera },
                        { label: '46-60', ini: inicioSegunda, fin: 3600 },
                        { label: '61-75', ini: 3600, fin: 4500 },
                        { label: '76-90', ini: 4500, fin: finSegunda },
                      ];
                      bloquesMatch.forEach(b => {
                        if (b.fin <= b.ini) return;
                        datosMap[b.label].ownSecs += solape(ownInt, b.ini, b.fin);
                        datosMap[b.label].rivalSecs += solape(rivInt, b.ini, b.fin);
                      });
                    });
                    const datos = labels.map(l => ({ ...datosMap[l], ini: 0, fin: 0 }));
                    if (selectedIds.length === 0) return null;
                    return (
                      <div style={{ width: '100%', maxWidth: '700px', overflowX: 'auto', marginTop: '1rem' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'rgba(56,189,248,0.1)' }}>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'left', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase' }}>Periodo</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '1rem', textTransform: 'uppercase', color: '#38bdf8' }}>Posesión propia</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '1rem', textTransform: 'uppercase', color: '#ef4444' }}>Posesión rival</th>
                            </tr>
                          </thead>
                          <tbody>
                            {datos.map((b, i) => {
                              const efec = (b.ownSecs + b.rivalSecs) > 0 ? Math.round((b.ownSecs / (b.ownSecs + b.rivalSecs)) * 100) : 0;
                              const efecR = 100 - efec;
                              return (
                                <tr key={b.label} style={{ background: i % 2 === 0 ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)' }}>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'left', color: '#ffffff', fontWeight: 700, fontSize: '0.9rem' }}>{b.label}</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center', color: '#38bdf8', fontWeight: 700, fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>{efec}%</td>
                                  <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.8rem', textAlign: 'center', color: '#ef4444', fontWeight: 700, fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>{efecR}%</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                  {(() => {
                    const chartData = matches
                      .filter(m => m.matchday)
                      .map(m => {
                        const d = buildRowsForMatch(m);
                        return d.rows.length > 0 ? (() => { const ef = d.subtotal.ownSecs + d.subtotal.rivalSecs; const pct = (s) => ef > 0 ? Math.round((s / ef) * 100) : 0; return { createdAt: m.createdAt || 0, matchday: m.matchday || 0, name: 'J ' + m.matchday, 'Posesion propia': pct(d.subtotal.ownSecs), 'Posesion rival': pct(d.subtotal.rivalSecs) }; })() : null;
                      })
                      .filter(Boolean)
                      // Eje X por fecha de creacion del partido, no por numero de jornada:
                      // la jornada no tiene por que ir correlativa si se crearon partidos fuera de orden.
                      .sort((a, b) => ((a.createdAt || 0) - (b.createdAt || 0)) || ((a.matchday || 0) - (b.matchday || 0)));
                    return chartData.length > 0 ? (
                    <div style={{ width: '100%', maxWidth: '700px', height: 300, marginTop: selectedIds.length === 0 ? '4rem' : '2rem' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                          <XAxis dataKey="name" tick={{ fill: '#ffffff', fontSize: 12 }} />
                          <YAxis tick={{ fill: '#ffffff', fontSize: 12 }} unit="%" domain={[0, 80]} />
                          <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: '#ffffff' }} formatter={(value) => value + '%'} />
                          <Legend wrapperStyle={{ color: '#ffffff', cursor: 'pointer' }} onClick={(e) => { setHiddenLines(prev => ({ ...prev, [e.dataKey]: !prev[e.dataKey] })); }} />
                          <Line type="monotone" dataKey="Posesion propia" stroke="#38bdf8" strokeWidth={2} dot={{ r: 4 }} hide={hiddenLines['Posesion propia']} onClick={() => setHiddenLines(prev => ({ ...prev, ['Posesion propia']: !prev['Posesion propia'] }))} style={{ cursor: 'pointer' }} />
                          <Line type="monotone" dataKey="Posesion rival" stroke="#ef4444" strokeWidth={2} dot={{ r: 4 }} hide={hiddenLines['Posesion rival']} onClick={() => setHiddenLines(prev => ({ ...prev, ['Posesion rival']: !prev['Posesion rival'] }))} style={{ cursor: 'pointer' }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                    ) : null;
                  })()}
                </div>
                );
              })()}
              {totalesTab === 'cadetes' && (
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  {cadetesJornadaWarning && (
                    <div style={{
                      position: 'fixed',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      background: '#dc2626',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '1.5rem',
                      padding: '1.5rem 3rem',
                      borderRadius: '12px',
                      zIndex: 1000,
                      animation: 'blink 0.5s infinite',
                      textTransform: 'uppercase',
                      textAlign: 'center'
                    }}>
                      FALTA SELECCIONAR JORNADA
                    </div>
                  )}
                  {cadetesInsertOk && (
                    <div style={{
                      position: 'fixed',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      background: '#16a34a',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '1.5rem',
                      padding: '1.5rem 3rem',
                      borderRadius: '12px',
                      zIndex: 1000,
                      textTransform: 'uppercase',
                      textAlign: 'center'
                    }}>
                      JUGADOR EN ALINEACIÓN
                    </div>
                  )}
                  {cadetesAlineacionOpen && (
                    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <div style={{ background: '#1e293b', border: '2px solid #0284c7', borderRadius: '16px', padding: '1.5rem', maxWidth: '520px', width: '90%', maxHeight: '80vh', overflow: 'auto', color: '#ffffff', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ fontSize: '1.2rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#38bdf8', textAlign: 'center' }}>SELECCIONAR PARTIDO (SELECC. JORNADA)</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '50vh', overflowY: 'auto' }}>
                          {[...matches].sort((a, b) => (Number(a.matchday) || 0) - (Number(b.matchday) || 0)).map(m => (
                            <button
                              key={m.id}
                              onClick={() => setCadetesAlineacionMatchId(m.id)}
                              style={{
                                background: cadetesAlineacionMatchId === m.id ? '#0284c7' : 'var(--bg-secondary)',
                                color: '#ffffff',
                                fontWeight: 700,
                                fontSize: '0.9rem',
                                padding: '0.6rem 0.8rem',
                                borderRadius: '8px',
                                border: '1px solid var(--border-subtle)',
                                cursor: 'pointer',
                                textAlign: 'left',
                                textTransform: 'uppercase'
                              }}
                            >
                              {'J' + (m.matchday || '') + ' — ' + (m.homeTeam || '') + ' vs ' + (m.awayTeam || '')}
                            </button>
                          ))}
                          {(!matches || matches.length === 0) && (
                            <span style={{ color: '#64748b', fontSize: '0.9rem' }}>Sin partidos disponibles</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '0.8rem', justifyContent: 'center', marginTop: '0.5rem' }}>
                          <button
                            onClick={() => setCadetesAlineacionOpen(false)}
                            style={{ background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '1rem', padding: '0.7rem 1.6rem', borderRadius: '10px', border: 'none', cursor: 'pointer', textTransform: 'uppercase' }}
                          >
                            ACEPTAR
                          </button>
                          <button
                            onClick={() => { setCadetesAlineacionOpen(false); setCadetesAlineacionMatchId(''); }}
                            style={{ background: '#64748b', color: '#ffffff', fontWeight: 900, fontSize: '1rem', padding: '0.7rem 1.6rem', borderRadius: '10px', border: 'none', cursor: 'pointer', textTransform: 'uppercase' }}
                          >
                            CANCELAR
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%', maxWidth: '1000px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%', maxWidth: '840px', order: 1, flexWrap: 'wrap' }}>
                      <div style={{ position: 'relative', flex: '0 1 240px', maxWidth: '240px', minWidth: '120px' }}>
                        <input
                          value={cadetesNewName}
                          onChange={(e) => { setCadetesNewName(e.target.value); setCadetesDropdownOpen(true); }}
                          onFocus={() => setCadetesDropdownOpen(true)}
                          style={{
                            width: '100%',
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '8px',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '1rem',
                            padding: '0.6rem 0.8rem',
                            textTransform: 'uppercase'
                          }}
                          placeholder="Escribir o seleccionar nombre"
                        />
                        {cadetesDropdownOpen && (
                          <>
                            <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setCadetesDropdownOpen(false)} />
                            <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50, marginTop: 4, background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '8px', boxShadow: '0 6px 18px rgba(0,0,0,0.5)', overflow: 'hidden', maxHeight: '220px', overflowY: 'auto' }}>
                              {cadetesPlayers.filter(n => !cadetesNewName.trim() || n.includes(cadetesNewName.trim().toUpperCase())).map((n) => (
                                <div key={n} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem 0.6rem', cursor: 'pointer' }} onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }} onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}>
                                  <span onClick={() => { setCadetesNewName(n); setCadetesDropdownOpen(false); }} style={{ flex: 1, color: '#ffffff', fontWeight: 700, fontSize: '0.9rem', textTransform: 'uppercase' }}>{n}</span>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCadetesPlayers(prev => prev.filter(x => x !== n));
                                      setCadetesByMatch(prev => {
                                        const next = {};
                                        Object.entries(prev).forEach(([mid, arr]) => {
                                          const f = (arr || []).filter(x => x !== n);
                                          if (f.length) next[mid] = f;
                                        });
                                        return next;
                                      });
                                      if (cadetesNewName === n) setCadetesNewName('');
                                    }}
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      color: '#ef4444',
                                      fontSize: '1.1rem',
                                      cursor: 'pointer',
                                      padding: '0 0 0 0.5rem',
                                      lineHeight: 1
                                    }}
                                    title="Borrar del desplegable"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ))}
                              {cadetesPlayers.filter(n => !cadetesNewName.trim() || n.includes(cadetesNewName.trim().toUpperCase())).length === 0 && (
                                <div style={{ padding: '0.4rem 0.6rem', color: '#64748b', fontSize: '0.85rem' }}>Sin coincidencias</div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                      <button
                        onClick={() => {
                          const name = cadetesNewName.trim().toUpperCase();
                          if (!name) return;
                          if (!cadetesPlayers.includes(name)) {
                            setCadetesPlayers(prev => [...prev, name].sort());
                          }
                          const targetMatchId = cadetesAlineacionMatchId || cadetesMatchId;
                          if (targetMatchId) {
                            setCadetesByMatch(prev => {
                              const cur = prev[targetMatchId] || [];
                              if (cur.includes(name)) return prev;
                              return { ...prev, [targetMatchId]: [...cur, name].sort() };
                            });
                            addCadeteToAlineacion(targetMatchId, name);
                          } else {
                            setCadetesJornadaWarning(true);
                            setTimeout(() => setCadetesJornadaWarning(false), 2500);
                          }
                          setCadetesNewName('');
                          setCadetesDropdownOpen(false);
                        }}
                        disabled={!cadetesNewName.trim()}
                        style={{
                          background: '#16a34a',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.9rem',
                          padding: '0.6rem 1rem',
                          borderRadius: '8px',
                          border: 'none',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        INSERTAR
                      </button>
                      <button
                        onClick={() => setCadetesAlineacionOpen(true)}
                        style={{
                          background: '#0284c7',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.9rem',
                          padding: '0.6rem 1rem',
                          borderRadius: '8px',
                          border: 'none',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          order: -1,
                          flex: '1 1 100%',
                          maxWidth: '240px'
                        }}
                      >
                        SELECC. JORNADA
                      </button>
                      {cadetesAlineacionMatchId && (() => {
                        const m = (matches || []).find(x => x.id === cadetesAlineacionMatchId);
                        return m ? (
                          <span style={{ color: '#38bdf8', fontWeight: 900, fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.04em', order: -1, flex: '1 1 100%', maxWidth: '240px' }}>
                            {'J' + (m.matchday || '') + ' — ' + (m.homeTeam || '') + ' vs ' + (m.awayTeam || '')}
                          </span>
                        ) : null;
                      })()}
                      <div style={{ marginLeft: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'flex-end' }}>
                        <div style={{ marginTop: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <span style={{ color: '#ff6ec7', fontWeight: 900, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Datos jugador:</span>
                        <select
                          value={cadetesMinutosName}
                          onChange={(e) => setCadetesMinutosName(e.target.value)}
                          style={{
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '8px',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '1.1rem',
                            padding: '0.6rem 0.8rem',
                            textTransform: 'uppercase',
                            cursor: 'pointer',
                            maxWidth: '100%'
                          }}
                        >
                          <option value="">-- Jugador --</option>
                        {cadetesPlayers.map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                       </select>
                       </div>
                      {cadetesMinutosName && (() => {
                      const norm = normalizePlayerName(cadetesMinutosName);
                      const calcMin = (pl, subs, durationSec) => {
                        const list = Array.isArray(pl) ? pl : (pl ? Object.values(pl) : []);
                        const entry = list.find(p => p && normalizePlayerName(p.name) === norm);
                        if (!entry || (entry.status !== 'titular' && entry.status !== 'suplente')) return null;
                        const empiezaTitular = entry.status === 'titular';
                        let entrySec = empiezaTitular ? 0 : null;
                        let secs = 0;
                        const subsSorted = (Array.isArray(subs) ? subs : (subs ? Object.values(subs) : [])).filter(s => s && s.sale && s.entra).sort((a, b) => (a.minuto || 0) - (b.minuto || 0));
                        subsSorted.forEach(s => {
                          const subSec = (s.minuto || 0) * 60;
                          if (normalizePlayerName(s.sale) === norm && entrySec !== null) {
                            secs += Math.max(0, subSec - entrySec);
                            entrySec = null;
                          } else if (normalizePlayerName(s.entra) === norm) {
                            if (entrySec !== null) secs += Math.max(0, subSec - entrySec);
                            entrySec = subSec;
                          }
                        });
                        if (entrySec !== null) secs += Math.max(0, (durationSec || 0) - entrySec);
                        return { status: entry.status, secs };
                      };
                      const golDelJugador = (m) => {
                        const gl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []);
                        return gl.filter(g => g && esGolPropio(g) && normalizePlayerName(g.name) === norm).length;
                      };
                      const rows = [];
                      matches.forEach(m => {
                        if (currentMatch && m.id === currentMatch.id) return;
                        const r = calcMin(m.players, m.sustituciones, m.timerSeconds || 0);
                        if (r) rows.push({ gol: golDelJugador(m), md: Number(m.matchday) || 0, label: 'J' + m.matchday + ' — ' + (m.homeTeam || '') + ' vs ' + (m.awayTeam || ''), ...r });
                      });
                      if (currentMatch) {
                        const r = calcMin(players, sustituciones, timerSeconds);
                        if (r) rows.push({ gol: golDelJugador({ golesList }), md: Number(currentMatch.matchday) || 0, label: 'J' + currentMatch.matchday + ' — ' + (currentMatch.homeTeam || '') + ' vs ' + (currentMatch.awayTeam || ''), ...r });
                      }
                      rows.sort((a, b) => a.md - b.md);
                      const fotoSrc = fotoCadete(norm);
                      return (
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1.25rem', flexWrap: 'wrap' }}>
                        {rows.length === 0 ? (
                          <span style={{ color: '#64748b', fontSize: '0.9rem' }}>Sin convocatorias como titular o suplente</span>
                        ) : (
                        <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem', width: 'auto' }}>
                          <thead>
                            <tr>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#ff6ec7', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>JORNADA</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#ff6ec7', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', width: '9rem' }}>ROL</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#ff6ec7', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', width: '7rem' }}>MINUTOS</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#ff6ec7', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', width: '5rem' }}>GOLES</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((r, i) => (
                              <tr key={i}>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap' }}>{r.label}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: r.status === 'titular' ? '#38bdf8' : '#f59e0b', fontWeight: 900, textTransform: 'uppercase' }}>{r.status}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#39ff14', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{Math.floor(r.secs / 60)}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#facc15', fontFamily: 'var(--font-mono)', fontWeight: 900 }}>{r.gol > 0 ? r.gol : ''}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        )}
                        {fotoSrc && (
                          <img
                            src={fotoSrc}
                            alt={norm}
                            draggable={false}
                            style={{ width: '170px', height: '220px', objectFit: 'cover', borderRadius: '12px', border: '1px solid var(--border-subtle)', flexShrink: 0 }}
                          />
                        )}
                        </div>
                      );
                      })()}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', marginTop: '3.5rem' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ color: '#ffffff', fontWeight: 800, fontSize: '1.05rem', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Cadetes promocionados:</span>
                          <span style={{ background: '#ffffff', color: '#0284c7', fontWeight: 900, fontSize: '1.2rem', padding: '0.15rem 0.5rem', borderRadius: '8px', minWidth: '24px', textAlign: 'center' }}>{cadetesPlayers.length}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', marginTop: '0.3rem' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ color: '#ffffff', fontWeight: 800, fontSize: '1.05rem', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Minutos totales jugados:</span>
                          <span style={{ background: '#ffffff', color: '#0284c7', fontWeight: 900, fontSize: '1.2rem', padding: '0.15rem 0.5rem', borderRadius: '8px', minWidth: '24px', textAlign: 'center' }}>{(() => { const allMs = (matches || []).filter(m => !(currentMatch && m.id === currentMatch.id)); if (currentMatch) allMs.push({ players, sustituciones, timerSeconds, id: currentMatch.id }); let total = 0; cadetesPlayers.forEach(name => { const norm = normalizePlayerName(name); allMs.forEach(m => { const pl = m.players; const subs = m.sustituciones; const dur = m.timerSeconds || 0; const list = Array.isArray(pl) ? pl : (pl ? Object.values(pl) : []); const entry = list.find(p => p && normalizePlayerName(p.name) === norm); if (!entry || (entry.status !== 'titular' && entry.status !== 'suplente')) return; const empieza = entry.status === 'titular'; let entrySec = empieza ? 0 : null; let secs = 0; const subsSorted = (Array.isArray(subs) ? subs : (subs ? Object.values(subs) : [])).filter(s => s && s.sale && s.entra).sort((a, b) => (a.minuto || 0) - (b.minuto || 0)); subsSorted.forEach(s => { const subSec = (s.minuto || 0) * 60; if (normalizePlayerName(s.sale) === norm && entrySec !== null) { secs += Math.max(0, subSec - entrySec); entrySec = null; } else if (normalizePlayerName(s.entra) === norm) { if (entrySec !== null) secs += Math.max(0, subSec - entrySec); entrySec = subSec; } }); if (entrySec !== null) secs += Math.max(0, dur - entrySec); total += secs; }); }); return Math.floor(total / 60); })()}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', marginTop: '0.3rem' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ color: '#ffffff', fontWeight: 800, fontSize: '1.05rem', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>Goles:</span>
                          <span style={{ background: '#ffffff', color: '#0284c7', fontWeight: 900, fontSize: '1.2rem', padding: '0.15rem 0.5rem', borderRadius: '8px', minWidth: '24px', textAlign: 'center' }}>{(() => { const norms = new Set(cadetesPlayers.map(n => normalizePlayerName(n)).filter(Boolean)); if (norms.size === 0) return 0; const allMs = (matches || []).filter(m => !(currentMatch && m.id === currentMatch.id)); if (currentMatch) allMs.push({ golesList }); let total = 0; allMs.forEach(m => { const gl = Array.isArray(m.golesList) ? m.golesList : (m.golesList ? Object.values(m.golesList) : []); gl.forEach(g => { if (g && esGolPropio(g) && norms.has(normalizePlayerName(g.name))) total += 1; }); }); return total; })()}</span>
                        </div>
                      </div>
                    </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'stretch', alignSelf: 'flex-start', order: 2 }}>
                      <span style={{ color: '#ff6ec7', fontWeight: 900, fontSize: '1.3rem', textTransform: 'uppercase', letterSpacing: '0.05em', width: '100%', textAlign: 'center' }}>JORNADAS</span>
                      <select
                        value={cadetesMatchId}
                        onChange={(e) => setCadetesMatchId(e.target.value)}
                        style={{
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '8px',
                          color: '#22c55e',
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          padding: '0.6rem 0.8rem',
                          cursor: 'pointer',
                          width: 'auto',
                          maxWidth: '100%'
                        }}
                      >
                        <option value="">-- Seleccionar jornada --</option>
                        {[...matches].filter(m => m.matchday && (((cadetesByMatch[m.id] || []).length > 0) || (Array.isArray(m.players) ? m.players : (m.players ? Object.values(m.players) : [])).some(p => p && p.esCadete && (p.status === 'titular' || p.status === 'suplente')))).sort((a, b) => (Number(a.matchday) || 0) - (Number(b.matchday) || 0)).map(m => (
                          <option key={m.id} value={m.id}>{'J' + m.matchday + ' — ' + (m.homeTeam || '') + ' vs ' + (m.awayTeam || '')}</option>
                        ))}
                      </select>
                      {(() => {
                        if (!cadetesMatchId) return <span style={{ color: '#64748b', fontSize: '0.85rem' }}>Selecciona una jornada para ver sus jugadores</span>;
                        const names = cadetesByMatch[cadetesMatchId] || [];
                        if (names.length === 0) return <span style={{ color: '#64748b', fontSize: '0.85rem' }}>Sin jugadores en esta jornada</span>;
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', width: '100%' }}>
                            {names.map((name) => (
                              <div key={name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.5rem 0.8rem' }}>
                                <span style={{ color: '#ffffff', fontWeight: 700, fontSize: '0.85rem', textTransform: 'uppercase' }}>{name}</span>
                                <button
                                  onClick={() => setCadetesByMatch(prev => ({ ...prev, [cadetesMatchId]: (prev[cadetesMatchId] || []).filter(n => n !== name) }))}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: '#ef4444',
                                    fontSize: '1.2rem',
                                    cursor: 'pointer',
                                    padding: '0',
                                    lineHeight: 1
                                  }}
                                  title="Quitar de la jornada"
                                >
                                  ✕
                                </button>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                     </div>
                    </div>
                  </div>
                </div>
              )}
          </div>
        </main>
      </div>
    );
  }

  // Página del partido
  if (currentMatch) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <header className="app-header">
          <button className="btn-sm btn-secondary app-back-btn" onClick={handleBackToList}>&#8592;</button>
          <nav className="app-tabs">
            {matchTabs.map((tab) => (
              <button
                key={tab.id}
                className={`tab-btn${activeTab === tab.id ? ' active' : ''}`}
                onClick={() => {
                  if (tab.id === 'posesion') setPosesionMatchIds(currentMatch?.id ? [currentMatch.id] : []);
                  cambiarHoja(tab.id);
                }}
              >
                {tab.label}
              </button>
            ))}
          </nav>
          <div className="app-header-actions">
            <button
              onClick={() => setVista('menu')}
              title="Volver al menú"
              style={{ background: '#0284c7', border: 'none', borderRadius: '10px', padding: '0.5rem 1rem', fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: '0.8rem', color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,0.4)' }}
            >
              &#8592; MENÚ
            </button>
            <button className="btn-sm btn-secondary" onClick={handleLogout}>Salir</button>
          </div>
        </header>

        <main style={{ flex: 1, padding: '2rem', display: 'flex', justifyContent: 'center', background: (activeTab === 'datos' || activeTab === 'posesion') ? '#ffffff' : 'transparent' }}>
          <div style={{ width: '100%', maxWidth: activeTab === 'alineacion' ? '980px' : '800px' }}>
            {saveError && (
              <div style={{
                background: '#dc2626',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.9rem',
                padding: '0.7rem 1rem',
                borderRadius: '10px',
                marginBottom: '1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem'
              }}>
                <span>{saveError}</span>
                <button onClick={() => setSaveError('')} style={{ background: 'transparent', border: 'none', color: '#ffffff', fontWeight: 900, cursor: 'pointer', fontSize: '1rem' }}>✕</button>
              </div>
            )}
            {/* Info del partido */}
            <div style={{
              background: activeTab === 'datos' || activeTab === 'posesion' ? '#ffffff' : 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              padding: '1.5rem',
              marginBottom: '2rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2rem'
            }}>
              {activeTab !== 'resumengoles' && activeTab !== 'resumenacciones' && activeTab !== 'tiempojugado' && activeTab !== 'videos' && activeTab !== 'posesion' && activeTab !== 'jugadores' && (
              <>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ fontSize: '1.5rem', fontWeight: 900, color: currentMatch.homeTeam && currentMatch.homeTeam.toUpperCase().includes('TENERIFE') ? '#38bdf8' : '#f87171' }}>{currentMatch.homeTeam}</span>
                {currentMatch.homeTeam && currentMatch.homeTeam.toUpperCase().includes('TENERIFE')
                  ? <span style={{ color: '#38bdf8', fontWeight: 900, fontSize: '1.8rem', minWidth: '36px', textAlign: 'center' }}>{golesList.filter(esGolPropio).length}</span>
                  : <span style={{ color: '#f87171', fontWeight: 900, fontSize: '1.8rem', minWidth: '36px', textAlign: 'center' }}>{golesRivalList.length}</span>}
              </div>
              <span style={{ fontSize: '1.5rem', fontWeight: 900, color: (activeTab === 'datos' || activeTab === 'posesion') ? '#000000' : '#ffffff' }}>vs</span>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ fontSize: '1.5rem', fontWeight: 900, color: currentMatch.awayTeam && currentMatch.awayTeam.toUpperCase().includes('TENERIFE') ? '#38bdf8' : '#f87171' }}>{currentMatch.awayTeam}</span>
                {currentMatch.awayTeam && currentMatch.awayTeam.toUpperCase().includes('TENERIFE')
                  ? <span style={{ color: '#38bdf8', fontWeight: 900, fontSize: '1.8rem', minWidth: '36px', textAlign: 'center' }}>{golesList.filter(esGolPropio).length}</span>
                  : <span style={{ color: '#f87171', fontWeight: 900, fontSize: '1.8rem', minWidth: '36px', textAlign: 'center' }}>{golesRivalList.length}</span>}
              </div>
              </>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ fontSize: ['videos', 'posesion'].includes(activeTab) ? '1.8rem' : '1.2rem', fontWeight: 700, color: (activeTab === 'datos' || activeTab === 'posesion') ? '#000000' : '#ffffff', background: (activeTab === 'datos' || activeTab === 'posesion') ? '#ffffff' : 'var(--bg-secondary)', border: (activeTab === 'datos' || activeTab === 'posesion') ? '1px solid var(--border-subtle)' : 'none', padding: '0.3rem 0.8rem', borderRadius: 'var(--radius-full)' }}>
                  {activeTab === 'videos' ? 'CORTES DE VÍDEO' : activeTab === 'posesion' ? 'POSESIÓN' : `JORNADA ${currentMatch.matchday}`}
                </span>
                {(activeTab === 'acciones' || activeTab === 'tomadatos') && (
                  <button
                    onClick={togglePauseTimers}
                    style={{
                      background: timersPausados ? '#16a34a' : '#f59e0b',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                      padding: '0.3rem 0.8rem',
                      borderRadius: 'var(--radius-full)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      minWidth: '80px',
                      textAlign: 'center',
                      cursor: 'pointer',
                      border: 'none'
                    }}
                  >
                    {timersPausados ? 'CONTINUAR' : 'PAUSE'}
                  </button>
                )}
                {activeTab === 'tomadatos' && (
                  <>
                    <input
                      ref={tomadatosVideoInputRef}
                      type="file"
                      accept="video/*"
                      onChange={handleVideoFileSelected}
                      style={{ display: 'none' }}
                    />
                    <button
                      onClick={() => { if (tomadatosVideoInputRef.current) tomadatosVideoInputRef.current.click(); }}
                      title="Cargar el vídeo del partido desde un archivo local"
                      style={{
                        background: '#0284c7',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        padding: '0.3rem 0.8rem',
                        borderRadius: 'var(--radius-full)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        minWidth: '80px',
                        textAlign: 'center',
                        cursor: 'pointer',
                        border: 'none'
                      }}
                    >
                      {videoFileName ? 'CAMBIAR VÍDEO' : 'AGREGAR VÍDEO'}
                    </button>
                    {videoUrl && !tomadatosVideoVisible && (
                      <button
                        onClick={() => setTomadatosVideoVisible(true)}
                        style={{ background: '#38bdf8', color: '#0f172a', fontWeight: 800, fontSize: '0.65rem', padding: '0.3rem 0.6rem', borderRadius: 'var(--radius-full)', textTransform: 'uppercase', cursor: 'pointer', border: 'none' }}
                      >
                        VER VÍDEO
                      </button>
                    )}
                  </>
                )}
              </div>
              {(activeTab === 'acciones' || activeTab === 'tomadatos') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  {editingTimer ? (
                    <EditorTiempo
                      minutos={Math.floor(timerSeconds / 60)}
                      segundos={timerSeconds % 60}
                      onGuardar={guardarTimerEditado}
                      onCancelar={() => setEditingTimer(false)}
                    />
                  ) : (
                    <span
                      onClick={() => setEditingTimer(true)}
                      style={{ fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '1.8rem', color: '#38bdf8', background: 'var(--bg-secondary)', padding: '0.5rem 1.2rem', borderRadius: 'var(--radius-full)', textAlign: 'center', cursor: 'pointer' }}
                      title="Clic para editar el tiempo manualmente"
                    >
                      {formatTime(timerSeconds)}
                    </span>
                  )}

                  <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'stretch' }}>
                    <button
                      onClick={handlePrimeraParte}
                      style={{
                        background: '#0284c7',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        padding: '0.3rem 0.8rem',
                        borderRadius: 'var(--radius-full)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        minWidth: '80px',
                        textAlign: 'center',
                        flex: 1
                      }}
                    >
                      INICIO 1ª PARTE
                    </button>
                    <button
                      onClick={handleSegundaParte}
                      style={{
                        background: '#7c3aed',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        padding: '0.3rem 0.8rem',
                        borderRadius: 'var(--radius-full)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        minWidth: '80px',
                        textAlign: 'center',
                        flex: 1
                      }}
                    >
                      INICIO 2ª PARTE
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'stretch' }}>
                    <button
                      onClick={() => handleFin('FIN 1ª PARTE')}
                      style={{
                        background: '#dc2626',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        padding: '0.3rem 0.8rem',
                        borderRadius: 'var(--radius-full)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        minWidth: '80px',
                        textAlign: 'center',
                        flex: 1
                      }}
                    >
                      FIN 1ª PARTE
                    </button>
<button
          onClick={() => { handleFin('FIN 2ª PARTE'); setFin2Aviso(true); }}
          style={{
            background: '#dc2626',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.75rem',
            padding: '0.3rem 0.8rem',
            borderRadius: 'var(--radius-full)',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            minWidth: '80px',
            textAlign: 'center',
            flex: 1
          }}
        >
          FIN 2ª PARTE
        </button>
                    {editingContador ? (
                      <EditorTiempo
                        minutos={Math.floor(contadorParteSeconds / 60)}
                        segundos={contadorParteSeconds % 60}
                        color="#22c55e"
                        onGuardar={guardarContadorEditado}
                        onCancelar={() => setEditingContador(false)}
                        style={{ flex: 1, padding: '0.1rem 0.5rem', minWidth: '80px', border: '1px solid #334155', background: '#0f172a' }}
                      />
                    ) : (
                      <div
                        onClick={() => setEditingContador(true)}
                        title="Contador de parte (independiente) — clic para editar"
                        style={{
                          background: '#0f172a',
                          color: '#22c55e',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 900,
                          fontSize: '0.95rem',
                          padding: '0.3rem 0.8rem',
                          borderRadius: 'var(--radius-full)',
                          minWidth: '80px',
                          textAlign: 'center',
                          flex: 1,
                          border: '1px solid #334155',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        {formatTime(contadorParteSeconds)}
                      </div>
                    )}
                  </div>
                  {fin2Aviso && (
                    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <div style={{ background: '#1e293b', border: '3px solid #dc2626', borderRadius: '16px', padding: '1.8rem 2.4rem', maxWidth: '430px', textAlign: 'center', color: '#ffffff', display: 'flex', flexDirection: 'column', gap: '1.1rem', boxShadow: '0 10px 40px rgba(0,0,0,0.6)' }}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#fca5a5' }}>GUARDAR DATOS</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.5 }}>
                          Recuerda pulsar <span style={{ color: '#38bdf8' }}>GUARDAR</span> o <span style={{ color: '#38bdf8' }}>EXPORTAR</span> para no perder el partido.
                        </div>
                        <div style={{ display: 'flex', gap: '0.8rem', justifyContent: 'center' }}>
                          <button
                            onClick={() => { setFin2Aviso(false); guardarCopiaLocal(); }}
                            style={{ background: '#dc2626', color: '#ffffff', fontWeight: 900, fontSize: '1rem', padding: '0.7rem 1.6rem', borderRadius: '10px', border: 'none', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                          >
                            EXPORTAR
                          </button>
                          <button
                            onClick={() => setFin2Aviso(false)}
                            style={{ background: '#64748b', color: '#ffffff', fontWeight: 900, fontSize: '1rem', padding: '0.7rem 1.6rem', borderRadius: '10px', border: 'none', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                          >
                            CANCELAR
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Vídeo flotante de PANTALLA: se mueve arrastrando la barra
                superior o el propio vídeo, y se redimensiona desde la
                esquina inferior derecha. Se mantiene montado al cambiar de
                hoja (solo se oculta) para que siga reproduciéndose. */}
            {videoUrl && (
              <div
                ref={tomadatosPanelRef}
                style={{
                  position: 'fixed',
                  top: `${tomadatosVideoPos.y}px`,
                  left: `${tomadatosVideoPos.x}px`,
                  zIndex: 1500,
                  display: 'flex',
                  flexDirection: 'column',
                  background: 'var(--bg-card)',
                  border: '1px solid #38bdf8',
                  borderRadius: '14px',
                  padding: '6px',
                  boxShadow: '0 14px 36px rgba(0,0,0,0.75)',
                  visibility: activeTab === 'tomadatos' && tomadatosVideoVisible ? 'visible' : 'hidden',
                  pointerEvents: activeTab === 'tomadatos' && tomadatosVideoVisible ? 'auto' : 'none',
                  ...(fsActivo && tomadatosPanelRef.current && document.fullscreenElement === tomadatosPanelRef.current ? { top: 0, left: 0, width: '100vw', height: '100vh', justifyContent: 'center', alignItems: 'center', background: '#000', border: 'none', borderRadius: 0, padding: '8px' } : {})
                }}
              >
                <div
                  onPointerDown={(e) => iniciarMovimientoVideoTomadatos(e, false)}
                  title="Arrastra para mover el vídeo por la pantalla"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '1rem', padding: '0.2rem 0.4rem 0.5rem', cursor: 'grab', touchAction: 'none' }}
                >
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        const el = tomadatosPanelRef.current;
                        if (!el) return;
                        if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); }
                        else if (el.requestFullscreen) { el.requestFullscreen().catch(() => {}); }
                      }}
                      style={{ background: '#0284c7', color: '#ffffff', fontWeight: 800, fontSize: '0.65rem', padding: '0.25rem 0.55rem', borderRadius: 'var(--radius-full)', cursor: 'pointer' }}
                    >
                      {fsActivo ? 'SALIR' : 'FULL'}
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setTomadatosVideoVisible(false)}
                      style={{ background: '#64748b', color: '#ffffff', fontWeight: 800, fontSize: '0.65rem', padding: '0.25rem 0.55rem', borderRadius: 'var(--radius-full)', cursor: 'pointer' }}
                    >
                      OCULTAR
                    </button>
                  </div>
                </div>
                <div style={{ position: 'relative', width: (fsActivo && tomadatosPanelRef.current && document.fullscreenElement === tomadatosPanelRef.current) ? '96vw' : `${tomadatosVideoAncho}px`, maxWidth: (fsActivo && tomadatosPanelRef.current && document.fullscreenElement === tomadatosPanelRef.current) ? '96vw' : '100%', padding: '0 8px 8px 0' }}>
                  <video
                    ref={tomadatosVideoRef}
                    src={videoUrl}
                    controls
                    controlsList="nofullscreen"
                    onTimeUpdate={(e) => sincronizarRelojVideo(e.currentTarget)}
                    onPlay={(e) => reiniciarRelojVideo(e.currentTarget)}
                    onSeeked={(e) => reiniciarRelojVideo(e.currentTarget)}
                    onPointerDown={(e) => iniciarMovimientoVideoTomadatos(e, true)}
                    onClickCapture={(e) => {
                      if (suprimirClickVideoRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        suprimirClickVideoRef.current = false;
                        return;
                      }
                      const r = e.currentTarget.getBoundingClientRect();
                      if (e.clientY < r.bottom - 48) {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    style={{ display: 'block', width: '100%', height: 'auto', borderRadius: '12px', background: '#000000', cursor: 'grab' }}
                  />
                  <div
                    onPointerDown={iniciarResizeVideoTomadatos}
                    title="Arrastra para agrandar o reducir el vídeo"
                    style={{ position: 'absolute', right: 0, bottom: 0, width: '18px', height: '18px', background: '#38bdf8', border: '2px solid #0f172a', borderRadius: '4px', cursor: 'nwse-resize', touchAction: 'none', boxShadow: '0 0 8px rgba(0,0,0,0.7)' }}
                  />
                </div>
                {(fsActivo && tomadatosPanelRef.current && document.fullscreenElement === tomadatosPanelRef.current) && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '0.5rem 0.4rem 4.5rem', flexWrap: 'wrap' }}>
                  <button onClick={() => reproducirVideoVelocidad(1)} title="x1" style={{ background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', opacity: timerSpeedMultiplier !== 1 ? 0.35 : 1 }}>x1</button>
                  <button onClick={() => reproducirVideoVelocidad(2)} title="x2" style={{ background: timerSpeedMultiplier === 2 ? '#16a34a' : '#a855f7', color: '#fff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', opacity: timerSpeedMultiplier === 2 ? 1 : 0.35 }}>x2</button>
                  <button onClick={() => reproducirVideoVelocidad(3)} title="x3" style={{ background: '#eab308', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', opacity: timerSpeedMultiplier === 3 ? 1 : 0.35 }}>x3</button>
                  <button onClick={() => { if (onRivalCount > offRivalCount) { setIgualarAviso(true); setTimeout(() => setIgualarAviso(false), 2500); return; } if (logAction('ON RIVAL')) { setFromRival(true); setOnRivalCount(onRivalCount + 1); } }} style={{ background: '#6b7280', color: '#ffffff', border: onRivalCount > offRivalCount ? '2px solid #ffffff' : '2px solid transparent', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', boxShadow: onRivalCount > offRivalCount ? '0 0 0 2px #6b7280, 0 0 12px rgba(107,114,128,0.9)' : 'none', opacity: onRivalCount > offRivalCount ? 1 : 0.75 }}>ON RIVAL <span style={{ background: '#ffffff', color: '#6b7280', borderRadius: '8px', padding: '0.05rem 0.35rem', fontSize: '0.72rem', minWidth: '18px', textAlign: 'center' }}>{onRivalCount}</span></button>
                  <button onClick={() => { if (offRivalCount >= onRivalCount) { setIgualarAviso(true); setTimeout(() => setIgualarAviso(false), 2500); return; } if (logAction('OFF RIVAL')) { setFromRival(true); setOffRivalCount(offRivalCount + 1); } }} style={{ background: '#6b7280', color: '#ffffff', border: (onRivalCount > 0 && onRivalCount === offRivalCount) ? '2px solid #ffffff' : '2px solid transparent', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', boxShadow: (onRivalCount > 0 && onRivalCount === offRivalCount) ? '0 0 0 2px #6b7280, 0 0 12px rgba(107,114,128,0.9)' : 'none', opacity: (onRivalCount > offRivalCount) ? 0.75 : 1 }}>OFF RIVAL <span style={{ background: '#ffffff', color: '#6b7280', borderRadius: '8px', padding: '0.05rem 0.35rem', fontSize: '0.72rem', minWidth: '18px', textAlign: 'center' }}>{offRivalCount}</span></button>
                  <button onClick={() => { if (onNeutroCount > offNeutroCount) { setIgualarAviso(true); setTimeout(() => setIgualarAviso(false), 2500); return; } if (logAction('ON PROPIO')) { setOnNeutroCount(onNeutroCount + 1); } }} style={{ background: '#f97316', color: '#ffffff', border: onNeutroCount > offNeutroCount ? '2px solid #ffffff' : '2px solid transparent', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', boxShadow: onNeutroCount > offNeutroCount ? '0 0 0 2px #f97316, 0 0 12px rgba(249,115,22,0.9)' : 'none', opacity: onNeutroCount > offNeutroCount ? 1 : 0.75 }}>ON PROPIO <span style={{ background: '#ffffff', color: '#f97316', borderRadius: '8px', padding: '0.05rem 0.35rem', fontSize: '0.72rem', minWidth: '18px', textAlign: 'center' }}>{onNeutroCount}</span></button>
                  <button onClick={() => { if (offNeutroCount >= onNeutroCount) { setIgualarAviso(true); setTimeout(() => setIgualarAviso(false), 2500); return; } if (logAction('OFF PROPIO')) { setOffNeutroCount(offNeutroCount + 1); } }} style={{ background: '#f97316', color: '#ffffff', border: (onNeutroCount > 0 && onNeutroCount === offNeutroCount) ? '2px solid #ffffff' : '2px solid transparent', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', boxShadow: (onNeutroCount > 0 && onNeutroCount === offNeutroCount) ? '0 0 0 2px #f97316, 0 0 12px rgba(249,115,22,0.9)' : 'none', opacity: (onNeutroCount > offNeutroCount) ? 0.75 : 1 }}>OFF PROPIO <span style={{ background: '#ffffff', color: '#f97316', borderRadius: '8px', padding: '0.05rem 0.35rem', fontSize: '0.72rem', minWidth: '18px', textAlign: 'center' }}>{offNeutroCount}</span></button>
                </div>
                )}
              </div>
            )}

            {/* Hoja en blanco para construir */}
            {(activeTab === 'acciones' || activeTab === 'tomadatos') && (
<div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem',
                  overflow: 'visible',
                  position: 'relative'
                }}>
                {contadorWarning && (
                  <div style={{
                    position: 'fixed',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    background: '#dc2626',
                    color: '#ffffff',
                    fontWeight: 900,
                    fontSize: '1.5rem',
                    padding: '1.5rem 3rem',
                    borderRadius: '12px',
                    zIndex: 1000,
                    animation: 'blink 0.5s infinite'
                  }}>
                    INICIAR CONTADOR
                  </div>
                )}
                <div style={{ display: 'flex', gap: '2rem', justifyContent: 'center' }}>
                {/* Columna izquierda - Botones de acción */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  alignItems: 'flex-start'
                }}>
                  <button
                    onClick={() => {
                      if (logAction('TIRO AREA')) {
                        setFromRival(false);
                        setTiroAreaCount(tiroAreaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>TIRO AREA</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {tiroAreaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('TIRO IZQUIERDA')) {
                        setFromRival(false);
                        setTiroIzquierdaCount(tiroIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>TIRO IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {tiroIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('TIRO DERECHA')) {
                        setFromRival(false);
                        setTiroDerechaCount(tiroDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>TIRO DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {tiroDerechaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('TIRO FRONTAL')) {
                        setFromRival(false);
                        setTiroFrontalCount(tiroFrontalCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>TIRO FRONTAL</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {tiroFrontalCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('CENTRO IZQUIERDA')) {
                        setFromRival(false);
                        setCentroIzquierdaCount(centroIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#22c55e',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>CENTRO IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#22c55e',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {centroIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('CENTRO DERECHA')) {
                        setFromRival(false);
                        setCentroDerechaCount(centroDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#22c55e',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>CENTRO DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#22c55e',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {centroDerechaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('FALTA IZQUIERDA')) {
                        setFromRival(false);
                        setFaltaIzquierdaCount(faltaIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#3b82f6',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>FALTA IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#3b82f6',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {faltaIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('FALTA DERECHA')) {
                        setFromRival(false);
                        setFaltaDerechaCount(faltaDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#3b82f6',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>FALTA DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#3b82f6',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {faltaDerechaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('FALTA FRONTAL')) {
                        setFromRival(false);
                        setFaltaFrontalCount(faltaFrontalCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#3b82f6',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>FALTA FRONTAL</span>
                    <span style={{
                      background: '#000000',
                      color: '#3b82f6',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {faltaFrontalCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('CORNER IZQUIERDA')) {
                        setFromRival(false);
                        setCornerIzquierdaCount(cornerIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#ec4899',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>CORNER IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#ec4899',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {cornerIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('CORNER DERECHA')) {
                        setFromRival(false);
                        setCornerDerechaCount(cornerDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#ec4899',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>CORNER DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#ec4899',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {cornerDerechaCount}
                    </span>
                  </button>
                </div>
                {/* Columna derecha - Botones RIVAL */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  alignItems: 'flex-start'
                }}>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL TIRO AREA')) {
                        setFromRival(true);
                        setRivalTiroAreaCount(rivalTiroAreaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. TIRO AREA</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalTiroAreaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL TIRO IZQUIERDA')) {
                        setFromRival(true);
                        setRivalTiroIzquierdaCount(rivalTiroIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. TIRO IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalTiroIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL TIRO DERECHA')) {
                        setFromRival(true);
                        setRivalTiroDerechaCount(rivalTiroDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. TIRO DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalTiroDerechaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL TIRO FRONTAL')) {
                        setFromRival(true);
                        setRivalTiroFrontalCount(rivalTiroFrontalCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#eab308',
                      color: '#000000',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. TIRO FRONTAL</span>
                    <span style={{
                      background: '#000000',
                      color: '#eab308',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalTiroFrontalCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL CENTRO IZQUIERDA')) {
                        setFromRival(true);
                        setRivalCentroIzquierdaCount(rivalCentroIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#22c55e',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. CENTRO IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#22c55e',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalCentroIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL CENTRO DERECHA')) {
                        setFromRival(true);
                        setRivalCentroDerechaCount(rivalCentroDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#22c55e',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. CENTRO DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#22c55e',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalCentroDerechaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL FALTA IZQUIERDA')) {
                        setFromRival(true);
                        setRivalFaltaIzquierdaCount(rivalFaltaIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#3b82f6',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. FALTA IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#3b82f6',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalFaltaIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL FALTA DERECHA')) {
                        setFromRival(true);
                        setRivalFaltaDerechaCount(rivalFaltaDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#3b82f6',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. FALTA DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#3b82f6',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalFaltaDerechaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL FALTA FRONTAL')) {
                        setFromRival(true);
                        setRivalFaltaFrontalCount(rivalFaltaFrontalCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#3b82f6',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. FALTA FRONTAL</span>
                    <span style={{
                      background: '#000000',
                      color: '#3b82f6',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalFaltaFrontalCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL CORNER IZQUIERDA')) {
                        setFromRival(true);
                        setRivalCornerIzquierdaCount(rivalCornerIzquierdaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#ec4899',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. CORNER IZQUIERDA</span>
                    <span style={{
                      background: '#000000',
                      color: '#ec4899',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalCornerIzquierdaCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('RIVAL CORNER DERECHA')) {
                        setFromRival(true);
                        setRivalCornerDerechaCount(rivalCornerDerechaCount + 1);
                        cambiarHoja('finalizaciones');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#ec4899',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '0.8rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '250px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}
                  >
                    <span>R. CORNER DERECHA</span>
                    <span style={{
                      background: '#000000',
                      color: '#ec4899',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {rivalCornerDerechaCount}
                    </span>
                  </button>
                </div>
                {/* Botones INICIO PROPIO e INICIO RIVAL */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  alignItems: 'flex-start'
                }}>
                  <button
                    onClick={() => {
                      if (logAction('INICIO PROPIO')) {
                        setInicioPropioCount(inicioPropioCount + 1);
                      }
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#7c3aed',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '1rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '180px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      gap: '0.5rem'
                    }}
                  >
                    <span>INICIO PROPIO</span>
                    <span style={{
                      background: '#ffffff',
                      color: '#7c3aed',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {inicioPropioCount}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      if (logAction('INICIO RIVAL')) {
                        setFromRival(true);
                        setInicioRivalCount(inicioRivalCount + 1);
                      }
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#7c3aed',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.95rem',
                      padding: '1rem 1.5rem',
                      borderRadius: '12px',
                      minWidth: '180px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      gap: '0.5rem'
                    }}
                  >
                    <span>INICIO RIVAL</span>
                    <span style={{
                      background: '#ffffff',
                      color: '#7c3aed',
                      fontWeight: 900,
                      fontSize: '1rem',
                      padding: '0.2rem 0.7rem',
                      borderRadius: '8px',
                      minWidth: '30px',
                      textAlign: 'center'
                    }}>
                      {inicioRivalCount}
                    </span>
                       </button>
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                      <button
                        onClick={() => {
                          if (onRivalCount !== offRivalCount) {
                            setIgualarAviso(true);
                            setTimeout(() => setIgualarAviso(false), 2500);
                            return;
                          }
                          if (onNeutroCount > offNeutroCount) {
                            setIgualarAviso(true);
                            setTimeout(() => setIgualarAviso(false), 2500);
                            return;
                          }
                          if (logAction('ON PROPIO')) {
                            setOnNeutroCount(onNeutroCount + 1);
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#f97316',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none'
                        }}
                      >
                        <span>ON</span>
                        <span>PROPIO</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#f97316',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {onNeutroCount}
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          if (onNeutroCount !== offNeutroCount) {
                            setIgualarAviso(true);
                            setTimeout(() => setIgualarAviso(false), 2500);
                            return;
                          }
                          if (onRivalCount > offRivalCount) {
                            setIgualarAviso(true);
                            setTimeout(() => setIgualarAviso(false), 2500);
                            return;
                          }
                          if (logAction('ON RIVAL')) {
                            setFromRival(true);
                            setOnRivalCount(onRivalCount + 1);
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#6b7280',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none'
                        }}
                      >
                        <span>ON</span>
                        <span>RIVAL</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#6b7280',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {onRivalCount}
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          if (logAction('FALTAS PROPIAS')) {
                            setFaltasPropiasCount(faltasPropiasCount + 1);
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#dc2626',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.7rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none'
                        }}
                      >
                        <span>FALTAS</span>
                        <span>PROPIAS</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#dc2626',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {faltasPropiasCount}
                        </span>
                      </button>
<div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
          <button
            onClick={() => {
              if (logAction('PÉRDIDAS')) {
                setPerdidasCount(perdidasCount + 1);
              }
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#ffffff',
              color: '#334155',
              fontWeight: 900,
              fontSize: '0.8rem',
              padding: '1rem',
              borderRadius: '50%',
              width: '75px',
              height: '75px',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              gap: '0.2rem',
              cursor: 'pointer',
              border: 'none'
            }}
          >
            <span>PÉRDIDAS</span>
            <span style={{
              background: '#334155',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '0.8rem',
              padding: '0.1rem 0.4rem',
              borderRadius: '8px',
              minWidth: '20px',
              textAlign: 'center'
            }}>
              {perdidasCount}
            </span>
          </button>
          {igualarAviso && (
                        <div style={{
                          position: 'absolute',
                          top: '5px',
                          right: '-80px',
                          background: '#dc2626',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.55rem',
                          width: '58px',
                          height: '58px',
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          textAlign: 'center',
                          lineHeight: '1.1',
                          padding: '4px',
                          zIndex: 10,
                          animation: 'blink 0.5s infinite'
                        }}>
                          IGUALAR CONTADOR
                        </div>
                      )}
                </div>
              </div>
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                        <button
                         onClick={() => {
                           if (offNeutroCount >= onNeutroCount) {
                             setIgualarAviso(true);
                             setTimeout(() => setIgualarAviso(false), 2500);
                             return;
                           }
                           if (logAction('OFF PROPIO')) {
                             setOffNeutroCount(offNeutroCount + 1);
                           }
                         }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#f97316',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none'
                        }}
                      >
                        <span>OFF</span>
                        <span>PROPIO</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#f97316',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {offNeutroCount}
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          if (offRivalCount >= onRivalCount) {
                            setIgualarAviso(true);
                            setTimeout(() => setIgualarAviso(false), 2500);
                            return;
                          }
                          if (logAction('OFF RIVAL')) {
                            setFromRival(true);
                            setOffRivalCount(offRivalCount + 1);
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#6b7280',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none'
                        }}
                      >
                        <span>OFF</span>
                        <span>RIVAL</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#6b7280',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {offRivalCount}
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          if (logAction('FALTAS RIVAL')) {
                            setFaltasRivalCount(faltasRivalCount + 1);
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#dc2626',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.7rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none'
                        }}
                      >
                        <span>FALTAS</span>
                        <span>RIVAL</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#dc2626',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {faltasRivalCount}
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          if (logAction('TRANSICION')) {
                            setTransicionCount(transicionCount + 1);
                          }
                        }}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#8b5cf6',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.7rem',
                          padding: '1rem',
                          borderRadius: '50%',
                          width: '75px',
                          height: '75px',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          gap: '0.2rem',
                          cursor: 'pointer',
                          border: 'none',
                          marginTop: '0.5rem'
                        }}
                      >
                        <span>TRANSICION</span>
                        <span style={{
                          background: '#ffffff',
                          color: '#8b5cf6',
                          fontWeight: 900,
                          fontSize: '0.8rem',
                          padding: '0.1rem 0.4rem',
                          borderRadius: '8px',
                          minWidth: '20px',
                          textAlign: 'center'
                        }}>
                          {transicionCount}
                        </span>
                      </button>
                      </div>
                       </div>
                       </div>
                {/* Listado de acciones */}
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  minWidth: '320px'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.4rem', flexWrap: 'nowrap', position: 'relative', top: '1.8rem' }}>
          {activeTab === 'tomadatos' ? (
            <>
              <button
                onClick={() => reproducirVideoVelocidad(1)}
                title="x1 — reproducir el vídeo a velocidad 1 y contar a ritmo normal"
                style={{ background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.02em', opacity: timerSpeedMultiplier !== 1 ? 0.35 : 1 }}
              >
                x1
              </button>
              <button
                onClick={() => reproducirVideoVelocidad(2)}
                title="x2 — reproduce el vídeo a velocidad 2x y duplica el ritmo de los contadores"
                style={{ background: timerSpeedMultiplier === 2 ? '#16a34a' : '#a855f7', color: '#fff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.04em', opacity: timerSpeedMultiplier === 2 ? 1 : 0.35 }}
              >
                x2
              </button>
              <button
                onClick={() => reproducirVideoVelocidad(3)}
                title="x3 — reproduce el vídeo a velocidad 3x y triplica el ritmo de los contadores"
                style={{ background: '#eab308', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.04em', opacity: timerSpeedMultiplier === 3 ? 1 : 0.35 }}
              >
                x3
              </button>
            </>
          ) : (
          <>
          <button
            onClick={() => guardarCopiaLocal()}
            title="Guarda una copia del partido en este dispositivo (funciona sin internet)"
            style={{ background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}
          >
            EXPORTAR
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '0.3rem' }}>
            <button
              onClick={toggleGrabarAudio}
              style={{ background: grabandoAudio ? '#ef4444' : '#a855f7', color: '#fff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.04em' }}
            >
              {grabandoAudio ? '■ PARAR' : 'NOTA VOZ'}
            </button>
          </div>
          <button
            onClick={recuperarCopiaArchivo}
            title="Restaura una copia local desde un archivo .json (funciona sin internet)"
            style={{ background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.45rem 0.7rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}
          >
            IMPORTAR
          </button>
          </>
          )}
        </div>
                    </div>
                  <button
                    onClick={() => {
                      if (actionLog.length === 0) return;
                      const removed = actionLog[0];
                      if (removed.name === 'GOL' || removed.name === 'PENAL + GOL') {
                        setGolesList(prev => prev.slice(0, -1));
                      }
                      if (removed.name === 'GOL RIVAL' || removed.name === 'PENAL + GOL RIVAL') {
                        setGolesRivalList(prev => prev.slice(0, -1));
                      }
                      const newLog = actionLog.slice(1);
                      setActionLog(newLog);
                      recomputeCountersFromLog(newLog);
                    }}
                    title="Borrar primera acción"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#eab308',
                      borderRadius: '50%',
                      width: '48px',
                      height: '48px',
                      alignSelf: 'center',
                      marginTop: '1.6rem',
                      cursor: 'pointer',
                      border: 'none',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                      overflow: 'hidden'
                    }}
                  >
                    <img
                      src={descargaImg}
                      alt="Vaciar listado"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover'
                      }}
                    />
                  </button>
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    maxHeight: '600px',
                    overflowY: 'auto',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-lg)',
                    padding: '1rem'
                  }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '1rem', color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                    Acciones
                  </span>
                  {actionLog.length === 0 && (
                    <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.85rem', textAlign: 'center' }}>
                      Sin acciones aún
                    </span>
                  )}
                  {(() => {
                    // Orden por hora: la última acción arriba, así el INICIO
                    // 1ª PARTE de las 00:00 queda como último apunte.
                    const filas = [...actionLog].sort((a, b) => {
                      const ta = a && a.time ? parseTime(a.time) : null;
                      const tb = b && b.time ? parseTime(b.time) : null;
                      if (ta == null && tb == null) return 0;
                      if (ta == null) return 1;
                      if (tb == null) return -1;
                      return tb - ta;
                    });
                    return filas.map((entry, idx) => (
                    <div key={`${entry.type || ''}_${entry.name || ''}_${entry.time || ''}_${idx}`} style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                      padding: (entry.type === 'finalizacion' || entry.type === 'origengol') ? '0.2rem 0.6rem' : '0.4rem 0.8rem'
                    }}>
                      {entry.type === 'origengol' ? (
                        <>
                        <span style={{ fontFamily: 'var(--font-mono)', color: '#eab308', fontWeight: 900, fontSize: '0.8rem' }}>
                          {(() => {
                            const p = String(entry.time || '').split(':').map(Number);
                            const min = p[0] || 0;
                            const isRival = entry.name.includes('RIVAL');
                            if (isRival) {
                              const rl = golesRivalList.find(g => g && g.minuto === min && g.accion);
                              if (rl) return rl.accion;
                            }
                            const gl = golesList.find(g => g && g.minuto === min && g.accion);
                            return gl ? gl.accion : '—';
                          })()}
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', color: '#eab308', fontWeight: 900, fontSize: '0.8rem', marginLeft: '0.5rem' }}>
                          {entry.time}
                        </span>
                        </>
                      ) : (
                      <>
                      <select
                        value={entry.type === 'finalizacion' ? entry.name : (entry.name === '1ª PARTE' ? 'INICIO 1ª PARTE' : entry.name === '2ª PARTE' ? 'INICIO 2ª PARTE' : entry.name)}
                        onChange={(ev) => {
                          const v = ev.target.value;
                          const nombre = entry.type === 'finalizacion' ? v : (v === 'INICIO 1ª PARTE' ? '1ª PARTE' : v === 'INICIO 2ª PARTE' ? '2ª PARTE' : v);
                          if (nombre === entry.name) return;
                          const eraGol = entry.name === 'GOL' || entry.name === 'PENAL + GOL';
                          const eraGolRival = entry.name === 'GOL RIVAL' || entry.name === 'PENAL + GOL RIVAL';
                          const esGol = nombre === 'GOL' || nombre === 'PENAL + GOL';
                          const esGolRival = nombre === 'GOL RIVAL' || nombre === 'PENAL + GOL RIVAL';
                          const realIdx = actionLog.indexOf(entry);
                          const nuevo = actionLog.map((x, j) => (j === realIdx ? { ...x, name: nombre } : x));
                          setActionLog(nuevo);
                          recomputeCountersFromLog(nuevo);
                          if (eraGol) setGolesList((prev) => prev.slice(0, -1));
                          if (eraGolRival) setGolesRivalList((prev) => prev.slice(0, -1));
                          if (esGol || esGolRival) {
                            const p = String(entry.time || '').split(':').map(Number);
                            const per = periodoDeAccion(entry);
                            if (esGol) setGolesList((prev) => [...prev, { name: '', tipo: nombre === 'PENAL + GOL' ? 'PENAL' : '', name2: '', accion: nombre === 'PENAL + GOL' ? 'PENAL' : '', team: 'home', periodo: per, minuto: (p[0] || 0) }]);
                            else setGolesRivalList((prev) => [...prev, { periodo: per, minuto: (p[0] || 0) }]);
                          }
                        }}
                        style={{ background: 'transparent', border: '1px solid var(--border-subtle)', borderRadius: '6px', color: entry.name.includes('RIVAL') ? '#ef4444' : (entry.type === 'finalizacion' ? '#22c55e' : '#ffffff'), fontWeight: 700, fontSize: entry.type === 'finalizacion' ? '0.7rem' : '0.85rem', textTransform: 'uppercase', cursor: 'pointer', padding: '0.1rem 0.3rem', maxWidth: '100%' }}
                      >
                        {(entry.type === 'finalizacion'
                          ? ['OCASION','FUERA','BLOCAJE','FINAL+BLOCA','FINAL+DESP','FINAL+FUERA','DESPEJE DEFENSA','DESPEJE PORTERO','SAQUE DE ESQUINA','GOL','GOL RIVAL','PENAL + FUERA','PENAL + GOL','PENAL + GOL RIVAL','INFRACCION']
                          : ['INICIO 1ª PARTE','FIN 1ª PARTE','INICIO 2ª PARTE','FIN 2ª PARTE','FIN','TIRO AREA','TIRO DERECHA','TIRO IZQUIERDA','TIRO FRONTAL','CENTRO DERECHA','CENTRO IZQUIERDA','FALTA DERECHA','FALTA IZQUIERDA','FALTA FRONTAL','CORNER IZQUIERDA','CORNER DERECHA','RIVAL TIRO DERECHA','RIVAL TIRO AREA','RIVAL TIRO IZQUIERDA','RIVAL TIRO FRONTAL','RIVAL CENTRO DERECHA','RIVAL CENTRO IZQUIERDA','RIVAL FALTA DERECHA','RIVAL FALTA IZQUIERDA','RIVAL FALTA FRONTAL','RIVAL CORNER IZQUIERDA','RIVAL CORNER DERECHA','INICIO PROPIO','INICIO RIVAL','ON RIVAL','ON NEUTRO','ON PROPIO','OFF RIVAL','OFF NEUTRO','OFF PROPIO','PÉRDIDAS','FALTAS PROPIAS','FALTAS RIVAL','VARIOS']
                        ).map((op) => (
                          <option key={op} value={op} style={{ background: '#1e293b', color: '#ffffff' }}>{op}</option>
                        ))}
                      </select>
                      {entry.type === 'finalizacion' && (
                        <>
                        <select
                          value=""
                          onChange={(ev) => {
                            const newFin = ev.target.value;
                            if (!newFin) return;
                            const newEntry = { name: newFin, time: entry.time, type: 'finalizacion' };
                            const realIdx = actionLog.indexOf(entry);
                            const newLog = [...actionLog.slice(0, realIdx + 1), newEntry, ...actionLog.slice(realIdx + 1)];
                            setActionLog(newLog);
                            recomputeCountersFromLog(newLog);
                          }}
                          onClick={(ev) => ev.stopPropagation()}
                          style={{ background: '#22c55e', color: '#000', border: 'none', borderRadius: '4px', width: '22px', height: '20px', cursor: 'pointer', fontWeight: 900, fontSize: '0.75rem', padding: 0, lineHeight: '20px', textAlign: 'center', marginLeft: '0.3rem' }}
                        >
                          <option value="">+</option>
                          <option value="OCASION">OCASION</option>
                          <option value="FUERA">FUERA</option>
                          <option value="DESPEJE DEFENSA">DESPEJE DEFENSA</option>
                          <option value="DESPEJE PORTERO">DESPEJE PORTERO</option>
                          <option value="BLOCAJE">BLOCAJE</option>
                          <option value="SAQUE DE ESQUINA">SAQUE DE ESQUINA</option>
                          <option value="PENAL + GOL">PENAL + GOL</option>
                          <option value="PENAL + FUERA">PENAL + FUERA</option>
                          <option value="PENAL + GOL RIVAL">PENAL + GOL RIVAL</option>
                          <option value="GOL">GOL</option>
                          <option value="GOL RIVAL">GOL RIVAL</option>
                          <option value="INFRACCION">INFRACCION</option>
                        </select>
                        <button
                          onClick={(ev) => {
                            ev.stopPropagation();
                            const newLog = actionLog.filter((x) => x !== entry);
                            setActionLog(newLog);
                            recomputeCountersFromLog(newLog);
                          }}
                          style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: '4px', width: '22px', height: '20px', cursor: 'pointer', fontWeight: 900, fontSize: '0.75rem', padding: 0, lineHeight: '20px', textAlign: 'center', marginLeft: '0.2rem' }}
                        >&#10005;</button>
                        </>
                      )}
                      {entry.type !== 'finalizacion' && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                          <span style={{ fontFamily: 'var(--font-mono)', color: entry.name.includes('RIVAL') ? '#ef4444' : '#38bdf8', fontWeight: 900, fontSize: '0.9rem' }}>
                            {entry.time}
                          </span>
                          <button
                            title="Eliminar acción"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              const newLog = actionLog.filter((x) => x !== entry);
                              setActionLog(newLog);
                              recomputeCountersFromLog(newLog);
                            }}
                            style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: '4px', width: '22px', height: '20px', cursor: 'pointer', fontWeight: 900, fontSize: '0.75rem', padding: 0, lineHeight: '20px', textAlign: 'center' }}
                          >&#10005;</button>
                        </span>
                      )}
                      </>
                      )}
                    </div>
                  ))})()}
                  </div>
                </div>
                </div>
              </div>
            )}
            {activeTab === 'videos' && (
              <div style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-lg)',
                padding: '3rem',
                minHeight: '400px',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.5rem'
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                  {videoUrl && (
                    <div id="video-container" ref={contenedorVideoRef} className="video-contenedor" style={{ position: 'relative', width: '100%', maxWidth: '900px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                      <div className="video-marco" style={{ position: 'relative', width: '100%' }}>
                      {fsActivo && (
                        <div style={{ position: 'absolute', bottom: '150px', left: '50%', transform: 'translateX(-50%)', zIndex: 50, display: 'flex', gap: '0.5rem' }}>
                          <button onClick={() => { const v = videoRef.current; if (v) { try { v.playbackRate = 1; } catch(_){} const p=v.play(); if(p&&p.catch) p.catch(()=>{}); } }} title="x1" style={{ background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '0.6rem 1rem', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}>x1</button>
                          <button onClick={() => { const v = videoRef.current; if (v) { try { v.playbackRate = 2; } catch(_){} const p=v.play(); if(p&&p.catch) p.catch(()=>{}); } }} title="x2" style={{ background: '#a855f7', color: '#fff', border: 'none', borderRadius: '6px', padding: '0.6rem 1rem', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}>x2</button>
                          <button onClick={() => { const v = videoRef.current; if (v) { try { v.playbackRate = 3; } catch(_){} const p=v.play(); if(p&&p.catch) p.catch(()=>{}); } }} title="x3" style={{ background: '#eab308', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '0.6rem 1rem', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}>x3</button>
                        </div>
                      )}
                      <video
                        ref={videoRef}
                        src={videoUrl}
                        controls
                        controlsList="nofullscreen"
                        onTimeUpdate={(e) => setVideoCurrentTime(e.target.currentTime)}
                        style={{
                          display: 'block',
                          width: '100%',
                          height: 'auto',
                          borderRadius: '12px',
                          background: '#000000'
                        }}
                      />
                      <canvas
                        ref={trailCanvasRef}
                        className="overlay-fs"
                        onClick={(e) => {
                          if (!trackingMode) return;
                          const canvas = e.target;
                          const rect = canvas.getBoundingClientRect();
                          const x = e.clientX - rect.left;
                          const y = e.clientY - rect.top;
                          setTrackingMode(false);
                          startTracking(x, y);
                        }}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          height: '100%',
                          borderRadius: '12px',
                          cursor: trackingMode ? 'crosshair' : 'default',
                          pointerEvents: trackingMode ? 'auto' : 'none'
                        }}
                      />
                      <div className="contador-fs" style={{ position: 'absolute', bottom: '32px', left: '50px', zIndex: 10, display: 'flex', alignItems: 'center' }}>
                        <span style={{ color: '#94a3b8', fontWeight: 700, fontSize: '0.85rem', fontFamily: 'var(--font-mono)' }}>
                          {(() => {
                            const offset = offsetParaVideo(videoCurrentTime);
                            const adjusted = Math.max(0, Math.floor(videoCurrentTime - offset));
                            return Math.floor(adjusted / 60) + ':' + String(Math.floor(adjusted % 60)).padStart(2, '0');
                          })()}
                        </span>
                      </div>
                      <button
                        onClick={() => { if (videoRef.current) { videoRef.current.pause(); } setVideoUrl(null); setVideoFile(null); setVideoFileName(''); setAccionSeleccionada(null); setPreviewVideoUrl(null); }}
                        style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(239,68,68,0.85)', color: '#fff', border: 'none', borderRadius: '50%', width: '28px', height: '28px', cursor: 'pointer', fontWeight: 900, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1, zIndex: 10 }}
                      >×</button>
                      </div>
                      <div className="video-barra" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', order: -1, flexWrap: 'wrap', justifyContent: 'center' }}>
                      {videoTimeOffset === null && (
                        <button
                          onClick={() => {
                            if (videoRef.current) {
                              const t = videoRef.current.currentTime;
                              setVideoTimeOffset(t);
                              if (currentMatch && currentMatch.id) update(ref(db, `matches/${currentMatch.id}`), { videoTimeOffset: t }).catch(() => {});
                            }
                          }}
                          style={{
                            background: '#f97316',
                            color: '#ffffff',
                            fontWeight: 900,
                            fontSize: '0.85rem',
                            padding: '0.6rem 1rem',
                            borderRadius: '10px',
                            border: 'none',
                            cursor: 'pointer',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em'
                          }}
                        >
                          Sincroniza 1ª parte
                        </button>
                      )}
                      {videoTimeOffset !== null && (
                        <>
                          <span style={{ color: '#22c55e', fontWeight: 700, fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                            Offset: {Math.floor(videoTimeOffset / 60)}:{String(Math.floor(videoTimeOffset % 60)).padStart(2, '0')}
                          </span>
                          <button
                            onClick={() => { setVideoTimeOffset(null); if (currentMatch && currentMatch.id) update(ref(db, `matches/${currentMatch.id}`), { videoTimeOffset: null }).catch(() => {}); }}
                            style={{
                              background: '#ef4444',
                              color: '#ffffff',
                              fontWeight: 900,
                              fontSize: '0.85rem',
                              padding: '0.6rem 1rem',
                              borderRadius: '10px',
                              border: 'none',
                              cursor: 'pointer',
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em'
                            }}
                          >
                            Borrar sync 1ª
                          </button>
                        </>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginLeft: 'auto', order: 10 }}>
                          <button
                            onClick={() => {
                              const accionesConTiempo = actionLog.filter(e => e && e.time && e.type === 'accion' && !['1ª PARTE', '2ª PARTE', 'FIN', 'FIN 1ª PARTE', 'FIN 2ª PARTE', 'ON PROPIO', 'OFF PROPIO', 'ON RIVAL', 'OFF RIVAL'].includes(e.name));
                              if (!accionesConTiempo.length) { setCorteError('No hay acciones con tiempo'); return; }
                              const filas = [];
                              let numCorte = 0;
                              accionesConTiempo.forEach((e, i) => {
                                const parts = String(e.time).split(':').map(Number);
                                const secs = (parts[0] || 0) * 60 + (parts[1] || 0);
                                const videoSecs = Math.max(0, secs);
                                const duracion = 10;
                                numCorte++;
                                const accionIdx = actionLog.findIndex(a => a === e);
                                const fins = [];
                                for (let fi = accionIdx - 1; fi >= 0; fi--) {
                                  const prev = actionLog[fi];
                                  if (!prev) break;
                                  if (prev.type === 'finalizacion') { if (prev.name) fins.push(prev.name); continue; }
                                  if (prev.type === 'accion') break;
                                }
                                fins.reverse();
                                filas.push({
                                  id: Date.now() + i,
                                  concepto: fins.length ? fins.join(' - ') : e.name,
                                  accion: e.name,
                                  finalizacion: fins.join(' - '),
                                  finalizaciones: fins,
                                  inicio: videoSecs,
                                  fin: videoSecs + duracion,
                                  duracion: duracion,
                                  numCorte: numCorte,
                                  videoUrl: null
                                });
                              });
                              const ordenadas = filas
                                .sort((a, b) => a.inicio - b.inicio)
                                .map((f, i) => ({ ...f, numCorte: i + 1 }));
                              const cortes = [];
                              const duracionCortes = {};
                              const nombreCortes = {};
                              const accionCortes = {};
                              const iniciosUsados = new Set();
                              ordenadas.forEach(f => {
                                let ini = Math.round(Number(f.inicio) * 1000) / 1000;
                                while (iniciosUsados.has(ini)) ini = Math.round((ini + 0.04) * 1000) / 1000;
                                iniciosUsados.add(ini);
                                cortes.push(ini);
                                duracionCortes[String(ini)] = f.duracion;
                                nombreCortes[String(ini)] = f.concepto;
                                accionCortes[String(ini)] = f.accion;
                              });
                              const seg2 = (() => {
                                const m = actionLog.find(x => x && x.name === '2ª PARTE' && x.time);
                                if (!m) return null;
                                const p = String(m.time).split(':').map(Number);
                                return (p[0] || 0) * 60 + (p[1] || 0);
                              })();
                              const exportData = {
                                app: 'tratamiento-dibujos',
                                version: 8,
                                guardado: new Date().toISOString(),
                                videoTimeOffset,
                                videoTimeOffset2,
                                segundaParteDesde: seg2,
                                cortes: { cortes, duracionCortes, nombreCortes, accionCortes, cortesEditados: {} },
                                filas: ordenadas,
                                notasVoz: (() => {
                                  const notas = audiosVario.map((a, i) => {
                                    const audio = (a.url && !String(a.url).startsWith('blob:')) ? a.url : null;
                                    return {
                                      numero: i + 1,
                                      minuto: a.minuto || null,
                                      texto: a.texto || '',
                                      nota: a.texto || '',
                                      fecha: a.fecha || null,
                                      nombre: a.nombre || null,
                                      tipo: a.tipo || null,
                                      dataUrl: audio,
                                      audio
                                    };
                                  });
                                  return notas;
                                })(),
                                notas: (() => {
                                  const notas = audiosVario.map((a, i) => {
                                    const audio = (a.url && !String(a.url).startsWith('blob:')) ? a.url : null;
                                    return { numero: i + 1, minuto: a.minuto || null, texto: a.texto || '', nota: a.texto || '', fecha: a.fecha || null, nombre: a.nombre || null, tipo: a.tipo || null, dataUrl: audio, audio };
                                  });
                                  return notas;
                                })()
                              };
                              const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
                              const base = videoFileName || 'acciones';
                              const nombreArchivo = `${base.replace(/\.[^.]+$/, '')}_para_tratamiento_bd.json`;
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = nombreArchivo;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              setTimeout(() => URL.revokeObjectURL(url), 3000);
                              setCorteError('');
                            }}
                            style={{
                              background: '#0ea5e9',
                              color: '#ffffff',
                              fontWeight: 900,
                              fontSize: '0.85rem',
                              padding: '0.6rem 1rem',
                              borderRadius: '10px',
                              border: 'none',
                              cursor: 'pointer',
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em'
                            }}
                          >
                            Exportar base datos
                          </button>
                      </div>
                      {videoTimeOffset !== null && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                          {videoTimeOffset2 === null && (
                          <button
                            onClick={() => {
                              if (videoRef.current) {
                                const parte2 = actionLog.find(e => e && e.name === '2ª PARTE' && e.time);
                                if (parte2) {
                                  const parts = parte2.time.split(':').map(Number);
                                  const actionSecs = (parts[0] || 0) * 60 + (parts[1] || 0);
                                  const t = videoRef.current.currentTime;
                                  setVideoTimeOffset2(t - actionSecs);
                                  if (currentMatch && currentMatch.id) update(ref(db, `matches/${currentMatch.id}`), { videoTimeOffset2: t - actionSecs }).catch(() => {});
                                } else {
                                  setCorteError('Pulsa primero el botón 2ª PARTE en el cronómetro');
                                  setTimeout(() => setCorteError(''), 3000);
                                }
                              }
                            }}
                            style={{
                              background: '#f97316',
                              color: '#ffffff',
                              fontWeight: 900,
                              fontSize: '0.85rem',
                              padding: '0.6rem 1rem',
                              borderRadius: '10px',
                              border: 'none',
                              cursor: 'pointer',
                              textTransform: 'uppercase',
                              letterSpacing: '0.05em'
                            }}
                          >
                            Sincroniza 2ª parte
                          </button>
                          )}
                          {videoTimeOffset2 !== null && (
                            <>
                              <span style={{ color: '#22c55e', fontWeight: 700, fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                                Offset: {Math.floor(videoTimeOffset2 / 60)}:{String(Math.floor(videoTimeOffset2 % 60)).padStart(2, '0')}
                              </span>
                              <button
                                onClick={() => { setVideoTimeOffset2(null); if (currentMatch && currentMatch.id) update(ref(db, `matches/${currentMatch.id}`), { videoTimeOffset2: null }).catch(() => {}); }}
                                style={{
                                  background: '#ef4444',
                                  color: '#ffffff',
                                  fontWeight: 900,
                                  fontSize: '0.85rem',
                                  padding: '0.6rem 1rem',
                                  borderRadius: '10px',
                                  border: 'none',
                                  cursor: 'pointer',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.05em'
                                }}
                              >
                                Borrar sync 2ª
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                      <div className="video-barra-abajo" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <button
                        className="btn-saltar"
                        onClick={() => {
                          const v = videoRef.current;
                          if (!v) return;
                          v.currentTime = Math.max(0, v.currentTime - 5);
                        }}
                        style={{
                          background: '#0ea5e9',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.85rem',
                          padding: '0.6rem 1rem',
                          borderRadius: '10px',
                          border: 'none',
                          cursor: 'pointer',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em'
                        }}
                      >
                        −5 seg.
                      </button>
                      <button
                        className="btn-saltar"
                        onClick={() => {
                          const v = videoRef.current;
                          if (!v) return;
                          const dur = Number.isFinite(v.duration) ? v.duration : Infinity;
                          v.currentTime = Math.min(dur, v.currentTime + 5);
                        }}
                        style={{
                          background: '#0ea5e9',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.85rem',
                          padding: '0.6rem 1rem',
                          borderRadius: '10px',
                          border: 'none',
                          cursor: 'pointer',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em'
                        }}
                      >
                        +5 seg.
                      </button>
                      <button
                        className="btn-saltar"
                        onClick={() => {
                          const c = contenedorVideoRef.current;
                          if (!c) return;
                          if (document.fullscreenElement) {
                            document.exitFullscreen().catch(() => {});
                          } else if (c.requestFullscreen) {
                            c.requestFullscreen().catch(() => {});
                          }
                        }}
                        style={{
                          background: '#8b5cf6',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '0.85rem',
                          padding: '0.6rem 1rem',
                          borderRadius: '10px',
                          border: 'none',
                          cursor: 'pointer',
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em'
                        }}
                      >
                        {fsActivo ? 'Salir' : 'Full'}
                      </button>
                      </div>
                    </div>
                  )}

                  <select
                    value={filtroAccion}
                    onChange={(e) => { const isSelectingVarios = e.target.value === '__varios__'; const wasVarios = filtroAccion === '__varios__'; setFiltroAccion(e.target.value); if (isSelectingVarios && !wasVarios) { setVariosItems(prev => prev.length ? prev : ['v' + Date.now() + '_0']); } }}
                    style={{
                      padding: '0.4rem 0.8rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-card)',
                      color: '#ffffff',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    <option value="" style={{ color: '#ffffff' }}>Todas las acciones</option>
                    <option value="__varios__" style={{ color: '#ef4444' }}>VARIOS</option>
                    <option value="__notas__" style={{ color: '#eab308' }}>NOTAS</option>
                    {(() => {
                      const nombresAccion = [...new Set(actionLog.filter(e => e && e.time && e.type !== 'finalizacion' && !['1ª PARTE', '2ª PARTE', 'FIN', 'FIN 1ª PARTE', 'FIN 2ª PARTE', 'ON PROPIO', 'OFF PROPIO', 'ON RIVAL', 'OFF RIVAL', 'VARIOS'].includes(e.name)).map(e => e.name))];
                      const propias = nombresAccion.filter(n => !n.includes('RIVAL')).sort((a, b) => a.localeCompare(b, 'es'));
                      const rivales = nombresAccion.filter(n => n.includes('RIVAL')).sort((a, b) => a.localeCompare(b, 'es'));
                      return [...propias, ...rivales].map(name => (
                        <option key={name} value={name}>{name}</option>
                      ));
                    })()}
                  </select>
                  {!videoUrl && (
                    <label style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '0.4rem',
                      background: 'var(--bg-secondary)',
                      border: '1px dashed var(--border-subtle)',
                      borderRadius: '12px',
                      padding: '1.2rem 2rem',
                      cursor: 'pointer',
                      textAlign: 'center',
                      minWidth: '280px',
                      width: '100%',
                      maxWidth: '900px'
                    }}>
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => {
                          const file = e.target.files && e.target.files[0];
                          if (file) {
                            if (videoUrl) URL.revokeObjectURL(videoUrl);
                            if (previewVideoUrl) URL.revokeObjectURL(previewVideoUrl);
                            let safeFile = file;
                            try {
                              safeFile = new Blob([file], { type: file.type || 'video/mp4' });
                              try { safeFile.name = file.name; } catch (_) {}
                            } catch (err) {
                              console.warn('[vídeo] no se pudo crear Blob, uso File original', err);
                            }
                            setVideoFile(safeFile);
                            setVideoFileName(file.name);
                            setVideoUploaded(false);
                            comprobarCacheServidor(safeFile, file.name);
                            setVideoUrl(URL.createObjectURL(safeFile));
                            // Restaurar offsets guardados de esta sesión anterior.
                            // Si no hay guardados para este vídeo, se mantienen los
                            // offsets del partido (ya restaurados), de modo que solo
                            // haya que cargar el vídeo sin volver a sincronizar.
                            try {
                              const guardado = JSON.parse(localStorage.getItem('ft_video_offsets_' + file.name) || 'null');
                              if (guardado && (guardado.off1 != null || guardado.off2 != null)) {
                                if (guardado.off1 != null) setVideoTimeOffset(guardado.off1);
                                if (guardado.off2 != null) setVideoTimeOffset2(guardado.off2);
                              }
                            } catch (_) {}
                            setAccionSeleccionada(null);
                            setPreviewVideoUrl(null);
                            setPreviewNombres([]);
                            setCorteError('');
                          }
                        }}
                        style={{ display: 'none' }}
                      />
                      <span style={{ color: '#38bdf8', fontWeight: 800, fontSize: '0.95rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        {videoFileName ? 'Vídeo: ' + videoFileName : 'Seleccionar vídeo'}
                      </span>
                    </label>
                  )}
                  {!videoUrl && (videoTimeOffset !== null || videoTimeOffset2 !== null) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center', width: '100%', maxWidth: '900px' }}>
                      {videoTimeOffset !== null && (
                        <>
                          <span style={{ color: '#22c55e', fontWeight: 700, fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                            Offset 1ª: {Math.floor(videoTimeOffset / 60)}:{String(Math.floor(videoTimeOffset % 60)).padStart(2, '0')}
                          </span>
                          <button
                            onClick={() => { setVideoTimeOffset(null); if (currentMatch && currentMatch.id) update(ref(db, `matches/${currentMatch.id}`), { videoTimeOffset: null }).catch(() => {}); }}
                            style={{ background: '#ef4444', color: '#ffffff', fontWeight: 900, fontSize: '0.85rem', padding: '0.6rem 1rem', borderRadius: '10px', border: 'none', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                          >
                            Borrar sync 1ª
                          </button>
                        </>
                      )}
                      {videoTimeOffset2 !== null && (
                        <>
                          <span style={{ color: '#22c55e', fontWeight: 700, fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                            Offset 2ª: {Math.floor(videoTimeOffset2 / 60)}:{String(Math.floor(videoTimeOffset2 % 60)).padStart(2, '0')}
                          </span>
                          <button
                            onClick={() => { setVideoTimeOffset2(null); if (currentMatch && currentMatch.id) update(ref(db, `matches/${currentMatch.id}`), { videoTimeOffset2: null }).catch(() => {}); }}
                            style={{ background: '#ef4444', color: '#ffffff', fontWeight: 900, fontSize: '0.85rem', padding: '0.6rem 1rem', borderRadius: '10px', border: 'none', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                          >
                            Borrar sync 2ª
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {videoFile && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem', width: '100%', maxWidth: '900px', order: -1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                        <span style={{ color: '#94a3b8', fontWeight: 700, fontSize: '0.7rem', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>Servidor:</span>
                        <input
                          type="text"
                          placeholder="Auto: localhost:3001"
                          value={customServerUrl}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            setCustomServerUrl(v);
                            try { localStorage.setItem('ft_custom_server_url', v); } catch {}
                            checkServerStatus();
                          }}
                          style={{
                            flex: 1,
                            padding: '0.35rem 0.6rem',
                            borderRadius: '6px',
                            border: '1px solid var(--border-subtle)',
                            background: 'var(--bg-secondary)',
                            color: '#ffffff',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        />
                        <span style={{
                          color: servidorCortesDisponible === true ? '#22c55e' : conectandoServidor || servidorCortesDisponible === null ? '#94a3b8' : (videoFile && isBrowserCutSupported(videoFile)) ? '#22c55e' : '#ef4444',
                          fontWeight: 700,
                          fontSize: '0.7rem'
                        }}>
                          {servidorCortesDisponible === true ? (videoUploaded ? '● Conectado (vídeo ya en servidor)' : '● Conectado') : conectandoServidor ? '● Conectando…' : servidorCortesDisponible === null ? '● ...' : (videoFile && isBrowserCutSupported(videoFile)) ? '● Corte local (navegador)' : '● Sin servidor'}
                        </span>
                        <button
                          onClick={() => conectarServidor()}
                          disabled={conectandoServidor}
                          title={servidorCortesDisponible === false && videoFile && isBrowserCutSupported(videoFile) ? 'El corte funciona en el navegador sin servidor. Usa esto solo si quieres conectar un servidor externo.' : 'Reintentar conexión con el servidor de cortes'}
                          style={{ background: conectandoServidor ? '#475569' : '#0ea5e9', border: 'none', borderRadius: '6px', padding: '0.3rem 0.7rem', fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: '0.7rem', color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.04em', cursor: conectandoServidor ? 'default' : 'pointer', opacity: conectandoServidor ? 0.7 : 1 }}
                        >
                          {conectandoServidor ? 'Conectando…' : 'Conectar'}
                        </button>
                        {resolvedServerUrl && (
                          <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.6rem', fontFamily: 'var(--font-mono)' }}>
                            {resolvedServerUrl}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2rem' }}>
                  {/* Columna izquierda - Tabla de acciones (oculta) */}
                  <div style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem'
                  }}>
                    <div style={{
                      display: 'none',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      maxHeight: '500px',
                      overflowY: 'auto',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-lg)',
                      padding: '1rem'
                    }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '1rem', color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                      Acciones ({actionLog.filter(e => e && e.time && e.type !== 'finalizacion' && !['1ª PARTE', '2ª PARTE', 'FIN', 'FIN 1ª PARTE', 'FIN 2ª PARTE', 'ON PROPIO', 'OFF PROPIO', 'ON RIVAL', 'OFF RIVAL'].includes(e.name) && (filtroAccion === '' || filtroAccion === '__notas__' || e.name === filtroAccion)).length})
                    </span>
                    {actionLog.length === 0 && (
                      <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.85rem', textAlign: 'center' }}>
                        Sin acciones aún
                      </span>
                    )}
                    {(() => {
                      // Orden cronológico por hora (no por inserción): lo metido
                      // después, como el INICIO 1ª PARTE de las 00:00, va al comienzo.
                      const filas = [...actionLog].reverse().filter(e => !['ON PROPIO', 'OFF PROPIO', 'ON RIVAL', 'OFF RIVAL'].includes(e.name));
                      filas.sort((a, b) => {
                        const ta = a && a.time ? parseTime(a.time) : null;
                        const tb = b && b.time ? parseTime(b.time) : null;
                        if (ta == null && tb == null) return 0;
                        if (ta == null) return -1;
                        if (tb == null) return 1;
                        return tb - ta;
                      });
                      return filas.map((entry, idx) => (
                      <div key={`${entry.time || ''}_${entry.name || ''}_${idx}`} onClick={() => {
                        if (entry.time && entry.type !== 'finalizacion' && videoRef.current && videoUrl) {
                          const parts = String(entry.time).split(':').map(Number);
                          const secs = (parts[0] || 0) * 60 + (parts[1] || 0);
                          const offset = offsetParaPeriodo(periodoDeAccion(entry));
                          const videoSecs = Math.max(0, secs + offset);
                          videoRef.current.currentTime = videoSecs;
                          setAccionSeleccionada(entry);
                          setCorteInicio(Math.max(0, videoSecs - Math.floor(corteSegundos / 2)));
                          setCorteFin(videoSecs + Math.ceil(corteSegundos / 2));
                        }
                      }} style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: accionSeleccionada === entry ? 'var(--bg-primary)' : 'var(--bg-card)',
                        border: accionSeleccionada === entry ? '1px solid #38bdf8' : '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        padding: entry.type === 'finalizacion' ? '0.2rem 0.6rem' : '0.4rem 0.8rem',
                        cursor: entry.time && entry.type !== 'finalizacion' ? 'pointer' : 'default'
                      }}>
                        <span style={{ color: entry.name.includes('RIVAL') ? '#ef4444' : (entry.type === 'finalizacion' ? '#22c55e' : '#ffffff'), fontWeight: 700, fontSize: entry.type === 'finalizacion' ? '0.7rem' : '0.85rem', textTransform: 'uppercase' }}>
                          {entry.name}
                        </span>
                        {entry.type === 'finalizacion' ? (
                          <select
                            value=""
                            onChange={(ev) => {
                              const newFin = ev.target.value;
                              if (!newFin) return;
                              const reversedLog = [...actionLog].reverse();
                              const realIdx = actionLog.indexOf(entry);
                              const newEntry = { name: newFin, time: entry.time, type: 'finalizacion' };
                              const newLog = [...actionLog.slice(0, realIdx), newEntry, ...actionLog.slice(realIdx)];
                              setActionLog(newLog);
                              recomputeCountersFromLog(newLog);
                            }}
                            onClick={(ev) => ev.stopPropagation()}
                            style={{ background: '#f59e0b', color: '#000', border: 'none', borderRadius: '4px', width: '20px', height: '18px', cursor: 'pointer', fontWeight: 900, fontSize: '0.7rem', padding: 0, lineHeight: '18px', textAlign: 'center' }}
                          >
                            <option value="">+</option>
                            <option value="OCASION">OCASION</option>
                            <option value="FUERA">FUERA</option>
                            <option value="DESPEJE DEFENSA">DESPEJE DEFENSA</option>
                            <option value="DESPEJE PORTERO">DESPEJE PORTERO</option>
                            <option value="BLOCAJE">BLOCAJE</option>
                            <option value="SAQUE DE ESQUINA">SAQUE DE ESQUINA</option>
                            <option value="PENAL + GOL">PENAL + GOL</option>
                            <option value="PENAL + FUERA">PENAL + FUERA</option>
                            <option value="PENAL + GOL RIVAL">PENAL + GOL RIVAL</option>
                            <option value="GOL">GOL</option>
                            <option value="GOL RIVAL">GOL RIVAL</option>
                            <option value="INFRACCION">INFRACCION</option>
                          </select>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span style={{ fontFamily: 'var(--font-mono)', color: entry.name.includes('RIVAL') ? '#ef4444' : '#38bdf8', fontWeight: 900, fontSize: '0.9rem' }}>
                              {entry.time}
                            </span>
                            {entry.type === 'accion' && (
                              <select
                                value=""
                                onChange={(ev) => {
                                  const nuevo = ev.target.value;
                                  if (!nuevo || nuevo === entry.name) return;
                                  const idx = actionLog.findIndex(a => a === entry);
                                  if (idx < 0) return;
                                  const newLog = actionLog.map((a, i) => i === idx ? { ...a, name: nuevo } : a);
                                  setActionLog(newLog);
                                  recomputeCountersFromLog(newLog);
                                }}
                                onClick={(ev) => ev.stopPropagation()}
                                style={{ background: '#ffffff', color: '#000', border: 'none', borderRadius: '4px', width: '20px', height: '18px', cursor: 'pointer', fontWeight: 900, fontSize: '0.7rem', padding: 0, lineHeight: '18px', textAlign: 'center' }}
                              >
                                <option value="">A</option>
                                {ACCIONES_TOTALES.filter(a => a !== entry.name).map(a => (
                                  <option key={a} value={a}>{a}</option>
                                ))}
                              </select>
                            )}
                          </span>
                        )}
                      </div>
                    ))})()}
                    </div>
                    {/* Acciones seleccionadas por el filtro */}
                    {/* Notas de voz (todas) desde el desplegable de la hoja VÍDEOS */}
                    {filtroAccion === '__notas__' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '0.5rem', padding: '0.5rem', borderRadius: '8px', background: 'rgba(234, 179, 8, 0.08)', border: '1px solid rgba(234, 179, 8, 0.3)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ color: '#eab308', fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            {`NOTAS — ${audiosVario.length} ${audiosVario.length === 1 ? 'nota' : 'notas'}`}
                          </span>
                        </div>
                        {audiosVario.length === 0 ? (
                          <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.85rem', textAlign: 'center' }}>
                            Sin notas aún
                          </span>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            {audiosVario.map((a, i) => (
                              <NotaVozFila key={a.id || i} nota={a} numero={i + 1} onBorrar={borrarNotaVoz} onSeek={irAVideoANota} onChangeTexto={guardarTextoNota} onChangeMinuto={guardarMinutoNota} />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {filtroAccion && filtroAccion !== '__notas__' && (() => {
                      const excludedNames = ['1ª PARTE', '2ª PARTE', 'FIN', 'FIN 1ª PARTE', 'FIN 2ª PARTE'];
                      const allAccionesFiltradas = (filtroAccion === '__varios__'
                        ? actionLog.filter(e => e && e.time && e.type !== 'finalizacion' && !excludedNames.includes(e.name) && !['ON PROPIO', 'OFF PROPIO', 'ON RIVAL', 'OFF RIVAL'].includes(e.name))
                        : actionLog.filter(e => e && e.time && e.type !== 'finalizacion' && !excludedNames.includes(e.name) && e.name === filtroAccion && !['ON PROPIO', 'OFF PROPIO', 'ON RIVAL', 'OFF RIVAL'].includes(e.name))).sort((a, b) => {
                        const pa = String(a.time).split(':').map(Number);
                        const pb = String(b.time).split(':').map(Number);
                        return (pb[0] * 60 + pb[1]) - (pa[0] * 60 + pa[1]);
                      });
                      const accionesFiltradas = filtroAccion === '__varios__' ? variosItems.map(id => ({ __varioId: id })) : allAccionesFiltradas;
                      if (accionesFiltradas.length === 0 && filtroAccion !== '__varios__') return null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '0.5rem', padding: '0.5rem', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span style={{ color: filtroAccion === '__varios__' ? '#ef4444' : '#38bdf8', fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              {filtroAccion === '__varios__' ? 'VARIOS' : filtroAccion} — {accionesFiltradas.length} {accionesFiltradas.length === 1 ? 'acción' : 'acciones'}
                            </span>
                            {filtroAccion === '__varios__' && (
                              <button
                                onClick={() => setVariosItems(prev => [...prev, 'v' + Date.now() + '_' + prev.length])}
                                title="Añade otro corte VARIOS en la posición actual del vídeo"
                                style={{ background: '#0ea5e9', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '0.2rem 0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}
                              >
                                + Añadir vario
                              </button>
                            )}
                          </div>
                          {accionesFiltradas.map((e, idx) => {
                            const esVario = filtroAccion === '__varios__';
                            const actionKey = esVario ? e.__varioId : e.name + '_' + e.time;
                            const offset = esVario ? 0 : offsetParaPeriodo(periodoDeAccion(e));
                            const parts = String(e.time).split(':').map(Number);
                            const previewAccion = cortesGenerados.find(c => c.key === actionKey) || null;
                            let baseTime;
                            if (esVario) {
                              if (variosBaseTimes[actionKey] == null) {
                                baseTime = Math.max(0, Math.floor(videoCurrentTime) - 2);
                                setVariosBaseTimes(prev => Object.assign({}, prev, { [actionKey]: baseTime }));
                              } else {
                                baseTime = variosBaseTimes[actionKey];
                              }
                            } else {
                              baseTime = (parts[0] || 0) * 60 + (parts[1] || 0);
                            }
                            const ajuste = ajusteAcciones[actionKey] || 0;
                            const ajusteFin = ajusteAccionesFin[actionKey] || 0;
                            const secs = Math.floor(baseTime + ajuste);
                            const finSecs = secs + 5 + Math.floor(ajusteFin);
                            const mm = String(Math.floor(Math.max(0, secs) / 60)).padStart(2, '0');
                            const ss = String(Math.max(0, secs) % 60).padStart(2, '0');
                            const finMm = String(Math.floor(Math.max(0, finSecs) / 60)).padStart(2, '0');
                            const finSs = String(Math.max(0, finSecs) % 60).padStart(2, '0');
                            const aSegs = (txt) => {
                              const m = String(txt).match(/(\d{1,3})\s*:?\s*(\d{0,2})/);
                              if (!m) return null;
                              return Number(m[1] || 0) * 60 + Number(m[2] || 0);
                            };
                            const irAVideo = (seg) => {
                              const vid = videoPrincipal();
                              if (vid) vid.currentTime = Math.max(0, seg + offset);
                            };
                            const commitInicio = (txt) => {
                              const V = aSegs(txt);
                              if (V == null) return;
                              setAjusteAcciones(prev => Object.assign({}, prev, { [actionKey]: V - baseTime }));
                              irAVideo(V);
                            };
                            const commitFin = (txt) => {
                              const V = aSegs(txt);
                              if (V == null) return;
                              setAjusteAccionesFin(prev => Object.assign({}, prev, { [actionKey]: V - (secs + 5) }));
                              irAVideo(V);
                            };
                            const actionIdx = actionLog.findIndex(a => a === e);
                            let finalizacion = null;
                            const allFinalizaciones = [];
                            for (let fi = actionIdx - 1; fi >= 0; fi--) {
                              if (actionLog[fi].type === 'finalizacion') { if (!finalizacion) finalizacion = actionLog[fi]; allFinalizaciones.push(actionLog[fi]); }
                              if (actionLog[fi].type === 'accion') break;
                            }
                            return (
                            <React.Fragment key={idx}>
                            <div onClick={() => {
                              const vid = videoPrincipal();
                              if (vid) {
                                vid.currentTime = Math.max(0, secs + offset);
                              }
                            }} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.25rem 0.5rem', background: 'rgba(0,0,0,0.2)', borderRadius: '6px', cursor: 'pointer', gap: '0.5rem' }}>
                              <span style={{ color: '#94a3b8', fontWeight: 700, fontSize: '0.7rem', fontFamily: 'var(--font-mono)', minWidth: '20px' }}>{idx + 1}</span>
                              <span style={{ color: filtroAccion === '__varios__' ? '#ef4444' : '#ffffff', fontWeight: 600, fontSize: '0.8rem', flex: 1 }}>{filtroAccion === '__varios__' ? 'VARIOS ' + (idx + 1) : e.name}</span>
                              {filtroAccion !== '__varios__' && (
                                <select
                                  value=""
                                  onChange={(ev) => {
                                    const nuevo = ev.target.value;
                                    if (!nuevo || nuevo === e.name) return;
                                    const idx = actionLog.findIndex(a => a === e);
                                    if (idx < 0) return;
                                    const newLog = actionLog.map((a, i) => i === idx ? { ...a, name: nuevo } : a);
                                    setActionLog(newLog);
                                    recomputeCountersFromLog(newLog);
                                  }}
                                  onClick={(ev) => ev.stopPropagation()}
                                  style={{ background: '#ffffff', color: '#000', border: 'none', borderRadius: '4px', width: '20px', height: '18px', cursor: 'pointer', fontWeight: 900, fontSize: '0.7rem', padding: 0, lineHeight: '18px', textAlign: 'center' }}
                                >
                                  <option value="">A</option>
                                  {ACCIONES_TOTALES.filter(a => a !== e.name).map(a => (
                                    <option key={a} value={a}>{a}</option>
                                  ))}
                                </select>
                              )}
                              {finalizacion && filtroAccion !== '__varios__' && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                                  {allFinalizaciones.reverse().map((fi, fiIdx) => (
                                    <span key={fiIdx} style={{ color: '#f59e0b', fontWeight: 700, fontSize: '0.7rem', textTransform: 'uppercase' }}>({fi.name})</span>
                                  ))}
                                  <select
                                    value=""
                                    onChange={(ev) => {
                                      const newFin = ev.target.value;
                                      if (!newFin) return;
                                      const insertIdx = actionIdx;
                                      const newEntry = { name: newFin, time: e.time, type: 'finalizacion' };
                                      const newLog = [...actionLog.slice(0, insertIdx), newEntry, ...actionLog.slice(insertIdx)];
                                      setActionLog(newLog);
                                      recomputeCountersFromLog(newLog);
                                    }}
                                    onClick={(ev) => ev.stopPropagation()}
                                    style={{ background: '#f59e0b', color: '#000', border: 'none', borderRadius: '4px', width: '20px', height: '18px', cursor: 'pointer', fontWeight: 900, fontSize: '0.7rem', padding: 0, lineHeight: '18px', textAlign: 'center' }}
                                  >
                                    <option value="">+</option>
                                    <option value="OCASION">OCASION</option>
                                    <option value="FUERA">FUERA</option>
                                    <option value="DESPEJE DEFENSA">DESPEJE DEFENSA</option>
                                    <option value="DESPEJE PORTERO">DESPEJE PORTERO</option>
                                    <option value="BLOCAJE">BLOCAJE</option>
                                    <option value="SAQUE DE ESQUINA">SAQUE DE ESQUINA</option>
                                    <option value="PENAL + GOL">PENAL + GOL</option>
                                    <option value="PENAL + FUERA">PENAL + FUERA</option>
                                    <option value="PENAL + GOL RIVAL">PENAL + GOL RIVAL</option>
                                    <option value="GOL">GOL</option>
                                    <option value="GOL RIVAL">GOL RIVAL</option>
                                    <option value="INFRACCION">INFRACCION</option>
                                  </select>
                                </span>
                              )}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                <button onClick={(ev) => {
                                  ev.stopPropagation();
                                  setAjusteAcciones(prev => {
                                    const newVal = (prev[actionKey] || 0) - 1;
                                    const vidAjuste = videoPrincipal();
                                    if (vidAjuste && e.time) {
                                      const baseParts = String(e.time).split(':').map(Number);
                                      const baseSecs = (baseParts[0] || 0) * 60 + (baseParts[1] || 0);
                                      const offsetSecs = offsetParaPeriodo(periodoDeAccion(e));
                                      vidAjuste.currentTime = Math.max(0, Math.floor(baseTime + newVal) + offsetSecs);
                                    }
                                    return Object.assign({}, prev, { [actionKey]: newVal });
                                  });
                                }} style={{ background: '#1e293b', color: '#22c55e', border: '1px solid #334155', borderRadius: '4px', width: '20px', height: '20px', cursor: 'pointer', fontWeight: 700, fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>-</button>
                                <input
                                  type="text"
                                  defaultValue={mm + ':' + ss}
                                  key={'ini_' + actionKey + '_' + mm + ':' + ss}
                                  onClick={(ev) => ev.stopPropagation()}
                                  onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }}
                                  onBlur={(ev) => commitInicio(ev.target.value)}
                                  title="Inicio del corte (mm:ss). Escribe y pulsa Enter."
                                  style={{ width: '54px', background: '#0f172a', color: '#22c55e', border: '1px solid #334155', borderRadius: '4px', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.8rem', textAlign: 'center', padding: '1px 2px' }}
                                />
                                <button onClick={(ev) => {
                                  ev.stopPropagation();
                                  setAjusteAcciones(prev => {
                                    const newVal = (prev[actionKey] || 0) + 1;
                                    const vidAjuste = videoPrincipal();
                                    if (vidAjuste && e.time) {
                                      const baseParts = String(e.time).split(':').map(Number);
                                      const baseSecs = (baseParts[0] || 0) * 60 + (baseParts[1] || 0);
                                      const offsetSecs = offsetParaPeriodo(periodoDeAccion(e));
                                      vidAjuste.currentTime = Math.max(0, Math.floor(baseTime + newVal) + offsetSecs);
                                    }
                                    return Object.assign({}, prev, { [actionKey]: newVal });
                                  });
                                }} style={{ background: '#1e293b', color: '#22c55e', border: '1px solid #334155', borderRadius: '4px', width: '20px', height: '20px', cursor: 'pointer', fontWeight: 700, fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                <button onClick={(ev) => {
                                  ev.stopPropagation();
                                  setAjusteAccionesFin(prev => {
                                    const newVal = (prev[actionKey] || 0) - 1;
                                    const vidAjuste = videoPrincipal();
                                    if (vidAjuste && e.time) {
                                      const baseParts = String(e.time).split(':').map(Number);
                                      const baseSecs = (baseParts[0] || 0) * 60 + (baseParts[1] || 0);
                                      const offsetSecs = offsetParaPeriodo(periodoDeAccion(e));
                                      const inicioAjuste = ajusteAcciones[actionKey] || 0;
                                      vidAjuste.currentTime = Math.max(0, Math.floor(baseTime + inicioAjuste) + offsetSecs + 5 + newVal);
                                    }
                                    return Object.assign({}, prev, { [actionKey]: newVal });
                                  });
                                }} style={{ background: '#1e293b', color: '#ef4444', border: '1px solid #334155', borderRadius: '4px', width: '20px', height: '20px', cursor: 'pointer', fontWeight: 700, fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>-</button>
                                <input
                                  type="text"
                                  defaultValue={finMm + ':' + finSs}
                                  key={'fin_' + actionKey + '_' + finMm + ':' + finSs}
                                  onClick={(ev) => ev.stopPropagation()}
                                  onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }}
                                  onBlur={(ev) => commitFin(ev.target.value)}
                                  title="Fin del corte (mm:ss). Escribe y pulsa Enter."
                                  style={{ width: '54px', background: '#0f172a', color: '#ef4444', border: '1px solid #334155', borderRadius: '4px', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.8rem', textAlign: 'center', padding: '1px 2px' }}
                                />
                                <button onClick={(ev) => {
                                  ev.stopPropagation();
                                  setAjusteAccionesFin(prev => {
                                    const newVal = (prev[actionKey] || 0) + 1;
                                    const vidAjuste = videoPrincipal();
                                    if (vidAjuste && e.time) {
                                      const baseParts = String(e.time).split(':').map(Number);
                                      const baseSecs = (baseParts[0] || 0) * 60 + (baseParts[1] || 0);
                                      const offsetSecs = offsetParaPeriodo(periodoDeAccion(e));
                                      const inicioAjuste = ajusteAcciones[actionKey] || 0;
                                      vidAjuste.currentTime = Math.max(0, Math.floor(baseTime + inicioAjuste) + offsetSecs + 5 + newVal);
                                    }
                                    return Object.assign({}, prev, { [actionKey]: newVal });
                                  });
                                }} style={{ background: '#1e293b', color: '#ef4444', border: '1px solid #334155', borderRadius: '4px', width: '20px', height: '20px', cursor: 'pointer', fontWeight: 700, fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                              </div>
                              <button type="button" onClick={(ev) => {
                                ev.stopPropagation();
                                if (!videoFile) { setCorteError('Selecciona primero el archivo de vídeo'); return; }
                                if (!servidorCortesDisponible && videoFile.size > 1024 * 1024 * 1024) {
                                  setCorteError('El vídeo supera 1 GB y el corte en navegador no tiene memoria suficiente. Inicia el servidor local (node server.js) o comprímelo en la pestaña de vídeo.');
                                  return;
                                }
                                const offsetSecs = esVario ? 0 : offsetParaPeriodo(periodoDeAccion(e));
                                const parts = String(e.time).split(':').map(Number);
                                const actionSecs = (parts[0] || 0) * 60 + (parts[1] || 0);
                                const ajusteInicio = ajusteAcciones[actionKey] || 0;
                                const ajusteFinVal = ajusteAccionesFin[actionKey] || 0;
                                const totalSecs = esVario
                                  ? Math.max(0, Math.floor(baseTime + ajusteInicio) + offsetSecs)
                                  : Math.max(0, actionSecs + offsetSecs - 2 + ajusteInicio);
                                const finSecs = totalSecs + 5 + ajusteFinVal;
                                const duracion = Math.max(1, finSecs - totalSecs);
                                const mm = String(Math.floor(totalSecs / 60)).padStart(2, '0');
                                const ss = String(totalSecs % 60).padStart(2, '0');
                                const adjustedTime = mm + ':' + ss;
                                setGenerandoAccion(actionKey);
                                setProgresoAccion(prev => ({ ...prev, [actionKey]: 0 }));
                                const trailSnapshot = trailPoints.map(p => ({ ...p }));
                                const videoTimeSnapshot = videoRef.current ? videoRef.current.currentTime : 0;
                                const videoTimeOffsetSnapshot = videoTimeOffset;
                                const videoName = filtroAccion === '__varios__' ? 'VARIOS ' + (idx + 1) : (() => { const sameName = accionesFiltradas.filter(a => a.name === e.name); const correlative = sameName.indexOf(e) + 1; return sameName.length > 1 ? e.name + ' ' + correlative : e.name; })();
                                const doCut = async () => {
                                  const tryServer = async () => {
                                    if (!videoUploaded) {
                                      await subirVideoAlServidor((f) => setProgresoAccion(prev => ({ ...prev, [actionKey]: Math.round(f * 40) })));
                                    }
                                    setProgresoAccion(prev => ({ ...prev, [actionKey]: 50 }));
                                    const resp = await fetch(SERVER_URL + '/api/cortar', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ cortes: [{ time: adjustedTime, name: videoName, duracion: String(duracion) }] })
                                    });
                                    setProgresoAccion(prev => ({ ...prev, [actionKey]: 90 }));
                                    if (!resp.ok) { const errData = await resp.json().catch(() => ({})); throw new Error(errData.error || 'Error en el servidor'); }
                                    return await resp.blob();
                                  };
                                  if (servidorCortesDisponible) {
                                    try {
                                      return await tryServer();
                                    } catch (serverErr) {
                                      console.warn('Servidor falló, reintentando...', serverErr.message);
                                      await new Promise(r => setTimeout(r, 2000));
                                      try {
                                        return await tryServer();
                                      } catch (serverErr2) {
                                        console.warn('Servidor no disponible, reintentando una vez más...', serverErr2.message);
                                        setServidorCortesDisponible(false);
                                        await new Promise(r => setTimeout(r, 3000));
                                        checkServerStatus();
                                        try {
                                          return await tryServer();
                                        } catch (serverErr3) {
                                          setServidorCortesDisponible(false);
                                        }
                                      }
                                    }
                                  }
                                  if (!isBrowserCutSupported(videoFile)) {
                                    setCorteError('Servidor no detectado, reintentando conexión...');
                                    checkServerStatus();
                                    await new Promise(r => setTimeout(r, 2000));
                                    try {
                                      return await tryServer();
                                    } catch (finalErr) {
                                      throw new Error('El archivo supera los 4 GB y el servidor de cortes no está disponible. Comprime el vídeo en la pestaña de vídeo o inicia el servidor con: node server.js');
                                    }
                                  }
                                  return await cutVideoSingle(videoFile, adjustedTime, duracion, videoName, (p) => {
                                    setProgresoAccion(prev => ({ ...prev, [actionKey]: Math.round(p * 100) }));
                                  });
                                };
                                doCut().then(blob => {
                                  console.log('[Corte] blob recibido:', blob.size, 'bytes, tipo:', blob.type);
                                  const testUrl = URL.createObjectURL(blob);
                                  const testVid = document.createElement('video');
                                  testVid.preload = 'auto';
                                  testVid.src = testUrl;
                                  testVid.onloadedmetadata = () => {
                                    console.log('[Corte] duración:', testVid.duration, 's, ancho:', testVid.videoWidth, 'alto:', testVid.videoHeight);
                                    URL.revokeObjectURL(testUrl);
                                  };
                                  testVid.onerror = () => { console.error('[Corte] Error al cargar vídeo para diagnóstico'); URL.revokeObjectURL(testUrl); };
                                  const anterior = cortesGenerados.find(c => c.key === actionKey);
                                  if (anterior && anterior.url) URL.revokeObjectURL(anterior.url);
                                  const url = URL.createObjectURL(blob);
                                  const trailDataCorte = { points: trailSnapshot, videoTimeOffset: videoTimeSnapshot, cutStartSecs: totalSecs, duration: duracion };
                                  setCortesGenerados(prev => [...prev.filter(c => c.key !== actionKey), { key: actionKey, name: videoName, url: url, blob: blob, trail: trailDataCorte }]);
                                  setTrailPointsPorCorte(prev => ({ ...prev, [actionKey]: trailDataCorte }));
                                  if (esVario) {
                                    const per = periodoParaVideo(totalSecs);
                                    const off = offsetParaPeriodo(per);
                                    const matchSec = Math.max(0, Math.floor(totalSecs - off));
                                    const tmm = String(Math.floor(matchSec / 60)).padStart(2, '0');
                                    const tss = String(matchSec % 60).padStart(2, '0');
                                    setActionLog(prev => [{ name: 'VARIOS', time: tmm + ':' + tss, type: 'accion', periodo: per, varioId: e.__varioId }, ...prev.filter(x => !(x && x.varioId === e.__varioId))]);
                                  }
                                                                 }).catch(err => { console.error('[Generar] error corte:', err); setCorteError(err.message || 'Error al generar el vídeo'); }).finally(() => { setGenerandoAccion(null); setProgresoAccion(prev => { const copy = Object.assign({}, prev); delete copy[actionKey]; return copy; }); });
                              }} title={'Generar corte de esta acción'} style={{ background: generandoAccion === actionKey ? `linear-gradient(90deg, #16a34a ${(progresoAccion[actionKey] || 0)}%, #eab308 ${(progresoAccion[actionKey] || 0)}%)` : '#eab308', color: '#000000', border: 'none', borderRadius: '4px', padding: '0.2rem 0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap', minWidth: '70px', textAlign: 'center' }}>{generandoAccion === actionKey ? (progresoAccion[actionKey] != null ? progresoAccion[actionKey] + '%' : '...') : 'Generar'}</button>
                              {esVario && <button onClick={(ev) => { ev.stopPropagation(); borrarCorte(actionKey); setVariosBaseTimes(prev => { const copy = Object.assign({}, prev); delete copy[actionKey]; return copy; }); setVariosItems(prev => prev.filter(id => id !== e.__varioId)); setActionLog(prev => prev.filter(x => !(x && x.varioId === e.__varioId))); setAccionSeleccionada(null); }} title={'Quitar este corte de VARIOS'} style={{ background: '#ef4444', color: '#fff', border: 'none', borderRadius: '4px', padding: '0.2rem 0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>&#10005;</button>}
                            </div>
                            {previewAccion && previewAccion.key === actionKey && (
                              <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'flex-start', gap: '0.5rem', marginTop: '0.3rem', paddingLeft: '0.5rem' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                  <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>{previewAccion.name}</span>
                                  <video
                                    src={previewAccion.url}
                                    controls
                                    style={{ display: 'block', width: '260px', borderRadius: '8px', background: '#000000' }}
                                  />
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '1.5rem' }}>
                                  <button onClick={() => descargarCorte(previewAccion)} style={{ background: '#22c55e', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '0.7rem 1.3rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', textTransform: 'uppercase' }}>Descargar</button>
                                  <button onClick={() => borrarCorte(actionKey)} style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '4px', padding: '0.7rem 1.3rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', textTransform: 'uppercase' }}>Borrar</button>
                                </div>
                              </div>
                            )}
                          </React.Fragment>
                          );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                  {accionSeleccionada && videoUrl && (
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '0.8rem', textTransform: 'uppercase' }}>
                        {accionSeleccionada.name} — {accionSeleccionada.time}
                      </span>
                      <video
                        ref={previewVideoRef}
                        src={videoUrl}
                        controls
                        onTimeUpdate={(e) => setVideoCurrentTime(e.target.currentTime)}
                        style={{
                          display: 'block',
                          width: '100%',
                          maxWidth: '800px',
                          borderRadius: '12px',
                          background: '#000000'
                        }}
                      />
                      <div style={{ width: '100%', maxWidth: '800px', display: 'flex', justifyContent: 'center' }}>
                        <span style={{ color: '#94a3b8', fontWeight: 700, fontSize: '0.9rem', fontFamily: 'var(--font-mono)', background: 'rgba(0,0,0,0.4)', padding: '0.2rem 0.8rem', borderRadius: '6px' }}>
                          {(() => {
                            const offset = offsetParaVideo(videoCurrentTime);
                            const adjusted = Math.max(0, Math.floor(videoCurrentTime - offset));
                            return Math.floor(adjusted / 60) + ':' + String(Math.floor(adjusted % 60)).padStart(2, '0');
                          })()}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          <button onClick={() => {
                            const v = Math.max(0, corteInicio - 1);
                            setCorteInicio(v);
                            if (previewVideoRef.current) previewVideoRef.current.currentTime = v;
                          }} style={{ background: '#f97316', color: '#fff', fontWeight: 900, fontSize: '0.8rem', padding: '0.3rem 0.6rem', borderRadius: '8px', border: 'none', cursor: 'pointer' }}>-</button>
                          <span style={{ color: '#64748b', fontWeight: 700, fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>
                            Inicio: {Math.floor(corteInicio / 60)}:{String(corteInicio % 60).padStart(2, '0')}
                          </span>
                          <button onClick={() => {
                            const v = corteInicio + 1;
                            setCorteInicio(v);
                            if (previewVideoRef.current) previewVideoRef.current.currentTime = v;
                          }} style={{ background: '#22c55e', color: '#fff', fontWeight: 900, fontSize: '0.8rem', padding: '0.3rem 0.6rem', borderRadius: '8px', border: 'none', cursor: 'pointer' }}>+</button>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          <button onClick={() => {
                            const v = Math.max(corteInicio + 1, corteFin - 1);
                            setCorteFin(v);
                          }} style={{ background: '#f97316', color: '#fff', fontWeight: 900, fontSize: '0.8rem', padding: '0.3rem 0.6rem', borderRadius: '8px', border: 'none', cursor: 'pointer' }}>-</button>
                          <span style={{ color: '#64748b', fontWeight: 700, fontSize: '0.75rem', fontFamily: 'var(--font-mono)' }}>
                            Fin: {Math.floor(corteFin / 60)}:{String(corteFin % 60).padStart(2, '0')}
                          </span>
                          <button onClick={() => {
                            setCorteFin(corteFin + 1);
                          }} style={{ background: '#22c55e', color: '#fff', fontWeight: 900, fontSize: '0.8rem', padding: '0.3rem 0.6rem', borderRadius: '8px', border: 'none', cursor: 'pointer' }}>+</button>
                        </div>
                      </div>
                    </div>
                  )}
                  {/* Columna derecha - Controles de vídeo */}
                  <div style={{
                    width: '100%',
                    maxWidth: '900px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '1.2rem'
                  }}>
                    {corteError && (
                      <span style={{ color: '#ef4444', fontWeight: 700, fontSize: '0.85rem', textAlign: 'center' }}>
                        {corteError}
                      </span>
                    )}
                    {servidorCortesDisponible === false && (
                      <span style={{ color: '#f59e0b', fontWeight: 700, fontSize: '0.8rem', textAlign: 'center', maxWidth: '100%' }}>
                        Sin servidor de cortes. Introduce la URL del servidor arriba para procesar vídeos grandes.
                      </span>
                    )}
                {cortandoTodos && (
                      <div style={{
                        width: '100%',
                        maxWidth: '300px',
                        height: '8px',
                        background: 'var(--bg-secondary)',
                        borderRadius: '4px',
                        overflow: 'hidden'
                      }}>
                        <div style={{
                          width: corteProgress > 0 ? `${corteProgress}%` : '40%',
                          height: '100%',
                          background: '#22c55e',
                          borderRadius: '4px',
                          animation: corteProgress > 0 ? 'none' : 'barraProgreso 1.2s ease-in-out infinite'
                        }} />
                      </div>
                    )}
                    {cortandoTodos && corteProgress > 0 && (
                      <span style={{ color: '#22c55e', fontWeight: 700, fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}>
                        Subiendo vídeo {corteProgress}%
                      </span>
                    )}
                  </div>
                </div>
                </div>
              </div>
            )}
            {activeTab === 'vario' && (
              <div style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-lg)',
                padding: '2rem',
                minHeight: '400px'
              }}>
                {audiosVario.length === 0 && !subiendoAudio ? (
                  <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
                    Aún no hay audios. Pulsa el botón <strong>NOTA VOZ</strong> (arriba) para grabar uno.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {subiendoAudio && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', background: 'var(--bg-secondary)', padding: '0.8rem 1rem', borderRadius: '8px' }}>
                        <span style={{ color: '#f59e0b', fontWeight: 700, fontSize: '0.85rem' }}>Subiendo nota a la nube…</span>
                      </div>
                    )}
                    {audiosVario.map((a, i) => (
                      <NotaVozFila key={a.id || i} nota={a} numero={i + 1} onBorrar={borrarNotaVoz} onSeek={irAVideoANota} onChangeTexto={guardarTextoNota} onChangeMinuto={guardarMinutoNota} />
                    ))}
                  </div>
                )}
              </div>
            )}
            {activeTab === 'finalizaciones' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
                  {/* Tres columnas a la misma altura */}
                  <div style={{ display: 'flex', gap: '2rem', alignItems: 'flex-start' }}>
                    {/* Columna izquierda */}
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
                      <button
                        onClick={() => { if (logAction('FUERA', 'finalizacion')) { setFueraCount(fueraCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>FUERA</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{fueraCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('BLOCAJE', 'finalizacion')) { setBlocajeCount(blocajeCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>BLOCAJE</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{blocajeCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('FINAL+BLOCA', 'finalizacion')) { setFinalBocaCount(finalBocaCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>FINAL+BLOCA</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{finalBocaCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('FINAL+DESP', 'finalizacion')) { setFinalDespCount(finalDespCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>FINAL+DESP</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{finalDespCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('FINAL+FUERA', 'finalizacion')) { setFinalFueraCount(finalFueraCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>FINAL+FUERA</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{finalFueraCount}</span>
                      </button>
                    </div>
                    {/* Columna central: OCASION + volver */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
                      <button
                        onClick={() => { if (logAction('OCASION', 'finalizacion')) setOcasionCount(ocasionCount + 1); }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#f97316', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>OCASION</span>
                        <span style={{ background: '#ffffff', color: '#f97316', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{ocasionCount}</span>
                      </button>
                      <button
                        onClick={() => {
                          if (actionLog.length === 0) return;
                          const removed = actionLog[0];
                          if (removed.name === 'GOL' || removed.name === 'PENAL + GOL') {
                            setGolesList(prev => prev.slice(0, -1));
                          }
                          if (removed.name === 'GOL RIVAL' || removed.name === 'PENAL + GOL RIVAL') {
                            setGolesRivalList(prev => prev.slice(0, -1));
                          }
                          const newLog = actionLog.slice(1);
                          setActionLog(newLog);
                          recomputeCountersFromLog(newLog);
                          volverDeFinalizaciones();
                        }}
                        title="Eliminar última acción cargada"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#eab308', color: '#000000', fontWeight: 900, fontSize: '2.6rem', lineHeight: '1', padding: '0.6rem 2rem', borderRadius: '12px', minWidth: 'fit-content', cursor: 'pointer', border: 'none', marginTop: '1.5rem' }}
                      >
                        <span>&#8629;</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('DESPEJE PORTERO', 'finalizacion')) { setDespejePorteroCount(despejePorteroCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>DESPEJE PORTERO</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{despejePorteroCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('DESPEJE DEFENSA', 'finalizacion')) { setDespejeDefensaCount(despejeDefensaCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>DESPEJE DEFENSA</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{despejeDefensaCount}</span>
                      </button>
                    </div>
                    {/* Columna derecha */}
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
                      <button
                        onClick={() => { if (logAction('GOL', 'finalizacion')) { setGolCount(prev => prev + 1); setGolesList(prev => [...prev, { name: '', tipo: '', name2: '', accion: lastAccionRef.current, team: 'home', periodo, minuto: Math.floor(timerSeconds / 60) }]); setActionLog(prev => { const golEntry = prev[0]; const rest = prev.slice(1); return [{ name: 'ORIGEN GOL', time: golEntry ? golEntry.time : formatTime(timerSeconds), type: 'origengol' }, golEntry, ...rest]; }); setLastGoalType('GOL'); setActiveTab('goles'); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>GOL</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{golCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('GOL RIVAL', 'finalizacion')) { setGolRivalCount(prev => prev + 1); setGolesRivalList(prev => [...prev, { accion: lastAccionRef.current, periodo, minuto: Math.floor(timerSeconds / 60) }]); setGolesList(prev => [...prev, { name: 'RIVAL', tipo: '', name2: '', accion: lastAccionRef.current, team: 'away', periodo, minuto: Math.floor(timerSeconds / 60) }]); setActionLog(prev => { const golEntry = prev[0]; const rest = prev.slice(1); return [{ name: 'ORIGEN GOL RIVAL', time: golEntry ? golEntry.time : formatTime(timerSeconds), type: 'origengol' }, golEntry, ...rest]; }); setLastGoalType('GOL RIVAL'); setActiveTab('goles'); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#ef4444', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>GOL RIVAL</span>
                        <span style={{ background: '#ffffff', color: '#ef4444', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{golRivalCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('PENAL + FUERA', 'finalizacion')) { setPenalCount(penalCount + 1); setPenalFueraCount(penalFueraCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>PENAL + FUERA</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{penalFueraCount}</span>
                      </button>
                      <button
                        onClick={() => { if (logAction('INFRACCION', 'finalizacion')) { setInfraccionCount(infraccionCount + 1); volverDeFinalizaciones(); } }}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', background: '#16a34a', color: '#ffffff', fontWeight: 900, fontSize: '0.95rem', padding: '0.8rem 1.5rem', borderRadius: '12px', minWidth: 'fit-content', textTransform: 'uppercase', letterSpacing: '0.05em' }}
                      >
                        <span>INFRACCION</span>
                        <span style={{ background: '#ffffff', color: '#16a34a', fontWeight: 900, fontSize: '1rem', padding: '0.2rem 0.7rem', borderRadius: '8px', minWidth: '30px', textAlign: 'center' }}>{infraccionCount}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {activeTab === 'goles' && (
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '1.4rem', color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center' }}>
                    GOLES
                  </span>
                  {(() => {
                    const currentMin = Math.floor(timerSeconds / 60);
                    const titulars = players.filter(p => p.status === 'titular').map(p => p.name).filter(Boolean);
                    const subs = (Array.isArray(sustituciones) ? sustituciones : []).filter(s => s && s.sale && s.entra);
                    const onField = [...titulars];
                    subs.sort((a, b) => (a.minuto || 0) - (b.minuto || 0)).forEach(s => {
                      if (s.minuto <= currentMin) {
                        const outIdx = onField.indexOf(s.sale);
                        if (outIdx !== -1) { onField.splice(outIdx, 1); }
                        if (!onField.includes(s.entra)) { onField.push(s.entra); }
                      }
                    });
                    const onFieldUp = [...new Set(onField.map(n => n.toUpperCase()))];
                    window.__onFieldPlayers = onFieldUp;
                    return null;
                  })()}
                  {/* TODOS LOS GOLES */}
                  <button
                    onClick={() => {
                      setGolesList(prev => [{ name: '', tipo: '', name2: '', accion: '', team: 'home', periodo, minuto: Math.floor(timerSeconds / 60) }, ...prev]);
                      setGolCount(prev => prev + 1);
                    }}
                    style={{ background: '#16a34a', color: '#ffffff', fontWeight: 700, fontSize: '0.75rem', padding: '0.4rem 1rem', borderRadius: 'var(--radius-full)', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer', border: 'none', alignSelf: 'center' }}
                  >
                    + AÑADIR GOL
                  </button>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {golesList.length === 0 && (
                      <span style={{ color: '#475569', fontSize: '0.8rem', fontStyle: 'italic' }}>Sin goles</span>
                    )}
                    {golesList.map((g, i) => {
                      const sorted = golesList.map((gg, idx) => ({ gg, idx })).sort((a, b) => {
                        const pa = a.gg.periodo || 0, pb = b.gg.periodo || 0;
                        if (pa !== pb) return pa - pb;
                        const ma = a.gg.minuto || 0, mb = b.gg.minuto || 0;
                        if (ma !== mb) return ma - mb;
                        return a.idx - b.idx;
                      });
                      const pos = sorted.findIndex(x => x.idx === i);
                      let sh = 0, sa = 0;
                      for (let k = 0; k <= pos; k++) {
                        const gg = sorted[k].gg;
                        const esRival = gg.team === 'away' || String(gg.name || '').toUpperCase() === 'RIVAL';
                        if (esRival) sa++; else sh++;
                      }
                      const marcador = sh + '-' + sa;
                      return (
                      <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                        <span style={{ color: (g.team === 'away' || String(g.name || '').toUpperCase() === 'RIVAL') ? '#ef4444' : '#ffffff', fontWeight: 900, fontSize: '0.9rem', minWidth: '36px', textAlign: 'center', marginTop: '1.5rem' }}>{marcador}</span>
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>GOLEADOR</span>
                          <select
                            value={g.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              const previa = golesList[i] || {};
                              const eraRival = String(previa.name || '').toUpperCase() === 'RIVAL' || previa.team === 'away';
                              const esRival = val === 'RIVAL';
                              setGolesList(prev => {
                                const updated = [...prev];
                                updated[i] = { ...updated[i], name: val, team: esRival ? 'away' : 'home' };
                                if (val && updated[i].tipo && updated[i].name2) { setActiveTab('acciones'); }
                                return updated;
                              });
                              // Simetría con el botón GOL RIVAL (que escribe en las dos
                              // listas): el marcador rival sale de golesRivalList.
                              if (esRival && !eraRival) {
                                setGolesRivalList(prev => [...prev, { accion: previa.accion || '', periodo: previa.periodo, minuto: previa.minuto }]);
                              }
                              if (!esRival && eraRival) {
                                setGolesRivalList(prev => {
                                  const idx = prev.findIndex(x => x && x.minuto === previa.minuto && x.periodo === previa.periodo);
                                  if (idx > 0) return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
                                  if (idx === 0) return prev.slice(1);
                                  return prev;
                                });
                              }
                            }}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: g.name === 'RIVAL' ? '#ef4444' : '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              padding: '0.4rem 0.6rem',
                              textTransform: 'uppercase',
                              cursor: 'pointer',
                              flex: 1
                            }}
                          >
                            <option value="">-</option>
                            {[...new Set([...(window.__onFieldPlayers || []), ...players.map(p => p && p.name).filter(Boolean).map(n => n.toUpperCase()), ...Object.keys(jugadoresData).map(n => n.toUpperCase())])].map(name => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                            <option value="RIVAL">RIVAL</option>
                        </select>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>ACCION</span>
                          <select
                            value={g.tipo}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGolesList(prev => {
                                const updated = [...prev];
                                updated[i] = { ...updated[i], tipo: val };
                                if (updated[i].name && val && updated[i].name2) { setActiveTab('acciones'); }
                                return updated;
                              });
                            }}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              padding: '0.4rem 0.6rem',
                              textTransform: 'uppercase',
                              cursor: 'pointer',
                              flex: 1
                            }}
                          >
                            <option value="">-</option>
                            <option value="PIE">PIE</option>
                            <option value="CABEZA">CABEZA</option>
                            <option value="PENAL">PENAL</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>ASISTENTE</span>
                          <select
                            value={g.name2}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGolesList(prev => {
                                const updated = [...prev];
                                updated[i] = { ...updated[i], name2: val };
                                if (updated[i].name && updated[i].tipo && val) { setActiveTab('acciones'); }
                                return updated;
                              });
                            }}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              padding: '0.4rem 0.6rem',
                              textTransform: 'uppercase',
                              cursor: 'pointer',
                              flex: 1
                            }}
                          >
                            <option value="">-</option>
                            {(() => {
                              const lista = asistentesDelGol(g, players, sustituciones, window.__onFieldPlayers || []);
                              // Si lo guardado no esta entre los del minuto del gol se anade
                              // igual, para que la seleccion no desaparezca del desplegable.
                              const fuera = (g.name2 && g.name2 !== 'SIN ASISTENCIA' && !lista.includes(g.name2)) ? [g.name2] : [];
                              return [...fuera, ...lista];
                            })().map(name => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                            <option value="SIN ASISTENCIA">SIN ASISTENCIA</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                          <span style={{ color: '#eab308', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>ORIGEN</span>
                          <select
                            value={g.accion || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGolesList(prev => {
                                const updated = [...prev];
                                updated[i] = { ...updated[i], accion: val };
                                return updated;
                              });
                              if (g.team === 'away') {
                                setGolesRivalList(prev => {
                                  const updated = [...prev];
                                  const rivalIdx = updated.findIndex(rg => rg.periodo === g.periodo && rg.minuto === g.minuto);
                                  if (rivalIdx !== -1) updated[rivalIdx] = { ...updated[rivalIdx], accion: val };
                                  return updated;
                                });
                              }
                            }}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#eab308',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              padding: '0.4rem 0.6rem',
                              textTransform: 'uppercase',
                              cursor: 'pointer',
                              flex: 1
                            }}
                          >
                            <option value="">-</option>
                            <option value="TIRO AREA">TIRO AREA</option>
                            <option value="TIRO DERECHA">TIRO DERECHA</option>
                            <option value="TIRO IZQUIERDA">TIRO IZQUIERDA</option>
                            <option value="TIRO FRONTAL">TIRO FRONTAL</option>
                            <option value="RIVAL TIRO AREA">RIVAL TIRO AREA</option>
                            <option value="RIVAL TIRO DERECHA">RIVAL TIRO DERECHA</option>
                            <option value="RIVAL TIRO IZQUIERDA">RIVAL TIRO IZQUIERDA</option>
                            <option value="RIVAL TIRO FRONTAL">RIVAL TIRO FRONTAL</option>
                            <option value="CENTRO DERECHA">CENTRO DERECHA</option>
                            <option value="CENTRO IZQUIERDA">CENTRO IZQUIERDA</option>
                            <option value="RIVAL CENTRO DERECHA">RIVAL CENTRO DERECHA</option>
                            <option value="RIVAL CENTRO IZQUIERDA">RIVAL CENTRO IZQUIERDA</option>
                            <option value="FALTA FRONTAL">FALTA FRONTAL</option>
                            <option value="FALTA DERECHA">FALTA DERECHA</option>
                            <option value="FALTA IZQUIERDA">FALTA IZQUIERDA</option>
                            <option value="RIVAL FALTA FRONTAL">RIVAL FALTA FRONTAL</option>
                            <option value="RIVAL FALTA DERECHA">RIVAL FALTA DERECHA</option>
                            <option value="RIVAL FALTA IZQUIERDA">RIVAL FALTA IZQUIERDA</option>
                            <option value="CORNER DERECHA">CORNER DERECHA</option>
                            <option value="CORNER IZQUIERDA">CORNER IZQUIERDA</option>
                            <option value="RIVAL CORNER DERECHA">RIVAL CORNER DERECHA</option>
                            <option value="RIVAL CORNER IZQUIERDA">RIVAL CORNER IZQUIERDA</option>
                            <option value="PENAL">PENAL</option>
                            <option value="ERROR PROPIO">ERROR PROPIO</option>
                            <option value="ERROR RIVAL">ERROR RIVAL</option>
                            <option value="PROPIA META">PROPIA META</option>
                            <option value="TRANSICION">TRANSICION</option>
                            <option value="ACCION INDIVIDUAL">ACCION INDIVIDUAL</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', minWidth: '36px' }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>MIN.</span>
                          <input
                            type="number"
                            min="0"
                            value={g.minuto != null ? g.minuto : ''}
                            onChange={(e) => {
                              setGolesList(prev => {
                                const updated = [...prev];
                                updated[i] = { ...updated[i], minuto: Number(e.target.value) };
                                return updated;
                              });
                            }}
                            placeholder="-"
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#ffffff',
                              fontWeight: 900,
                              fontSize: '0.9rem',
                              padding: '0.4rem 0.3rem',
                              textAlign: 'center',
                              width: '40px',
                              MozAppearance: 'textfield'
                            }}
                            className="no-spinner"
                          />
                        </div>
                        <button
                          onClick={() => {
                            if (g.team === 'away') {
                              setGolesRivalList(prev => {
                                const rivalIdx = prev.findIndex(rg => rg.periodo === g.periodo && rg.minuto === g.minuto);
                                if (rivalIdx !== -1) {
                                  return prev.filter((_, j) => j !== rivalIdx);
                                }
                                return prev;
                              });
                            }
                            setGolesList(prev => prev.filter((_, idx) => idx !== i));
                            setGolCount(prev => Math.max(0, prev - 1));
                          }}
                          style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '8px', fontWeight: 900, fontSize: '0.9rem', padding: '0.4rem 0.6rem', cursor: 'pointer', minWidth: '30px', textAlign: 'center' }}
                        >X</button>
                      </div>
                    ); })}
                  </div>
                </div>
              )}
              {activeTab === 'sustituciones' && (
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '2rem',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem'
                }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 900, fontSize: '1.4rem', color: '#22c55e', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'center' }}>
                    SUSTITUCIONES
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {(() => {
                        const onFieldForRow = (r) => {
                          const titulares = players.filter(p => p.status === 'titular').map(p => p.name).filter(Boolean);
                          const field = [...titulares];
                          for (let i = 0; i < r; i++) {
                            const s = sustituciones[i];
                            if (s && s.sale && s.entra) {
                              const outIdx = field.indexOf(s.sale);
                              if (outIdx !== -1) field.splice(outIdx, 1);
                              if (!field.includes(s.entra)) field.push(s.entra);
                            }
                          }
                          return field;
                        };
                        return [0, 1, 2, 3, 4].map(row => {
                        const onField = onFieldForRow(row);
                        return (
                      <div key={row} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', marginLeft: '14rem', justifyContent: 'flex-start', flexWrap: 'nowrap' }}>
                        <span style={{ color: '#ffffff', fontWeight: 900, fontSize: '1rem', minWidth: '24px', textAlign: 'center' }}>{row + 1}</span>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>SALE</span>
                          <select
                            value={sustituciones[row]?.sale || ''}
                            onChange={(e) => {
                              const sale = e.target.value;
                              if (!sale) return;
                              setSustituciones(prev => {
                                const next = [...prev];
                                next[row] = { ...(next[row] || {}), sale, minuto: Math.floor(timerSeconds / 60), periodo };
                                return next;
                              });
                            }}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              padding: '0.4rem 0.6rem',
                              textTransform: 'uppercase',
                              cursor: 'pointer'
                            }}
                          >
                            <option value="">-</option>
                            {onField.filter(name => !sustituciones.some((s, i) => i < row && s && s.sale === name)).map(name => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                          </select>
                        </div>
                        <span style={{ color: '#ffffff', fontWeight: 900, fontSize: '1rem' }}>X</span>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>ENTRA</span>
                          <select
                            value={sustituciones[row]?.entra || ''}
                            onChange={(e) => {
                              const entra = e.target.value;
                              if (!entra) return;
                              setSustituciones(prev => {
                                const next = [...prev];
                                next[row] = { ...(next[row] || {}), entra };
                                return next;
                              });
                            }}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#ffffff',
                              fontWeight: 700,
                              fontSize: '0.8rem',
                              padding: '0.4rem 0.6rem',
                              textTransform: 'uppercase',
                              cursor: 'pointer'
                            }}
                          >
                            <option value="">-</option>
                            {[...new Set(players.filter(p => p.status === 'suplente').map(p => p.name).filter(Boolean).filter(name => !sustituciones.some((s, i) => i !== row && s && s.entra === name)))].map(name => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                          </select>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', minWidth: '25px' }}>
                          <span style={{ color: '#64748b', fontWeight: 800, fontSize: '0.65rem', textTransform: 'uppercase', textAlign: 'center', marginBottom: '0.2rem' }}>MIN.</span>
                          <input
                            type="number"
                            min="0"
                            value={sustituciones[row]?.minuto != null ? sustituciones[row].minuto : ''}
                            onChange={(e) => {
                              setSustituciones(prev => {
                                const next = [...prev];
                                next[row] = { ...(next[row] || {}), minuto: Number(e.target.value) };
                                return next;
                              });
                            }}
                            placeholder="-"
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '8px',
                              color: '#ffffff',
                              fontWeight: 900,
                              fontSize: '0.9rem',
                              padding: '0.4rem 0.3rem',
                              textAlign: 'center',
                              width: '45px',
                              MozAppearance: 'textfield'
                            }}
                            className="no-spinner"
                          />
                        </div>
                        <button
                          onClick={() => setSustituciones(prev => {
                            const next = [...prev];
                            next[row] = {};
                            return next;
                          })}
                          style={{ background: '#ef4444', color: '#ffffff', border: 'none', borderRadius: '8px', fontWeight: 900, fontSize: '0.9rem', padding: '0.4rem 0.6rem', cursor: 'pointer', minWidth: '30px', textAlign: 'center' }}
                        >X</button>
                      </div>
                      );
                      });
                      })()}
                  </div>
                </div>
              )}
              {activeTab === 'datos' && (
                <div style={{
                  padding: '0',
                  minHeight: '400px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  background: '#ffffff',
                  borderRadius: '8px'
                }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexWrap: 'wrap',
                    gap: '0.4rem',
                    padding: '0.75rem',
                    background: '#f8fafc',
                    borderBottom: '1px solid var(--border-subtle)',
                    borderRadius: '8px 8px 0 0'
                  }}>
                    <span style={{ fontWeight: 800, fontSize: '0.8rem', color: '#0f172a', textTransform: 'uppercase', marginRight: '0.3rem' }}>PERIODO:</span>
                    {PERIODOS_DATOS.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setDatosPeriodo(p.id)}
                        style={{
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '6px',
                          padding: '0.3rem 0.6rem',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: '0.75rem',
                          textTransform: 'uppercase',
                          background: datosPeriodo === p.id ? '#0f172a' : '#ffffff',
                          color: datosPeriodo === p.id ? '#ffffff' : '#334155'
                        }}
                      >{p.label}</button>
                    ))}
                  </div>
                  {(() => {
                    const totalPosesion = timerSeconds;
                    const rivalPeriods = [];
                    let onRivalStart = null;
                    [...actionLog].reverse().forEach(entry => {
                      const secs = parseTime(entry.time);
                      if (entry.name === 'ON RIVAL') {
                        onRivalStart = { time: entry.time, secs };
                      } else if (entry.name === 'OFF RIVAL' && onRivalStart !== null) {
                        rivalPeriods.push({
                          start: onRivalStart.time,
                          end: entry.time,
                          secs: Math.max(0, secs - onRivalStart.secs)
                        });
                        onRivalStart = null;
                      }
                    });
                    const rivalPosesionSegundos = rivalPeriods.reduce((sum, p) => sum + p.secs, 0);
                    const pctOffRival = totalPosesion > 0 ? (rivalPosesionSegundos / totalPosesion) * 100 : 0;
                    const neutroPeriods = [];
                    let onNeutroStart = null;
                    [...actionLog].reverse().forEach(entry => {
                      const secs = parseTime(entry.time);
                      if (entry.name === 'ON NEUTRO' || entry.name === 'ON PROPIO') {
                        onNeutroStart = { time: entry.time, secs };
                      } else if ((entry.name === 'OFF NEUTRO' || entry.name === 'OFF PROPIO') && onNeutroStart !== null) {
                        neutroPeriods.push({
                          start: onNeutroStart.time,
                          end: entry.time,
                          secs: Math.max(0, secs - onNeutroStart.secs)
                        });
                        onNeutroStart = null;
                      }
                    });
                    const neutroPosesionSegundos = neutroPeriods.reduce((sum, p) => sum + p.secs, 0);
                    const pctOffNeutro = totalPosesion > 0 ? (neutroPosesionSegundos / totalPosesion) * 100 : 0;
                    const pctPropio = Math.max(0, 100 - pctOffRival - pctOffNeutro);
                    const fmt = (v) => (v % 1 === 0 ? v.toFixed(0) : v.toFixed(2));
                    return null;
                  })()}
                  {(() => {
                    const acciones = [
                      'TIRO AREA', 'TIRO DERECHA', 'TIRO IZQUIERDA', 'TIRO FRONTAL',
                      'FALTA DERECHA', 'FALTA IZQUIERDA', 'FALTA FRONTAL',
                      'CENTRO DERECHA', 'CENTRO IZQUIERDA',
                      'CORNER IZQUIERDA', 'CORNER DERECHA',
                      'RIVAL TIRO DERECHA', 'RIVAL TIRO AREA', 'RIVAL TIRO IZQUIERDA', 'RIVAL TIRO FRONTAL',
                      'RIVAL FALTA DERECHA', 'RIVAL FALTA IZQUIERDA', 'RIVAL FALTA FRONTAL',
                      'RIVAL CENTRO DERECHA', 'RIVAL CENTRO IZQUIERDA',
                      'RIVAL CORNER IZQUIERDA', 'RIVAL CORNER DERECHA',
                      'INICIO PROPIO', 'INICIO RIVAL',
                      'ON RIVAL', 'ON NEUTRO', 'ON PROPIO', 'OFF RIVAL', 'OFF NEUTRO', 'OFF PROPIO', 'PÉRDIDAS'
                    ];
                    const finalizaciones = [
                      'GOL',
                      'OCASION', 'FUERA', 'BLOCAJE', 'FINAL+BLOCA', 'FINAL+DESP', 'FINAL+FUERA',
                      'DESPEJE DEFENSA', 'DESPEJE PORTERO', 'SAQUE DE ESQUINA', 'GOL RIVAL',
                      'PENAL + FUERA', 'PENAL + GOL', 'PENAL + GOL RIVAL', 'INFRACCION'
                    ];
                    const matriz = {};
                    acciones.forEach(a => matriz[a] = {});
                    finalizaciones.forEach(f => acciones.forEach(a => matriz[a][f] = 0));
                    // Se filtra por periodo ANTES de cruzar acciones con finalizaciones,
                    // para que una acción de otro tramo no se sume a este.
                    const limites = limitesPartesDatos(construirPeriodos(actionLog), actionLog);
                    const logPeriodo = [...actionLog].reverse().filter(entry => entryEnPeriodoDatos(entry, datosPeriodo, limites));
                    let ultimaAccion = null;
                    logPeriodo.forEach(entry => {
                      if (entry.type === 'accion' && acciones.includes(entry.name)) {
                        ultimaAccion = entry.name;
                      } else if (entry.type === 'finalizacion' && finalizaciones.includes(entry.name) && ultimaAccion) {
                        matriz[ultimaAccion][entry.name] += 1;
                      }
                    });
                    const filas = acciones.filter(a => finalizaciones.some(f => matriz[a][f] > 0));
                    const cols = finalizaciones.filter(f => acciones.some(a => matriz[a][f] > 0)).sort((a, b) => (a === 'OCASION' ? -1 : b === 'OCASION' ? 1 : 0));
                    if (filas.length === 0) {
                      return (
                        <span style={{ color: '#64748b', fontWeight: 600, fontSize: '0.85rem', textAlign: 'center' }}>
                          {datosPeriodo === 'todos' ? 'Sin datos aún' : 'Sin datos en este periodo'}
                        </span>
                      );
                    }
                    return (
                      <div style={{ width: '100%', marginLeft: '0' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                          <thead>
                            <tr>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'left', color: '#9d174d', fontWeight: 800, textTransform: 'uppercase' }}>ACCION</th>
                              {cols.map((f, ci) => {
                                const renderVertical = (parts) => <>{parts.map((p, i) => <div key={i}>{p}</div>)}</>;
                                let vertical = null;
                                if (f.includes('+')) {
                                  const parts = f.split('+');
                                  vertical = [parts[0].trim(), '+', parts.slice(1).join('+').trim()];
                                } else if (f.includes(' ')) {
                                  vertical = f.split(' ');
                                }
                                return (<React.Fragment key={f}>
                                  <th key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: f === 'OCASION' ? '#eab308' : '#9d174d', fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', lineHeight: 1.1 }}>{vertical ? renderVertical(vertical) : f}</th>
                                  {ci === 0 && <th key="total" style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#39ff14', fontWeight: 900, textTransform: 'uppercase' }}>TOTAL</th>}
                                </React.Fragment>);
                              })}
                            </tr>
                          </thead>
                          <tbody>
                            {filas.filter(a => !a.includes('RIVAL')).map(a => (
                              <tr key={a}>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#166534', fontWeight: 700, whiteSpace: 'nowrap' }}>{a}</td>
                                {cols.map((f, ci) => (
                                  <React.Fragment key={f}>
                                    <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: f === 'OCASION' ? '#eab308' : '#000000', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900 }}>{matriz[a][f] > 0 ? matriz[a][f] : ''}</td>
                                    {ci === 0 && <td key="total" style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#39ff14', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900, background: 'rgba(56,189,248,0.08)' }}>{cols.reduce((sum, f) => sum + (f === 'OCASION' ? 0 : (matriz[a][f] || 0)), 0) || '-'}</td>}
                                  </React.Fragment>
                                ))}
                              </tr>
                            ))}
                            {filas.some(a => !a.includes('RIVAL')) && (
                              <tr>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', background: '#f97316', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL PROPIO</td>
                                {cols.map((f, ci) => (
                                  <React.Fragment key={f}>
                                    <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', background: '#f97316', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900 }}>{filas.filter(a => !a.includes('RIVAL')).reduce((sum, a) => sum + (matriz[a][f] || 0), 0) || ''}</td>
                                    {ci === 0 && <td key="total" style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', background: '#f97316', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900 }}>{filas.filter(a => !a.includes('RIVAL')).reduce((sum, a) => sum + cols.reduce((s, f) => s + (f === 'OCASION' ? 0 : (matriz[a][f] || 0)), 0), 0) || '-'}</td>}
                                  </React.Fragment>
                                ))}
                              </tr>
                            )}
                            {filas.filter(a => a.includes('RIVAL')).map(a => (
                              <tr key={a}>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#ef4444', fontWeight: 700, whiteSpace: 'nowrap' }}>{a.replace('RIVAL ', 'R. ')}</td>
                                {cols.map((f, ci) => (
                                  <React.Fragment key={f}>
                                    <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: f === 'OCASION' ? '#eab308' : '#ef4444', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900 }}>{matriz[a][f] > 0 ? matriz[a][f] : ''}</td>
                                    {ci === 0 && <td key="total" style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#39ff14', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900, background: 'rgba(56,189,248,0.08)' }}>{cols.reduce((sum, f) => sum + (f === 'OCASION' ? 0 : (matriz[a][f] || 0)), 0) || '-'}</td>}
                                  </React.Fragment>
                                ))}
                              </tr>
                            ))}
                            {filas.some(a => a.includes('RIVAL')) && (
                              <tr>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', color: '#000000', background: '#f97316', fontWeight: 900, whiteSpace: 'nowrap', textTransform: 'uppercase' }}>TOTAL RIVAL</td>
                                {cols.map((f, ci) => (
                                  <React.Fragment key={f}>
                                    <td key={f} style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', background: '#f97316', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900 }}>{filas.filter(a => a.includes('RIVAL')).reduce((sum, a) => sum + (matriz[a][f] || 0), 0) || ''}</td>
                                    {ci === 0 && <td key="total" style={{ border: '1px solid var(--border-subtle)', padding: '0.4rem 0.5rem', textAlign: 'center', color: '#000000', background: '#f97316', fontFamily: 'var(--font-mono)', fontSize: '1.0rem', fontWeight: 900 }}>{filas.filter(a => a.includes('RIVAL')).reduce((sum, a) => sum + cols.reduce((s, f) => s + (f === 'OCASION' ? 0 : (matriz[a][f] || 0)), 0), 0) || '-'}</td>}
                                  </React.Fragment>
                                ))}
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              )}
              {activeTab === 'posesion' && (() => {
                const parseTime = (str) => { const p = String(str).split(':').map(Number); return (p[0]||0)*60+(p[1]||0); };
                const log = actionLog || [];
                const pds = construirPeriodos(log);
                const teamInfo = (currentMatch?.homeTeam || '') + ' vs ' + (currentMatch?.awayTeam || '');
                const homeGl = Array.isArray(golesList) ? golesList : [];
                const awayGl = Array.isArray(golesRivalList) ? golesRivalList : [];
                const tfeGl = homeGl.filter(esGolPropio);
                const isHomeTfe = (currentMatch?.homeTeam || '').toUpperCase().includes('TENERIFE');
                const score = isHomeTfe ? ' (' + tfeGl.length + '-' + awayGl.length + ')' : ' (' + awayGl.length + '-' + tfeGl.length + ')';
                const rws = pds.map(p => {
                  const startTime = parseTime(p.start.time);
                  const endTime = p.end ? parseTime(p.end.time) : timerSeconds;
                  const periodoTotal = Math.max(1, endTime - startTime);
                  const entries = log.filter(e => e && e.time && (e.name === 'ON PROPIO' || e.name === 'OFF PROPIO' || e.name === 'ON RIVAL' || e.name === 'OFF RIVAL')).map(e => ({ ...e, secs: parseTime(e.time) })).filter(e => e.secs >= startTime && e.secs <= endTime).sort((a,b) => a.secs - b.secs);
                  let ownSecs = 0, rivalSecs = 0, onPropioStart = null, onRivalStart = null;
                  entries.forEach(e => {
                    if (e.name === 'ON PROPIO') { onPropioStart = e.secs; }
                    else if (e.name === 'OFF PROPIO' && onPropioStart !== null) { ownSecs += e.secs - onPropioStart; onPropioStart = null; }
                    else if (e.name === 'ON RIVAL') { onRivalStart = e.secs; }
                    else if (e.name === 'OFF RIVAL' && onRivalStart !== null) { rivalSecs += e.secs - onRivalStart; onRivalStart = null; }
                  });
                  if (onPropioStart !== null) ownSecs += endTime - onPropioStart;
                  if (onRivalStart !== null) rivalSecs += endTime - onRivalStart;
                  const ownPct = Math.round((ownSecs / periodoTotal) * 100);
                  const rivalPct = Math.round((rivalSecs / periodoTotal) * 100);
                  const neutroPct = Math.round(Math.max(0, periodoTotal - ownSecs - rivalSecs) / periodoTotal * 100);
                  return { label: p.start.name, ownPct, rivalPct, neutroPct, ownSecs, rivalSecs, periodoTotal };
                });
                let tOwn = 0, tRiv = 0, tDur = 0;
                rws.forEach(r => { tOwn += r.ownSecs; tRiv += r.rivalSecs; tDur += r.periodoTotal; });
                return (
                <div style={{ background: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)', padding: '2rem', minHeight: '400px', display: 'flex', flexDirection: 'column', gap: '1.5rem', alignItems: 'center' }}>
                  <div style={{ fontWeight: 800, fontSize: '1.1rem', color: (currentMatch?.matchday === 8 && String(currentMatch?.homeTeam || '').toUpperCase().includes('TENERIFE') && String(currentMatch?.awayTeam || '').toUpperCase().includes('VICTORIA')) ? '#8B4513' : '#000000', order: -1 }}>
                    JORNADA {currentMatch?.matchday || '?'} — {teamInfo}{score}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center', order: 1, width: '100%' }}>
                  <div style={{ display: 'flex', gap: '2rem', justifyContent: 'center', width: '100%', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#6d28d9' }}>
                        TIEMPO REAL JUGADO: {Math.floor(tDur / 60)}:{String(tDur % 60).padStart(2, '0')}
                      </div>
                      {rws.map((r, ri) => (
                        <div key={'tj' + ri} style={{ fontWeight: 700, fontSize: '0.95rem', color: '#6d28d9' }}>
                          {r.label}: {Math.floor(r.periodoTotal / 60)}:{String(r.periodoTotal % 60).padStart(2, '0')}
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#38bdf8' }}>
                        TIEMPO EFECTIVO PROPIO: {Math.floor(tOwn / 60)}:{String(tOwn % 60).padStart(2, '0')}
                      </div>
                      {rws.map((r, ri) => (
                        <div key={'te' + ri} style={{ fontWeight: 700, fontSize: '0.95rem', color: '#38bdf8' }}>
                          {r.label}: {Math.floor(r.ownSecs / 60)}:{String(r.ownSecs % 60).padStart(2, '0')}
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#ef4444' }}>
                        TIEMPO EFECTIVO RIVAL: {Math.floor(tRiv / 60)}:{String(tRiv % 60).padStart(2, '0')}
                      </div>
                      {rws.map((r, ri) => (
                        <div key={'tr' + ri} style={{ fontWeight: 700, fontSize: '0.95rem', color: '#ef4444' }}>
                          {r.label}: {Math.floor(r.rivalSecs / 60)}:{String(r.rivalSecs % 60).padStart(2, '0')}
                        </div>
                      ))}
                    </div>
                  </div>
                  </div>
                  {(() => {
                    const fmt = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
                    const filas = ['1ª PARTE', '2ª PARTE'].map(l => rws.find(r => r.label === l)).filter(Boolean);
                    const vals = filas.map(p => {
                      const real = p.periodoTotal;
                      const efec = p.ownSecs + p.rivalSecs;
                      return { label: p.label, real, efec, own: p.ownSecs, rival: p.rivalSecs, neutro: Math.max(0, real - efec) };
                    });
                    const totReal = vals.reduce((s, v) => s + v.real, 0);
                    const totEfec = vals.reduce((s, v) => s + v.efec, 0);
                    const totOwn = vals.reduce((s, v) => s + v.own, 0);
                    const totRival = vals.reduce((s, v) => s + v.rival, 0);
                    const calcIntervalosPeriodo = (pObj) => {
                      const ini = parseTime(pObj.start.time);
                      const fin = pObj.end ? parseTime(pObj.end.time) : timerSeconds;
                      const evs = log.filter(e => e && e.time && (e.name === 'ON PROPIO' || e.name === 'OFF PROPIO' || e.name === 'ON RIVAL' || e.name === 'OFF RIVAL')).map(e => ({ ...e, secs: parseTime(e.time) })).filter(e => e.secs >= ini && e.secs <= fin).sort((a, b) => a.secs - b.secs);
                      let ownStart = null, rivStart = null; const ownInt = [], rivInt = [];
                      evs.forEach(e => {
                        if (e.name === 'ON PROPIO') ownStart = e.secs;
                        else if (e.name === 'OFF PROPIO' && ownStart !== null) { ownInt.push([ownStart, e.secs]); ownStart = null; }
                        else if (e.name === 'ON RIVAL') rivStart = e.secs;
                        else if (e.name === 'OFF RIVAL' && rivStart !== null) { rivInt.push([rivStart, e.secs]); rivStart = null; }
                      });
                      if (ownStart !== null) ownInt.push([ownStart, fin]);
                      if (rivStart !== null) rivInt.push([rivStart, fin]);
                      return { ini, fin, ownInt, rivInt };
                    };
                    const solape = (intervals, bIni, bFin) => { let s = 0; intervals.forEach(([a, b]) => { s += Math.max(0, Math.min(b, bFin) - Math.max(a, bIni)); }); return s; };
                    const rows = [];
                    if (vals.length > 0) {
                      const p1 = pds.find(p => p.start.name === '1ª PARTE');
                      const mkBloque = (label, iniAbs, finAbs, ints) => {
                        const f = Math.min(finAbs, ints.fin);
                        const i0 = Math.max(iniAbs, ints.ini);
                        const o = solape(ints.ownInt, i0, f);
                        const r = solape(ints.rivInt, i0, f);
                        const real = Math.max(0, f - i0);
                        const efec = o + r;
                        return { label, real, efec, own: o, rival: r, neutro: Math.max(0, real - efec), total: false, sub: true };
                      };
                      rows.push({ ...vals[0], total: false });
                      if (p1) {
                        const ints1 = calcIntervalosPeriodo(p1);
                        const s1 = ints1.ini;
                        rows.push(mkBloque('0-15 min.', s1, s1 + 900, ints1));
                        rows.push(mkBloque('15-30 min.', s1 + 900, s1 + 1800, ints1));
                        rows.push(mkBloque('30-45 min.', s1 + 1800, ints1.fin, ints1));
                      }
                      if (vals.length > 1) {
                        rows.push({ ...vals[1], total: false });
                        const p2 = pds.find(p => p.start.name === '2ª PARTE');
                        if (p2) {
                          const ints2 = calcIntervalosPeriodo(p2);
                          const s2 = ints2.ini;
                          rows.push(mkBloque('45-60 min.', s2, s2 + 900, ints2));
                          rows.push(mkBloque('60-75 min.', s2 + 900, s2 + 1800, ints2));
                          rows.push(mkBloque('75-90 min.', s2 + 1800, ints2.fin, ints2));
                        }
                      }
                    }
                    rows.push({ label: 'TOTAL', real: totReal, efec: totEfec, own: totOwn, rival: totRival, neutro: Math.max(0, totReal - totEfec), total: true });
                    return (
                      <div style={{ width: '100%' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'rgba(56,189,248,0.1)' }}>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#000000', minWidth: '9rem' }}>Periodo</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#6d28d9' }}>Tiempo real</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#22c55e' }}>Tiempo efectivo</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#f59e0b' }}>Tiempo neutro</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#38bdf8' }}>Posesion propia</th>
                              <th style={{ border: '1px solid var(--border-subtle)', padding: '0.5rem 0.8rem', textAlign: 'center', fontWeight: 800, fontSize: '0.85rem', textTransform: 'uppercase', color: '#ef4444' }}>Posesion rival</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((r, i) => (
                              <tr key={i} style={r.total ? { background: 'rgba(251,191,36,0.15)' } : r.sub ? { background: 'rgba(34,197,94,0.08)' } : {}}>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: r.sub ? '0.3rem 0.8rem 0.3rem 1.6rem' : '0.5rem 0.8rem', textAlign: 'center', color: '#000000', fontWeight: r.total ? 900 : r.sub ? 600 : 700, fontSize: r.sub ? '0.9rem' : '0.9rem', fontStyle: r.sub ? 'italic' : 'normal' }}>{r.label}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: r.sub ? '0.3rem 0.8rem' : '0.5rem 0.8rem', textAlign: 'center', color: '#6d28d9', fontWeight: r.total ? 900 : r.sub ? 600 : 700, fontSize: r.sub ? '0.9rem' : '0.9rem', fontFamily: 'var(--font-mono)', fontStyle: r.sub ? 'italic' : 'normal' }}>{r.sub ? '' : fmt(r.real)}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: r.sub ? '0.3rem 0.8rem' : '0.5rem 0.8rem', textAlign: 'center', color: '#22c55e', fontWeight: r.total ? 900 : r.sub ? 600 : 700, fontSize: r.sub ? '0.9rem' : '0.9rem', fontFamily: 'var(--font-mono)', fontStyle: r.sub ? 'italic' : 'normal' }}>{r.sub ? '' : fmt(r.efec) + (r.real > 0 ? ` (${Math.round((r.efec / r.real) * 100)}%)` : '')}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: r.sub ? '0.3rem 0.8rem' : '0.5rem 0.8rem', textAlign: 'center', color: '#f59e0b', fontWeight: r.total ? 900 : r.sub ? 600 : 700, fontSize: r.sub ? '0.9rem' : '0.9rem', fontFamily: 'var(--font-mono)', fontStyle: r.sub ? 'italic' : 'normal' }}>{r.sub ? '' : fmt(r.neutro) + (r.real > 0 ? ` (${Math.round((r.neutro / r.real) * 100)}%)` : '')}</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: r.sub ? '0.3rem 0.8rem' : '0.5rem 0.8rem', textAlign: 'center', color: '#000000', fontWeight: r.total ? 900 : r.sub ? 600 : 700, fontSize: r.sub ? '0.9rem' : '0.9rem', fontFamily: 'var(--font-mono)', fontStyle: r.sub ? 'italic' : 'normal' }}>{r.efec > 0 ? Math.round((r.own / r.efec) * 100) : 0}%</td>
                                <td style={{ border: '1px solid var(--border-subtle)', padding: r.sub ? '0.3rem 0.8rem' : '0.5rem 0.8rem', textAlign: 'center', color: '#000000', fontWeight: r.total ? 900 : r.sub ? 600 : 700, fontSize: r.sub ? '0.9rem' : '0.9rem', fontFamily: 'var(--font-mono)', fontStyle: r.sub ? 'italic' : 'normal' }}>{r.efec > 0 ? Math.round((r.rival / r.efec) * 100) : 0}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
                );
              })()}
                  {activeTab === 'alineacion' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', width: '100%', position: 'relative' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.6rem', position: 'absolute', top: 0, right: 0, zIndex: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                    <button
                      onClick={async () => {
                        if (!alineacionRef.current) return;
                        alineacionRef.current.classList.add('exportando');
                        const el = alineacionRef.current;
                        try {
                          const canvas = await html2canvas(el, { backgroundColor: '#0b0f19', scale: 2, useCORS: true });
                          const link = document.createElement('a');
                          link.download = `alineacion_J${currentMatch?.matchday || '?'}_${currentMatch?.homeTeam || ''}_vs_${currentMatch?.awayTeam || ''}.jpg`;
                          link.href = canvas.toDataURL('image/jpeg', 0.95);
                          link.click();
                        } catch (err) {
                          console.error('Error exportando imagen:', err);
                        } finally {
                          alineacionRef.current.classList.remove('exportando');
                        }
                      }}
                      title="Exportar alineación en JPG"
                      style={{
                        background: '#22c55e',
                        color: '#000',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '0.3rem 0.6rem',
                        cursor: 'pointer',
                        fontWeight: 700,
                        fontSize: '1.1rem',
                        textTransform: 'uppercase'
                      }}
                    >
                      ↓
                    </button>
                  </div>
                  </div>
                  {/* === MAPA DE CAMPO === */}
                  <div ref={alineacionRef} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', width: '100%', overflow: 'visible' }}>
                  <div style={{ textAlign: 'center', color: '#ffffff', fontWeight: 900, fontSize: '1.4rem', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                    JORNADA {currentMatch?.matchday || '?'} — {currentMatch?.homeTeam || ''} <span style={{ textTransform: 'lowercase' }}>vs</span> {currentMatch?.awayTeam || ''}
                  </div>
                  {(() => {
                    const titulares = players.map((p, idx) => ({ ...p, idx })).filter(p => p.name && p.status === 'titular');
                    const suplentes = players.map((p, idx) => ({ ...p, idx })).filter(p => p.name && p.status === 'suplente');
                    const noConvocados = players.map((p, idx) => ({ ...p, idx })).filter(p => p.name && p.status === 'no convocado');
                    const lesionados = players.map((p, idx) => ({ ...p, idx })).filter(p => p.name && p.status === 'lesion');
                    const divisionHonor = players.map((p, idx) => ({ ...p, idx })).filter(p => p.name && p.status === 'division honor');
                    const tenerifeC = players.map((p, idx) => ({ ...p, idx })).filter(p => p.name && p.status === 'tenerife c');
                    const handleDragStart = (e, idx) => {
                      nativeDragRef.current = true;
                      e.dataTransfer.setData('text/plain', String(idx));
                      e.dataTransfer.effectAllowed = 'move';
                    };
                    const handleFieldDrop = (e) => {
                      e.preventDefault();
                      nativeDragRef.current = false;
                      const raw = e.dataTransfer.getData('text/plain');
                      if (raw.startsWith('free:')) {
                        const n = raw.slice(5);
                        const rect = campoRef.current?.getBoundingClientRect();
                        if (!rect) return;
                        const x = ((e.clientX - rect.left) / rect.width) * 100;
                        const y = ((e.clientY - rect.top) / rect.height) * 100;
                        const nx = Math.max(6, Math.min(94, x));
                        const ny = Math.max(6, Math.min(94, y));
                        setPlayers(prev => {
                          let copy = [...prev];
                          let emptyIdx = copy.findIndex(q => !q.name);
                          if (emptyIdx === -1) {
                            copy = [...copy, { name: '', status: '-' }];
                            emptyIdx = copy.length - 1;
                          }
                          copy[emptyIdx] = { ...copy[emptyIdx], name: n, status: 'titular', mapX: nx, mapY: ny };
                          return copy;
                        });
                        return;
                      }
                      const idx = raw !== '' ? parseInt(raw, 10) : NaN;
                      if (Number.isNaN(idx) || idx < 0 || idx >= players.length) return;
                      const rect = campoRef.current?.getBoundingClientRect();
                      if (!rect) return;
                      const x = ((e.clientX - rect.left) / rect.width) * 100;
                      const y = ((e.clientY - rect.top) / rect.height) * 100;
                      const nx = Math.max(6, Math.min(94, x));
                      const ny = Math.max(6, Math.min(94, y));
                      setPlayers(prev => {
                        const copy = [...prev];
                        const cur = copy[idx];
                        if (!cur || !cur.name) return prev;
                        if (cur.status === 'titular' && titulares.length <= 11) {
                          copy[idx] = { ...cur, mapX: nx, mapY: ny };
                          return copy;
                        }
                        if (titulares.filter(t => t.idx !== idx).length >= 11) {
                          copy[idx] = { ...cur, status: 'suplente' };
                          return copy;
                        }
                        copy[idx] = { ...cur, status: 'titular', mapX: nx, mapY: ny };
                        return copy;
                      });
                    };
                    const handleZoneDrop = (e, targetStatus) => {
                      e.preventDefault();
                      e.stopPropagation();
                      nativeDragRef.current = false;
                      const raw = e.dataTransfer.getData('text/plain');
                      if (!raw) return;
                      if (raw.startsWith('free:')) {
                        const n = raw.slice(5);
                        if (targetStatus === 'titular' && titulares.length >= 11) {
                          // si campo lleno, manda a suplente
                          targetStatus = 'suplente';
                        }
                        setPlayers(prev => {
                          let copy = [...prev];
                          let emptyIdx = copy.findIndex(q => !q.name);
                          if (emptyIdx === -1) {
                            copy = [...copy, { name: '', status: '-' }];
                            emptyIdx = copy.length - 1;
                          }
                          copy[emptyIdx] = { ...copy[emptyIdx], name: n, status: targetStatus };
                          if (targetStatus === 'titular') {
                            const rect = campoRef.current?.getBoundingClientRect();
                            let nx = 50, ny = 50;
                            if (rect) {
                              nx = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100));
                              ny = Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100));
                            }
                            copy[emptyIdx].mapX = nx;
                            copy[emptyIdx].mapY = ny;
                          }
                          return copy;
                        });
                        return;
                      }
                      const idx = parseInt(raw, 10);
                      if (Number.isNaN(idx) || idx < 0 || idx >= players.length) return;
                      if (targetStatus === 'titular') {
                        const rect = campoRef.current?.getBoundingClientRect();
                        let nx = 50, ny = 50;
                        if (rect) {
                          nx = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100));
                          ny = Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100));
                        }
                        setPlayers(prev => {
                          const copy = [...prev];
                          const cur = copy[idx];
                          if (!cur || !cur.name) return prev;
                          if (titulares.filter(t => t.idx !== idx).length >= 11) {
                            copy[idx] = { ...cur, status: 'suplente' };
                            return copy;
                          }
                          copy[idx] = { ...cur, status: 'titular', mapX: nx, mapY: ny };
                          return copy;
                        });
                        return;
                      }
                      setPlayers(prev => {
                        const copy = [...prev];
                        const cur = copy[idx];
                        if (!cur || !cur.name) return prev;
                        // Al caer en un cajetin se queda ahi: fuera del campo,
                        // sin posicion en el mapa.
                        copy[idx] = { ...cur, status: targetStatus, mapX: undefined, mapY: undefined };
                        return copy;
                      });
                    };
                    const handleBenchDrop = (e) => handleZoneDrop(e, 'suplente');
                    const removePlayer = (realIdx) => {
                      if (realIdx == null) return;
                      if (fotoSel === realIdx) setFotoSel(null);
                      setPlayers(prev => {
                        const copy = [...prev];
                        const cur = copy[realIdx];
                        if (!cur || !cur.name) return prev;
                        copy[realIdx] = { ...cur, status: '-', mapX: undefined, mapY: undefined };
                        return copy;
                      });
                    };
                    const XBtn = ({ idx }) => (
                      <button
                        type="button"
                        className="no-export"
                        onClick={(e) => { e.stopPropagation(); e.preventDefault(); removePlayer(idx); }}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        title="Quitar (volver a posición original)"
                        style={{
                          position: 'absolute',
                          top: -5,
                          right: -5,
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: '2px solid #ef4444',
                          background: '#0f172a',
                          color: '#ef4444',
                          fontWeight: 900,
                          fontSize: 12,
                          lineHeight: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          zIndex: 6,
                          padding: 0
                        }}
                      >×</button>
                    );
                    const circulo = (p, size = 56, extraStyle = {}) => {
                      const foto = fotoDeJugador(p.name);
                      return (
                        <div
                          key={p.idx ?? p.name}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: size + 24, flexShrink: 0 }}
                        >
                        <div
                          draggable={!!p.name && p.status !== 'no convocado'}
                          onDragStart={(e) => handleDragStart(e, p.idx)}
                          onDragEnd={() => { nativeDragRef.current = false; setDraggingMapIdx(null); }}
                          onClick={(e) => clickFoto(e, p.idx)}
                          onMouseDown={(e) => {
                            if (!p.name || p.status === 'no convocado') return;
                            e.stopPropagation();
                            dragMovedRefGlobal.current = false;
                            const rect = campoRef.current?.getBoundingClientRect();
                            if (rect) {
                              const nx = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100));
                              const ny = Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100));
                              setPlayers(prev => {
                                const copy = [...prev];
                                copy[p.idx] = { ...copy[p.idx], mapX: nx, mapY: ny };
                                return copy;
                              });
                            }
                            setDraggingMapIdx(p.idx);
                          }}
                          onTouchStart={(e) => {
                            if (!p.name || p.status === 'no convocado') return;
                            e.stopPropagation();
                            dragMovedRefGlobal.current = false;
                            const rect = campoRef.current?.getBoundingClientRect();
                            const touch = e.touches[0];
                            if (rect && touch) {
                              const nx = Math.max(6, Math.min(94, ((touch.clientX - rect.left) / rect.width) * 100));
                              const ny = Math.max(6, Math.min(94, ((touch.clientY - rect.top) / rect.height) * 100));
                              setPlayers(prev => {
                                const copy = [...prev];
                                copy[p.idx] = { ...copy[p.idx], mapX: nx, mapY: ny };
                                return copy;
                              });
                            }
                            setDraggingMapIdx(p.idx);
                          }}
                          title={`${p.name} — ${p.status} (arrastra al campo/banquillo · click: titular↔suplente, doble click: no convocado)`}
                          style={{
                            width: size,
                            height: size,
                            borderRadius: '50%',
                            border: `3px solid ${esCadeteGlobal(p.name) ? '#ef4444' : p.status === 'titular' ? '#38bdf8' : p.status === 'suplente' ? '#f59e0b' : p.status === 'no convocado' ? '#000000' : p.status === 'tenerife c' ? '#06b6d4' : '#334155'}`,
                            overflow: 'hidden',
                            position: 'relative',
                            cursor: p.status === 'no convocado' ? 'pointer' : 'grab',
                            flexShrink: 0,
                            background: '#0f172a',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
                            outline: fotoSel === p.idx ? '3px solid #ffffff' : 'none',
                            outlineOffset: 2,
                            ...extraStyle
                          }}
                        >
                          {foto ? (
                            <img src={foto} alt={p.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                          ) : (
                            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: size * 0.3, color: esCadeteGlobal(p.name) ? '#ef4444' : '#94a3b8' }}>{p.name?.slice(0, 2)}</div>
                          )}
                           {!!p.name && <XBtn idx={p.idx} />}
                          </div>
                          <div style={{ marginTop: 2, background: p.status === 'titular' ? '#38bdf8' : p.status === 'suplente' ? '#f59e0b' : p.status === 'lesion' ? '#ef4444' : p.status === 'division honor' ? '#8b5cf6' : p.status === 'tenerife c' ? '#06b6d4' : p.status === 'no convocado' ? '#e2e8f0' : '#334155', color: (p.status === 'lesion' || p.status === 'division honor') ? '#ffffff' : '#0f172a', fontWeight: 900, fontSize: Math.max(9, size * 0.18), padding: '0 4px', borderRadius: 4, lineHeight: 1.2, textAlign: 'center', overflowWrap: 'break-word', maxWidth: '100%' }}>{p.name}</div>
                        </div>
                      );
                    };

                    const handleCampoClick = (e) => {
                      if (draggingMapIdx != null) return;
                      if (dragMovedRefGlobal.current) return;
                      setFotoSel(null);
                      setMenuFoto(null);
                      const titularesCount = titulares.length;
                      if (titularesCount >= 11) return;
                      const idxDisponible = players.findIndex(p => p.name && (p.status === '-' || p.status === 'division honor' || p.status === 'tenerife c' || p.status === 'lesion' || !p.status));
                      if (idxDisponible === -1) return;
                      const rect = campoRef.current?.getBoundingClientRect();
                      let pos = null;
                      if (rect) {
                        const x = ((e.clientX - rect.left) / rect.width) * 100;
                        const y = ((e.clientY - rect.top) / rect.height) * 100;
                        pos = { x: Math.max(8, Math.min(92, x)), y: Math.max(8, Math.min(92, y)) };
                      }
                      setPlayers(prev => {
                        const copy = [...prev];
                        copy[idxDisponible] = { ...copy[idxDisponible], status: 'titular', mapX: pos?.x, mapY: pos?.y };
                        return copy;
                      });
                      };

                    const opcionesEstado = [
                      { id: 'titular', label: 'TITULAR', color: '#38bdf8' },
                      { id: 'suplente', label: 'SUPLENTE', color: '#f59e0b' },
                      { id: 'lesion', label: 'LESION', color: '#ef4444' },
                      { id: 'no convocado', label: 'NO CONVOCADOS', color: '#000000' },
                      { id: 'division honor', label: 'DIV. HONOR', color: '#8b5cf6' },
                      { id: 'tenerife c', label: 'TENERIFE C', color: '#06b6d4' },
                    ];
                    const aplicarEstado = (idx, status) => {
                      setPlayers(prev => {
                        const copy = [...prev];
                        const cur = copy[idx];
                        if (!cur || !cur.name) return prev;
                        if (status === 'titular') {
                          const titCount = copy.filter(q => q.status === 'titular').length;
                          copy[idx] = { ...cur, status: 'titular' };
                          if (cur.mapX == null) {
                            const pos = FORMACION_11[titCount] || { x: 50, y: 50 };
                            copy[idx].mapX = pos.x;
                            copy[idx].mapY = pos.y;
                          }
                        } else {
                          copy[idx] = { ...cur, status, mapX: undefined, mapY: undefined };
                        }
                        return copy;
                      });
                      setMenuFoto(null);
                    };

                    // Clic sobre una foto de la hoja ALINEACION: el primero la
                    // selecciona y el segundo (sobre la seleccionada) abre el
                    // desplegable de cajetines.
                    const clickFoto = (e, idx) => {
                      if (dragMovedRefGlobal.current) return;
                      if (idx == null || !players[idx] || !players[idx].name) return;
                      e.stopPropagation();
                      if (fotoSel === idx) {
                        const r = e.currentTarget.getBoundingClientRect();
                        setMenuFoto({
                          idx,
                          x: Math.min(r.left, window.innerWidth - 175),
                          y: Math.min(r.bottom + 6, window.innerHeight - 205)
                        });
                      } else {
                        setMenuFoto(null);
                        setFotoSel(idx);
                      }
                    };

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '1rem', position: 'relative' }}>
                        {/* Imagen fija arriba-izquierda (no desplaza nada) */}
                        <img src={campoRefImg} alt="campo" style={{ position: 'absolute', top: '1rem', left: '1rem', width: '600px', borderRadius: 8, pointerEvents: 'none' }} />

                        {menuFoto && (
                          <div
                            className="no-export"
                            style={{ position: 'fixed', left: menuFoto.x, top: menuFoto.y, zIndex: 60, display: 'flex', flexDirection: 'column', gap: 4, background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 6, boxShadow: '0 6px 18px rgba(0,0,0,0.5)', minWidth: 150 }}
                            onClick={(e) => e.stopPropagation()}
                            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                          >
                            {opcionesEstado.map(o => (
                              <button key={o.id} onClick={() => aplicarEstado(menuFoto.idx, o.id)} style={{ background: o.color, color: o.color === '#000000' ? '#ffffff' : '#0f172a', border: 'none', borderRadius: 6, padding: '0.35rem 0.6rem', fontWeight: 900, fontSize: '0.7rem', cursor: 'pointer', letterSpacing: '0.04em', whiteSpace: 'nowrap', textAlign: 'left' }}>{o.label}</button>
                            ))}
                          </div>
                        )}


                        <div className="mapa-tactico-layout" style={{ display: 'flex', gap: '1rem', alignItems: 'stretch' }}>
                          {/* Campo con foto de fondo a la izquierda, cajetines a la derecha */}
                          <div className="mapa-campo-wrap" style={{ display: 'flex', flexDirection: 'column', flex: '0 0 78%', width: '78%', maxWidth: '80%', alignSelf: 'flex-start' }}>
                          <div
                            ref={campoRef}
                            className="mapa-campo"
                            onClick={handleCampoClick}
                            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                            onDrop={handleFieldDrop}
                            style={{
                              flex: 'none',
                              width: '100%',
                              maxWidth: '100%',
                              background: 'transparent',
                              borderRadius: 12,
                              border: 'none',
                              position: 'relative',
                              overflow: 'hidden',
                              cursor: titulares.length < 11 ? 'crosshair' : 'default',
                              userSelect: 'none',
                              touchAction: 'none'
                            }}
                          >

                            {titulares.length === 0 && (
                              <div className="no-export" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                                <span style={{ background: 'rgba(0,0,0,0.35)', color: '#ffffff', fontWeight: 800, fontSize: '0.85rem', padding: '0.35rem 0.7rem', borderRadius: 999, backdropFilter: 'blur(2px)' }}>Haz click para agregar titulares (click en hueco del campo)</span>
                              </div>
                            )}

                            {titulares.map((p, i) => {
                              const def = FORMACION_11[i] || { x: 50, y: 50 };
                              const x = p.mapX ?? def.x;
                              const y = p.mapY ?? def.y;
                              const foto = fotoDeJugador(p.name);
                              const isNoConvocado = p.status === 'no convocado';
                              return (
                                <div
                                  key={p.idx}
                                  onClick={(e) => clickFoto(e, p.idx)}
                                  draggable={!isNoConvocado}
                                  onDragStart={(e) => handleDragStart(e, p.idx)}
                                  onDragEnd={() => { nativeDragRef.current = false; setDraggingMapIdx(null); }}
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    dragMovedRefGlobal.current = false;
                                    setDraggingMapIdx(p.idx);
                                  }}
                                  onTouchStart={(e) => {
                                    e.stopPropagation();
                                    dragMovedRefGlobal.current = false;
                                    setDraggingMapIdx(p.idx);
                                  }}
                                  style={{
                                    position: 'absolute',
                                    left: `${x}%`,
                                    top: `${y}%`,
                                    transform: 'translate(-50%, -50%)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    zIndex: draggingMapIdx === p.idx ? 10 : 2,
                                    touchAction: 'none',
                                    userSelect: 'none',
                                    cursor: draggingMapIdx === p.idx ? 'grabbing' : 'grab',
                                    outline: fotoSel === p.idx ? '3px solid #ffffff' : 'none',
                                    outlineOffset: 2
                                  }}
                                  title={`${p.name} — arrastra libremente por el campo o al banquillo · 1er clic: seleccionar · 2º clic: elegir cajetín`}
                                >
                                  <div style={{
                                     width: 100,
                                    height: 100,
                                    borderRadius: '50%',
                                    border: `3px solid ${esCadeteGlobal(p.name) ? '#ef4444' : isNoConvocado ? '#000000' : '#38bdf8'}`,
                                    overflow: 'hidden',
                                    background: '#0f172a',
                                    position: 'relative',
                                    boxShadow: draggingMapIdx === p.idx ? '0 6px 18px rgba(0,0,0,0.5)' : '0 2px 10px rgba(0,0,0,0.4)'
                                  }}>
                                  {foto ? <img src={foto} alt={p.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: esCadeteGlobal(p.name) ? '#ef4444' : '#94a3b8' }}>{p.name.slice(0, 2)}</div>}
                                   {!!p.name && <XBtn idx={p.idx} />}
                                  </div>
                                  <div style={{ marginTop: 2, maxWidth: 124, background: p.status === 'titular' ? 'rgba(56,189,248,0.95)' : p.status === 'lesion' ? '#ef4444' : p.status === 'division honor' ? '#8b5cf6' : p.status === 'tenerife c' ? '#06b6d4' : p.status === 'no convocado' ? '#e2e8f0' : 'rgba(15,23,42,0.88)', color: (p.status === 'lesion' || p.status === 'division honor') ? '#ffffff' : '#0f172a', fontWeight: 900, fontSize: 12, textAlign: 'center', padding: '1px 4px', letterSpacing: '0.02em', lineHeight: 1.2, borderRadius: 4, overflowWrap: 'break-word' }}>{p.name}</div>
                                  </div>
                              );
                            })}
                          </div>
                          </div>
                          {/* Columna derecha: zonas + plantilla (a la derecha del campo) */}
                          <div className="mapa-derecha" style={{ flex: '0 0 300px', minWidth: 170, display: 'flex', flexDirection: 'column', gap: '0.9rem', marginLeft: '-9rem', position: 'relative', zIndex: 0 }}>
                            {/* Cajetín bajo el campo: suplentes */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.6rem', width: '100%' }}>
                            {[
                              { id: 'suplente', label: 'SUPLENTES', color: '#f59e0b', list: suplentes, max: '12', empty: '' },
                            ].map(z => (
                              <div
                                key={z.id}
                                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                                onDrop={(e) => handleZoneDrop(e, z.id)}
                                style={{
                                  background: 'var(--bg-secondary)',
                                  border: `2px dashed ${z.color}66`,
                                  borderRadius: 12,
                                  padding: '0.5rem 0.4rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.4rem',
                                  alignItems: 'center',
                                  minHeight: 92,
                                  transition: 'border-color 0.15s'
                                }}
                              >
                                <span style={{ fontWeight: 900, fontSize: '0.62rem', color: z.color === '#000000' ? '#94a3b8' : z.color, letterSpacing: '0.07em', textTransform: 'uppercase', textAlign: 'center' }}>{z.label} · {z.list.length}</span>
                                <div style={{ width: '100%', height: 1, background: 'var(--border-subtle)', opacity: 0.6 }} />
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem', justifyItems: 'center', width: '100%', minHeight: 40, alignContent: 'flex-start' }}>
                                  {z.list.map(p => circulo(p, 76))}
                                </div>
                              </div>
                            ))}
                            </div>
                            {/* Lateral - 4 zonas apiladas */}
                            <div className="mapa-lateral" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.6rem', width: '100%' }}>
                            {[
                              { id: 'division honor', label: 'DIVISIÓN HONOR', color: '#8b5cf6', list: divisionHonor, max: '', empty: '' },
                              { id: 'tenerife c', label: 'TENERIFE C', color: '#06b6d4', list: tenerifeC, max: '', empty: '' },
                              { id: 'lesion', label: 'LESIÓN', color: '#ef4444', list: lesionados, max: '', empty: '' },
                              { id: 'no convocado', label: 'NO CONVOCADOS', color: '#000000', list: noConvocados, max: '', empty: '' },
                            ].map(z => (
                              <div
                                key={z.id}
                                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                                onDrop={(e) => handleZoneDrop(e, z.id)}
                                style={{
                                  background: 'var(--bg-secondary)',
                                  border: `2px dashed ${z.color}66`,
                                  borderRadius: 12,
                                  padding: '0.5rem 0.4rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.4rem',
                                  alignItems: 'center',
                                  minHeight: 92,
                                  transition: 'border-color 0.15s'
                                }}
                              >
                                <span style={{ fontWeight: 900, fontSize: '0.62rem', color: z.color === '#000000' ? '#94a3b8' : z.color, letterSpacing: '0.07em', textTransform: 'uppercase', textAlign: 'center' }}>{z.label} · {z.list.length}</span>
                                <div style={{ width: '100%', height: 1, background: 'var(--border-subtle)', opacity: 0.6 }} />
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem', justifyItems: 'center', width: '100%', minHeight: 40, alignContent: 'flex-start' }}>
                                  {z.list.map(p => circulo(p, 76))}
                                </div>
                              </div>
                            ))}
                          </div>
                        {players.some(p => p && p.name && (p.status === 'titular' || p.status === 'suplente') && esCadeteGlobal(p.name)) && (
                          <div style={{ display: 'flex', justifyContent: 'center', width: '100%', marginTop: '0.4rem', transform: 'translateX(3rem)' }}>
                            <span style={{ background: 'rgba(15,23,42,0.85)', color: '#ffffff', fontWeight: 800, fontSize: '0.8rem', padding: '0.25rem 0.8rem', borderRadius: '8px', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'center' }}>Los jugadores con anillo <span style={{ color: '#ef4444' }}>rojo</span> son cadetes</span>
                          </div>
                        )}
                        {/* Plantilla completa */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', order: -1 }}>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem', justifyItems: 'center' }}>
                             {players.filter(p => p.name && p.status === '-').map(p => {
                              const idx = players.indexOf(p);
                              const foto = fotoDeJugador(p.name);
                              const isTit = p.status === 'titular';
                              const isSup = p.status === 'suplente';
                              const isNo = p.status === 'no convocado';
                              return (
                                <div key={p.name + '_' + idx} style={{ position: 'relative' }}>
                                  <div
                                  onClick={(e) => clickFoto(e, idx)}
                                  draggable={!!p.name && !isNo}
                                  onDragStart={(e) => handleDragStart(e, idx)}
                                  onDragEnd={() => { nativeDragRef.current = false; setDraggingMapIdx(null); }}
                                  onMouseDown={(e) => {
                                    if (!p.name || isNo) return;
                                    e.stopPropagation();
                                    dragMovedRefGlobal.current = false;
                                    setDraggingMapIdx(idx);
                                  }}
                                  onTouchStart={(e) => {
                                    if (!p.name || isNo) return;
                                    e.stopPropagation();
                                    dragMovedRefGlobal.current = false;
                                    setDraggingMapIdx(idx);
                                  }}
                                  title={`${p.name} — 1er clic: seleccionar · 2º clic: elegir cajetín (titular, suplente, lesión, no convocado, Div. Honor)`}
                                   style={{
                                    width: 90,
                                    height: 90,
                                    borderRadius: '50%',
                                    border: `3px solid ${esCadeteGlobal(p.name) ? '#ef4444' : isTit ? '#38bdf8' : isSup ? '#f59e0b' : isNo ? '#000000' : '#334155'}`,
                                    overflow: 'hidden',
                                    position: 'relative',
                                    cursor: 'pointer',
                                    background: '#0f172a',
                                    boxShadow: isTit || isSup ? '0 2px 8px rgba(0,0,0,0.35)' : 'none',
                                    outline: fotoSel === idx ? '3px solid #ffffff' : 'none',
                                    outlineOffset: 2
                                  }}
                                >
                                  {foto ? <img src={foto} alt={p.name} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: esCadeteGlobal(p.name) ? '#ef4444' : '#94a3b8' }}>{p.name.slice(0, 2)}</div>}
                                    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: isTit ? '#38bdf8' : isSup ? '#f59e0b' : p.status === 'lesion' ? '#ef4444' : p.status === 'division honor' ? '#8b5cf6' : p.status === 'tenerife c' ? '#06b6d4' : isNo ? '#e2e8f0' : 'rgba(15,23,42,0.88)', color: (p.status === 'lesion' || p.status === 'division honor' || (!isTit && !isSup && !isNo)) ? '#ffffff' : '#0f172a', fontWeight: 900, fontSize: 11, textAlign: 'center', padding: '1px 0', lineHeight: 1 }}>{p.name.slice(0, 12)}</div>
                                  <XBtn idx={idx} />
                                  </div>
                                </div>
                              );
                            })}
                            {/* Huecos vacíos para agregar nuevos nombres */}
                            {playerOptions.filter(n => !players.some(q => q.name === n)).map(n => {
                              const foto = fotoDeJugador(n);
                              return (
                                <div
                                  key={'free_' + n}
                                  draggable
                                  onDragStart={(e) => { nativeDragRef.current = true; e.dataTransfer.setData('text/plain', 'free:' + n); e.dataTransfer.effectAllowed = 'move'; }}
                                  onDragEnd={() => { nativeDragRef.current = false; }}
                                  onClick={() => {
                                    const titCount = players.filter(q => q.status === 'titular').length;
                                    setPlayers(prev => {
                                      let copy = [...prev];
                                      let emptyIdx = copy.findIndex(q => !q.name);
                                      if (emptyIdx === -1) {
                                        copy = [...copy, { name: '', status: '-' }];
                                        emptyIdx = copy.length - 1;
                                      }
                                      copy[emptyIdx] = { ...copy[emptyIdx], name: n, status: titCount < 11 ? 'titular' : 'suplente', mapX: titCount < 11 ? (FORMACION_11[titCount]?.x) : undefined, mapY: titCount < 11 ? (FORMACION_11[titCount]?.y) : undefined };
                                      return copy;
                                    });
                                  }}
                                   title={`Arrastra o click para agregar ${n} al equipo`}
                                   style={{ width: 90, height: 90, borderRadius: '50%', border: '2px dashed #334155', overflow: 'hidden', position: 'relative', cursor: 'grab', background: '#111827', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                >
                                   {foto ? <img src={foto} alt={n} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.55 }} /> : null}
                                   <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(15,23,42,0.88)', color: '#ffffff', fontWeight: 900, fontSize: 7.5, textAlign: 'center', padding: '1px 0' }}>{n.slice(0, 10)}</div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        </div>
                      </div>
                      </div>
                    );
                  })()}
                  </div>
                </div>
              )}
            </div>
        </main>
      </div>
    );
  }

  // Test commit for Vercel deploy
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header style={{
        background: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border-subtle)',
        padding: '0.6rem 1.25rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 50
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div className="brand-logo">FT</div>
          <span style={{ fontWeight: 800, fontSize: '1.15rem' }}>FútbolTotal Análisis</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <button
            onClick={() => setVista('menu')}
            title="Volver al menú"
            style={{ background: '#0284c7', border: 'none', borderRadius: '10px', padding: '0.5rem 1rem', fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: '0.8rem', color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.05em', cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,0.4)' }}
          >
            &#8592; MENÚ
          </button>
          <button className="btn-sm btn-secondary" onClick={handleLogout}>Salir</button>
        </div>
      </header>

      <main style={{ flex: 1, padding: '2rem', display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: '620px' }}>

          {/* Formulario */}
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '2rem',
            marginBottom: '2rem'
          }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: '1.5rem', textAlign: 'center' }}>
              {editingId ? 'Editar Partido' : 'Nuevo Partido'}
            </h2>

            <form onSubmit={editingId ? handleUpdateMatch : handleSaveMatch} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                Equipo Local
                <input
                  type="text"
                  className="input-control"
                  value={homeTeam}
                  onChange={(e) => setHomeTeam(e.target.value)}
                  placeholder="Ej: Barcelona"
                  required
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                Equipo Visitante
                <input
                  type="text"
                  className="input-control"
                  value={awayTeam}
                  onChange={(e) => setAwayTeam(e.target.value)}
                  placeholder="Ej: Real Madrid"
                  required
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-secondary)' }}>
                JORNADA
                <input
                  type="number"
                  className="input-control"
                  value={matchday}
                  onChange={(e) => setMatchday(e.target.value)}
                  placeholder="Ej: 1"
                  min="1"
                  required
                />
              </label>

              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="submit" className="btn-emerald" style={{ flex: 1, justifyContent: 'center', padding: '0.6rem', fontWeight: 700 }}>
                  {editingId ? 'Actualizar' : 'Generar Partido'}
                </button>
                {editingId && (
                  <button type="button" className="btn-secondary" onClick={handleCancelEdit} style={{ padding: '0.6rem 1rem', fontWeight: 700 }}>
                    Cancelar
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Lista de partidos */}
          {matches.length > 0 && (
            <div style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              padding: '1.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: 0 }}>Partidos Guardados</h3>
                <label style={{ background: '#0284c7', color: '#ffffff', borderRadius: '8px', padding: '0.4rem 1rem', fontWeight: 800, fontSize: '0.8rem', cursor: 'pointer', textTransform: 'uppercase' }}>
                  Importar
                  <input type="file" accept=".json,application/json" hidden onChange={async (e) => {
                    const file = e.target.files && e.target.files[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const text = await file.text();
                      let entry = null;
                      try { entry = JSON.parse(text); } catch { window.alert('No se pudo leer el archivo JSON'); return; }
                      const data = entry && entry.payload ? entry.payload : entry;
                      if (!data || typeof data !== 'object') { window.alert('Archivo JSON no válido'); return; }
                      const norm = (v) => (Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []));
                      const payload = { ...data };
                      delete payload.matchday;
                      delete payload.homeTeam;
                      delete payload.awayTeam;
                      delete payload.id;
                      payload.players = norm(data.players);
                      payload.actionLog = norm(data.actionLog);
                      payload.golesList = norm(data.golesList);
                      payload.golesRivalList = norm(data.golesRivalList);
                      payload.sustituciones = norm(data.sustituciones);
                      const matchData = {
                        homeTeam: (entry && entry.homeTeam) || data.homeTeam || '',
                        awayTeam: (entry && entry.awayTeam) || data.awayTeam || '',
                        matchday: Number((entry && entry.matchday) || data.matchday) || 0,
                        homeScore: 0,
                        awayScore: 0,
                        createdAt: Date.now(),
                        ...payload
                      };
                      if (!matchData.homeTeam || !matchData.awayTeam || !matchData.matchday) { window.alert('El archivo JSON no tiene datos de partido válidos (faltan equipos o jornada)'); return; }
                      const matchesRef = ref(db, 'matches');
                      const newMatchRef = push(matchesRef);
                      await set(newMatchRef, sanitizeForFirebase(matchData));
                      window.alert(`Partido importado: J${matchData.matchday} ${matchData.homeTeam} vs ${matchData.awayTeam}`);
                    } catch (err) {
                      console.error('Error al importar:', err);
                      window.alert('No se pudo importar: ' + (err && err.message ? err.message : err));
                    }
                  }} />
                </label>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {matches.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((m) => (
                  <div key={m.id} style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1.1rem 1.25rem',
                    gap: '1rem'
                  }}>
                    <div style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {(() => {
                        // C.D. Tenerife siempre en azul y el rival siempre en rojo,
                        // sea local o visitante. Si no juega Tenerife se mantiene
                        // la regla de siempre: local azul, visitante rojo.
                        const esTenerife = (t) => !!t && t.toUpperCase().includes('TENERIFE');
                        const hayTenerife = esTenerife(m.homeTeam) || esTenerife(m.awayTeam);
                        const colorLocal = hayTenerife ? (esTenerife(m.homeTeam) ? '#38bdf8' : '#f87171') : '#38bdf8';
                        const colorVisitante = hayTenerife ? (esTenerife(m.awayTeam) ? '#38bdf8' : '#f87171') : '#f87171';
                        return (
                          <>
                            <span style={{ marginRight: '0.75rem', fontFamily: 'var(--font-mono)', color: '#ffffff', fontWeight: 900, fontSize: '1.05rem' }}>
                              J{m.matchday}
                            </span>
                            <span style={{ fontWeight: 700, fontSize: '0.9rem', color: colorLocal }}>{m.homeTeam}</span>
                            <span style={{ margin: '0 0.4rem', color: '#ffffff', fontWeight: 700, fontSize: '0.9rem' }}>vs</span>
                            <span style={{ fontWeight: 700, fontSize: '0.9rem', color: colorVisitante }}>{m.awayTeam}</span>
                          </>
                        );
                      })()}
                      <span style={{ marginLeft: '1.5rem', fontFamily: 'var(--font-mono)', color: '#ffffff', fontWeight: 900, fontSize: '1.05rem' }}>
                        {(() => {
                          const homeIsTenerife = m.homeTeam && m.homeTeam.toUpperCase().includes('TENERIFE');
                          const awayIsTenerife = m.awayTeam && m.awayTeam.toUpperCase().includes('TENERIFE');
                          const golesTenerife = (m.golesList || []).filter(esGolPropio).length;
                          const golesRival = (m.golesRivalList || []).length;
                          const homeScore = homeIsTenerife ? golesTenerife : golesRival;
                          const awayScore = awayIsTenerife ? golesTenerife : golesRival;
                          return `${homeScore}-${awayScore}`;
                        })()}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button className="btn-sm btn-primary" onClick={() => handleOpenMatch(m)}>
                        Abrir
                      </button>
                      <button className="btn-sm" onClick={() => exportarCopiaDeMatch(m)} style={{ background: '#16a34a', color: '#ffffff' }}>
                        Exportar
                      </button>
                      <button className="btn-sm btn-secondary" onClick={() => handleEdit(m)}>
                        Editar
                      </button>
                      <button className="btn-sm btn-danger" onClick={() => handleDeleteMatch(m)}>
                        Borrar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}
