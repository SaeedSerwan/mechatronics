/*! Circuit Bench: draws a circuit as SVG (editor, thumbnails and picture export share this)
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {}, G = CB.G = 10;
  const esc = CB.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  CB.trace = ['#D32147', '#2A78D6', '#1BAF7A', '#EDA100', '#6250D6', '#E87BA4', '#008300', '#7A4A1E'];

  /** body box of a part on the sheet, in pixels */
  CB.bbox = function (p) {
    const d = CB.parts[p.t]; let [x0, y0, x1, y1] = d.box;
    if (d.note) { x1 = Math.max(20, 7.2 * String(CB.vals(p).text).length); return [p.x * G + x0, p.y * G + y0, p.x * G + x1, p.y * G + y1]; }
    if (d.net) { x1 = 14 + 7.5 * p.id.replace(/~\d+$/, '').length; if (p.t === 'LABEL') { const a = [[0, -9, x1, 9], [-9, 0, 9, x1], [-x1, -9, 0, 9], [-9, -x1, 9, 0]][p.r || 0]; void a; } if (p.r === 2 || p.f) return [p.x * G - x1, p.y * G + y0, p.x * G, p.y * G + y1]; return [p.x * G, p.y * G + y0, p.x * G + x1, p.y * G + y1]; }
    const q = [[x0, y0], [x1, y1]].map(([x, y]) => { if (p.f) x = -x; for (let k = (p.r || 0) & 3; k > 0; k--) [x, y] = [-y, x]; return [x, y]; });
    return [p.x * G + Math.min(q[0][0], q[1][0]), p.y * G + Math.min(q[0][1], q[1][1]), p.x * G + Math.max(q[0][0], q[1][0]), p.y * G + Math.max(q[0][1], q[1][1])];
  };
  const T = (x, y, s, c, a) => s ? `<text x="${x}" y="${y}" class="${c}"${a ? ` text-anchor="${a}"` : ''}>${esc(s)}</text>` : '';

  /** live: {v, i[], d, th} values of the part at the shown instant */
  CB.drawPart = function (p, live, color) {
    const d = CB.parts[p.t], q = CB.vals(p), X = p.x * G, Y = p.y * G; let s = '';
    if (d.note) return T(X, Y + 4, q.text, 'note');
    if (d.net) {
      const nm = p.id.replace(/~\d+$/, ''), w = 14 + 7.5 * nm.length, left = p.r === 2 || p.f, sg = left ? -1 : 1;
      if (d.probe) return `<g class="probe"${color ? ` style="--c:${color}"` : ''}><path d="M${X} ${Y}l${6 * sg}-9"/><circle cx="${X}" cy="${Y}" r="3.2"/><rect x="${left ? X - w : X}" y="${Y - 25}" width="${w}" height="16"/>${T(X + sg * w / 2, Y - 13, nm, 'tag', 'middle')}</g>`;
      return `<g class="label"><path d="M${X} ${Y}l${6 * sg}-8h${sg * (w - 6)}v16h${-sg * (w - 6)}Z"/>${T(X + sg * (w / 2 + 3), Y + 4, nm, 'tag', 'middle')}</g>`;
    }
    const tr = `translate(${X} ${Y})${p.r ? ` rotate(${90 * p.r})` : ''}${p.f ? ' scale(-1 1)' : ''}`;
    s += `<g transform="${tr}">${d.draw(q, live)}</g>`;
    if (d.up) s += `<g transform="translate(${X} ${Y})">${d.up(q)}</g>`;
    if (d.txt) for (const [x, y, t, k] of d.txt(q, live)) {
      let a = x, b = y; if (p.f) a = -a; for (let r = (p.r || 0) & 3; r > 0; r--) [a, b] = [-b, a];
      let an = k === 's' ? 'start' : k === 'e' ? 'end' : 'middle'; if (k === 's' || k === 'e') { const turn = ((p.f ? 2 : 0) + (p.r || 0)) % 4; if (turn === 2) an = k === 's' ? 'end' : 'start'; if (turn % 2) an = 'middle'; }
      if (k === 'l') { s += `<text x="${(X + a - 88).toFixed(1)}" y="${(Y + b + 6).toFixed(1)}" class="in lcd" textLength="176" lengthAdjust="spacingAndGlyphs">${esc(t).replace(/ /g, '\u00a0')}</text>`; continue; }
      s += T((X + a).toFixed(1), (Y + b + (k === 'b' ? 4.5 : 3.5)).toFixed(1), t, 'in' + (k === 'b' ? ' big' : k === 'i' ? ' it' : ''), an);
    }
    const B = CB.bbox(p), cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2, nm = d.hideName ? '' : p.id, vl = d.label ? d.label(q) : '';
    const two = d.pins.length === 2, vert = two && (d.pins[0][0] === 0) !== ((p.r || 0) % 2 === 1), lab = d.lab;
    if (lab === 'topright') s += T(cx + 4, B[1] + (p.t === 'T555' || p.t === 'UNO' || p.t === 'LCD' ? -8 : 6), nm, 'nm');
    else if (lab === 'src' && vert) { const x = p.f ? B[2] + 6 : B[0] - 6, an = p.f ? 'start' : 'end'; s += T(x, cy - 2, nm, 'nm', an) + T(x, cy + 11, vl, 'vl', an); }
    else if (lab === 'left' && (p.r || 0) % 2) s += T(cx, B[3] + 14, nm, 'nm', 'middle');
    else if (lab === 'left') s += T(B[0] - 6, cy + 4, nm, 'nm', 'end');
    else if (lab === 'right' || vert || (lab === 'top' && (p.r || 0) % 2)) { const l = lab === 'right' && p.f, x = l ? B[0] - 6 : B[2] + 6, an = l ? 'end' : 'start'; s += nm && vl ? T(x, cy - 2, nm, 'nm', an) + T(x, cy + 11, vl, 'vl', an) : T(x, cy + 4, nm || vl, nm ? 'nm' : 'vl', an); }
    else if (lab === 'top') s += nm ? T(cx, B[1] - 19, nm, 'nm', 'middle') + T(cx, B[1] - 6, vl, 'vl', 'middle') : T(cx, B[1] - 5, vl, 'vl', 'middle');
    else s += T(cx, B[1] - 6, nm, 'nm', 'middle') + T(cx, B[3] + 14, vl, 'vl', 'middle');
    return s;
  };
  /** joints: places where three or more wire ends or pins meet */
  CB.joints = function (c, nets) {
    const n = new Map(), add = (k, v) => n.set(k, (n.get(k) || 0) + v);
    for (const s of nets.segs) { add(s.a, 1); add(s.b, 1); }
    for (const p of c.parts) if (CB.parts[p.t].draw && !CB.parts[p.t].probe) for (const k of nets.pin[p.id]) add(k, 1);
    return [...n].filter(([, v]) => v > 2).map(([k]) => nets.pts.get(k));
  };
  CB.bounds = function (c) {
    let b = [Infinity, Infinity, -Infinity, -Infinity]; const add = (x, y) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; };
    for (const p of c.parts) { const q = CB.bbox(p); add(q[0] - (CB.parts[p.t].lab === 'src' || CB.parts[p.t].lab === 'left' ? 82 : 14), q[1] - 14); add(q[2] + (CB.parts[p.t].net || CB.parts[p.t].note ? 4 : 44), q[3] + 16); for (const k of CB.pins(p)) add(k[0] * G, k[1] * G); }
    for (const w of c.wires) { add(w[0] * G, w[1] * G); add(w[2] * G, w[3] * G); }
    return isFinite(b[0]) ? b : [-200, -150, 200, 150];
  };
  CB.probeColors = c => { const o = {}; CB.signals(c).forEach((s, i) => { o[s] = CB.trace[i % CB.trace.length]; }); return o; };

  const CSS = `.sch path,.sch circle,.sch rect{fill:none;stroke:#1d1d1f;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.sch .body{fill:#fff}.sch .fill{fill:#1d1d1f}.sch .thin{stroke-width:1.2}.sch .heavy{stroke-width:2.6}.sch .dash{stroke-width:1;stroke-dasharray:3 3}.sch line.w{stroke:#1d1d1f;stroke-width:1.6;stroke-linecap:round}.sch .dot{fill:#1d1d1f;stroke:none}.sch text{font:12px "IBM Plex Sans",Arial,sans-serif;fill:#1d1d1f;paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}.sch .in,.sch .tag{stroke:none}.sch .nm{font-weight:600}.sch .vl{fill:#55555a}.sch .in{font-size:10px}.sch .in.big{font-size:13px;font-weight:600}.sch .in.it{font-style:italic;font-size:12px}.sch .in.lcd{font:600 18px ui-monospace,Consolas,monospace;fill:#23320a}.sch .note{fill:#55555a;font-size:12.5px}.sch .probe path{stroke:var(--c,#D32147);stroke-width:1.4}.sch .probe circle,.sch .probe rect{fill:var(--c,#D32147);stroke:none}.sch .probe text{fill:#fff;font-weight:600;font-size:11px}.sch .label path{fill:#fff;stroke-width:1.2}.sch .label text{font-size:11px;font-weight:500}`;
  CB.schematicCSS = CSS;
  /** a complete, self-contained SVG picture */
  CB.picture = function (c, o) {
    o = o || {}; const nets = CB.nets(c), col = CB.probeColors(c), b = CB.bounds(c), m = o.margin === undefined ? 14 : o.margin, w = b[2] - b[0] + 2 * m, h = b[3] - b[1] + 2 * m;
    let s = c.wires.map(q => `<line class="w" x1="${q[0] * G}" y1="${q[1] * G}" x2="${q[2] * G}" y2="${q[3] * G}"/>`).join('');
    s += c.parts.filter(p => !CB.parts[p.t].net).map(p => CB.drawPart(p)).join('') + CB.joints(c, nets).map(q => `<circle class="dot" cx="${q[0] * G}" cy="${q[1] * G}" r="2.8"/>`).join('') + c.parts.filter(p => CB.parts[p.t].net).map(p => CB.drawPart(p, null, col[`V(${p.id})`])).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" class="sch" viewBox="${b[0] - m} ${b[1] - m} ${w} ${h}"${o.size ? ` width="${w * o.size}" height="${h * o.size}"` : ''} role="img" aria-label="${esc(c.title)}">${o.css === false ? '' : `<style>${CSS}</style>`}${o.bg ? `<rect x="${b[0] - m}" y="${b[1] - m}" width="${w}" height="${h}" style="fill:${o.bg};stroke:none"/>` : ''}${s}</svg>`;
  };
})(typeof window !== 'undefined' ? window : globalThis);
