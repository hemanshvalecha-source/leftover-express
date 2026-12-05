import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import QRCode from 'qrcode';
import {
  ArrowLeft, Award, Check, ChevronRight, CircleCheck, CircleX, Clock, CloudSun, Cookie, CookingPot, Copy,
  Eye, EyeOff, Info, KeyRound, Lock, MapPin, Navigation, Package, PackageCheck, Plus, Printer, QrCode,
  Recycle, RotateCcw, Route, Share2, ShieldAlert, ShieldCheck, Snowflake, Soup, Sun, Thermometer, Ticket,
  Timer, Trash2, TriangleAlert, Users, Utensils, Volume2, Languages, MonitorPlay, Maximize, Download,
  History, Sparkles, Target, Wheat, Milk, Nut, Leaf, Minus, Compass, ClipboardList, Bot, Send, X, Car, Home,
} from 'lucide-react';
import './style.css';
import { t, setLang, getLang } from './i18n.js';

/* ------------------------------------------------------------------ */
/*  Static prototype data                                              */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = 'leftoverexpress.state.v1';
const LEGACY_KEY = 'raahibhoj.state.v1'; // earlier name: data is carried over once
const MEALS_PER_BOX = 5;
const WARN_MIN = 60; // show "closing soon" warning when this many minutes remain
const LOCK_MIN = 30; // prototype safety lock: claims close with this many minutes left (transit buffer)

const TEMPS = [
  { id: 'winter', label: 'Winter Night', c: 14, Icon: Snowflake },
  { id: 'pleasant', label: 'Pleasant Weather', c: 24, Icon: CloudSun },
  { id: 'summer', label: 'Peak Summer', c: 36, Icon: Sun },
];

// Illustrative handling windows in hours. Prototype demonstration values only:
// NOT FSSAI limits and NOT proof that food is safe to eat.
const FOODS = [
  { id: 'paneer', name: 'Shahi Paneer & Dal Makhani', kind: 'Dairy-rich gravies', Icon: Soup, windows: { winter: 4.5, pleasant: 3, summer: 2 } },
  { id: 'pulao', name: 'Veg Pulao & Puri Packs', kind: 'Cooked rice and fried breads', Icon: CookingPot, windows: { winter: 4, pleasant: 2.5, summer: 1.5 } },
  { id: 'mithai', name: 'Assorted Mithai & Dry Snacks', kind: 'Sweets and dry items', Icon: Cookie, windows: { winter: 8, pleasant: 6, summer: 4 } },
];

const READY_OPTIONS = [0, 30, 60, 90, 120, 150, 180];

// Declared by the kitchen when logging a batch. Shown to guests and shelters.
const DIET_TAGS = [
  { id: 'dairy', label: 'Contains dairy', hi: 'दूध से बना', Icon: Milk },
  { id: 'nuts', label: 'Contains nuts', hi: 'मेवे', Icon: Nut },
  { id: 'gluten', label: 'Contains wheat', hi: 'गेहूं', Icon: Wheat },
  { id: 'jain', label: 'No onion / garlic', hi: 'बिना प्याज़-लहसुन', Icon: Leaf },
];
const DEFAULT_TAGS = { paneer: ['dairy'], pulao: ['gluten'], mithai: ['dairy', 'nuts'] };
const tagById = (id) => DIET_TAGS.find((t) => t.id === id);

// Approximate, illustrative coordinates for the prototype. Not surveyed, not live routing.
const VENUE = { name: 'Wedding venue', area: 'Civil Lines, Jabalpur', code: 'CVL', pos: [23.1617, 79.9385] };

const CORRIDORS = [
  {
    id: 'A', title: 'Junction / Sadar', via: ['Civil Lines', 'Jabalpur Junction', 'Sadar'],
    dest: 'Sadar collection point', destArea: 'Sadar, near Jabalpur Junction', code: 'SDR',
    point: [23.1585, 79.9535], detourMin: 4, areas: ['Jabalpur Junction', 'Sadar'],
    path: [[23.1617, 79.9385], [23.1640, 79.9440], [23.1661, 79.9507], [23.1620, 79.9530], [23.1585, 79.9535]],
  },
  {
    id: 'B', title: 'Wright Town / NSCB Medical College', via: ['Civil Lines', 'Wright Town', 'NSCB Medical College'],
    dest: 'Medical College gate collection point', destArea: 'NSCB Medical College, Garha Road', code: 'NSC',
    point: [23.1435, 79.8935], detourMin: 6, areas: ['Wright Town', 'Medical College'],
    path: [[23.1617, 79.9385], [23.1665, 79.9340], [23.1700, 79.9300], [23.1600, 79.9150], [23.1500, 79.9030], [23.1435, 79.8935]],
  },
  {
    id: 'C', title: 'Damoh Naka / Vijay Nagar', via: ['Civil Lines', 'Damoh Naka', 'Vijay Nagar'],
    dest: 'Vijay Nagar collection point', destArea: 'Vijay Nagar, via Damoh Naka', code: 'VJN',
    point: [23.1985, 79.8985], detourMin: 5, areas: ['Damoh Naka', 'Vijay Nagar'],
    path: [[23.1617, 79.9385], [23.1720, 79.9350], [23.1850, 79.9300], [23.1960, 79.9255], [23.1975, 79.9120], [23.1985, 79.8985]],
  },
  {
    id: 'D', title: 'Garha / Medical College', via: ['Civil Lines', 'Garha', 'Medical College area'],
    dest: 'Garha collection point', destArea: 'Garha, towards Medical College', code: 'GRH',
    point: [23.1490, 79.9060], detourMin: 5, areas: ['Garha', 'Medical College'],
    path: [[23.1617, 79.9385], [23.1570, 79.9300], [23.1525, 79.9170], [23.1490, 79.9060]],
  },
].map((c) => {
  const km = pathKm(c.path);
  // Prototype estimate: ~20 km/h average city speed at night, rounded.
  return { ...c, km, travelMin: Math.max(5, Math.round((km / 20) * 60)) };
});

function pathKm(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += haversine(path[i - 1], path[i]);
  return Math.round(total * 10) / 10;
}
function haversine([lat1, lon1], [lat2, lon2]) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const AREAS = ['Jabalpur Junction', 'Sadar', 'Wright Town', 'Medical College', 'Damoh Naka', 'Vijay Nagar', 'Garha'];

const foodById = (id) => FOODS.find((f) => f.id === id) || FOODS[0];
const corridorById = (id) => CORRIDORS.find((c) => c.id === id) || CORRIDORS[0];
const tempById = (id) => TEMPS.find((t) => t.id === id) || TEMPS[1];

/* ------------------------------------------------------------------ */
/*  State and persistence                                              */
/* ------------------------------------------------------------------ */

const DEFAULT_STATE = {
  tempId: 'pleasant',
  corridorId: 'A',
  batches: [],
  claims: [],
  host: { hostName: '', weddingName: '' },
  certificate: null, // { id, issuedAt }
  activePassId: null,
  pointNeeds: { A: 0, B: 0, C: 0, D: 0 }, // meals each collection point asked for tonight (0 = not set)
  guestDest: '',
  passLang: 'en',
  lang: 'en',
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_STATE,
      ...parsed,
      host: { ...DEFAULT_STATE.host, ...(parsed.host || {}) },
      pointNeeds: { ...DEFAULT_STATE.pointNeeds, ...(parsed.pointNeeds || {}) },
      batches: Array.isArray(parsed.batches) ? parsed.batches : [],
      claims: Array.isArray(parsed.claims) ? parsed.claims : [],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

const rand = (n) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const buf = new Uint32Array(n);
  crypto.getRandomValues(buf);
  for (let i = 0; i < n; i++) s += chars[buf[i] % chars.length];
  return s;
};

function newOtp(existing) {
  const used = new Set(existing);
  if (used.size >= 9000) throw new Error('OTP space exhausted');
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const otp = String(1000 + (buf[0] % 9000));
    if (!used.has(otp)) return otp;
  }
}

/* ------------------------------------------------------------------ */
/*  Safety estimator                                                   */
/* ------------------------------------------------------------------ */

function safetyOf(batch, tempId, now) {
  const food = foodById(batch.foodId);
  const windowMin = food.windows[tempId] * 60;
  const elapsedMin = (now - batch.preparedAt) / 60000;
  const remainingMs = Math.max(0, (windowMin - elapsedMin) * 60000);
  const remainingMin = remainingMs / 60000;
  const pct = Math.max(0, Math.min(100, (remainingMin / windowMin) * 100));
  let level = 'ok';
  if (remainingMin <= LOCK_MIN) level = 'lock';
  else if (remainingMin <= WARN_MIN) level = 'warn';
  return { food, windowMin, remainingMs, remainingMin, pct, level };
}

function splitDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  return { h: Math.floor(totalSec / 3600), m: Math.floor((totalSec % 3600) / 60), s: totalSec % 60 };
}
const pad = (n) => String(n).padStart(2, '0');
const fmtHours = (h) => `${h} h`;
const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const fmtDate = (ts) => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtStamp = (ts) => new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ------------------------------------------------------------------ */
/*  Demand-aware routing                                               */
/* ------------------------------------------------------------------ */

function corridorProgress(state, id) {
  const need = Number(state.pointNeeds?.[id]) || 0;
  const mine = state.claims.filter((c) => c.corridorId === id);
  const sent = mine.reduce((a, c) => a + c.meals, 0);
  const delivered = mine.filter((c) => c.status === 'verified').reduce((a, c) => a + c.meals, 0);
  return { need, sent, delivered, remaining: Math.max(0, need - sent) };
}

// Rank corridors: the guest's own way home first, then the collection point that still needs the most meals,
// then the shortest estimated detour. Returns null when there is nothing to base a suggestion on.
function recommendCorridor(state) {
  const anyNeed = CORRIDORS.some((c) => corridorProgress(state, c.id).need > 0);
  if (!state.guestDest && !anyNeed) return null;
  const pool = state.guestDest ? CORRIDORS.filter((c) => c.areas.includes(state.guestDest)) : CORRIDORS;
  if (pool.length === 0) return null;
  const ranked = [...pool].sort((a, b) => {
    const ra = corridorProgress(state, a.id).remaining;
    const rb = corridorProgress(state, b.id).remaining;
    return rb - ra || a.detourMin - b.detourMin;
  });
  const best = ranked[0];
  const prog = corridorProgress(state, best.id);
  const reasons = [];
  if (state.guestDest) reasons.push(t("on the guest's way to {a}", { a: state.guestDest }));
  if (prog.remaining > 0) reasons.push(t('{n} more meals needed at {p}', { n: prog.remaining, p: best.dest }));
  else if (prog.need > 0) reasons.push(t('{p} request already covered', { p: best.dest }));
  if (pool.length > 1 && reasons.length < 2) reasons.push(t('shortest estimated detour (+{n} min)', { n: best.detourMin }));
  return { id: best.id, reason: reasons.join(' · ') };
}

/* ------------------------------------------------------------------ */
/*  Activity log (chain of custody)                                    */
/* ------------------------------------------------------------------ */

function buildActivity(state) {
  const ev = [];
  state.batches.forEach((b) => {
    const f = foodById(b.foodId);
    ev.push({ at: b.createdAt, kind: 'batch', text: `Batch ${b.id} logged: ${b.boxes} boxes of ${f.name} (${b.boxes * MEALS_PER_BOX} meals)` });
    if (b.diverted) ev.push({ at: b.divertedAt, kind: 'divert', text: `Batch ${b.id} diverted away from human consumption after the safety lock` });
  });
  state.claims.forEach((c) => {
    const cr = corridorById(c.corridorId);
    ev.push({ at: c.claimedAt, kind: 'claim', text: `Pass ${c.passId} issued: box ${c.batchId}-${pad(c.boxNo)} on Route ${cr.id} to ${cr.dest}` });
    if (c.status === 'verified') ev.push({ at: c.verifiedAt, kind: 'verify', text: `Pass ${c.passId} verified by OTP at ${cr.dest}: ${c.meals} meals handed over` });
  });
  return ev.filter((e) => e.at).sort((a, b) => b.at - a.at);
}

function handoverCsv(state) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['pass_id', 'route', 'collection_point', 'box', 'food', 'declared_contents', 'meals', 'guest', 'claimed_at', 'status', 'verified_at'];
  const rows = [...state.claims].sort((a, b) => a.claimedAt - b.claimedAt).map((c) => {
    const b = state.batches.find((x) => x.id === c.batchId);
    return [
      c.passId, c.corridorId, corridorById(c.corridorId).dest, `${c.batchId}-${pad(c.boxNo)}`, foodById(c.foodId).name,
      (b?.tags || []).map((t) => tagById(t)?.label).filter(Boolean).join('; '), c.meals, c.guestName || '',
      new Date(c.claimedAt).toLocaleString('en-IN'), c.status === 'verified' ? 'verified' : 'in transit',
      c.verifiedAt ? new Date(c.verifiedAt).toLocaleString('en-IN') : '',
    ].map(esc).join(',');
  });
  return [head.join(','), ...rows].join('\n');
}

/* ------------------------------------------------------------------ */
/*  Small hooks                                                        */
/* ------------------------------------------------------------------ */

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function useHashRoute() {
  const read = () => (window.location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onHash = () => {
      setRoute(read());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = useCallback((r) => {
    window.location.hash = `/${r}`;
  }, []);
  return [route, go];
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}

/* ------------------------------------------------------------------ */
/*  App                                                                */
/* ------------------------------------------------------------------ */

function App() {
  const [state, setState] = useState(loadState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [route, go] = useHashRoute();
  const [toast, setToast] = useState(null);
  const [askOpen, setAskOpen] = useState(false);
  setLang(state.lang);
  useEffect(() => { document.documentElement.lang = state.lang === 'hi' ? 'hi' : 'en'; }, [state.lang]);
  const now = useNow(1000);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
  }, [state]);

  const notify = useCallback((text, tone = 'ok') => {
    setToast({ text, tone, key: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const update = useCallback((fn) => setState((s) => ({ ...s, ...fn(s) })), []);

  const stats = useMemo(() => {
    const verified = state.claims.filter((c) => c.status === 'verified');
    const inTransit = state.claims.filter((c) => c.status === 'in_transit');
    const totalBoxes = state.batches.reduce((a, b) => a + b.boxes, 0);
    return {
      batches: state.batches.length,
      totalMeals: totalBoxes * MEALS_PER_BOX,
      claimedBoxes: state.claims.length,
      inTransit: inTransit.length,
      verifiedCount: verified.length,
      verifiedMeals: verified.reduce((a, c) => a + c.meals, 0),
    };
  }, [state.batches, state.claims]);

  const actions = useMemo(() => ({
    setTemp: (tempId) => update(() => ({ tempId })),
    setCorridor: (corridorId) => update(() => ({ corridorId })),
    addBatch: ({ foodId, boxes, readyMinAgo, tags = [] }) => {
      const batch = {
        id: `B-${rand(5)}`,
        foodId,
        boxes,
        tags,
        preparedAt: Date.now() - readyMinAgo * 60000,
        createdAt: Date.now(),
        diverted: false,
      };
      update((s) => ({ batches: [batch, ...s.batches] }));
      notify(`Batch ${batch.id} logged: ${boxes} sealed boxes (${boxes * MEALS_PER_BOX} meals)`);
    },
    removeBatch: (id) => {
      update((s) => ({ batches: s.batches.filter((b) => b.id !== id) }));
      notify(`Batch ${id} removed`);
    },
    divertBatch: (id) => {
      update((s) => ({ batches: s.batches.map((b) => (b.id === id ? { ...b, diverted: true, divertedAt: Date.now() } : b)) }));
      notify(`Batch ${id} marked as diverted away from human consumption`, 'warn');
    },
    claimBox: ({ batchId, guestName }) => {
      const s = stateRef.current;
      const batch = s.batches.find((b) => b.id === batchId);
      if (!batch || batch.diverted) return null;
      if (batch.boxes - claimedFor(s.claims, batchId) <= 0) return null;
      if (safetyOf(batch, s.tempId, Date.now()).level === 'lock') return null;
      const corridor = corridorById(s.corridorId);
      const created = {
        id: `C-${rand(6)}`,
        passId: `LE-${corridor.id}${rand(5)}`,
        boxNo: claimedFor(s.claims, batchId) + 1,
        batchId,
        foodId: batch.foodId,
        corridorId: corridor.id,
        otp: newOtp(s.claims.map((c) => c.otp)),
        guestName: guestName.trim(),
        meals: MEALS_PER_BOX,
        claimedAt: Date.now(),
        status: 'in_transit',
        verifiedAt: null,
      };
      const next = { ...s, claims: [created, ...s.claims], activePassId: created.passId };
      stateRef.current = next; // guards against a second click before re-render
      setState((prev) => ({ ...prev, claims: [created, ...prev.claims], activePassId: created.passId }));
      return created;
    },
    setActivePass: (passId) => update(() => ({ activePassId: passId })),
    verifyOtp: (otp) => {
      const code = otp.trim();
      if (!/^\d{4}$/.test(code)) return { ok: false, msg: 'Enter the 4-digit Gate OTP shown on the guest pass.' };
      const match = stateRef.current.claims.find((c) => c.otp === code);
      if (!match) return { ok: false, msg: `OTP ${code} does not match any incoming meal box. Check the digits and try again.` };
      if (match.status === 'verified') {
        return { ok: false, msg: `OTP ${code} was already used at ${fmtTime(match.verifiedAt)} for pass ${match.passId}. Each OTP works once.` };
      }
      const at = Date.now();
      stateRef.current = { ...stateRef.current, claims: stateRef.current.claims.map((c) => (c.id === match.id ? { ...c, status: 'verified', verifiedAt: at } : c)) };
      update((s) => ({
        claims: s.claims.map((c) => (c.id === match.id ? { ...c, status: 'verified', verifiedAt: at } : c)),
        certificate: s.certificate || { id: `LEX-CERT-${new Date(at).getFullYear()}-${rand(6)}`, issuedAt: at },
      }));
      return { ok: true, msg: `Handover verified: pass ${match.passId}, ${match.meals} meals received at ${corridorById(match.corridorId).dest}.` };
    },
    setHost: (patch) => update((s) => ({ host: { ...s.host, ...patch } })),
    setNeed: (id, meals) => update((s) => ({ pointNeeds: { ...s.pointNeeds, [id]: Math.max(0, Math.min(500, Math.round(Number(meals) || 0))) } })),
    setGuestDest: (guestDest) => update(() => ({ guestDest })),
    setPassLang: (passLang) => update(() => ({ passLang })),
    setAppLang: (lang) => update(() => ({ lang, passLang: lang })),
    resetAll: () => {
      setState({ ...DEFAULT_STATE });
      notify('All demo data cleared');
    },
  }), [update, notify]);

  const page = ['home', 'surplus', 'route', 'shelter', 'certificate', 'board'].includes(route) ? route : 'home';

  return (
    <div className={`app page-${page}`}>
      {page !== 'board' && <Header page={page} go={go} stats={stats} lang={state.lang} setLang={actions.setAppLang} />}
      <main className="main">
        {page === 'home' && <HomeView stats={stats} go={go} openAssistant={() => setAskOpen(true)} />}
        {page === 'surplus' && <SurplusView state={state} actions={actions} now={now} go={go} />}
        {page === 'route' && <RouteView state={state} actions={actions} now={now} notify={notify} go={go} />}
        {page === 'shelter' && <ShelterView state={state} actions={actions} stats={stats} go={go} notify={notify} />}
        {page === 'certificate' && <CertificateView state={state} actions={actions} stats={stats} go={go} />}
        {page === 'board' && <BoardView state={state} stats={stats} now={now} go={go} />}
      </main>
      {page !== 'certificate' && page !== 'board' && <Footer onReset={actions.resetAll} />}
      {page !== 'board' && page !== 'certificate' && (
        <Assistant open={askOpen} setOpen={setAskOpen} ctx={{ state, actions, stats, go, now }} />
      )}
      {toast && (
        <div key={toast.key} className={`toast toast-${toast.tone} no-print`} role="status" aria-live="polite">
          {toast.tone === 'ok' ? <CircleCheck size={18} /> : <TriangleAlert size={18} />}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

const claimedFor = (claims, batchId) => claims.filter((c) => c.batchId === batchId).length;

/* ------------------------------------------------------------------ */
/*  Home: illustration, how it works, functions panel                  */
/* ------------------------------------------------------------------ */

function HeroArt() {
  // Night scene: wedding venue on the left, a guest's car carrying a sealed box along a dashed road
  // to a collection point on the right. Hand-drawn SVG, no external images.
  return (
    <svg className="hero-art" viewBox="0 0 640 400" role="img" aria-label="Illustration: a guest drives a sealed food box from a wedding venue to a collection point at night">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1E2A3A" />
          <stop offset="1" stopColor="#3B3A4A" />
        </linearGradient>
        <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2F3B2F" />
          <stop offset="1" stopColor="#223022" />
        </linearGradient>
        <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FFD58A" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFD58A" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="640" height="400" rx="22" fill="url(#sky)" />
      {/* stars and moon */}
      {[[60, 40], [140, 70], [250, 30], [330, 80], [420, 45], [520, 30], [590, 90], [470, 110], [200, 110]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1.4} fill="#FFF6E0" opacity={0.85} />
      ))}
      <circle cx="560" cy="62" r="24" fill="#FFF3D6" />
      <circle cx="571" cy="54" r="22" fill="#2A3343" />
      {/* hills */}
      <path d="M0 250 C120 200 220 230 320 215 C430 198 520 225 640 205 V400 H0Z" fill="#283528" />
      <path d="M0 280 C140 255 260 270 380 262 C500 254 560 268 640 258 V400 H0Z" fill="url(#ground)" />

      {/* wedding venue */}
      <g transform="translate(36 150)">
        <ellipse cx="95" cy="70" rx="120" ry="80" fill="url(#glow)" />
        <path d="M10 130 V60 Q95 -10 180 60 V130Z" fill="#F4E7D3" />
        <path d="M10 60 Q95 -10 180 60" fill="none" stroke="#D95D39" strokeWidth="6" />
        <path d="M60 130 V85 Q95 50 130 85 V130Z" fill="#D95D39" />
        <path d="M74 130 V92 Q95 70 116 92 V130Z" fill="#FFD58A" />
        <rect x="22" y="78" width="22" height="26" rx="3" fill="#FFD58A" />
        <rect x="146" y="78" width="22" height="26" rx="3" fill="#FFD58A" />
        {/* string lights */}
        <path d="M-6 40 Q95 -40 196 40" fill="none" stroke="#8C7B63" strokeWidth="1.5" />
        {Array.from({ length: 11 }).map((_, i) => {
          const tt = i / 10;
          const x = -6 + 202 * tt;
          const y = (1 - tt) * (1 - tt) * 40 + 2 * (1 - tt) * tt * -40 + tt * tt * 40;
          return <circle key={i} cx={x} cy={y + 4} r="3.2" fill={i % 2 ? '#FFD58A' : '#F7A072'} />;
        })}
        {/* marigold garland */}
        <path d="M60 85 Q95 105 130 85" fill="none" stroke="#F2A541" strokeWidth="5" strokeDasharray="1 6" strokeLinecap="round" />
        <text x="95" y="152" textAnchor="middle" fill="#F4E7D3" fontSize="13" fontFamily="system-ui, sans-serif" fontWeight="600">Wedding venue</text>
      </g>

      {/* road */}
      <path d="M230 300 C320 260 380 330 470 300 S590 270 610 280" fill="none" stroke="#1A211A" strokeWidth="26" strokeLinecap="round" />
      <path d="M230 300 C320 260 380 330 470 300 S590 270 610 280" fill="none" stroke="#F7A072" strokeWidth="3" strokeDasharray="10 10" strokeLinecap="round" />

      {/* car with box */}
      <g transform="translate(338 262)">
        <ellipse cx="34" cy="38" rx="40" ry="5" fill="#000" opacity="0.25" />
        <path d="M2 26 Q4 12 18 10 L28 0 H52 L64 12 Q72 14 72 26 V32 H2Z" fill="#D95D39" />
        <path d="M30 3 H50 L59 12 H24Z" fill="#BFD7EA" />
        <rect x="34" y="-14" width="22" height="16" rx="2" fill="#F4E7D3" stroke="#1B6B50" strokeWidth="2" />
        <path d="M34 -8 H56" stroke="#1B6B50" strokeWidth="2" />
        <circle cx="18" cy="32" r="7" fill="#1F1B16" />
        <circle cx="56" cy="32" r="7" fill="#1F1B16" />
        <circle cx="18" cy="32" r="2.5" fill="#8C857B" />
        <circle cx="56" cy="32" r="2.5" fill="#8C857B" />
        <path d="M74 20 L104 12 L104 30Z" fill="#FFD58A" opacity="0.35" />
      </g>

      {/* collection point */}
      <g transform="translate(500 178)">
        <ellipse cx="55" cy="60" rx="80" ry="60" fill="url(#glow)" />
        <path d="M10 100 V48 L55 14 L100 48 V100Z" fill="#E6F1EC" />
        <path d="M2 52 L55 10 L108 52" fill="none" stroke="#1B6B50" strokeWidth="7" strokeLinejoin="round" />
        <rect x="42" y="64" width="26" height="36" rx="3" fill="#1B6B50" />
        <path d="M55 40 c-6 -8 -18 -2 -12 8 l12 10 l12 -10 c6 -10 -6 -16 -12 -8Z" fill="#D95D39" />
        <text x="55" y="122" textAnchor="middle" fill="#E6F1EC" fontSize="13" fontFamily="system-ui, sans-serif" fontWeight="600">Collection point</text>
      </g>

      {/* OTP bubble */}
      <g transform="translate(420 212)">
        <rect x="0" y="0" width="86" height="34" rx="10" fill="#FFFFFF" />
        <path d="M18 34 L26 44 L32 34Z" fill="#FFFFFF" />
        <text x="43" y="22" textAnchor="middle" fontSize="14" fontWeight="800" fontFamily="ui-monospace, monospace" fill="#1F1B16" letterSpacing="3">OTP ✓</text>
      </g>
    </svg>
  );
}

const FEATURES = [
  { title: 'Temperature safety estimator', text: 'Countdown per batch at 14, 24 or 36°C, with an automatic safety lock.', Icon: Thermometer, go: 'surplus' },
  { title: 'Log a surplus batch', text: 'Food type, number of sealed boxes, ready time and declared contents.', Icon: Package, go: 'surplus' },
  { title: 'Smart route match', text: "Suggests the route on the guest's way that still needs meals.", Icon: Compass, go: 'route' },
  { title: 'Four Jabalpur corridors map', text: 'Venue, collection points and dashed routes on OpenStreetMap.', Icon: MapPin, go: 'route' },
  { title: 'Boarding-pass style guest pass', text: 'Unique Gate OTP, QR code, Hindi or English, Speak OTP, WhatsApp.', Icon: Ticket, go: 'route' },
  { title: 'OTP handover check', text: 'Each OTP works once. Wrong or reused codes are rejected.', Icon: KeyRound, go: 'shelter' },
  { title: 'Meal requests per point', text: 'Shelters say how many meals they need tonight.', Icon: Target, go: 'shelter' },
  { title: 'Chain of custody and CSV', text: 'Time-stamped log of every box, exportable for Excel.', Icon: History, go: 'shelter' },
  { title: 'Host impact certificate', text: 'Printable A4 certificate with the verified meal count.', Icon: Award, go: 'certificate' },
  { title: 'Live Rescue Board', text: 'Venue gate display with live countdowns and route needs.', Icon: MonitorPlay, go: 'board' },
  { title: 'Built-in assistant', text: 'Ask in English or Hindi. It answers and does the task for you.', Icon: Bot, go: 'assistant' },
];

function HomeView({ stats, go, openAssistant }) {
  const steps = [
    { Icon: Utensils, text: 'Kitchen logs sealed boxes' },
    { Icon: Car, text: 'Guest takes one on the way home' },
    { Icon: KeyRound, text: 'Shelter verifies with OTP' },
    { Icon: Award, text: 'Host gets an impact certificate' },
  ];
  return (
    <div className="view">
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Leftover Express · {t('Jabalpur food rescue')}</span>
          <h1>{t('Wedding leftovers ride home with the guests.')}</h1>
          <p className="lede">{t('Leftover Express turns guests who are already driving home into a food-rescue network for Jabalpur. One sealed box, one short detour, one verified handover.')}</p>
          <div className="hero-cta">
            <button type="button" className="btn btn-primary" onClick={() => go('surplus')}><Package size={18} /> {t('Start with a batch')}</button>
            <button type="button" className="btn btn-secondary" onClick={openAssistant}><Bot size={18} /> {t('Ask the assistant')}</button>
          </div>
          <div className="hero-stats">
            <span className="label">{t('Tonight so far')}</span>
            <div>
              <Kpi label={t('Meals logged as surplus')} value={stats.totalMeals} />
              <Kpi label={t('Boxes in transit')} value={stats.inTransit} />
              <Kpi label={t('Meals delivered')} value={stats.verifiedMeals} tone="green" />
            </div>
          </div>
        </div>
        <div className="hero-pic"><HeroArt /></div>
      </section>

      <section className="how" aria-labelledby="how-title">
        <h2 id="how-title">{t('How it works')}</h2>
        <ol className="steps">
          {steps.map((s, i) => (
            <li key={i}>
              <span className="step-n num">{i + 1}</span>
              <s.Icon size={22} />
              <span>{t(s.text)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="fx-title">
        <div className="list-head">
          <h2 id="fx-title">{t('Functions panel')}</h2>
          <span className="meta">{t('Every tool in one place. Tap any card to open it.')}</span>
        </div>
        <div className="fx-grid">
          {FEATURES.map((f) => (
            <button key={f.title} type="button" className={`fx ${f.go === 'assistant' ? 'fx-wide' : ''}`} onClick={() => (f.go === 'assistant' ? openAssistant() : go(f.go))}>
              <span className="fx-icon"><f.Icon size={20} /></span>
              <strong>{t(f.title)}</strong>
              <small>{t(f.text)}</small>
              <span className="fx-open">{t('Open')} <ChevronRight size={14} /></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Built-in assistant (rule-based, offline)                           */
/* ------------------------------------------------------------------ */

const tr = (en, hi) => (getLang() === 'hi' ? hi : en);

const FOOD_WORDS = [
  { id: 'paneer', words: ['paneer', 'dal', 'makhani', 'पनीर', 'दाल', 'gravy'] },
  { id: 'pulao', words: ['pulao', 'pulav', 'puri', 'poori', 'rice', 'पुलाव', 'पूरी', 'चावल'] },
  { id: 'mithai', words: ['mithai', 'sweet', 'sweets', 'snack', 'snacks', 'मिठाई', 'नाश्ता'] },
];
const AREA_WORDS = {
  'Jabalpur Junction': ['junction', 'station', 'जंक्शन', 'स्टेशन'],
  Sadar: ['sadar', 'सदर'],
  'Wright Town': ['wright', 'राइट'],
  'Medical College': ['medical', 'nscb', 'मेडिकल'],
  'Damoh Naka': ['damoh', 'दमोह'],
  'Vijay Nagar': ['vijay', 'विजय'],
  Garha: ['garha', 'गढ़ा', 'गढा'],
};
const has = (q, words) => words.some((w) => q.includes(w));
const toLatinDigits = (s) => s.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));

// Returns { text, run? } where run() performs the action and may return extra text.
function interpret(raw, ctx) {
  const q = toLatinDigits(raw.toLowerCase().trim());
  const { state, actions, stats, go, now } = ctx;
  if (!q) return { text: tr('Type something, or tap one of the suggestions.', 'कुछ लिखें, या कोई सुझाव टैप करें।') };

  // language
  if (has(q, ['hindi', 'हिन्दी', 'हिंदी'])) return { text: 'ठीक है, अब ऐप हिन्दी में है।', run: () => actions.setAppLang('hi') };
  if (has(q, ['english', 'अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश'])) return { text: 'Done. The app is now in English.', run: () => actions.setAppLang('en') };

  // help
  if (has(q, ['help', 'what can you', 'commands', 'मदद', 'क्या कर', 'hello', 'नमस्ते']) || q === 'hi') {
    return { text: tr(
      'I can run the app for you. Try: "add 5 boxes of paneer", "set summer", "which route for Garha", "claim a box", "verify 1234", "Vijay Nagar needs 20", "how many meals", "is the food safe", "open board", "certificate", or "Hindi".',
      'मैं ऐप चला सकता हूँ। आज़माएं: "5 डिब्बे पनीर जोड़ो", "गर्मी", "गढ़ा के लिए कौन सा रूट", "डिब्बा लो", "verify 1234", "विजय नगर 20 चाहिए", "कितने भोजन", "भोजन सुरक्षित है?", "बोर्ड खोलो", "प्रमाणपत्र", या "English"।',
    ) };
  }

  // verify OTP: any 4-digit number with verify words, or a bare 4-digit number
  const otpMatch = q.match(/\b(\d{4})\b/);
  if (otpMatch && (has(q, ['verify', 'otp', 'check', 'सत्यापित', 'जांच', 'ओटीपी']) || q === otpMatch[1])) {
    return { text: '', run: () => { const r = actions.verifyOtp(otpMatch[1]); go('shelter'); return r.msg; } };
  }

  // temperature
  if (has(q, ['summer', 'garmi', 'गर्मी', '36°', '36c', '36 c'])) return { text: tr('Switched to Peak Summer, 36°C. Countdowns are shorter now.', 'तेज़ गर्मी 36°C चुना। अब उलटी गिनती कम है।'), run: () => actions.setTemp('summer') };
  if (has(q, ['winter', 'sardi', 'सर्दी', '14°', '14c', '14 c'])) return { text: tr('Switched to Winter Night, 14°C. Countdowns are longer now.', 'सर्दी की रात 14°C चुना। अब उलटी गिनती ज़्यादा है।'), run: () => actions.setTemp('winter') };
  if (has(q, ['pleasant', 'normal weather', 'सुहावना', '24°', '24c', '24 c'])) return { text: tr('Switched to Pleasant Weather, 24°C.', 'सुहावना मौसम 24°C चुना।'), run: () => actions.setTemp('pleasant') };

  // meal requests: "<area> needs 20" / "need 20 at <area>"
  const area = Object.keys(AREA_WORDS).find((a) => has(q, AREA_WORDS[a]));
  const num = q.match(/\b(\d{1,3})\b/);
  if (area && num && has(q, ['need', 'request', 'चाहिए', 'ज़रूरत', 'जरूरत'])) {
    const cor = CORRIDORS.find((c) => c.areas.includes(area));
    return {
      text: tr(`Set ${num[1]} meals needed at ${cor.dest} (Route ${cor.id}).`, `${cor.dest} (रूट ${cor.id}) पर ${num[1]} भोजन की ज़रूरत दर्ज की।`),
      run: () => actions.setNeed(cor.id, Number(num[1])),
    };
  }

  // add batch
  const food = FOOD_WORDS.find((f) => has(q, f.words));
  if (food && (has(q, ['add', 'log', 'create', 'new', 'batch', 'box', 'जोड़', 'जोड', 'बैच', 'डिब्बे', 'दर्ज']) || num)) {
    const boxes = Math.max(1, Math.min(200, Number(num?.[1]) || 6));
    const f = foodById(food.id);
    return {
      text: tr(`Logged ${boxes} sealed boxes of ${f.name} (${boxes * MEALS_PER_BOX} meals). The countdown has started.`, `${t(f.name)} के ${boxes} सीलबंद डिब्बे (${boxes * MEALS_PER_BOX} भोजन) दर्ज किए। उलटी गिनती शुरू।`),
      run: () => { actions.addBatch({ foodId: food.id, boxes, readyMinAgo: 0, tags: DEFAULT_TAGS[food.id] || [] }); go('surplus'); },
    };
  }

  // route suggestion for an area
  if (area) {
    const rec = recommendCorridor({ ...state, guestDest: area });
    const cor = corridorById(rec?.id);
    return {
      text: tr(`For ${area}, take Route ${cor.id}: ${cor.via.join(' → ')}. Drop at ${cor.dest}, about ${cor.travelMin} min with a +${cor.detourMin} min detour (prototype estimate).`,
        `${area} के लिए रूट ${cor.id} लें: ${cor.via.join(' → ')}। ${cor.dest} पर जमा करें, लगभग ${cor.travelMin} मिनट, +${cor.detourMin} मिनट अतिरिक्त (अनुमान)।`),
      run: () => { actions.setGuestDest(area); actions.setCorridor(cor.id); go('route'); },
    };
  }

  // select route by letter
  const routeMatch = q.match(/\b(?:route|रूट)\s*([abcd])\b/);
  if (routeMatch) {
    const cor = corridorById(routeMatch[1].toUpperCase());
    return { text: tr(`Route ${cor.id} selected: ${cor.via.join(' → ')}.`, `रूट ${cor.id} चुना: ${cor.via.join(' → ')}।`), run: () => { actions.setCorridor(cor.id); go('route'); } };
  }

  // claim a box
  if (has(q, ['claim', 'take a box', 'give a box', 'डिब्बा लो', 'डिब्बा दो', 'क्लेम'])) {
    const nameMatch = raw.match(/(?:for|को)\s+([A-Za-zऀ-ॿ][A-Za-zऀ-ॿ ]{0,30})/);
    const candidates = state.batches.filter((b) => !b.diverted && b.boxes - claimedFor(state.claims, b.id) > 0 && safetyOf(b, state.tempId, now).level !== 'lock');
    if (candidates.length === 0) return { text: tr('No box can be claimed right now: either no batch is logged or every batch is past its safety lock.', 'अभी कोई डिब्बा नहीं दिया जा सकता: या तो बैच नहीं है या सभी पर सुरक्षा लॉक है।') };
    const b = candidates[0];
    return {
      text: '',
      run: () => {
        const c = actions.claimBox({ batchId: b.id, guestName: nameMatch ? nameMatch[1].trim() : '' });
        go('route');
        if (!c) return tr('The claim could not be completed.', 'क्लेम पूरा नहीं हो सका।');
        const cor = corridorById(c.corridorId);
        return tr(`Pass ${c.passId} issued on Route ${cor.id} to ${cor.dest}. Gate OTP: ${c.otp}.`, `पास ${c.passId} रूट ${cor.id} पर ${cor.dest} के लिए जारी। गेट ओटीपी: ${c.otp}।`);
      },
    };
  }

  // safety / time left
  if (has(q, ['safe', 'time left', 'expire', 'countdown', 'सुरक्षित', 'कितना समय', 'समय बचा'])) {
    if (state.batches.length === 0) return { text: tr('No batches logged yet.', 'अभी कोई बैच दर्ज नहीं।') };
    const lines = state.batches.map((b) => {
      const sf = safetyOf(b, state.tempId, now);
      const d = splitDuration(sf.remainingMs);
      const st = b.diverted ? tr('diverted', 'हटाया गया') : sf.level === 'lock' ? tr('LOCKED, do not distribute', 'लॉक, न बांटें') : sf.level === 'warn' ? tr('closing soon', 'समय कम') : tr('within window', 'समय के भीतर');
      return `• ${t(sf.food.name)}: ${d.h}h ${pad(d.m)}m · ${st}`;
    });
    return { text: `${lines.join('\n')}\n${tr('These are prototype estimates, not FSSAI limits or proof of safety.', 'ये प्रोटोटाइप अनुमान हैं, FSSAI सीमा या सुरक्षा का प्रमाण नहीं।')}` };
  }

  // stats
  if (has(q, ['how many', 'stats', 'status', 'summary', 'impact', 'meals', 'कितने', 'कितना', 'भोजन', 'आंकड़े'])) {
    return { text: tr(
      `${stats.totalMeals} meals logged as surplus, ${stats.inTransit} boxes on the way, ${stats.verifiedCount} verified handovers and ${stats.verifiedMeals} meals delivered.`,
      `${stats.totalMeals} भोजन दर्ज, ${stats.inTransit} डिब्बे रास्ते में, ${stats.verifiedCount} सत्यापित हैंडओवर और ${stats.verifiedMeals} भोजन पहुंचे।`,
    ) };
  }

  // navigation
  const nav = [
    { words: ['board', 'display', 'बोर्ड'], page: 'board', en: 'Opening the Live Rescue Board.', hi: 'लाइव बोर्ड खोल रहा हूँ।' },
    { words: ['certificate', 'प्रमाणपत्र', 'सर्टिफिकेट'], page: 'certificate', en: 'Opening the host certificate.', hi: 'प्रमाणपत्र खोल रहा हूँ।' },
    { words: ['shelter', 'verify', 'शेल्टर'], page: 'shelter', en: 'Opening shelter verification.', hi: 'शेल्टर सत्यापन खोल रहा हूँ।' },
    { words: ['map', 'route', 'pass', 'नक्शा', 'पास'], page: 'route', en: 'Opening routes and the guest pass.', hi: 'रूट और अतिथि पास खोल रहा हूँ।' },
    { words: ['batch', 'surplus', 'food', 'temperature', 'बैच', 'तापमान'], page: 'surplus', en: 'Opening surplus food and temperature.', hi: 'बचा भोजन और तापमान खोल रहा हूँ।' },
    { words: ['home', 'होम'], page: 'home', en: 'Back to home.', hi: 'होम पर वापस।' },
    { words: ['csv', 'export', 'excel', 'log'], page: 'shelter', en: 'The chain-of-custody log with CSV export is at the bottom of Shelter & Impact.', hi: 'CSV वाला पूरा रिकॉर्ड शेल्टर पेज के नीचे है।' },
  ];
  const n = nav.find((x) => has(q, x.words));
  if (n) return { text: tr(n.en, n.hi), run: () => go(n.page) };

  if (has(q, ['reset', 'delete all', 'clear all'])) return { text: tr('For safety I do not delete data. Use "Reset demo data" at the bottom of the page.', 'सुरक्षा के लिए मैं डेटा नहीं मिटाता। पेज के नीचे "डेमो डेटा रीसेट करें" दबाएं।') };

  return { text: tr("Sorry, I didn't get that. Type \"help\" to see what I can do.", 'माफ़ करें, समझ नहीं आया। "मदद" लिखें।') };
}

const SUGGESTIONS = {
  en: ['help', 'add 5 boxes of paneer', 'set summer', 'which route for Garha', 'claim a box', 'how many meals', 'is the food safe', 'open board', 'Hindi'],
  hi: ['मदद', '5 डिब्बे पनीर जोड़ो', 'गर्मी', 'गढ़ा के लिए रूट', 'डिब्बा लो', 'कितने भोजन', 'भोजन सुरक्षित है?', 'बोर्ड खोलो', 'English'],
};

function Assistant({ open, setOpen, ctx }) {
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const lang = getLang();

  useEffect(() => {
    if (open && msgs.length === 0) {
      setMsgs([{ from: 'bot', text: tr('Namaste! I can log batches, suggest routes, claim boxes, verify OTPs and more. Type "help" or tap a suggestion.', 'नमस्ते! मैं बैच दर्ज करना, रूट सुझाना, डिब्बा देना, ओटीपी जांचना और बहुत कुछ कर सकता हूँ। "मदद" लिखें या सुझाव टैप करें।') }]);
    }
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, open]);

  const send = (text) => {
    const q = text.trim();
    if (!q) return;
    const res = interpret(q, ctx);
    let answer = res.text;
    if (res.run) {
      const extra = res.run();
      if (typeof extra === 'string' && extra) answer = answer ? `${answer}\n${extra}` : extra;
    }
    setMsgs((m) => [...m, { from: 'me', text: q }, { from: 'bot', text: answer }]);
    setInput('');
  };

  return (
    <div className="no-print">
      {!open && (
        <button type="button" className="ask-fab" onClick={() => setOpen(true)} aria-label={t('Open assistant')}>
          <Bot size={22} /> <span>{lang === 'hi' ? 'पूछें' : 'Ask'}</span>
        </button>
      )}
      {open && (
        <section className="ask-panel" role="dialog" aria-label={t('Ask Leftover Express')}>
          <header className="ask-head">
            <span className="ask-title"><Bot size={18} /> {t('Ask Leftover Express')}</span>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label={t('Close assistant')}><X size={16} /></button>
          </header>
          <p className="ask-note">{t('Works offline. Understands simple commands, no AI service.')}</p>
          <div className="ask-list" ref={listRef} aria-live="polite">
            {msgs.map((m, i) => <div key={i} className={`ask-msg ask-${m.from}`}>{m.text}</div>)}
          </div>
          <div className="ask-sugg" aria-label={t('Try:')}>
            {SUGGESTIONS[lang].map((s) => <button key={s} type="button" className="chip" onClick={() => send(s)}>{s}</button>)}
          </div>
          <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <input ref={inputRef} type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('Type a question or command…')} aria-label={t('Type a question or command…')} />
            <button type="submit" className="btn btn-primary" aria-label={t('Send')}><Send size={16} /></button>
          </form>
        </section>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Layout                                                             */
/* ------------------------------------------------------------------ */

function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <svg viewBox="0 0 64 64" width="32" height="32">
        <rect width="64" height="64" rx="14" fill="#D95D39" />
        <path d="M16 38h32a16 16 0 0 1-32 0Z" fill="#FAF7F2" />
        <path d="M24 30c0-4 4-5 4-9M32 30c0-4 4-5 4-9M40 30c0-4 4-5 4-9" stroke="#FAF7F2" strokeWidth="3.2" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  );
}

const NAV = [
  { id: 'home', n: '', label: 'Home', Icon: Home },
  { id: 'surplus', n: '01', label: 'Surplus Food', Icon: Utensils },
  { id: 'route', n: '02', label: 'Guest Route Pass', Icon: Route },
  { id: 'shelter', n: '03', label: 'Shelter & Impact', Icon: ShieldCheck },
  { id: 'board', n: '04', label: 'Live Board', Icon: MonitorPlay },
];

function Header({ page, go, stats, lang, setLang: setAppLang }) {
  return (
    <header className="header no-print">
      <div className="header-inner">
        <a className="brand" href="#/home" aria-label="Leftover Express home">
          <Logo />
          <span className="brand-text">
            <strong>Leftover Express</strong>
            <small>{t('Jabalpur food rescue')}</small>
          </span>
        </a>
        <nav className="nav" aria-label="Modules">
          {NAV.map(({ id, n, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${page === id || (page === 'certificate' && id === 'shelter') ? 'is-active' : ''}`}
              onClick={() => go(id)}
              title={t(label)}
              aria-current={page === id ? 'page' : undefined}
            >
              <Icon size={17} />
              {n && <span className="nav-n">{n}</span>}
              <span className="nav-label">{t(label)}</span>
            </button>
          ))}
        </nav>
        <div className="lang-switch lang-head" role="group" aria-label={t('Language')}>
          <Languages size={15} />
          <button type="button" className={lang === 'en' ? 'is-on' : ''} aria-pressed={lang === 'en'} onClick={() => setAppLang('en')}>EN</button>
          <button type="button" className={lang === 'hi' ? 'is-on' : ''} aria-pressed={lang === 'hi'} onClick={() => setAppLang('hi')} lang="hi">हिं</button>
        </div>
        <div className="header-stat" title="OTP-verified meals delivered">
          <span className="num">{stats.verifiedMeals}</span>
          <span>{t('meals verified')}</span>
        </div>
      </div>
    </header>
  );
}

function Footer({ onReset }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <footer className="footer no-print">
      <div className="footer-inner">
        <p>{t('Leftover Express prototype. Handling-time estimates, coordinates, distances and detours are illustrative demonstration values, not live navigation and not FSSAI limits. Data is stored only in this browser.')}</p>
        {confirm ? (
          <span className="reset-confirm">
            {t('Clear every batch, pass and verification?')}
            <button type="button" className="btn btn-danger btn-sm" onClick={() => { onReset(); setConfirm(false); }}>{t('Yes, clear')}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(false)}>{t('Cancel')}</button>
          </span>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(true)}>
            <RotateCcw size={15} /> {t('Reset demo data')}
          </button>
        )}
      </div>
    </footer>
  );
}

function SectionHead({ n, title, sub, right }) {
  return (
    <div className="section-head">
      <div>
        <span className="eyebrow">{t('Module {n}', { n })}</span>
        <h1>{t(title)}</h1>
        {sub && <p className="lede">{t(sub)}</p>}
      </div>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Module 1: Surplus food                                             */
/* ------------------------------------------------------------------ */

function TempSelector({ tempId, onChange, compact = false }) {
  return (
    <section className={`card temp-card ${compact ? 'is-compact' : ''}`} aria-labelledby="temp-title">
      <div className="card-head">
        <h2 id="temp-title"><Thermometer size={18} /> {t('Jabalpur Night Temperature')}</h2>
        <span className="tag">{t('Prototype estimator')}</span>
      </div>
      <div className="temp-options" role="radiogroup" aria-label="Jabalpur night temperature">
        {TEMPS.map(({ id, label, c, Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={tempId === id}
            className={`temp-option temp-${id} ${tempId === id ? 'is-selected' : ''}`}
            onClick={() => onChange(id)}
          >
            <Icon size={20} />
            <span className="temp-c num">{c}°C</span>
            <span className="temp-label">{t(label)}</span>
          </button>
        ))}
      </div>
      {!compact && (
        <div className="window-table" aria-label="Illustrative handling windows at selected temperature">
          {FOODS.map((f) => (
            <div key={f.id} className="window-row">
              <f.Icon size={16} />
              <span>{t(f.name)}</span>
              <strong className="num">{fmtHours(f.windows[tempId])}</strong>
            </div>
          ))}
          <p className="fine">{t('Illustrative estimate from the time food was ready. Not an FSSAI limit.')}</p>
        </div>
      )}
    </section>
  );
}

function Disclaimer() {
  return (
    <aside className="disclaimer" role="note">
      <Info size={18} />
      <p>
        <strong>{t('Prototype estimate, not a safety certification.')}</strong>{' '}
        {t('These handling windows are demonstration values. They are not FSSAI limits, and ambient temperature alone does not decide whether food is safe. Actual safety depends on how the food was prepared, its full temperature history, storage, packaging and validated food-safety procedures followed by trained handlers. When in doubt, do not distribute.')}
      </p>
    </aside>
  );
}

function BatchForm({ onAdd }) {
  const [foodId, setFoodId] = useState(FOODS[0].id);
  const [boxes, setBoxes] = useState(6);
  const [readyMinAgo, setReadyMinAgo] = useState(0);
  const [tags, setTags] = useState(DEFAULT_TAGS[FOODS[0].id]);
  const pickFood = (id) => { setFoodId(id); setTags(DEFAULT_TAGS[id] || []); };
  const toggleTag = (id) => setTags((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const submit = (e) => {
    e.preventDefault();
    const n = Math.max(1, Math.min(200, Math.round(Number(boxes) || 0)));
    onAdd({ foodId, boxes: n, readyMinAgo: Number(readyMinAgo), tags });
  };
  return (
    <form className="card form-card" onSubmit={submit}>
      <div className="card-head">
        <h2><Plus size={18} /> {t('Log surplus batch')}</h2>
      </div>
      <fieldset className="food-pick">
        <legend>{t('Food preset')}</legend>
        {FOODS.map((f) => (
          <label key={f.id} className={`food-option ${foodId === f.id ? 'is-selected' : ''}`}>
            <input type="radio" name="food" value={f.id} checked={foodId === f.id} onChange={() => pickFood(f.id)} />
            <f.Icon size={20} />
            <span>
              <strong>{t(f.name)}</strong>
              <small>{t(f.kind)}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="form-row">
        <label className="field">
          <span>{t('Sealed boxes')}</span>
          <div className="stepper">
            <button type="button" aria-label="Fewer boxes" onClick={() => setBoxes((b) => Math.max(1, Number(b) - 1))}>−</button>
            <input type="number" inputMode="numeric" min="1" max="200" value={boxes} onChange={(e) => setBoxes(e.target.value)} className="num" />
            <button type="button" aria-label="More boxes" onClick={() => setBoxes((b) => Math.min(200, Number(b) + 1))}>+</button>
          </div>
          <small className="num">{t('= {n} meals', { n: Math.max(0, Math.round(Number(boxes) || 0)) * MEALS_PER_BOX })}</small>
        </label>
        <label className="field">
          <span>{t('Food ready since')}</span>
          <select value={readyMinAgo} onChange={(e) => setReadyMinAgo(e.target.value)}>
            {READY_OPTIONS.map((m) => (
              <option key={m} value={m}>{m === 0 ? t('Just now') : `${m >= 60 ? `${Math.floor(m / 60)} h ` : ''}${m % 60 ? `${m % 60} min ` : ''}${t('ago')}`}</option>
            ))}
          </select>
          <small>{t('Countdown starts from this time')}</small>
        </label>
      </div>
      <fieldset className="tag-pick">
        <legend>{t('Declared contents')} <small>{t('(kitchen confirms)')}</small></legend>
        <div className="tag-row">
          {DIET_TAGS.map((tg) => (
            <label key={tg.id} className={`chip ${tags.includes(tg.id) ? 'is-on' : ''}`}>
              <input type="checkbox" checked={tags.includes(tg.id)} onChange={() => toggleTag(tg.id)} />
              <tg.Icon size={14} /> {t(tg.label)}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" className="btn btn-primary btn-block"><Package size={18} /> {t('Create batch')}</button>
    </form>
  );
}

function TagList({ tags, lang }) {
  if (!tags || tags.length === 0) return null;
  return (
    <span className="tag-list">
      {tags.map((id) => {
        const tg = tagById(id);
        if (!tg) return null;
        return <span key={id} className="mini-tag"><tg.Icon size={12} /> {lang ? (lang === 'hi' ? tg.hi : tg.label) : t(tg.label)}</span>;
      })}
    </span>
  );
}

function StatusPill({ level }) {
  if (level === 'lock') return <span className="pill pill-lock"><Lock size={14} /> {t('Safety lock')}</span>;
  if (level === 'warn') return <span className="pill pill-warn"><TriangleAlert size={14} /> {t('Closing soon')}</span>;
  return <span className="pill pill-ok"><ShieldCheck size={14} /> {t('Within window')}</span>;
}

function Countdown({ ms, size = 'lg' }) {
  const { h, m, s } = splitDuration(ms);
  return (
    <span className={`countdown countdown-${size} num`} aria-label={`${h} hours ${m} minutes remaining`}>
      <span>{h}</span><em>h</em> <span>{pad(m)}</span><em>m</em> <span className="sec">{pad(s)}s</span>
    </span>
  );
}

function BatchCard({ batch, claims, tempId, now, onRemove, onDivert, onRoute }) {
  const sf = safetyOf(batch, tempId, now);
  const claimed = claimedFor(claims, batch.id);
  const left = batch.boxes - claimed;
  const level = batch.diverted ? 'lock' : sf.level;
  return (
    <article className={`card batch-card level-${level} ${batch.diverted ? 'is-diverted' : ''}`}>
      <div className="batch-top">
        <div className="batch-food">
          <span className="food-icon"><sf.food.Icon size={20} /></span>
          <div>
            <h3>{t(sf.food.name)}</h3>
            <p className="meta">{t('Batch')} <span className="mono">{batch.id}</span> · {t('ready')} {fmtTime(batch.preparedAt)}</p>
            <TagList tags={batch.tags} />
          </div>
        </div>
        {batch.diverted ? <span className="pill pill-lock"><Recycle size={14} /> {t('Diverted')}</span> : <StatusPill level={sf.level} />}
      </div>

      <div className="batch-figures">
        <div>
          <span className="label">{t('Estimated handling time left')}</span>
          {batch.diverted ? <span className="countdown countdown-lg num muted">—</span> : <Countdown ms={sf.remainingMs} />}
        </div>
        <div className="figure-pair">
          <div><span className="label">{t('Boxes left')}</span><span className="big num">{left}<small>/{batch.boxes}</small></span></div>
          <div><span className="label">{t('Meals')}</span><span className="big num">{left * MEALS_PER_BOX}</span></div>
        </div>
      </div>

      {!batch.diverted && (
        <div className="meter" aria-hidden="true"><span style={{ width: `${sf.pct}%` }} /></div>
      )}
      <p className="meta">
        {t('Illustrative window at {c}°C:', { c: tempById(tempId).c })} <strong className="num">{fmtHours(sf.food.windows[tempId])}</strong>. {t('Claims close with {n} min left to allow for transit.', { n: LOCK_MIN })}
      </p>

      {!batch.diverted && sf.level === 'warn' && (
        <div className="alert alert-warn"><TriangleAlert size={16} /> {t('Estimated handling window is nearly over. Hand out remaining boxes now or prepare to divert.')}</div>
      )}
      {(batch.diverted || sf.level === 'lock') && (
        <div className="alert alert-lock">
          <ShieldAlert size={16} />
          <span>
            <strong>{t('Not for human consumption.')}</strong>{' '}
            {t('The prototype safety lock is active, so guest claiming is disabled. Direct this food away from people, for example to a composting or biogas partner, following local guidelines.')}
          </span>
        </div>
      )}

      <div className="batch-actions">
        {!batch.diverted && sf.level !== 'lock' && left > 0 && (
          <button type="button" className="btn btn-secondary" onClick={onRoute}><Route size={16} /> {t('Hand out on a route')}</button>
        )}
        {!batch.diverted && sf.level === 'lock' && left > 0 && (
          <button type="button" className="btn btn-danger" onClick={onDivert}><Recycle size={16} /> {t('Mark diverted')}</button>
        )}
        {claimed === 0 && (
          <button type="button" className="btn btn-ghost" onClick={onRemove}><Trash2 size={16} /> {t('Remove')}</button>
        )}
        {left === 0 && <span className="meta"><PackageCheck size={15} /> {t('All boxes claimed')}</span>}
      </div>
    </article>
  );
}

function SurplusView({ state, actions, now, go }) {
  const totalLeft = state.batches.filter((b) => !b.diverted).reduce((a, b) => a + b.boxes - claimedFor(state.claims, b.id), 0);
  return (
    <div className="view">
      <SectionHead
        n="01"
        title="Surplus Food Management"
        sub="Log sealed surplus boxes from the wedding kitchen and watch the estimated handling window for each batch."
        right={
          <div className="head-kpis">
            <Kpi label={t('Batches')} value={state.batches.length} />
            <Kpi label={t('Boxes available')} value={totalLeft} />
          </div>
        }
      />
      <div className="grid-surplus">
        <div className="stack">
          <TempSelector tempId={state.tempId} onChange={actions.setTemp} />
          <BatchForm onAdd={actions.addBatch} />
        </div>
        <div className="stack">
          <div className="list-head">
            <h2>{t('Live batches')}</h2>
            <span className="meta">{tempById(state.tempId).c}°C · {t(tempById(state.tempId).label)}</span>
          </div>
          {state.batches.length === 0 ? (
            <div className="card empty">
              <Package size={28} />
              <h3>{t('No surplus batches yet')}</h3>
              <p>{t('Log the first batch with the form. Each sealed box holds {n} meals.', { n: MEALS_PER_BOX })}</p>
            </div>
          ) : (
            state.batches.map((b) => (
              <BatchCard
                key={b.id}
                batch={b}
                claims={state.claims}
                tempId={state.tempId}
                now={now}
                onRemove={() => actions.removeBatch(b.id)}
                onDivert={() => actions.divertBatch(b.id)}
                onRoute={() => go('route')}
              />
            ))
          )}
          <Disclaimer />
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value, tone }) {
  return (
    <div className={`kpi ${tone ? `kpi-${tone}` : ''}`}>
      <span className="num">{value}</span>
      <small>{label}</small>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Module 2: Routes, map, guest pass                                  */
/* ------------------------------------------------------------------ */

function pinIcon(kind, selected) {
  const color = kind === 'venue' ? '#D95D39' : '#1B6B50';
  const size = selected ? 38 : 28;
  const inner = kind === 'venue'
    ? '<path d="M8 13h8M12 9v8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'
    : '<path d="M8.5 12.5l2.3 2.3 4.7-4.8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  return L.divIcon({
    className: `pin pin-${kind} ${selected ? 'pin-selected' : ''}`,
    html: `<svg viewBox="0 0 24 32" width="${size * 0.75}" height="${size}"><path d="M12 31s10-11.2 10-19A10 10 0 0 0 2 12c0 7.8 10 19 10 19Z" fill="${color}" stroke="#fff" stroke-width="1.5"/>${inner}</svg>`,
    iconSize: [size * 0.75, size],
    iconAnchor: [(size * 0.75) / 2, size],
    popupAnchor: [0, -size + 4],
  });
}

function CorridorMap({ corridorId, onSelect }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    const map = L.map(el.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers(); // one redraw per selection: no duplicate markers or stacked lines

    CORRIDORS.filter((c) => c.id !== corridorId).forEach((c) => {
      const line = L.polyline(c.path, { color: '#8C857B', weight: 3, opacity: 0.45, dashArray: '4 8' }).addTo(layer);
      line.on('click', () => onSelect(c.id));
      line.bindTooltip(`Route ${c.id}: ${c.title}`, { sticky: true });
      L.marker(c.point, { icon: pinIcon('point', false), title: c.dest })
        .bindPopup(`<strong>${c.dest}</strong><br>${c.destArea}<br><em>Route ${c.id}, not selected</em>`)
        .on('dblclick', () => onSelect(c.id))
        .addTo(layer);
    });

    const sel = corridorById(corridorId);
    L.polyline(sel.path, { color: '#FFFFFF', weight: 9, opacity: 0.9 }).addTo(layer);
    L.polyline(sel.path, { color: '#D95D39', weight: 5, opacity: 1, dashArray: '10 9', lineCap: 'round' }).addTo(layer);
    L.marker(sel.point, { icon: pinIcon('point', true), title: sel.dest, zIndexOffset: 500 })
      .bindPopup(`<strong>${sel.dest}</strong><br>${sel.destArea}<br>Suggested collection point · Route ${sel.id}<br>Est. ${sel.travelMin} min ride, +${sel.detourMin} min detour (prototype estimate)`)
      .addTo(layer);
    L.marker(VENUE.pos, { icon: pinIcon('venue', true), title: VENUE.name, zIndexOffset: 1000 })
      .bindPopup(`<strong>${VENUE.name}</strong><br>${VENUE.area}<br>Sealed boxes leave from here`)
      .addTo(layer);

    map.fitBounds(L.latLngBounds(sel.path).pad(0.35), { animate: true, maxZoom: 15 });
  }, [corridorId, onSelect]);

  return (
    <div className="map-wrap">
      <div ref={el} className="map" role="region" aria-label="Map of Jabalpur route corridors" />
      <div className="map-legend">
        <span><i className="dot dot-venue" /> {t('Venue')}</span>
        <span><i className="dot dot-point" /> {t('Collection point')}</span>
        <span><i className="dash" /> {t('Selected route')}</span>
        <span><i className="dash dash-muted" /> {t('Other routes')}</span>
      </div>
    </div>
  );
}

function GuestDestination({ state, actions, rec }) {
  return (
    <section className="card dest-card" aria-labelledby="dest-title">
      <div className="card-head">
        <h2 id="dest-title"><Compass size={18} /> {t('Where is the guest headed?')}</h2>
        {state.guestDest && <button type="button" className="btn btn-ghost btn-sm" onClick={() => actions.setGuestDest('')}>{t('Clear')}</button>}
      </div>
      <div className="tag-row">
        {AREAS.map((a) => (
          <button key={a} type="button" className={`chip ${state.guestDest === a ? 'is-on' : ''}`} aria-pressed={state.guestDest === a} onClick={() => actions.setGuestDest(state.guestDest === a ? '' : a)}>
            {a}
          </button>
        ))}
      </div>
      {rec ? (
        <div className="rec">
          <Sparkles size={16} />
          <span><strong>{t('Suggested: Route {id}', { id: rec.id })}</strong> · {rec.reason}</span>
          {rec.id !== state.corridorId && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => actions.setCorridor(rec.id)}>{t('Use Route {id}', { id: rec.id })}</button>
          )}
        </div>
      ) : (
        <p className="fine">{t("Pick the guest's area, or set tonight's meal needs in Module 03, to get a route suggestion.")}</p>
      )}
    </section>
  );
}

function CorridorCards({ state, corridorId, onSelect, rec }) {
  return (
    <div className="corridor-list" role="radiogroup" aria-label="Route corridors">
      {CORRIDORS.map((c) => {
        const on = c.id === corridorId;
        const prog = corridorProgress(state, c.id);
        return (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={on}
            className={`corridor ${on ? 'is-selected' : ''}`}
            onClick={() => onSelect(c.id)}
          >
            <span className="corridor-id">{c.id}</span>
            <span className="corridor-body">
              <span className="corridor-path">{c.via.join(' → ')}{rec?.id === c.id && <span className="rec-badge"><Sparkles size={11} /> {t('Suggested')}</span>}</span>
              <span className="corridor-ends">
                <span><small>{t('Start')}</small>{VENUE.area.split(',')[0]}</span>
                <ChevronRight size={14} />
                <span><small>{t('Destination')}</small>{c.dest}</span>
              </span>
              <span className="corridor-figs num">
                <span><Clock size={14} /> ~{c.travelMin} min</span>
                <span><Navigation size={14} /> {t('+{n} min detour', { n: c.detourMin })}</span>
                <span><MapPin size={14} /> ~{c.km} km</span>
              </span>
              {prog.need > 0 && (
                <span className="need">
                  <span className="need-bar"><i style={{ width: `${Math.min(100, (prog.sent / prog.need) * 100)}%` }} /></span>
                  <span className="num">{prog.remaining > 0 ? t('{n} more meals needed', { n: prog.remaining }) : t('Request covered')} · {prog.sent}/{prog.need}</span>
                </span>
              )}
            </span>
            <span className="corridor-check">{on ? <Check size={16} /> : null}</span>
          </button>
        );
      })}
      <p className="fine">{t('Times, distances and detours are prototype estimates from approximate coordinates, not live navigation.')}</p>
    </div>
  );
}

function ClaimPanel({ state, actions, now, notify }) {
  const corridor = corridorById(state.corridorId);
  const candidates = state.batches.filter((b) => !b.diverted && b.boxes - claimedFor(state.claims, b.id) > 0);
  const [batchId, setBatchId] = useState('');
  const [guest, setGuest] = useState('');
  const chosen = candidates.find((b) => b.id === batchId) || candidates[0];
  const sf = chosen ? safetyOf(chosen, state.tempId, now) : null;
  const locked = sf?.level === 'lock';

  const claim = () => {
    if (!chosen || locked) return;
    const c = actions.claimBox({ batchId: chosen.id, guestName: guest });
    notify(c ? `Box claimed. Gate OTP ${c.otp} issued for ${corridor.dest}` : 'Claim could not be completed', c ? 'ok' : 'warn');
    if (c) setGuest('');
  };

  return (
    <section className="card claim-card" aria-labelledby="claim-title">
      <div className="card-head">
        <h2 id="claim-title"><Users size={18} /> {t('Guest claims a sealed box')}</h2>
        <span className="tag">{t('Route {id}', { id: corridor.id })}</span>
      </div>
      {candidates.length === 0 ? (
        <div className="empty-inline">
          <Package size={20} />
          <p>{t('No boxes available. Log a surplus batch in')} <a href="#/surplus">{t('Module {n}', { n: '01' })}</a> {t('first.')}</p>
        </div>
      ) : (
        <>
          <label className="field">
            <span>{t('Batch')}</span>
            <select value={chosen.id} onChange={(e) => setBatchId(e.target.value)}>
              {candidates.map((b) => {
                const s = safetyOf(b, state.tempId, now);
                return (
                  <option key={b.id} value={b.id}>
                    {t(foodById(b.foodId).name)} · {b.boxes - claimedFor(state.claims, b.id)} {t('Boxes left').toLowerCase()}{s.level === 'lock' ? ' · LOCKED' : ''}
                  </option>
                );
              })}
            </select>
          </label>
          <div className={`claim-status level-${sf.level}`}>
            <StatusPill level={sf.level} />
            <Countdown ms={sf.remainingMs} size="md" />
            <span className="meta">{tempById(state.tempId).c}°C</span>
          </div>
          {sf.level === 'warn' && (
            <div className="alert alert-warn"><TriangleAlert size={16} /> {t('Handling window nearly over. Only claim if the guest is leaving now.')}</div>
          )}
          {locked && (
            <div className="alert alert-lock">
              <ShieldAlert size={16} />
              <span><strong>{t('Claiming disabled.')}</strong> {t('The prototype safety lock is active for this batch. Do not give it to guests; divert it away from human consumption.')}</span>
            </div>
          )}
          <label className="field">
            <span>{t('Guest name')} <small>{t('(optional)')}</small></span>
            <input type="text" value={guest} maxLength={40} placeholder={t('Name shown on the pass')} onChange={(e) => setGuest(e.target.value)} />
          </label>
          <button type="button" className="btn btn-primary btn-block" disabled={locked} onClick={claim}>
            {locked ? <Lock size={18} /> : <Ticket size={18} />}
            {locked ? t('Claim locked') : t('Claim 1 box · {n} meals', { n: MEALS_PER_BOX })}
          </button>
        </>
      )}
    </section>
  );
}

const PASS_T = {
  en: {
    kind: 'Guest Route Pass', corridor: 'Corridor', venue: 'Venue', drop: 'Drop at', contents: 'Contents', box: 'Box',
    food: 'Food', guest: 'Guest', issued: 'Issued', pass: 'Pass ID', otp: 'Gate OTP', transit: 'In transit',
    handed: 'Handed over', declared: 'Declared contents', guestDefault: 'Guest',
    boxLine: (m) => <><span className="num">1</span> sealed box = <span className="num">{m}</span> meals</>,
    boxText: (m) => `1 sealed box = ${m} meals`,
    show: 'Show this OTP to the shelter volunteer at handover.',
    speak: (otp) => `Leftover Express gate O T P. ${otp.split('').join(', ')}. Again: ${otp.split('').join(', ')}.`,
    voice: 'en-IN',
  },
  hi: {
    kind: 'अतिथि रूट पास', corridor: 'मार्ग', venue: 'आयोजन स्थल', drop: 'यहाँ जमा करें', contents: 'सामग्री', box: 'डिब्बा',
    food: 'भोजन', guest: 'अतिथि', issued: 'जारी', pass: 'पास आईडी', otp: 'गेट ओटीपी', transit: 'रास्ते में',
    handed: 'सौंपा गया', declared: 'घोषित सामग्री', guestDefault: 'अतिथि',
    boxLine: (m) => <><span className="num">1</span> सीलबंद डिब्बा = <span className="num">{m}</span> भोजन</>,
    boxText: (m) => `1 सीलबंद डिब्बा = ${m} भोजन`,
    show: 'सौंपते समय यह ओटीपी स्वयंसेवक को बताएं।',
    speak: (otp) => `लेफ्टओवर एक्सप्रेस गेट ओटीपी. ${otp.split('').join(', ')}. फिर से: ${otp.split('').join(', ')}.`,
    voice: 'hi-IN',
  },
};

function passText(claim, lang = 'en', tags = []) {
  const pt = PASS_T[lang] || PASS_T.en;
  const c = corridorById(claim.corridorId);
  const declared = tags.map((id) => (lang === 'hi' ? tagById(id)?.hi : tagById(id)?.label)).filter(Boolean).join(', ');
  return [
    `Leftover Express · ${pt.kind}`,
    `${pt.pass}: ${claim.passId}`,
    `${pt.corridor} ${c.id}: ${c.via.join(' → ')}`,
    `${pt.venue}: ${VENUE.name}, ${VENUE.area}`,
    `${pt.drop}: ${c.dest} (${c.destArea})`,
    `${pt.contents}: ${pt.boxText(claim.meals)} (${foodById(claim.foodId).name})`,
    declared ? `${pt.declared}: ${declared}` : null,
    `${pt.otp}: ${claim.otp}`,
    pt.show,
  ].filter(Boolean).join('\n');
}

function speakOtp(otp, lang, notify) {
  const pt = PASS_T[lang] || PASS_T.en;
  if (!('speechSynthesis' in window)) {
    notify('Voice readout is not supported in this browser', 'warn');
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(pt.speak(otp));
    u.lang = pt.voice;
    u.rate = 0.85;
    const v = window.speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith(pt.voice.slice(0, 2)));
    if (v) u.voice = v;
    window.speechSynthesis.speak(u);
    notify(lang === 'hi' ? 'ओटीपी बोला जा रहा है' : 'Reading the OTP aloud');
  } catch {
    notify('Voice readout failed in this browser', 'warn');
  }
}

function PassTicket({ claim, batch, lang, onLang, notify }) {
  const [qr, setQr] = useState('');
  const pt = PASS_T[lang] || PASS_T.en;
  const c = corridorById(claim.corridorId);
  const food = foodById(claim.foodId);
  const tags = batch?.tags || [];
  const verified = claim.status === 'verified';

  useEffect(() => {
    let live = true;
    const payload = `LEFTOVEREXPRESS|PASS:${claim.passId}|ROUTE:${c.id}|BOX:${claim.batchId}-${claim.boxNo}|DROP:${c.code}|MEALS:${claim.meals}`;
    QRCode.toDataURL(payload, { margin: 1, width: 220, errorCorrectionLevel: 'M', color: { dark: '#1F1B16', light: '#FFFFFF' } })
      .then((url) => { if (live) setQr(url); })
      .catch(() => { if (live) setQr(''); });
    return () => { live = false; };
  }, [claim.passId, claim.batchId, claim.boxNo, claim.meals, c.id, c.code]);

  const onCopy = async () => {
    const ok = await copyText(passText(claim, lang, tags));
    notify(ok ? 'Pass copied to clipboard' : 'Copy failed: select the text manually', ok ? 'ok' : 'warn');
  };
  const onShare = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(passText(claim, lang, tags))}`, '_blank', 'noopener');
  };

  return (
    <div className="ticket-zone">
      <div className="lang-switch" role="group" aria-label="Pass language">
        <Languages size={15} />
        <button type="button" className={lang === 'en' ? 'is-on' : ''} aria-pressed={lang === 'en'} onClick={() => onLang('en')}>English</button>
        <button type="button" className={lang === 'hi' ? 'is-on' : ''} aria-pressed={lang === 'hi'} onClick={() => onLang('hi')} lang="hi">हिन्दी</button>
      </div>
      <article className={`ticket ${verified ? 'is-verified' : ''}`} aria-label={`Guest pass ${claim.passId}`} lang={lang}>
        <header className="ticket-head">
          <span className="ticket-brand"><Logo /> Leftover Express</span>
          <span className="ticket-kind">{pt.kind}</span>
        </header>
        <div className="ticket-route">
          <div>
            <span className="code">{VENUE.code}</span>
            <small>Civil Lines</small>
          </div>
          <div className="ticket-line">
            <span>Route {c.id}</span>
            <i />
            <span className="num">~{c.travelMin} min</span>
          </div>
          <div className="right">
            <span className="code">{c.code}</span>
            <small>{c.via[c.via.length - 1]}</small>
          </div>
        </div>
        <dl className="ticket-grid">
          <div><dt>{pt.corridor}</dt><dd>{c.via.join(' → ')}</dd></div>
          <div><dt>{pt.venue}</dt><dd>{VENUE.name}, {VENUE.area}</dd></div>
          <div><dt>{pt.drop}</dt><dd>{c.dest}</dd></div>
          <div className="half"><dt>{pt.contents}</dt><dd>{pt.boxLine(claim.meals)}</dd></div>
          <div className="half"><dt>{pt.box}</dt><dd className="mono">{claim.batchId}-{pad(claim.boxNo)}</dd></div>
          <div className="half"><dt>{pt.food}</dt><dd>{food.name}</dd></div>
          <div className="half"><dt>{pt.guest}</dt><dd>{claim.guestName || pt.guestDefault}</dd></div>
          {tags.length > 0 && <div><dt>{pt.declared}</dt><dd><TagList tags={tags} lang={lang} /></dd></div>}
          <div className="half"><dt>{pt.issued}</dt><dd className="num">{fmtTime(claim.claimedAt)}</dd></div>
          <div className="half"><dt>{pt.pass}</dt><dd className="mono">{claim.passId}</dd></div>
        </dl>
        <div className="perforation" aria-hidden="true" />
        <div className="ticket-stub">
          <div className="otp-block">
            <span className="label">{pt.otp}</span>
            <div className="otp-digits num" aria-label={`Gate OTP ${claim.otp.split('').join(' ')}`}>
              {claim.otp.split('').map((d, i) => <span key={i}>{d}</span>)}
            </div>
            <span className={`pill ${verified ? 'pill-ok' : 'pill-transit'}`}>
              {verified ? <><CircleCheck size={14} /> {pt.handed} {fmtTime(claim.verifiedAt)}</> : <><Navigation size={14} /> {pt.transit}</>}
            </span>
          </div>
          <div className="qr-box">
            {qr ? <img src={qr} alt={`QR code for pass ${claim.passId}`} width="112" height="112" /> : <QrCode size={48} />}
            <small className="mono">{claim.passId}</small>
          </div>
        </div>
      </article>
      <div className="ticket-actions three">
        <button type="button" className="btn btn-secondary" onClick={onCopy}><Copy size={16} /> {t('Copy Pass')}</button>
        <button type="button" className="btn btn-secondary" onClick={() => speakOtp(claim.otp, lang, notify)}><Volume2 size={16} /> {t('Speak OTP')}</button>
        <button type="button" className="btn btn-whatsapp" onClick={onShare}><Share2 size={16} /> {t('WhatsApp Share')}</button>
      </div>
      <p className="fine center">{t('The QR holds the pass ID, route, box and drop point. The OTP is shared only at the gate. Declared contents come from the kitchen.')}</p>
    </div>
  );
}

function RouteView({ state, actions, now, notify, go }) {
  const corridor = corridorById(state.corridorId);
  const active = state.claims.find((c) => c.passId === state.activePassId) || state.claims[0];
  const rec = recommendCorridor(state);
  return (
    <div className="view">
      <SectionHead
        n="02"
        title="Guest Route Pass"
        sub="Guests heading home along a corridor carry one sealed box to a collection point on their way."
        right={
          <button type="button" className="temp-chip" onClick={() => go('surplus')} title="Change temperature in Module 01">
            <Thermometer size={16} /> <span className="num">{tempById(state.tempId).c}°C</span> {t(tempById(state.tempId).label)}
          </button>
        }
      />
      <div className="grid-route">
        <div className="stack">
          <GuestDestination state={state} actions={actions} rec={rec} />
          <CorridorCards state={state} corridorId={state.corridorId} onSelect={actions.setCorridor} rec={rec} />
        </div>
        <div className="stack">
          <section className="card map-card">
            <div className="card-head">
              <h2><MapPin size={18} /> {t('Route {id}', { id: corridor.id })}: {corridor.title}</h2>
              <span className="tag tag-green">{t('Suggested')}: {corridor.dest}</span>
            </div>
            <CorridorMap corridorId={state.corridorId} onSelect={actions.setCorridor} />
            <div className="route-summary num">
              <div><small>{t('Start')}</small><strong>{VENUE.area}</strong></div>
              <div><small>{t('Destination')}</small><strong>{corridor.destArea}</strong></div>
              <div><small>{t('Est. travel')}</small><strong>~{corridor.travelMin} min</strong></div>
              <div><small>{t('Est. detour')}</small><strong>+{corridor.detourMin} min</strong></div>
            </div>
          </section>
        </div>
      </div>

      <div className="grid-pass">
        <ClaimPanel state={state} actions={actions} now={now} notify={notify} />
        <section className="pass-area" aria-labelledby="pass-title">
          <div className="list-head">
            <h2 id="pass-title">{t('Guest pass')}</h2>
            {state.claims.length > 1 && (
              <select className="select-sm" value={active?.passId} onChange={(e) => actions.setActivePass(e.target.value)} aria-label="Choose pass">
                {state.claims.map((c) => (
                  <option key={c.passId} value={c.passId}>{c.passId} · Route {c.corridorId} · {c.status === 'verified' ? 'verified' : 'in transit'}</option>
                ))}
              </select>
            )}
          </div>
          {active ? (
            <PassTicket key={active.passId} claim={active} batch={state.batches.find((b) => b.id === active.batchId)} lang={state.passLang} onLang={actions.setPassLang} notify={notify} />
          ) : (
            <div className="card empty">
              <Ticket size={28} />
              <h3>{t('No pass issued yet')}</h3>
              <p>{t('Claim a sealed box to generate a pass with its own Gate OTP and QR code.')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Module 3: Shelter verification and impact                          */
/* ------------------------------------------------------------------ */

function OtpVerify({ onVerify }) {
  const [digits, setDigits] = useState(['', '', '', '']);
  const [result, setResult] = useState(null);
  const refs = [useRef(null), useRef(null), useRef(null), useRef(null)];

  const setAt = (i, v) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) {
      // pasted a full code
      const next = clean.slice(0, 4).split('');
      while (next.length < 4) next.push('');
      setDigits(next);
      refs[Math.min(3, clean.length - 1)].current?.focus();
      return;
    }
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    setResult(null);
    if (clean && i < 3) refs[i + 1].current?.focus();
  };
  const onKey = (i, e) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) refs[i - 1].current?.focus();
  };
  const submit = (e) => {
    e.preventDefault();
    const r = onVerify(digits.join(''));
    setResult(r);
    if (r.ok) {
      setDigits(['', '', '', '']);
      refs[0].current?.focus();
    }
  };
  return (
    <form className="card otp-card" onSubmit={submit}>
      <div className="card-head">
        <h2><KeyRound size={18} /> {t('Verify Gate OTP')}</h2>
      </div>
      <p className="meta">{t('Ask the guest for the 4-digit OTP on their pass and enter it here at handover.')}</p>
      <div className="otp-inputs">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={refs[i]}
            className="num"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            value={d}
            aria-label={`OTP digit ${i + 1}`}
            onChange={(e) => setAt(i, e.target.value)}
            onKeyDown={(e) => onKey(i, e)}
          />
        ))}
      </div>
      <button type="submit" className="btn btn-green btn-block" disabled={digits.join('').length !== 4}>
        <ShieldCheck size={18} /> {t('Verify handover')}
      </button>
      {result && (
        <div className={`alert ${result.ok ? 'alert-ok' : 'alert-lock'}`} role="alert">
          {result.ok ? <CircleCheck size={16} /> : <CircleX size={16} />}
          <span>{result.msg}</span>
        </div>
      )}
    </form>
  );
}

function DeliveryRow({ claim, tags }) {
  const [show, setShow] = useState(false);
  const c = corridorById(claim.corridorId);
  const verified = claim.status === 'verified';
  return (
    <tr className={verified ? 'is-verified' : ''}>
      <td data-label={t('Pass')}><span className="mono">{claim.passId}</span><small>{claim.guestName || 'Guest'}</small></td>
      <td data-label={t('Destination')}>{c.dest}</td>
      <td data-label={t('Route')}><span className="route-badge">{c.id}</span> {c.via[1]}</td>
      <td data-label={t('Meals')} className="num strong">{claim.meals}{tags?.length > 0 && <TagList tags={tags} />}</td>
      <td data-label={t('OTP')}>
        <span className="otp-mask num">{verified || show ? claim.otp : `••${claim.otp.slice(2)}`}</span>
        {!verified && (
          <button type="button" className="icon-btn" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide OTP' : 'Show OTP'}>
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
      </td>
      <td data-label={t('Status')}>
        {verified
          ? <span className="pill pill-ok"><CircleCheck size={14} /> {t('Verified')} {fmtTime(claim.verifiedAt)}</span>
          : <span className="pill pill-transit"><Navigation size={14} /> {t('In transit')}</span>}
      </td>
    </tr>
  );
}

function NeedsEditor({ state, actions }) {
  return (
    <section className="card needs-card" aria-labelledby="needs-title">
      <div className="card-head">
        <h2 id="needs-title"><Target size={18} /> {t("Tonight's meal requests")}</h2>
        <span className="tag">{t('Set by each point')}</span>
      </div>
      <p className="meta">{t('Each collection point enters how many meals it can use tonight. Route suggestions send boxes where they are still needed.')}</p>
      <div className="needs">
        {CORRIDORS.map((c) => {
          const p = corridorProgress(state, c.id);
          return (
            <div key={c.id} className="need-row">
              <span className="route-badge">{c.id}</span>
              <span className="need-name">
                {c.dest}
                {p.need > 0
                  ? <small className="num">{t('{d} delivered · {w} on the way · {r} still needed', { d: p.delivered, w: p.sent - p.delivered, r: p.remaining })}</small>
                  : <small>{t('No request entered')}</small>}
                {p.need > 0 && <span className="need-bar"><i style={{ width: `${Math.min(100, (p.delivered / p.need) * 100)}%` }} /><b style={{ width: `${Math.min(100, (p.sent / p.need) * 100)}%` }} /></span>}
              </span>
              <span className="mini-stepper">
                <button type="button" aria-label={`Fewer meals for ${c.dest}`} onClick={() => actions.setNeed(c.id, p.need - 5)}><Minus size={14} /></button>
                <input className="num" inputMode="numeric" aria-label={`Meals needed at ${c.dest}`} value={p.need} onChange={(e) => actions.setNeed(c.id, e.target.value.replace(/\D/g, ''))} />
                <button type="button" aria-label={`More meals for ${c.dest}`} onClick={() => actions.setNeed(c.id, p.need + 5)}><Plus size={14} /></button>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const ACT_ICON = { batch: Package, divert: Recycle, claim: Ticket, verify: CircleCheck };

function ActivityLog({ state, notify, limit }) {
  const events = buildActivity(state);
  const [all, setAll] = useState(false);
  const shown = all || !limit ? events : events.slice(0, limit);
  const download = () => {
    try {
      const blob = new Blob(['﻿' + handoverCsv(state)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `leftover-express-handovers-${new Date().toLocaleDateString('en-CA')}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Handover log downloaded as CSV');
    } catch {
      notify('Download blocked here. Use Copy CSV instead.', 'warn');
    }
  };
  const copy = async () => {
    const ok = await copyText(handoverCsv(state));
    notify(ok ? 'CSV copied: paste it into Excel or Google Sheets' : 'Copy failed', ok ? 'ok' : 'warn');
  };
  return (
    <section className="card activity" aria-labelledby="activity-title">
      <div className="card-head">
        <h2 id="activity-title"><History size={18} /> {t('Chain of custody')}</h2>
        <span className="activity-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={copy} disabled={state.claims.length === 0}><ClipboardList size={14} /> {t('Copy CSV')}</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={download} disabled={state.claims.length === 0}><Download size={14} /> {t('Download CSV')}</button>
        </span>
      </div>
      {events.length === 0 ? (
        <p className="meta">{t('Every batch, pass, diversion and verified handover is recorded here with its time.')}</p>
      ) : (
        <ol className="timeline">
          {shown.map((e, i) => {
            const Icon = ACT_ICON[e.kind] || Info;
            return (
              <li key={`${e.at}-${i}`} className={`ev ev-${e.kind}`}>
                <span className="ev-icon"><Icon size={14} /></span>
                <span className="ev-text">{e.text}</span>
                <time className="num">{fmtStamp(e.at)}</time>
              </li>
            );
          })}
        </ol>
      )}
      {limit && events.length > limit && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll((v) => !v)}>{all ? t('Show fewer') : t('Show all {n} events', { n: events.length })}</button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Live Rescue Board (venue gate display)                             */
/* ------------------------------------------------------------------ */

function BoardView({ state, stats, now, go }) {
  const temp = tempById(state.tempId);
  const live = state.batches.filter((b) => !b.diverted && b.boxes - claimedFor(state.claims, b.id) > 0);
  const boxesReady = live.reduce((a, b) => a + b.boxes - claimedFor(state.claims, b.id), 0);
  const events = buildActivity(state).slice(0, 6);
  const rec = recommendCorridor({ ...state, guestDest: '' });
  const full = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* fullscreen not allowed here */ }
  };
  return (
    <div className="board">
      <header className="board-head">
        <span className="ticket-brand"><Logo /> Leftover Express <em>{t('Live Rescue Board')}</em></span>
        <span className="board-clock num">{new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
        <span className="board-temp"><temp.Icon size={18} /> <span className="num">{temp.c}°C</span> {t(temp.label)}</span>
        <span className="board-btns">
          <button type="button" className="btn btn-board" onClick={full}><Maximize size={16} /> {t('Fullscreen')}</button>
          <button type="button" className="btn btn-board" onClick={() => go('shelter')}><ArrowLeft size={16} /> {t('Exit board')}</button>
        </span>
      </header>
      <div className="board-kpis">
        <div><span className="num">{boxesReady}</span><small>{t('Boxes ready at the gate')}</small></div>
        <div><span className="num">{boxesReady * MEALS_PER_BOX}</span><small>{t('Meals waiting')}</small></div>
        <div><span className="num">{stats.inTransit}</span><small>{t('Boxes on the way')}</small></div>
        <div className="hl"><span className="num">{stats.verifiedMeals}</span><small>{t('Meals verified tonight')}</small></div>
      </div>
      <div className="board-grid">
        <section>
          <h2>{t('Ready to go')}</h2>
          {live.length === 0 ? <p className="board-empty">{t('No boxes waiting. Log a batch in Module 01.')}</p> : live.map((b) => {
            const sf = safetyOf(b, state.tempId, now);
            const left = b.boxes - claimedFor(state.claims, b.id);
            return (
              <div key={b.id} className={`board-row level-${sf.level}`}>
                <span className="board-food"><sf.food.Icon size={20} /> {t(sf.food.name)}</span>
                <span className="num board-left">{left} <small>{t('boxes')}</small></span>
                {sf.level === 'lock'
                  ? <span className="board-lock"><Lock size={16} /> {t('Locked: divert')}</span>
                  : <Countdown ms={sf.remainingMs} size="md" />}
              </div>
            );
          })}
        </section>
        <section>
          <h2>{t('Routes tonight')}</h2>
          {CORRIDORS.map((c) => {
            const p = corridorProgress(state, c.id);
            return (
              <div key={c.id} className={`board-route ${rec?.id === c.id ? 'is-rec' : ''}`}>
                <span className="corridor-id">{c.id}</span>
                <span className="board-route-name">{c.via.slice(1).join(' → ')}<small className="num">~{c.travelMin} min · +{c.detourMin} min detour (est.)</small></span>
                <span className="num board-route-fig">
                  {p.need > 0 ? <>{p.remaining}<small> {t('needed')}</small></> : <>{p.sent}<small> {t('sent')}</small></>}
                </span>
                {rec?.id === c.id && <span className="rec-badge"><Sparkles size={11} /> {t('Send next')}</span>}
              </div>
            );
          })}
        </section>
        <section className="board-feed">
          <h2>{t('Latest')}</h2>
          {events.length === 0 ? <p className="board-empty">{t('Activity appears here as it happens.')}</p> : (
            <ol>
              {events.map((e, i) => <li key={i}><time className="num">{fmtTime(e.at)}</time> {e.text}</li>)}
            </ol>
          )}
        </section>
      </div>
      <p className="board-foot">{t('Handling times, travel times and detours are prototype estimates, not FSSAI limits or live navigation.')}</p>
    </div>
  );
}

function HostEditor({ host, onChange }) {
  return (
    <div className="host-editor">
      <label className="field">
        <span>{t('Wedding host / family name')}</span>
        <input type="text" value={host.hostName} maxLength={60} placeholder="e.g. the host family's name" onChange={(e) => onChange({ hostName: e.target.value })} />
      </label>
      <label className="field">
        <span>{t('Wedding name')}</span>
        <input type="text" value={host.weddingName} maxLength={80} placeholder="e.g. the couple's wedding reception" onChange={(e) => onChange({ weddingName: e.target.value })} />
      </label>
    </div>
  );
}

function ShelterView({ state, actions, stats, go, notify }) {
  const sorted = [...state.claims].sort((a, b) => (a.status === b.status ? b.claimedAt - a.claimedAt : a.status === 'in_transit' ? -1 : 1));
  const unlocked = stats.verifiedCount > 0;
  return (
    <div className="view">
      <SectionHead
        n="03"
        title="Shelter Verification and Impact"
        sub="Volunteers at collection points confirm each sealed box with the guest's Gate OTP. Every verified handover counts towards the host's impact."
      />
      <div className="impact-strip">
        <Kpi label={t('Verified handovers')} value={stats.verifiedCount} tone="green" />
        <Kpi label={t('Meals delivered')} value={stats.verifiedMeals} tone="green" />
        <Kpi label={t('Boxes in transit')} value={stats.inTransit} />
        <Kpi label={t('Meals logged as surplus')} value={stats.totalMeals} />
      </div>

      <div className="grid-shelter">
        <div className="stack">
          <OtpVerify onVerify={actions.verifyOtp} />
          <NeedsEditor state={state} actions={actions} />
          <section className={`card cert-card ${unlocked ? 'is-unlocked' : ''}`}>
            <div className="card-head">
              <h2><Award size={18} /> {t('Wedding Host Impact Certificate')}</h2>
              {unlocked ? <span className="tag tag-green">{t('Unlocked')}</span> : <span className="tag"><Lock size={12} /> {t('Locked')}</span>}
            </div>
            <HostEditor host={state.host} onChange={actions.setHost} />
            {unlocked ? (
              <button type="button" className="btn btn-primary btn-block" onClick={() => go('certificate')}>
                <Award size={18} /> {t('View Host Impact Certificate')}
              </button>
            ) : (
              <p className="meta"><Lock size={14} /> {t('Unlocks after the first OTP-verified handover.')}</p>
            )}
          </section>
        </div>
        <section className="card deliveries" aria-labelledby="deliveries-title">
          <div className="card-head">
            <h2 id="deliveries-title"><Package size={18} /> {t('Incoming meal-box deliveries')}</h2>
            <span className="meta num">{t('{n} total', { n: state.claims.length })}</span>
          </div>
          {sorted.length === 0 ? (
            <div className="empty-inline">
              <Ticket size={20} />
              <p>{t('No boxes claimed yet. Issue a pass in')} <a href="#/route">{t('Module {n}', { n: '02' })}</a>.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>{t('Pass')}</th><th>{t('Destination')}</th><th>{t('Route')}</th><th>{t('Meals')}</th><th>{t('OTP')}</th><th>{t('Status')}</th></tr>
                </thead>
                <tbody>
                  {sorted.map((c) => <DeliveryRow key={c.id} claim={c} tags={state.batches.find((b) => b.id === c.batchId)?.tags} />)}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      <ActivityLog state={state} notify={notify} limit={8} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Certificate                                                        */
/* ------------------------------------------------------------------ */

function CertificateView({ state, actions, stats, go }) {
  const verified = state.claims.filter((c) => c.status === 'verified');
  if (verified.length === 0 || !state.certificate) {
    return (
      <div className="view">
        <div className="card empty">
          <Lock size={28} />
          <h3>{t('Certificate locked')}</h3>
          <p>{t('The Host Impact Certificate unlocks after at least one OTP-verified handover.')}</p>
          <button type="button" className="btn btn-secondary" onClick={() => go('shelter')}><ArrowLeft size={16} /> {t('Go to shelter verification')}</button>
        </div>
      </div>
    );
  }
  const lastVerified = Math.max(...verified.map((c) => c.verifiedAt));
  const points = [...new Set(verified.map((c) => corridorById(c.corridorId).dest))];
  const host = state.host.hostName.trim();
  const wedding = state.host.weddingName.trim();

  return (
    <div className="cert-page">
      <div className="cert-toolbar no-print">
        <button type="button" className="btn btn-ghost" onClick={() => go('shelter')}><ArrowLeft size={16} /> {t('Back')}</button>
        <HostEditor host={state.host} onChange={actions.setHost} />
        <button type="button" className="btn btn-primary" onClick={() => window.print()}><Printer size={16} /> {t('Print / Save as PDF')}</button>
      </div>
      {(!host || !wedding) && (
        <p className="cert-hint no-print"><Info size={15} /> {t('Add the host and wedding names above. They appear on the certificate as you type.')}</p>
      )}

      <article className="certificate" aria-label="Certificate of community impact">
        <div className="cert-border">
          <div className="cert-inner">
            <div className="cert-brand"><Logo /> <span>LEFTOVER EXPRESS</span></div>
            <h1 className="cert-title">Certificate of Community Impact</h1>
            <p className="cert-small">Presented in recognition of the contribution made by</p>
            <p className={`cert-name ${host ? '' : 'is-empty'}`}>{host || '[Wedding Host / Family Name]'}</p>
            <p className={`cert-wedding ${wedding ? '' : 'is-empty'}`}>{wedding || '[Wedding Name]'}</p>
            <p className="cert-place">Civil Lines, Jabalpur</p>
            <p className="cert-small">This certificate recognises the successful redistribution of</p>
            <p className="cert-meals"><span className="num">{stats.verifiedMeals}</span> meals</p>
            <p className="cert-small">through the Leftover Express community-powered food redistribution network.</p>

            <dl className="cert-facts">
              <div><dt>Verified handovers</dt><dd className="num">{stats.verifiedCount}</dd></div>
              <div><dt>Total meals redistributed</dt><dd className="num">{stats.verifiedMeals}</dd></div>
              <div><dt>Certificate date</dt><dd>{fmtDate(lastVerified)}</dd></div>
              <div><dt>Certificate ID</dt><dd className="mono">{state.certificate.id}</dd></div>
            </dl>

            <p className="cert-note">
              Delivered to: {points.join(', ')}. Meals carried by wedding guests along their routes home.
              No dedicated delivery vehicle used for this redistribution.
            </p>

            <div className="cert-sign">
              <div><span className="sig-line" />Leftover Express Network Coordinator</div>
              <div className="seal"><Award size={30} /><small>OTP<br />verified</small></div>
              <div><span className="sig-line" />Collection Point Volunteer</div>
            </div>
            <p className="cert-foot">
              Meal counts come from OTP-verified handovers recorded in the Leftover Express prototype. One sealed box = {MEALS_PER_BOX} meals.
            </p>
          </div>
        </div>
      </article>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
