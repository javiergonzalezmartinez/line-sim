// Cross-check of the JS engine against the Python model. Run: node --test tests/
const test = require('node:test'), assert = require('node:assert');
const { spawnSync } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { simulate, levers, nominalLoads } = require('../plantsim/engine.js');
const cfg = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../examples/pharma_flow.json'), 'utf8'));
const tmp = path.join(os.tmpdir(), 'plantsim_ref.json');
const r = spawnSync('python3', ['-m', 'tests.dump_ref', tmp], { cwd: path.join(__dirname, '..') });
assert.strictEqual(r.status, 0, String(r.stderr));
const ref = JSON.parse(fs.readFileSync(tmp, 'utf8'));

test('no randomness: JS and Python give identical batch completion times', () => {
  const p = cfg(); p.seed = 1; p.stages.forEach(s => { s.cv = 0; s.breakdown_p = 0; s.retest_p = 0; if (s.kind === 'hold') s.p = 0; });
  const j = simulate(p);
  ref.zero[0].done.forEach((d, i) => assert.ok(Math.abs(j.batches[i].d - d) < 1e-9, `batch ${i}: ${j.batches[i].d} vs ${d}`));
  assert.ok(Math.abs(j.throughput - ref.zero[0].tp) < 1e-9);
  assert.ok(Math.abs(j.leadDays - ref.zero[0].lt) < 1e-9);
});

test('with randomness: means over 20 seeds agree within 3%', () => {
  let tp = 0, lt = 0;
  for (let s = 1; s <= 20; s++) { const p = cfg(); p.seed = s; const j = simulate(p); tp += j.throughput; lt += j.leadDays; }
  const rtp = ref.stat.reduce((a, x) => a + x.tp, 0), rlt = ref.stat.reduce((a, x) => a + x.lt, 0);
  assert.ok(Math.abs(tp / rtp - 1) < 0.03, `throughput ${tp / 20} vs ${rtp / 20}`);
  assert.ok(Math.abs(lt / rlt - 1) < 0.03, `lead time ${lt / 20} vs ${rlt / 20}`);
});

test('same seed, same result; different seed differs', () => {
  const a = cfg(), b = cfg(), c = cfg(); c.seed = 99;
  assert.strictEqual(simulate(a).throughput, simulate(b).throughput);
  assert.notStrictEqual(simulate(a).leadDays, simulate(c).leadDays);
});

test('one forklift and slow moves raise lead time; forklift pool utilisation grows', () => {
  const base = simulate(cfg());
  const p = cfg(); p.speed_kmh = 0.4; p.handling_min = 30; p.stages.forEach(s => { if (s.pool) s.servers = 1; });
  const slow = simulate(p);
  assert.ok(slow.leadDays > base.leadDays);
  assert.ok(slow.pools.Forklifts > base.pools.Forklifts * 3);
});

test('more compression capacity does not hurt throughput', () => {
  const p = cfg(); p.release_every = 12;
  const a = simulate(p).throughput; p.stages.find(s => s.name === 'Coating').servers = 2;
  assert.ok(simulate(p).throughput >= a - 0.2);
});

const cfgB = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../examples/pharma_buffers.json'), 'utf8'));
test('finite buffers, no randomness: JS and Python give identical times and blocked hours', () => {
  const p = cfgB(); p.seed = 1; p.stages.forEach(s => { s.cv = 0; s.breakdown_p = 0; s.retest_p = 0; if (s.kind === 'hold') s.p = 0; });
  const j = simulate(p), z = ref.bufzero[0];
  z.done.forEach((d, i) => assert.ok(Math.abs(j.batches[i].d - d) < 1e-9, `batch ${i}: ${j.batches[i].d} vs ${d}`));
  assert.ok(Math.abs(j.throughput - z.tp) < 1e-9); assert.ok(Math.abs(j.leadDays - z.lt) < 1e-9);
  z.blocked.forEach((b, k) => assert.ok(Math.abs(j.stats[k].blocked - b) < 1e-6, `blocked ${k}: ${j.stats[k].blocked} vs ${b}`));
  z.maxq.forEach((m, k) => assert.strictEqual(j.stats[k].maxq, m));
  assert.ok(z.blocked.some(b => b > 0), 'the example must actually block');
});
test('finite buffers with randomness: means over 20 seeds agree within 3%', () => {
  let tp = 0, lt = 0;
  for (let s = 1; s <= 20; s++) { const p = cfgB(); p.seed = s; const j = simulate(p); tp += j.throughput; lt += j.leadDays; }
  const rtp = ref.bufstat.reduce((a, x) => a + x.tp, 0), rlt = ref.bufstat.reduce((a, x) => a + x.lt, 0);
  assert.ok(Math.abs(tp / rtp - 1) < 0.03, `throughput ${tp / 20} vs ${rtp / 20}`);
  assert.ok(Math.abs(lt / rlt - 1) < 0.03, `lead time ${lt / 20} vs ${rlt / 20}`);
});
test('buffer limits are respected', () => {
  const p = cfgB(); const j = simulate(p);
  p.stages.forEach((s, k) => { if (s.buffer != null) assert.ok(j.stats[k].maxq <= s.buffer, `${s.name}: ${j.stats[k].maxq} > ${s.buffer}`); });
});

test('capacity on a wait stage limits the flow (JS)', () => {
  const mk = cap => ({ stages: [Object.assign({ name: 'rack', kind: 'wait', hours: 20, cv: 0 }, cap ? { capacity: cap } : {})], products: ['A'], release_every: 10, horizon: 24 * 7 * 20, warmup: 24 * 7 * 2, seed: 1 });
  assert.ok(Math.abs(simulate(mk(0)).throughput - 16.8) < 0.6);
  assert.ok(Math.abs(simulate(mk(1)).throughput - 168 / 20) < 0.6);
  assert.ok(Math.abs(simulate(mk(2)).throughput - 16.8) < 0.6);
  assert.throws(() => simulate({ stages: [{ name: 'x', kind: 'process', hours: 1, capacity: 2 }], products: ['A'], release_every: 10, horizon: 500, warmup: 0 }));
});

test('daily breaks delay starts but never interrupt a running lot (JS)', () => {
  const mk = (h, br) => ({ stages: [{ name: 'S', kind: 'process', hours: h, cv: 0, breaks: br }], products: ['A'], release_every: 24, horizon: 24 * 7 * 20, warmup: 24 * 7 * 2, seed: 1 });
  assert.ok(Math.abs(simulate(mk(2, [[0, 6]])).leadDays * 24 - 8) < 0.01);
  assert.ok(Math.abs(simulate(mk(5, [[1, 2]])).leadDays * 24 - 5) < 0.01);
  assert.throws(() => simulate(mk(1, [[5, 5]])));
});

test('material shortage delays the start but is not working time (JS, both engines)', () => {
  const mk = buf => ({ stages: [Object.assign({ name: 'S', kind: 'process', hours: 2, cv: 0, shortage_p: 1, shortage_hours: 5 }, buf ? { buffer: 2 } : {})], products: ['A'], release_every: 24, horizon: 24 * 7 * 20, warmup: 24 * 7 * 2, seed: 1 });
  assert.ok(Math.abs(simulate(mk(false)).leadDays * 24 - 7) < 0.8);
  assert.ok(Math.abs(simulate(mk(true)).leadDays * 24 - 7) < 0.8);
  assert.throws(() => simulate({ stages: [{ name: 'x', kind: 'wave', waves: [8], shortage_p: 0.5 }], products: ['A'], release_every: 10, horizon: 500, warmup: 0 }));
});

for (const f of ref.features) test('same lots at the same time as Python: ' + f.name, () => {
  const j = simulate(f.config), near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`);
  assert.strictEqual(j.batches.length, f.done.length);
  f.done.forEach((d, i) => near(j.batches[i].d, d, `lot ${i}`));
  near(j.leadDays, f.lt, 'lead time'); assert.strictEqual(j.bottleneck, f.bottleneck);
  for (const key of ['setup', 'pm', 'blocked', 'wait']) f[key].forEach((v, k) => near(j.stats[k][key], v, `${key} of stage ${k}`));
  for (const c in f.crews) { near(j.crews[c].used, f.crews[c].used, 'hours of people'); near(j.crews[c].there, f.crews[c].there, 'people there'); }
  const L = nominalLoads(f.config); assert.deepStrictEqual(Object.keys(L), Object.keys(f.loads)); for (const k in L) near(L[k].total, f.loads[k].total, 'load of ' + k);
});

test('wear, maintenance and yield: means over 30 seeds agree with Python', () => {
  const r = ref.noisy, m = { tp: 0, repair: 0, low: 0, pm: 0 };
  for (let s = 1; s <= r.n; s++) {
    const p = JSON.parse(JSON.stringify(r.config)); p.seed = s; const j = simulate(p), sum = k => j.stats.reduce((a, x) => a + x[k], 0);
    m.tp += j.throughput / r.n; for (const k of ['repair', 'low', 'pm']) m[k] += sum(k) / r.n;
  }
  for (const [k, tol] of [['tp', 0.04], ['repair', 0.12], ['low', 0.12], ['pm', 0.04]]) assert.ok(r[k] > 0 && Math.abs(m[k] / r[k] - 1) < tol, `${k}: ${m[k]} vs ${r[k]}`);
});

test('the trace says which unit did what: no overlaps, and the segments add up to the statistics', () => {
  for (const name of ['pharma_flow', 'pharma_buffers', 'pm_b', 'dispatch_same_product']) {
    const p = JSON.parse(fs.readFileSync(path.join(__dirname, '../examples', name + '.json'), 'utf8')), j = simulate(p), units = {}, sums = {};
    for (const b of j.batches) for (const [k, a, s, e, leave, unit, seized, seg] of b.t) {
      if (unit == null) continue;
      assert.ok(a <= seized && seized <= s && s <= e && e <= leave);
      (units[(p.stages[k].pool || k) + '/' + unit] ||= []).push([seized, leave]);
      let t = seized; for (const [kind, x, y] of seg) { assert.ok(Math.abs(x - t) < 1e-9); t = y; const w = Math.min(y, p.horizon) - Math.max(x, p.warmup); if (w > 0) sums[k + kind] = (sums[k + kind] || 0) + w; }
      assert.ok(Math.abs(t - e) < 1e-9);
    }
    for (const u of Object.values(units)) { u.sort((x, y) => x[0] - y[0] || x[1] - y[1]); for (let i = 1; i < u.length; i++) assert.ok(u[i][0] >= u[i - 1][1] - 1e-9, name); }
    j.stats.forEach((st, k) => { for (const kind of ['busy', 'setup', 'repair', 'pm']) if (p.stages[k].kind !== 'hold') assert.ok(Math.abs((sums[k + kind] || 0) - st[kind]) < 1e-6, `${name} ${k} ${kind}`); });
  }
});

test('bad settings are refused instead of ignored', () => {
  const mk = o => () => simulate(Object.assign(cfg(), o));
  assert.throws(mk({ dispatch: 'lifo' })); assert.throws(mk({ dispatch: 'edd' })); assert.throws(mk({ conwip: 0 }));
});

for (const r of ref.plants) test('shipped plant, same as Python: ' + r.name, () => {
  const j = simulate(JSON.parse(JSON.stringify(r.calm))); r.done.forEach((d, i) => assert.ok(Math.abs(j.batches[i].d - d) < 1e-6, `lot ${i}: ${j.batches[i].d} vs ${d}`));
  let tp = 0, lt = 0; for (let s = 1; s <= 20; s++) { const p = JSON.parse(JSON.stringify(r.config)); p.seed = s; const x = simulate(p); tp += x.throughput / 20; lt += x.leadDays / 20; }
  assert.ok(Math.abs(tp / r.tp - 1) < 0.04 && Math.abs(lt / r.lt - 1) < 0.08, `throughput ${tp} vs ${r.tp}, lead time ${lt} vs ${r.lt}`);
  const copy = () => JSON.parse(JSON.stringify(r.config)), l = nominalLoads(copy());
  assert.deepStrictEqual(Object.keys(l), Object.keys(r.loads)); for (const k in l) assert.ok(Math.abs(l[k].total - r.loads[k].total) < 1e-9, k);
  const list = levers(copy()); assert.deepStrictEqual(list.map(x => [x.kind, x.at, x.label]), r.levers); list.forEach(x => simulate(x.plant));
});

// ---- the 3D page's own modules
const LOTLOG = require('../plantsim/view3d/lotlog.js'), LOGTUNE = require('../plantsim/view3d/logtune.js'), pdf = require('../plantsim/view3d/pdf.js'), { leadSplit } = require('../plantsim/engine.js');
const plant = n => JSON.parse(fs.readFileSync(path.join(__dirname, `../examples/${n}.json`), 'utf8'));

test('a plant from a log: the page and Python estimate the same from the same file', async () => {
  for (const [n, x] of Object.entries(ref.logs)) {
    const rows = LOTLOG.read(x.csv), c = LOTLOG.fit(rows), s = LOTLOG.stats(rows, c);
    assert.strictEqual(c.stages.length, x.cfg.stages.length, n);
    c.stages.forEach((a, i) => { const b = x.cfg.stages[i]; assert.deepStrictEqual(Object.keys(a).sort(), Object.keys(b).sort(), n + ' ' + b.name); for (const k in b) if (typeof b[k] === 'number') assert.ok(Math.abs(a[k] - b[k]) < .002, `${n} ${b.name} ${k}: ${a[k]} vs ${b[k]}`); else if (k !== 'crew' && (k !== 'name' || b.kind !== 'wait')) assert.deepStrictEqual(a[k], b[k], n + ' ' + b.name); });
    assert.deepStrictEqual([c.products, c.release_every, c.horizon, c._estimates.length], [x.cfg.products, x.cfg.release_every, x.cfg.horizon, x.cfg._estimates.length], n);
    const k = await LOGTUNE.check(rows, c, 1); assert.ok(Math.abs(k.lead - x.real.lead) < 1e-6 && Math.abs(s.thr - x.real.thr) < 1e-6, n); assert.strictEqual(k.lots, x.real.checked, n);
  }
});

test('a log written by the page gives back machines and changeovers', () => {
  const P = plant('home_care'), text = LOTLOG.write(P, simulate(P)), got = Object.fromEntries(LOTLOG.fit(LOTLOG.read(text)).stages.map(s => [s.name, s]));
  for (const s of P.stages.filter(s => s.kind === 'process' && s.capacity == null)) { assert.strictEqual(got[s.name].servers, s.servers || 1, s.name); assert.ok(Math.abs((got[s.name].changeover || 0) - (s.changeover || 0)) <= .1 * Math.max(1, s.changeover || 0), s.name); }
});

const SHARE = require('../plantsim/view3d/share.js'), zlib = require('node:zlib');
const logOf = P => LOTLOG.read(LOTLOG.write(P, simulate(P))), gap = k => Math.abs(k.sim.reduce((a, b) => a + b, 0) / k.sim.length / k.lead - 1);

test('a tuned plant resembles lots that it has not seen, and finds the rule that the plant follows', async () => {
  const rows = logOf({ ...plant('automotive'), dispatch: 'same_product_first', seed: 21 }), raw = LOTLOG.fit(rows), c = await LOGTUNE.tune(rows, raw), before = gap(await LOGTUNE.check(rows, raw)), after = gap(await LOGTUNE.check(rows, c));
  assert.strictEqual(c.dispatch, 'same_product_first'); assert.ok(after < .2 && after < before / 2, `${before} -> ${after}`);
  const fifo = await LOGTUNE.tune(...(x => [x, LOTLOG.fit(x)])(logOf({ ...plant('automotive'), seed: 21 }))); assert.ok(!fifo.dispatch || fifo.dispatch === 'fifo');
});

test('the same people at several steps are found, and travel in the link', async () => {
  const rows = logOf({ ...plant('assembly'), seed: 33 }), c = await LOGTUNE.tune(rows, LOTLOG.fit(rows)), k = await LOGTUNE.check(rows, c); assert.ok(c.stages.filter(s => s.crew === LOGTUNE.SHARED).length > 2); assert.ok(gap(k) < .3);
  const p = SHARE.passport(c, LOTLOG.stats(rows, c), k.waits, 'Bicis', rows), { twin, kit } = await SHARE.links(p); assert.strictEqual(twin.split('#')[1], kit.split('#')[1]); assert.ok(twin.length < 4000);
  const [, kind, body] = twin.match(/#planta=([zj])([\w-]+)$/), raw = Buffer.from(body, 'base64url'); assert.deepStrictEqual(JSON.parse(kind === 'z' ? zlib.inflateRawSync(raw) : raw), JSON.parse(JSON.stringify(p)));
  const own = p.s.filter(s => s.z === p.w.findIndex(w => w[0] === LOGTUNE.SHARED)); assert.ok(own.length > 2 && own.every(s => s.g >= 1 && s.o <= 168)); assert.ok(Math.abs(p.p.reduce((a, x) => a + x[1], 0) - p.t) < .1);
});

test('log reader: tabs, accents, dates, repeated rows and errors in words', () => {
  const row = i => [`L${i}`, 'Añil', 'Mezcla', 'M1', `${1 + i}/03/26 08:00`, `${1 + i}/03/2026 08:45:00`].join('\t'), head = ['Nº de lote', 'Producto', 'Etapa', 'Máquina', 'Fecha de inicio', 'Fecha de fin'].join('\t');
  const r = LOTLOG.read([head, ...Array.from({ length: 12 }, (_, i) => row(i)), row(3), ''].join('\r\n')); assert.strictEqual(r.length, 12); assert.deepStrictEqual([r[1].start - r[0].start, r[0].end - r[0].start, r[0].resource], [24, .75, 'M1']);
  for (const [t, words] of [['a;b\n1;2', /Falta la columna «lote»/], ['lote;etapa;inicio;fin\nL1;A;ayer;2', /Fila 2: «ayer» no es una fecha/], ['lote;etapa;inicio;fin\nL1;A;31/02/2026 08:00;2', /no es una fecha/], ['lote;etapa;inicio;fin\nL1;A;5;2', /termina antes/], ['lote;etapa;inicio;fin\nL1;A;1;2', /al menos 10 lotes/], ['', /Falta la columna/]]) assert.throws(() => LOTLOG.read(t), words);
});

test('where the lead time goes: the parts add up, and match Python without randomness', () => {
  const names = { work: 'trabajo', queue: 'cola', wait: 'espera', move: 'transporte', block: 'bloqueo' };
  for (const [n, x] of Object.entries(ref.split)) {
    const P = x.config, s = leadSplit(P, simulate(P));
    assert.ok(Math.abs(Object.values(s.parts).reduce((a, b) => a + b, 0) - s.total) < 1e-6, n); assert.strictEqual(s.n, x.lots); for (const k in names) assert.ok(Math.abs(s.parts[k] / s.n - x.parts[names[k]]) < 1e-6, `${n} ${k}`);
  }
});

test('OEE and energy: the page and Python give the same numbers', () => {
  const { oee, energy } = require('../plantsim/engine.js'), near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`);
  for (const [n, x] of Object.entries(ref.usage)) {
    const P = x.config, R = simulate(P), o = oee(P, R), e = energy(P, R, x.energy), by = Object.fromEntries(x.oee.map(r => [r.stage, r])); let seen = 0;
    for (const k in o) { const r = by[P.stages[k].name]; for (const f of ['A', 'P', 'Q', 'OEE', 'loading']) near(o[k][f], r[f], `${n} ${r.stage} ${f}`); seen++; } assert.ok(seen > 5);
    near(e.total, x.kwh.total_kwh, n); near(e.perLot, x.kwh.kwh_per_lot, n); assert.strictEqual(e.lots, x.kwh.lots_finished);
  }
});

test('orders: the page reads the list and forecasts every plan as Python does', () => {
  const ORDERS = require('../plantsim/view3d/orders.js'), x = ref.orders, list = ORDERS.read(x.text), near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} vs ${b}`);
  assert.deepStrictEqual(list, x.rows); const names = [];
  for (const [full, f] of [[true, x.full], [false, x.empty]]) {
    const how = ORDERS.ways(x.config, list), plans = how.map(h => { const pl = ORDERS.plan(x.config, list, x.start, full, h), run = simulate(JSON.parse(JSON.stringify(pl.P))).batches.slice(pl.first).map(b => [b.d, b.rej ? 1 : 0]), rows = ORDERS.rows(x.config, list, pl, [run, run]); return { rows, ...ORDERS.total(rows) }; });
    assert.deepStrictEqual(how, f.plans.map(p => p.how)); assert.strictEqual(ORDERS.best(plans), f.best);
    f.plans.forEach((p, i) => { near(plans[i].late, p.late, p.how); near(plans[i].worst, p.worst, p.how); p.rows.forEach((r, j) => { const g = plans[i].rows[j]; names.push(g.state); assert.deepStrictEqual([g.order, g.product, g.lots, g.state], [r.order, r.product, r.lots, r.state]); near(g.p50, r.p50, `${p.how} ${r.order}`); }); });
  }
  assert.ok(names.includes('late') && names.includes('on time'));
  for (const [t, words] of [['a;b\n1;2', /pedido y entrega/], ['pedido;entrega\nP1;pronto', /Fila 2: «pronto» no es una fecha/], ['pedido;entrega;lotes\nP1;09/01/2027;0', /no es una cantidad/], ['pedido;entrega\n', /no tiene pedidos/]]) assert.throws(() => ORDERS.read(t), words);
});

test('a log with other column names: the visitor says which is which', () => {
  const text = 'pieza;sitio;desde;hasta;quien\n' + Array.from({ length: 12 }, (_, i) => `L${i};Mezcla;${i};${i + .5};M1`).join('\n'), h = LOTLOG.heads(text);
  assert.deepStrictEqual([h.found, h.row, h.names], [false, 0, ['pieza', 'sitio', 'desde', 'hasta', 'quien']]); assert.throws(() => LOTLOG.read(text), /Falta la columna/);
  assert.throws(() => LOTLOG.read(text, { row: 0, at: { lot: 0, stage: 1, start: -1, end: 3 } }), /Elige qué columna es «inicio»/);
  const r = LOTLOG.read(text, { row: 0, at: { lot: 0, stage: 1, start: 2, end: 3, product: -1, resource: 4 } }); assert.deepStrictEqual([r.length, r[3].start, r[3].end, r[3].resource], [12, 3, 3.5, 'M1']);
});

test('PDF: every offset of the index points at its object, and accents survive', () => {
  const d = pdf('Prueba'); d.text(48, 60, 'Añadir (uno) \\ − 5 € ▲', { bold: true }); d.page(); d.rect(1, 2, 3, 4, '#ff0000'); const t = Buffer.from(d.bytes()).toString('latin1'), n = +t.match(/xref\n0 (\d+)/)[1];
  assert.strictEqual(+t.match(/startxref\n(\d+)/)[1], t.indexOf('xref\n0')); [...t.matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(t.slice(+m[1]).startsWith(`${i + 1} 0 obj`))); assert.strictEqual([...t.matchAll(/ 0 obj/g)].length, n - 1);
  assert.ok(t.includes('(A\\361adir \\(uno\\) \\\\ \\226 5 \\200 ?) Tj')); assert.ok(t.includes('/Count 2'));
  for (const m of t.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) assert.strictEqual(m[2].length, +m[1]); assert.ok(d.wrap('una frase bastante larga que no cabe', 60, 10).length > 2);
});

test('challenge of each factory: it can be won, no single change wins it, and most combinations do not', () => {
  const COST = { add: 3, hours24: 3, setup: 2, repair: 2, wait: 2, rule: 1 }, mean = (P, n) => { let a = 0; for (let i = 0; i < n; i++) { const q = JSON.parse(JSON.stringify(P)); q.seed = P.seed + i; a += simulate(q).leadDays; } return a / n; };
  const known = { pharma_flow: ['hours24|', 'wait|Quarantine (waiting for QC)'], automotive: ['setup|Stamping', 'rule|', 'wait|Coil store wait'], food: ['add|Fermentation tanks', 'wait|Microbiology release'], home_care: ['setup|Bottling lines', 'rule|', 'wait|Warehouse stay'], assembly: ['setup|Bicycle assembly', 'rule|'] }, price = (P, l) => ((P.crews || {})[l.at] ? 4 : COST[l.kind]);
  for (const [n, keys] of Object.entries(known)) {
    const P = plant(n), { points, days } = P.about.challenge, find = (q, k) => levers(q).find(l => l.kind + '|' + l.at === k); let q = P, cost = 0; for (const k of keys) { q = find(q, k).plant; cost += COST[k.split('|')[0]]; }
    assert.ok(cost <= points, n); assert.ok(mean(q, 12) <= days, `${n}: ${mean(q, 12)}`); for (const l of levers(P)) if (l.kind in COST && price(P, l) <= points) assert.ok(mean(l.plant, 3) > days, `${n}: ${l.kind} ${l.at} alone`);
  }
});

test('Excel workbooks: the page reads the same cells as Python, and finds the sheet and the header', async () => {
  for (const b of ref.books) { const raw = new Uint8Array(Buffer.from(b.raw, 'base64')); assert.deepStrictEqual(await LOTLOG.sheets(raw), b.sheets); const r = LOTLOG.read(await LOTLOG.book(raw)); assert.strictEqual(r.length, 12); assert.ok(Math.abs(r[0].end - r[0].start - .75) < 1e-6); }
  await assert.rejects(() => LOTLOG.sheets(new Uint8Array([80, 75, 3, 4, ...Array(40).fill(0)])), /dañado/);
});

test('lots in the plant at regular moments', () => {
  const { wipSeries } = require('../plantsim/engine.js'), r = simulate(plant('automotive')), from = 370, step = 6;
  wipSeries(r, { from, step, n: 60 }).forEach((w, i) => { const t = from + i * step; assert.strictEqual(w, r.batches.filter(b => b.r <= t && (b.d == null || b.d > t)).length); });
});
