/* La tua settimana: spese, budget, palestra, telefono e diario della settimana, confrontati con le settimane tipiche. */
'use strict';

// Settimana di default: quella in corso la domenica, altrimenti l'ultima conclusa.
const weekDefault = () => { const t = todayISO(), ws = weekStart(t); return new Date(t + 'T12:00:00').getDay() === 0 ? ws : addDays(ws, -7); };
const weekDays = ws => Array.from({ length: 7 }, (_, i) => addDays(ws, i));
const inWeek = (ws, iso) => iso >= ws && iso <= addDays(ws, 6);
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const weekSpend = ws => live(S.expenses).filter(e => typeOf(e) === 'expense' && !catById(e.cat).excluded && inWeek(ws, e.date));
const weekRange = ws => { const a = new Date(ws + 'T12:00:00'), b = new Date(addDays(ws, 6) + 'T12:00:00'); return a.getMonth() === b.getMonth() ? `${a.getDate()}-${b.getDate()} ${b.toLocaleDateString('it-IT', { month: 'short' })}` : `${fmtDate(ws)} - ${fmtDate(addDays(ws, 6))}`; };

// "Il doppio del solito", "metà del solito", "+40% sul solito".
function vsUsual(v, usual) {
  if (!usual) return 'nessun confronto';
  const r = v / usual;
  if (r >= 2.5) return `${Math.round(r)} volte il solito`;
  if (r >= 1.8) return 'il doppio del solito';
  if (r <= 0.15) return `quasi niente, di solito ${fmtInt(usual)} €`;
  if (r <= 0.6) return r <= 0.4 ? 'un terzo del solito' : 'metà del solito';
  const p = Math.round((r - 1) * 100);
  return Math.abs(p) < 10 ? 'come al solito' : `${p > 0 ? '+' : ''}${p}% sul solito`;
}

// La categoria che si discosta di più dalla sua media delle 8 settimane prima.
function weekHeadline(ws) {
  const prev = Array.from({ length: 8 }, (_, i) => addDays(ws, -7 * (i + 1)));
  // Solo categorie di tutte le settimane (in almeno 5 delle 8 prima): affitto e bollette mensili non contano.
  const cur = byCategory(weekSpend(ws)), per = {}, base = {};
  prev.forEach((p, i) => byCategory(weekSpend(p)).forEach(x => { (per[x.cat.id] = per[x.cat.id] || Array(8).fill(0))[i] = x.total; }));
  Object.entries(per).forEach(([id, a]) => { if (a.filter(Boolean).length >= 5) base[id] = avg(a); });
  const ids = Object.keys(base);
  const best = [...ids].map(id => { const v = (cur.find(x => x.cat.id === id) || {}).total || 0, u = base[id] || 0; return { cat: catById(id), v, u, gap: Math.abs(v - u) }; })
    .filter(x => x.gap >= 20 && x.u && (x.v / x.u >= 1.5 || x.v / x.u <= 0.6)).sort((a, b) => b.gap - a.gap)[0];
  return best ? `${best.cat.name}: ${fmtInt(best.v)} €, ${vsUsual(best.v, best.u)}.` : 'Settimana in linea con il solito.';
}

function viewSettimana(args = []) {
  const ws = args[0] && /^\d{4}-\d{2}-\d{2}$/.test(args[0]) ? weekStart(args[0]) : weekDefault(), days = weekDays(ws), last = days[6];
  const prev = Array.from({ length: 8 }, (_, i) => addDays(ws, -7 * (i + 1)));
  const rows = [];

  // Spese della settimana rispetto alla mediana delle 8 precedenti (le settimane con l'affitto non falsano il confronto).
  const spent = sumBy(weekSpend(ws)), prevSpent = prev.map(p => sumBy(weekSpend(p))).sort((a, b) => a - b), usual = prevSpent.length ? (prevSpent[3] + prevSpent[4]) / 2 : 0;
  rows.push({ l: 'Speso', v: fmtMoney(spent), d: usual ? (spent <= usual ? `${fmtMoney(usual - spent)} meno del solito` : `${fmtMoney(spent - usual)} più del solito`) : '', good: spent <= usual });

  // Budget del mese a fine settimana: quanto è usato rispetto ai giorni passati.
  const mk = monthKey(last), budget = totalBudget();
  if (budget) {
    const [y, m] = mk.split('-').map(Number), dim = new Date(y, m, 0).getDate(), day = Number(last.slice(8));
    const used = sumBy(monthExpenses(mk).filter(e => e.date <= last)), pct = Math.round(used / budget * 100), pace = Math.round(day / dim * 100);
    rows.push({ l: `Budget di ${shortMonth(mk)}`, v: `${pct}% usato`, d: `al giorno ${day} di ${dim}${pct > pace + 5 ? ' · avanti sul ritmo' : pct < pace - 5 ? ' · sotto il ritmo' : ''}`, good: pct <= pace + 5 });
  }

  // Palestra: sedute concluse (o giorni segnati nel Diario) e carichi saliti.
  const plan = typeof wkPlan === 'function' ? wkPlan() : null, gym = typeof wkGymHabit === 'function' ? wkGymHabit() : null;
  const sessions = typeof wkLogs === 'function' ? wkLogs().filter(l => l.done && inWeek(ws, l.date)) : [];
  const gymDays = sessions.length || (gym ? new Set(logsOf(gym.id).filter(l => inWeek(ws, l.date)).map(l => l.date)).size : 0);
  if (plan || gym) {
    const target = plan ? plan.days.length : 0, ups = [];
    sessions.forEach(l => Object.values(l.ex || {}).forEach(r => { if (r.load == null) return; const before = wkLogs().find(x => x.date < l.date && Object.values(x.ex || {}).some(y => y.name === r.name && y.load != null)); const b = before && Object.values(before.ex).find(y => y.name === r.name); if (b && r.load > b.load) ups.push(`${r.name.toLowerCase()} +${kg(r.load - b.load)} kg`); }));
    rows.push({ l: 'Palestra', v: target ? `${gymDays} di ${target}` : `${gymDays} ${gymDays === 1 ? 'seduta' : 'sedute'}`, d: ups.length ? ups.slice(0, 2).join(' · ') : target && gymDays < target ? `${target - gymDays} ${target - gymDays === 1 ? 'saltata' : 'saltate'}` : '', good: !target || gymDays >= target });
  }

  // Telefono: media di schermo al giorno rispetto alle 4 settimane prima.
  const ph = live(S.phone || []), pw = ph.filter(p => inWeek(ws, p.date)), pp = ph.filter(p => p.date < ws && p.date >= addDays(ws, -28));
  if (pw.length >= 3) {
    const cur = Math.round(avg(pw.map(p => p.screenMin))), base = Math.round(avg(pp.map(p => p.screenMin))), diff = cur - base;
    rows.push({ l: 'Telefono', v: `${fmtMin(cur)} al giorno`, d: pp.length >= 7 && Math.abs(diff) >= 5 ? `${diff > 0 ? '+' : '−'}${fmtMin(Math.abs(diff))}` : '', good: diff <= 0 });
  }

  // Diario: attività segnate, le più fatte, rispetto alla media delle 8 settimane prima.
  const habits = activeHabits().filter(h => !gym || h.id !== gym.id), logs = live(S.habitLogs).filter(l => habits.some(h => h.id === l.habitId));
  if (habits.length) {
    const n = logs.filter(l => inWeek(ws, l.date)).length, base = avg(prev.map(p => logs.filter(l => inWeek(p, l.date)).length));
    const top = habits.map(h => ({ h, n: new Set(logs.filter(l => l.habitId === h.id && inWeek(ws, l.date)).map(l => l.date)).size })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 2);
    rows.push({ l: 'Diario', v: `${n} ${n === 1 ? 'attività' : 'attività'}`, d: top.map(x => `${x.h.name.toLowerCase()} ${x.n}`).join(' · ') || (base ? `di solito ${Math.round(base)}` : ''), good: n >= base });
  }

  const isLast = ws >= weekDefault();
  return `
    <div class="row between">
      <span class="title">La tua settimana</span>
      <button class="chip" onclick="history.length > 1 ? history.back() : go('#home')" aria-label="Chiudi">${svg('x', 16)}</button>
    </div>
    <div class="row between">
      <button class="chip" onclick="go('#settimana/${addDays(ws, -7)}')" aria-label="Settimana precedente">${svg('back', 14, 2.5)}</button>
      <span class="small muted">${weekRange(ws)}</span>
      <button class="chip" onclick="go('#settimana/${addDays(ws, 7)}')" aria-label="Settimana successiva" ${isLast ? 'disabled style="opacity:.4"' : ''}>${chevR}</button>
    </div>
    <div class="card col" style="gap:6px;background:var(--surface-2)">
      <span class="section-title">La cosa che è cambiata di più</span>
      <span class="title" style="font-size:24px;line-height:1.2">${esc(weekHeadline(ws))}</span>
    </div>
    <div class="list">${rows.map(r => `<div class="item" style="align-items:flex-end">
      <div class="col grow" style="gap:2px"><span class="small muted">${r.l}</span><span class="num" style="font:400 24px var(--serif, 'Instrument Serif', serif)">${r.v}</span></div>
      ${r.d ? `<span class="small" style="text-align:right;font-weight:600;color:${r.good ? 'var(--accent)' : 'var(--warn)'}">${esc(r.d)}</span>` : ''}
    </div>`).join('')}</div>`;
}
VIEWS.settimana = viewSettimana;

// Riga in Panoramica: da domenica sera a lunedì sera.
function weekHomeRow() {
  const now = new Date(), d = now.getDay(), show = (d === 0 && now.getHours() >= 18) || d === 1;
  if (!show) return '';
  return `<a href="#settimana" class="card row between" style="gap:12px;background:var(--surface-2)">
    <div class="col" style="gap:2px;min-width:0"><span class="small muted">La tua settimana · ${weekRange(weekDefault())}</span><span class="truncate" style="font-weight:700">${esc(weekHeadline(weekDefault()))}</span></div>${chevR}</a>`;
}
