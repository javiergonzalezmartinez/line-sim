// The list of orders: which ones will be late. ORDERS is the same method as plantsim/orders.py, where it is explained; tests/engine.test.js compares both.
const ORDERS = (() => {
  if (typeof require === "function" && typeof releaseCalendar === "undefined") Object.assign(globalThis, require("../engine.js"));      // in Node; in the page both are already there
  const log = typeof LOTLOG === "undefined" ? require("./lotlog.js") : LOTLOG, fail = t => { throw new Error(t); }, plain = t => t.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const COLUMNS = { order: ["order", "pedido", "orden", "of", "referencia", "id"], product: ["product", "producto", "material", "sku", "articulo"], lots: ["lots", "lotes"], units: ["units", "unidades", "cantidad", "quantity", "qty", "uds"], due: ["due", "entrega", "vencimiento", "vence", "compromiso", "deadline", "delivery"], release: ["release", "lanzamiento", "disponible", "entrada", "start", "inicio"] };
  function columns(header) {
    const words = header.map(h => plain(h).split(/[^\p{L}\p{N}]+/u)), taken = new Set(), out = {};
    for (const k in COLUMNS) { out[k] = -1; for (const a of COLUMNS[k]) { const i = words.findIndex((w, i) => !taken.has(i) && w.includes(a) && !w.includes("hora") && !w.includes("time")); if (i >= 0) { out[k] = i; taken.add(i); break; } } } return out;
  }
  const header = rows => rows.slice(0, 15).findIndex(r => { const at = columns(r); return at.order >= 0 && at.due >= 0; }), DAY = /^\d{4}-\d\d-\d\d$/;
  function read(text) {                                              // [{order, product, lots, units, due, release}], null for what is not given
    text = text.replace(/^\ufeff/, ""); const rows = log.cells(text, log.separator(text)), h = header(rows); if (h < 0) fail("La lista necesita al menos dos columnas con su título: pedido y entrega. Si puedes, también producto y lotes o unidades."); const at = columns(rows[h]), out = [];
    rows.slice(h + 1).forEach((r, i) => {
      const n = i + h + 2; if (!r.some(c => c.trim())) return; const get = k => (at[k] >= 0 ? (r[at[k]] || "").trim() : ""), amount = k => { const t = get(k); if (!t) return null; const v = +t.replace(",", "."); if (!(v > 0)) fail(`Fila ${n}: «${t}» no es una cantidad.`); return v; };
      const when = (k, end) => { const t = get(k); let v = log.time(t); if (Number.isNaN(v)) { v = log.time(t + " 00:00"); if (end) v += 24; } else if (end && DAY.test(t)) v += 24; if (!t || Number.isNaN(v)) fail(`Fila ${n}: «${t}» no es una fecha. Sirve 15/03/2027 o 15/03/2027 14:00.`); return v; };
      const e = { order: get("order"), product: get("product") || null, lots: amount("lots"), units: amount("units"), due: when("due", true), release: get("release") ? when("release") : null }; if (!e.order) fail(`Fila ${n}: falta el nombre del pedido.`); out.push(e);
    });
    if (!out.length) fail("La lista no tiene pedidos."); return out;
  }
  async function book(bytes) { const all = await log.sheets(bytes), rows = all.find(r => header(r) >= 0) || all[0] || []; return rows.map(r => r.map(log.cell).join(";")).join("\n"); }
  function lotsOf(e, P) { const per = P.about?.units_per_lot; return Math.max(1, Math.ceil(e.lots != null ? e.lots : e.units != null && per ? e.units / per : e.units || 1)); }
  // {P with the arrivals, owner: order of each lot, first: index of the first lot of an order, shift}: simulated hour = hour of the calendar + shift
  function plan(P, orders, start, full = true, how = "list") {
    const hour = ((start % 168) + 168) % 168, t0 = full ? Math.ceil(P.warmup / 168) * 168 + hour : hour, shift = t0 - start; let lots = [];
    if (full) { const usual = { ...P, horizon: t0 + P.release_every }; delete usual.arrivals; lots = releases(usual).filter(x => x[0] < t0).map(([t, p]) => [t, p, t, -1]); }
    const queue = orders.map((_, i) => i), next = rhythm(P, t0); if (how !== "list") queue.sort((a, b) => orders[a].due - orders[b].due); let n = 0;
    for (const i of queue) for (let k = lotsOf(orders[i], P); k > 0; k--, n++) { const e = orders[i], t = e.release != null ? Math.max(t0, e.release + shift) : next(); lots.push([t, e.product || P.products[n % P.products.length], e.due + shift, i]); }
    lots.sort((a, b) => a[0] - b[0]); const q = { ...P, arrivals: lots.map(x => x.slice(0, 3)), horizon: Math.max(lots[lots.length - 1][0], P.warmup) + 168, ...(how === "list" ? {} : { dispatch: how === "due" ? "edd" : "same_product_first" }) };
    return { P: q, owner: lots.map(x => x[3]), first: lots.findIndex(x => x[3] >= 0), shift };
  }
  const ways = (P, orders) => (new Set([...P.products, ...orders.map(e => e.product).filter(Boolean)]).size > 1 && P.stages.some(s => s.changeover > 0) ? ["list", "due", "group"] : ["list", "due"]);
  // runs[seed] = [[hour when the lot leaves, 1 if rejected], ...] of the lots of the orders
  function rows(P, orders, pl, runs) {
    const n = runs.length, owner = pl.owner.slice(pl.first), ready = orders.map(() => []), bad = orders.map(() => 0);
    for (const r of runs) { const last = orders.map(() => 0), lost = new Set(); r.forEach(([d, rej], k) => { const i = owner[k]; last[i] = Math.max(last[i], d - pl.shift); if (rej) lost.add(i); }); last.forEach((t, i) => ready[i].push(t)); lost.forEach(i => { bad[i]++; }); }
    return orders.map((e, i) => { const xs = ready[i].sort((a, b) => a - b), late = xs.filter(x => x > e.due + 1e-9).length / n, m = n >> 1; return { order: e.order, product: e.product || "", lots: lotsOf(e, P), due: e.due, p50: n % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2, p90: xs[Math.min(n - 1, Math.floor(.9 * n))], late, rejected: bad[i] / n, state: late < .1 ? "on time" : late > .5 ? "late" : "at risk" }; });
  }
  const total = rs => ({ late: rs.reduce((a, r) => a + r.late, 0), worst: Math.max(0, ...rs.map(r => r.p50 - r.due)) });
  // The fewest late orders; among plans within half an order of that, the one with the smallest worst delay
  const best = plans => { const few = Math.min(...plans.map(p => p.late)) + .5; return plans.map((p, i) => [p.worst, i, p.late]).filter(x => x[2] <= few).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][1]; };
  return { read, book, lotsOf, plan, ways, rows, total, best };
})();
if (typeof module !== "undefined") module.exports = ORDERS;

// The panel. app.js calls orderPanel(app, LAB, TOOLS).
function orderPanel(app, LAB, TOOLS) {
  const { $, esc, es, clone } = app, N = 20, T0 = Date.UTC(2024, 0, 1), say = TOOLS.say; let me = 0, shown = null;
  const NAME = { list: "Como está en la lista", due: "Primero lo que vence antes", group: "Juntando el mismo producto" }, STATE = { "on time": ["a tiempo", "#1b7a43"], "at risk": ["en riesgo", "#8a6100"], late: ["tarde", "#b3261e"] };
  const date = h => new Date(T0 + h * 3600000), pad = x => String(x).padStart(2, "0"), MONTH = "ene feb mar abr may jun jul ago sep oct nov dic".split(" "), WEEK = "dom lun mar mié jue vie sáb".split(" "), day = h => { const d = date(Math.round(h * 60) / 60); return `${WEEK[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; }, stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  const days = h => (h < 36 ? `${Math.round(h)} horas` : `${app.n1(h / 24)} días`), hoursOf = v => { const m = v.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/); return m ? (Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) - T0) / 3600000 : NaN; };
  $("oFrom").value = stamp(new Date());
  // The names of the products as the visitor reads them, or as they are in the file of the plant
  function known(orders, P) { const list = [...new Set(P.products)], key = t => t.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), find = new Map(list.flatMap(p => [[key(es(p)), p], [key(p), p]])), odd = new Set(); const out = orders.map(e => { if (!e.product) return e; const p = find.get(key(e.product)); if (!p) odd.add(e.product); return { ...e, product: p || e.product }; }); return { out, odd: [...odd] }; }

  async function go() {
    const run = ++me; shown = null; $("oOut").innerHTML = ""; let list; const text = $("oText").value; if (!text.trim()) { say("oMsg", "Elige un archivo o pega la lista.", true); return; } const start = hoursOf($("oFrom").value); if (Number.isNaN(start)) { say("oMsg", "Pon la fecha y la hora desde la que cuentas.", true); return; }
    try { list = ORDERS.read(text); } catch (e) { say("oMsg", e.message, true); return; }
    const P = app.params(app.G), { out: orders, odd } = known(list, P); if (odd.length && P.hours_factor) { say("oMsg", `Esta planta no conoce ${odd.slice(0, 4).join(", ")}. Sus productos son: ${[...new Set(P.products)].map(p => es(p)).join(", ")}.`, true); return; }
    const lots = orders.reduce((a, e) => a + ORDERS.lotsOf(e, P), 0); if (lots > 3000) { say("oMsg", `Son ${lots.toLocaleString("es-ES")} lotes: demasiados para simularlos aquí. Quita pedidos lejanos.`, true); return; }
    const full = $("oFull").checked, how = ORDERS.ways(P, orders), plans = how.map(h => ORDERS.plan(P, orders, start, full, h)); $("oGo").disabled = true; say("oMsg", "Preparando…");
    try {
      const res = []; for (let i = 0; i < plans.length; i++) { const r = await LAB.simulateAll([plans[i].P], () => run === me, (a, b) => say("oMsg", `${i * N + a} de ${plans.length * N} simulaciones`), { n: N, want: { done: plans[i].first } }); if (!r) return; res.push(r[0].map(x => x[3])); }
      const all = plans.map((pl, i) => { const rows = ORDERS.rows(P, orders, pl, res[i]); return { how: how[i], rows, ...ORDERS.total(rows) }; }); shown = { plans: all, best: ORDERS.best(all), at: 0, lots, start, odd, past: orders.filter(e => e.due <= start).length }; shown.at = shown.best; say("oMsg", ""); draw();
    } catch (e) { console.error(e); say("oMsg", "No he podido terminar las simulaciones. Vuelve a intentarlo.", true); } finally { if (run === me) $("oGo").disabled = false; }
  }
  const count = (p, s) => p.rows.filter(r => r.state === s).length;
  function draw() {
    const { plans, best, at } = shown, p = plans[at], n = p.rows.length, line = (q, i) => `<li><div><b>${NAME[q.how]}</b><div class="steps">${Object.keys(STATE).map(s => `<i style="width:${100 * count(q, s) / n}%;background:${STATE[s][1]}"></i>`).join("")}</div><span>${count(q, "on time")} a tiempo, ${count(q, "at risk")} en riesgo, ${count(q, "late")} tarde. ${q.worst > .5 ? `El peor, ${days(q.worst)} tarde.` : "Ninguno sale tarde."}</span>${i === best && plans.length > 1 ? '<span class="eur">Es la que menos retrasa.</span>' : ""}</div><div class="act"><button type="button" data-p="${i}" aria-pressed="${i === at}">Ver</button></div></li>`;
    const lost = p.rows.filter(r => r.rejected >= .05), order = [...p.rows].sort((a, b) => a.due - b.due), row = r => `<li><b>${esc(r.order)}</b><em style="background:${STATE[r.state][1]}">${STATE[r.state][0]}</em><span>${r.product ? esc(es(r.product)) + ", " : ""}${r.lots} ${r.lots === 1 ? "lote" : "lotes"}. Vence ${day(r.due)}</span><span>Listo ${day(r.p50)}</span><span>Con mala suerte, ${day(r.p90)}</span></li>`, more = [shown.odd.length ? `Estos productos no están en la planta y los trato como los demás: ${shown.odd.slice(0, 5).join(", ")}.` : "", shown.past ? `${shown.past} ${shown.past === 1 ? "pedido vence" : "pedidos vencen"} antes de la fecha de inicio.` : "", lost.length ? `Pueden perder un lote por calidad, y habría que repetirlo: ${lost.slice(0, 6).map(r => r.order).join(", ")}${lost.length > 6 ? ` y ${lost.length - 6} más` : ""}.` : ""].filter(Boolean);
    $("oOut").innerHTML = `<h3>Tres formas de lanzarlos</h3><ul class="plain rows">${plans.map(line).join("")}</ul>`.replace("Tres formas", plans.length === 3 ? "Tres formas" : "Dos formas") + `<h3>${NAME[p.how]}</h3><ul class="plain orders">${order.slice(0, 10).map(row).join("")}</ul>${order.length > 10 ? `<details><summary>Los otros ${order.length - 10}</summary><ul class="plain orders">${order.slice(10).map(row).join("")}</ul></details>` : ""}`
      + (more.length ? `<ul class="dots">${more.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "") + `<div class="mv"><button type="button" id="oSave">Guardar en CSV</button></div><p>${N} simulaciones de cada forma. «A tiempo» es menos de un 10 % de veces tarde; «tarde», más de la mitad. «Con mala suerte» es la fecha que se cumple 9 de cada 10 veces. No sabe nada de material que falta ni de personas de baja.</p>`;
    $("oOut").querySelector(".rows").onclick = e => { const b = e.target.closest("[data-p]"); if (b) { shown.at = +b.dataset.p; draw(); } }; $("oSave").onclick = file;
  }
  async function file() {
    const p = shown.plans[shown.at], iso = h => { const d = date(Math.round(h * 60) / 60); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; }, q = t => { t = /^[=+\-@\t]/.test(String(t)) ? "'" + t : String(t); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const csv = "\ufeff" + [["pedido", "producto", "lotes", "entrega", "listo", "listo 9 de cada 10", "veces tarde", "estado"], ...p.rows.map(r => [r.order, r.product && es(r.product), r.lots, iso(r.due), iso(r.p50), iso(r.p90), Math.round(100 * r.late) + "%", STATE[r.state][0]])].map(r => r.map(q).join(";")).join("\r\n");
    try { if (await TOOLS.save("pedidos.csv", csv, "text/csv")) say("oMsg", "Archivo guardado."); } catch (e) { say("oMsg", e.message, true); }
  }
  $("oGo").onclick = go;
  $("oFile").onchange = async e => { const f = e.target.files[0]; if (!f) return; const t = await TOOLS.textOf(f, "oMsg", ORDERS.book); e.target.value = ""; if (t != null) { $("oText").value = t; say("oMsg", `${f.name}: ${t.split("\n").filter(l => l.trim()).length - 1} filas. Pulsa «Ver cuáles llegan tarde».`); } };
  // An invented list for the plant on screen: about three weeks of work, a little over what it does
  $("oTry").onclick = () => {
    const P = app.params(app.G), rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), start = hoursOf($("oFrom").value) || hoursOf(stamp(new Date())), rate = releaseRate({ ...clone(P), arrivals: null }), total = Math.max(12, Math.min(150, Math.round(rate * 400))), ps = [...new Set(P.products)], rows = []; let lots = 0;
    while (lots < total) { const n = 1 + Math.floor(rnd() * Math.max(2, total / 9)), h = Math.ceil((start + app.base.leadDays * 24 * 1.15 + (lots + n) / rate * (.7 + .6 * rnd())) / 8) * 8 + 6, d = date(h); rows.push([`P${String(rows.length + 1).padStart(3, "0")}`, es(ps[Math.floor(rnd() * ps.length)]), n, `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:00`]); lots += n; }
    $("oText").value = [["pedido", "producto", "lotes", "entrega"], ...rows].map(r => r.join(";")).join("\n"); say("oMsg", `Lista inventada de ${rows.length} pedidos para «${app.title(app.BASE)}». Pulsa «Ver cuáles llegan tarde».`);
  };
  return { changed() { if (!shown && !$("oGo").disabled) return; me++; shown = null; $("oGo").disabled = false; $("oOut").innerHTML = ""; say("oMsg", "La planta ha cambiado: vuelve a calcular los pedidos."); }, get shown() { return shown; } };
}
