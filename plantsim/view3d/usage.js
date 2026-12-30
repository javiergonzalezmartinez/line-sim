// What the hours of each machine are worth: OEE, and energy with the power that the visitor writes. app.js calls usage(app).
function usage(app) {
  const { $, esc, es, n1, clone } = app, STORE = "linesim-kw", pct = x => Math.round(100 * x) + "\u00a0%", TONE = app.tone; let all = {}; try { all = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* nothing stored */ }
  const plant = () => app.title(app.BASE), read = t => { const v = parseFloat(String(t).trim().replace(",", ".")); return v >= 0 ? v : null; }, whole = x => Math.round(x).toLocaleString("es-ES", { useGrouping: "always" });
  const stages = () => app.P.stages.map((s, k) => ({ s, k })).filter(({ s }) => s.kind === "process" && s.capacity == null);

  // ---- OEE: of the hours with a lot in the machine, how many were useful
  function effectiveness() {
    const o = oee(app.P, app.R), list = stages().filter(({ k }) => o[k].loading > .005).sort((a, b) => o[b.k].loading - o[a.k].loading);
    $("oee").innerHTML = list.map(({ s, k }) => { const x = o[k], load = x.busy + x.setup + x.repair, part = (h, c) => `<i style="width:${100 * h / load}%;background:${c}"></i>`; return `<li><b>${esc(es(s.name))}: OEE ${pct(x.OEE)}</b><div class="steps">${part(x.busy, TONE.busy)}${part(x.setup, TONE.setup)}${part(x.repair, TONE.repair)}</div><span>Disponibilidad ${pct(x.A)}, rendimiento ${pct(x.P)}, calidad ${pct(x.Q)}. Con trabajo, el ${pct(x.loading)} del tiempo.</span></li>`; }).join("") || "<li>Ninguna máquina ha trabajado.</li>";
  }

  // ---- energy: kW x hours in each state. Nothing is shown until there is a power
  const mine = () => all[plant()] || (all[plant()] = { price: null, kw: {} });
  function config() {                                               // as the key `energy` of the plant file: while it is changed over, repaired or free it takes the same power
    const c = clone(app.BASE.energy || {}), own = mine().kw; c.stages = c.stages || {}; for (const n in own) { const [on, idle] = own[n]; if (on == null && idle == null) continue; const z = idle || 0; c.stages[n] = { process: on || 0, setup: z, repair: z, idle: z }; } return c;
  }
  function fields() {
    const c = app.BASE.energy || {}, own = mine().kw, was = n => { const e = { ...(c.default || {}), ...((c.stages || {})[n] || {}) }; return own[n] || [e.process ?? null, e.idle ?? null]; }, box = (n, i, v, t) => `<label>${t}<input data-n="${esc(n)}" data-i="${i}" inputmode="decimal" autocomplete="off" value="${v == null ? "" : String(v).replace(".", ",")}"></label>`;
    $("kwList").innerHTML = stages().map(({ s }) => { const v = was(s.name); return `<div class="kw"><b>${esc(es(s.name))}</b>${box(s.name, 0, v[0], "Trabajando (kW)")}${box(s.name, 1, v[1], "Encendida sin trabajar (kW)")}</div>`; }).join(""); $("kwPrice").value = mine().price == null ? "" : String(mine().price).replace(".", ",");
  }
  function power() {
    const e = energy(app.P, app.R, config()), price = mine().price, rows = e.rows.filter(r => r.total > 0).sort((a, b) => b.total - a.total), weeks = app.R.window / 168; if (!rows.length) { $("kwOut").innerHTML = ""; return; }
    const still = rows.reduce((a, r) => a + r.total - r.kwh.process, 0), top = rows[0].total, cost = h => (price ? `, ${n1(h * price, h * price < 100 ? 2 : 0)} €` : "");
    $("kwOut").innerHTML = `<p><b>${e.perLot == null ? "No sale ningún lote." : `${n1(e.perLot, e.perLot < 100 ? 1 : 0)} kWh por lote bueno${cost(e.perLot)}.`}</b> ${whole(e.total / weeks)} kWh por semana${cost(e.total / weeks)}. El ${pct(still / e.total)} se gasta sin producir: cambios, averías y máquina encendida sin lote.</p><ul class="plain">${rows.map(r => `<li><b>${esc(es(app.P.stages[r.k].name))}</b><div class="steps"><i style="width:${100 * r.kwh.process / top}%;background:${TONE.busy}"></i><i style="width:${100 * (r.total - r.kwh.process) / top}%;background:#8a8f99"></i></div><span>${whole(r.total / weeks)} kWh por semana, ${pct(1 - r.kwh.process / r.total)} sin producir</span></li>`).join("")}</ul>`;
  }
  const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* it stays while the page is open */ } };
  $("kwForm").onsubmit = e => e.preventDefault();
  $("kwForm").onchange = e => { const { n, i } = e.target.dataset, v = read(e.target.value), m = mine(); if (n == null) m.price = v; else { m.kw[n] = m.kw[n] || [null, null]; m.kw[n][+i] = v; if (m.kw[n].every(x => x == null)) delete m.kw[n]; } keep(); power(); };
  let at = "";
  return { changed() { effectiveness(); const k = app.N + plant() + app.BASE.stages.map(s => s.name).join(); if (k !== at) { at = k; fields(); } power(); } };
}
