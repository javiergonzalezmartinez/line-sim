// From a lot log (CSV, or rows pasted from a spreadsheet) to a plant. Same method as plantsim/lotlog.py, where it is explained; tests/engine.test.js compares both.
const LOTLOG = (() => {
  if (typeof require === "function" && typeof releaseCalendar === "undefined") Object.assign(globalThis, require("../engine.js"));      // in Node; in the page engine.js is already there
  const COLUMNS = { lot: ["lot", "lote", "batch", "order", "orden", "case", "trace", "serie", "serial"], stage: ["stage", "etapa", "paso", "operation", "operacion", "step", "fase", "station", "estacion", "activity", "actividad", "process", "proceso"], start: ["start", "inicio", "comienzo"], end: ["end", "fin", "final", "complete", "finish"], product: ["product", "producto", "material", "sku", "articulo"], resource: ["resource", "recurso", "maquina", "machine", "line", "linea", "equipo", "puesto", "worker", "operario", "operator", "operador"] }, CLOCK = ["hora", "time"], NEEDED = ["lot", "stage", "start", "end"];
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
    t = t.trim(); if (/^[-+]?\d+([.,]\d+)?$/.test(t)) return +t.replace(",", "."); let m = t.match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d?):(\d\d)(?::(\d\d(?:\.\d+)?))?)?(?:Z|[-+]\d\d:?\d\d)?$/), d;
    if (m) d = [+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)]; else { m = t.match(/^(\d\d?)[/.-](\d\d?)[/.-](\d{4}|\d\d) (\d\d?):(\d\d)(?::(\d\d))?$/); if (!m) return NaN; d = [m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1], +m[4], +m[5], +(m[6] || 0)]; }
    const day = new Date(Date.UTC(d[0], d[1] - 1, d[2])); if (day.getUTCMonth() !== d[1] - 1 || day.getUTCDate() !== d[2] || d[3] > 23 || d[4] > 59 || d[5] >= 60) return NaN; return (day - T0) / 3600000 + d[3] + d[4] / 60 + d[5] / 3600;
  }
  function columns(header) {                                        // {field: column, -1, or [date column, time column]}
    const names = header.map(plain), words = names.map(h => h.split(/[^\p{L}\p{N}]+/u)), has = (w, list) => w.some(x => list.includes(x)), at = {};
    for (const k in COLUMNS) { const one = COLUMNS[k].find(a => names.includes(a)); if (one) { at[k] = names.indexOf(one); continue; } const cols = COLUMNS[k].flatMap(a => words.map((w, i) => i).filter(i => words[i].includes(a))); at[k] = cols.length ? cols[0] : -1; if (k === "start" || k === "end") { const day = cols.find(i => !has(words[i], CLOCK)), clock = cols.find(i => has(words[i], CLOCK)); if (day != null && clock != null) at[k] = [day, clock]; } }
    return at;
  }
  // pick: {field: column number, or -1} for what the visitor chose; without it the columns are guessed from their names
  function read(text, pick) {
    text = text.replace(/^\ufeff/, ""); const sep = separator(text); return fromRows(cells(text, sep), pick);
  }
  // For the visitor to choose: the names in the header and what was guessed. The header is the first row with the needed columns, or else with four cells or more
  function heads(text) { text = text.replace(/^\ufeff/, ""); const rows = cells(text.split("\n", 40).join("\n"), separator(text)); let h = header(rows); if (h < 0) h = Math.max(0, rows.slice(0, 15).findIndex(r => r.filter(c => c.trim()).length >= 4)); return { names: rows[h] || [], at: columns(rows[h] || []), row: h, found: header(rows) >= 0 }; }
  const header = rows => rows.slice(0, 15).findIndex(r => { const at = columns(r); return NEEDED.every(k => at[k] !== -1); });     // it may be under a title
  function separator(text) { const head = text.split("\n", 15).join(""), count = c => head.split(c).length; return [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a)); }
  function fromRows(rows, pick) {
    const h = pick ? pick.row : header(rows); if (pick) { const k = NEEDED.find(k => pick.at[k] == null || pick.at[k] === -1); if (k) fail(`Elige qué columna es «${ASK[k]}».`); }
    if (h < 0) { const at = columns(rows[0] || []), k = NEEDED.find(k => at[k] === -1) || "lot"; fail(`Falta la columna «${ASK[k]}». Una fila tiene que llevar los nombres: lote, etapa, inicio, fin y, si puedes, producto y máquina.`); }
    const at = pick ? pick.at : columns(rows[h]), out = [], seen = new Set(), last = Math.max(...NEEDED.flatMap(k => at[k]));
    rows.slice(h + 1).forEach((r, i) => {
      const key = r.join("\u0001"), n = i + h + 2; if (!r.some(c => c.trim()) || seen.has(key)) return; seen.add(key); if (r.length <= last) fail(`Fila ${n}: faltan columnas.`);
      const cell = j => (r[j] || "").trim(), get = k => (Array.isArray(at[k]) ? (cell(at[k][0]).includes(":") ? cell(at[k][0]) : cell(at[k][0]) + " " + cell(at[k][1])) : at[k] < 0 ? "" : cell(at[k])), e = { lot: get("lot"), stage: get("stage"), start: time(get("start")), end: time(get("end")), product: get("product") || "A", resource: get("resource") };
      if (!e.lot || !e.stage) fail(`Fila ${n}: el lote y la etapa no pueden ir vacíos.`); for (const k of ["start", "end"]) if (Number.isNaN(e[k])) fail(`Fila ${n}: «${get(k).trim()}» no es una fecha con hora. Sirve 01/03/2026 08:30.`); if (e.end < e.start) fail(`Fila ${n}: termina antes de empezar.`); out.push(e);
    });
    if (new Set(out.map(e => e.lot)).size < 10) fail("Hacen falta al menos 10 lotes."); return joined(out);
  }
  // Consecutive rows of a lot in the same stage and resource (the small operations of one station) become one
  function joined(rows) { const last = new Map(), out = []; for (const e of [...rows].sort((a, b) => a.start - b.start || a.end - b.end)) { const p = last.get(e.lot); if (p && p.stage === e.stage && p.resource === e.resource) p.end = Math.max(p.end, e.end); else { last.set(e.lot, e); out.push(e); } } return out; }

  // ---- .xlsx: a zip of XML files. Same reader as plantsim/xlsx.py. Returns [sheet][row][column] as text, with dates as 2026-03-01 08:30:00
  const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()), DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]), LIMIT = 8e7;
  const NAMED = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }, plainXml = t => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : NAMED[e] ?? m)), all = (re, t) => [...t.matchAll(re)], attr = (tag, a) => { const m = tag.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${a}="([^"]*)"`)); return m ? m[1] : null; };
  const texts = x => plainXml(all(/<t\b[^>]*>([\s\S]*?)<\/t>/g, x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "")).map(m => m[1]).join("")), isDate = code => /[ymdhs]/i.test(code.replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, ""));
  async function sheets(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), zip = new Map(); let e = bytes.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) fail("El libro de Excel está dañado.");
    for (let i = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true); i > 0; i--) { const n = v.getUint16(p + 28, true); zip.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + n)), { method: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) }); p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
    if (!zip.has("xl/workbook.xml")) fail("Ese archivo no es un libro de Excel (.xlsx).");
    const part = async name => { const f = zip.get(name); if (!f) return ""; if (f.size > LIMIT) fail("La hoja es demasiado grande. Guárdala como CSV."); const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), b = bytes.subarray(from, from + f.packed); return new TextDecoder().decode(f.method ? await inflate(b) : b).replace(/<(\/?)\w+:/g, "<$1"); };
    const book = await part("xl/workbook.xml"), styles = await part("xl/styles.xml"), base = /<workbookPr[^>]*date1904="(1|true)"/.test(book) ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30), shared = all(/<si\b[^>]*>([\s\S]*?)<\/si>/g, await part("xl/sharedStrings.xml")).map(m => texts(m[1]));
    const custom = new Map(all(/<numFmt\b([^>]*)>/g, styles).map(m => [+attr(m[1], "numFmtId"), plainXml(attr(m[1], "formatCode") || "")])), xfs = (styles.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/) || [""])[0], dated = all(/<xf\b([^>]*)>/g, xfs).map(m => +(attr(m[1], "numFmtId") || 0)).map(n => DATES.has(n) || (custom.has(n) && isDate(custom.get(n))));
    const files = new Map(all(/<Relationship\b([^>]*)>/g, await part("xl/_rels/workbook.xml.rels")).map(m => [attr(m[1], "Id"), attr(m[1], "Target")])), pad = x => String(x).padStart(2, "0");
    const moment = x => { const t = Math.round(x * 86400), d = new Date(base + t * 1000), day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, hour = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; return t < 86400 ? hour : t % 86400 ? day + " " + hour : day; }, out = [];
    for (const m of all(/<sheet\b([^>]*)>/g, book)) {
      const target = files.get(attr(m[1], "id")) || "", xml = await part(target[0] === "/" ? target.slice(1) : "xl/" + target);
      out.push(all(/<row\b[^>]*>([\s\S]*?)<\/row>/g, xml).map(row => {
        const c = []; for (const [, a, body = ""] of all(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, row[1])) {
          const ref = (attr(a, "r") || "").match(/^[A-Z]+/), kind = attr(a, "t"), col = ref ? [...ref[0]].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : c.length, val = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/); let t = kind === "inlineStr" ? texts(body) : val ? plainXml(val[1]) : "";
          if (kind === "s") t = t ? shared[+t] ?? "" : ""; else if (t && (kind === null || kind === "n")) t = dated[+(attr(a, "s") || 0)] ? moment(+t) : /^-?\d+(\.\d+)?$/.test(t) ? t : String(+t); while (c.length < col) c.push(""); c[col] = t;
        } return c;
      }));
    }
    return out;
  }
  // The rows of the first sheet with the columns that are needed, as CSV; the first sheet when none has them
  async function book(bytes) { const all = await sheets(bytes), rows = all.find(r => header(r) >= 0) || all[0] || []; return rows.map(r => r.map(cell).join(";")).join("\n"); }
  const cell = t => (/[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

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
  // The work stops with the people: [[from, to], workdays, open hours of each row], or null for a machine that goes on alone
  function paused(rows) {
    if (rows.length < 40 || Math.max(...rows.map(e => e.end)) - Math.min(...rows.map(e => e.start)) < 24 * 14) return null; const marks = rows.flatMap(e => [e.start + 1e-6, e.end - 1e-6]), days = new Set(marks.map(t => mod(div(t, 24), 7))); let work = 7; while (work > 1 && !days.has(work - 1)) work--;
    const hours = marks.map(t => mod(t, 24)); let a = Math.trunc(Math.min(...hours)), b = Math.trunc(Math.max(...hours)) + 1; if (b - a > 20) { a = 0; b = 24; } if (b - a === 24 && work === 7) return null; const cal = releaseCalendar({ release: { window: [a, b], workdays: work } });
    const net = rows.map(e => { let t = nextOpen(e.start, cal), out = 0; while (t < e.end) { const end = Math.min(openUntil(t, cal), e.end); out += end - t; t = nextOpen(Math.max(end, t + 1e-6), cal); } return out; }), raw = rows.map(e => e.end - e.start);
    return raw.filter((x, i) => x - net[i] > 1).length < 5 || pstdev(net) / Math.max(mean(net), 1e-9) > .67 * pstdev(raw) / Math.max(mean(raw), 1e-9) ? null : [[a, b], work, net];
  }
  // Names that take part in any stretch of consecutive lots: all of them for machines side by side, fewer for people who relieve each other
  function turnsOf(rows, names) { const xs = [...rows].sort((a, b) => a.start - b.start).map(e => e.resource), k = 3 * names; if (names < 2 || xs.length < 4 * k) return names; const n = []; for (let i = 0; i + k <= xs.length; i += k) n.push(new Set(xs.slice(i, i + k)).size); return q(n, .5); }
  // Lots in work at the same time, leaving out levels that hold for less than 2% of the working time
  function together(rows) { const marks = [...rows.map(e => [e.start, 1]), ...rows.map(e => [e.end, -1])].sort((a, b) => a[0] - b[0] || a[1] - b[1]), at = []; let now = 0, last = marks[0][0]; for (const [t, d] of marks) { for (let l = 1; l <= now; l++) at[l] = (at[l] || 0) + t - last; now += d; last = t; } return Math.max(1, ...at.map((h, l) => (h >= .02 * at[1] ? l : 0)).filter(Boolean)); }
  // The hours when lots enter, as plant.release, or null when they enter at any time
  function entry(starts) {
    const n = starts.length; if (n < 60 || starts[n - 1] - starts[0] < 96) return null; const usual = median(starts.slice(1).map((b, i) => b - starts[i])), used = sorted([...new Set(starts.map(t => Math.trunc(mod(t, 24) * 4)))]);
    const gaps = used.slice(1).map((b, i) => [used[i] + 1, b]).filter(([a, b]) => b > a), last = [used[used.length - 1] + 1, 96 + used[0]], shut = [...gaps, last].filter(([a, b]) => (b - a) / 4 >= Math.max(.5, 3 * usual) && n * (b - a) / 96 >= 8); if (!shut.length) return null;
    const out = {}, night = shut.find(g => g[1] >= 96), breaks = shut.filter(g => g[1] < 96).map(([a, b]) => [a / 4, b / 4]); if (night) out.window = [(night[1] - 96) / 4, night[0] / 4]; if (breaks.length) out.breaks = breaks;
    const days = new Set(starts.map(t => mod(div(t, 24), 7))); let work = 7; while (work > 1 && !days.has(work - 1)) work--; if (work < 7 && starts[n - 1] - starts[0] >= 24 * 13) out.workdays = work; return out;
  }
  function changeover(rows, arrive, closes) {
    const quick = pairs(rows).filter(([a, b]) => a.product !== b.product).map(([a, b]) => b.start - a.end), top = quick.length >= 20 ? q(quick, .1) : Infinity;      // not longer than the quickest gaps with a change
    const queued = [[], []], rest = [[], []], waits = [[], []], few = g => Math.min(g[0].length, g[1].length);
    for (const [a, b] of pairs(rows)) { const t = arrive.get(id(b)); if (t == null || (closes && div(a.end, 24) !== div(b.start, 24))) continue; const k = a.product !== b.product ? 1 : 0; (t <= a.end ? queued : rest)[k].push(b.start - Math.max(t, a.end)); if (b.start - a.end > 1) waits[k].push(b.start - t); }
    const order = queued[0].length >= 5 && q(queued[0], .5) > .5 ? [waits, rest, queued] : few(queued) < 5 && few(rest) >= 5 ? [rest, queued] : [queued, rest];
    for (const [same, change] of order) if (change.length >= 5 && (same.length >= 5 || !closes)) return Math.max(0, Math.min(top, q(change, .5) - (same.length >= 5 ? q(same, .5) : 0))); return 0;
  }

  // ---- the plant
  function fit(rows) {
    const lots = group(rows, e => e.lot), position = new Map(), arrive = new Map(), stages = [], notes = [], crews = {}; lots.forEach(xs => xs.sort((a, b) => a.start - b.start || a.end - b.end)); const all = [...lots.values()], ends = common(all.map(xs => xs[xs.length - 1].stage)), begins = common(all.map(xs => xs[0].stage)), whole = new Set(all.filter(xs => xs[0].stage === begins && xs[xs.length - 1].stage === ends).map(xs => xs[0].lot));
    if (whole.size < 10) fail(`Menos de 10 lotes van de «${begins}» a «${ends}». Usa un histórico más largo.`);
    lots.forEach((xs, lot) => xs.forEach((e, i) => { if (whole.has(lot)) { if (!position.has(e.stage)) position.set(e.stage, []); position.get(e.stage).push(i / Math.max(1, xs.length - 1)); } if (i) arrive.set(id(e), xs[i - 1].end); }));
    const first = sorted(all.filter(xs => xs[0].stage === begins).map(xs => xs[0].start)), span = first[first.length - 1] - first[0], place = new Map([...position].map(([k, v]) => [k, mean(v)]));
    [...position.keys()].sort((a, b) => place.get(a) - place.get(b) || (a < b ? -1 : 1)).forEach(name => {
      const es = rows.filter(e => e.stage === name), stops = paused(es), dur = stops ? stops[2] : es.map(e => e.end - e.start), m = mean(dur), seen = new Set(es.map(e => e.lot)), share = [...seen].filter(l => whole.has(l)).length / whole.size, [open, days] = stops ? [null, 7] : windowOf(es.map(e => e.start), es.filter(e => arrive.has(id(e))).map(e => [arrive.get(id(e)), e.start])), res = new Set(es.map(e => e.resource).filter(Boolean));
      let peak = 0, now = 0; [...es.map(e => [e.start, 1]), ...es.map(e => [e.end, -1])].sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, d]) => { now += d; peak = Math.max(peak, now); });
      const turns = res.size ? turnsOf(es, res.size) : 0, servers = res.size && turns < res.size ? Math.max(1, turns, together(es)) : Math.max(1, res.size || peak), change = changeover(es, arrive, !!(open || stops)), idle = planned(es, arrive, change), before = "Espera antes de " + name; if (res.size && turns < res.size) notes.push(`${name}: ${res.size} nombres que se turnan, ${servers} a la vez. Cuento ${servers}, no ${res.size}.`);
      if (share >= .5 && !open && days === 7 && !stops) {
        const mixed = shuffled(es, arrive);
        if (idle.length >= 15) { if (q(idle, .1) > 1) { const lo = median(idle), sd = (q(idle, .75) - q(idle, .25)) / 1.35; stages.push({ name: before, kind: "wait", hours: round(lo, 2), cv: round(Math.min(1, sd / lo), 3), _before: name }); notes.push(`${name}: los lotes esperan unas ${h1(lo)} h aunque la máquina esté libre. Lo tomo como una espera prevista.`); } }
        else if (mixed && mixed[0] > 1) { stages.push({ name: before, kind: "wait", hours: round(mixed[0], 2), cv: round(Math.min(1, mixed[1] / mixed[0]), 3), _before: name }); notes.push(`${name}: siempre hay cola, pero los lotes no entran en el orden en que llegan. Lo tomo como una espera de unas ${h1(mixed[0])} h que cambia de un lote a otro; también podría ser una regla de prioridad.`); }
      }
      const s = { name, kind: "process", hours: round(m, 5), cv: m > 0 ? round(pstdev(dur) / m, 3) : 0 };
      if (share < .5) { s.kind = "hold"; s.p = round(share, 3); notes.push(`${name}: solo pasa el ${Math.round(100 * share)} % de los lotes. Lo tomo como un control que retiene.`); }
      else {
        s.servers = servers; if (!res.size && servers > 12) { s.kind = "wait"; delete s.servers; notes.push(`${name}: hasta ${servers} lotes a la vez y sin máquina indicada. Lo tomo como una espera.`); } if (change > .05) s.changeover = round(change, 2);
        const visits = es.length / seen.size; if (visits > 1.02) { s.retest_p = round(Math.min(.5, 1 - 1 / visits), 3); notes.push(`${name}: algunos lotes lo repiten.`); }
      }
      if (stops && s.kind === "process") { const [[a, b], work] = stops, n = together(es); s.crew = "Personas de " + name; crews[s.crew] = { shifts: [[a, b, n]], workdays: work }; notes.push(`${name}: hay lotes que se quedan a medias mientras está cerrado, así que hace falta gente. Cuento las horas de ${a} a ${b}, ${work} días a la semana y ${n} a la vez.`); }
      if (open) s.window = open; if (days < 7) s.workdays = days; stages.push(s);
    });
    if (!rows.some(e => e.resource)) notes.push("El histórico no dice qué máquina hizo cada lote, así que no puedo separar los cambios de producto ni las esperas previstas de las colas.");
    const count = [...group(all.map(xs => xs[0].product), x => x)].map(([p, v]) => [p, v.length]), few = Math.min(...count.map(c => c[1])), products = count.sort((a, b) => b[1] - a[1]).flatMap(([p, n]) => Array(Math.max(1, Math.min(6, Math.round(n / few)))).fill(p)), begun = all.filter(xs => xs[0].stage === begins).sort((a, b) => a[0].start - b[0].start).map(xs => xs[0].product), turns = xs => xs.slice(1).filter((x, i) => x !== xs[i]).length / Math.max(1, xs.length - 1), seen = turns(begun), run = seen ? Math.min(20, Math.floor(60 / products.length), Math.floor(turns([...products, ...products]) / seen + .5)) : 1, every = span / Math.max(1, first.length - 1), enter = entry(first); let pace = every; if (run > 1) notes.push(`Los lotes del mismo producto entran seguidos, unas ${run} veces más que si se fueran turnando.`);
    if (enter) {
      const cal = releaseCalendar({ release: enter }), end = first[first.length - 1], h = x => String(Math.floor(x)).padStart(2, "0") + ":" + String(Math.round(x % 1 * 60)).padStart(2, "0"); let t = first[0], hours = 0; while (t < end) { const e = Math.min(openUntil(t, cal), end); hours += e - t; t = nextOpen(Math.max(e, t + 1e-6), cal); } pace = hours / Math.max(1, first.length - 1);
      notes.push("Los lotes solo entran " + [enter.window ? `de ${h(enter.window[0])} a ${h(enter.window[1])}` : "", enter.breaks ? `con parón de ${enter.breaks.map(([a, b]) => `${h(a)} a ${h(b)}`).join(" y de ")}` : "", enter.workdays ? `${enter.workdays} días a la semana` : ""].filter(Boolean).join(", ") + ".");
      if (enter.window) {                                            // nobody starts anything outside those hours either: the machines close too, an hour later so that the last lots get through
        const [a, b] = enter.window, to = Math.min(24, b + 1), shut = stages.filter(s => { if (s.kind === "wait" || s.window || s.crew) return false; const xs = rows.filter(e => e.stage === s.name).map(e => e.start), hs = xs.map(t => mod(t, 24)); if (!hs.every(x => x >= a && x <= b + 1)) return false; s.window = [a, to]; if (enter.workdays && xs.every(t => mod(div(t, 24), 7) < enter.workdays)) s.workdays = enter.workdays; return true; });
        if (shut.length) notes.push(`Ningún trabajo empieza fuera de ese horario en ${shut.length === stages.length ? "ninguna etapa" : shut.map(s => s.name).join(", ")}: cuento con que están cerradas de ${h(to)} a ${h(a)}.`);
      }
    }
    const leads = all.filter(xs => whole.has(xs[0].lot)).sort((a, b) => a[0].start - b[0].start).map(xs => xs[xs.length - 1].end - xs[0].start), third = Math.floor(leads.length / 3); if (mean(leads.slice(-third)) > 1.5 * mean(leads.slice(0, third))) notes.push("El plazo crece a lo largo del histórico: entraba más de lo que la planta podía hacer, así que comparar plazos no es del todo justo.");
    return { note: "Estimada desde un histórico con line-sim. Es un punto de partida, no un modelo validado.", about: { title: "Planta desde un histórico", es: { title: "Planta desde un histórico" } }, stages, products: run > 1 ? products.flatMap(p => Array(run).fill(p)) : products, release_every: round(Math.max(pace, 1e-4), 5), ...(enter ? { release: enter } : {}), ...(Object.keys(crews).length ? { crews } : {}), horizon: every < .2 ? 336 : every < 12 ? 1680 : 3360, warmup: every < .2 ? 168 : 336, seed: 1, _route: [begins, ends], _estimates: notes };
  }
  // Lead time (days) and lots a week in the log: only lots with the whole route, first and last tenth left out
  function stats(rows, cfg) {
    const [a, b] = cfg._route, lots = [...group(rows, e => e.lot).values()], runs = lots.filter(xs => xs.some(e => e.stage === a) && xs.some(e => e.stage === b)).map(xs => [Math.min(...xs.map(e => e.start)), Math.max(...xs.map(e => e.end))]).sort((x, y) => x[0] - y[0] || x[1] - y[1]), k = Math.floor(runs.length / 10), mid = runs.length > 2 * k ? runs.slice(k, runs.length - k) : runs;
    const last = new Map(); rows.filter(e => e.stage === b).forEach(e => last.set(e.lot, Math.max(e.end, last.get(e.lot) ?? -Infinity))); const done = sorted([...last.values()]); return { lead: mean(mid.map(r => r[1] - r[0])) / 24, thr: (done.length - 1) / Math.max(done[done.length - 1] - done[0], 1e-9) * 168, lots: lots.length, whole: runs.length };
  }
  // The other way round: the log of a simulated run, to try the reader with a known answer. P and r: the plant and what simulate(P) returns
  function write(P, r, name = x => x) {
    const pad = x => String(x).padStart(2, "0"), when = h => { const d = new Date(T0 + Math.round(h * 3600) * 1000); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; }, out = [];
    r.batches.forEach(b => b.t.forEach(x => { const s = P.stages[x[0]]; if (x[2] >= P.warmup && x[2] <= P.horizon && ((s.kind === "process" && s.capacity == null) || (s.kind === "hold" && x[3] > x[2]))) out.push([x[2], b.id, x[0], [`L${String(b.id).padStart(5, "0")}`, name(b.p), name(s.name), s.kind === "process" ? `${name(s.name)} ${(x[5] || 0) + 1}` : "", when(x[2]), when(x[3])]]); }));
    return [["lote", "producto", "etapa", "maquina", "inicio", "fin"], ...out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(x => x[3])].map(x => x.map(cell).join(";")).join("\n") + "\n";
  }
  return { cells, separator, time, cell, read, heads, fit, stats, write, sheets, book, COLUMNS };
})();
if (typeof module !== "undefined") module.exports = LOTLOG;
