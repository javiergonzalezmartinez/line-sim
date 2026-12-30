// A small PDF writer: A4 pages, Helvetica (built into every reader), text, bars and rules. No library, so it also works offline.
// const d = pdf("Title"); d.text(x, y, "...", {size, bold, color, right}); d.rect(x, y, w, h, color); d.page(); d.bytes(). Points, y from the top.
const pdf = (() => {
  // widths of Helvetica for the characters 32 to 126, in thousandths of the size (Adobe font metrics); accented letters are as wide as the plain ones
  const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...Array(10).fill(556), 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const EXTRA = { "€": 0x80, "…": 0x85, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "−": 0x96, "—": 0x97, "‘": 0x91, "’": 0x92, "\u00a0": 0x20 };
  const code = c => (c in EXTRA ? EXTRA[c] : c.charCodeAt(0) >= 32 && c.charCodeAt(0) < 127 || c.charCodeAt(0) >= 0xa1 && c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3f);      // WinAnsi; anything else is "?"
  const wide = c => { const p = c.normalize("NFD").charCodeAt(0); return c === "€" || c === "–" || c === "−" ? 556 : c === "…" || c === "—" ? 1000 : p >= 32 && p < 127 ? W[p - 32] : 556; };
  const width = (t, size, bold) => [...t].reduce((a, c) => a + wide(c), 0) / 1000 * size * (bold ? 1.06 : 1);
  function wrap(t, max, size, bold) { const out = [""]; for (const w of t.split(" ")) { const l = out[out.length - 1], n = l ? l + " " + w : w; if (width(n, size, bold) <= max || !l) out[out.length - 1] = n; else out.push(w); } return out; }
  const n = x => String(+x.toFixed(2)), rgb = h => [1, 3, 5].map(i => n(parseInt(h.slice(i, i + 2), 16) / 255)).join(" ");
  return title => {
    const pages = [[]], H = 842; let P = pages[0];
    const str = t => "(" + [...t].map(c => { const k = code(c); return k === 40 || k === 41 || k === 92 ? "\\" + String.fromCharCode(k) : k > 126 ? "\\" + k.toString(8).padStart(3, "0") : String.fromCharCode(k); }).join("") + ")";
    return {
      width, wrap, W: 595, H, pages, page() { P = []; pages.push(P); }, on(i) { P = pages[i]; },
      text(x, y, t, o = {}) { const s = o.size || 10; P.push(`BT /${o.bold ? "F2" : "F1"} ${s} Tf ${rgb(o.color || "#0b0b0b")} rg ${n(o.right ? x - width(t, s, o.bold) : x)} ${n(H - y)} Td ${str(t)} Tj ET`); },
      rect(x, y, w, h, color) { P.push(`${rgb(color)} rg ${n(x)} ${n(H - y - h)} ${n(w)} ${n(h)} re f`); },
      bytes() {
        const obj = [], put = s => obj.push(s), kids = pages.map((_, i) => `${5 + 2 * i} 0 R`).join(" ");
        put("<< /Type /Catalog /Pages 2 0 R /Lang (es) >>"); put(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`); for (const f of ["Helvetica", "Helvetica-Bold"]) put(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
        pages.forEach((p, i) => { const s = p.join("\n"); put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`); put(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }); put(`<< /Title ${str(title)} /Producer (line-sim) >>`);
        let out = "%PDF-1.4\n"; const at = obj.map((o, i) => { const a = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return a; }), x = out.length;
        out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info ${obj.length} 0 R >>\nstartxref\n${x}\n%%EOF\n`;
        return Uint8Array.from(out, c => c.charCodeAt(0));
      }
    };
  };
})();
if (typeof module !== "undefined") module.exports = pdf;
