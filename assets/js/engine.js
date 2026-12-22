/*! Circuit Bench: the solver
 *  Modified nodal analysis with Newton iteration.
 *  Transient: TR-BDF2 (second order, does not ring at switching edges) with event location.
 *  AC: the circuit is linearised at its operating point, G + jωC is solved per frequency.
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const VT = 0.025852, GMIN = 1e-12, GAM = 2 - Math.SQRT2;
  const TAU = 2 * Math.PI;

  class CircuitError extends Error { constructor(msg, ids) { super(msg); this.ids = ids || []; } }
  CB.CircuitError = CircuitError;

  /* ------------------------------------------------------ source waveforms */
  function hash(i, seed) {                       // repeatable pseudo-random number in (0,1)
    let x = Math.imul(i + 1, 374761393) + Math.imul(seed + 7, 668265263) | 0;
    x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16;
    return ((x >>> 0) + 0.5) / 4294967296;
  }
  const gauss = (i, seed) => Math.sqrt(-2 * Math.log(hash(2 * i, seed))) * Math.cos(TAU * hash(2 * i + 1, seed));
  const bit = (k, p) => {
    if (p.bits) { const s = p.bits; return s[((k % s.length) + s.length) % s.length] === '1' ? 1 : 0; }
    return hash(k, 11) > 0.5 ? 1 : 0;
  };
  function wave(p, t) {
    const A = p.amp, o = p.off, f = p.freq, ph = (p.phase || 0) * Math.PI / 180;
    switch (p.wave) {
      case 'dc': return p.v;
      case 'sine': return o + A * Math.sin(TAU * f * t + ph);
      case 'square': { let c = f * t + ph / TAU; c -= Math.floor(c); return c < p.duty ? o + A : o - A; }
      case 'pwm': { let c = f * t + ph / TAU; c -= Math.floor(c); return c < p.duty ? A : 0; }
      case 'triangle': { let c = f * t + ph / TAU + 0.25; c -= Math.floor(c); return o + A * (c < 0.5 ? 4 * c - 1 : 3 - 4 * c); }
      case 'step': return t < p.delay ? o : A;
      case 'pulse': return t >= p.delay && t < p.delay + p.width ? A : o;
      case 'am': return o + A * (1 + p.depth * Math.sin(TAU * p.fm * t)) * Math.sin(TAU * f * t + ph);
      case 'fm': return o + A * Math.sin(TAU * f * t + ph + (p.dev / p.fm) * Math.sin(TAU * p.fm * t));
      case 'chirp': return o + A * Math.sin(TAU * (f * t + 0.5 * (p.f2 - f) / p.dur * t * t));
      case 'bits': return o + (bit(Math.floor(t * f), p) ? A : (p.polar ? -A : 0));
      case 'noise': { const u = t * 2 * f, i = Math.floor(u), w = u - i; return o + A * ((1 - w) * gauss(i, 3) + w * gauss(i + 1, 3)) * 1.22; }
    }
    return 0;
  }
  /** next instant after t at which the waveform jumps */
  function nextEdge(p, t) {
    const e = 1e-9, f = p.freq;
    if (p.wave === 'step') return p.delay > t * (1 + e) ? p.delay : Infinity;
    if (p.wave === 'pulse') return p.delay > t * (1 + e) ? p.delay : p.delay + p.width > t * (1 + e) ? p.delay + p.width : Infinity;
    if (p.wave === 'bits') return (Math.floor(t * f + 1e-6) + 1) / f;
    if (p.wave === 'square' || p.wave === 'pwm') {
      const ph = (p.phase || 0) / 360, c = f * t + ph + 1e-6, k = Math.floor(c);
      const d = Math.min(1, Math.max(0, p.duty));
      return ((c - k < d && d < 1 ? k + d : k + 1) - ph) / f;
    }
    return Infinity;
  }
  function topFreq(p) {
    switch (p.wave) {
      case 'dc': case 'step': case 'pulse': return 0;
      case 'am': return p.freq + p.fm;
      case 'fm': return p.freq + p.dev + p.fm;
      case 'chirp': return Math.max(p.freq, p.f2);
      case 'bits': return p.freq / 4; case 'square': case 'pwm': return p.freq / 3;
      case 'noise': return p.freq * 0.7;
    }
    return p.freq;
  }

  /* -------------------------------------------------------- stamp helpers */
  function G(s, e, p, n, g) { s.A(e, p, p, g); s.A(e, n, n, g); s.A(e, p, n, -g); s.A(e, n, p, -g); }
  function I(s, e, p, n, i) { s.B(e, p, -i); s.B(e, n, i); }                 // current i flows p -> n
  function cap(s, e, k, p, n, C) { if (C > 0) { G(s, e, p, n, C * s.a); I(s, e, p, n, C * s.h[e.st + k]); } }
  function capq(s, e, k, p, n) { s.q[e.st + k] = s.v(e, p) - s.v(e, n); }
  function vout(s, e, pin, extra) { s.A(e, pin, extra, 1); s.A(e, extra, pin, 1); }   // ideal voltage output, extra = its current
  const ex = x => x > 80 ? Math.exp(80) * (1 + x - 80) : Math.exp(x);
  const dex = x => x > 80 ? Math.exp(80) : Math.exp(x);
  function pnjlim(s, e, slot, v, nvt, Is) {
    if (s.nolim) return v;
    const old = e.lim[slot], vc = nvt * Math.log(nvt / (Math.SQRT2 * Is));
    let r = v;
    if (v > vc && Math.abs(v - old) > 2 * nvt) {
      if (old > 0) { const a = 1 + (v - old) / nvt; r = a > 0 ? old + nvt * Math.log(a) : vc; }
      else r = nvt * Math.log(Math.max(v / nvt, 1e-30));
    }
    if (Math.abs(r - v) > 1e-6 + 1e-4 * Math.abs(v)) s.limited = true;
    e.lim[slot] = r; return r;
  }
  function junction(s, e, slot, p, n, Is, nvt) {
    const v = pnjlim(s, e, slot, s.v(e, p) - s.v(e, n), nvt, Is);
    const g = Is * dex(v / nvt) / nvt + GMIN, i = Is * (ex(v / nvt) - 1) + GMIN * v;
    G(s, e, p, n, g); I(s, e, p, n, i - g * v);
  }
  const lohi = (s, e, v, vh) => v > vh * (e.dprev(v) ? 0.45 : 0.55);

  /** breakdown between the main terminals of a transistor: 5 mA at bv, steep above it */
  function avalanche(s, e, slot, p, n, bv) {
    const nvt = 0.15, w = pnjz(s, e, slot, s.v(e, p) - s.v(e, n), nvt, bv), x = (w - bv) / nvt; if (x < -40) return;
    const g = 5e-3 * dex(x) / nvt, i = 5e-3 * ex(x); G(s, e, p, n, g); I(s, e, p, n, i - g * w);
  }

  /* --------------------------------------------------------------- models
   * pins: number of terminals. x: extra unknowns. q: number of stored states.
   * Terminal numbers below pins are pins; the numbers after them are the extra unknowns. */
  const M = CB.models = {
    R: { pins: 2, stamp(s, e) { G(s, e, 0, 1, 1 / Math.max(e.p.r, 1e-6)); } },
    POT: { pins: 3, stamp(s, e) {
      const k = Math.min(0.9999, Math.max(0.0001, e.p.pos));
      G(s, e, 0, 2, 1 / (e.p.r * k)); G(s, e, 2, 1, 1 / (e.p.r * (1 - k)));
    } },
    C: { pins: 2, q: 1, init: p => [p.ic || 0], stamp(s, e) { cap(s, e, 0, 0, 1, e.p.c); }, save(s, e) { capq(s, e, 0, 0, 1); } },
    L: { pins: 2, x: 1, q: 1, init: p => [p.ic || 0], stamp(s, e) {
      s.A(e, 0, 2, 1); s.A(e, 1, 2, -1); s.A(e, 2, 0, 1); s.A(e, 2, 1, -1);
      s.A(e, 2, 2, -e.p.l * s.a - (e.p.rs || 1e-6)); s.B(e, 2, e.p.l * s.h[e.st]);
    }, save(s, e) { s.q[e.st] = s.v(e, 2); } },
    V: { pins: 2, x: 1, src: true, stamp(s, e) {
      s.A(e, 0, 2, 1); s.A(e, 1, 2, -1); s.A(e, 2, 0, 1); s.A(e, 2, 1, -1); s.A(e, 2, 2, -(e.p.rs || 0));
      s.B(e, 2, wave(e.p, s.ts) * s.scale); if (s.acB && e.p.ac) s.acB(e, 2, e.p.ac, e.p.acph || 0);
    } },
    I: { pins: 2, src: true, stamp(s, e) {
      const i = wave(e.p, s.ts) * s.scale; I(s, e, 0, 1, i);
      if (s.acB && e.p.ac) { s.acB(e, 0, -e.p.ac, 0); s.acB(e, 1, e.p.ac, 0); }
    } },
    D: { pins: 2, nl: true, stamp(s, e) {
      const Is = e.p.is, nv = e.p.n * VT, rs = e.p.rs || 0;
      if (rs > 0) {                                                     // series resistance: solve vj + rs·i(vj) = v inside the part
        const v = pnjlim(s, e, 0, s.v(e, 0) - s.v(e, 1), nv, Is); let u = v <= 0 ? v : Math.min(v, nv * Math.log(1 + v / (rs * Is)));
        for (let k = 0; k < 60; k++) { const f = u + rs * Is * (ex(u / nv) - 1) - v, d = f / (1 + rs * Is * dex(u / nv) / nv); u -= d; if (Math.abs(d) < 1e-12 * (1 + Math.abs(u))) break; }
        const gj = Is * dex(u / nv) / nv, g = gj / (1 + rs * gj) + GMIN, i = Is * (ex(u / nv) - 1) + GMIN * v; G(s, e, 0, 1, g); I(s, e, 0, 1, i - g * v);
      } else junction(s, e, 0, 0, 1, Is, nv);
      if (e.p.iph) I(s, e, 1, 0, e.p.iph * s.scale);
      if (e.p.bv) {                                                     // reverse breakdown, 5 mA at the rated voltage
        const nvt = VT, Is = 5e-3 * Math.exp(-e.p.bv / nvt);
        const w = pnjz(s, e, 1, s.v(e, 1) - s.v(e, 0), nvt, e.p.bv);
        const x = (w - e.p.bv) / nvt, g = 5e-3 * dex(x) / nvt, i = 5e-3 * ex(x);
        G(s, e, 1, 0, g); I(s, e, 1, 0, i - g * w); void Is;
      }
    } },
    BJT: { pins: 3, nl: true, q: 2, stamp(s, e) {                       // pins: collector, base, emitter
      const p = e.p, sg = p.pnp ? -1 : 1, Is = p.is;
      const be = pnjlim(s, e, 0, sg * (s.v(e, 1) - s.v(e, 2)), VT, Is), bc = pnjlim(s, e, 1, sg * (s.v(e, 1) - s.v(e, 0)), VT, Is);
      const ef = Is * (ex(be / VT) - 1), gf = Is * dex(be / VT) / VT, er = Is * (ex(bc / VT) - 1), gr = Is * dex(bc / VT) / VT;
      const k = Math.max(0.1, 1 - bc / p.va), dk = k > 0.1 ? -1 / p.va : 0;
      const ic = (ef - er) * k - er / p.br - GMIN * bc, ib = ef / p.bf + er / p.br + GMIN * (be + bc);
      const cbe = gf * k, cbc = -gr * k + (ef - er) * dk - gr / p.br - GMIN, bbe = gf / p.bf + GMIN, bbc = gr / p.br + GMIN;
      const put = (row, i, g1, g2) => {                                 // i = i(vbe, vbc), current into the pin
        s.A(e, row, 1, g1 + g2); s.A(e, row, 2, -g1); s.A(e, row, 0, -g2);
        s.B(e, row, -sg * (i - g1 * be - g2 * bc));
      };
      put(0, ic, cbe, cbc); put(1, ib, bbe, bbc); put(2, -ic - ib, -cbe - bbe, -cbc - bbc);
      cap(s, e, 0, 1, 2, p.cbe); cap(s, e, 1, 1, 0, p.cbc);
      if (p.bv) p.pnp ? avalanche(s, e, 2, 2, 0, p.bv) : avalanche(s, e, 2, 0, 2, p.bv);
    }, save(s, e) { capq(s, e, 0, 1, 2); capq(s, e, 1, 1, 0); } },
    MOS: { pins: 3, nl: true, q: 2, stamp(s, e) {                       // pins: drain, gate, source
      const p = e.p, sg = p.pmos ? -1 : 1;
      let d = 0, so = 2, vds = sg * (s.v(e, 0) - s.v(e, 2));
      if (vds < 0) { d = 2; so = 0; vds = -vds; }
      const vgs = sg * (s.v(e, 1) - s.v(e, so)), vov = vgs - p.vt;
      let i = 0, gm = 0, gd = 0;
      if (vov > 0) {
        const l = 1 + p.lam * vds;
        if (vds < vov) { const f = vov * vds - vds * vds / 2; i = p.k * f * l; gm = p.k * vds * l; gd = p.k * ((vov - vds) * l + f * p.lam); }
        else { const f = vov * vov / 2; i = p.k * f * l; gm = p.k * vov * l; gd = p.k * f * p.lam; }
      }
      gd += 1e-11; i += 1e-11 * vds;
      s.A(e, d, 1, gm); s.A(e, d, so, -gm - gd); s.A(e, d, d, gd); s.A(e, so, 1, -gm); s.A(e, so, so, gm + gd); s.A(e, so, d, -gd);
      const eq = sg * (i - gm * vgs - gd * vds); s.B(e, d, -eq); s.B(e, so, eq);
      if (p.jf) { if (p.pmos) { junction(s, e, 0, 2, 1, 1e-14, VT); junction(s, e, 1, 0, 1, 1e-14, VT); } else { junction(s, e, 0, 1, 2, 1e-14, VT); junction(s, e, 1, 1, 0, 1e-14, VT); } }        // JFET: gate junctions
      else if (p.pmos) junction(s, e, 0, 0, 2, 1e-13, VT); else junction(s, e, 0, 2, 0, 1e-13, VT);   // body diode
      cap(s, e, 0, 1, 2, p.cgs); cap(s, e, 1, 1, 0, p.cgd);
      if (p.bv) p.pmos ? avalanche(s, e, 2, 2, 0, p.bv) : avalanche(s, e, 2, 0, 2, p.bv);
    }, save(s, e) { capq(s, e, 0, 1, 2); capq(s, e, 1, 1, 0); } },
    OPA: { pins: 3, x: 1, q: 1, nl: true, stamp(s, e) {                 // +, −, out: gain, bandwidth, slew rate, rails
      const p = e.p, GB = TAU * p.gbw, w = p.sr / GB, vd = s.v(e, 0) - s.v(e, 1), y = s.v(e, 2);
      const th = Math.tanh(vd / w), g = Math.max(1 - th * th, 1e-7), f = w * th;
      const over = y > p.vp ? y - p.vp : y < p.vn ? y - p.vn : 0, kp = over ? 10 : 0;
      s.A(e, 2, 3, 1);
      s.A(e, 3, 2, s.a / GB + 1 / p.gain + kp); s.A(e, 3, 0, -g); s.A(e, 3, 1, g);
      s.B(e, 3, -s.h[e.st] / GB + kp * (y - over) + f - g * vd);
    }, save(s, e) { s.q[e.st] = s.v(e, 2); } },
    OPS: { pins: 5, x: 1, q: 1, nl: true, stamp(s, e) {                 // +, −, out, V+, V−: the supply pins set the limits and carry the load current
      const p = e.p, GB = TAU * p.gbw, w = p.sr / GB, vd = s.v(e, 0) - s.v(e, 1), y = s.v(e, 2), hi = s.v(e, 3) - p.hp, lo = s.v(e, 4) + p.hn, i = s.v(e, 5);
      const th = Math.tanh(vd / w), g = Math.max(1 - th * th, 1e-7), f = w * th, up = y > hi, dn = !up && y < lo, kp = up || dn ? 10 : 0;
      s.A(e, 2, 5, 1); s.A(e, i < 0 ? 3 : 4, 5, -1); I(s, e, 3, 4, p.iq);
      s.A(e, 5, 2, s.a / GB + 1 / p.gain + kp); s.A(e, 5, 0, -g); s.A(e, 5, 1, g);
      if (up) s.A(e, 5, 3, -kp); if (dn) s.A(e, 5, 4, -kp);
      s.B(e, 5, -s.h[e.st] / GB + (up ? -kp * p.hp : dn ? kp * p.hn : 0) + f - g * vd);
    }, save(s, e) { s.q[e.st] = s.v(e, 2); } },
    CMP: { pins: 3, x: 1, d: 0, stamp(s, e) { vout(s, e, 2, 3); s.A(e, 3, 3, -50); s.B(e, 3, e.d ? e.p.vp : e.p.vn); },
      event(s, e) { const v = s.v(e, 0) - s.v(e, 1); return v > (e.d ? -e.p.hys / 2 : e.p.hys / 2) ? 1 : 0; } },
    SW: { pins: 2, stamp(s, e) {
      let on = e.p.on, t = s.ts; if (e.p.per > 0 && t >= e.p.at) t = e.p.at + (t - e.p.at) % e.p.per; if (e.p.at > 0 && t >= e.p.at && !(e.p.back > 0 && t >= e.p.back)) on = !on;
      G(s, e, 0, 1, on ? 1 / 0.01 : 1e-10);
    }, edge: (p, t) => { if (p.per > 0 && t >= p.at) { const k = Math.floor((t - p.at) / p.per + 1e-6), b = p.back + k * p.per; return b > t * (1 + 1e-9) ? b : p.at + (k + 1) * p.per; } return p.at > t * (1 + 1e-9) ? p.at : p.back > t * (1 + 1e-9) ? p.back : Infinity; } },
    MSW: { pins: p => 1 + p.ways, stamp(s, e) {                         // common, then the contacts
      let k = e.p.pos; if (e.p.at > 0 && s.ts >= e.p.at) k = k % e.p.ways + 1; for (let j = 1; j <= e.p.ways; j++) G(s, e, 0, j, j === k ? 100 : 1e-10);
    }, edge: (p, t) => p.at > t * (1 + 1e-9) ? p.at : Infinity },
    BRIDGE: { pins: 4, nl: true, stamp(s, e) {                          // AC, AC, +, −
      const n = e.p.n * VT, Is = e.p.is; junction(s, e, 0, 0, 2, Is, n); junction(s, e, 1, 1, 2, Is, n); junction(s, e, 2, 3, 0, Is, n); junction(s, e, 3, 3, 1, Is, n);
    } },
    V3: { pins: 4, x: 3, stamp(s, e) {                                  // three-phase source: A, B, C, neutral
      for (let k = 0; k < 3; k++) { s.A(e, k, 4 + k, 1); s.A(e, 3, 4 + k, -1); s.A(e, 4 + k, k, 1); s.A(e, 4 + k, 3, -1); s.A(e, 4 + k, 4 + k, -1e-3); s.B(e, 4 + k, s.scale * e.p.amp * Math.sin(TAU * (e.p.freq * s.ts - k / 3))); }
    } },
    STEP: { pins: 4, x: 4, q: 4, nl: true, stamp(s, e) {                // A+, A−, B+, B−; currents iA, iB, speed, angle
      const p = e.p, A = 4, B = 5, w = 6, th = 7, ia = s.v(e, A), ib = s.v(e, B), W = s.v(e, w), N = p.teeth, x = N * s.v(e, th), sn = Math.sin(x), cs = Math.cos(x), K = p.k;
      s.A(e, 0, A, 1); s.A(e, 1, A, -1); s.A(e, 2, B, 1); s.A(e, 3, B, -1);
      // back-EMF: −K ω sin(Nθ) and K ω cos(Nθ)
      s.A(e, A, 0, 1); s.A(e, A, 1, -1); s.A(e, A, A, -p.r - p.l * s.a); s.A(e, A, w, K * sn); s.A(e, A, th, K * W * cs * N); s.B(e, A, p.l * s.h[e.st] + K * W * cs * x);
      s.A(e, B, 2, 1); s.A(e, B, 3, -1); s.A(e, B, B, -p.r - p.l * s.a); s.A(e, B, w, -K * cs); s.A(e, B, th, K * W * sn * N); s.B(e, B, p.l * s.h[e.st + 1] + K * W * sn * x);
      if (s.dc) { s.A(e, w, w, 1); s.A(e, th, th, 1); return; }
      const dT = (-ia * cs - ib * sn) * K, fr = Math.tanh(W / 0.05), df = (1 - fr * fr) / 0.05;   // torque K(−iA sin + iB cos)
      s.A(e, w, w, p.j * s.a + p.b + p.tl * df); s.A(e, w, A, K * sn); s.A(e, w, B, -K * cs); s.A(e, w, th, -dT * N); s.B(e, w, -p.j * s.h[e.st + 2] - dT * x - p.tl * (fr - df * W));
      s.A(e, th, th, s.a); s.A(e, th, w, -1); s.B(e, th, -s.h[e.st + 3]);
    }, save(s, e) { for (let k = 0; k < 4; k++) s.q[e.st + k] = s.v(e, 4 + k); } },
    SERVO: { pins: 3, x: 1, q: 1, d: 0, nl: true, stamp(s, e) {         // supply, ground, signal; angle. The width of each pulse is the command
      const th = 3, x = s.v(e, th), T = e.tgt || 0, on = s.v(e, 0) - s.v(e, 1) > 3, k = 40, m = e.p.speed; let r = k * (T - x), g = k; if (!on) r = g = 0; else if (r > m) { r = m; g = 0; } else if (r < -m) { r = -m; g = 0; }
      if (s.dc) s.A(e, th, th, 1); else { s.A(e, th, th, s.a + g); s.B(e, th, r + g * x - s.h[e.st]); }
      G(s, e, 0, 1, 1e-6); if (on) I(s, e, 0, 1, 0.01 + 0.24 * Math.abs(r) / m);
    }, save(s, e) { s.q[e.st] = s.v(e, 3); }, event(s, e) { return s.v(e, 2) - s.v(e, 1) > (e.d ? 1.2 : 1.8) ? 1 : 0; },
    commit(s, e) { if (e.d) e.t0 = s.t; else if (e.t0 !== undefined && s.mode === 'tran') { const w = s.t - e.t0; if (w > 0.4e-3 && w < 2.6e-3) e.tgt = Math.max(-1, Math.min(1, (w - 1.5e-3) / 0.5e-3)) * Math.PI / 2; } } },
    VSW: { pins: 4, d: 0, stamp(s, e) { G(s, e, 0, 1, e.d ? 1 / e.p.ron : 1e-9); },
      event(s, e) { const v = s.v(e, 2) - s.v(e, 3); return v > e.p.vt + (e.d ? -0.05 : 0.05) * Math.abs(e.p.vt) ? 1 : 0; } },
    RELAY: { pins: 5, x: 1, q: 1, d: 0, stamp(s, e) {                   // coil+, coil−, common, NO, NC
      s.A(e, 0, 5, 1); s.A(e, 1, 5, -1); s.A(e, 5, 0, 1); s.A(e, 5, 1, -1); s.A(e, 5, 5, -e.p.r - e.p.l * s.a); s.B(e, 5, e.p.l * s.h[e.st]);
      G(s, e, 2, 3, e.d ? 50 : 1e-10); G(s, e, 2, 4, e.d ? 1e-10 : 50);
    }, save(s, e) { s.q[e.st] = s.v(e, 5); }, event(s, e) { return Math.abs(s.v(e, 5)) > e.p.pull * (e.d ? 0.5 : 1) ? 1 : 0; } },
    XFMR: { pins: 4, x: 2, q: 2, stamp(s, e) {
      const L1 = e.p.l, n = e.p.ratio, L2 = L1 * n * n, m = 0.9995 * L1 * n, h1 = s.h[e.st], h2 = s.h[e.st + 1];
      s.A(e, 0, 4, 1); s.A(e, 1, 4, -1); s.A(e, 2, 5, 1); s.A(e, 3, 5, -1);
      s.A(e, 4, 0, 1); s.A(e, 4, 1, -1); s.A(e, 4, 4, -L1 * s.a - 1e-3); s.A(e, 4, 5, -m * s.a); s.B(e, 4, L1 * h1 + m * h2);
      s.A(e, 5, 2, 1); s.A(e, 5, 3, -1); s.A(e, 5, 5, -L2 * s.a - 1e-3); s.A(e, 5, 4, -m * s.a); s.B(e, 5, L2 * h2 + m * h1);
    }, save(s, e) { s.q[e.st] = s.v(e, 4); s.q[e.st + 1] = s.v(e, 5); } },
    VCVS: { pins: 4, x: 1, stamp(s, e) {
      s.A(e, 2, 4, 1); s.A(e, 3, 4, -1); s.A(e, 4, 2, 1); s.A(e, 4, 3, -1); s.A(e, 4, 0, -e.p.g); s.A(e, 4, 1, e.p.g);
    } },
    VCCS: { pins: 4, stamp(s, e) { const g = e.p.g; s.A(e, 2, 0, g); s.A(e, 2, 1, -g); s.A(e, 3, 0, -g); s.A(e, 3, 1, g); } },
    SUM: { pins: 3, x: 1, stamp(s, e) { vout(s, e, 2, 3); s.A(e, 3, 0, -e.p.k1); s.A(e, 3, 1, -e.p.k2); } },
    MUL: { pins: 3, x: 1, nl: true, stamp(s, e) {
      const a = s.v(e, 0), b = s.v(e, 1), k = e.p.k; vout(s, e, 2, 3); s.A(e, 3, 0, -k * b); s.A(e, 3, 1, -k * a); s.B(e, 3, -k * a * b);
    } },
    TF: { pins: 2, x: p => p.a.length, q: p => p.a.length - 1, stamp(s, e) {   // pins in, out; extras: states, output current
      const { a, b, w } = e.p, n = a.length - 1, X = k => 2 + k, io = 2 + n, d = b[n];
      vout(s, e, 1, io); s.A(e, io, 0, -d);
      for (let k = 0; k < n; k++) s.A(e, io, X(k), -(b[k] - d * a[k]));
      for (let k = 0; k < n; k++) {
        if (s.dc && k === n - 1 && a[0] === 0) { s.A(e, X(k), X(0), 1); continue; }
        s.A(e, X(k), X(k), s.a / w); s.B(e, X(k), -s.h[e.st + k] / w);
        if (k < n - 1) s.A(e, X(k), X(k + 1), -1);
        else { s.A(e, X(k), 0, -1); for (let j = 0; j < n; j++) s.A(e, X(k), X(j), a[j]); }
      }
    }, save(s, e) { for (let k = 0; k < e.p.a.length - 1; k++) s.q[e.st + k] = s.v(e, 2 + k); } },
    PID: { pins: 3, x: 3, q: 2, nl: true, stamp(s, e) {                 // setpoint, feedback, out; integral, filtered error, output current
      const p = e.p, T = p.tf, kd = p.kd / T, aw = p.ki > 0 ? Math.max(1, p.ki / Math.max(p.kp, 1e-9)) : 0;
      const u = p.kp * (s.v(e, 0) - s.v(e, 1)) + s.v(e, 3) + kd * (s.v(e, 0) - s.v(e, 1) - s.v(e, 4));
      const lim = u > p.max ? p.max : u < p.min ? p.min : null, kpd = p.kp + kd;
      vout(s, e, 2, 5);
      if (lim === null) { s.A(e, 5, 0, -kpd); s.A(e, 5, 1, kpd); s.A(e, 5, 3, -1); s.A(e, 5, 4, kd); } else s.B(e, 5, lim);
      if (s.dc && p.ki === 0) s.A(e, 3, 3, 1);
      else {
        s.A(e, 3, 3, s.a); s.B(e, 3, -s.h[e.st]); s.A(e, 3, 0, -p.ki); s.A(e, 3, 1, p.ki);
        if (lim !== null) { s.A(e, 3, 0, aw * kpd); s.A(e, 3, 1, -aw * kpd); s.A(e, 3, 3, aw); s.A(e, 3, 4, -aw * kd); s.B(e, 3, aw * lim); }
      }
      s.A(e, 4, 4, T * s.a + 1); s.B(e, 4, -T * s.h[e.st + 1]); s.A(e, 4, 0, -1); s.A(e, 4, 1, 1);
    }, save(s, e) { s.q[e.st] = s.v(e, 3); s.q[e.st + 1] = s.v(e, 4); } },
    MOTOR: { pins: 4, x: 5, q: 3, nl: true, stamp(s, e) {               // +, −, speed out, angle out; current, ω, θ, two output currents
      const p = e.p, i = 4, w = 5, th = 6, W = s.v(e, 5), TL = p.tl && s.ts >= p.tlat ? p.tl : 0;
      s.A(e, 0, i, 1); s.A(e, 1, i, -1);
      s.A(e, i, 0, 1); s.A(e, i, 1, -1); s.A(e, i, i, -p.r - p.l * s.a); s.A(e, i, w, -p.k); s.B(e, i, p.l * s.h[e.st]);
      const T = Math.tanh(W / 0.5), dT = (1 - T * T) / 0.5;
      s.A(e, w, w, p.j * s.a + p.b + TL * dT); s.A(e, w, i, -p.k); s.B(e, w, -p.j * s.h[e.st + 1] - TL * (T - dT * W));
      if (s.dc) s.A(e, th, th, 1); else { s.A(e, th, th, s.a); s.A(e, th, w, -1); s.B(e, th, -s.h[e.st + 2]); }
      vout(s, e, 2, 7); s.A(e, 7, w, -p.kw); vout(s, e, 3, 8); s.A(e, 8, th, -p.kth);
    }, save(s, e) { s.q[e.st] = s.v(e, 4); s.q[e.st + 1] = s.v(e, 5); s.q[e.st + 2] = s.v(e, 6); },
    edge: (p, t) => p.tl && p.tlat > t * (1 + 1e-9) ? p.tlat : Infinity },
    GATE: { pins: p => p.fn === 'NOT' || p.fn === 'BUF' ? 2 : 3, x: 1, d: 0, stamp(s, e) {
      const o = e.np - 1; vout(s, e, o, e.np); s.A(e, e.np, e.np, -50); s.B(e, e.np, e.d ? e.p.vh : 0);
    }, event(s, e) {
      const one = k => { const v = s.v(e, k), hy = e.p.schmitt ? 0.17 : 0.05; const b = v > e.p.vh * (e.mem[k] ? 0.5 - hy : 0.5 + hy); e.mem[k] = b; return b; };
      const a = one(0), b = e.np > 2 ? one(1) : false;
      switch (e.p.fn) { case 'NOT': return a ? 0 : 1; case 'AND': return a && b ? 1 : 0; case 'OR': return a || b ? 1 : 0; case 'NAND': return a && b ? 0 : 1; case 'NOR': return a || b ? 0 : 1; case 'XOR': return a !== b ? 1 : 0; case 'XNOR': return a === b ? 1 : 0; case 'BUF': return a ? 1 : 0; }
      return 0;
    } },
    DFF: { pins: 4, x: 2, d: 0, stamp(s, e) {                           // D, clock, Q, not-Q. d = Q + 2 * last clock level
      const q = e.d & 1; vout(s, e, 2, 4); s.A(e, 4, 4, -50); s.B(e, 4, q ? e.p.vh : 0); vout(s, e, 3, 5); s.A(e, 5, 5, -50); s.B(e, 5, q ? 0 : e.p.vh);
    }, event(s, e) { const c0 = e.d >> 1, c = s.v(e, 1) > e.p.vh * (c0 ? 0.45 : 0.55) ? 1 : 0; const q = c && !c0 ? (s.v(e, 0) > e.p.vh / 2 ? 1 : 0) : e.d & 1; return q + 2 * c; } },
    FF: { pins: p => p.kind === 'JK' ? 5 : 4, x: 2, d: 0, stamp(s, e) { // JK: J, clock, K, Q, not-Q; T: T, clock; SR: S, R
      const n = e.np, q = e.d & 1, vh = e.p.vh; vout(s, e, n - 2, n); s.A(e, n, n, -50); s.B(e, n, q ? vh : 0); vout(s, e, n - 1, n + 1); s.A(e, n + 1, n + 1, -50); s.B(e, n + 1, q ? 0 : vh);
    }, event(s, e) {
      const vh = e.p.vh, hi = k => s.v(e, k) > vh / 2, q = e.d & 1; if (e.p.kind === 'SR') return hi(0) && !hi(1) ? 1 : hi(1) && !hi(0) ? 0 : hi(0) ? 0 : q;
      const c0 = e.d >> 1, c = s.v(e, 1) > vh * (c0 ? 0.45 : 0.55) ? 1 : 0; let r = q; if (c && !c0) { if (e.p.kind === 'T') r = hi(0) ? 1 - q : q; else r = hi(0) ? (hi(2) ? 1 - q : 1) : hi(2) ? 0 : q; } return r + 2 * c;
    } },
    ADC: { pins: 5, x: 4, d: 0, stamp(s, e) { for (let k = 0; k < 4; k++) { vout(s, e, 1 + k, 5 + k); s.A(e, 5 + k, 5 + k, -50); s.B(e, 5 + k, (e.d >> k) & 1 ? e.p.vh : 0); } },
      event(s, e) { const u = s.v(e, 0) / e.p.ref * 16; if (u > e.d - 0.05 && u < e.d + 1.05) return e.d; return Math.max(0, Math.min(15, Math.floor(u))); } },
    MUX: { pins: 4, x: 1, d: 0, stamp(s, e) { vout(s, e, 3, 4); s.A(e, 4, 4, -50); s.B(e, 4, e.d ? e.p.vh : 0); }, event(s, e) { const h = e.p.vh / 2; return s.v(e, s.v(e, 2) > h ? 1 : 0) > h * (e.d ? 0.9 : 1.1) ? 1 : 0; } },
    LOAD: { pins: p => p.n, stamp(s, e) { for (let k = 0; k < e.np; k++) s.A(e, k, k, 1e-9); } },   // draws no current, only displays
    T555: { pins: 8, d: 0, stamp(s, e) {                                // gnd, trig, out, reset, ctrl, thr, dis, vcc
      G(s, e, 7, 4, 1 / 5000); G(s, e, 4, 0, 1 / 10000);
      G(s, e, 2, 7, e.d ? 0.1 : 1e-9); G(s, e, 2, 0, e.d ? 1e-9 : 0.1); G(s, e, 6, 0, e.d ? 1e-9 : 0.1);
      G(s, e, 3, 7, 1e-5);
    }, event(s, e) {
      const g = s.v(e, 0), c = s.v(e, 4) - g; if (s.v(e, 3) - g < 0.7) return 0;
      if (s.v(e, 1) - g < c / 2) return 1; if (s.v(e, 5) - g > c) return 0; return e.d;
    } },
    EXP: { pins: p => 2 + p.ctrl, x: 1, nl: true, stamp(s, e) {        // voltage given by a formula of other voltages and time
      const n = e.p.ctrl, X = 2 + n, u = []; for (let k = 0; k < n; k++) u.push(s.v(e, 2 + k));
      const t = s.mode === 'tran' ? s.ts : 0, f0 = e.p.fn(u, t); let rhs = f0;
      s.A(e, 0, X, 1); s.A(e, 1, X, -1); s.A(e, X, 0, 1); s.A(e, X, 1, -1);
      for (let k = 0; k < n; k++) { const h = 1e-6 * (1 + Math.abs(u[k])), v = u[k]; u[k] = v + h; const a = e.p.fn(u, t); u[k] = v - h; const b = e.p.fn(u, t); u[k] = v; const g = (a - b) / (2 * h); if (isFinite(g) && g) { s.A(e, X, 2 + k, -g); rhs -= g * v; } }
      s.B(e, X, isFinite(rhs) ? rhs * s.scale : 0);
    } },
    REG: { pins: 3, x: 1, nl: true, stamp(s, e) {                       // in, ground, out: holds v until the input drops too low
      const p = e.p, w = 0.01, a = s.v(e, 0) - s.v(e, 1) - p.drop, d = (a - p.v) / w, f = 1 / (1 + Math.exp(-Math.max(-60, Math.min(60, d))));
      let y = a - w * (d > 50 ? d : Math.log(1 + Math.exp(d))), g = 1 - f; if (y < 0) { y = 0; g = 0; }
      s.A(e, 2, 3, 1); s.A(e, 0, 3, -1); s.A(e, 3, 2, 1); s.A(e, 3, 1, -1 + g); s.A(e, 3, 0, -g); s.A(e, 3, 3, -0.02);
      s.B(e, 3, y - g * (a + p.drop));
    } },
    CNT: { pins: 6, x: 4, d: 0, stamp(s, e) {                           // clock, reset, Q0..Q3. d = count + 16 * last clock level
      for (let k = 0; k < 4; k++) { vout(s, e, 2 + k, 6 + k); s.A(e, 6 + k, 6 + k, -50); s.B(e, 6 + k, (e.d >> k) & 1 ? e.p.vh : 0); }
    }, event(s, e) { const c0 = e.d >> 4, c = s.v(e, 0) > e.p.vh * (c0 ? 0.45 : 0.55) ? 1 : 0; let q = e.d & 15; if (s.v(e, 1) > e.p.vh / 2) q = 0; else if (c && !c0) q = (q + 1) & 15; return q + 16 * c; } },
    DAC: { pins: 5, x: 1, d: 0, stamp(s, e) { vout(s, e, 4, 5); s.A(e, 5, 5, -50); s.B(e, 5, e.p.ref * e.d / 16); },
      event(s, e) { let q = 0; for (let k = 0; k < 4; k++) if (s.v(e, k) > e.p.vh * ((e.d >> k) & 1 ? 0.45 : 0.55)) q |= 1 << k; return q; } },
    TLINE: { pins: 3, stamp(s, e) {                                     // near end, far end, reference
      const p = e.p; if (s.mode === 'ac') return;
      if (s.mode === 'dc') { G(s, e, 0, 1, 1e3 / p.z0); return; }
      const H = e.hist, t = s.t - p.td; let a = 0, b = 0;
      if (H.length) {
        let k = e.hp; while (k + 1 < H.length && H[k + 1][0] <= t) k++; while (k > 0 && H[k][0] > t) k--; if (s.t >= e.ht) e.hp = k;
        const u = H[k], w = H[Math.min(k + 1, H.length - 1)], f = w[0] > u[0] ? Math.min(1, Math.max(0, (t - u[0]) / (w[0] - u[0]))) : 0;
        a = u[1] + f * (w[1] - u[1]); b = u[2] + f * (w[2] - u[2]);
      }
      const g = 1 / p.z0; G(s, e, 0, 2, g); I(s, e, 2, 0, b * p.att * g); G(s, e, 1, 2, g); I(s, e, 2, 1, a * p.att * g);
      e.in = [b * p.att, a * p.att];
    }, accept(s, e) {                                                   // store the waves that leave each end: v + Z0 i = 2v − incoming
      const vr = s.v(e, 2), v1 = s.v(e, 0) - vr, v2 = s.v(e, 1) - vr;
      if (s.mode === 'dc') { const zi = (v1 - v2) * 1e3; e.hist = [[-Infinity, v1 + zi, v2 - zi], [0, v1 + zi, v2 - zi]]; e.hist[0][0] = -1e9; }
      else e.hist.push([s.t, 2 * v1 - e.in[0], 2 * v2 - e.in[1]]);
      e.hp = e.hp || 0; e.ht = s.t;
    }, ac(e, w, put) {
      const p = e.p, al = Math.max(1e-6, -Math.log(p.att)), th = w * p.td, g = 1 / p.z0;
      const sr = Math.sinh(al) * Math.cos(th), si = Math.cosh(al) * Math.sin(th), cr = Math.cosh(al) * Math.cos(th), ci = Math.sinh(al) * Math.sin(th), m = sr * sr + si * si;
      const ar = g * (cr * sr + ci * si) / m, ai = g * (ci * sr - cr * si) / m, br = -g * sr / m, bi = g * si / m;
      const c = [[0, 0, ar, ai], [1, 1, ar, ai], [0, 1, br, bi], [1, 0, br, bi]];
      for (const [r, k, x, y] of c) { put(r, k, x, y); put(r, 2, -x, -y); put(2, k, -x, -y); put(2, 2, x, y); }
    } },
  };
  function pnjz(s, e, slot, v, nvt, bv) {                               // limiter for breakdown, shifted by bv
    if (s.nolim) return v;
    const old = e.lim[slot]; let r = v;
    if (v > bv + 2 * nvt && v - old > 2 * nvt) { r = old > bv ? old + nvt * Math.log(1 + (v - old) / nvt) : bv + nvt * Math.min(20, Math.log(Math.max(2, (v - bv) / nvt))); s.limited = true; }
    e.lim[slot] = r; return r;
  }
  void lohi;

  /* --------------------------------------------------------------- solver */
  class Sim {
    /** els: [{id, m: model name, n: [node numbers, 0 = ground], p: parameters}] */
    constructor(els, nNodes) {
      this.nv = nNodes - 1; let N = this.nv, Q = 0;
      this.els = els.map(o => {
        const m = M[o.m], e = { id: o.id, m, p: o.p, lim: [0, 0, 0, 0], mem: [], hist: [], hp: 0, ht: 0, dprev: () => 0 };
        const get = (v, d) => typeof v === 'function' ? v(o.p) : v === undefined ? d : v;
        e.np = get(m.pins); const x = get(m.x, 0), q = get(m.q, 0);
        e.map = o.n.map(k => k - 1); for (let k = 0; k < x; k++) e.map.push(N++);
        e.st = Q; e.nq = q; Q += q; e.d = m.d; return e;
      });
      this.N = N; this.Q = Q; this.nl = this.els.some(e => e.m.nl); this.ev = this.els.filter(e => e.m.event);
      this.M = new Float64Array(N * N); this.b = new Float64Array(N); this.x = new Float64Array(N); this.xn = new Float64Array(N);
      for (const k of ['q', 'q0', 'qd', 'qg', 'h']) this[k] = new Float64Array(Q);
      this.a = 0; this.t = 0; this.ts = 0; this.scale = 1; this.gmin = GMIN; this.mode = 'dc'; this.dc = true; this.nolim = false; this.steps = 0;
      this.A = this._A; this.B = this._B;
    }
    v(e, t) { const k = e.map[t]; return k < 0 ? 0 : this.x[k]; }
    _A(e, r, c, v) { r = e.map[r]; c = e.map[c]; if (r >= 0 && c >= 0) this.M[r * this.N + c] += v; }
    _B(e, r, v) { r = e.map[r]; if (r >= 0) this.b[r] += v; }

    solve() {                                                          // Gaussian elimination, partial pivoting
      const N = this.N, A = this.M, b = this.b, x = this.xn;
      for (let k = 0; k < N; k++) {
        let p = k, m = Math.abs(A[k * N + k]);
        for (let i = k + 1; i < N; i++) { const v = Math.abs(A[i * N + k]); if (v > m) { m = v; p = i; } }
        if (!(m > 1e-19)) return k;
        if (p !== k) { for (let j = k; j < N; j++) { const t = A[k * N + j]; A[k * N + j] = A[p * N + j]; A[p * N + j] = t; } const t = b[k]; b[k] = b[p]; b[p] = t; }
        const d = A[k * N + k];
        for (let i = k + 1; i < N; i++) {
          let f = A[i * N + k]; if (f === 0) continue; f /= d;
          for (let j = k + 1; j < N; j++) { const u = A[k * N + j]; if (u !== 0) A[i * N + j] -= f * u; }
          b[i] -= f * b[k];
        }
      }
      for (let i = N - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < N; j++) s -= A[i * N + j] * x[j]; x[i] = s / A[i * N + i]; }
      return -1;
    }
    load() {
      this.M.fill(0); this.b.fill(0); this.limited = false;
      for (const e of this.els) e.m.stamp(this, e);
      for (let i = 0; i < this.nv; i++) this.M[i * this.N + i] += this.gmin;
      if (this.ptran) for (let i = 0; i < this.nv; i++) { this.M[i * this.N + i] += this.ptran; this.b[i] += this.ptran * this.xp[i]; }
    }
    newton(max) {
      const { N, nv } = this;
      for (let it = 0; it < max; it++) {
        this.load(); const bad = this.solve();
        if (bad >= 0) { this.bad = bad; return false; }
        let ok = !this.limited, big = 0;
        for (let i = 0; i < N; i++) {
          const d = Math.abs(this.xn[i] - this.x[i]); if (!isFinite(d)) return false;
          if (i < nv && d > big) big = d;
          if (d > 1e-4 * Math.max(Math.abs(this.xn[i]), Math.abs(this.x[i])) + (i < nv ? 1e-6 : 1e-8)) ok = false;
        }
        const damp = this.nl && it > 12 && big > 1 ? (it % 3 ? 0.5 : 0.25) : 1;
        for (let i = 0; i < N; i++) this.x[i] += damp * (this.xn[i] - this.x[i]);
        if (!this.nl || (ok && it > 0)) return true;
      }
      return false;
    }
    fail() {
      const k = this.bad;
      if (k !== undefined && k >= this.nv) {
        const e = this.els.find(o => o.map.indexOf(k, o.np) >= 0);
        throw new CircuitError(`${e ? e.id : 'A source'} is part of a loop of ideal sources or outputs that contradict each other. Add a small resistor in series, or remove one of them.`, e ? [e.id] : []);
      }
      throw new CircuitError('The solver could not settle on an answer. Check for reversed parts, a missing ground or extreme values.');
    }
    settleDC() {
      if (this.newton(120)) return;
      const go = f => { this.x.fill(0); for (const e of this.els) e.lim = [0, 0, 0, 0]; return f(); };
      const ok = go(() => { for (let g = 1e-1; g > 1e-13; g /= 10) { this.gmin = g; if (!this.newton(80)) return false; } this.gmin = GMIN; return this.newton(80); })
        || go(() => { this.gmin = GMIN; for (let k = 1; k <= 40; k++) { this.scale = k / 40; if (!this.newton(80)) return false; } return true; })
        || go(() => { this.scale = 1; this.xp = new Float64Array(this.N); for (let g = 10; g > 1e-14; g /= 1.6) { this.ptran = g; this.xp.set(this.x); if (!this.newton(60)) { this.ptran = 0; return false; } } this.ptran = 0; return this.newton(100); });
      this.gmin = GMIN; this.scale = 1; this.ptran = 0;
      if (!ok) this.fail();
    }
    op() {
      this.mode = 'dc'; this.dc = true; this.a = 0; this.h.fill(0);
      for (let k = 0; k < 40; k++) {
        this.settleDC(); if (!this.flip(true)) break;
      }
      for (const e of this.els) if (e.m.save) e.m.save(this, e);
      this.q0.set(this.q); this.qd.fill(0);
      for (const e of this.els) if (e.m.accept) e.m.accept(this, e);
      return this;
    }
    flip(commit) {                                                     // do any switching parts want to change state?
      let ch = false;
      for (const e of this.ev) { const m = e.mem.slice(), d = e.m.event(this, e); if (d !== e.d) { ch = true; if (commit) { const old = e.d; e.d = d; if (e.m.commit) e.m.commit(this, e, old); } } if (!commit) e.mem = m; }
      return ch;
    }
    /** currents into every pin at the present solution */
    currents(out, off) {
      const x = this.x; let row = out, base = off;
      this.nolim = true;
      this.A = (e, r, c, v) => { if (r < e.np) { const k = e.map[c]; if (k >= 0) row[base + r] += v * x[k]; } };
      this.B = (e, r, v) => { if (r < e.np) row[base + r] -= v; };
      for (const e of this.els) { for (let i = 0; i < e.np; i++) row[base + i] = 0; e.m.stamp(this, e); base += e.np; }
      this.A = this._A; this.B = this._B; this.nolim = false; return out;
    }

    stage(a, tEnd, land) {
      this.a = a; this.t = tEnd; this.ts = land ? tEnd - land : tEnd; this.steps++;
      if (!this.newton(this.nl ? 40 : 1)) return false;
      for (const e of this.els) if (e.m.save) e.m.save(this, e);
      return true;
    }
    /** one time step of length h from time t; be = backward Euler */
    step(t, h, be, land) {
      const { q, q0, qd, qg, h: H, Q } = this;
      if (be) {
        const a = 1 / h; for (let k = 0; k < Q; k++) H[k] = -a * q0[k];
        if (!this.stage(a, t + h, 0)) return false;
        for (let k = 0; k < Q; k++) this.qn[k] = a * q[k] + H[k]; return true;
      }
      const a = 2 / (GAM * h); for (let k = 0; k < Q; k++) H[k] = -a * q0[k] - qd[k];
      if (!this.stage(a, t + GAM * h, 0)) return false;
      qg.set(q); const c1 = 1 / (GAM * (1 - GAM) * h), c0 = (1 - GAM) / (GAM * h), a2 = (2 - GAM) / ((1 - GAM) * h);
      for (let k = 0; k < Q; k++) H[k] = -c1 * qg[k] + c0 * q0[k];
      if (!this.stage(a2, t + h, land)) return false;
      for (let k = 0; k < Q; k++) this.qn[k] = a2 * q[k] + H[k]; return true;
    }
    /** opts: stop, points, zero (start with everything discharged), budget (ms) */
    tran(opts) {
      const stop = opts.stop, n = opts.points, dt = stop / n, tiny = dt * 1e-3, floor = dt / 64;
      const t0 = Date.now(), budget = opts.budget || 12000;
      if (opts.zero) {
        for (const e of this.els) { const iv = e.m.init ? e.m.init(e.p) : []; for (let k = 0; k < e.nq; k++) this.q0[e.st + k] = iv[k] || 0; }
        this.x.fill(0);
      } else this.op();
      this.qn = new Float64Array(this.Q); this.mode = 'tran'; this.dc = false;
      const np = this.els.reduce((a, e) => a + e.np, 0);
      const T = new Float64Array(n + 1), X = new Float64Array((n + 1) * this.N), C = new Float32Array((n + 1) * np);
      const xs = new Float64Array(this.N);
      const edges = this.els.filter(e => e.m.src || e.m.edge);
      const next = t => { let m = Infinity; for (const e of edges) { const k = e.m.edge ? e.m.edge(e.p, t, e) : nextEdge(e.p, t); if (k < m) { m = k; quiet = !!(e.board && e.board.own); } } return m; };
      const mcu = this.els.filter(e => e.m.tick); let quiet = false;                                   // quiet: only a sketch wakes up, no voltage jumps
      const think = t => { let ch = false; for (const e of mcu) if (e.m.tick(this, e, t)) ch = true; return ch; }; for (const e of mcu) e.m.boot(this, e, dt);
      const accept = t => { this.q0.set(this.q); this.qd.set(this.qn); xs.set(this.x); this.t = t; for (const e of this.els) if (e.m.accept) e.m.accept(this, e); };
      const buf = new Float64Array(np);
      const record = k => { T[k] = k * dt; X.set(this.x, k * this.N); this.currents(buf, 0); C.set(buf, k * np); };
      // settle switching parts and re-start derivatives after a discontinuity
      const restart = t => {
        for (let k = 0; k < 30; k++) {
          let h = tiny, ok = false;
          for (let r = 0; r < 12 && !ok; r++, h /= 4) { this.x.set(xs); for (const e of this.els) if (e.m.nl) this.relim(e); ok = this.step(t, h, true); }
          if (!ok) { this.x.set(xs); ok = this.step(t, dt / 10, true); }
          if (!ok) this.fail();
          if (!this.flip(true)) break;
        }
        this.qd.set(this.qn); this.q0.set(this.q); xs.set(this.x);
        // a few growing backward-Euler steps, so that the charge pulses of the jump are not carried into the next long step
        const lim = Math.min(next(t), (Math.floor(t / dt + 1e-6) + 1) * dt); let u = t + tiny;
        for (const k of [1, 4, 16, 64]) {
          if (u + k * tiny > lim) break;
          if (!this.step(u, k * tiny, true) || this.flip(false)) { this.x.set(xs); break; }
          u += k * tiny; this.qd.set(this.qn); this.q0.set(this.q); xs.set(this.x);
        }
        return u;
      };
      xs.set(this.x); let t = restart(0); this.ts = this.t; for (const e of this.els) if (e.m.accept) { if (opts.zero) e.hist = [[-1e9, 0, 0], [0, 0, 0]]; e.m.accept(this, e); }
      if (mcu.length) { think(0); t = restart(0); }
      record(0); let bp = next(t), h = dt, count = 0;
      for (let k = 1; k <= n; k++) {
        const goal = k * dt; h = Math.max(h, dt / 8);
        while (t < goal - 1e-9 * dt) {
          if (++count > 400000 || (count % 64 === 0 && Date.now() - t0 > budget)) throw new CircuitError(`This run needs too many steps (it reached ${CB.fmt(t, 's')} of ${CB.fmt(stop, 's')}). Shorten the stop time or lower the switching frequency.`);
          let to = Math.min(goal, t + h), land = 0;
          if (bp <= to + 1e-9 * dt) { to = bp; land = 1e-7 * dt; }
          if (goal - to < 1e-6 * dt && !land) to = goal;
          const hh = to - t;
          if (hh > 1e-9 * dt) {
            const okk = this.step(t, hh, false, land);
            const small = hh <= floor * 1.01;
            if (!okk) {
              this.x.set(xs); for (const e of this.els) if (e.m.nl) this.relim(e);
              if (hh < dt * 1e-6) this.fail();
              h = hh / 4; continue;
            }
            if (this.ev.length && this.flip(false)) {
              if (!small) { this.x.set(xs); h = Math.max(floor, hh / 4); continue; }
              accept(to); this.flip(true); if (mcu.length) think(to); t = restart(to); if (to === bp || mcu.length) bp = next(t); h = dt / 16;
              if (t >= goal) t = goal; continue;
            }
            accept(to); t = to; h = Math.min(dt, hh * 2);
            if (mcu.length) { const hit = land && t === bp && !quiet, ch = think(t); if (ch || hit) { t = restart(t); h = dt / 4; } bp = next(t); if (t >= goal) t = goal; continue; }
          }
          if (land) { if (mcu.length) think(bp); t = restart(bp); bp = next(bp); if (t >= goal) t = goal; h = dt / 4; }
        }
        t = goal; this.t = goal; this.ts = goal + 1e-7 * dt; /* just after an edge that falls on this instant */ if (bp <= t && !mcu.length) bp = next(t); record(k);
      }
      const boards = {}; for (const e of mcu) boards[e.id] = e.board; const lcds = {}; for (const e of this.els) if (e.lcd) lcds[e.id] = e.lcd.log;
      return { boards, lcds, kind: 'tran', t: T, X, C, N: this.N, np, n: n + 1, dt, ms: Date.now() - t0 };
    }
    relim(e) { e.lim = e.lim.map(() => 0); if (e.np >= 2) { const v = this.v(e, 0) - this.v(e, 1); if (e.m === M.D) e.lim = [v, -v, 0, 0]; if (e.m === M.BRIDGE) e.lim = [this.v(e, 0) - this.v(e, 2), this.v(e, 1) - this.v(e, 2), this.v(e, 3) - this.v(e, 0), this.v(e, 3) - this.v(e, 1)]; if (e.m === M.BJT) { const s = e.p.pnp ? -1 : 1; e.lim = [s * (this.v(e, 1) - this.v(e, 2)), s * (this.v(e, 1) - this.v(e, 0)), s * (this.v(e, 0) - this.v(e, 2)), 0]; } if (e.m === M.MOS) { const d = e.p.pmos ? this.v(e, 0) - this.v(e, 2) : this.v(e, 2) - this.v(e, 0); e.lim = [d, 0, -d, 0]; } } }

    /** freqs: array of Hz */
    ac(freqs) {
      this.op(); this.mode = 'ac'; this.dc = false; this.nolim = true;
      const N = this.N, list = [], src = []; let pass = 0, at = 0;
      this.acB = (e, r, mag, ph) => { if (pass === 0) src.push([e, r, mag * Math.cos(ph * Math.PI / 180), mag * Math.sin(ph * Math.PI / 180)]); };
      this.A = (e, r, c, v) => { if (pass === 0) list.push([e, r, c, v, 0]); else { const L = list[at++]; L[4] = (v - L[3]) / 1e6; } };
      this.B = () => {}; this.h.fill(0);
      this.a = 0; for (const e of this.els) e.m.stamp(this, e);
      pass = 1; this.a = 1e6; for (const e of this.els) e.m.stamp(this, e);
      this.A = this._A; this.B = this._B; this.acB = null; this.nolim = false;
      const np = this.els.reduce((a, e) => a + e.np, 0); let o = 0; for (const e of this.els) { e.off = o; o += e.np; }
      const F = freqs.length, R = new Float64Array(F * N), J = new Float64Array(F * N), CR = new Float64Array(F * np), CJ = new Float64Array(F * np);
      const Ar = new Float64Array(N * N), Ai = new Float64Array(N * N), br = new Float64Array(N), bi = new Float64Array(N);
      freqs.forEach((f, k) => {
        const w = TAU * f; Ar.fill(0); Ai.fill(0); br.fill(0); bi.fill(0);
        const put = (e, r, c, g, y) => { r = e.map[r]; c = e.map[c]; if (r >= 0 && c >= 0) { Ar[r * N + c] += g; Ai[r * N + c] += y; } };
        for (const L of list) put(L[0], L[1], L[2], L[3], w * L[4]);
        const extra = []; for (const e of this.els) if (e.m.ac) e.m.ac(e, w, (r, c, g, y) => { put(e, r, c, g, y); extra.push([e, r, c, g, y]); });
        for (let i = 0; i < this.nv; i++) Ar[i * N + i] += GMIN;
        for (const [e, r, a, b] of src) { const q = e.map[r]; if (q >= 0) { br[q] += a; bi[q] += b; } }
        if (!csolve(N, Ar, Ai, br, bi)) this.fail();
        R.set(br, k * N); J.set(bi, k * N);
        const add = (e, r, c, g, y) => { if (r >= e.np) return; const m = e.map[c]; if (m < 0) return; CR[k * np + e.off + r] += g * br[m] - y * bi[m]; CJ[k * np + e.off + r] += g * bi[m] + y * br[m]; };
        for (const L of list) add(L[0], L[1], L[2], L[3], w * L[4]); for (const L of extra) add(...L);
        for (const [e, r, a, b] of src) if (r < e.np) { CR[k * np + e.off + r] -= a; CJ[k * np + e.off + r] -= b; }
      });
      return { kind: 'ac', f: Float64Array.from(freqs), R, J, CR, CJ, N, np, n: F };
    }
    /** carry the previous answer to a neighbouring problem (used in sweeps) */
    warm(o) { this.x.set(o.x); this.els.forEach((e, i) => { e.d = o.els[i].d; e.lim = o.els[i].lim.slice(); e.mem = o.els[i].mem.slice(); }); }
  }
  function csolve(N, A, B, x, y) {
    for (let k = 0; k < N; k++) {
      let p = k, m = -1; for (let i = k; i < N; i++) { const v = Math.abs(A[i * N + k]) + Math.abs(B[i * N + k]); if (v > m) { m = v; p = i; } }
      if (!(m > 1e-19)) return false;
      if (p !== k) { for (let j = k; j < N; j++) { let t = A[k * N + j]; A[k * N + j] = A[p * N + j]; A[p * N + j] = t; t = B[k * N + j]; B[k * N + j] = B[p * N + j]; B[p * N + j] = t; } let t = x[k]; x[k] = x[p]; x[p] = t; t = y[k]; y[k] = y[p]; y[p] = t; }
      const dr = A[k * N + k], di = B[k * N + k], dm = dr * dr + di * di;
      for (let i = k + 1; i < N; i++) {
        const ar = A[i * N + k], ai = B[i * N + k]; if (ar === 0 && ai === 0) continue;
        const fr = (ar * dr + ai * di) / dm, fi = (ai * dr - ar * di) / dm;
        for (let j = k + 1; j < N; j++) { const u = A[k * N + j], v = B[k * N + j]; if (u !== 0 || v !== 0) { A[i * N + j] -= fr * u - fi * v; B[i * N + j] -= fr * v + fi * u; } }
        x[i] -= fr * x[k] - fi * y[k]; y[i] -= fr * y[k] + fi * x[k];
      }
    }
    for (let i = N - 1; i >= 0; i--) {
      let r = x[i], c = y[i]; for (let j = i + 1; j < N; j++) { const u = A[i * N + j], v = B[i * N + j]; r -= u * x[j] - v * y[j]; c -= u * y[j] + v * x[j]; }
      const dr = A[i * N + i], di = B[i * N + i], m = dr * dr + di * di; x[i] = (r * dr + c * di) / m; y[i] = (c * dr - r * di) / m;
    }
    return true;
  }

  /** magnitude spectrum (Hann window, peak amplitude) of evenly spaced samples */
  CB.fft = function (y, dt) {
    const n = 1 << Math.min(15, Math.ceil(Math.log2(y.length))), re = new Float64Array(n), im = new Float64Array(n), T = (y.length - 1) * dt;
    let mean = 0; for (const v of y) mean += v; mean /= y.length;
    for (let i = 0; i < n; i++) { const u = i / n * (y.length - 1), k = Math.floor(u), f = u - k; re[i] = (y[k] * (1 - f) + (y[k + 1] ?? y[k]) * f - mean) * (0.5 - 0.5 * Math.cos(TAU * i / n)); }
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const w = -TAU / len;
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(w * k), s = Math.sin(w * k);
        for (let i = k; i < n; i += len) { const j = i + len / 2, a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; }
      }
    }
    const f = new Float64Array(n / 2), m = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { f[i] = i / T; m[i] = Math.hypot(re[i], im[i]) * 4 / n; } m[0] = Math.abs(mean);
    return { f, m };
  };
  CB.Sim = Sim; CB.wave = wave; CB.topFreq = topFreq;
})(typeof window !== 'undefined' ? window : globalThis);
