/* Slow: app personale di tracking spese, investimenti e diario attività.
   Dati in locale (localStorage) e sincronizzati sulla cartella privata dell'app su Google Drive. */
'use strict';

// ---------- Utilità ----------
const $ = (sel, root = document) => root.querySelector(sel);
let _uidN = 0;
const uid = () => Date.now().toString(36) + (_uidN++).toString(36) + Math.random().toString(36).slice(2, 6);
const todayISO = () => localISO(new Date());
function localISO(d) { const t = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return t.toISOString().slice(0, 10); }
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d); }
function monthKey(iso) { return iso.slice(0, 7); }
function fmtMoney(n, withCur = true) {
  const s = (Math.abs(n) || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return withCur ? '€ ' + s : s;
}
function fmtInt(n) { return Math.round(n).toLocaleString('it-IT'); }
function fmtLong(iso, opts) { return new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', opts); }
function fmtDate(iso, opts = { day: 'numeric', month: 'short' }) {
  if (!iso) return '';
  if (iso === todayISO()) return 'Oggi';
  if (iso === addDays(todayISO(), -1)) return 'Ieri';
  return new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', opts);
}
function monthLabel(key) { const [y, m] = key.split('-'); const s = new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms); }
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }

// ---------- Icone (SVG inline) ----------
const I = {
  cart: '<path d="M6 6h15l-1.5 9h-12z"/><path d="M6 6 5 3H2"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  food: '<path d="M3 11h18"/><path d="M12 11V4"/><path d="M5 11a7 7 0 0 1 14 0"/><path d="M4 15h16l-1 5H5z"/>',
  car: '<path d="M5 17h14v-5l-2-6H7l-2 6z"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
  play: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  heart: '<path d="M12 21s-7-4.5-7-11a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 6.5-7 11-7 11z"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>',
  tag: '<path d="M20 12 12 20 3 11V4h7z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13"/><path d="M3 13h18"/><path d="M12 8c-2-4-6-4-6-1s4 1 6 1zm0 0c2-4 6-4 6-1s-4 1-6 1z"/>',
  book: '<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 0 2 2h13"/><path d="M9 7h6"/>',
  dumbbell: '<path d="M6 5v14"/><path d="M18 5v14"/><path d="M3 8v8"/><path d="M21 8v8"/><path d="M6 12h12"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  run: '<circle cx="14" cy="4" r="2"/><path d="m8 21 3-6 3 2 2 4"/><path d="m6 12 4-3 3 1 3 3 3-1"/><path d="m11 9-1 5"/>',
  rec: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
  brain: '<circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="18" r="2"/><path d="m6.5 7.5 3.6 3M17.5 7.5l-3.6 3M7.2 17.5l3.2-3.6M16.5 16.6l-2.7-2.8"/>',
  pen: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="m13 7 4 4"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  del: '<path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="m18 9-6 6"/><path d="m12 9 6 6"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3"/><path d="M16 4h3a1 1 0 0 1 1 1v3"/><path d="M20 16v3a1 1 0 0 1-1 1h-3"/><path d="M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M3 12h18"/>',
  chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-8"/><path d="M22 20H2"/>',
  diary: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  trash: '<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  sliders: '<path d="M4 7h9"/><path d="M17 7h3"/><circle cx="15" cy="7" r="2"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="9" cy="17" r="2"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  finger: '<path d="M5 12a7 7 0 0 1 14 0v1"/><path d="M8 13v-1a4 4 0 0 1 8 0v2a10 10 0 0 1-1.5 5"/><path d="M12 12v3a14 14 0 0 1-1.5 4.5"/><path d="M5 15.5c0 1.5.3 2.8.8 4"/>',
  bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  bank: '<path d="m12 3 9 5H3z"/><path d="M5 10v8M10 10v8M14 10v8M19 10v8"/><path d="M3 21h18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z"/>',
};
const svg = (name, size = 20, w = 2.2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${I[name] || I.tag}</svg>`;
const CAT_ICONS = ['cart', 'food', 'car', 'home', 'bag', 'play', 'heart', 'work', 'bank', 'gift', 'book', 'tag'];
const HABIT_ICONS = ['dumbbell', 'book', 'clock', 'run', 'pen', 'heart', 'car', 'tag'];
const PALETTE = ['#7AD7F0', '#FFB36B', '#B59CFF', '#F2C94C', '#FF8FAB', '#6EE7B7', '#9AA0AE', '#F97373', '#60A5FA', '#FDBA74'];

// ---------- Stato ----------
// Modalità demo (Impostazioni): dati di esempio solo in memoria, niente salvataggi né Drive.
// Resta attiva anche chiudendo l'app: per uscire serve il PIN (o il codice scelto entrando).
const DEMO = (() => { try { return localStorage.getItem('slow.demo') === '1'; } catch (e) { return false; } })();
const KEY = 'spese.v1';
const DEFAULT_ACCOUNTS = ['Carta', 'Contanti', 'Bancomat'];
const defaultCategories = () => [
  { id: 'spesa', name: 'Spesa', color: '#7AD7F0', icon: 'cart', budget: 500 },
  { id: 'ristoranti', name: 'Ristoranti', color: '#FFB36B', icon: 'food', budget: 250 },
  { id: 'trasporti', name: 'Trasporti', color: '#B59CFF', icon: 'car', budget: 200 },
  { id: 'casa', name: 'Casa', color: '#F2C94C', icon: 'home', budget: 600 },
  { id: 'svago', name: 'Svago', color: '#FF8FAB', icon: 'play', budget: 150 },
  { id: 'salute', name: 'Salute', color: '#6EE7B7', icon: 'heart', budget: 100 },
  { id: 'lavoro', name: 'Lavoro', color: '#9AA0AE', icon: 'work', budget: 0 },
  { id: 'altro', name: 'Altro', color: '#60A5FA', icon: 'tag', budget: 0 },
  { id: 'stipendio', name: 'Stipendio', color: '#6EE7B7', icon: 'work', budget: 0, kind: 'income' },
  { id: 'altre-entrate', name: 'Altre entrate', color: '#7AD7F0', icon: 'tag', budget: 0, kind: 'income' },
].map(c => ({ kind: 'expense', excluded: false, ...c, updatedAt: 1 }));
const S = load();
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* nessun dato */ }
  s = s || {};
  return {
    expenses: s.expenses || [],
    categories: s.categories || defaultCategories(),
    habits: s.habits || [],
    habitLogs: s.habitLogs || [],
    accounts: s.accounts || [...DEFAULT_ACCOUNTS],
    planned: s.planned || [],
    holdings: s.holdings || [],
    trades: s.trades || [],
    snaps: s.snaps || [],
    inbox: s.inbox || [],
    rules: s.rules || [],
    phone: s.phone || [],
    phoneTests: s.phoneTests || [],
    wkProfile: s.wkProfile || [],
    wkPlans: s.wkPlans || [],
    wkLogs: s.wkLogs || [],
    wkChecks: s.wkChecks || [],
    notifLog: s.notifLog || [],
    settings: Object.assign({ theme: 'system', clientId: '', aiProvider: 'groq', aiKey: '', aiModel: '', aiEndpoint: '', name: '', anaWidgets: null, proxyUrl: '', plannedSeeded: false }, s.settings || {}),
    meta: s.meta || { driveFileId: null, lastSync: null },
  };
}
let saveTimer = null;
function save(sync = true) {
  if (DEMO) return; // in demo le modifiche restano solo in memoria
  // Le impostazioni condivise tra dispositivi hanno una data: vince la modifica più recente.
  const sh = JSON.stringify(pickSettings(S.settings));
  if (sh !== S.meta.settingsHash) { S.meta.settingsHash = sh; S.meta.settingsAt = Date.now(); sync = true; }
  if (sync) S.meta.dirty = true;
  localStorage.setItem(KEY, JSON.stringify(S));
  if (typeof onDataSaved === 'function') onDataSaved(); // widget e notifiche nell'app Android
  if (sync && Drive.on()) { clearTimeout(saveTimer); saveTimer = setTimeout(() => Drive.sync(), 1500); }
}
const live = arr => arr.filter(x => !x.deleted);
const UNKNOWN_CAT = { id: '?', name: 'Senza categoria', color: '#9AA0AE', icon: 'tag', kind: 'expense', budget: 0 };
const cats = kind => live(S.categories).filter(c => (c.kind || 'expense') === kind);
const catById = id => S.categories.find(c => c.id === id) || UNKNOWN_CAT;
const habitById = id => S.habits.find(h => h.id === id);
const slug = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
// ---------- Gruppi di categorie (macro → micro) ----------
// Ogni categoria di spesa appartiene a un gruppo: assegnato a mano (c.group) o riconosciuto dal nome.
const CAT_GROUPS = [
  { id: 'cibo', name: 'Cibo e bevande', icon: 'food', color: '#FFB36B', re: /aliment|spesa|supermerc|ristor|\bbar\b|caff|fast.?food|cibo|bevand|pizz|panett|mercat|pranz|cena|colazion|delivery|gelat/i },
  { id: 'regali', name: 'Regali e beneficenza', icon: 'gift', color: '#FF8FAB', re: /regal|benefic|dona|charity|children/i },
  { id: 'svago', name: 'Svago e abbonamenti', icon: 'play', color: '#7AD7F0', re: /\btv\b|stream|software|giochi|cultura|evento|intratten|cinema|libri|audio|viagg|vacanz|hobby|abbonam|svago|music|concert|teatr|hotel|alloggi/i },
  { id: 'salute', name: 'Salute e benessere', icon: 'heart', color: '#6EE7B7', re: /salute|farmac|drogher|medic|sanit|benessere|bellezza|\bsport|fitness|barbier|parrucch|palestra|dentist|ottic|visit/i },
  { id: 'casa', name: 'Casa e utenze', icon: 'home', color: '#F2C94C', re: /abitaz|\bcasa\b|energia|utenz|arred|affitto|mutuo|\bluce|\bgas\b|acqua|condomin|manutenz|telefon|internet|elettrodom|giardin|pulizi/i },
  { id: 'trasporti', name: 'Trasporti e auto', icon: 'car', color: '#B59CFF', re: /carbur|veicol|parcheg|telepass|\bauto\b|trasport|lavaggio|multe|treno|taxi|mezzi|benzin|bollo|autostrad|noleggio|\bmoto|bici|voli?\b/i },
  { id: 'shopping', name: 'Shopping', icon: 'bag', color: '#F97373', re: /shopping|abbigl|vestit|scarpe|elettron|gioiell|accessor|animal|bambin|negozi|acquist|amazon|tecnolog/i },
  { id: 'finanze', name: 'Finanze', icon: 'bank', color: '#9AA0AE', re: /finanz|tass|impost|banc|commission|assicuraz|prestit|rat[ae]\b|interess|investim|risparm|\bf24/i },
  { id: 'lavoro', name: 'Lavoro e formazione', icon: 'work', color: '#60A5FA', re: /lavoro|ufficio|profession|formazion|istruzion|scuol|corso|universit/i },
  { id: 'altro', name: 'Altro', icon: 'tag', color: '#6B7280', re: /$^/ },
];
const groupById = id => CAT_GROUPS.find(g => g.id === id) || CAT_GROUPS[CAT_GROUPS.length - 1];
function groupOf(c) {
  if (c.group && CAT_GROUPS.some(g => g.id === c.group)) return c.group;
  const g = CAT_GROUPS.find(x => x.re.test(c.name || '')); return g ? g.id : 'altro';
}
function iconFor(name) {
  const n = String(name).toLowerCase();
  const rules = [[/aliment|spesa|supermerc/, 'cart'], [/ristor|\bbar\b|caff|fast-food/, 'food'], [/carbur|veicol|parcheg|telepass|\bauto\b|trasport|lavaggio|multe/, 'car'], [/abitaz|\bcasa\b|energia|utenz|arred|affitto|mutuo/, 'home'], [/\btv\b|stream|software|giochi|cultura|evento|intratten/, 'play'], [/salute|farmac|drogher|medic|sanit|benessere|bellezza|sport|fitness|barbier/, 'heart'], [/stipend|fattur|autonom|societ|p\.iva|serviz|lavoro|assegn|royalt/, 'work'], [/regal|benefic|piacer/, 'gift'], [/libri|audio|abbonam/, 'book']];
  const hit = rules.find(([re]) => re.test(n)); return hit ? hit[1] : 'tag';
}
function habitIconFor(name) {
  const n = String(name).toLowerCase();
  if (/workout|palestra|allen|gym/.test(n)) return 'dumbbell';
  if (/read|lettur|libro/.test(n)) return 'book';
  if (/medit/.test(n)) return 'clock';
  if (/trasfert|viagg/.test(n)) return 'car';
  if (/yoga|headache|mal di|dolor/.test(n)) return 'heart';
  return 'tag';
}
// ---------- Tema ----------
function applyTheme() {
  let t = S.settings.theme;
  if (t === 'system') t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'minimal' : 'dark';
  // Un solo stile in due versioni: chiara e scura cambiano solo la palette.
  document.documentElement.dataset.theme = 'minimal';
  document.documentElement.dataset.mode = t === 'minimal' ? 'light' : 'dark';
  $('meta[name=theme-color]').setAttribute('content', t === 'minimal' ? '#F7F6F2' : '#111412');
}
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);

// ---------- Routing ----------
// Registro delle schermate: i moduli (pianificati, portafoglio) aggiungono le loro.
const VIEWS = { home: viewHome, analisi: viewAnalisi, aggiungi: viewAggiungi, diario: viewDiario, scan: viewScan, impostazioni: viewSettings, importa: viewImport, spese: viewSpese };
function route() {
  const h = (location.hash || '#home').slice(1).split('/');
  const name = VIEWS[h[0]] ? h[0] : 'home';
  if (name !== 'aggiungi') draft = null;
  // Torna in alto solo cambiando schermata: filtri, toggle e chip ridisegnano la pagina restando dove sei.
  const key = location.hash, y = window.scrollY, same = key === route.last;
  render(name, h.slice(1));
  window.scrollTo(0, same ? y : 0);
  route.last = key;
}
window.addEventListener('hashchange', route);
function go(h) { location.hash = h; }

// ---------- Rendering ----------
function render(name, args) {
  const app = $('#app');
  const views = VIEWS;
  document.body.classList.toggle('modal', name === 'aggiungi');
  const cols = ['home', 'analisi', 'portafoglio', 'diario', 'impostazioni', 'allenamento', 'brain'].includes(name) ? ' desk-cols' : '';
  app.innerHTML = (DEMO ? `<button class="demo-bar" onclick="go('#impostazioni')">Demo · dati di esempio, non salvati</button>` : '') + `<section class="screen active${cols}" data-view="${name}">${views[name](args)}</section>`;
  renderNav(name === 'analisi' ? 'home' : name);
  if (views[name].after) views[name].after(args);
}
const gearBtn = () => `<button class="chip" onclick="go('#impostazioni')" aria-label="Impostazioni">${svg('gear', 18)}</button>`;
function renderNav(active) {
  const items = [['home', 'Spese', 'home'], ['diario', 'Diario', 'diary'], ['aggiungi', '', 'plus'], ['portafoglio', 'Portafoglio', 'trend'], ['brain', 'Brain', 'brain']];
  // Su computer la stessa barra diventa una colonna laterale: marchio in alto e Impostazioni in fondo (solo desktop).
  $('#nav').innerHTML = `<div class="brand desk-only"><img src="icon-192.png" alt="">Slow</div>` + items.map(([r, label, ic]) => r === 'aggiungi'
    ? `<a href="#aggiungi" class="fab" aria-label="Aggiungi spesa">${svg('plus', 28, 3)}<span class="fab-label">Nuovo movimento</span></a>`
    : `<a href="#${r}" class="${active === r ? 'on' : ''}">${svg(ic, 24)}<span>${label}</span></a>`).join('')
    + `<a href="#impostazioni" class="desk-only nav-settings ${active === 'impostazioni' ? 'on' : ''}">${svg('gear', 24)}<span>Impostazioni</span></a>`;
}

// ---------- Calcoli ----------
const typeOf = e => (e.type === 'income' ? 'income' : 'expense');
const byWhenDesc = (a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')) || (b.updatedAt || 0) - (a.updatedAt || 0);
function monthAll(key) { return live(S.expenses).filter(e => monthKey(e.date) === key); }
function monthExpenses(key) { return monthAll(key).filter(e => typeOf(e) === 'expense' && !catById(e.cat).excluded); }
function monthIncome(key) { return monthAll(key).filter(e => typeOf(e) === 'income'); }
function sumBy(list) { return list.reduce((a, e) => a + Number(e.amount || 0), 0); }
function topWithRest(cs, n = 7) {
  const top = cs.slice(0, n), rest = cs.slice(n);
  if (rest.length) top.push({ cat: { name: 'Altre categorie', color: '#6B7280' }, total: rest.reduce((a, c) => a + c.total, 0) });
  return top;
}
function byCategory(list) {
  const m = {}; list.forEach(e => { m[e.cat] = (m[e.cat] || 0) + Number(e.amount || 0); });
  return Object.entries(m).map(([id, total]) => ({ cat: catById(id), total })).sort((a, b) => b.total - a.total);
}
function totalBudget() { return cats('expense').filter(c => !c.excluded).reduce((a, c) => a + Number(c.budget || 0), 0); }
let currentMonth = monthKey(todayISO());
function shiftMonth(n) { const [y, m] = currentMonth.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); currentMonth = localISO(d).slice(0, 7); }

// ---------- Home ----------
// Testata comune di Spese: Panoramica e Analisi sono due viste della stessa scheda.
function speseHead(view, extra = '') {
  return `<div class="row between"><span class="title">Spese</span><div class="row" style="gap:8px">${extra}
      ${Drive.on() ? `<button onclick="Drive.sync(true)" aria-label="Salva su Google Drive" style="padding:10px"><span class="sync-dot ${Drive.state}" id="sync-dot"></span></button>` : ''}${gearBtn()}</div></div>
    <div class="segmented" style="align-self:flex-start"><button class="${view === 'home' ? 'on' : ''}" onclick="go('#home')">Panoramica</button><button class="${view === 'analisi' ? 'on' : ''}" onclick="go('#analisi')">Analisi</button></div>`;
}
let homeCat = null;
function viewHome() {
  const key = currentMonth, list = monthExpenses(key), total = sumBy(list), budget = totalBudget();
  const income = sumBy(monthIncome(key)), cs = byCategory(list);
  const [int, dec] = fmtMoney(total, false).split(',');
  const pct = budget ? Math.round(total / budget * 100) : 0;
  const recent = live(S.expenses).sort(byWhenDesc).slice(0, 5);
  const [y, m] = key.split('-').map(Number), prevK = localISO(new Date(y, m - 2, 1)).slice(0, 7), isCur = key === monthKey(todayISO());
  const cutDay = isCur ? Number(todayISO().slice(8)) : 31, prevSame = sumBy(monthExpenses(prevK).filter(e => Number(e.date.slice(8)) <= cutDay));
  const delta = prevSame ? Math.round((total - prevSame) / prevSame * 100) : null;
  const { months } = completedMonths(6), ys = months.map(mm => sumBy(monthExpenses(mm.k))), lr = ys.filter(Boolean).length >= 3 ? linreg(ys) : null, avg6 = ys.reduce((a, b) => a + b, 0) / 6;
  return `
    ${speseHead('home')}
    <div class="row between">
      <button class="chip" onclick="shiftMonth(-1);homeCat=null;route()" aria-label="Mese precedente">${svg('back', 14, 2.5)}</button>
      <button class="chip grow" style="justify-content:center" onclick="go('#spese')">${monthLabel(key)}</button>
      <button class="chip" onclick="shiftMonth(1);homeCat=null;route()" aria-label="Mese successivo" ${isCur ? 'disabled style="opacity:.4"' : ''}>${chevR}</button>
    </div>
    <div class="col" style="gap:6px">
      <div class="row between"><span class="small muted">Speso ${isCur ? 'questo mese' : 'nel mese'}</span>${delta != null ? `<span class="chip" style="height:26px;font-size:12px;color:${delta > 0 ? 'var(--warn)' : 'var(--accent)'}">${delta > 0 ? '+' : ''}${delta}% vs ${shortMonth(prevK)}</span>` : ''}</div>
      <div class="hero-amount num"><span class="cur">€</span><span class="big">${int}</span><span class="cents">,${dec}</span></div>
      ${budget ? `<div class="col" style="gap:8px;margin-top:6px">
        <div class="bar"><div style="width:${Math.min(100, pct)}%;background:${total > budget ? 'var(--warn)' : 'var(--accent)'}"></div></div>
        <div class="row between small"><span class="muted">${pct}% del budget</span><span style="color:${total > budget ? 'var(--warn)' : 'var(--accent)'}">${total > budget ? fmtMoney(total - budget) + ' oltre' : fmtMoney(budget - total) + ' disponibili'}</span></div>
      </div>` : ''}
    </div>
    ${Drive.state === 'login' || (Drive.state === 'err' && S.meta.dirty) ? `<button class="empty" style="color:var(--warn);border-color:var(--warn);padding:12px" onclick="Drive.sync(true)">${svg('cloud', 16)} Modifiche non ancora su Drive: tocca per salvarle</button>` : ''}
    ${typeof weekHomeRow === 'function' ? weekHomeRow() : ''}
    ${typeof inboxHomeBlock === 'function' ? inboxHomeBlock() : ''}
    <div class="home-mini">
      <a href="#analisi" class="col" style="gap:4px"><span class="small muted">Entrate / spese</span><span class="num" style="font-weight:700">${fmtInt(income)} / ${fmtInt(total)}</span><span class="small" style="color:${income >= total ? 'var(--accent)' : 'var(--warn)'}">${income ? (income >= total ? `risparmi il ${Math.round((income - total) / income * 100)}%` : `${fmtMoney(total - income)} sopra le entrate`) : 'nessuna entrata'}</span></a>
      <a href="#analisi" class="col" style="gap:4px"><span class="small muted">Tendenza 6 mesi</span>${lr ? `${wideSpark(ys, slopeColor(lr.b, avg6))}<span class="small num" style="color:${slopeColor(lr.b, avg6)}">${trendWord(lr.b, avg6)}</span>` : '<span class="small muted">servono 3 mesi</span>'}</a>
    </div>
    ${cs.length ? `<div class="col" style="gap:10px"><div class="row between"><span class="section-title">Dove vanno</span><span class="small muted">tocca un riquadro</span></div>${treemap(cs, total)}${homeCat ? homeCatDetail(homeCat, list, prevK) : ''}</div>` : ''}
    ${homeSavings()}
    <div class="col" style="gap:10px">
      <div class="row between"><span class="section-title">Ultimi movimenti</span><a href="#spese" class="small" style="color:var(--accent)">Vedi tutti</a></div>
      ${recent.length ? `<div class="list">${recent.map(expenseRow).join('')}</div>` : `<div class="empty">Nessun movimento ancora.<br>Tocca + per registrare il primo, oppure importa i tuoi dati da Impostazioni.</div>`}
    </div>
    ${plannedHomeBlock()}`;
}
const wideSpark = (ys, color) => { const mx = Math.max(...ys, 1), mn = Math.min(...ys), r = mx - mn || 1; return `<svg viewBox="0 0 100 28" width="100%" height="28" preserveAspectRatio="none"><polyline points="${ys.map((v, i) => `${(i * 100 / (ys.length - 1)).toFixed(1)},${(25 - (v - mn) / r * 22).toFixed(1)}`).join(' ')}" style="fill:none;stroke:${color};stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke"/></svg>`; };
// Mappa a riquadri: area proporzionale alla spesa, divisione alternata sul lato più lungo.
function treemap(cs, total) {
  const items = topWithRest(cs, 8).filter(x => x.total > 0), out = [];
  const lay = (arr, x, y, w, h) => {
    if (!arr.length) return;
    if (arr.length === 1) { out.push({ it: arr[0], x, y, w, h }); return; }
    const sum = arr.reduce((a, b) => a + b.total, 0); let acc = 0, k = 0;
    while (k < arr.length - 1 && acc + arr[k].total <= sum / 2) acc += arr[k++].total;
    if (k === 0) acc = arr[k++].total;
    const f = acc / sum;
    if (w >= h * 1.6) { lay(arr.slice(0, k), x, y, w * f, h); lay(arr.slice(k), x + w * f, y, w * (1 - f), h); }
    else { lay(arr.slice(0, k), x, y, w, h * f); lay(arr.slice(k), x, y + h * f, w, h * (1 - f)); }
  };
  lay(items, 0, 0, 200, 100);
  return `<div class="treemap">${out.map(({ it, x, y, w, h }) => { const id = it.cat.id || '', on = homeCat === id, dim = homeCat && !on;
    return `<button style="left:${x / 2}%;top:${y}%;width:${w / 2}%;height:${h}%;background:${hexA(it.cat.color, on ? .55 : .3)};${dim ? 'opacity:.45;' : ''}" ${id ? `onclick="homeCat=homeCat==='${id}'?null:'${id}';route()"` : 'disabled'} aria-label="${esc(it.cat.name)} ${fmtMoney(it.total)}">
      ${w * h > 600 ? `<span class="truncate">${esc(it.cat.name)}</span><span class="num">${fmtInt(it.total)} €</span>` : w * h > 180 ? `<span class="num">${Math.round(it.total / total * 100)}%</span>` : ''}</button>`; }).join('')}</div>`;
}
function homeCatDetail(id, list, prevK) {
  const c = catById(id), mine = list.filter(e => e.cat === id).sort(byWhenDesc), t = sumBy(mine), prev = sumBy(monthExpenses(prevK).filter(e => e.cat === id)), tot = sumBy(list);
  if (!mine.length) return '';
  return `<div class="card col" style="gap:10px">
    <div class="row between"><span style="font-weight:800">${esc(c.name)}</span><span class="num" style="font-weight:700">${fmtMoney(t)}</span></div>
    <span class="small muted">${Math.round(t / tot * 100)}% del mese · ${mine.length} ${mine.length === 1 ? 'spesa' : 'spese'} · ${shortMonth(prevK)} ${fmtMoney(prev)}${c.budget ? ` · budget ${fmtInt(c.budget)} €` : ''}</span>
    <div class="list">${mine.slice(0, 5).map(expenseRow).join('')}</div>
    ${mine.length > 5 ? `<span class="small muted">e altre ${mine.length - 5}</span>` : ''}
  </div>`;
}
// Risparmio dei 12 mesi completi: barre sopra o sotto lo zero.
function homeSavings() {
  const { months } = completedMonths(12), v = months.map(mm => sumBy(monthIncome(mm.k)) - sumBy(monthExpenses(mm.k)));
  if (!months.some(mm => sumBy(monthIncome(mm.k)))) return '';
  const mx = Math.max(...v.map(Math.abs), 1), W = 320, H = 72, z = v.some(x => x < 0) ? H * 0.72 : H - 2, bw = W / v.length;
  const avg = v.reduce((a, b) => a + b, 0) / v.length, lr = linreg(v);
  return `<a href="#analisi" class="col" style="gap:8px"><div class="row between"><span class="section-title">Risparmio nel tempo</span><span class="small muted">12 mesi</span></div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img" aria-label="Risparmio mensile">
      <line x1="0" y1="${z}" x2="${W}" y2="${z}" style="stroke:var(--line)"/>
      ${v.map((x, i) => { const h = Math.abs(x) / mx * (x >= 0 ? z - 2 : H - z - 2); return `<rect x="${(i * bw + 3).toFixed(1)}" y="${(x >= 0 ? z - h : z).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" style="fill:${x >= 0 ? 'var(--accent)' : 'var(--warn)'}"/>`; }).join('')}
    </svg>
    <span class="small muted">Media <b class="num" style="color:${avg >= 0 ? 'var(--accent)' : 'var(--warn)'}">${sgnMoney(avg)}</b> al mese${lr ? ' · ' + (Math.abs(lr.b) < Math.abs(avg) * 0.02 ? 'stabile' : lr.b > 0 ? 'in crescita' : 'in calo') : ''}</span></a>`;
}
function expenseRow(e) {
  const c = catById(e.cat), inc = typeOf(e) === 'income';
  return `<button class="item" onclick="openExpense('${e.id}')">
    <div class="tile" style="background:${hexA(c.color, .16)};color:${c.color}">${svg(c.icon)}</div>
    <div class="col grow"><span class="truncate" style="font-weight:700">${esc(e.note || c.name)}</span><span class="small muted truncate">${fmtDate(e.date)}${e.time ? ', ' + e.time : ''}${e.note ? ' · ' + esc(c.name) : ''}${e.receipt ? ' · 📎' : e.source === 'scan' ? ' · Scontrino' : ''}${(e.tags || []).map(t => ' #' + esc(t)).join('')}${e.source === 'planned' ? ' · Pianificato' : ''}${e.account && S.accounts.length > 1 ? ' · ' + esc(e.account) : ''}</span></div>
    <span class="num" style="font-size:16px;font-weight:600;color:${inc ? 'var(--accent)' : 'inherit'}">${inc ? '+' : '-'}${fmtMoney(e.amount, false)}</span>
  </button>`;
}

// ---------- Tutte le spese del mese ----------
function viewSpese() {
  const list = monthAll(currentMonth).sort(byWhenDesc);
  const groups = {}; list.forEach(e => (groups[e.date] = groups[e.date] || []).push(e));
  const spent = sumBy(monthExpenses(currentMonth)), inc = sumBy(monthIncome(currentMonth));
  return `
    <div class="row between">
      <button class="chip" onclick="history.back()" aria-label="Indietro">${svg('back', 16, 2.5)}</button>
      <span class="title" style="font-size:20px">${monthLabel(currentMonth)}</span>
      <span class="chip num">${fmtMoney(spent)}</span>
    </div>
    ${inc ? `<div class="row between small"><span class="muted">Entrate del mese</span><span class="num" style="color:var(--accent)">+ ${fmtMoney(inc)}</span></div>` : ''}
    ${list.length ? Object.entries(groups).map(([d, es]) => `
      <div class="col" style="gap:10px">
        <div class="row between small muted"><span>${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</span><span class="num">${fmtMoney(sumBy(es.filter(e => typeOf(e) === 'expense')))}</span></div>
        <div class="list">${es.map(expenseRow).join('')}</div>
      </div>`).join('') : '<div class="empty">Nessun movimento in questo mese.</div>'}`;
}
// ---------- Aggiungi / modifica spesa ----------
let draft = null;
const nowHM = () => new Date().toTimeString().slice(0, 5);
function topCats(type) {
  const since = addDays(todayISO(), -120), cnt = {};
  live(S.expenses).forEach(e => { if (typeOf(e) === type && e.date >= since) cnt[e.cat] = (cnt[e.cat] || 0) + 1; });
  return cats(type).sort((a, b) => (cnt[b.id] || 0) - (cnt[a.id] || 0) || a.name.localeCompare(b.name));
}
function newDraft(type = 'expense') { const t = topCats(type)[0]; return { id: null, type, amountStr: '0', cat: t ? t.id : '', note: '', date: todayISO(), time: nowHM(), account: S.accounts[0] || '', source: 'manual' }; }
function openExpense(id) {
  const e = S.expenses.find(x => x.id === id); if (!e) return;
  draft = { id, type: typeOf(e), amountStr: String(e.amount).replace('.', ','), cat: e.cat, note: e.note || '', date: e.date, time: e.time || '', account: e.account || '', source: e.source || 'manual', receipt: e.receipt || null, tags: (e.tags || []).slice() };
  go('#aggiungi/edit');
}
function setDraftType(t) {
  if (draft.type === t) return;
  const keep = { amountStr: draft.amountStr, note: draft.note, date: draft.date, time: draft.time, account: draft.account, id: draft.id, source: draft.source };
  draft = { ...newDraft(t), ...keep }; route();
}
// Selettore di categoria riusabile: di default compila la spesa in inserimento, oppure un altro bersaglio
// (es. un pagamento letto dalle notifiche) passato a openCatPicker({ type, cat, apply }).
let picker = null;
const pk = () => picker || { type: draft.type, cat: draft.cat, apply: id => { draft.cat = id; } };
function pickCat(id) { pk().apply(id); picker = null; closeSheet(); route(); }
let pickerGroup = null, pickerQ = '';
function openCatPicker(target) {
  picker = target || null;
  pickerQ = ''; pickerGroup = pk().type === 'expense' && pk().cat ? groupOf(catById(pk().cat)) : null;
  sheet(`<div class="row between"><span style="font-weight:800;font-size:18px">Categoria</span><button class="chip" onclick="closeSheet()" aria-label="Chiudi">${svg('x', 16, 2.5)}</button></div>
    <div class="search-box">${svg('search', 18)}<input id="cat-q" type="search" placeholder="Cerca una categoria" autocomplete="off" oninput="pickerQ=this.value;$('#cat-body').innerHTML=catPickerBody()"></div>
    <div id="cat-body" class="col" style="gap:16px">${catPickerBody()}</div>`);
  if (window.innerWidth >= 1024) setTimeout(() => $('#cat-q') && $('#cat-q').focus(), 50); // sul telefono niente tastiera aperta da sola
}
function catPickerBody() {
  const type = pk().type, cur = pk().cat, list = topCats(type), q = pickerQ.trim().toLowerCase();
  const chip = c => `<button class="chip ${c.id === cur ? 'on' : ''}" onclick="pickCat('${c.id}')"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</button>`;
  const wrap = cs => `<div class="row" style="flex-wrap:wrap;gap:8px">${cs.map(chip).join('')}</div>`;
  const add = (label, g) => `<button class="chip" style="color:var(--accent);border-style:dashed" onclick="addCategory('${g || ''}', true, '${esc(pickerQ.trim()).replace(/'/g, '&#39;')}')">${svg('plus', 16, 2.5)} ${esc(label)}</button>`;
  if (q) {
    const hits = list.filter(c => c.name.toLowerCase().includes(q) || (c.aliases || []).some(x => x.toLowerCase().includes(q)) || (type === 'expense' && groupById(groupOf(c)).name.toLowerCase().includes(q)));
    return `${hits.length ? wrap(hits) : '<span class="muted small">Nessuna categoria trovata.</span>'}<div>${add(`Crea "${pickerQ.trim()}"`)}</div>`;
  }
  const recent = `<div class="col" style="gap:8px"><span class="small muted">Usate più spesso</span>${wrap(list.slice(0, 6))}</div>`;
  if (type !== 'expense' || list.length <= 10) return `${recent}${list.length > 6 ? `<div class="col" style="gap:8px"><span class="small muted">Tutte</span>${wrap(list.slice(6))}</div>` : ''}<div>${add('Nuova categoria')}</div>`;
  const groups = CAT_GROUPS.map(g => ({ g, cs: list.filter(c => groupOf(c) === g.id) })).filter(x => x.cs.length);
  return `${recent}<div class="list">${groups.map(({ g, cs }) => { const open = pickerGroup === g.id; return `
    <div class="col">
      <button class="item" style="padding:10px 12px" onclick="pickerGroup=pickerGroup==='${g.id}'?null:'${g.id}';$('#cat-body').innerHTML=catPickerBody()" aria-expanded="${open}">
        <span class="tile" style="background:${hexA(g.color, .16)};color:${g.color};width:36px;height:36px">${svg(g.icon, 18)}</span>
        <span class="grow" style="font-weight:700">${g.name}</span><span class="small muted">${cs.length}</span>
        <span style="color:var(--muted)">${svg(open ? 'up' : 'down', 18, 2.5)}</span>
      </button>
      ${open ? `<div class="row" style="flex-wrap:wrap;gap:8px;padding:10px 0 14px">${cs.map(chip).join('')}${add('Nuova', g.id)}</div>` : ''}
    </div>`; }).join('')}</div>`;
}
function viewAggiungi(args) {
  if (!draft || (draft.id && args[0] !== 'edit')) draft = newDraft();
  const all = topCats(draft.type), sel = all.find(c => c.id === draft.cat);
  let quick = all.slice(0, 8); if (sel && !quick.includes(sel)) quick = [sel, ...quick.slice(0, 7)];
  return `
    <div class="row between">
      <button class="chip" onclick="draft=null;history.back()" aria-label="Chiudi">${svg('x', 16, 2.5)}</button>
      <div class="segmented"><button class="${draft.type === 'expense' ? 'on' : ''}" onclick="setDraftType('expense')">Spesa</button><button class="${draft.type === 'income' ? 'on' : ''}" onclick="setDraftType('income')">Entrata</button></div>
      ${draft.id ? `<button class="chip" style="color:var(--danger)" onclick="deleteExpense('${draft.id}')" aria-label="Elimina movimento">${svg('trash', 18)}</button>`
        : `<button class="chip" style="color:var(--accent)" onclick="go('#scan')" aria-label="Scansiona scontrino">${svg('scan', 18)}</button>`}
    </div>
    <div class="col" style="gap:0;align-items:center">${amountHTML(draft.amountStr)}</div>
    <div class="row" style="gap:8px;justify-content:center">
      ${S.accounts.length ? `<select class="mini" onchange="draft.account=this.value" aria-label="Conto">${S.accounts.map(a => `<option ${a === draft.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>` : ''}
      <input class="mini" type="date" value="${draft.date}" onchange="draft.date=this.value" aria-label="Data">
    </div>
    <div class="col" style="gap:8px">
      <button class="cat-current" onclick="openCatPicker()" aria-label="Scegli la categoria">
        ${sel ? `<span class="tile" style="background:${hexA(sel.color, .16)};color:${sel.color};width:36px;height:36px">${svg(sel.icon, 18)}</span>
          <span class="col grow" style="gap:0;text-align:left;min-width:0"><span class="truncate" style="font-weight:700">${esc(sel.name)}</span>${draft.type === 'expense' ? `<span class="small muted truncate">${groupById(groupOf(sel)).name}</span>` : ''}</span>`
          : `<span class="grow muted" style="text-align:left">Scegli la categoria</span>`}
        <span class="small" style="color:var(--accent);flex-shrink:0">${svg('search', 16)} Cambia</span>
      </button>
      <div class="hscroll cat-strip">${quick.map(c => `<button class="chip ${c.id === draft.cat ? 'on' : ''}" onclick="pickCat('${c.id}')"><span class="dot" style="background:${c.color}"></span><span class="truncate">${esc(c.name)}</span></button>`).join('')}</div>
    </div>
    <input class="mini-note" type="text" placeholder="Nota (facoltativa)" value="${esc(draft.note)}" oninput="draft.note=this.value">
    ${typeof receiptTagRow === 'function' ? receiptTagRow() : ''}
    <div class="add-bottom">
      <div class="keypad">
        ${[[1, 2, 3, '+'], [4, 5, 6, '−'], [7, 8, 9, '×'], [',', 0, 'del', '÷']].flat().map(k => k === 'del' ? `<button onclick="key('del')" aria-label="Cancella">${svg('del', 26)}</button>`
          : `<button ${OPS.includes(k) ? 'class="op" ' : ''}onclick="key('${k}')">${k}</button>`).join('')}
      </div>
      <button class="btn primary" onclick="saveDraft()">${svg('check', 20, 3)} ${draft.id ? 'Salva modifiche' : 'Salva'}</button>
    </div>`;
}
// Importo come piccola espressione: "45+12,50−3". Il risultato è quello che viene salvato.
const OPS = ['+', '−', '×', '÷'];
function evalAmount(str) {
  const t = String(str).replace(/[+−×÷,]+$/, '').match(/[+−×÷]|[\d,]+/g) || ['0'];
  const num = x => parseFloat(x.replace(',', '.')) || 0;
  let total = 0, term = num(t[0]), sign = 1;
  for (let i = 1; i < t.length; i += 2) {
    const op = t[i], v = num(t[i + 1] || '0');
    if (op === '×') term *= v; else if (op === '÷') term = v ? term / v : term;
    else { total += sign * term; sign = op === '+' ? 1 : -1; term = v; }
  }
  return Math.round((total + sign * term) * 100) / 100;
}
function amountHTML(str) {
  const v = evalAmount(str), expr = /[+−×÷]/.test(str), [int, dec] = Math.abs(v).toFixed(2).split('.');
  const parts = !expr ? (str.split(',').concat('00')) : [int, dec];
  return `<div class="amount-expr num small muted" ${expr ? '' : 'hidden'}>${esc(str.replace(/([+−×÷])/g, ' $1 '))}</div>
    <div class="amount-input num"><span class="cur">${v < 0 ? '−' : ''}€</span><span class="big">${fmtInt(parts[0] || 0)}</span><span class="cents">,${(parts[1] + '00').slice(0, 2)}</span></div>`;
}
function key(k) {
  if (navigator.vibrate) navigator.vibrate(8);
  let s = draft.amountStr;
  const last = s.split(/[+−×÷]/).pop(), endsOp = OPS.includes(s.slice(-1));
  if (k === 'del') s = s.length > 1 ? s.slice(0, -1) : '0';
  else if (OPS.includes(k)) { if (s === '0') return; s = (endsOp || s.endsWith(',') ? s.slice(0, -1) : s) + k; }
  else if (k === ',') { if (last.includes(',')) return; s += last === '' ? '0,' : ','; }
  else {
    if (last.includes(',') && last.split(',')[1].length >= 2) return;
    if (last.replace(',', '').length >= 9 || s.length >= 40) return;
    s = last === '0' ? s.slice(0, -1) + k : s + k;
  }
  draft.amountStr = s;
  const box = $('.amount-input'); if (box) box.parentElement.innerHTML = amountHTML(s);
}
function saveDraft() {
  const amount = evalAmount(draft.amountStr);
  if (!amount || amount <= 0) return toast('Inserisci un importo');
  if (!draft.cat) return toast('Scegli una categoria');
  const now = Date.now();
  if (draft.id) {
    const e = S.expenses.find(x => x.id === draft.id);
    Object.assign(e, { type: draft.type, amount, cat: draft.cat, note: draft.note.trim(), date: draft.date, time: draft.time, account: draft.account, receipt: draft.receipt || null, tags: draft.tags || [], updatedAt: now });
  } else {
    S.expenses.push({ id: uid(), type: draft.type, amount, cat: draft.cat, note: draft.note.trim(), date: draft.date, time: draft.time, account: draft.account, source: draft.source, receipt: draft.receipt || null, tags: draft.tags || [], updatedAt: now });
  }
  if (draft.receiptNew && draft.receipt) S.meta.rcptPending = [...(S.meta.rcptPending || []), draft.receipt]; // la foto va su Drive al prossimo salvataggio
  // Pagamento arrivato da una notifica: lo segna come confermato e ricorda la categoria per quell'esercente.
  if (draft.inboxId && typeof inboxById === 'function') { const x = inboxById(draft.inboxId); if (x) { learnRule(x.merchant, draft.cat); Object.assign(x, { status: 'done', updatedAt: now }); } }
  const back = draft.inboxId ? '#inbox' : '#home';
  save(); draft = null; toast('Salvato'); go(back);
}
function deleteExpense(id) {
  if (!confirm('Eliminare questo movimento?')) return;
  const e = S.expenses.find(x => x.id === id); e.deleted = true; e.updatedAt = Date.now();
  save(); draft = null; toast('Eliminato'); go('#home');
}

// ---------- Analisi ----------
let anaMode = 'mese', anaEdit = false;
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const WEEKDAYS = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const chevR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
function anaCtx() {
  const isMonth = anaMode === 'mese', year = currentMonth.slice(0, 4);
  const inPeriod = e => (isMonth ? monthKey(e.date) === currentMonth : e.date.startsWith(year));
  const list = live(S.expenses).filter(e => typeOf(e) === 'expense' && !catById(e.cat).excluded && inPeriod(e));
  const income = sumBy(live(S.expenses).filter(e => typeOf(e) === 'income' && inPeriod(e)));
  const cs = byCategory(list), [y, m] = currentMonth.split('-').map(Number);
  const start = isMonth ? currentMonth + '-01' : year + '-01-01', end = isMonth ? localISO(new Date(y, m, 0)) : year + '-12-31', today = todayISO();
  const cur = today >= start && today <= end;
  return { isMonth, year, inPeriod, list, income, cs, total: sumBy(list), shown: topWithRest(cs), label: isMonth ? monthLabel(currentMonth).split(' ')[0] : year,
    p: { start, end, cur, totalDays: daysBetween(start, end) + 1, elapsed: (cur ? daysBetween(start, today) : daysBetween(start, end)) + 1 } };
}
const ANA_DEFAULT = ['trendline', 'calendar', 'monthpace', 'compare', 'top'];
const ANA_WIDGETS = {
  donut: { title: 'Ripartizione per categoria', desc: 'Il grafico a ciambella con le percentuali.', icon: 'chart', render(c) {
    const C = 2 * Math.PI * 70; let acc = 0;
    const donut = c.shown.map(x => { const len = C * x.total / (c.total || 1); const el = `<circle cx="100" cy="100" r="70" fill="none" stroke="${x.cat.color}" stroke-width="26" stroke-dasharray="${Math.max(0, len - 3)} ${C}" transform="rotate(${-90 + 360 * acc / (c.total || 1)} 100 100)"/>`; acc += x.total; return el; }).join('');
    return `<div class="card row" style="gap:18px">
      <div class="donut-wrap">
        <svg width="136" height="136" viewBox="0 0 200 200" aria-label="Ripartizione per categoria"><circle cx="100" cy="100" r="70" fill="none" stroke="var(--surface-2)" stroke-width="26"/>${donut}</svg>
        <div class="donut-center"><span class="small muted">${c.label}</span><span class="num" style="font-size:17px;font-weight:700">${fmtMoney(c.total)}</span></div>
      </div>
      <div class="legend">${c.cs.length ? c.shown.map(x => `<div class="row"><span class="dot" style="background:${x.cat.color}"></span><span class="grow truncate" style="font-weight:700">${esc(x.cat.name)}</span><span class="muted small">${Math.round(x.total / c.total * 100)}%</span></div>`).join('') : '<span class="muted small">Nessuna spesa nel periodo</span>'}</div>
    </div>`; } },
  cashflow: { title: 'Entrate e spese', desc: 'Quanto entra, quanto esce e la differenza.', icon: 'cart', render(c) { return `
    <div class="card col" style="gap:14px">
      <div class="row between"><span style="font-weight:800">Entrate e spese</span><span class="small muted">${c.label}</span></div>
      <div class="row between"><div class="stat"><span class="v num" style="color:var(--accent)">+ ${fmtMoney(c.income)}</span><span class="small muted">entrate</span></div><div class="stat" style="text-align:right"><span class="v num">- ${fmtMoney(c.total)}</span><span class="small muted">spese</span></div></div>
      <div class="row between small" style="border-top:1px solid var(--line);padding-top:12px"><span class="muted">Differenza</span><span class="num" style="font-weight:700;color:${c.income - c.total >= 0 ? 'var(--accent)' : 'var(--warn)'}">${c.income - c.total >= 0 ? '+' : '-'} ${fmtMoney(c.income - c.total)}</span></div>
    </div>`; } },
  trend: { title: 'Ultimi 6 mesi', desc: 'Andamento mensile di spese ed entrate.', icon: 'chart', render() {
    const months = []; for (let i = 5; i >= 0; i--) { const [y, m] = currentMonth.split('-').map(Number); const d = new Date(y, m - 1 - i, 1); const k = localISO(d).slice(0, 7); months.push({ k, label: d.toLocaleDateString('it-IT', { month: 'short' }), spent: sumBy(monthExpenses(k)), income: sumBy(monthIncome(k)) }); }
    const max = Math.max(...months.map(m => m.spent), 1), avg = months.reduce((a, m) => a + m.spent, 0) / 6;
    return `<div class="card col" style="gap:16px">
      <div class="row between"><span style="font-weight:800">Ultimi 6 mesi</span><span class="small muted">Media ${fmtMoney(avg)}</span></div>
      <div class="bars">${months.map(m => `<div><div class="b ${m.k === currentMonth ? 'on' : ''}" style="height:${Math.round(m.spent / max * 100)}%" title="${fmtMoney(m.spent)}"></div><span class="small ${m.k === currentMonth ? '' : 'muted'}">${m.label}</span></div>`).join('')}</div>
      <div class="col" style="gap:8px;border-top:1px solid var(--line);padding-top:12px">${months.map(m => `<div class="row between small"><span class="muted" style="width:44px">${m.label}</span><span class="num" style="color:var(--accent)">+ ${fmtMoney(m.income, false)}</span><span class="num">- ${fmtMoney(m.spent, false)}</span></div>`).join('')}</div>
    </div>`; } },
  budget: { title: 'Budget del mese', desc: 'Quanto resta per ogni categoria con budget (solo vista Mese).', icon: 'tag', render(c) {
    if (!c.isMonth) return '';
    const budgets = cats('expense').filter(x => x.budget > 0 && !x.excluded).map(x => ({ c: x, spent: sumBy(c.list.filter(e => e.cat === x.id)) })).sort((a, b) => b.spent / b.c.budget - a.spent / a.c.budget);
    return `<div class="col" style="gap:12px">
      <div class="row between"><span class="section-title">Budget del mese</span><button class="chip" style="color:var(--accent);height:32px" onclick="go('#impostazioni')">Modifica</button></div>
      <div class="list">${budgets.map(({ c: x, spent }) => { const p = Math.round(spent / x.budget * 100); return `<div class="item" style="flex-direction:column;align-items:stretch;gap:10px">
        <div class="row between" style="font-weight:700"><span>${esc(x.name)}</span><span style="color:${p > 100 ? 'var(--warn)' : 'var(--muted)'}">${p > 100 ? '+ ' + fmtMoney(spent - x.budget) + ' oltre' : fmtMoney(x.budget - spent) + ' rimasti'}</span></div>
        <div class="bar"><div style="width:${Math.min(100, p)}%;background:${p > 100 ? 'var(--warn)' : x.color}"></div></div></div>`; }).join('') || '<div class="empty">Nessun budget impostato. Aprilo da Impostazioni, Categorie.</div>'}</div>
    </div>`; } },
  categorie: { title: 'Per categoria', desc: 'Elenco delle categorie con importo e numero di movimenti.', icon: 'tag', render(c) { return `
    <div class="col" style="gap:12px">
      <span class="section-title">Per categoria</span>
      <div class="list">${c.cs.map(x => `<div class="item"><div class="tile" style="background:${hexA(x.cat.color, .16)};color:${x.cat.color}">${svg(x.cat.icon)}</div><div class="col grow"><span style="font-weight:700">${esc(x.cat.name)}</span><span class="small muted">${c.list.filter(e => e.cat === x.cat.id).length} movimenti</span></div><span class="num" style="font-weight:600">${fmtMoney(x.total)}</span></div>`).join('') || '<div class="empty">Nessuna spesa nel periodo.</div>'}</div>
    </div>`; } },
  // ----- Nuovi widget (disattivati finché non li aggiungi)
  forecast: { title: 'Proiezione di spesa', desc: 'Dove arrivi a fine periodo al ritmo attuale e quanto puoi spendere al giorno.', icon: 'clock', render(c) {
    const p = c.p, avg = c.total / p.elapsed, proj = avg * p.totalDays, budget = totalBudget() * (c.isMonth ? 1 : 12), left = p.totalDays - p.elapsed;
    const perDay = c.isMonth && p.cur && budget > c.total && left > 0 ? (budget - c.total) / left : 0;
    return `<div class="card col" style="gap:14px">
      <div class="row between"><span style="font-weight:800">${p.cur ? 'Proiezione di spesa' : 'Spesa media'}</span><span class="small muted">${c.label}</span></div>
      ${p.cur ? `<div class="col" style="gap:4px"><span class="small muted">A fine ${c.isMonth ? 'mese' : 'anno'} arrivi a circa</span><span class="num" style="font-size:30px;font-weight:700;color:${budget && proj > budget ? 'var(--warn)' : 'inherit'}">${fmtMoney(proj)}</span>${budget ? `<span class="small muted">${proj > budget ? fmtMoney(proj - budget) + ' sopra il budget di ' + fmtMoney(budget) : fmtMoney(budget - proj) + ' sotto il budget di ' + fmtMoney(budget)}</span>` : ''}</div>` : ''}
      <div class="bar"><div style="width:${Math.round(p.elapsed / p.totalDays * 100)}%;background:var(--accent)"></div></div>
      <div class="row between"><div class="stat"><span class="v num">${fmtMoney(avg)}</span><span class="small muted">al giorno</span></div>${perDay ? `<div class="stat" style="text-align:right"><span class="v num" style="color:var(--accent)">${fmtMoney(perDay)}</span><span class="small muted">disponibili al giorno</span></div>` : ''}</div>
    </div>`; } },
  top: { title: 'Spese più grandi', desc: 'Le cinque spese singole più alte del periodo.', icon: 'gift', render(c) {
    const top = c.list.slice().sort((a, b) => b.amount - a.amount).slice(0, 5);
    return `<div class="col" style="gap:12px"><span class="section-title">Spese più grandi</span>${top.length ? `<div class="list">${top.map(expenseRow).join('')}</div>` : '<div class="empty">Nessuna spesa nel periodo.</div>'}</div>`; } },
  weekday: { title: 'Giorni della settimana', desc: 'In quali giorni spendi di più.', icon: 'clock', render(c) {
    const t = [0, 0, 0, 0, 0, 0, 0]; c.list.forEach(e => { t[(new Date(e.date + 'T12:00:00').getDay() + 6) % 7] += Number(e.amount || 0); });
    const max = Math.max(...t, 1), top = t.indexOf(Math.max(...t)), L = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
    return `<div class="card col" style="gap:16px">
      <div class="row between"><span style="font-weight:800">Giorni della settimana</span>${c.total ? `<span class="small muted">Più caro: ${WEEKDAYS[top]}</span>` : ''}</div>
      <div class="bars">${t.map((v, i) => `<div><div class="b ${i === top && c.total ? 'on' : ''}" style="height:${Math.round(v / max * 100)}%" title="${fmtMoney(v)}"></div><span class="small ${i === top && c.total ? '' : 'muted'}">${L[i]}</span></div>`).join('')}</div>
    </div>`; } },
  compare: { title: 'Rispetto al periodo scorso', desc: 'Differenza con il mese o l\'anno precedente e le categorie che cambiano di più.', icon: 'chart', render(c) {
    const [y, m] = currentMonth.split('-').map(Number), prevKey = localISO(new Date(y, m - 2, 1)).slice(0, 7), py = String(Number(c.year) - 1), today = todayISO();
    const cut = e => !c.p.cur || (c.isMonth ? Number(e.date.slice(8)) <= c.p.elapsed : e.date.slice(5) <= today.slice(5));
    const prev = (c.isMonth ? monthExpenses(prevKey) : live(S.expenses).filter(e => typeOf(e) === 'expense' && !catById(e.cat).excluded && e.date.startsWith(py))).filter(cut);
    const pt = sumBy(prev), diff = c.total - pt, pcs = {}; byCategory(prev).forEach(x => { pcs[x.cat.id] = x.total; });
    const cur = {}; c.cs.forEach(x => { cur[x.cat.id] = x; });
    const movers = [...new Set([...Object.keys(pcs), ...Object.keys(cur)])].map(id => ({ cat: cur[id] ? cur[id].cat : catById(id), d: (cur[id] ? cur[id].total : 0) - (pcs[id] || 0) })).filter(x => Math.abs(x.d) >= 1).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 4);
    const lbl = c.isMonth ? monthLabel(prevKey).split(' ')[0].toLowerCase() : py;
    return `<div class="card col" style="gap:14px">
      <div class="row between"><span style="font-weight:800">Rispetto a ${lbl}</span><span class="small muted">${c.p.cur ? 'stesso periodo' : 'periodo intero'}</span></div>
      ${pt || c.total ? `<div class="row between"><div class="stat"><span class="v num" style="color:${diff > 0 ? 'var(--warn)' : 'var(--accent)'}">${diff > 0 ? '+' : diff < 0 ? '-' : ''} ${fmtMoney(Math.abs(diff))}</span><span class="small muted">${pt ? (diff >= 0 ? '+' : '-') + Math.round(Math.abs(diff) / pt * 100) + '% su ' + fmtMoney(pt) : 'nessuna spesa prima'}</span></div></div>
      ${movers.length ? `<div class="col" style="gap:8px;border-top:1px solid var(--line);padding-top:12px">${movers.map(x => `<div class="row between small"><span class="row" style="gap:8px"><span class="dot" style="background:${x.cat.color}"></span>${esc(x.cat.name)}</span><span class="num" style="color:${x.d > 0 ? 'var(--warn)' : 'var(--accent)'}">${x.d > 0 ? '+' : '-'} ${fmtMoney(Math.abs(x.d))}</span></div>`).join('')}</div>` : ''}` : '<span class="muted small">Nessuna spesa da confrontare.</span>'}
    </div>`; } },
  diary: { title: 'Attività del diario', desc: 'Quanti giorni hai fatto ogni attività nel periodo.', icon: 'diary', render(c) {
    const hs = activeHabits().map(h => ({ h, n: new Set(logsOf(h.id).filter(l => c.inPeriod(l)).map(l => l.date)).size }));
    return `<div class="card col" style="gap:14px">
      <div class="row between"><span style="font-weight:800">Attività del diario</span><span class="small muted">${c.label}</span></div>
      ${hs.length ? hs.map(({ h, n }) => `<div class="col" style="gap:8px"><div class="row between small"><span class="row" style="gap:8px;font-weight:700"><span style="color:${h.color}">${svg(h.icon, 16)}</span>${esc(h.name)}</span><span class="num muted">${n} ${n === 1 ? 'giorno' : 'giorni'}</span></div><div class="bar"><div style="width:${Math.min(100, Math.round(n / c.p.elapsed * 100))}%;background:${h.color}"></div></div></div>`).join('') : '<span class="muted small">Nessuna attività nel diario.</span>'}
    </div>`; } },
};
// L'elenco per categoria va sempre in fondo: prima i grafici.
const ANA_DROPPED = ['donut', 'categorie', 'trendgroups', 'budget', 'cashflow'];
const anaActive = () => {
  // Revisione di novembre 2026: tolti donut, elenco per categoria, trend per gruppo e budget (che sta già in Panoramica).
  if (Array.isArray(S.settings.anaWidgets) && S.settings.anaV !== 2) { S.settings.anaWidgets = ['calendar', ...S.settings.anaWidgets.filter(id => !ANA_DROPPED.includes(id) && id !== 'calendar')]; S.settings.anaV = 2; }
  const a = (Array.isArray(S.settings.anaWidgets) ? S.settings.anaWidgets : ANA_DEFAULT).filter(id => ANA_WIDGETS[id]); return [...a.filter(id => id !== 'categorie'), ...a.filter(id => id === 'categorie')]; };
function anaSet(ids) { S.settings.anaWidgets = ids; save(false); route(); }
function anaToggleEdit() { anaEdit = !anaEdit; route(); }
function anaAdd(id) { anaSet([...anaActive().filter(x => x !== id), id]); }
function anaRemove(id) { anaSet(anaActive().filter(x => x !== id)); }
function anaMove(id, dir) { const a = anaActive(), i = a.indexOf(id), j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; anaSet(a); }
function viewAnalisiEdit() {
  const act = anaActive(), free = Object.keys(ANA_WIDGETS).filter(id => !act.includes(id));
  const ib = (name, on, label, extra = '') => `<button class="chip" style="padding:0" onclick="${on}" aria-label="${label}" ${extra}>${svg(name, 18, 2.5)}</button>`;
  return `
    <div class="row between"><div class="col" style="gap:2px"><span class="title">Widget</span><span class="small muted">Scegli cosa mostrare in Analisi</span></div><button class="chip on" onclick="anaToggleEdit()">Fine</button></div>
    <div class="col" style="gap:10px"><span class="section-title">In Analisi</span>
      <div class="list">${act.map((id, i) => `<div class="item"><div class="tile" style="background:var(--surface-2);color:var(--accent)">${svg(ANA_WIDGETS[id].icon)}</div><span class="grow" style="font-weight:700;line-height:1.25">${ANA_WIDGETS[id].title}</span>
        ${ib('up', `anaMove('${id}',-1)`, 'Sposta su', i === 0 ? 'disabled style="opacity:.35;padding:0"' : '')}${ib('down', `anaMove('${id}',1)`, 'Sposta giù', i === act.length - 1 ? 'disabled style="opacity:.35;padding:0"' : '')}${ib('x', `anaRemove('${id}')`, 'Rimuovi ' + ANA_WIDGETS[id].title)}</div>`).join('') || '<div class="empty">Nessun widget. Aggiungine uno qui sotto.</div>'}</div></div>
    <div class="col" style="gap:10px"><span class="section-title">Disponibili</span>
      <div class="list">${free.map(id => `<button class="item" onclick="anaAdd('${id}')"><div class="tile" style="background:var(--surface-2);color:var(--muted)">${svg(ANA_WIDGETS[id].icon)}</div><div class="col grow"><span style="font-weight:700">${ANA_WIDGETS[id].title}</span><span class="small muted">${ANA_WIDGETS[id].desc}</span></div><span class="chip" style="padding:0;color:var(--accent)">${svg('plus', 18, 2.5)}</span></button>`).join('') || '<div class="empty">Hai già aggiunto tutti i widget.</div>'}</div></div>`;
}
function viewAnalisi() {
  if (anaEdit) return viewAnalisiEdit();
  const c = anaCtx(), isMonth = c.isMonth, year = c.year;
  return `
    ${speseHead('analisi', `<button class="chip" onclick="go('#esplora')" aria-label="Analisi dettagliata delle spese">${svg('search', 18)}</button><button class="chip" onclick="anaToggleEdit()" aria-label="Personalizza i widget">${svg('sliders', 18)}</button>`)}
    <div class="row between">
      <button class="chip" onclick="shiftMonth(${isMonth ? -1 : -12});calDay=null;route()" aria-label="Periodo precedente">${svg('back', 14, 2.5)}</button>
      <div class="segmented"><button class="${isMonth ? 'on' : ''}" onclick="anaMode='mese';route()">${isMonth ? monthLabel(currentMonth) : 'Mese'}</button><button class="${!isMonth ? 'on' : ''}" onclick="anaMode='anno';route()">${!isMonth ? year : 'Anno'}</button></div>
      <button class="chip" onclick="shiftMonth(${isMonth ? 1 : 12});calDay=null;route()" aria-label="Periodo successivo" ${(isMonth ? currentMonth : year) >= (isMonth ? monthKey(todayISO()) : todayISO().slice(0, 4)) ? 'disabled style="opacity:.4"' : ''}>${chevR}</button>
    </div>
    ${anaActive().map(id => ANA_WIDGETS[id].render(c)).join('') || '<div class="empty">Nessun widget in Analisi.<br>Tocca il pulsante in alto per aggiungerne.</div>'}`;
}
// ---------- Diario attività ----------
let diaryDate = todayISO();
const activeHabits = () => live(S.habits).filter(h => !h.archived).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));
const archivedHabits = () => live(S.habits).filter(h => h.archived).sort((a, b) => a.name.localeCompare(b.name));
const logsOf = habitId => live(S.habitLogs).filter(l => l.habitId === habitId);
const isDone = (habitId, date) => live(S.habitLogs).some(l => l.habitId === habitId && l.date === date);
function toggleLog(habitId, date) {
  const existing = live(S.habitLogs).filter(l => l.habitId === habitId && l.date === date);
  if (existing.length) {
    if (existing.length > 1 && !confirm(`Rimuovere le ${existing.length} registrazioni di questo giorno?`)) return;
    existing.forEach(l => { l.deleted = true; l.updatedAt = Date.now(); });
  } else {
    S.habitLogs.push({ id: uid(), habitId, date, time: date === todayISO() ? nowHM() : '', updatedAt: Date.now() });
  }
  save(); route();
}
function weekStart(iso) { const d = new Date(iso + 'T12:00:00'); const day = (d.getDay() + 6) % 7; return addDays(iso, -day); }
function habitStats(h) {
  const dates = new Set(logsOf(h.id).map(l => l.date)), days = [...dates].sort();
  const today = todayISO(), ws = weekStart(today), mk = monthKey(today), yk = today.slice(0, 4);
  let week = 0; for (let i = 0; i < 7; i++) if (dates.has(addDays(ws, i))) week++;
  const byYear = {}; days.forEach(d => { const y = d.slice(0, 4); byYear[y] = (byYear[y] || 0) + 1; });
  return { dates, week, month: days.filter(d => monthKey(d) === mk).length, year: byYear[yk] || 0, total: days.length, first: days[0], last: days[days.length - 1], byYear };
}
const longDate = iso => (iso ? fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric' }) : 'mai');
function yearBars(st, color) {
  if (!st.first) return '';
  const y0 = Number(st.first.slice(0, 4)), y1 = new Date().getFullYear(), ys = [];
  for (let y = y0; y <= y1; y++) ys.push({ y, n: st.byYear[y] || 0 });
  const max = Math.max(...ys.map(x => x.n), 1);
  return `<div class="bars" style="height:96px;gap:6px">${ys.map(x => `<div><span class="small muted num">${x.n}</span><div class="b" style="height:${Math.max(2, Math.round(x.n / max * 100))}%;background:${x.n ? color : 'var(--surface-3)'}"></div><span class="small muted">${x.y}</span></div>`).join('')}</div>`;
}
function viewDiario() {
  const habits = activeHabits(), arch = archivedHabits(), ws = weekStart(diaryDate);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const labels = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];
  return `
    <div class="row between">
      <div class="col" style="gap:2px"><span class="title">Diario</span><span class="small muted">${fmtLong(diaryDate, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
      <div class="row" style="gap:8px"><button class="chip" onclick="go('#settimana')" aria-label="La tua settimana">${svg('chart', 18)}</button><button class="chip" style="color:var(--accent)" onclick="editHabit()">${svg('plus', 16, 2.5)} Attività</button>${gearBtn()}</div>
    </div>
    <div class="row between">
      <button class="chip" onclick="diaryDate=addDays(diaryDate,-7);route()" aria-label="Settimana precedente">${svg('back', 14, 2.5)}</button>
      <span class="small muted">Settimana del ${fmtLong(ws, { day: 'numeric', month: 'long' })}</span>
      <button class="chip" onclick="diaryDate=addDays(diaryDate,7);route()" aria-label="Settimana successiva" ${ws >= weekStart(todayISO()) ? 'disabled style="opacity:.4"' : ''}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></button>
    </div>
    <div class="week">${days.map((d, i) => `<button onclick="diaryDate='${d}';route()" ${d > todayISO() ? 'disabled style="opacity:.4"' : ''}>
      <span class="small ${d === diaryDate ? '' : 'muted'}">${labels[i]}</span>
      <span class="day ${d === diaryDate ? 'today' : ''}">${Number(d.slice(8))}</span>
      <span class="dots">${habits.filter(h => isDone(h.id, d)).slice(0, 6).map(h => `<span style="background:${h.color}"></span>`).join('')}</span></button>`).join('')}</div>
    <div class="col" style="gap:10px">
      <span class="section-title">${diaryDate === todayISO() ? 'Oggi' : fmtDate(diaryDate)}</span>
      ${habits.length ? `<div class="list">${habits.map(h => { const st = habitStats(h), done = isDone(h.id, diaryDate); return `
        <div class="item">
          <button class="tile" style="background:${hexA(h.color, .16)};color:${h.color}" onclick="editHabit('${h.id}')" aria-label="Modifica ${esc(h.name)}">${svg(h.icon, 22)}</button>
          <div class="col grow"><span class="truncate" style="font-weight:700">${esc(h.name)}</span><span class="small muted">${st.week} questa settimana · ${st.month} questo mese</span>${typeof wkPlan === 'function' && wkPlan() && wkGymHabit() && wkGymHabit().id === h.id ? `<a href="#allenamento/${diaryDate}" class="small" style="color:var(--accent);font-weight:700">Seduta ${diaryDate === todayISO() ? 'di oggi' : 'del giorno'} ›</a>` : ''}</div>
          <button class="check ${done ? 'on' : ''}" onclick="toggleLog('${h.id}','${diaryDate}')" aria-label="${done ? 'Annulla' : 'Segna fatto'}">${svg('check', 20, 3)}</button>
        </div>`; }).join('')}</div>` : '<div class="empty">Nessuna attività. Aggiungine una con il tasto in alto, oppure importa il tuo storico da Impostazioni.</div>'}
    </div>
    ${habits.length ? `<div class="col" style="gap:10px"><span class="section-title">Storico</span>${diaryHistory(habits)}</div>` : ''}
    ${typeof phoneSection === 'function' ? phoneSection(habits) : ''}
    ${arch.length ? `<details><summary>Archiviate (${arch.length})</summary><div>${arch.map(h => { const st = habitStats(h); return `
      <button class="item" style="padding:8px 0;background:transparent;border:none" onclick="editHabit('${h.id}')">
        <div class="tile" style="background:${hexA(h.color, .16)};color:${h.color}">${svg(h.icon, 20)}</div>
        <div class="col grow"><span style="font-weight:700">${esc(h.name)}</span><span class="small muted">${st.total} giorni, ${st.first ? longDate(st.first) + ' › ' + longDate(st.last) : 'nessuna registrazione'}</span></div>
      </button>`; }).join('')}</div></details>` : ''}`;
}
// Un'attività = un nome. Ripulisce i nomi con timestamp e unisce i duplicati, spostando le registrazioni.
function moveHabitLogs(fromId, toId) {
  const now = Date.now(), have = new Set(logsOf(toId).map(l => l.date + '|' + (l.time || '')));
  S.habitLogs.forEach(l => {
    if (l.deleted || l.habitId !== fromId) return;
    const k = l.date + '|' + (l.time || '');
    if (have.has(k)) l.deleted = true; else { l.habitId = toId; have.add(k); }
    l.updatedAt = now;
  });
}
function normalizeHabits() {
  let changed = false;
  live(S.habits).forEach(h => {
    const name = cleanHabitName(h.name); if (!name || name === h.name) return;
    const target = live(S.habits).find(x => x.id !== h.id && slug(x.name) === slug(name));
    const now = Date.now();
    if (target) { moveHabitLogs(h.id, target.id); h.deleted = true; target.archived = target.archived && h.archived; target.updatedAt = now; }
    else h.name = name;
    h.updatedAt = now; changed = true;
  });
  if (changed) save(false);
  return changed;
}
function mergeHabit(id) {
  const to = $('#h-merge').value; if (!to) return toast('Scegli l\'attività di destinazione');
  const from = habitById(id), dest = habitById(to);
  if (!confirm(`Unire "${from.name}" in "${dest.name}"? Le registrazioni passano a "${dest.name}".`)) return;
  moveHabitLogs(id, to); from.deleted = true; from.updatedAt = Date.now(); save(); closeSheet(); toast('Attività unite'); route();
}
function editHabit(id) {
  const h = id ? habitById(id) : { name: '', color: PALETTE[live(S.habits).length % PALETTE.length], icon: 'tag' };
  sheet(`
    <span style="font-weight:800;font-size:18px">${id ? 'Modifica attività' : 'Nuova attività'}</span>
    <div class="field"><label>Nome</label><input id="h-name" value="${esc(h.name)}" placeholder="Es. Workout"></div>
    <div class="field"><label>Icona</label><div class="row" style="flex-wrap:wrap;gap:8px">${HABIT_ICONS.map(ic => `<button class="chip ${ic === h.icon ? 'on' : ''}" data-icon="${ic}" onclick="pick(this)">${svg(ic, 18)}</button>`).join('')}</div></div>
    <div class="field"><label>Colore</label><div class="row" style="flex-wrap:wrap;gap:8px">${PALETTE.map(c => `<button class="chip ${c === h.color ? 'on' : ''}" data-color="${c}" style="width:40px;padding:0;justify-content:center" onclick="pick(this)"><span class="dot" style="background:${c};width:16px;height:16px"></span></button>`).join('')}</div></div>
    <button class="btn primary" onclick="saveHabit('${id || ''}')">Salva</button>
    ${id && live(S.habits).length > 1 ? `<div class="field"><label>Unisci in un'altra attività</label><select id="h-merge"><option value="">Scegli l'attività di destinazione</option>${live(S.habits).filter(x => x.id !== id).sort((a, b) => a.name.localeCompare(b.name)).map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div><button class="btn" onclick="mergeHabit('${id}')">Unisci</button>` : ''}
    ${id ? `<button class="btn" onclick="archiveHabit('${id}')">${h.archived ? 'Ripristina nel diario' : 'Archivia (conserva lo storico)'}</button>
    <button class="btn danger" onclick="deleteHabit('${id}')">Elimina attività e cronologia</button>` : ''}`);
}
function pick(btn) { btn.parentElement.querySelectorAll('.chip').forEach(b => b.classList.remove('on')); btn.classList.add('on'); }
function saveHabit(id) {
  const name = $('#h-name').value.trim(); if (!name) return toast('Dai un nome all\'attività');
  const old = id ? habitById(id) : null;
  const icon = $('#sheet .chip.on[data-icon]')?.dataset.icon || old?.icon || 'tag', color = $('#sheet .chip.on[data-color]')?.dataset.color || old?.color || PALETTE[0];
  if (old) Object.assign(old, { name, icon, color, updatedAt: Date.now() });
  else { let hid = slug(name); if (habitById(hid)) hid += '-' + uid().slice(-4); S.habits.push({ id: hid, name, icon, color, order: Math.max(0, ...S.habits.map(x => x.order ?? 0)) + 1, updatedAt: Date.now() }); }
  save(); closeSheet(); route();
}
function archiveHabit(id) { const h = habitById(id); h.archived = !h.archived; h.updatedAt = Date.now(); save(); closeSheet(); route(); }
function deleteHabit(id) {
  if (!confirm('Eliminare l\'attività e tutta la sua cronologia? Non si può annullare.')) return;
  const h = habitById(id); h.deleted = true; h.updatedAt = Date.now();
  S.habitLogs.forEach(l => { if (l.habitId === id) { l.deleted = true; l.updatedAt = Date.now(); } });
  save(); closeSheet(); route();
}

// ---------- Sheet ----------
function sheet(html) { $('#sheet').innerHTML = `<div class="handle"></div>${html}`; $('#sheet-bg').classList.add('open'); }
function closeSheet() { $('#sheet-bg').classList.remove('open'); if (typeof picker !== 'undefined') picker = null; }
document.addEventListener('click', e => { if (e.target.id === 'sheet-bg') closeSheet(); });

// ---------- Scansione scontrino ----------
let scan = { img: null, result: null, busy: false, error: null };
function viewScan() {
  const ai = AI.configured();
  return `
    <div class="row between">
      <button class="chip" onclick="history.back()" aria-label="Indietro">${svg('back', 16, 2.5)}</button>
      <span style="font-weight:800">Scansiona scontrino</span>
      <span class="chip ${scan.busy ? '' : ''}" style="font-size:12px"><span class="sync-dot ${scan.busy ? 'busy' : scan.result ? 'ok' : ''}"></span>${scan.busy ? 'Lettura in corso' : scan.result ? 'Letto in ' + scan.result.ms / 1000 + ' s' : (ai ? 'Pronto' : 'AI non configurata')}</span>
    </div>
    <div class="scan-area">
      ${scan.img ? `<img src="${scan.img}" alt="Scontrino">` : `<div class="col" style="align-items:center;gap:14px;color:var(--muted);text-align:center;padding:24px">${svg('camera', 40, 1.6)}<span>Fotografa lo scontrino o scegline uno dalla galleria.<br>L'AI compila importo, data, esercente e categoria.</span></div>`}
      <div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>
    </div>
    ${!ai ? `<div class="empty">Per leggere gli scontrini serve una chiave API del modello. <a href="#impostazioni" style="color:var(--accent);font-weight:700">Configura ora</a></div>` : ''}
    <div class="row" style="gap:10px">
      <label class="btn grow" style="cursor:pointer">${svg('camera', 20)} Fotografa<input type="file" accept="image/*" capture="environment" class="hidden" onchange="onScanFile(this.files[0])"></label>
      <label class="btn grow" style="cursor:pointer">Galleria<input type="file" accept="image/*" class="hidden" onchange="onScanFile(this.files[0])"></label>
    </div>
    ${scan.error ? `<div class="empty" style="color:var(--danger);border-color:var(--danger)">${esc(scan.error)}</div>` : ''}
    ${scan.result ? scanResult() : ''}`;
}
function scanResult() {
  const r = scan.result;
  return `
    <div class="row between">
      <div class="col"><span class="small muted">Totale scontrino</span><div class="hero-amount num"><span class="cur">€</span><span class="big" style="font-size:40px">${fmtMoney(r.total, false).split(',')[0]}</span><span class="cents" style="font-size:20px">,${fmtMoney(r.total, false).split(',')[1]}</span></div></div>
    </div>
    <div class="kv">
      <div><label>Esercente</label><input id="r-merchant" value="${esc(r.merchant)}"></div>
      <div><label>Data</label><input id="r-date" type="date" value="${r.date}"></div>
      <div><label>Totale</label><input id="r-total" type="number" step="0.01" value="${r.total}"></div>
      <div><label>Categoria</label><select id="r-cat">${cats('expense').map(c => `<option value="${c.id}" ${c.id === r.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div><label>Pagamento</label><select id="r-account">${S.accounts.map(a => `<option ${a === r.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
      ${r.items ? `<div><label>Articoli</label><span class="small">${r.items} righe riconosciute</span></div>` : ''}
    </div>
    <button class="btn primary" onclick="confirmScan()">${svg('check', 20, 3)} Conferma e salva</button>`;
}
async function onScanFile(file) {
  if (!file) return;
  scan = { img: null, result: null, busy: false, error: null };
  scan.img = await resizeImage(file, 1280, 0.82);
  if (!AI.configured()) { route(); return; }
  scan.busy = true; route();
  const t0 = Date.now();
  try {
    const r = await AI.readReceipt(scan.img);
    r.ms = Math.round((Date.now() - t0) / 100) / 10;
    scan.result = r;
  } catch (e) { scan.error = 'Lettura non riuscita: ' + (e.message || e); }
  scan.busy = false; route();
}
function confirmScan() {
  const amount = parseFloat($('#r-total').value);
  if (!amount) return toast('Controlla il totale');
  const rid = scan.img && typeof RDB !== 'undefined' ? 'rc-' + uid() : null;
  if (rid) { RDB.put(rid, scan.img).catch(() => {}); S.meta.rcptPending = [...(S.meta.rcptPending || []), rid]; }
  S.expenses.push({ id: uid(), type: 'expense', amount, cat: $('#r-cat').value, note: $('#r-merchant').value.trim(), date: $('#r-date').value || todayISO(), time: '', account: $('#r-account').value, source: 'scan', receipt: rid, tags: [], updatedAt: Date.now() });
  save(); scan = { img: null, result: null, busy: false, error: null }; toast('Spesa salvata'); go('#home');
}
function resizeImage(file, max, q) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q)); };
    img.onerror = rej; img.src = url;
  });
}

// ---------- AI (provider OpenAI-compatibile o Anthropic) ----------
const AI = {
  providers: {
    groq: { label: 'Groq (gratuito)', endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'qwen/qwen3.8-27b' }, // Llama 4 Scout tolto da Groq a dicembre 2026
    openrouter: { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'qwen/qwen2.5-vl-72b-instruct:free' },
    anthropic: { label: 'Anthropic (Claude)', endpoint: 'https://api.anthropic.com/v1/messages', model: 'claude-haiku-4-5-20251001' },
    custom: { label: 'Altro (OpenAI-compatibile)', endpoint: '', model: '' },
  },
  configured() { return !!S.settings.aiKey; },
  cfg() { if (/llama-4-scout/.test(S.settings.aiModel || '')) S.settings.aiModel = '';
    const p = this.providers[S.settings.aiProvider] || this.providers.custom; return { endpoint: S.settings.aiEndpoint || p.endpoint, model: S.settings.aiModel || p.model, key: S.settings.aiKey, kind: S.settings.aiProvider === 'anthropic' ? 'anthropic' : 'openai' }; },
  prompt() {
    const names = cats('expense').map(c => c.name).join(', ');
    return `Leggi questo scontrino italiano e rispondi SOLO con un oggetto JSON, senza testo prima o dopo, con queste chiavi:
{"merchant": nome dell'esercente in forma breve, "date": data in formato YYYY-MM-DD (se assente usa "${todayISO()}"), "total": totale pagato come numero con il punto decimale, "category": una tra [${names}], "items": numero di righe articolo (numero intero, 0 se non chiaro), "payment": "Carta" oppure "Contanti"}`;
  },
  async readReceipt(dataUrl) {
    const { endpoint, model, key, kind } = this.cfg();
    if (!endpoint || !model) throw new Error('endpoint o modello mancanti nelle impostazioni');
    const b64 = dataUrl.split(',')[1];
    let text;
    if (kind === 'anthropic') {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model, max_tokens: 400, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: this.prompt() }] }] }) });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
      const data = await res.json(); text = data.content.map(c => c.text || '').join('');
    } else {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + key }, body: JSON.stringify({ model, max_tokens: /qwen3/.test(model) ? 1500 : 400, temperature: 0, ...(/groq\.com/.test(endpoint) && /qwen3/.test(model) ? { reasoning_format: 'hidden', response_format: { type: 'json_object' } } : {}), messages: [{ role: 'user', content: [{ type: 'text', text: this.prompt() }, { type: 'image_url', image_url: { url: dataUrl } }] }] }) });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
      const data = await res.json(); text = data.choices?.[0]?.message?.content || '';
    }
    const m = text.match(/\{[\s\S]*\}/); if (!m) throw new Error('risposta del modello non interpretabile');
    const j = JSON.parse(m[0]);
    const cat = cats('expense').find(c => c.name.toLowerCase() === String(j.category || '').toLowerCase()) || cats('expense')[0] || UNKNOWN_CAT;
    const total = parseFloat(String(j.total).replace(',', '.')) || 0;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(j.date || '') ? j.date : todayISO();
    return { merchant: j.merchant || '', date, total, cat: cat.id, items: Number(j.items) || 0, account: S.accounts.find(a => /cont/i.test(a) === /cont/i.test(j.payment || '')) || S.accounts[0] || '' };
  },
};

// ---------- Google Drive (cartella privata dell'app) ----------
// ---------- Google Drive: copia completa e automatica dei dati ----------
// L'app lavora sempre sui dati del telefono (anche offline); appena c'è rete li fonde con la copia su Drive
// (cartella privata dell'app) e ricarica il risultato. App Android e versione web usano lo stesso file.
const GOOGLE_CLIENT_ID = '1024229130794-s41f7heqdmc489odeq3t1sb5uas63b2o.apps.googleusercontent.com';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
// Impostazioni che seguono l'utente su tutti i dispositivi (tema, notifiche e chiavi restano per dispositivo).
const SYNCED_SETTINGS = ['name', 'anaWidgets', 'target', 'proxyUrl', 'plannedSeeded', 'aiProvider', 'aiModel', 'aiEndpoint', 'saveBuffer', 'emergencyMonths', 'liquidity', 'risk', 'anaV'];
const pickSettings = st => Object.fromEntries(SYNCED_SETTINGS.filter(k => k in st).map(k => [k, st[k]]));
const Drive = {
  state: '', token: null, exp: 0, client: null, FILE: 'spese-data.json', running: null, again: false,
  clientId() { return S.settings.clientId || GOOGLE_CLIENT_ID; },
  on() { return !DEMO && !!(S.settings.driveOn || (S.meta.lastSync && S.settings.clientId)); },
  ready() { return this.on() && !!this.token && Date.now() < this.exp; },
  setState(s) { this.state = s; const d = $('#sync-dot'); if (d) d.className = 'sync-dot ' + s; },
  setToken(t, secs) { this.token = t; this.exp = Date.now() + ((secs || 3600) - 60) * 1000; localStorage.setItem('spese.tok', JSON.stringify({ t: this.token, e: this.exp })); },
  async init(interactive) {
    if (typeof Native !== 'undefined' && Native.on) { const t = await nativeGoogleToken(interactive); return this.setToken(t, 3300); }
    return new Promise((res, rej) => {
      if (!window.google?.accounts?.oauth2) return rej(new Error('libreria Google non caricata (sei offline?)'));
      this.client = google.accounts.oauth2.initTokenClient({
        client_id: this.clientId(), scope: DRIVE_SCOPE,
        callback: r => { if (r.error) return rej(new Error(r.error)); this.setToken(r.access_token, r.expires_in); res(); },
        error_callback: e => rej(new Error(e.type || 'accesso annullato')),
      });
      this.client.requestAccessToken({ prompt: S.settings.driveOn ? '' : 'consent' }); // dopo il primo accesso niente schermata di consenso
    });
  },
  async ensureToken() {
    if (this.token && Date.now() < this.exp) return;
    const saved = JSON.parse(localStorage.getItem('spese.tok') || 'null');
    if (saved && Date.now() < saved.e) { this.token = saved.t; this.exp = saved.e; return; }
    // Sul web Google rinnova il permesso solo dopo un clic: lo segnaliamo invece di fallire in silenzio.
    if (!(typeof Native !== 'undefined' && Native.on)) { const e = new Error('serve un tocco per riconnettersi a Google'); e.login = true; throw e; }
    await this.init(false);
  },
  async api(url, opt = {}) {
    const res = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), authorization: 'Bearer ' + this.token } });
    if (res.status === 401) { this.token = null; localStorage.removeItem('spese.tok'); throw new Error('sessione Google scaduta'); }
    if (res.status === 404) { S.meta.driveFileId = null; throw new Error('file su Drive non trovato, riprovo'); }
    if (!res.ok) throw new Error('Drive HTTP ' + res.status);
    return res;
  },
  async findFile() {
    if (S.meta.driveFileId) return S.meta.driveFileId;
    const r = await (await this.api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name%3D%27${this.FILE}%27&fields=files(id)`)).json();
    if (r.files?.length) { S.meta.driveFileId = r.files[0].id; return r.files[0].id; }
    const c = await (await this.api('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: this.FILE, parents: ['appDataFolder'], mimeType: 'application/json' }) })).json();
    S.meta.driveFileId = c.id; return c.id;
  },
  payload() { return { version: 1, exportedAt: Date.now(), expenses: S.expenses, categories: S.categories, habits: S.habits, habitLogs: S.habitLogs, accounts: S.accounts, planned: S.planned, holdings: S.holdings, trades: S.trades, snaps: S.snaps, inbox: S.inbox, rules: S.rules, phone: S.phone, phoneTests: S.phoneTests, wkProfile: S.wkProfile, wkPlans: S.wkPlans, wkLogs: S.wkLogs, wkChecks: S.wkChecks, settings: pickSettings(S.settings), settingsAt: S.meta.settingsAt || 0 }; },
  mergeArr(local, remote) {
    const m = new Map(); [...local, ...remote].forEach(x => { const cur = m.get(x.id); if (!cur || (x.updatedAt || 0) > (cur.updatedAt || 0)) m.set(x.id, x); });
    return [...m.values()];
  },
  // Una sincronizzazione alla volta; se arrivano modifiche durante l'invio, ne parte subito un'altra.
  sync(interactive = false) {
    if (DEMO) { if (interactive) toast('In modalità demo Drive è spento'); return Promise.resolve(); }
    if (!interactive && !this.on()) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    this.running = this.run(interactive).finally(() => { this.running = null; if (this.again) { this.again = false; this.sync(); } });
    return this.running;
  },
  async run(interactive) {
    if (!navigator.onLine) { this.setState('err'); return; }
    this.setState('busy');
    try {
      if (interactive) await this.init(true); else await this.ensureToken();
      const id = await this.findFile();
      const remote = await (await this.api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).json().catch(() => null);
      const sig = () => ['expenses', 'categories', 'habits', 'habitLogs', 'planned', 'holdings', 'trades', 'snaps', 'inbox', 'rules', 'phone', 'phoneTests', 'wkProfile', 'wkPlans', 'wkLogs', 'wkChecks'].map(k => S[k].length + ':' + Math.max(0, ...S[k].map(x => x.updatedAt || 0))).join('|') + JSON.stringify(pickSettings(S.settings));
      const before = sig();
      if (remote && remote.version) {
        S.expenses = this.mergeArr(S.expenses, remote.expenses || []);
        S.categories = this.mergeArr(S.categories, remote.categories || []);
        S.habits = this.mergeArr(S.habits, remote.habits || []);
        S.habitLogs = this.mergeArr(S.habitLogs, remote.habitLogs || []);
        ['planned', 'holdings', 'trades', 'snaps', 'inbox', 'rules', 'phone', 'phoneTests', 'wkProfile', 'wkPlans', 'wkLogs', 'wkChecks'].forEach(k => { S[k] = this.mergeArr(S[k], remote[k] || []); });
        if ((remote.categories || []).length) dropPristineDefaults();
        if (remote.accounts) S.accounts = [...new Set([...S.accounts, ...remote.accounts])];
        if (remote.settings && (remote.settingsAt || 0) > (S.meta.settingsAt || 0)) { Object.assign(S.settings, pickSettings(remote.settings)); S.meta.settingsAt = remote.settingsAt; S.meta.settingsHash = JSON.stringify(pickSettings(S.settings)); }
        normalizeHabits(); postPlanned();
      }
      await this.api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.payload()) });
      if (typeof receiptsSync === 'function') await receiptsSync();
      this.lastError = ''; S.settings.driveOn = true; S.meta.lastSync = Date.now(); S.meta.dirty = false; save(false); this.setState('ok');
      if (interactive) toast('Sincronizzato con Google Drive');
      if (interactive || (sig() !== before && location.hash !== '#aggiungi')) route();
    } catch (e) {
      this.lastError = e.message; this.setState(e.login ? 'login' : 'err');
      if (interactive) toast('Sincronizzazione non riuscita: ' + e.message, 4000); else console.warn('Drive', e);
      if (!interactive && location.hash === '#home') route();
    }
  },
  disconnect() {
    if (!confirm('Scollegare Google Drive? I dati restano sul dispositivo e su Drive, ma le modifiche smettono di essere salvate.')) return;
    S.settings.driveOn = false; S.settings.clientId = ''; S.meta.lastSync = null; S.meta.driveFileId = null; this.token = null; localStorage.removeItem('spese.tok');
    if (typeof Native !== 'undefined' && Native.on) nativeGoogleLogout();
    save(false); route();
  },
};

// ---------- Impostazioni ----------
const openSecs = {};
// Sezione apribile delle Impostazioni: icona e riga di stato (da detMeta) per capire cosa c'è dentro senza aprirla.
let detMeta = {};
function det(id, title, body, dflt = false) {
  const open = openSecs[id] === undefined ? dflt : openSecs[id], m = detMeta[id] || {};
  const head = m.icon ? `<span class="row" style="gap:12px;min-width:0"><span class="set-ic">${svg(m.icon, 18)}</span><span class="col" style="gap:1px;min-width:0"><span>${title}</span>${m.sub ? `<span class="small muted truncate" style="font-weight:500">${m.sub}</span>` : ''}</span></span>` : title;
  return `<details ${open ? 'open' : ''} ontoggle="openSecs['${id}']=this.open"><summary>${head}</summary><div>${body}</div></details>`;
}
// ---------- Novità (note di rilascio) ----------
// Da aggiornare a ogni rilascio: la prima voce è la più recente.
const RELEASES = [
  ['2026-12-14', ['Brain → Meditazione: questionario, piano da 10 sessioni su misura e programma Basi', 'Voce guida in italiano, sottofondo a scelta (onde, pioggia, rumore bianco, rosa, marrone, nota lunga) con volumi separati', 'Dopo ogni sessione due tocchi su com\'è andata: durata e guida si adattano', 'Respirazione (inspira 4, espira 6), timer con campana e sessioni singole per la pausa, la riunione, il sonno e i momenti difficili']],
  ['2026-12-05', ['Brain: Registra per le registrazioni lunghe, con pausa e a schermo spento (notifica con Pausa e Ferma)', 'Brain: dopo la trascrizione arrivano titolo, riassunto, punti chiave, cose da fare, persone e temi, anche nella nota del vault', 'Brain: archivio per giorno con ricerca; tocca una nota per riascoltarla e leggerla', 'Brain: elimina una nota dal fondo della nota, anche dal vault (va nel cestino di Drive)', 'Lettura degli scontrini di nuovo attiva con Groq (nuovo modello)']],
  ['2026-11-25', ['Brain al posto di Allenamento nella barra: scrivi o detta un pensiero e finisce nell\'inbox del vault Obsidian su Google Drive (Allenamento resta dal Diario)', 'Le ricariche di Satispay non finiscono più tra i pagamenti da confermare', 'Tastiera dell\'importo con + − × ÷: per esempio 45 − 12,50, si salva il risultato', 'La tua settimana: spese, budget, palestra, telefono e diario rispetto al solito, con la cosa cambiata di più (domenica sera in Panoramica e dal Diario)', 'Tolto il promemoria serale del Diario']],
  ['2026-11-11', ['Spese e Analisi nella stessa scheda: Panoramica e Analisi con l\'interruttore in alto', 'Panoramica: confronto col mese prima, entrate/spese, tendenza, mappa "Dove vanno" da toccare, risparmio nel tempo; prossimi pagamenti a scomparsa', 'Analisi: calendario giorno per giorno; tolti donut, elenco per categoria e trend per gruppo', 'Allenamento: profilo, scheda con foto e indicazioni, seduta con carichi, sensazione e recupero, progressione automatica, pesate e controllo di fine blocco', 'Profilo allenamento: ripetizioni e recupero preferiti', 'Diario: dalla palestra si apre la seduta del giorno', 'Niente avviso per i pagamenti ricorrenti letti dalle notifiche', 'Widget con la nuova palette']],
  ['2026-10-31', ['Tema scuro con la stessa identità del chiaro (numeri con grazie, verde)', 'Portafoglio più semplice: analisi di rischio e geografia a barre, lista di ETF per bilanciare (tocca per il perché)', 'Quanto puoi investire: sempre su tutto lo storico, senza scegliere i mesi', 'Filtri e pulsanti non riportano più la pagina in alto', 'Spese prima nella barra; percentuali delle categorie spiegate']],
  ['2026-10-25', ['Diario → Telefono: tempo di schermo, sblocchi, app più usate e il test dell\'ora (nell\'app Android)', 'Consigli del portafoglio: ETF della categoria da justETF, tocca il nome per aprire la scheda', 'Portafoglio: consigli completi e quanto puoi investire, tutto in una pagina; Esplora tolta (resta l\'analisi dettagliata delle spese da Analisi)', 'Foto dello scontrino e tag su ogni spesa (salvate anche su Drive)', 'Portafoglio: grafico del valore con 1S · 1M · 3M · 1A · Max e rendimento del periodo', 'Consigli brevi: geografia e profilo di rischio (Prudente, Bilanciato, Dinamico, Aggressivo)', 'Analisi: prima i grafici, l\'elenco per categoria in fondo', 'Diario: curiosità sugli ultimi 12 mesi', 'Impostazioni riorganizzate in gruppi, con lo stato di ogni voce', 'Pagamenti da notifiche: non propone quelli già pianificati; categoria con ricerca', 'Diario: storico di una attività alla volta, con frequenza e curiosità']],
  ['2026-10-13', ['Modalità demo: si entra con un tocco, per uscire serve il PIN (o il codice demo)', 'Widget "Segna attività": un tocco per registrare Read, Workout…', 'App desktop: si aggiorna da sola all\'apertura', 'Note di rilascio in Impostazioni']],
  ['2026-10-12', ['Server MCP: Claude e ChatGPT leggono e scrivono i dati di Slow', 'Nuovo logo: pallino con scia']],
  ['2026-10-11', ['Lettura degli SMS delle banche, con importazione dello storico', 'Nuovi widget: oggi puoi spendere, ritmo del mese, da confermare']],
  ['2026-10-10', ['App Android con notifiche e widget', 'Salvataggio automatico su Google Drive, anche dopo l\'offline', 'Versione web impaginata per computer', 'Esplora: analisi filtrabili, quota investibile, diversificazione', 'Pagamenti letti dalle notifiche (Satispay, carte, banche)']],
  ['2026-10-08', ['L\'app si chiama Slow', 'Tendenze delle spese e analisi del diario']],
  ['2026-10-06', ['Pagamenti pianificati e portafoglio Trade Republic', 'Bilanciamento azionario/obbligazionario dei PAC', 'Inserimento spese in una schermata, categorie a gruppi', 'Impostazioni nell\'ingranaggio']],
  ['2026-10-05', ['Analisi a widget, blocco con PIN e impronta', 'Ottimizzazione per Pixel 8a, categorie modificabili']],
];
function releasesSection() {
  return RELEASES.map(([d, items], i) => `<div class="col" style="gap:4px${i ? ';opacity:.75' : ''}"><span class="small" style="font-weight:800">${fmtLong(d, { day: 'numeric', month: 'long', year: 'numeric' })}</span>${items.map(t => `<span class="small muted" style="line-height:1.45">• ${esc(t)}</span>`).join('')}</div>`).join('');
}
let catKindView = 'expense';
const catSettingsRow = (c, counts) => `<button class="item" style="padding:10px 12px" onclick="editCategory('${c.id}')"><div class="tile" style="background:${hexA(c.color, .16)};color:${c.color};width:36px;height:36px">${svg(c.icon, 18)}</div><div class="col grow"><span class="truncate" style="font-weight:700">${esc(c.name)}</span><span class="small muted">${counts[c.id] || 0} movimenti${c.excluded ? ' · non conta nelle spese' : ''}</span></div><span class="small muted num">${c.budget ? fmtInt(c.budget) + ' €' : ''}</span></button>`;
function viewSettings() {
  const s = S.settings, p = AI.providers[s.aiProvider] || AI.providers.custom;
  const gdrive = Drive.on() ? `
      <div class="row" style="gap:10px"><span class="sync-dot ${Drive.state || 'ok'}"></span><span style="font-weight:700">Collegato a Google Drive</span></div>
      ${Drive.state === 'login' ? '<span class="hint" style="color:var(--warn)">Google chiede di confermare l\'accesso: tocca "Salva ora".</span>' : Drive.lastError ? `<span class="hint" style="color:var(--warn)">Ultimo errore: ${esc(Drive.lastError)}</span>` : ''}
      <span class="hint">${S.meta.lastSync ? 'Ultimo salvataggio: ' + new Date(S.meta.lastSync).toLocaleString('it-IT') : 'In attesa del primo salvataggio.'}${S.meta.dirty ? ' · ci sono modifiche da salvare: partono appena c\'è internet.' : ''}</span>
      <button class="btn sm" onclick="Drive.sync(true)">${svg('cloud', 18)} Salva ora</button>
      <span class="hint">Ogni modifica viene salvata su Drive appena c'è rete; offline l'app funziona normalmente e recupera dopo. App Android e versione web condividono gli stessi dati.</span>
      <button class="btn danger sm" onclick="Drive.disconnect()">Scollega</button>` : `
      <button class="btn sm primary" onclick="Drive.sync(true)">${svg('cloud', 18)} Accedi con Google e salva su Drive</button>
      <span class="hint">I dati vanno nella cartella privata dell'app sul tuo Google Drive, visibile solo a Slow. Dopo il primo accesso ogni modifica viene salvata da sola appena c'è internet.</span>`;
  const ai = `
      <div class="field"><label>Provider</label><select onchange="S.settings.aiProvider=this.value;S.settings.aiModel='';S.settings.aiEndpoint='';save(false);route()">${Object.entries(AI.providers).map(([k, v]) => `<option value="${k}" ${k === s.aiProvider ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
      <div class="field"><label>Chiave API</label><input type="password" value="${esc(s.aiKey)}" onchange="S.settings.aiKey=this.value.trim();save(false)" placeholder="Incolla la chiave"><span class="hint">Resta solo su questo dispositivo, non viene sincronizzata su Drive.</span></div>
      <div class="field"><label>Modello</label><input value="${esc(s.aiModel)}" placeholder="${esc(p.model)}" onchange="S.settings.aiModel=this.value.trim();save(false)"></div>
      <div class="field"><label>Endpoint</label><input value="${esc(s.aiEndpoint)}" placeholder="${esc(p.endpoint)}" onchange="S.settings.aiEndpoint=this.value.trim();save(false)"><span class="hint">Lascia vuoto per usare il valore predefinito del provider.</span></div>`;
  const counts = {}; live(S.expenses).forEach(e => { counts[e.cat] = (counts[e.cat] || 0) + 1; });
  const catList = cats(catKindView).sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0) || a.name.localeCompare(b.name));
  const categories = `
      <div class="segmented" style="align-self:flex-start"><button class="${catKindView === 'expense' ? 'on' : ''}" onclick="catKindView='expense';route()">Spese</button><button class="${catKindView === 'income' ? 'on' : ''}" onclick="catKindView='income';route()">Entrate</button></div>
      ${catKindView === 'expense' ? CAT_GROUPS.map(g => { const cs = catList.filter(c => groupOf(c) === g.id); return cs.length ? `<div class="col" style="gap:6px"><span class="small muted row" style="gap:6px"><span style="color:${g.color}">${svg(g.icon, 14)}</span>${g.name}</span><div class="list">${cs.map(c => catSettingsRow(c, counts)).join('')}</div></div>` : ''; }).join('') : `<div class="list">${catList.map(c => catSettingsRow(c, counts)).join('')}</div>`}
      ${catList.length ? '' : '<div class="empty">Nessuna categoria.</div>'}
      <button class="btn sm" onclick="addCategory()">${svg('plus', 16, 2.5)} Nuova categoria</button>
      <span class="hint">Tocca una categoria per cambiarle gruppo e nome, impostare il budget mensile, escluderla dal totale delle spese (utile per gli investimenti) o unirla a un'altra.</span>`;
  const data = `
      <button class="btn sm" onclick="exportJSON()">Esporta backup completo (JSON)</button>
      <button class="btn sm" onclick="go('#importa')">Importa backup completo (JSON)</button>
      <button class="btn sm" onclick="go('#importa')">Importa da Wallet o log attività (CSV)</button>
      <button class="btn sm" onclick="exportCSV()">Esporta movimenti (CSV)</button>
      <button class="btn danger sm" onclick="wipe()">Cancella tutti i dati locali</button>
      <span class="hint">${live(S.expenses).length} movimenti, ${live(S.habitLogs).length} registrazioni di attività.</span>`;
  return `
    <div class="row between"><span class="title">Impostazioni</span><button class="chip" onclick="history.back()" aria-label="Chiudi">${svg('x', 16, 2.5)}</button></div>
    <div class="settings">
    ${(() => { const cs = cats('expense'), pl = live(S.planned).filter(p => p.active !== false), pend = typeof inboxPending === 'function' ? inboxPending().length : 0, lk = Lock.cfg(), t = S.settings.target || {};
      detMeta = {
        prof: { icon: 'pen', sub: `${s.name || 'Nessun nome'} · tema ${{ system: 'di sistema', dark: 'scuro', minimal: 'chiaro' }[s.theme] || s.theme}` },
        gdrive: { icon: 'cloud', sub: DEMO ? 'Spento in modalità demo' : Drive.on() ? `Collegato${S.meta.lastSync ? ' · ultimo salvataggio ' + new Date(S.meta.lastSync).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}` : 'Non collegato: i dati sono solo su questo dispositivo' },
        data: { icon: 'diary', sub: `${live(S.expenses).length} movimenti · esporta o importa backup, Wallet, log` },
        acc: { icon: 'bank', sub: S.accounts.join(', ') || 'Nessun conto' },
        cats: { icon: 'tag', sub: `${cs.length} categorie · budget ${fmtMoney(totalBudget())}/mese` },
        plan: { icon: 'repeat', sub: `${pl.length} attivi · ${fmtMoney(pl.filter(p => (p.type || 'expense') === 'expense').reduce((a, p) => a + plannedMonthly(p), 0))}/mese` },
        nread: { icon: 'scan', sub: Native.on ? (pend ? `${pend} da confermare` : 'Notifiche e SMS delle banche') : "Solo nell'app Android" },
        pf: { icon: 'trend', sub: `Fascia azionario ${t.lo || 75}–${t.hi || 80}% · prezzi e proxy` },
        notif: { icon: 'clock', sub: Native.on ? 'Promemoria, PAC, budget, widget' : "Solo nell'app Android" },
        lock: { icon: 'lock', sub: lk ? `Attivo · ${lk.cred ? 'PIN e impronta' : 'PIN'}` : 'Non attivo' },
        ai: { icon: 'camera', sub: AI.configured() ? 'Configurata' : 'Da configurare per leggere gli scontrini' },
        demo: { icon: 'play', sub: DEMO ? 'Attiva · dati di esempio' : 'Prova l\'app con dati di esempio' },
        news: { icon: 'gift', sub: 'Ultimo aggiornamento ' + fmtLong(RELEASES[0][0], { day: 'numeric', month: 'long' }) },
      }; return ''; })()}
    <span class="set-group">Profilo e dati</span>
    ${det('prof', 'Profilo e aspetto', `<div class="field"><label>Il tuo nome</label><input value="${esc(s.name)}" onchange="S.settings.name=this.value.trim();save(false)" placeholder="Come vuoi essere salutato"></div>
    <div class="field"><label>Aspetto</label><div class="segmented" style="align-self:flex-start">${[['system', 'Sistema'], ['minimal', 'Chiaro'], ['dark', 'Scuro']].map(([v, l]) => `<button class="${s.theme === v ? 'on' : ''}" onclick="S.settings.theme='${v}';save(false);applyTheme();route()">${l}</button>`).join('')}</div><span class="hint">"Sistema" segue il tema chiaro o scuro del telefono.</span></div>
`)}
    ${det('gdrive', 'Google Drive', gdrive)}
    ${det('data', 'Backup e importazione', data)}
    ${det('acc', 'Conti', `<input value="${esc(S.accounts.join(', '))}" onchange="S.accounts=this.value.split(',').map(x=>x.trim()).filter(Boolean);save()"><span class="hint">Separati da virgola.</span>`)}

    <span class="set-group">Spese</span>
    ${det('cats', 'Categorie e budget', categories)}
    ${det('plan', 'Pagamenti pianificati', `<button class="btn sm" onclick="go('#pianificati')">${svg('repeat', 18)} Gestisci i pagamenti pianificati</button><span class="hint">${live(S.planned).filter(p => p.active !== false).length} attivi. Si registrano da soli alla data di scadenza.</span>`)}
    ${det('nread', 'Pagamenti da notifiche e SMS', notifReadSettings())}
    <span class="set-group">Investimenti</span>
    ${det('pf', 'Portafoglio e prezzi', portfolioSettings())}
    <span class="set-group">App</span>
    ${det('notif', 'Notifiche e widget', notifSettings())}
    ${det('lock', 'Blocco app', lockSection())}
    ${det('ai', 'Scontrini con AI', ai)}
    ${typeof demoSettings === 'function' ? det('demo', DEMO ? 'Modalità demo (attiva)' : 'Modalità demo', demoSettings(), DEMO) : ''}
    ${det('news', 'Novità', releasesSection())}
    </div>`;
}
function editCategory(id) {
  const c = catById(id), kind = c.kind || 'expense', n = live(S.expenses).filter(e => e.cat === id).length;
  const others = cats(kind).filter(x => x.id !== id).sort((a, b) => a.name.localeCompare(b.name));
  sheet(`
    <div class="col" style="gap:2px"><span style="font-weight:800;font-size:18px">${esc(c.name)}</span><span class="small muted">${n} movimenti · ${kind === 'income' ? 'entrata' : 'spesa'}</span></div>
    <div class="field"><label>Nome</label><input id="c-name" value="${esc(c.name)}"></div>
    ${kind === 'expense' ? `<div class="field"><label>Budget mensile (€)</label><input id="c-budget" type="number" min="0" inputmode="decimal" value="${c.budget || ''}" placeholder="Nessun budget"></div>
    <label class="row" style="gap:12px;cursor:pointer"><input type="checkbox" id="c-excl" ${c.excluded ? 'checked' : ''} style="width:24px;min-height:24px;padding:0"><span style="font-size:14px;line-height:1.4">Non conta nel totale delle spese (per esempio gli investimenti)</span></label>` : ''}
    ${kind === 'expense' ? groupField(groupOf(c)) : ''}
    ${catStyleFields(c)}
    <button class="btn primary" onclick="saveCategory('${id}')">Salva</button>
    ${others.length ? `<div class="field"><label>Unisci in un'altra categoria</label><select id="c-merge"><option value="">Scegli la categoria di destinazione</option>${others.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select><span class="hint">I ${n} movimenti passano alla categoria scelta e questa viene rimossa.</span></div>
    <button class="btn" onclick="mergeCategory('${id}')">Unisci</button>` : ''}
    ${n === 0 ? `<button class="btn danger" onclick="removeCategory('${id}')">Elimina categoria</button>` : `<span class="hint">Per eliminare una categoria che ha movimenti, uniscila prima in un'altra.</span>`}`);
}
function groupField(cur) {
  return `<div class="field"><label>Gruppo</label><select id="c-group">${CAT_GROUPS.map(g => `<option value="${g.id}" ${g.id === cur ? 'selected' : ''}>${g.name}</option>`).join('')}</select><span class="hint">Serve a ritrovarla velocemente quando registri una spesa.</span></div>`;
}
function catStyleFields(c) {
  return `<div class="field"><label>Icona</label><div class="row" style="flex-wrap:wrap;gap:8px">${CAT_ICONS.map(ic => `<button class="chip ${ic === c.icon ? 'on' : ''}" data-icon="${ic}" onclick="pick(this)" aria-label="${ic}">${svg(ic, 18)}</button>`).join('')}</div></div>
    <div class="field"><label>Colore</label><div class="row" style="flex-wrap:wrap;gap:8px">${PALETTE.map(col => `<button class="chip ${col === c.color ? 'on' : ''}" data-color="${col}" style="width:44px;padding:0" onclick="pick(this)" aria-label="${col}"><span class="dot" style="background:${col};width:16px;height:16px"></span></button>`).join('')}</div></div>`;
}
function saveCategory(id) {
  const c = catById(id), name = $('#c-name').value.trim(); if (!name) return toast('Il nome non può essere vuoto');
  if (name !== c.name) c.aliases = [...new Set([...(c.aliases || []), c.name])];
  if ($('#c-group')) c.group = $('#c-group').value;
  c.name = name; if ($('#c-budget')) c.budget = Math.max(0, Number($('#c-budget').value) || 0); if ($('#c-excl')) c.excluded = $('#c-excl').checked;
  c.icon = $('#sheet .chip.on[data-icon]')?.dataset.icon || c.icon; c.color = $('#sheet .chip.on[data-color]')?.dataset.color || c.color;
  c.updatedAt = Date.now(); save(); closeSheet(); route();
}
function mergeCategory(id) {
  const to = $('#c-merge').value; if (!to) return toast('Scegli la categoria di destinazione');
  const from = catById(id), dest = catById(to);
  if (!confirm(`Unire "${from.name}" in "${dest.name}"?`)) return;
  const now = Date.now(); S.expenses.forEach(e => { if (e.cat === id) { e.cat = to; e.updatedAt = now; } });
  dest.aliases = [...new Set([...(dest.aliases || []), ...(from.aliases || []), from.name])]; dest.updatedAt = now;
  from.deleted = true; from.updatedAt = now; save(); closeSheet(); toast('Categorie unite'); route();
}
function removeCategory(id) { const c = catById(id); c.deleted = true; c.updatedAt = Date.now(); save(); closeSheet(); route(); }
// forDraft: creata dal selettore durante l'inserimento di una spesa, che la usa subito.
function addCategory(group, forDraft, name = '') {
  const kind = forDraft ? pk().type : catKindView, g = group ? groupById(group) : null;
  const c = { color: g ? g.color : PALETTE[S.categories.length % PALETTE.length], icon: g ? g.icon : 'tag' };
  sheet(`<span style="font-weight:800;font-size:18px">Nuova categoria ${kind === 'income' ? 'di entrata' : 'di spesa'}</span>
    <div class="field"><label>Nome</label><input id="c-name" value="${esc(name)}" placeholder="Es. Animali"></div>
    ${kind === 'expense' ? groupField(group || 'altro') : ''}
    ${kind === 'expense' && !forDraft ? `<div class="field"><label>Budget mensile (€)</label><input id="c-budget" type="number" min="0" inputmode="decimal" placeholder="Nessun budget"></div>` : ''}
    ${catStyleFields(c)}
    <button class="btn primary" onclick="createCategory(${forDraft ? 'true' : 'false'})">Aggiungi</button>`);
}
function createCategory(forDraft) {
  const kind = forDraft ? pk().type : catKindView, name = $('#c-name').value.trim(); if (!name) return toast('Dai un nome alla categoria');
  if (findCategory(name, kind)) return toast('Esiste già una categoria con questo nome');
  const c = ensureCategory(name, kind);
  c.icon = $('#sheet .chip.on[data-icon]')?.dataset.icon || c.icon; c.color = $('#sheet .chip.on[data-color]')?.dataset.color || c.color;
  if ($('#c-group')) c.group = $('#c-group').value;
  if ($('#c-budget')) c.budget = Math.max(0, Number($('#c-budget').value) || 0);
  c.updatedAt = Date.now(); save(); closeSheet();
  if (forDraft) { pk().apply(c.id); picker = null; }
  route();
}
// Nell'app Android il download del browser non funziona: si usa il menu Condividi (nativeSave).
function download(name, content, type) {
  if (typeof Native !== 'undefined' && Native.on) return nativeSave(name, content); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function exportJSON() { download(`slow-backup-${todayISO()}.json`, JSON.stringify(Drive.payload(), null, 2), 'application/json'); }
function exportCSV() {
  const rows = [['data', 'ora', 'tipo', 'importo', 'categoria', 'nota', 'conto'], ...live(S.expenses).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '')).map(e => [e.date, e.time || '', typeOf(e) === 'income' ? 'entrata' : 'spesa', String(e.amount).replace('.', ','), catById(e.cat).name, e.note || '', e.account || ''])];
  download(`movimenti-${todayISO()}.csv`, '\ufeff' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv');
}
function wipe() {
  if (DEMO) return toast('Non disponibile in modalità demo'); if (confirm('Cancellare tutti i dati salvati su questo telefono? La copia su Drive resta.')) { localStorage.removeItem(KEY); location.reload(); } }

// ---------- Importazione ----------
// Riconosce da sola tre tipi di file: export Wallet (CSV), log attività (CSV, un file per attività) e backup dell'app (JSON).
const IT_MONTHS = { gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };
function parseCSV(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c && c.trim()));
}
function to24(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i); if (!m) return '';
  let h = +m[1]; if (m[3]) { const pm = /pm/i.test(m[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
  return String(h).padStart(2, '0') + ':' + m[2];
}
function parseLogRows(rows) {
  const out = [];
  rows.forEach(r => {
    const m = String(r[0] || '').trim().toLowerCase().match(/^([a-zà-ù]{3})\s+(\d{1,2})\s+(\d{4})$/);
    if (!m || !IT_MONTHS[m[1]]) return;
    out.push({ date: `${m[3]}-${String(IT_MONTHS[m[1]]).padStart(2, '0')}-${m[2].padStart(2, '0')}`, time: to24(r[1]), note: (r.slice(3).find(c => c && c.trim()) || '').trim() });
  });
  return out;
}
function parseWalletRows(rows) {
  const h = rows[0].map(x => x.trim().toLowerCase()), ix = n => h.indexOf(n), out = [];
  rows.slice(1).forEach(r => {
    const amount = parseFloat(r[ix('amount')]), date = (r[ix('date')] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(amount)) return;
    out.push({ date, time: (r[ix('time')] || '').trim(), type: (r[ix('type')] || '').trim() === 'income' ? 'income' : 'expense', amount: Math.abs(amount), cat: (r[ix('category')] || '').trim() || 'Senza categoria', account: (r[ix('account')] || '').trim(), label: (r[ix('labels')] || '').trim() });
  });
  return out;
}
// Toglie dal nome il timestamp dell'export ("Read_ott_05_2026_11_35_02_PM" diventa "Read").
const HABIT_STAMP = /[\s_-]+(?:gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic|jan|may|jun|jul|aug|sep|oct|dec)[a-z]*[\s_-]+\d{1,2}[\s_-]+\d{4}.*$/i;
const cleanHabitName = n => { const t = String(n).replace(HABIT_STAMP, '').replace(/[_-]+/g, ' ').replace(/\s*\(\d+\)$/, '').replace(/\s+/g, ' ').trim(); return t.replace(/^./, c => c.toUpperCase()); };
const habitNameFromFile = fn => cleanHabitName(fn.replace(/\.[a-z0-9]{2,4}$/i, ''));
function detectFile(name, text) {
  const t = String(text).trimStart();
  if (t[0] === '{') { try { const j = JSON.parse(t); if (j && (j.expenses || j.habitLogs || j.habits)) return { kind: 'backup', data: j }; } catch (e) { /* non valido */ } return { kind: 'unknown' }; }
  const rows = parseCSV(text); if (!rows.length) return { kind: 'unknown' };
  const head = rows[0].map(x => x.trim().toLowerCase());
  if (head.includes('date') && head.includes('amount') && head.includes('category')) { const recs = parseWalletRows(rows); return recs.length ? { kind: 'wallet', recs } : { kind: 'unknown' }; }
  const recs = parseLogRows(rows);
  if (recs.length && recs.length >= rows.length * 0.8) return { kind: 'log', habit: habitNameFromFile(name), recs };
  return { kind: 'unknown' };
}
function analyzeFiles(files) {
  const plan = { wallet: [], logs: {}, backups: [], unknown: [] };
  files.forEach(f => {
    const d = detectFile(f.name, f.text);
    if (d.kind === 'wallet') plan.wallet.push(...d.recs);
    else if (d.kind === 'log') { const k = slug(d.habit); const g = plan.logs[k] = plan.logs[k] || { names: [], recs: [] }; g.names.push(d.habit); g.recs.push(...d.recs); }
    else if (d.kind === 'backup') plan.backups.push(d.data);
    else plan.unknown.push(f.name);
  });
  return plan;
}
const moneyKey = (date, time, type, amount, cat, account) => [date, time || '', type, Number(amount).toFixed(2), String(cat).toLowerCase(), account || ''].join('|');
function diffMoney(recs) {
  const have = new Map();
  live(S.expenses).forEach(e => { const k = moneyKey(e.date, e.time, typeOf(e), e.amount, catById(e.cat).name, e.account); have.set(k, (have.get(k) || 0) + 1); });
  const fresh = []; let dup = 0;
  recs.forEach(r => { const k = moneyKey(r.date, r.time, r.type, r.amount, (findCategory(r.cat, r.type) || { name: r.cat }).name, r.account); const n = have.get(k) || 0; if (n > 0) { have.set(k, n - 1); dup++; } else fresh.push(r); });
  return { fresh, dup };
}
function diffLogs(habitKey, recs) {
  const h = live(S.habits).find(x => slug(x.name) === habitKey); const have = new Map();
  if (h) logsOf(h.id).forEach(l => { const k = l.date + '|' + (l.time || ''); have.set(k, (have.get(k) || 0) + 1); });
  const fresh = []; let dup = 0;
  recs.forEach(r => { const k = r.date + '|' + (r.time || ''); const n = have.get(k) || 0; if (n > 0) { have.set(k, n - 1); dup++; } else fresh.push(r); });
  return { fresh, dup };
}
function bestName(names) { return names.slice().sort((a, b) => (b.match(/[A-ZÀ-Ý]/g) || []).length - (a.match(/[A-ZÀ-Ý]/g) || []).length)[0].replace(/^./, c => c.toUpperCase()); }
function findCategory(name, type) {
  const kind = type === 'income' ? 'income' : 'expense', n = String(name).toLowerCase();
  return live(S.categories).find(x => (x.kind || 'expense') === kind && (x.name.toLowerCase() === n || (x.aliases || []).some(a => a.toLowerCase() === n)));
}
function ensureCategory(name, type) {
  const kind = type === 'income' ? 'income' : 'expense';
  let c = findCategory(name, type);
  if (c) return c;
  let id = (kind === 'income' ? 'i-' : 'e-') + slug(name); while (S.categories.some(x => x.id === id)) id += '-2';
  const n = S.categories.length;
  c = { id, name, kind, color: PALETTE[n % PALETTE.length], icon: iconFor(name), budget: 0, excluded: false, updatedAt: Date.now() };
  S.categories.push(c); return c;
}
function dropPristineDefaults() {
  const used = new Set(S.expenses.map(e => e.cat));
  S.categories = S.categories.filter(c => !(c.updatedAt === 1 && !used.has(c.id)));
  if (JSON.stringify(S.accounts) === JSON.stringify(DEFAULT_ACCOUNTS)) S.accounts = [];
}
function applyPlan(plan) {
  const now = Date.now(), res = { exp: 0, logs: 0, dup: 0, habits: 0 };
  plan.backups.forEach(b => {
    if ((b.categories || []).length) dropPristineDefaults();
    S.categories = Drive.mergeArr(S.categories, b.categories || []);
    S.expenses = Drive.mergeArr(S.expenses, b.expenses || []);
    S.habits = Drive.mergeArr(S.habits, b.habits || []);
    S.habitLogs = Drive.mergeArr(S.habitLogs, b.habitLogs || []);
    ['planned', 'holdings', 'trades', 'snaps', 'inbox', 'rules', 'phone', 'phoneTests', 'wkProfile', 'wkPlans', 'wkLogs', 'wkChecks'].forEach(k => { S[k] = Drive.mergeArr(S[k], b[k] || []); });
    // Pagamenti pianificati da togliere comunque (es. il PAC unico sostituito dai PAC per strumento), anche se modificati dopo.
    (b.removePlanned || []).forEach(id => { const p = S.planned.find(x => x.id === id); if (p && !p.deleted) { p.deleted = true; p.updatedAt = Date.now(); } });
    // Pagamenti pianificati importati con il nome della categoria (es. dal file di Trade Republic): la risolve qui.
    live(S.planned).forEach(p => { if (p.catName && catById(p.cat) === UNKNOWN_CAT) { let c = findCategory(p.catName, p.type); if (!c) { c = ensureCategory(p.catName, p.type); if (p.catExcluded) c.excluded = true; } p.cat = c.id; } if (p.account && !S.accounts.includes(p.account)) S.accounts.push(p.account); });
    S.accounts = [...new Set([...S.accounts, ...(b.accounts || [])])];
    res.exp += (b.expenses || []).length; res.logs += (b.habitLogs || []).length; res.habits += (b.habits || []).length;
  });
  if (plan.wallet.length) {
    dropPristineDefaults();
    const { fresh, dup } = diffMoney(plan.wallet); res.dup += dup;
    fresh.forEach(r => {
      const cat = ensureCategory(r.cat, r.type);
      S.expenses.push({ id: uid(), type: r.type, amount: r.amount, cat: cat.id, note: r.label, date: r.date, time: r.time, account: r.account, source: 'import', updatedAt: now });
      if (r.account && !S.accounts.includes(r.account)) S.accounts.push(r.account);
    });
    res.exp += fresh.length;
  }
  Object.entries(plan.logs).forEach(([k, g]) => {
    let h = live(S.habits).find(x => slug(x.name) === k);
    if (!h) { const name = bestName(g.names), n = S.habits.length; h = { id: k, name, color: PALETTE[n % PALETTE.length], icon: habitIconFor(name), order: Math.max(0, ...S.habits.map(x => x.order ?? 0)) + 1, updatedAt: now }; if (habitById(h.id)) h.id = k + '-' + uid().slice(-4); S.habits.push(h); res.habits++; }
    const { fresh, dup } = diffLogs(k, g.recs); res.dup += dup;
    fresh.forEach(r => S.habitLogs.push({ id: uid(), habitId: h.id, date: r.date, time: r.time, note: r.note, updatedAt: now }));
    res.logs += fresh.length;
  });
  normalizeHabits(); save(); return res;
}
let pend = { plan: null };
async function onFiles(fileList) {
  const files = [];
  for (const f of fileList) {
    let text;
    if (/\.xlsx?$/i.test(f.name)) {
      if (!window.XLSX) { toast('Libreria Excel non caricata, controlla la connessione'); continue; }
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      text = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { dateNF: 'yyyy-mm-dd' });
    } else text = await f.text();
    files.push({ name: f.name, text });
  }
  pend = { plan: analyzeFiles(files) }; route();
}
function runImport() {
  const plan = pend.plan, res = applyPlan(plan); pend = { plan: null };
  toast(`Importati ${res.exp} movimenti e ${res.logs} registrazioni${res.dup ? ', ' + res.dup + ' già presenti saltati' : ''}`, 4000);
  go(plan.wallet.length || plan.backups.length ? '#home' : '#diario');
}
function viewImport() {
  const plan = pend.plan; let body = '';
  if (plan) {
    const cards = [];
    if (plan.wallet.length) { const { fresh, dup } = diffMoney(plan.wallet), ds = plan.wallet.map(r => r.date).sort(); const sp = fresh.filter(r => r.type === 'expense').length;
      cards.push(`<div class="item"><div class="tile" style="background:var(--surface-2);color:var(--accent)">${svg('cloud')}</div><div class="col grow"><span style="font-weight:700">Movimenti Wallet</span><span class="small muted">${plan.wallet.length} righe, dal ${longDate(ds[0])} al ${longDate(ds[ds.length - 1])}</span><span class="small">${fresh.length} nuovi (${sp} spese, ${fresh.length - sp} entrate)${dup ? ', ' + dup + ' già presenti' : ''}</span></div></div>`); }
    Object.entries(plan.logs).forEach(([k, g]) => { const { fresh, dup } = diffLogs(k, g.recs), ds = g.recs.map(r => r.date).sort(); const known = live(S.habits).some(x => slug(x.name) === k);
      cards.push(`<div class="item"><div class="tile" style="background:var(--surface-2);color:var(--accent)">${svg(habitIconFor(g.names[0]))}</div><div class="col grow"><span style="font-weight:700">${esc(bestName(g.names))}${known ? '' : ' (nuova)'}</span><span class="small muted">${g.recs.length} registrazioni, dal ${longDate(ds[0])} al ${longDate(ds[ds.length - 1])}</span><span class="small">${fresh.length} nuove${dup ? ', ' + dup + ' già presenti' : ''}</span></div></div>`); });
    plan.backups.forEach(b => cards.push(`<div class="item"><div class="tile" style="background:var(--surface-2);color:var(--accent)">${svg('cloud')}</div><div class="col grow"><span style="font-weight:700">Backup dell'app</span><span class="small muted">${(b.expenses || []).length} movimenti, ${(b.habitLogs || []).length} registrazioni, ${(b.habits || []).length} attività, ${(b.categories || []).length} categorie</span></div></div>`));
    body = `${cards.length ? `<div class="list">${cards.join('')}</div><button class="btn primary" onclick="runImport()">${svg('check', 20, 3)} Importa tutto</button>` : '<div class="empty">Nessun file riconosciuto.</div>'}
      ${plan.unknown.length ? `<div class="empty" style="color:var(--warn);border-color:var(--warn)">Non riconosciuti: ${plan.unknown.map(esc).join(', ')}</div>` : ''}`;
  }
  return `
    <div class="row between"><button class="chip" onclick="history.back()" aria-label="Indietro">${svg('back', 16, 2.5)}</button><span style="font-weight:800">Importa dati</span><span style="width:40px"></span></div>
    <p class="muted" style="font-size:13px;line-height:1.55;margin:0">Scegli uno o più file insieme. L'app riconosce da sola il tipo:<br>· export di Wallet (.csv)<br>· log delle attività (.csv, un file per attività, anche di più anni)<br>· backup dell'app (.json)<br>Quello che c'è già non viene duplicato, quindi puoi reimportare senza problemi.</p>
    <label class="btn" style="cursor:pointer">Scegli i file<input type="file" multiple class="hidden" onchange="onFiles(this.files)"></label>
    ${body}`;
}

// ---------- Blocco app (PIN e biometria) ----------
// Blocco locale dello schermo: tiene fuori chi prende il telefono sbloccato. I dati restano in chiaro sul dispositivo.
const LOCK_KEY = 'spese.lock';
const Lock = {
  locked: false, entry: '', fails: 0, until: 0, hiddenAt: 0, msg: '',
  cfg() { try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || null; } catch (e) { return null; } },
  put(c) { if (c) localStorage.setItem(LOCK_KEY, JSON.stringify(c)); else localStorage.removeItem(LOCK_KEY); },
  b64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); },
  unb64(t) { return Uint8Array.from(atob(t), c => c.charCodeAt(0)); },
  rand(n) { return crypto.getRandomValues(new Uint8Array(n)); },
  async hash(pin, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    return this.b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: this.unb64(salt), iterations: 150000 }, k, 256));
  },
  async setPin(pin) { const salt = this.b64(this.rand(16)), c = this.cfg() || { timeout: 60, cred: null }; this.put(Object.assign(c, { salt, hash: await this.hash(pin, salt), len: pin.length })); },
  async check(pin) { const c = this.cfg(); return !!c && (await this.hash(pin, c.salt)) === c.hash; },
  async enrollBio() {
    if (!window.PublicKeyCredential) throw new Error('questo browser non supporta la biometria');
    const cred = await navigator.credentials.create({ publicKey: { challenge: this.rand(32), rp: { name: 'Slow' }, user: { id: this.rand(16), name: 'slow', displayName: 'Slow' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } });
    const c = this.cfg(); c.cred = this.b64(cred.rawId); this.put(c);
  },
  async bio() {
    const c = this.cfg(); if (!c || !c.cred || !this.locked) return;
    try { await navigator.credentials.get({ publicKey: { challenge: this.rand(32), allowCredentials: [{ type: 'public-key', id: this.unb64(c.cred), transports: ['internal'] }], userVerification: 'required', timeout: 60000 } }); this.unlock(); }
    catch (e) { /* annullato: resta il PIN */ }
  },
  show() {
    const c = this.cfg(); if (!c) return;
    this.locked = true; this.entry = ''; this.msg = '';
    document.documentElement.classList.add('locked'); $('#lock').classList.remove('hidden'); this.draw();
    if (c.cred) setTimeout(() => this.bio(), 300);
  },
  unlock() { this.locked = false; this.fails = 0; this.entry = ''; document.documentElement.classList.remove('locked'); $('#lock').classList.add('hidden'); },
  draw() {
    const c = this.cfg(); if (!c) return;
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button onclick="Lock.press('${n}')">${n}</button>`).join('');
    $('#lock').innerHTML = `
      <div class="col" style="align-items:center;gap:10px"><div class="avatar" style="width:56px;height:56px;border-radius:20px">${svg('lock', 26)}</div><span style="font-weight:800;font-size:20px">Slow</span><span class="small muted" id="lock-msg" style="min-height:18px">${esc(this.msg || 'Inserisci il PIN')}</span></div>
      <div class="lock-dots" id="lock-dots">${Array.from({ length: c.len }, (_, i) => `<span class="${i < this.entry.length ? 'on' : ''}"></span>`).join('')}</div>
      <div class="keypad" style="width:100%;max-width:320px">${keys}
        ${c.cred ? `<button onclick="Lock.bio()" aria-label="Usa la biometria">${svg('finger', 28)}</button>` : '<span></span>'}<button onclick="Lock.press('0')">0</button><button onclick="Lock.press('del')" aria-label="Cancella">${svg('del', 26)}</button>
      </div>
      <button class="small muted" style="padding:12px" onclick="Lock.forgot()">PIN dimenticato?</button>`;
  },
  async press(k) {
    if (Date.now() < this.until) return;
    if (navigator.vibrate) navigator.vibrate(8);
    const c = this.cfg();
    if (k === 'del') this.entry = this.entry.slice(0, -1); else if (this.entry.length < c.len) this.entry += k;
    this.msg = ''; this.draw();
    if (this.entry.length < c.len) return;
    if (await this.check(this.entry)) return this.unlock();
    this.entry = ''; this.fails++;
    if (this.fails >= 5) { this.until = Date.now() + 30000; this.fails = 0; this.msg = 'Troppi tentativi, riprova tra 30 secondi'; } else this.msg = 'PIN errato';
    this.draw(); const d = $('#lock-dots'); if (d) { d.classList.add('shake'); if (navigator.vibrate) navigator.vibrate([30, 40, 30]); }
  },
  forgot() {
    if (DEMO) return toast('Non disponibile in modalità demo');
    if (!confirm('Il PIN non si può recuperare. Posso cancellare i dati locali di questo telefono e togliere il blocco: la copia su Google Drive resta e puoi risincronizzarla. Procedere?')) return;
    localStorage.removeItem(KEY); this.put(null); location.reload();
  },
  init() {
    if (DEMO) { document.documentElement.classList.remove('locked'); return; } // in demo i dati veri non sono raggiungibili
    if (this.cfg()) this.show(); else document.documentElement.classList.remove('locked');
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.hiddenAt = Date.now(); return; }
      const c = this.cfg(); if (c && !this.locked && this.hiddenAt && (Date.now() - this.hiddenAt) / 1000 >= c.timeout) this.show();
    });
  },
};
function lockSection() {
  const c = Lock.cfg();
  if (!c) return `<button class="btn sm" onclick="lockSetupSheet()">${svg('lock', 18)} Attiva il blocco con PIN</button>
      <span class="hint">All'apertura dell'app chiede un PIN di 4-6 cifre. Dopo averlo impostato puoi aggiungere anche l'impronta o il volto del telefono.</span>`;
  return `<button class="btn sm" onclick="lockSetupSheet(true)">Cambia PIN</button>
      <button class="btn sm" onclick="lockToggleBio()">${svg('finger', 18)} ${c.cred ? 'Disattiva impronta / volto' : 'Attiva impronta / volto'}</button>
      <div class="field"><label>Blocca di nuovo dopo</label><select onchange="Lock.put({...Lock.cfg(), timeout: +this.value})">${[[0, 'Subito, appena esco dall\'app'], [60, '1 minuto'], [300, '5 minuti'], [900, '15 minuti']].map(([v, l]) => `<option value="${v}" ${v === c.timeout ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="hint">Tempo trascorso fuori dall'app. Con "Subito" anche aprire la fotocamera dallo Scan richiede lo sblocco al ritorno.</span></div>
      <button class="btn danger sm" onclick="lockDisableSheet()">Disattiva il blocco</button>
      <button class="btn sm" onclick="Lock.show()">Blocca adesso</button>`;
}
function lockSetupSheet(change) {
  if (DEMO) return toast('Non disponibile in modalità demo');
  const f = (id, label) => `<div class="field"><label>${label}</label><input id="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></div>`;
  sheet(`<span style="font-weight:800;font-size:18px">${change ? 'Cambia PIN' : 'Imposta un PIN'}</span>
    ${change ? f('l-cur', 'PIN attuale') : ''}${f('l-new', 'Nuovo PIN (4-6 cifre)')}${f('l-new2', 'Ripeti il PIN')}
    <button class="btn primary" onclick="lockSave(${!!change})">Salva</button>`);
}
async function lockSave(change) {
  if (!window.crypto || !crypto.subtle) return toast('Serve una connessione sicura (https)');
  const a = $('#l-new').value, b = $('#l-new2').value;
  if (change && !(await Lock.check($('#l-cur').value))) return toast('PIN attuale errato');
  if (!/^\d{4,6}$/.test(a)) return toast('Il PIN deve avere da 4 a 6 cifre');
  if (a !== b) return toast('I due PIN non coincidono');
  await Lock.setPin(a); closeSheet(); toast(change ? 'PIN cambiato' : 'Blocco attivato'); route();
  if (!change && window.PublicKeyCredential && confirm('Vuoi sbloccare l\'app anche con l\'impronta o il volto?')) lockToggleBio();
}
async function lockToggleBio() {
  if (DEMO) return toast('Non disponibile in modalità demo');
  const c = Lock.cfg();
  try { if (c.cred) { c.cred = null; Lock.put(c); toast('Biometria disattivata'); } else { await Lock.enrollBio(); toast('Biometria attivata'); } }
  catch (e) { toast('Biometria non attivata: ' + (e.name === 'NotAllowedError' ? 'operazione annullata' : e.message), 3500); }
  route();
}
function lockDisableSheet() {
  if (DEMO) return toast('Non disponibile in modalità demo');
  sheet(`<span style="font-weight:800;font-size:18px">Disattiva il blocco</span>
    <div class="field"><label>PIN attuale</label><input id="l-cur" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off"></div>
    <button class="btn danger" onclick="lockDisable()">Disattiva</button>`);
}
async function lockDisable() {
  if (DEMO) return toast('Non disponibile in modalità demo'); if (!(await Lock.check($('#l-cur').value))) return toast('PIN errato'); Lock.put(null); closeSheet(); toast('Blocco disattivato'); route(); }

// ---------- Avvio ----------
// Chiamata da boot.js dopo che tutti i moduli sono stati caricati.
function boot() {
  if (DEMO && typeof demoData === 'function') Object.assign(S, demoData());
  applyTheme();
  Lock.init();
  normalizeHabits();
  seedPlanned();
  postPlanned();
  snapshotPortfolio();
  route();
  if (typeof nativeBoot === 'function') nativeBoot();
  // Nell'app Android i file sono già nel pacchetto: il service worker serve solo alla versione web.
  const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if (!isNative && 'serviceWorker' in navigator) {
    // Versione nuova pubblicata: si scarica all'apertura e la pagina si ricarica una volta da sola.
    const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(r => { r.update(); document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update(); }); }).catch(() => {});
  }
  // Drive: all'avvio, al ritorno della rete e quando si torna nell'app.
  window.addEventListener('load', () => { setTimeout(() => Drive.sync(), 1200); });
  window.addEventListener('online', () => Drive.sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Drive.sync(); });
  setInterval(() => { if (S.meta.dirty) Drive.sync(); }, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !Lock.locked && postPlanned()) route(); });
}
