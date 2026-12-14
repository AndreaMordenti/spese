/* Brain: pensieri scritti, vocali brevi e registrazioni lunghe che finiscono nell'inbox del vault Obsidian su Google Drive. */
'use strict';

// Cartelle nel Drive (create da Slow, così con il permesso drive.file le vede solo lui).
const BRAIN_PATH = { inbox: ['Obsidian', 'Brain', 'inbox'], audio: ['Obsidian', 'Brain', 'raw', 'trascrizioni'] };
const BRAIN_SCOPES = ['https://www.googleapis.com/auth/drive.appdata', 'https://www.googleapis.com/auth/drive.file'];
const BRAIN_KEY = 'slow.brain', BRAIN_DIRS = 'slow.brain.dirs', BRAIN_TOK = 'slow.brain.tok';
const BRAIN_AI_MODEL = 'openai/gpt-oss-120b'; // Groq gratuito: 8000 token al minuto
const BRAIN_AI_MIN = 60;        // secondi: sopra questa durata il vocale riceve titolo, riassunto e punti
const BRAIN_KEEP_AUDIO = 15;    // registrazioni con l'audio tenuto anche sul telefono
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* spazio pieno o storage bloccato */ } };

// Archivio delle catture su questo dispositivo (non entra nei dati sincronizzati di Slow).
// In localStorage solo i dati leggeri; trascrizioni, punti e audio in IndexedDB.
let brainItems = lsGet(BRAIN_KEY, []), brainErr = '', brainBusy = false, brainRec = null, brainLive = null, brainQ = '', brainMore = false, brainWrite = false;
const brainSave = () => { const keep = brainItems.filter(x => x.status !== 'ok'), done = brainItems.filter(x => x.status === 'ok').slice(0, 500); brainItems = [...keep, ...done].sort((a, b) => b.at - a.at); lsSet(BRAIN_KEY, brainItems); };
const brainById = id => brainItems.find(x => x.id === id);

// ---------- IndexedDB: audio (id o id#n) e note (trascrizione, punti, cose da fare, persone) ----------
const BDB = {
  db: null,
  open() {
    return this.db ? Promise.resolve(this.db) : new Promise((res, rej) => {
      const r = indexedDB.open('slow-brain', 2);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio'); if (!d.objectStoreNames.contains('notes')) d.createObjectStore('notes'); };
      r.onsuccess = () => res(this.db = r.result); r.onerror = () => rej(r.error);
    });
  },
  async run(store, mode, fn) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction(store, mode), q = fn(tx.objectStore(store)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); },
  put(id, blob) { return this.run('audio', 'readwrite', s => s.put(blob, id)); },
  get(id) { return this.run('audio', 'readonly', s => s.get(id)); },
  del(id) { return this.run('audio', 'readwrite', s => s.delete(id)); },
  note(id) { return this.run('notes', 'readonly', s => s.get(id)).then(x => x || {}); },
  delNote(id) { brainNotes.delete(id); return this.run('notes', 'readwrite', s => s.delete(id)); },
  setNote(id, n) { brainNotes.set(id, n); return this.run('notes', 'readwrite', s => s.put(n, id)); },
  async allNotes() { const db = await this.open(); return new Promise((res, rej) => { const out = new Map(), tx = db.transaction('notes', 'readonly'), c = tx.objectStore('notes').openCursor(); c.onsuccess = () => { const k = c.result; if (k) { out.set(k.key, k.value); k.continue(); } }; tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); }); },
};
let brainNotes = new Map(), brainNotesLoaded = false;
const brainLoadNotes = () => (brainNotesLoaded ? Promise.resolve() : BDB.allNotes().then(m => { brainNotes = m; brainNotesLoaded = true; }).catch(() => {}));
// Parti audio di una cattura: i vocali brevi stanno sotto il loro id, le registrazioni lunghe sotto id#0, id#1…
const brainAudioKeys = it => (it.kind === 'voice' ? [it.id] : Array.from({ length: it.parts || 0 }, (_, i) => `${it.id}#${i}`));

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
async function brainApi(tok, url, opt = {}, raw = false) {
  const res = await brainFetch(url, { ...opt, headers: { ...(opt.headers || {}), authorization: 'Bearer ' + tok } });
  if (res.status === 401 || res.status === 403) { localStorage.removeItem(BRAIN_TOK); const e = new Error('serve di nuovo l\'accesso a Google Drive'); e.login = true; throw e; }
  if (!res.ok) { const t = await res.text().catch(() => ''); console.warn('Brain Drive', res.status, t); throw new Error('Drive HTTP ' + res.status); }
  return raw ? res.blob() : res.json();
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

// ---------- Trascrizione e riassunto: Groq con la chiave già in Impostazioni ----------
const brainCanTranscribe = () => S.settings.aiProvider === 'groq' && !!S.settings.aiKey;
const brainWait = ms => new Promise(r => setTimeout(r, ms));
// Groq gratuito ha limiti al minuto: su 429 aspetta quanto chiede e riprova.
async function brainGroq(url, init, tries = 4) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + S.settings.aiKey } });
    if (res.status === 429 && i < tries) { await brainWait(Math.min(60, Number(res.headers.get('retry-after')) || 20) * 1000); continue; }
    if (!res.ok) { const t = await res.text().catch(() => ''); console.warn('Brain Groq', res.status, t); const e = new Error('Groq ' + res.status); e.status = res.status; throw e; }
    return res.json();
  }
}
const brainFix = t => String(t || '').replace(/\bElia\b/g, 'Helia').replace(/\s*—\s*/g, ', '); // "Elia" riferito all'azienda è Helia; niente trattino lungo
async function brainTranscribe(blob, ext) {
  if (!brainCanTranscribe()) throw new Error('manca la chiave Groq in Impostazioni → AI');
  const fd = new FormData();
  fd.append('file', blob, 'vocale.' + ext); fd.append('model', 'whisper-large-v3-turbo'); fd.append('language', 'it'); fd.append('response_format', 'json');
  try { return brainFix((await brainGroq('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', body: fd })).text).trim(); }
  catch (e) { throw new Error('trascrizione non riuscita (' + e.message + ')'); }
}
const BRAIN_AI_PROMPT = `Sei l'assistente di Andrea. Ricevi la trascrizione (italiana, automatica, con possibili errori) di una sua nota vocale o di una riunione. Helia e Laif sono le sue aziende ("Elia" è Helia).
Rispondi SOLO con un oggetto JSON con queste chiavi:
{"titolo": titolo breve e concreto (massimo 7 parole), "riassunto": 2-4 frasi su cosa è emerso, "punti": array di massimo 7 punti chiave brevi, "cose_da_fare": array delle azioni esplicitamente dette (chi fa cosa, se detto), vuoto se nessuna, "persone": array dei nomi propri di persone citate, "tag": array di massimo 4 temi in minuscolo, una o due parole}
Scrivi in italiano. Non inventare nulla che non sia nella trascrizione. Non usare il trattino lungo.`;
async function brainAiCall(text, prompt = BRAIN_AI_PROMPT) {
  const r = await brainGroq('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: BRAIN_AI_MODEL, temperature: 0.2, max_tokens: 2500, reasoning_effort: 'low', response_format: { type: 'json_object' }, messages: [{ role: 'system', content: prompt }, { role: 'user', content: text }] }) });
  const m = String(r.choices?.[0]?.message?.content || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('risposta del modello non interpretabile');
  return JSON.parse(m[0]);
}
// Trascrizioni lunghe: riassume a pezzi e poi unisce (il modello gratuito ha un limite di token al minuto).
async function brainAnalyze(tr) {
  const CH = 12000, arr = v => (Array.isArray(v) ? v.map(x => brainFix(x).trim()).filter(Boolean) : []);
  let j;
  if (tr.length <= CH) j = await brainAiCall(tr);
  else {
    const parts = [];
    for (let i = 0; i < tr.length; i += CH) parts.push(await brainAiCall(`(Parte ${parts.length + 1} di ${Math.ceil(tr.length / CH)} di una registrazione lunga)\n\n` + tr.slice(i, i + CH)));
    j = await brainAiCall(JSON.stringify(parts), BRAIN_AI_PROMPT.replace('Ricevi la trascrizione (italiana, automatica, con possibili errori) di una sua nota vocale o di una riunione.', 'Ricevi in JSON le analisi delle parti successive di una lunga registrazione: uniscile in una sola, togliendo i doppioni.'));
  }
  return { title: brainFix(j.titolo).trim().slice(0, 80), sum: brainFix(j.riassunto).trim(), points: arr(j.punti).slice(0, 8), todos: arr(j.cose_da_fare), people: [...new Set(arr(j.persone))], tags: [...new Set(arr(j.tag).map(t => t.toLowerCase().replace(/^#/, '')))].slice(0, 4) };
}

// ---------- Note ----------
const brainStamp = at => { const d = new Date(at), p = n => String(n).padStart(2, '0'); return { day: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hm: `${p(d.getHours())}${p(d.getMinutes())}`, hhmm: `${p(d.getHours())}:${p(d.getMinutes())}` }; };
const brainSlug = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 5).join('-') || 'nota';
const brainExt = mime => (/mp4|m4a|aac/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm');
const brainDur = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const brainNeedsAi = it => it.kind === 'rec' || (it.kind === 'voice' && (it.dur || 0) >= BRAIN_AI_MIN);
const brainTitle = it => it.title || String(it.text || '').split(/\s+/).slice(0, 8).join(' ') || (it.kind === 'text' ? 'Nota' : 'Vocale');
const yq = s => JSON.stringify(String(s)); // stringa sicura nel frontmatter YAML
function brainMd(it, n, audioNames) {
  const s = brainStamp(it.at), tipo = { text: 'testo', voice: 'vocale', rec: 'registrazione' }[it.kind];
  const fm = [`creata: ${s.day} ${s.hhmm}`, 'fonte: slow', `tipo: ${tipo}`];
  if (it.dur) fm.push(`durata: ${brainDur(it.dur)}`);
  if (!it.ai) return `---\n${fm.join('\n')}\n---\n\n${brainFix(n.tr || it.text)}\n${audioNames.map(a => `\n![[${a}]]\n`).join('')}`;
  fm.push(`titolo: ${yq(it.title)}`);
  if (it.tags?.length) fm.push(`tag: [${it.tags.map(yq).join(', ')}]`);
  if (it.people?.length) fm.push(`persone: [${it.people.map(yq).join(', ')}]`);
  const list = (h, a, pre = '- ') => (a?.length ? `\n## ${h}\n\n${a.map(x => pre + x).join('\n')}\n` : '');
  return `---\n${fm.join('\n')}\n---\n\n# ${it.title}\n\n## Riassunto\n\n${it.sum}\n${list('Punti chiave', n.points)}${list('Cose da fare', n.todos, '- [ ] ')}\n## Trascrizione\n\n${n.tr}\n${audioNames.length ? '\n## Audio\n' + audioNames.map(a => `\n![[${a}]]\n`).join('') : ''}`;
}

// Lavora tutto ciò che è in coda: trascrive, riassume, carica. Gira all'apertura, a ogni cattura e quando torna la rete.
async function brainFlush(interactive = false) {
  if (brainBusy) return;
  const todo = brainItems.filter(x => x.status !== 'ok').reverse();
  if (!todo.length) { brainErr = ''; return brainDraw(); }
  if (DEMO) { for (const x of todo) { x.status = 'ok'; if (x.kind !== 'text') { x.text = x.text || 'Vocale di prova.'; await BDB.setNote(x.id, { tr: x.text }).catch(() => {}); } } brainSave(); return brainDraw(); }
  if (!navigator.onLine) { brainErr = 'offline'; return brainDraw(); }
  brainBusy = true; brainErr = '';
  const step = (it, st) => { it.status = st; brainSave(); brainDraw(); };
  try {
    for (const it of todo) {
      const n = await BDB.note(it.id), keys = it.kind === 'text' ? [] : brainAudioKeys(it), ext = brainExt(it.mime || '');
      // 1. Trascrizione, una parte alla volta (si riprende da dove si era fermata).
      if (it.kind !== 'text' && n.tr == null && it.text) { n.tr = it.text; await BDB.setNote(it.id, n); } // catture della versione precedente
      if (it.kind !== 'text' && n.tr == null) {
        step(it, 'tr'); n.trParts = n.trParts || [];
        for (let i = n.trParts.length; i < keys.length; i++) {
          const blob = await BDB.get(keys[i]);
          n.trParts.push(blob ? await brainTranscribe(blob, ext) : ''); await BDB.setNote(it.id, n);
        }
        n.tr = n.trParts.join('\n\n').trim() || '(registrazione senza parole)'; delete n.trParts;
        it.text = n.tr.slice(0, 280); await BDB.setNote(it.id, n); brainSave();
      }
      // 2. Titolo, riassunto, punti, cose da fare (se fallisce tre volte la nota parte con la sola trascrizione).
      if (brainNeedsAi(it) && !it.ai && (it.aiTries || 0) < 3 && n.tr && n.tr.length > 80) {
        step(it, 'ai');
        try { const a = await brainAnalyze(n.tr); Object.assign(it, { title: a.title || brainTitle(it), sum: a.sum, tags: a.tags, people: a.people, ai: true }); n.points = a.points; n.todos = a.todos; await BDB.setNote(it.id, n); }
        catch (e) { it.aiTries = (it.aiTries || 0) + 1; brainSave(); if (it.aiTries < 3) throw new Error('riassunto non riuscito (' + e.message + ')'); }
      }
      if (it.kind === 'text') { n.tr = it.text; await BDB.setNote(it.id, n); }
      // 3. Su Drive: prima gli audio, poi la nota che li collega.
      const tok = await brainToken(interactive), dirs = await brainDirs(tok);
      const s = brainStamp(it.at), base = `${s.day}-${s.hm}-${brainSlug(it.title || it.text)}`;
      it.files = it.files || {}; const audioNames = [];
      for (let i = 0; i < keys.length; i++) {
        const name = keys.length > 1 ? `${base}-${i + 1}.${ext}` : `${base}.${ext}`;
        if (!it.files[keys[i]]) { const blob = await BDB.get(keys[i]); if (!blob) continue; it.files[keys[i]] = (await brainUpload(tok, dirs.audio, name, it.mime || 'audio/webm', blob)).id; it.audioNames = [...(it.audioNames || []), name]; brainSave(); }
        audioNames.push((it.audioNames || [])[i] || name);
      }
      if (!it.mdId) { it.mdId = (await brainUpload(tok, dirs.inbox, base + '.md', 'text/markdown', brainMd(it, n, audioNames))).id; it.mdName = base + '.md'; }
      step(it, 'ok');
    }
    await brainPruneAudio();
  } catch (e) {
    brainErr = e.login ? 'login' : e.message;
    brainItems.forEach(x => { if (x.status === 'tr' || x.status === 'ai') x.status = 'queue'; }); brainSave();
    if (interactive) toast(e.message, 4000);
  } finally { brainBusy = false; brainDraw(); }
}
// Sul telefono resta l'audio delle ultime registrazioni; le altre si riascoltano da Drive.
async function brainPruneAudio() {
  const sent = brainItems.filter(x => x.kind !== 'text' && x.status === 'ok' && !x.audioGone);
  for (const it of sent.slice(BRAIN_KEEP_AUDIO)) { for (const k of brainAudioKeys(it)) await BDB.del(k).catch(() => {}); it.audioGone = true; }
  brainSave();
}
async function brainSetup() {
  if (DEMO) return toast('In modalità demo Drive è spento');
  try { await brainDirs(await brainToken(true)); brainErr = ''; toast('Cartelle pronte su Drive'); } catch (e) { brainErr = e.login ? 'login' : e.message; return toast(e.message, 4000); }
  route(); brainFlush();
}
function brainAdd(it) { brainItems.unshift({ status: 'queue', ...it }); brainSave(); brainDraw(); brainFlush(); }

// ---------- Cattura: testo e vocale breve (tieni premuto) ----------
function brainSendText() {
  const el = $('#brain-txt'), t = el && el.value.trim(); if (!t) return;
  brainAdd({ id: uid(), at: Date.now(), kind: 'text', text: t });
  el.value = ''; brainWrite = false; route();
}
const brainMime = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)) || '';
async function brainRecStart(btn) {
  if (brainRec || brainLive) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return toast('Registrazione non disponibile su questo dispositivo');
  const rec = brainRec = { t0: Date.now(), chunks: [], held: true };
  btn.classList.add('rec');
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!rec.held) { rec.stream.getTracks().forEach(t => t.stop()); brainRec = null; btn.classList.remove('rec'); return; } // rilasciato mentre chiedeva il permesso
    const type = brainMime();
    rec.mr = new MediaRecorder(rec.stream, type ? { mimeType: type } : undefined);
    rec.mr.ondataavailable = e => e.data.size && rec.chunks.push(e.data);
    rec.mr.start(); rec.t0 = Date.now();
    const tick = () => { const el = $('#brain-hold-l'); if (el) el.textContent = brainDur((Date.now() - rec.t0) / 1000); };
    tick(); rec.iv = setInterval(tick, 250);
    if (navigator.vibrate) navigator.vibrate(15);
  } catch (e) { brainRec = null; btn.classList.remove('rec'); toast('Microfono non disponibile: serve il permesso'); }
}
function brainRecStop(btn) {
  const rec = brainRec; if (!rec) return;
  rec.held = false; btn.classList.remove('rec');
  if (!rec.mr) return; // ancora in attesa del permesso
  brainRec = null; clearInterval(rec.iv);
  const el = $('#brain-hold-l'); if (el) el.textContent = 'Tieni premuto';
  const secs = (Date.now() - rec.t0) / 1000;
  rec.mr.onstop = async () => {
    rec.stream.getTracks().forEach(t => t.stop());
    if (secs < 1) return toast('Tieni premuto per parlare');
    const mime = (rec.mr.mimeType || 'audio/webm').split(';')[0], id = uid();
    await BDB.put(id, new Blob(rec.chunks, { type: mime }));
    brainAdd({ id, at: Date.now(), kind: 'voice', text: '', dur: Math.round(secs), mime });
  };
  rec.mr.stop();
}

// ---------- Registrazione lunga ----------
// Android: servizio in primo piano con notifica (continua a schermo spento, file .m4a a pezzi da 20 MB).
// Browser: MediaRecorder, con un file nuovo ogni ora per restare sotto il limite della trascrizione.
const brainNative = () => (typeof Native !== 'undefined' && Native.on && Native.plugin('SlowWidget')) || null;
async function brainLiveStart() {
  if (brainLive || brainRec) return;
  try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); } // chiede il permesso del microfono
  catch (e) { return toast('Microfono non disponibile: serve il permesso'); }
  const W = brainNative();
  if (W) {
    try { await W.recStart(); } catch (e) { return toast(e.message || 'Registrazione non avviata', 4000); }
    brainLive = { native: true, state: 'rec', ms: 0, at: Date.now() };
  } else {
    if (typeof MediaRecorder === 'undefined') return toast('Registrazione non disponibile su questo dispositivo');
    const L = brainLive = { native: false, state: 'rec', at: Date.now(), t0: Date.now(), paused: 0, pausedAt: 0, parts: [], chunks: [] };
    L.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    L.next = () => {
      const type = brainMime(); L.mr = new MediaRecorder(L.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
      const chunks = []; L.mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      L.mr.onstop = () => { L.parts.push(new Blob(chunks, { type: (L.mr.mimeType || 'audio/webm').split(';')[0] })); if (L.onpart) L.onpart(); };
      L.mr.start(); L.partAt = brainLiveMs();
    };
    L.next();
  }
  if (navigator.vibrate) navigator.vibrate(15);
  brainLiveTick(); go('#brain/rec');
}
function brainLiveMs() { const L = brainLive; if (!L) return 0; if (L.native) return L.ms; return (L.state === 'paused' ? L.pausedAt : Date.now()) - L.t0 - L.paused; }
async function brainLivePause() {
  const L = brainLive; if (!L) return;
  const pause = L.state === 'rec';
  if (L.native) { const W = brainNative(); await (pause ? W.recPause() : W.recResume()); }
  else if (pause) { L.mr.pause(); L.pausedAt = Date.now(); } else { L.mr.resume(); L.paused += Date.now() - L.pausedAt; }
  L.state = pause ? 'paused' : 'rec'; brainLiveDraw();
}
async function brainLiveStop() {
  const L = brainLive; if (!L || L.stopping) return;
  L.stopping = true; brainLiveDraw();
  if (L.native) { await brainNative().recStop(); for (let i = 0; i < 40 && (await brainNative().recStatus()).state !== 'stopped'; i++) await brainWait(150); return brainLiveCollect(); }
  if (L.state === 'paused') L.mr.resume();
  const ms = brainLiveMs();
  L.onpart = async () => {
    L.stream.getTracks().forEach(t => t.stop()); clearInterval(brainLiveTick.iv); brainLive = null;
    const id = uid(), mime = L.parts[0]?.type || 'audio/webm';
    for (let i = 0; i < L.parts.length; i++) await BDB.put(`${id}#${i}`, L.parts[i]);
    brainAdd({ id, at: L.at, kind: 'rec', text: '', dur: Math.round(ms / 1000), mime, parts: L.parts.length });
    go('#brain');
  };
  L.mr.stop();
}
// Copia i file del registratore nativo nell'archivio dell'app, poi li cancella.
let brainCollecting = false;
async function brainLiveCollect() {
  const W = brainNative(); if (!W || brainCollecting) return;
  brainCollecting = true;
  try { await brainLiveCollect1(W); } catch (e) { toast('Registrazione non salvata: ' + (e.message || e), 5000); } finally { brainCollecting = false; }
}
async function brainLiveCollect1(W) {
  const st = await W.recStatus(); if (st.state !== 'stopped' || !st.files?.length) return;
  const id = uid(), at = brainLive?.at || Date.now() - st.ms; let n = 0;
  for (const f of st.files) {
    const res = await brainFetch(Capacitor.convertFileSrc(f)); if (!res.ok) continue;
    const blob = await res.blob(); if (!blob.size) continue;
    await BDB.put(`${id}#${n++}`, new Blob([blob], { type: 'audio/mp4' }));
  }
  await W.recClear();
  clearInterval(brainLiveTick.iv); brainLive = null;
  if (n) brainAdd({ id, at, kind: 'rec', text: '', dur: Math.round(st.ms / 1000), mime: 'audio/mp4', parts: n });
  if (location.hash.startsWith('#brain')) go('#brain');
}
function brainLiveTick() {
  clearInterval(brainLiveTick.iv);
  brainLiveTick.iv = setInterval(async () => {
    const L = brainLive; if (!L) return clearInterval(brainLiveTick.iv);
    if (L.native) {
      const st = await brainNative().recStatus().catch(() => null); if (!st || !brainLive) return;
      L.ms = st.ms; if (!L.stopping) L.state = st.state;
      if (st.state === 'stopped' && !L.stopping) { L.stopping = true; return brainLiveCollect(); } // fermata dalla notifica
    } else if (L.state === 'rec' && brainLiveMs() - L.partAt > 60 * 60000) { L.mr.stop(); L.next(); } // un file per ora
    brainLiveDraw();
  }, 500);
}
function brainLiveDraw() {
  const L = brainLive, t = $('#brain-live-t'), s = $('#brain-live-s'), p = $('#brain-live-p');
  if (t) t.textContent = brainDur(brainLiveMs() / 1000);
  if (s) s.textContent = !L ? '' : L.stopping ? 'Salvo…' : L.state === 'paused' ? 'In pausa' : 'Registrazione in corso';
  if (p && L) { p.textContent = L.state === 'paused' ? 'Riprendi' : 'Pausa'; p.disabled = !!L.stopping; }
  const w = $('#brain-live-w'); if (w) w.classList.toggle('on', !!L && L.state === 'rec' && !L.stopping);
  const b = $('#brain-reg-l'); if (b) b.textContent = L ? brainDur(brainLiveMs() / 1000) : 'Registra';
}
// Al ritorno nell'app: registrazione ancora in corso o fermata dalla notifica.
async function brainLiveResume() {
  const W = brainNative(); if (!W || !W.recStatus) return;
  const st = await W.recStatus().catch(() => null); if (!st) return;
  if ((st.state === 'rec' || st.state === 'paused') && !brainLive) { brainLive = { native: true, state: st.state, ms: st.ms, at: Date.now() - st.ms }; brainLiveTick(); if (location.hash.startsWith('#brain')) route(); }
  else if (st.state === 'stopped' && !(brainLive && brainLive.stopping)) { brainLive = brainLive || { native: true, state: 'stopped', ms: st.ms }; brainLive.stopping = true; brainLiveCollect(); }
}

// ---------- Vista: archivio ----------
const brainWhen = at => brainStamp(at).hhmm;
const brainDay = at => { const d = brainStamp(at).day; return d === todayISO() ? 'Oggi' : d === addDays(todayISO(), -1) ? 'Ieri' : fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }); };
const brainIcon = it => svg(it.kind === 'text' ? 'pen' : it.kind === 'rec' ? 'rec' : 'mic', 16);
function brainMatch(it, q) {
  if (!q) return true;
  const n = brainNotes.get(it.id) || {};
  return [brainTitle(it), it.sum, it.text, n.tr, ...(it.tags || []), ...(it.people || [])].join(' ').toLowerCase().includes(q);
}
function brainList() {
  const st = { tr: 'trascrivo', ai: 'riassumo', queue: 'in coda' };
  const err = brainErr === 'login' ? `<div class="row between small" style="padding:10px 0"><span style="color:var(--warn);font-weight:600">Serve l'accesso a Google Drive</span><button class="chip" onclick="brainSetup()">Consenti</button></div>`
    : brainErr && brainErr !== 'offline' ? `<div class="row between small" style="padding:10px 0;gap:10px"><span style="color:var(--warn);font-weight:600">${esc(brainErr)}</span><button class="chip" onclick="brainFlush(true)">Riprova</button></div>` : '';
  const q = brainQ.trim().toLowerCase(), all = brainItems.filter(x => brainMatch(x, q)), list = brainMore || q ? all : all.slice(0, 40);
  if (!list.length) return err + (brainItems.length ? '<span class="small muted">Nessuna nota trovata</span>' : '');
  const days = []; list.forEach(x => { const d = brainDay(x.at); if (days[days.length - 1]?.d !== d) days.push({ d, items: [] }); days[days.length - 1].items.push(x); });
  return err + days.map(g => `<div class="col" style="gap:0"><span class="section-title">${g.d}</span>${g.items.map(x => `
    <a class="brain-item" href="#brain/${x.id}">
      <span class="muted" style="margin-top:2px">${brainIcon(x)}</span>
      <div class="col grow" style="gap:2px;min-width:0">
        <b class="brain-t1">${esc(brainTitle(x))}</b>
        ${x.sum || (x.title && x.text) ? `<span class="brain-t small muted">${esc(x.sum || x.text)}</span>` : ''}
        <span class="row small muted" style="flex-wrap:wrap;gap:6px">${brainWhen(x.at)}${x.dur ? ' · ' + brainDur(x.dur) : ''}${(x.tags || []).map(t => `<span class="brain-tag">#${esc(t)}</span>`).join('')}</span>
      </div>
      ${x.status !== 'ok' ? `<span class="small" style="font-weight:600;white-space:nowrap;color:var(--warn)">${st[x.status] || st.queue}</span>` : ''}
    </a>`).join('')}</div>`).join('')
    + (!q && !brainMore && all.length > list.length ? `<button class="chip" style="align-self:center" onclick="brainMore=true;brainDraw()">Mostra le altre ${all.length - list.length}</button>` : '');
}
function brainDraw() { const el = $('#brain-list'); if (el) el.innerHTML = brainList(); const c = $('#brain-count'); if (c) c.textContent = brainItems.length ? `${brainItems.length} note` : ''; }
function brainSetupCard() {
  const row = (l, v, r = '') => `<div class="row between" style="padding:10px 0;border-bottom:1px solid var(--line);gap:10px"><div class="col" style="gap:2px;min-width:0"><span class="small muted">${l}</span><b class="truncate">${v}</b></div>${r}</div>`;
  return `<div class="card col" style="gap:0">
    ${row('Account', 'Google Drive · lo stesso di Slow')}
    ${row('Testi e trascrizioni', 'Il mio Drive/Obsidian/Brain/inbox')}
    ${row('Audio', '…/Brain/raw/trascrizioni')}
    ${row('Trascrizione e riassunti', 'Groq', brainCanTranscribe() ? '<span class="small" style="color:var(--accent);font-weight:600">chiave già impostata</span>' : `<button class="chip" onclick="openSecs.ai=true;go('#impostazioni')">manca la chiave</button>`)}
    <button class="btn primary" style="margin-top:14px" onclick="brainSetup()">Consenti l'accesso alle cartelle</button>
  </div>`;
}
function viewBrainHome() {
  const ready = DEMO || !!lsGet(BRAIN_DIRS, null), L = brainLive;
  return `
    <div class="row between"><span class="title">Brain</span><div class="row" style="gap:10px"><span id="brain-count" class="small muted">${brainItems.length ? brainItems.length + ' note' : ''}</span>${gearBtn()}</div></div>
    ${typeof medSeg === 'function' ? medSeg(false) : ''}
    ${ready ? '' : brainSetupCard()}
    <div class="search-box">${svg('search', 18)}<input id="brain-q" type="search" placeholder="Cerca nelle note" value="${esc(brainQ)}" oninput="brainQ=this.value;brainLoadNotes().then(brainDraw)"></div>
    <div class="brain-mics">
      <button id="brain-mic" class="brain-btn" aria-label="Tieni premuto per una nota breve">${svg('mic', 26, 2)}<span id="brain-hold-l">Tieni premuto</span></button>
      <button class="brain-btn ${L ? 'rec' : 'alt'}" onclick="${L ? "go('#brain/rec')" : 'brainLiveStart()'}">${svg('rec', 26, 2)}<span id="brain-reg-l">${L ? brainDur(brainLiveMs() / 1000) : 'Registra'}</span></button>
    </div>
    ${brainWrite ? `<div class="col" style="gap:8px">
      <textarea id="brain-txt" class="brain-txt" placeholder="Scrivi un pensiero" oninput="$('#brain-send').disabled=!this.value.trim()"></textarea>
      <div class="row between"><button class="chip" onclick="brainWrite=false;route()">Annulla</button><button id="brain-send" class="chip on" style="padding:8px 18px" disabled onclick="brainSendText()">Invia</button></div>
    </div>` : `<button class="chip" style="align-self:flex-start" onclick="brainWrite=true;route();setTimeout(()=>$('#brain-txt')?.focus(),50)">${svg('pen', 16)}Scrivi un pensiero</button>`}
    <div id="brain-list" class="col" style="gap:14px">${brainList()}</div>`;
}
function viewBrainRec() {
  if (!brainLive) return `<a class="small muted" href="#brain" style="font-weight:600">${svg('back', 16)} Brain</a><span class="muted">Nessuna registrazione in corso</span>`;
  return `
    <a class="small muted" href="#brain" style="font-weight:600;display:inline-flex;gap:4px;align-items:center">${svg('back', 16)} Brain</a>
    <div class="col brain-live">
      <div class="col" style="align-items:center;gap:4px"><span id="brain-live-s" class="small muted"></span><div id="brain-live-t" class="brain-live-t num">0:00</div></div>
      <div id="brain-live-w" class="brain-wave">${'<i></i>'.repeat(24)}</div>
      <div class="brain-ctrl"><button id="brain-live-p" class="btn" onclick="brainLivePause()">Pausa</button><button class="btn primary" onclick="brainLiveStop()">Ferma e salva</button></div>
      ${brainLive.native ? '<span class="small muted" style="text-align:center">Continua a schermo spento</span>' : ''}
    </div>`;
}

// ---------- Vista: nota ----------
let brainUrls = [];
function viewBrainNote(id) {
  const it = brainById(id);
  if (!it) return `<a class="small muted" href="#brain">${svg('back', 16)} Brain</a><span class="muted">Nota non trovata</span>`;
  const s = brainStamp(it.at), tipo = { text: 'Testo', voice: 'Vocale', rec: 'Registrazione' }[it.kind];
  return `
    <a class="small muted" href="#brain" style="font-weight:600;display:inline-flex;gap:4px;align-items:center">${svg('back', 16)} Brain</a>
    <div class="col" style="gap:4px"><span class="title" style="font-size:28px;line-height:1.1">${esc(brainTitle(it))}</span>
      <span class="small muted">${brainDay(it.at)} · ${s.hhmm}${it.dur ? ' · ' + brainDur(it.dur) : ''} · ${tipo}${it.status !== 'ok' ? ' · in lavorazione' : it.mdName ? ' · in inbox' : ''}</span></div>
    ${it.kind !== 'text' ? '<div id="brain-audio" class="col brain-abox" style="gap:8px"></div>' : ''}
    <div id="brain-body" class="col" style="gap:18px"></div>
    <button class="btn danger" style="margin-top:8px" onclick="brainAskDelete('${it.id}')">Elimina nota</button>`;
}
viewBrainNote.after = async id => {
  const it = brainById(id); if (!it) return;
  brainUrls.forEach(u => URL.revokeObjectURL(u)); brainUrls = [];
  const n = await BDB.note(id).catch(() => ({}));
  const body = $('#brain-body'); if (!body) return;
  const sec = (h, inner) => `<div class="col" style="gap:6px"><span class="section-title">${h}</span>${inner}</div>`;
  const tr = n.tr || it.text || '';
  body.innerHTML = it.kind === 'text' ? `<p style="white-space:pre-wrap">${esc(tr)}</p>` : [
    it.sum ? sec('Riassunto', `<p>${esc(it.sum)}</p>`) : '',
    n.points?.length ? sec('Punti chiave', `<ul class="brain-ul">${n.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`) : '',
    n.todos?.length ? sec('Cose da fare', n.todos.map(x => `<div class="brain-todo"><span></span>${esc(x)}</div>`).join('')) : '',
    it.people?.length || it.tags?.length ? sec('Persone e temi', `<div class="row" style="flex-wrap:wrap;gap:6px">${(it.people || []).map(x => `<span class="brain-tag on">${esc(x)}</span>`).join('')}${(it.tags || []).map(x => `<span class="brain-tag">#${esc(x)}</span>`).join('')}</div>`) : '',
    tr ? (it.ai ? `<details class="brain-det"><summary>Trascrizione</summary><p>${esc(tr)}</p></details>` : `<p style="white-space:pre-wrap">${esc(tr)}</p>`) : '<span class="small muted">Trascrizione in arrivo</span>',
  ].join('');
  // Audio: dal telefono se c'è ancora, altrimenti da Drive al tocco.
  const box = $('#brain-audio'); if (!box) return;
  const keys = brainAudioKeys(it), blobs = await Promise.all(keys.map(k => BDB.get(k).catch(() => null)));
  const player = (blob, i) => { const u = URL.createObjectURL(blob); brainUrls.push(u); return `${keys.length > 1 ? `<span class="small muted">Parte ${i + 1}</span>` : ''}<audio controls preload="metadata" src="${u}" class="brain-audio"></audio>`; };
  if (blobs.some(Boolean)) box.innerHTML = blobs.map((b, i) => (b ? player(b, i) : '')).join('');
  else if (it.files && Object.keys(it.files).length) box.innerHTML = `<button class="btn sm" id="brain-dl">${svg('play', 18)}Ascolta da Drive</button>`;
  const dl = $('#brain-dl'); if (dl) dl.onclick = async () => {
    dl.disabled = true; dl.textContent = 'Scarico…';
    try { const tok = await brainToken(true); const out = []; for (const k of keys) { const fid = it.files[k]; if (fid) out.push(await brainApi(tok, `https://www.googleapis.com/drive/v3/files/${fid}?alt=media`, {}, true)); } box.innerHTML = out.map(player).join(''); box.querySelector('audio')?.play().catch(() => {}); }
    catch (e) { dl.disabled = false; dl.textContent = 'Ascolta da Drive'; toast(e.message, 4000); }
  };
};

// ---------- Eliminare una nota ----------
function brainAskDelete(id) {
  const it = brainById(id); if (!it) return;
  if (brainBusy && it.status !== 'ok') return toast('La nota è in lavorazione: riprova tra poco');
  const onDrive = !!(it.mdId || (it.files && Object.keys(it.files).length));
  sheet(`<span class="title" style="font-size:26px">Eliminare la nota?</span>
    <span class="small muted">${esc(brainTitle(it))}${it.dur ? ' · ' + brainDur(it.dur) : ''}</span>
    ${onDrive ? `<label class="brain-sw"><span class="col" style="gap:2px"><b>Anche dal vault</b><span class="small muted">Nota e audio nel cestino di Drive</span></span><input type="checkbox" id="brain-del-vault" checked><i></i></label>` : ''}
    <div class="row" style="gap:10px"><button class="btn" onclick="closeSheet()">Annulla</button><button class="btn brain-del" id="brain-del-go" onclick="brainDelete('${id}')">Elimina</button></div>`);
}
async function brainDelete(id) {
  const it = brainById(id); if (!it) return closeSheet();
  const vault = !!$('#brain-del-vault')?.checked, btn = $('#brain-del-go');
  if (vault && !DEMO) {
    if (btn) { btn.disabled = true; btn.textContent = 'Elimino…'; }
    try {
      const tok = await brainToken(true);
      for (const fid of [it.mdId, ...Object.values(it.files || {})].filter(Boolean)) {
        // Nel cestino, non cancellata: si recupera da Drive per 30 giorni. Se non c'è più, va bene così.
        await brainApi(tok, `https://www.googleapis.com/drive/v3/files/${fid}?fields=id`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(e => { if (e.login || !/HTTP 404/.test(e.message)) throw e; });
      }
    } catch (e) { if (btn) { btn.disabled = false; btn.textContent = 'Elimina'; } return toast(e.message, 4000); }
  }
  for (const k of brainAudioKeys(it)) await BDB.del(k).catch(() => {});
  await BDB.delNote(id).catch(() => {});
  brainItems = brainItems.filter(x => x.id !== id); brainSave();
  closeSheet(); toast('Nota eliminata');
  if (location.hash === '#brain/' + id) go('#brain'); else brainDraw();
}

// ---------- Router della scheda ----------
function viewBrain(args = []) { return args[0] === 'med' ? viewMed(args.slice(1)) : args[0] === 'rec' ? viewBrainRec() : args[0] ? viewBrainNote(args[0]) : viewBrainHome(); }
viewBrain.after = (args = []) => {
  if (args[0] === 'med') return viewMed.after(args.slice(1));
  if (args[0] === 'rec') return brainLiveDraw();
  if (args[0]) return viewBrainNote.after(args[0]);
  const b = $('#brain-mic');
  if (b) {
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* niente */ } brainRecStart(b); });
    ['pointerup', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => brainRecStop(b)));
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  if (brainQ) brainLoadNotes().then(brainDraw);
  brainFlush();
};
VIEWS.brain = viewBrain;
window.addEventListener('online', () => brainFlush());
document.addEventListener('visibilitychange', () => { if (!document.hidden) { brainLiveResume(); if (brainItems.some(x => x.status !== 'ok')) brainFlush(); } });
setTimeout(() => { brainLiveResume(); if (brainItems.some(x => x.status !== 'ok')) brainFlush(); }, 4000);
