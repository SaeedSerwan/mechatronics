/*! Circuit Bench: a small running circuit with sliders, used on the home page and in the lessons
 *  Author: Eng. Saeed Serwan Abdulsattar */
(function () {
  'use strict';
  const CB = window.CB, esc = CB.esc, still = matchMedia('(prefers-reduced-motion: reduce)').matches, all = [];
  /** d: {ex | build, set, mode, view, sig, knobs: [{at: 'R1.r', label, unit, lo, hi, step, v, log, apply}], read: [[label, expression or function, unit]], secs, caption} */
  class Demo {
    constructor(el, d) {
      this.el = el; this.d = d; this.f = still ? 0.6 : 0; this.last = 0; this.seen = false; this.on = !still;
      this.c = d.build ? CB.build(d.build) : CB.examples.find(e => e.id === d.ex).make(); Object.assign(this.c.sim, { pid: '', mc: '' }, d.sim); this.mode = d.mode || 'tran'; this.c.sim.mode = this.mode; if (d.sig) this.c.sig = d.sig.filter(s => !/^V\((\w+)\)$/.test(s) || !this.c.parts.some(p => p.t === 'PROBE' && `V(${p.id})` === s)); for (const k in d.set || {}) this.put(k, d.set[k]);
      el.classList.add('demo'); el.innerHTML = `<div class="stage"${d.h ? ` style="height:${d.h}px"` : ''}></div>${this.mode === 'dc' ? '' : `<div class="scope"${d.sh ? ` style="height:${d.sh}px"` : ''}></div><div class="leg"></div>`}<div class="knobs">${(d.knobs || []).map((k, i) => `<label><span>${k.label}</span><input type="range" data-i="${i}" min="${k.log ? Math.log10(k.lo) : k.lo}" max="${k.log ? Math.log10(k.hi) : k.hi}" step="${k.log ? 0.01 : k.step}" value="${k.log ? Math.log10(k.v) : k.v}"><output></output></label>`).join('')}</div><div class="foot"><div class="reads"></div><div class="acts">${this.mode === 'tran' && d.view !== 'spec' ? '<button class="pp"></button>' : ''}<a>Open in the builder</a></div></div>`;
      this.st = el.querySelector('.stage'); if (this.mode !== 'dc') this.plot = new CB.Plot(el.querySelector('.scope'), { compact: true });
      el.querySelector('.knobs').oninput = () => this.calc(); const b = el.querySelector('.pp'); if (b) { b.onclick = () => { this.on = !this.on; this.last = 0; this.label(); }; this.label(); }
      new IntersectionObserver(e => { this.seen = e[0].isIntersecting; this.last = 0; }, { rootMargin: '60px' }).observe(el); this.calc(); all.push(this);
    }
    label() { const b = this.el.querySelector('.pp'); if (b) b.textContent = this.on ? 'Pause' : 'Play'; }
    put(at, v) { const [id, k] = at.split('.'); this.c.parts.find(p => p.id === id).p[k] = typeof v === 'boolean' ? v : String(v); }
    calc() {
      let src = null; const d = this.d, L = [...this.el.querySelectorAll('.knobs label')]; (d.knobs || []).forEach((k, i) => { const x = +L[i].querySelector('input').value, v = k.log ? +Math.pow(10, x).toPrecision(2) : x; if (k.code) { const u = this.c.parts.find(p => p.t === 'UNO'); if (!this.src) this.src = u.p.code; src = k.code(src === null ? this.src : src, v); u.p.code = src; } for (const a of [].concat(k.at || [])) this.put(a, k.map ? k.map(v) : v); if (k.also) k.also(this, v); L[i].querySelector('output').textContent = k.unit ? CB.fmt(v, k.unit, 3) : String(+v.toPrecision(3)); });
      let R; try { R = CB.run(this.c, this.mode); } catch (e) { this.el.querySelector('.reads').textContent = e.message; return; } const r = this.r = R[0]; this.live = this.mode === 'ac' ? null : new CB.Live(this.c, r);
      const S = d.sig || CB.signals(this.c); this.col = {}; S.forEach((s, i) => { this.col[s] = CB.trace[i]; });
      if (this.plot) {
        const spec = d.view === 'spec', sim = this.c.sim, free = d.view === 'eye' || d.view === 'xy', T = free ? (d.view === 'eye' ? S.map((s, i) => { const g = r.get(s), e = CB.eye(r.t, g.re, d.T, CB.parse(sim.e0) || 0); this.eye = e; return { name: (d.names && d.names[i]) || s, color: CB.trace[i], x: e.x, y: e.y, unit: g.unit, pane: s }; }) : [{ name: d.names[0], color: CB.trace[0], dots: d.T > 0, x: d.T > 0 ? CB.every(r.t, r.get(S[0]).re, d.T, CB.parse(sim.x0)) : r.get(S[0]).re, y: d.T > 0 ? CB.every(r.t, r.get(S[1]).re, d.T, CB.parse(sim.x0)) : r.get(S[1]).re, unit: 'V' }]) : S.map((s, i) => { const g = r.get(s), name = (d.names && d.names[i]) || s, color = CB.trace[i]; if (this.mode === 'ac') return { name, color, x: r.f, y: g.re.map((v, k) => 20 * Math.log10(Math.max(1e-15, Math.hypot(v, g.im[k])))), unit: 'dB' }; if (spec) { const F = CB.fft(g.re, r.dt); return { name, color, x: F.f, y: F.m, unit: g.unit }; } return { name, color, x: r.x(), y: g.re, unit: g.unit }; });
        const q = this.c.parts.find(p => p.id === this.c.sim.sid), u = q && CB.parts[q.t].params.find(z => z.k === this.c.sim.sk); this.plot.set(T, free ? { free: true, tight: d.view === 'eye', equal: d.view === 'xy', unit: d.view === 'eye' ? 's' : 'V' } : { unit: this.mode === 'ac' || spec ? 'Hz' : this.mode === 'sweep' ? u.unit : 's', log: this.mode === 'ac', max: spec ? d.fmax : undefined, floor: 80 });
        this.el.querySelector('.leg').innerHTML = T.map(t => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('');
      }
      this.el.querySelector('.reads').innerHTML = (d.read || []).map(([l, e, u]) => { let v; if (typeof e === 'function') v = e(r, this.c); else { const y = r.get(e).re; v = y[y.length - 1]; } return `<span>${l} <b>${typeof v === 'string' ? v : CB.fmt(Math.abs(v) < 1e-10 ? 0 : v, u, 3)}</b></span>`; }).join('');
      const b = CB.bounds(this.c); this.box = `${b[0] - 6} ${b[1] - 6} ${b[2] - b[0] + 12} ${b[3] - b[1] + 12}`; this.paint(0); CB.toLink(this.c).then(h => { this.el.querySelector('.acts a').href = 'bench.html#c=' + h; });
    }
    paint(dt) {
      const r = this.r, c = this.c, k = this.mode === 'tran' ? Math.round(this.f * (r.n - 1)) : this.mode === 'sweep' ? Math.round((r.n - 1) * 0.5) : 0, L = this.live, net = p => CB.parts[p.t].net, N = r.comp.nets;
      this.st.innerHTML = `<svg class="sch" viewBox="${this.box}" role="img" aria-label="${esc(c.title)}">${L ? L.wires(k) + L.dots(k, dt) : c.wires.map(q => `<line class="w" x1="${q[0] * 10}" y1="${q[1] * 10}" x2="${q[2] * 10}" y2="${q[3] * 10}"/>`).join('')}${c.parts.filter(p => !net(p)).map(p => CB.drawPart(p, L && this.mode !== 'sweep' && L.part(p, k))).join('')}${CB.joints(c, N).map(q => `<circle class="dot" cx="${q[0] * 10}" cy="${q[1] * 10}" r="2.8"/>`).join('')}${c.parts.filter(net).map(p => CB.drawPart(p, null, this.col[`V(${p.id})`] || '#2b2b2e')).join('')}</svg>`;
      if (this.plot && this.mode === 'tran' && this.d.view !== 'spec') { this.plot.a = r.t[k]; this.plot.draw(); }
    }
    tick(t) {
      if (!this.r || !this.seen || !this.on || this.mode === 'ac' || this.mode === 'sweep') return; if (this.last && t - this.last < 26) return; const dt = this.last ? Math.min(0.06, (t - this.last) / 1000) : 0; this.last = t;
      if (this.mode === 'tran') { this.f += dt / (this.d.secs || 8); if (this.f > 1) this.f = 0; } this.paint(dt);
    }
    end() { const i = all.indexOf(this); if (i >= 0) all.splice(i, 1); }
  }
  const loop = t => { if (!document.hidden) for (const d of all) d.tick(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  CB.Demo = Demo;
})();
