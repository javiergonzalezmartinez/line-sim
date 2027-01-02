// Second step of a plant from a log: runs the plant on the very lots of the log and tries what the log cannot tell. Same method as plantsim/logtune.py, where it is explained.
const LOGTUNE = (() => {
  if (typeof require === "function" && typeof releaseCalendar === "undefined") Object.assign(globalThis, require("../engine.js"));
  const GAIN = .01, SHARED = "Personas compartidas", WAIT = "Espera antes de ", clone = x => JSON.parse(JSON.stringify(x)), mean = a => a.reduce((x, y) => x + y, 0) / a.length, sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); }, h1 = x => x.toFixed(1).replace(".", ",");
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }, push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  let rested = 0; const breathe = async () => { if (Date.now() - rested > 40) { await new Promise(r => setTimeout(r)); rested = Date.now(); } };      // the page stays alive

  function look(runs) {
    const waits = new Map(), leads = []; for (const xs of runs) { for (let i = 1; i < xs.length; i++) waits.set(xs[i][0], (waits.get(xs[i][0]) || 0) + xs[i][1] - xs[i - 1][2]); leads.push(xs[xs.length - 1][2] - xs[0][1]); }
    waits.forEach((v, k) => waits.set(k, v / runs.length)); return { lead: mean(leads), sd: sd(leads), waits };
  }
  function replay(rows, cfg) {
    const [a, b] = cfg._route, lots = new Map(), since = new Map(); rows.forEach(e => push(lots, e.lot, e)); lots.forEach(xs => xs.sort((x, y) => x.start - y.start || x.end - y.end));
    const whole = [...lots.keys()].filter(k => { const xs = lots.get(k); return xs[0].stage === a && xs[xs.length - 1].stage === b; }); whole.forEach(k => lots.get(k).forEach(e => push(since, e.stage, e.start - lots.get(k)[0].start)));
    const usual = new Map([...since].map(([k, v]) => [k, median(v)])), enter = [...lots].map(([k, xs]) => [xs[0].start - (usual.get(xs[0].stage) || 0), k]).sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1)), shift = 168 * Math.ceil(-enter[0][0] / 168), ids = enter.map(x => x[1]), names = new Set(rows.map(e => e.stage));
    const arrivals = enter.map(([t, k]) => [t + shift, lots.get(k)[0].product]); whole.sort((x, y) => lots.get(x)[0].start - lots.get(y)[0].start); const cut = Math.floor(whole.length / 10), mid = whole.slice(cut, whole.length - cut), k = Math.floor(mid.length * 2 / 3), parts = { learn: mid.slice(0, k), test: mid.slice(k) };
    const seen = part => look(parts[part].map(l => lots.get(l).map(e => [e.stage, e.start, e.end]))), real = { learn: seen("learn"), test: seen("test") };
    function run(c, seed, part) {
      const P = clone(c); P.arrivals = arrivals; delete P.release; P.warmup = 0; P.horizon = arrivals[arrivals.length - 1][0] + 168; P.seed = seed; const at = new Map(simulate(P).batches.map((x, i) => [ids[i], x]));
      return look(parts[part].map(l => at.get(l).t.filter(x => names.has(c.stages[x[0]].name) && (x[3] > x[2] || c.stages[x[0]].kind !== "hold")).map(x => [c.stages[x[0]].name, x[2], x[3]])));
    }
    async function score(c, seeds) {
      const rs = []; for (const s of seeds) { rs.push(run(c, s, "learn")); await breathe(); } const r = real.learn, gap = new Map(); for (const k of new Set([...r.waits.keys(), ...rs.flatMap(x => [...x.waits.keys()])])) gap.set(k, mean(rs.map(x => x.waits.get(k) || 0)) - (r.waits.get(k) || 0));
      return [([...gap.values()].reduce((x, y) => x + Math.abs(y), 0) + 2 * Math.abs(mean(rs.map(x => x.lead)) - r.lead) + .5 * Math.abs(mean(rs.map(x => x.sd)) - r.sd)) / Math.max(r.lead, 1e-9), gap];
    }
    return { rows, names, parts, real, run, score };
  }

  // People at work at the same time, when each lot in a step takes `need` of them
  function busy(rows, need) {
    const on = rows.filter(e => e.stage in need), marks = [...on.map(e => [e.start, need[e.stage]]), ...on.map(e => [e.end, -need[e.stage]])].sort((a, b) => a[0] - b[0] || a[1] - b[1]), at = new Map(); let now = 0, last = marks[0][0]; for (const [t, d] of marks) { at.set(now, (at.get(now) || 0) + t - last); now += d; last = t; }
    const total = [...at].reduce((a, [k, h]) => a + (k > 0 ? h : 0), 0); let over = 0; for (const k of [...at.keys()].sort((a, b) => b - a)) { over += at.get(k); if (k > 0 && over >= .02 * total) return k; } return 1;
  }
  function share(rows, cfg, names, need) {
    const c = clone(cfg), size = busy(rows, Object.fromEntries(names.map(n => [n, need[n] || 1]))); let old = null; for (const s of c.stages) if (names.includes(s.name)) { old = old || c.crews[s.crew]; delete c.crews[s.crew]; }
    c.crews[SHARED] = { shifts: [[old.shifts[0][0], old.shifts[0][1], size]], workdays: old.workdays }; for (const s of c.stages) if (names.includes(s.name)) { s.crew = SHARED; if (need[s.name] > 1) s.crew_n = need[s.name]; } return c;
  }
  // How often a machine takes the product it has just made when an older lot of another product waits in front
  function groups(rows, cfg) {
    const lots = new Map(), at = new Map(), rest = Object.fromEntries(cfg.stages.filter(s => s._before).map(s => [s._before, s.hours])); rows.forEach(e => push(lots, e.lot, e)); lots.forEach(xs => { xs.sort((a, b) => a.start - b.start || a.end - b.end); xs.slice(1).forEach((e, i) => push(at, e.stage, [e.start, xs[i].end, e.product, e.resource])); });
    let yes = 0, total = 0; at.forEach((xs, stage) => { xs.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const last = new Map(); xs.forEach(([t, , product, who], i) => { const before = last.get(who); last.set(who, product); if (!who || before === undefined) return; const queue = xs.slice(i, i + 60).filter(x => x[1] + (rest[stage] || 0) <= t); if (queue.length > 1 && queue.reduce((a, b) => (b[1] < a[1] ? b : a))[2] !== before && queue.some(x => x[2] === before)) { total++; yes += product === before; } }); }); return total >= 20 ? yes / total : 0;
  }

  async function climb(R, cfg, seeds) {
    let best = clone(cfg), [far, gap] = await R.score(cfg, seeds); const better = async (c, gain = GAIN) => { const [f, g] = await R.score(c, seeds); if (!(f < far - gain)) return false; best = c; far = f; gap = g; return true; };
    const by = new Map(); cfg.stages.forEach(s => { if (s.crew) { const c = cfg.crews[s.crew]; push(by, c.shifts[0].slice(0, 2) + "/" + c.workdays, s.name); } });
    for (const names of by.values()) if (names.length > 1) { const base = best; let group = null; for (const lone of [null, ...(names.length > 2 ? names : [])]) { const some = names.filter(n => n !== lone); if (await better(share(R.rows, base, some, {}))) group = some; } for (const n of group || []) await better(share(R.rows, base, group, { [n]: 2 })); }
    for (let round = 0; round < 2; round++) {
      let moved = false;
      for (const name of Object.keys(best.crews || {})) for (const step of [1, 1, 1, -1, -1]) { const c = clone(best); c.crews[name].shifts[0][2] += step; if (c.crews[name].shifts[0][2] >= Math.max(...c.stages.filter(s => s.crew === name).map(s => s.crew_n || 1))) moved = await better(c) || moved; }
      for (const name of best.stages.map(s => s.name).filter(n => R.names.has(n))) for (let t = 0; t < 3; t++) {
        const i = best.stages.findIndex(s => s.name === name), w = i && best.stages[i - 1]._before === name ? best.stages[i - 1] : null, d = gap.get(name) || 0; if (Math.abs(d) < .03 * R.real.learn.lead || (!w && d > 0) || !i) break; let ok = false;
        for (const part of [1, .5]) { const h = (w ? w.hours : 0) - part * d, c = clone(best); if (w && h < .25) c.stages.splice(i - 1, 1); else if (w) c.stages[i - 1].hours = +h.toFixed(2); else c.stages.splice(i, 0, { name: WAIT + name, kind: "wait", hours: +h.toFixed(2), cv: .3, _before: name }); if (await better(c)) { ok = moved = true; break; } } if (!ok) break;
      }
      if (!moved) break;
    }
    return [best, far];
  }
  async function tune(rows, cfg, seeds = [1, 2, 3]) {
    const R = replay(rows, cfg); let [best, far] = await climb(R, cfg, seeds); if (new Set(cfg.products).size > 1 && cfg.stages.some(s => s.changeover)) { const [other, f] = await climb(R, { ...cfg, dispatch: "same_product_first" }, seeds); if (f < .6 * far && groups(rows, other) >= .2) best = other; }
    const waits = c => Object.fromEntries(c.stages.filter(s => s._before).map(s => [s._before, s.hours])), was = waits(cfg), now = waits(best), notes = best._tuned = []; if (best.dispatch) notes.push("Las colas cogen antes el mismo producto cuando pueden: se ve en el histórico.");
    const team = best.stages.filter(s => s.crew === SHARED).map(s => s.name + (s.crew_n ? " (2 por lote)" : "")); if (team.length) notes.push(`Las mismas ${best.crews[SHARED].shifts[0][2]} personas parecen llevar varios pasos: ${team.join(", ")}.`);
    for (const n of [...R.names].sort()) { const a = was[n] || 0, b = now[n] || 0; if (Math.abs(a - b) > .05) notes.push(b ? `${n}: espera prevista de ${h1(b)} h en vez de ${h1(a)} h, que se acerca más a las esperas del histórico.` : `${n}: la cola sola explica la espera; quito la prevista.`); } return best;
  }
  // The last third of the lots, which was not used to tune, with other seeds. Days; waits in hours: [step, log, simulated]
  async function check(rows, cfg, n = 10) { const R = replay(rows, cfg), rs = []; for (let i = 0; i < n; i++) { rs.push(R.run(cfg, 100 + i, "test")); await breathe(); } const r = R.real.test; return { lots: R.parts.test.length, lead: r.lead / 24, sim: rs.map(x => x.lead / 24), waits: [...R.names].filter(k => k !== cfg._route[0]).map(k => [k, r.waits.get(k) || 0, mean(rs.map(x => x.waits.get(k) || 0))]) }; }
  return { tune, check, groups, SHARED };
})();
if (typeof module !== "undefined") module.exports = LOGTUNE;
