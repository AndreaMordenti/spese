// Meditazione dentro Brain: questionario, piano da 10 sessioni, voce guida a blocchi, sottofondo, check-in.
// I testi e le durate delle frasi stanno in meditazione-dati.js (generato da scripts/genera-voce.py), l'audio in med/.
const MED_KEY = 'slow.med';
const MED_STEPS = [3, 5, 10, 15];
const MED_GOALS = { stress: 'Meno stress', focus: 'Più concentrazione', sonno: 'Dormire meglio', umore: 'Umore migliore' };
// Per ogni obiettivo: le 4 sessioni, la domanda di approfondimento e quale sessione mettere per prima.
const MED_TRACK = {
  stress: { s: ['lento', 'rilascio', 'nome', 'pensieri'], q: 'Dove lo senti di più?', d: [['pensieri', 'Pensieri che girano', 'nome'], ['corpo', 'Tensione nel corpo', 'rilascio'], ['lavoro', 'Troppe cose da fare', 'lento']] },
  focus: { s: ['contare', 'oggetto', 'nome', 'suoni'], q: 'Cosa succede più spesso?', d: [['distraggo', 'Mi distraggo', 'contare'], ['iniziare', 'Fatico a iniziare', 'oggetto'], ['troppe', 'Troppe cose insieme', 'nome']] },
  sonno: { s: ['scansione_sera', 'espiro', 'giornata', 'luogo'], q: 'Cosa succede di notte?', d: [['addormento', 'Fatico ad addormentarmi', 'espiro'], ['sveglio', 'Mi sveglio di notte', 'scansione_sera'], ['testa', 'Pensieri a letto', 'giornata']] },
  umore: { s: ['gentilezza', 'assaporare', 'altri', 'emozioni'], q: 'Cosa pesa di più?', d: [['duro', 'Sono duro con me stesso', 'gentilezza'], ['giu', 'Mi sento giù', 'assaporare'], ['irritabile', 'Mi irrito facilmente', 'emozioni']] },
};
const MED_PROGS = [
  { id: 'piano', t: 'Il tuo piano' },
  { id: 'basi', t: 'Basi', sub: 'Respiro, corpo, tornare, accettare', s: ['respiro', 'corpo', 'tornare', 'nome', 'lasciare', 'suoni', 'pensieri', 'aperta', 'gentilezza', 'solo'] },
  { id: 'avanzate', t: 'Basi avanzate', sub: 'Più silenzio, consapevolezza aperta', soon: 1 },
  { id: 'stress', t: 'Meno stress', sub: 'Respiro lento, rilascio, pensieri', soon: 1 },
  { id: 'sonno', t: 'Dormire meglio', sub: 'La sera, da sdraiato', soon: 1 },
  { id: 'focus', t: 'Concentrazione', sub: 'Un solo oggetto, contare i respiri', soon: 1 },
  { id: 'umore', t: 'Umore', sub: 'Gentilezza, assaporare', soon: 1 },
  { id: 'ansia', t: 'Ansia', sub: 'Corpo, respiro lungo, dare un nome', soon: 1 },
];
const MED_SINGOLE = ['pausa3', 'riunione', 'dormire', 'difficile'];
const MED_BG = [['', 'Nessuno'], ['onde', 'Onde'], ['pioggia', 'Pioggia'], ['bianco', 'Bianco'], ['rosa', 'Rosa'], ['marrone', 'Marrone'], ['nota', 'Nota lunga']];
const MED_OUT = [['facile', 'Facile'], ['assonnato', 'Assonnato'], ['irrequieto', 'Irrequieto'], ['difficile', 'Difficile']];
const MED_LEN = [['corta', 'Troppo corta'], ['giusta', 'Giusta'], ['lunga', 'Troppo lunga']];

let M = Object.assign({ profile: null, plan: [], prog: {}, active: 'piano', log: [], mins: 5, bg: 'rosa', vVol: 0.9, bVol: 0.3 }, lsGet(MED_KEY, {}));
let medQ = null, medPre = null, medP = null, medFine = null;
const medSave = () => { if (!DEMO) localStorage.setItem(MED_KEY, JSON.stringify(M)); };
const medHas = () => typeof MED !== 'undefined';
const medSes = id => (medHas() && MED.sessioni[id]) || { titolo: id, sub: '', guida: [], breve: [], richiami: [] };
const medProg = id => MED_PROGS.find(p => p.id === id) || MED_PROGS[0];
const medList = id => (id === 'piano' ? M.plan : medProg(id).s || []);
const medIdx = id => Math.min(M.prog[id] || 0, Math.max(0, medList(id).length - 1));
const medDone = id => (M.prog[id] || 0) >= medList(id).length && medList(id).length > 0;
const medClock = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const medChips = (items, cur, fn) => `<div class="row" style="flex-wrap:wrap;gap:8px">${items.map(([v, l]) => `<button class="chip ${v === cur ? 'on' : ''}" onclick="${fn}(${typeof v === 'number' ? v : `'${v}'`})">${l}</button>`).join('')}</div>`;
const medBack = (h = '#brain/med', l = 'Meditazione') => `<a class="small muted" href="${h}" style="font-weight:600;display:inline-flex;gap:4px;align-items:center">${svg('back', 16)} ${l}</a>`;

// ---------- Piano dal questionario ----------
function medBuildPlan(p) {
  const [g1, g2] = p.goals, tr = MED_TRACK[g1], first = (tr.d.find(x => x[0] === p.detail) || [])[2];
  const main = first ? [first, ...tr.s.filter(x => x !== first)] : tr.s.slice();
  const base = p.exp === 'alta' ? ['respiro', 'lasciare'] : ['respiro', 'corpo', 'tornare', 'lasciare'];
  let plan = p.block.includes('noia') ? base.flatMap((b, i) => [b, main[i]]).concat(main.slice(base.length)).filter(Boolean) : base.concat(main);
  const extra = (g2 ? MED_TRACK[g2].s : ['suoni', 'gentilezza', 'aperta']).concat(['aperta', 'suoni', 'gentilezza', 'pensieri']);
  for (const s of extra) { if (plan.length >= 9) break; if (!plan.includes(s)) plan.push(s); }
  return [...new Set(plan)].slice(0, 9).concat('solo');
}

// ---------- Adattamento: regole semplici sulle ultime sessioni ----------
function medAdapt() {
  const L = M.log.filter(x => x.kind === 'med' && x.out), a = L[L.length - 1], b = L[L.length - 2], c = L[L.length - 3], bl = M.profile?.block || [];
  let dense = bl.includes('irrequieto') ? 1 : 0, hint = '';
  if (a) {
    if (a.out === 'irrequieto') { dense = 1; hint = 'Più guida, meno silenzio'; }
    else if (a.out === 'difficile' && b?.out === 'difficile') { dense = 1; hint = 'Più guida'; }
    else if (a.out === 'facile' && b?.out === 'facile' && c?.out === 'facile') { dense = -1; hint = 'Più silenzio'; }
    if (a.out === 'assonnato') hint = 'Seduto, occhi aperti';
  }
  if (!hint && bl.includes('sonno')) hint = 'Seduto, occhi aperti';
  return { dense, hint };
}
// Durata della prossima sessione dopo il check-in.
function medNextMins(mins, out, len, prev) {
  let i = MED_STEPS.indexOf(mins); if (i < 0) i = 1;
  if (len === 'lunga' || out === 'assonnato' || (out === 'difficile' && prev === 'difficile')) i--;
  else if (len === 'corta') i++;
  return MED_STEPS[Math.max(0, Math.min(MED_STEPS.length - 1, i))];
}

// ---------- Scaletta di una sessione: quando parla ogni frase ----------
function medTimeline(sid, mins, o = {}) {
  const s = medSes(sid), C = MED.comuni, T = mins * 60, short = mins <= 3 || o.exp === 'alta';
  const arr = C[s.arrivo || (s.sera ? 'arrivo_sera' : mins <= 3 ? 'arrivo_breve' : 'arrivo')];
  const chi = C[s.chiusura || (s.sera ? 'chiusura_sera' : mins <= 3 ? 'chiusura_breve' : 'chiusura')];
  const gui = short ? s.breve.map(i => s.guida[i]) : s.guida;
  const ev = [], steps = []; let t = 2.5;
  const say = (list, gap) => list.forEach(c => { ev.push({ t, id: c[0] }); t += c[1] + gap; });
  steps.push(['Arrivo', 0]); say(arr, 2.6); t += 1.5;
  steps.push(['Guida', t]); say(gui, 3.6);
  const endLen = chi.reduce((a, c) => a + c[1] + 3, 0), P = T - t - endLen;
  const every = (s.rado ? 120 : 55) * (o.dense > 0 ? 0.65 : o.dense < 0 ? 1.6 : 1);
  const n = P < 25 ? 0 : Math.max(1, Math.min(14, Math.floor(P / every)));
  const pool = s.richiami.concat(s.rado ? [] : C.richiami), rem = Array.from({ length: n }, (_, i) => pool[i % pool.length]);
  const free = Math.max(4, P - rem.reduce((a, c) => a + c[1], 0)), w = rem.map(() => 1).concat(n ? 1.8 : 1), W = w.reduce((a, x) => a + x, 0);
  steps.push(['Pratica', t]);
  rem.forEach((c, i) => { t += free * w[i] / W; ev.push({ t, id: c[0] }); t += c[1]; });
  steps.push(['Silenzio', t]); t += free * w[n] / W;
  steps.push(['Chiusura', t]); say(chi, 3);
  return { ev, steps, total: t + 1 };
}

// ---------- Audio: sottofondo sintetizzato, campana, frasi ----------
function medNoise(ctx, kind) {
  const sr = ctx.sampleRate, L = sr * 8, buf = ctx.createBuffer(2, L, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < L; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') { // filtro di Paul Kellet
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    const ramp = d[L - 1] - d[0]; for (let i = 0; i < L; i++) d[i] -= ramp * i / L; // l'anello si chiude senza scatto
  }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; return src;
}
function medBgStart(ctx, kind, out) {
  if (!kind) return;
  const g = ctx.createGain(); g.connect(out);
  if (kind === 'nota') {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.connect(g); g.gain.value = 0.5;
    [[110, 0.5], [110.4, 0.5], [165, 0.25], [220.3, 0.18], [329.6, 0.06]].forEach(([f, v], i) => {
      const o = ctx.createOscillator(), og = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.frequency.value = f; og.gain.value = v; lfo.frequency.value = 1 / (11 + i * 3); lg.gain.value = v * 0.4;
      lfo.connect(lg); lg.connect(og.gain); o.connect(og); og.connect(lp); o.start(); lfo.start();
    });
    return;
  }
  const src = medNoise(ctx, kind === 'bianco' || kind === 'pioggia' ? 'white' : kind === 'marrone' ? 'brown' : 'pink');
  let node = src;
  const filt = (type, f) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; node.connect(b); node = b; };
  if (kind === 'pioggia') { filt('highpass', 1100); filt('lowpass', 7000); g.gain.value = 0.9; }
  else if (kind === 'onde') {
    filt('lowpass', 650); g.gain.value = 0.9;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.115; lg.gain.value = 0.7; lfo.connect(lg); lg.connect(g.gain); lfo.start();
  } else g.gain.value = kind === 'bianco' ? 0.35 : 1;
  node.connect(g); src.start();
}
function medBell(ctx, at, out) {
  [[528, 0.22], [1056, 0.06], [1584, 0.025]].forEach(([f, v]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 5);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + 5.2);
  });
}
async function medLoadClips(ctx, ids) {
  const f = window.CapacitorWebFetch || fetch, out = {};
  await Promise.all([...new Set(ids)].map(async id => {
    const r = await f(`med/${id}.m4a`); if (!r.ok) throw new Error('audio');
    const ab = await r.arrayBuffer(); out[id] = await new Promise((ok, no) => ctx.decodeAudioData(ab, ok, no));
  }));
  return out;
}

// ---------- Sessione in corso ----------
async function medStart(btn) {
  const p = medPre; if (!p || medP) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return toast('Audio non disponibile');
  if (btn) { btn.disabled = true; btn.textContent = 'Carico…'; }
  const ctx = new AC(); // creato dentro il tocco, altrimenti il browser non fa partire l'audio
  try {
    const ad = medAdapt(), dense = p.mood === 'male' ? 1 : ad.dense;
    const tl = p.kind === 'med' ? medTimeline(p.sid, p.mins, { dense, exp: M.profile?.exp }) : { ev: [], steps: [], total: p.mins * 60 };
    const clips = await medLoadClips(ctx, tl.ev.map(e => e.id));
    await ctx.resume();
    const voice = ctx.createGain(), bg = ctx.createGain(), t0 = ctx.currentTime + 0.4;
    voice.gain.value = M.vVol; bg.gain.value = 0; voice.connect(ctx.destination); bg.connect(ctx.destination);
    bg.gain.setValueAtTime(0, t0); bg.gain.linearRampToValueAtTime(M.bVol, t0 + 4);
    medBgStart(ctx, p.bg, bg);
    medBell(ctx, t0 + 0.2, voice);
    if (p.kind === 'timer' && p.mins >= 10) medBell(ctx, t0 + tl.total / 2, voice);
    medBell(ctx, t0 + tl.total, voice);
    tl.ev.forEach(e => { const s = ctx.createBufferSource(); s.buffer = clips[e.id]; s.connect(voice); s.start(t0 + e.t); });
    medP = { ...p, ctx, voice, bgG: bg, t0, tl, paused: false, tick: setInterval(medTick, 400) };
    try { medP.lock = await navigator.wakeLock?.request('screen'); } catch (e) { /* niente */ }
    M.bg = p.bg; if (p.kind === 'med') M.mins = p.mins; medSave();
    go('#brain/med/play');
  } catch (e) { ctx.close(); if (btn) { btn.disabled = false; btn.textContent = 'Inizia'; } toast(navigator.onLine ? 'Audio non trovato' : 'Serve la rete per il primo ascolto'); }
}
const medElapsed = () => (medP ? Math.max(0, medP.ctx.currentTime - medP.t0) : 0);
function medTick() {
  const p = medP; if (!p) return;
  const el = medElapsed(), tot = p.tl.total;
  if (el >= tot + 4.5) return medEnd(true);
  const t = $('#med-t'); if (!t) return;
  t.textContent = medClock(tot - el);
  if (p.kind === 'med') {
    let cur = 0; p.tl.steps.forEach((s, i) => { if (el >= s[1]) cur = i; });
    document.querySelectorAll('#med-dots i').forEach((d, i) => d.classList.toggle('on', i <= cur));
    document.querySelectorAll('#med-steps span').forEach((d, i) => d.classList.toggle('on', i === cur));
  }
  if (p.kind === 'breath') { const l = $('#med-br'); if (l) l.textContent = el % 10 < 4 ? 'Inspira' : 'Espira'; }
}
function medPause() {
  const p = medP; if (!p) return;
  p.paused = !p.paused; p.paused ? p.ctx.suspend() : p.ctx.resume();
  const b = $('#med-pause'); if (b) b.textContent = p.paused ? 'Riprendi' : 'Pausa';
  $('#med-circle')?.classList.toggle('paused', p.paused);
}
function medVol(which, v) { const p = medP; v = +v; if (which === 'v') { M.vVol = v; p?.voice.gain.setTargetAtTime(v, p.ctx.currentTime, 0.05); } else { M.bVol = v; p?.bgG.gain.cancelScheduledValues(0); p?.bgG.gain.setTargetAtTime(v, p.ctx.currentTime, 0.05); } medSave(); }
function medEnd(complete) {
  const p = medP; if (!p) return;
  const el = medElapsed(), ok = complete || el >= p.tl.total * 0.6;
  clearInterval(p.tick); try { p.lock?.release(); } catch (e) { /* niente */ }
  try { p.bgG.gain.cancelScheduledValues(0); p.bgG.gain.setTargetAtTime(0, p.ctx.currentTime, 0.3); p.voice.gain.setTargetAtTime(0, p.ctx.currentTime, 0.1); } catch (e) { /* niente */ }
  setTimeout(() => p.ctx.close().catch(() => {}), 900);
  medP = null;
  if (!ok) { if (location.hash.startsWith('#brain/med/play')) go('#brain/med'); return; }
  const entry = { at: Date.now(), day: todayISO(), kind: p.kind, sid: p.sid || '', prog: p.prog || '', mins: p.mins, mood: p.mood || '' };
  M.log.push(entry); if (M.log.length > 2000) M.log.shift();
  if (p.kind === 'med') { medFine = { entry, out: '', len: 'giusta', prev: M.mins }; medSave(); go('#brain/med/fine'); }
  else { medSave(); toast(p.kind === 'timer' ? 'Timer finito' : 'Respirazione finita'); go('#brain/med'); }
}
window.addEventListener('hashchange', () => { if (medP && !location.hash.startsWith('#brain/med/play')) medEnd(false); });

// ---------- Viste ----------
function medSeg(on) { return `<div class="segmented" style="align-self:flex-start"><button class="${on ? '' : 'on'}" onclick="go('#brain')">Note</button><button class="${on ? 'on' : ''}" onclick="go('#brain/med')">Meditazione</button></div>`; }
function medDays() {
  const days = new Set(M.log.map(x => x.day)), today = todayISO();
  return `<div class="col" style="gap:8px"><span class="section-title">Giorni di pratica · ${days.size} di 66</span>
    <div class="med-bars">${Array.from({ length: 14 }, (_, i) => `<i class="${days.has(addDays(today, i - 13)) ? 'on' : ''}"></i>`).join('')}</div></div>`;
}
function viewMedHome() {
  const head = `<div class="row between"><span class="title">Brain</span>${gearBtn()}</div>${medSeg(true)}`;
  const tools = `<div class="med-3"><button class="btn sm" onclick="go('#brain/med/prog')">Programmi</button><button class="btn sm" onclick="medOpenPre('breath')">Respirazione</button><button class="btn sm" onclick="medOpenPre('timer')">Timer</button></div>`;
  if (!medHas()) return head + '<span class="muted">Meditazione non disponibile</span>';
  const pid = M.active === 'piano' && !M.profile ? '' : M.active;
  if (!pid) return `${head}
    <div class="card col" style="gap:12px"><span class="small muted">6 domande</span><span class="title" style="font-size:28px">Il tuo piano</span><button class="btn primary" onclick="medQStart()">Inizia</button></div>${tools}`;
  const pr = medProg(pid), list = medList(pid), done = medDone(pid), i = medIdx(pid), sid = list[i], s = medSes(sid), ad = medAdapt();
  return `${head}
    <div class="card col" style="gap:12px">
      <span class="small muted">${done ? 'Programma completato' : `Sessione ${i + 1} di ${list.length}`} · ${esc(pid === 'piano' ? MED_GOALS[M.profile.goals[0]] : pr.t)}</span>
      ${done ? `<button class="btn" onclick="M.prog['${pid}']=0;medSave();route()">Ricomincia</button><button class="btn primary" onclick="go('#brain/med/prog')">Scegli un programma</button>`
    : `<div class="col" style="gap:2px"><span class="title" style="font-size:28px;line-height:1.1">${esc(s.titolo)}</span><span class="small muted">${esc(s.sub)} · ${M.mins} min${ad.hint ? ' · ' + ad.hint : ''}</span></div>
      <button class="btn primary" onclick="medOpenPre('med','${sid}','${pid}')">Inizia</button>`}
    </div>${tools}
    <div class="col" style="gap:2px"><span class="section-title" style="margin-bottom:6px">${esc(pr.t)}</span>
      ${list.map((x, k) => `<button class="med-day ${k < (M.prog[pid] || 0) ? 'done' : k === i && !done ? 'now' : ''}" onclick="medOpenPre('med','${x}','${pid}')"><b>${k < (M.prog[pid] || 0) ? '✓' : k + 1}</b><span>${esc(medSes(x).titolo)}</span></button>`).join('')}</div>
    ${medDays()}`;
}

// Questionario
function medQStart() { medQ = { step: 0, goals: [], detail: '', exp: '', mins: 5, when: '', block: [] }; go('#brain/med/q'); }
function medQSet(k, v) {
  const q = medQ; if (!q) return;
  if (k === 'goals') { q.goals = q.goals.includes(v) ? q.goals.filter(x => x !== v) : q.goals.concat(v); q.detail = ''; }
  else if (k === 'block') q.block = q.block.includes(v) ? q.block.filter(x => x !== v) : q.block.concat(v);
  else q[k] = v;
  route();
}
function medQNext(d) {
  const q = medQ; q.step += d;
  if (q.step < 0) { medQ = null; return go('#brain/med'); }
  if (q.step > 5) {
    M.profile = { goals: q.goals, detail: q.detail, exp: q.exp, mins: q.mins, when: q.when, block: q.block, at: Date.now() };
    M.plan = medBuildPlan(M.profile); M.prog.piano = 0; M.active = 'piano'; M.mins = q.block.includes('tempo') ? 3 : q.mins;
    medQ = null; medSave(); toast('Piano creato'); return go('#brain/med');
  }
  route();
}
function viewMedQ() {
  const q = medQ; if (!q) return medBack() + '<span class="muted">Questionario chiuso</span>';
  const opt = (k, v, l, on, n) => `<button class="med-opt ${on ? '' : 'off'}" onclick="medQSet('${k}',${typeof v === 'number' ? v : `'${v}'`})"><i>${n || (on ? '✓' : '')}</i>${l}</button>`;
  const tr = MED_TRACK[q.goals[0]] || MED_TRACK.stress;
  const pages = [
    ['Cosa cerchi?', 'In ordine di importanza', Object.entries(MED_GOALS).map(([v, l]) => opt('goals', v, l, q.goals.includes(v), q.goals.indexOf(v) + 1 || '')).join(''), q.goals.length > 0],
    [tr.q, '', tr.d.map(([v, l]) => opt('detail', v, l, q.detail === v)).join(''), !!q.detail],
    ['Hai già meditato?', '', [['mai', 'Mai'], ['poco', 'Ho provato'], ['alta', 'Praticavo con regolarità']].map(([v, l]) => opt('exp', v, l, q.exp === v)).join(''), !!q.exp],
    ['Quanto tempo hai?', 'Al giorno', [3, 5, 10].map(v => opt('mins', v, v + ' minuti', q.mins === v)).join(''), true],
    ['Quando?', '', [['mattina', 'La mattina'], ['pausa', 'In una pausa'], ['sera', 'La sera']].map(([v, l]) => opt('when', v, l, q.when === v)).join(''), !!q.when],
    ['Cosa ti ha fatto smettere?', 'Anche più di una', [['tempo', 'Poco tempo'], ['noia', 'Noia'], ['sonno', 'Sonnolenza'], ['irrequieto', 'Irrequietezza']].map(([v, l]) => opt('block', v, l, q.block.includes(v))).join(''), true],
  ], [t, sub, body, ok] = pages[q.step];
  return `<div class="row" style="gap:12px"><button class="small muted" style="font-weight:600" onclick="medQNext(-1)">${svg('back', 16)}</button><div class="med-dots" style="flex:1">${pages.map((_, i) => `<i class="${i <= q.step ? 'on' : ''}"></i>`).join('')}</div></div>
    <div class="col" style="gap:4px"><span class="title" style="font-size:28px;line-height:1.1">${t}</span>${sub ? `<span class="small muted">${sub}</span>` : ''}</div>
    <div class="col" style="gap:10px">${body}</div>
    <button class="btn primary" ${ok ? '' : 'disabled'} onclick="medQNext(1)">${q.step === 5 ? 'Crea il piano' : 'Avanti'}</button>`;
}

// Programmi
function medPick(id) { M.active = id; medSave(); go('#brain/med'); }
function viewMedProg() {
  return `${medBack()}
    <div class="row between"><span class="title" style="font-size:28px">Programmi</span><span class="small muted">10 sessioni l'uno</span></div>
    <div class="col" style="gap:0">${MED_PROGS.map(p => {
    const mine = p.id === 'piano', off = p.soon || (mine && !M.profile), n = Math.min(M.prog[p.id] || 0, 10);
    const sub = mine ? (M.profile ? 'Dal questionario · ' + MED_GOALS[M.profile.goals[0]] : 'Dal questionario') : p.sub;
    return `<button class="med-prog ${M.active === p.id && !off ? 'now' : ''}" ${p.soon ? 'disabled' : ''} onclick="${mine && !M.profile ? 'medQStart()' : `medPick('${p.id}')`}"><span class="col" style="gap:2px;text-align:left"><span>${p.t}</span><span class="small muted" style="font-weight:400">${sub}</span></span><span class="small muted">${p.soon ? 'In arrivo' : off ? '' : n + ' di 10'}</span></button>`;
  }).join('')}</div>
    <span class="section-title">Singole</span>
    <div class="row" style="flex-wrap:wrap;gap:8px">${MED_SINGOLE.map(s => `<button class="chip" onclick="medOpenPre('med','${s}','')">${esc(medSes(s).titolo)}</button>`).join('')}</div>
    <button class="btn" onclick="medQStart()">${M.profile ? 'Rifai il questionario' : 'Fai il questionario'}</button>`;
}

// Prima di iniziare
function medOpenPre(kind, sid = '', prog = '') {
  const s = sid ? medSes(sid) : {};
  medPre = { kind, sid, prog, mood: '', bg: M.bg, mins: kind === 'timer' ? 10 : kind === 'breath' ? 3 : s.minuti || M.mins };
  go('#brain/med/pre');
}
function medPreSet(k, v) { medPre[k] = v; route(); }
function viewMedPre() {
  const p = medPre; if (!p) return medBack() + '<span class="muted">Scegli una sessione</span>';
  const s = p.sid ? medSes(p.sid) : null, ad = medAdapt();
  const title = p.kind === 'timer' ? 'Timer' : p.kind === 'breath' ? 'Respirazione' : s.titolo;
  const sub = p.kind === 'timer' ? 'Campana all\'inizio e alla fine' : p.kind === 'breath' ? 'Inspira 4, espira 6' : s.sub + (ad.hint ? ' · ' + ad.hint : '');
  const durs = p.kind === 'timer' ? [5, 10, 15, 20, 30] : p.kind === 'breath' ? [2, 3, 5, 10] : MED_STEPS;
  return `${medBack()}
    <div class="col" style="gap:4px"><span class="title" style="font-size:28px;line-height:1.1">${esc(title)}</span><span class="small muted">${esc(sub)}</span></div>
    ${p.kind === 'med' ? `<div class="col" style="gap:8px"><span class="section-title">Come stai</span>${medChips([['bene', 'Bene'], ['cosi', 'Così così'], ['male', 'Non bene']], p.mood, "medPreSet.bind(null,'mood')")}</div>` : ''}
    <div class="col" style="gap:8px"><span class="section-title">Durata</span>${medChips(durs.map(d => [d, d + ' min']), p.mins, "medPreSet.bind(null,'mins')")}</div>
    <div class="col" style="gap:8px"><span class="section-title">Sottofondo</span>${medChips(MED_BG, p.bg, "medPreSet.bind(null,'bg')")}</div>
    <button class="btn primary" onclick="medStart(this)">Inizia</button>`;
}

// Durante
function viewMedPlay() {
  const p = medP; if (!p) return medBack() + '<span class="muted">Nessuna sessione in corso</span>';
  const title = p.kind === 'timer' ? 'Timer' : p.kind === 'breath' ? 'Respirazione' : medSes(p.sid).titolo;
  const bgName = (MED_BG.find(b => b[0] === p.bg) || [])[1];
  const range = (l, w, v) => `<label class="row" style="gap:12px"><span class="small muted" style="width:72px">${l}</span><input class="med-range" type="range" min="0" max="1" step="0.02" value="${v}" oninput="medVol('${w}',this.value)" aria-label="Volume ${l}"></label>`;
  return `<span class="small muted" style="font-weight:600">${esc(title)} · ${p.mins} min</span>
    <div class="col med-play">
      <div id="med-circle" class="med-circle ${p.kind === 'breath' ? 'breath' : ''} ${p.paused ? 'paused' : ''}" style="animation-delay:-${(medElapsed() % 10).toFixed(1)}s"></div>
      ${p.kind === 'breath' ? '<span id="med-br" class="section-title" style="text-align:center">Inspira</span>' : ''}
      <div id="med-t" class="brain-live-t num">${medClock(p.tl.total - medElapsed())}</div>
      ${p.kind === 'med' ? `<div class="col" style="gap:8px"><div id="med-dots" class="med-dots">${p.tl.steps.map(() => '<i></i>').join('')}</div><div id="med-steps" class="row between small muted med-steps">${p.tl.steps.map(s => `<span>${s[0]}</span>`).join('')}</div></div>` : ''}
    </div>
    ${p.kind === 'med' ? range('Voce', 'v', M.vVol) : ''}${p.bg ? range(bgName, 'b', M.bVol) : ''}
    <div class="brain-ctrl"><button id="med-pause" class="btn" onclick="medPause()">${p.paused ? 'Riprendi' : 'Pausa'}</button><button class="btn" onclick="medEnd(false)">Termina</button></div>`;
}

// Dopo
function medFineSet(k, v) { medFine[k] = v; route(); }
function medFineDone() {
  const f = medFine; if (!f) return go('#brain/med');
  const L = M.log.filter(x => x.kind === 'med' && x.out && x !== f.entry), prev = L[L.length - 1]?.out;
  f.entry.out = f.out; f.entry.len = f.len;
  M.mins = medNextMins(f.entry.mins, f.out, f.len, prev);
  const pid = f.entry.prog; if (pid && medList(pid)[M.prog[pid] || 0] === f.entry.sid) M.prog[pid] = (M.prog[pid] || 0) + 1;
  medFine = null; medSave(); go('#brain/med');
}
function viewMedFine() {
  const f = medFine; if (!f) return medBack() + '<span class="muted">Nessuna sessione da valutare</span>';
  const pid = f.entry.prog, list = pid ? medList(pid) : [], at = list.indexOf(f.entry.sid), next = at >= 0 ? list[at + 1] : '';
  const L = M.log.filter(x => x.kind === 'med' && x.out && x !== f.entry), mins = medNextMins(f.entry.mins, f.out, f.len, L[L.length - 1]?.out);
  const hint = f.out === 'irrequieto' ? 'Più guida, meno silenzio' : f.out === 'assonnato' ? 'Seduto, occhi aperti' : '';
  return `<span class="title" style="font-size:28px">Com'è andata?</span>
    ${medChips(MED_OUT, f.out, "medFineSet.bind(null,'out')")}
    <div class="col" style="gap:8px"><span class="section-title">Durata</span>${medChips(MED_LEN, f.len, "medFineSet.bind(null,'len')")}</div>
    ${next && f.out ? `<div class="card col" style="gap:4px"><span class="small muted">Prossima</span><b>${esc(medSes(next).titolo)} · ${mins} min</b>${hint ? `<span class="small muted">${hint}</span>` : ''}</div>` : ''}
    ${medDays()}
    <button class="btn primary" ${f.out ? '' : 'disabled'} onclick="medFineDone()">Fatto</button>`;
}

function viewMed(args = []) {
  const v = args[0];
  return v === 'q' ? viewMedQ() : v === 'prog' ? viewMedProg() : v === 'pre' ? viewMedPre() : v === 'play' ? viewMedPlay() : v === 'fine' ? viewMedFine() : viewMedHome();
}
viewMed.after = (args = []) => { if (args[0] === 'play') medTick(); };
