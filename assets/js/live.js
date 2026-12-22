/*! Circuit Bench: shows a finished simulation on the schematic (voltages, moving currents, motors, lamps)
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB, G = CB.G;
  /** colour of a wire: charcoal at 0 V, crimson for positive, blue for negative */
  const mix = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';
  const Z = [120, 120, 126], POS = [211, 33, 71], NEG = [42, 120, 214];
  class Live {
    constructor(c, res) {
      this.c = c; this.res = res; this.flow = CB.flow(c, res.comp); this.phase = new Float64Array(res.comp.nets.segs.length);
      let v = 1e-9, i = 1e-12; const n = res.n, st = Math.max(1, Math.floor(n / 400)), nv = res.comp.nn - 1;
      for (let k = 0; k < n; k += st) { for (let j = 0; j < nv; j++) v = Math.max(v, Math.abs(res.X[k * res.N + j])); for (let j = 0; j < res.np; j++) i = Math.max(i, Math.abs(res.C[k * res.np + j])); }
      this.vmax = v; this.imax = i;
    }
    volt(net, k) { return net > 0 ? this.res.X[k * this.res.N + net - 1] : 0; }
    color(v) { const t = Math.pow(Math.min(1, Math.abs(v) / this.vmax), 0.6); return mix(Z, v >= 0 ? POS : NEG, t); }
    part(p, k) {
      const r = this.res, o = r.off[p.id]; if (o === undefined) return null;
      const e = r.comp.els.find(q => q.id === p.id), i = [], v = e.n.map(q => this.volt(q, k)); for (let j = 0; j < e.n.length; j++) i.push(r.C[k * r.np + o + j]);
      const L = { i, v: v.length > 1 ? v[0] - v[1] : v[0], d: 0, pins: v };
      if (p.t === 'VSW') L.d = v[2] - v[3] > e.p.vt ? 1 : 0; if (p.t === 'RELAY') L.d = Math.abs(i[0]) > e.p.pull * 0.7 ? 1 : 0;
      if (p.t === 'MOTOR') { L.th = r.X[k * r.N + r.extra(p.id, 2)]; L.w = r.X[k * r.N + r.extra(p.id, 1)]; }
      if (p.t === 'STEP') { L.th = r.X[k * r.N + r.extra(p.id, 3)]; L.w = r.X[k * r.N + r.extra(p.id, 2)]; } if (p.t === 'SERVO') L.th = r.X[k * r.N + r.extra(p.id, 0)];
      if (p.t === 'LCD' && r.lcds) L.lcd = CB.lcdAt(r.lcds[p.id], r.t[k]);
      return L;
    }
    wires(k) { const w = this.res.comp.nets.wnet; return this.c.wires.map((q, i) => `<line class="w" x1="${q[0] * G}" y1="${q[1] * G}" x2="${q[2] * G}" y2="${q[3] * G}" style="stroke:${this.color(this.volt(w[i], k))}"/>`).join(''); }
    /** dt: seconds of screen time since the last frame */
    dots(k, dt) {
      const I = this.flow(this.res.C, k * this.res.np), S = this.res.comp.nets.segs; let s = '';
      for (let j = 0; j < S.length; j++) {
        const a = Math.abs(I[j]) / this.imax; if (a < 1e-4) continue;
        this.phase[j] = (this.phase[j] - Math.sign(I[j]) * Math.min(90, 14 + 76 * Math.sqrt(a)) * dt) % 16;
        s += `<line class="flow" x1="${S[j].p[0] * G}" y1="${S[j].p[1] * G}" x2="${S[j].q[0] * G}" y2="${S[j].q[1] * G}" stroke-dashoffset="${this.phase[j].toFixed(1)}"/>`;
      }
      return s;
    }
  }
  CB.Live = Live;
})(window);
