/*! Circuit Bench: circuit data, wiring, simulation runs and signal expressions
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const Err = CB.CircuitError;
  const key = (x, y) => x + ',' + y;

  /** position of a local point after flip and rotation (r quarter turns clockwise) */
  CB.place = function (part, x, y) {
    if (part.f) x = -x;
    for (let k = (part.r || 0) & 3; k > 0; k--) [x, y] = [-y, x];
    return [part.x + (x || 0), part.y + (y || 0)];
  };
  CB.pins = part => CB.parts[part.t].pins.map(q => CB.place(part, q[0], q[1]));
  CB.newSim = () => ({ mode: 'tran', stop: '10m', step: '', start: 'zero', f0: '10', f1: '1M', sid: '', sk: '', s0: '0', s1: '5', sn: '101', pid: '', pk: '', pv: '', view: 'time', mc: '', tolr: '5', tolc: '10', xy: '', xs: '', x0: '0', ep: '', e0: '0' });
  CB.blank = () => ({ title: 'Untitled circuit', desc: '', parts: [], wires: [], sig: [], sim: CB.newSim() });

  /** does point (x,y) lie on wire w? */
  const on = (w, x, y) => (w[0] === w[2] ? x === w[0] && y >= Math.min(w[1], w[3]) && y <= Math.max(w[1], w[3]) : w[1] === w[3] && y === w[1] && x >= Math.min(w[0], w[2]) && x <= Math.max(w[0], w[2]));
  CB.onWire = on;

  /** Work out which points are electrically the same.
   *  names[k] is the name of net k; net 0 is ground. group = pieces of wiring that touch on paper. */
  CB.nets = function (c) {
    const par = new Map(), find = a => { while (par.get(a) !== a) { par.set(a, par.get(par.get(a))); a = par.get(a); } return a; };
    const add = a => { if (!par.has(a)) par.set(a, a); return a; }, join = (a, b) => { par.set(find(add(a)), find(add(b))); };
    const pts = new Map(), mark = (x, y) => { const k = key(x, y); if (!pts.has(k)) pts.set(k, [x, y]); add(k); return k; };
    const pin = {}; for (const p of c.parts) pin[p.id] = CB.pins(p).map(q => mark(q[0], q[1]));
    for (const w of c.wires) { mark(w[0], w[1]); mark(w[2], w[3]); }
    const segs = [];
    c.wires.forEach((w, i) => {
      const hits = []; for (const [k, q] of pts) if (on(w, q[0], q[1])) hits.push([k, q]);
      hits.sort((a, b) => (a[1][0] - b[1][0]) || (a[1][1] - b[1][1]));
      for (let j = 1; j < hits.length; j++) { join(hits[j][0], hits[j - 1][0]); segs.push({ w: i, a: hits[j - 1][0], b: hits[j][0], p: hits[j - 1][1], q: hits[j][1] }); }
    });
    const group = new Map(); for (const k of pts.keys()) group.set(k, find(k));
    const by = Object.create(null); let gnd = null;
    for (const p of c.parts) {
      const d = CB.parts[p.t];
      if (d.ground) { if (gnd) join(pin[p.id][0], gnd); else gnd = pin[p.id][0]; }
      if (d.net) { const nm = p.id.replace(/~\d+$/, ''); if (by[nm]) join(pin[p.id][0], by[nm]); else by[nm] = pin[p.id][0]; }
    }
    const idx = new Map(), names = ['0']; if (gnd) idx.set(find(gnd), 0);
    for (const nm in by) { const r = find(by[nm]); if (!idx.has(r)) { idx.set(r, names.length); names.push(nm); } }
    const alias = Object.create(null); for (const nm in by) alias[nm] = idx.get(find(by[nm]));
    let auto = 1; const id = k => { const r = find(k); if (!idx.has(r)) { while (names.includes('n' + auto)) auto++; idx.set(r, names.length); names.push('n' + auto); } return idx.get(r); };
    const net = {}; for (const p of c.parts) net[p.id] = pin[p.id].map(id);
    const wnet = c.wires.map(w => id(key(w[0], w[1])));
    return { names, alias, net, wnet, pin, pts, segs, group, ground: !!gnd, at: (x, y) => { const k = key(x, y); if (pts.has(k)) return id(k); const i = c.wires.findIndex(w => on(w, x, y)); return i < 0 ? -1 : wnet[i]; } };
  };

  /** tidy the wires: drop duplicates and zero lengths, merge straight runs */
  CB.tidy = function (c) {
    let W = c.wires.filter(w => w[0] !== w[2] || w[1] !== w[3]).map(w => (w[0] > w[2] || w[1] > w[3]) ? [w[2], w[3], w[0], w[1]] : w.slice());
    const stop = new Set(); for (const p of c.parts) for (const q of CB.pins(p)) stop.add(key(q[0], q[1]));
    for (let ch = true; ch;) {
      ch = false;
      outer: for (let i = 0; i < W.length; i++) for (let j = 0; j < W.length; j++) {
        if (i === j) continue; const a = W[i], b = W[j], v = a[0] === a[2];
        if (v !== (b[0] === b[2]) || (v ? a[0] !== b[0] : a[1] !== b[1])) continue;
        const [a0, a1, b0, b1] = v ? [a[1], a[3], b[1], b[3]] : [a[0], a[2], b[0], b[2]];
        if (b0 > a1 || b0 < a0) continue;
        if (b0 === a1) {                                    // end to end: merge unless something else joins there
          const x = v ? a[0] : a1, y = v ? a1 : a[1];
          if (stop.has(key(x, y)) || W.some((w, k) => k !== i && k !== j && on(w, x, y))) continue;
        }
        W[i] = v ? [a[0], a0, a[0], Math.max(a1, b1)] : [a0, a[1], Math.max(a1, b1), a[1]]; W.splice(j, 1); ch = true; break outer;
      }
    }
    c.wires = W; return c;
  };

  CB.nextId = function (c, t) {
    const pre = CB.parts[t].pre, used = new Set(c.parts.map(p => p.id));
    if ((t === 'PROBE' || t === 'LABEL' || t === 'VCC') && !used.has(pre)) return pre;
    for (let k = 1; ; k++) if (!used.has(pre + k)) return pre + k;
  };

  /* -------------------------------------------------------------- compile */
  CB.compile = function (c, nets) {
    nets = nets || CB.nets(c);
    if (!c.parts.some(p => CB.parts[p.t].m)) throw new Err('The circuit is empty. Place some parts first.');
    if (!nets.ground) throw new Err('Add a ground symbol. Every voltage is measured from it.');
    const els = [];
    for (const p of c.parts) {
      const d = CB.parts[p.t]; if (!d.m) continue;
      const v = CB.vals(p);
      for (const q of d.params) {
        if (q.type || (q.when && !q.when(v))) continue;
        const x = CB.parse(v[q.k]);
        if (!isFinite(x)) throw new Err(`${p.id}: "${v[q.k]}" is not a number. Write values like 4.7k, 10u or 100n.`, [p.id]);
        if (['r', 'c', 'l', 'j', 'z0', 'td', 'freq', 'fm', 'fc', 'qf', 'gbw', 'sr', 'r0', 'r10', 'r25', 'dur', 'ron', 'ratio'].includes(q.k) && x <= 0) throw new Err(`${p.id}: ${q.label.toLowerCase()} must be greater than zero.`, [p.id]);
      }
      let m; try { m = d.m(v); } catch (e) { if (e instanceof Err) throw new Err(p.id + ': ' + e.message, [p.id]); throw e; }
      const nn = nets.net[p.id].slice(); if (d.gnd) nn.push(0);
      if (m[0] === 'EXP') { const F = CB.formula(m[1].expr, nets, p.id); nn.push(...F.nets); m[1] = { expr: m[1].expr, ctrl: F.nets.length, fn: F.fn }; }
      if (m[0] === 'UNO') { try { CB.compileSketch(m[1].code); } catch (e) { e.ids = [p.id]; e.sketch = p.id; throw e; } }
      els.push({ id: p.id, m: m[0], n: nn, p: m[1] });
    }
    return { els, nn: nets.names.length, nets };
  };

  /* ---------------------------------------------------------- expressions */
  const FN = { __proto__: null, abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log10: Math.log10, sin: Math.sin, cos: Math.cos, min: Math.min, max: Math.max, integ: 1, deriv: 1 };
  const SIG = { __proto__: null, V: 'V', I: 'A', P: 'W', W: 'rad/s', TH: 'rad', T: 'N·m' };
  CB.parseExpr = function (src) {
    const tok = src.match(/\d+\.?\d*(?:[eE][+-]?\d+)?[a-zA-Zµ]*|[A-Za-z_][\w~]*|[-+*/^(),]|\S/g) || []; let i = 0;
    const eat = t => { if (tok[i] !== t) throw new Err(`"${src}" is not complete: expected ${t}.`); i++; };
    const sum = () => { let a = prod(); while (tok[i] === '+' || tok[i] === '-') { const o = tok[i++]; a = { o, a, b: prod() }; } return a; };
    const prod = () => { let a = un(); while (tok[i] === '*' || tok[i] === '/') { const o = tok[i++]; a = { o, a, b: un() }; } return a; };
    const un = () => { if (tok[i] === '-') { i++; return { o: '*', a: { v: -1 }, b: un() }; } return pow(); };
    const pow = () => { const a = atom(); if (tok[i] === '^') { i++; return { o: '^', a, b: un() }; } return a; };
    const atom = () => {
      const t = tok[i++];
      if (t === undefined) throw new Err(`"${src}" is not complete.`);
      if (t === '(') { const a = sum(); eat(')'); return a; }
      if (/^\d/.test(t)) { const v = CB.parse(t); if (isNaN(v)) throw new Err(`"${t}" is not a number.`); return { v }; }
      if (t === 'pi') return { v: Math.PI }; if (t === 't') return { time: 1 };
      if (tok[i] === '(' && SIG[t]) { i++; const args = [tok[i++]]; if (tok[i] === ',') { i++; args.push(tok[i++]); } eat(')'); return { s: t, args }; }
      if (tok[i] === '(' && FN[t]) { i++; const args = [sum()]; while (tok[i] === ',') { i++; args.push(sum()); } eat(')'); return { f: t, args }; }
      throw new Err(`"${t}" is not understood. Use V(name), I(part), P(part) and + − * /.`);
    };
    const r = sum(); if (i < tok.length) throw new Err(`"${tok[i]}" is not understood in "${src}".`); return r;
  };
  /** formula of a math source: which nets it reads, and a function of their voltages and time */
  CB.formula = function (src, nets, id) {
    let ast; try { ast = CB.parseExpr(String(src)); } catch (e) { throw new Err(`${id}: ${e.message}`, [id]); }
    const list = [], slot = nm => { if (nm === '0' || nm === 'gnd') return -1; let k = nm in nets.alias ? nets.alias[nm] : nets.names.indexOf(nm); if (k < 0) throw new Err(`${id}: there is no probe or label called "${nm}".`, [id]); if (k === 0) return -1; let i = list.indexOf(k); if (i < 0) i = list.push(k) - 1; return i; };
    const mk = a => {
      if (a.v !== undefined) return () => a.v; if (a.time) return (u, t) => t;
      if (a.s) { if (a.s !== 'V') throw new Err(`${id}: a math source can use V(name) and t only.`, [id]); const i = slot(a.args[0]), j = a.args[1] ? slot(a.args[1]) : -1; return u => (i < 0 ? 0 : u[i]) - (j < 0 ? 0 : u[j]); }
      if (a.f) { if (FN[a.f] === 1) throw new Err(`${id}: ${a.f} is for plots only.`, [id]); const A = a.args.map(mk), f = FN[a.f]; return (u, t) => f(...A.map(z => z(u, t))); }
      const x = mk(a.a), y = mk(a.b); return { '+': (u, t) => x(u, t) + y(u, t), '-': (u, t) => x(u, t) - y(u, t), '*': (u, t) => x(u, t) * y(u, t), '/': (u, t) => x(u, t) / y(u, t), '^': (u, t) => Math.pow(x(u, t), y(u, t)) }[a.o];
    };
    return { fn: mk(ast), nets: list };
  };
  const unitOf = a => {
    if (a.v !== undefined) return ''; if (a.time) return 's'; if (a.s) return SIG[a.s]; if (a.f === 'integ') { const u = unitOf(a.args[0]); return u === 'W' ? 'J' : u === 'A' ? 'C' : u + '·s'; } if (a.f === 'deriv') return unitOf(a.args[0]) + '/s'; if (a.f) return a.f === 'abs' || a.f === 'min' || a.f === 'max' ? unitOf(a.args[0]) : '';
    const x = unitOf(a.a), y = unitOf(a.b);
    if (a.o === '+' || a.o === '-') return x || y; if (a.o === '*') { if (!x || !y) return x || y; return x + y === 'VA' || x + y === 'AV' ? 'W' : x === y ? x + '²' : x + '·' + y; }
    if (a.o === '/') { if (!y) return x; if (x === y) return ''; return x === 'V' && y === 'A' ? 'Ω' : x === 'A' && y === 'V' ? 'S' : x === 'W' && y === 'V' ? 'A' : x === 'W' && y === 'A' ? 'V' : ''; } return '';
  };

  /** One finished simulation. get(expression) returns the samples (complex pair in AC). */
  class Result {
    constructor(raw, comp, label) { Object.assign(this, raw); this.comp = comp; this.label = label || ''; let o = 0; this.off = {}; for (const e of comp.els) { this.off[e.id] = o; o += e.n.length; } }
    el(id) { const e = this.comp.els.find(o => o.id === id); if (!e) throw new Err(`There is no part called "${id}" with a current.`); return e; }
    net(nm) { const N = this.comp.nets; if (nm === '0' || nm === 'gnd' || nm === 'GND') return 0; if (nm in N.alias) return N.alias[nm]; const k = N.names.indexOf(nm); if (k < 0) throw new Err(`There is no probe or label called "${nm}".`); return k; }
    extra(id, k) { let n = this.comp.nn - 1; for (const e of this.comp.els) { const m = CB.models[e.m], x = typeof m.x === 'function' ? m.x(e.p) : m.x || 0; if (e.id === id) return x ? n + k : -1; n += x; } return -1; }
    raw(a) {
      const cx = this.kind === 'ac', n = this.n, re = new Float64Array(n), im = cx ? new Float64Array(n) : null;
      const node = (k, s) => { if (k < 0) return; const A = cx ? this.R : this.X; for (let i = 0; i < n; i++) re[i] += s * A[i * this.N + k]; if (cx) for (let i = 0; i < n; i++) im[i] += s * this.J[i * this.N + k]; };
      const cur = (o, s) => { const A = cx ? this.CR : this.C; for (let i = 0; i < n; i++) re[i] += s * A[i * this.np + o]; if (cx) for (let i = 0; i < n; i++) im[i] += s * this.CJ[i * this.np + o]; };
      const id = a.args[0];
      if (a.s === 'V') { node(this.net(a.args[0]) - 1, 1); if (a.args[1]) node(this.net(a.args[1]) - 1, -1); }
      else if (a.s === 'I') { this.el(id); cur(this.off[id], 1); }
      else if (a.s === 'P') {
        if (cx) throw new Err('Power is not plotted against frequency. Use V(…) or I(…).');
        const e = this.el(id), o = this.off[id]; e.n.forEach((k, j) => { for (let i = 0; i < n; i++) re[i] += (k ? this.X[i * this.N + k - 1] : 0) * this.C[i * this.np + o + j]; });
      } else {
        const e = this.el(id), k = ({ MOTOR: { T: 0, W: 1, TH: 2 }, STEP: { W: 2, TH: 3 }, SERVO: { TH: 0 } }[e.m] || {})[a.s]; if (k === undefined) throw new Err(`${a.s}(${id}) is not available. Speed W, angle TH and torque T work on motors.`);
        node(this.extra(id, k), a.s === 'T' ? e.p.k : 1);
      }
      return { re, im };
    }
    get(src) {
      const ast = typeof src === 'string' ? CB.parseExpr(src) : src, n = this.n, cx = this.kind === 'ac';
      const ev = a => {
        if (a.v !== undefined) { const re = new Float64Array(n).fill(a.v); return { re, im: cx ? new Float64Array(n) : null }; }
        if (a.time) { if (this.kind !== 'tran') throw new Err('t is available in time runs only.'); return { re: Float64Array.from(this.t) }; }
        if (a.s) return this.raw(a);
        if (a.f === 'integ' || a.f === 'deriv') {
          if (cx || this.kind === 'dc') throw new Err(`${a.f}(…) works in time runs and sweeps.`); const y = ev(a.args[0]).re, X = this.x(), re = new Float64Array(n);
          if (a.f === 'integ') for (let i = 1; i < n; i++) re[i] = re[i - 1] + (y[i] + y[i - 1]) / 2 * (X[i] - X[i - 1]); else for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); re[i] = (y[q] - y[p]) / (X[q] - X[p]); }
          return { re };
        }
        if (a.f) { if (cx) throw new Err(`${a.f}(…) is not available in a frequency plot.`); const A = a.args.map(ev), re = new Float64Array(n); for (let i = 0; i < n; i++) re[i] = FN[a.f](...A.map(z => z.re[i])); return { re }; }
        const x = ev(a.a), y = ev(a.b), re = new Float64Array(n), im = cx ? new Float64Array(n) : null;
        for (let i = 0; i < n; i++) {
          const p = x.re[i], q = y.re[i], u = cx ? x.im[i] : 0, w = cx ? y.im[i] : 0;
          if (a.o === '+') { re[i] = p + q; if (cx) im[i] = u + w; } else if (a.o === '-') { re[i] = p - q; if (cx) im[i] = u - w; }
          else if (a.o === '*') { re[i] = p * q - u * w; if (cx) im[i] = p * w + u * q; }
          else if (a.o === '/') { const m = q * q + w * w; re[i] = (p * q + u * w) / m; if (cx) im[i] = (u * q - p * w) / m; }
          else re[i] = Math.pow(p, q);
        }
        return { re, im };
      };
      const r = ev(ast); r.unit = unitOf(ast); return r;
    }
    x() { return this.kind === 'tran' ? this.t : this.kind === 'ac' ? this.f : this.sx; }
  }
  CB.Result = Result; CB.unitOf = s => unitOf(CB.parseExpr(s));

  /* ----------------------------------------------------------------- runs */
  const num = (v, what) => { const x = CB.parse(v); if (!isFinite(x)) throw new Err(`${what}: "${v}" is not a number.`); return x; };
  const withVal = (c, id, k, v) => { const o = Object.assign({}, c, { parts: c.parts.map(p => p.id === id ? Object.assign({}, p, { p: Object.assign({}, p.p, { [k]: v }) }) : p) }); return o; };
  CB.withVal = withVal;

  function one(c, mode, nets, label) {
    const comp = CB.compile(c, nets), S = Object.assign(CB.newSim(), c.sim);
    if (mode === 'dc') { if (comp.els.some(e => e.m === 'UNO')) throw new Err('An Arduino sketch runs over time. Choose the Time tab.'); const s = new CB.Sim(comp.els, comp.nn).op(), np = comp.els.reduce((a, e) => a + e.n.length, 0), C = new Float64Array(np); s.currents(C, 0); return new Result({ kind: 'dc', X: s.x.slice(), C, N: s.N, np, n: 1, sx: [0], d: s.els.map(e => e.d) }, comp, label); }
    if (mode === 'tran') {
      const stop = num(S.stop, 'Stop time'); if (stop <= 0) throw new Err('The stop time must be greater than zero.');
      let f = 0, td = Infinity; for (const e of comp.els) { if (e.m === 'V' || e.m === 'I') f = Math.max(f, CB.topFreq(e.p)); if (e.m === 'V3') f = Math.max(f, e.p.freq); if (e.m === 'SERVO') f = Math.max(f, 500); if (e.m === 'TLINE') td = Math.min(td, e.p.td); }
      let dt = Math.min(stop / (comp.els.some(e => e.m === 'EXP') ? 5000 : 2000), f ? 1 / (40 * f) : Infinity, td / 8); for (const e of comp.els) if (e.m === 'UNO') { const u = CB.compileSketch(e.p.code).uses; if (u.has('analogWrite') || u.has('Servo') || u.has('tone')) dt = Math.min(dt, Math.max(stop / 20000, 1e-4)); }
      if (String(S.step || '').trim()) dt = Math.min(num(S.step, 'Time step'), td / 2);
      let n = Math.ceil(stop / dt - 1e-6); const lim = 60000;
      if (n > lim) { if (stop / lim * f > 0.1 || stop / lim > td / 2) throw new Err(`The stop time is too long for a ${CB.fmt(f, 'Hz')} signal. Try ${CB.fmt(100 / f, 's')} or less.`); n = lim; }
      return new Result(new CB.Sim(comp.els, comp.nn).tran({ stop, points: Math.max(n, 10), zero: S.start !== 'dc' }), comp, label);
    }
    if (comp.els.some(e => e.m === 'UNO')) throw new Err('An Arduino sketch runs over time. Choose the Time tab.');
    if (mode === 'ac') {
      const a = num(S.f0, 'Start frequency'), b = num(S.f1, 'End frequency'); if (!(a > 0 && b > a)) throw new Err('The end frequency must be higher than the start frequency, and both above zero.');
      if (!comp.els.some(e => (e.m === 'V' || e.m === 'I') && e.p.ac)) throw new Err('A frequency sweep needs a signal generator as the input.');
      const n = Math.min(3000, Math.max(100, Math.ceil(Math.log10(b / a) * 120))), F = []; for (let i = 0; i <= n; i++) F.push(a * Math.pow(b / a, i / n));
      return new Result(new CB.Sim(comp.els, comp.nn).ac(F), comp, label);
    }
    // DC sweep of one value
    const p = c.parts.find(q => q.id === S.sid); if (!p) throw new Err('Choose which value to sweep.');
    const a = num(S.s0, 'From'), b = num(S.s1, 'To'), n = Math.max(2, Math.min(2001, Math.round(num(S.sn, 'Points')))); let prev = null;
    const np = comp.els.reduce((q, e) => q + e.n.length, 0); let X = null, N = 0; const C = new Float64Array(n * np), sx = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const v = a + (b - a) * i / (n - 1), k = CB.compile(withVal(c, S.sid, S.sk, String(v)), comp.nets), s = new CB.Sim(k.els, k.nn);
      if (prev) s.warm(prev); s.op(); if (!X) { N = s.N; X = new Float64Array(n * N); } X.set(s.x, i * N); s.currents(C, i * np); sx[i] = v; prev = s;
    }
    return new Result({ kind: 'sweep', X, C, N, np, n, sx }, comp, label);
  }
  /** Run a simulation. Returns an array of results, one per value of the stepped parameter. */
  CB.run = function (c, mode) {
    mode = mode || (c.sim && c.sim.mode) || 'tran'; const S = c.sim || {}, nets = CB.nets(c);
    if (String(S.mc || '').trim()) {                        // part tolerances: the drawn values first, then random ones
      const n = Math.max(1, Math.min(200, Math.round(num(S.mc, 'Number of runs')))), tr = num(S.tolr, 'Tolerance of resistors') / 100, tc = num(S.tolc, 'Tolerance of capacitors and inductors') / 100; if (!(tr >= 0 && tr < 1 && tc >= 0 && tc < 1)) throw new Err('A tolerance is a number from 0 to 99 %.');
      const K = { R: ['r', tr], POT: ['r', tr], C: ['c', tc], L: ['l', tc] }; if (!c.parts.some(p => K[p.t] && K[p.t][1] > 0)) throw new Err('There is no resistor, capacitor or inductor whose value could vary.');
      const out = [one(c, mode, nets)], t0 = Date.now(); let s = 20260101; const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; out.mc = 0;
      for (let k = 0; k < n && (k < 2 || Date.now() - t0 < 10000); k++) { out.push(one(Object.assign({}, c, { parts: c.parts.map(p => { const q = K[p.t]; if (!q) return p; const v = CB.parse(CB.vals(p)[q[0]]) * (1 + q[1] * (2 * rnd() - 1)); return Object.assign({}, p, { p: Object.assign({}, p.p, { [q[0]]: String(v) }) }); }) }), mode, nets, `run ${k + 1}`)); out.mc++; }
      out.asked = n; return out;
    }
    if (mode !== 'dc' && S.pid && String(S.pv || '').trim()) {
      const p = c.parts.find(q => q.id === S.pid);
      if (p) return String(S.pv).split(/[\s,;]+/).filter(Boolean).slice(0, 8).map(v => { num(v, 'Step values'); return one(withVal(c, S.pid, S.pk, v), mode, nets, `${S.pid} = ${v}`); });
    }
    return [one(c, mode, nets)];
  };
  /** every signal to plot: the probes, then the extra expressions */
  CB.signals = c => [...new Set(c.parts.filter(p => p.t === 'PROBE').map(p => `V(${p.id})`).concat(c.sig || []))];

  /* ---------------------------------------------------- currents in wires */
  CB.flow = function (c, comp) {                            // tree of every piece of wiring, for the animated currents
    const N = comp.nets, pinAt = new Map(); let o = 0;
    for (const e of comp.els) { const pk = N.pin[e.id]; pk.forEach((k, j) => { if (!pinAt.has(k)) pinAt.set(k, []); pinAt.get(k).push(o + j); }); o += e.n.length; }
    const sinks = new Set(); for (const p of c.parts) { const d = CB.parts[p.t]; if (d.ground || d.net) sinks.add(N.pin[p.id][0]); }
    const adj = new Map(); N.segs.forEach((s, i) => { for (const [a, b] of [[s.a, s.b], [s.b, s.a]]) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, i]); } });
    const seen = new Set(), order = [];
    const walk = r => { const st = [[r, null, -1]]; const out = []; while (st.length) { const [k, par, si] = st.pop(); if (seen.has(k)) continue; seen.add(k); out.push([k, par, si]); for (const [b, i] of adj.get(k) || []) if (!seen.has(b)) st.push([b, k, i]); } order.push(...out.reverse()); };
    for (const k of sinks) if (adj.has(k) && !seen.has(k)) walk(k); for (const k of adj.keys()) if (!seen.has(k)) walk(k);
    return (C, off) => {                                    // current from s.p to s.q for every segment
      const acc = new Map(), I = new Float64Array(N.segs.length);
      for (const [k, par, si] of order) { let v = acc.get(k) || 0; for (const i of pinAt.get(k) || []) v -= C[off + i]; if (par !== null) { I[si] = N.segs[si].a === k ? v : -v; acc.set(par, (acc.get(par) || 0) + v); } }
      return I;
    };
  };

  /* ------------------------------------------------------ files and links */
  CB.clean = function (o) {                                 // accept only what a circuit may contain
    const c = CB.blank(); if (!o || typeof o !== 'object') throw new Err('This file is not a circuit.');
    c.title = String(o.title || c.title).slice(0, 120); c.desc = String(o.desc || '').slice(0, 2000);
    const I = v => Math.max(-2000, Math.min(2000, Math.round(+v || 0))), seen = new Set();
    for (const p of (o.parts || []).slice(0, 600)) { if (!Object.prototype.hasOwnProperty.call(CB.parts, p.t)) continue; const id = String(p.id).replace(/[^\w~]/g, '').slice(0, 24) || CB.nextId(c, p.t); if (seen.has(id)) continue; seen.add(id); const q = {}; for (const d of CB.parts[p.t].params) if (p.p && d.k in p.p) { const v = p.p[d.k]; if (d.type === 'select' && !d.opts.some(z => z[0] === v)) continue; if (d.type === 'preset' && v && !Object.prototype.hasOwnProperty.call(CB.parts[p.t].models, v)) continue; q[d.k] = typeof v === 'boolean' ? v : String(v).slice(0, d.type === 'code' ? 16000 : d.type === 'rx' ? 4000 : 200); } c.parts.push({ id, t: p.t, x: I(p.x), y: I(p.y), r: I(p.r) & 3, f: p.f ? 1 : 0, p: q }); }
    c.wires = (o.wires || []).slice(0, 3000).map(w => [0, 1, 2, 3].map(k => I(w[k]))).filter(w => w[0] === w[2] || w[1] === w[3]);
    c.sig = (o.sig || []).map(s => String(s).slice(0, 120)).slice(0, 12); for (const k in c.sim) if (o.sim && k in o.sim) c.sim[k] = String(o.sim[k]).slice(0, 80);
    if (!['dc', 'tran', 'ac', 'sweep'].includes(c.sim.mode)) c.sim.mode = 'tran';
    return c;
  };
  const b64 = u => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
  const pipe = async (u, T) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(T)).arrayBuffer());
  CB.toLink = async c => { const u = new TextEncoder().encode(JSON.stringify(c)); return typeof CompressionStream === 'undefined' ? 'j' + b64(u) : 'z' + b64(await pipe(u, new CompressionStream('deflate-raw'))); };
  CB.fromLink = async s => { let u = un64(s.slice(1)); if (s[0] === 'z') u = await pipe(u, new DecompressionStream('deflate-raw')); return CB.clean(JSON.parse(new TextDecoder().decode(u))); };

  /** SPICE netlist, for students who continue in LTspice or ngspice */
  CB.spice = function (c) {
    const { els, nets } = CB.compile(c), g = v => String(+(+v).toPrecision(8)), nm = k => k ? nets.names[k].replace(/~/g, '_') : '0'; const out = ['* ' + c.title.replace(/[\r\n]/g, ' ') + ', exported from Circuit Bench'], mod = [], skip = [];
    const id = (L, s) => (s[0].toUpperCase() === L ? s : L + s);
    for (const e of els) {
      const n = e.n.map(nm), q = e.p;
      switch (e.m) {
        case 'R': out.push(`${id('R', e.id)} ${n[0]} ${n[1]} ${g(q.r)}`); break;
        case 'POT': out.push(`R${e.id}a ${n[0]} ${n[2]} ${g(q.r * Math.max(q.pos, 1e-4))}`, `R${e.id}b ${n[2]} ${n[1]} ${g(q.r * Math.max(1 - q.pos, 1e-4))}`); break;
        case 'C': out.push(`${id('C', e.id)} ${n[0]} ${n[1]} ${g(q.c)} IC=${g(q.ic)}`); break;
        case 'L': out.push(`${id('L', e.id)} ${n[0]} ${n[1]} ${g(q.l)} IC=${g(q.ic)}`); break;
        case 'V': case 'I': {
          let s = null; const T = 1 / q.freq, e1 = g(T / 1000);
          if (q.wave === 'dc') s = 'DC ' + g(q.v); if (q.wave === 'sine') s = `SIN(${g(q.off)} ${g(q.amp)} ${g(q.freq)} 0 0 ${g(q.phase)})`;
          if (q.wave === 'square') s = `PULSE(${g(q.off - q.amp)} ${g(q.off + q.amp)} 0 ${e1} ${e1} ${g(T * q.duty)} ${g(T)})`; if (q.wave === 'pwm') s = `PULSE(0 ${g(q.amp)} 0 ${e1} ${e1} ${g(T * q.duty)} ${g(T)})`;
          if (q.wave === 'step') s = `PULSE(${g(q.off)} ${g(q.amp)} ${g(q.delay)} 1n 1n 1e9)`; if (q.wave === 'pulse') s = `PULSE(${g(q.off)} ${g(q.amp)} ${g(q.delay)} 1n 1n ${g(q.width)})`;
          if (q.wave === 'fm') s = `SFFM(${g(q.off)} ${g(q.amp)} ${g(q.freq)} ${g(q.dev / q.fm)} ${g(q.fm)})`;
          if (s === null) { skip.push(e.id); break; } out.push(`${id(e.m, e.id)} ${n[0]} ${n[1]} ${s}${q.ac ? ' AC ' + g(q.ac) : ''}`); break;
        }
        case 'D': out.push(`${id('D', e.id)} ${n[0]} ${n[1]} MD${e.id}`); mod.push(`.model MD${e.id} D(IS=${g(q.is)} N=${g(q.n)}${q.rs ? ` RS=${g(q.rs)}` : ''}${q.bv ? ` BV=${g(q.bv)} IBV=5m` : ''})`); break;
        case 'BJT': out.push(`${id('Q', e.id)} ${n.join(' ')} MQ${e.id}`); mod.push(`.model MQ${e.id} ${q.pnp ? 'PNP' : 'NPN'}(IS=${g(q.is)} BF=${g(q.bf)} BR=1 VAF=${g(q.va)} CJE=${g(q.cbe)} CJC=${g(q.cbc)})`); break;
        case 'MOS': if (q.jf) { out.push(`${id('J', e.id)} ${n.join(' ')} MJ${e.id}`); mod.push(`.model MJ${e.id} ${q.pmos ? 'PJF' : 'NJF'}(VTO=${g(q.vt)} BETA=${g(q.k / 2)} LAMBDA=${g(q.lam)})`); break; }
          out.push(`${id('M', e.id)} ${n.join(' ')} ${n[2]} MM${e.id} W=1u L=1u`); mod.push(`.model MM${e.id} ${q.pmos ? 'PMOS' : 'NMOS'}(VTO=${g(q.pmos ? -q.vt : q.vt)} KP=${g(q.k)} LAMBDA=${g(q.lam)})`); break;
        case 'VCVS': out.push(`${id('E', e.id)} ${n[2]} ${n[3]} ${n[0]} ${n[1]} ${g(q.g)}`); break;
        case 'VCCS': out.push(`${id('G', e.id)} ${n[2]} ${n[3]} ${n[0]} ${n[1]} ${g(q.g)}`); break;
        case 'OPA': case 'OPS': out.push(`E${e.id} ${n[2]} 0 ${n[0]} ${n[1]} ${g(q.gain)}`); break;
        case 'TLINE': out.push(`${id('T', e.id)} ${n[0]} ${n[2]} ${n[1]} ${n[2]} Z0=${g(q.z0)} TD=${g(q.td)}`); break;
        case 'XFMR': out.push(`L${e.id}p ${n[0]} ${n[1]} ${g(q.l)}`, `L${e.id}s ${n[2]} ${n[3]} ${g(q.l * q.ratio * q.ratio)}`, `K${e.id} L${e.id}p L${e.id}s 0.9995`); break;
        default: skip.push(e.id);
      }
    }
    if (skip.length) out.push('* No plain SPICE equivalent, add these by hand: ' + skip.join(', '));
    const S = Object.assign(CB.newSim(), c.sim); out.push(...mod);
    if (S.mode === 'ac') out.push(`.ac dec 100 ${g(CB.parse(S.f0))} ${g(CB.parse(S.f1))}`); else if (S.mode === 'dc') out.push('.op'); else { const t = CB.parse(S.stop); out.push(`.tran ${g(t / 2000)} ${g(t)}${S.start === 'dc' ? '' : ' UIC'}`); }
    return out.concat('.end', '').join('\n');
  };

  /** Short notation used by the examples. Wires are lists of points: "R1.1 12,4 C1.0".
   *  Points that do not line up are joined with a corner, horizontal first (put ~ in front for vertical first). */
  CB.build = function (o) {
    const c = Object.assign(CB.blank(), { title: o.title, desc: o.desc || '', sig: o.sig || [], sim: Object.assign(CB.newSim(), o.sim) });
    for (const [id, t, x, y, r, p, f] of o.parts) { const q = { id, t, x, y, r: r || 0, f: f ? 1 : 0, p: {} }; if (p && p.model) CB.setModel(q, p.model); Object.assign(q.p, p); c.parts.push(q); }
    const pt = s => { if (/^-?\d+,-?\d+$/.test(s)) return s.split(',').map(Number); const [id, k] = s.split('.'); const p = c.parts.find(q => q.id === id); if (!p) throw new Error(o.title + ': no part ' + id); const v = CB.pins(p)[+(k || 0)]; if (!v) throw new Error(o.title + ': no pin ' + s); return v; };
    for (const w of o.wires || []) {
      let a = null; for (let s of w.split(/\s+/)) { const v = s[0] === '~'; if (v) s = s.slice(1); const b = pt(s); if (a) { if (a[0] === b[0] || a[1] === b[1]) c.wires.push([...a, ...b]); else { const m = v ? [a[0], b[1]] : [b[0], a[1]]; c.wires.push([...a, ...m], [...m, ...b]); } } a = b; }
    }
    return CB.tidy(c);
  };
})(typeof window !== 'undefined' ? window : globalThis);
