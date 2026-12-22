/*! Circuit Bench: plots. One pane per unit, shared horizontal axis, zoom, two cursors.
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function (root) {
  'use strict';
  const CB = root.CB;
  const nice = r => { const p = Math.pow(10, Math.floor(Math.log10(r))), m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  function ticks(a, b, n) { const s = nice((b - a) / n), o = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) o.push(Math.abs(v) < s * 1e-9 ? 0 : v); return { o, s }; }
  class Plot {
    /** opts: compact (no cursors, small type), onCursor(x) */
    constructor(el, opts) {
      this.el = el; this.o = opts || {}; this.cv = document.createElement('canvas'); this.cv.setAttribute('role', 'img'); el.appendChild(this.cv); this.tr = []; this.a = null; this.b = null; this.hover = null; this.view = null; this.hc = [null, null]; this.mode = 'x';
      new ResizeObserver(() => this.draw()).observe(el);
      if (!this.o.compact) this.events();
    }
    /** traces: [{name, color, x, y, unit, pane, dash}] ; ax: {log, unit, label, keep} */
    set(traces, ax) {
      this.tr = traces.filter(t => t.x.length > 1); const same = ax.keep && this.ax && this.ax.key === ax.key; this.ax = ax;
      this.panes = []; for (const t of this.tr) { let p = this.panes.find(q => q.id === (t.pane || t.unit)); if (!p) this.panes.push(p = { id: t.pane || t.unit, unit: t.unit, tr: [] }); p.tr.push(t); }
      let lo = Infinity, hi = -Infinity; for (const t of this.tr) { lo = Math.min(lo, t.x[0], t.x[t.x.length - 1]); hi = Math.max(hi, t.x[0], t.x[t.x.length - 1]); }
      if (ax.free) { lo = Infinity; hi = -Infinity; for (const t of this.tr) for (const v of t.x) { if (v < lo) lo = v; if (v > hi) hi = v; } if (!(hi > lo)) { lo -= 0.5; hi += 0.5; } if (!ax.tight) { const m = (hi - lo) * 0.07; lo -= m; hi += m; } }
      if (ax.max) hi = Math.min(hi, ax.max); if (ax.log && lo <= 0) lo = hi / 1e4; this.full = [lo, hi];
      if (!same) { this.view = null; this.a = this.b = null; this.hc = [null, null]; }
      this.cv.setAttribute('aria-label', 'Plot of ' + this.tr.map(t => t.name).join(', ')); this.draw();
    }
    range() { return this.view || this.full; }
    /** same scale on both axes: the plot area becomes narrower */
    square() { this.R = 12; this.L = this.o.compact ? 60 : 64; if (!this.ax || !this.ax.equal || this.view || !this.tr.length) return; let lo = Infinity, hi = -Infinity; for (const t of this.tr) for (const v of t.y) { if (v < lo) lo = v; if (v > hi) hi = v; } const w = (this.full[1] - this.full[0]) / ((hi - lo) * 1.14 || 1) * (this.H - 32); const m = Math.max(0, (this.W - this.L - 12 - Math.max(120, w)) / 2); this.L += m; this.R += m; }
    sx(x) { const [a, b] = this.range(), w = this.W - this.L - this.R; return this.L + w * (this.ax.log ? Math.log(x / a) / Math.log(b / a) : (x - a) / (b - a)); }
    ix(px) { const [a, b] = this.range(), f = (px - this.L) / (this.W - this.L - this.R); return this.ax.log ? a * Math.pow(b / a, f) : a + f * (b - a); }
    at(t, x) {                                              // value of a trace at x
      const X = t.x, n = X.length, up = X[n - 1] > X[0]; let lo = 0, hi = n - 1; if (up ? x <= X[0] : x >= X[0]) return t.y[0]; if (up ? x >= X[hi] : x <= X[hi]) return t.y[hi];
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((X[m] <= x) === up) lo = m; else hi = m; } const f = (x - X[lo]) / (X[hi] - X[lo] || 1); return t.y[lo] + f * (t.y[hi] - t.y[lo]);
    }
    draw() {
      const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return; const d = Math.min(3, window.devicePixelRatio || 1), cv = this.cv, c = cv.getContext('2d');
      if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.width = w + 'px'; cv.style.height = h + 'px'; }
      c.setTransform(d, 0, 0, d, 0, 0); this.W = w; this.H = h; this.L = this.o.compact ? 60 : 64; this.R = 12; this.paint(c, w, h);
    }
    paint(c, w, h) {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); if (!this.tr.length) return;
      this.square();
      const L = this.L, R = this.R, fs = this.o.compact ? 10 : 11, B = 24, gap = 12, np = this.panes.length, ph = (h - B - 8 - gap * (np - 1)) / np, [xa, xb] = this.range();
      c.font = `${fs}px "IBM Plex Sans", sans-serif`; c.lineJoin = 'round';
      let xt; if (this.ax.log) { xt = []; const dec = Math.log10(xb / xa); for (let e = Math.floor(Math.log10(xa)); e <= Math.log10(xb) + 1; e++) for (const m of dec > 4 ? [1] : dec > 1.5 ? [1, 2, 5] : [1, 2, 3, 4, 5, 6, 7, 8, 9]) { const v = m * Math.pow(10, e); if (v >= xa * 0.999 && v <= xb * 1.001) xt.push(v); } } else xt = ticks(xa, xb, Math.max(2, (w - L - R) / (this.ax.equal ? 60 : 95))).o;
      this.panes.forEach((p, k) => {
        const y0 = 8 + k * (ph + gap), y1 = y0 + ph; let lo = Infinity, hi = -Infinity;
        for (const t of p.tr) for (let i = 0; i < t.x.length; i++) { if (t.x[i] < xa * (1 - 1e-9) || t.x[i] > xb * (1 + 1e-9)) continue; const v = t.y[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
        if (!isFinite(lo)) { lo = 0; hi = 1; } if (/^[AVW]$/.test(p.unit) && Math.max(Math.abs(lo), Math.abs(hi)) < 1e-10) { lo = -0.5; hi = 0.5; }   // rounding noise is zero
        if (p.floor !== undefined || p.unit === 'dB') lo = Math.max(lo, hi - (this.ax.floor || 120));
        let s = hi - lo; if (s < 1e-9 * Math.max(Math.abs(hi), 1e-6)) { s = Math.abs(hi) || 1; lo -= s / 2; hi += s / 2; } else { if (lo > 0 && lo < 0.35 * hi) lo = 0; s = hi - lo; hi += s * 0.07; if (lo !== 0) lo -= s * 0.07; }
        p.y0 = y0; p.y1 = y1; p.lo = lo; p.hi = hi; const sy = v => y1 - (v - lo) / (hi - lo) * ph;
        c.lineWidth = 1; c.strokeStyle = '#ececee'; c.beginPath(); for (const x of xt) { const q = Math.round(this.sx(x)) + 0.5; c.moveTo(q, y0); c.lineTo(q, y1); }
        const yt = p.unit === '°' && hi - lo > 100 ? { o: ticks((lo) / 45, hi / 45, Math.max(2, ph / 40)).o.map(v => v * 45) } : ticks(lo, hi, Math.max(2, ph / 38));
        for (const v of yt.o) { const q = Math.round(sy(v)) + 0.5; c.moveTo(L, q); c.lineTo(w - R, q); } c.stroke();
        if (lo < 0 && hi > 0) { c.strokeStyle = '#b9b9be'; c.beginPath(); c.moveTo(L, Math.round(sy(0)) + 0.5); c.lineTo(w - R, Math.round(sy(0)) + 0.5); c.stroke(); }
        c.fillStyle = '#5a5a60'; c.textAlign = 'right'; c.textBaseline = 'middle'; const plain = p.unit === 'dB' || p.unit === '°'; for (const v of yt.o) c.fillText(plain ? String(+v.toFixed(3)).replace('-', '−') + (p.unit === '°' ? '°' : '') : CB.fmt(v, p.unit === '' ? '' : p.unit, 4), L - 6, sy(v));
        if (plain && p.unit === 'dB') { c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('dB', L + 5, y0 + 3); }
        c.save(); c.beginPath(); c.rect(L, y0 - 1, w - L - R, ph + 2); c.clip();
        for (const t of p.tr) this.curve(c, t, sy, xa, xb);
        c.restore(); c.strokeStyle = '#c9c9ce'; c.strokeRect(L + 0.5, y0 + 0.5, w - L - R - 1, ph);
      });
      c.fillStyle = '#5a5a60'; c.textBaseline = 'top'; let last = -99; for (const x of xt) { const s = CB.fmt(x, this.ax.unit, 5), q = this.sx(x), m = c.measureText(s).width; if (q - m / 2 < last + 8 || q + m / 2 > w) continue; c.textAlign = 'center'; c.fillText(s, q, h - B + 6); last = q + m / 2; }
      const line = (x, col, tag) => { if (x === null || x < xa || x > xb) return; const q = this.sx(x); c.strokeStyle = col; c.lineWidth = 1.2; c.beginPath(); c.moveTo(q, 8); c.lineTo(q, h - B); c.stroke(); if (tag) { c.fillStyle = col; c.fillRect(q - 7, 0, 14, 13); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(tag, q, 7); }
        for (const p of this.panes) for (const t of p.tr) { if (t.faint) continue; const v = this.at(t, x); if (v < p.lo || v > p.hi) continue; c.fillStyle = t.color; c.beginPath(); c.arc(q, p.y1 - (v - p.lo) / (p.hi - p.lo) * (p.y1 - p.y0), 3.2, 0, 7); c.fill(); } };
      this.hc.forEach((q, k) => { const p = q && this.panes.find(z => z.id === q.pane); if (!p || q.v < p.lo || q.v > p.hi) return; const y = p.y1 - (q.v - p.lo) / (p.hi - p.lo) * (p.y1 - p.y0), s = String(k + 1) + ': ' + (p.unit === 'dB' || p.unit === '°' ? q.v.toFixed(2).replace('-', '−') + ' ' + p.unit : CB.fmt(q.v, p.unit, 4)); c.strokeStyle = '#2b2b2e'; c.lineWidth = 1.2; c.setLineDash([5, 3]); c.beginPath(); c.moveTo(L, y); c.lineTo(w - R, y); c.stroke(); c.setLineDash([]); const m = c.measureText(s).width + 10; c.fillStyle = '#2b2b2e'; c.fillRect(w - R - m, y - 8, m, 15); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, w - R - m / 2, y); });
      if (this.ax.free) { const k = this.mark; if (k !== null && k !== undefined) for (const p of this.panes) for (const t of p.tr) if (!t.dots && k < t.x.length) { c.fillStyle = '#2b2b2e'; c.beginPath(); c.arc(this.sx(t.x[k]), p.y1 - (t.y[k] - p.lo) / (p.hi - p.lo) * (p.y1 - p.y0), 4.5, 0, 7); c.fill(); } }
      else if (this.hover !== null && this.a === null) line(this.hover, '#8b8b92'); if (!this.ax.free) { line(this.a, '#2b2b2e', this.o.compact ? '' : 'A'); line(this.b, '#2b2b2e', 'B'); }
      if (this.drag) { c.fillStyle = 'rgba(211,33,71,.1)'; c.fillRect(Math.min(...this.drag), 8, Math.abs(this.drag[1] - this.drag[0]), h - B - 8); }
    }
    curve(c, t, sy, xa, xb) {
      if (this.ax.free) {
        const n = t.x.length; if (t.dots) { c.fillStyle = t.color; c.globalAlpha = 0.75; for (let i = 0; i < n; i++) { c.beginPath(); c.arc(this.sx(t.x[i]), sy(t.y[i]), 3.2, 0, 7); c.fill(); } c.globalAlpha = 1; return; }
        c.strokeStyle = t.color; c.lineWidth = this.ax.tight ? 1.2 : 1.6; c.globalAlpha = this.ax.tight ? 0.55 : 0.9; c.beginPath(); let go = false, px = 0, py = 0;
        for (let i = 0; i < n; i++) { if (t.y[i] !== t.y[i]) { go = false; if (this.ax.tight) { c.stroke(); c.beginPath(); } continue; } const x = this.sx(t.x[i]), y = sy(t.y[i]); if (go && Math.abs(x - px) + Math.abs(y - py) < 0.4 && i < n - 1) continue; go ? c.lineTo(x, y) : c.moveTo(x, y); go = true; px = x; py = y; }
        c.stroke(); c.globalAlpha = 1; return;
      }
      if (t.faint) c.globalAlpha = 0.28;
      c.strokeStyle = t.color; c.lineWidth = t.faint ? 1 : this.o.compact ? 1.6 : 1.8; c.setLineDash(t.dash || []); c.beginPath();
      const n = t.x.length, step = (this.W - this.L) * 2; let go = false;
      if (n < step * 2) { for (let i = 0; i < n; i++) { const x = t.x[i]; if ((x < xa && t.x[i + 1] < xa) || (x > xb && t.x[i - 1] > xb)) continue; const q = this.sx(this.ax.log ? Math.max(x, 1e-300) : x); go ? c.lineTo(q, sy(t.y[i])) : c.moveTo(q, sy(t.y[i])); go = true; } }
      else {                                                // many samples: keep the extremes of every pixel column
        let px = null, mn, mx, f, l; const flush = () => { if (px === null) return; const a = [sy(f), sy(mn), sy(mx), sy(l)]; go ? c.lineTo(px, a[0]) : c.moveTo(px, a[0]); go = true; c.lineTo(px, a[1]); c.lineTo(px, a[2]); c.lineTo(px, a[3]); };
        for (let i = 0; i < n; i++) { const x = t.x[i]; if (x < xa || x > xb) continue; const q = Math.round(this.sx(this.ax.log ? Math.max(x, 1e-300) : x) * 1.5) / 1.5, v = t.y[i]; if (q !== px) { flush(); px = q; mn = mx = f = l = v; } else { if (v < mn) mn = v; if (v > mx) mx = v; l = v; } } flush();
      }
      c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    }
    events() {
      const cv = this.cv, X = e => e.clientX - cv.getBoundingClientRect().left, cl = x => Math.min(this.full[1], Math.max(this.full[0], x)); let down = null;
      const Y = e => e.clientY - cv.getBoundingClientRect().top, level = e => { const y = Y(e), p = this.panes.find(q => y >= q.y0 && y <= q.y1); return p && { pane: p.id, unit: p.unit, v: p.lo + (p.y1 - y) / (p.y1 - p.y0) * (p.hi - p.lo) }; };
      cv.addEventListener('pointerdown', e => { if (!this.tr.length || X(e) < this.L) return; cv.setPointerCapture(e.pointerId); down = X(e); });
      cv.addEventListener('pointermove', e => { if (!this.tr.length) return; const x = X(e); if (down !== null && Math.abs(x - down) > 6) this.drag = [down, Math.max(this.L, Math.min(this.W - this.R, x))]; this.hover = cl(this.ix(Math.max(this.L, x))); this.draw(); this.o.onCursor && this.o.onCursor(false); });
      cv.addEventListener('pointerup', e => { if (down === null) return; if (this.drag) { const r = this.drag.map(q => this.ix(q)).sort((a, b) => a - b); this.drag = null; this.view = r; this.draw(); this.o.onCursor && this.o.onCursor(false); } else if (this.mode === 'y') { const q = level(e); if (q) { const k = e.shiftKey || (this.hc[0] && !this.hc[1] && this.hc[0].pane === q.pane) ? 1 : 0; if (k === 0) this.hc = [q, null]; else this.hc[1] = q; } this.draw(); this.o.onCursor && this.o.onCursor(false); } else if (this.ax.free) { /* no cursors */ } else { const x = cl(this.ix(down)); if (e.shiftKey) this.b = x; else this.a = x; this.draw(); this.o.onCursor && this.o.onCursor(true); } down = null; });
      cv.addEventListener('pointercancel', () => { down = null; this.drag = null; this.draw(); }); cv.addEventListener('pointerleave', () => { this.hover = null; this.draw(); this.o.onCursor && this.o.onCursor(false); });
      cv.addEventListener('dblclick', () => { this.view = null; this.a = this.b = null; this.hc = [null, null]; this.draw(); this.o.onCursor && this.o.onCursor(true); });
    }
    png(W, H2) { const keep = [this.W, this.H]; if (W) { this.W = W; this.H = H2; } const s = 2, w = this.W, h = this.H, k = document.createElement('canvas'); k.width = w * s; k.height = (h + 26) * s; const c = k.getContext('2d'); c.scale(s, s); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h + 26); this.paint(c, w, h); c.textBaseline = 'middle'; c.textAlign = 'left'; let x = this.L; c.font = '12px "IBM Plex Sans", sans-serif'; for (const t of this.tr) { if (t.faint) continue; c.fillStyle = t.color; c.fillRect(x, h + 10, 14, 3); c.fillStyle = '#1d1d1f'; c.fillText(t.name, x + 19, h + 12); x += 34 + c.measureText(t.name).width; } [this.W, this.H] = keep; return k; }
  }
  CB.Plot = Plot;
})(window);
