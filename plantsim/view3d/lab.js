// "What to improve first" and the road map: runs the candidates of engine.js in the background and fills the panel. app.js calls labPanel(app).
function labPanel(app) {
  const { $, esc, es, n1, sign, lead, dlead, clone } = app, SEEDS = 12, T95 = 2.201;               // Student t, 97.5%, 11 degrees of freedom
  let job = 0, pool = null, skip = new Set(), last = null, road = null, money = { margin: 0, hold: 0, cost: {} };

  // ---- simulations: in workers, one per core up to 4; in the page itself, a little at a time, where workers are not allowed
  const CODE = "\nonmessage=e=>{if(!e.data.plant){postMessage({ready:1});return}const r=simulate(e.data.plant);postMessage({id:e.data.id,out:[r.leadDays,r.throughput,r.bottleneck,extraOf(e.data.plant,r,e.data.want)]})}";
  async function workers() {
    if (pool) return pool;
    try {
      const tag = $("engine"), src = tag ? tag.textContent : await (await fetch("engine.js")).text(), url = URL.createObjectURL(new Blob([src, CODE], { type: "text/javascript" }));
      const all = Array.from({ length: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, () => new Worker(url));
      const ok = await Promise.all(all.map(w => new Promise(done => { const t = setTimeout(() => done(false), 1500); w.onmessage = () => { clearTimeout(t); done(true); }; w.onerror = e => { e.preventDefault?.(); clearTimeout(t); done(false); }; w.postMessage({}); })));
      pool = all.filter((w, i) => ok[i] || (w.terminate(), false));
    } catch { pool = []; }
    return pool;
  }
  // Every plant with `n` seeds: [plant][seed] = [lead time, throughput, busiest, split]. null when alive() stops being true. One batch of work at a time:
  // the next one waits for the previous one to let go of the workers.
  let turn = Promise.resolve();
  function simulateAll(plants, alive, progress = () => {}, o = {}) { const go = turn.then(() => work(plants, alive, progress, o)); turn = go.catch(() => {}); return go; }
  async function work(plants, alive, progress, { n = SEEDS, seed = app.G.seed, want = null }) {
    if (!alive()) return null; const total = plants.length * n, out = plants.map(() => []), ws = await workers(); let next = 0, done = 0;
    const task = i => { const p = clone(plants[i % plants.length]); p.seed = seed + Math.floor(i / plants.length); return p; }, keep = (i, r) => { out[i % plants.length][Math.floor(i / plants.length)] = r; done++; progress(done, total); };
    try {
      if (ws.length) await Promise.all(ws.map(w => new Promise((end, fail) => {
        const more = () => { if (!alive() || next >= total) { end(); return; } const i = next++; w.postMessage({ id: i, plant: task(i), want }); };
        w.onmessage = e => { keep(e.data.id, e.data.out); more(); }; w.onerror = e => fail(new Error(e.message)); more();
      })));
      else while (next < total && alive()) { const until = performance.now() + 24; while (next < total && performance.now() < until) { const p = task(next), r = simulate(p); keep(next++, [r.leadDays, r.throughput, r.bottleneck, extraOf(p, r, want)]); } await new Promise(r => setTimeout(r, 0)); }
    } catch (e) { ws.forEach(w => w.terminate()); pool = null; throw e; }
    return alive() ? out : null;
  }

  // ---- candidates: text in Spanish and how to apply each one to the parameters of the page
  const halve = kind => l => g => { g.mod[kind + "|" + l.at] = .5; };
  const APPLY = { add: l => g => { g.sv[l.at] = (g.sv[l.at] || 1) + 1; }, setup: halve("setup"), repair: halve("repair"), wait: halve("wait"), hours24: () => g => { g.open = true; }, rule: () => g => { g.rule = "same_product_first"; }, buffer: () => g => { g.room++; } };
  const TEXT = { add: l => (app.crewOf(l.at) ? "Una persona más en cada turno: " : "Añadir uno: ") + es(l.at), setup: l => "Cambio de producto a la mitad: " + es(l.at), repair: l => "Averías a la mitad: " + es(l.at), wait: l => "Espera a la mitad: " + es(l.at), rule: () => "Colas: primero el mismo producto", buffer: () => "Un hueco más entre etapas",
    hours24: () => "Abrir a todas horas: " + app.BASE.stages.filter(s => s.window || (s.workdays != null && s.workdays < 7)).map(s => es(s.name)).join(", ") };
  const key = l => l.kind + "|" + l.at;
  function candidates(g) {                                            // a half is applied once; what the visitor ruled out is left out
    const free = $("nobuy").checked; return levers(app.params(g)).filter(l => !skip.has(key(l)) && !(free && l.kind === "add") && !(l.kind === "add" && !(l.at in g.sv)) && !g.mod[key(l)] && !(l.kind === "buffer" && !g.buf));
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function diff(a, b, j) { const d = a.map((x, n) => x[j] - b[n][j]), m = mean(d), h = T95 * Math.sqrt(d.reduce((x, y) => x + (y - m) ** 2, 0) / (d.length - 1) / d.length); return { m, h, clear: Math.abs(m) > h && Math.abs(m) > (j ? .005 : Math.min(.005, .002 * app.base.leadDays)) }; }
  const least = () => Math.min(.05, .02 * app.base.leadDays), useful = r => (r.lead.clear && r.lead.m <= -least()) || (r.thr.clear && r.thr.m > 0 && r.lead.m < least());      // days; 2% in a fast line
  async function rank(g, alive, progress) {
    const ls = candidates(g), res = await simulateAll([app.params(g), ...ls.map(l => l.plant)], alive, progress); if (!res) return null;
    const rows = ls.map((l, i) => { const r = { key: key(l), kind: l.kind, at: l.at, text: TEXT[l.kind](l), apply: APPLY[l.kind](l), res: res[i + 1], lead: diff(res[i + 1], res[0], 0), thr: diff(res[i + 1], res[0], 1) }; r.euros = euros(res[0], r); return r; }).sort((a, b) => a.lead.m - b.lead.m);
    return { now: res[0], rows, good: rows.filter(useful) };
  }

  // ---- money: only with the numbers that the visitor writes
  // ---- only the clear effects count; lots in the plant = lots a day x lead time (Little)
  function euros(now, r) { const t = mean(now.map(x => x[1])), d = mean(now.map(x => x[0])), dt = r.thr.clear ? r.thr.m : 0, dd = r.lead.clear ? r.lead.m : 0; return dt * 52 * money.margin + (d * t - (d + dd) * (t + dt)) / 7 * 365 * money.hold; }
  const eur = x => (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("es-ES", { maximumSignificantDigits: 2, maximumFractionDigits: 0 }) + " €", priced = () => money.margin > 0 || money.hold > 0, costs = () => priced() || +$("mBudget").value > 0;
  function pay(r) {
    if (!priced()) return ""; const c = money.cost[r.key] || 0; let t = `${eur(r.euros)} al año`;
    if (c > 0) t += r.euros > 0 ? c / r.euros * 12 < 120 ? `, se paga en ${n1(c / r.euros * 12, c / r.euros * 12 < 10 ? 1 : 0)} meses` : ", tarda más de 10 años en pagarse" : ", no se paga"; return `<span class="eur">${t}</span>`;
  }

  // ---- panel
  const effect = r => `plazo ${dlead(r.lead.m)}${r.lead.clear ? "" : " (dudoso)"} · ${sign(r.thr.m)} lotes por semana${r.thr.clear ? "" : " (dudoso)"}`, end = t => `<li class="end">${t}</li>`;
  function busy(on, text, id = "prog") { for (const i of ["try", "road", "combo"]) $(i).disabled = on; for (const i of ["prog", "bProg"]) { $(i).hidden = !(on && i === id); $(i).textContent = on && i === id ? text : ""; } }
  const progress = (head, id = "prog") => (i, n) => { $(id).textContent = `${head}${i} de ${n} simulaciones`; };
  function list() {
    if (!last) return; const { rows, good } = last, show = good.slice(0, 8), top = Math.max(.01, ...show.map(r => Math.abs(r.lead.m)));
    $("lev").innerHTML = show.map((r, n) => `<li><div><b>${esc(r.text)}</b><div class="steps"><i style="width:${r.lead.m < 0 ? 100 * -r.lead.m / top : 0}%;background:#1f9d55"></i></div><span>${effect(r)}</span>${pay(r)}${costs() ? `<label class="cost">Cuánto cuesta (€)<input id="co${n}" type="number" inputmode="numeric" min="0" step="1000" value="${money.cost[r.key] || ""}"></label>` : ""}</div><div class="act"><button type="button" id="ap${n}">Aplicar</button><button type="button" id="no${n}" class="quiet">No es posible</button></div></li>`).join("")
      + end((show.length ? (rows.length > show.length ? `Las otras ${rows.length - show.length} no mejoran de forma clara. ` : "") + "Al aplicar una, vuelve a probar: el siguiente freno será otro." : "Ninguna mejora por separado cambia algo de forma clara.") + (skip.size ? ` Has descartado ${skip.size}. <button type="button" id="back" class="quiet">Recuperarlas</button>` : ""));
    show.forEach((r, n) => {
      $("ap" + n).onclick = () => { r.apply(app.G); app.changed(); $("lev").innerHTML = end(`Aplicado: ${esc(r.text)}. Compara los indicadores de arriba con el caso base y vuelve a probar.`); };
      $("no" + n).onclick = () => { skip.add(r.key); last.rows = rows.filter(x => x !== r); last.good = good.filter(x => x !== r); list(); };
      if (costs()) $("co" + n).onchange = e => { money.cost[r.key] = Math.max(0, +e.target.value || 0); list(); };
    });
    if ($("back")) $("back").onclick = () => { skip.clear(); stale(); };
  }
  function stale() { job++; last = null; road = null; $("lev").innerHTML = ""; $("map").innerHTML = ""; $("best").innerHTML = ""; busy(false); }
  const guard = (f, out, id) => async () => { if (out === "lev") last = null; if (out === "map") road = null; $(out).innerHTML = ""; const me = ++job; busy(true, "Preparando…", id); try { await f(() => me === job); } catch (e) { console.error(e); $(out).innerHTML = end("No he podido terminar las simulaciones. Vuelve a intentarlo."); } if (me === job) busy(false); };
  $("try").onclick = guard(async alive => { const r = await rank(app.G, alive, progress("")); if (r) { last = r; list(); } }, "lev");

  // Road map: apply the best clear improvement, look again, up to 5 times. It does not touch the plant until the visitor asks for it.
  const sum = res => ({ lead: mean(res.map(x => x[0])), thr: mean(res.map(x => x[1])), busy: mode(res.map(x => x[2])) });
  async function roadmap(alive, head, step = () => {}) {
    const g = clone(app.G), done = []; let first = null, stopped = false;
    for (let n = 1; n <= 5; n++) {
      const r = await rank(g, alive, head(n)); if (!r) return null; if (!first) first = sum(r.now); const best = (r.good[0] && r.good.find(x => x.kind !== "add" && x.lead.m <= .85 * r.good[0].lead.m)) || r.good[0]; if (!best) { stopped = true; break; }   // what helps almost as much without buying a machine goes first
      best.apply(g); done.push({ text: best.text, r: best, now: r.now, ...sum(best.res) }); step({ first, done, stopped: false, partial: true });
    }
    return { first, done, stopped, n: SEEDS };
  }
  function drawRoad({ first, done, stopped, partial }) {
    const all = [{ text: "Como está ahora", ...first }, ...done], top = Math.max(...all.map(s => s.lead));
    $("map").innerHTML = all.map((s, i) => `<li><b>${i ? i + ". " + esc(s.text) : s.text}</b><div class="steps"><i style="width:${100 * s.lead / top}%;background:${i ? "#1f9d55" : "#8a8f99"}"></i></div><span>${lead(s.lead)} · ${n1(s.thr)} lotes por semana · más ocupado: ${esc(es(s.busy))}</span>${s.r ? pay(s.r) : ""}</li>`).join("")
      + (partial ? "" : end(done.length ? `${stopped ? "Después de esto, ninguna otra mejora por separado es clara. " : ""}En total, ${n1(100 * (1 - all[all.length - 1].lead / all[0].lead), 0)} % menos de plazo. <button type="button" id="all">Aplicar toda la hoja de ruta</button>` : "Ninguna mejora por separado cambia algo de forma clara."));
    if ($("all")) $("all").onclick = () => { done.forEach(s => s.r.apply(app.G)); app.changed(); $("map").innerHTML = end("Hoja de ruta aplicada. Compara los indicadores de arriba con el caso base."); };
  }
  $("road").onclick = guard(async alive => { const r = await roadmap(alive, n => progress(`Paso ${n}: `), drawRoad); if (r) { road = r; drawRoad(r); } }, "map");
  // Best combination: every pair, and then the best ones with one more change. It finds two changes that only help together, which the road map can miss
  async function combine(alive, size, budget, step) {
    const g0 = app.G, few = { n: 4 }, all = candidates(g0).filter(l => !budget || money.cost[key(l)] > 0), cost = set => set.reduce((a, l) => a + (money.cost[key(l)] || 0), 0), fits = set => !budget || cost(set) <= budget;
    const plantOf = set => { const g = clone(g0); set.forEach(l => APPLY[l.kind](l)(g)); return app.params(g); }, id = set => set.map(key).sort().join("+"), lead = r => mean(r.map(x => x[0]));
    if (!all.length) return { empty: true }; const run = async (sets, text, o = few) => { const r = await simulateAll([app.params(g0), ...sets.map(plantOf)], alive, step(text), o); return r && { base: r[0], rows: sets.map((set, i) => ({ set, res: r[i + 1], lead: lead(r[i + 1]) })) }; };
    const one = await run(all.map(l => [l]), "De una en una: "); if (!one) return null; const alone = new Map(one.rows.map(r => [key(r.set[0]), r.lead - lead(one.base)])), pool = one.rows.sort((a, b) => a.lead - b.lead).slice(0, 16).map(r => r.set[0]), levels = [one.rows.filter(r => fits(r.set))];
    for (let n = 2; n <= Math.min(size, pool.length); n++) {
      const seeds = n === 2 ? pool.map(l => [l]) : levels[n - 2].slice(0, 10).map(r => r.set), seen = new Set(), sets = []; for (const s of seeds) for (const l of pool) if (!s.includes(l)) { const set = [...s, l], k = id(set); if (!seen.has(k) && fits(set)) { seen.add(k); sets.push(set); } }
      if (!sets.length) break; const r = await run(sets, `Combinaciones de ${n}: `); if (!r) return null; levels.push(r.rows.sort((a, b) => a.lead - b.lead));
    }
    const finals = levels.flatMap(l => l.slice(0, 4)); if (!finals.length) return { empty: true }; const last = await run(finals.map(r => r.set), "Comprobando las mejores: ", { n: SEEDS }); if (!last) return null;
    const best = [], base = last.base; for (let n = 1; n <= size; n++) { const r = last.rows.filter(r => r.set.length === n).sort((a, b) => a.lead - b.lead)[0]; if (!r) continue; const d = diff(r.res, base, 0); if (best.length && !(r.lead < best[best.length - 1].lead - least() / 2)) continue; const row = { ...r, lead: r.lead, thr: diff(r.res, base, 1), dl: d, cost: cost(r.set), together: n > 1 && d.m < 1.35 * r.set.reduce((a, l) => a + Math.min(0, alone.get(key(l))), 0) - least() }; row.euros = euros(base, { lead: d, thr: row.thr }); best.push(row); }
    return { base: lead(base), best, tried: levels.reduce((a, l) => a + l.length, 0) };
  }
  function drawBest(r) {
    if (r.empty || !r.best.length) { $("best").innerHTML = end(+$("mBudget").value > 0 ? "Con ese presupuesto no cabe ninguna. Pulsa «Probar las mejoras» y pon lo que cuesta cada una: aquí solo entran las que tienen coste." : "No hay nada que combinar en esta planta."); return; }
    $("best").innerHTML = `<li><b>Como está ahora</b><div class="steps"><i style="width:100%;background:#8a8f99"></i></div><span>${lead(r.base)}</span></li>` + r.best.map((b, i) => `<li><b>${b.set.length === 1 ? "Un cambio" : b.set.length + " cambios"}: ${esc(b.set.map(l => TEXT[l.kind](l)).join(" + "))}</b><div class="steps"><i style="width:${100 * b.lead / r.base}%;background:#1f9d55"></i></div><span>${lead(b.lead)}, ${n1(100 * (1 - b.lead / r.base), 0)} % menos · ${sign(b.thr.m)} lotes por semana${b.thr.clear ? "" : " (dudoso)"}</span>${b.together ? "<span>Juntos ayudan más que por separado.</span>" : ""}${priced() ? `<span class="eur">${eur(b.euros)} al año${b.cost ? `, cuesta ${eur(b.cost)}` : ""}</span>` : ""}<button type="button" class="quiet" data-c="${i}">Aplicar</button></li>`).join("") + end(`He probado ${r.tried} combinaciones.`);
    $("best").onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return; r.best[+b.dataset.c].set.forEach(l => APPLY[l.kind](l)(app.G)); app.changed(); $("best").innerHTML = end("Combinación aplicada. Compara los indicadores de arriba con el caso base."); };
  }
  $("combo").onclick = guard(async alive => { const r = await combine(alive, +$("cSize").value, +$("mBudget").value || 0, t => progress(t, "bProg")); if (r) drawBest(r); }, "best", "bProg");
  $("mBudget").onchange = () => { if (last) list(); };
  const mode = a => { const c = {}; a.forEach(x => { c[x] = (c[x] || 0) + 1; }); return Object.keys(c).sort((x, y) => c[y] - c[x])[0]; };
  $("nobuy").onchange = stale;
  for (const [id, k] of [["mMargin", "margin"], ["mHold", "hold"]]) $(id).oninput = e => { money[k] = Math.max(0, +e.target.value || 0); if (road) { road.done.forEach(s => { s.r.euros = euros(s.now, s.r); }); drawRoad(road); } if (last) { last.rows.forEach(r => { r.euros = euros(last.now, r); }); list(); } };
  return { stale, reset() { skip.clear(); money.cost = {}; stale(); }, simulateAll, roadmap, diff, mean, eur, priced, money, get road() { return road; }, get limits() { return [$("nobuy").checked ? "solo mejoras sin comprar máquinas" : "", skip.size ? `sin ${skip.size} que se ${skip.size === 1 ? "ha" : "han"} descartado` : ""].filter(Boolean).join(" y "); }, TEXT, APPLY, SEEDS };
}
