// From a lot log (CSV, or rows pasted from a spreadsheet) to a plant. Same method as plantsim/lotlog.py, where it is explained; tests/engine.test.js compares both.
const LOTLOG = (() => {
  const COLUMNS = { lot: ["lot", "lote", "batch", "order", "orden"], stage: ["stage", "etapa", "paso", "operation", "operacion", "step", "fase"], start: ["start", "inicio", "comienzo"], end: ["end", "fin", "final"], product: ["product", "producto", "material", "sku"], resource: ["resource", "recurso", "maquina", "machine", "line", "linea", "equipo"] };
  const ASK = { lot: "lote", stage: "etapa", start: "inicio", end: "fin" }, fail = t => { throw new Error(t); }, h1 = x => x.toFixed(1).replace(".", ",");
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length, sorted = a => [...a].sort((x, y) => x - y), q = (a, p) => { const s = sorted(a); return s[Math.min(s.length - 1, Math.trunc(p * s.length))]; };
  const median = a => { const s = sorted(a), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }, pstdev = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const mod = (x, m) => ((x % m) + m) % m, div = (x, m) => Math.floor(x / m), round = (x, d) => +x.toFixed(d), group = (rows, f) => { const m = new Map(); for (const e of rows) { const k = f(e); if (!m.has(k)) m.set(k, []); m.get(k).push(e); } return m; };
  const common = list => { let best = null; group(list, x => x).forEach((v, k) => { if (!best || v.length > best[1]) best = [k, v.length]; }); return best[0]; };

  // ---- reading
  function cells(text, sep) {                                       // CSV with quotes
    const out = []; let row = [], c = "", quoted = false;
    for (let i = 0; i < text.length; i++) { const x = text[i]; if (quoted) { if (x !== '"') c += x; else if (text[i + 1] === '"') { c += x; i++; } else quoted = false; } else if (x === '"' && !c) quoted = true; else if (x === sep) { row.push(c); c = ""; } else if (x === "\n" || x === "\r") { if (x === "\r" && text[i + 1] === "\n") i++; row.push(c); out.push(row); row = []; c = ""; } else c += x; }
    if (c || row.length) { row.push(c); out.push(row); } return out;
  }
  const T0 = Date.UTC(2024, 0, 1), plain = t => t.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function time(t) {                                                // hours; dates count from Monday 1 January 2024 at 0:00
    t = t.trim(); if (/^[-+]?\d+([.,]\d+)?$/.test(t)) return +t.replace(",", "."); let m = t.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d(?:\.\d+)?))?)?(?:Z|[-+]\d\d:?\d\d)?$/), d;
    if (m) d = [+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)]; else { m = t.match(/^(\d\d?)[/-](\d\d?)[/-](\d{4}|\d\d) (\d\d?):(\d\d)(?::(\d\d))?$/); if (!m) return NaN; d = [m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1], +m[4], +m[5], +(m[6] || 0)]; }
    const day = new Date(Date.UTC(d[0], d[1] - 1, d[2])); if (day.getUTCMonth() !== d[1] - 1 || day.getUTCDate() !== d[2] || d[3] > 23 || d[4] > 59 || d[5] >= 60) return NaN; return (day - T0) / 3600000 + d[3] + d[4] / 60 + d[5] / 3600;
  }
  function read(text) {
    const head = text.replace(/^\ufeff/, "").split("\n", 1)[0], count = s => head.split(s).length, sep = [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a)), rows = cells(text.replace(/^\ufeff/, ""), sep), names = (rows.shift() || []).map(plain), at = {};
    for (const k in COLUMNS) { const one = COLUMNS[k].find(a => names.includes(a)); at[k] = one ? names.indexOf(one) : names.findIndex(h => h.split(/[^\p{L}\p{N}_]+/u).some(w => COLUMNS[k].includes(w))); if (at[k] < 0 && ASK[k]) fail(`Falta la columna «${ASK[k]}». La primera fila tiene que llevar los nombres: lote, etapa, inicio, fin y, si puedes, producto y máquina.`); }
    const out = [], seen = new Set();
    rows.forEach((r, i) => {
      const key = r.join("\u0001"), n = i + 2; if (!r.some(c => c.trim()) || seen.has(key)) return; seen.add(key); if (r.length <= Math.max(at.lot, at.stage, at.start, at.end)) fail(`Fila ${n}: faltan columnas.`);
      const get = k => (at[k] < 0 ? "" : (r[at[k]] || "").trim()), e = { lot: get("lot"), stage: get("stage"), start: time(get("start")), end: time(get("end")), product: get("product") || "A", resource: get("resource") };
      if (!e.lot || !e.stage) fail(`Fila ${n}: el lote y la etapa no pueden ir vacíos.`); for (const k of ["start", "end"]) if (Number.isNaN(e[k])) fail(`Fila ${n}: «${get(k)}» no es una fecha con hora. Sirve 01/03/2026 08:30.`); if (e.end < e.start) fail(`Fila ${n}: termina antes de empezar.`); out.push(e);
    });
    if (new Set(out.map(e => e.lot)).size < 10) fail("Hacen falta al menos 10 lotes."); return out;
  }

  // ---- estimates of one stage. arrive: end of the previous step of each lot
  const id = e => e.lot + "\u0001" + e.stage;
  const pairs = rows => [...group(rows.filter(e => e.resource), e => e.resource).values()].flatMap(xs => { const s = [...xs].sort((a, b) => a.start - b.start); return s.slice(1).map((b, i) => [s[i], b]); });
  function planned(rows, arrive, change) { const out = []; for (const [a, b] of pairs(rows)) { const t = arrive.get(id(b)), c = a.product !== b.product ? change : 0; if (t != null && b.start - a.end > c + 1) out.push(Math.max(0, b.start - t - c)); } return out; }
  function shuffled(rows, arrive) {
    const xs = rows.filter(e => arrive.has(id(e)) && arrive.get(id(e)) <= e.start).map(e => [e.start, arrive.get(id(e))]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (xs.length < 40 || xs.slice(1).filter((b, i) => b[1] < xs[i][1] - .25).length < .15 * xs.length) return null;
    const w = xs.map(x => x[0] - x[1]), mid = w.map((_, i) => median(w.slice(Math.max(0, i - 4), i + 5))); return [q(mid, .05), pstdev(w.map((x, i) => x - mid[i]))];
  }
  function windowOf(starts, waits) {
    if (starts.length < 40 || Math.max(...starts) - Math.min(...starts) < 24 * 21) return [null, 7]; const days = new Set(starts.map(t => mod(div(t, 24), 7))); let work = 7; while (work > 1 && !days.has(work - 1)) work--;
    const hours = starts.map(t => Math.floor(mod(t, 24))), a = Math.min(...hours), b = Math.max(...hours) + 1, night = waits.filter(([x, y]) => div(y, 24) > div(x, 24) || (mod(y, 24) < a + 1 && mod(x, 24) < a)).length, weekend = waits.filter(([x, y]) => div(y, 168) > div(x, 168) || work <= mod(div(x, 24), 7)).length;
    return [b - a <= 20 && night >= 5 ? [a, b] : null, weekend >= 2 ? work : 7];
  }
  function changeover(rows, arrive, closes) {
    const queued = [[], []], rest = [[], []], waits = [[], []], few = g => Math.min(g[0].length, g[1].length);
    for (const [a, b] of pairs(rows)) { const t = arrive.get(id(b)); if (t == null || (closes && div(a.end, 24) !== div(b.start, 24))) continue; const k = a.product !== b.product ? 1 : 0; (t <= a.end ? queued : rest)[k].push(b.start - Math.max(t, a.end)); if (b.start - a.end > 1) waits[k].push(b.start - t); }
    const order = queued[0].length >= 5 && q(queued[0], .5) > .5 ? [waits, rest, queued] : few(queued) < 5 && few(rest) >= 5 ? [rest, queued] : [queued, rest];
    for (const [same, change] of order) if (change.length >= 5 && (same.length >= 5 || !closes)) return Math.max(0, q(change, .5) - (same.length >= 5 ? q(same, .5) : 0)); return 0;
  }

  // ---- the plant
  function fit(rows) {
    const lots = group(rows, e => e.lot), position = new Map(), arrive = new Map(), stages = [], notes = []; lots.forEach(xs => xs.sort((a, b) => a.start - b.start || a.end - b.end)); const all = [...lots.values()], ends = common(all.map(xs => xs[xs.length - 1].stage)), begins = common(all.map(xs => xs[0].stage)), whole = new Set(all.filter(xs => xs[0].stage === begins && xs[xs.length - 1].stage === ends).map(xs => xs[0].lot));
    if (whole.size < 10) fail(`Menos de 10 lotes van de «${begins}» a «${ends}». Usa un histórico más largo.`);
    lots.forEach((xs, lot) => xs.forEach((e, i) => { if (whole.has(lot)) { if (!position.has(e.stage)) position.set(e.stage, []); position.get(e.stage).push(i / Math.max(1, xs.length - 1)); } if (i) arrive.set(id(e), xs[i - 1].end); }));
    const first = sorted(all.filter(xs => xs[0].stage === begins).map(xs => xs[0].start)), span = first[first.length - 1] - first[0], place = new Map([...position].map(([k, v]) => [k, mean(v)]));
    [...position.keys()].sort((a, b) => place.get(a) - place.get(b) || (a < b ? -1 : 1)).forEach(name => {
      const es = rows.filter(e => e.stage === name), dur = es.map(e => e.end - e.start), m = mean(dur), seen = new Set(es.map(e => e.lot)), share = [...seen].filter(l => whole.has(l)).length / whole.size, [open, days] = windowOf(es.map(e => e.start), es.filter(e => arrive.has(id(e))).map(e => [arrive.get(id(e)), e.start])), res = new Set(es.map(e => e.resource).filter(Boolean));
      let peak = 0, now = 0; [...es.map(e => [e.start, 1]), ...es.map(e => [e.end, -1])].sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, d]) => { now += d; peak = Math.max(peak, now); });
      const servers = Math.max(1, res.size || peak), change = changeover(es, arrive, !!open), idle = planned(es, arrive, change), before = "Espera antes de " + name;
      if (share >= .5 && !open && days === 7) {
        const mixed = shuffled(es, arrive);
        if (idle.length >= 15) { if (q(idle, .1) > 1) { const lo = median(idle), sd = (q(idle, .75) - q(idle, .25)) / 1.35; stages.push({ name: before, kind: "wait", hours: round(lo, 2), cv: round(Math.min(1, sd / lo), 3) }); notes.push(`${name}: los lotes esperan unas ${h1(lo)} h aunque la máquina esté libre. Lo tomo como una espera prevista.`); } }
        else if (mixed && mixed[0] > 1) { stages.push({ name: before, kind: "wait", hours: round(mixed[0], 2), cv: round(Math.min(1, mixed[1] / mixed[0]), 3) }); notes.push(`${name}: siempre hay cola, pero los lotes no entran en el orden en que llegan. Lo tomo como una espera de unas ${h1(mixed[0])} h que cambia de un lote a otro; también podría ser una regla de prioridad.`); }
      }
      const s = { name, kind: "process", hours: round(m, 3), cv: m > 0 ? round(pstdev(dur) / m, 3) : 0 };
      if (share < .5) { s.kind = "hold"; s.p = round(share, 3); notes.push(`${name}: solo pasa el ${Math.round(100 * share)} % de los lotes. Lo tomo como un control que retiene.`); }
      else {
        s.servers = servers; if (!res.size && servers > 12) { s.kind = "wait"; delete s.servers; notes.push(`${name}: hasta ${servers} lotes a la vez y sin máquina indicada. Lo tomo como una espera.`); } if (change > .05) s.changeover = round(change, 2);
        const visits = es.length / seen.size; if (visits > 1.02) { s.retest_p = round(Math.min(.5, 1 - 1 / visits), 3); notes.push(`${name}: algunos lotes lo repiten.`); }
      }
      if (open) s.window = open; if (days < 7) s.workdays = days; stages.push(s);
    });
    if (!rows.some(e => e.resource)) notes.push("El histórico no dice qué máquina hizo cada lote, así que no puedo separar los cambios de producto ni las esperas previstas de las colas.");
    const count = [...group(all.map(xs => xs[0].product), x => x)].map(([p, v]) => [p, v.length]), few = Math.min(...count.map(c => c[1])), products = count.sort((a, b) => b[1] - a[1]).flatMap(([p, n]) => Array(Math.max(1, Math.min(6, Math.round(n / few)))).fill(p)), every = span / Math.max(1, first.length - 1);
    const leads = all.filter(xs => whole.has(xs[0].lot)).sort((a, b) => a[0].start - b[0].start).map(xs => xs[xs.length - 1].end - xs[0].start), third = Math.floor(leads.length / 3); if (mean(leads.slice(-third)) > 1.5 * mean(leads.slice(0, third))) notes.push("El plazo crece a lo largo del histórico: entraba más de lo que la planta podía hacer, así que comparar plazos no es del todo justo.");
    return { note: "Estimada desde un histórico con line-sim. Es un punto de partida, no un modelo validado.", about: { title: "Planta desde un histórico", es: { title: "Planta desde un histórico" } }, stages, products, release_every: round(Math.max(every, 1e-3), 3), horizon: 24 * 7 * (every < 12 ? 10 : 20), warmup: 336, seed: 1, _route: [begins, ends], _estimates: notes };
  }
  // Lead time (days) and lots a week in the log: only lots with the whole route, first and last tenth left out
  function stats(rows, cfg) {
    const [a, b] = cfg._route, lots = [...group(rows, e => e.lot).values()], runs = lots.filter(xs => xs.some(e => e.stage === a) && xs.some(e => e.stage === b)).map(xs => [Math.min(...xs.map(e => e.start)), Math.max(...xs.map(e => e.end))]).sort((x, y) => x[0] - y[0] || x[1] - y[1]), k = Math.floor(runs.length / 10), mid = runs.length > 2 * k ? runs.slice(k, runs.length - k) : runs;
    const last = new Map(); rows.filter(e => e.stage === b).forEach(e => last.set(e.lot, Math.max(e.end, last.get(e.lot) ?? -Infinity))); const done = sorted([...last.values()]); return { lead: mean(mid.map(r => r[1] - r[0])) / 24, thr: (done.length - 1) / Math.max(done[done.length - 1] - done[0], 1e-9) * 168, lots: lots.length, whole: runs.length };
  }
  // The other way round: the log of a simulated run, to try the reader with a known answer. P and r: the plant and what simulate(P) returns
  function write(P, r, name = x => x) {
    const pad = x => String(x).padStart(2, "0"), when = h => { const d = new Date(T0 + Math.round(h * 3600) * 1000); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; }, cell = t => (/[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t), out = [];
    r.batches.forEach(b => b.t.forEach(x => { const s = P.stages[x[0]]; if (x[2] >= P.warmup && x[2] <= P.horizon && ((s.kind === "process" && s.capacity == null) || (s.kind === "hold" && x[3] > x[2]))) out.push([x[2], b.id, x[0], [`L${String(b.id).padStart(5, "0")}`, name(b.p), name(s.name), s.kind === "process" ? `${name(s.name)} ${(x[5] || 0) + 1}` : "", when(x[2]), when(x[3])]]); }));
    return [["lote", "producto", "etapa", "maquina", "inicio", "fin"], ...out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(x => x[3])].map(x => x.map(cell).join(";")).join("\n") + "\n";
  }
  return { read, fit, stats, write };
})();
if (typeof module !== "undefined") module.exports = LOTLOG;
