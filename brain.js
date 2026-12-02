/* Brain: pensieri scritti o detti che finiscono nell'inbox del vault Obsidian su Google Drive. */
'use strict';

// Cartelle nel Drive (create da Slow, così con il permesso drive.file le vede solo lui).
const BRAIN_PATH = { inbox: ['Obsidian', 'Brain', 'inbox'], audio: ['Obsidian', 'Brain', 'raw', 'trascrizioni'] };
const BRAIN_SCOPES = ['https://www.googleapis.com/auth/drive.appdata', 'https://www.googleapis.com/auth/drive.file'];
const BRAIN_KEY = 'slow.brain', BRAIN_DIRS = 'slow.brain.dirs', BRAIN_TOK = 'slow.brain.tok';
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* spazio pieno o storage bloccato */ } };

// Le catture restano solo su questo dispositivo finché non arrivano su Drive (non entrano nei dati di Slow).
let brainItems = lsGet(BRAIN_KEY, []), brainErr = '', brainBusy = false, brainRec = null;
const brainSave = () => { const keep = brainItems.filter(x => x.status !== 'ok'), done = brainItems.filter(x => x.status === 'ok').slice(0, 30); brainItems = [...keep, ...done].sort((a, b) => b.at - a.at); lsSet(BRAIN_KEY, brainItems); };

// ---------- Audio in attesa: IndexedDB (localStorage non regge i file) ----------
const BDB = {
  db: null,
  open() { return this.db ? Promise.resolve(this.db) : new Promise((res, rej) => { const r = indexedDB.open('slow-brain', 1); r.onupgradeneeded = () => r.result.createObjectStore('audio'); r.onsuccess = () => res(this.db = r.result); r.onerror = () => rej(r.error); }); },
  async run(mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction('audio', mode), q = fn(tx.objectStore('audio')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); },
  put(id, blob) { return this.run('readwrite', s => s.put(blob, id)); },
  get(id) { return this.run('readonly', s => s.get(id)); },
  del(id) { return this.run('readwrite', s => s.delete(id)); },
};

// ---------- Accesso a Google con il permesso per le cartelle ----------
async function brainToken(interactive) {
  const saved = lsGet(BRAIN_TOK, null);
  if (saved && Date.now() < saved.e) return saved.t;
  let t, secs = 3300;
  if (typeof Native !== 'undefined' && Native.on) {
    const W = Native.plugin('SlowWidget'); if (!W) throw new Error('autorizzazione Google non disponibile');
    try { t = (await W.driveToken({ interactive: !!interactive, scopes: BRAIN_SCOPES })).token; }
    catch (e) { const err = new Error(e.message || String(e)); err.login = true; throw err; }
  } else {
    if (!interactive) { const e = new Error('serve un tocco per riconnettersi a Google'); e.login = true; throw e; }
    if (!window.google?.accounts?.oauth2) throw new Error('libreria Google non caricata (sei offline?)');
    const r = await new Promise((res, rej) => google.accounts.oauth2.initTokenClient({
      client_id: Drive.clientId(), scope: BRAIN_SCOPES.join(' '), callback: x => (x.error ? rej(new Error(x.error)) : res(x)), error_callback: e => rej(new Error(e.type || 'accesso annullato')),
    }).requestAccessToken({ prompt: '' }));
    t = r.access_token; secs = (r.expires_in || 3600) - 60;
  }
  lsSet(BRAIN_TOK, { t, e: Date.now() + secs * 1000 });
  return t;
}
// Nell'app Android il fetch di Capacitor rovina i corpi binari (Blob vuoto, audio ricodificato): per Drive uso quello del browser.
const brainFetch = (...a) => (window.CapacitorWebFetch || fetch)(...a);
async function brainApi(tok, url, opt = {}) {
  const res = await brainFetch(url, { ...opt, headers: { ...(opt.headers || {}), authorization: 'Bearer ' + tok } });
  if (res.status === 401 || res.status === 403) { localStorage.removeItem(BRAIN_TOK); const e = new Error('serve di nuovo l\'accesso a Google Drive'); e.login = true; throw e; }
  if (!res.ok) { const t = await res.text().catch(() => ''); console.warn('Brain Drive', res.status, t); throw new Error('Drive HTTP ' + res.status); }
  return res.json();
}

// Trova o crea Obsidian/Brain/inbox e Obsidian/Brain/raw/trascrizioni.
let brainDirsChecked = false;
async function brainDirs(tok) {
  const dirs = lsGet(BRAIN_DIRS, null);
  if (dirs && brainDirsChecked) return dirs;
  if (dirs) {
    const ok = await Promise.all(Object.values(dirs).map(id => brainApi(tok, `https://www.googleapis.com/drive/v3/files/${id}?fields=trashed`).then(f => !f.trashed).catch(e => { if (e.login) throw e; return false; })));
    if (ok.every(Boolean)) { brainDirsChecked = true; return dirs; }
  }
  const folder = async (name, parent) => {
    const q = encodeURIComponent(`name='${name}' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const r = await brainApi(tok, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`);
    if (r.files?.length) return r.files[0].id;
    return (await brainApi(tok, 'https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, parents: [parent], mimeType: 'application/vnd.google-apps.folder' }) })).id;
  };
  const path = async parts => { let id = 'root'; for (const p of parts) id = await folder(p, id); return id; };
  const out = { inbox: await path(BRAIN_PATH.inbox), audio: await path(BRAIN_PATH.audio) };
  lsSet(BRAIN_DIRS, out); brainDirsChecked = true;
  return out;
}
function brainUpload(tok, dir, name, mime, data) {
  const b = 'slow' + Date.now().toString(36);
  const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [dir] })}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`, data, `\r\n--${b}--`]);
  return brainApi(tok, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${b}` }, body });
}

// ---------- Trascrizione: Groq Whisper con la chiave già in Impostazioni ----------
const brainCanTranscribe = () => S.settings.aiProvider === 'groq' && !!S.settings.aiKey;
async function brainTranscribe(blob, ext) {
  if (!brainCanTranscribe()) throw new Error('manca la chiave Groq in Impostazioni → AI');
  const fd = new FormData();
  fd.append('file', blob, 'vocale.' + ext); fd.append('model', 'whisper-large-v3-turbo'); fd.append('language', 'it'); fd.append('response_format', 'json');
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + S.settings.aiKey }, body: fd });
  if (!res.ok) throw new Error('trascrizione non riuscita (Groq ' + res.status + ')');
  // "Elia" riferito all'azienda è Helia (regola del vault).
  return String((await res.json()).text || '').trim().replace(/\bElia\b/g, 'Helia');
}

// ---------- Note ----------
const brainStamp = at => { const d = new Date(at), p = n => String(n).padStart(2, '0'); return { day: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hm: `${p(d.getHours())}${p(d.getMinutes())}`, hhmm: `${p(d.getHours())}:${p(d.getMinutes())}` }; };
const brainSlug = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 4).join('-') || 'nota';
const brainExt = mime => (/mp4|m4a|aac/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm');
function brainMd(it, audioName) {
  const s = brainStamp(it.at);
  return `---\ncreata: ${s.day} ${s.hhmm}\nfonte: slow\ntipo: ${it.kind === 'voice' ? 'vocale' : 'testo'}\n---\n\n${it.text.replace(/\s*—\s*/g, ', ')}\n${audioName ? `\n![[${audioName}]]\n` : ''}`;
}

// Invia tutto ciò che è in coda. Gira all'apertura, a ogni cattura e quando torna la rete.
async function brainFlush(interactive = false) {
  if (brainBusy) return;
  const todo = brainItems.filter(x => x.status !== 'ok');
  if (!todo.length) { brainErr = ''; return brainDraw(); }
  if (DEMO) { todo.forEach(x => { x.status = 'ok'; if (x.kind === 'voice' && !x.text) x.text = 'Vocale di prova.'; }); brainSave(); return brainDraw(); }
  if (!navigator.onLine) { brainErr = 'offline'; return brainDraw(); }
  brainBusy = true; brainErr = '';
  try {
    const tok = await brainToken(interactive), dirs = await brainDirs(tok);
    for (const it of todo) {
      const base = `${brainStamp(it.at).day}-${brainStamp(it.at).hm}`;
      let audioName = '';
      if (it.kind === 'voice') {
        const blob = await BDB.get(it.id);
        if (!it.text) {
          if (!blob) { it.text = '(audio non più disponibile)'; }
          else { it.status = 'tr'; brainDraw(); it.text = await brainTranscribe(blob, brainExt(it.mime)) || '(vocale senza parole)'; brainSave(); }
        }
        audioName = `${base}-${brainSlug(it.text)}.${brainExt(it.mime)}`;
        if (blob && !it.audioDone) { await brainUpload(tok, dirs.audio, audioName, it.mime || 'audio/webm', blob); it.audioDone = true; brainSave(); }
        if (!blob) audioName = '';
      }
      await brainUpload(tok, dirs.inbox, `${base}-${brainSlug(it.text)}.md`, 'text/markdown', brainMd(it, audioName));
      it.status = 'ok'; brainSave();
      if (it.kind === 'voice') await BDB.del(it.id).catch(() => {});
      brainDraw();
    }
  } catch (e) {
    brainErr = e.login ? 'login' : e.message;
    brainItems.forEach(x => { if (x.status === 'tr') x.status = 'queue'; }); brainSave();
    if (interactive) toast(e.message, 4000);
  } finally { brainBusy = false; brainDraw(); }
}
async function brainSetup() {
  if (DEMO) return toast('In modalità demo Drive è spento');
  try { await brainDirs(await brainToken(true)); brainErr = ''; toast('Cartelle pronte su Drive'); } catch (e) { brainErr = e.login ? 'login' : e.message; return toast(e.message, 4000); }
  route(); brainFlush();
}

// ---------- Cattura ----------
function brainSendText() {
  const el = $('#brain-txt'), t = el && el.value.trim(); if (!t) return;
  brainItems.unshift({ id: uid(), at: Date.now(), kind: 'text', text: t, status: 'queue' }); brainSave();
  el.value = ''; $('#brain-send').disabled = true;
  brainDraw(); brainFlush();
}
async function brainRecStart(btn) {
  if (brainRec) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast('Registrazione non disponibile su questo dispositivo');
  const rec = brainRec = { t0: Date.now(), chunks: [], held: true };
  btn.classList.add('rec');
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!rec.held) { rec.stream.getTracks().forEach(t => t.stop()); brainRec = null; btn.classList.remove('rec'); return; } // rilasciato mentre chiedeva il permesso
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    rec.mr = new MediaRecorder(rec.stream, type ? { mimeType: type } : undefined);
    rec.mr.ondataavailable = e => e.data.size && rec.chunks.push(e.data);
    rec.mr.start(); rec.t0 = Date.now();
    const tick = () => { const s = Math.floor((Date.now() - rec.t0) / 1000), el = $('#brain-timer'); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    tick(); rec.iv = setInterval(tick, 250);
    if (navigator.vibrate) navigator.vibrate(15);
  } catch (e) { brainRec = null; btn.classList.remove('rec'); toast('Microfono non disponibile: serve il permesso'); }
}
function brainRecStop(btn) {
  const rec = brainRec; if (!rec) return;
  rec.held = false; btn.classList.remove('rec');
  if (!rec.mr) return; // ancora in attesa del permesso
  brainRec = null; clearInterval(rec.iv);
  const el = $('#brain-timer'); if (el) el.innerHTML = brainIdle;
  const secs = (Date.now() - rec.t0) / 1000;
  rec.mr.onstop = async () => {
    rec.stream.getTracks().forEach(t => t.stop());
    if (secs < 1) return toast('Tieni premuto per parlare');
    const mime = (rec.mr.mimeType || 'audio/webm').split(';')[0], blob = new Blob(rec.chunks, { type: mime }), id = uid();
    await BDB.put(id, blob);
    brainItems.unshift({ id, at: Date.now(), kind: 'voice', text: '', dur: Math.round(secs), mime, status: 'queue' }); brainSave();
    brainDraw(); brainFlush();
  };
  rec.mr.stop();
}

// ---------- Vista ----------
const brainIdle = '<span class="small muted">Tieni premuto per parlare</span>';
const brainDur = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const brainWhen = at => { const s = brainStamp(at); return s.day === todayISO() ? s.hhmm : s.day === addDays(todayISO(), -1) ? 'ieri ' + s.hhmm : fmtDate(s.day); };
function brainList() {
  if (!brainItems.length) return '';
  const st = { ok: ['inviata', 'var(--accent)'], tr: ['trascrivo', 'var(--warn)'], queue: ['in coda', 'var(--warn)'] };
  const err = brainErr === 'login' ? `<div class="row between small" style="padding-top:10px"><span style="color:var(--warn);font-weight:600">Serve l'accesso a Google Drive</span><button class="chip" onclick="brainSetup()">Consenti</button></div>`
    : brainErr && brainErr !== 'offline' ? `<div class="row between small" style="padding-top:10px;gap:10px"><span style="color:var(--warn);font-weight:600">${esc(brainErr)}</span><button class="chip" onclick="brainFlush(true)">Riprova</button></div>` : '';
  return `<div class="col" style="gap:0"><span class="section-title">Ultime</span>
    ${brainItems.slice(0, 12).map(x => { const [l, c] = st[x.status] || st.queue; return `<div class="row" style="gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line)">
      <span class="muted" style="margin-top:2px">${svg(x.kind === 'voice' ? 'mic' : 'pen', 16)}</span>
      <div class="col grow" style="gap:2px;min-width:0"><span class="brain-t">${esc(x.text || '…')}</span><span class="small muted">${brainWhen(x.at)}${x.dur ? ' · ' + brainDur(x.dur) : ''}</span></div>
      <span class="small" style="font-weight:600;white-space:nowrap;color:${c}">${l}</span></div>`; }).join('')}${err}</div>`;
}
function brainDraw() { const el = $('#brain-list'); if (el) el.innerHTML = brainList(); }
function brainSetupCard() {
  const row = (l, v, r = '') => `<div class="row between" style="padding:10px 0;border-bottom:1px solid var(--line);gap:10px"><div class="col" style="gap:2px;min-width:0"><span class="small muted">${l}</span><b class="truncate">${v}</b></div>${r}</div>`;
  return `<div class="card col" style="gap:0">
    ${row('Account', 'Google Drive · lo stesso di Slow')}
    ${row('Testi e trascrizioni', 'Il mio Drive/Obsidian/Brain/inbox')}
    ${row('Audio', '…/Brain/raw/trascrizioni')}
    ${row('Trascrizione', 'Groq Whisper', brainCanTranscribe() ? '<span class="small" style="color:var(--accent);font-weight:600">chiave già impostata</span>' : `<button class="chip" onclick="openSecs.ai=true;go('#impostazioni')">manca la chiave</button>`)}
    <button class="btn primary" style="margin-top:14px" onclick="brainSetup()">Consenti l'accesso alle cartelle</button>
  </div>`;
}
function viewBrain() {
  const ready = DEMO || !!lsGet(BRAIN_DIRS, null);
  return `
    <div class="row between"><span class="title">Brain</span>${gearBtn()}</div>
    ${ready ? '' : brainSetupCard()}
    <div class="col" style="gap:8px">
      <textarea id="brain-txt" class="brain-txt" placeholder="Scrivi un pensiero" oninput="$('#brain-send').disabled=!this.value.trim()"></textarea>
      <div class="row between"><span class="small muted">→ inbox</span><button id="brain-send" class="chip on" style="padding:8px 18px" disabled onclick="brainSendText()">Invia</button></div>
    </div>
    <div class="col" style="gap:10px;align-items:center;padding:4px 0">
      <button id="brain-mic" class="brain-mic" aria-label="Tieni premuto per parlare">${svg('mic', 40, 2)}</button>
      <div id="brain-timer" class="brain-timer num">${brainIdle}</div>
    </div>
    <div id="brain-list">${brainList()}</div>`;
}
viewBrain.after = () => {
  const b = $('#brain-mic'); if (!b) return;
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* niente */ } brainRecStart(b); });
  ['pointerup', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => brainRecStop(b)));
  b.addEventListener('contextmenu', e => e.preventDefault());
  brainFlush();
};
VIEWS.brain = viewBrain;
window.addEventListener('online', () => brainFlush());
setTimeout(() => { if (brainItems.some(x => x.status !== 'ok')) brainFlush(); }, 4000);
