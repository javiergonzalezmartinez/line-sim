// The plant from a log, in a few lines, for the other tools: the 3D twin and the calculators of ops-toolkit read it from the link. It travels after the #, which browsers do not send to any server.
// {v, n: name, t: lots a week, l: lead time in days, a: variation between entries, b: lots of a product in a row, p: [[product, lots a week]], w: [[crew, people, hours a week]], s: [{n: step, k: p(rocess) w(ait) h(old), m: machines, h: hours, cv, c: changeover h, g: people per machine, z: its crew, o: open hours a week, d: open days, q: wait before it in the log h, r: share of lots, x: average visits}]}
const SHARE = (() => {
  const TWIN = "https://javiergonzalezmartinez.github.io/javiergonzalezmartinez/gemelo-digital/", KIT = "https://javiergonzalezmartinez.github.io/ops-toolkit/planta.html", r3 = x => +(+x).toPrecision(4);
  // cfg: the tuned config; real: LOTLOG.stats; waits: LOGTUNE.check().waits
  function passport(cfg, real, waits = [], name = "Mi planta", rows = []) {
    const first = new Map(); rows.forEach(e => first.set(e.lot, Math.min(e.start, first.get(e.lot) ?? Infinity))); const at = [...first.values()].sort((a, b) => a - b), gap = at.slice(1).map((x, i) => x - at[i]), m = gap.reduce((a, x) => a + x, 0) / gap.length, ca = gap.length > 9 && m > 0 ? Math.sqrt(gap.reduce((a, x) => a + (x - m) ** 2, 0) / gap.length) / m : 1;
    const count = {}; cfg.products.forEach(p => { count[p] = (count[p] || 0) + 1; }); const queue = Object.fromEntries(waits.map(([k, x]) => [k, x])), own = new Set(cfg.stages.filter(s => s._before).map(s => s.name));
    let run = 1; while (run < cfg.products.length && cfg.products[run] === cfg.products[0]) run++; if (Object.keys(count).length < 2) run = 1;
    const open = s => { const c = s.crew ? cfg.crews[s.crew] : null, d = (c ? c.workdays : s.workdays) ?? 7, h = c ? c.shifts.reduce((a, [x, y]) => a + (y > x ? y - x : y + 24 - x), 0) : s.window ? (s.window[1] > s.window[0] ? s.window[1] - s.window[0] : s.window[1] + 24 - s.window[0]) : 24; return [r3(Math.min(24, h) * d), d]; };
    const teams = [...new Set(cfg.stages.filter(s => s.crew).map(s => s.crew))], size = c => { const L = cfg.crews[c].shifts.map(([x, y, n]) => [y > x ? y - x : y + 24 - x, n]); return r3(L.reduce((a, [h, n]) => a + h * n, 0) / L.reduce((a, [h]) => a + h, 0)); };
    return { v: 1, n: String(name).slice(0, 40), t: r3(real.thr), l: r3(real.lead), a: r3(Math.min(5, ca)), b: cfg.dispatch ? Math.max(3, run) : run, p: Object.entries(count).map(([p, n]) => [p.slice(0, 40), r3(real.thr * n / cfg.products.length)]),
      w: teams.map(c => [c.slice(0, 40), size(c), open({ crew: c })[0]]), s: cfg.stages.map(s => { const [o, d] = open(s); return { n: s.name.slice(0, 60), k: s.kind === "process" ? "p" : s.kind === "hold" ? "h" : "w", h: r3(s.hours), cv: r3(s.cv || 0), o, d, ...(s.kind === "process" ? { m: s.servers || 1, c: r3(s.changeover || 0), g: s.crew ? s.crew_n || 1 : 0, ...(s.crew ? { z: teams.indexOf(s.crew) } : {}), ...(s.retest_p ? { x: r3(1 / (1 - s.retest_p)) } : {}) } : {}), ...(s.kind === "hold" ? { r: s.p } : {}), ...(own.has(s.name) ? { a: 1 } : {}), ...(queue[s.name] ? { q: r3(queue[s.name]) } : {}) }; }) };
  }
  const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  async function pack(o) { const u = new TextEncoder().encode(JSON.stringify(o)); return typeof CompressionStream === "function" ? "z" + b64(new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer())) : "j" + b64(u); }
  async function links(p) { const x = "#planta=" + await pack(p); return { twin: TWIN + x, kit: KIT + x }; }
  return { passport, pack, links };
})();
if (typeof module !== "undefined") module.exports = SHARE;
