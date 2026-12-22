/* Checks the solver against textbook answers and runs every example and lab.
 * Usage: node tests/run.js */
const CB = require('./load.js'); let bad = 0, n = 0;
const ok = (name, got, want, tol) => { n++; const e = Math.abs(got - want) / (Math.abs(want) || 1); if (!(e <= tol)) { bad++; console.log('FAIL', name, 'got', got, 'expected', want); } };
const ex = id => CB.examples.find(e => e.id === id).make();
const src = (id, p) => [id, 'VS', 0, 0, 0, p];
const mk = (parts, wires, sim) => CB.build({ title: 't', parts: [...parts, ['G1', 'GND', 0, 3]], wires, sim });

// linear circuits
let c = ex('rc'), a = CB.probe(c); ok('RC after one time constant', a.at('V(vc)', 2e-3), 5 * (1 - Math.exp(-1)), 1e-3);
a = CB.probe(ex('divider')); ok('divider', a.dc('V(out)'), 8, 1e-6); ok('divider power', a.dc('P(R1)'), 0.016, 1e-6);
a = CB.probe(ex('lowpass')); ok('low-pass at 1 kHz', a.gain('V(out)', 1000), 1 / Math.hypot(1, 2 * Math.PI * 1000 * 1.6e-4), 1e-4);
c = ex('rlc'); a = CB.probe(c); { const f = 1 / (2 * Math.PI * Math.sqrt(1e-2 * 1e-7)); ok('RLC at resonance', a.gain('V(out)', f), 1, 1e-3); }
{ // energy of a lossless LC tank after 20 cycles
  const T = 2 * Math.PI * Math.sqrt(1e-9), k = CB.build({ title: 'lc', parts: [['L1', 'L', 0, 0, 1, { l: '1m' }], ['C1', 'C', 6, 0, 1, { c: '1u', ic: '1' }], ['G1', 'GND', 0, 3], ['o', 'PROBE', 6, -3]], wires: ['L1.0 C1.0', 'L1.1 C1.1'], sim: { stop: String(20 * T) } }), r = CB.run(k, 'tran')[0]; ok('LC tank, 20 cycles', r.get('V(o)').re[r.n - 1], 1, 2e-3);
}
// AC against transient on the same circuit
c = ex('sallen'); { const g = CB.probe(c).gain('V(out)', 1000); c.sim.stop = '20m'; const s = CB.probe(c).span('V(out)', 0.015, 0.02); ok('Sallen-Key: time and frequency runs agree', s.pp / 2, g, 5e-3); }
// diode: I = Is exp(V/nVt)
c = mk([['V1', 'BAT', 0, 0, 0, { v: '0.6' }], ['D1', 'D', 6, 0, 1]], ['V1.0 D1.0', 'D1.1 V1.1']); ok('diode law', CB.probe(c).dc('I(D1)'), 1e-14 * (Math.exp(0.6 / 0.025852) - 1), 1e-4);
// transistor currents obey Kirchhoff
c = ex('ce'); { const r = CB.run(c, 'dc')[0], o = r.off.Q1, s = r.C[o] + r.C[o + 1] + r.C[o + 2]; ok('BJT currents sum to zero', 1 + s, 1, 1e-9); ok('BJT beta', r.C[o] / r.C[o + 1], 200, 0.12); }
// op-amp gain and bandwidth
a = CB.probe(ex('inv')); ok('inverting gain', a.gain('V(out)', 100), 10, 2e-3); ok('gain-bandwidth', a.gain('V(out)', 1e6 / 11), 10 / Math.SQRT2, 5e-3);
// 555: 0.693 (R1 + 2 R2) C
c = ex('555'); c.sim.stop = '4'; { const r = CB.run(c, 'tran')[0], y = r.get('V(out)').re, up = []; for (let i = 1; i < r.n; i++) if (y[i] > 4 && y[i - 1] <= 4 && r.t[i] > 0.1) up.push(r.t[i]); ok('555 period', (up[up.length - 1] - up[0]) / (up.length - 1), Math.LN2 * 76e3 * 1e-5, 0.01); }
// cable
a = CB.probe(ex('line')); ok('incident wave', a.at('V(near)', 30e-9), 1, 1e-3); ok('after reflection', a.at('V(near)', 60e-9), 1.5, 1e-3);
// motor steady state: V = R I + K w, K I = B w + TL
a = CB.probe(ex('motor')); { const K = 0.05, B = 2e-5, w = (12 * K - 0.1) / (K * K + B); ok('loaded motor speed', a.at('W(M1)', 0.3), w, 2e-3); }
// second-order step: overshoot exp(-pi z / sqrt(1 - z^2))
a = CB.probe(ex('msd')); { const z = 0.1; ok('mass-spring overshoot', a.span('V(x)', 0, 5).hi, 0.1 * (1 + Math.exp(-Math.PI * z / Math.sqrt(1 - z * z))), 3e-3); }
// AM sidebands
a = CB.probe(ex('am')); ok('AM sideband', a.line('V(am)', 19000), 0.4, 0.01);
// regulator, counter + DAC, math source, bridge
a = CB.probe(ex('supply')); ok('regulator', a.at('V(out)', 0.1), 5, 5e-3); a = CB.probe(ex('stair')); ok('DAC step 7', a.at('V(out)', 7.25e-3, '32m'), 5 * 8 / 16, 0.01);
a = CB.probe(ex('math')); ok('math source', a.span('V(out)', 0, 4e-3).hi, 4, 1e-3); ok('strain bridge', (() => { const r = CB.run(ex('strain'), 'dc')[0]; return r.get('V(out)').re[0]; })(), 0.5, 2e-3);

for (const e of CB.examples) { const k = e.make(); for (const m of new Set([k.sim.mode, 'dc'])) { n++; try { for (const r of CB.run(k, m)) for (const s of CB.signals(k)) if (r.get(s).re.some(v => !isFinite(v))) throw new Error('not finite: ' + s); } catch (x) { bad++; console.log('FAIL example', e.id, m, x.message); } } }
for (const L of CB.lessons) for (const b of L.body) if (b.demo) { n++; const d = b.demo; try { const k = d.build ? CB.build(d.build) : ex(d.ex); for (const q of d.knobs || []) for (const v of [q.lo, q.hi]) { const [id, key] = q.at.split('.'); const r = CB.run(CB.withVal(k, id, key, String(v)), d.mode || 'tran')[0]; for (const s of d.sig || []) r.get(s); } } catch (x) { bad++; console.log('FAIL lesson', L.id, x.message); } }
for (const L of CB.labs) for (const s of L.steps) if (s.q) { n++; const w = typeof s.q.ans === 'function' ? s.q.ans(CB.probe(ex(L.ex))) : s.q.ans; if (!isFinite(w)) { bad++; console.log('FAIL lab', L.id); } }
console.log(`${n - bad} of ${n} checks passed`); process.exit(bad ? 1 : 0);
