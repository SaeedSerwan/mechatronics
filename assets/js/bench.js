/*! Circuit Bench: the editor
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function () {
  'use strict';
  const CB = window.CB, G = CB.G, $ = id => document.getElementById(id), esc = CB.esc, P = CB.parts;
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
  let c = CB.blank(), sel = new Set(), tool = { k: 'select' }, view = { x: 0, y: 0, k: 1.4 }, hist = [], hp = -1, nets = CB.nets(c), res = null, live = null, clip = null, lab = null, stale = false, badId = [];
  let play = { on: false, f: 1, last: 0 }, lastMs = 0, side = 'props', mouse = null, plot;
  const part = id => c.parts.find(p => p.id === id), snap = v => Math.round(v / G);
  const single = () => { if (sel.size !== 1) return null; const s = [...sel][0]; return s[0] === 'p' ? part(s.slice(2)) : null; };

  /* ------------------------------------------------------------- history */
  function commit(keepRes) {
    if (side === 'check') { side = lab ? 'guide' : 'props'; report = null; badId = []; }
    CB.tidy(c); nets = CB.nets(c); const s = JSON.stringify(c);
    if (hist[hp] !== s) { hist = hist.slice(0, hp + 1); hist.push(s); if (hist.length > 200) hist.shift(); hp = hist.length - 1; }
    keepLast(); if (!keepRes) changed(); draw(); if (lab) guideStale();
  }
  function go(d) { if (!hist[hp + d]) return; hp += d; c = JSON.parse(hist[hp]); sel.clear(); nets = CB.nets(c); changed(); $('title').value = c.title; settings(); draw(); props(); code(); }
  let auto = 0;
  function changed() { stale = true; live = null; badId = []; stop(); if (res && lastMs < 700) { clearTimeout(auto); auto = setTimeout(() => run(true), 140); } }
  function load(o, keep) { c = o; sel.clear(); res = null; live = null; stop(); dock = 'plot'; unoId = null; hist = []; hp = -1; nets = CB.nets(c); $('title').value = c.title; if (!keep) { lab = null; $('side-tabs').hidden = true; side = 'props'; } commit(true); settings(); props(); output(); own = false; fit(); }

  /* ------------------------------------------------------------- drawing */
  const wire = (w, k) => `<line class="w${k || ''}" x1="${w[0] * G}" y1="${w[1] * G}" x2="${w[2] * G}" y2="${w[3] * G}"/>`;
  function frameIndex() { if (!res) return 0; const r = res[0]; return r.kind === 'tran' || r.kind === 'sweep' ? Math.round(play.f * (r.n - 1)) : 0; }
  function draw(dt) {
    const k = frameIndex(), L = live, col = CB.probeColors(c);
    $('g-wires').innerHTML = L ? L.wires(k) : c.wires.map(w => wire(w)).join('');
    $('g-flow').innerHTML = L ? L.dots(k, dt || 0) : '';
    const J = CB.joints(c, nets).map(q => `<circle class="dot" cx="${q[0] * G}" cy="${q[1] * G}" r="2.8"/>`).join('');
    const one = p => `<g class="part${badId.includes(p.id) ? ' bad' : ''}">${CB.drawPart(p, L && L.part(p, k), col[`V(${p.id})`])}</g>`;
    $('g-parts').innerHTML = c.parts.filter(p => !P[p.t].net).map(one).join('') + J + c.parts.filter(p => P[p.t].net).map(one).join('') + (L && res[0].kind === 'dc' ? badges(k) : '');
    over(); $('empty').hidden = c.parts.length > 0 || tool.k !== 'select';
  }
  function badges(k) {                                      // DC: voltage of every net, next to its longest wire
    const best = {}; c.wires.forEach((w, i) => { const n = nets.wnet[i], l = Math.abs(w[2] - w[0]) * 1.2 + Math.abs(w[3] - w[1]); if (n && (!best[n] || l > best[n].l)) best[n] = { l, w }; });
    return Object.entries(best).map(([n, b]) => { const s = CB.fmt(live.volt(+n, k), 'V', 3), W = 8 + s.length * 6.2, h = b.w[1] === b.w[3], x = (b.w[0] + b.w[2]) / 2 * G, y = (b.w[1] + b.w[3]) / 2 * G; return `<g class="badge"><rect x="${x - W / 2}" y="${y - (h ? 21 : 8)}" width="${W}" height="16"/><text x="${x}" y="${y - (h ? 9 : -4)}" text-anchor="middle">${s}</text></g>`; }).join('');
  }
  function over() {
    let s = '';
    for (const q of sel) if (q[0] === 'p') { const p = part(q.slice(2)); if (!p) continue; const b = CB.bbox(p); s += `<rect class="sel" x="${b[0] - 5}" y="${b[1] - 5}" width="${b[2] - b[0] + 10}" height="${b[3] - b[1] + 10}"/>`; } else { const w = c.wires[+q.slice(2)]; if (w) s += wire(w, ' wsel'); }
    if (tool.k === 'place' && mouse) s += `<g class="ghost">${CB.drawPart(Object.assign({}, tool.p, { x: snap(mouse[0]), y: snap(mouse[1]) }))}</g>`;
    if (tool.wire && mouse) { s += elbow(tool.wire).map(w => wire(w, ' new')).join(''); }
    if (hot && (tool.k === 'wire' || tool.k === 'select')) s += `<circle class="hot" cx="${hot[0] * G}" cy="${hot[1] * G}" r="5"/>`;
    if (box) s += `<rect class="marq" x="${Math.min(box[0], box[2])}" y="${Math.min(box[1], box[3])}" width="${Math.abs(box[2] - box[0])}" height="${Math.abs(box[3] - box[1])}"/>`;
    $('g-over').innerHTML = s;
  }
  function setView() { const t = `translate(${view.x} ${view.y}) scale(${view.k})`; $('world').setAttribute('transform', t); $('grid').setAttribute('patternTransform', t); $('grid').style.display = view.k < 0.5 ? 'none' : ''; }
  function size() { const r = $('sheet').getBoundingClientRect(); for (const e of [$('svg'), $('paper')]) { e.setAttribute('width', r.width); e.setAttribute('height', r.height); } }
  function fit() { const r = $('sheet').getBoundingClientRect(), b = CB.bounds(c), w = b[2] - b[0], h = b[3] - b[1]; view.k = c.parts.length ? Math.max(0.3, Math.min(2, (r.width - 50) / w, (r.height - 50) / h)) : 1.4; view.x = r.width / 2 - (b[0] + w / 2) * view.k; view.y = r.height / 2 - (b[1] + h / 2) * view.k; setView(); }
  function zoom(f, x, y) { own = true; const r = $('sheet').getBoundingClientRect(); if (x === undefined) { x = r.width / 2; y = r.height / 2; } const k = Math.max(0.25, Math.min(5, view.k * f)); f = k / view.k; view.x = x - (x - view.x) * f; view.y = y - (y - view.y) * f; view.k = k; setView(); }

  /* ----------------------------------------------------------- hit tests */
  let hot = null, box = null;
  const world = e => { const r = $('sheet').getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
  function pinAt(m) {                                       // nearest pin or free wire end
    let b = null, d = Math.max(6, 9 / view.k); const t = (x, y) => { const q = Math.hypot(x * G - m[0], y * G - m[1]); if (q < d) { d = q; b = [x, y]; } };
    for (const p of c.parts) if (!P[p.t].probe) for (const q of CB.pins(p)) t(q[0], q[1]); for (const w of c.wires) { t(w[0], w[1]); t(w[2], w[3]); } return b;
  }
  function partAt(m) { for (let i = c.parts.length - 1; i >= 0; i--) { const p = c.parts[i], b = CB.bbox(p), g = P[p.t].net ? 1 : 3; if (m[0] >= b[0] - g && m[0] <= b[2] + g && m[1] >= b[1] - g && m[1] <= b[3] + g) return p; } return null; }
  function wireAt(m) { const d = Math.max(4, 6 / view.k); return c.wires.findIndex(w => m[0] >= w[0] * G - d && m[0] <= w[2] * G + d && m[1] >= w[1] * G - d && m[1] <= w[3] * G + d); }
  function elbow(o) { const a = o.from, b = hot || [snap(mouse[0]), snap(mouse[1])]; if (a[0] === b[0] && a[1] === b[1]) return []; if (a[0] === b[0] || a[1] === b[1]) return [[...a, ...b]]; if (o.dir === null) o.dir = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 'h' : 'v'; const m = o.dir === 'h' ? [b[0], a[1]] : [a[0], b[1]]; return [[...a, ...m], [...m, ...b]]; }

  /* ------------------------------------------------------------- pointer */
  let g = null; const touch = new Map();
  function down(e) {
    if (e.target.closest('a')) return; const sheet = $('sheet'); sheet.focus({ preventScroll: true }); try { sheet.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
    touch.set(e.pointerId, [e.clientX, e.clientY]); mouse = world(e); hot = tool.k === 'place' || tool.k === 'iprobe' ? null : pinAt(mouse);
    if (touch.size === 2) { g = { k: 'pinch', d: pinch() }; tool.wire = null; box = null; return; }
    if (e.button === 1 || space) { g = { k: 'pan', x: e.clientX, y: e.clientY }; return; }
    if (e.button) return;
    if (tool.k === 'place') { place(); return; }
    if (tool.k === 'iprobe') { const p = partAt(mouse); if (p && P[p.t].m) addSignal(`I(${p.id})`); setTool('select'); return; }
    if (tool.wire) { click(e); return; }
    const p = hot ? null : partAt(mouse), w = p || hot ? -1 : wireAt(mouse);
    if (hot || tool.k === 'wire') { const a = hot || [snap(mouse[0]), snap(mouse[1])]; tool.wire = { from: a, dir: null, start: a }; g = { k: 'wire', x: e.clientX, y: e.clientY }; over(); return; }
    if (p || w >= 0) {
      const id = p ? 'p:' + p.id : 'w:' + w; if (e.shiftKey || e.ctrlKey || e.metaKey) { sel.has(id) ? sel.delete(id) : sel.add(id); } else if (!sel.has(id)) { sel = new Set([id]); }
      side = 'props'; props(); over(); g = { k: 'move', from: [snap(mouse[0]), snap(mouse[1])], base: JSON.stringify(c), d: [0, 0] }; return;
    }
    if (e.pointerType === 'touch') { g = { k: 'pan', x: e.clientX, y: e.clientY, tap: true }; return; }
    if (!e.shiftKey) sel.clear(); box = [...mouse, ...mouse]; g = { k: 'box' }; over(); props();
  }
  const pinch = () => { const [a, b] = [...touch.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
  function move(e) {
    if (touch.has(e.pointerId)) touch.set(e.pointerId, [e.clientX, e.clientY]); mouse = world(e);
    if (g && g.k === 'pinch' && touch.size === 2) { const q = pinch(), r = $('sheet').getBoundingClientRect(); view.x += q.x - g.d.x; view.y += q.y - g.d.y; zoom(q.d / g.d.d, q.x - r.left, q.y - r.top); g.d = q; return; }
    if (g && g.k === 'pan') { own = true; view.x += e.clientX - g.x; view.y += e.clientY - g.y; if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 2) g.tap = false; g.x = e.clientX; g.y = e.clientY; setView(); return; }
    if (g && g.k === 'box') { box[2] = mouse[0]; box[3] = mouse[1]; over(); return; }
    if (g && g.k === 'move') { const d = [snap(mouse[0]) - g.from[0], snap(mouse[1]) - g.from[1]]; if (d[0] !== g.d[0] || d[1] !== g.d[1]) { g.d = d; c = JSON.parse(g.base); shift(d[0], d[1]); nets = CB.nets(c); live = null; draw(); } return; }
    hot = tool.k === 'place' || tool.k === 'iprobe' ? null : pinAt(mouse); if (hot && tool.wire && hot[0] === tool.wire.from[0] && hot[1] === tool.wire.from[1]) hot = null;
    if (tool.wire && !hot) { const w = c.wires.find(q => CB.onWire(q, snap(mouse[0]), snap(mouse[1]))); if (w) hot = [snap(mouse[0]), snap(mouse[1])]; }
    over(); tip(e);
  }
  function up(e) {
    touch.delete(e.pointerId); const o = g; g = null; if (!o) return;
    if (o.k === 'wire') { if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > 6) click(e); return; }
    if (o.k === 'box') { const [x0, y0, x1, y1] = [Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.max(box[0], box[2]), Math.max(box[1], box[3])]; box = null; if (x1 - x0 > 4 || y1 - y0 > 4) { for (const p of c.parts) { const b = CB.bbox(p); if (b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0) sel.add('p:' + p.id); } c.wires.forEach((w, i) => { if (w[0] * G >= x0 && w[2] * G <= x1 && w[1] * G >= y0 && w[3] * G <= y1) sel.add('w:' + i); }); } over(); props(); return; }
    if (o.k === 'pan' && o.tap) { sel.clear(); over(); props(); return; }
    if (o.k === 'move' && (o.d[0] || o.d[1])) { keepSel(() => commit()); props(); }
    else if (o.k === 'move' && sel.size > 1 && !e.shiftKey && !e.ctrlKey && !e.metaKey) { const p = partAt(world(e)); if (p) { sel = new Set(['p:' + p.id]); over(); props(); } }
  }
  function keepSel(f) { const ids = [...sel].filter(q => q[0] === 'p'); f(); sel = new Set(ids.filter(q => part(q.slice(2)))); over(); }
  function click() {                                        // wire: add a corner or finish
    const o = tool.wire, W = elbow(o), end = hot || [snap(mouse[0]), snap(mouse[1])]; if (!W.length) { if (tool.again) finish(); tool.again = false; return; }
    const joins = !!hot; c.wires.push(...W); if (joins) finish(); else { const l = W[W.length - 1]; o.from = end; o.dir = l[0] === l[2] ? 'h' : 'v'; tool.again = true; nets = CB.nets(c); live = null; draw(); }
  }
  function finish() { tool.wire = null; hot = null; commit(); }
  /** move the selection; wires attached to it stretch and stay square */
  function shift(dx, dy) {
    const mv = new Set(), ps = new Set([...sel].filter(q => q[0] === 'p').map(q => q.slice(2))), ws = new Set([...sel].filter(q => q[0] === 'w').map(q => +q.slice(2)));
    const still = new Set(); for (const p of c.parts) for (const q of CB.pins(p)) (ps.has(p.id) ? mv : still).add(q[0] + ',' + q[1]);
    for (const i of ws) { const w = c.wires[i]; for (const k of [w[0] + ',' + w[1], w[2] + ',' + w[3]]) mv.add(k); }
    for (const p of c.parts) if (ps.has(p.id)) { p.x += dx; p.y += dy; }
    const out = [];
    c.wires.forEach((w, i) => {
      let a = ws.has(i) || mv.has(w[0] + ',' + w[1]), b = ws.has(i) || mv.has(w[2] + ',' + w[3]); const v = w[0] === w[2], q = [w[0] + (a ? dx : 0), w[1] + (a ? dy : 0), w[2] + (b ? dx : 0), w[3] + (b ? dy : 0)];
      if (a === b || q[0] === q[2] || q[1] === q[3]) { out.push(q); return; }
      // keep the run at the fixed end in its direction, put the corner next to the moving end
      const f = a ? [q[2], q[3]] : [q[0], q[1]], m = a ? [q[0], q[1]] : [q[2], q[3]], k = v ? [f[0], m[1]] : [m[0], f[1]]; out.push([...f, ...k], [...k, ...m]);
    });
    if (ws.size || ps.size) for (const k of mv) if (still.has(k)) { const [x, y] = k.split(',').map(Number); if (dx && dy) out.push([x, y, x + dx, y], [x + dx, y, x + dx, y + dy]); else out.push([x, y, x + dx, y + dy]); }
    c.wires = out;
  }

  /* --------------------------------------------------------------- edits */
  function setTool(k, extra) { tool = Object.assign({ k }, extra); hot = null; for (const b of ['select', 'wire', 'probe', 'iprobe']) $('t-' + b).classList.toggle('on', b === k || (b === 'probe' && k === 'place' && tool.p.t === 'PROBE')); $('sheet').dataset.tool = k; document.querySelectorAll('#parts button').forEach(b => b.classList.toggle('on', k === 'place' && b.dataset.t === tool.p.t));
    $('hint').textContent = { select: '', wire: 'Click a pin or point, click to add corners, click a pin to finish.', place: 'Click on the sheet to place. R rotates, hold Shift to place several.', iprobe: 'Click a part to plot the current through it.' }[k] || ''; draw(); }
  const arm = t => setTool('place', { p: { id: CB.nextId(c, t), t, x: 0, y: 0, r: 0, f: 0, p: {} } });
  function place() { own = true;
    const p = Object.assign({}, tool.p, { x: snap(mouse[0]), y: snap(mouse[1]), p: Object.assign({}, tool.p.p) }); p.id = CB.nextId(c, p.t); c.parts.push(p);
    const q = CB.pins(p); if (q.length === 2) { const i = c.wires.findIndex(w => CB.onWire(w, q[0][0], q[0][1]) && CB.onWire(w, q[1][0], q[1][1])); if (i >= 0) { const w = c.wires[i], [a, b] = q[0][0] + q[0][1] < q[1][0] + q[1][1] ? q : [q[1], q[0]]; c.wires.splice(i, 1, [w[0], w[1], ...a], [...b, w[2], w[3]]); } }   // dropped onto a wire: cut the wire
    if (p.t === 'UNO') { unoId = p.id; c.sim.mode = 'tran'; if (c.sim.stop === '10m') c.sim.stop = '2'; settings(); }
    sel = new Set(['p:' + p.id]); side = 'props'; const again = shiftKey; keepSel(() => commit()); if (p.t === 'UNO') code('code'); if (again) arm(p.t); else setTool('select'); props();
  }
  function turn(flip) {
    if (tool.k === 'place') { if (flip) tool.p.f ^= 1; else tool.p.r = (tool.p.r + 1) & 3; over(); return; }
    const ps = [...sel].filter(q => q[0] === 'p').map(q => part(q.slice(2))).filter(Boolean); if (!ps.length) return;
    const cx = ps.length > 1 ? Math.round(ps.reduce((a, p) => a + p.x, 0) / ps.length) : ps[0].x, cy = ps.length > 1 ? Math.round(ps.reduce((a, p) => a + p.y, 0) / ps.length) : ps[0].y;
    for (const p of ps) { if (flip) { p.x = 2 * cx - p.x; p.f = p.f ? 0 : 1; if (p.r & 1) p.r = (p.r + 2) & 3; } else { [p.x, p.y] = [cx - (p.y - cy), cy + (p.x - cx)]; p.r = ((p.r || 0) + 1) & 3; } }
    keepSel(() => commit());
  }
  function del() { if (!sel.size) return; const ps = new Set([...sel].filter(q => q[0] === 'p').map(q => q.slice(2))), ws = new Set([...sel].filter(q => q[0] === 'w').map(q => +q.slice(2))); c.parts = c.parts.filter(p => !ps.has(p.id)); c.wires = c.wires.filter((w, i) => !ws.has(i)); sel.clear(); commit(); settings(); props(); code(); }
  function copy() { const ps = [...sel].filter(q => q[0] === 'p').map(q => part(q.slice(2))); if (!ps.length) return; clip = JSON.stringify({ parts: ps, wires: [...sel].filter(q => q[0] === 'w').map(q => c.wires[+q.slice(2)]) }); }
  function paste() { if (!clip) return; const o = JSON.parse(clip); sel.clear(); for (const p of o.parts) { p.x += 3; p.y += 3; p.id = P[p.t].net && p.t === 'LABEL' ? labelId(p.id.replace(/~\d+$/, '')) : CB.nextId(c, p.t); c.parts.push(p); sel.add('p:' + p.id); } for (const w of o.wires) c.wires.push(w.map(v => v + 3)); clip = JSON.stringify(o); keepSel(() => commit()); props(); }
  const labelId = (nm, self) => { let id = nm, k = 2; while (c.parts.some(p => p !== self && p.id === id)) id = nm + '~' + k++; return id; };
  function rename(p, v) {
    v = v.trim().replace(/\s+/g, '_').replace(/[^\w]/g, ''); if (!/^[A-Za-z_]/.test(v)) return note('Names start with a letter and use letters, digits and _.');
    const old = p.id; if (P[p.t].net) v = labelId(v, p); else if (c.parts.some(q => q !== p && q.id === v)) return note(`${v} is already used.`);
    p.id = v; const re = new RegExp(`([(,])${old}([),])`, 'g'); c.sig = c.sig.map(s => s.replace(re, `$1${v}$2`)); for (const k of ['sid', 'pid']) if (c.sim[k] === old) c.sim[k] = v; sel = new Set(['p:' + v]); keepSel(() => commit()); settings(); props();
  }
  const keepLast = () => { if (!document.body.classList.contains('embed')) store.set('cb:last', c); };
  let nt = 0; const note = s => { $('hint').textContent = s; clearTimeout(nt); nt = setTimeout(() => { $('hint').textContent = ''; }, 5000); };

  /* -------------------------------------------------- tooltip on the sheet */
  function tip(e) {
    const T = $('tip'); let s = ''; if (tool.k === 'select' && !tool.wire) {
      if (hot) { const n = nets.at(hot[0], hot[1]), l = []; for (const p of c.parts) CB.pins(p).forEach((q, i) => { if (q[0] === hot[0] && q[1] === hot[1] && P[p.t].pn) l.push(`${p.id} ${P[p.t].pn[i]}`); }); s = l.join(', '); if (live && n >= 0) s += (s ? ': ' : '') + CB.fmt(live.volt(n, frameIndex()), 'V'); }
      else if (live) { const p = partAt(mouse), i = p ? -1 : wireAt(mouse); if (i >= 0) s = CB.fmt(live.volt(nets.wnet[i], frameIndex()), 'V'); else if (p) { const L = live.part(p, frameIndex()); if (L && L.i.length === 2 && P[p.t].pins.length === 2) s = `${p.id}: ${CB.fmt(L.v, 'V')}, ${CB.fmt(L.i[0], 'A')}`; else if (L && p.t === 'MOTOR') s = `${p.id}: ${CB.fmt(L.w, 'rad/s')}, ${CB.fmt(L.i[0], 'A')}`; } }
    }
    T.hidden = !s; if (s) { T.textContent = s; const r = $('sheet').getBoundingClientRect(); T.style.left = Math.min(r.width - 170, e.clientX - r.left + 14) + 'px'; T.style.top = (e.clientY - r.top + 16) + 'px'; }
  }

  /* ---------------------------------------------------------- parts list */
  function icon(t) { const p = { id: '', t, x: 0, y: 0, r: 0, f: 0, p: {} }, d = P[t]; if (d.note) return '<svg viewBox="-22 -22 44 44" class="sch"><text x="0" y="6" text-anchor="middle" style="font-size:20px">T</text></svg>'; if (d.net) { p.id = d.probe ? 'V' : 'net'; return `<svg viewBox="-12 ${d.probe ? -32 : -21} 56 42" class="sch">${CB.drawPart(p)}</svg>`; } const m = Math.max(...d.pins.flat().map(v => Math.abs(v) * G), ...d.box.map(Math.abs)) + 3; return `<svg viewBox="${-m} ${-m} ${2 * m} ${2 * m}" class="sch">${d.draw(CB.vals(p))}${d.up ? d.up(CB.vals(p)) : ''}</svg>`; }
  function palette() {
    const f = $('find').value.trim().toLowerCase();
    $('parts').innerHTML = CB.cats.map(cat => { const l = Object.keys(P).filter(t => P[t].cat === cat && (!f || (P[t].name + ' ' + cat).toLowerCase().includes(f))); return l.length ? `<details${f || ['Sources', 'Passive', 'Semiconductors', 'Meters and labels'].includes(cat) || (lab && CB.cats.indexOf(cat) < 2) ? ' open' : ''}><summary>${cat}</summary><div>${l.map(t => `<button data-t="${t}" title="${esc(P[t].name)}${P[t].key ? ' (' + P[t].key + ')' : ''}">${icon(t)}<span>${esc(P[t].name)}</span></button>`).join('')}</div></details>` : ''; }).join('') || '<p class="none">No part with that name.</p>';
  }

  /* ---------------------------------------------------------- properties */
  const limits = q => 'Limits: ' + [q.v && q.v < 1e6 ? CB.fmt(q.v, 'V', 3) : '', CB.fmt(q.i, 'A', 3), CB.fmt(q.p, 'W', 3) + ' without a heat sink'].filter(Boolean).join(', ') + '.';
  function props() {
    const E = $('props'), p = single(); $('guide').hidden = !(lab && side === 'guide'); E.hidden = !!(lab && side === 'guide'); document.querySelectorAll('#side-tabs button').forEach(b => b.classList.toggle('on', b.dataset.s === side));
    if (side === 'check' && report) { E.innerHTML = report; E.querySelectorAll('[data-ids]').forEach(b => { b.onclick = () => { badId = b.dataset.ids ? b.dataset.ids.split(' ') : []; draw(); }; }); const x = E.querySelector('.close'); x.onclick = () => { side = lab ? 'guide' : 'props'; report = null; badId = []; draw(); props(); }; return; }
    if (!p) {
      if (sel.size) { E.innerHTML = `<h2>${sel.size} selected</h2><p class="dim">Drag to move. Wires stay connected.</p>`; return; }
      E.innerHTML = `<h2>Notes</h2><textarea id="desc" rows="9" aria-label="Notes about this circuit" placeholder="What does this circuit do?">${esc(c.desc)}</textarea><p class="dim">Select a part to change its values.</p>`;
      $('desc').onchange = e => { c.desc = e.target.value; commit(true); }; return;
    }
    const d = P[p.t], v = CB.vals(p); let s = `<h2>${esc(d.name)}</h2>`;
    if (!d.ground && !d.note) s += `<label class="f"><span>Name</span><input id="nm" value="${esc(p.id.replace(/~\d+$/, ''))}" spellcheck="false" autocomplete="off"></label>`; if (d.tip) s += `<p class="dim">${d.tip}</p>`;
    for (const q of d.params) {
      if ((q.when && !q.when(v)) || q.type === 'rx') continue; const x = v[q.k];
      if (q.type === 'select') s += `<label class="f"><span>${q.label}</span><select data-k="${q.k}">${q.opts.map(o => `<option value="${o[0]}"${o[0] === x ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
      else if (q.type === 'code') s += '<p class="dim">The sketch runs inside the simulation. Pins marked with ~ can do PWM. Pins 0 and 1 are reserved for Serial.</p><button class="run" id="open-code">Open the sketch</button>';
      else if (q.type === 'preset') s += `<label class="f"><span>${q.label}</span><select data-m="1"><option value="">Generic, my own values</option>${Object.keys(d.models).map(m => `<option${m === x ? ' selected' : ''}>${m}</option>`).join('')}</select>${d.models[x] ? `<small>${esc(d.models[x].note)}. ${limits(d.models[x].rate)}</small>` : ''}</label>`;
      else if (q.type === 'bool') s += `<label class="f chk"><input type="checkbox" data-k="${q.k}"${x === true || x === 'true' ? ' checked' : ''}><span>${q.label}</span></label>`;
      else if (q.type === 'text') s += `<label class="f"><span>${q.label}</span><input data-k="${q.k}" value="${esc(x)}" spellcheck="false" autocomplete="off">${q.tip ? `<small>${q.tip}</small>` : ''}</label>`;
      else { const n = CB.parse(x), lin = q.max !== undefined; s += `<label class="f"><span>${q.label}</span><span class="unit"><input data-k="${q.k}" value="${esc(x)}" spellcheck="false" autocomplete="off" inputmode="text"><b>${q.unit}</b></span>${lin || n > 0 ? `<input type="range" data-r="${q.k}" aria-label="${q.label}, slider" ${lin ? `min="${q.min}" max="${q.max}" step="${(q.max - q.min) / 200}" value="${n}"` : `min="-1" max="1" step="0.01" value="0" data-base="${n}"`}>` : ''}${q.tip ? `<small>${q.tip}</small>` : ''}</label>`; }
    }
    s += `<div id="meas"></div>`; if (d.m) s += `<div class="row"><button data-a="i">Plot current</button>${d.pins.length === 2 ? '<button data-a="p">Plot power</button>' : ''}${p.t === 'MOTOR' ? '<button data-a="w">Plot speed</button>' : ''}</div>`;
    E.innerHTML = s; meas();
    if ($('open-code')) $('open-code').onclick = () => { unoId = p.id; code('code'); };
    const ms = E.querySelector('[data-m]'); if (ms) ms.onchange = () => { CB.setModel(p, ms.value); keepSel(() => commit()); props(); };
    const set = (k, val, soft) => { p.p[k] = val; if (p.p.model && k in d.models[p.p.model].set) { p.p.model = ''; if (ms) ms.value = ''; } if (soft) { nets = CB.nets(c); keepLast(); changed(); draw(); } else keepSel(() => commit()); };
    if ($('nm')) $('nm').onchange = e => rename(p, e.target.value);
    E.querySelectorAll('[data-k]').forEach(i => { i.onchange = () => { const q = d.params.find(z => z.k === i.dataset.k); if (!q.type && !isFinite(CB.parse(i.value))) { i.classList.add('err'); note(`"${i.value}" is not a number. Try 4.7k, 10u or 100n.`); return; } i.classList.remove('err'); set(i.dataset.k, i.type === 'checkbox' ? i.checked : i.value.trim()); if (i.type !== 'text' || E.querySelector(`[data-r="${i.dataset.k}"]`)) { const f = document.activeElement && document.activeElement.dataset.k; props(); const n = f && E.querySelector(`[data-k="${f}"]`); if (n) n.focus(); } }; });
    E.querySelectorAll('[data-r]').forEach(r => { const box = E.querySelector(`input[data-k="${r.dataset.r}"]`); r.oninput = () => { const n = r.dataset.base ? +(r.dataset.base * Math.pow(10, +r.value)).toPrecision(2) : +(+r.value).toPrecision(3); box.value = CB.short(n); set(r.dataset.r, box.value, true); }; r.onchange = () => { keepSel(() => commit(true)); if (r.dataset.base) { r.dataset.base = CB.parse(box.value); r.value = 0; } }; });
    E.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => addSignal({ i: 'I', p: 'P', w: 'W' }[b.dataset.a] + `(${p.id})`); });
  }
  function meas() {
    const M = $('meas'), p = single(); if (!M || !p) return; const L = live && live.part(p, frameIndex()); if (!L) { M.innerHTML = ''; return; } const pn = P[p.t].pn; let r = [];
    if (P[p.t].pins.length === 2) r = [['Voltage', CB.fmt(L.v, 'V')], ['Current', CB.fmt(L.i[0], 'A')], ['Power', CB.fmt(L.v * L.i[0], 'W')]]; else if (p.t === 'MOTOR') r = [['Voltage', CB.fmt(L.v, 'V')], ['Current', CB.fmt(L.i[0], 'A')], ['Speed', CB.fmt(L.w, 'rad/s')], ['Speed', CB.fmt(L.w * 30 / Math.PI, 'rpm')]]; else if (pn) r = pn.map((n, i) => [n, CB.fmt(L.pins[i], 'V') + ', ' + CB.fmt(L.i[i], 'A')]);
    M.innerHTML = r.length ? `<h3>${res[0].kind === 'tran' ? 'At ' + CB.fmt(res[0].t[frameIndex()], 's') : 'Measured'}</h3><dl>${r.map(q => `<dt>${q[0]}</dt><dd>${q[1]}</dd>`).join('')}</dl>` : '';
  }

  let report = null;
  function check() {
    const L = CB.check(c), k = l => L.filter(q => q.level === l).length, bad = k('error') + k('warn'); sel.clear(); badId = [];
    report = `<h2>${bad ? `${bad} ${bad === 1 ? 'problem' : 'problems'} found` : 'No problems found'}</h2>${bad ? '<p class="dim">Click one to mark the part on the sheet.</p>' : `<p class="dim">The wiring is complete and no part is over its limits.${k('tip') ? ' There is something to consider:' : ''}</p>`}<ul class="found">${L.map(q => `<li class="${q.level}"><button data-ids="${esc(q.ids.join(' '))}"><b>${esc(q.text)}</b><span>${esc(q.fix)}</span></button></li>`).join('')}</ul><button class="close">Close</button>`;
    side = 'check'; draw(); props();
  }

  /* ---------------------------------------------------------- simulation */
  const valOpts = (id, k) => `<option value="">None</option>` + c.parts.map(p => { const v = CB.vals(p), l = P[p.t].params.filter(q => !q.type && q.k !== 'ic' && (!q.when || q.when(v))); return l.length ? `<optgroup label="${esc(p.id)}">${l.map(q => `<option value="${esc(p.id)}|${q.k}"${p.id === id && q.k === k ? ' selected' : ''}>${esc(p.id)}: ${esc(q.label)}</option>`).join('')}</optgroup>` : ''; }).join('');
  function settings() {
    const S = c.sim, m = S.mode; document.querySelectorAll('#modes button').forEach(b => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const f = (k, l, u, ph) => `<label class="f"><span>${l}</span><span class="unit"><input data-s="${k}" value="${esc(S[k])}" placeholder="${ph || ''}" spellcheck="false" autocomplete="off"><b>${u}</b></span></label>`;
    const step = `<details class="more"${S.pid ? ' open' : ''}><summary>Compare several values</summary><label class="f"><span>Change</span><select data-v="p">${valOpts(S.pid, S.pk)}</select></label><label class="f"><span>Values</span><input data-s="pv" value="${esc(S.pv)}" placeholder="100 1k 10k" spellcheck="false"></label></details>`;
    const tol = `<details class="more"${S.mc ? ' open' : ''}><summary>Part tolerances</summary><label class="f"><span>Number of runs (empty = off)</span><input data-s="mc" value="${esc(S.mc)}" placeholder="50" spellcheck="false" autocomplete="off"></label><div class="two">${f('tolr', 'Resistors ±', '%')}${f('tolc', 'C and L ±', '%')}</div></details>`;
    $('set').innerHTML = { dc: '<p class="dim">Finds the steady voltages and currents. Capacitors are open and inductors are short circuits.</p>' + tol,
      tran: `<div class="two">${f('stop', 'Stop time', 's')}${f('step', 'Time step', 's', 'auto')}</div><label class="f"><span>Start from</span><select data-s="start"><option value="zero"${S.start !== 'dc' ? ' selected' : ''}>Everything discharged and at rest</option><option value="dc"${S.start === 'dc' ? ' selected' : ''}>DC steady state</option></select></label>` + step + tol,
      ac: `<div class="two">${f('f0', 'From', 'Hz')}${f('f1', 'To', 'Hz')}</div>` + step + tol,
      sweep: `<label class="f"><span>Sweep</span><select data-v="s">${valOpts(S.sid, S.sk)}</select></label><div class="two">${f('s0', 'From', '')}${f('s1', 'To', '')}</div>` + step + tol }[m];
    $('set').querySelectorAll('[data-s]').forEach(i => { i.onchange = () => { S[i.dataset.s] = i.value.trim(); if (i.dataset.s === 'mc' && S.mc && S.pid) { S.pid = S.pk = ''; settings(); } commit(true); if (res) run(true); }; });
    $('set').querySelectorAll('[data-v]').forEach(i => { i.onchange = () => { const [a, b] = i.value.split('|'); S[i.dataset.v + 'id'] = a || ''; S[i.dataset.v + 'k'] = b || ''; if (a && i.dataset.v === 'p') S.mc = ''; const p = part(a); if (p && i.dataset.v === 'p' && !S.pv) { const x = CB.parse(CB.vals(p)[b]); S.pv = x ? [x / 2, x, x * 2].map(CB.short).join(' ') : '0 1 2'; } if (p && i.dataset.v === 's') { const x = CB.parse(CB.vals(p)[b]); S.s0 = '0'; S.s1 = CB.short(x > 0 ? x * 2 : 10); } commit(true); settings(); if (res) run(true); }; });
  }
  function run(soft) {
    clearTimeout(auto); flush(); if (editor) editor.mark(0); const t = performance.now(), pos = play.f; stop();
    try { nets = CB.nets(c); res = CB.run(c); $('error').hidden = true; badId = []; lastMs = performance.now() - t; stale = false; live = res[0].kind === 'ac' ? null : new CB.Live(c, res[0]); play.f = soft && res[0].kind === 'tran' ? pos : 1; }
    catch (e) { if (!(e instanceof CB.CircuitError)) console.error(e); res = res && soft ? res : null; live = null; badId = e.ids || []; $('error').textContent = e instanceof CB.CircuitError ? e.message : 'Something went wrong in this run: ' + e.message; $('error').hidden = false; if (e.sketch) { unoId = e.sketch; code('code'); editor.mark(e.line || 0); } output(); draw(); return; }
    output(); draw(); meas(); if (live && res[0].kind === 'dc') tickDC();
  }
  /* ------------------------------------------------- sketch and serial */
  let dock = 'plot', editor = null, unoId = null, codeT = 0;
  const unos = () => c.parts.filter(p => p.t === 'UNO'), uno = () => { const a = unos(); return a.find(p => p.id === unoId) || a[0]; };
  function code(open) {
    const u = uno(); $('dock').hidden = !u; if (!u) dock = 'plot'; else if (open) dock = open; const on = dock === 'code'; $('dock').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.d === dock)); $('codev').hidden = !on; document.querySelector('.sim-out').classList.toggle('coding', on); if (!on) return; unoId = u.id;
    if (!editor) editor = new CB.Editor($('edit'), v => { const q = uno(); if (!q) return; q.p.code = v; stale = true; clearTimeout(codeT); codeT = setTimeout(() => { codeT = 0; commit(true); }, 500); }); editor.set(CB.vals(u).code); typed(); serial();
  }
  const rx = u => String(CB.vals(u).rx || '').split('\n').filter(Boolean).map(l => { const i = l.indexOf('|'); return [l.slice(0, i), l.slice(i + 1)]; });
  function typed() {                                        // what the person types into the serial monitor, with its time
    const u = uno(), L = u ? rx(u) : []; $('sent').innerHTML = L.map((q, i) => `<li><span>${esc(q[0])} s</span><b>${esc(q[1])}</b><button data-i="${i}" aria-label="Remove ${esc(q[1])}">Remove</button></li>`).join(''); $('sent').hidden = !L.length;
  }
  const setRx = L => { const u = uno(); if (!u) return; u.p.rx = L.sort((a, b) => a[0] - b[0]).map(q => q.join('|')).join('\n'); commit(true); typed(); if (res) run(true); };
  const flush = () => { if (codeT) { clearTimeout(codeT); codeT = 0; commit(true); } };
  function serial() {
    if (dock !== 'code') return; const E = $('serial'), b = res && res[0].boards && uno() && res[0].boards[uno().id]; if (!b) { E.innerHTML = '<p>Press Run. Everything the sketch prints appears here.</p>'; return; }
    if (b.noBegin) { E.innerHTML = '<p>The sketch prints, but Serial has not been started. Add <b>Serial.begin(9600);</b> to setup().</p>'; return; } if (!b.log.length) { E.innerHTML = '<p>The sketch has not printed anything. Use Serial.println( ).</p>'; return; }
    const t = res[0].t[frameIndex()], L = []; let cur = null; for (const [at, q0] of b.log) { if (at > t + 1e-3) break; q0.split('\n').forEach((q, i) => { if (i) { L.push(cur || [at, '']); cur = null; } if (q) cur = cur ? [cur[0], cur[1] + q] : [at, q]; }); } if (cur) L.push(cur);
    const h = L.slice(-300).map(q => `<div><span>${q[0].toFixed(3)} s</span>${esc(q[1])}</div>`).join(''), key = h.length + '|' + L.length; if (E.dataset.h !== key) { E.innerHTML = h || '<p>Nothing printed yet at this time.</p>'; E.dataset.h = key; E.scrollTop = E.scrollHeight; }
  }
  let ready = false, own = false;                          // own: the person has moved or zoomed the sheet, or started drawing
  const mode = () => res && res[0].kind === 'tran' ? c.sim.view || 'time' : 'time', plain = () => mode() === 'time';
  const symbol = () => { const t = CB.parse(c.sim.ep); if (t > 0) return t; const p = c.parts.find(q => (q.t === 'VS' || q.t === 'ISG') && CB.vals(q).wave === 'bits'); return p ? 1 / CB.parse(CB.vals(p).freq) : 0; };
  function odd(view) {                                      // X-Y view and eye diagram
    const S = c.sim, out = [], errs = [], sig = CB.signals(c), many = res.length > 1 && !res.mc, R0 = res.mc ? [res[0]] : res; let n = 0;
    if (view === 'eye') { const T = symbol(), t0 = CB.parse(S.e0) || 0; if (!(T > 0)) return { out, errs: ['Type the symbol time above, for example 1m for 1000 symbols per second.'], free: true }; sig.forEach((q, i) => R0.forEach(r => { try { const g = r.get(q), e = CB.eye(r.t, g.re, T, t0); if (e.x.length < 4) throw new Error('The run is shorter than one symbol. Choose a longer stop time.'); out.push({ name: q + (many ? ', ' + r.label : ''), sig: q, color: CB.trace[(many ? n++ : i) % CB.trace.length], x: e.x, y: e.y, unit: g.unit, eye: e, pane: g.unit + (sig.length > 1 ? i : '') }); } catch (e) { errs.push(e.message); } })); return { out, errs, free: true, tight: true, unit: 's' }; }
    const xs = sig.includes(S.xy) ? S.xy : sig[0], T = CB.parse(S.xs), t0 = CB.parse(S.x0) || 0; let unit = ''; if (sig.length < 2) return { out, errs: ['The X-Y view needs two signals. Place a second probe.'], free: true };
    sig.filter(q => q !== xs).forEach((q, i) => R0.forEach(r => { try { const a = r.get(xs), b = r.get(q), dots = T > 0; unit = a.unit; out.push({ name: `${q} against ${xs}` + (many ? ', ' + r.label : ''), sig: q, color: CB.trace[(many ? n++ : i) % CB.trace.length], x: dots ? CB.every(r.t, a.re, T, t0) : a.re, y: dots ? CB.every(r.t, b.re, T, t0) : b.re, unit: b.unit, xu: a.unit, dots }); } catch (e) { if (!errs.includes(e.message)) errs.push(e.message); } })); return { out, errs, free: true, unit };
  }
  function traces() {
    const view = mode(); if (view === 'xy' || view === 'eye') return odd(view);
    const out = [], ac = res[0].kind === 'ac', spec = view === 'spec', many = res.length > 1 && !res.mc; let n = 0; const sig = CB.signals(c), errs = [];
    sig.forEach((s, i) => res.forEach(r => {
      const color = CB.trace[(many ? n++ : i) % CB.trace.length], name = s + (r.label ? ', ' + r.label : ''), faint = res.mc && r !== res[0]; let g; try { g = r.get(s); } catch (e) { if (!errs.includes(e.message)) errs.push(e.message); return; }
      if (ac) { const f = r.x(), db = new Float64Array(r.n), ph = new Float64Array(r.n); let q = 0; for (let k = 0; k < r.n; k++) { db[k] = 20 * Math.log10(Math.max(1e-15, Math.hypot(g.re[k], g.im[k]))); let a = Math.atan2(g.im[k], g.re[k]) * 180 / Math.PI; if (k) { while (a - q > 180) a -= 360; while (a - q < -180) a += 360; } ph[k] = q = a; } const o = ph[0] > 181 ? -360 : ph[0] < -181 ? 360 : 0; if (o) for (let k = 0; k < r.n; k++) ph[k] += o; out.push({ name, sig: s, faint, color, x: f, y: db, unit: 'dB', pane: 'dB', ph }, { name, sig: s, faint, color, x: f, y: ph, unit: '°', pane: 'ph' }); }
      else if (spec) { const F = CB.fft(g.re, r.dt); out.push({ name, sig: s, faint, color, x: F.f, y: F.m, unit: g.unit }); }
      else out.push({ name, sig: s, faint, color, x: r.x(), y: g.re, unit: g.unit });
    })); if (res.mc) out.sort((a, b) => (b.faint ? 1 : 0) - (a.faint ? 1 : 0)); return { out, errs, ac, spec };
  }
  function output() {
    $('serial').dataset.h = ''; code();
    const r = res && res[0]; vset(); $('play').hidden = !(r && r.kind === 'tran'); $('view').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === (c.sim.view || 'time')));
    if (!r) { $('plot').hidden = true; $('add').hidden = true; $('read').innerHTML = $('error').hidden ? `<p class="start">Press <b>Run</b> to simulate. ${CB.signals(c).length ? '' : 'Place a voltage probe on a wire to choose what to plot.'}</p>` : ''; return; }
    if (r.kind === 'dc') {
      $('plot').hidden = true; $('add').hidden = true; const N = r.comp.nets; let s = `<div class="tables"><table><caption>Voltages</caption>${res.mc ? `<tr><th></th><td class="h">As drawn</td><td class="h">Lowest</td><td class="h">Highest</td></tr>` : ''}`; for (let k = 1; k < r.comp.nn; k++) { const V = res.mc ? res.map(q => q.X[k - 1]) : null; s += `<tr><th>${esc(N.names[k].replace(/~\d+$/, ''))}</th><td>${CB.fmt(live ? live.volt(k, 0) : r.X[k - 1], 'V')}</td>${V ? `<td>${CB.fmt(Math.min(...V), 'V')}</td><td>${CB.fmt(Math.max(...V), 'V')}</td>` : ''}</tr>`; }
      s += '</table><table><caption>Parts</caption><tr><th></th><td class="h">Voltage</td><td class="h">Current</td><td class="h">Power</td></tr>'; for (const p of c.parts) { if (!P[p.t].m || P[p.t].pins.length !== 2 || r.off[p.id] === undefined) continue; const e = r.el(p.id), v = (e.n[0] ? r.X[e.n[0] - 1] : 0) - (e.n[1] ? r.X[e.n[1] - 1] : 0), i = r.C[r.off[p.id]]; s += `<tr><th>${esc(p.id)}</th><td>${CB.fmt(v, 'V')}</td><td>${CB.fmt(i, 'A')}</td><td>${CB.fmt(v * i, 'W')}</td></tr>`; }
      $('read').innerHTML = s + '</table></div>' + mcNote(); return;
    }
    $('add').hidden = false; const T = traces(); $('plot').hidden = !T.out.length;
    if (!T.out.length) { $('read').innerHTML = `<p class="start">${T.errs.length ? esc(T.errs[0]) : 'Nothing to plot yet. Place a voltage probe on a wire, or select a part and choose Plot current.'}</p>`; rows([], T.errs); return; }
    const S = c.sim, f = r.kind === 'ac', p = part(S.sid); let top = null; if (T.spec) { let m = 0; for (const t of T.out) { const pk = Math.max(...t.y); for (let i = t.x.length - 1; i > 0; i--) if (t.y[i] > pk * 0.01) { m = Math.max(m, t.x[i]); break; } } top = m * 1.15; }
    if (!plot) plot = new CB.Plot($('plot'), { onCursor: jump => { rows(plot.tr, [], true); if (jump && plot.a !== null && live && res && (res[0].kind === 'tran' && plain() || res[0].kind === 'sweep')) { stop(); const X = res[0].x(); play.f = (plot.a - X[0]) / (X[X.length - 1] - X[0]); draw(); time(); meas(); } } });
    plot.mode = curMode;
    plot.set(T.out, T.free ? { free: true, tight: T.tight, equal: mode() === 'xy' && T.out.every(t => t.unit === t.xu), unit: T.unit, keep: true, key: mode() + S.stop + S.xy + S.xs + S.ep } : { log: f, unit: f || T.spec ? 'Hz' : r.kind === 'sweep' ? (p ? (P[p.t].params.find(q => q.k === S.sk) || {}).unit || '' : '') : 's', keep: true, key: r.kind + (T.spec ? 's' : '') + (f ? S.f0 + S.f1 : S.stop) + S.sid, max: top });
    rows(T.out, T.errs); time(); requestAnimationFrame(() => plot.draw());
  }
  const mcNote = () => res && res.mc ? `<p class="start">${res.mc} runs with random values: resistors ±${esc(c.sim.tolr)} %, capacitors and inductors ±${esc(c.sim.tolc)} %.${res.mc < res.asked ? ` The other ${res.asked - res.mc} were left out because they would take too long.` : ''}</p>` : '';
  function vset() {                                         // settings of the X-Y view and the eye diagram
    const E = $('vset'), v = mode(), S = c.sim, sig = CB.signals(c), on = res && (v === 'xy' && sig.length > 1 || v === 'eye'); E.hidden = !on; document.querySelector('.sim-out').classList.toggle('odd', v === 'xy' || v === 'eye'); if (!on) { E.dataset.k = ''; return; }
    const key = v + sig.join(); if (E.dataset.k === key) return; E.dataset.k = key; const f = (k, l, ph) => `<label>${l} <span class="unit"><input data-s="${k}" value="${esc(S[k])}" placeholder="${ph}" autocomplete="off" spellcheck="false"><b>s</b></span></label>`;
    E.innerHTML = v === 'xy' ? `<label>Horizontal axis <select data-s="xy">${sig.map(q => `<option${q === S.xy ? ' selected' : ''}>${esc(q)}</option>`).join('')}</select></label>` + f('xs', 'One point every', 'off') + f('x0', 'starting at', '0') : f('ep', 'Symbol time', symbol() ? CB.short(symbol()) : '1m') + f('e0', 'Starting at', '0');
    E.querySelectorAll('[data-s]').forEach(i => { i.onchange = () => { const t = i.value.trim(); if (i.tagName === 'INPUT' && t && !isFinite(CB.parse(t))) { i.classList.add('err'); note(`"${t}" is not a number. Try 1m or 200u.`); return; } i.classList.remove('err'); S[i.dataset.s] = t; commit(true); output(); }; });
  }
  function oddRows(tr, errs) {
    let s = '<table class="sigs">'; const F = (v, u) => CB.fmt(Math.abs(v) < 1e-12 ? 0 : v, u);
    if (mode() === 'eye') s += '<tr><td></td><td class="h">Eye opening</td><td class="h">Share of the signal</td><td class="h">Eye width</td><td class="h">Best moment to decide</td><td class="h">Symbols</td></tr>' + tr.map(t => `<tr><th><i style="background:${t.color}"></i>${esc(t.name)}</th><td>${t.eye.open > 0 ? F(t.eye.open, t.unit) : 'closed'}</td><td>${t.eye.open > 0 ? (100 * t.eye.open / t.eye.size).toFixed(0) + ' %' : ''}</td><td>${t.eye.open > 0 ? F(t.eye.width, 's') : ''}</td><td>${t.eye.open > 0 ? F(t.eye.at, 's') + ' after the start of a symbol' : ''}</td><td>${t.eye.symbols}</td></tr>`).join('');
    else s += '<tr><td></td><td class="h">Horizontal</td><td class="h">Vertical</td><td class="h">Points</td></tr>' + tr.map(t => { const r = a => { let lo = Infinity, hi = -Infinity; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }, x = r(t.x), y = r(t.y); return `<tr><th><i style="background:${t.color}"></i>${esc(t.name)}</th><td>${F(x[0], t.xu)} to ${F(x[1], t.xu)}</td><td>${F(y[0], t.unit)} to ${F(y[1], t.unit)}</td><td>${t.dots ? t.x.length : ''}</td></tr>`; }).join('');
    $('read').innerHTML = s + '</table>' + (errs && errs.length ? `<p class="start">${esc(errs.join(' '))}</p>` : '');
  }
  let more = false, curMode = 'x';
  function rows(tr, errs, quick) {
    if (!tr.length) { if (errs.length) $('read').innerHTML = `<p class="start">${esc(errs[0])}</p>`; return; }
    if (plot.ax.free) { if (!quick) oddRows(tr, errs); return; }
    const pl = plot, x = pl.a !== null ? pl.a : pl.hover, u = pl.ax.unit, [a, b] = pl.range(), spec = mode() === 'spec', tm = res[0].kind === 'tran' && !spec, mc = !!res.mc, xe = x === null ? b : x; const same = q => q === 'dB' ? ' (dB)' : q === '°' ? ' (phase)' : '';
    const F = (v, t) => t.unit === 'dB' ? v.toFixed(2).replace('-', '−') + ' dB' : t.unit === '°' ? v.toFixed(1).replace('-', '−') + '°' : CB.fmt(/^[AVW]$/.test(t.unit) && Math.abs(v) < 1e-12 ? 0 : v, t.unit);
    let s = `<table class="sigs"><tr><td></td><td class="h">${x === null ? 'At cursor' : (pl.a !== null ? 'A: ' : '') + CB.fmt(x, u)}</td>${pl.b !== null ? `<td class="h">B: ${CB.fmt(pl.b, u)}</td>${pl.a !== null ? `<td class="h">B − A: ${CB.fmt(pl.b - pl.a, u)}</td>` : ''}` : ''}<td class="h">Min</td><td class="h">Max</td>${tm ? '<td class="h">Mean</td><td class="h">RMS</td><td class="h">Frequency</td>' : ''}${spec ? '<td class="h">Peak at</td>' : ''}${mc ? `<td class="h">Lowest at ${CB.fmt(xe, u, 3)}</td><td class="h">Highest</td>` : ''}${more ? (tm ? ['Integral', 'Rise time', 'Overshoot', 'Settling time'] : spec ? ['Distortion (THD)'] : res[0].kind === 'ac' ? ['−3 dB from', '−3 dB to', 'Peak at', '0 dB at', 'Phase margin', 'Gain margin'] : []).map(q => `<td class="h">${q}</td>`).join('') : ''}<td></td></tr>`;
    tr.forEach(t => {
      if (t.faint) return;
      if (!quick || !t.st || t.st.a !== a || t.st.b !== b) { let lo = Infinity, hi = -Infinity, m = 0, q = 0, n = 0, at = 0; for (let i = 0; i < t.x.length; i++) { if (t.x[i] < a || t.x[i] > b) continue; const v = t.y[i]; if (v < lo) lo = v; if (v > hi) { hi = v; at = t.x[i]; } m += v; q += v * v; n++; } m /= n; t.st = { a, b, lo, hi, at, mean: m, rms: Math.sqrt(q / n), fr: tm ? freq(t, a, b, lo, hi) : 0 };
        if (tm) { let g = 0; for (let i = 1; i < t.x.length; i++) if (t.x[i - 1] >= a && t.x[i] <= b) g += (t.y[i] + t.y[i - 1]) / 2 * (t.x[i] - t.x[i - 1]); t.st.int = g; t.st.step = CB.stepInfo(t.x, t.y, a, b); } else if (spec) t.st.thd = CB.thd(t.x, t.y); else if (t.unit === 'dB') { t.st.band = CB.band(t.x, t.y, a, b); t.st.mg = CB.margins(t.x, t.y, t.ph, a, b); } }
      const z = t.st; s += `<tr><th><i style="background:${t.color}"></i>${esc(t.name)}${same(t.unit)}</th><td>${x === null ? '' : F(pl.at(t, x), t)}</td>${pl.b !== null ? `<td>${F(pl.at(t, pl.b), t)}</td>${pl.a !== null ? `<td>${F(pl.at(t, pl.b) - pl.at(t, pl.a), t)}</td>` : ''}` : ''}<td>${F(z.lo, t)}</td><td>${F(z.hi, t)}</td>${tm ? `<td>${F(z.mean, t)}</td><td>${F(z.rms, t)}</td><td>${z.fr ? CB.fmt(z.fr, 'Hz') : ''}</td>` : ''}${spec ? `<td>${CB.fmt(z.at, 'Hz')}</td>` : ''}${mc ? (() => { const V = tr.filter(q => q.sig === t.sig && q.unit === t.unit).map(q => pl.at(q, xe)); return `<td>${F(Math.min(...V), t)}</td><td>${F(Math.max(...V), t)}</td>`; })() : ''}${more ? (tm ? [CB.fmt(z.int, { W: 'J', A: 'C' }[t.unit] || (t.unit ? t.unit + '·s' : 's')), z.step ? CB.fmt(z.step.rise, 's', 3) : '–', z.step ? z.step.over.toFixed(1) + ' %' : '–', z.step && z.step.settle !== null ? CB.fmt(z.step.settle, 's', 3) : '–'] : spec ? [z.thd === null ? '–' : z.thd.toFixed(2) + ' %'] : res[0].kind === 'ac' ? (z.band ? [z.band.lo ? CB.fmt(z.band.lo, 'Hz') : '–', z.band.hi ? CB.fmt(z.band.hi, 'Hz') : '–', CB.fmt(z.band.peak, 'Hz'), z.mg.fc ? CB.fmt(z.mg.fc, 'Hz') : '–', z.mg.pm === null ? '–' : z.mg.pm.toFixed(1).replace('-', '−') + '°', z.mg.gm === null ? '–' : z.mg.gm.toFixed(1).replace('-', '−') + ' dB'] : ['', '', '', '', '', '']) : []).map(q => `<td>${q}</td>`).join('') : ''}<td>${c.sig.includes(t.sig) && t.unit !== '°' ? `<button data-rm="${esc(t.sig)}" aria-label="Remove ${esc(t.sig)}">Remove</button>` : ''}</td></tr>`;
    });
    const [h1, h2] = pl.hc; if (h1) s += `<tr><th>Levels</th><td colspan="9">1: ${F(h1.v, h1)}${h2 ? `, 2: ${F(h2.v, h2)}, difference ${F(h2.v - h1.v, h1)}` : ''}</td></tr>`;
    $('read').innerHTML = s + '</table>' + mcNote() + (errs && errs.length ? `<p class="start">${esc(errs.join(' '))}</p>` : '');
  }
  function freq(t, a, b, lo, hi) { const m = (lo + hi) / 2, h = (hi - lo) * 0.1; if (h < 1e-9) return 0; let up = null, first = null, last = null, n = 0; for (let i = 0; i < t.x.length; i++) { if (t.x[i] < a || t.x[i] > b) continue; const v = t.y[i]; if (v < m - h) up = false; else if (v > m + h) { if (up === false) { if (first === null) first = t.x[i]; else n++; last = t.x[i]; } up = true; } } return n >= 1 ? n / (last - first) : 0; }
  function addSignal(s) { s = s.trim(); try { CB.parseExpr(s); if (res) res[0].get(s); } catch (e) { note(e.message); return false; } if (!CB.signals(c).includes(s)) { c.sig.push(s); commit(true); } if (!res || res[0].kind === 'dc') { if (c.sim.mode === 'dc') { c.sim.mode = 'tran'; settings(); } run(); } else { output(); draw(); } return true; }

  /* ------------------------------------------------------------ playback */
  function time() { const r = res && res[0]; if (!r || r.kind !== 'tran') return; serial(); $('p-t').value = Math.round(play.f * 1000); $('p-v').textContent = CB.fmt(r.t[frameIndex()], 's'); }
  function stop() { play.on = false; $('p-go').textContent = 'Play'; $('p-go').setAttribute('aria-label', 'Play'); }
  function start() { if (!live) { run(true); if (!live) return; } if (play.f >= 0.999) play.f = 0; play.on = true; play.last = 0; $('p-go').textContent = 'Pause'; $('p-go').setAttribute('aria-label', 'Pause'); requestAnimationFrame(frame); }
  function frame(t) {
    if (!play.on) return; const dt = play.last ? Math.min(0.05, (t - play.last) / 1000) : 0; play.last = t; const sp = +$('p-s').value; play.f = Math.min(1, play.f + dt * sp / 6);
    draw(dt); time(); meas(); if (plot) { if (plain()) plot.a = res[0].t[frameIndex()]; plot.mark = frameIndex(); if (mode() !== 'spec' && mode() !== 'eye') plot.draw(); } if (play.f >= 1) { stop(); return; } requestAnimationFrame(frame);
  }
  let dcT = 0; function tickDC(t) { if (!live || res[0].kind !== 'dc' || matchMedia('(prefers-reduced-motion: reduce)').matches) return; if (t && !document.hidden) { $('g-flow').innerHTML = live.dots(0, dcT ? Math.min(0.05, (t - dcT) / 1000) : 0); } dcT = t || 0; cancelAnimationFrame(tickDC.id); tickDC.id = requestAnimationFrame(tickDC); }

  /* ---------------------------------------------------------------- labs */
  function openLab(L) { lab = L; const e = CB.examples.find(q => q.id === L.ex), saved = store.get('cb:lab:' + L.id) || {}; const c0 = Object.assign(e.make(), { title: 'Lab: ' + L.title }); if (L.init) L.init(c0); load(saved.c ? CB.clean(saved.c) : c0, true); if (unos().length) code('code'); lab.done = saved.done || []; lab.tries = saved.tries || []; lab.t0 = saved.t0 || Date.now(); $('side-tabs').hidden = false; side = 'guide'; guide(); props(); document.title = L.title + ' · UTB Circuit Bench'; }
  const saveLab = () => store.set('cb:lab:' + lab.id, { done: lab.done, tries: lab.tries, t0: lab.t0, c });
  function guideStale() { saveLab(); }
  function guide(msg) {
    if (msg && !msg.ok) { lab.tries[msg.i] = (lab.tries[msg.i] || 0) + 1; saveLab(); }
    const L = lab, D = L.done, n = L.steps.length, k = L.steps.findIndex((s, i) => !D[i]); const all = k < 0;
    $('guide').innerHTML = `<h2>${esc(L.title)}</h2><p class="dim">${esc(L.goal)}</p><div class="prog" role="img" aria-label="${D.filter(Boolean).length} of ${n} steps done">${L.steps.map((s, i) => `<i class="${D[i] ? 'ok' : i === k ? 'cur' : ''}"></i>`).join('')}</div><ol class="steps">${L.steps.map((s, i) => {
      const open = i === k, m = msg && msg.i === i ? `<p class="fb ${msg.ok ? 'ok' : 'no'}" role="status">${esc(msg.s)}</p>` : '';
      return `<li class="${D[i] ? 'ok' : open ? 'cur' : 'later'}"><p>${s.t}</p>${D[i] ? (s.q ? `<p class="fb ok">${esc(s.q.ask)} = ${esc(D[i])}</p>` : `<p class="fb ok">${esc(s.do.yes)}</p>`) : open ? (s.q ? `<form data-q="${i}"><label>${esc(s.q.ask)} <span class="unit"><input name="a" autocomplete="off" spellcheck="false"><b>${s.q.unit}</b></span></label><button>Check</button></form>` : `<button data-d="${i}">Check my circuit</button>`) + m + `<details><summary>Hint</summary><p>${s.hint}</p></details>` : ''}</li>`; }).join('')}</ol>${all ? `<div class="fin"><h3>Lab complete</h3><p>All ${n} steps are done. <a href="labs.html">Choose another lab</a></p></div>` : ''}<button class="rep" id="lab-rep">Make a lab report</button><button class="link" id="lab-reset">Start this lab again</button>`;
    $('guide').querySelectorAll('form').forEach(f => { f.onsubmit = e => { e.preventDefault(); const i = +f.dataset.q, s = L.steps[i], txt = f.a.value.trim(), v = CB.parse(txt); if (!isFinite(v)) return guide({ i, s: 'Type a number, for example 1.5 or 20m.' }); let w = s.q.ans; try { if (typeof w === 'function') w = w(CB.probe(c)); } catch (x) { return guide({ i, s: x.message }); }
      const ok = Math.abs(v - w) <= Math.abs(w) * s.q.tol + 1e-15; if (ok) { L.done[i] = CB.fmt(v, s.q.unit); saveLab(); guide(); } else { const r = v / w; guide({ i, s: Math.abs(v + w) <= Math.abs(w) * s.q.tol ? 'The size is right. Check the sign.' : [1e3, 1e-3, 1e6, 1e-6].some(q => Math.abs(r / q - 1) < 0.05) ? 'The digits are right. Check the prefix: m, k, u or n.' : 'Not this value. Try again or open the hint.' }); $('guide').querySelector('input').value = txt; } }; });
    $('guide').querySelectorAll('[data-d]').forEach(b => { b.onclick = () => { const i = +b.dataset.d, s = L.steps[i]; let ok = false, t = s.do.no; flush(); try { ok = s.do.test(CB.probe(c)); } catch (x) { t = x.message; } if (ok) { L.done[i] = true; saveLab(); guide(); } else guide({ i, s: t }); }; });
    $('lab-rep').onclick = reportDlg;
    $('lab-reset').onclick = () => { try { localStorage.removeItem('cb:lab:' + L.id); } catch (e) { /* storage off */ } openLab(L); };
  }

  /* --------------------------------------------------------------- files */
  const dialog = h => { $('dlg-body').innerHTML = h; if (!$('dlg').open) $('dlg').showModal(); };
  const files = () => store.get('cb:files') || {};
  const fname = x => (c.title.replace(/[^\w\- ]+/g, '').trim() || 'circuit') + '.' + x;
  function save(x, data, type) { const a = document.createElement('a'); a.href = data instanceof Blob ? URL.createObjectURL(data) : URL.createObjectURL(new Blob([data], { type })); a.download = fname(x); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  function openDlg() {
    const F = files(), l = Object.keys(F).sort(); dialog(`<h2>Open a circuit</h2><h3>Saved in this browser</h3>${l.length ? `<ul class="files">${l.map(n => `<li><button data-o="${esc(n)}">${esc(n)}</button><button data-x="${esc(n)}" aria-label="Delete ${esc(n)}">Delete</button></li>`).join('')}</ul>` : '<p class="dim">Nothing saved yet.</p>'}<h3>From your computer</h3><input type="file" id="file" accept=".json" aria-label="Circuit file"><h3>Examples</h3><ul class="files ex">${CB.examples.map(e => `<li><button data-e="${e.id}">${esc(e.title)}</button></li>`).join('')}</ul>`);
    $('dlg-body').onclick = e => { const d = e.target.dataset; if (d.o) { load(CB.clean(F[d.o])); $('dlg').close(); } if (d.e) { load(CB.examples.find(q => q.id === d.e).make()); $('dlg').close(); } if (d.x) { delete F[d.x]; store.set('cb:files', F); openDlg(); } };
    $('file').onchange = async e => { try { load(CB.clean(JSON.parse(await e.target.files[0].text()))); $('dlg').close(); } catch (x) { note('This file is not a circuit file.'); } };
  }
  async function share() { const l = location.href.split(/[?#]/)[0] + '#c=' + await CB.toLink(c); dialog(`<h2>Share this circuit</h2><p>Anyone who opens this link gets their own copy. The circuit is stored in the link itself.</p><input id="lnk" readonly value="${esc(l)}" aria-label="Link"><p><button id="cp" class="run">Copy link</button></p>`); $('lnk').select(); $('cp').onclick = async () => { try { await navigator.clipboard.writeText(l); } catch (e) { $('lnk').select(); document.execCommand('copy'); } $('cp').textContent = 'Copied'; }; }
  async function exportAs(x) {
    if (x === 'json') save('json', JSON.stringify(c, null, 1), 'application/json'); if (x === 'cir') { try { save('cir', CB.spice(c), 'text/plain'); } catch (e) { note(e.message); } }
    if (x === 'pdf') reportDlg(); if (x === 'embed') embed();
    if (x === 'svg') save('svg', CB.picture(c, { bg: '#fff' }), 'image/svg+xml');
    if (x === 'png') { const s = CB.picture(c, { bg: '#fff', size: 1 }).replace(/"IBM Plex Sans",/g, ''), i = new Image(); i.onload = () => { const k = document.createElement('canvas'), z = 3; k.width = i.width * z; k.height = i.height * z; k.getContext('2d').drawImage(i, 0, 0, k.width, k.height); k.toBlob(b => save('png', b)); }; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); }
    if (x === 'plot' || x === 'csv') { if (!plot || !res || res[0].kind === 'dc' || !plot.tr.length) return note('Run a simulation with at least one signal first.'); if (x === 'plot') plot.png().toBlob(b => save('png', b)); else { const T = plot.tr, m = Math.max(...T.map(t => t.x.length)), q = s => '"' + s.replace(/"/g, '""') + '"', L = [[plot.ax.unit === 's' ? 'time (s)' : plot.ax.unit === 'Hz' ? 'frequency (Hz)' : 'sweep', ...T.map(t => q(`${t.name} (${t.unit})`))].join(',')]; for (let i = 0; i < m; i++) if (T[0].y[i] === T[0].y[i]) L.push([T[0].x[i], ...T.map(t => t.y[i])].map(v => v === undefined ? '' : +v.toPrecision(7)).join(',')); save('csv', L.join('\n'), 'text/csv'); } }
  }

  function reportDlg() {
    const S = store.get('cb:student') || {}, f = (k, l, ph) => `<label class="f"><span>${l}</span><input name="${k}" value="${esc(S[k] || '')}" placeholder="${ph || ''}" autocomplete="off"></label>`;
    dialog(`<h2>${lab ? 'Lab report' : 'Circuit report'}</h2><p>The report contains the circuit, the plot, the measurements${lab ? ', your answers' : ''} and a parts list. In the print window, choose <b>Save as PDF</b>.</p><form id="rep" class="repf">${f('name', 'Name')}<div class="two">${f('sid', 'Student ID')}${f('course', 'Course and section')}</div><label class="f"><span>${lab ? 'Conclusion: what did you find out?' : 'Remarks'}</span><textarea name="text" rows="4">${esc(lab && lab.text || '')}</textarea></label><button class="run">Create the report</button></form>`);
    $('rep').onsubmit = e => { e.preventDefault(); const q = Object.fromEntries(new FormData(e.target)); store.set('cb:student', { name: q.name, sid: q.sid, course: q.course }); if (lab) lab.text = q.text; $('dlg').close(); printReport(q); };
  }
  function printReport(q) {                                 // one document, through the print window of the browser
    if (!res || stale) run(true); const now = new Date(), date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), P2 = plot && res && res[0].kind !== 'dc' && plot.tr.length;
    const parts = {}; for (const p of c.parts) { const d = P[p.t]; if (!d.m || p.t === 'VM' || p.t === 'AM') continue; const v = CB.vals(p), l = v.model || (d.label ? d.label(v) : '') || ''; const k = d.name + '|' + l; (parts[k] = parts[k] || []).push(p.id); }
    const step = (s, i) => { const D = lab.done[i], t = (lab.tries && lab.tries[i] || 0) + (D ? 1 : 0); return `<tr><td>${i + 1}</td><td>${s.t}</td><td>${D ? (s.q ? `${esc(s.q.ask)} = ${esc(D)}` : 'Circuit accepted') : 'Not done'}</td><td>${t || ''}</td></tr>`; };
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.appendChild(f);
    f.srcdoc = `<!DOCTYPE html><html lang="en"><title>${esc((lab ? lab.title : c.title) + (q.name ? ', ' + q.name : ''))}</title><link rel="stylesheet" href="${new URL('assets/css/report.css', location.href)}"><body><header><img src="${new URL('assets/img/utb-logo.svg', location.href)}" alt=""><div><b>University of Technology Bahrain</b><span>Circuit Bench, ${lab ? 'lab report' : 'circuit report'}</span></div></header>
      <h1>${esc(lab ? lab.title : c.title)}</h1><table class="who"><tr><th>Name</th><td>${esc(q.name)}</td><th>Student ID</th><td>${esc(q.sid)}</td></tr><tr><th>Course</th><td>${esc(q.course)}</td><th>Date</th><td>${date}</td></tr></table>
      ${lab ? `<h2>Aim</h2><p>${esc(lab.goal)}</p><h2>Tasks and answers</h2><table class="grid"><tr><th></th><th>Task</th><th>Answer</th><th>Attempts</th></tr>${lab.steps.map(step).join('')}</table>` : c.desc ? `<p>${esc(c.desc)}</p>` : ''}
      <section><h2>Circuit</h2>${CB.picture(c)}</section>${res ? `<section><h2>Results</h2>${P2 ? `<img class="plot" src="${plot.png(760, 320).toDataURL()}">` : ''}<div class="read">${$('read').innerHTML.replace(/<button[^>]*>.*?<\/button>/g, '')}</div></section>` : ''}
      ${unos().map(u => `<section><h2>Sketch of ${esc(u.id)}</h2><pre>${CB.highlight(CB.vals(u).code)}</pre></section>`).join('')}<section><h2>Parts</h2><table class="grid"><tr><th>Quantity</th><th>Part</th><th>Value</th><th>Names</th></tr>${Object.entries(parts).map(([k, v]) => { const [a, b] = k.split('|'); return `<tr><td>${v.length}</td><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(v.join(', '))}</td></tr>`; }).join('')}</table></section>${q.text ? `<section><h2>${lab ? 'Conclusion' : 'Remarks'}</h2><p>${esc(q.text)}</p></section>` : ''}</body></html>`;
    f.onload = () => { CB.lastReport = f.contentDocument; f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 120000); };
  }
  async function embed() { const h = `<iframe src="${location.href.split(/[?#]/)[0]}?embed#c=${await CB.toLink(c)}" width="100%" height="620" style="border:1px solid #d9d9dd" title="${esc(c.title)}"></iframe>`; dialog(`<h2>Embed this circuit</h2><p>Paste this code into a Moodle page or any website. Students can change values and run it there.</p><textarea id="lnk" rows="6" readonly aria-label="Embed code">${esc(h)}</textarea><p><button id="cp" class="run">Copy code</button></p>`); $('cp').onclick = async () => { try { await navigator.clipboard.writeText(h); } catch (e) { $('lnk').select(); document.execCommand('copy'); } $('cp').textContent = 'Copied'; }; }

  /* -------------------------------------------------------------- events */
  let space = false, shiftKey = false; const S = $('sheet');
  S.addEventListener('pointerdown', down); S.addEventListener('pointermove', move); S.addEventListener('pointerup', up); S.addEventListener('pointercancel', e => { touch.delete(e.pointerId); if (g && g.k === 'move') { c = JSON.parse(g.base); nets = CB.nets(c); draw(); } g = null; box = null; });
  S.addEventListener('pointerleave', () => { $('tip').hidden = true; if (!g && !tool.wire) { mouse = null; hot = null; over(); } }); S.addEventListener('contextmenu', e => { if (tool.k !== 'select' || tool.wire) { e.preventDefault(); setTool('select'); commit(true); } });
  S.addEventListener('wheel', e => { e.preventDefault(); const r = S.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  S.addEventListener('dblclick', e => { const p = partAt(world(e)); if (tool.wire) { finish(); return; } if (p && P[p.t].params.some(q => q.k === 'on')) { const v = CB.vals(p).on; p.p.on = !(v === true || v === 'true'); keepSel(() => commit()); props(); } else if (p) { const f = $('props').querySelector('[data-k], #nm'); if (f) { f.focus(); f.select && f.select(); } } });
  $('parts').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; arm(b.dataset.t); mouse = null; const mv = q => { const r = S.getBoundingClientRect(); mouse = q.clientX > r.left && q.clientX < r.right && q.clientY > r.top && q.clientY < r.bottom ? world(q) : null; over(); }, fin = q => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', fin); mv(q); if (mouse && tool.k === 'place') place(); }; if (e.pointerType !== 'touch') { window.addEventListener('pointermove', mv); window.addEventListener('pointerup', fin); } });
  $('parts').addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail === 0) arm(b.dataset.t); }); $('find').oninput = palette;
  window.addEventListener('keyup', e => { if (e.key === ' ') space = false; shiftKey = e.shiftKey; });
  window.addEventListener('keydown', e => {
    shiftKey = e.shiftKey; const m = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox') { if (e.key === 'Escape' || (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.form)) { e.target.blur(); S.focus({ preventScroll: true }); } return; }
    if ($('dlg').open) return; if (m && k === 'enter') { e.preventDefault(); run(); return; }
    if (m) { const f = { z: () => go(e.shiftKey ? 1 : -1), y: () => go(1), c: copy, x: () => { copy(); del(); }, v: paste, d: () => { copy(); paste(); }, s: saveFile, a: () => { sel = new Set(c.parts.map(p => 'p:' + p.id).concat(c.wires.map((w, i) => 'w:' + i))); over(); props(); } }[k]; if (f && !(k === 'c' && String(getSelection()))) { e.preventDefault(); f(); } return; }
    if (e.key === ' ') { if (e.target.tagName !== 'BUTTON') { space = true; e.preventDefault(); } return; } if (e.altKey) return;
    if (e.key === 'Escape') { if (tool.wire) commit(); setTool('select'); sel.clear(); over(); props(); return; } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); return; } if (e.key === 'Enter' && tool.wire) { finish(); return; }
    if (e.key.startsWith('Arrow') && sel.size && e.target.type !== 'range') { e.preventDefault(); const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; shift(...d); keepSel(() => commit()); return; }
    if (k === 'r' && (tool.k === 'place' || [...sel].some(q => q[0] === 'p'))) { turn(false); return; } if (k === 'f' && (tool.k === 'place' || [...sel].some(q => q[0] === 'p'))) { turn(true); return; }
    if (k === 'w') { setTool('wire'); return; } if (k === 'i') { setTool('iprobe'); return; } const t = Object.keys(P).find(q => P[q].key === k.toUpperCase()); if (t && k.length === 1) { arm(t); }
  });
  function saveFile() { const F = files(); F[c.title] = c; note(store.set('cb:files', F) ? `Saved “${c.title}” in this browser.` : 'This browser does not allow saving. Use Export, Circuit file.'); }
  $('title').onchange = e => { c.title = e.target.value.trim() || 'Untitled circuit'; e.target.value = c.title; commit(true); };
  $('b-new').onclick = () => { load(CB.blank()); history.replaceState(null, '', location.pathname); }; $('b-open').onclick = openDlg; $('b-save').onclick = saveFile; $('b-share').onclick = share;
  const menu = v => { $('export-menu').hidden = !v; $('b-export').setAttribute('aria-expanded', v); }; $('b-export').onclick = () => menu($('export-menu').hidden); $('export-menu').onclick = e => { if (e.target.dataset.x) { exportAs(e.target.dataset.x); menu(false); } }; document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) menu(false); });
  $('t-select').onclick = () => setTool('select'); $('t-wire').onclick = () => setTool('wire'); $('t-probe').onclick = () => arm('PROBE'); $('t-iprobe').onclick = () => setTool('iprobe');
  $('b-undo').onclick = () => go(-1); $('b-redo').onclick = () => go(1); $('b-rot').onclick = () => turn(false); $('b-flip').onclick = () => turn(true); $('b-del').onclick = del; $('b-in').onclick = () => zoom(1.25); $('b-out').onclick = () => zoom(0.8); $('b-fit').onclick = () => { own = false; fit(); };
  $('modes').onclick = e => { const m = e.target.dataset.m; if (!m) return; c.sim.mode = m; res = null; live = null; $('error').hidden = true; stop(); commit(true); settings(); if (m === 'sweep' && !c.sim.sid) output(); else run(); };
  $('send').onsubmit = e => { e.preventDefault(); const u = uno(), t = CB.parse(e.target.at.value), s = e.target.txt.value.replace(/[\n|]/g, ' '); if (!u || !s) return; if (!(t >= 0)) return note('Type the time in seconds, for example 0.5.'); setRx(rx(u).concat([[String(+t.toPrecision(6)), s]])); e.target.txt.value = ''; e.target.at.value = String(+(t + 0.5).toPrecision(4)); };
  $('sent').onclick = e => { if (e.target.dataset.i) setRx(rx(uno()).filter((q, i) => i !== +e.target.dataset.i)); };
  $('dock').onclick = e => { if (e.target.dataset.d) { code(e.target.dataset.d); if (plot) requestAnimationFrame(() => plot.draw()); } };
  $('b-check').onclick = () => { flush(); check(); }; const cur = m => { if (plot) plot.mode = m; curMode = m; $('c-x').classList.toggle('on', m === 'x'); $('c-y').classList.toggle('on', m === 'y'); }; $('c-x').onclick = () => cur('x'); $('c-y').onclick = () => { cur('y'); note('Click the plot at two heights.'); };
  $('c-clear').onclick = () => { if (!plot) return; plot.a = plot.b = null; plot.hc = [null, null]; plot.draw(); rows(plot.tr, [], true); }; $('c-more').onclick = () => { more = !more; $('c-more').setAttribute('aria-pressed', more); $('c-more').classList.toggle('on', more); if (plot && res) rows(plot.tr, [], true); };
  $('run').onclick = () => run(); $('p-go').onclick = () => play.on ? stop() : start(); $('p-t').oninput = e => { stop(); play.f = e.target.value / 1000; if (!live && res) { live = null; } draw(); time(); meas(); if (plot && res) { plot.mark = frameIndex(); if (plain()) { plot.a = res[0].t[frameIndex()]; rows(plot.tr, [], true); } plot.draw(); } };
  $('view').onclick = e => { if (!e.target.dataset.v) return; c.sim.view = e.target.dataset.v; commit(true); output(); if (dock !== 'plot') code('plot'); if (plot) requestAnimationFrame(() => plot.draw()); }; $('add').onsubmit = e => { e.preventDefault(); if ($('expr').value.trim() && addSignal($('expr').value)) $('expr').value = ''; };
  $('read').onclick = e => { const s = e.target.dataset.rm; if (s) { c.sig = c.sig.filter(q => q !== s); commit(true); output(); } }; $('side-tabs').onclick = e => { if (e.target.dataset.s) { side = e.target.dataset.s; props(); } };
  { const sp = $('split'); let y = null; sp.onpointerdown = e => { sp.setPointerCapture(e.pointerId); y = e.clientY; }; sp.onpointermove = e => { if (y === null) return; const h = Math.max(140, Math.min(innerHeight - 260, innerHeight - e.clientY)); document.body.style.setProperty('--sim', h + 'px'); }; sp.onpointerup = () => { y = null; }; }
  new ResizeObserver(() => { size(); if (!ready) { ready = true; boot(); } else if (!own) fit(); }).observe(S);

  async function boot() {
    palette(); const q = new URLSearchParams(location.search); if (q.has('embed')) document.body.classList.add('embed'); const h = location.hash.match(/^#c=(.+)$/); let first = null, L = CB.labs.find(l => l.id === q.get('lab'));
    if (L) { openLab(L); return; }
    if (h) { try { first = await CB.fromLink(h[1]); } catch (e) { note('This link is not complete. Ask for it again.'); } }
    if (!first && q.get('ex')) { const e = CB.examples.find(x => x.id === q.get('ex')); if (e) first = e.make(); } if (!first && !q.has('new')) { const l = store.get('cb:last'); if (l && l.parts && l.parts.length) try { first = CB.clean(l); } catch (e) { /* ignore */ } }
    load(first || CB.blank()); if (first) run();
  }
  window.addEventListener('hashchange', () => location.reload());
  CB.bench = { get c() { return c; }, get res() { return res; }, get view() { return view; }, get live() { return live; } };
})();
