// Plant editor: the visitor's own plant as a list of steps. app.js calls editor(app).
// It edits the same config that Python reads, so fields that the form does not show (events, breaks, maintenance...) are kept.
function editor(app) {
  const { $, esc, es, clone, clamp, sure } = app, STORE = "linesim-mia"; let steps = [], head = {}, order = "", timer = 0, opened = -1;
  const CAL = { all: [null, 7, "A todas horas"], wk: [[8, 17], 5, "Lunes a viernes, de 8 a 17"], two: [[6, 22], 5, "Lunes a viernes, de 6 a 22"], six: [[6, 22], 6, "Lunes a sábado, de 6 a 22"] };
  const KIND = { process: "Máquina o puesto", wait: "Espera, almacén o tanque", hold: "Control de calidad que retiene", wave: "Salida de camiones" };
  const BY = { forklift: "Carretilla", agv: "AGV", pipe: "Tubería", conveyor: "Cinta", none: "Nada, está al lado" };
  const DRAW = { dock: "Muelle", tanker: "Descarga de cisterna", press: "Prensa", weld: "Robots de soldadura", metrology: "Medición", ecoat: "Pintura y horno", assembly: "Montaje", test: "Banco de prueba", silo: "Silo o tanque", fermenter: "Fermentador", mixer: "Mezclador", pasteuriser: "Pasteurizador", filler: "Llenadora", palletiser: "Paletizador", dispensing: "Pesada", granulator: "Granulador", tablet_press: "Comprimidora", coater: "Bombo de recubrimiento", packaging: "Envasado", lab: "Laboratorio", desk: "Mesa de revisión", generic: "Máquina genérica" };
  const LOADS = { pallet: "Palé", cases: "Palé de cajas", coil: "Bobina", rack: "Contenedor de piezas", ibc: "Depósito de 1.000 litros", tank: "Líquido" };
  const uid = () => "r" + Math.random().toString(36).slice(2, 8), num = x => String(+(+x).toFixed(3)).replace(".", ","), read = t => { t = String(t).trim().replace(",", "."); return t ? (Number.isFinite(+t) ? +t : -1) : NaN; };      // -1 for what is not a number: problem() says so
  // A time is written in hours; under 12 minutes, in minutes or seconds. The visitor can write "4 min", "30 s" or "1,5 h" anywhere
  const span = h => (!(h > 0) || h >= .2 ? num(h || 0) : h * 60 >= 1 ? num(h * 60) + " min" : num(h * 3600) + " s"), hrs = t => { const m = String(t).trim().match(/^([\d.,]+)\s*(h|horas?|m|min|minutos?|s|seg|segundos?)?$/i); return m ? read(m[1]) / (!m[2] || /^h/i.test(m[2]) ? 1 : /^m/i.test(m[2]) ? 60 : 3600) : -1; }, TIMES = ["hours", "changeover", "repair"], timed = h => span(h) + (/[a-z]/.test(span(h)) ? "" : " h");
  const step = (name, kind, o = {}, by = "forklift") => ({ s: { name, kind, loc: uid(), ...o }, by, move: null });

  // ---- config <-> steps
  function open(cfg) {
    const c = clone(cfg); head = c; steps = []; let move = null;
    c.stages.forEach(s => { delete s.lane; if (s.bufferOpt != null) { if (c.bufOn) s.buffer = s.bufferOpt; delete s.bufferOpt; } if (s.kind === "move") move = s; else { s.loc = s.loc || uid(); steps.push({ s, by: move ? move.vehicle || "forklift" : "none", move, pair: steps.length ? steps[steps.length - 1].s.loc + ">" + s.loc : "" }); move = null; } });
    delete c.bufOn; order = signature(); opened = -1;
  }
  const signature = () => steps.map(x => x.s.loc).filter((l, i, a) => l !== a[i - 1]).join();
  function layout() {                                               // rows of rooms, one row to the right and the next one back
    const ids = [...new Set(steps.map(x => x.s.loc))], per = ids.length <= 3 ? ids.length : ids.length <= 10 ? Math.ceil(ids.length / 2) : Math.ceil(ids.length / 3), old = Object.fromEntries((head.layout || []).map(l => [l.id, l]));
    const rooms = ids.map(id => { const here = steps.filter(x => x.s.loc === id), n = here.reduce((a, x) => a + (x.s.kind === "process" ? x.s.servers || 1 : x.s.capacity != null && x.s.machine ? x.s.capacity : 0), 0), w = Math.max(170, 20 * (4.3 * Math.ceil(n / 2) + 1.2)); const store = here.every(x => !["process", "wave"].includes(x.s.kind) && !x.s.machine); return { id, name: old[id] ? old[id].name : here[0].s.name, w: Math.round(Math.min(w, 420)), h: 100, ...(old[id] && old[id].style ? { style: old[id].style } : store ? { style: "store" } : {}) }; });
    for (let r = 0, i = 0; i < rooms.length; r++, i += per) { const row = rooms.slice(i, i + per); if (r % 2) row.reverse(); const full = Math.max(...Array.from({ length: Math.ceil(rooms.length / per) }, (_, k) => rooms.slice(k * per, k * per + per).reduce((a, q) => a + q.w + 40, 0))); let x = r % 2 ? 20 + full - row.reduce((a, q) => a + q.w + 40, 0) : 20; row.forEach(q => { q.x = x; q.y = 20 + r * 170; x += q.w + 40; }); }
    return rooms;
  }
  function config() {
    const c = clone(head), used = new Set(), names = new Set(), unique = n => { let t = n, i = 2; while (names.has(t)) t = `${n} (${i++})`; names.add(t); return t; }, changed = signature() !== order; steps.forEach(x => names.add(x.s.name));
    const poolOf = v => (steps.find(x => x.by === v && x.move && x.move.pool) || { move: { pool: v === "agv" ? "AGV" : "Carretillas" } }).move.pool, size = {}; c.stages = [];
    steps.forEach((x, i) => {
      if (i && x.by !== "none" && steps[i - 1].s.loc !== x.s.loc) {
        const m = x.move && (x.move.vehicle || "forklift") === x.by ? clone(x.move) : { kind: "move", cv: .2, hours: x.by === "pipe" || x.by === "conveyor" ? .3 : .15, servers: 2 }; if (x.by !== "forklift") m.vehicle = x.by; else delete m.vehicle; if (x.by === "pipe" || x.by === "conveyor") delete m.pool; else { m.pool = poolOf(x.by); size[m.pool] = size[m.pool] || head.fleet?.[x.by] || m.servers || 2; m.servers = size[m.pool]; }
        m.name = m.name && x.pair === steps[i - 1].s.loc + ">" + x.s.loc && !used.has(m.name) ? m.name : unique(`${es(steps[i - 1].s.name)} a ${low(es(x.s.name))}`); used.add(m.name); c.stages.push(m);
      }
      c.stages.push(clone(x.s));
    });
    delete c.fleet; if (changed || !head.layout || steps.some(x => !head.layout.some(l => l.id === x.s.loc))) c.layout = layout(); if (c.fefo && ![c.fefo.release, c.fefo.pick].every(n => names.has(n))) delete c.fefo; c.mine = true; return c;
  }
  const low = s => s[0].toLowerCase() + s.slice(1);
  // Problems in words, or "" when the plant can run
  function problem(c) {
    if (!c || !Array.isArray(c.stages) || !c.stages.length) return "La planta necesita al menos un paso."; if (!Array.isArray(c.products) || !c.products.length) return "Escribe al menos un producto."; if (!(c.release_every > 0)) return "Indica cada cuántas horas entra un lote.";
    if (!(c.horizon > c.warmup && c.warmup >= 0)) return "La duración de la simulación no es válida.";
    const seen = new Set(); const lots = c.arrivals ? c.arrivals.length : c.horizon * releaseRate(c), names = Object.keys(c.crews || {}); if (lots > 40000 || lots * c.stages.length > 120000) return "Entran demasiados lotes para simularlos aquí. Agrupa más unidades en cada lote.";
    for (const s of c.stages) {
      const n = es(s.name || ""); if (!s.name) return "Hay un paso sin nombre."; if (seen.has(s.name)) return `Hay dos pasos que se llaman «${n}».`; seen.add(s.name);
      if (!["process", "move", "wait", "hold", "wave"].includes(s.kind)) return `${n}: tipo de paso desconocido.`; if (s.kind !== "wave" && !(s.hours >= 0)) return `${n}: faltan las horas.`; if (s.kind === "process" && !((s.servers ?? 1) >= 1 && (s.servers ?? 1) <= 12)) return `${n}: pon entre 1 y 12 máquinas.`; if (s.capacity != null && !(s.capacity >= 1 && s.capacity <= 60)) return `${n}: pon entre 1 y 60 huecos.`;
      for (const k of ["breakdown_p", "p", "reject_p"]) if (s[k] != null && !(s[k] >= 0 && s[k] <= 1)) return `${n}: los porcentajes van de 0 a 100.`; for (const k of ["changeover", "repair", "cv"]) if (s[k] != null && !(s[k] >= 0)) return `${n}: hay un número que no es válido.`; if (s.kind === "wave" && !(Array.isArray(s.waves) && s.waves.length && s.waves.every(h => h >= 0 && h < 24))) return `${n}: escribe las horas de salida, por ejemplo 8, 16.`;
      if (s.crew != null && !names.includes(s.crew)) return `${n}: no existe el grupo de personas «${s.crew}».`; if (s.crew && !(s.crew_n == null || (s.crew_n > 0 && s.crew_n <= 20))) return `${n}: pon entre 0,1 y 20 personas por máquina.`; if (s.crew && !(c.crews[s.crew].shifts || []).some(x => x[2] >= (s.crew_n ?? 1))) return `${n}: necesita ${num(s.crew_n ?? 1)} personas a la vez y ningún turno de «${es(s.crew)}» las tiene.`;
      if (s.kind !== "move" && c.layout && !c.layout.some(l => l.id === s.loc)) return `${n}: falta su sala en el plano.`;
    }
    if (c.stages[0].kind === "move" || c.stages.some((s, i) => s.kind === "move" && (!c.stages[i + 1] || c.stages[i + 1].kind === "move"))) return "Un transporte necesita un paso antes y otro después.";
    try { const t = clone(c); t.horizon = Math.min(c.horizon, c.warmup + 72); const r = simulate(t); if (!r.batches.every(b => Number.isFinite(b.d))) return "Con estos datos los lotes no llegan al final."; } catch (e) { return "Estos datos no se pueden simular: " + e.message; } return "";
  }

  // ---- form
  const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(Array.isArray(t) ? t[2] : t)}</option>`).join(""), field = (i, k, label, v, hint = "") => `<label>${label}<input id="e${i}${k}" data-i="${i}" data-k="${k}" inputmode="decimal" autocomplete="off" value="${esc(v)}"${hint ? ` placeholder="${hint}"` : ""}></label>`;
  const pick = (i, k, label, o, v) => `<label>${label}<select id="e${i}${k}" data-i="${i}" data-k="${k}">${opts(o, v)}</select></label>`;
  const calOf = s => Object.keys(CAL).find(k => JSON.stringify(CAL[k][0]) === JSON.stringify(s.window || null) && CAL[k][1] === (s.workdays ?? 7)), pct = x => num(100 * (x || 0)), cvOf = s => { const v = s.cv ?? .1; return v <= .12 ? "low" : v <= .3 ? "mid" : "high"; };
  const brief = s => s.kind === "process" ? `${s.servers || 1} × ${timed(s.hours)}${s.crew ? `, ${num(s.crew_n ?? 1)} de ${es(s.crew)}` : ""}` : s.kind === "wait" ? `${timed(s.hours)}${s.capacity ? `, ${s.capacity} huecos` : ""}` : s.kind === "hold" ? `${pct(s.p ?? 1)} % de los lotes, ${timed(s.hours)}` : `a las ${s.waves.join(", ")}`;
  function card(x, i) {
    const s = x.s, cal = calOf(s), calendar = pick(i, "cal", "Horario", cal ? CAL : { own: "El que ya tiene", ...CAL }, cal || "own"), spread = pick(i, "var", "Variación del tiempo", { low: "Baja", mid: "Media", high: "Alta" }, cvOf(s)); let f = "";
    if (s.kind === "process") f = field(i, "servers", "Máquinas", s.servers || 1) + field(i, "hours", "Horas por lote", span(s.hours), "1,5 o 20 min") + field(i, "changeover", "Cambio de producto (h)", span(s.changeover || 0)) + field(i, "breakdown_p", "Lotes con avería (%)", pct(s.breakdown_p)) + field(i, "repair", "Reparación (h)", span(s.repair || 0)) + spread + calendar + pick(i, "crew", "Quién lo lleva", { "": "Nadie en concreto", ...Object.fromEntries(Object.keys(head.crews || {}).map(c => [c, es(c)])), "+": "Un grupo nuevo…" }, s.crew || "") + (s.crew ? field(i, "crew_n", "Personas por máquina", num(s.crew_n ?? 1), "0,5 si lleva dos") : "") + pick(i, "machine", "Dibujo", DRAW, s.machine || machineOf(s));
    if (s.kind === "wait") f = field(i, "hours", "Horas", span(s.hours)) + field(i, "capacity", "Huecos o tanques", s.capacity || "", "sin límite") + spread + pick(i, "machine", "Dibujo", { "": "Estantería", silo: "Silo o tanque", fermenter: "Fermentador" }, s.machine || "");
    if (s.kind === "hold") f = field(i, "p", "Lotes que se retienen (%)", pct(s.p ?? 1)) + field(i, "hours", "Horas", span(s.hours)) + field(i, "reject_p", "De ellos, se rechazan (%)", pct(s.reject_p)) + calendar;
    if (s.kind === "wave") f = field(i, "waves", "Horas de salida", s.waves.join(", "), "8, 16");
    return `<details class="st" data-n="${i}"${i === opened ? " open" : ""}><summary><b>${i + 1}. ${esc(es(s.name))}</b><span>${esc(brief(s))}</span></summary><div class="fs"><label class="wide">Nombre<input id="e${i}name" data-i="${i}" data-k="name" value="${esc(es(s.name))}"></label>${pick(i, "kind", "Qué es", KIND, s.kind)}${i ? pick(i, "by", "Cómo llega el lote", BY, steps[i - 1].s.loc === s.loc ? "none" : x.by) : ""}${f}${s.kind === "wave" ? "" : pick(i, "load", "Aspecto del lote", { "": "Como antes", ...LOADS }, s.load || "")}</div><div class="mv"><button type="button" data-a="up" data-n="${i}"${i ? "" : " disabled"}>Subir</button><button type="button" data-a="down" data-n="${i}"${i < steps.length - 1 ? "" : " disabled"}>Bajar</button><button type="button" data-a="add" data-n="${i}">Añadir detrás</button><button type="button" data-a="del" data-n="${i}"${steps.length > 1 ? "" : " disabled"}>Quitar</button></div></details>`;
  }
  function draw() {
    $("eTitle").value = head.about?.es?.title || head.about?.title || ""; $("eProducts").value = head.products.map(p => es(p)).join(", "); $("eEvery").value = span(head.release_every); const f = steps.find(x => x.move && x.by === "forklift"); $("eFleet").value = f ? f.move.servers || 2 : head.fleet?.forklift || 2;
    const cal = head.arrivals ? "list" : Object.keys(CAL).find(k => JSON.stringify(CAL[k][0]) === JSON.stringify(head.release?.window || null) && CAL[k][1] === (head.release?.workdays ?? 7) && !(head.release?.breaks || []).length); $("eEnter").innerHTML = opts(cal === "list" ? { list: "Según una lista de lotes", ...CAL } : cal ? CAL : { own: "El horario que ya tiene", ...CAL }, cal || "own");
    $("eSteps").innerHTML = steps.map(card).join("") + people();
  }
  // People: groups with so many in each of three shifts. Other shifts (from a file) are kept until the visitor changes them
  const SHIFT = [[6, 14, "Mañana, de 6 a 14"], [14, 22, "Tarde, de 14 a 22"], [22, 6, "Noche, de 22 a 6"]]; let peopleOpen = false;
  function newCrew() { head.crews = head.crews || {}; let t = "Operarios", i = 2; while (t in head.crews) t = `Operarios ${i++}`; head.crews[t] = { shifts: [[6, 14, 2], [14, 22, 2]], workdays: 5 }; return t; }
  function people() {
    const list = Object.entries(head.crews || {}), box = (c, k, label, v) => `<label>${label}<input data-c="${esc(c)}" data-k="${k}" autocomplete="off"${k === "name" ? "" : ' inputmode="numeric"'} value="${esc(v)}"></label>`;
    return `<details class="st" id="ePeople"${peopleOpen ? " open" : ""}><summary><b>Personas</b><span>${list.length ? esc(list.map(([c]) => es(c)).join(", ")) : "sin grupos: las máquinas no esperan a nadie"}</span></summary>${list.map(([c, d]) => { const own = d.shifts.some(([a, b]) => !SHIFT.some(x => x[0] === a && x[1] === b)); return `<div class="fs"><label class="wide">Grupo<input data-c="${esc(c)}" data-k="name" autocomplete="off" value="${esc(es(c))}"></label>${own ? `<p class="wide">Turnos propios: ${d.shifts.map(([a, b, n]) => `${n} de ${num(a)} a ${num(b)}`).join("; ")}. Si escribes abajo, se sustituyen.</p>` : ""}${SHIFT.map(([a, b, t], j) => box(c, j, t, (d.shifts.find(x => x[0] === a && x[1] === b) || [0, 0, own ? "" : 0])[2])).join("")}<label>Días<select data-c="${esc(c)}" data-k="days">${opts({ 5: "Lunes a viernes", 6: "Lunes a sábado", 7: "Todos" }, String(d.workdays ?? 7))}</select></label></div><div class="mv"><button type="button" class="quiet" data-drop="${esc(c)}">Quitar este grupo</button></div>`; }).join("")}<div class="mv"><button type="button" data-a="crew">Añadir un grupo</button></div></details>`;
  }
  function touchPeople(e) {
    const { c, k } = e.target.dataset, v = e.target.value.trim(), d = head.crews[c]; peopleOpen = true;
    if (k === "name") { if (v && !(v in head.crews) && !steps.some(x => x.s.name === v)) { const all = head.crews; head.crews = {}; for (const n in all) head.crews[n === c ? v : n] = all[n]; steps.forEach(x => { if (x.s.crew === c) x.s.crew = v; }); } touch(true); return; }
    if (k === "days") d.workdays = +v; else { const [a, b] = SHIFT[+k], n = Math.max(0, Math.min(99, Math.round(read(v)) || 0)), rest = d.shifts.filter(x => SHIFT.some(y => y[0] === x[0] && y[1] === x[1]) && x[0] !== a); d.shifts = [...rest, ...(n ? [[a, b, n]] : [])].sort((x, y) => x[0] - y[0]); }
    touch(true);
  }
  function touch(redraw) { if (redraw) draw(); clearTimeout(timer); timer = setTimeout(apply, redraw ? 0 : 350); }
  function apply() {
    const c = config(), why = problem(c); $("eMsg").textContent = why || "Guardada en este navegador."; $("eMsg").className = why ? "bad" : ""; if (why) return false;
    const i = PLANTS.findIndex(p => p.mine), at = i < 0 ? PLANTS.push(c) - 1 : i; PLANTS[at] = c; app.show(at, null, true); app.tabs(); store(c); return true;
  }
  function store(c) { try { localStorage.setItem(STORE, JSON.stringify(c)); } catch { $("eMsg").textContent = "Este navegador no la puede guardar: copia el archivo antes de salir."; } }
  function stored() { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } }
  function show(i) { $("edit").hidden = false; draw(); $("eMsg").textContent = ""; $("edit").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); if (i != null) opened = i; }

  $("eSteps").addEventListener("toggle", e => { if (e.target.id === "ePeople") { peopleOpen = e.target.open; return; } const n = +e.target.dataset.n; if (e.target.open) { opened = n; document.querySelectorAll("#eSteps details[data-n][open]").forEach(d => { if (d !== e.target) d.open = false; }); } else if (opened === n) opened = -1; }, true);
  $("eSteps").addEventListener("change", e => {
    if (e.target.dataset.c != null) { touchPeople(e); return; } const { i, k } = e.target.dataset, v = e.target.value, x = steps[i]; if (!x) return; const s = x.s;
    if (k === "name") { rename(s.name, v.trim()); s.name = v.trim(); touch(true); return; }
    if (k === "kind") { const keep = { name: s.name, loc: s.loc }; x.s = { ...keep, ...({ process: { kind: "process", servers: 1, hours: s.hours || 1, cv: .1 }, wait: { kind: "wait", hours: s.hours || 4, cv: .2 }, hold: { kind: "hold", p: .05, hours: 12, cv: .3, reject_p: .1 }, wave: { kind: "wave", waves: [8, 16] } })[v] }; touch(true); return; }
    if (k === "by") { x.by = v; if (steps[i - 1].s.loc === s.loc && v !== "none") s.loc = uid(); touch(true); return; }
    if (k === "cal") { if (v !== "own") { if (CAL[v][0]) s.window = CAL[v][0].slice(); else delete s.window; s.workdays = CAL[v][1]; } } else if (k === "var") s.cv = { low: .1, mid: .25, high: .5 }[v]; else if (k === "machine" || k === "load") { if (v) s[k] = v; else delete s[k]; }
    else if (k === "waves") s.waves = v.split(/[;,\s]+/).filter(Boolean).map(read).sort((a, b) => a - b); else if (k === "capacity") { if (read(v) > 0) s.capacity = Math.round(read(v)); else { delete s.capacity; delete s.machine; } } else if (k === "servers") s.servers = Math.round(read(v)); else if (k === "crew") { if (v === "+") { s.crew = newCrew(); peopleOpen = true; } else if (v) s.crew = v; else { delete s.crew; delete s.crew_n; } touch(true); return; } else if (k === "crew_n") s.crew_n = read(v); else s[k] = !v.trim() && k !== "hours" ? 0 : TIMES.includes(k) ? hrs(v) : read(v) / 100;
    touch(k === "capacity"); const sum = e.target.closest("details").querySelector("summary span"); if (sum) sum.textContent = brief(s);
  });
  function rename(a, b) { const n = head.about?.es?.names; if (n && n[a]) delete n[a]; (head.layout || []).forEach(l => { if (l.name === a) l.name = b; }); if (head.fefo) for (const k of ["release", "pick"]) if (head.fefo[k] === a) head.fefo[k] = b; }
  $("eSteps").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const n = +b.dataset.n, a = b.dataset.a; if (a === "crew") { newCrew(); peopleOpen = true; touch(true); return; } if (b.dataset.drop != null) { const c = b.dataset.drop; delete head.crews[c]; if (!Object.keys(head.crews).length) delete head.crews; steps.forEach(x => { if (x.s.crew === c) { delete x.s.crew; delete x.s.crew_n; } }); touch(true); return; } if (a === "del") { steps.splice(n, 1); opened = -1; }
    if (a === "up" || a === "down") { const m = n + (a === "up" ? -1 : 1); [steps[n], steps[m]] = [steps[m], steps[n]]; opened = m; if (steps[0].by !== "none" && !steps[1].move) steps[1].by = steps[0].by; }
    if (a === "add") { let t = "Paso nuevo", i = 2; while (steps.some(x => x.s.name === t)) t = `Paso nuevo ${i++}`; steps.splice(n + 1, 0, step(t, "process", { servers: 1, hours: 1, cv: .1, machine: "generic" })); opened = n + 1; } touch(true);
  });
  const setHead = () => {
    const names = $("eProducts").value.split(",").map(t => t.trim()).filter(Boolean), was = head.products.map(p => es(p)); if (names.join() !== was.join()) { head.products = [...new Set(names)]; if (head.hours_factor || (head.due_h && typeof head.due_h === "object")) { delete head.hours_factor; delete head.due_h; if (["edd", "spt", "cr"].includes(head.dispatch)) delete head.dispatch; } }
    head.release_every = hrs($("eEvery").value); { const v = $("eEnter").value; if (v === "all") delete head.release; else if (v !== "own") head.release = { window: CAL[v][0].slice(), workdays: CAL[v][1] }; if (head.arrivals && v !== "list") delete head.arrivals; } head.about = head.about || {}; head.about.title = $("eTitle").value.trim() || "Mi fábrica"; head.about.es = { ...(head.about.es || {}), title: head.about.title }; const n = Math.round(clamp(read($("eFleet").value) || 1, 1, 12)); head.fleet = { ...(head.fleet || {}), forklift: n }; steps.forEach(x => { if (x.move && x.by === "forklift") x.move.servers = n; }); touch();
  };
  for (const id of ["eTitle", "eProducts", "eEvery", "eEnter", "eFleet"]) $(id).onchange = setHead;

  // ---- start, copy, load
  function blank() {
    open({ about: { title: "Mi fábrica", es: { title: "Mi fábrica" } }, products: ["Producto A", "Producto B"], release_every: 4, horizon: 1176, warmup: 168, seed: 1, m_per_px: .3, speed_kmh: 7, handling_min: 4, stages: [] });
    steps = [step("Recepción", "process", { servers: 1, hours: 1, cv: .2, machine: "dock" }, "none"), step("Almacén de entrada", "wait", { hours: 8, cv: .3 }), step("Fabricación", "process", { servers: 1, hours: 3, cv: .1, changeover: .5, breakdown_p: .05, repair: 2, machine: "generic" }), step("Envasado", "process", { servers: 1, hours: 2.5, cv: .1, changeover: .5, machine: "palletiser", load: "cases" }), step("Expedición", "wave", { waves: [8, 16] })]; opened = 2; show(2); touch(true);
  }
  function copy() {                                                  // a copy of the plant on screen: its texts about the fictitious plant do not apply to the visitor's
    const c = clone(app.BASE); if (!c.mine) { const t = "Mi planta: " + app.title(c).split(":").pop().trim(); c.about = { ...(c.about || {}), title: t, es: { ...(c.about?.es || {}), title: t } }; delete c.about.lesson; delete c.about.es.lesson; delete c.about.challenge; } open(c); show(); touch(true);
  }
  const clean = () => { const c = config(); delete c.mine; c.note = c.note && !c.note.startsWith("FICT") ? c.note : "Planta creada con el editor de line-sim. Datos introducidos por el usuario."; return JSON.stringify(c, null, 1); };
  $("edt").onclick = () => { $("hist").hidden = true; if (!app.BASE.mine && PLANTS.some(p => p.mine)) sure($("edt"), "Sustituye a la tuya: pulsa otra vez", copy); else copy(); }; $("eClose").onclick = () => { $("edit").hidden = true; };
  $("eCopy").onclick = async () => { const t = clean(); $("eJson").value = t; $("eIo").open = true; try { await navigator.clipboard.writeText(t); $("eMsg").textContent = "Archivo copiado. Guárdalo como mi_planta.json."; } catch { $("eJson").select(); $("eMsg").textContent = "Copia el texto del recuadro de abajo."; } $("eMsg").className = ""; };
  function load(text) {
    let c; try { c = JSON.parse(text); } catch { $("eMsg").textContent = "Ese texto no es un archivo de planta: no es JSON válido."; $("eMsg").className = "bad"; return; }
    if (!c || !Array.isArray(c.stages)) { $("eMsg").textContent = "A ese archivo le falta la lista de pasos (stages)."; $("eMsg").className = "bad"; return; }
    const why = adopt(c); $("eMsg").textContent = why || "Planta cargada."; $("eMsg").className = why ? "bad" : "";
  }
  function adopt(c) {                                               // makes this config the visitor's plant; the reason in words when it cannot
    c = { horizon: 2016, warmup: 336, seed: 1, ...c }; if (!Array.isArray(c.products)) c.products = []; const before = [head, steps, order]; try { open(c); draw(); if (!apply()) throw 0; return ""; } catch (e) { const why = e ? "Ese archivo no se puede leer como planta." : $("eMsg").textContent; [head, steps, order] = before; if (head.products) draw(); return why; }
  }
  $("eLoad").onclick = () => load($("eJson").value); $("eFile").onchange = async e => { const f = e.target.files[0]; if (f) { const t = await f.text(); $("eJson").value = t; load(t); e.target.value = ""; } };
  $("eDrop").onclick = () => sure($("eDrop"), "Pulsa otra vez para borrarla", () => { try { localStorage.removeItem(STORE); } catch { /* nothing stored */ } const i = PLANTS.findIndex(p => p.mine); if (i >= 0) PLANTS.splice(i, 1); $("edit").hidden = true; app.show(0); app.tabs(); });
  $("eForm").onsubmit = e => e.preventDefault();
  return { blank, stored, adopt, edit() { if (app.BASE.mine) { if (!steps.length) open(app.BASE); show(); } }, valid: c => { try { return !problem(c); } catch { return false; } }, close() { $("edit").hidden = true; }, clean };
}
