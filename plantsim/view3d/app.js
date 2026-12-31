// 3D view of a plant. Everything that is a number comes from engine.js; machines.js holds the shapes; this file moves them and fills the panels.
// PLANTS (from the page) is a list of configs: the visitor can switch between them.
{
const $ = i => document.getElementById(i), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), clone = x => JSON.parse(JSON.stringify(x));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const GREEN = "#1f9d55", AMBER = "#f2b600", RED = "#d92d20", GREY = "#8a8f99", BLUE = "#2f8fe0", BROWN = "#9a6432", LAMP = { busy: GREEN, setup: AMBER, repair: RED, pm: BLUE, short: GREY };
const COLORS = ["#0a6ebd", "#7a3fb0", "#e0559b", "#0f9d94", "#c77700", "#5c6b80"];
// Names of the pharma example in Spanish; other plants bring theirs in about.es.names
const ES = { "Unload at dock": "Descarga en muelle", "Dock to warehouse": "Muelle a almacén", "Quarantine (waiting for QC)": "Cuarentena", "QC sampling + release": "Muestreo QC", "Warehouse to dispensing": "Almacén a pesada", Dispensing: "Pesada", "Dispensing to intermediate store": "Pesada a intermedio", "Staging in intermediate store": "Espera en intermedio", "Store to granulation": "Intermedio a granulación", "Granulation + drying": "Granulación", "Granulation to compression": "Granulación a compresión", Compression: "Compresión", "Compression to coating": "Compresión a recubrimiento", Coating: "Recubrimiento", "Coating to packaging": "Recubrimiento a envasado", Packaging: "Envasado", "Packaging to finished-goods store": "Envasado a producto terminado", "QC lab release testing": "Laboratorio QC", "Deviation investigation (QA hold)": "Desviación QA", "QA record review": "Revisión QA", "Store to shipping": "Almacén a expedición", Dispatch: "Expedición", Forklifts: "Carretillas",
  "Goods dock": "Muelle", "Raw-material warehouse": "Materia prima", "Intermediate store": "Intermedio", "Finished-goods store (QC / QA hold)": "Terminado y QA", Shipping: "Expedición" };

let BASE, N, about, names, PC, L, LI, room, aisles, half, DEF, G, P, R, base, t0, tmax, jobs, fleet, vis, EV, waves, shape, slow;
let T = 150, play = !matchMedia("(prefers-reduced-motion:reduce)").matches, sel = null;
const es = n => names[n] || ES[n] || n, low = s => s[0].toLowerCase() + s.slice(1), title = b => (b.about && b.about.es && b.about.es.title) || (b.about && b.about.title) || "Planta ficticia";
const resource = s => s.pool || s.name, isRack = s => s.kind === "wait" && s.capacity != null, visible = s => s.kind === "process" || (isRack(s) && s.machine), units = s => isRack(s) ? s.capacity : s.servers || 1;

// ---------- one plant: layout in scene units, starting values ----------
function choose(i) {
  N = i; BASE = PLANTS[i]; about = (BASE.about && BASE.about.es) || {}; names = about.names || {}; t0 = BASE.warmup; tmax = BASE.horizon - t0; base = null; sel = null;
  PC = {}; [...new Set(BASE.products)].forEach((p, j) => { PC[p] = COLORS[j % COLORS.length]; });
  L = BASE.layout; LI = Object.fromEntries(L.map((l, j) => [l.id, j]));
  const x0 = Math.min(...L.map(l => l.x)), x1 = Math.max(...L.map(l => l.x + l.w)), y0 = Math.min(...L.map(l => l.y)), y1 = Math.max(...L.map(l => l.y + l.h)), X = p => (p - (x0 + x1) / 2) / 10, Z = p => (p - (y0 + y1) / 2) / 10;
  half = [(x1 - x0) / 20 + 2, (y1 - y0) / 20 + 1.5];
  const rows = []; [...L].sort((a, b) => a.y - b.y).forEach(l => { const r = rows[rows.length - 1]; if (r && l.y < r.top + 60) r.bottom = Math.max(r.bottom, l.y + l.h); else rows.push({ top: l.y, bottom: l.y + l.h }); });
  aisles = rows.length > 1 ? rows.slice(1).map((r, j) => Z((rows[j].bottom + r.top) / 2)) : [Z(rows[0].bottom) + 3];
  room = L.map(l => ({ id: l.id, name: l.name, style: l.style || (["rmwh", "fg", "inter"].includes(l.id) ? "store" : ""), x: X(l.x + l.w / 2), z: Z(l.y + l.h / 2), w: l.w / 10, d: l.h / 10, row: rows.findIndex(r => l.y >= r.top && l.y < r.top + 60) }));
  // doors: towards the aisles above and below. free: the outer wall where a truck can park (-1 left, 1 right, 0 none)
  room.forEach(r => { const mates = room.filter(q => q !== r && q.row === r.row); r.up = r.row > 0; r.down = r.row < rows.length - 1 || rows.length === 1; r.left = !mates.some(q => q.x < r.x); r.right = !mates.some(q => q.x > r.x); });
  shape = []; BASE.stages.forEach((s, k) => { shape[k] = s.load in LOAD ? s.load : k ? shape[k - 1] : "pallet"; });
  const trips = BASE.stages.filter(s => s.kind === "move").map(s => s.hours).sort((a, b) => a - b); const work = BASE.stages.filter(s => s.kind === "process").map(s => s.hours).sort((a, b) => a - b), usual = work[work.length >> 1] || 1; slow = clamp((trips[trips.length >> 1] || Math.min(.34, usual / 2)) / 1.7, usual < .2 ? .0005 : .05, .2);
  DEF = { every: BASE.release_every, seed: BASE.seed, brk: 1, chg: 1, open: false, buf: !!BASE.bufOn, room: 0, rule: BASE.dispatch || "fifo", cards: BASE.conwip || 0, sv: {}, mod: {} };
  BASE.stages.forEach(s => { if (visible(s) || s.pool) DEF.sv[resource(s)] = units(s); }); for (const c in BASE.crews || {}) if (BASE.stages.some(s => s.crew === c)) DEF.sv[c] = Math.max(...BASE.crews[c].shifts.map(x => x[2]));
  G = clone(DEF);
}

// ---------- model ----------
const crewOf = k => BASE.crews && BASE.crews[k];                      // people: the slider is the largest shift, and the others change by the same number
function params(g) {
  const q = clone(BASE), m = (kind, s) => g.mod[kind + "|" + s.name] || 1; q.release_every = g.every; q.seed = g.seed; q.dispatch = g.rule; q.conwip = g.cards > 0 ? g.cards : null;
  q.stages.forEach(s => {
    const n = g.sv[resource(s)]; if (n) { if (isRack(s)) s.capacity = n; else s.servers = n; }
    if (s.breakdown_p) s.breakdown_p = Math.min(1, s.breakdown_p * g.brk * m("repair", s)); if (s.changeover) s.changeover *= g.chg * m("setup", s); s.hours *= m("wait", s);
    if (g.buf && s.bufferOpt != null) s.buffer = s.bufferOpt + g.room; if (g.open) { delete s.window; s.workdays = 7; }
  }); for (const c in q.crews || {}) if (c in DEF.sv) q.crews[c].shifts.forEach(x => { x[2] = Math.max(0, x[2] + g.sv[c] - DEF.sv[c]); }); return q;
}
// Jobs of every machine and vehicle, as the engine recorded them (unit, seizure, release and segments)
function assign() {
  jobs = P.stages.map(s => s.kind === "process" ? Array.from({ length: s.servers || 1 }, () => []) : null); fleet = {};
  P.stages.forEach(s => { if (s.kind === "move" && !fleet[resource(s)]) fleet[resource(s)] = { kind: s.vehicle || "forklift", units: Array.from({ length: s.servers || 1 }, () => []) }; });
  R.batches.forEach(b => b.t.forEach(r => { if (r[5] == null) return; const s = P.stages[r[0]]; (s.kind === "move" ? fleet[resource(s)].units : jobs[r[0]])[r[5]].push({ b, k: r[0], s0: r[6], s: r[2], e: r[3], out: Math.max(r[3], r[4]), seg: r[7] }); }));
  allUnits().forEach(a => a.sort((x, y) => x.s0 - y.s0 || x.e - y.e));
}
const allUnits = () => [...Object.values(fleet).flatMap(f => f.units), ...jobs.filter(Boolean).flat()];
function run() {
  P = params(G); R = simulate(P); assign(); if (!base) base = JSON.stringify(G) === JSON.stringify(DEF) ? R : simulate(params(DEF)); U = unit(base.leadDays);
  vis = R.batches.filter(b => b.d > t0 && b.r < P.horizon); EV = buildEvents(P, R, t0, P.horizon, null); waves = [...new Set(vis.filter(b => !b.rej).map(b => b.d))].sort((a, b) => a - b);
  if (sel != null && !vis.find(b => b.id === sel)) sel = null; kpis(); util(); strip(); if (scene) units3d(); lastLog = -1; lotKey = ""; TOOLS.changed(); LIMITS.changed(); USE.changed(); ORDER.changed();
}
function state(b, t) { if (t < b.r || t >= b.d) return null; let r = null; for (const x of b.t) { if (x[1] <= t) r = x; else break; } if (!r) return null; return { r, k: r[0], s: P.stages[r[0]], ph: t < r[2] ? "wait" : t < r[3] ? "proc" : "block" }; }
const at = (a, t) => { let lo = 0, hi = a.length; while (lo < hi) { const m = lo + hi >> 1; a[m].s0 <= t ? lo = m + 1 : hi = m; } return lo - 1; };
const away = (r, t) => !!P.stages[r[0]].crew && t < r[3] && !(r[7] || []).some(g => t >= g[1] && t < g[2]);      // its people are off shift
const inRepair = (r, t) => (r[7] || []).some(g => g[0] === "repair" && t >= g[1] && t < g[2]);

// ---------- panels ----------
// A lead time is written in days, hours or minutes, whatever suits the plant (its base case), and always in the same unit for that plant
const UNITS = [[.1, 1440, "minutos", "min"], [1, 24, "horas", "h"], [Infinity, 1, "días", "d"]], unit = d => { const u = UNITS.find(u => d < u[0]) || UNITS[2]; return { k: u[1], word: u[2], short: u[3] }; };
let U = unit(9);
const hrs = h => (h >= 1 || h === 0 ? n1(h) + " h" : h >= 1 / 60 ? n1(h * 60) + " min" : n1(h * 3600, 0) + " s");
const lead = (d, n = 1) => n1(d * U.k, n) + " " + U.word, dlead = d => sign(d * U.k) + " " + U.short;
const n1 = (x, d = 1) => Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("es-ES", { useGrouping: "always" }).replace("-", "−") : x.toFixed(d).replace(".", ","), sign = x => { const t = n1(Math.abs(x)); return (t === "0,0" ? "" : x < 0 ? "−" : "+") + t; };
function kpis() {
  const c = (v, t, b, cls = "") => `<div><b class="${cls}">${v}</b><span>${t}</span><span>${b}</span></div>`, per = BASE.about && BASE.about.units_per_lot;
  $("kpi").innerHTML = c(n1(R.throughput), "lotes por semana" + (per ? `, ${Math.round(R.throughput * per).toLocaleString("es-ES", { maximumSignificantDigits: 3 })} ${esc(about.unit || "")}` : ""), "caso base " + n1(base.throughput)) + c(n1(R.leadDays * U.k) + " " + U.short, "plazo medio", "caso base " + n1(base.leadDays * U.k) + " " + U.short)
    + c(esc(es(R.bottleneck)), "recurso más ocupado", "caso base " + esc(low(es(base.bottleneck))), "t") + c(R.rejected, "lotes rechazados", "caso base " + base.rejected) + c('<i id="wip" style="font-style:normal"></i>', "lotes en planta ahora", '<i id="fin" style="font-style:normal"></i>');
}
function util() {
  const rows = [], seen = {};
  P.stages.forEach((s, k) => {
    if (s.kind === "process" && (s.capacity == null || s.machine)) rows.push([es(s.name), R.util[k]]);
    else if (s.kind === "move" && !seen[resource(s)]) { seen[resource(s)] = 1; const u = { process: 0, setup: 0, repair: 0, pm: 0, blocked: 0 }; P.stages.forEach((q, j) => { if (q.kind === "move" && resource(q) === resource(s)) for (const x in u) u[x] += R.util[j][x]; }); if (s.pool || u.process + u.blocked > .1) rows.push([es(resource(s)), u]); }
  });
  for (const c in R.crews) rows.push([es(c) + " (personas)", { process: R.crews[c].there ? R.crews[c].used / R.crews[c].there : 0, setup: 0, repair: 0, pm: 0, blocked: 0 }]);
  $("util").innerHTML = rows.map(([n, u]) => `<div class="bar"><span>${esc(n)}</span><div class="steps">${[["process", GREEN], ["setup", AMBER], ["repair", RED], ["pm", BLUE], ["blocked", BROWN]].map(([k, c]) => `<i style="width:${100 * u[k]}%;background:${c}"></i>`).join("")}</div><b>${Math.round(100 * (u.process + u.setup + u.repair + u.pm + u.blocked))}%</b></div>`).join("");
}
const RULES = () => [["fifo", "Por orden de llegada"], ["same_product_first", "Primero el mismo producto"]].concat(BASE.hours_factor ? [["spt", "Primero el más corto"]] : [], BASE.due_h != null ? [["edd", "Primero el que vence antes"], ["cr", "Ratio crítico"]] : []);
const fmt = (v, u) => u === "h" && v < 1 ? v < 1 / 60 ? n1(v * 3600, 0) + " s" : n1(v * 60, v < 1 / 6 ? 1 : 0) + " min" : u === "tope" ? (v ? String(v) : "sin límite") : String(v).replace(".", ",") + (u === "×" ? "×" : u ? " " + u : "");
let PAR = [];
function form() {
  const loads = nominalLoads(clone(BASE)), res = Object.keys(DEF.sv), main = res.filter(k => crewOf(k) || (loads[k] || { total: 0 }).total >= .45 || BASE.stages.some(s => s.pool === k)), rest = res.filter(k => !main.includes(k));
  const row = k => ["sv", k, crewOf(k) ? es(k) + ", personas por turno" : es(k), crewOf(k) ? Math.ceil(Math.max(1, ...BASE.stages.filter(s => s.crew === k).map(s => s.crew_n ?? 1))) : 1, Math.max(4, DEF.sv[k] + (crewOf(k) ? Math.max(3, Math.ceil(DEF.sv[k] / 2)) : 2)), 1, ""], e = BASE.release_every, step = e >= 8 ? 1 : e >= 1 ? .1 : 10 ** Math.floor(Math.log10(e)) / 20, r1 = x => Math.round(x / step) * step, places = e >= 1 ? 1 : 6;
  PAR = [["", "every", "Entra un lote cada", +r1(e * .5).toFixed(places), +r1(e * 2).toFixed(places), step, "h"], ...main.map(row), ["", "brk", "Probabilidad de avería", 0, 4, .5, "×"], ["", "chg", "Duración del cambio de producto", 0, 2, .25, "×"], ["", "cards", "Máximo de lotes en planta", 0, Math.max(20, Math.ceil(base.batches.length / 12)), 1, "tope"], ["", "seed", "Semilla aleatoria", 1, 50, 1, ""], ...rest.map(row)];
  const slider = ([g, k, t, a, b, s, u], i) => { const v = g ? G.sv[k] : G[k]; return `<label>${esc(t)}<output id="o${i}">${fmt(v, u)}</output><input id="p${i}" type="range" min="${a}" max="${b}" step="${s}" value="${v}"></label>`; }, cut = PAR.length - rest.length, all = PAR.map(slider);
  const shut = BASE.stages.filter(s => s.window || (s.workdays != null && s.workdays < 7)).map(s => es(s.name)), tick = (id, on, text) => `<label class="ck"><input id="${id}" type="checkbox"${on ? " checked" : ""}>${text}</label>`;
  $("par").innerHTML = all.slice(0, cut).join("") + (shut.length ? tick("open", G.open, "Abrir a todas horas: " + esc(shut.join(", "))) : "") + (BASE.stages.some(s => s.bufferOpt != null) ? tick("buf", G.buf, "Espacio limitado entre etapas (puede haber bloqueos)") : "")
    + `<label class="sel">Orden de las colas<select id="rule">${RULES().map(([v, t]) => `<option value="${v}"${v === G.rule ? " selected" : ""}>${t}</option>`).join("")}</select></label>` + (rest.length ? `<details><summary>Más recursos</summary>${all.slice(cut).join("")}</details>` : "");
}
let timer; $("par").onsubmit = e => e.preventDefault();
$("par").oninput = e => {
  const id = e.target.id; if (id === "open" || id === "buf") G[id] = e.target.checked; else if (id === "rule") G.rule = e.target.value; else { const i = +id.slice(1), [g, k, , , , , u] = PAR[i], v = +e.target.value; if (g) G.sv[k] = v; else G[k] = v; $("o" + i).textContent = fmt(v, u); }
  LAB.stale(); clearTimeout(timer); timer = setTimeout(run, 120);
};
$("rst").onclick = () => { G = clone(DEF); changed(); };
function changed() { form(); LAB.stale(); run(); }
// What a set of parameters changes from the base case, in words; "" when nothing
function describe(g) {
  const out = [], x = v => "×" + String(v).replace(".", ","), half = { setup: "cambio de producto a la mitad en ", repair: "averías a la mitad en ", wait: "la mitad de espera en " };
  if (g.every !== DEF.every) out.push(`entra un lote cada ${fmt(g.every, "h")}`); for (const k in DEF.sv) if (g.sv[k] !== DEF.sv[k]) out.push(`${es(k)}: ${g.sv[k]}`); for (const k in g.mod) if (g.mod[k] !== 1) { const [kind, at] = k.split("|"); out.push(half[kind] + es(at)); }
  if (g.brk !== 1) out.push("averías " + x(g.brk)); if (g.chg !== 1) out.push("cambios de producto " + x(g.chg)); if (g.open) out.push("abierto a todas horas"); if (g.rule !== DEF.rule) out.push("colas: " + low((RULES().find(r => r[0] === g.rule) || ["", g.rule])[1])); if (g.cards !== DEF.cards) out.push(g.cards ? `máximo ${g.cards} lotes en planta` : "sin límite de lotes"); if (g.buf !== DEF.buf) out.push(g.buf ? "espacio limitado entre etapas" : "sin límite de espacio"); if (g.buf && g.room) out.push(`${g.room} ${g.room === 1 ? "hueco" : "huecos"} más entre etapas`);
  const t = out.join(", "); return t && t[0].toUpperCase() + t.slice(1);
}
const DAY = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"], clk = (t, d = true) => { const m = Math.floor(t * 60 + 1e-6), h = Math.floor(m / 60); return DAY[Math.floor(h / 24) % 7] + " " + String(h % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0") + (d ? " · día " + (Math.floor(h / 24) + 1) : ""); };
let lastLog = -1, lotKey = "";
function log() { let lo = 0, hi = EV.length; while (lo < hi) { const m = lo + hi >> 1; EV[m].t <= T ? lo = m + 1 : hi = m; } if (lo === lastLog) return; lastLog = lo; $("log").innerHTML = EV.slice(Math.max(0, lo - 6), lo).reverse().map(e => `<li><span>${clk(e.t + t0, false)}</span><b>${esc(e.kind)}</b><span lang="en">${esc(e.lot)}: ${esc(e.detail)}</span></li>`).join("") || "<li>Aún no hay señales.</li>"; }
function lotCard() {
  const el = $("lot"); if (sel == null) { el.hidden = true; lotKey = ""; return; }
  const b = vis.find(x => x.id === sel), t = T + t0, st = state(b, t), key = sel + "|" + (st ? st.k + st.ph : t < b.r ? "pre" : "fin") + Math.floor(t * 4); if (key === lotKey) return; lotKey = key; el.hidden = false;
  let work = 0, wait = 0, parts = ""; const tot = b.d - b.r;
  for (const r of b.t) { const w = Math.max(0, Math.min(t, r[2]) - r[1]), p = Math.max(0, Math.min(t, r[3]) - r[2]), bl = Math.max(0, Math.min(t, r[4]) - r[3]), s = P.stages[r[0]], idle = s.kind !== "move" && (s.kind !== "process" || (s.capacity != null && s.machine !== "fermenter")); wait += w + bl + (idle ? p : 0); work += idle ? 0 : p; parts += `<i style="width:${100 * w / tot}%;background:${GREY}"></i><i style="width:${100 * p / tot}%;background:${idle ? GREY : GREEN}"></i><i style="width:${100 * bl / tot}%;background:${BROWN}"></i>`; }
  const doing = s => s.kind === "wait" || s.kind === "wave" || (s.capacity != null && s.machine !== "fermenter") ? "en espera" : s.kind === "hold" ? "retenido hasta la liberación" : st.ph === "wait" ? (t >= st.r[6] && st.r[5] != null && !away(st.r, t) ? "preparando la máquina" : "en cola") : st.ph === "proc" && away(st.r, t) ? "a medias, hasta que vuelva el turno" : inRepair(st.r, t) ? "parado por avería" : st.ph === "block" ? "bloqueado: no hay sitio delante" : s.kind === "move" ? "en traslado" : "en proceso";
  const where = st ? es(st.s.name) + ", " + doing(st.s) : t < b.r ? "aún no ha llegado" : b.rej ? "rechazado por calidad" : "expedido";
  if (!$("unf")) { el.innerHTML = '<div class="top"><h2 id="lt" style="margin:0"></h2><button id="unf" type="button">Dejar de seguir</button></div><p id="lw"></p><div class="steps" id="ls"></div><p class="key"><span id="l1"></span><span id="l2"></span></p>'; $("unf").onclick = () => { sel = null; }; }
  $("lt").textContent = lotLabel(b.id) + " · " + (names[b.p] || "producto " + b.p); $("lw").textContent = where[0].toUpperCase() + where.slice(1); $("ls").innerHTML = parts; $("l1").innerHTML = `<i style="background:${GREEN}"></i>${hrs(work)} trabajando o en traslado`; $("l2").innerHTML = `<i style="background:${GREY}"></i>${hrs(wait)} esperando`;
}

// ---------- lots in the plant over time, now and in the base case ----------
function strip() {
  const N0 = 240, curve = r => { const d = new Float64Array(N0 + 2); r.batches.forEach(b => { const a = Math.max(0, Math.ceil(((b.e ?? b.r) - t0) / tmax * N0)), z = Math.min(N0 + 1, Math.ceil((b.d - t0) / tmax * N0)); if (a <= N0 && z > 0 && z > a) { d[a]++; d[z]--; } }); let c = 0; return Array.from({ length: N0 + 1 }, (_, i) => c += d[i]); };
  const now = curve(R), was = R === base ? null : curve(base), top = Math.max(4, ...now, ...(was || [])), line = a => a.map((v, i) => `${i ? "L" : "M"}${(i / N0 * 1000).toFixed(1)} ${(40 - 36 * v / top).toFixed(1)}`).join("");
  $("wipc").innerHTML = `<svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true"><path d="${line(now)}L1000 40L0 40Z" fill="currentColor" opacity=".16"/>${was ? `<path d="${line(was)}" fill="none" stroke="#8a8f99" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ""}<path d="${line(now)}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><i id="wipp"></i><span>Lotes en planta, máximo ${top}${was ? "; discontinua, caso base" : ""}</span>`;
}

// ---------- scene ----------
let scene, world, ren, cam3, cam2, c3, c2, sun, flat = false, themed = [], lab = [], mach = [], cars = {}, pool = {}, shown = [], trucksIn = [], truckOut = null;
const css = v => { const e = document.createElement("i"); e.style.color = `var(${v})`; document.body.appendChild(e); const m = getComputedStyle(e).color.match(/[\d.]+/g).map(Number); e.remove(); return new THREE.Color(m[0] / 255, m[1] / 255, m[2] / 255); };
const theme = () => { themed.forEach(([m, v, tint]) => { m.color.copy(css(v)); if (tint) m.color.lerp(new THREE.Color(tint), .22); }); scene.background = css("--ground"); };
const themedMat = (v, tint) => { const m = new THREE.MeshLambertMaterial(); themed.push([m, v, tint]); return m; };
function init() {
  scene = new THREE.Scene(); ren = new THREE.WebGLRenderer({ antialias: true }); ren.setPixelRatio(Math.min(devicePixelRatio, 2)); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; $("stage").prepend(ren.domElement);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8bcc6, .72)); sun = new THREE.DirectionalLight(0xffffff, .42); sun.position.set(-35, 60, 30); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0008; scene.add(sun);
  cam3 = new THREE.PerspectiveCamera(32, 1, 1, 700); cam2 = new THREE.OrthographicCamera(-60, 60, 40, -40, 1, 300);
  c3 = new THREE.OrbitControls(cam3, ren.domElement); c3.maxPolarAngle = 1.45; c3.minDistance = 10; c3.maxDistance = 360; c3.enableDamping = true;
  c2 = new THREE.OrbitControls(cam2, ren.domElement); c2.enableRotate = false; c2.enableDamping = true; c2.screenSpacePanning = true; c2.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }; c2.mouseButtons.LEFT = THREE.MOUSE.PAN; c2.enabled = false;
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); matchMedia("(prefers-color-scheme:dark)").addEventListener("change", theme);
  const ro = new ResizeObserver(() => { const w = $("stage").clientWidth, h = $("stage").clientHeight, first = !init.sized; ren.setSize(w, h); cam3.aspect = w / h; cam3.updateProjectionMatrix(); ortho(); if (first) { init.sized = true; home(); } }); ro.observe($("stage"));
  let down; ren.domElement.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
  ren.domElement.addEventListener("pointerup", e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return; const b = ren.domElement.getBoundingClientRect(), cam = flat ? cam2 : cam3; let best = null, bd = 28;
    shown.forEach(o => { const p = new THREE.Vector3(o.x, .8, o.z).project(cam), d = Math.hypot((p.x + 1) / 2 * b.width - (e.clientX - b.left), (1 - p.y) / 2 * b.height - (e.clientY - b.top)); if (d < bd) { bd = d; best = o; } }); if (best) follow(best.id);
  });
}
function route(a, b) {                                              // centre of room a, its door, the aisles, the door of room b, its centre
  const A = room[a], B = room[b], last = aisles.length, inner = r => r < last || last === 1 && !r ? r : r - 1; if (a === b) return [[A.x, A.z], [B.x, B.z]];
  if (Math.abs(A.row - B.row) < 2) { const z = aisles[clamp(A.row === B.row ? inner(A.row) : Math.min(A.row, B.row), 0, last - 1)]; return [[A.x, A.z], [A.x, z], [B.x, z], [B.x, B.z]]; }
  const downwards = B.row > A.row, za = aisles[downwards ? A.row : A.row - 1], zb = aisles[downwards ? B.row - 1 : B.row], xe = -half[0] - 1.5; return [[A.x, A.z], [A.x, za], [xe, za], [xe, zb], [B.x, zb], [B.x, B.z]];
}
function along(p, f, o) {
  const d = p.slice(1).map((q, i) => Math.abs(q[0] - p[i][0]) + Math.abs(q[1] - p[i][1])); let q = f * d.reduce((a, b) => a + b, 0);
  for (let i = 0; i < d.length; i++) { if (q <= d[i] || i === d.length - 1) { const u = d[i] ? Math.min(1, q / d[i]) : 0, [x1, z1] = p[i], [x2, z2] = p[i + 1]; return [x1 + (x2 - x1) * u + o, z1 + (z2 - z1) * u + o, Math.atan2(x2 - x1, z2 - z1)]; } q -= d[i]; }
}
const roomOf = k => LI[P.stages[k].loc], ROUTES = {}, routeOf = k => ROUTES[N + "|" + k] || (ROUTES[N + "|" + k] = route(LI[BASE.stages[k - 1].loc], LI[BASE.stages[k + 1].loc]));
function build() {                                                  // floor, walls, racks, fixed pipes and belts, trucks and labels of the plant
  if (world) scene.remove(world); world = new THREE.Group(); scene.add(world); themed = []; pool = {}; shown = []; lab.forEach(l => l.e.remove()); lab = []; mach = []; cars = {};
  Object.assign(sun.shadow.camera, { left: -half[0] - 12, right: half[0] + 12, top: half[1] + 22, bottom: -half[1] - 22, near: 5, far: 160 }); sun.shadow.camera.updateProjectionMatrix();
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), themedMat("--ground")); gr.rotation.x = -Math.PI / 2; gr.position.y = -.05; gr.receiveShadow = true; world.add(gr);
  const fl = themedMat("--floor"), cold = themedMat("--floor", "#4db5ff"), wl = themedMat("--wall");
  for (const z of aisles) for (let x = -half[0] + 2; x < half[0]; x += 4) box(world, 2, .02, .18, ORANGE, x, 0, z, false);
  const dock = LI[(BASE.stages.find(s => visible(s) && ["dock", "tanker"].includes(machineOf(s))) || {}).loc], ship = LI[(BASE.stages.find(s => s.kind === "wave") || {}).loc];
  room.forEach((r, i) => {
    const g = new THREE.Group(); g.position.set(r.x, 0, r.z); world.add(g); box(g, r.w, .06, r.d, r.style === "cold" ? cold : fl, 0, -.03, 0, false); const h = 1.1, w = .22, W = r.w / 2, D = r.d / 2, door = Math.min(2.6, W - 1);
    r.truck = i === dock ? (r.left ? -1 : r.right ? 1 : 0) : i === ship ? (r.right ? 1 : r.left ? -1 : 0) : 0;
    const wall = (z, open) => { if (!open) box(g, r.w, h, w, wl, 0, 0, z); else { const s = W - door; box(g, s, h, w, wl, -(door + s / 2), 0, z); box(g, s, h, w, wl, door + s / 2, 0, z); } }; wall(-D, r.up); wall(D, r.down);
    for (const side of [-1, 1]) if (r.truck === side) for (const z of [-D + .7, 0, D - .7].filter(z => z || i === dock)) box(g, w, h, 1.3, wl, side * W, 0, z); else box(g, w, h, r.d, wl, side * W, 0, 0);
    if (r.style === "store" || r.style === "cold") for (const z of [-3.55, 0, 3.55].filter(z => Math.abs(z) < D - .9)) { for (let x = 1.9; x < W - .3; x += 3.2) box(g, .14, 2.7, .14, "#0a6ebd", x, 0, z - .85); const n = Math.floor((W - 2.2) / 3.2) * 3.2; for (const y of [1.2, 2.55]) box(g, n, .14, .14, ORANGE, 1.9 + n / 2, y, z - .85); }
    const e = document.createElement("div"); $("labels").appendChild(e); lab.push({ e, p: new THREE.Vector3(r.x, 1.4, r.z - r.d / 2) });
  });
  let lane = 0; BASE.stages.forEach((s, k) => {                      // pipes and belts run above the vehicles, each one on its own lane
    if (s.kind !== "move" || !["pipe", "conveyor"].includes(s.vehicle)) return; const o = (lane++ % 4 - 1.5) * .8, p = routeOf(k), y = s.vehicle === "pipe" ? 3.3 : 2.1; s.lane = o;
    p.slice(1).forEach(([x2, z2], i) => { const [x1, z1] = p[i], lx = Math.abs(x2 - x1), lz = Math.abs(z2 - z1); if (lx + lz < .1) return; const x = (x1 + x2) / 2 + o, z = (z1 + z2) / 2 + o;
      if (s.vehicle === "pipe") { box(world, lx + .24, .24, lz + .24, STEEL, x, y, z); if (!i || i === p.length - 2) { const [ex, ez] = i ? p[i + 1] : p[0]; box(world, .24, y, .24, STEEL, ex + o, 0, ez + o); } }
      else { box(world, lx + 1.1, .16, lz + 1.1, DARK, x, y, z); for (let a = 0; a <= lx + lz; a += 6) box(world, .12, y, .12, "#0a6ebd", Math.min(x1, x2) + (lx ? a : 0) + o, 0, Math.min(z1, z2) + (lx ? 0 : a) + o, false); } });
  });
  trucksIn = dock == null || !room[dock].truck ? [] : Array.from({ length: DEF.sv[BASE.stages.find(s => LI[s.loc] === dock && visible(s)).name] + 2 }, () => { const t = truck(machineOf(BASE.stages.find(s => LI[s.loc] === dock && visible(s)))); t.rotation.y = Math.PI / 2 * -room[dock].truck; world.add(t); return t; });
  truckOut = ship == null || !room[ship].truck ? null : truck(); if (truckOut) { truckOut.rotation.y = Math.PI / 2 * -room[ship].truck; world.add(truckOut); }
  theme();
}
function units3d() {                                                // machines and vehicles: rebuilt when their number changes
  const sig = JSON.stringify([N, G.sv]); if (units3d.sig === sig && mach.length) return; units3d.sig = sig; mach.forEach(a => a && a.forEach(m => world.remove(m.g))); Object.values(cars).forEach(a => a.forEach(c => c && world.remove(c)));
  const here = {}, kind = P.stages.map(s => s.kind === "process" && (s.capacity == null || s.machine) ? machineOf(s) : null), team = (m, s) => { if (s.crew) { m.men = Array.from({ length: Math.min(3, Math.max(1, Math.round(s.crew_n ?? 1))) }, (_, i) => person(m.g, -1 + i * .8, 1.75, "#2f6db5")); } return m; }, gate = (s, k) => ["dock", "tanker"].includes(kind[k]) && room[LI[s.loc]].truck;
  P.stages.forEach((s, k) => { if (kind[k] && !gate(s, k)) here[s.loc] = (here[s.loc] || 0) + (s.servers || 1); }); const used = {}; room.forEach(r => { r.busy = false; });
  mach = P.stages.map((s, k) => {
    if (!kind[k]) return null; const r = room[LI[s.loc]], n = s.servers || 1;
    return Array.from({ length: n }, (_, j) => team(spot(s, k, r, n, j), s));
  });
  function spot(s, k, r, n, j) {
    if (gate(s, k)) { const gap = Math.min(5.2, (r.d - 3) / Math.max(1, n - 1)); return machine(kind[k], r.x + r.truck * (r.w / 2 - 2.9), r.z + (j - (n - 1) / 2) * gap, 1, true); }
    const i = used[s.loc] = (used[s.loc] ?? -1) + 1; if (r.truck) { r.busy = true; return machine(kind[k], r.x - r.truck * (r.w / 2 - 2.3 - 3.6 * i), r.z - r.d / 2 + 2.2, .85); }
    const cols = Math.ceil(here[s.loc] / 2), step = Math.min(4.3, (r.w / 2 - 1.1) / cols); return machine(kind[k], r.x - 1.5 - step * ((i >> 1) + .5), r.z + (here[s.loc] === 1 ? 0 : (i % 2 ? 1 : -1) * r.d * .24), Math.min(1, step / 4.1));
  }
  cars = {}; for (const key in fleet) cars[key] = fleet[key].units.map(() => { const make = VEHICLE[fleet[key].kind]; if (!make) return null; const c = make(); world.add(c); return c; });
}
function machine(kind, x, z, k, gate) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k); const api = MACHINES[kind](g) || {}, paint = (api.paint || []).map(m => [m, m.material]);
  const warn = new THREE.Mesh(GEO.warn || (GEO.warn = new THREE.RingGeometry(2.1, 2.45, 36)), glow(RED)); warn.rotation.x = -Math.PI / 2; warn.position.set(0, .05, -.4); warn.visible = false; g.add(warn);
  cyl(g, .06, 1.6, DARK, -1.95, 0, -1.5); const lm = new THREE.MeshBasicMaterial({ color: GREY }); cyl(g, .26, .6, lm, -1.95, 1.6, -1.5).castShadow = false; world.add(g);
  return { g, lm, warn, spin: api.spin, rest: api.rest, hide: api.hide, color(c) { if (this.c === c) return; this.c = c; paint.forEach(([m, own]) => { m.material = c ? mat(c) : own; }); }, x: x + (gate ? 0 : .5 * k), z: z + (gate ? 0 : 1.7 * k) };
}
function lotMesh(kind, product) {                                    // meshes are reused: only the lots in the plant need one
  const key = kind + "|" + product, a = pool[key] || (pool[key] = { list: [], n: 0 }); let g = a.list[a.n];
  if (!g) { g = new THREE.Group(); LOAD[kind](g, PC[product]); g.ring = new THREE.Mesh(GEO.ring || (GEO.ring = new THREE.RingGeometry(1.05, 1.4, 28)), new THREE.MeshBasicMaterial({ color: RED })); g.ring.rotation.x = -Math.PI / 2; g.ring.position.y = .06; g.add(g.ring); world.add(g); a.list.push(g); }
  a.n++; g.visible = true; return g;
}
function slug(product) { const key = "slug|" + product, a = pool[key] || (pool[key] = { list: [], n: 0 }); let g = a.list[a.n]; if (!g) { g = new THREE.Group(); ball(g, .42, PC[product], 0, 0, 0); world.add(g); a.list.push(g); } a.n++; g.visible = true; return g; }

function home() {
  const a = cam3.aspect, tall = a < 1.2, v = (tall ? new THREE.Vector3(1, 1.15, .32) : new THREE.Vector3(.2, .95, 1)).normalize(), q = new THREE.Vector3(), [hx, hz] = half; c3.target.set(0, 0, 1);
  for (let D = 50; D < 340; D += 3) { cam3.position.copy(v).multiplyScalar(D).add(c3.target); cam3.lookAt(c3.target); cam3.updateMatrixWorld(); if ([-hx, hx].every(x => [-hz, hz].every(z => { q.set(x, 0, z).project(cam3); return Math.abs(q.x) < .97 && q.y > -.95 && q.y < .8; }))) break; }
  c2.target.set(0, 0, 1); cam2.position.set(tall ? .001 : 0, 100, tall ? 1 : 1.001); cam2.zoom = 1; ortho(); c3.update(); c2.update();
}
function ortho() { const w = $("stage").clientWidth, h = $("stage").clientHeight, t = w / h < 1.2, x = half[0] * 2 + 6, z = half[1] * 2 + 14, s = t ? Math.max(z / w, (x + 14) / h) : Math.max(x / w, z / h); cam2.left = -w * s / 2; cam2.right = w * s / 2; cam2.top = h * s / 2; cam2.bottom = -h * s / 2; cam2.updateProjectionMatrix(); }
function follow(id) { sel = id; lotKey = ""; const o = shown.find(o => o.id === id); if (!o || flat) return; const off = cam3.position.clone().sub(c3.target); if (off.length() > 60) off.setLength(48); c3.target.set(o.x, 0, o.z); cam3.position.copy(c3.target).add(off); }
function setFlat(f) { flat = f; c3.enabled = !f; c2.enabled = f; $("v3").setAttribute("aria-pressed", !f); $("v2").setAttribute("aria-pressed", f); }
$("v3").onclick = () => { if (!flat) { sel = null; home(); } setFlat(false); }; $("v2").onclick = () => { if (flat) { sel = null; home(); } setFlat(true); };

const ease = f => f * f * (3 - 2 * f); let moving = false;
function draw(now) {
  const t = T + t0, cnt = room.map(() => ({ q: 0, n: 0, b: 0, r: 0 })), where = {}; let wip = 0, out = 0, lane = 0; moving = false; for (const k in pool) pool[k].n = 0; shown = [];
  // vehicles: loaded trips from the model; the empty trip to the next pick-up is only drawn
  const rolling = Object.keys(fleet).filter(k => VEHICLE[fleet[k].kind]), count = rolling.reduce((a, k) => a + fleet[k].units.length, 0);
  rolling.forEach(key => fleet[key].units.forEach((a, j) => {
    const o = (lane++ - (count - 1) / 2) * 1.05, i = at(a, t), c = a[i], nx = a[i + 1]; let p = [room[0].x + o, aisles[0], 0];
    if (c) { const way = routeOf(c.k); if (t < c.out) { p = along(way, ease(clamp((t - c.s) / (c.e - c.s), 0, 1)), o); if (t < c.e) moving = true; } else { p = along(way, 1, o); if (nx) { const to = roomOf(c.k + 1), nf = roomOf(nx.k - 1), w = Math.min(nx.s - c.out, .15); if (t > nx.s - w && nf !== to) { p = along(route(to, nf), ease(clamp((t - nx.s + w) / w, 0, 1)), o); moving = true; } } } }
    const v = cars[key][j]; v.position.set(p[0], 0, p[1]); v.rotation.y += Math.atan2(Math.sin(p[2] - v.rotation.y), Math.cos(p[2] - v.rotation.y)) * .25; where[key + j] = v;
  }));
  mach.forEach((a, k) => a && a.forEach((m, j) => {
    const c = jobs[k][j][at(jobs[k][j], t)], s = !c || t >= c.out ? null : t >= c.e ? "block" : (c.seg.find(g => t >= g[1] && t < g[2]) || [P.stages[k].crew ? null : "busy"])[0]; m.lm.color.set(s === null ? GREY : s === "block" ? BROWN : LAMP[s]);
    m.warn.visible = s === "repair" && (!play || now % 900 < 600); if (s === "repair") cnt[roomOf(k)].r++; m.color(!c || t >= c.out || s === "setup" ? null : PC[c.b.p]); if (s === "busy") { if (m.spin && play) m.spin(now / 1000); } else if (m.rest) m.rest(); if (m.men) m.men.forEach(p => { p.visible = s !== null && s !== "block"; });
  }));
  vis.forEach(b => {
    const st = state(b, t); if (t >= b.d) out++; if (!st) return; wip++; const { r, s, k, ph } = st, hold = s.kind === "hold"; let x, z, y = .05, ry = 0, hidden = false, g = null;
    if (s.kind === "move" && ph !== "wait") {
      const to = roomOf(k + 1), v = where[resource(s) + r[5]]; cnt[to].n++; if (ph === "block") cnt[to].b++;
      if (v) { ry = v.rotation.y; x = v.position.x + Math.sin(ry) * v.reach; z = v.position.z + Math.cos(ry) * v.reach; y = v.high; }
      else { const p = along(routeOf(k), clamp((t - r[2]) / (r[3] - r[2]), 0, 1), BASE.stages[k].lane || 0); [x, z, ry] = p; if (ph === "proc") moving = true; if (s.vehicle === "pipe") { g = slug(b.p); y = 3.42; } else y = 2.28; }
    } else {
      const ri = s.kind === "move" ? roomOf(k - 1) : roomOf(k), c = cnt[ri], q = room[ri]; c.n++;
      if (mach[k] && r[5] != null && (ph !== "wait" || (mach[k][0].hide && t >= r[6]))) { const m = mach[k][r[5]]; x = m.x; z = m.z; hidden = !!m.hide; if (ph === "block") c.b++; }
      else { const cols = Math.max(1, Math.floor((q.w / 2 - 2.2) / 1.6)), first = q.busy ? q.d / 2 : 1.6, rows = Math.max(1, Math.floor((q.d - first - .4) / 1.75)), i = c.q++, n = cols * rows, a = i % n, side = q.truck === 1 && q.busy ? -1 : 1; x = q.x + side * (2.9 + (a % cols) * 1.6); y = .05 + Math.floor(i / n) * 1.25; z = q.z - q.d / 2 + first + Math.floor(a / cols) * 1.75; }
    }
    shown.push({ id: b.id, x, z }); if (hidden) return; g = g || lotMesh(shape[k], b.p); g.position.set(x, y, z); g.rotation.y = ry;
    if (g.ring) { g.ring.visible = hold && (s.p == null || s.p < 1) || ph === "block" || b.id === sel; g.ring.material.color.set(b.id === sel ? ORANGE : ph === "block" ? BROWN : RED); }
  });
  for (const k in pool) for (let i = pool[k].n; i < pool[k].list.length; i++) pool[k].list[i].visible = false;
  const D = P.stages.findIndex((s, k) => mach[k] && ["dock", "tanker"].includes(machineOf(s))); trucksIn.forEach((tr, j) => { const m = D < 0 ? null : mach[D][j]; if (!m) { tr.visible = false; return; } const r = room[roomOf(D)], a = jobs[D][j], i = at(a, t), c = a[i], n = a[i + 1]; let d = 99; if (c) d = t < c.out ? 0 : (t - c.out) * 80; if (n) d = Math.min(d, (n.s - t) * 80); tr.visible = d < 45; tr.position.set(r.x + r.truck * (r.w / 2 + 3.9 + d), 0, m.g.position.z); });
  if (truckOut) { const S = room[roomOf(P.stages.findIndex(s => s.kind === "wave"))], w = waves.find(x => x > t - .6); let d = 99; if (w != null) d = Math.max(0, t < w ? (w - t - .5) * 80 : (t - w) * 80); truckOut.visible = d < 60; truckOut.position.set(S.x + S.truck * (S.w / 2 + 3.9 + d), 0, S.z); }
  $("clock").textContent = clk(t); if ($("wip").textContent != wip) $("wip").textContent = wip; const ft = out + " salidos desde el día " + (Math.floor(t0 / 24) + 1); if ($("fin").textContent !== ft) $("fin").textContent = ft; if (document.activeElement !== $("tl") || play) $("tl").value = T; $("wipp").style.left = 100 * T / tmax + "%";
  const cam = flat ? cam2 : cam3, ctl = flat ? c2 : c3; if (sel != null) { const o = shown.find(o => o.id === sel); if (o) { const dl = new THREE.Vector3(o.x, 0, o.z).sub(ctl.target); dl.y = 0; dl.multiplyScalar(.12); ctl.target.add(dl); cam.position.add(dl); } }
  ctl.update(); ren.render(scene, cam);
  const W = $("stage").clientWidth, H = $("stage").clientHeight, put = [];
  lab.forEach((l, i) => {
    const c = cnt[i], tx = es(room[i].name) + (c.n ? " · " + c.n : "") + (c.r ? " · avería" : ""); if (l.tx !== tx) { l.e.textContent = l.tx = tx; l.w = l.e.offsetWidth; l.h = l.e.offsetHeight; } l.e.className = c.r ? "block" : c.b || (c.q >= 5 && !room[i].style) ? "full" : ""; const p = l.p.clone().project(cam); let x = (p.x + 1) / 2 * W - l.w / 2, y = (1 - p.y) / 2 * H - l.h; if (Math.abs(p.x) < 1) x = clamp(x, 2, W - l.w - 2);
    for (let n = 0; n < 4; n++) { const h = put.find(q => x < q[0] + q[2] && x + l.w > q[0] && y < q[1] + q[3] && y + l.h > q[1]); if (!h) break; y = h[1] + h[3] + 1; } put.push([x, y, l.w, l.h]); l.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; l.e.style.visibility = Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05 || p.z > 1 ? "hidden" : "visible";
  });
  log(); lotCard(); LIMITS.tick();
}
// Auto speed: slow while something is being moved, fast in between
let last = 0, rate = 1;
function loop(now) {
  const dt = Math.min((now - last) / 1000, .1); last = now;
  if (play) { const v = $("sp").value, want = v === "auto" ? (moving ? slow : slow < .05 ? slow * 6 : 3) : +v; rate = v === "auto" && want > rate ? rate + (want - rate) * Math.min(1, dt * 2.5) : want; let nt = T + dt * rate; if (v === "auto" && !moving) { let s = 1e9; Object.values(fleet).forEach(f => f.units.forEach(a => { const n = a[at(a, T + t0) + 1]; if (n) s = Math.min(s, n.s - t0 - .15); })); if (s > T && nt > s) nt = s + 1e-4; } T = nt > tmax ? 0 : nt; }
  draw(now); requestAnimationFrame(loop);
}
const setPlay = p => { play = p; $("pp").textContent = p ? "Pausa" : "Iniciar"; }; $("pp").onclick = () => setPlay(!play); $("tl").oninput = e => { T = +e.target.value; setPlay(false); };
function texts() { $("name").textContent = title(BASE); $("lesson").textContent = about.lesson || ""; $("lesson").hidden = !about.lesson; $("lotis").textContent = about.lot ? `Un lote es ${about.lot}. ` : ""; $("tl").max = tmax; $("kind").textContent = BASE.mine ? "Es tu planta: los datos son los que tú has puesto. " : "Planta ficticia, datos ilustrativos. "; $("edt").textContent = BASE.mine ? "Seguir editando" : "Editar una copia"; PLANTS.forEach((_, i) => { const b = $("t" + i); if (b) b.setAttribute("aria-pressed", i === N); }); }
function show(i, saved, keep) { choose(i); if (saved) G = { ...clone(DEF), ...saved.G, sv: { ...DEF.sv, ...saved.G.sv }, mod: saved.G.mod || {} }; T = saved ? saved.T : keep ? Math.min(T, tmax) : Math.min(150, tmax / 3); texts(); if (scene) build(); units3d.sig = ""; run(); LAB[keep ? "stale" : "reset"](); form(); if (scene && init.sized && !keep) home(); }
function tabs() {
  $("tabs").innerHTML = PLANTS.map((p, i) => `<button type="button" id="t${i}">${esc(title(p).split(":")[0])}</button>`).join("") + '<button type="button" id="tnew">+ Crear la mía</button><button type="button" id="thist">+ Desde un histórico</button>'; PLANTS.forEach((p, i) => { $("t" + i).onclick = () => { if (i !== N) { show(i); EDIT.close(); $("hist").hidden = true; } }; });
  $("tnew").hidden = PLANTS.some(p => p.mine); $("tnew").onclick = () => { $("hist").hidden = true; EDIT.blank(); }; $("thist").onclick = () => TOOLS.openHist(); texts();
}
// A link can open one factory (#automocion, the first word of its name), an empty plant (#crear) or the log reader (#historico)
const linkName = t => t.split(":")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-");
function linked() {
  const h = location.hash.slice(1), i = PLANTS.findIndex(p => !p.mine && linkName(title(p)) === h), mine = PLANTS.findIndex(p => p.mine);
  if (i > 0) show(i); else if (h === "historico") TOOLS.openHist(); else if (h === "crear") { if (mine < 0) EDIT.blank(); else { show(mine); EDIT.edit(); } }
}
// A button that asks to be pressed twice before it replaces or deletes something
const sure = (b, ask, then) => { if (b.dataset.sure === "1") { b.dataset.sure = ""; b.textContent = b.dataset.was; then(); return; } b.dataset.was = b.textContent; b.dataset.sure = "1"; b.textContent = ask; setTimeout(() => { if (b.dataset.sure === "1") { b.dataset.sure = ""; b.textContent = b.dataset.was; } }, 4000); };
// The panels are in groups, one on screen at a time
function group(g) { document.querySelectorAll(".grp").forEach(d => { d.hidden = d.id !== "g-" + g; }); [...$("nav").children].forEach(b => b.setAttribute("aria-pressed", b.dataset.g === g)); $("intro").hidden = g !== "planta"; group.now = g; dispatchEvent(new Event("resize")); }
$("nav").onclick = e => { const b = e.target.closest("button"); if (!b) return; const stuck = $("nav").getBoundingClientRect().top < 1; group(b.dataset.g); if (b.dataset.g === "planta") { if (stuck) $("intro").scrollIntoView({ block: "start" }); } else if (stuck || $("g-" + b.dataset.g).getBoundingClientRect().top > innerHeight * .5) $("g-" + b.dataset.g).scrollIntoView({ block: "start" }); };
// Everything the panels need from here
const app = { $, esc, es, n1, sign, lead, dlead, hrs, unit, get U() { return U; }, get base() { return base; }, crewOf, clone, clamp, title, params, changed, describe, sure, show, tabs, machines: MACHINES, get G() { return G; }, set G(g) { G = g; }, get DEF() { return DEF; }, get BASE() { return BASE; }, get N() { return N; }, get R() { return R; }, get P() { return P; }, get jobs() { return jobs; }, get T() { return T; }, get t0() { return t0; }, get PC() { return PC; }, get names() { return names; }, get sel() { return sel; }, get still() { return !scene; }, tone: { ...LAMP, pm: "#00b5c8", block: BROWN }, pick(id) { sel = id; lotKey = ""; if (id != null) follow(id); else lotCard(); }, group };
let LAB = { stale() {}, reset() {} }, EDIT = { close() {} }, TOOLS = { changed() {}, openHist() {} }, LIMITS = { changed() {}, tick() {} }, USE = { changed() {} }, ORDER = { changed() {} };
function start(s) {
  LAB = labPanel(app); choose(0); EDIT = editor(app); const mine = (s && s.mine) || EDIT.stored(); if (mine && EDIT.valid(mine)) PLANTS.push(mine); TOOLS = tools(app, LAB, EDIT); LIMITS = limits(app, LAB); USE = usage(app); ORDER = orderPanel(app, LAB, TOOLS);
  const ok = s && s.G && PLANTS[s.i || 0]; if (ok && s.sp) $("sp").value = s.sp; setPlay(play); show(ok ? s.i || 0 : 0, ok ? s : null); tabs(); group(s && $("g-" + s.g) ? s.g : "planta");
  if (!ok) linked();
  try { init(); build(); units3d(); $("msg").remove(); requestAnimationFrame(loop); } catch (e) { console.error(e); scene = null; $("msg").textContent = "Este navegador no ha podido abrir la vista 3D (WebGL). Los indicadores y los cambios de abajo siguen funcionando."; }
}
self.claude?.hot?.snapshot?.(() => ({ i: N, G, T, g: group.now, sp: $("sp").value, mine: PLANTS.find(p => p.mine) || null })); self.claude?.hot?.ready ? self.claude.hot.ready(start) : start(self.claude?.hot?.data);   // only when shown as a Claude artifact; offline it just starts
self.__sim = { get s() { return { jobs, fleet, R, P, G, T, N, shown }; }, set T(v) { T = v; }, follow, run, setPlay, show, units: allUnits };
}
