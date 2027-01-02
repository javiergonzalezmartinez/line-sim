// Four panels of the 3D page: a plant from a production log, saved scenarios, the challenge, and the report with its PDF. app.js calls tools(app, LAB, EDIT).
function tools(app, LAB, EDIT) {
  const { $, esc, es, n1, sign, lead, dlead, clone, sure } = app, { simulateAll, mean, diff } = LAB, num = (x, d = 1) => x.toFixed(d).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, "."), pct = x => Math.round(100 * x) + "\u00a0%", low = s => s[0].toLowerCase() + s.slice(1);
  const hours = app.hrs;
  const say = (id, t, bad) => { $(id).textContent = t; $(id).className = bad ? "bad" : ""; $(id).hidden = !t; }, bar = (share, color = "#2a78d6") => `<div class="steps"><i style="width:${Math.max(0, Math.min(100, 100 * share)).toFixed(1)}%;background:${color}"></i></div>`;
  const sig = () => app.N + JSON.stringify(app.G) + JSON.stringify(app.BASE.stages.length) + app.BASE.release_every;

  // ---- save a file: through Claude when the page is one of its artifacts, as an ordinary download when it is a file on disk
  const saver = self.claude?.use ? self.claude.use("downloads").catch(() => null) : null;
  async function save(filename, data, type) {
    if (self.claude) { const d = await saver; if (!d) throw new Error("Aquí no se pueden guardar archivos. Abre la página en un navegador."); try { await d.save({ filename, data: new Blob([data], { type }) }); return true; } catch (e) { if (e.code === "declined") return false; throw new Error(e.code === "host_unavailable" ? "Esta aplicación no puede guardar archivos. Abre la página en un navegador." : "No se ha podido guardar. Vuelve a intentarlo."); } }
    const a = document.createElement("a"), u = URL.createObjectURL(new Blob([data], { type })); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); return true;
  }

  // ---- a plant from a log
  const hist = { rows: 0 };
  $("hClose").onclick = () => { $("hist").hidden = true; };
  function openHist() { EDIT.close(); $("hist").hidden = false; $("hist").scrollIntoView({ block: "start" }); }
  async function build() {
    const text = $("hText").value; $("hOut").innerHTML = ""; if (!text.trim()) { say("hMsg", "Elige un archivo o pega las filas.", true); return; }
    let rows, cfg, real; try { rows = LOTLOG.read(text, head && (head.mine || !head.found) ? { row: head.row, at: head.at } : undefined); if (rows.every(e => /^\d+$/.test(e.stage))) rows.forEach(e => { e.stage = "Puesto " + e.stage; }); cfg = LOTLOG.fit(rows); real = LOTLOG.stats(rows, cfg); } catch (e) { say("hMsg", e.message, true); return; }
    const me = ++hist.rows, button = $("hMake"); say("hMsg", "Simulando tus mismos lotes y ajustando la planta. Tarda unos segundos…"); button.disabled = true; let k;
    try { await new Promise(r => setTimeout(r, 30)); cfg = await LOGTUNE.tune(rows, cfg); k = await LOGTUNE.check(rows, cfg); } catch (e) { say("hMsg", "No he podido ajustar la planta: " + e.message, true); return; } finally { button.disabled = false; } if (me !== hist.rows) return;
    const notes = [...cfg._estimates, ...cfg._tuned], pass = SHARE.passport(cfg, real, k.waits, "Mi planta", rows), own = clone(cfg); own.stages.forEach(s => { delete s._before; }); const why = EDIT.adopt(own); if (why) { say("hMsg", why, true); return; } $("edit").hidden = true;
    const res = await simulateAll([app.BASE], () => me === hist.rows, () => {}, { n: 10, seed: 1 }); if (!res) return; const days = mean(k.sim), thr = mean(res[0].map(r => r[1])), gap = (a, b) => (b ? a / b - 1 : 0), poor = Math.max(Math.abs(gap(days, k.lead)), Math.abs(gap(thr, real.thr))) > .3, g = x => { const r = Math.round(100 * x); return (r ? (r < 0 ? "−" : "+") + Math.abs(r) : "0") + "\u00a0%"; };
    say("hMsg", poor ? "Se parece poco al histórico: más de un 30 % de diferencia. No la uses sin averiguar qué falta (filas, prioridades, horarios)." : "Planta creada: es la que ves arriba.", poor); const to = await SHARE.links(pass); if (me !== hist.rows) return;
    $("hOut").innerHTML = `<table class="tab"><tr><th></th><th>Histórico</th><th>Simulado</th><th>Diferencia</th></tr><tr><td>Plazo (${app.U.word})</td><td>${num(k.lead * app.U.k, 2)}</td><td>${num(days * app.U.k, 2)}</td><td>${g(gap(days, k.lead))}</td></tr><tr><td>Lotes por semana</td><td>${num(real.thr)}</td><td>${num(thr)}</td><td>${g(gap(thr, real.thr))}</td></tr></table>`
      + `<p>El plazo es el de los ${k.lots} últimos lotes, que no he usado para ajustar. He leído ${real.lots} lotes, ${real.whole} con el recorrido completo. Es un punto de partida para hablar con la planta, no un modelo validado.</p>`
      + `<h3>Llévatela a las otras herramientas</h3><p>La planta va dentro del enlace. No pasa por ningún servidor, pero quien tenga el enlace puede verla.</p><div class="mv"><a class="btn" id="hTwin" target="_blank" rel="noopener" href="${to.twin}">Abrirla en el gemelo 3D</a><a class="btn" id="hKit" target="_blank" rel="noopener" href="${to.kit}">Rellenar las calculadoras</a><button type="button" id="hEdit">Ver y editar los pasos</button></div>`
      + `<details><summary>Cuánto se espera antes de cada paso</summary><table class="tab"><tr><th>Paso</th><th>Histórico</th><th>Simulado</th></tr>${[...k.waits].sort((a, b) => b[1] - a[1]).map(([n, a, b]) => `<tr><td>${esc(n)}</td><td>${num(a)} h</td><td>${num(b)} h</td></tr>`).join("")}</table></details>${notes.length ? `<details><summary>Qué he supuesto (${notes.length})</summary><ul>${notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul></details>` : ""}`;
    $("hEdit").onclick = () => { $("hist").hidden = true; EDIT.edit(); };
  }
  const make = () => (PLANTS.some(p => p.mine) ? sure($("hMake"), "Sustituye a tu planta: pulsa otra vez", build) : build()); $("hMake").onclick = make;
  // The text of a file: a CSV in any of the two usual encodings, or an Excel book through `book`. null (with the reason on screen) when it cannot be read
  async function textOf(f, msg, book) {
    const b = new Uint8Array(await f.arrayBuffer()); if (b[0] === 0xd0 && b[1] === 0xcf) { say(msg, "Es un libro de Excel antiguo (.xls). Guárdalo como .xlsx o CSV.", true); return null; }
    if (b[0] === 0x50 && b[1] === 0x4b) { say(msg, "Leyendo el libro…"); try { return await book(b); } catch (x) { say(msg, /^[A-ZÁÉÍÓÚ]/.test(x.message) && x.constructor === Error ? x.message : "No puedo leer ese libro de Excel. Prueba a guardarlo como CSV.", true); return null; } }
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); }
  }
  // Which column is which: guessed from the names, and the visitor can put it right
  const FIELD = { lot: "Lote o pieza", stage: "Etapa o puesto", start: "Inicio", end: "Fin", product: "Producto", resource: "Máquina o persona" }; let head = null;
  function chooser() {
    const text = $("hText").value; head = null; $("hCols").hidden = !text.trim(); if (!text.trim()) return; try { head = LOTLOG.heads(text); } catch { $("hCols").hidden = true; return; } head.mine = false;
    const pick = k => { const v = head.at[k], both = Array.isArray(v); return `<label>${FIELD[k]}<select data-k="${k}">${both ? `<option value="both" selected>${esc(head.names[v[0]])} + ${esc(head.names[v[1]])}</option>` : ""}<option value="-1"${v === -1 ? " selected" : ""}>${["product", "resource"].includes(k) ? "No está" : "Elige…"}</option>${head.names.map((n, i) => `<option value="${i}"${v === i ? " selected" : ""}>${esc(n.trim() || `Columna ${i + 1}`)}</option>`).join("")}</select></label>`; };
    $("hCols").open = !head.found; $("hCols").querySelector("div").innerHTML = Object.keys(FIELD).map(pick).join("");
    if (!head.found) say("hMsg", "No reconozco los nombres de las columnas. Dime cuál es cada una, aquí arriba.", true);
  }
  $("hCols").onchange = e => { const k = e.target.dataset.k; if (!k || e.target.value === "both") return; head.at[k] = +e.target.value; head.mine = true; };
  $("hText").onchange = chooser;
  $("hFile").onchange = async e => { const f = e.target.files[0]; if (!f) return; const t = await textOf(f, "hMsg", LOTLOG.book); e.target.value = ""; if (t == null) return; $("hText").value = t; say("hMsg", `${f.name}: ${(t.split("\n").filter(l => l.trim()).length - 1).toLocaleString("es-ES")} filas. Pulsa «Crear la planta».`); chooser(); };
  $("hTry").onclick = () => { const P = clone(PLANTS.find(p => !p.mine && p !== PLANTS[0]) || PLANTS[0]), n = (P.about?.es?.names) || {}; for (const s of P.stages) delete s.bufferOpt; $("hText").value = LOTLOG.write(P, simulate(P), t => n[t] || t); say("hMsg", `Histórico simulado de «${app.title(P)}». Pulsa «Crear la planta» y mira cuánto se parece a la original.`); chooser(); };

  // ---- scenarios
  const STORE = "linesim-escenarios"; let all = {}, runs = 0; try { all = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* nothing stored */ }
  const plant = () => app.title(app.BASE), mine = () => (Array.isArray(all[plant()]) ? all[plant()] : []), version = () => { let h = 0; for (const c of JSON.stringify([app.BASE.stages, app.BASE.products, app.BASE.release_every])) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
  const usable = g => g && g.sv && Object.keys(g.sv).every(k => k in app.DEF.sv);
  function keep() { try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* it stays while the page is open */ } }
  async function compare() {
    const list = mine().filter(s => usable(s.G)), v = version(); $("scen").hidden = !list.length; if (!list.length) return; const me = ++runs, old = list.filter(s => !s.res || s.v !== v || !s.base);
    if (old.length) {
      $("sMsg").textContent = "Calculando…"; $("sMsg").hidden = false; const seed = app.BASE.seed, here = app.N, out = await simulateAll([app.DEF, ...old.map(s => ({ ...clone(app.DEF), ...s.G }))].map(g => app.params(g)), () => me === runs && here === app.N, (i, n) => { $("sMsg").textContent = `${i} de ${n} simulaciones`; }, { seed }); if (!out) return;
      const slim = r => r.map(x => [+x[0].toPrecision(7), +x[1].toPrecision(7)]); old.forEach((s, i) => { s.res = slim(out[i + 1]); s.base = slim(out[0]); s.v = v; }); keep();
    }
    $("sMsg").hidden = true; const base = list[0].base, top = Math.max(...[base, ...list.map(s => s.res)].map(r => mean(r.map(x => x[0])))), line = (r, b) => { const d = b && diff(r, b, 0), t = b && diff(r, b, 1), m = j => mean(r.map(x => x[j])), q = (x, k = 1) => ` (${sign(x.m * k)}${x.clear ? "" : ", dudoso"})`; return `${bar(m(0) / top, !b || !d.clear ? "#8a8f99" : d.m < 0 ? "#1f9d55" : "#d92d20")}<span>${lead(m(0))}${b ? q(d, app.U.k) : ""} · ${n1(m(1))} lotes por semana${b ? q(t) : ""} · ${Math.round(m(0) * m(1) / 7)} lotes en planta</span>`; };
    $("sList").innerHTML = `<li><div><b>Caso base</b>${line(base)}</div><div class="act"><button type="button" data-s="-1">Ver</button></div></li>` + list.map((s, i) => `<li><div><b>${esc(s.name)}</b>${line(s.res, base)}</div><div class="act"><button type="button" data-s="${i}">Ver</button><button type="button" class="quiet" data-x="${i}">Quitar</button></div></li>`).join("");
    $("sList").onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.x) { const s = list[+b.dataset.x]; all[plant()] = mine().filter(x => x !== s); keep(); compare(); return; } app.G = +b.dataset.s < 0 ? clone(app.DEF) : { ...clone(app.DEF), ...clone(list[+b.dataset.s].G) }; app.changed(); $("name").scrollIntoView({ block: "start" }); };
  }
  $("sSave").onclick = () => {
    const name = app.describe(app.G), list = mine(); if (!name) { say("sNote", "Es el caso base: mueve algo antes de guardarlo.", true); return; } if (list.some(s => s.name === name)) { say("sNote", "Ese escenario ya está guardado.", true); return; } if (list.length >= 8) { say("sNote", "Ya hay ocho. Quita uno antes de guardar otro.", true); return; }
    say("sNote", "Guardado. Lo tienes en «Escenarios», aquí debajo."); all[plant()] = [...list, { name, G: clone(app.G) }]; keep(); compare();
  };

  // ---- challenge: a target lead time with a few points to spend
  // Points of each change; a person in every shift costs more than a machine
  const COST = { add: 3, hours24: 3, setup: 2, repair: 2, wait: 2, rule: 1 }, price = l => (l.kind === "add" && app.crewOf(l.at) ? 4 : COST[l.kind]); let picks = [], tries = [], hints = 0, game = 0;
  function reto() {
    const c = app.BASE.about?.challenge; game++; tries = []; hints = 0; picks = []; $("reto").hidden = !c; if (!c) return; const was = clone(app.DEF);
    picks = levers(app.params(was)).filter(l => l.kind in COST && (l.kind !== "add" || l.at in was.sv)); $("rGoal").textContent = `Consigue que un lote cruce la planta en ${String(c.days).replace(".", ",")} días o menos. Tienes ${c.points} puntos para gastar.`;
    $("rList").innerHTML = picks.map((l, i) => `<label class="ck"><input id="r${i}" type="checkbox"><span>${esc(LAB.TEXT[l.kind](l))} <b>${price(l)} ${price(l) === 1 ? "punto" : "puntos"}</b></span></label>`).join(""); $("rOut").innerHTML = ""; say("rMsg", ""); left();
  }
  const chosen = () => picks.filter((_, i) => $("r" + i).checked), spent = () => chosen().reduce((a, l) => a + price(l), 0);
  function left() { const c = app.BASE.about.challenge, r = c.points - spent(); $("rLeft").textContent = r < 0 ? `Te pasas por ${-r}. Quita algo.` : `Te ${r === 1 ? "queda 1 punto" : `quedan ${r} puntos`}.`; $("rGo").disabled = r < 0 || !chosen().length; }
  $("rList").onchange = left;
  $("rGo").onclick = async () => {
    const c = app.BASE.about.challenge, set = chosen(), me = ++game, g = clone(app.DEF), cost = spent(); set.forEach(l => LAB.APPLY[l.kind](l)(g)); $("rGo").disabled = true; let res = null;
    try { res = await simulateAll([app.params(g)], () => me === game, (i, n) => { say("rMsg", `${i} de ${n} simulaciones`); }, { seed: app.BASE.seed }); } catch { say("rMsg", "No he podido terminar las simulaciones. Vuelve a intentarlo.", true); left(); return; } if (!res) return;
    const d = mean(res[0].map(r => r[0])), ok = d <= c.days; tries.unshift({ d, ok, cost, text: set.map(l => LAB.TEXT[l.kind](l)).join(" + ") }); say("rMsg", ok ? `¡Conseguido! ${num(d, 2)} días con ${cost} puntos.` : `${num(d, 2)} días: te faltan ${num(d - c.days, 2)}. Prueba otra combinación.`);
    $("rOut").innerHTML = tries.map((t, i) => `<li><b>${num(t.d, 2)} días${t.ok ? " · conseguido" : ""}</b><span>${esc(t.text)} (${t.cost} puntos)</span>${i ? "" : '<button type="button" id="rSee" class="quiet">Ver esta planta</button>'}</li>`).join(""); $("rSee").onclick = () => { app.G = clone(g); app.changed(); $("name").scrollIntoView({ block: "start" }); }; left();
  };
  $("rHint").onclick = () => {
    const P = app.params(clone(app.DEF)), s = leadSplit(P, simulate(P)), tops = Object.entries(s.stages).map(([k, h]) => [k.split("|"), h / s.n]).filter(([[, part]]) => part === "queue" || part === "wait").sort((a, b) => b[1] - a[1]), [[k, part], h] = tops[Math.min(hints++, 2, tops.length - 1)];
    say("rMsg", `Pista ${Math.min(hints, 3)}: cada lote pasa ${hours(h)} ${part === "queue" ? "esperando su turno en" : "parado en"} «${es(P.stages[k].name)}».`);
  };

  // ---- report
  let rep = null, reps = 0;
  const PART = { work: "Trabajando en una máquina", queue: "En cola, en cambio de producto o esperando a que abran", wait: "En esperas previstas, tanques y bloqueos de calidad", move: "En transporte", block: "Parado porque lo siguiente está lleno" }, SHORT = { work: "trabajo", queue: "cola", wait: "espera prevista", move: "transporte", block: "bloqueo" };
  async function gather(alive) {
    const G = clone(app.G), B = app.BASE, P = app.params(G); say("pMsg", "Preparando…"); const road = LAB.road || await LAB.roadmap(alive, n => (i, t) => say("pMsg", `Hoja de ruta, paso ${n}: ${i} de ${t} simulaciones`)); if (!road) return null;
    const out = await simulateAll([P], alive, () => say("pMsg", "Repartiendo el plazo…"), { want: "split" }); if (!out) return null; const S = { n: 0, total: 0, parts: {}, stages: {} }; for (const [, , , s] of out[0]) { S.n += s.n; S.total += s.total; for (const k in s.parts) S.parts[k] = (S.parts[k] || 0) + s.parts[k]; for (const k in s.stages) S.stages[k] = (S.stages[k] || 0) + s.stages[k]; }
    const per = x => x / Math.max(1, S.n), share = x => x / Math.max(1e-9, S.total), loads = Object.entries(nominalLoads(clone(P))).sort((a, b) => b[1].total - a[1].total), steps = [{ text: "Como está ahora", ...road.first }, ...road.done], last = steps[steps.length - 1], big = Object.keys(S.parts).reduce((a, b) => (S.parts[b] > S.parts[a] ? b : a)), [k0, l0] = loads[0], change = app.describe(G);
    const shut = P.stages.filter(s => s.window || (s.workdays != null && s.workdays < 7)).map(s => es(s.name)), euros = LAB.priced(), ci = (d, text) => `${text}${d.clear ? "" : " (dudoso)"}`;
    return {
      title: app.title(B), mine: !!B.mine, change, date: new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }), note: B.mine ? "Simulación con los datos que ha puesto quien creó la planta. Sirve para comparar ideas, no garantiza un resultado." : "Planta ficticia con datos inventados. Sirve para enseñar el método, no para decidir sobre una planta real.",
      lines: [`Un lote tarda ${lead(road.first.lead)} en cruzar la planta y solo se trabaja en él ${hours(per(S.parts.work))} (${pct(share(S.parts.work))} del plazo).`, big === "work" ? "La mayor parte del plazo es trabajo: queda poco que recortar sin cambiar el proceso." : `La mayor parte del plazo se va ${low(PART[big])} (${pct(share(S.parts[big]))}).`,
        `El recurso más cargado es ${es(k0)}, al ${pct(l0.total)} de lo que puede dar${l0.setup >= .05 ? `; ${pct(l0.setup)} son cambios de producto` : ""}.`, steps.length > 1 ? `Con ${steps.length === 2 ? "una mejora" : `${steps.length - 1} mejoras seguidas`}, el plazo baja a ${lead(last.lead)} (${pct(1 - last.lead / road.first.lead)} menos). La primera: ${low(steps[1].text)}.` : "Ninguna mejora por separado cambia algo de forma clara."],
      steps: steps.map((s, i) => ({ text: (i ? i + ". " : "") + s.text, lead: s.lead, thr: s.thr, busy: es(s.busy), more: i ? `plazo ${ci(s.r.lead, dlead(s.r.lead.m))} · ${ci(s.r.thr, sign(s.r.thr.m) + " lotes por semana")}` : "", euros: i && euros ? `${LAB.eur(s.r.euros)} al año` : "" })), stopped: road.stopped,
      parts: Object.keys(PART).filter(k => per(S.parts[k]) > .005).map(k => ({ text: PART[k], h: per(S.parts[k]), share: share(S.parts[k]) })), where: Object.entries(S.stages).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, h]) => { const [s, p] = k.split("|"); return { text: es(P.stages[s].name), kind: SHORT[p], h: per(h), share: share(h) }; }),
      loads: loads.filter(([, v]) => v.total >= .05).slice(0, 12).map(([k, v]) => ({ text: es(k), ...v })),
      facts: [`Entra un lote cada ${hours(P.release_every)}${P.release ? " de horario" : ""}. Productos en rotación: ${[...new Set(P.products)].map(p => es(p)).join(", ")}.`, `Se simulan ${Math.round(P.horizon / 168)} semanas, sin contar ${P.warmup / 168 >= 1.5 ? `las ${Math.round(P.warmup / 168)} primeras` : "la primera"}, y ${LAB.SEEDS} repeticiones por cada caso. «Dudoso» quiere decir que la diferencia puede ser azar.`, "La carga es aritmética sobre los datos (trabajo, un cambio por lote y averías), no simulación. Por encima del 100 % solo da abasto si se agrupan lotes del mismo producto.", ...(shut.length ? [`No abren a todas horas: ${shut.join(", ")}.`] : []), ...Object.entries(P.crews || {}).map(([c, d]) => `${es(c)}: ${d.shifts.map(([a, b, n]) => `${n} de ${a} a ${b} h`).join("; ")}${d.workdays < 7 ? `, ${d.workdays} días a la semana` : ""}. Fuera de turno, el trabajo espera.`), ...(LAB.limits ? [`La hoja de ruta se ha hecho ${LAB.limits}.`] : []),
        euros ? `Dinero: ${num(LAB.money.margin, 0)} € de margen por lote y ${num(LAB.money.hold, 0)} € por tener un lote un día en planta. Los efectos dudosos cuentan cero, y se supone que todo lo que sale de más se vende.` : "Sin importes: no se dice nada de dinero.", "No se ha comprobado si cada mejora es posible en la práctica ni si dos mejoras se estorban."]
    };
  }
  function html(r) {
    const top = Math.max(...r.steps.map(s => s.lead));
    return `<h3>${esc(r.title)}</h3><p>${esc(r.date)}${r.change ? ". Con estos cambios: " + esc(r.change) : ""}</p><p class="warn">${esc(r.note)}</p><ul class="dots">${r.lines.map(t => `<li>${esc(t)}</li>`).join("")}</ul><h3>Hoja de ruta</h3><ul class="plain">${r.steps.map(s => `<li><b>${esc(s.text)}</b>${bar(s.lead / top)}<span>${lead(s.lead)} · ${num(s.thr)} lotes por semana · más ocupado: ${esc(s.busy)}</span>${s.more ? `<span>${esc(s.more)}</span>` : ""}${s.euros ? `<span class="eur">${esc(s.euros)}</span>` : ""}</li>`).join("")}</ul>`
      + `<h3>Dónde se va el plazo de un lote</h3><table class="tab">${r.parts.map(p => `<tr><td>${esc(p.text)}</td><td>${hours(p.h)}</td><td>${pct(p.share)}</td></tr>`).join("")}</table><h3>Las seis esperas y trabajos más largos</h3><table class="tab">${r.where.map(p => `<tr><td>${esc(p.text)}, ${p.kind}</td><td>${hours(p.h)}</td><td>${pct(p.share)}</td></tr>`).join("")}</table>`
      + `<h3>Carga de cada recurso</h3><table class="tab"><tr><th></th><th>Total</th><th>Cambios</th><th>Averías</th></tr>${r.loads.map(l => `<tr><td>${esc(l.text)}${l.total > 1 ? " <b>▲ sobrecargado</b>" : ""}</td><td>${pct(l.total)}</td><td>${pct(l.setup)}</td><td>${pct(l.repair)}</td></tr>`).join("")}</table><h3>Cómo leerlo</h3><ul class="dots">${r.facts.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`;
  }
  function paper(r) {
    const d = pdf("Informe: " + r.title), L = 48, R = 547, SOFT = "#52514e", BLUE = "#2a78d6"; let y = 60;
    const room = h => { if (y + h > 790) { d.page(); y = 56; } }, para = (t, o = {}) => { const s = o.size || 10, x = o.x || L; for (const l of d.wrap(t, (o.max || R) - x, s, o.bold)) { room(s * 1.4); d.text(x, y, l, o); y += s * 1.4; } }, head = (t, h = 90) => { y += 14; room(h); d.text(L, y, t, { size: 13, bold: true }); y += 8; d.rect(L, y, R - L, .8, "#0b0b0b"); y += 15; }, rule = () => { d.rect(L, y, R - L, .4, "#dddcd6"); y += 13; };
    const dot = t => { room(14); d.text(L, y, "•"); para(t, { x: L + 12 }); y += 2; }, gauge = (x, w, share) => { d.rect(x, y - 7, w, 7, "#eeedea"); d.rect(x, y - 7, w * Math.max(0, Math.min(1, share)), 7, BLUE); };
    para(r.title, { size: 20, bold: true }); y += 1; para("Informe de la simulación: qué limita la planta y qué mejorar primero. " + r.date + ".", { color: SOFT }); if (r.change) para("Con estos cambios: " + r.change, { color: SOFT });
    const box = d.wrap(r.note, R - L - 20, 10); y += 2; d.rect(L, y - 8, R - L, box.length * 14 + 10, "#fff4d6"); y += 6; box.forEach(l => { d.text(L + 10, y, l); y += 14; }); y += 10; r.lines.forEach(dot);
    head("Hoja de ruta"); const top = Math.max(...r.steps.map(s => s.lead));
    d.text(330, y, "Plazo", { size: 9, color: SOFT }); d.text(455, y, app.U.word[0].toUpperCase() + app.U.word.slice(1), { size: 9, color: SOFT, right: true }); d.text(R, y, "Lotes por semana", { size: 9, color: SOFT, right: true }); y += 15;
    r.steps.forEach(s => { const t = d.wrap(s.text, 268, 10, true); room(t.length * 14 + 30); gauge(330, 90, s.lead / top); d.text(455, y, num(s.lead * app.U.k), { right: true }); d.text(R, y, num(s.thr), { right: true }); t.forEach(l => { d.text(L, y, l, { bold: true }); y += 13; }); para([s.more, s.euros, "más ocupado: " + s.busy].filter(Boolean).join(" · "), { size: 8.5, color: SOFT }); y += 1; rule(); }); if (r.stopped && r.steps.length > 1) para("Después del último paso, ninguna otra mejora por separado es clara.", { size: 9, color: SOFT });
    const rows = (list, name) => list.forEach(p => { room(20); d.text(L, y, d.wrap(name(p), 300, 10)[0]); gauge(355, 90, p.share); d.text(500, y, hours(p.h), { right: true }); d.text(R, y, pct(p.share), { right: true }); y += 7; rule(); });
    head("Dónde se va el plazo de un lote"); rows(r.parts, p => p.text); head("Las seis esperas y trabajos más largos"); rows(r.where, p => `${p.text}, ${p.kind}`);
    head("Carga de cada recurso", Math.min(300, 60 + 20 * r.loads.length)); [["Total", 385], ["Trabajo", 440], ["Cambios", 495], ["Averías", R]].forEach(([t, x]) => d.text(x, y, t, { size: 9, color: SOFT, right: true })); y += 15;
    r.loads.forEach(l => { room(20); d.text(L, y, d.wrap(l.text, 180, 10)[0] + (l.total > 1 ? " (sobrecargado)" : ""), { bold: l.total > 1 }); gauge(255, 90, l.total); [[l.total, 385], [l.process, 440], [l.setup, 495], [l.repair, R]].forEach(([v, x], i) => d.text(x, y, pct(v), { right: true, bold: !i })); y += 7; rule(); });
    head("Cómo leerlo"); r.facts.forEach(dot); d.pages.forEach((_, i) => { d.on(i); d.text(L, 818, `Hecho con line-sim${r.mine ? "" : ", planta ficticia"}`, { size: 8, color: SOFT }); d.text(R, 818, `${i + 1} de ${d.pages.length}`, { size: 8, color: SOFT, right: true }); }); return d.bytes();
  }
  $("pGo").onclick = async () => {
    const me = ++reps, s0 = sig(), alive = () => me === reps && sig() === s0; $("pGo").disabled = true; $("pSave").hidden = true; $("pOut").innerHTML = "";
    try { const r = await gather(alive); if (r) { rep = r; $("pOut").innerHTML = html(r); $("pSave").hidden = false; say("pMsg", ""); } else if (me === reps) say("pMsg", "Has cambiado la planta mientras lo hacía. Vuelve a pedirlo."); } catch (e) { console.error(e); say("pMsg", "No he podido terminar las simulaciones. Vuelve a intentarlo.", true); } if (me === reps) $("pGo").disabled = false;
  };
  $("pSave").onclick = async () => { const file = "Informe " + rep.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() + ".pdf"; say("pMsg", "Guardando…"); try { say("pMsg", (await save(file, paper(rep), "application/pdf")) ? `Guardado como ${file}.` : ""); } catch (e) { say("pMsg", e.message, true); } };

  let at = ""; // a new plant on screen: its own challenge and scenarios, and no old report
  return { openHist, save, textOf, say, paper, changed() { const k = app.N + "|" + version(), old = rep && !$("pSave").hidden; if (old || reps) { reps++; $("pOut").innerHTML = ""; $("pSave").hidden = true; $("pGo").disabled = false; say("pMsg", ""); } say("sNote", ""); if (k === at) return; at = k; runs++; $("sList").innerHTML = ""; reto(); compare(); }, get report() { return rep; } };
}
